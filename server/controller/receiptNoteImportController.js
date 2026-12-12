const ReceiptNote = require("../models/ReceiptNote");
const StockItemMaster = require("../models/StockItemMaster");
const UnitMaster = require("../models/UnitMaster");
const ItemTypeMaster = require("../models/ItemTypeMaster");
const LocationMaster = require("../models/LocationMaster");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { buildComputedItemsAndTotals, getNextVoucherNumber } = require("./receiptNoteController");
const { MAX_ROWS, planReceiptNotes } = require("../utils/receiptNoteExcelImport");

const asMap = (docs) => new Map(docs.map((doc) => [doc.name.trim().toLowerCase().replace(/\s+/g, " "), doc.name]));

// Receipt Note (Purchase) Excel Import (Super Admin switch menuExcelImportEnabled). The sheet is read in
// the browser: one row is one item line, and rows with the same Party and Invoice No become one Receipt
// Note. Each invoice is saved whole or not at all. An invoice already in Receipt Notes (same party and
// invoice number) is skipped. Amounts and GST are worked out again here, as when a note is entered by hand.
const importReceiptNotes = catchAsync(async (req, res, next) => {
  const rows = req.body.rows;
  if (!Array.isArray(rows) || !rows.length) return next(new ErrorHandler("The sheet has no purchase rows", 400));
  if (rows.length > MAX_ROWS) return next(new ErrorHandler(`Import at most ${MAX_ROWS} rows at a time. This file has ${rows.length}`, 400));

  const [existing, units, itemTypes, locations, stockItems] = await Promise.all([
    ReceiptNote.find({ active: true, status: { $ne: "cancelled" } }).select("partyName supplierInvoiceNumber").lean(),
    UnitMaster.find({ active: true }).select("name").lean(),
    ItemTypeMaster.find({ active: true }).select("name").lean(),
    LocationMaster.find({ active: true }).select("name").lean(),
    StockItemMaster.find({ active: true }).select("name").lean(),
  ]);

  const { invoices, skipped, errors } = planReceiptNotes(rows.map((row) => row || {}), existing, {
    units: asMap(units),
    itemTypes: asMap(itemTypes),
    locations: asMap(locations),
  });

  // `preview` saves nothing and draws no voucher number: it returns what an import would add.
  const preview = req.body.preview === true;
  const notes = [];
  const failed = [];
  for (const invoice of invoices) {
    try {
      const { items, totals } = buildComputedItemsAndTotals(invoice.items, invoice.header.interstate);
      if (preview) {
        notes.push({
          party: invoice.party,
          invoiceNo: invoice.invoiceNo,
          grandTotal: totals.grandTotal,
          lines: items.map((i) => ({ name: i.itemName, category: i.category, subCategory: i.subCategory || "", quantity: i.quantity, unit: i.unit, rate: i.rate, total: i.totalAmount })),
        });
        continue;
      }
      const note = await ReceiptNote.create({
        voucherNumber: await getNextVoucherNumber(), // drawn only after the invoice passed every check
        supplierInvoiceNumber: invoice.invoiceNo,
        invoiceDate: invoice.header.invoiceDate,
        partyName: invoice.party,
        gstNumber: invoice.header.gstNumber,
        address: invoice.header.address,
        state: invoice.header.state,
        stateCode: invoice.header.stateCode,
        pincode: invoice.header.pincode,
        contactNumber: invoice.header.contactNumber,
        interstate: invoice.header.interstate,
        items,
        ...totals,
        createdBy: String(req.user?.name || "").trim(),
      });
      notes.push({ voucherNumber: note.voucherNumber, party: invoice.party, invoiceNo: invoice.invoiceNo, items: items.length, grandTotal: totals.grandTotal });
    } catch (error) {
      console.error(`[receiptNoteImport] ${invoice.party} ${invoice.invoiceNo} was not saved:`, error.message);
      failed.push({ row: invoice.firstRow, party: invoice.party, invoiceNo: invoice.invoiceNo, reason: "This invoice could not be saved. Check Receipt Notes and import it again." });
    }
  }

  // Items not in the Stock Item Master are still saved (Receipt Note item names are free text); the
  // sheet writer is told so a spelling mistake does not go unnoticed.
  const known = new Set(stockItems.map((item) => item.name.trim().toLowerCase()));
  const warnings = [];
  if (known.size) {
    const seen = new Set();
    for (const invoice of invoices.filter((entry) => notes.some((note) => note.invoiceNo === entry.invoiceNo && note.party === entry.party))) {
      for (const item of invoice.items) {
        const name = item.itemName.toLowerCase();
        if (known.has(name) || seen.has(name)) continue;
        seen.add(name);
        warnings.push({ row: invoice.firstRow, name: item.itemName, reason: preview ? "Not in the Stock Item Master" : "Saved, but this item is not in the Stock Item Master" });
      }
    }
  }

  const asEntry = (item) => ({ row: item.row, name: `${item.party} / ${item.invoiceNo}`, reason: item.reason });
  res.status(200).json({
    success: true,
    status: 200,
    message: "Import finished",
    data: {
      addedCount: preview ? 0 : notes.length,
      notes: preview ? [] : notes,
      ...(preview && { invoices: notes }),
      skipped: skipped.map(asEntry),
      errors: [...errors, ...failed].map(asEntry),
      warnings,
    },
  });
});

module.exports = { importReceiptNotes };
