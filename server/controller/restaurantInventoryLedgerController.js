const ReceiptNote = require("../models/ReceiptNote");
const RestaurantStockMovement = require("../models/RestaurantStockMovement");
const StockItemMaster = require("../models/StockItemMaster");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");

// Restaurant Inventory REAL ledger (2026-08-29, brain.md §139) — backs the Store/Allotment/
// Consumption/Reports tabs once a tenant's restaurantInventoryLedgerEnabled flag is on.
// Deliberately event-sourced: every balance below is *computed* from ReceiptNote purchases +
// RestaurantStockMovement rows on every read, never stored as a mutable running total (see
// RestaurantStockMovement.js's header comment for why — Hotel Inventory's §21.1 lesson).

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// Per-unit RATES (not money totals) need more than 2dp — a rate is converted to a per-BASE-UNIT
// figure (₹/KG becomes ₹/GM by dividing by 1000, see rateToBaseUnit below), so a perfectly normal
// ₹50/KG item becomes ₹0.05/GM, and its GST-inclusive rate (₹0.0525/GM) rounds right back down to
// ₹0.05 at 2dp — the entire GST% silently disappears from the rate, and multiplying that rounded
// rate by a large gram quantity later produces a "Value Incl. GST" identical to "Value Excl. GST"
// (real bug found 2026-09-05: a ₹50/KG, 5% GST item showed ₹400.00 for both). round6 keeps enough
// precision that the GST delta survives being multiplied out; money AMOUNTS (qty × rate) still use
// round2 at the point they're finally computed, same as before.
function round6(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}

// Stock leaving the Store for a section: an Allotment, or a confirmed Inventory Transfer to
// Kitchen/Puff/Bar (type "inventory-transfer", written by inventoryTransferController.js).
function isIssued(m) {
  return m.type === "allotment" || m.type === "inventory-transfer";
}

function normName(name) {
  return String(name || "").trim().toLowerCase();
}

// Unit conversion (2026-09-03) — every quantity is normalized to a canonical base unit (GM for
// weight, ML for volume, PCS for count) before it is ever summed. Without this, a 2 KG purchase
// and a 500 GM transfer of the same item got added as raw numbers (2 + 500 = 502) because nothing
// accounted for the fact that KG and GM aren't the same scale — a Store balance could then display
// "2 GM" for stock that was actually purchased as 2 KG (2,000 GM). Applied only where quantities
// from different entries get combined (Store/Section balance math); the Allotment/Consumption tab
// lists still show the exact unit the user typed on that row, unconverted.
const UNIT_TO_BASE = {
  kg: { base: "GM", factor: 1000 },
  gm: { base: "GM", factor: 1 },
  g: { base: "GM", factor: 1 },
  l: { base: "ML", factor: 1000 },
  ltr: { base: "ML", factor: 1000 },
  ml: { base: "ML", factor: 1 },
  pcs: { base: "PCS", factor: 1 },
};

function toBaseUnit(quantity, unit) {
  const key = String(unit || "").trim().toLowerCase();
  const spec = UNIT_TO_BASE[key];
  if (!spec) return { quantity: Number(quantity) || 0, unit: String(unit || "").trim() };
  return { quantity: (Number(quantity) || 0) * spec.factor, unit: spec.base };
}
// A per-unit rate converts the opposite way from a quantity (₹/KG -> ₹/GM means dividing, not
// multiplying) so the base-unit rate stays paired correctly with the base-unit quantity above.
function rateToBaseUnit(rate, unit) {
  const key = String(unit || "").trim().toLowerCase();
  const spec = UNIT_TO_BASE[key];
  if (!spec) return Number(rate) || 0;
  return (Number(rate) || 0) / spec.factor;
}

