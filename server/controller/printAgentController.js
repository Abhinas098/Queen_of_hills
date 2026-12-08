// The four calls the Print Agent makes (INTEGRATION.md part 3).
const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { resolveTenantByIdentifier } = require("../middlewares/tenantResolver");
const { getPrintPairCodeModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { runWithTenantDB } = require("../utils/tenantContext");
const PrintCounter = require("../models/PrintCounter");
const PrintJob = require("../models/PrintJob");
const agent = require("../utils/printAgent");

const configOf = (counter, tenant) => ({
  counter: counter.name,
  store: tenant.name || "",
  printers: counter.printers || [],
  rev: counter.rev,
});

// One line per event (not per poll), so "the printer did not stay" can be read off the server log.
const log = (counter, message) => console.log(`[print-agent] ${counter.name}: ${message}`);
const describe = (printers) => printers.map((p) => `${p.name || "?"} (${p.connection || "?"} ${p.target || "?"})`).join(", ") || "none";

const pair = catchAsync(async (req, res, next) => {
  const code = agent.cleanPairCode(req.body?.code);
  const wrong = () => next(new ErrorHandler("This connection code is wrong or has expired. Make a new one.", 400));
  if (!/^[A-Z0-9]{8}$/.test(code)) return wrong();

  // Deleted as it is read: a code works once.
  const record = await getPrintPairCodeModel().findOneAndDelete({ codeHash: agent.sha256(code), expiresAt: { $gt: new Date() } }).lean();
  if (!record) return wrong();

  const tenant = await resolveTenantByIdentifier(record.tenantId);
  if (!tenant?.active || tenant.printAgentEnabled !== true) return wrong();

  const db = await getTenantDB(tenant);
  return runWithTenantDB(db, async () => {
    try {
      const token = agent.newToken(record.tenantId);
      // A counter is one device. A new token replaces any earlier one, and the printers and what they
      // print go with it: they belonged to the old machine.
      const counter = await PrintCounter.findOneAndUpdate(
        { _id: record.counterId, active: true },
        {
          $set: {
            tokenHash: agent.sha256(token),
            pairedAt: new Date(),
            platform: String(req.body.platform || "").slice(0, 20),
            device: String(req.body.device || "").slice(0, 80),
            agentVersion: String(req.body.version || "").slice(0, 20),
            lastSeenAt: new Date(),
            printers: [],
            assignments: { receipt: "", kot: "", bot: "", stations: {} },
          },
          $inc: { rev: 1 },
        },
        { new: true }
      ).lean();
      if (!counter) return wrong();
      await PrintJob.updateMany(
        { counter: counter._id, status: "queued" },
        { $set: { status: "expired", error: "The counter was connected to a new device", finishedAt: new Date() } }
      );
      log(counter, `connected (${counter.platform} ${counter.device} ${counter.agentVersion})`);
      agent.wake(record.tenantId, counter._id);
      return res.status(201).json({ token, ...configOf(counter, tenant) });
    } catch (err) {
      return next(err);
    }
  });
});

// Held open until there is a job or a settings change, at most 25 seconds.
const nextWork = catchAsync(async (req, res) => {
  const tenantId = req.tenant.tenantId;
  const counterId = req.printCounter._id;
  const rev = Number(req.query.rev);

  // Read after any save this device is making, and never from before we started listening.
  const current = async () => {
    await agent.savesDone(req);
    return PrintCounter.findOne({ _id: counterId, active: true, tokenHash: req.printCounter.tokenHash }).lean();
  };
  const gone = () => res.status(401).json({ message: "This device is not connected" });
  const answer = async (counter) => {
    if (rev !== counter.rev) {
      log(counter, `sent settings rev ${counter.rev} with ${(counter.printers || []).length} printer(s); the agent had rev ${req.query.rev}`);
      return { config: configOf(counter, req.tenant) };
    }
    // Never take a job for a request nobody is listening to any more.
    if (res.destroyed) return null;
    const job = await agent.claimJob(counterId);
    return job ? { job: { id: String(job._id), printer: job.printer, blocks: job.blocks } } : null;
  };

  const waiter = agent.subscribe(tenantId, counterId);
  try {
    await agent.settleStaleJobs({ counter: counterId });
    const first = await current();
    if (!first) return gone();
    const now = await answer(first);
    if (now) return res.json(now);

    await waiter.wait(res);
    if (res.destroyed) return undefined;

    const counter = await current();
    if (!counter) return gone();
    return res.json((await answer(counter)) || {});
  } finally {
    waiter.cancel();
  }
});

const savePrinters = catchAsync(async (req, res) => {
  const counter = req.printCounter;
  let printers;
  // What the agent really sent, for the log.
  const sent = () => String(JSON.stringify(req.body) || "").slice(0, 800);
  try {
    printers = agent.cleanPrinters(req.body?.printers, counter.printers || []);
  } catch (err) {
    log(counter, `printers NOT saved: ${err.message}. Received: ${sent()}`);
    throw err;
  }
  if (req.body.printers.some((p) => !p.printerId)) log(counter, `a printer came without printerId, so one was given. Received: ${sent()}`);
  const saved = await PrintCounter.updateOne(
    { _id: counter._id, tokenHash: counter.tokenHash },
    { $set: { printers, assignments: agent.reconcileAssignments(counter.assignments, printers) }, $inc: { rev: 1 } }
  );
  // Replaced by another device since the token was checked: this one is no longer connected.
  if (!saved.matchedCount) return res.status(401).json({ message: "This device is not connected" });
  log(counter, `saved ${printers.length} printer(s): ${describe(printers)}`);
  agent.wake(req.tenant.tenantId, counter._id);
  return res.json({ ok: true });
});

// The agent repeats a result until it gets 200, so an unknown or closed job is also 200.
const jobResult = catchAsync(async (req, res, next) => {
  const status = req.body?.status;
  if (status !== "sent" && status !== "failed") return next(new ErrorHandler('status must be "sent" or "failed"', 400));
  if (mongoose.Types.ObjectId.isValid(req.params.id)) {
    await PrintJob.updateOne(
      { _id: req.params.id, counter: req.printCounter._id, status: { $in: ["claimed", "unknown"] } },
      { $set: { status, error: status === "failed" ? String(req.body.error || "The printer did not take it").slice(0, 300) : "", finishedAt: new Date() } }
    );
  }
  return res.json({ ok: true });
});

module.exports = { pair, nextWork, savePrinters, jobResult };
