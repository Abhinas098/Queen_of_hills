const express = require("express");
const router = express.Router();
const {
  getPosSummary,
  getTransactions,
  getTransactionById,
  checkoutOrder,
  separateTableBills,
  splitCheckout,
  standaloneCheckout,
  getNextBillNo,
  settleTransaction,
  collectPartialPayment,
  updateTransactionInfo,
  retagTransactionRoom,
  voidTransaction,
  uploadChequeImage,
  getCompanyLookup,
  lookupCustomerAccount,
  generateEinvoice,
  cancelEinvoice,
  markFinalBillPrinted,
  markBillCopyPrinted,
  markOrdersBillCopyPrinted,
  getSplitTaxRate,
  sendTransactionWhatsapp,
  sendTransactionEmail,
} = require("../controller/posController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");
const uploadCheque = require("../middlewares/uploadCheque");
const requireTenantFlag = require("../middlewares/requireTenantFlag");
const { verifyPreview, verifyBill } = require("../controller/billVerifyController");

router.get("/summary", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), getPosSummary);
router.get("/transactions", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), getTransactions);
router.get("/transactions/:id", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), getTransactionById);
// Billing & Settlement (2026-11-05, agent.md) — permissionKeys swapped from ["pos","table"] to
// the dedicated "restaurant-billing-settlement" key below; see that key's comment in
// accessControlCatalog.js for why "table" (which defaults WAITER in) was a real gap here.
router.post("/checkout", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), checkoutOrder);
router.post("/tables/:tableId/separate-bills", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), separateTableBills);
router.get("/split-tax-rate", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), getSplitTaxRate);
router.post("/split-checkout", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), splitCheckout);
router.post("/standalone-checkout", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), standaloneCheckout);
router.get("/next-bill-no", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), getNextBillNo);
router.get("/company-lookup", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), getCompanyLookup);
// On Account balance lookup (2026-11-20, bar-shop) — same access as company-lookup above.
router.get("/customer-account-lookup", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER], { permissionKeys: ["pos", "table"] }), lookupCustomerAccount);
router.patch("/transactions/:id/settle", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), settleTransaction);
// Receipt Collection Register — Partial Payment (2026-11-03, agent.md) — standalone bypass, no
// Day End lock check by design (see collectPartialPayment's own comment in posController.js).
router.patch("/transactions/:id/collect-partial-payment", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), collectPartialPayment);
// Billing Register "Edit" action — correcting guest/company/payment-method on an already-
// settled bill is SUPER_ADMIN + MANAGER only (no CASHIER), unlike the read/settle routes above.
router.patch("/transactions/:id/edit-info", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "restaurant-billing-settlement" }), updateTransactionInfo);
// "Change Room" correction — same gating as edit-info above (SUPER_ADMIN + MANAGER only).
router.patch("/transactions/:id/retag-room", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "restaurant-billing-settlement" }), retagTransactionRoom);
// Delete/Void Bill — Super Admin always has access (unconditional bypass); any other role needs
// the "bill-cancel-access" permission explicitly granted via the Access Control admin page
// (Security Access points 3/5, agent.md, 2026-08-28). Passing this permissionKey means the roles
// array here is cosmetic (see server/middlewares/rbac.js + server/utils/accessControl.js) — the
// catalog's own defaultRoles:[] is what actually governs non-Super-Admin access, which is exactly
// the desired "off by default, grantable per role" behaviour. Previously hardcoded
// checkAccess([ROLES.SUPER_ADMIN]) with no permissionKey at all (2026-08-22, agent.md/brain.md
// §RBAC-gotcha) — that older no-permissionKey form is still the right pattern whenever an action
// must be truly fixed to an exact roles list with no configurability at all.
router.patch("/transactions/:id/void", isAuth, checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "bill-cancel-access" }), voidTransaction);
// "Verify" (Tenant.billVerifyEnabled) permanently deletes a bill and its order / KOT / BOT records.
// No permission key, so it is fixed to the company admin and can never be granted to another role.
router.get("/transactions/:id/verify-preview", requireTenantFlag("billVerifyEnabled"), isAuth, checkAccess([ROLES.SUPER_ADMIN]), verifyPreview);
router.post("/transactions/:id/verify", requireTenantFlag("billVerifyEnabled"), isAuth, checkAccess([ROLES.SUPER_ADMIN]), verifyBill);
// GST E-Invoice (2026-08-23, agent.md) — Generate is SUPER_ADMIN+MANAGER (creating a compliance
// record, same tier as Edit Bill Details above); Cancel is SUPER_ADMIN only, matching the
// tightened Void Bill convention above since it reverses a filed government record.
router.post("/transactions/:id/einvoice", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), generateEinvoice);
router.patch("/transactions/:id/einvoice/cancel", isAuth, checkAccess([ROLES.SUPER_ADMIN]), cancelEinvoice);
router.post("/upload-cheque", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), uploadCheque.single("cheque"), uploadChequeImage);
// Post-Print Bill Lockdown (2026-09-11, agent.md) — fired from the Billing Register's own Reprint
// action; same tier as viewing/settling (printing isn't the restricted action, editing is — the
// actual lockdown is enforced inside edit-info/void/einvoice above).
router.patch("/transactions/:id/mark-final-printed", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), markFinalBillPrinted);
// Original/Duplicate Bill Watermark (2026-11-29) — same tier as mark-final-printed above: printing
// isn't the restricted action, so no stricter permission than viewing/settling is needed here either.
// Any signed-in user who can print a bill; it only sets the already-printed mark.
router.patch("/orders/mark-bill-copy-printed", isAuth, markOrdersBillCopyPrinted);
router.patch("/transactions/:id/mark-bill-copy-printed", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), markBillCopyPrinted);
router.post("/transactions/:id/send-whatsapp", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), sendTransactionWhatsapp);
router.post("/transactions/:id/send-email",    isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKey: "restaurant-billing-settlement" }), sendTransactionEmail);

module.exports = router;