// Every Receipt Note item with a `location` set is a real "stock arrived here" purchase event —
// there is deliberately no separate Purchase entry screen for this ledger (agent.md-style single
// source of truth: a purchase is recorded once, on the Receipt Note, for accounting AND stock).
async function getReceiptPurchases(dateTo) {
  const filter = { active: true, status: { $ne: "cancelled" } };
  if (dateTo) filter.createdAt = { $lte: dateTo };

  const receiptNotes = await ReceiptNote.find(filter)
    .select("items invoiceDate createdAt partyName")
    .lean();

  const purchases = [];
  for (const receiptNote of receiptNotes) {
    const date = receiptNote.invoiceDate || receiptNote.createdAt;
    const partyName = String(receiptNote.partyName || "").trim();
    for (const item of receiptNote.items || []) {
      const location = String(item.location || "").trim();
      const itemName = String(item.itemName || "").trim();
      if (!location || !itemName) continue; // no location = not a stock-tracked purchase
      const norm = toBaseUnit(item.quantity, item.unit);
      purchases.push({
        itemName,
        unit: norm.unit,
        location,
        quantity: norm.quantity,
        date,
        partyName,
        category: String(item.category || "").trim(),
        gstRate: Number(item.gstRate) || 0,
        rate: round6(rateToBaseUnit(item.rate, item.unit)), // ₹ per base unit (excl. GST, round6 not round2 — see round6's own comment), paired with the base-unit quantity above
      });
    }
  }
  return purchases;
}

// Normalized (base-unit) movements — for Store/Section balance math only. The Allotment/
// Consumption tab lists query RestaurantStockMovement directly and show the raw entered unit.
async function getMovements(dateTo) {
  const filter = { active: true };
  if (dateTo) filter.date = { $lte: dateTo };
  const rows = await RestaurantStockMovement.find(filter).lean();
  return rows.map((m) => {
    const norm = toBaseUnit(m.quantity, m.unit);
    return { ...m, quantity: norm.quantity, unit: norm.unit };
  });
}

// Builds a map of "known unit" per item name (case-insensitive) — prefers the Stock Item Master's
// configured unit, falling back to whatever unit was most recently used on a purchase/movement.
async function buildUnitAndReorderMap(purchases, movements) {
  const stockItems = await StockItemMaster.find({ active: true }).select("name unit reorderLevel isLiquor").lean();
  const map = new Map(); // key: normName -> { unit, reorderLevel, isLiquor } — unit/reorderLevel already in base units
  for (const si of stockItems) {
    const norm = toBaseUnit(si.reorderLevel, si.unit); // reorderLevel is authored in the master's own `unit`
    map.set(normName(si.name), { unit: norm.unit || si.unit || "", reorderLevel: norm.quantity, isLiquor: !!si.isLiquor });
  }
  // Fill in a fallback unit for any item name not in the master, from the most recent event. Not
  // in the master at all means isLiquor is unknown — stays false (agent.md §8: never guessed true).
  const events = [...purchases, ...movements].sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const evt of events) {
    const key = normName(evt.itemName);
    if (!map.has(key) && evt.unit) map.set(key, { unit: evt.unit, reorderLevel: 0, isLiquor: false });
  }
  return map;
}

// Store-location balance for (itemName, location) as of `asOf`:
// purchased into location + transfers in - transfers out - allotments out - returns/spoilage out.
function computeStoreBalances(purchases, movements, asOf) {
  const balances = new Map(); // key: `${normName}|${location}` -> qty
  const lastDate = new Map(); // key -> latest Date affecting this row
  const displayName = new Map(); // key -> original-cased item name
  const displayLocation = new Map(); // key -> original-cased location
  const purchaseMeta = new Map(); // key -> { party, category, gstRate, date } of the latest purchase touching this row

  const touch = (itemName, location, delta, date) => {
    const key = `${normName(itemName)}|${normName(location)}`;
    balances.set(key, round2((balances.get(key) || 0) + delta));
    if (!lastDate.has(key) || new Date(date) > lastDate.get(key)) lastDate.set(key, new Date(date));
    if (!displayName.has(key)) displayName.set(key, itemName);
    if (!displayLocation.has(key)) displayLocation.set(key, location);
    return key;
  };

  // Distinct rates seen per (item, location) across every purchase, rounded to 4dp to ignore
  // float noise — surfaced as `rateVaries` below so the Allotment dialog can warn staff instead
  // of silently trusting whichever purchase happens to be latest (agent.md, 2026-09-12: reported
  // as "purchased at 11 & 12, allotment picked the wrong one" — this row's rate is always the
  // LATEST purchase's, by design, so a differently-priced earlier batch is invisible without a flag).
  const rateSet = new Map(); // key -> Set of distinct rates

  for (const p of purchases) {
    if (asOf && new Date(p.date) > asOf) continue;
    const key = touch(p.itemName, p.location, p.quantity, p.date);
    const existing = purchaseMeta.get(key);
    if (!existing || new Date(p.date) >= new Date(existing.date)) {
      purchaseMeta.set(key, { party: p.partyName, category: p.category, gstRate: p.gstRate, rate: p.rate, date: p.date });
    }
    if (p.rate != null) {
      if (!rateSet.has(key)) rateSet.set(key, new Set());
      rateSet.get(key).add(Math.round(Number(p.rate) * 10000) / 10000);
    }
  }
  for (const [key, rates] of rateSet.entries()) {
    if (rates.size > 1) purchaseMeta.set(key, { ...purchaseMeta.get(key), rateVaries: true });
  }
  for (const m of movements) {
    if (asOf && new Date(m.date) > asOf) continue;
    if (m.type === "transfer") {
      touch(m.itemName, m.toLocation, m.quantity, m.date);
      touch(m.itemName, m.fromLocation, -m.quantity, m.date);
    } else if (isIssued(m) || m.type === "return" || m.type === "spoilage") {
      touch(m.itemName, m.fromLocation, -m.quantity, m.date);
    }
    // consumption doesn't touch Store balances — it draws down a kitchen-section balance instead.
  }

  return { balances, lastDate, displayName, displayLocation, purchaseMeta };
}

