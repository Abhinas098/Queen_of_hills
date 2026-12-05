const mongoose = require("mongoose");
const CloudSyncConfig = require("../models/CloudSyncConfig");
const SyncConflictLog = require("../models/SyncConflictLog");
const tenantSchema = require("../admin/tenantModel");

// Business-data collections only. Deliberately excludes User, AccessControl, and
// BlackList — auth/security state is environment-specific (different JWT_SECRET
// per install) and must never be merged between an offline install and the cloud.
const SYNCABLE_MODELS = [
  "BanquetReservations",
  "BillSequence",
  "ImageAsset",
  "KitchenTickets",
  "MenuItems",
  "PrintStations",
  "RateCategories",
  "Orders",
  "PosTransactions",
  "RestaurantTables",
  "StaffMembers",
  "ReceiptNote",
  "BarItems",
  "BarReceiptNotes",
  "BarMenuLinks",
  "BarStockEntries",
  "BarStockCounts",
  "InventoryTransferRequests",
  "SupplierMasters",
  "StockItemMasters",
  "LocationMasters",
  "ItemTypeMasters",
  "UnitMasters",
  "RestaurantStockMovements",
  "HotelFloors",
  "HotelRoomCategories",
  "HotelBedTypes",
  "HotelBookingTypes",
  "HotelFoodPlans",
  "HotelRooms",
  "HotelBookings",
  "HotelTransactions",
  "HotelWalkInTransactions",
  "HotelInventoryCategories",
  "HotelInventoryItems",
  "HotelInventoryStock",
  "HotelInventoryUsage",
  "HotelBillingInstructions",
  "HotelBookedVias",
  "HotelCompanies",
  "BanquetServiceCategories",
  "BanquetFunctionRooms",
  "EinvoiceRecords",
];

// Deliberately a SEPARATE env var from MONGO_BASE_URI — that one points at this offline
// install's own LOCAL mongod (127.0.0.1). CLOUD_MONGO_BASE_URI points at the real cloud
// Atlas cluster. Reusing MONGO_BASE_URI here was the original bug: it made "cloud" sync
// silently target whatever local database happened to share that base URI instead of the
// actual cloud.
function getCloudBaseUri() {
  const uri = process.env.CLOUD_MONGO_BASE_URI;
  if (!uri) throw new Error("CLOUD_MONGO_BASE_URI is not set — Cloud Sync has not been configured with a cloud connection yet");
  return uri;
}

let cloudConn = null;

async function getCloudConnection(cloudDbName) {
  if (cloudConn && cloudConn.readyState === 1 && cloudConn._offlineSyncDbName === cloudDbName) {
    return cloudConn;
  }
  if (cloudConn) {
    try { await cloudConn.close(); } catch (_) {}
  }

  const baseUri = getCloudBaseUri();

  const conn = await mongoose
    .createConnection(`${baseUri}/${cloudDbName}`, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 3,
    })
    .asPromise();

  for (const modelName of mongoose.modelNames()) {
    if (!SYNCABLE_MODELS.includes(modelName)) continue;
    const schema = mongoose.model(modelName).schema;
    conn.model(modelName, schema);
  }

  conn._offlineSyncDbName = cloudDbName;
  cloudConn = conn;
  return conn;
}

async function isCloudReachable(cloudDbName) {
  try {
    const conn = await getCloudConnection(cloudDbName);
    await conn.db.admin().ping();
    return true;
  } catch (_) {
    return false;
  }
}

// --- Cloud tenant registry (for the settings screen's tenant picker + a hard verification
// gate before every sync run) — a completely separate connection from getCloudConnection()
// above, since the tenant registry lives in the cloud's ADMIN database, not a tenant's own.
let cloudAdminConn = null;
let CloudTenantModel = null;

async function getCloudAdminConnection() {
  if (cloudAdminConn && cloudAdminConn.readyState === 1) return cloudAdminConn;

  const baseUri = getCloudBaseUri();
  const adminDbName = process.env.CLOUD_ADMIN_DB_NAME || process.env.ADMIN_DB_NAME || "serveops_admin";

  cloudAdminConn = await mongoose
    .createConnection(`${baseUri}/${adminDbName}`, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 3,
    })
    .asPromise();
  CloudTenantModel = cloudAdminConn.model("Tenant", tenantSchema);

  return cloudAdminConn;
}

// Returns the live list of real, active cloud tenants — what the settings screen's picker
// is populated from, so a company can only ever be selected, never mistyped.
async function listCloudTenants() {
  await getCloudAdminConnection();
  const tenants = await CloudTenantModel.find({ active: true })
    .select("tenantId name dbName domain")
    .sort({ name: 1 })
    .lean();
  return tenants;
}

// Hard gate — confirms `dbName` still matches a real, active tenant in the cloud registry
// right now. Called both when saving settings and again immediately before every sync run,
// so a tenant that's renamed/deactivated/deleted on the cloud side can't keep silently
// receiving this install's data.
async function verifyCloudTenant(dbName) {
  if (!dbName) return null;
  await getCloudAdminConnection();
  const tenant = await CloudTenantModel.findOne({ dbName, active: true })
    .select("tenantId name dbName domain")
    .lean();
  return tenant || null;
}

