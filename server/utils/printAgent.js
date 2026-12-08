// Rules shared by the Print Agent calls (controller/printAgentController.js) and the staff screens
// (controller/printingController.js). The contract is INTEGRATION.md.
const crypto = require("crypto");
const PrintJob = require("../models/PrintJob");
const ErrorHandler = require("../middlewares/errorHandler");

const PAIR_CODE_TTL_MS = 10 * 60 * 1000;
const ONLINE_MS = 60 * 1000;
const PICKUP_MS = 2 * 60 * 1000; // not taken by then: expired
const RESULT_MS = 60 * 1000; // taken, no answer by then: unknown
const HOLD_MS = 25 * 1000; // how long GET /next is held open

const MAX_PRINTERS = 30;
const MAX_PRINTER_JSON = 4000;
const MAX_BLOCKS = 800;
const MAX_TEXT = 4000;
const MAX_URL = 200000; // a logo may arrive as a data: URL
const BLOCK_TYPES = ["text", "row", "rule", "logo", "qr", "barcode", "space"];
const ALIGNS = ["left", "center", "right"];

const sha256 = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

// No 0/O or 1/I, so a code can be read out and typed.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newPairCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
const cleanPairCode = (value) => String(value || "").trim().toUpperCase();

// The agent sends only its token, so the token names its company.
const newToken = (tenantId) => `${Buffer.from(String(tenantId)).toString("base64url")}.${crypto.randomBytes(32).toString("base64url")}`;
function tenantIdOfToken(token) {
  const [head, secret] = String(token || "").split(".");
  if (!head || !/^[A-Za-z0-9_-]{40,}$/.test(secret || "") || head.length > 140) return "";
  return Buffer.from(head, "base64url").toString("utf8");
}

// Keys MongoDB refuses or reads as operators are the only thing left out of a printer.
const safeKeys = (key, value) => (key.startsWith("$") || key.includes(".") || key === "__proto__" ? undefined : value);

// A printer that arrived without an id keeps the one we gave the same printer before.
const sameSetup = (a, b) => ["name", "connection", "target"].every((key) => String(a?.[key] ?? "") === String(b?.[key] ?? ""));

// Stored as it comes: the agent replaces its own list with ours (INTEGRATION.md part 3), so a printer
// or a field dropped here disappears on the counter. A list that cannot be stored whole is refused
// instead, which leaves the counter's own list alone.
// The guide says the agent makes printerId, but a printer can arrive without one. We then give it one,
// and the agent takes it over from the next `config`.
function cleanPrinters(list, previous = []) {
  if (!Array.isArray(list)) throw new ErrorHandler("printers must be a list", 400);
  if (list.length > MAX_PRINTERS) throw new ErrorHandler(`At most ${MAX_PRINTERS} printers`, 400);
  const seen = new Set();
  const out = [];
  const sentIds = new Set(list.map((entry) => String(entry?.printerId || entry?.id || "")).filter(Boolean));
  for (const entry of list) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || !["name", "connection", "target"].some((key) => entry[key])) {
      throw new ErrorHandler("A printer was sent without a name, connection or target", 400);
    }
    let printerId = String(entry.printerId || entry.id || "");
    if (!printerId) {
      const known = previous.find((p) => sameSetup(p, entry) && !sentIds.has(p.printerId) && !seen.has(p.printerId));
      printerId = known?.printerId || crypto.randomUUID();
    }
    // "off" means "Do not print" in the assignments.
    if (printerId === "off" || printerId.length > 200) throw new ErrorHandler("A printer has an unusable printerId", 400);
    if (seen.has(printerId)) continue;
    const json = JSON.stringify(entry);
    if (json.length > MAX_PRINTER_JSON) throw new ErrorHandler("A printer's settings are too large", 400);
    seen.add(printerId);
    out.push({ ...JSON.parse(json, safeKeys), printerId });
  }
  return out;
}

// Drops uses that point at a printer the agent no longer has. With exactly one printer and nothing
// chosen yet, it takes the bill and the kitchen tickets, so a one-printer shop needs no setup.
function reconcileAssignments(assignments, printers) {
  const ids = new Set(printers.map((p) => p.printerId));
  const keep = (value) => (value === "off" || ids.has(value) ? value : "");
  const stations = {};
  for (const [stationId, value] of Object.entries(assignments?.stations || {})) {
    if (keep(value)) stations[stationId] = value;
  }
  const next = { receipt: keep(assignments?.receipt || ""), kot: keep(assignments?.kot || ""), bot: keep(assignments?.bot || ""), stations };
  if (printers.length === 1 && !next.receipt && !next.kot && !Object.keys(stations).length) {
    next.receipt = printers[0].printerId;
    next.kot = printers[0].printerId;
  }
  return next;
}

