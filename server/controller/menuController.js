const mongoose = require("mongoose");
const MenuItem = require("../models/MenuItem");
const ImageAsset = require("../models/ImageAsset");
const PrintStation = require("../models/PrintStation");
const PrintCounter = require("../models/PrintCounter");
const { cleanCategories, assertCategoriesFree, applyStationCategories, stationByCategory, stationAfterMove } = require("../utils/stationCategories");
const RateCategory = require("../models/RateCategory");
const { checkCombo } = require("../utils/menuCombo");
const StockGroup = require("../models/StockGroup");
const ReceiptNote = require("../models/ReceiptNote");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getTenantModel } = require("../config/adminDb");
const StockItemMaster = require("../models/StockItemMaster");
const { menuVersion, cachedMenuJson } = require("../utils/menuCache");

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// req.tenant comes from tenantResolver's in-memory cache (up to 5 min stale, see
// server/middlewares/tenantResolver.js). That's fine for display-only fields, but for gates that
// decide whether to silently strip data the tenant just enabled (rateOptions/itemCode below), a
// stale "disabled" reading would wipe values the tenant explicitly turned on moments ago. Re-read
// just these two flags straight from the admin DB so the gate reflects the current toggle state.
async function getFreshTenantFlags(req) {
  if (!req.tenant?.tenantId) {
    return {
      rateOptionsEnabled: !!req.tenant?.rateOptionsEnabled,
      itemCodeEnabled: !!req.tenant?.itemCodeEnabled,
      barModuleEnabled: !!req.tenant?.barModuleEnabled,
      comboEnabled: !!req.tenant?.comboEnabled,
      botEnabled: !!req.tenant?.botEnabled,
      qrOrderingEnabled: !!req.tenant?.qrOrderingEnabled,
    };
  }

  const fresh = await getTenantModel()
    .findOne({ tenantId: req.tenant.tenantId })
    .select("rateOptionsEnabled itemCodeEnabled barModuleEnabled comboEnabled botEnabled qrOrderingEnabled")
    .lean();

  return {
    rateOptionsEnabled: !!fresh?.rateOptionsEnabled,
    itemCodeEnabled: !!fresh?.itemCodeEnabled,
    barModuleEnabled: !!fresh?.barModuleEnabled,
    comboEnabled: !!fresh?.comboEnabled,
    botEnabled: !!fresh?.botEnabled,
    qrOrderingEnabled: !!fresh?.qrOrderingEnabled,
  };
}

const { cleanModifiers } = require("../utils/qrModifiers");

