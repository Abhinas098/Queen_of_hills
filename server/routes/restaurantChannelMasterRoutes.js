const express = require("express");
const router = express.Router();

const {
  getChannels, createChannel, updateChannel, deleteChannel,
  getSaleTypes, createSaleType, updateSaleType, deleteSaleType,
} = require("../controller/restaurantMasterController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// Separate mount from restaurantMasterRoutes.js (gated by "portion-control") — Channel Master is a
// general restaurant feature, not a Portion Control one, so it lives behind the plain "restaurant"
// module gate instead (same as Table/Kitchen routes in app.js).
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "menu-management" });

// The Happy Hour offer form lists the channels too.
router.get("/channels", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ["menu-management", "happy-hour"] }), getChannels);
router.post("/channels", isAuth, guard, createChannel);
router.put("/channels/:id", isAuth, guard, updateChannel);
router.delete("/channels/:id", isAuth, guard, deleteChannel);

// Sale Type Master (2026-11-23) — flat, channel-independent list (see SaleTypeMaster.js); mounted
// alongside Channel Master since it's the same plain "restaurant" module gate, not portion-control.
router.get("/sale-types", isAuth, guard, getSaleTypes);
router.post("/sale-types", isAuth, guard, createSaleType);
router.put("/sale-types/:id", isAuth, guard, updateSaleType);
router.delete("/sale-types/:id", isAuth, guard, deleteSaleType);

module.exports = router;
