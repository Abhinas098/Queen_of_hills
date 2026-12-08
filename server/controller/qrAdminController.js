const crypto = require("crypto");
const QRCode = require("qrcode");
const TableLink = require("../models/TableLink");
const QrSetting = require("../models/QrSetting");
const RestaurantTable = require("../models/RestaurantTable");
const MenuItem = require("../models/MenuItem");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { publicBaseUrl } = require("../utils/publicUrl");
const { text, isId, loadQrSettings } = require("../utils/qrOrderCore");

const newToken = () => crypto.randomBytes(18).toString("base64url");
// A deleted table is only archived (isActive false); it gets no code or tag.
const LIVE_TABLE = { isActive: { $ne: false } };

const cleanBaseUrl = (value) => {
  const raw = text(value, 200).replace(/\/+$/, "");
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("protocol");
    return `${url.protocol}//${url.host}`;
  } catch {
    throw new ErrorHandler("Enter the website address like https://yourname.com", 400);
  }
};

/** The address customers open: the saved one, else the one the staff screen is using. */
function baseUrlFor(req, settings) {
  if (settings.publicBaseUrl) return settings.publicBaseUrl;
  const origin = req.query.origin || req.body?.origin;
  try {
    return cleanBaseUrl(origin) || publicBaseUrl(req);
  } catch {
    return publicBaseUrl(req);
  }
}

const linkUrl = (req, base, link) =>
  `${base}/dine/${encodeURIComponent(req.tenant.tenantId)}/${link.token}${link.kind === "nfc" ? "?v=nfc" : ""}`;

const present = (req, base, link) => ({
  id: String(link._id),
  kind: link.kind,
  table: String(link.table?._id || link.table),
  label: link.label,
  tagSerial: link.tagSerial,
  writtenAt: link.writtenAt,
  active: link.active,
  deactivatedAt: link.deactivatedAt,
  deactivatedBy: link.deactivatedBy,
  createdAt: link.createdAt,
  lastOpenedAt: link.lastOpenedAt,
  openCount: link.openCount,
  // A switched-off link no longer works, so its address is not offered again.
  url: link.active ? linkUrl(req, base, link) : "",
});

const findTable = async (id) => {
  const table = isId(id) ? await RestaurantTable.findOne({ _id: id, ...LIVE_TABLE }).select("code name area").lean() : null;
  if (!table) throw new ErrorHandler("Table not found", 404);
  return table;
};

const findLink = async (id) => {
  const link = isId(id) ? await TableLink.findById(id) : null;
  if (!link) throw new ErrorHandler("Link not found", 404);
  return link;
};

function switchOff(link, by) {
  link.active = false;
  link.deactivatedAt = new Date();
  link.deactivatedBy = by;
  return link.save();
}

// Creates the table's QR code unless it already has a working one.
async function ensureQr(tableId, by) {
  const found = await TableLink.findOne({ table: tableId, kind: "qr", active: true });
  if (found) return { link: found, created: false };
  try {
    return { link: await TableLink.create({ kind: "qr", table: tableId, token: newToken(), createdBy: by }), created: true };
  } catch (error) {
    if (error.code !== 11000) throw error;
    return { link: await TableLink.findOne({ table: tableId, kind: "qr", active: true }), created: false };
  }
}

const listLinks = catchAsync(async (req, res) => {
  const base = baseUrlFor(req, await loadQrSettings());
  const [tables, links] = await Promise.all([
    RestaurantTable.find(LIVE_TABLE).select("code name area seats").sort({ area: 1, code: 1 }).lean(),
    TableLink.find().sort({ createdAt: -1 }).lean(),
  ]);
  const live = new Set(tables.map((t) => String(t._id)));
  res.status(200).json({
    success: true,
    status: 200,
    data: {
      baseUrl: base,
      tables: tables.map((t) => ({ id: String(t._id), code: t.code, name: t.name, area: t.area })),
      links: links.filter((link) => live.has(String(link.table))).map((link) => present(req, base, link)),
    },
  });
});

// QR codes for the given tables (all tables when none are named).
const createQrCodes = catchAsync(async (req, res) => {
  const wanted = Array.isArray(req.body?.tableIds) ? req.body.tableIds.filter(isId) : [];
  const tables = await RestaurantTable.find({ ...LIVE_TABLE, ...(wanted.length && { _id: { $in: wanted } }) }).select("_id").lean();
  let created = 0;
  for (const table of tables) {
    if ((await ensureQr(table._id, req.user?.name || "")).created) created += 1;
  }
  res.status(200).json({ success: true, status: 200, message: `${created} QR code${created === 1 ? "" : "s"} created`, data: { created } });
});

// A new tag is only a link; writing it to the chip happens on a phone.
const createNfcTag = catchAsync(async (req, res) => {
  const table = await findTable(req.body?.tableId);
  const label = text(req.body?.label, 60) || `Tag ${table.name}`;
  const link = await TableLink.create({
    kind: "nfc",
    table: table._id,
    token: newToken(),
    label,
    tagSerial: text(req.body?.tagSerial, 60),
    createdBy: req.user?.name || "",
  });
  const base = baseUrlFor(req, await loadQrSettings());
  res.status(201).json({ success: true, status: 201, message: "Tag registered", data: present(req, base, link.toObject()) });
});

