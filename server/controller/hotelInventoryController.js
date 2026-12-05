const HotelInventoryStock = require("../models/hotel/HotelInventoryStock");
const HotelInventoryUsage = require("../models/hotel/HotelInventoryUsage");
const HotelInventoryItem  = require("../models/hotel/HotelInventoryItem");
const catchAsync   = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");

const ok = (res, data, statusCode = 200) => res.status(statusCode).json({ success: true, ...data });

// Returns the most recent (active) ledger row for each item, keyed by inventoryItem id.
async function latestLedgerRowsByItem(itemIds) {
  const rows = await HotelInventoryStock.find({ inventoryItem: { $in: itemIds } })
    .sort({ date: -1, createdAt: -1 })
    .lean();
  const map = {};
  rows.forEach((row) => {
    const key = String(row.inventoryItem);
    if (!map[key]) map[key] = row; // first hit per item is the latest (already sorted desc)
  });
  return map;
}

// ── GET /inventory/stock ──────────────────────────────────────────────────────
// Returns all active items with their current (latest ledger batch) stock levels.
exports.getStock = catchAsync(async (req, res) => {
  const items = await HotelInventoryItem.find({ active: true }).sort({ category: 1, name: 1 }).lean();
  const latestMap = await latestLedgerRowsByItem(items.map((i) => i._id));

  const result = items.map((item) => {
    const row = latestMap[String(item._id)] || {};
    return {
      inventoryItem: item,
      currentStock:  row.currentStock  ?? 0,
      openingStock:  row.openingStock  ?? 0,
      consumedQty:   row.consumedQty   ?? 0,
      chargedQty:    row.chargedQty    ?? 0,
      lastAddedAt:   row.date          || null,
      _id:           row._id           || null,
    };
  });

  ok(res, { stock: result });
});

// ── POST /inventory/stock/add ─────────────────────────────────────────────────
// Adds a new dated stock batch for one item. openingStock for the new batch =
// the previous active batch's currentStock + the qty just added (see model comment).
// body: { itemId, qty, date, addedBy }
exports.addStock = catchAsync(async (req, res) => {
  const { itemId, qty, date, addedBy } = req.body;
  if (!itemId)                throw new ErrorHandler("itemId is required", 400);
  const addQty = Number(qty) || 0;
  if (addQty <= 0)             throw new ErrorHandler("qty must be greater than 0", 400);

  const previous = await HotelInventoryStock.findOne({ inventoryItem: itemId }).sort({ date: -1, createdAt: -1 });
  const baseline = previous?.currentStock || 0;
  const opening  = baseline + addQty;

  const batch = await HotelInventoryStock.create({
    inventoryItem: itemId,
    date:          date ? new Date(date) : new Date(),
    openingStock:  opening,
    consumedQty:   0,
    chargedQty:    0,
    currentStock:  opening,
    addedBy:       addedBy || "",
  });

  ok(res, { batch }, 201);
});

