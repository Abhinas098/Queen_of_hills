const CloudSyncConfig = require("../models/CloudSyncConfig");
const SyncConflictLog = require("../models/SyncConflictLog");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { runSync, isCloudReachable, listCloudTenants, verifyCloudTenant } = require("../utils/cloudSync");

const getConfig = catchAsync(async (req, res) => {
  let config = await CloudSyncConfig.findOne();
  if (!config) config = await CloudSyncConfig.create({});
  res.status(200).json({ success: true, status: 200, data: config });
});

// The picker on the settings screen — populated ONLY from this, so a tenant can be
// selected but never hand-typed. Requires internet + CLOUD_MONGO_BASE_URI configured.
const getCloudTenants = catchAsync(async (req, res, next) => {
  try {
    const tenants = await listCloudTenants();
    res.status(200).json({ success: true, status: 200, data: tenants });
  } catch (err) {
    return next(new ErrorHandler(`Could not reach the cloud tenant registry: ${err.message}`, 502));
  }
});

const updateConfig = catchAsync(async (req, res, next) => {
  const { enabled, cloudTenantId, intervalMinutes } = req.body;
  let config = await CloudSyncConfig.findOne();
  if (!config) config = new CloudSyncConfig();

  // A tenant is only ever set by re-verifying the given tenantId against the LIVE cloud
  // registry right now — never trust a client-supplied dbName/name directly. This is the
  // fix for the earlier free-text field: selecting from a list can't typo into someone
  // else's database, because the server re-checks the pick itself before saving it.
  if (typeof cloudTenantId === "string" && cloudTenantId.trim()) {
    const tenants = await listCloudTenants().catch((err) => {
      throw new ErrorHandler(`Could not verify tenant against the cloud registry: ${err.message}`, 502);
    });
    const tenant = tenants.find((t) => t.tenantId === cloudTenantId.trim());
    if (!tenant) {
      return next(new ErrorHandler("Selected tenant was not found in the live cloud tenant list — pick again", 400));
    }
    config.cloudTenantId = tenant.tenantId;
    config.cloudDbName = tenant.dbName;
    config.cloudTenantName = tenant.name;
  }

  if (typeof enabled === "boolean") config.enabled = enabled;
  if (typeof intervalMinutes === "number" && intervalMinutes > 0) config.intervalMinutes = intervalMinutes;

  await config.save();
  res.status(200).json({ success: true, status: 200, data: config });
});

const testConnection = catchAsync(async (req, res) => {
  const { cloudDbName } = req.body;
  if (!cloudDbName) {
    return res.status(400).json({ success: false, status: 400, message: "cloudDbName is required" });
  }
  const [reachable, tenant] = await Promise.all([
    isCloudReachable(cloudDbName.trim()),
    verifyCloudTenant(cloudDbName.trim()).catch(() => null),
  ]);
  res.status(200).json({ success: true, status: 200, data: { reachable, verified: Boolean(tenant) } });
});

const runNow = catchAsync(async (req, res) => {
  const result = await runSync();
  res.status(200).json({ success: true, status: 200, data: result });
});

const getConflicts = catchAsync(async (req, res) => {
  const conflicts = await SyncConflictLog.find().sort({ createdAt: -1 }).limit(100);
  res.status(200).json({ success: true, status: 200, data: conflicts });
});

module.exports = { getConfig, updateConfig, getCloudTenants, testConnection, runNow, getConflicts };
