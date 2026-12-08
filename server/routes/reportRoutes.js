const express = require('express');
const microCache = require('../middlewares/microCache');
const router = express.Router();
const { getKotRegister, getBillingRegister, getCategorySale, getNcReport, getVoidBillReport, getDeletedBillsReport, getDashboardSummary, getDailySalesReport, getWaiterReport, getCashierReport, getCashierCashRecord, saveCashierCashRecord, addCashierPaidOut, getRepeatCustomerReport, getReceiptRegister, getAdvanceReceiptReport, getCashierSummaryReport } = require('../controller/reportController');
const { getPartyLedger, getPartyLedgerParties, getPartyLedgerSummary, getThirdPartyLedger, getThirdPartyLedgerSummary } = require('../controller/partyLedgerController');
const requireTenantFlag = require('../middlewares/requireTenantFlag');
const { getHappyHourReport } = require('../controller/happyHourReportController');
const { getDiscountReport } = require('../controller/discountReportController');
const { getModifiedBillsReport } = require('../controller/modifiedBillsReportController');
const { getModifiedKotReport } = require('../controller/modifiedKotReportController');
const { isAuth } = require('../middlewares/auth');
const { checkAccess } = require('../middlewares/rbac');
const { getRestaurantDayEnd } = require('../controller/restaurantDayEndController');
const { restaurantScope, getGstReportSummary, getGstReportDetails, getGstReportExport, getMissingHsnCsv } = require('../controller/gstReportController');
const { ROLES } = require('../utils/roles');

// Restaurant Day End: restaurant and bar bills only.
router.get('/day-end', isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }), getRestaurantDayEnd);

// Restaurant GST Reports: the same GSTR-1 style reports as the hotel's, over restaurant and bar bills only.
const gst = [isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report'] }), restaurantScope];
router.get('/gst/summary', ...gst, getGstReportSummary);
router.get('/gst/details', ...gst, getGstReportDetails);
router.get('/gst/export', ...gst, getGstReportExport);
router.get('/gst/missing-hsn-csv', ...gst, getMissingHsnCsv);

router.get(
  '/kot-register',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getKotRegister
);

router.get(
  '/billing-register',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getBillingRegister
);

router.get(
  '/receipt-register',
  isAuth,
  // Cross-module (Hotel + Restaurant + Banquet + Other Services) — allowed to anyone who already
  // has either Restaurant Report OR Hotel access, same union-of-permissions pattern checkAccess
  // already supports via multiple permissionKeys.
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report', 'hotel'] }),
  getReceiptRegister
);

// Advance Receipt Report — Hotel booking advances only (room/accommodation side). Hotel-only
// permission, unlike receipt-register's cross-module union, since this report has no Restaurant/
// Banquet/Other-Services data in it.
router.get(
  '/advance-receipt-register',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['hotel'] }),
  getAdvanceReceiptReport
);

// Cashier Summary Report — Hotel-only shift reconciliation (Advance + Settlement by mode). Same
// hotel-only permission as advance-receipt-register above.
router.get(
  '/cashier-summary-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['hotel'] }),
  getCashierSummaryReport
);

// Party Ledger — Tally-style per-party statement (debit = bills, credit = receipts). Same access
// union as receipt-register above (cross-module, money-collected view).
router.get(
  '/party-ledger/parties',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report', 'hotel'] }),
  getPartyLedgerParties
);

router.get(
  '/party-ledger/summary',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report', 'hotel'] }),
  getPartyLedgerSummary
);

router.get(
  '/party-ledger',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report', 'hotel'] }),
  getPartyLedger
);

// Third Party Ledger — OTA/booking-channel version of Party Ledger, Hotel-only (see
// partyLedgerController.js's comment above getThirdPartyLedgerSummary for scope reasoning).
router.get(
  '/third-party-ledger/summary',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['hotel'] }),
  getThirdPartyLedgerSummary
);
router.get(
  '/third-party-ledger',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['hotel'] }),
  getThirdPartyLedger
);

router.get(
  '/category-sale',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getCategorySale
);

router.get(
  '/nc-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getNcReport
);

router.get(
  '/void-bill-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getVoidBillReport
);

router.get(
  '/deleted-bills-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: 'deleted-bills-report' }),
  getDeletedBillsReport
);

router.get(
  '/dashboard-summary',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  microCache(10),
  getDashboardSummary
);

router.get(
  '/daily-sales',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  microCache(10),
  getDailySalesReport
);

router.get(
  '/waiter-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getWaiterReport
);

router.get(
  '/cashier-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getCashierReport
);

router.get(
  '/cashier-cash-record',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getCashierCashRecord
);

router.patch(
  '/cashier-cash-record',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  saveCashierCashRecord
);

router.post(
  '/cashier-cash-record/paid-out',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  addCashierPaidOut
);

router.get(
  '/repeat-customer-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  getRepeatCustomerReport
);

// Happy Hour Report — offer lines sold, per bill and per offer.
router.get(
  '/happy-hour-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  requireTenantFlag('happyHourEnabled'),
  getHappyHourReport
);

// Discount Report (2026-11-24) — bills that carried a discount, with who settled + remark.
router.get(
  '/discount-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  requireTenantFlag('discountReportEnabled'),
  getDiscountReport
);

// Modified Bills Report (2026-11-24) — manual edits made to restaurant bills, with user + change.
router.get(
  '/modified-bills-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  requireTenantFlag('modifiedBillsReportEnabled'),
  getModifiedBillsReport
);

// Modified Orders Report (2026-11-24) — order / KOT / BOT edits and cancels with user + remark.
router.get(
  '/modified-kot-report',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER], { permissionKeys: ['restaurant-report'] }),
  requireTenantFlag('modifiedKotReportEnabled'),
  getModifiedKotReport
);

module.exports = router;
