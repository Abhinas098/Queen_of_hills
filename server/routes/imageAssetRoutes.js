const express = require("express");
const router = express.Router();
const {
  uploadImageAssets,
  createImageAsset,
  getImageAssets,
  getImageAssetSummary,
  getImageAssetById,
  updateImageAsset,
  archiveImageAsset,
  linkImageAsset,
  unlinkImageAsset,
  deleteImageAsset,
} = require("../controller/imageAssetController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");
const uploadImageAsset = require("../middlewares/uploadImageAsset");

router.post(
  "/upload",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  uploadImageAsset.array("images", 10),
  uploadImageAssets
);

router.post(
  "/",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  createImageAsset
);

router.get(
  "/",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  getImageAssets
);

router.get(
  "/summary",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  getImageAssetSummary
);

router.get(
  "/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  getImageAssetById
);

router.put(
  "/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  updateImageAsset
);

router.patch(
  "/:id/archive",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  archiveImageAsset
);

router.patch(
  "/:id/link",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  linkImageAsset
);

router.patch(
  "/:id/unlink",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  unlinkImageAsset
);

router.delete(
  "/:id",
  isAuth,
  checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]),
  deleteImageAsset
);

module.exports = router;
