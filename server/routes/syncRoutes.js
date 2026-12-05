const express = require("express");
const router = express.Router();
const { getConfig, updateConfig, getCloudTenants, testConnection, runNow, getConflicts } = require("../controller/syncController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { ROLES } = require("../utils/roles");

// Cloud Sync config — offline installs only (app.js only registers this router when
// MULTI_TENANT=false). Super Admin / Manager only, same tier as business-date changes.
router.get("/config", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), getConfig);
router.get("/cloud-tenants", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), getCloudTenants);
router.put("/config", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), updateConfig);
router.post("/test-connection", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), testConnection);
router.post("/run", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), runNow);
router.get("/conflicts", isAuth, checkAccess([ROLES.SUPER_ADMIN, ROLES.MANAGER]), getConflicts);

module.exports = router;
