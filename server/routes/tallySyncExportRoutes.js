// Sync to Tally → Sales Report / Receipt Report (2026-11-12). Separate from tallyRoutes.js /
// tallyAllBillingRegisterRoutes.js on purpose — those are the EXTERNAL Tally connector's pull API
// (tallyAuth, an API key), this is for our OWN app's logged-in users viewing/exporting the Sync to
// Tally page, so it uses normal session auth + RBAC instead.
const express = require('express');
const router  = express.Router();
const { getSalesExportRows, getReceiptsExportRows } = require('../controller/tallySyncExportController');
const { isAuth } = require('../middlewares/auth');
const { checkAccess } = require('../middlewares/rbac');
const { ROLES } = require('../utils/roles');

// Cross-module (Restaurant + Hotel + Banquet) — same union-of-permissions pattern already used by
// reportRoutes.js's receipt-register, since this page combines all three.
router.get(
  '/sales',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report', 'hotel'] }),
  getSalesExportRows
);

router.get(
  '/receipts',
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKeys: ['restaurant-report', 'hotel'] }),
  getReceiptsExportRows
);

module.exports = router;
