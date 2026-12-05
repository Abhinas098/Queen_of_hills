const express = require("express");
const multer = require("multer");
const router = express.Router();

const { downloadBackup, restoreBackup, listBackupHistory, deleteBackupHistoryEntry } = require("../controller/dataBackupController");
const { isAuth } = require("../middlewares/auth");
const { checkAccess } = require("../middlewares/rbac");
const { requireModule } = require("../middlewares/moduleGuard");
const { ROLES } = require("../utils/roles");

// In-memory only — decrypted once (backupCrypto) and read once (AdmZip) inside restoreBackup,
// never written to disk. Accepts the encrypted .sobak format downloadBackup produces — NOT .zip,
// since a genuine backup is never a plain, openable zip (see backupCrypto.js).
const uploadZip = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    if (file.originalname.toLowerCase().endsWith(".sobak")) return cb(null, true);
    cb(new Error("Only .sobak backup files (produced by this system's Data Backup download) are allowed"));
  },
});

router.get("/", isAuth, requireModule("data-backup"), checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "data-backup" }), downloadBackup);
router.get("/history", isAuth, requireModule("data-backup"), checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "data-backup" }), listBackupHistory);
router.delete("/history/:id", isAuth, requireModule("data-backup"), checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "data-backup" }), deleteBackupHistoryEntry);
router.post(
  "/restore",
  isAuth,
  requireModule("data-restore"),
  checkAccess([ROLES.SUPER_ADMIN], { permissionKey: "data-restore" }),
  uploadZip.single("backup"),
  restoreBackup
);

module.exports = router;
