const express = require("express");
const router = express.Router();

const {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  toggleMenuItemAvailability,
  deleteMenuItem,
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
} = require("../controller/menuController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.post("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), createMenuItem);
router.get("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKeys: ["menu-management", "order", "pos", "kitchen", "table", "happy-hour"] }), getMenuItems);

// ── Print Station master routes (must be before /:id to avoid shadow) ─────────
router.get("/stations", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKeys: ["menu-management", "order", "pos", "kitchen", "table"] }), getPrintStations);
router.post("/stations", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), createPrintStation);
router.put("/stations/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), updatePrintStation);
router.delete("/stations/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), deletePrintStation);

// Ingredient purchase-rate lookup (Portion Control's Purchase Rate auto-fill) — must be before /:id
router.get("/ingredient-rates", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), getIngredientPurchaseRates);

// ── Rate Category master routes (named pricing tiers, e.g. Student/Staff) — must be before /:id
router.get("/rate-categories", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKeys: ["menu-management", "order", "pos", "kitchen", "table"] }), getRateCategories);
router.post("/rate-categories", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), createRateCategory);
router.put("/rate-categories/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), updateRateCategory);
router.delete("/rate-categories/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), deleteRateCategory);

// ── Stock Group master routes (HSN + effective-dated GST/VAT %) — must be before /:id
router.get("/stock-groups", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKeys: ["menu-management", "order", "pos", "kitchen", "table"] }), getStockGroups);
router.post("/stock-groups", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), createStockGroup);
router.put("/stock-groups/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), updateStockGroup);
router.delete("/stock-groups/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), deleteStockGroup);

router.get("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKeys: ["menu-management", "order", "pos", "kitchen", "table"] }), getMenuItemById);
router.put("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), updateMenuItem);
router.patch("/toggle/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), toggleMenuItemAvailability);
router.patch("/:id/toggle-stock", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), toggleMenuItemAvailability);
router.delete("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" }), deleteMenuItem);

module.exports = router;
