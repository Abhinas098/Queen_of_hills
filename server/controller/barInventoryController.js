const mongoose = require("mongoose");
const BarItem = require("../models/BarItem");
const BarReceiptNote = require("../models/BarReceiptNote");
const BarMenuLink = require("../models/BarMenuLink");
const MenuItem = require("../models/MenuItem");
const BarStockEntry = require("../models/BarStockEntry");
const BarStockCount = require("../models/BarStockCount");
const BillSequence = require("../models/BillSequence");
const InventoryTransferRequest = require("../models/InventoryTransferRequest");
const { loadActiveBarReceipts } = require("../utils/barTransferReceipts");
const { loadBarSales, loadBarSalesData } = require("../utils/barSales");
const { lockedForTenant } = require("../utils/barLock");
const { istDayEnd } = require("../utils/istDateRange");

// Stock is worked out from every entry at once, with no date, so an entry may not be dated after today.
const afterToday = (date) => date > istDayEnd(new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10));
const { computeBarReport } = require("../utils/barReport");
const { computeBarHistory } = require("../utils/barHistory");
const PosTransaction = require("../models/PosTransaction");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { BAR_ENTRY_TYPES, round2, computeReceiptLine, sumReceiptTotals, computeBarStock } = require("../utils/barStock");

// Only plain text and numbers are read as text; an object or array becomes "".
const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
// A real calendar day "YYYY-MM-DD" (2026-02-30 is refused), as a Date at 00:00 UTC; null otherwise.
function readDay(value) {
  const day = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? date : null;
}
// Upper limits that catch a mistyped number.
const MAX = { bottleSizeMl: 10000, bottles: 100000, ml: 10000000, money: 10000000 };
const tooLong = (value, max) => value.length > max;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isWhole = (n) => Number.isInteger(n) && n >= 0;

function send(res, status, message, data) {
  res.status(status).json({ success: true, status, message, data });
}

// ─── ITEMS ──────────────────────────────────────────────────────────────────

function readItem(body) {
  const item = {
    name: text(body.name),
    category: text(body.category),
    bottleSizeMl: Number(body.bottleSizeMl),
    reorderBottles: Number(body.reorderBottles || 0),
    openingBottles: Number(body.openingBottles || 0),
    openingMl: Number(body.openingMl || 0),
  };
  if (!item.name) return { error: "Item name is required" };
  if (tooLong(item.name, 150)) return { error: "Item name is too long (150 characters at most)" };
  if (tooLong(item.category, 60)) return { error: "Category is too long (60 characters at most)" };
  if (!(item.bottleSizeMl >= 1)) return { error: "Bottle size in ML is required" };
  if (!Number.isInteger(item.bottleSizeMl) || item.bottleSizeMl > MAX.bottleSizeMl) {
    return { error: `Bottle size must be a whole number of ML, at most ${MAX.bottleSizeMl}` };
  }
  if (!isWhole(item.reorderBottles)) return { error: "Low stock alert must be a whole number of bottles" };
  if (!isWhole(item.openingBottles)) return { error: "Opening bottles must be a whole number" };
  if (!(item.openingMl >= 0)) return { error: "Opening open ML cannot be negative" };
  if (item.reorderBottles > MAX.bottles || item.openingBottles > MAX.bottles) return { error: "Too many bottles" };
  if (item.openingMl > item.bottleSizeMl) return { error: "Opening open ML cannot be more than one bottle" };
  return { item };
}

// One item per name and bottle size, ignoring letter case.
function findSameItem({ name, bottleSizeMl }, ignoreId) {
  const filter = { name: { $regex: `^${escapeRegex(name)}$`, $options: "i" }, bottleSizeMl };
  if (ignoreId) filter._id = { $ne: ignoreId };
  return BarItem.findOne(filter).lean();
}

const getItems = catchAsync(async (req, res) => {
  const items = await BarItem.find().sort({ name: 1, bottleSizeMl: 1 }).lean();
  send(res, 200, "Bar items fetched successfully", items);
});

