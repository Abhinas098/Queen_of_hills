const mongoose = require("mongoose");
const MenuItem = require("../models/MenuItem");
const StockGroup = require("../models/StockGroup");
const RateCategory = require("../models/RateCategory");
const BarItem = require("../models/BarItem");
const BarMenuLink = require("../models/BarMenuLink");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { buildMenuItemPayload, getFreshTenantFlags } = require("./menuController");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { withBarLock } = require("../utils/barLock");
const { stationByCategory } = require("../utils/stationCategories");
const { MAX_ITEMS, planFood, planBar, readRows, sizeKey, slugOf } = require("../utils/menuExcelImport");

const loadMenu = () =>
  MenuItem.find().select("name slug category categoryLabel subCategory isActive price dietaryType shortName hsn stockGroup rateOptions").lean();
const loadStockGroups = () => StockGroup.find({ active: true }).select("name").lean();

const count = (items, status) => items.filter((item) => item.status === status).length;

// Saves the new items one at a time. Nothing is saved while any row has a mistake.
async function runImport(req, res, next, items, saveItem, updateItem) {
  const summary = { updateCount: count(items, "update"), newCount: count(items, "new"), existsCount: count(items, "exists"), errorCount: count(items, "error") };
  const send = (message, extra = {}) =>
    res.status(200).json({ success: true, status: 200, message, data: { ...summary, items, ...extra } });

  if (items.length > MAX_ITEMS) {
    return next(new ErrorHandler(`Import at most ${MAX_ITEMS} items at a time. This file has ${items.length}`, 400));
  }
  if (req.body.dryRun !== false) return send("Preview ready");
  if (summary.errorCount) return next(new ErrorHandler("Fix the rows with mistakes and upload the file again", 400));
  if (!summary.newCount && !summary.updateCount) return next(new ErrorHandler("There is nothing to import or update", 400));

  let createdCount = 0;
  let updatedCount = 0;
  const failed = [];
  for (const item of items.filter((entry) => entry.status === "new" || entry.status === "update")) {
    try {
      if (item.status === "update") {
        await updateItem(item);
        updatedCount += 1;
      } else {
        await saveItem(item);
        createdCount += 1;
      }
    } catch (error) {
      console.error(`[menuImport] "${item.name}" was not saved:`, error.message);
      failed.push({ name: item.name, reason: error.code === 11000 ? "An item with this name already exists" : error.message });
    }
  }
  return send("Import finished", { createdCount, updatedCount, failed });
}

// The slug is unique across all items, deleted ones too. A name with no English letters or digits
// makes an empty slug.
async function uniqueSlug(name) {
  const slug = slugOf(name) || "item";
  if (slugOf(name) && !(await MenuItem.exists({ slug }))) return slug;
  return `${slug}-${new mongoose.Types.ObjectId()}`;
}

// One import of a company at a time, so a double click cannot add the same items twice. Shares the
// bar stock lock, which also covers menu links added from Bar Inventory.
const locked = (handler) => (req, res, next) => withBarLock(`bar:${req.tenant?.tenantId || "default"}`, () => handler(req, res, next));

const importFood = catchAsync(
  locked(async (req, res, next) => {
    const { rows, error } = readRows(req.body);
    if (error) return next(new ErrorHandler(error, 400));
    const [menuItems, stockGroups] = await Promise.all([loadMenu(), loadStockGroups()]);
    const items = planFood(rows, { menuItems, stockGroups, updateExisting: req.body.updateExisting === true });
    const byId = new Map(menuItems.map((item) => [String(item._id), item]));
    const categoryStations = await stationByCategory();

    return runImport(req, res, next, items, async (item) => {
      const payload = buildMenuItemPayload(
        {
          name: item.name,
          categoryLabel: item.categoryLabel,
          subCategory: item.subCategory,
          price: item.price,
          dietaryType: item.dietaryType,
          shortName: item.shortName,
          hsn: item.hsn,
          stockGroup: item.stockGroupId ? String(item.stockGroupId) : "",
        },
        req.user?._id
      );
      const kotStation = categoryStations.get(payload.category) || null;
      await MenuItem.create({ ...payload, kotStation, slug: await uniqueSlug(item.name), rateOptions: [], itemCode: "", isLiquor: false });
    }, async (item) => {
      const current = byId.get(String(item.existingId));
      // Category fields are built the same way as for a new item.
      const payload = buildMenuItemPayload(
        { name: item.name, categoryLabel: item.categoryLabel, subCategory: item.subCategory, price: item.price },
        req.user?._id
      );
      const set = { updatedBy: req.user?._id };
      const has = (field) => item.changes.includes(field);
      if (has("Stock Group")) set.stockGroup = item.stockGroupId;
      if (has("Price")) set.price = item.price;
      if (has("Category")) {
        set.category = payload.category;
        set.categoryLabel = payload.categoryLabel;
        // A new category brings its print station.
        if (payload.category !== current.category) set.kotStation = categoryStations.get(payload.category) || null;
      }
      if (has("Sub Category")) set.subCategory = payload.subCategory;
      if (has("Veg/Non-Veg")) set.dietaryType = item.dietaryType;
      if (has("Short Name")) set.shortName = item.shortName;
      if (has("HSN")) set.hsn = item.hsn;
      await MenuItem.updateOne({ _id: item.existingId }, { $set: set }, { runValidators: true });
    });
  })
);

