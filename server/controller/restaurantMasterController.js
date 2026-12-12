const SupplierMaster = require("../models/SupplierMaster");
const StockItemMaster = require("../models/StockItemMaster");
const LocationMaster = require("../models/LocationMaster");
const ItemTypeMaster = require("../models/ItemTypeMaster");
const UnitMaster = require("../models/UnitMaster");
const ChannelMaster = require("../models/ChannelMaster");
const SaleTypeMaster = require("../models/SaleTypeMaster");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

// Master data for the "Portion Control" feature area (Menu Item recipe costing) — Company/
// Supplier Master, Stock Item Master (raw materials), Location Master. All three follow the same
// simple {..fields, active} recipe as brain.md §22's "SIMPLE HOTEL MASTERS" — get (active only,
// sorted by name), create, update, soft-delete via active:false.

// The master pages ask for one block of rows (?limit=&skip=&search=). Without `limit` the whole list is
// returned, as the dropdowns on other pages need it.
function pagedQuery(query, searchFields) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 0, 0), 500);
  if (!limit) return null;
  const filter = { active: true };
  const search = String(query.search || "").trim();
  if (search) {
    const regex = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = searchFields.map((field) => ({ [field]: regex }));
  }
  return { filter, limit, skip: Math.max(parseInt(query.skip, 10) || 0, 0) };
}

const findPage = (Model, { filter, limit, skip }) => Model.find(filter).sort({ name: 1, _id: 1 }).skip(skip).limit(limit);

// ─── SUPPLIER / COMPANY MASTER ──────────────────────────────────────────────

const getSuppliers = catchAsync(async (req, res) => {
  const paged = pagedQuery(req.query, ["name", "gstin", "contactPerson", "phone", "address"]);
  if (paged) {
    const [data, matched, total, withGstin] = await Promise.all([
      findPage(SupplierMaster, paged),
      SupplierMaster.countDocuments(paged.filter),
      SupplierMaster.countDocuments({ active: true }),
      SupplierMaster.countDocuments({ active: true, gstin: { $nin: ["", null] } }),
    ]);
    return res.status(200).json({ success: true, status: 200, data, meta: { matched, total, withGstin } });
  }
  const suppliers = await SupplierMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Suppliers fetched successfully", data: suppliers });
});

const createSupplier = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Supplier name is required", 400));

  const supplier = await SupplierMaster.create({
    name,
    gstin: String(req.body.gstin || "").trim().toUpperCase(),
    address: String(req.body.address || "").trim(),
    state: String(req.body.state || "").trim(),
    stateCode: String(req.body.stateCode || "").trim(),
    pincode: String(req.body.pincode || "").trim(),
    contactPerson: String(req.body.contactPerson || "").trim(),
    phone: String(req.body.phone || "").trim(),
    email: String(req.body.email || "").trim(),
  });

  res.status(201).json({ success: true, status: 201, message: "Supplier added successfully", data: supplier });
});

const updateSupplier = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Supplier name is required", 400));

  const supplier = await SupplierMaster.findByIdAndUpdate(
    req.params.id,
    {
      name,
      gstin: String(req.body.gstin || "").trim().toUpperCase(),
      address: String(req.body.address || "").trim(),
      state: String(req.body.state || "").trim(),
      stateCode: String(req.body.stateCode || "").trim(),
      pincode: String(req.body.pincode || "").trim(),
      contactPerson: String(req.body.contactPerson || "").trim(),
      phone: String(req.body.phone || "").trim(),
      email: String(req.body.email || "").trim(),
    },
    { new: true, runValidators: true }
  );
  if (!supplier) return next(new ErrorHandler("Supplier not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Supplier updated successfully", data: supplier });
});

const deleteSupplier = catchAsync(async (req, res, next) => {
  const supplier = await SupplierMaster.findByIdAndUpdate(req.params.id, { active: false, deletedAt: new Date() }, { new: true });
  if (!supplier) return next(new ErrorHandler("Supplier not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Supplier removed successfully" });
});

// ─── STOCK ITEM MASTER (RAW MATERIALS) ──────────────────────────────────────

