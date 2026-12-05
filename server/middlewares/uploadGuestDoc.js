const fs = require("fs");
const path = require("path");
const multer = require("multer");
const ErrorHandler = require("./errorHandler");

// See app.js's uploadsPath comment — UPLOADS_DIR overrides the base for a writable-folder
// install (offline Electron app under Program Files).
const uploadDir = path.join(process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads"), "hotel-docs");

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination(req, file, cb) { cb(null, uploadDir); },
  filename(req, file, cb) {
    const ext      = path.extname(file.originalname).toLowerCase();
    const safeName = path.basename(file.originalname, ext)
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    cb(null, `${Date.now()}-${safeName || "doc"}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new ErrorHandler("Only jpg, png, webp, and pdf uploads are allowed", 400));
}

module.exports = multer({ storage, fileFilter, limits: { fileSize: 10 * 1024 * 1024 } });
