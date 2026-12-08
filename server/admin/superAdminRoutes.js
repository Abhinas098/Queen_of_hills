const express = require("express");
const router = express.Router();
const requireSuperAdmin = require("../middlewares/requireSuperAdmin");
const uploadLogo = require("../middlewares/uploadLogo");
const uploadReviewQr = require("../middlewares/uploadReviewQr");
const {
  login,
  getMe,
  listCompanies,
  getCompany,
  createCompany,
  updateCompany,
  updateCredentials,
  uploadCompanyLogo,
  uploadCompanyReviewQr,
  toggleCompanyStatus,
  deleteCompany,
  getNextNumberPreview,
  setNextNumber,
  listGroups,
  createGroup,
  getGroup,
  updateGroup,
  deleteGroup,
  setGroupAdminCredentials,
  getPlatformSettings,
  updatePlatformSettings,
} = require("./superAdminController");
const { runSyncNow, getCursorStatus } = require("./bookingChannelSyncController");
const { listTenantAdmins, listAdminAccounts, createAdminAccount, updateAdminAccount, deleteAdminAccount } = require("./adminAccountController");

// Public
router.post("/auth/login", login);

// Protected — all routes below require a valid super admin JWT
router.use(requireSuperAdmin);

router.get("/auth/me", getMe);

router.get("/companies", listCompanies);
router.post("/companies", createCompany);
router.get("/companies/:tenantId", getCompany);
router.patch("/companies/:tenantId", updateCompany);
router.patch("/companies/:tenantId/credentials", updateCredentials);
router.post("/companies/:tenantId/logo", uploadLogo.single("logo"), uploadCompanyLogo);
router.post("/companies/:tenantId/review-qr", uploadReviewQr.single("reviewQr"), uploadCompanyReviewQr);
router.patch("/companies/:tenantId/toggle", toggleCompanyStatus);
router.delete("/companies/:tenantId", deleteCompany);
router.get("/companies/:tenantId/numbering/next", getNextNumberPreview);
router.patch("/companies/:tenantId/numbering/set-next", setNextNumber);

// One admin, several restaurants (admin/adminAccountModel.js)
router.get("/companies/:tenantId/admins", listTenantAdmins);
router.get("/admin-accounts", listAdminAccounts);
router.post("/admin-accounts", createAdminAccount);
router.patch("/admin-accounts/:id", updateAdminAccount);
router.delete("/admin-accounts/:id", deleteAdminAccount);

// Groups (multi-property) — see docs/FUTURE-PLAN-multi-property.md
router.get("/groups", listGroups);
router.post("/groups", createGroup);
router.get("/groups/:groupId", getGroup);
router.patch("/groups/:groupId", updateGroup);
router.delete("/groups/:groupId", deleteGroup);
router.patch("/groups/:groupId/admin", setGroupAdminCredentials);

// Booking Channel Sync (WBTDCL first, more channels later) — manual trigger + status, for testing
// and for an ops recovery button without waiting for the scheduled sweep.
router.get("/booking-channel-sync/:tenantId/:channel", getCursorStatus);
router.post("/booking-channel-sync/:tenantId/:channel/run", runSyncNow);

// Platform Settings (support contact widget) — one config for every company.
router.get("/platform-settings", getPlatformSettings);
router.patch("/platform-settings", updatePlatformSettings);

module.exports = router;
