const mongoose = require("mongoose");
const path = require("path");
const ImageAsset = require("../models/ImageAsset");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

function parseBoolean(value) {
  if (value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return undefined;
}

function normalizeInputArray(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;

  const value = String(input).trim();
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return value.split(",");
  }
}

function normalizeTags(input) {
  if (!input) return [];
  const values = normalizeInputArray(input);
  return [...new Set(values.map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean))];
}

function normalizeVariants(variants) {
  if (!Array.isArray(variants)) return [];

  return variants
    .filter((item) => item && item.label && item.url)
    .map((item) => ({
      label: String(item.label).trim(),
      url: String(item.url).trim(),
      width: item.width != null ? Number(item.width) : undefined,
      height: item.height != null ? Number(item.height) : undefined,
      sizeInBytes: item.sizeInBytes != null ? Number(item.sizeInBytes) : undefined,
      mimeType: item.mimeType ? String(item.mimeType).trim().toLowerCase() : undefined,
      format: item.format ? String(item.format).trim().toLowerCase() : undefined,
    }));
}

function normalizeUsageReferences(references) {
  if (!Array.isArray(references)) return [];

  return references
    .filter((item) => item && item.model && item.recordId && item.field)
    .map((item) => ({
      model: String(item.model).trim(),
      recordId: String(item.recordId).trim(),
      field: String(item.field).trim(),
      label: item.label ? String(item.label).trim() : undefined,
    }));
}

function sanitizePayload(body = {}) {
  const sourceUrl = body?.source?.url || body?.url;
  const mimeType = body?.file?.mimeType || body?.mimeType;
  const sizeInBytes = body?.file?.sizeInBytes ?? body?.sizeInBytes;

  return {
    name: body.name ? String(body.name).trim() : "",
    originalFileName: body.originalFileName ? String(body.originalFileName).trim() : undefined,
    altText: body.altText ? String(body.altText).trim() : "",
    caption: body.caption ? String(body.caption).trim() : "",
    folder: body.folder ? String(body.folder).trim() : "general",
    category: body.category ? String(body.category).trim().toLowerCase() : "other",
    tags: normalizeTags(body.tags),
    status: body.status ? String(body.status).trim().toLowerCase() : "active",
    isPublic: body.isPublic ?? true,
    source: {
      provider: body?.source?.provider ? String(body.source.provider).trim().toLowerCase() : "external",
      bucket: body?.source?.bucket ? String(body.source.bucket).trim() : undefined,
      key: body?.source?.key ? String(body.source.key).trim() : undefined,
      url: sourceUrl ? String(sourceUrl).trim() : "",
      secureUrl: body?.source?.secureUrl ? String(body.source.secureUrl).trim() : undefined,
    },
    file: {
      mimeType: mimeType ? String(mimeType).trim().toLowerCase() : "",
      extension: body?.file?.extension ? String(body.file.extension).trim().toLowerCase() : undefined,
      sizeInBytes: sizeInBytes != null ? Number(sizeInBytes) : undefined,
      width: body?.file?.width != null ? Number(body.file.width) : body?.width != null ? Number(body.width) : undefined,
      height: body?.file?.height != null ? Number(body.file.height) : body?.height != null ? Number(body.height) : undefined,
      checksum: body?.file?.checksum ? String(body.file.checksum).trim().toLowerCase() : undefined,
      blurHash: body?.file?.blurHash ? String(body.file.blurHash).trim() : undefined,
      dominantColor: body?.file?.dominantColor ? String(body.file.dominantColor).trim() : undefined,
    },
    variants: normalizeVariants(body.variants),
    usage: {
      references: normalizeUsageReferences(body?.usage?.references),
    },
  };
}

function validateRequiredFields(payload, next) {
  if (!payload.name) {
    next(new ErrorHandler("Image name is required", 400));
    return false;
  }

  if (!payload.source.url) {
    next(new ErrorHandler("Image source url is required", 400));
    return false;
  }

  if (!payload.file.mimeType) {
    next(new ErrorHandler("Image mimeType is required", 400));
    return false;
  }

  if (!Number.isFinite(payload.file.sizeInBytes) || payload.file.sizeInBytes < 0) {
    next(new ErrorHandler("Valid image sizeInBytes is required", 400));
    return false;
  }

  return true;
}

function buildFileUrl(req, key) {
  const normalizedKey = String(key || "").replace(/\\/g, "/");
  return `${req.protocol}://${req.get("host")}/uploads/${normalizedKey}`;
}

