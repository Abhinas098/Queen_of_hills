const express = require("express");
const router = express.Router();
const { getBusinessDate, advanceBusinessDate, lockDayEnd, unlockDayEnd } = require("../controller/businessDateController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.get("/", isAuth, getBusinessDate);
// Manually backdating the operating date is now SUPER_ADMIN-only (2026-10-30, agent.md —
// Sinclairs Bill Date drift fix). Manager no longer has any access to this action at all. The
// finer-grained rule — only exactly yesterday (IST), rejected if already Day-End-locked — is
// enforced inside the controller (businessDateController.js → assertBusinessDateEditAllowed).
// Auto-rollover (businessDate.js) means most days need no manual call at all now.
router.patch("/", isAuth, checkAccess([ROLES.SUPER_ADMIN]), advanceBusinessDate);

// Day End Report's "Day End" button — permanently locks a date so it can never be backdated to
// again. Same gating tier as the rest of night-audit actions (SUPER_ADMIN + MANAGER); it only
// ever adds a lock, never removes one, so it carries none of advanceBusinessDate's misdating risk.
router.post("/day-end-lock", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), lockDayEnd);

// Unlock (2026-10-31, agent.md) — SUPER_ADMIN only, tighter than the lock action above. Reopening
// an already-closed date is the riskier direction, so Manager doesn't get it.
router.post("/day-end-unlock", isAuth, checkAccess([ROLES.SUPER_ADMIN]), unlockDayEnd);

module.exports = router;
