const express = require("express");
const router = express.Router();

const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");
const {
  listPendingOnlineOrders,
  acceptOnlineOrder,
  rejectOnlineOrder,
  listOnlineOrders,
  markOnlineOrderReady,
  getOnlineBillPreview,
  settleOnlineOrder,
  matchOnlineOrderItems,
  getOnlineOrderSettings,
  updateOnlineOrderSettings,
  sendTestOnlineOrder,
} = require("../controller/onlineOrderController");
const { listConnections, createConnection, rotateSecret, updateConnection, reconcile } = require("../controller/aggregatorConnectionController");
const { getOnlineOrdersReport } = require("../controller/onlineOrderReportController");

// One permission key per job (config/accessControlCatalog.js), the same keys the menu, the pages and the alert use on the
// client, so what a person sees is exactly what the server lets them do.
//   online-orders           answer the alert, see and run orders, print the kitchen ticket
//   restaurant-billing-settlement   create the bill (the same key every other checkout uses)
//   online-orders-report    the report
//   online-orders-settings  Zomato / Swiggy connections (Dyno), GST rule, ready-in time
const canHandle = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "online-orders" })];
const canBill = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" })];
const canReport = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "online-orders-report" })];
const canManage = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "online-orders-settings" })];

// New orders waiting for Accept / Reject (the ringing alert).
router.get("/pending", ...canHandle, listPendingOnlineOrders);
router.patch("/:id/accept", ...canHandle, acceptOnlineOrder);
router.patch("/:id/reject", ...canHandle, rejectOnlineOrder);

// Accepted orders: the Online Orders page.
router.get("/orders", ...canHandle, listOnlineOrders);
router.patch("/:id/ready", ...canHandle, markOnlineOrderReady);
router.patch("/:id/items", ...canHandle, matchOnlineOrderItems);
router.get("/:id/bill-preview", ...canBill, getOnlineBillPreview);
router.post("/:id/settle", ...canBill, settleOnlineOrder);

// Zomato / Swiggy connections (Dyno APIs on a restaurant PC).
router.get("/connections", ...canManage, listConnections);
router.post("/connections", ...canManage, createConnection);
router.put("/connections/:id", ...canManage, updateConnection);
router.post("/connections/:id/rotate", ...canManage, rotateSecret);
router.post("/connections/:id/reconcile", ...canManage, reconcile);

router.get("/report", ...canReport, getOnlineOrdersReport);

router.get("/settings", ...canManage, getOnlineOrderSettings);
router.put("/settings", ...canManage, updateOnlineOrderSettings);
router.post("/test", ...canManage, sendTestOnlineOrder);

module.exports = router;