const cleanAddOns = (value, selfId = "") =>
  [...new Set(parseArrayInput(value).map(String))]
    .filter((id) => mongoose.Types.ObjectId.isValid(id) && id !== String(selfId))
    .slice(0, 30);

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parsePrepTime(input) {
  const value = String(input || "").trim();
  const match = value.match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

function parseArrayInput(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return [];

    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  return [];
}

function normalizeMenuImages(body = {}) {
  const imageEntries = parseArrayInput(body.images);
  const imageAssetIds = parseArrayInput(body.imageAssetIds).map((assetId) => ({ assetId }));
  const combined = imageEntries.length ? imageEntries : imageAssetIds;

  const normalized = combined
    .map((item, index) => {
      const assetId = item?.assetId || item?.imageAssetId || item?.id || item?._id;
      if (!mongoose.Types.ObjectId.isValid(assetId)) return null;

      return {
        assetId,
        altText: String(item.altText || "").trim(),
        sortOrder: Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : index,
        isPrimary: item.isPrimary === true || String(item.isPrimary).trim().toLowerCase() === "true",
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.sortOrder - right.sortOrder);

  if (normalized.length && !normalized.some((image) => image.isPrimary)) {
    normalized[0].isPrimary = true;
  }

  return normalized;
}

// Sanitizes a "Portion Control" recipe payload — same trust boundary as rateOptions/uomConversions
// above: never persist whatever shape the client happened to send, always rebuild it field-by-field.
// Ingredient cost figures (Gross Qty Required, Ingredient Cost, Total Recipe Cost, Food Cost %,
// Gross Profit %) are deliberately NOT part of this shape — they're pure derivations of these raw
// inputs + the item's own `price`, recomputed on the client every render, never persisted.
function buildPortionControlPayload(raw) {
  const source = raw && typeof raw === "object" ? raw : {};

  const ingredients = parseArrayInput(source.ingredients)
    .map((ingredient) => ({
      name: String(ingredient?.name || "").trim(),
      unit: String(ingredient?.unit || "").trim(),
      netQty: Number(ingredient?.netQty) || 0,
      wastagePercent: Math.min(100, Math.max(0, Number(ingredient?.wastagePercent) || 0)),
      purchaseRate: Number(ingredient?.purchaseRate) || 0,
    }))
    .filter((ingredient) => ingredient.name);

  return {
    enabled: Boolean(source.enabled),
    recipeCode: String(source.recipeCode || "").trim(),
    servingSizeGm: Number(source.servingSizeGm) || 0,
    yieldPercent: Math.min(100, Math.max(0, Number(source.yieldPercent) || 0)),
    applicableFor: parseArrayInput(source.applicableFor).map((v) => String(v).trim()).filter(Boolean),
    ingredients,
  };
}

function getAssetUrl(asset) {
  return asset?.source?.secureUrl || asset?.source?.url || "";
}

function serializeMenuItem(item) {
  const raw = typeof item.toObject === "function" ? item.toObject() : item;
  const images = (raw.images || [])
    .map((image) => {
      const asset = image.assetId && typeof image.assetId === "object" ? image.assetId : null;
      const assetId = asset?._id || image.assetId || null;
      if (!assetId) return null;

      return {
        assetId,
        altText: String(image.altText || asset?.altText || "").trim(),
        sortOrder: Number(image.sortOrder) || 0,
        isPrimary: Boolean(image.isPrimary),
        url: getAssetUrl(asset),
        asset,
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.sortOrder - right.sortOrder);

  const primaryImage = images.find((image) => image.isPrimary) || images[0] || null;

  return {
    ...raw,
    images,
    imageUrl: primaryImage?.url || "",
    primaryImageUrl: primaryImage?.url || "",
  };
}

async function validateImageAssets(images = []) {
  if (!images.length) return;

  const assetIds = [...new Set(images.map((image) => String(image.assetId)))];
  const assets = await ImageAsset.find({
    _id: { $in: assetIds },
    status: { $ne: "deleted" },
  }).select("_id");

  if (assets.length !== assetIds.length) {
    throw new ErrorHandler("One or more image assets are invalid", 400);
  }
}

// slimImages: the menu list only needs an image's address, not its file details (a large menu was
// sending those for every item). Create/update/detail answers keep the full asset as before.
function populateMenuImages(query, { slimImages = false } = {}) {
  return query
    .populate({
      path: "images.assetId",
      select: slimImages ? "altText source" : "name altText caption folder category source file status isPublic",
    })
    .populate({ path: "kotStation", select: "name printerName active" })
    .populate({ path: "rateOptions.category", select: "name active" })
    .populate({ path: "rateOptions.stockItem", select: "name unit isLiquor active" })
    .populate({ path: "stockGroup", select: "name hsn taxType rateHistory active" });
}

let menuDefaults;
function withDefaults(item) {
  if (!menuDefaults) {
    const blank = new MenuItem().toObject({ depopulate: true });
    delete blank._id;
    menuDefaults = JSON.stringify(blank);
  }
  return { ...JSON.parse(menuDefaults), ...item };
}

function buildMenuItemPayload(body = {}, userId) {
  const name = String(body.name || "").trim();
  const categoryLabel = String(body.categoryLabel || "").trim();
  const subCategory = String(body.subCategory || "").trim();
  const slug = slugify(body.slug || name) || `item-${Date.now()}`;

  return {
    name,
    // Was missing entirely before — a brand-new item saved with a KOT Short Name typed in the
    // Add dialog silently dropped it (updateMenuItem spreads req.body raw and kept it fine on
    // edit, but createMenuItem always built its payload through this function, which never
    // copied body.shortName). Fixed incidentally while adding itemCode alongside it below.
    shortName: String(body.shortName || "").trim(),
    itemCode: String(body.itemCode || "").trim().toUpperCase(),
    isLiquor: !!body.isLiquor,
    ...(body.addOnItems !== undefined && { addOnItems: cleanAddOns(body.addOnItems) }),
    ...(body.qrModifiers !== undefined && { qrModifiers: cleanModifiers(body.qrModifiers) }),
    slug,
    category: slugify(body.category || categoryLabel),
    categoryLabel,
    subCategory,
    dietaryType: body.dietaryType || "veg",
    price: Number(body.price) || 0,
    prepTimeMinutes: parsePrepTime(body.prepTimeMinutes || body.prepTimeLabel || body.prepTime),
    prepTimeLabel: String(body.prepTimeLabel || body.prepTime || "").trim(),
    description: String(body.description || "").trim(),
    hsn: String(body.hsn || "").trim(),
    // Optional — unassigned (null) keeps the item on the existing flat-rate GST/VAT behavior
    // untouched. Only set once a Stock Group is deliberately assigned via the Menu Item dialog.
    stockGroup: mongoose.Types.ObjectId.isValid(body.stockGroup) ? body.stockGroup : null,
    uom: String(body.uom || "").trim(),
    allowDecimalQty: Boolean(body.allowDecimalQty),
    uomConversions: parseArrayInput(body.uomConversions)
      .map((c) => ({ label: String(c.label || "").trim(), factor: Number(c.factor) || 0 }))
      .filter((c) => c.label && c.factor > 0),
    images: normalizeMenuImages(body),
    status: body.status || "available",
    sortOrder: Number(body.sortOrder) || 0,
    kotStation: mongoose.Types.ObjectId.isValid(body.kotStation) ? body.kotStation : null,
    rateOptions: parseArrayInput(body.rateOptions)
      .map((r) => ({
        category: r.category,
        price: Number(r.price),
        stockItem: mongoose.Types.ObjectId.isValid(r.stockItem) ? r.stockItem : null,
        consumeQty: Math.max(0, Number(r.consumeQty) || 0),
      }))
      .filter((r) => mongoose.Types.ObjectId.isValid(r.category) && r.price >= 0),
    portionControl: buildPortionControlPayload(body.portionControl),
    createdBy: userId,
    updatedBy: userId,
  };
}

// const createMenuItem = catchAsync(async (req, res, next) => {
//   const payload = buildMenuItemPayload(req.body, req.user?._id);

//   if (!payload.name || !payload.categoryLabel || !payload.subCategory) {
//     return next(new ErrorHandler("name, categoryLabel and subCategory are required", 400));
//   }

//   await validateImageAssets(payload.images);

//   const existing = await MenuItem.findOne({ slug: payload.slug });
//   if (existing) {
//     return next(new ErrorHandler("Menu item slug already exists", 400));
//   }

//   const createdMenuItem = await MenuItem.create(payload);
//   const menuItem = await populateMenuImages(MenuItem.findById(createdMenuItem._id));

//   res.status(201).json({
//     success: true,
//     status: 201,
//     message: "Menu item created successfully",
//     data: serializeMenuItem(menuItem),
//   });
// });

const createMenuItem = catchAsync(async (req, res, next) => {
  // ✅ Support both single object and array
  const inputItems = Array.isArray(req.body) ? req.body : [req.body];

  if (!inputItems.length) {
    return next(new ErrorHandler("No data provided", 400));
  }

  const { rateOptionsEnabled, itemCodeEnabled, barModuleEnabled, comboEnabled, qrOrderingEnabled } = await getFreshTenantFlags(req);

  const createdItems = [];
  const skippedItems = [];
  const categoryStations = await stationByCategory();

  for (const rawItem of inputItems) {
    try {
      const payload = buildMenuItemPayload(rawItem, req.user?._id);
      // Rate Options is a tenant-gated feature (Tenant.rateOptionsEnabled, brain.md §16.9) — a
      // disabled tenant must not be able to persist rate tiers via a direct API call even if the
      // UI that normally builds this field is hidden.
      if (!rateOptionsEnabled) payload.rateOptions = [];
      // Item Code is tenant-gated the same way (Tenant.itemCodeEnabled, brain.md §24).
      if (!itemCodeEnabled) payload.itemCode = "";
      if (!qrOrderingEnabled) {
        delete payload.addOnItems;
        delete payload.qrModifiers;
      }
      // Liquor Item is tenant-gated by Bar Module the same way (Tenant.barModuleEnabled) — a
      // non-bar tenant can never persist isLiquor:true even via a direct API call.
      if (!barModuleEnabled) {
        payload.isLiquor = false;
        // Same gate for each rate option's stock-consumption link — a non-bar tenant's rate tiers
        // (e.g. "Student" pricing) must never persist a stock deduction link.
        payload.rateOptions = (payload.rateOptions || []).map((r) => ({ ...r, stockItem: null, consumeQty: 0 }));
      }

      // ✅ Validation
      if (!payload.name || !payload.categoryLabel || !payload.subCategory) {
        skippedItems.push({
          item: rawItem,
          reason: "Missing required fields",
        });
        continue;
      }

      if (comboEnabled && rawItem.isCombo === true) {
        const combo = await checkCombo(rawItem.comboItems, { category: payload.category });
        if (combo.error) {
          skippedItems.push({ item: rawItem, reason: combo.error });
          continue;
        }
        // A combo has one price and no sizes, units or recipe of its own.
        Object.assign(payload, { isCombo: true, comboItems: combo.comboItems, dietaryType: combo.dietaryType, rateOptions: [], uom: "", uomConversions: [] });
        payload.portionControl = buildPortionControlPayload();
      }

      if (!payload.kotStation) payload.kotStation = categoryStations.get(payload.category) || null;

      // ✅ Validate images
      await validateImageAssets(payload.images);

      // ✅ Check duplicate slug
      const existing = await MenuItem.findOne({ slug: payload.slug });
      if (existing) {
        skippedItems.push({
          item: rawItem,
          reason: "Duplicate slug",
        });
        continue;
      }

      // ✅ Check duplicate item code (only when set — blank codes never collide)
      if (payload.itemCode) {
        const dupeCode = await MenuItem.findOne({ itemCode: payload.itemCode });
        if (dupeCode) {
          skippedItems.push({
            item: rawItem,
            reason: `Item Code "${payload.itemCode}" is already used by another item`,
          });
          continue;
        }
      }

      const created = await MenuItem.create(payload);
      const menuItem = await populateMenuImages(
        MenuItem.findById(created._id)
      );

      createdItems.push(serializeMenuItem(menuItem));
    } catch (error) {
      skippedItems.push({
        item: rawItem,
        reason: error.message,
      });
    }
  }

  res.status(201).json({
    success: true,
    status: 201,
    message: "Menu items processed",
    total: inputItems.length,
    createdCount: createdItems.length,
    skippedCount: skippedItems.length,
    data: createdItems,
    skipped: skippedItems, // 🔥 very useful for debugging
  });
});

const getMenuItems = catchAsync(async (req, res) => {
  const filter = { isActive: true };

  if (req.query.status && req.query.status !== "all") filter.status = req.query.status;
  if (req.query.category) filter.category = req.query.category;
  if (req.query.dietaryType) filter.dietaryType = req.query.dietaryType;
  if (req.query.search) filter.$text = { $search: String(req.query.search).trim() };

  // lean: a large menu was spending most of this request building Mongoose documents. withDefaults
  // gives an item saved before a field existed the same shape a document would have had.
  const buildJson = async () => {
    const items = await populateMenuImages(
      MenuItem.find(filter).sort({ category: 1, subCategory: 1, sortOrder: 1, name: 1 }).lean(),
      { slimImages: true }
    );
    return JSON.stringify({
      success: true,
      status: 200,
      message: "Menu items fetched successfully",
      count: items.length,
      data: items.map((item) => serializeMenuItem(withDefaults(item))),
    });
  };

  // Answered from a cache keyed by the version of the menu and its masters, so an edit shows up on
  // the next request. If the version cannot be read, the menu is built fresh exactly as before.
  const version = await menuVersion([MenuItem, PrintStation, RateCategory, StockGroup, StockItemMaster]).catch(() => null);
  if (!version) {
    res.status(200).type("application/json").send(await buildJson());
    return;
  }
  await cachedMenuJson(req, res, { version, scope: req.tenant?.dbName || "default", query: req.query, build: buildJson });
});

const getMenuItemById = catchAsync(async (req, res, next) => {
  const item = await populateMenuImages(MenuItem.findById(req.params.id));
  if (!item) return next(new ErrorHandler("Menu item not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Menu item fetched successfully",
    data: serializeMenuItem(item),
  });
});

const updateMenuItem = catchAsync(async (req, res, next) => {
  const updates = { ...req.body, updatedBy: req.user?._id };

  if ("kotStation" in updates) {
    updates.kotStation = mongoose.Types.ObjectId.isValid(updates.kotStation) ? updates.kotStation : null;
  }
  if ("stockGroup" in updates) {
    updates.stockGroup = mongoose.Types.ObjectId.isValid(updates.stockGroup) ? updates.stockGroup : null;
  }
  const { isCombo, comboItems } = updates;
  delete updates.isCombo;
  delete updates.comboItems;
  delete updates.$unset;
  if (typeof isCombo === "boolean" && (await getFreshTenantFlags(req)).comboEnabled) {
    if (isCombo) {
      const current = await MenuItem.findById(req.params.id).select("category");
      if (!current) return next(new ErrorHandler("Menu item not found", 404));
      const category = updates.category || (updates.categoryLabel ? slugify(updates.categoryLabel) : current.category);
      const combo = await checkCombo(comboItems, { selfId: req.params.id, category });
      if (combo.error) return next(new ErrorHandler(combo.error, 400));
      const usedIn = await MenuItem.findOne({ "comboItems.menuItem": req.params.id, isActive: true }).select("name");
      if (usedIn) return next(new ErrorHandler(`This item is part of the combo "${usedIn.name}", so it cannot be a combo itself`, 400));
      Object.assign(updates, { isCombo: true, comboItems: combo.comboItems, dietaryType: combo.dietaryType, rateOptions: [], uom: "", uomConversions: [], portionControl: {} });
    } else {
      updates.$unset = { isCombo: 1, comboItems: 1 };
    }
  }

  if ("addOnItems" in updates || "qrModifiers" in updates) {
    const flags = await getFreshTenantFlags(req);
    // Switched-off features leave the saved values alone.
    if (!flags.qrOrderingEnabled) delete updates.addOnItems;
    else if ("addOnItems" in updates) updates.addOnItems = cleanAddOns(updates.addOnItems, req.params.id);
    if (!flags.qrOrderingEnabled) delete updates.qrModifiers;
    else if ("qrModifiers" in updates) updates.qrModifiers = cleanModifiers(updates.qrModifiers);
  }

  const needsTenantFlags = "rateOptions" in updates || "itemCode" in updates || "isLiquor" in updates;
  const { rateOptionsEnabled, itemCodeEnabled, barModuleEnabled } = needsTenantFlags
    ? await getFreshTenantFlags(req)
    : {};
  if ("rateOptions" in updates) {
    // Tenant-gated (Tenant.rateOptionsEnabled, brain.md §16.9) — reject persisting rate tiers
    // via direct API call when disabled, even though the UI that builds this field is hidden.
    updates.rateOptions = !rateOptionsEnabled ? [] : parseArrayInput(updates.rateOptions)
      .map((r) => ({
        category: r.category,
        price: Number(r.price),
        // Stock-consumption link is Bar Module-gated the same way isLiquor is below.
        stockItem: barModuleEnabled && mongoose.Types.ObjectId.isValid(r.stockItem) ? r.stockItem : null,
        consumeQty: barModuleEnabled ? Math.max(0, Number(r.consumeQty) || 0) : 0,
      }))
      .filter((r) => mongoose.Types.ObjectId.isValid(r.category) && r.price >= 0);
  }
  if ("isLiquor" in updates) {
    // Tenant-gated (Tenant.barModuleEnabled) — reject persisting isLiquor:true via direct API
    // call when Bar Module is off, even though the UI toggle that sets this is hidden.
    updates.isLiquor = barModuleEnabled ? !!updates.isLiquor : false;
  }
  if ("itemCode" in updates) {
    // Tenant-gated (Tenant.itemCodeEnabled, brain.md §24) — reject persisting a code via direct
    // API call when disabled, even though the UI that builds this field is hidden.
    updates.itemCode = !itemCodeEnabled ? "" : String(updates.itemCode || "").trim().toUpperCase();
    if (updates.itemCode) {
      const dupeCode = await MenuItem.findOne({ itemCode: updates.itemCode, _id: { $ne: req.params.id } });
      if (dupeCode) return next(new ErrorHandler(`Item Code "${updates.itemCode}" is already used by another item`, 400));
    }
  }
  if (updates.name && !updates.slug) updates.slug = slugify(updates.name);
  if (updates.categoryLabel && !updates.category) updates.category = slugify(updates.categoryLabel);
  if (updates.prepTime || updates.prepTimeLabel) {
    updates.prepTimeLabel = String(updates.prepTimeLabel || updates.prepTime || "").trim();
    updates.prepTimeMinutes = parsePrepTime(updates.prepTimeMinutes || updates.prepTimeLabel);
  }
  if ("images" in updates || "imageAssetIds" in updates) {
    updates.images = normalizeMenuImages(updates);
    await validateImageAssets(updates.images);
  }
  if ("portionControl" in updates) {
    updates.portionControl = buildPortionControlPayload(updates.portionControl);
  }

  if (updates.category) {
    const current = await MenuItem.findById(req.params.id).select("category kotStation").lean();
    if (current && updates.category !== current.category) {
      const station = stationAfterMove({
        map: await stationByCategory(),
        current,
        nextCategory: updates.category,
        submitted: "kotStation" in updates ? updates.kotStation : undefined,
      });
      if (station !== undefined) updates.kotStation = station;
    }
  }

  const item = await populateMenuImages(MenuItem.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  }));

  if (!item) return next(new ErrorHandler("Menu item not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Menu item updated successfully",
    data: serializeMenuItem(item),
  });
});

const toggleMenuItemAvailability = catchAsync(async (req, res, next) => {
  const item = await MenuItem.findById(req.params.id);
  if (!item) return next(new ErrorHandler("Menu item not found", 404));

  item.status = item.status === "out-of-stock" ? "available" : "out-of-stock";
  item.updatedBy = req.user?._id;
  await item.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Menu item availability updated successfully",
    data: serializeMenuItem(await populateMenuImages(MenuItem.findById(item._id))),
  });
});

const deleteMenuItem = catchAsync(async (req, res, next) => {
  // Removing a part would leave its combos selling something that is no longer on the menu.
  const usedIn = await MenuItem.find({ "comboItems.menuItem": req.params.id, isActive: true }).select("name");
  if (usedIn.length) {
    const names = usedIn.map((combo) => `"${combo.name}"`).join(", ");
    return next(new ErrorHandler(`This item is part of the combo ${names}. Remove it from the combo first.`, 400));
  }

  const item = await MenuItem.findByIdAndUpdate(req.params.id, { isActive: false, deletedAt: new Date() }, { new: true });
  if (!item) return next(new ErrorHandler("Menu item not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Menu item removed successfully",
  });
});

const getMenuOptions = catchAsync(async (req, res) => {
  const items = await populateMenuImages(
    MenuItem.find({ isActive: true })
      .select("_id name slug category categoryLabel subCategory dietaryType status price prepTimeLabel hsn stockGroup uom allowDecimalQty uomConversions images kotStation rateOptions")
      .sort({ category: 1, subCategory: 1, sortOrder: 1, name: 1 })
  );

  res.status(200).json({
    success: true,
    status: 200,
    message: "Menu options fetched successfully",
    count: items.length,
    data: items.map(serializeMenuItem),
  });
});

// ─── PRINT STATIONS (kitchen grouping — Kitchen/Bar/Beverage/etc.) ───────────

const getPrintStations = catchAsync(async (req, res) => {
  const stations = await PrintStation.find({ active: true }).sort({ name: 1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Print stations fetched successfully",
    count: stations.length,
    data: stations,
  });
});

const createPrintStation = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  const printerName = String(req.body.printerName || "").trim();
  if (!name) {
    return next(new ErrorHandler("name is required", 400));
  }

  const categories = cleanCategories(req.body.categories);
  await assertCategoriesFree(categories, null);

  const station = await PrintStation.create({ name, printerName, categories });
  await applyStationCategories(station._id, [], categories);

  res.status(201).json({
    success: true,
    status: 201,
    message: "Print station created successfully",
    data: station,
  });
});

