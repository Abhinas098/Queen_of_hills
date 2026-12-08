const { ALERT_TYPES, loadAlertAccess } = require("./notificationAccess");
const { getCurrentTenantDB } = require("./tenantContext");

// Push notifications to staff phones (Firebase Cloud Messaging), so a new online order or a kitchen / stock /
// reservation alert reaches a phone even when the ServeOps app is closed.
//
// Rules this file keeps:
//  - Never throws and never slows a request: callers do `sendPush(...)` without waiting for it, and a Firebase
//    problem is only logged. Without the FCM_* settings in server/.env push is simply off.
//  - Only people who may see that alert get it (utils/notificationAccess.js, shared with the bell inbox).
//  - A push that arrives late is useless (an online order has to be answered in minutes), so each one expires.

// How each in-app notification type is pushed, and where tapping it opens in the phone app.
const TYPES = {
  "online-order": { ...ALERT_TYPES["online-order"], route: "/online-orders", channel: "online_orders", ttlSeconds: 10 * 60 },
  kds: { ...ALERT_TYPES.kds, route: "/kitchen", channel: "alerts", ttlSeconds: 30 * 60 },
  "qr-order": { ...ALERT_TYPES["qr-order"], route: "/qr-orders", channel: "online_orders", ttlSeconds: 15 * 60 },
  "table-reservation": { ...ALERT_TYPES["table-reservation"], route: "/floor", channel: "alerts", ttlSeconds: 60 * 60 },
  "food-ready": { ...ALERT_TYPES["food-ready"], route: "/floor", channel: "alerts", ttlSeconds: 10 * 60 },
  "item-reorder": { ...ALERT_TYPES["item-reorder"], route: "/inventory", channel: "alerts", ttlSeconds: 6 * 60 * 60 },
};

let appCache = null;
let initFailed = false;

function messaging() {
  if (initFailed) return null;
  if (appCache) return appCache;
  const { FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY } = process.env;
  if (!FCM_PROJECT_ID || !FCM_CLIENT_EMAIL || !FCM_PRIVATE_KEY) return null;
  try {
    const { initializeApp, getApps, cert } = require("firebase-admin/app");
    const { getMessaging } = require("firebase-admin/messaging");
    const existing = getApps().find((a) => a.name === "serveops-push");
    const app =
      existing ||
      initializeApp(
        {
          credential: cert({
            projectId: FCM_PROJECT_ID,
            clientEmail: FCM_CLIENT_EMAIL,
            // .env files keep the key on one line with literal \n.
            privateKey: FCM_PRIVATE_KEY.replace(/\\n/g, "\n"),
          }),
        },
        "serveops-push"
      );
    appCache = getMessaging(app);
    return appCache;
  } catch (err) {
    initFailed = true;
    console.error("[push] Firebase could not start; push notifications are off:", err.message);
    return null;
  }
}

const isPushConfigured = () => messaging() !== null;

// The models of one company: the connection given (background jobs) or the one this request runs in.
function modelsFor(conn) {
  const db = conn || getCurrentTenantDB();
  if (db) return { PushDevice: db.model("PushDevices"), User: db.model("Users"), AccessControl: db.model("AccessControl") };
  return { PushDevice: require("../models/PushDevice"), User: require("../models/User"), AccessControl: require("../models/AccessControl") };
}

/**
 * Pushes one notification to every signed-in phone of the people who may see it.
 * `type` is one of ALERT_TYPES. `only(user)`, when given, narrows who of those people is pushed.
 * Returns the number of phones reached (0 when push is off). Safe to call without awaiting.
 */
async function sendPush({ conn = null, tenant = null, type, title, body = "", data = {}, notificationId = "", quiet = false, only = null }) {
  try {
    const fcm = messaging();
    const spec = TYPES[type];
    if (!fcm || !spec) return 0;
    const { PushDevice, User, AccessControl } = modelsFor(conn);

    const devices = await PushDevice.find({}).select("userId token alertChannel").lean();
    if (!devices.length) return 0;

    const users = await User.find({ _id: { $in: [...new Set(devices.map((d) => d.userId))] }, active: true }).select("role phone empId").lean();
    const typesFor = await loadAlertAccess(AccessControl, tenant);
    const okUsers = new Set(users.filter((u) => typesFor(u.role).includes(type) && (!only || only(u))).map((u) => String(u._id)));
    const targets = devices.filter((d) => okUsers.has(String(d.userId)));
    if (!targets.length) return 0;

    const stringData = Object.fromEntries(Object.entries({ ...data, type, route: spec.route, notificationId: String(notificationId || ""), sentAt: String(Date.now()) }).map(([k, v]) => [k, String(v ?? "")]));
    const dead = [];
    let sent = 0;
    await Promise.all(
      targets.map(async (d) => {
        try {
          await fcm.send({
            token: d.token,
            notification: { title, body },
            data: stringData,
            android: {
              priority: quiet ? "normal" : "high",
              ttl: spec.ttlSeconds * 1000,
              // A phone may choose how a new order rings; other alerts keep their own channel.
              notification: { channelId: quiet ? "handled" : (spec.channel === "online_orders" && d.alertChannel) || spec.channel, ...(notificationId ? { tag: String(notificationId) } : {}) },
            },
            apns: {
              headers: { "apns-expiration": String(Math.floor(Date.now() / 1000) + spec.ttlSeconds) },
              payload: { aps: quiet ? {} : { sound: "default" } },
            },
          });
          sent += 1;
        } catch (err) {
          const code = err?.code || "";
          if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") dead.push(d.token);
          else console.error("[push] send failed:", code || err.message);
        }
      })
    );
    if (dead.length) await PushDevice.deleteMany({ token: { $in: dead } }).catch(() => {});
    return sent;
  } catch (err) {
    console.error("[push] could not send:", err.message);
    return 0;
  }
}

module.exports = { sendPush, isPushConfigured, TYPES };
