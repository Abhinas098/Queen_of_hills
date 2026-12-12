const ReceiptNote = require("../models/ReceiptNote");
const BillSequence = require("../models/BillSequence");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// e.g. seq 1, FY 2026-27 -> "001-26-27" (mirrors posController.getNextBillNo's FY logic)
async function getNextVoucherNumber() {
  const now = new Date();
  const month = now.getMonth() + 1; // 1-12
  const year = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const fyEnd = fyStart + 1;
  const fyLabel = `${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}`;
  const docId = `rcpt_${String(fyStart).slice(-2)}`;

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return `${String(doc.seq).padStart(3, "0")}-${fyLabel}`;
}

// Recomputes every derived amount server-side from the raw inputs (quantity/rate/discount/
// gstRate/interstate) — never trusts client-sent amount/cgst/sgst/igst/totalAmount, so a
// tampered or stale payload can never post incorrect financial totals.
function buildComputedItemsAndTotals(rawItems, interstate) {
  const items = (Array.isArray(rawItems) ? rawItems : []).map((raw) => {
    const itemName = String(raw.itemName || "").trim();
    const category = String(raw.category || "").trim();
    const location = String(raw.location || "").trim();
    const unit = String(raw.unit || "").trim();
    const quantity = Number(raw.quantity) || 0;
    const rate = Number(raw.rate) || 0;
    const discount = Number(raw.discount) || 0;
    const gstRate = Number(raw.gstRate) || 0;

    const amount = round2(quantity * rate - discount);
    const gstAmount = round2((amount * gstRate) / 100);
    const cgst = interstate ? 0 : round2(gstAmount / 2);
    const sgst = interstate ? 0 : round2(gstAmount / 2);
    const igst = interstate ? gstAmount : 0;
    const totalAmount = round2(amount + cgst + sgst + igst);

    const subCategory = String(raw.subCategory || "").trim();

    return { itemName, category, ...(subCategory && { subCategory }), location, unit, quantity, rate, discount, gstRate, amount, cgst, sgst, igst, totalAmount };
  });

  const totals = items.reduce(
    (acc, item) => {
      acc.subTotal += item.amount;
      acc.totalDiscount += item.discount;
      acc.totalCgst += item.cgst;
      acc.totalSgst += item.sgst;
      acc.totalIgst += item.igst;
      acc.grandTotal += item.totalAmount;
      return acc;
    },
    { subTotal: 0, totalDiscount: 0, totalCgst: 0, totalSgst: 0, totalIgst: 0, grandTotal: 0 }
  );

  Object.keys(totals).forEach((key) => {
    totals[key] = round2(totals[key]);
  });

  return { items, totals };
}

const createReceiptNote = catchAsync(async (req, res, next) => {
  const partyName = String(req.body.partyName || "").trim();
  if (!partyName) return next(new ErrorHandler("Party Name is required", 400));
  if (!Array.isArray(req.body.items) || req.body.items.length === 0) {
    return next(new ErrorHandler("At least one item is required", 400));
  }

  const interstate = Boolean(req.body.interstate);
  const { items, totals } = buildComputedItemsAndTotals(req.body.items, interstate);
  if (items.some((item) => !item.itemName)) {
    return next(new ErrorHandler("Every item requires a name", 400));
  }

  const voucherNumber = await getNextVoucherNumber();

  const receiptNote = await ReceiptNote.create({
    voucherNumber,
    supplierInvoiceNumber: String(req.body.supplierInvoiceNumber || "").trim(),
    invoiceDate: req.body.invoiceDate || undefined,
    partyName,
    gstNumber: String(req.body.gstNumber || "").trim().toUpperCase(),
    address: String(req.body.address || "").trim(),
    state: String(req.body.state || "").trim(),
    stateCode: String(req.body.stateCode || "").trim(),
    pincode: String(req.body.pincode || "").trim(),
    contactNumber: String(req.body.contactNumber || "").trim(),
    interstate,
    items,
    ...totals,
    createdBy: String(req.body.createdBy || req.user?.name || "").trim(),
  });

  res.status(201).json({
    success: true,
    status: 201,
    message: "Receipt Note saved successfully",
    data: receiptNote,
  });
});

const getReceiptNotes = catchAsync(async (req, res) => {
  const filter = { active: true };

  if (req.query.dateFrom || req.query.dateTo) {
    filter.createdAt = {};
    if (req.query.dateFrom) filter.createdAt.$gte = new Date(`${req.query.dateFrom}T00:00:00`);
    if (req.query.dateTo) filter.createdAt.$lte = new Date(`${req.query.dateTo}T23:59:59.999`);
  }

  if (req.query.search) {
    const search = String(req.query.search).trim();
    filter.$or = [
      { partyName: { $regex: search, $options: "i" } },
      { voucherNumber: { $regex: search, $options: "i" } },
      { supplierInvoiceNumber: { $regex: search, $options: "i" } },
    ];
  }

  const receiptNotes = await ReceiptNote.find(filter).sort({ createdAt: -1 }).lean();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Receipt Notes fetched successfully",
    count: receiptNotes.length,
    data: receiptNotes,
  });
});