const createItem = catchAsync(async (req, res, next) => {
  const { item, error } = readItem(req.body);
  if (error) return next(new ErrorHandler(error, 400));
  if (await findSameItem(item)) return next(new ErrorHandler("This item with this bottle size already exists", 400));
  send(res, 201, "Bar item added successfully", await BarItem.create(item));
});

const updateItem = catchAsync(async (req, res, next) => {
  const existing = await BarItem.findById(req.params.id);
  if (!existing) return next(new ErrorHandler("Bar item not found", 404));
  const { item, error } = readItem(req.body);
  if (error) return next(new ErrorHandler(error, 400));
  if (await findSameItem(item, existing._id)) return next(new ErrorHandler("This item with this bottle size already exists", 400));

  // A physical count replaces the opening stock, so it can no longer change.
  if (item.openingBottles !== existing.openingBottles || item.openingMl !== existing.openingMl) {
    if (await BarStockCount.exists({ status: "active", barItem: existing._id })) {
      return next(new ErrorHandler("Opening stock cannot change after a physical count. Enter a new count instead.", 400));
    }
  }

  // Bottles already counted would change their ML if the size changed.
  if (item.bottleSizeMl !== existing.bottleSizeMl) {
    const received =
      (await BarReceiptNote.exists({ status: "active", "items.barItem": existing._id })) ||
      (await InventoryTransferRequest.exists({ toInventory: "bar", status: "confirmed", "items.barItem": existing._id }));
    const linked = await BarMenuLink.exists({ barItem: existing._id });
    const entered = await BarStockEntry.exists({ status: "active", barItem: existing._id });
    const countedBefore = await BarStockCount.exists({ status: "active", barItem: existing._id });
    if (received || linked || entered || countedBefore || existing.openingBottles > 0 || existing.openingMl > 0) {
      return next(new ErrorHandler("Bottle size cannot change once the item has stock or a menu link. Add a new item for the other size.", 400));
    }
  }

  Object.assign(existing, item);
  if (typeof req.body.active === "boolean") existing.active = req.body.active;
  await existing.save();
  send(res, 200, "Bar item updated successfully", existing);
});

// ─── STOCK ──────────────────────────────────────────────────────────────────

// Balance of the given items, or of every item.
async function loadStock(req, itemFilter = {}) {
  const [items, receipts, sales, entries, counts] = await Promise.all([
    BarItem.find(itemFilter).sort({ name: 1, bottleSizeMl: 1 }).lean(),
    loadActiveBarReceipts("items.barItem items.bottles"),
    loadBarSales(req),
    BarStockEntry.find({ status: "active" }).select("barItem bottles ml").lean(),
    BarStockCount.find({ status: "active" }).select("barItem countedBottles countedMl baseline createdAt").lean(),
  ]);
  return computeBarStock(items, receipts, sales, entries, counts);
}

const getStock = catchAsync(async (req, res) => {
  // A switched-off item stays listed while it still has stock, or is short.
  const rows = (await loadStock(req)).filter((row) => row.active || row.totalMl !== 0);
  send(res, 200, "Bar stock fetched successfully", rows);
});

// ─── BREAKAGE, WASTAGE AND OTHER ENTRIES ────────────────────────────────────

const getEntries = catchAsync(async (req, res) => {
  const entries = await BarStockEntry.find().sort({ date: -1, createdAt: -1 }).lean();
  send(res, 200, "Bar stock entries fetched successfully", entries);
});

