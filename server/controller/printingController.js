// Print Agent screens: counters, which printer prints what, jobs and history (INTEGRATION.md part 1).
// The browser never talks to the agent; everything goes through here.
const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getPrintPairCodeModel } = require("../config/adminDb");
const PrintCounter = require("../models/PrintCounter");
const PrintJob = require("../models/PrintJob");
const PrintStation = require("../models/PrintStation");
const OnlineOrderSetting = require("../models/OnlineOrderSetting");
const AggregatorConnection = require("../models/AggregatorConnection");
const agent = require("../utils/printAgent");

const MAX_COUNTERS = 20;
const MAX_JOBS_PER_CALL = 30;

const counterView = (counter) => ({
  id: String(counter._id),
  name: counter.name,
  paired: Boolean(counter.tokenHash),
  pairedAt: counter.pairedAt,
  online: agent.isOnline(counter),
  lastSeenAt: counter.lastSeenAt,
  platform: counter.platform,
  device: counter.device,
  agentVersion: counter.agentVersion,
  printers: counter.printers || [],
  assignments: {
    receipt: counter.assignments?.receipt || "",
    kot: counter.assignments?.kot || "",
    bot: counter.assignments?.bot || "",
    stations: counter.assignments?.stations || {},
  },
});

const jobView = (job) => ({
  id: String(job._id),
  status: job.status,
  error: job.error || "",
  title: job.title,
  use: job.use,
  printerName: job.printer?.name || "",
  counterId: String(job.counter),
  createdByName: job.createdByName,
  createdAt: job.createdAt,
});

async function findCounter(id) {
  const counter = mongoose.Types.ObjectId.isValid(id) ? await PrintCounter.findOne({ _id: id, active: true }).lean() : null;
  if (!counter) throw new ErrorHandler("Print counter not found", 404);
  return counter;
}

async function makePairCode(tenantId, counterId) {
  const PairCode = getPrintPairCodeModel();
  // Only the newest code for a counter works.
  await PairCode.deleteMany({ tenantId, counterId: String(counterId) });
  const code = agent.newPairCode();
  const expiresAt = new Date(Date.now() + agent.PAIR_CODE_TTL_MS);
  await PairCode.create({ codeHash: agent.sha256(code), tenantId, counterId: String(counterId), expiresAt });
  return { code, expiresAt };
}

// "other" covers online orders that did not come through a restaurant ID (the test order, other sources).
const RULE_KEY = /^(other|(zomato|swiggy):[A-Za-z0-9_-]{1,40})$/;

const ruleView = (rule) => ({
  counter: rule?.counter || "",
  kot: rule?.kot || "",
  bill: rule?.bill || "",
  autoKot: rule?.autoKot === true,
  autoBill: rule?.autoBill === true,
  billCopies: rule?.billCopies === 2 ? 2 : 1,
});

// The restaurant IDs connected through Dyno, and what has been chosen for each.
async function onlinePrinting() {
  const [setting, connections] = await Promise.all([
    OnlineOrderSetting.findOne().select("printRules").lean(),
    AggregatorConnection.find({ active: true }).sort({ createdAt: 1 }).select("outlets").lean(),
  ]);
  const outlets = new Map();
  for (const connection of connections) {
    for (const outlet of connection.outlets || []) {
      const key = `${outlet.vendor}:${outlet.resId}`;
      if (!outlets.has(key)) outlets.set(key, { key, vendor: outlet.vendor, resId: outlet.resId, label: outlet.label || "" });
    }
  }
  const rules = {};
  for (const [key, rule] of Object.entries(setting?.printRules || {})) rules[key] = ruleView(rule);
  return { outlets: [...outlets.values()], rules };
}

const overview = catchAsync(async (req, res) => {
  const [counters, stations, online] = await Promise.all([
    PrintCounter.find({ active: true }).sort({ createdAt: 1 }).lean(),
    PrintStation.find({ active: true }).sort({ name: 1 }).select("name").lean(),
    req.tenant?.onlineOrdersEnabled ? onlinePrinting() : null,
  ]);
  res.json({
    success: true,
    data: {
      counters: counters.map(counterView),
      stations: stations.map((s) => ({ id: String(s._id), name: s.name })),
      ...(online ? { online } : {}),
    },
  });
});

