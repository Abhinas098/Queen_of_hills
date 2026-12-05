const express = require("express");
const router = express.Router();

const { uploadDashboardBanner, removeDashboardBanner, updateDashboardBannerPosition } = require("../controller/dashboardBannerController");
const uploadDashboardBannerFile = require("../middlewares/uploadDashboardBanner");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

router.post(
  "/",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "dashboard-branding" }),
  uploadDashboardBannerFile.single("bannerImage"),
  uploadDashboardBanner
);
router.delete(
  "/",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "dashboard-branding" }),
  removeDashboardBanner
);
router.put(
  "/position",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "dashboard-branding" }),
  updateDashboardBannerPosition
);

module.exports = router;