const createEntry = catchAsync(lockedForTenant(async (req, res, next) => {
  const { barItem, type } = req.body;
  const bottles = Number(req.body.bottles || 0);
  const ml = Number(req.body.ml || 0);
  const reason = text(req.body.reason);
  const date = readDay(req.body.date);
  const fail = (message) => next(new ErrorHandler(message, 400));

  if (!mongoose.Types.ObjectId.isValid(barItem)) return fail("Select a bar item");
  if (!BAR_ENTRY_TYPES.includes(type)) return fail("Select the entry type");
  if (!isWhole(bottles)) return fail("Sealed bottles must be a whole number");
  if (!(ml >= 0)) return fail("ML cannot be negative");
  if (!bottles && !ml) return fail("Enter the sealed bottles or the ML");
  if (type === "return" && ml) return fail("Only sealed bottles can be returned to the supplier");
  if (bottles > MAX.bottles || ml > MAX.ml) return fail("The quantity is too large");
  if (!reason) return fail("Reason is required");
  if (tooLong(reason, 300)) return fail("Reason is too long (300 characters at most)");
  if (!date) return fail("Enter a valid date");
  if (afterToday(date)) return fail("Date cannot be after today");

  const [stock] = await loadStock(req, { _id: barItem });
  if (!stock) return fail("Bar item not found");
  // A manual entry may not take more than is there; this catches a mistyped number.
  const sealed = Math.max(0, stock.sealedBottles);
  if (bottles > sealed) return fail(`Only ${sealed} sealed bottles are in stock`);
  const looseMl = round2(stock.totalMl - bottles * stock.bottleSizeMl);
  if (ml > looseMl) return fail(`Only ${Math.max(0, looseMl)} ML are in stock`);

  const entry = await BarStockEntry.create({
    barItem,
    itemName: stock.name,
    bottleSizeMl: stock.bottleSizeMl,
    type,
    bottles,
    ml,
    reason,
    date,
    createdBy: text(req.user?.name),
  });
  send(res, 201, "Entry saved successfully", entry);
}));

const cancelEntry = catchAsync(async (req, res, next) => {
  const entry = await BarStockEntry.findOneAndUpdate(
    { _id: req.params.id, status: "active" },
    { $set: { status: "cancelled", cancelledBy: text(req.user?.name), cancelledAt: new Date() } },
    { new: true }
  );
  if (!entry) return next(new ErrorHandler("Entry not found or already cancelled", 404));
  send(res, 200, "Entry cancelled successfully", entry);
});

// ─── PHYSICAL COUNT ─────────────────────────────────────────────────────────

const getCounts = catchAsync(async (req, res) => {
  const counts = await BarStockCount.find().sort({ createdAt: -1, itemName: 1 }).select("-baseline").lean();
  send(res, 200, "Bar stock counts fetched successfully", counts);
});

// Saves a count of one or more items. Items left out keep their stock as it is.
const createCounts = catchAsync(lockedForTenant(async (req, res, next) => {
  const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
  if (tooLong(text(req.body.note), 300)) return next(new ErrorHandler("Note is too long (300 characters at most)", 400));
  const fail = (message) => next(new ErrorHandler(message, 400));
  if (!lines.length) return fail("Enter the count of at least one item");
  const ids = lines.map((line) => String(line?.barItem || ""));
  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) return fail("Select a bar item on every line");
  if (new Set(ids).size !== ids.length) return fail("An item is listed twice");

  const stock = new Map((await loadStock(req, { _id: { $in: ids } })).map((row) => [String(row._id), row]));
  const docs = [];
  for (let i = 0; i < lines.length; i += 1) {
    const row = stock.get(ids[i]);
    if (!row) return fail("Bar item not found");
    const countedBottles = Number(lines[i].bottles || 0);
    const countedMl = Number(lines[i].ml || 0);
    if (!isWhole(countedBottles)) return fail(`${row.name}: sealed bottles must be a whole number`);
    if (!(countedMl >= 0)) return fail(`${row.name}: ML cannot be negative`);
    if (countedBottles > MAX.bottles || countedMl > MAX.ml) return fail(`${row.name}: the count is too large`);
    docs.push({
      barItem: row._id,
      itemName: row.name,
      bottleSizeMl: row.bottleSizeMl,
      systemBottles: row.sealedBottles,
      systemMl: row.openMl,
      countedBottles,
      countedMl,
      diffMl: round2(countedBottles * row.bottleSizeMl + countedMl - row.totalMl),
      baseline: {
        receivedBottles: row.receivedBottles,
        bottlesSold: row.bottlesSold,
        pegMl: row.pegMl,
        removedBottles: row.removedBottles,
        removedMl: row.removedMl,
      },
      note: text(req.body.note),
      createdBy: text(req.user?.name),
    });
  }
  send(res, 201, "Physical count saved successfully", await BarStockCount.insertMany(docs));
}));

