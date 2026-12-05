const express = require("express");
const router = express.Router();
const {
  createKitchenTicket,
  getKitchenTickets,
  getKitchenTicketById,
  updateKitchenTicket,
  updateKitchenTicketStatus,
  deleteKitchenTicket,
} = require("../controller/kitchenController");
const { getKotNumber } = require("../controller/kotNumberController");
const requireTenantFlag = require("../middlewares/requireTenantFlag");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.post("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKey: "kitchen" }), createKitchenTicket);
router.post("/kot-number", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKey: "kitchen" }), requireTenantFlag("compactKotDaySerialEnabled"), getKotNumber);
router.get("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKey: "kitchen" }), getKitchenTickets);
router.get("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKey: "kitchen" }), getKitchenTicketById);
router.put("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKey: "kitchen" }), updateKitchenTicket);
router.patch("/:id/status", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER, ROLES.CHEF], { permissionKey: "kitchen" }), updateKitchenTicketStatus);
router.delete("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "kitchen" }), deleteKitchenTicket);

module.exports = router;
