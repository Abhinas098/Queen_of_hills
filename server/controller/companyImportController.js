const SupplierMaster = require("../models/SupplierMaster");
const HotelCompany = require("../models/hotel/HotelCompany");
const StockItemMaster = require("../models/StockItemMaster");
const UnitMaster = require("../models/UnitMaster");
const ItemTypeMaster = require("../models/ItemTypeMaster");
const LocationMaster = require("../models/LocationMaster");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { MAX_ROWS, planCompanies } = require("../utils/companyExcelImport");
const { planStockItems } = require("../utils/stockItemExcelImport");
const { planSimpleMaster } = require("../utils/simpleMasterExcelImport");
const { planUpdates } = require("../utils/masterExcelUpdate");

// Company Master Excel Import (Super Admin switch: menuExcelImportEnabled, shown as "Excel Import"). The sheet is read in the
// browser; this saves the rows straight away. A row with a mistake is skipped and reported, the rest are
// saved. A company already in the master (same GST number, or same name when there is none) is skipped.
// `plan(rows, existing, req)` checks the rows; `loadContext(req)` gives it anything else it needs.
const makeImporter = (Model, label, plan = planCompanies, loadContext = async () => ({})) =>
  catchAsync(async (req, res, next) => {
    const rows = req.body.rows;
    if (!Array.isArray(rows) || !rows.length) return next(new ErrorHandler("The sheet has no company rows", 400));
    if (rows.length > MAX_ROWS) return next(new ErrorHandler(`Import at most ${MAX_ROWS} companies at a time. This file has ${rows.length}`, 400));

    const existing = await Model.find({ active: true }).lean();
    const raws = rows.map((row) => row || {});
    const items = plan(raws, existing, await loadContext(req));

    const fresh = items.filter((item) => item.status === "new");
    let addedCount = 0;
    const failed = [];
    if (fresh.length) {
      try {
        const saved = await Model.insertMany(fresh.map((item) => item.data), { ordered: false });
        addedCount = saved.length;
      } catch (error) {
        // With ordered:false the valid rows are still saved; count them and report the rest.
        addedCount = error.insertedDocs?.length ?? error.result?.insertedCount ?? 0;
        console.error(`[companyImport] ${label}: some rows were not saved:`, error.message);
        failed.push({ row: 0, name: "", reason: "Some companies could not be saved. Check the list and import the rest again." });
      }
    }

    let updatedCount = 0;
    if (req.body.updateExisting === true) {
      for (const { item, id, set } of planUpdates(items, raws, existing)) {
        try {
          await Model.updateOne({ _id: id }, { $set: set }, { runValidators: true });
          updatedCount += 1;
          item.status = "updated";
        } catch (error) {
          console.error(`[companyImport] ${label}: "${item.name}" was not updated:`, error.message);
          failed.push({ row: item.row, name: item.name, reason: "It could not be updated" });
        }
      }
    }

    const problems = (status) => items.filter((item) => item.status === status).map(({ row, name, reason }) => ({ row, name, reason }));
    res.status(200).json({
      success: true,
      status: 200,
      message: "Import finished",
      data: { addedCount, updatedCount, skipped: problems("exists"), errors: [...problems("error"), ...failed] },
    });
  });

// Stock Item Master: units and item types come from their own masters; the Liquor Item column only
// exists for a company with the Bar Module.
const loadStockItemContext = async (req) => {
  const [units, itemTypes] = await Promise.all([
    UnitMaster.find({ active: true }).select("name").lean(),
    ItemTypeMaster.find({ active: true }).select("name").lean(),
  ]);
  const modules = req.tenant?.modules;
  return {
    units: units.map((unit) => unit.name),
    itemTypes: itemTypes.map((type) => type.name),
    liquorAllowed: Array.isArray(modules) && modules.includes("bar-module"),
  };
};

// Location, Item Type and Unit masters hold just a name.
const simpleImporter = (Model, label, name, maxLength) =>
  makeImporter(Model, label, (rows, existing) => planSimpleMaster(rows, existing, { label: name, maxLength }));

module.exports = {
  importLocations: simpleImporter(LocationMaster, "location", "Location", 150),
  importItemTypes: simpleImporter(ItemTypeMaster, "item type", "Item Type", 150),
  importUnits: simpleImporter(UnitMaster, "unit", "Unit", 30),
  importStockItems: makeImporter(
    StockItemMaster,
    "stock item",
    (rows, existing, context) => planStockItems(rows, existing, context),
    loadStockItemContext
  ),
  importSuppliers: makeImporter(SupplierMaster, "supplier"),
  importHotelCompanies: makeImporter(HotelCompany, "hotel company"),
};