const uploadImageAssets = catchAsync(async (req, res, next) => {
  if (!Array.isArray(req.files) || !req.files.length) {
    return next(new ErrorHandler("At least one image file is required", 400));
  }

  const folder = req.body.folder ? String(req.body.folder).trim() : "menu";
  const category = req.body.category ? String(req.body.category).trim().toLowerCase() : "menu";
  const tags = normalizeTags(req.body.tags);
  const isPublic = parseBoolean(req.body.isPublic) ?? true;

  const payload = req.files.map((file, index) => {
    const key = path.posix.join("images", file.filename);
    const publicUrl = buildFileUrl(req, key);

    return {
      name: String(req.body.name || path.parse(file.originalname).name).trim(),
      originalFileName: file.originalname,
      altText: Array.isArray(req.body.altText)
        ? String(req.body.altText[index] || req.body.altText[0] || "").trim()
        : String(req.body.altText || "").trim(),
      caption: Array.isArray(req.body.caption)
        ? String(req.body.caption[index] || req.body.caption[0] || "").trim()
        : String(req.body.caption || "").trim(),
      folder,
      category,
      tags,
      status: "active",
      isPublic,
      source: {
        provider: "local",
        key,
        url: publicUrl,
        secureUrl: publicUrl,
      },
      file: {
        mimeType: String(file.mimetype || "").trim().toLowerCase(),
        extension: path.extname(file.originalname).replace(".", "").trim().toLowerCase(),
        sizeInBytes: file.size,
      },
      usage: { references: [] },
      owner: req.user._id,
    };
  });

  const imageAssets = await ImageAsset.create(payload);

  res.status(201).json({
    success: true,
    status: 201,
    message: "Image assets uploaded successfully",
    count: imageAssets.length,
    data: imageAssets,
  });
});

const createImageAsset = catchAsync(async (req, res, next) => {
  const payload = sanitizePayload(req.body);

  if (!validateRequiredFields(payload, next)) return;

  const imageAsset = await ImageAsset.create({
    ...payload,
    owner: req.user._id,
    isPublic: parseBoolean(payload.isPublic) ?? true,
  });

  res.status(201).json({
    success: true,
    status: 201,
    message: "Image asset created successfully",
    data: imageAsset,
  });
});

const getImageAssets = catchAsync(async (req, res, next) => {
  let page = Number.parseInt(req.query.page, 10);
  let limit = Number.parseInt(req.query.limit, 10);

  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_LIMIT;
  limit = Math.min(limit, MAX_LIMIT);

  const skip = (page - 1) * limit;
  const filter = {};
  const status = req.query.status ? String(req.query.status).trim().toLowerCase() : "active";
  const search = req.query.search ? String(req.query.search).trim() : "";

  if (status !== "all") filter.status = status;

  if (req.query.folder) filter.folder = String(req.query.folder).trim();
  if (req.query.category) filter.category = String(req.query.category).trim().toLowerCase();

  const isPublic = parseBoolean(req.query.isPublic);
  if (typeof isPublic === "boolean") filter.isPublic = isPublic;

  if (req.query.owner && mongoose.Types.ObjectId.isValid(req.query.owner)) {
    filter.owner = req.query.owner;
  }

  const tags = normalizeTags(req.query.tags);
  if (tags.length) filter.tags = { $all: tags };

  if (req.query.model && req.query.recordId) {
    filter["usage.references"] = {
      $elemMatch: {
        model: String(req.query.model).trim(),
        recordId: String(req.query.recordId).trim(),
      },
    };
  }

  if (search) {
    filter.$text = { $search: search };
  }

  const sort = search
    ? { score: { $meta: "textScore" }, createdAt: -1 }
    : { createdAt: -1, _id: -1 };

  const query = ImageAsset.find(filter)
    .populate("owner", "name email phone role")
    .sort(sort)
    .skip(skip)
    .limit(limit);

  if (search) {
    query.select({ score: { $meta: "textScore" } });
  }

  const [data, total] = await Promise.all([
    query.lean(),
    ImageAsset.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image assets fetched successfully",
    data,
    metadata: {
      totalItems: total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      count: data.length,
    },
  });
});

const getImageAssetById = catchAsync(async (req, res, next) => {
  const imageAsset = await ImageAsset.findByIdAndUpdate(
    req.params.id,
    {
      $inc: { "usage.accessCount": 1 },
      $set: { "usage.lastAccessedAt": new Date() },
    },
    { new: true }
  ).populate("owner", "name email phone role");

  if (!imageAsset) {
    return next(new ErrorHandler("Image asset not found", 404));
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset fetched successfully",
    data: imageAsset,
  });
});

