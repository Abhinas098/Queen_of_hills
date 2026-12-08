const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const Notification = require("../models/Notification");
const NotificationSetting = require("../models/NotificationSetting");
const PushDevice = require("../models/PushDevice");
const AccessControl = require("../models/AccessControl");
const { loadAlertAccess } = require("../utils/notificationAccess");
const { istDayStart } = require("../utils/istDateRange");

const MAX_RETENTION_DAYS = 30; // the Notification TTL removes rows after 30 days anyway

// Used by both the API and the cron job. `.lean()` does not apply schema defaults, so every read
// must merge against this object (pre-existing tenants have no settings document at all).
const DEFAULT_SETTINGS = Object.freeze({
  itemReorderEnabled: false,
  kdsEnabled: false,
  tableReservationEnabled: false,
  newOnlineOrderEnabled: false,
  reservationLeadMinutes: 30,
  retentionDays: 1,
});

function cleanRetentionDays(value) {
  if (value === undefined || value === null || value === "") return DEFAULT_SETTINGS.retentionDays;
  const days = Number(value);
  return Number.isFinite(days) ? Math.min(MAX_RETENTION_DAYS, Math.max(0, Math.round(days))) : DEFAULT_SETTINGS.retentionDays;
}

// Oldest alert still shown: N x 24 hours back, or the start of today (IST) for 0 days.
function retentionCutoff(days, now = new Date()) {
  if (days === 0) return istDayStart(now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

// The alert types this person may see: a waiter without Online Orders access gets no online-order alerts.
async function typeFilter(req) {
  const typesFor = await loadAlertAccess(AccessControl, req.tenant);
  return { type: { $in: typesFor(req.user?.role) } };
}

// What this person's bell shows: their own alert types, no older than the retention setting.
async function visibleFilter(req) {
  const [saved, types] = await Promise.all([NotificationSetting.findOne().lean(), typeFilter(req)]);
  return { ...types, createdAt: { $gte: retentionCutoff(settingsWithDefaults(saved).retentionDays) } };
}

function settingsWithDefaults(doc) {
  if (!doc) return { ...DEFAULT_SETTINGS };
  return {
    itemReorderEnabled: doc.itemReorderEnabled === true,
    kdsEnabled: doc.kdsEnabled === true,
    tableReservationEnabled: doc.tableReservationEnabled === true,
    newOnlineOrderEnabled: doc.newOnlineOrderEnabled === true,
    reservationLeadMinutes: Number.isFinite(Number(doc.reservationLeadMinutes))
      ? Math.min(1440, Math.max(0, Number(doc.reservationLeadMinutes)))
      : DEFAULT_SETTINGS.reservationLeadMinutes,
    retentionDays: cleanRetentionDays(doc.retentionDays),
  };
}

function normalizeSettings(body = {}) {
  const lead = Number(body.reservationLeadMinutes);
  return {
    itemReorderEnabled: body.itemReorderEnabled === true,
    kdsEnabled: body.kdsEnabled === true,
    tableReservationEnabled: body.tableReservationEnabled === true,
    // Online orders add a bell entry when this is on (controller/onlineOrderController.js).
    newOnlineOrderEnabled: body.newOnlineOrderEnabled === true,
    reservationLeadMinutes: Number.isFinite(lead) ? Math.min(1440, Math.max(0, Math.round(lead))) : 30,
    // Only when sent: an older phone app saving its settings must not reset this.
    ...(body.retentionDays !== undefined ? { retentionDays: cleanRetentionDays(body.retentionDays) } : {}),
  };
}

function currentUserId(req) {
  return String(req.user?.id || req.user?._id || "");
}

const getNotificationConfig = catchAsync(async (req, res) => {
  const saved = await NotificationSetting.findOne().lean();
  res.status(200).json({ success: true, status: 200, data: settingsWithDefaults(saved) });
});

const updateNotificationConfig = catchAsync(async (req, res) => {
  const set = normalizeSettings(req.body || {});
  const saved = await NotificationSetting.findOneAndUpdate(
    {},
    { $set: set },
    { new: true, upsert: true, runValidators: true }
  ).lean();
  res.status(200).json({ success: true, status: 200, data: settingsWithDefaults(saved || set) });
});

const listNotifications = catchAsync(async (req, res) => {
  const requested = Number(req.query.limit);
  const limit = Number.isFinite(requested) ? Math.min(100, Math.max(1, Math.round(requested))) : 50;
  const userId = currentUserId(req);

  const visible = await visibleFilter(req);
  const unread = { ...visible, readBy: { $ne: userId } };
  const read = { ...visible, readBy: userId };
  // ?status=unread|read for the two tabs; without it (older apps) both together.
  const filter = req.query.status === "unread" ? unread : req.query.status === "read" ? read : visible;

  const [rows, unreadCount, readCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments(unread),
    Notification.countDocuments(read),
  ]);

  const data = rows.map((row) => ({
    id: String(row._id),
    type: row.type,
    title: row.title,
    body: row.body || "",
    data: row.data || {},
    createdAt: row.createdAt,
    read: Array.isArray(row.readBy) && row.readBy.includes(userId),
  }));

  res.status(200).json({ success: true, status: 200, data, unreadCount, readCount });
});

const getUnreadCount = catchAsync(async (req, res) => {
  const userId = currentUserId(req);
  const count = await Notification.countDocuments({ ...(await visibleFilter(req)), readBy: { $ne: userId } });
  res.status(200).json({ success: true, status: 200, data: { count } });
});

const markNotificationRead = catchAsync(async (req, res, next) => {
  const id = String(req.params.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return next(new ErrorHandler("Invalid notification id", 400));
  const userId = currentUserId(req);
  if (userId) await Notification.findByIdAndUpdate(id, { $addToSet: { readBy: userId } });
  res.status(200).json({ success: true, status: 200 });
});

const markAllNotificationsRead = catchAsync(async (req, res) => {
  const userId = currentUserId(req);
  if (userId) await Notification.updateMany({ ...(await typeFilter(req)), readBy: { $ne: userId } }, { $addToSet: { readBy: userId } });
  res.status(200).json({ success: true, status: 200 });
});

// A phone tells the server its Firebase token after sign-in, so alerts can reach it with the app closed.
// The token belongs to whoever signed in last on that phone.
const registerPushDevice = catchAsync(async (req, res, next) => {
  const token = String(req.body?.token || "").trim();
  const userId = currentUserId(req);
  if (!userId) return next(new ErrorHandler("Sign in first", 401));
  if (token.length < 20 || token.length > 4096) return next(new ErrorHandler("A valid device token is required", 400));
  const platform = req.body?.platform === "ios" ? "ios" : "android";
  const alertChannel = ["orders_urgent", "online_orders", "orders_no_vibrate"].includes(req.body?.alertChannel) ? req.body.alertChannel : "";
  await PushDevice.findOneAndUpdate(
    { token },
    { $set: { userId, platform, appVersion: String(req.body?.appVersion || "").slice(0, 40), alertChannel, lastSeenAt: new Date() } },
    { upsert: true, new: true }
  );
  res.status(200).json({ success: true, status: 200 });
});

// Sign-out: stop pushing to this phone. Only the token's own user can remove it.
const unregisterPushDevice = catchAsync(async (req, res) => {
  const token = String(req.body?.token || "").trim();
  const userId = currentUserId(req);
  if (token && userId) await PushDevice.deleteOne({ token, userId });
  res.status(200).json({ success: true, status: 200 });
});

module.exports = {
  DEFAULT_SETTINGS,
  settingsWithDefaults,
  normalizeSettings,
  retentionCutoff,
  getNotificationConfig,
  updateNotificationConfig,
  listNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
  registerPushDevice,
  unregisterPushDevice,
};