// Kitchen-section balance for (itemName, section): allotted in - consumed out.
function computeSectionBalances(movements, asOf) {
  const balances = new Map(); // key: `${normName}|${section}` -> qty
  const touch = (itemName, section, delta) => {
    const key = `${normName(itemName)}|${normName(section)}`;
    balances.set(key, round2((balances.get(key) || 0) + delta));
  };
  for (const m of movements) {
    if (asOf && new Date(m.date) > asOf) continue;
    if (isIssued(m)) touch(m.itemName, m.toLocation, m.quantity);
    else if (m.type === "consumption") touch(m.itemName, m.fromLocation, -m.quantity);
  }
  return balances;
}

function resolveStatus(qty, reorderLevel) {
  if (!reorderLevel || reorderLevel <= 0) return null; // no threshold configured — show no status
  if (qty <= 0) return "critical";
  if (qty <= reorderLevel * 0.3) return "critical";
  if (qty <= reorderLevel) return "low";
  return "adequate";
}

// ─── STORE ──────────────────────────────────────────────────────────────────

const getStoreStock = catchAsync(async (req, res) => {
  const purchases = await getReceiptPurchases();
  const movements = await getMovements();
  const unitMap = await buildUnitAndReorderMap(purchases, movements);
  const { balances, lastDate, displayName, displayLocation, purchaseMeta } = computeStoreBalances(purchases, movements, null);

  const rows = Array.from(balances.entries()).map(([key, qty]) => {
    const meta = unitMap.get(key.split("|")[0]) || { unit: "", reorderLevel: 0 };
    const status = resolveStatus(qty, meta.reorderLevel);
    const pMeta = purchaseMeta.get(key) || null;
    const rateExclGst = pMeta ? pMeta.rate : null;
    const rateInclGst = pMeta ? round6(pMeta.rate * (1 + (pMeta.gstRate || 0) / 100)) : null;
    return {
      id: key,
      item: displayName.get(key),
      location: displayLocation.get(key),
      qty,
      unit: meta.unit,
      isLiquor: !!meta.isLiquor,
      date: lastDate.get(key) ? lastDate.get(key).toISOString().slice(0, 10) : "",
      status,
      party: pMeta?.party || "",
      itemType: pMeta?.category || "",
      gstRate: pMeta ? pMeta.gstRate : null,
      rateExclGst,
      rateInclGst,
      // See computeStoreBalances' rateSet comment — true when this item has been purchased at
      // more than one rate at this location; rateExclGst above is still just the LATEST one.
      rateVaries: !!pMeta?.rateVaries,
    };
  });

  rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.item.localeCompare(b.item)));

  res.status(200).json({ success: true, status: 200, message: "Store stock fetched successfully", data: rows });
});

const createTransfer = catchAsync(async (req, res, next) => {
  const itemName = String(req.body.itemName || "").trim();
  const fromLocation = String(req.body.fromLocation || "").trim();
  const toLocation = String(req.body.toLocation || "").trim();
  const quantity = Number(req.body.quantity) || 0;
  if (!itemName || !fromLocation || !toLocation || quantity <= 0) {
    return next(new ErrorHandler("Item, From Location, To Location and a positive Quantity are required", 400));
  }
  if (normName(fromLocation) === normName(toLocation)) {
    return next(new ErrorHandler("From Location and To Location must be different", 400));
  }

  const movement = await RestaurantStockMovement.create({
    type: "transfer",
    itemName,
    unit: String(req.body.unit || "").trim(),
    quantity,
    date: req.body.date ? new Date(req.body.date) : new Date(),
    fromLocation,
    toLocation,
    createdBy: req.user?._id || null,
  });

  res.status(201).json({ success: true, status: 201, message: "Stock transferred successfully", data: movement });
});