const updatePrintStation = catchAsync(async (req, res, next) => {
  const updates = {};
  if ("name" in req.body) updates.name = String(req.body.name || "").trim();
  if ("printerName" in req.body) updates.printerName = String(req.body.printerName || "").trim();

  const existing = await PrintStation.findById(req.params.id).select("categories").lean();
  if (!existing) return next(new ErrorHandler("Print station not found", 404));
  // Left out of the request = categories unchanged.
  if ("categories" in req.body) {
    updates.categories = cleanCategories(req.body.categories);
    await assertCategoriesFree(updates.categories, req.params.id);
  }

  const station = await PrintStation.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });
  if (!station) return next(new ErrorHandler("Print station not found", 404));
  if (updates.categories) await applyStationCategories(station._id, existing.categories || [], updates.categories);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Print station updated successfully",
    data: station,
  });
});

const deletePrintStation = catchAsync(async (req, res, next) => {
  const station = await PrintStation.findByIdAndUpdate(req.params.id, { active: false, categories: [] }, { new: true });
  if (!station) return next(new ErrorHandler("Print station not found", 404));
  // Items left on a removed station get no station.
  await MenuItem.updateMany({ kotStation: station._id }, { kotStation: null });
  // Its printer choice on each Print Agent counter goes with it.
  await PrintCounter.updateMany({}, { $unset: { [`assignments.stations.${station._id}`]: "" } });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Print station removed successfully",
  });
});

