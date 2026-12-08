const express = require("express");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");
const admin = require("../controller/qrAdminController");
const orders = require("../controller/qrOrderController");
const service = require("../controller/qrServiceController");

const router = express.Router();

// "qr-orders": answer customers' orders. "qr-ordering": QR codes, NFC tags and settings.
const canHandle = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "qr-orders" })];
const canManage = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "qr-ordering" })];

// Read on the payment screen, so it follows the right to bill, not the right to answer orders.
const canBill = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKey: "restaurant-billing-settlement" })];
router.get("/payment-note", ...canBill, service.paymentNote);
router.get("/service/pending", ...canHandle, service.listPending);
router.post("/service/:id/done", ...canHandle, service.markDone);
router.get("/reviews", ...canHandle, service.listReviews);
router.get("/orders/pending", ...canHandle, orders.listPending);
router.get("/orders", ...canHandle, orders.listRequests);
router.post("/orders/:id/accept", ...canHandle, orders.accept);
router.post("/orders/:id/reject", ...canHandle, orders.reject);

router.get("/links", ...canManage, admin.listLinks);
router.post("/links/qr", ...canManage, admin.createQrCodes);
router.post("/links/nfc", ...canManage, admin.createNfcTag);
router.patch("/links/:id", ...canManage, admin.updateLink);
router.post("/links/:id/regenerate", ...canManage, admin.regenerateLink);
router.post("/links/:id/deactivate", ...canManage, admin.deactivateLink);
router.get("/qr-images", ...canManage, admin.qrImages);
router.get("/settings", ...canManage, admin.getSettings);
router.put("/settings", ...canManage, admin.saveSettings);

module.exports = router;
