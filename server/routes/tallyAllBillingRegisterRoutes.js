// All Billing Register — combined Tally receipts feed (2026-11-11). Separate route file, mounted
// under its own prefix in app.js — does not touch tallyRoutes.js or any existing Tally route.
const express   = require('express');
const router    = express.Router();
const tallyAuth = require('../middlewares/tallyAuth');
const { getAllBillingRegisterReceipts } = require('../controller/tallyAllBillingRegisterController');

router.use(tallyAuth);

router.get('/receipts', getAllBillingRegisterReceipts);

module.exports = router;