// ─── RATE CATEGORIES (named per-customer-type pricing tiers, e.g. Student/Staff) ───

const getRateCategories = catchAsync(async (req, res) => {
  const categories = await RateCategory.find({ active: true }).sort({ name: 1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Rate categories fetched successfully",
    count: categories.length,
    data: categories,
  });
});

const createRateCategory = catchAsync(async (req, res, next) => {
  if (!req.tenant?.rateOptionsEnabled) {
    return next(new ErrorHandler("Rate Options is not enabled for this property", 403));
  }
  const name = String(req.body.name || "").trim();
  if (!name) {
    return next(new ErrorHandler("name is required", 400));
  }

  const category = await RateCategory.create({ name });

  res.status(201).json({
    success: true,
    status: 201,
    message: "Rate category created successfully",
    data: category,
  });
});

const updateRateCategory = catchAsync(async (req, res, next) => {
  if (!req.tenant?.rateOptionsEnabled) {
    return next(new ErrorHandler("Rate Options is not enabled for this property", 403));
  }
  const updates = {};
  if ("name" in req.body) updates.name = String(req.body.name || "").trim();

  const category = await RateCategory.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });
  if (!category) return next(new ErrorHandler("Rate category not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Rate category updated successfully",
    data: category,
  });
});

const deleteRateCategory = catchAsync(async (req, res, next) => {
  const category = await RateCategory.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!category) return next(new ErrorHandler("Rate category not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Rate category removed successfully",
  });
});

