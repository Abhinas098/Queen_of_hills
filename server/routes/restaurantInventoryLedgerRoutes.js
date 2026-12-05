const express = require("express");
const router = express.Router();

const {
  getStoreStock,
  createTransfer,
  getAllotments,
  createAllotment,
  updateAllotment,
  getConsumption,
  createConsumption,
  getReturnSpoilage,
  createReturnSpoilage,
  getReport,
  getSectionReport,
} = require("../controller/restaurantInventoryLedgerController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// Reuses the existing "inventory" permission key — same access level as Receipt Note and the
// rest of the /inventory tab shell (§23.5).
const guard = checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER], { permissionKey: "inventory" });

router.get("/store", isAuth, guard, getStoreStock);
router.post("/store/transfer", isAuth, guard, createTransfer);

router.get("/allotments", isAuth, guard, getAllotments);
router.post("/allotments", isAuth, guard, createAllotment);
router.patch("/allotments/:id", isAuth, guard, updateAllotment);

router.get("/consumption", isAuth, guard, getConsumption);
router.post("/consumption", isAuth, guard, createConsumption);

router.get("/return-spoilage", isAuth, guard, getReturnSpoilage);
router.post("/return-spoilage", isAuth, guard, createReturnSpoilage);

router.get("/report", isAuth, guard, getReport);
// Bar Stock Report (2026-11-23) — generic per-section report, ?section=Bar for the Bar one.
router.get("/section-report", isAuth, guard, getSectionReport);

module.exports = router;
