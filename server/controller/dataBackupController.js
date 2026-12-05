const { EJSON } = require("bson");
const { ObjectId } = require("mongodb");
const archiver = require("archiver");
const AdmZip = require("adm-zip");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { encryptBuffer, decryptBuffer } = require("../utils/backupCrypto");

// Collects an archiver stream into a single Buffer instead of piping straight to the HTTP
// response — needed so the whole ZIP can be encrypted as one unit before anything is sent.
function archiveToBuffer(archive) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    archive.on("data", (chunk) => chunks.push(chunk));
    archive.on("error", reject);
    archive.on("end", () => resolve(Buffer.concat(chunks)));
    archive.finalize().catch(reject);
  });
}

// Collections excluded from the backup — not business data, or already huge/binary.
const EXCLUDED_COLLECTIONS = new Set(["imageassets", "databackuplogs"]);
const MANIFEST_NAME = "_manifest.json";
const HISTORY_COLLECTION = "databackuplogs";

function parseDateBoundary(value, endOfDay) {
  if (!value) return null;
  const d = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function resolveDateRange(req, next) {
  const from = parseDateBoundary(req.query.from ?? req.body?.from, false);
  const to = parseDateBoundary(req.query.to ?? req.body?.to, true);
  if ((req.query.from ?? req.body?.from) && !from) { next(new ErrorHandler("Invalid 'from' date", 400)); return null; }
  if ((req.query.to ?? req.body?.to) && !to) { next(new ErrorHandler("Invalid 'to' date", 400)); return null; }
  if (from && to && from > to) { next(new ErrorHandler("'from' date must be before 'to' date", 400)); return null; }
  return { from, to };
}

const downloadBackup = catchAsync(async (req, res, next) => {
  const tenant = req.tenant;
  const tenantDB = req.tenantDB;
  if (!tenant || !tenantDB) {
    return next(new ErrorHandler("Tenant not resolved", 400));
  }

  const range = resolveDateRange(req, next);
  if (!range) return;
  const { from, to } = range;

  const dateFilter = {};
  if (from || to) {
    dateFilter.createdAt = {};
    if (from) dateFilter.createdAt.$gte = from;
    if (to) dateFilter.createdAt.$lte = to;
  }

  const collections = await tenantDB.db.listCollections().toArray();
  const stamp = new Date().toISOString().slice(0, 10);
  // .sobak (ServeOps Backup), not .zip — the file is AES-256-GCM encrypted below with a key
  // derived from THIS server's own JWT_SECRET, so it is not a valid ZIP (or openable at all) on
  // any other machine. Only this ServeOps install's own Restore endpoint can decrypt it.
  const fileName = `${tenant.tenantId}_backup_${stamp}.sobak`;

  const archive = archiver("zip", { zlib: { level: 9 } });

  // Manifest records the exact range this backup covers — restoreBackup cross-checks the
  // Super Admin's re-typed from/to against this, so a mismatched date range (or a backup from a
  // different tenant/company) is rejected instead of silently deleting+replacing the wrong window.
  archive.append(
    JSON.stringify({ tenantId: tenant.tenantId, from: from ? from.toISOString() : null, to: to ? to.toISOString() : null, generatedAt: new Date().toISOString() }, null, 2),
    { name: MANIFEST_NAME }
  );

  for (const { name } of collections) {
    if (EXCLUDED_COLLECTIONS.has(name) || name.startsWith("system.")) continue;

    const docs = await tenantDB.db.collection(name).find(dateFilter).toArray();
    // EJSON (strict mode) — NOT plain JSON.stringify — preserves ObjectId/Date/Decimal128 etc. as
    // typed $oid/$date wrappers, so restoreBackup gets back the exact same BSON types rather than
    // plain strings. Plain JSON would silently turn _id into a string, breaking every reference.
    archive.append(EJSON.stringify(docs, { relaxed: false }, 2), { name: `${name}.json` });
  }

  const zipBuffer = await archiveToBuffer(archive);
  const encrypted = encryptBuffer(zipBuffer);

  // Recent Backups history — a lightweight audit log only (fileName/size/date), never the backup
  // bytes themselves, so the server never stores a second decryptable copy of the data it just
  // encrypted for download.
  try {
    await tenantDB.db.collection(HISTORY_COLLECTION).insertOne({
      fileName,
      from: from || null,
      to: to || null,
      sizeBytes: encrypted.length,
      createdAt: new Date(),
      createdBy: { id: req.user?._id || null, name: req.user?.name || "" },
    });
  } catch (err) {
    console.error("[DataBackup] failed to log backup history:", err.message);
  }

  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.send(encrypted);
});

const listBackupHistory = catchAsync(async (req, res, next) => {
  const tenantDB = req.tenantDB;
  if (!tenantDB) return next(new ErrorHandler("Tenant not resolved", 400));

  const rows = await tenantDB.db
    .collection(HISTORY_COLLECTION)
    .find({})
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();

  res.status(200).json({ success: true, status: 200, data: rows });
});

const deleteBackupHistoryEntry = catchAsync(async (req, res, next) => {
  const tenantDB = req.tenantDB;
  if (!tenantDB) return next(new ErrorHandler("Tenant not resolved", 400));

  let _id;
  try {
    _id = new ObjectId(req.params.id);
  } catch {
    return next(new ErrorHandler("Invalid history entry id", 400));
  }

  await tenantDB.db.collection(HISTORY_COLLECTION).deleteOne({ _id });
  res.status(200).json({ success: true, status: 200, message: "Removed from history" });
});

// Restore a previously downloaded backup ZIP — DELETES then REINSERTS data, but ONLY for
// documents whose createdAt falls inside the from/to range the Super Admin re-types here. Every
// document outside that window, in any collection, in any year, is never touched. See agent.md
// 2026-11-13 and tenantModel.js's dataRestoreEnabled comment for why this is gated by its own
// separate, off-by-default switch instead of living under dataBackupEnabled.
const restoreBackup = catchAsync(async (req, res, next) => {
  const tenant = req.tenant;
  const tenantDB = req.tenantDB;
  if (!tenant || !tenantDB) {
    return next(new ErrorHandler("Tenant not resolved", 400));
  }
  if (!req.file) {
    return next(new ErrorHandler("Backup file is required", 400));
  }

  const range = resolveDateRange(req, next);
  if (!range) return;
  const { from, to } = range;
  if (!from || !to) {
    return next(new ErrorHandler("Both 'from' and 'to' dates are required to restore", 400));
  }

  let decrypted;
  try {
    decrypted = decryptBuffer(req.file.buffer);
  } catch (err) {
    return next(new ErrorHandler(err.message, 400));
  }

  let zip;
  try {
    zip = new AdmZip(decrypted);
  } catch {
    return next(new ErrorHandler("Could not read the decrypted backup contents", 400));
  }

  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  const manifestEntry = entries.find((e) => e.entryName === MANIFEST_NAME);
  if (!manifestEntry) {
    return next(new ErrorHandler("This ZIP is missing its backup manifest — not a valid Data Backup file", 400));
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.getData().toString("utf8"));
  } catch {
    return next(new ErrorHandler("Backup manifest is corrupted", 400));
  }

  if (manifest.tenantId !== tenant.tenantId) {
    return next(new ErrorHandler(`This backup belongs to a different company ("${manifest.tenantId}") — refusing to restore`, 400));
  }
  const manifestFrom = manifest.from ? new Date(manifest.from) : null;
  const manifestTo = manifest.to ? new Date(manifest.to) : null;
  const sameRange =
    (manifestFrom ? manifestFrom.getTime() : null) === from.getTime() &&
    (manifestTo ? manifestTo.getTime() : null) === to.getTime();
  if (!sameRange) {
    return next(new ErrorHandler("The dates you entered don't match this backup's own date range — re-check From/To", 400));
  }

  const collectionEntries = entries.filter((e) => e.entryName !== MANIFEST_NAME && e.entryName.endsWith(".json"));

  const parsedByCollection = [];
  for (const entry of collectionEntries) {
    const collectionName = entry.entryName.replace(/\.json$/, "");
    if (EXCLUDED_COLLECTIONS.has(collectionName)) continue;

    let docs;
    try {
      docs = EJSON.parse(entry.getData().toString("utf8"), { relaxed: false });
    } catch {
      return next(new ErrorHandler(`"${entry.entryName}" is not valid backup data`, 400));
    }
    if (!Array.isArray(docs)) {
      return next(new ErrorHandler(`"${entry.entryName}" is not valid backup data`, 400));
    }

    // Every document must genuinely fall inside the typed range — guards against a hand-edited
    // or mismatched file slipping documents outside the window the delete is about to clear.
    const outOfRange = docs.some((d) => {
      const createdAt = d?.createdAt ? new Date(d.createdAt) : null;
      return !createdAt || createdAt < from || createdAt > to;
    });
    if (outOfRange) {
      return next(new ErrorHandler(`"${entry.entryName}" contains documents outside the From/To range — refusing to restore`, 400));
    }

    parsedByCollection.push({ collectionName, docs });
  }

  const dateFilter = { createdAt: { $gte: from, $lte: to } };

  const summary = await withTenantTransaction(req, async (session) => {
    const result = [];
    for (const { collectionName, docs } of parsedByCollection) {
      const collection = tenantDB.db.collection(collectionName);
      const deleted = await collection.deleteMany(dateFilter, { session });
      if (docs.length) {
        await collection.insertMany(docs, { session, ordered: true });
      }
      result.push({ collection: collectionName, deleted: deleted.deletedCount, inserted: docs.length });
    }
    return result;
  });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Restore completed for the selected date range",
    data: { from: from.toISOString(), to: to.toISOString(), summary },
  });
});

module.exports = { downloadBackup, restoreBackup, listBackupHistory, deleteBackupHistoryEntry };