const getStockItems = catchAsync(async (req, res) => {
  const paged = pagedQuery(req.query, ["name", "category", "unit"]);
  if (paged) {
    const category = String(req.query.category || "");
    if (category) paged.filter.category = category;
    const [data, matched, total, categories] = await Promise.all([
      findPage(StockItemMaster, paged),
      StockItemMaster.countDocuments(paged.filter),
      StockItemMaster.countDocuments({ active: true }),
      StockItemMaster.distinct("category", { active: true }),
    ]);
    return res.status(200).json({ success: true, status: 200, data, meta: { matched, total, categories: categories.filter(Boolean).sort() } });
  }
  const stockItems = await StockItemMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Stock items fetched successfully", data: stockItems });
});

const createStockItem = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Stock item name is required", 400));

  const existing = await StockItemMaster.findOne({
    active: true,
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  });
  if (existing) return next(new ErrorHandler("Stock item with this name already exists", 400));

  const stockItem = await StockItemMaster.create({
    name,
    category: String(req.body.category || "").trim(),
    unit: String(req.body.unit || "").trim(),
    reorderLevel: Math.max(0, Number(req.body.reorderLevel) || 0),
    isLiquor: !!req.body.isLiquor,
  });

  res.status(201).json({ success: true, status: 201, message: "Stock item added successfully", data: stockItem });
});

const updateStockItem = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Stock item name is required", 400));

  const existing = await StockItemMaster.findOne({
    active: true,
    _id: { $ne: req.params.id },
    name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  });
  if (existing) return next(new ErrorHandler("Stock item with this name already exists", 400));

  const stockItem = await StockItemMaster.findByIdAndUpdate(
    req.params.id,
    {
      name,
      category: String(req.body.category || "").trim(),
      unit: String(req.body.unit || "").trim(),
      reorderLevel: Math.max(0, Number(req.body.reorderLevel) || 0),
      isLiquor: !!req.body.isLiquor,
    },
    { new: true, runValidators: true }
  );
  if (!stockItem) return next(new ErrorHandler("Stock item not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Stock item updated successfully", data: stockItem });
});

const deleteStockItem = catchAsync(async (req, res, next) => {
  const stockItem = await StockItemMaster.findByIdAndUpdate(req.params.id, { active: false, deletedAt: new Date() }, { new: true });
  if (!stockItem) return next(new ErrorHandler("Stock item not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Stock item removed successfully" });
});

// ─── LOCATION MASTER ─────────────────────────────────────────────────────────

const getLocations = catchAsync(async (req, res) => {
  const locations = await LocationMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Locations fetched successfully", data: locations });
});

const createLocation = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Location name is required", 400));

  const location = await LocationMaster.create({ name });

  res.status(201).json({ success: true, status: 201, message: "Location added successfully", data: location });
});

const updateLocation = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Location name is required", 400));

  const location = await LocationMaster.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  if (!location) return next(new ErrorHandler("Location not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Location updated successfully", data: location });
});

const deleteLocation = catchAsync(async (req, res, next) => {
  const location = await LocationMaster.findByIdAndUpdate(req.params.id, { active: false, deletedAt: new Date() }, { new: true });
  if (!location) return next(new ErrorHandler("Location not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Location removed successfully" });
});

// ─── ITEM TYPE MASTER ────────────────────────────────────────────────────────

const getItemTypes = catchAsync(async (req, res) => {
  const itemTypes = await ItemTypeMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Item types fetched successfully", data: itemTypes });
});

const createItemType = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Item type name is required", 400));

  const itemType = await ItemTypeMaster.create({ name });

  res.status(201).json({ success: true, status: 201, message: "Item type added successfully", data: itemType });
});

const updateItemType = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Item type name is required", 400));

  const itemType = await ItemTypeMaster.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  if (!itemType) return next(new ErrorHandler("Item type not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Item type updated successfully", data: itemType });
});