// ── POST /inventory/checkout-usage ────────────────────────────────────────────
// Single-step replacement for the old Issue Items + Room Inspection flow — recorded
// once, at checkout, before the bill is finalized. For each item: decrements stock
// (consumed items and not-consumed/charged items both leave the shelf), and returns
// a `charges` array (name/amount/gstRate) for any not-consumed item with a price > 0,
// so the caller can append them as Other Services on the SAME bill via the existing
// PATCH /bookings/:id/other-services?append=true endpoint.
// body: { bookingId, roomId, roomNumber, guestName, checkedBy, items: [{ inventoryItemId, itemName, qty, consumed }] }
exports.recordCheckoutUsage = catchAsync(async (req, res) => {
  const { bookingId, roomId, roomNumber, guestName, checkedBy, items } = req.body;
  if (!roomId)             throw new ErrorHandler("roomId is required", 400);
  if (!checkedBy?.trim())  throw new ErrorHandler("checkedBy is required", 400);
  if (!Array.isArray(items)) throw new ErrorHandler("items array is required", 400);

  const validItems = items.filter((it) => Number(it.qty) > 0);
  if (validItems.length === 0) {
    ok(res, { usage: null, charges: [] }, 201);
    return;
  }

  const itemDocs = await HotelInventoryItem.find({ _id: { $in: validItems.map((it) => it.inventoryItemId) } }).lean();
  const itemMap  = {};
  itemDocs.forEach((doc) => { itemMap[String(doc._id)] = doc; });

  const usageItems = validItems.map((it) => {
    const qty      = Number(it.qty);
    const consumed = it.consumed !== false;
    const itemDoc  = itemMap[String(it.inventoryItemId)];
    const unitPrice = Number(itemDoc?.price) || 0;
    const chargeAmount = !consumed ? Math.round(unitPrice * qty * 100) / 100 : 0;
    return {
      inventoryItem: it.inventoryItemId,
      itemName:      it.itemName || itemDoc?.name || "",
      qty, consumed, unitPrice, chargeAmount,
    };
  });

  const usage = await HotelInventoryUsage.create({
    booking:    bookingId || undefined,
    room:       roomId,
    roomNumber: roomNumber || "",
    guestName:  guestName  || "",
    checkedBy:  checkedBy.trim(),
    items:      usageItems,
  });

  // Decrement stock for every item — consumed and charged both leave the shelf.
  for (const it of usageItems) {
    let row = await HotelInventoryStock.findOne({ inventoryItem: it.inventoryItem }).sort({ date: -1, createdAt: -1 });
    if (!row) {
      row = await HotelInventoryStock.create({
        inventoryItem: it.inventoryItem, date: new Date(),
        openingStock: 0, consumedQty: 0, chargedQty: 0, currentStock: 0,
      });
    }
    const inc = it.consumed ? { consumedQty: it.qty } : { chargedQty: it.qty };
    await HotelInventoryStock.updateOne({ _id: row._id }, { $inc: { ...inc, currentStock: -it.qty } });
  }

  // Items the guest is billed for — price 0 (complimentary consumables) never appears here.
  const charges = usageItems
    .filter((it) => !it.consumed && it.chargeAmount > 0)
    .map((it) => {
      const itemDoc = itemMap[String(it.inventoryItem)];
      return {
        serviceName: it.itemName,
        description: "Not consumed — item charge",
        amount:      it.chargeAmount,
        gstRate:     itemDoc?.gstRate || 18,
        roomNumber:  roomNumber || "",
      };
    });

  ok(res, { usage, charges }, 201);
});

// ── GET /inventory/booking-usage?bookingId=&roomId= ───────────────────────────
// Per-stay running total — how much of each item is already in the room for THIS
// guest, combining two sources (added 2026-11-18, extended same day after user
// pointed out the restock baseline was missing):
//   1. Housekeeping's latest Item Assignment restock for this room (bookingId: null,
//      done right before this guest checked in — physically already placed in the
//      room, so it must count even though it predates this booking).
//   2. This booking's own mid-stay "Add Inventory Item" guest-request additions.
// Checkout's Item Check is NOT included — it hasn't happened yet for an occupied room.
// Returns `totals` { [inventoryItemId]: combinedQty } and `history` (chronological,
// each entry tagged with who did it and which source) for display in a history log.
exports.getBookingUsage = catchAsync(async (req, res) => {
  const { bookingId, roomId } = req.query;
  const totals  = {};
  const history = [];

  const addToHistory = (rec, source) => {
    rec.items.forEach((it) => {
      if (!it.consumed) return;
      const key = String(it.inventoryItem);
      totals[key] = (totals[key] || 0) + Number(it.qty || 0);
      history.push({
        itemId:    key,
        itemName:  it.itemName,
        qty:       it.qty,
        checkedBy: rec.checkedBy,
        checkedAt: rec.checkedAt,
        source,
      });
    });
  };

  if (roomId) {
    // Mongo treats { booking: null } as "field is null OR absent" — matches the
    // restock rows created with `booking: bookingId || undefined` (field omitted).
    const latestRestock = await HotelInventoryUsage.findOne({ room: roomId, booking: null })
      .sort({ checkedAt: -1 })
      .lean();
    if (latestRestock) addToHistory(latestRestock, "restock");
  }

  if (bookingId) {
    const usageRecords = await HotelInventoryUsage.find({ booking: bookingId }).sort({ checkedAt: 1 }).lean();
    usageRecords.forEach((rec) => addToHistory(rec, "guest-request"));
  }

  history.sort((a, b) => new Date(a.checkedAt) - new Date(b.checkedAt));
  ok(res, { totals, history });
});