const saveOnlineRule = catchAsync(async (req, res, next) => {
  if (!req.tenant?.onlineOrdersEnabled) return next(new ErrorHandler("Online Orders is not switched on", 403));
  const key = String(req.body?.key || "");
  if (!RULE_KEY.test(key)) return next(new ErrorHandler("Unknown restaurant ID", 400));
  const counters = await PrintCounter.find({ active: true }).select("printers").lean();
  const counterId = String(req.body.counter || "");
  const chosenCounter = counterId ? counters.find((c) => String(c._id) === counterId) : null;
  if (counterId && !chosenCounter) return next(new ErrorHandler("That counter is not set up any more. Refresh and choose again.", 400));
  const printerIds = new Set((chosenCounter ? [chosenCounter] : counters).flatMap((c) => (c.printers || []).map((p) => p.printerId)));
  const printer = (value) => {
    const chosen = String(value || "");
    if (!chosen || chosen === "off" || printerIds.has(chosen)) return chosen;
    throw new ErrorHandler("That printer is not on this counter any more. Refresh and choose again.", 400);
  };
  const rule = ruleView({
    counter: counterId,
    kot: printer(req.body.kot),
    bill: printer(req.body.bill),
    autoKot: req.body.autoKot === true,
    autoBill: req.body.autoBill === true,
    billCopies: Number(req.body.billCopies),
  });
  await OnlineOrderSetting.findOneAndUpdate({}, { $set: { [`printRules.${key}`]: rule } }, { upsert: true });
  return res.json({ success: true, data: rule });
});

const createCounter = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim().slice(0, 60);
  if (!name) return next(new ErrorHandler("Enter a name for the counter", 400));
  if ((await PrintCounter.countDocuments({ active: true })) >= MAX_COUNTERS) {
    return next(new ErrorHandler(`At most ${MAX_COUNTERS} counters`, 400));
  }
  const counter = await PrintCounter.create({ name });
  const pairing = await makePairCode(req.tenant.tenantId, counter._id);
  return res.status(201).json({ success: true, data: { counter: counterView(counter.toObject()), ...pairing } });
});

const newPairing = catchAsync(async (req, res) => {
  const counter = await findCounter(req.params.id);
  res.status(201).json({ success: true, data: { counter: counterView(counter), ...(await makePairCode(req.tenant.tenantId, counter._id)) } });
});

const saveAssignments = catchAsync(async (req, res, next) => {
  const counter = await findCounter(req.params.id);
  const ids = new Set((counter.printers || []).map((p) => p.printerId));
  const read = (value, allowOff) => {
    const chosen = String(value || "");
    if (!chosen || ids.has(chosen) || (allowOff && chosen === "off")) return chosen;
    throw new ErrorHandler("That printer is not on this counter any more. Refresh and choose again.", 400);
  };
  const stations = {};
  const asked = req.body.stations && typeof req.body.stations === "object" ? req.body.stations : {};
  for (const [stationId, value] of Object.entries(asked).slice(0, 100)) {
    if (!mongoose.Types.ObjectId.isValid(stationId)) return next(new ErrorHandler("Unknown print station", 400));
    const chosen = read(value, true);
    if (chosen) stations[stationId] = chosen;
  }
  const assignments = { receipt: read(req.body.receipt, false), kot: read(req.body.kot, true), bot: read(req.body.bot, true), stations };
  const saved = await PrintCounter.findByIdAndUpdate(counter._id, { $set: { assignments }, $inc: { rev: 1 } }, { new: true }).lean();
  agent.wake(req.tenant.tenantId, counter._id);
  return res.json({ success: true, data: counterView(saved) });
});

const removeCounter = catchAsync(async (req, res) => {
  const counter = await findCounter(req.params.id);
  await PrintCounter.updateOne({ _id: counter._id }, { $set: { active: false, tokenHash: "" }, $inc: { rev: 1 } });
  await getPrintPairCodeModel().deleteMany({ tenantId: req.tenant.tenantId, counterId: String(counter._id) });
  await PrintJob.updateMany(
    { counter: counter._id, status: "queued" },
    { $set: { status: "expired", error: "The counter was removed", finishedAt: new Date() } }
  );
  agent.wake(req.tenant.tenantId, counter._id);
  res.json({ success: true });
});

const author = (req) => ({ createdBy: req.user?._id || null, createdByName: String(req.user?.name || "").slice(0, 80) });

function printerOf(counter, printerId) {
  const printer = (counter.printers || []).find((p) => p.printerId === printerId);
  if (!printer) throw new ErrorHandler("That printer is not on this counter any more. Check Print Stations.", 400);
  return printer;
}

const requestIdOf = (value) => (typeof value === "string" && /^[A-Za-z0-9-]{8,64}$/.test(value) ? value : undefined);