const deleteItemType = catchAsync(async (req, res, next) => {
  const itemType = await ItemTypeMaster.findByIdAndUpdate(req.params.id, { active: false, deletedAt: new Date() }, { new: true });
  if (!itemType) return next(new ErrorHandler("Item type not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Item type removed successfully" });
});

// ─── UNIT MASTER ─────────────────────────────────────────────────────────────

const getUnits = catchAsync(async (req, res) => {
  const units = await UnitMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Units fetched successfully", data: units });
});

const createUnit = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Unit name is required", 400));

  const unit = await UnitMaster.create({ name });

  res.status(201).json({ success: true, status: 201, message: "Unit added successfully", data: unit });
});

const updateUnit = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Unit name is required", 400));

  const unit = await UnitMaster.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  if (!unit) return next(new ErrorHandler("Unit not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Unit updated successfully", data: unit });
});

const deleteUnit = catchAsync(async (req, res, next) => {
  const unit = await UnitMaster.findByIdAndUpdate(req.params.id, { active: false, deletedAt: new Date() }, { new: true });
  if (!unit) return next(new ErrorHandler("Unit not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Unit removed successfully" });
});

// ─── CHANNEL MASTER (2026-11-22) ─────────────────────────────────────────────
// Extra order channels a tenant can add on top of the 5 built-in ones (see ChannelMaster.js for
// why the built-ins stay hardcoded). `key` is a slug derived from `name`, stable across renames —
// it's what Order.orderType stores and what the /channel/:key POS route matches on.

function slugifyChannelName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Auto-seed (2026-11-22) — "Dine In" and "Bar" used to be hardcoded strings in the client; they're
// now just rows of this same tenant-managed list, created on first read instead of a migration
// script, so every existing and new tenant gets them with zero manual steps. Idempotent: upsert-by-
// key, safe to run on every call. "Event" (2026-11-22, generalized) — no longer a separate
// eventEnabled-gated sentinel pill with its own Event Type Master; it's just a third seeded channel
// with anyTable:true (works on any table, like the old sentinel did) and its Types list replaces
// the old dedicated Event Type Master — seeded ONLY for tenants with the eventEnabled tenant flag
// on, so it doesn't appear for every tenant.
const BUILT_IN_CHANNELS = [
  { key: "dine-in", name: "Dine In" },
  { key: "bar", name: "Bar" },
];
async function ensureBuiltInChannels(req) {
  for (const { key, name } of BUILT_IN_CHANNELS) {
    await ChannelMaster.updateOne(
      { key },
      { $setOnInsert: { key, name, active: true } },
      { upsert: true }
    );
  }
  if (req.tenant?.eventEnabled) {
    await ChannelMaster.updateOne(
      { key: "event" },
      { $setOnInsert: { key: "event", name: "Event", active: true, anyTable: true } },
      { upsert: true }
    );
  }
}

// Returns every channel, active or hidden (2026-11-29) — Channel Master's own list needs hidden
// rows too, so a tenant can un-hide one later; the floor pill switcher (RestaurantTablesPOSModule.jsx
// floorViewPills) is what actually filters to active-only, client-side.
const getChannels = catchAsync(async (req, res) => {
  await ensureBuiltInChannels(req);
  const channels = await ChannelMaster.find({}).sort({ name: 1 });
  const order = { "dine-in": 0, bar: 1, event: 2 };
  channels.sort((a, b) => (order[a.key] ?? 99) - (order[b.key] ?? 99) || a.name.localeCompare(b.name));
  res.status(200).json({ success: true, status: 200, message: "Channels fetched successfully", data: channels });
});

// Generic per-channel Types (2026-11-22) — replaces entire list each save (admin UI manages the
// local array and saves it wholesale), same pattern for ANY channel, not special-cased to Event.
function sanitizeChannelTypes(rawTypes) {
  if (!Array.isArray(rawTypes)) return undefined;
  return rawTypes
    .map((t) => String(t?.name || t || "").trim())
    .filter(Boolean)
    .map((name) => ({ name, active: true }));
}

