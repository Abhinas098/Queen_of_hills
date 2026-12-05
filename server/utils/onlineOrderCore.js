const mongoose = require("mongoose");
const ErrorHandler = require("../middlewares/errorHandler");
const Order = require("../models/Order");
const MenuItem = require("../models/MenuItem");
const BillSequence = require("../models/BillSequence");
const Notification = require("../models/Notification");
const NotificationSetting = require("../models/NotificationSetting");
const OnlineOrderSetting = require("../models/OnlineOrderSetting");
const AggregatorItemMap = require("../models/AggregatorItemMap");
const { sendPush } = require("./pushNotifier");

// Shared by the staff API (controller/onlineOrderController.js), the key-authenticated intake and the
// Dyno bridge (integrations/dyno/dynoKitchen.js). No controller code in here, so none of them can
// end up requiring each other in a circle.

const SETTING_DEFAULTS = Object.freeze({ defaultPrepMinutes: 20, aggregatorGstMode: "platform" });
const PAYMENT_MODES = ["prepaid", "cod", "unknown"];
const MAX_ITEMS = 100;

const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
const cleanText = (value, max) => String(value ?? "").trim().slice(0, max);
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const nameKeyOf = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");

async function loadSettings() {
  const doc = await OnlineOrderSetting.findOne().lean();
  return {
    defaultPrepMinutes: clamp(doc?.defaultPrepMinutes, 5, 180, SETTING_DEFAULTS.defaultPrepMinutes),
    aggregatorGstMode: doc?.aggregatorGstMode === "restaurant" ? "restaurant" : "platform",
  };
}

async function nextOrderNo() {
  const doc = await BillSequence.findOneAndUpdate({ _id: "onlineorderno" }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  // "ONL/0006": the slash is the short order-number format every receipt already prints as-is.
  return `ONL/${String(doc.seq).padStart(4, "0")}`;
}

// Matches each incoming line to a Menu item, so reports, kitchen printing and portion-control stock draw
// all work. Order of matching: the id the sender gave, then (for a platform) the name staff matched
// before, then the exact menu name.
//   pricing "sent"  (key intake): the sender's price is required and used.
//   pricing "menu"  (Dyno): the platform's prices are not read; the menu price is used.
// A line with no match is kept as an Open Item named as received; for "menu" pricing it has price 0 and
// must be matched before the order can be billed.
async function buildLines(rawItems, { vendor = "", pricing = "sent" } = {}) {
  const lines = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i] || {};
    const name = cleanText(raw.name, 120);
    if (!name) throw new ErrorHandler(`Item ${i + 1} has no name`, 400);
    const quantity = Math.max(1, Math.min(999, Math.round(Number(raw.quantity) || 1)));

    let menu = null;
    const ref = String(raw.itemId || raw.menuItem || "").trim();
    if (mongoose.Types.ObjectId.isValid(ref)) menu = await MenuItem.findOne({ _id: ref, isActive: { $ne: false } }).select("_id name price shortName prepTimeLabel").lean();
    if (!menu && vendor) {
      const mapped = await AggregatorItemMap.findOne({ vendor, nameKey: nameKeyOf(name) }).lean();
      if (mapped) menu = await MenuItem.findOne({ _id: mapped.menuItem, isActive: { $ne: false } }).select("_id name price shortName prepTimeLabel").lean();
    }
    if (!menu) menu = await MenuItem.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, "i"), isActive: { $ne: false } }).select("_id name price shortName prepTimeLabel").lean();

    let unitPrice;
    if (pricing === "menu") {
      unitPrice = menu ? Number(menu.price) || 0 : 0;
    } else {
      unitPrice = Number(raw.unitPrice ?? raw.price);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new ErrorHandler(`Item "${name}" has an invalid price`, 400);
    }

    lines.push({
      menuItem: menu?._id || null,
      itemId: menu ? `${menu._id}${lines.some((l) => l.menuItem && String(l.menuItem) === String(menu._id)) ? `-${i + 1}` : ""}` : `ext-${i + 1}`,
      name: menu ? menu.name : name,
      shortName: menu?.shortName || "",
      quantity,
      unitPrice,
      prepTimeLabel: menu?.prepTimeLabel || "",
      notes: cleanText(raw.notes, 200),
      // An Open Item is how an unmatched line is stored; matching it later turns this back to false.
      isOpenItem: !menu,
      category: "",
      status: "pending",
    });
  }
  return lines;
}

