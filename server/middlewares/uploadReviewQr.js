const fs = require("fs");
const path = require("path");
const multer = require("multer");
const ErrorHandler = require("./errorHandler");

// Review QR image upload (2026-09-02) — mirrors uploadLogo.js exactly (same disk-storage,
// per-tenant-filename, image-only convention) for the manually-uploaded "scan to leave a review"
// QR a Super Admin uploads per tenant (e.g. Google's own generated review QR image), stored on
// Tenant.reviewQrImage.
// See app.js's uploadsPath comment — UPLOADS_DIR overrides the base for a writable-folder
// install (offline Electron app under Program Files).
const uploadDir = path.join(process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads"), "review-qr");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${req.params.tenantId || Date.now()}-review-qr${ext}`);
  },
});

function fileFilter(req, file, cb) {
  // Same allowed set as uploadLogo.js, including the same known tradeoff: only PNG/JPEG actually
  // rasterize for the ESC/POS thermal path (buildLogoRaster.js's Jimp decode) — a webp/svg upload
  // still displays fine in the browser preview/A4 print, just won't appear on a real thermal
  // printer until re-uploaded as PNG/JPG.
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new ErrorHandler("Only jpg, png, webp and svg files are allowed", 400));
}

module.exports = multer({ storage, fileFilter, limits: { fileSize: 2 * 1024 * 1024 } });
