const express = require("express");
const router = express.Router();
const { lookupGstin } = require("../controller/gstController");
const { isAuth } = require("../middlewares/auth");

// Any logged-in staff member can trigger a lookup — GSTIN entry happens in Hotel booking dialogs,
// Restaurant company-bill dialogs, and Banquet reservation/bill dialogs alike, not one specific
// role. gstLookupLimiter (app.js) + per-tenant enabled/provider gate (gstController.js) are the
// real access controls here, not a role check.
router.get("/lookup/:gstin", isAuth, lookupGstin);

module.exports = router;
