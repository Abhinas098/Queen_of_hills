const express = require("express");
const router = express.Router();

const { importFood, importBar } = require("../controller/menuImportController");
const { listItems, listTrash, deleteItems, restoreItems } = require("../controller/menuTrashController");
const { importRecipes } = require("../controller/recipeImportController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// The tenant switch (menuExcelImportEnabled) is checked at the mount point in app.js.
const menuGuard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" });
const barGuard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "bar-inventory" });
// A bar import also adds bar stock items and links, so it needs the Bar Inventory switch too.
// tenantResolver sets req.tenant only with MULTI_TENANT on, where "bar-inventory" is in modules.
const barModule = (req, res, next) => {
  if (req.tenant?.modules?.includes("bar-inventory")) return next();
  return res.status(403).json({ success: false, status: 403, message: "Bar Inventory is not enabled for this property" });
};

// Recipes fill Portion Control, so they need that module too.
const portionModule = (req, res, next) => {
  if (!req.tenant || req.tenant.modules?.includes("portion-control")) return next();
  return res.status(403).json({ success: false, status: 403, message: "Portion Control is not enabled for this property" });
};
router.post("/recipes", isAuth, portionModule, menuGuard, importRecipes);

router.post("/food", isAuth, menuGuard, importFood);
router.post("/bar", isAuth, barModule, menuGuard, barGuard, importBar);

router.get("/items", isAuth, menuGuard, listItems);
router.get("/trash", isAuth, menuGuard, listTrash);
router.post("/delete", isAuth, menuGuard, deleteItems);
router.post("/restore", isAuth, menuGuard, restoreItems);

module.exports = router;
