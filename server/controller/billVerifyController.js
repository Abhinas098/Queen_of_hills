const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { billLabel, buildPlan, describe, executePlan } = require("../utils/billVerify");
const QrReview = require("../models/QrReview");
const EinvoiceRecord = require("../models/EinvoiceRecord");

const NOT_FOUND = () => new ErrorHandler("Bill not found", 404);

// What Verify would delete, and why it may not.
const verifyPreview = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(NOT_FOUND());
  const plan = await buildPlan(req.params.id);
  if (!plan) return next(NOT_FOUND());
  res.status(200).json({ success: true, status: 200, data: describe(plan) });
});

// Verify = permanent deletion. Body: { confirmBillNo }, typed by the admin.
const verifyBill = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(NOT_FOUND());
  const typed = String(req.body.confirmBillNo || "").trim().toUpperCase();
  if (!typed) return next(new ErrorHandler("Type the bill number to confirm", 400));

  // Made outside the transaction: a collection cannot always be created inside one.
  await QrReview.createCollection().catch(() => {});
  await EinvoiceRecord.createCollection().catch(() => {});

  const outcome = await withTenantTransaction(req, async (session) => {
    // Read again inside the transaction, so nothing decided earlier is trusted.
    const plan = await buildPlan(req.params.id, session);
    if (!plan) return { error: NOT_FOUND() };
    if (typed !== billLabel(plan.tx).toUpperCase()) return { error: new ErrorHandler("The bill number does not match", 400) };
    if (plan.blockers.length) return { error: new ErrorHandler(plan.blockers.join(" "), 409) };
    return { summary: await executePlan(plan, req, session) };
  });

  if (outcome.error) return next(outcome.error);
  res.status(200).json({ success: true, status: 200, message: `Bill ${outcome.summary.billNo} verified`, data: outcome.summary });
});

module.exports = { verifyPreview, verifyBill };