// Only the block types the agent draws, with bounded sizes.
function cleanBlocks(list) {
  if (!Array.isArray(list) || !list.length) throw new ErrorHandler("Nothing to print", 400);
  if (list.length > MAX_BLOCKS) throw new ErrorHandler("This document is too long to print", 400);
  return list.map((block) => {
    if (!block || !BLOCK_TYPES.includes(block.type)) throw new ErrorHandler("Unknown print block", 400);
    const out = { type: block.type };
    for (const key of ["text", "left", "right", "data", "fallback"]) {
      if (typeof block[key] === "string") out[key] = block[key].slice(0, MAX_TEXT);
    }
    if (typeof block.url === "string") {
      if (block.url.length > MAX_URL) throw new ErrorHandler("The logo is too large to print", 400);
      out.url = block.url;
    }
    if (ALIGNS.includes(block.align)) out.align = block.align;
    for (const key of ["size", "weight", "height"]) {
      const number = Number(block[key]);
      if (Number.isFinite(number) && number > 0) out[key] = Math.min(number, 1000);
    }
    if (block.strong === true) out.strong = true;
    return out;
  });
}

const isOnline = (counter, now = Date.now()) => Boolean(counter.tokenHash && counter.lastSeenAt && now - new Date(counter.lastSeenAt).getTime() < ONLINE_MS);

// Jobs move to expired / unknown when they are next looked at; nothing is ever reprinted by itself.
async function settleStaleJobs(filter = {}) {
  const now = Date.now();
  await PrintJob.updateMany(
    { ...filter, status: "queued", createdAt: { $lt: new Date(now - PICKUP_MS) } },
    { $set: { status: "expired", error: "The counter did not pick it up", finishedAt: new Date(now) } }
  );
  await PrintJob.updateMany(
    { ...filter, status: "claimed", claimedAt: { $lt: new Date(now - RESULT_MS) } },
    { $set: { status: "unknown", error: "Not sure if it printed. Check the printer", finishedAt: new Date(now) } }
  );
}

// Takes the oldest waiting job. Atomic, so two requests can never both get it.
const claimJob = (counterId) =>
  PrintJob.findOneAndUpdate(
    { counter: counterId, status: "queued", createdAt: { $gte: new Date(Date.now() - PICKUP_MS) } },
    { $set: { status: "claimed", claimedAt: new Date() } },
    { sort: { createdAt: 1, _id: 1 }, new: true }
  ).lean();

// A device's GET /next must not answer with the list from before a save it is still making: the agent
// would replace its new list with the old one. PUT /printers registers itself here as it arrives.
const saving = new Map(); // authorization header -> Set of promises
const deviceKey = (req) => sha256(req.headers.authorization || "");

function trackSave(req, res, next) {
  const key = deviceKey(req);
  const done = new Promise((resolve) => res.once("close", resolve));
  if (!saving.has(key)) saving.set(key, new Set());
  saving.get(key).add(done);
  done.then(() => {
    saving.get(key)?.delete(done);
    if (!saving.get(key)?.size) saving.delete(key);
  });
  next();
}

const savesDone = (req) => Promise.all(saving.get(deviceKey(req)) || []);

// Held GET /next requests, woken when a job or a settings change appears. In memory: the server runs as
// one process (ecosystem.config.js). With more, a waiting agent would see a job at its next call.
const waiters = new Map();
const waitKey = (tenantId, counterId) => `${tenantId}:${counterId}`;

function wake(tenantId, counterId) {
  for (const go of [...(waiters.get(waitKey(tenantId, counterId)) || [])]) go();
}

// Subscribe first, then check for work, then await: a job made in between is not missed.
function subscribe(tenantId, counterId) {
  const key = waitKey(tenantId, counterId);
  let done;
  const woken = new Promise((resolve) => {
    done = resolve;
  });
  if (!waiters.has(key)) waiters.set(key, new Set());
  waiters.get(key).add(done);
  let timer = null;
  const cancel = () => {
    clearTimeout(timer);
    const set = waiters.get(key);
    set?.delete(done);
    if (set && !set.size) waiters.delete(key);
  };
  const wait = (res, ms = HOLD_MS) => {
    timer = setTimeout(done, ms);
    res.once("close", done);
    return woken.then(() => res.removeListener("close", done));
  };
  return { wait, cancel, done };
}

module.exports = {
  PAIR_CODE_TTL_MS,
  PICKUP_MS,
  RESULT_MS,
  sha256,
  newPairCode,
  cleanPairCode,
  newToken,
  tenantIdOfToken,
  cleanPrinters,
  reconcileAssignments,
  cleanBlocks,
  isOnline,
  settleStaleJobs,
  claimJob,
  trackSave,
  savesDone,
  wake,
  subscribe,
};
