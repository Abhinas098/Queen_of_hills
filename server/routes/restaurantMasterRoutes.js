const express = require("express");
const router = express.Router();

const {
  getSuppliers, createSupplier, updateSupplier, deleteSupplier,
  getStockItems, createStockItem, updateStockItem, deleteStockItem,
  getLocations, createLocation, updateLocation, deleteLocation,
  getItemTypes, createItemType, updateItemType, deleteItemType,
  getUnits, createUnit, updateUnit, deleteUnit,
} = require("../controller/restaurantMasterController");
const { importSuppliers, importStockItems, importLocations, importItemTypes, importUnits } = require("../controller/companyImportController");
const { addTrashRoutes } = require("../controller/masterTrashController");
const requireTenantFlag = require("../middlewares/requireTenantFlag");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// Reuses the existing "menu-management" permission key — this Master data exists to support the
// Menu Item Portion Control feature, so it follows Menu Item's own access level, not a new one.
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" });

router.get("/suppliers", isAuth, guard, getSuppliers);
router.post("/suppliers", isAuth, guard, createSupplier);
router.post("/suppliers/import", isAuth, guard, requireTenantFlag("menuExcelImportEnabled"), importSuppliers);
router.put("/suppliers/:id", isAuth, guard, updateSupplier);
router.delete("/suppliers/:id", isAuth, guard, deleteSupplier);

router.get("/stock-items", isAuth, guard, getStockItems);
router.post("/stock-items", isAuth, guard, createStockItem);
router.post("/stock-items/import", isAuth, guard, requireTenantFlag("menuExcelImportEnabled"), importStockItems);
router.put("/stock-items/:id", isAuth, guard, updateStockItem);
router.delete("/stock-items/:id", isAuth, guard, deleteStockItem);

router.get("/locations", isAuth, guard, getLocations);
router.post("/locations", isAuth, guard, createLocation);
router.post("/locations/import", isAuth, guard, requireTenantFlag("menuExcelImportEnabled"), importLocations);
router.put("/locations/:id", isAuth, guard, updateLocation);
router.delete("/locations/:id", isAuth, guard, deleteLocation);

router.get("/item-types", isAuth, guard, getItemTypes);
router.post("/item-types", isAuth, guard, createItemType);
router.post("/item-types/import", isAuth, guard, requireTenantFlag("menuExcelImportEnabled"), importItemTypes);
router.put("/item-types/:id", isAuth, guard, updateItemType);
router.delete("/item-types/:id", isAuth, guard, deleteItemType);

router.get("/units", isAuth, guard, getUnits);
router.post("/units", isAuth, guard, createUnit);
router.post("/units/import", isAuth, guard, requireTenantFlag("menuExcelImportEnabled"), importUnits);
router.put("/units/:id", isAuth, guard, updateUnit);
router.delete("/units/:id", isAuth, guard, deleteUnit);

// Delete Items and Trash in each Import Excel dialog.
const manageGuard = [isAuth, guard, requireTenantFlag("menuExcelImportEnabled")];
addTrashRoutes(router, "/suppliers", require("../models/SupplierMaster"), manageGuard);
addTrashRoutes(router, "/stock-items", require("../models/StockItemMaster"), manageGuard);
addTrashRoutes(router, "/locations", require("../models/LocationMaster"), manageGuard);
addTrashRoutes(router, "/item-types", require("../models/ItemTypeMaster"), manageGuard);
addTrashRoutes(router, "/units", require("../models/UnitMaster"), manageGuard);

module.exports = router;