// ─── ALLOTMENT ──────────────────────────────────────────────────────────────

const getAllotments = catchAsync(async (req, res) => {
  const filter = { active: true, type: "allotment" };
  if (req.query.item) filter.itemName = req.query.item;
  if (req.query.section) filter.toLocation = req.query.section;
  if (req.query.dateFrom || req.query.dateTo) {
    filter.date = {};
    if (req.query.dateFrom) filter.date.$gte = istDayStart(req.query.dateFrom);
    if (req.query.dateTo) filter.date.$lte = istDayEnd(req.query.dateTo);
  } else if (req.query.date) {
    filter.date = { $gte: istDayStart(req.query.date), $lte: istDayEnd(req.query.date) };
  }
  const rows = await RestaurantStockMovement.find(filter).sort({ date: -1 }).lean();
  res.status(200).json({ success: true, status: 200, message: "Allotments fetched successfully", data: rows });
});

const createAllotment = catchAsync(async (req, res, next) => {
  const itemName = String(req.body.itemName || "").trim();
  const fromLocation = String(req.body.fromLocation || "").trim();
  const toLocation = String(req.body.toLocation || "").trim();
  const quantity = Number(req.body.quantity) || 0;
  if (!itemName || !fromLocation || !toLocation || quantity <= 0) {
    return next(new ErrorHandler("Item, Store Location, Section and a positive Quantity are required", 400));
  }

  const movement = await RestaurantStockMovement.create({
    type: "allotment",
    itemName,
    unit: String(req.body.unit || "").trim(),
    quantity,
    rate: Number(req.body.rate) || 0,
    gstRate: Number(req.body.gstRate) || 0,
    date: req.body.date ? new Date(req.body.date) : new Date(),
    fromLocation,
    toLocation,
    createdBy: req.user?._id || null,
  });

  res.status(201).json({ success: true, status: 201, message: "Item allotted successfully", data: movement });
});

const updateAllotment = catchAsync(async (req, res, next) => {
  const movement = await RestaurantStockMovement.findOne({ _id: req.params.id, type: "allotment", active: true });
  if (!movement) return next(new ErrorHandler("Allotment entry not found", 404));

  const itemName = String(req.body.itemName ?? movement.itemName).trim();
  const fromLocation = String(req.body.fromLocation ?? movement.fromLocation).trim();
  const toLocation = String(req.body.toLocation ?? movement.toLocation).trim();
  const quantity = req.body.quantity != null ? Number(req.body.quantity) || 0 : movement.quantity;
  if (!itemName || !fromLocation || !toLocation || quantity <= 0) {
    return next(new ErrorHandler("Item, Store Location, Section and a positive Quantity are required", 400));
  }

  movement.itemName = itemName;
  movement.fromLocation = fromLocation;
  movement.toLocation = toLocation;
  movement.quantity = quantity;
  if (req.body.unit != null) movement.unit = String(req.body.unit).trim();
  if (req.body.rate != null) movement.rate = Number(req.body.rate) || 0;
  if (req.body.gstRate != null) movement.gstRate = Number(req.body.gstRate) || 0;
  if (req.body.date) movement.date = new Date(req.body.date);
  await movement.save();

  res.status(200).json({ success: true, status: 200, message: "Allotment updated successfully", data: movement });
});

// ─── CONSUMPTION ────────────────────────────────────────────────────────────

const getConsumption = catchAsync(async (req, res) => {
  const filter = { active: true, type: "consumption" };
  if (req.query.item) filter.itemName = req.query.item;
  if (req.query.dateFrom || req.query.dateTo) {
    filter.date = {};
    if (req.query.dateFrom) filter.date.$gte = istDayStart(req.query.dateFrom);
    if (req.query.dateTo) filter.date.$lte = istDayEnd(req.query.dateTo);
  } else if (req.query.date) {
    filter.date = { $gte: istDayStart(req.query.date), $lte: istDayEnd(req.query.date) };
  }
  const rows = await RestaurantStockMovement.find(filter).sort({ date: -1 }).lean();
  res.status(200).json({ success: true, status: 200, message: "Consumption fetched successfully", data: rows });
});

