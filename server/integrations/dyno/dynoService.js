// Order sync and the action queue between the ERP and Dyno.
//
// Dyno cannot be called from the ERP: it runs on the restaurant PC and calls us. So an action is
// queued here, handed out on Dyno's next status poll, and its result arrives as a callback.
const Order = require("../../models/Order");
const AggregatorOrder = require("../../models/AggregatorOrder");
const AggregatorConnection = require("../../models/AggregatorConnection");
const ErrorHandler = require("../../middlewares/errorHandler");
const { dynoLog } = require("./dynoLog");
const { PLATFORM, cancelPosOrder, completePosOrder, linkOnlineOrder } = require("./dynoKitchen");
const {
  TERMINAL_STATES,
  toVendor,
  normalizeState,
  stateOfPush,
  isStateAdvance,
  extractItems,
  findInHistory,
  explicitFailure,
} = require("./dynoPayload");

const SECOND = 1000;
const MINUTE = 60 * SECOND;
// Dyno polls about every 30s, so 90s without a callback means three missed chances.
const RESEND_AFTER = 90 * SECOND;
const MAX_ATTEMPTS = 3;
// A late accept or reject is worse than none: the platform has moved on by then.
const ACTION_TTL = { accept: 5 * MINUTE, reject: 5 * MINUTE, ready: 20 * MINUTE };
const HISTORY_EVERY = 15 * MINUTE;
const HISTORY_ORDER_AGE = 10 * MINUTE;
const HISTORY_LOOKBACK = 24 * 60 * MINUTE;

// What Dyno's client expects in the poll, and what it calls back with.
const POLL_CODE = { accept: 1, ready: 3, reject: -1 };
const CALLBACK_KIND = { 2: "accept", 4: "ready", "-2": "reject" };
const CONFIRMED_BY = {
  accept: ["PREPARING", "READY", "PICKEDUP", "DELIVERED"],
  ready: ["READY", "PICKEDUP", "DELIVERED"],
  reject: ["REJECTED", "CANCELLED"],
};
const IN_FLIGHT = ["queued", "sent"];
const OPEN_STAGES = ["new", "accepted", "ready"];

const note = (doc, text, by = "Dyno") => {
  doc.timeline.push({ at: new Date(), by, text });
  if (doc.timeline.length > 50) doc.timeline.splice(0, doc.timeline.length - 50);
};

function failAction(doc, error) {
  doc.action.state = "failed";
  doc.action.error = error;
  doc.attention = `${doc.action.kind === "ready" ? "Mark ready" : doc.action.kind} failed: ${error}. Check the ${PLATFORM[doc.vendor].label} partner app.`;
  note(doc, `${doc.action.kind} failed: ${error}`);
  dynoLog("warn", "action-failed", { vendor: doc.vendor, order: doc.externalId, action: doc.action.kind, reason: error });
}

// Moves the ERP side to match the state the aggregator now shows. Repeating it changes nothing.
async function applyState(doc) {
  const { state } = doc;
  if (doc.action && doc.action.state !== "confirmed" && CONFIRMED_BY[doc.action.kind].includes(state)) {
    doc.action.state = "confirmed";
    doc.action.error = "";
    doc.attention = "";
    note(doc, `${doc.action.kind} confirmed by ${PLATFORM[doc.vendor].label}`);
  }

  if (state === "CANCELLED" || state === "REJECTED") {
    const stage = state === "REJECTED" ? "rejected" : "cancelled";
    if (doc.action && IN_FLIGHT.includes(doc.action.state)) {
      doc.action.state = "failed";
      doc.action.error = `Order was ${stage} first`;
    }
    if (doc.stage !== stage) note(doc, `Order ${stage}`, PLATFORM[doc.vendor].label);
    doc.stage = stage;
    const warning = await cancelPosOrder(doc, `${stage === "rejected" ? "Rejected" : "Cancelled"} on ${PLATFORM[doc.vendor].label}`);
    if (warning) doc.attention = warning;
  } else if (state === "PICKEDUP" || state === "DELIVERED") {
    if (doc.stage !== "done") note(doc, state === "DELIVERED" ? "Delivered" : "Picked up", PLATFORM[doc.vendor].label);
    doc.stage = "done";
    await completePosOrder(doc);
  } else if (state === "READY" && doc.stage === "accepted") {
    doc.stage = "ready";
  }
}

function rawStateOf(vendor, entry) {
  const status = vendor === "swiggy" ? entry.data?.status : null;
  if (status && typeof status === "object") {
    return [status.order_status, status.placed_status, status.placingState, status.delivery_status].join("_").slice(0, 200);
  }
  return String(entry.status || "").slice(0, 200);
}

