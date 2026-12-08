const express = require("express");
const router = express.Router();
const {
  createTable,
  getTables,
  getTableWaiters,
  getReadyForMe,
  getTableById,
  updateTable,
  updateTableStatus,
  markTableBillPrinted,
  clearTableBillPrinted,
  setTableReservedBillNo,
  setTableDiscountDraft,
  saveSplitBillSession,
  reserveTable,
  removeReservation,
  clearTable,
  deleteTable,
} = require("../controller/tableController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.post("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "table" }), createTable);
router.get("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), getTables);
// Before "/:id", which would otherwise take these words for a table id.
router.get("/waiters", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), getTableWaiters);
router.get("/ready", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), getReadyForMe);
router.get("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), getTableById);
router.put("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "table" }), updateTable);
router.patch("/:id/status", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), updateTableStatus);
router.patch("/:id/bill-printed", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), markTableBillPrinted);
// Undo Bill Printed (2026-09-04, agent.md) — Super Admin only, hardcoded, no permissionKey — same
// "truly fixed roles list, not configurable" convention posRoutes.js uses for Cancel E-Invoice.
// This corrects a staff mistake (accidental Print Bill click); it is not a normal POS action any
// role should be grantable into via the Access Control page.
router.patch("/:id/clear-bill-printed", isAuth, checkAccess([ROLES.SUPER_ADMIN]), clearTableBillPrinted);
router.patch("/:id/discount-draft", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), setTableDiscountDraft);
router.patch("/:id/reserved-bill-no", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), setTableReservedBillNo);
router.patch("/:id/split-bill-session", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), saveSplitBillSession);
router.patch("/:id/reserve", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), reserveTable);
router.delete("/:id/reservations/:reservationId", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), removeReservation);
router.patch("/:id/clear", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "table" }), clearTable);
router.delete("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "table" }), deleteTable);

module.exports = router;