const createConsumption = catchAsync(async (req, res, next) => {
  const itemName = String(req.body.itemName || "").trim();
  const fromLocation = String(req.body.fromLocation || "").trim();
  const mealPeriod = String(req.body.mealPeriod || "").trim();
  const chef = String(req.body.chef || "").trim();
  const quantity = Number(req.body.quantity) || 0;
  if (!itemName || !fromLocation || !mealPeriod || !chef || quantity <= 0) {
    return next(new ErrorHandler("Item, Kitchen Section, Meal Period, Chef Name and a positive Quantity are required", 400));
  }

  const movement = await RestaurantStockMovement.create({
    type: "consumption",
    itemName,
    unit: String(req.body.unit || "").trim(),
    quantity,
    date: req.body.date ? new Date(req.body.date) : new Date(),
    fromLocation,
    mealPeriod,
    chef,
    createdBy: req.user?._id || null,
  });

  res.status(201).json({ success: true, status: 201, message: "Consumption recorded successfully", data: movement });
});

// ─── RETURN / SPOILAGE ────────────────────────────────────────────────────────
// Stock that leaves the Store without being allotted anywhere — sent back to a supplier (`type:
// "return"`) or written off as waste (`type: "spoilage"`), e.g. expired/damaged. Reported together
// as one "Return/Spoilage" figure on the Reports tab (brain.md §138.10), kept as two distinct
// `type` values in the ledger so the reason stays auditable per row.

const getReturnSpoilage = catchAsync(async (req, res) => {
  const filter = { active: true, type: { $in: ["return", "spoilage"] } };
  if (req.query.item) filter.itemName = req.query.item;
  if (req.query.reasonType && ["return", "spoilage"].includes(req.query.reasonType)) filter.type = req.query.reasonType;
  if (req.query.dateFrom || req.query.dateTo) {
    filter.date = {};
    if (req.query.dateFrom) filter.date.$gte = istDayStart(req.query.dateFrom);
    if (req.query.dateTo) filter.date.$lte = istDayEnd(req.query.dateTo);
  }
  const rows = await RestaurantStockMovement.find(filter).sort({ date: -1 }).lean();
  res.status(200).json({ success: true, status: 200, message: "Return/Spoilage entries fetched successfully", data: rows });
});

const createReturnSpoilage = catchAsync(async (req, res, next) => {
  const itemName = String(req.body.itemName || "").trim();
  const fromLocation = String(req.body.fromLocation || "").trim();
  const quantity = Number(req.body.quantity) || 0;
  const reasonType = String(req.body.reasonType || "").trim();
  if (!["return", "spoilage"].includes(reasonType)) {
    return next(new ErrorHandler("reasonType must be 'return' or 'spoilage'", 400));
  }
  if (!itemName || !fromLocation || quantity <= 0) {
    return next(new ErrorHandler("Item, Store Location and a positive Quantity are required", 400));
  }

  const movement = await RestaurantStockMovement.create({
    type: reasonType,
    itemName,
    unit: String(req.body.unit || "").trim(),
    quantity,
    rate: Number(req.body.rate) || 0,
    gstRate: Number(req.body.gstRate) || 0,
    reason: String(req.body.reason || "").trim(),
    date: req.body.date ? new Date(req.body.date) : new Date(),
    fromLocation,
    createdBy: req.user?._id || null,
  });

  res.status(201).json({ success: true, status: 201, message: "Return/Spoilage recorded successfully", data: movement });
});

// ─── REPORTS ────────────────────────────────────────────────────────────────