const createChannel = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Channel name is required", 400));

  const key = slugifyChannelName(name);
  if (!key) return next(new ErrorHandler("Channel name must contain at least one letter or number", 400));
  if (["dine-in", "bar", "take-away", "delivery", "room-service", "event"].includes(key)) {
    return next(new ErrorHandler("This channel name is reserved", 400));
  }

  const existing = await ChannelMaster.findOne({ active: true, key });
  if (existing) return next(new ErrorHandler("Channel with this name already exists", 400));

  const channel = await ChannelMaster.create({
    name,
    key,
    anyTable: !!req.body.anyTable,
    types: sanitizeChannelTypes(req.body.types) || [],
  });

  res.status(201).json({ success: true, status: 201, message: "Channel added successfully", data: channel });
});

const updateChannel = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Channel name is required", 400));

  const update = { name };
  if ("anyTable" in req.body) update.anyTable = !!req.body.anyTable;
  // Hide/Show (2026-11-29) — unlike delete, this applies to Dine In and Bar too: a tenant with no
  // bar section can hide that pill from the floor view without losing the channel or its past
  // orders. Reversible from this same list (getChannels now returns hidden rows too).
  if ("active" in req.body) update.active = !!req.body.active;
  const sanitizedTypes = sanitizeChannelTypes(req.body.types);
  if (sanitizedTypes) update.types = sanitizedTypes;

  // Key intentionally NOT re-derived on rename — orders already placed under the old key must keep
  // resolving to this same channel (agent.md §9's "don't break existing data" spirit).
  const channel = await ChannelMaster.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!channel) return next(new ErrorHandler("Channel not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Channel updated successfully", data: channel });
});

const deleteChannel = catchAsync(async (req, res, next) => {
  const target = await ChannelMaster.findById(req.params.id);
  if (!target) return next(new ErrorHandler("Channel not found", 404));
  // Event unlocked for deletion (2026-11-23) — "Event" is no longer a special, protected channel;
  // Sale Type Master now covers tagging a bill as a birthday/event/etc. sale type on ANY channel,
  // so the dedicated Event floor pill is just an ordinary optional channel like any custom one. Only
  // Dine In and Bar stay protected (every tenant's tables are already assigned to one of the two).
  if (BUILT_IN_CHANNELS.some((c) => c.key === target.key)) {
    return next(new ErrorHandler("Dine In and Bar can be renamed but not removed — tables are already assigned to them", 400));
  }

  const channel = await ChannelMaster.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!channel) return next(new ErrorHandler("Channel not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Channel removed successfully" });
});

// ─── SALE TYPE MASTER (2026-11-23) ───────────────────────────────────────────
// Flat, channel-independent list (see SaleTypeMaster.js) — same simple {name, active} recipe as
// Unit Master above.

const getSaleTypes = catchAsync(async (req, res) => {
  const saleTypes = await SaleTypeMaster.find({ active: true }).sort({ name: 1 });
  res.status(200).json({ success: true, status: 200, message: "Sale types fetched successfully", data: saleTypes });
});

const createSaleType = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Sale type name is required", 400));

  const saleType = await SaleTypeMaster.create({ name });

  res.status(201).json({ success: true, status: 201, message: "Sale type added successfully", data: saleType });
});

const updateSaleType = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Sale type name is required", 400));

  const saleType = await SaleTypeMaster.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  if (!saleType) return next(new ErrorHandler("Sale type not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Sale type updated successfully", data: saleType });
});

const deleteSaleType = catchAsync(async (req, res, next) => {
  const saleType = await SaleTypeMaster.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!saleType) return next(new ErrorHandler("Sale type not found", 404));

  res.status(200).json({ success: true, status: 200, message: "Sale type removed successfully" });
});

module.exports = {
  getSuppliers, createSupplier, updateSupplier, deleteSupplier,
  getStockItems, createStockItem, updateStockItem, deleteStockItem,
  getLocations, createLocation, updateLocation, deleteLocation,
  getItemTypes, createItemType, updateItemType, deleteItemType,
  getUnits, createUnit, updateUnit, deleteUnit,
  getSaleTypes, createSaleType, updateSaleType, deleteSaleType,
  getChannels, createChannel, updateChannel, deleteChannel,
};
