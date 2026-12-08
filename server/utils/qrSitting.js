// Which visit a table is on, and what each phone of that visit may see.
const crypto = require("crypto");
const QrSitting = require("../models/QrSitting");
const QrOrder = require("../models/QrOrder");
const QrServiceRequest = require("../models/QrServiceRequest");
const Order = require("../models/Order");
const ErrorHandler = require("../middlewares/errorHandler");

// A visit where nothing was ever ordered ends after this long without anyone looking.
const IDLE_MS = 30 * 60 * 1000;
// A phone still showing a visit that has ended may keep reading its bill (and review it) this long.
const AFTER_MS = 20 * 60 * 1000;
const PIN_TRIES = 6;
const PIN_WAIT_MS = 5 * 60 * 1000;

const ids = (list) => list.filter(Boolean).map(String);

/** The table orders of a visit: those seen on the table, and those its phones' requests became. */
async function ordersOf(sitting) {
  const requests = await QrOrder.find({ sitting: sitting._id }).select("order status").lean();
  return {
    orderIds: [...new Set([...ids(sitting.orderIds || []), ...ids(requests.map((r) => r.order))])],
    waiting: requests.some((r) => r.status === "new"),
  };
}

async function end(sitting) {
  const done = await QrSitting.updateOne({ _id: sitting._id, openKey: { $type: "string" } }, { $set: { endedAt: new Date() }, $unset: { openKey: 1 } });
  if (done.modifiedCount) {
    await QrServiceRequest.updateMany({ table: sitting.table, status: "new" }, { $set: { status: "expired", respondedAt: new Date() }, $unset: { openKey: 1 } });
  }
}

/** The visit now on at this table, starting one if the last is over. */
async function currentSitting(tableId, deviceKey) {
  const openKey = String(tableId);
  let sitting = await QrSitting.findOne({ openKey }).lean();
  const open = await Order.find({ table: tableId, status: { $nin: ["completed", "cancelled"] } }).select("_id splitFrom").lean();

  if (sitting) {
    const { orderIds, waiting } = await ordersOf(sitting);
    const known = new Set(orderIds);
    // A part of a split bill belongs to the visit of the order it came from.
    const carriesOn = open.some((o) => known.has(String(o._id)) || known.has(String(o.splitFrom)));
    const over = orderIds.length ? !carriesOn && !waiting : !open.length && !waiting && Date.now() - new Date(sitting.lastSeenAt).getTime() > IDLE_MS;
    if (over) {
      await end(sitting);
      sitting = null;
    }
  }
  if (!sitting) {
    try {
      sitting = (await QrSitting.create({ table: tableId, openKey })).toObject();
    } catch (error) {
      if (error.code !== 11000) throw error;
      sitting = await QrSitting.findOne({ openKey }).lean();
    }
  }
  return QrSitting.findByIdAndUpdate(
    sitting._id,
    { $set: { lastSeenAt: new Date() }, $addToSet: { orderIds: { $each: open.map((o) => o._id) }, ...(deviceKey && { members: deviceKey }) } },
    { new: true },
  ).lean();
}

/**
 * What a phone should be shown. A page left open from a visit that has just ended keeps that visit
 * (for its bill) until its owner starts again; a fresh scan always gets the visit now on.
 */
async function sittingFor(tableId, deviceKey, heldId) {
  const current = await currentSitting(tableId, deviceKey);
  if (!/^[0-9a-f]{24}$/i.test(String(heldId || "")) || String(current._id) === String(heldId)) return { sitting: current, ended: false };
  const held = await QrSitting.findOne({
    _id: heldId,
    table: tableId,
    members: deviceKey,
    endedAt: { $gte: new Date(Date.now() - AFTER_MS) },
  }).lean();
  // Nothing was ordered in the old one: there is nothing to keep showing.
  if (!held || !(await ordersOf(held)).orderIds.length) return { sitting: current, ended: false };
  return { sitting: held, ended: true };
}

// ── Host mode ────────────────────────────────────────────────────────────────

const hashOf = (sitting, pin) => crypto.createHash("sha256").update(`${sitting._id}:${pin}`).digest("hex");

function hostView(sitting, deviceKey) {
  const on = !!sitting.host?.pinHash;
  const mine = on && sitting.host.deviceKey === deviceKey;
  const role = !on ? "" : mine ? "host" : (sitting.unlocked || []).includes(deviceKey) ? "unlocked" : "guest";
  return { on, role, hidden: role === "host" || role === "guest" };
}

const pinOf = (value) => {
  const pin = String(value || "");
  if (!/^\d{4}$/.test(pin)) throw new ErrorHandler("The PIN is 4 digits", 400);
  return pin;
};

async function startHost(sitting, deviceKey, value) {
  const pin = pinOf(value);
  const done = await QrSitting.updateOne(
    { _id: sitting._id, "host.pinHash": { $exists: false } },
    { $set: { host: { deviceKey, pinHash: hashOf(sitting, pin) }, unlocked: [], pinFails: 0, pinLockedUntil: null } },
  );
  if (!done.modifiedCount) throw new ErrorHandler("Host mode is already on at this table", 409);
}

// The PIN on the host's own phone ends host mode for everyone; on another phone it opens that phone only.
async function unlockHost(sitting, deviceKey, value) {
  const pin = pinOf(value);
  if (!sitting.host?.pinHash) return;
  if (sitting.pinLockedUntil && new Date(sitting.pinLockedUntil).getTime() > Date.now()) {
    throw new ErrorHandler("Too many wrong tries. Please wait a few minutes.", 429);
  }
  if (hashOf(sitting, pin) !== sitting.host.pinHash) {
    const fails = (sitting.pinFails || 0) + 1;
    await QrSitting.updateOne({ _id: sitting._id }, { $set: fails >= PIN_TRIES ? { pinFails: 0, pinLockedUntil: new Date(Date.now() + PIN_WAIT_MS) } : { pinFails: fails } });
    throw new ErrorHandler("That PIN is not right", 403);
  }
  const change = sitting.host.deviceKey === deviceKey ? { $unset: { host: 1 }, $set: { unlocked: [], pinFails: 0 } } : { $addToSet: { unlocked: deviceKey }, $set: { pinFails: 0 } };
  await QrSitting.updateOne({ _id: sitting._id }, change);
}

module.exports = { currentSitting, sittingFor, ordersOf, hostView, startHost, unlockHost };
