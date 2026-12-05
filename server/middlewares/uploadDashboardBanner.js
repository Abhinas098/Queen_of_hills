const fs = require("fs");
const path = require("path");
const multer = require("multer");
const ErrorHandler = require("./errorHandler");

// Dashboard banner photo upload (2026-11-07) — mirrors uploadReviewQr.js exactly (same
// disk-storage, per-tenant-filename, image-only convention), for a tenant's own custom photo on
// the Hospitality Dashboard's banner panel, stored on Tenant.printConfig.dashboardBannerImage.
// See app.js's uploadsPath comment — UPLOADS_DIR overrides the base for a writable-folder
// install (offline Electron app under Program Files).
const uploadDir = path.join(process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads"), "dashboard-banner");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${req.tenant?.tenantId || Date.now()}-dashboard-banner${ext}`);
  },
});

function fileFilter(req, file, cb) {
  // Same allowed set as uploadReviewQr.js.
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new ErrorHandler("Only jpg, png, webp and svg files are allowed", 400));
}

module.exports = multer({ storage, fileFilter, limits: { fileSize: 4 * 1024 * 1024 } });