async function upsertOrder(connection, vendor, externalId, resId, entry) {
  const state = stateOfPush(vendor, entry.status, entry.data);
  const itemsPreview = extractItems(entry.data);
  let doc = await AggregatorOrder.findOne({ vendor, externalId });
  let isNew = false;

  if (!doc) {
    try {
      doc = await AggregatorOrder.create({
        connection: connection._id,
        vendor,
        externalId,
        resId,
        state,
        rawState: rawStateOf(vendor, entry),
        itemsPreview,
        payload: entry.data ?? null,
        timeline: [{ at: new Date(), by: "Dyno", text: `Received (${state})` }],
      });
      isNew = true;
    } catch (err) {
      if (err.code !== 11000) throw err;
      doc = await AggregatorOrder.findOne({ vendor, externalId });
    }
  }

  if (!isNew) {
    // A finished order ignores replays. Otherwise keep the latest payload and raw status even when
    // the state itself is not one that may replace the stored one.
    if (!TERMINAL_STATES.includes(doc.state)) {
      if (isStateAdvance(doc.state, state)) {
        if (doc.state !== state) note(doc, `Status ${doc.state} → ${state}`);
        doc.state = state;
      }
      doc.rawState = rawStateOf(vendor, entry);
      doc.payload = entry.data ?? doc.payload;
      if (itemsPreview.length) doc.itemsPreview = itemsPreview;
    }
    doc.connection = connection._id;
    doc.lastPushAt = new Date();
  }

  // The online order that rings in the alert. Linked here (not only on first sight) so an order whose link
  // failed the first time is linked when Dyno sends it again.
  if (!doc.erpOrder && doc.stage === "new" && !TERMINAL_STATES.includes(doc.state)) await linkOnlineOrder(doc);
  await applyState(doc);
  await doc.save();
  if (isNew) dynoLog("info", "order-received", { vendor, order: externalId, outlet: resId, state });
  return isNew;
}

// Throws when an order cannot be stored, so Dyno keeps it and sends it again. A malformed entry is
// only reported: resending it would never help and would hold back the rest of the batch.
async function ingestOrders(connection, orders) {
  const results = [];
  const touched = new Set();
  for (const entry of orders) {
    const vendor = toVendor(entry?.vendor);
    const externalId = String(entry?.orderId ?? "").trim();
    const resId = String(entry?.resId ?? "").trim();
    if (!vendor || !/^[A-Za-z0-9_-]{1,64}$/.test(externalId) || !resId) {
      results.push({ orderId: externalId || null, status: 400, message: "Order is missing vendor, orderId or resId" });
      dynoLog("warn", "order-skipped", { vendor: entry?.vendor, reason: "missing vendor/orderId/resId" });
      continue;
    }
    const isNew = await upsertOrder(connection, vendor, externalId, resId, entry);
    if (isNew) touched.add(`${vendor}:${resId}`);
    results.push({ orderId: externalId, status: 200, message: `Order No. ${externalId} ${isNew ? "Inserted" : "Updated"} Successfully` });
  }

  for (const key of touched) {
    const [vendor, resId] = key.split(":");
    await AggregatorConnection.updateOne(
      { _id: connection._id, outlets: { $elemMatch: { vendor, resId } } },
      { $set: { "outlets.$.lastOrderAt": new Date() } }
    );
  }
  return results;
}

async function queueAction(aggOrderId, kind, { prepTime, by } = {}) {
  const doc = await AggregatorOrder.findById(aggOrderId);
  if (!doc) throw new ErrorHandler("Order not found", 404);
  const platform = PLATFORM[doc.vendor].label;

  if (TERMINAL_STATES.includes(doc.state)) throw new ErrorHandler(`${platform} already shows this order as ${doc.state}`, 409);
  if (kind === "reject") {
    if (doc.vendor !== "zomato") throw new ErrorHandler("Swiggy orders cannot be rejected from here. Use the Swiggy partner app.", 400);
    if (doc.stage !== "new") throw new ErrorHandler("Only a new order that is not in the kitchen can be rejected", 409);
  }
  if (kind === "accept" && !["NEW", "UNKNOWN"].includes(doc.state)) {
    throw new ErrorHandler(`${platform} already shows this order as ${doc.state}`, 409);
  }
  if (kind === "ready" && doc.stage !== "accepted") {
    throw new ErrorHandler("Only an order that is in the kitchen can be marked ready", 409);
  }

  const action = {
    kind,
    state: "queued",
    prepTime: kind === "accept" ? prepTime : null,
    requestedBy: by || "",
    requestedAt: new Date(),
    attempts: 0,
  };
  // The filter stops two people (or two tabs) queueing over an action that is still running.
  const updated = await AggregatorOrder.findOneAndUpdate(
    { _id: doc._id, "action.state": { $nin: IN_FLIGHT } },
    {
      $set: { action, attention: "" },
      $push: { timeline: { at: new Date(), by: by || "", text: `${kind} requested` } },
    },
    { new: true }
  );
  if (!updated) throw new ErrorHandler("Another action on this order is still waiting to be sent", 409);
  dynoLog("info", "action-queued", { vendor: doc.vendor, order: doc.externalId, action: kind });
  return updated;
}

