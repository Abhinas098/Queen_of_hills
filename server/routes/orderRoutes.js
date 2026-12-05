const express = require("express");
const router = express.Router();
const {
  createOrder,
  getOrders,
  getOrderById,
  updateOrder,
  updateOrderStatus,
  cancelOrder,
  cancelOrderItem,
  deleteOrder,
  getRoomServicePending,
  quoteHappyHour,
  applyTableBillHappyHour,
  getRunningHappyHour,
  setTableHappyHour,
  updateItemNotes,
} = require("../controller/orderController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.post("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), createOrder);
router.get("/", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), getOrders);
router.get("/room-service-pending", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), getRoomServicePending);
router.post("/happy-hour/bill", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), applyTableBillHappyHour);
router.post("/happy-hour/quote", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), quoteHappyHour);
router.get("/happy-hour/running", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), getRunningHappyHour);
// Its own permission, because it changes the bill. Set from the Access Control page.
router.post("/happy-hour/switch", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "happy-hour-switch" }), setTableHappyHour);
router.get("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), getOrderById);
router.put("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), updateOrder);
router.patch("/:id/item-notes", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), updateItemNotes);
router.patch("/:id/status", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), updateOrderStatus);
router.patch("/:id/cancel", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), cancelOrder);
// Single Item Cancel — same role tier as the whole-order cancel above (agent.md §3, consistency
// over inventing a stricter gate for what's the same class of action, just more granular).
router.patch("/:id/items/:itemId/cancel", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["order", "table", "pos"] }), cancelOrderItem);
router.delete("/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "order" }), deleteOrder);

module.exports = router;