// ─── STOCK GROUPS (HSN + effective-dated GST/VAT %, e.g. "Beverage" @ 12% from 2026-11-10) ──
// Menu Items optionally point at one of these (MenuItem.stockGroup) instead of each item having
// its own flat hardcoded rate — editing the group's rate/HSN here changes it for every item
// assigned to it, going forward only (old bills keep whatever rate was in force on their own
// businessDate — see restaurantBillItems.js's resolveStockGroupRate).

// changedBy per rate entry (2026-11-07) — who added THIS rate, not just who last touched the group
// (see StockGroup.js's own comment). existingHistory lets an unchanged older entry keep whoever
// originally added it instead of being silently reattributed to whoever is saving now; an entry
// with no match (brand-new, or an old record predating this field) is attributed to the current user.
function parseRateHistory(input, existingHistory = [], userId = null) {
  return parseArrayInput(input)
    .map((r) => {
      const rate = Number(r.rate);
      const effectiveFrom = r.effectiveFrom ? new Date(r.effectiveFrom) : null;
      const existing = effectiveFrom && Number.isFinite(rate)
        ? existingHistory.find((e) => Number(e.rate) === rate && e.effectiveFrom && new Date(e.effectiveFrom).getTime() === effectiveFrom.getTime())
        : null;
      const changedBy = existing?.changedBy?._id || existing?.changedBy || r.changedBy || userId || null;
      return { rate, effectiveFrom, changedBy };
    })
    .filter((r) => Number.isFinite(r.rate) && r.rate >= 0 && r.rate <= 100 && r.effectiveFrom && !Number.isNaN(r.effectiveFrom.getTime()));
}