// Only the latest count of an item can be cancelled; later differences are worked out from it.
const cancelCount = catchAsync(async (req, res, next) => {
  const count = await BarStockCount.findOne({ _id: req.params.id, status: "active" });
  if (!count) return next(new ErrorHandler("Count not found or already cancelled", 404));
  const later = await BarStockCount.exists({ status: "active", barItem: count.barItem, createdAt: { $gt: count.createdAt } });
  if (later) return next(new ErrorHandler("Cancel the later count of this item first", 400));
  count.status = "cancelled";
  count.cancelledBy = text(req.user?.name);
  count.cancelledAt = new Date();
  await count.save();
  send(res, 200, "Count cancelled successfully", count);
});

// ─── REPORT ─────────────────────────────────────────────────────────────────

function readRange(query) {
  const from = text(query.from);
  const to = text(query.to);
  return readDay(from) && readDay(to) && from <= to ? { from, to } : null;
}

// Everything the period report and the item history are worked out from.
async function loadMovements(req) {
  const [receipts, salesData, entries, counts] = await Promise.all([
    loadActiveBarReceipts("voucherNumber supplierName invoiceDate createdAt items.barItem items.bottles"),
    loadBarSalesData(req),
    BarStockEntry.find({ status: "active" }).select("barItem type bottles ml reason date createdAt").lean(),
    BarStockCount.find({ status: "active" }).select("barItem diffMl note createdAt").lean(),
  ]);
  return { receipts, ...salesData, entries, counts };
}

const getReport = catchAsync(async (req, res, next) => {
  const range = readRange(req.query);
  if (!range) return next(new ErrorHandler("Select a valid date range", 400));

  const [items, movements] = await Promise.all([BarItem.find().sort({ name: 1, bottleSizeMl: 1 }).lean(), loadMovements(req)]);
  send(res, 200, "Bar stock report fetched successfully", computeBarReport({ items, ...movements, ...range }));
});

// Bill number of each order, for the sales in an item history.
async function billNumbers(orderIds) {
  const wanted = new Set(orderIds);
  if (!wanted.size) return new Map();
  const bills = await PosTransaction.find({
    status: { $ne: "void" },
    $or: [{ order: { $in: orderIds } }, { orders: { $in: orderIds } }],
  })
    .select("billNo order orders")
    .lean();

  const byOrder = new Map();
  for (const bill of bills) {
    for (const orderId of [bill.order, ...(bill.orders || [])].map(String)) {
      if (!wanted.has(orderId) || !bill.billNo) continue;
      // A split bill gives one order several numbers.
      const numbers = byOrder.get(orderId) || new Set();
      byOrder.set(orderId, numbers.add(bill.billNo));
    }
  }
  return new Map([...byOrder].map(([orderId, numbers]) => [orderId, [...numbers].join(", ")]));
}

const getItemHistory = catchAsync(async (req, res, next) => {
  const range = readRange(req.query);
  if (!range) return next(new ErrorHandler("Select a valid date range", 400));
  if (!mongoose.Types.ObjectId.isValid(req.query.item)) return next(new ErrorHandler("Select a bar item", 400));

  const [item, movements] = await Promise.all([BarItem.findById(req.query.item).lean(), loadMovements(req)]);
  if (!item) return next(new ErrorHandler("Bar item not found", 404));

  const history = computeBarHistory({ item, ...movements, ...range });
  const bills = await billNumbers([...new Set(history.rows.map((row) => row.orderId).filter(Boolean))]);
  history.rows = history.rows.map((row) => ({ ...row, billNo: bills.get(row.orderId) || "" }));
  send(res, 200, "Bar item history fetched successfully", history);
});

// ─── MENU LINKS ─────────────────────────────────────────────────────────────

// Bar menu items with their rate names, for the link form. "Bar" is a category containing "bar", the
// same rule the bill uses to tax a line as a bar item.
const getMenuOptions = catchAsync(async (req, res) => {
  const menuItems = await MenuItem.find({ isActive: true, isCombo: { $ne: true }, category: /bar/i })
    .select("name categoryLabel rateOptions")
    .populate({ path: "rateOptions.category", select: "name" })
    .sort({ name: 1 })
    .lean();
  const options = menuItems.map((item) => ({
    _id: item._id,
    name: item.name,
    category: item.categoryLabel || "",
    rates: (item.rateOptions || []).map((option) => option.category?.name).filter(Boolean),
  }));
  send(res, 200, "Menu items fetched successfully", options);
});