async function syncCollection(modelName, localConn, cloud, watermark, now) {
  const LocalModel = localConn.model(modelName);
  const CloudModel = cloud.model(modelName);

  const localChanges = await LocalModel.find({ updatedAt: { $gt: watermark } }).lean();
  const cloudChanges = await CloudModel.find({ updatedAt: { $gt: watermark } }).lean();
  const cloudChangeMap = new Map(cloudChanges.map((doc) => [String(doc._id), doc]));
  const handledCloudIds = new Set();

  let pushed = 0, pulled = 0, conflicts = 0;

  for (const localDoc of localChanges) {
    const id = String(localDoc._id);
    const cloudDoc = cloudChangeMap.get(id);

    if (cloudDoc) {
      handledCloudIds.add(id);
      const localTime = new Date(localDoc.updatedAt).getTime();
      const cloudTime = new Date(cloudDoc.updatedAt).getTime();
      const localWins = localTime >= cloudTime;

      await SyncConflictLog.create({
        collectionName: modelName,
        docId: id,
        localUpdatedAt: localDoc.updatedAt,
        cloudUpdatedAt: cloudDoc.updatedAt,
        winner: localWins ? "local" : "cloud",
        losingSnapshot: localWins ? cloudDoc : localDoc,
      });
      conflicts++;

      if (localWins) {
        await CloudModel.replaceOne({ _id: localDoc._id }, localDoc, { upsert: true });
        pushed++;
      } else {
        await LocalModel.replaceOne({ _id: localDoc._id }, cloudDoc, { upsert: true });
        pulled++;
      }
    } else {
      await CloudModel.replaceOne({ _id: localDoc._id }, localDoc, { upsert: true });
      pushed++;
    }
  }

  for (const cloudDoc of cloudChanges) {
    const id = String(cloudDoc._id);
    if (handledCloudIds.has(id)) continue;
    await LocalModel.replaceOne({ _id: cloudDoc._id }, cloudDoc, { upsert: true });
    pulled++;
  }

  return { pushed, pulled, conflicts };
}

let syncInProgress = false;

async function runSync() {
  if (syncInProgress) {
    return { skipped: true, reason: "A sync is already running" };
  }

  const config = await CloudSyncConfig.findOne();
  if (!config || !config.enabled || !config.cloudDbName) {
    return { skipped: true, reason: "Sync not configured/enabled" };
  }

  let tenant;
  try {
    tenant = await verifyCloudTenant(config.cloudDbName);
  } catch (_) {
    return { skipped: true, reason: "Cloud unreachable" };
  }
  if (!tenant) {
    return { skipped: true, reason: `"${config.cloudDbName}" is not a known active tenant — refusing to sync until this is corrected in Cloud Sync settings` };
  }

  const reachable = await isCloudReachable(config.cloudDbName);
  if (!reachable) {
    return { skipped: true, reason: "Cloud unreachable" };
  }

  syncInProgress = true;
  const cloud = await getCloudConnection(config.cloudDbName);
  const localConn = mongoose.connection;
  const now = new Date();
  const totals = { pushed: 0, pulled: 0, conflicts: 0 };

  try {
    for (const modelName of SYNCABLE_MODELS) {
      if (mongoose.modelNames().indexOf(modelName) === -1) continue;
      const watermark = config.lastSyncedAt.get(modelName) || new Date(0);
      const result = await syncCollection(modelName, localConn, cloud, watermark, now);
      totals.pushed += result.pushed;
      totals.pulled += result.pulled;
      totals.conflicts += result.conflicts;
      config.lastSyncedAt.set(modelName, now);
    }

    config.lastRunAt = now;
    config.lastRunStatus = "success";
    config.lastRunError = "";
    await config.save();

    return { skipped: false, ...totals };
  } catch (err) {
    config.lastRunAt = now;
    config.lastRunStatus = "error";
    config.lastRunError = err.message;
    await config.save();
    throw err;
  } finally {
    syncInProgress = false;
  }
}

let schedulerHandle = null;

function startScheduler() {
  if (schedulerHandle) return;

  const tick = async () => {
    try {
      const config = await CloudSyncConfig.findOne();
      if (!config || !config.enabled) return;
      await runSync();
    } catch (err) {
      console.error("[CloudSync] Scheduled run failed:", err.message);
    }
  };

  // Check every minute; runSync itself no-ops unless enough time has passed
  // via each config's own intervalMinutes (checked here, not inside runSync,
  // so manual "Sync Now" calls are never throttled).
  let lastTick = 0;
  schedulerHandle = setInterval(async () => {
    const config = await CloudSyncConfig.findOne();
    const intervalMs = (config?.intervalMinutes || 5) * 60 * 1000;
    if (Date.now() - lastTick < intervalMs) return;
    lastTick = Date.now();
    tick();
  }, 60 * 1000);
}

module.exports = { runSync, isCloudReachable, startScheduler, listCloudTenants, verifyCloudTenant, SYNCABLE_MODELS };