// Opening/Purchased/Allotted/Return-Spoilage/Closing per item, store-side. Closing = Opening +
// Purchased - Allotted - Return/Spoilage (Consumed is deliberately NOT subtracted here — that only
// affects the receiving kitchen section's own balance, computed separately by
// computeSectionBalances, not the Store's closing figure. This is a correction from the earlier
// dummy-data version's flat opening+purchased-allotted-consumed formula, which conflated Store and
// Kitchen into one number). Return/Spoilage (added 2026-09-03) is stock that physically left Store
// without being allotted anywhere — sent back to a supplier or written off as waste — so it must
// reduce Closing the same way Allotted does, or Closing would overstate real physical stock.
const getReport = catchAsync(async (req, res) => {
  // Must use istDayStart/istDayEnd like every other endpoint in this file (getAllotments/
  // getConsumption/getReturnSpoilage) — building the boundary straight from `new Date(dateStr)`
  // treats the "YYYY-MM-DD" as a UTC day, which starts 5.5h before the true IST day on a server
  // running in UTC. That silently shifted this report's whole window forward by 5.5h: entries
  // recorded 00:00-05:29 IST dropped out of "Today" (and any single custom day) until the
  // following day's report ran — the reported "spoilage recorded in Store doesn't show up in
  // Reports" bug (2026-09-03) was this, not a missing-data problem.
  const from = req.query.from ? istDayStart(req.query.from) : null;
  const to = req.query.to ? istDayEnd(req.query.to) : new Date();

  const purchases = await getReceiptPurchases(to);
  const movements = await getMovements(to);
  const unitMap = await buildUnitAndReorderMap(purchases, movements);

  const itemNames = new Set();
  purchases.forEach((p) => itemNames.add(p.itemName));
  movements.forEach((m) => itemNames.add(m.itemName));

  const openingBalances = from ? computeStoreBalances(purchases, movements, new Date(from.getTime() - 1)).balances : new Map();

  // Latest purchase per item (across all locations — Reports aggregates item-wide, unlike Store's
  // per-location balances) for the Party/Item Type/Rate columns, same "latest touching purchase"
  // pattern as computeStoreBalances' purchaseMeta.
  const latestPurchaseByItem = new Map(); // key: normName -> { party, category, gstRate, rate, date }
  for (const p of purchases) {
    const key = normName(p.itemName);
    const existing = latestPurchaseByItem.get(key);
    if (!existing || new Date(p.date) >= new Date(existing.date)) {
      latestPurchaseByItem.set(key, { party: p.partyName, category: p.category, gstRate: p.gstRate, rate: p.rate, date: p.date });
    }
  }

  const rows = Array.from(itemNames).map((itemName) => {
    const key = normName(itemName);
    const meta = unitMap.get(key) || { unit: "" };
    const pMeta = latestPurchaseByItem.get(key) || null;

    const opening = from
      ? round2(
          Array.from(openingBalances.entries())
            .filter(([k]) => k.startsWith(`${key}|`))
            .reduce((sum, [, qty]) => sum + qty, 0)
        )
      : 0;

    const purchased = round2(
      purchases
        .filter((p) => normName(p.itemName) === key && (!from || new Date(p.date) >= from) && new Date(p.date) <= to)
        .reduce((sum, p) => sum + p.quantity, 0)
    );

    const allotted = round2(
      movements
        .filter((m) => isIssued(m) && normName(m.itemName) === key && (!from || new Date(m.date) >= from) && new Date(m.date) <= to)
        .reduce((sum, m) => sum + m.quantity, 0)
    );

    const returnSpoilage = round2(
      movements
        .filter((m) => (m.type === "return" || m.type === "spoilage") && normName(m.itemName) === key && (!from || new Date(m.date) >= from) && new Date(m.date) <= to)
        .reduce((sum, m) => sum + m.quantity, 0)
    );

    // Distinct kitchen sections this item was allotted to within the range — Reports aggregates
    // per-item across every location, so unlike Store/Allotment (one row per section) this is a
    // list, not a single value.
    const issuedTo = Array.from(
      new Set(
        movements
          .filter((m) => isIssued(m) && normName(m.itemName) === key && (!from || new Date(m.date) >= from) && new Date(m.date) <= to)
          .map((m) => m.toLocation)
          .filter(Boolean)
      )
    ).join(", ");

    const closing = round2(opening + purchased - allotted - returnSpoilage);

    return {
      item: itemName,
      unit: meta.unit,
      isLiquor: !!meta.isLiquor,
      opening, purchased, allotted, issuedTo, returnSpoilage, closing,
      party: pMeta?.party || "",
      itemType: pMeta?.category || "",
      gstRate: pMeta ? pMeta.gstRate : null,
      rateExclGst: pMeta ? pMeta.rate : null,
      rateInclGst: pMeta ? round6(pMeta.rate * (1 + (pMeta.gstRate || 0) / 100)) : null,
    };
  });

  rows.sort((a, b) => a.item.localeCompare(b.item));

  res.status(200).json({ success: true, status: 200, message: "Report fetched successfully", data: rows });
});