const importBar = catchAsync(
  locked(async (req, res, next) => {
    // Read fresh: the cached company record can be a few minutes old.
    const { rateOptionsEnabled, barModuleEnabled } = await getFreshTenantFlags(req);
    if (!rateOptionsEnabled) return next(new ErrorHandler("Bar import needs Rate Options, which is not enabled for this property", 403));

    const { rows, error } = readRows(req.body);
    if (error) return next(new ErrorHandler(error, 400));
    const [menuItems, stockGroups, barItems, categories] = await Promise.all([
      loadMenu(),
      loadStockGroups(),
      BarItem.find().select("name bottleSizeMl active").lean(),
      RateCategory.find({ active: true }).select("name").lean(),
    ]);
    const items = planBar(rows, { menuItems, barItems, stockGroups, updateExisting: req.body.updateExisting === true });
    const categoryStations = await stationByCategory();

    // "30ML" and "30 ml" are the same rate name; one that exists is used again.
    const categoryIds = new Map(categories.map((category) => [sizeKey(category.name), { id: category._id, name: category.name }]));
    const categoryOf = async (name) => {
      if (!categoryIds.has(sizeKey(name))) {
        const created = await RateCategory.create({ name });
        categoryIds.set(sizeKey(name), { id: created._id, name: created.name });
      }
      return categoryIds.get(sizeKey(name));
    };

    return runImport(req, res, next, items, async (item) => {
      const rates = [];
      for (const rate of item.rates) rates.push({ ...rate, category: await categoryOf(rate.name) });

      const payload = buildMenuItemPayload(
        {
          name: item.name,
          categoryLabel: item.categoryLabel,
          subCategory: item.subCategory,
          price: item.price,
          prepTime: "1",
          rateOptions: rates.map((rate) => ({ category: String(rate.category.id), price: rate.price })),
        },
        req.user?._id
      );
      // Liquor Item belongs to the Bar Module, as on the menu item form.
      Object.assign(payload, {
        slug: await uniqueSlug(item.name),
        itemCode: "",
        isLiquor: barModuleEnabled,
        kotStation: categoryStations.get(payload.category) || null,
        stockGroup: item.stockGroupId || null,
      });

      // The menu item, its stock item and its links are saved together or not at all.
      await withTenantTransaction(req, async (session) => {
        let barItemId = item.barItemId;
        if (!barItemId) {
          const [stock] = await BarItem.create(
            [{ name: item.name, category: item.subCategory, bottleSizeMl: item.bottleSizeMl }],
            { session }
          );
          barItemId = stock._id;
        }
        const [menuItem] = await MenuItem.create([payload], { session });
        await BarMenuLink.create(
          rates.map((rate) => ({
            menuItem: menuItem._id,
            menuItemName: menuItem.name,
            rateLabel: rate.category.name,
            barItem: barItemId,
            use: rate.use,
            qty: rate.qty,
            effectiveFrom: new Date(),
          })),
          { session, ordered: true }
        );
      });
    }, async (item) => {
      await MenuItem.updateOne({ _id: item.existingId }, { $set: { stockGroup: item.stockGroupId, updatedBy: req.user?._id } });
    });
  })
);

module.exports = { importFood, importBar };