// Creates an online order waiting for an answer ("new"): status "ordering" (no KOT yet), channelType =
// the platform name (so Sales by Channels and the Billing Register group by it), orderType delivery or
// take-away. `aggregatorOrderId` is set only by the Dyno bridge.
async function createOnlineOrder(payload, { isTest = false, aggregatorOrderId = null, vendor = "" } = {}) {
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (!rawItems.length) throw new ErrorHandler("An online order needs at least one item", 400);
  if (rawItems.length > MAX_ITEMS) throw new ErrorHandler(`At most ${MAX_ITEMS} items per order`, 400);

  const source = cleanText(payload.source, 40) || "Online";
  const externalId = cleanText(payload.externalId, 80);

  // The same outside order sent twice (a retry) must not ring twice.
  if (externalId && !isTest) {
    const existing = await Order.findOne({ "online.source": source, "online.externalId": externalId });
    if (existing) return { order: existing, duplicate: true };
  }

  const settings = await loadSettings();
  const items = await buildLines(rawItems, { vendor, pricing: aggregatorOrderId ? "menu" : "sent" });
  const subtotal = round2(items.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  const customer = payload.customer || {};
  const paymentMode = PAYMENT_MODES.includes(payload.paymentMode) ? payload.paymentMode : "unknown";
  const fulfilment = payload.fulfilment === "take-away" ? "take-away" : "delivery";
  const orderNo = await nextOrderNo();

  const order = await Order.create({
    orderNo,
    table: null,
    tableCode: "ONL",
    tableName: `${source}${externalId ? ` ${externalId}` : ""}`.slice(0, 60),
    // Not a seated guest: Dashboard "covers" skip orders that carry an `online` block.
    guests: 1,
    orderType: fulfilment,
    channelType: source,
    status: "ordering",
    items,
    subtotal,
    totalAmount: subtotal,
    startedAt: new Date(),
    notes: cleanText(payload.instructions, 300),
    editLog: [{ at: new Date(), by: "System", source: "system", summary: `Online order received from ${source}` }],
    online: {
      source,
      externalId,
      status: "new",
      fulfilment,
      paymentMode,
      customerName: cleanText(customer.name, 80),
      customerPhone: cleanText(customer.phone, 30),
      address: cleanText(customer.address, 300),
      instructions: cleanText(payload.instructions, 300),
      receivedAt: new Date(),
      isTest,
      aggregatorOrder: aggregatorOrderId,
      taxByPlatform: Boolean(aggregatorOrderId) && settings.aggregatorGstMode === "platform",
    },
  });

  // Inbox entry (the bell) when the tenant switched "New online order" on in Notification Settings.
  if (!isTest) {
    try {
      const pref = await NotificationSetting.findOne().lean();
      if (pref?.newOnlineOrderEnabled === true) {
        await Notification.create({
          key: `online-order:${order._id}`,
          type: "online-order",
          title: `New online order — ${source}`,
          body: `${orderNo} · ${items.length} item${items.length === 1 ? "" : "s"} · ₹${subtotal.toFixed(2)}`,
          data: { orderId: String(order._id), orderNo, source },
        });
      }
    } catch (err) {
      if (err?.code !== 11000) console.error("[onlineOrders] inbox notification failed:", err.message);
    }
  }
  // A phone push, so staff hear about the order even with the app closed. Sent for every new order whatever the bell
  // setting is (an unanswered order is lost money), not awaited, and never able to fail the order.
  sendPush({
    type: "online-order",
    title: `New ${source} order`,
    body: `${orderNo} · ${items.length} item${items.length === 1 ? "" : "s"}${subtotal > 0 ? ` · ₹${subtotal.toFixed(2)}` : ""}`,
    data: { orderId: String(order._id), orderNo, source },
    notificationId: `online-order:${order._id}`,
  });
  return { order, duplicate: false };
}

module.exports = {
  SETTING_DEFAULTS,
  MAX_ITEMS,
  clamp,
  cleanText,
  escapeRegex,
  round2,
  nameKeyOf,
  loadSettings,
  nextOrderNo,
  buildLines,
  createOnlineOrder,
};