const getStockGroups = catchAsync(async (req, res) => {
  const groups = await StockGroup.find({ active: true }).sort({ name: 1 }).populate('rateHistory.changedBy', 'name');

  res.status(200).json({
    success: true,
    status: 200,
    message: "Stock groups fetched successfully",
    count: groups.length,
    data: groups,
  });
});

const createStockGroup = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("name is required", 400));

  // Empty rateHistory is allowed on create (e.g. "Load from Categories" bulk-creates groups by
  // name only, rate added per-group afterward) — resolveStockGroupRate() already treats a group
  // with no applicable rate as "unassigned", same as no group at all, so this is safe: a bill
  // never silently taxes at 0% because of a rate-less group, it just falls through to the item's
  // own legacy flat rate until someone adds one.
  const rateHistory = parseRateHistory(req.body.rateHistory, [], req.user?._id);

  let group = await StockGroup.create({
    name,
    hsn: String(req.body.hsn || "").trim(),
    taxType: req.body.taxType === "VAT" ? "VAT" : "GST",
    rateHistory,
    createdBy: req.user?._id,
    updatedBy: req.user?._id,
  });
  group = await group.populate('rateHistory.changedBy', 'name');

  res.status(201).json({
    success: true,
    status: 201,
    message: "Stock group created successfully",
    data: group,
  });
});

