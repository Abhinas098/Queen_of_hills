const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getTenantModel } = require("../config/adminDb");
const { getCurrentBusinessDate, todayIST, lockBusinessDate, unlockBusinessDate, assertBusinessDateEditAllowed, isBusinessDateLocked, getLockedThrough } = require("../utils/businessDate");
const HotelTransaction       = require("../models/hotel/HotelTransaction");
const BanquetReservation     = require("../models/BanquetReservation");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// advancedBy is a Users ObjectId living in the TENANT's own database (adminDB's Tenant doc can't
// populate() across connections) — resolved manually here via req.tenantDB.
async function resolveAdvancedByUser(req, userId) {
  if (!userId || !req.tenantDB) return null;
  return req.tenantDB.model("Users").findById(userId).select("name email").lean();
}

// Everyone (front desk, restaurant, banquet) needs to read this for the navbar chip.
const getBusinessDate = catchAsync(async (req, res, next) => {
  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant context required", 400));

  const date = await getCurrentBusinessDate(tenantId);
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId }).select("businessDate").lean();
  const advancedByUser = await resolveAdvancedByUser(req, tenant?.businessDate?.advancedBy);

  res.status(200).json({
    success: true,
    status: 200,
    data: {
      date,
      advancedBy: advancedByUser,
      advancedAt: tenant?.businessDate?.advancedAt || null,
      // lockedThrough (2026-10-31, agent.md) — so Day End Report can show current lock status and
      // warn about the cascading-reopen consequence before Unlock is confirmed.
      lockedThrough: tenant?.businessDate?.lockedThrough || "",
    },
  });
});

// SUPER_ADMIN only (route-gated) — manually backdates the business date. Auto-rollover
// (server/utils/businessDate.js, 2026-08-22) already keeps it in sync with the real IST date once
// per real day with no action needed, so this endpoint exists purely for a single-day correction:
// the only value ever accepted is exactly yesterday (IST), and only if that date hasn't already
// been closed via Day End Report's lock (2026-10-30, agent.md — Sinclairs Bill Date drift fix —
// unrestricted backdating here let a bill's Bill Date land far from its real payment date). Any
// manual value set here only holds until the next real-day boundary — see businessDate.js's
// `asOfDate` mechanism.
const advanceBusinessDate = catchAsync(async (req, res, next) => {
  const date = String(req.body.date || "").trim();
  if (!DATE_RE.test(date)) {
    return next(new ErrorHandler("date must be in YYYY-MM-DD format", 400));
  }

  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant context required", 400));

  await assertBusinessDateEditAllowed(tenantId, req.user?.role, date);

  const advancedAt = new Date();
  const Tenant = getTenantModel();
  await Tenant.updateOne(
    { tenantId },
    { $set: {
      "businessDate.date": date,
      "businessDate.advancedBy": req.user?._id || null,
      "businessDate.advancedAt": advancedAt,
      "businessDate.asOfDate": todayIST(),
    } }
  );

  const advancedByUser = await resolveAdvancedByUser(req, req.user?._id);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Business date updated",
    data: { date, advancedBy: advancedByUser, advancedAt },
  });
});

// Day End pending-bill guard (2026-10-30, agent.md) — a date may only be locked once every bill
// RAISED for it across Hotel, Restaurant, Banquet, and Other Services has actually been settled.
// "Raised but not yet settled" is each module's own deferred-collection state (BTC/HO Advance) —
// not an open table/unbilled stay with no bill at all yet, which isn't "made" in the sense the
// user means and has no businessDate to check against.
//
// Room-posted (postToRoom) restaurant/Other-Services bills REMOVED from this guard (2026-10-31,
// agent.md, explicit user correction) — a bill posted to a room is already considered settled
// (the charge is confirmed and guaranteed collectible at the room's own checkout) even though the
// actual payment RECEIPT hasn't happened yet. It no longer blocks Day End from locking. Once
// locked, it still can't be Untagged (posController.retagTransactionRoom's own
// isBusinessDateLocked guard, unaffected by this change) — it just sits tagged, collectable at
// checkout, same as it always was; only the lock-blocking behavior changed.
async function findUnsettledModules(tenantId, date) {
  const [hotelPending, banquetPending] = await Promise.all([
    HotelTransaction.countDocuments({ businessDate: date, status: "settlement_pending" }),
    BanquetReservation.countDocuments({ businessDate: date, billStatus: "settlement_pending" }),
  ]);

  const modules = [];
  if (hotelPending)      modules.push(`Hotel Billing (${hotelPending})`);
  if (banquetPending)    modules.push(`Banquet Billing (${banquetPending})`);
  return modules;
}

// Day End Report's "Day End" button (2026-10-30, agent.md) — permanently closes the given date:
// once locked, no edit path (this chip or the per-bill Bill Date correction fields) may ever set
// businessDate to it again, even as the single allowed backdate. SUPER_ADMIN/MANAGER (route-gated,
// same tier as the rest of night-audit actions) — this only ever adds a lock, never removes one,
// so it carries none of the misdating risk advanceBusinessDate above has.
const lockDayEnd = catchAsync(async (req, res, next) => {
  const date = String(req.body.date || "").trim();
  if (!DATE_RE.test(date)) {
    return next(new ErrorHandler("date must be in YYYY-MM-DD format", 400));
  }
  if (date > todayIST()) {
    return next(new ErrorHandler("Cannot run Day End for a future date", 400));
  }

  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant context required", 400));

  if (await isBusinessDateLocked(tenantId, date)) {
    const through = await getLockedThrough(tenantId);
    return next(new ErrorHandler(`${date} is already closed — Day End has been locked through ${through}`, 400));
  }

  const unsettledModules = await findUnsettledModules(tenantId, date);
  if (unsettledModules.length) {
    return next(new ErrorHandler(
      `Cannot run Day End for ${date} — unsettled bills still pending in: ${unsettledModules.join(", ")}. Settle them first.`,
      400
    ));
  }

  await lockBusinessDate(tenantId, date, req.user?._id);

  res.status(200).json({ success: true, status: 200, message: `Day End locked for ${date}`, data: { date } });
});

// Unlock (2026-10-31, agent.md, explicit user request) — SUPER_ADMIN only (route-gated, tighter
// than lockDayEnd's SUPER_ADMIN+MANAGER tier — reopening a closed day is a riskier, rarer action
// than closing one). The cascading cutoff model means this also reopens every LATER date that was
// locked — there's no way to unlock `date` in isolation while a later date stays closed. The
// response's `reopenedThrough` tells the caller exactly what's newly open, so the UI can show the
// consequence before/after, not just silently reopen a wider range than asked.
const unlockDayEnd = catchAsync(async (req, res, next) => {
  const date = String(req.body.date || "").trim();
  if (!DATE_RE.test(date)) {
    return next(new ErrorHandler("date must be in YYYY-MM-DD format", 400));
  }

  const tenantId = req.tenant?.tenantId;
  if (!tenantId) return next(new ErrorHandler("Tenant context required", 400));

  const throughBefore = await getLockedThrough(tenantId);
  await unlockBusinessDate(tenantId, date, req.user?._id);

  res.status(200).json({
    success: true, status: 200,
    message: throughBefore && throughBefore > date
      ? `Day End unlocked from ${date} through ${throughBefore} — every date in that range is reopened, not just ${date}.`
      : `Day End unlocked for ${date}.`,
    data: { date, previouslyLockedThrough: throughBefore },
  });
});

module.exports = { getBusinessDate, advanceBusinessDate, lockDayEnd, unlockDayEnd };