// Sent again with the same requestId: the job already there is the answer, unless it certainly never
// printed (failed, expired), and then it is queued afresh. A job left "unknown" is not queued by itself.
async function queueJob(doc) {
  if (!doc.requestId) return (await PrintJob.create(doc)).toObject();
  const same = { counter: doc.counter, requestId: doc.requestId };
  await agent.settleStaleJobs(same);
  const old = await PrintJob.findOne(same).lean();
  if (old) {
    if (!["failed", "expired"].includes(old.status)) return old;
    await PrintJob.updateOne({ _id: old._id }, { $unset: { requestId: 1 } });
  }
  try {
    return (await PrintJob.create(doc)).toObject();
  } catch (err) {
    // Two sends at the same moment: the unique index let one through.
    if (err.code === 11000) return PrintJob.findOne(same).lean();
    throw err;
  }
}

// One call for all the tickets of one print (kitchen, bar, ...), so each is its own job.
const createJobs = catchAsync(async (req, res, next) => {
  const counter = await findCounter(req.body.counterId);
  if (!counter.tokenHash) return next(new ErrorHandler("This counter is not connected", 409));
  const list = Array.isArray(req.body.jobs) ? req.body.jobs : [];
  if (!list.length || list.length > MAX_JOBS_PER_CALL) return next(new ErrorHandler("Nothing to print", 400));
  // Everything is checked before anything is queued, so a mistake never prints half a set.
  const docs = list.map((job) => ({
    counter: counter._id,
    printer: printerOf(counter, String(job?.printerId || "")),
    use: ["receipt", "kot", "slip"].includes(job?.use) ? job.use : "receipt",
    title: String(job?.title || "").slice(0, 160),
    blocks: agent.cleanBlocks(job?.blocks),
    requestId: requestIdOf(job?.requestId),
    ...author(req),
  }));
  const jobs = [];
  for (const doc of docs) jobs.push(await queueJob(doc));
  agent.wake(req.tenant.tenantId, counter._id);
  return res.status(201).json({ success: true, data: jobs.map(jobView) });
});

const testPrint = catchAsync(async (req, res) => {
  const counter = await findCounter(req.params.id);
  const printer = printerOf(counter, String(req.body.printerId || ""));
  const job = await PrintJob.create({
    counter: counter._id,
    printer,
    use: "test",
    title: `Test print · ${printer.name || printer.printerId}`,
    blocks: agent.cleanBlocks([
      { type: "text", text: "TEST PRINT", align: "center", size: 34, weight: 800 },
      { type: "rule" },
      { type: "row", left: "Counter", right: counter.name },
      { type: "row", left: "Printer", right: String(printer.name || "") },
      { type: "text", text: "Amount ₹1,234.00", size: 24 },
      { type: "rule", strong: true },
      { type: "text", text: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), align: "center", size: 20 },
    ]),
    ...author(req),
  });
  agent.wake(req.tenant.tenantId, counter._id);
  res.status(201).json({ success: true, data: jobView(job.toObject()) });
});

const jobStatus = catchAsync(async (req, res) => {
  const ids = String(req.query.ids || "").split(",").filter((id) => mongoose.Types.ObjectId.isValid(id)).slice(0, MAX_JOBS_PER_CALL);
  if (!ids.length) return res.json({ success: true, data: [] });
  await agent.settleStaleJobs({ _id: { $in: ids } });
  const jobs = await PrintJob.find({ _id: { $in: ids } }).select("-blocks").lean();
  return res.json({ success: true, data: jobs.map(jobView) });
});

// A person asked for it again. If the first one may have reached paper, the copy says so.
const retryJob = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorHandler("Print job not found", 404));
  await agent.settleStaleJobs({ _id: req.params.id });
  const old = await PrintJob.findById(req.params.id).lean();
  if (!old) return next(new ErrorHandler("Print job not found", 404));
  if (old.status === "queued" || old.status === "claimed") return next(new ErrorHandler("This one is still printing", 409));
  const counter = await findCounter(old.counter);
  const mayHavePrinted = old.status === "unknown" || old.status === "sent";
  const job = await PrintJob.create({
    counter: counter._id,
    // The printer as it is set up now, so a corrected address is used.
    printer: printerOf(counter, old.printer?.printerId),
    use: old.use,
    title: old.title,
    blocks: mayHavePrinted ? [{ type: "text", text: "*** REPRINT ***", align: "center", size: 30, weight: 800 }, ...old.blocks] : old.blocks,
    ...author(req),
  });
  agent.wake(req.tenant.tenantId, counter._id);
  return res.status(201).json({ success: true, data: jobView(job.toObject()) });
});

const history = catchAsync(async (req, res) => {
  await agent.settleStaleJobs();
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const jobs = await PrintJob.find({}).sort({ createdAt: -1 }).limit(limit).select("-blocks").lean();
  res.json({ success: true, data: jobs.map(jobView) });
});

module.exports = {
  overview,
  createCounter,
  newPairing,
  saveAssignments,
  removeCounter,
  createJobs,
  saveOnlineRule,
  testPrint,
  jobStatus,
  retryJob,
  history,
};