const updateStockGroup = catchAsync(async (req, res, next) => {
  const existingGroup = await StockGroup.findById(req.params.id);
  if (!existingGroup) return next(new ErrorHandler("Stock group not found", 404));

  const updates = { updatedBy: req.user?._id };
  if ("name" in req.body) updates.name = String(req.body.name || "").trim();
  if ("hsn" in req.body) updates.hsn = String(req.body.hsn || "").trim();
  if ("taxType" in req.body) updates.taxType = req.body.taxType === "VAT" ? "VAT" : "GST";
  if ("rateHistory" in req.body) {
    const rateHistory = parseRateHistory(req.body.rateHistory, existingGroup.rateHistory || [], req.user?._id);
    if (!rateHistory.length) {
      return next(new ErrorHandler("At least one rate with an effective-from date is required", 400));
    }
    updates.rateHistory = rateHistory;
  }

  let group = await StockGroup.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });
  if (!group) return next(new ErrorHandler("Stock group not found", 404));
  group = await group.populate('rateHistory.changedBy', 'name');

  res.status(200).json({
    success: true,
    status: 200,
    message: "Stock group updated successfully",
    data: group,
  });
});

const deleteStockGroup = catchAsync(async (req, res, next) => {
  const group = await StockGroup.findByIdAndUpdate(req.params.id, { active: false }, { new: true });
  if (!group) return next(new ErrorHandler("Stock group not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Stock group removed successfully",
  });
});