// Opening/Allotted-In/Consumed-Out/Closing per item, for ONE kitchen section (e.g. "Bar") over a
// date range — backs Bar Stock Report (2026-11-23). Generic over `section`, not hardcoded to Bar,
// so the same endpoint works for any other section a tenant has (Main Kitchen, Cold Kitchen, etc.).
// Mirrors getReport's Store-side Opening/Purchased/Allotted/Closing shape, but at the SECTION level
// using computeSectionBalances (allotted in - consumed out) instead of computeStoreBalances —
// a section's stock arrives only via Allotment (never a direct ReceiptNote purchase) and leaves
// only via Consumption, so "Opening"/"Closing" here means physically AT that section, not at Store.
const getSectionReport = catchAsync(async (req, res, next) => {
  const section = String(req.query.section || "").trim();
  if (!section) return next(new ErrorHandler("A section (e.g. Bar) is required", 400));

  const from = req.query.from ? istDayStart(req.query.from) : null;
  const to = req.query.to ? istDayEnd(req.query.to) : new Date();

  const purchases = await getReceiptPurchases(to);
  const movements = await getMovements(to);
  const unitMap = await buildUnitAndReorderMap(purchases, movements);

  // Latest purchase per item (for the Item Type/Rate columns — a section itself never has its own
  // purchase, it only ever receives via Allotment from Store, so these are informational only).
  const latestPurchaseByItem = new Map();
  for (const p of purchases) {
    const key = normName(p.itemName);
    const existing = latestPurchaseByItem.get(key);
    if (!existing || new Date(p.date) >= new Date(existing.date)) {
      latestPurchaseByItem.set(key, { category: p.category, gstRate: p.gstRate, rate: p.rate, date: p.date });
    }
  }

  const sectionKeySuffix = `|${normName(section)}`;
  const itemNames = new Set();
  movements
    .filter((m) => (isIssued(m) && normName(m.toLocation) === normName(section)) || (m.type === "consumption" && normName(m.fromLocation) === normName(section)))
    .forEach((m) => itemNames.add(m.itemName));

  const openingBalances = from ? computeSectionBalances(movements.filter((m) => new Date(m.date) <= new Date(from.getTime() - 1)), null) : new Map();

  const rows = Array.from(itemNames).map((itemName) => {
    const key = normName(itemName);
    const meta = unitMap.get(key) || { unit: "" };
    const pMeta = latestPurchaseByItem.get(key) || null;

    const opening = round2(openingBalances.get(`${key}${sectionKeySuffix}`) || 0);

    const allottedIn = round2(
      movements
        .filter((m) => isIssued(m) && normName(m.itemName) === key && normName(m.toLocation) === normName(section) && (!from || new Date(m.date) >= from) && new Date(m.date) <= to)
        .reduce((sum, m) => sum + m.quantity, 0)
    );

    const consumedOut = round2(
      movements
        .filter((m) => m.type === "consumption" && normName(m.itemName) === key && normName(m.fromLocation) === normName(section) && (!from || new Date(m.date) >= from) && new Date(m.date) <= to)
        .reduce((sum, m) => sum + m.quantity, 0)
    );

    const closing = round2(opening + allottedIn - consumedOut);

    return {
      item: itemName,
      unit: meta.unit,
      isLiquor: !!meta.isLiquor,
      opening, allottedIn, consumedOut, closing,
      itemType: pMeta?.category || "",
      gstRate: pMeta ? pMeta.gstRate : null,
      rateExclGst: pMeta ? pMeta.rate : null,
      rateInclGst: pMeta ? round6(pMeta.rate * (1 + (pMeta.gstRate || 0) / 100)) : null,
    };
  });

  rows.sort((a, b) => a.item.localeCompare(b.item));

  res.status(200).json({ success: true, status: 200, message: "Section report fetched successfully", data: rows });
});

module.exports = {
  // Shared with inventoryTransferController.js
  getReceiptPurchases,
  getMovements,
  computeStoreBalances,
  computeSectionBalances,
  toBaseUnit,
  normName,
  getStoreStock,
  createTransfer,
  getAllotments,
  createAllotment,
  updateAllotment,
  getConsumption,
  createConsumption,
  getReturnSpoilage,
  createReturnSpoilage,
  getReport,
  getSectionReport,
};