// Rename or move a tag, and record that its chip was written. A moved tag keeps its address, so it
// does not have to be written again.
const updateLink = catchAsync(async (req, res) => {
  const link = await findLink(req.params.id);
  if (!link.active) throw new ErrorHandler("This link is switched off", 409);
  const body = req.body || {};
  if (body.label !== undefined) link.label = text(body.label, 60);
  if (body.tagSerial !== undefined) link.tagSerial = text(body.tagSerial, 60);
  if (body.written === true) link.writtenAt = new Date();
  if (body.tableId !== undefined) {
    if (link.kind !== "nfc") throw new ErrorHandler("A printed QR code cannot be moved. Create a new one for the other table.", 400);
    link.table = (await findTable(body.tableId))._id;
  }
  await link.save();
  const base = baseUrlFor(req, await loadQrSettings());
  res.status(200).json({ success: true, status: 200, message: "Saved", data: present(req, base, link.toObject()) });
});

// New address for the same table; the old code or tag stops working at once.
const regenerateLink = catchAsync(async (req, res) => {
  const old = await findLink(req.params.id);
  if (!old.active) throw new ErrorHandler("This link is already switched off", 409);
  const by = req.user?.name || "";
  await switchOff(old, by);
  const link = await TableLink.create({ kind: old.kind, table: old.table, token: newToken(), label: old.label, tagSerial: old.tagSerial, createdBy: by });
  const base = baseUrlFor(req, await loadQrSettings());
  res.status(200).json({ success: true, status: 200, message: "New link created. The old one no longer works.", data: present(req, base, link.toObject()) });
});

const deactivateLink = catchAsync(async (req, res) => {
  const link = await findLink(req.params.id);
  if (link.active) await switchOff(link, req.user?.name || "");
  res.status(200).json({ success: true, status: 200, message: "Switched off" });
});

const pngOf = (url, width) => QRCode.toBuffer(url, { errorCorrectionLevel: "M", margin: 2, width });

async function activeQrLinks(req) {
  const ids = String(req.query.tableIds || "").split(",").filter(isId);
  const filter = { kind: "qr", active: true, ...(ids.length && { table: { $in: ids } }) };
  const links = await TableLink.find(filter).populate({ path: "table", select: "code name area isActive" }).lean();
  const present_ = links.filter((link) => link.table && link.table.isActive !== false).sort((a, b) => String(a.table.code).localeCompare(String(b.table.code), undefined, { numeric: true }));
  if (!present_.length) throw new ErrorHandler("No working QR codes to download. Create them first.", 404);
  return present_;
}

// Pictures for the print sheet.
const qrImages = catchAsync(async (req, res) => {
  const base = baseUrlFor(req, await loadQrSettings());
  const links = await activeQrLinks(req);
  const data = [];
  for (const link of links) {
    const url = linkUrl(req, base, link);
    data.push({
      id: String(link._id),
      table: String(link.table._id),
      tableCode: link.table.code,
      tableName: link.table.name,
      area: link.table.area,
      url,
      image: `data:image/png;base64,${(await pngOf(url, 480)).toString("base64")}`,
    });
  }
  res.status(200).json({ success: true, status: 200, data });
});

const settingsPayload = async (req) => {
  const settings = await loadQrSettings();
  const categories = await MenuItem.aggregate([
    { $match: { isActive: { $ne: false }, deletedAt: null } },
    { $group: { _id: "$category", label: { $first: "$categoryLabel" } } },
    { $sort: { label: 1 } },
  ]);
  const { _id, createdAt, updatedAt, __v, ...values } = settings;
  return {
    ...values,
    baseUrl: baseUrlFor(req, settings),
    upiAvailable: !!(req.tenant?.paymentUpiId && req.tenant?.paymentQrEnabled),
    categories: categories.map((c) => ({ key: c._id, label: c.label || c._id })),
  };
};

const getSettings = catchAsync(async (req, res) => {
  res.status(200).json({ success: true, status: 200, data: await settingsPayload(req) });
});

const saveSettings = catchAsync(async (req, res) => {
  const body = req.body || {};
  const update = {};
  for (const key of ["acceptingOrders", "autoAccept", "requireName", "upiEnabled", "showLiquor", "standardModifiers"]) {
    if (typeof body[key] === "boolean") update[key] = body[key];
  }
  if (body.welcomeMessage !== undefined) update.welcomeMessage = text(body.welcomeMessage, 200);
  if (body.publicBaseUrl !== undefined) update.publicBaseUrl = cleanBaseUrl(body.publicBaseUrl);
  if (Array.isArray(body.hiddenCategories)) update.hiddenCategories = [...new Set(body.hiddenCategories.map((c) => text(c, 60).toLowerCase()).filter(Boolean))].slice(0, 100);
  await QrSetting.findByIdAndUpdate("qr", { $set: update }, { upsert: true, runValidators: true });
  res.status(200).json({ success: true, status: 200, message: "Settings saved", data: await settingsPayload(req) });
});

module.exports = {
  listLinks,
  createQrCodes,
  createNfcTag,
  updateLink,
  regenerateLink,
  deactivateLink,
  qrImages,
  getSettings,
  saveSettings,
};