async function expireActions(filter) {
  const docs = await AggregatorOrder.find({ ...filter, "action.state": { $in: IN_FLIGHT } });
  for (const doc of docs) {
    const { action } = doc;
    const tooOld = Date.now() - action.requestedAt > ACTION_TTL[action.kind];
    const silent = action.state === "sent" && Date.now() - action.sentAt > RESEND_AFTER;
    if (action.state === "queued" && tooOld) failAction(doc, "It could not be sent in time");
    else if (silent && (tooOld || action.attempts >= MAX_ATTEMPTS)) failAction(doc, "No reply was received");
    else continue;
    await doc.save();
  }
}

// What the POS did since the last look: queue "ready" for finished food, and flag an order cancelled
// in the POS, which Dyno has no way to cancel on the platform.
async function syncWithPos(connection, filter = {}) {
  const docs = await AggregatorOrder.find({
    ...filter,
    connection: connection._id,
    erpOrder: { $ne: null },
    stage: { $in: ["accepted", "ready"] },
  })
    .select("erpOrder stage state action vendor externalId attention")
    .lean();
  if (!docs.length) return;

  const orders = await Order.find({ _id: { $in: docs.map((d) => d.erpOrder) } }).select("status orderNo").lean();
  const byId = new Map(orders.map((o) => [String(o._id), o]));

  for (const doc of docs) {
    const order = byId.get(String(doc.erpOrder));
    if (!order) continue;
    if (order.status === "cancelled") {
      const warning = `Cancelled in the POS, but still live on ${PLATFORM[doc.vendor].label}. It cannot be cancelled from here: use the partner app.`;
      if (doc.attention !== warning) await AggregatorOrder.updateOne({ _id: doc._id }, { $set: { attention: warning } });
      continue;
    }
    const cooked = ["ready", "served", "completed"].includes(order.status);
    // Only after an accept that went through (or one made in the partner app, so there is no action
    // here). A failed or running accept, or an earlier "ready", leaves it to staff.
    const acceptDone = !doc.action?.kind || (doc.action.kind === "accept" && ["reported", "confirmed"].includes(doc.action.state));
    if (connection.autoReady && cooked && doc.stage === "accepted" && acceptDone) {
      if (!TERMINAL_STATES.includes(doc.state) && doc.state !== "READY") {
        await queueAction(doc._id, "ready", { by: "Kitchen (auto)" }).catch((err) => {
          dynoLog("warn", "auto-ready-skipped", { order: doc.externalId, reason: err.message });
        });
      }
    }
  }
}

// The actions Dyno should run now for one outlet.
async function actionsForPoll(connection, resId) {
  const scope = { connection: connection._id, resId };
  await expireActions(scope);
  await syncWithPos(connection, { resId });

  const due = {
    ...scope,
    $or: [{ "action.state": "queued" }, { "action.state": "sent", "action.sentAt": { $lt: new Date(Date.now() - RESEND_AFTER) } }],
  };
  // Fewest attempts first: Dyno stops its whole loop at the first action its service refuses, so a
  // stuck one must not sit in front of fresh ones.
  const candidates = await AggregatorOrder.find(due).sort({ "action.attempts": 1, "action.requestedAt": 1 }).limit(20);

  const actions = [];
  for (const candidate of candidates) {
    const doc = await AggregatorOrder.findOneAndUpdate(
      { _id: candidate._id, ...due },
      { $set: { "action.state": "sent", "action.sentAt": new Date() }, $inc: { "action.attempts": 1 } },
      { new: true }
    );
    if (!doc) continue;
    const entry = { orderId: doc.externalId, resId, status: POLL_CODE[doc.action.kind] };
    if (doc.action.kind === "accept") entry.prepTime = doc.action.prepTime || connection.defaultPrepTime;
    actions.push(entry);
    dynoLog("info", "action-sent", { vendor: doc.vendor, order: doc.externalId, action: doc.action.kind, attempt: doc.action.attempts });
  }
  return actions;
}

