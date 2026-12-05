const mongoose = require("mongoose");

const imageVariantSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, required: true },
    url: { type: String, trim: true, required: true },
    width: { type: Number, min: 0 },
    height: { type: Number, min: 0 },
    sizeInBytes: { type: Number, min: 0 },
    mimeType: { type: String, trim: true, lowercase: true },
    format: { type: String, trim: true, lowercase: true },
  },
  { _id: false }
);

const usageReferenceSchema = new mongoose.Schema(
  {
    model: { type: String, trim: true, required: true },
    recordId: { type: String, trim: true, required: true },
    field: { type: String, trim: true, required: true },
    label: { type: String, trim: true },
  },
  { _id: false }
);

const imageAssetSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    originalFileName: { type: String, trim: true, maxlength: 255 },
    altText: { type: String, trim: true, maxlength: 255, default: "" },
    caption: { type: String, trim: true, maxlength: 500, default: "" },
    folder: { type: String, trim: true, default: "general", maxlength: 120 },
    category: {
      type: String,
      trim: true,
      lowercase: true,
      enum: ["logo", "menu", "banner", "profile", "gallery", "document", "other"],
      default: "other",
    },
    tags: [{ type: String, trim: true, lowercase: true }],
    status: {
      type: String,
      trim: true,
      lowercase: true,
      enum: ["active", "archived", "deleted"],
      default: "active",
    },
    isPublic: { type: Boolean, default: true },
    source: {
      provider: {
        type: String,
        trim: true,
        lowercase: true,
        enum: ["local", "s3", "cloudinary", "external", "other"],
        default: "external",
      },
      bucket: { type: String, trim: true, maxlength: 150 },
      key: { type: String, trim: true, maxlength: 500 },
      url: { type: String, trim: true, required: true, maxlength: 2000 },
      secureUrl: { type: String, trim: true, maxlength: 2000 },
    },
    file: {
      mimeType: { type: String, trim: true, lowercase: true, required: true },
      extension: { type: String, trim: true, lowercase: true, maxlength: 20 },
      sizeInBytes: { type: Number, min: 0, required: true },
      width: { type: Number, min: 0 },
      height: { type: Number, min: 0 },
      checksum: { type: String, trim: true, lowercase: true, maxlength: 128 },
      blurHash: { type: String, trim: true, maxlength: 150 },
      dominantColor: { type: String, trim: true, maxlength: 32 },
    },
    variants: [imageVariantSchema],
    usage: {
      references: [usageReferenceSchema],
      totalLinkedRecords: { type: Number, default: 0, min: 0 },
      accessCount: { type: Number, default: 0, min: 0 },
      lastAccessedAt: { type: Date },
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Users",
      required: true,
      index: true,
    },
    deletedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

imageAssetSchema.index({ status: 1, folder: 1, category: 1, createdAt: -1 });
imageAssetSchema.index({ "source.provider": 1, "source.key": 1 }, { sparse: true });
imageAssetSchema.index({ "file.checksum": 1 }, { sparse: true });
imageAssetSchema.index({ tags: 1 });
imageAssetSchema.index({ "usage.references.model": 1, "usage.references.recordId": 1 });
imageAssetSchema.index({
  name: "text",
  altText: "text",
  caption: "text",
  folder: "text",
  tags: "text",
});

imageAssetSchema.pre("validate", function normalizeImageAsset() {
  if (Array.isArray(this.tags)) {
    this.tags = [...new Set(this.tags.map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean))];
  }

  if (Array.isArray(this.usage?.references)) {
    const uniqueMap = new Map();
    this.usage.references.forEach((reference) => {
      const key = [reference.model, reference.recordId, reference.field].join("::");
      uniqueMap.set(key, reference);
    });
    this.usage.references = Array.from(uniqueMap.values());
    this.usage.totalLinkedRecords = this.usage.references.length;
  }
});

const _ImageAsset = mongoose.model("ImageAsset", imageAssetSchema);
module.exports = require("../utils/autoModel")("ImageAsset", _ImageAsset);
