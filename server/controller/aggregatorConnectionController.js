const mongoose = require("mongoose");
const AggregatorConnection = require("../models/AggregatorConnection");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { PLATFORM } = require("../integrations/dyno/dynoKitchen");
const { VENDORS } = require("../integrations/dyno/dynoPayload");
const { newSecret, hashSecret } = require("../integrations/dyno/dynoSecret");
const { publicBaseUrl, isDynoReachable } = require("../utils/publicUrl");

// One connection = one restaurant PC running Dyno APIs, pointing at this property's webhook. Managed from
// the Online Orders page (Connections). The webhook secret is shown once; only its hash is kept.

const ONLINE_WINDOW = 2 * 60 * 1000;
const send = (res, data, message = "OK", status = 200) => res.status(status).json({ success: true, status, message, data });

function health(connection) {
  const seen = connection.lastSeenAt ? new Date(connection.lastSeenAt).getTime() : 0;
  if (!connection.active) return "disabled";
  if (!seen) return "never";
  return Date.now() - seen < ONLINE_WINDOW ? "online" : "offline";
}

const presentConnection = (c) => ({
  id: String(c._id),
  name: c.name,
  active: c.active,
  autoReady: c.autoReady,
  defaultPrepTime: c.defaultPrepTime,
  secretHint: c.secretHint,
  health: health(c),
  lastSeenAt: c.lastSeenAt,
  lastError: c.lastError,
  lastErrorAt: c.lastErrorAt,
  outlets: c.outlets.map((o) => ({
    id: String(o._id),
    vendor: o.vendor,
    resId: o.resId,
    label: o.label,
    lastPollAt: o.lastPollAt,
    lastOrderAt: o.lastOrderAt,
    historyReceivedAt: o.historyReceivedAt,
  })),
});

// The path staff paste into Dyno. Shown once: only the secret's hash is kept.
const webhookPath = (req, secret) => `/api/v1/dyno/${encodeURIComponent(req.tenant.tenantId)}/${secret}`;

// The full link to paste into Dyno, on this server's public address (see utils/publicUrl.js). `webhookReady` is false
// when that address is one Dyno cannot use (http, localhost or an IP address), so the screen can say so.
function webhookInfo(req, secret) {
  const path = webhookPath(req, secret);
  const base = publicBaseUrl(req);
  return { webhookPath: path, webhookUrl: `${base}${path}`, webhookReady: isDynoReachable(base) };
}

async function findConnection(req) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw new ErrorHandler("Connection not found", 404);
  const connection = await AggregatorConnection.findById(req.params.id);
  if (!connection) throw new ErrorHandler("Connection not found", 404);
  return connection;
}

function readPrepTime(value) {
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) throw new ErrorHandler("Prep time must be a whole number from 5 to 120 minutes", 400);
  return minutes;
}

const listConnections = catchAsync(async (req, res) => {
  const connections = await AggregatorConnection.find().sort({ createdAt: 1 });
  send(res, connections.map(presentConnection));
});

const createConnection = catchAsync(async (req, res) => {
  // Dyno's webhook needs a public https address with a dotted host name. A single-tenant install has no
  // tenant id to put in the address, so the webhook is a multi-tenant feature.
  if (!req.tenant) throw new ErrorHandler("The Dyno webhook needs a company (multi-tenant) setup", 400);
  const name = String(req.body.name || "").trim().slice(0, 60);
  if (!name) throw new ErrorHandler("Give this connection a name", 400);
  const secret = newSecret();
  const connection = await AggregatorConnection.create({ name, secretHash: hashSecret(secret), secretHint: secret.slice(-4) });
  res.set("Cache-Control", "no-store");
  send(res, { connection: presentConnection(connection), ...webhookInfo(req, secret) }, "Connection created", 201);
});

const rotateSecret = catchAsync(async (req, res) => {
  const connection = await findConnection(req);
  const secret = newSecret();
  connection.secretHash = hashSecret(secret);
  connection.secretHint = secret.slice(-4);
  await connection.save();
  res.set("Cache-Control", "no-store");
  send(res, { connection: presentConnection(connection), ...webhookInfo(req, secret) }, "New link created");
});

async function readOutlets(connection, input) {
  if (!Array.isArray(input) || input.length > 50) throw new ErrorHandler("Outlets must be a list", 400);
  const seen = new Set();
  const others = await AggregatorConnection.find({ _id: { $ne: connection._id } }).select("name outlets").lean();

  return input.map((row) => {
    const vendor = String(row.vendor || "").toLowerCase();
    const resId = String(row.resId || "").trim();
    if (!VENDORS.includes(vendor)) throw new ErrorHandler("Each outlet needs Swiggy or Zomato", 400);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(resId)) throw new ErrorHandler("Each outlet needs its restaurant ID (letters and digits only)", 400);
    const key = `${vendor}:${resId}`;
    if (seen.has(key)) throw new ErrorHandler(`${PLATFORM[vendor].label} ID ${resId} is listed twice`, 400);
    seen.add(key);
    const clash = others.find((c) => c.outlets.some((o) => o.vendor === vendor && o.resId === resId));
    if (clash) throw new ErrorHandler(`${PLATFORM[vendor].label} ID ${resId} already belongs to "${clash.name}"`, 400);

    const existing = connection.outlets.find((o) => o.vendor === vendor && o.resId === resId);
    return { ...(existing ? existing.toObject() : { vendor, resId }), label: String(row.label || "").trim().slice(0, 60) };
  });
}

const updateConnection = catchAsync(async (req, res) => {
  const connection = await findConnection(req);
  const { name, active, autoReady, defaultPrepTime, outlets } = req.body;
  if (name !== undefined) {
    if (!String(name).trim()) throw new ErrorHandler("Give this connection a name", 400);
    connection.name = String(name).trim().slice(0, 60);
  }
  if (active !== undefined) connection.active = active === true;
  if (autoReady !== undefined) connection.autoReady = autoReady === true;
  if (defaultPrepTime !== undefined) connection.defaultPrepTime = readPrepTime(defaultPrepTime);
  if (outlets !== undefined) connection.outlets = await readOutlets(connection, outlets);
  await connection.save();
  send(res, presentConnection(connection), "Saved");
});

// Asks Dyno for the platforms' order history on its next poll, to catch cancellations it missed.
const reconcile = catchAsync(async (req, res) => {
  const connection = await findConnection(req);
  if (!connection.outlets.length) throw new ErrorHandler("Add this connection's restaurant IDs first", 400);
  for (const outlet of connection.outlets) outlet.historyRequestedAt = new Date();
  await connection.save();
  send(res, null, "Order history will be fetched on Dyno's next poll");
});

module.exports = { listConnections, createConnection, rotateSecret, updateConnection, reconcile };