const getReceiptNoteById = catchAsync(async (req, res, next) => {
  const receiptNote = await ReceiptNote.findById(req.params.id);
  if (!receiptNote || !receiptNote.active) return next(new ErrorHandler("Receipt Note not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Receipt Note fetched successfully",
    data: receiptNote,
  });
});

const updateReceiptNote = catchAsync(async (req, res, next) => {
  const receiptNote = await ReceiptNote.findById(req.params.id);
  if (!receiptNote || !receiptNote.active) return next(new ErrorHandler("Receipt Note not found", 404));

  const partyName = String(req.body.partyName || "").trim();
  if (!partyName) return next(new ErrorHandler("Party Name is required", 400));
  if (!Array.isArray(req.body.items) || req.body.items.length === 0) {
    return next(new ErrorHandler("At least one item is required", 400));
  }

  const interstate = Boolean(req.body.interstate);
  const { items, totals } = buildComputedItemsAndTotals(req.body.items, interstate);
  if (items.some((item) => !item.itemName)) {
    return next(new ErrorHandler("Every item requires a name", 400));
  }

  receiptNote.supplierInvoiceNumber = String(req.body.supplierInvoiceNumber || "").trim();
  receiptNote.invoiceDate = req.body.invoiceDate || undefined;
  receiptNote.partyName = partyName;
  receiptNote.gstNumber = String(req.body.gstNumber || "").trim().toUpperCase();
  receiptNote.address = String(req.body.address || "").trim();
  receiptNote.state = String(req.body.state || "").trim();
  receiptNote.stateCode = String(req.body.stateCode || "").trim();
  receiptNote.pincode = String(req.body.pincode || "").trim();
  receiptNote.contactNumber = String(req.body.contactNumber || "").trim();
  receiptNote.interstate = interstate;
  receiptNote.items = items;
  Object.assign(receiptNote, totals);
  // voucherNumber is never changed on edit — it is the permanent accounting reference.
  receiptNote.editLog = receiptNote.editLog || [];
  receiptNote.editLog.push({ at: new Date(), by: String(req.user?.name || req.body.editedBy || "").trim(), summary: "Edited" });

  await receiptNote.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Receipt Note updated successfully",
    data: receiptNote,
  });
});

const cancelReceiptNote = catchAsync(async (req, res, next) => {
  const receiptNote = await ReceiptNote.findById(req.params.id);
  if (!receiptNote || !receiptNote.active) return next(new ErrorHandler("Receipt Note not found", 404));
  if (receiptNote.status === 'cancelled') return next(new ErrorHandler("Receipt Note is already cancelled", 400));

  receiptNote.status = 'cancelled';
  receiptNote.cancelledBy = String(req.user?.name || "").trim();
  receiptNote.cancelledAt = new Date();
  receiptNote.editLog = receiptNote.editLog || [];
  receiptNote.editLog.push({ at: new Date(), by: String(req.user?.name || "").trim(), summary: "Cancelled" });

  await receiptNote.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Receipt Note cancelled successfully",
    data: receiptNote,
  });
});

// Returns the most recent party details keyed once per distinct party (by GST number, falling
// back to contact number, falling back to party name) so the entry form can autocomplete/auto-fill
// Party Name/GST Number/Address/Contact Number for a supplier that has been entered before —
// deliberately NOT a managed master/CRUD list, just a lookup over history (per user request).
const getReceiptNoteParties = catchAsync(async (req, res) => {
  const receiptNotes = await ReceiptNote.find({ active: true })
    .sort({ createdAt: -1 })
    .select("partyName gstNumber address state stateCode pincode contactNumber interstate")
    .lean();

  const seen = new Map();
  for (const entry of receiptNotes) {
    const key = (entry.gstNumber || entry.contactNumber || entry.partyName || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.set(key, {
      partyName: entry.partyName || "",
      gstNumber: entry.gstNumber || "",
      address: entry.address || "",
      state: entry.state || "",
      stateCode: entry.stateCode || "",
      pincode: entry.pincode || "",
      contactNumber: entry.contactNumber || "",
      interstate: Boolean(entry.interstate),
    });
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Parties fetched successfully",
    data: Array.from(seen.values()),
  });
});

module.exports = {
  // Shared with receiptNoteImportController.js
  buildComputedItemsAndTotals,
  getNextVoucherNumber,
  createReceiptNote,
  getReceiptNotes,
  getReceiptNoteById,
  updateReceiptNote,
  cancelReceiptNote,
  getReceiptNoteParties,
};