const getLinks = catchAsync(async (req, res) => {
  const links = await BarMenuLink.find({ effectiveTo: null })
    .populate({ path: "barItem", select: "name bottleSizeMl" })
    .sort({ menuItemName: 1, rateLabel: 1 })
    .lean();
  send(res, 200, "Menu links fetched successfully", links);
});

// Adds a link. An earlier link of the same menu item and rate is closed from this moment.
const createLink = catchAsync(lockedForTenant(async (req, res, next) => {
  const { menuItem, barItem, use } = req.body;
  const rateLabel = text(req.body.rateLabel);
  const qty = Number(req.body.qty);
  if (!mongoose.Types.ObjectId.isValid(menuItem)) return next(new ErrorHandler("Select a menu item", 400));
  if (!mongoose.Types.ObjectId.isValid(barItem)) return next(new ErrorHandler("Select a bar item", 400));
  if (use !== "ml" && use !== "bottle") return next(new ErrorHandler("Choose ML or full bottle", 400));
  if (req.body.rateLabel && typeof req.body.rateLabel !== "string") return next(new ErrorHandler("Rate name must be text", 400));
  if (tooLong(rateLabel, 60)) return next(new ErrorHandler("Rate name is too long (60 characters at most)", 400));
  if (qty > (use === "bottle" ? 100 : MAX.bottleSizeMl)) return next(new ErrorHandler("One sale cannot take that much", 400));
  if (!(qty > 0) || (use === "bottle" && !Number.isInteger(qty))) {
    return next(new ErrorHandler(use === "bottle" ? "Bottles must be a whole number, 1 or more" : "ML must be more than 0", 400));
  }
  const [menu, item] = await Promise.all([
    MenuItem.findById(menuItem).select("name").lean(),
    BarItem.findOne({ _id: barItem, active: true }).lean(),
  ]);
  if (!menu) return next(new ErrorHandler("Menu item not found", 404));
  if (!item) return next(new ErrorHandler("This bar item is not available", 400));

  const now = new Date();
  await BarMenuLink.updateMany(
    { menuItem, effectiveTo: null, rateLabel: { $regex: `^${escapeRegex(rateLabel)}$`, $options: "i" } },
    { $set: { effectiveTo: now } }
  );
  const link = await BarMenuLink.create({ menuItem, menuItemName: menu.name, rateLabel, barItem, use, qty, effectiveFrom: now });
  send(res, 201, "Menu link saved successfully", link);
}));

const removeLink = catchAsync(async (req, res, next) => {
  const link = await BarMenuLink.findOneAndUpdate(
    { _id: req.params.id, effectiveTo: null },
    { $set: { effectiveTo: new Date() } },
    { new: true }
  );
  if (!link) return next(new ErrorHandler("Menu link not found", 404));
  send(res, 200, "Menu link removed successfully", link);
});

// ─── RECEIPT NOTES ──────────────────────────────────────────────────────────