const updateImageAsset = catchAsync(async (req, res, next) => {
  const existing = await ImageAsset.findById(req.params.id);

  if (!existing) {
    return next(new ErrorHandler("Image asset not found", 404));
  }

  const payload = sanitizePayload({
    ...existing.toObject(),
    ...req.body,
    source: { ...existing.source?.toObject?.(), ...req.body.source },
    file: { ...existing.file?.toObject?.(), ...req.body.file },
    usage: { ...existing.usage?.toObject?.(), ...req.body.usage },
  });

  if (!validateRequiredFields(payload, next)) return;

  const archivedAt = payload.status === "archived" ? existing.archivedAt || new Date() : null;
  const deletedAt = payload.status === "deleted" ? existing.deletedAt || new Date() : null;

  const imageAsset = await ImageAsset.findByIdAndUpdate(
    req.params.id,
    {
      ...payload,
      isPublic: parseBoolean(payload.isPublic) ?? existing.isPublic,
      archivedAt,
      deletedAt,
    },
    {
      new: true,
      runValidators: true,
    }
  ).populate("owner", "name email phone role");

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset updated successfully",
    data: imageAsset,
  });
});

const archiveImageAsset = catchAsync(async (req, res, next) => {
  const imageAsset = await ImageAsset.findByIdAndUpdate(
    req.params.id,
    {
      status: "archived",
      archivedAt: new Date(),
    },
    { new: true }
  ).populate("owner", "name email phone role");

  if (!imageAsset) {
    return next(new ErrorHandler("Image asset not found", 404));
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset archived successfully",
    data: imageAsset,
  });
});

const deleteImageAsset = catchAsync(async (req, res, next) => {
  const imageAsset = await ImageAsset.findByIdAndUpdate(
    req.params.id,
    {
      status: "deleted",
      deletedAt: new Date(),
    },
    { new: true }
  );

  if (!imageAsset) {
    return next(new ErrorHandler("Image asset not found", 404));
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset deleted successfully",
  });
});

const linkImageAsset = catchAsync(async (req, res, next) => {
  const { model, recordId, field, label } = req.body;

  if (!model || !recordId || !field) {
    return next(new ErrorHandler("model, recordId and field are required", 400));
  }

  const imageAsset = await ImageAsset.findById(req.params.id);
  if (!imageAsset) {
    return next(new ErrorHandler("Image asset not found", 404));
  }

  const currentReferences = Array.isArray(imageAsset.usage?.references)
    ? imageAsset.usage.references.map((reference) => ({
        model: reference.model,
        recordId: reference.recordId,
        field: reference.field,
        label: reference.label,
      }))
    : [];

  currentReferences.push({
    model: String(model).trim(),
    recordId: String(recordId).trim(),
    field: String(field).trim(),
    label: label ? String(label).trim() : undefined,
  });

  imageAsset.usage.references = currentReferences;
  imageAsset.usage.lastAccessedAt = new Date();
  imageAsset.usage.accessCount += 1;
  await imageAsset.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset linked successfully",
    data: imageAsset,
  });
});

const unlinkImageAsset = catchAsync(async (req, res, next) => {
  const { model, recordId, field } = req.body;

  if (!model || !recordId || !field) {
    return next(new ErrorHandler("model, recordId and field are required", 400));
  }

  const imageAsset = await ImageAsset.findById(req.params.id);
  if (!imageAsset) {
    return next(new ErrorHandler("Image asset not found", 404));
  }

  imageAsset.usage.references = (imageAsset.usage.references || []).filter(
    (reference) =>
      !(
        reference.model === String(model).trim() &&
        reference.recordId === String(recordId).trim() &&
        reference.field === String(field).trim()
      )
  );

  await imageAsset.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset unlinked successfully",
    data: imageAsset,
  });
});

const getImageAssetSummary = catchAsync(async (req, res) => {
  const summary = await ImageAsset.aggregate([
    {
      $match: {
        status: { $ne: "deleted" },
      },
    },
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
        totalSizeInBytes: { $sum: "$file.sizeInBytes" },
      },
    },
  ]);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Image asset summary fetched successfully",
    data: summary,
  });
});

module.exports = {
  uploadImageAssets,
  createImageAsset,
  getImageAssets,
  getImageAssetSummary,
  getImageAssetById,
  updateImageAsset,
  archiveImageAsset,
  linkImageAsset,
  unlinkImageAsset,
  deleteImageAsset,
};