// Dyno's callback after running an action. Dyno sends 2/4/-2 whether or not the platform agreed,
// so a callback alone is "reported", never "confirmed".
async function recordActionResult(connection, externalId, statusCode, response) {
  const kind = CALLBACK_KIND[String(statusCode)];
  if (!kind) return false;
  const doc = await AggregatorOrder.findOne({ connection: connection._id, externalId, "action.kind": kind });
  if (!doc) {
    dynoLog("warn", "callback-unmatched", { order: externalId, code: statusCode });
    return false;
  }
  if (doc.action.state === "confirmed") return true;

  doc.action.response = response ?? null;
  const failure = explicitFailure(response);
  if (failure) {
    failAction(doc, failure);
  } else {
    doc.action.state = "reported";
    doc.action.error = "";
    doc.attention = "";
    if (kind === "reject" && doc.stage === "new") {
      doc.stage = "rejected";
      // A rejected order drops off Zomato's current list, so ask for history to confirm it and keep
      // a warning up until that happens.
      doc.attention = `The reject was sent, but ${PLATFORM[doc.vendor].label} has not confirmed it. Check the partner app.`;
      await AggregatorConnection.updateOne(
        { _id: connection._id, "outlets.resId": doc.resId },
        { $set: { "outlets.$.historyRequestedAt": new Date() } }
      );
    }
    if (kind === "ready" && doc.stage === "accepted") doc.stage = "ready";
    note(doc, `Dyno reported ${kind}; waiting for ${PLATFORM[doc.vendor].label} to confirm`);
    dynoLog("info", "action-reported", { vendor: doc.vendor, order: externalId, action: kind });
  }
  await doc.save();
  return true;
}

// Should this poll ask Dyno to send order history? It is the only way a Zomato cancellation or
// delivery shows up, because such an order drops out of Zomato's current-orders list.
async function historyForPoll(connection, resId) {
  const outlet = connection.outlets.find((o) => o.resId === resId);
  if (!outlet) return false;
  const now = Date.now();
  let requestedAt = outlet.historyRequestedAt;

  if (outlet.vendor === "zomato" && (!requestedAt || now - requestedAt > HISTORY_EVERY)) {
    const stale = await AggregatorOrder.exists({
      connection: connection._id,
      resId,
      stage: { $in: OPEN_STAGES },
      receivedAt: { $lt: new Date(now - HISTORY_ORDER_AGE), $gt: new Date(now - HISTORY_LOOKBACK) },
    });
    if (stale) requestedAt = new Date(now);
  }

  if (!requestedAt || (outlet.historyServedAt && requestedAt <= outlet.historyServedAt)) return false;
  await AggregatorConnection.updateOne(
    { _id: connection._id, "outlets._id": outlet._id },
    { $set: { "outlets.$.historyRequestedAt": requestedAt, "outlets.$.historyServedAt": new Date(now) } }
  );
  return true;
}

async function applyHistory(connection, resId, history) {
  const docs = await AggregatorOrder.find({
    connection: connection._id,
    resId,
    stage: { $in: [...OPEN_STAGES, "rejected"] },
    receivedAt: { $gt: new Date(Date.now() - HISTORY_LOOKBACK) },
  });
  let updated = 0;
  for (const doc of docs) {
    const raw = findInHistory(doc.vendor, history, doc.externalId);
    if (raw === null) continue;
    const state = normalizeState(raw);
    if (state === "UNKNOWN" || state === doc.state || !isStateAdvance(doc.state, state)) continue;
    note(doc, `Status ${doc.state} → ${state} (from order history)`);
    doc.state = state;
    doc.rawState = raw.slice(0, 200);
    await applyState(doc);
    await doc.save();
    updated += 1;
  }
  await AggregatorConnection.updateOne(
    { _id: connection._id, "outlets.resId": resId },
    { $set: { "outlets.$.historyReceivedAt": new Date() } }
  );
  dynoLog("info", "history-applied", { outlet: resId, updated });
  return updated;
}

module.exports = {
  IN_FLIGHT,
  ingestOrders,
  queueAction,
  expireActions,
  syncWithPos,
  actionsForPoll,
  recordActionResult,
  historyForPoll,
  applyHistory,
};
