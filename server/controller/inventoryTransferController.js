const mongoose = require("mongoose");
const InventoryTransferRequest = require("../models/InventoryTransferRequest");
const RestaurantStockMovement = require("../models/RestaurantStockMovement");
const BarItem = require("../models/BarItem");
const BillSequence = require("../models/BillSequence");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { getPermissionEntry } = require("../utils/accessControl");
const { normalizeRole, ROLES } = require("../middlewares/rbac");
const { getReceiptPurchases, getMovements, computeStoreBalances, computeSectionBalances, toBaseUnit, normName } = require("./restaurantInventoryLedgerController");

// Inventory Transfer (brain.md §229): Bar / Kitchen / Puff Inventory request stock from Main
// Inventory (the Restaurant Inventory ledger). Nothing moves while a request is "pending". Confirm
// writes one RestaurantStockMovement of type "inventory-transfer" per approved line, which takes the
// quantity off the chosen Store location. A confirmed request is cancelled, never edited.
// Anyone with access to the inventory may do everything on it; there is no separate manager role.

const TARGETS = ["bar", "kitchen", "puff"];
const TARGET_MODULE = { bar: "bar-inventory", kitchen: "kitchen-inventory", puff: "puff-inventory" };
// Where the stock lands in RestaurantStockMovement.toLocation.
// Kitchen and Puff are Sections of the Restaurant Inventory ledger: Portion Control takes stock out of
// the Section named after the item's Print Station, or "Kitchen" when it has none (see
// autoPortionConsumption.js). So Kitchen Inventory is the Section "Kitchen" and Puff Inventory is the
// Section "Puff" (a Print Station named "Puff"). Bar keeps its own stock (Bar Items) and uses a name
// no Section can have by accident.
const TARGET_LOCATION = { bar: "bar-inventory", kitchen: "Kitchen", puff: "Puff" };
const MAIN_KEY = "inventory";

const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
function readDay(value) {
  const day = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? date : null;
}
const send = (res, status, message, data) => res.status(status).json({ success: true, status, message, data });

// Does this user's role have the permission key (Access Control page overrides included)?
async function hasKey(req, key) {
  const role = normalizeRole(req.user?.role);
  if (role === ROLES.SUPER_ADMIN) return true;
  const entry = await getPermissionEntry(key, [ROLES.SUPER_ADMIN, ROLES.MANAGER]);
  return entry.allowedRoles.map(normalizeRole).includes(role);
}
const tenantHas = (req, moduleKey) => {
  const modules = req.tenant?.modules;
  return !Array.isArray(modules) || modules.includes(moduleKey);
};

// Targets this user may use: the inventory must be on for the tenant and the user must have its key.
async function allowedTargets(req) {
  const out = [];
  for (const target of TARGETS) {
    if (tenantHas(req, TARGET_MODULE[target]) && (await hasKey(req, TARGET_MODULE[target]))) out.push(target);
  }
  return out;
}