// e.g. "BAR-001-26-27". The financial year starts in April, in IST.
async function nextVoucherNumber() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const fyStart = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  const doc = await BillSequence.findOneAndUpdate(
    { _id: `barrcpt_${String(fyStart).slice(-2)}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `BAR-${String(doc.seq).padStart(3, "0")}-${String(fyStart).slice(-2)}-${String(fyStart + 1).slice(-2)}`;
}

async function readLines(rawLines) {
  if (!Array.isArray(rawLines) || !rawLines.length) return { error: "At least one item is required" };
  const ids = rawLines.map((line) => String(line?.barItem || ""));
  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) return { error: "Select an item on every line" };
  if (new Set(ids).size !== ids.length) return { error: "An item is listed twice. Put all its bottles on one line." };

  const items = await BarItem.find({ _id: { $in: ids }, active: true }).lean();
  const byId = new Map(items.map((item) => [String(item._id), item]));

  const lines = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i];
    const item = byId.get(ids[i]);
    const at = `Line ${i + 1}:`;
    if (!item) return { error: `${at} this item is not available` };
    const entry = {
      bottles: Number(raw.bottles),
      rate: Number(raw.rate || 0),
      discount: Number(raw.discount || 0),
      taxRate: Number(raw.taxRate || 0),
    };
    if (!isWhole(entry.bottles) || entry.bottles < 1) return { error: `${at} bottles must be a whole number, 1 or more` };
    if (!(entry.rate >= 0)) return { error: `${at} rate cannot be negative` };
    if (entry.bottles > MAX.bottles || entry.rate > MAX.money) return { error: `${at} the number is too large` };
    if (!(entry.discount >= 0 && entry.discount <= entry.bottles * entry.rate)) {
      return { error: `${at} discount cannot be more than the line value` };
    }
    if (!(entry.taxRate >= 0 && entry.taxRate <= 100)) return { error: `${at} tax % must be from 0 to 100` };
    lines.push({
      barItem: item._id,
      itemName: item.name,
      bottleSizeMl: item.bottleSizeMl,
      ...entry,
      ...computeReceiptLine(entry),
    });
  }
  return { lines };
}

const getReceiptNotes = catchAsync(async (req, res) => {
  const notes = await BarReceiptNote.find().sort({ invoiceDate: -1, createdAt: -1 }).lean();
  send(res, 200, "Bar receipt notes fetched successfully", notes);
});

const createReceiptNote = catchAsync(async (req, res, next) => {
  // With Inventory Transfer on, Bar stock comes from Main Inventory, not from its own purchases.
  if (req.tenant?.inventoryTransferEnabled === true) {
    return next(new ErrorHandler("Bar stock now comes from Main Inventory. Use Stock Requests instead of a receipt note.", 400));
  }
  const supplierName = text(req.body.supplierName);
  if (!supplierName) return next(new ErrorHandler("Supplier name is required", 400));
  if (tooLong(supplierName, 150)) return next(new ErrorHandler("Supplier name is too long (150 characters at most)", 400));
  if (tooLong(text(req.body.supplierInvoiceNumber), 60) || tooLong(text(req.body.gstNumber), 30)) {
    return next(new ErrorHandler("Invoice number or supplier number is too long", 400));
  }
  const invoiceDate = readDay(req.body.invoiceDate);
  if (!invoiceDate) return next(new ErrorHandler("Enter a valid invoice date", 400));
  if (afterToday(invoiceDate)) return next(new ErrorHandler("Invoice date cannot be after today", 400));
  const { lines, error } = await readLines(req.body.items);
  if (error) return next(new ErrorHandler(error, 400));

  // The number is drawn only after everything is valid.
  const note = await BarReceiptNote.create({
    voucherNumber: await nextVoucherNumber(),
    supplierName,
    supplierInvoiceNumber: text(req.body.supplierInvoiceNumber),
    invoiceDate,
    gstNumber: text(req.body.gstNumber).toUpperCase(),
    items: lines,
    ...sumReceiptTotals(lines),
    createdBy: text(req.user?.name),
  });
  send(res, 201, "Receipt note saved successfully", note);
});

// A wrong note is cancelled and entered again; its bottles then leave the stock.
const cancelReceiptNote = catchAsync(async (req, res, next) => {
  const note = await BarReceiptNote.findOneAndUpdate(
    { _id: req.params.id, status: "active" },
    { $set: { status: "cancelled", cancelledBy: text(req.user?.name), cancelledAt: new Date() } },
    { new: true }
  );
  if (!note) return next(new ErrorHandler("Receipt note not found or already cancelled", 404));
  send(res, 200, "Receipt note cancelled successfully", note);
});

module.exports = {
  getItems,
  createItem,
  updateItem,
  getStock,
  getEntries,
  createEntry,
  cancelEntry,
  getCounts,
  createCounts,
  cancelCount,
  getReport,
  getItemHistory,
  getMenuOptions,
  getLinks,
  createLink,
  removeLink,
  getReceiptNotes,
  createReceiptNote,
  cancelReceiptNote,
};