// Average purchase `rate` per distinct item name across Receipt Note purchase history — powers
// the Menu Item "Portion Control" recipe costing feature's Purchase Rate auto-fill (Ingredient
// Name is matched case-insensitively against past Receipt Note item names, same
// lookup-over-history-not-a-master philosophy as receiptNoteController.getReceiptNoteParties).
// Lives here (not in receiptNoteController.js) even though it reads the ReceiptNote model,
// because it's consumed by the Menu Item dialog and must follow the "menu"/"menu-management"
// module + permission gates, not Receipt Note's "restaurant-inventory" gate — Portion Control does
// not require Restaurant Inventory to be enabled. Receipt Note items have no separate `unit`
// field, so this is a straight average of the historical `rate` value as entered — no unit
// conversion.
const getIngredientPurchaseRates = catchAsync(async (req, res) => {
  const receiptNotes = await ReceiptNote.find({ active: true, status: { $ne: "cancelled" } })
    .select("items.itemName items.rate")
    .lean();

  const totals = new Map(); // key: lowercase itemName -> { itemName, sum, count }
  for (const receiptNote of receiptNotes) {
    for (const item of receiptNote.items || []) {
      const itemName = String(item.itemName || "").trim();
      const key = itemName.toLowerCase();
      if (!key) continue;

      if (!totals.has(key)) totals.set(key, { itemName, sum: 0, count: 0 });
      const entry = totals.get(key);
      entry.sum += Number(item.rate) || 0;
      entry.count += 1;
    }
  }

  const data = Array.from(totals.values())
    .map((entry) => ({ itemName: entry.itemName, avgRate: entry.count ? round2(entry.sum / entry.count) : 0 }))
    .sort((a, b) => a.itemName.localeCompare(b.itemName));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Ingredient purchase rates fetched successfully",
    data,
  });
});

module.exports = {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  toggleMenuItemAvailability,
  deleteMenuItem,
  getMenuOptions,
  getIngredientPurchaseRates,
  getPrintStations,
  createPrintStation,
  updatePrintStation,
  deletePrintStation,
  getRateCategories,
  createRateCategory,
  updateRateCategory,
  deleteRateCategory,
  getStockGroups,
  createStockGroup,
  updateStockGroup,
  deleteStockGroup,
  buildMenuItemPayload,
  getFreshTenantFlags,
};
