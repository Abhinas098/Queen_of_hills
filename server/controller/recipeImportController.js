// Recipe Excel Import: fills Menu Item Portion Control from a one-sheet-per-item workbook.
const MenuItem = require("../models/MenuItem");
const StockItemMaster = require("../models/StockItemMaster");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { MAX_SHEETS, planRecipes } = require("../utils/recipeExcelImport");

const importRecipes = catchAsync(async (req, res, next) => {
  const sheets = req.body?.sheets;
  if (!Array.isArray(sheets) || !sheets.length || sheets.some((s) => !s || typeof s !== "object")) {
    return next(new ErrorHandler("The file has no recipe sheet", 400));
  }
  if (sheets.length > MAX_SHEETS) return next(new ErrorHandler(`At most ${MAX_SHEETS} sheets at a time`, 400));

  const [menuItems, stockItems] = await Promise.all([
    MenuItem.find({ isActive: true }).select("name isCombo portionControl.ingredients").lean(),
    StockItemMaster.find({ active: true }).select("name unit").lean(),
  ]);
  const items = planRecipes(sheets, { menuItems, stockItems, updateExisting: req.body.updateExisting === true });
  const count = (status) => items.filter((item) => item.status === status).length;
  const data = { items, newCount: count("new"), updateCount: count("update"), existsCount: count("exists"), errorCount: count("error") };

  if (req.body.dryRun === false) {
    data.savedCount = 0;
    data.failed = [];
    for (const item of items.filter((entry) => entry.status === "new" || entry.status === "update")) {
      try {
        await MenuItem.updateOne(
          { _id: item.itemId, isActive: true },
          { $set: { "portionControl.enabled": true, "portionControl.ingredients": item.ingredients, updatedBy: req.user?._id } },
          { runValidators: true }
        );
        data.savedCount += 1;
      } catch (error) {
        console.error(`[recipeImport] "${item.name}" was not saved:`, error.message);
        data.failed.push({ name: item.name, reason: "It could not be saved" });
      }
    }
  }
  res.status(200).json({ success: true, status: 200, data });
});

module.exports = { importRecipes };