async function nextVoucherNumber() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const fyStart = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  const doc = await BillSequence.findOneAndUpdate(
    { _id: `invxfer_${String(fyStart).slice(-2)}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `TRF-${String(doc.seq).padStart(3, "0")}-${String(fyStart).slice(-2)}-${String(fyStart + 1).slice(-2)}`;
}

// Main Inventory stock per Store location, in base units (GM / ML / PCS).
async function loadMainBalances() {
  const purchases = await getReceiptPurchases();
  const movements = await getMovements();
  const { balances, displayName, displayLocation } = computeStoreBalances(purchases, movements, null);
  const unitOf = new Map();
  for (const p of purchases) unitOf.set(normName(p.itemName), p.unit);
  for (const m of movements) if (!unitOf.has(normName(m.itemName))) unitOf.set(normName(m.itemName), m.unit);
  return { balances, displayName, displayLocation, unitOf };
}

// ─── MAIN STOCK (what a request form may ask for) ──────────────────────────

const getMainStock = catchAsync(async (req, res) => {
  const { balances, displayName, unitOf } = await loadMainBalances();
  const byItem = new Map();
  for (const [key, qty] of balances.entries()) {
    const name = normName(key.split("|")[0]);
    const row = byItem.get(name) || { item: displayName.get(key), unit: unitOf.get(name) || "", qty: 0 };
    row.qty += qty;
    byItem.set(name, row);
  }
  const rows = [...byItem.values()].filter((r) => r.qty > 0).sort((a, b) => a.item.localeCompare(b.item));
  send(res, 200, "Main stock fetched successfully", rows);
});

// Stock now in the Kitchen or Puff Section, in base units (GM / ML / PCS).
const getSectionStock = catchAsync(async (req, res, next) => {
  const inventory = text(req.query.inventory);
  if (inventory !== "kitchen" && inventory !== "puff") return next(new ErrorHandler("Choose Kitchen or Puff", 400));
  if (!(await allowedTargets(req)).includes(inventory) && !(await hasKey(req, MAIN_KEY))) {
    return next(new ErrorHandler("You do not have access to this inventory", 403));
  }
  const movements = await getMovements();
  const section = normName(TARGET_LOCATION[inventory]);
  const names = new Map();
  for (const m of movements) names.set(normName(m.itemName), { item: m.itemName, unit: m.unit });
  const rows = [];
  for (const [key, qty] of computeSectionBalances(movements, null).entries()) {
    const [name, where] = key.split("|");
    if (where !== section || qty === 0) continue;
    rows.push({ item: names.get(name)?.item || name, unit: names.get(name)?.unit || "", qty });
  }
  rows.sort((a, b) => a.item.localeCompare(b.item));
  send(res, 200, "Section stock fetched successfully", rows);
});

// ─── REQUESTS ───────────────────────────────────────────────────────────────

const getRequests = catchAsync(async (req, res) => {
  const mainAccess = await hasKey(req, MAIN_KEY);
  const targets = mainAccess ? TARGETS : await allowedTargets(req);
  const filter = { toInventory: { $in: targets } };
  if (TARGETS.includes(req.query.inventory)) {
    if (!targets.includes(req.query.inventory)) return send(res, 200, "Requests fetched successfully", []);
    filter.toInventory = req.query.inventory;
  }
  if (["pending", "confirmed", "rejected", "cancelled"].includes(req.query.status)) filter.status = req.query.status;
  const rows = await InventoryTransferRequest.find(filter).sort({ createdAt: -1 }).limit(500).lean();
  send(res, 200, "Requests fetched successfully", rows);
});

async function readRequestLines(rawLines, toInventory, unitOf) {
  if (!Array.isArray(rawLines) || !rawLines.length) return { error: "At least one item is required" };
  const lines = [];
  const seen = new Set();
  for (const raw of rawLines) {
    const itemName = text(raw?.itemName);
    const unit = text(raw?.unit);
    const requestedQty = Number(raw?.requestedQty);
    if (!itemName || !unit) return { error: "Item and unit are required on every line" };
    if (!Number.isFinite(requestedQty) || requestedQty <= 0) return { error: `Enter a quantity above zero for ${itemName}` };
    const key = normName(itemName);
    if (seen.has(key)) return { error: `${itemName} is listed twice. Put all of it on one line.` };
    seen.add(key);
    // The unit must measure the item the way Main counts it (KG or GM for a weight item, not PCS).
    const mainUnit = unitOf.get(key);
    if (!mainUnit) return { error: `${itemName} is not in Main Inventory stock` };
    if (toBaseUnit(1, unit).unit !== mainUnit) return { error: `${itemName}: use ${mainUnit === "GM" ? "KG or GM" : mainUnit === "ML" ? "L or ML" : mainUnit}` };
    const line = { itemName, unit, requestedQty };
    if (toInventory === "bar") {
      // Bar receives sealed bottles of a Bar Item, so the Main quantity is a count of bottles.
      if (normName(unit) !== "pcs") return { error: `${itemName}: a Bar request is in PCS (one PCS = one sealed bottle)` };
      if (!Number.isInteger(requestedQty)) return { error: `${itemName}: bottles must be a whole number` };
      if (!mongoose.Types.ObjectId.isValid(String(raw?.barItem || ""))) return { error: `Select the Bar Item for ${itemName}` };
      const barItem = await BarItem.findOne({ _id: raw.barItem, active: true }).lean();
      if (!barItem) return { error: `Bar Item for ${itemName} was not found` };
      line.barItem = barItem._id;
      line.bottleSizeMl = barItem.bottleSizeMl;
    }
    lines.push(line);
  }
  return { lines };
}

const createRequest = catchAsync(async (req, res, next) => {
  const toInventory = text(req.body.toInventory);
  if (!TARGETS.includes(toInventory)) return next(new ErrorHandler("Choose Bar, Kitchen or Puff", 400));
  if (!(await allowedTargets(req)).includes(toInventory)) return next(new ErrorHandler("You do not have access to this inventory", 403));
  if (!tenantHas(req, "restaurant-inventory-ledger")) return next(new ErrorHandler("Main Inventory ledger is not turned on", 400));
  const date = readDay(req.body.date);
  if (!date) return next(new ErrorHandler("A valid date is required", 400));

  const { unitOf } = await loadMainBalances();
  const { lines, error } = await readRequestLines(req.body.items, toInventory, unitOf);
  if (error) return next(new ErrorHandler(error, 400));

  const voucherNo = await nextVoucherNumber(); // drawn only after validation
  const doc = await InventoryTransferRequest.create({
    voucherNo,
    toInventory,
    date,
    note: text(req.body.note).slice(0, 300),
    items: lines,
    requestedBy: text(req.user?.name),
  });
  send(res, 201, "Request sent to Main Inventory", doc);
});

// Needs the Main Inventory key.
async function requireMain(req, next) {
  if (!(await hasKey(req, MAIN_KEY))) {
    next(new ErrorHandler("Forbidden: you do not have access to Main Inventory", 403));
    return false;
  }
  return true;
}

// Body: { items: [{ _id, approvedQty, fromLocation }] }. A line left out, or with 0, is not sent.
const confirmRequest = catchAsync(async (req, res, next) => {
  if (!(await requireMain(req, next))) return;
  const request = await InventoryTransferRequest.findById(req.params.id);
  if (!request) return next(new ErrorHandler("Request not found", 404));
  if (request.status !== "pending") return next(new ErrorHandler(`This request is already ${request.status}`, 409));

  const input = new Map((Array.isArray(req.body.items) ? req.body.items : []).map((l) => [String(l?._id), l]));
  const { balances } = await loadMainBalances();
  const used = new Map(); // `${item}|${location}` -> base quantity already approved in this confirm
  const movements = [];

  for (const line of request.items) {
    const given = input.get(String(line._id));
    const approvedQty = Number(given?.approvedQty) || 0;
    if (approvedQty < 0) return next(new ErrorHandler(`${line.itemName}: quantity cannot be negative`, 400));
    line.approvedQty = approvedQty;
    if (approvedQty === 0) continue;
    if (approvedQty > line.requestedQty) return next(new ErrorHandler(`${line.itemName}: cannot send more than the ${line.requestedQty} requested`, 400));
    if (request.toInventory === "bar" && !Number.isInteger(approvedQty)) return next(new ErrorHandler(`${line.itemName}: bottles must be a whole number`, 400));
    const fromLocation = text(given?.fromLocation);
    if (!fromLocation) return next(new ErrorHandler(`${line.itemName}: choose the Store location it leaves from`, 400));

    const key = `${normName(line.itemName)}|${normName(fromLocation)}`;
    const base = toBaseUnit(approvedQty, line.unit).quantity;
    const total = (used.get(key) || 0) + base;
    used.set(key, total);
    if (total > (balances.get(key) || 0)) {
      return next(new ErrorHandler(`${line.itemName}: only ${balances.get(key) || 0} in ${fromLocation} (base unit), cannot send more`, 400));
    }
    movements.push({
      type: "inventory-transfer",
      itemName: line.itemName,
      unit: line.unit,
      quantity: approvedQty,
      date: new Date(),
      fromLocation,
      toLocation: TARGET_LOCATION[request.toInventory],
      transferRequest: request._id,
      createdBy: req.user?._id || null,
    });
  }
  if (!movements.length) return next(new ErrorHandler("Approve at least one item, or reject the request", 400));

  request.status = "confirmed";
  request.confirmedBy = text(req.user?.name);
  request.confirmedAt = new Date();
  await withTenantTransaction(req, async (session) => {
    await RestaurantStockMovement.create(movements, { session, ordered: true });
    await request.save({ session });
  });
  send(res, 200, "Request confirmed. Stock sent.", request);
});

const rejectRequest = catchAsync(async (req, res, next) => {
  if (!(await requireMain(req, next))) return;
  const request = await InventoryTransferRequest.findById(req.params.id);
  if (!request) return next(new ErrorHandler("Request not found", 404));
  if (request.status !== "pending") return next(new ErrorHandler(`This request is already ${request.status}`, 409));
  request.status = "rejected";
  request.rejectedBy = text(req.user?.name);
  request.rejectedAt = new Date();
  await request.save();
  send(res, 200, "Request rejected", request);
});

// A pending request can be cancelled by someone with access to its inventory; a confirmed one only
// by Main Inventory (it puts the stock back on the Store location).
const cancelRequest = catchAsync(async (req, res, next) => {
  const request = await InventoryTransferRequest.findById(req.params.id);
  if (!request) return next(new ErrorHandler("Request not found", 404));
  if (!["pending", "confirmed"].includes(request.status)) return next(new ErrorHandler(`This request is already ${request.status}`, 409));
  const isMain = await hasKey(req, MAIN_KEY);
  const isOwnInventory = (await allowedTargets(req)).includes(request.toInventory);
  if (request.status === "confirmed" ? !isMain : !(isMain || isOwnInventory)) {
    return next(new ErrorHandler("Forbidden: you do not have access to cancel this request", 403));
  }
  const wasConfirmed = request.status === "confirmed";
  request.status = "cancelled";
  request.cancelledBy = text(req.user?.name);
  request.cancelledAt = new Date();
  await withTenantTransaction(req, async (session) => {
    if (wasConfirmed) {
      await RestaurantStockMovement.updateMany({ transferRequest: request._id, type: "inventory-transfer" }, { $set: { active: false } }, { session });
    }
    await request.save({ session });
  });
  send(res, 200, "Request cancelled", request);
});

module.exports = { getMainStock, getSectionStock, getRequests, createRequest, confirmRequest, rejectRequest, cancelRequest };