// ── GET /inventory/report ─────────────────────────────────────────────────────
// Query: ?from=YYYY-MM-DD&to=YYYY-MM-DD
// Returns one row PER STOCK BATCH (dated) that falls in range + charged-item detail rows for
// the date range. Every active item still appears at least once even if it has no batch in
// range (or ever) — via a zero/latest-known fallback row — so a freshly-configured item list
// isn't invisible just because "Add Stock" hasn't been used yet.
exports.getInventoryReport = catchAsync(async (req, res) => {
  const { from, to } = req.query;

  // from/to are plain "YYYY-MM-DD" strings — istDayStart/istDayEnd convert them to the correct
  // IST calendar-day boundary (a naive new Date(from) treats it as a UTC day, which starts 5.5h
  // before the true IST day and drops early-morning records from single-day reports).
  const dateFilter = {};
  if (from) dateFilter.$gte = istDayStart(from);
  if (to)   dateFilter.$lte = istDayEnd(to);
  const hasDateFilter = Object.keys(dateFilter).length > 0;

  const items = await HotelInventoryItem.find({ active: true }).sort({ category: 1, name: 1 }).lean();
  const allLedgerRows = await HotelInventoryStock.find({ inventoryItem: { $in: items.map((i) => i._id) } })
    .sort({ date: -1 })
    .lean();

  const rowsByItem = {};
  allLedgerRows.forEach((row) => {
    const key = String(row.inventoryItem);
    if (!rowsByItem[key]) rowsByItem[key] = [];
    rowsByItem[key].push(row);
  });

  const stockSummary = [];
  items.forEach((item) => {
    const itemRows = rowsByItem[String(item._id)] || [];
    const inRange = hasDateFilter
      ? itemRows.filter((r) => r.date >= dateFilter.$gte && r.date <= dateFilter.$lte)
      : itemRows;

    if (inRange.length > 0) {
      inRange.forEach((row) => stockSummary.push({
        batchId:      row._id,
        date:         row.date,
        itemId:       item._id,
        name:         item.name,
        category:     item.category,
        unit:         item.unit,
        openingStock: row.openingStock,
        issued:       row.consumedQty,
        missing:      row.chargedQty,
        currentStock: row.currentStock,
      }));
    } else {
      // No batch in range — fall back to the latest batch ever (for a real currentStock) or
      // zeros if none exists at all, so the item still shows up in the list.
      const latest = itemRows[0];
      stockSummary.push({
        batchId:      latest?._id || null,
        date:         null,
        itemId:       item._id,
        name:         item.name,
        category:     item.category,
        unit:         item.unit,
        openingStock: latest?.openingStock ?? 0,
        issued:       latest?.consumedQty  ?? 0,
        missing:      latest?.chargedQty   ?? 0,
        currentStock: latest?.currentStock ?? 0,
      });
    }
  });

  const usageRecords = await HotelInventoryUsage.find(
    hasDateFilter ? { checkedAt: dateFilter } : {}
  ).sort({ checkedAt: -1 }).lean();

  const chargedRows = [];
  const historyByItem = {};
  usageRecords.forEach((rec) => {
    rec.items.forEach((it) => {
      if (!it.consumed && it.chargeAmount > 0) {
        chargedRows.push({
          date:         rec.checkedAt,
          roomNumber:   rec.roomNumber,
          guestName:    rec.guestName,
          itemName:     it.itemName,
          qty:          it.qty,
          chargeAmount: it.chargeAmount,
          checkedBy:    rec.checkedBy,
        });
      }
      const key = String(it.inventoryItem);
      if (!historyByItem[key]) historyByItem[key] = [];
      historyByItem[key].push({
        date:       rec.checkedAt,
        roomNumber: rec.roomNumber,
        qty:        it.qty,
        consumed:   it.consumed,
        checkedBy:  rec.checkedBy,
      });
    });
  });

  ok(res, { stockSummary, chargedRows, historyByItem });
});
