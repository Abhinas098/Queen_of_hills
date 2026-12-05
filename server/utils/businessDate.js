const { getTenantModel } = require("../config/adminDb");
const ErrorHandler = require("../middlewares/errorHandler");
const { ROLES, normalizeRole } = require("./roles");

// This app is India-only (GST/INR throughout, see istDateRange.js) — a business date is always
// today's IST calendar date, not the server host's local date or UTC date. toISOString().slice(0,10)
// would be wrong for the 00:00-05:29 IST window (still "yesterday" UTC).
function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

// One calendar day before the real IST today — the only value businessDate may ever be manually
// set/corrected to, anywhere in the app (2026-10-30, agent.md — Sinclairs Bill Date drift fix).
// Computed from the IST wall-clock date string, not a UTC Date subtraction, so it stays correct
// across the IST offset.
function yesterdayIST() {
  const [y, m, d] = todayIST().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

// The single Day End cutoff for a tenant — every date on or before this is closed, cascading
// backward automatically (2026-10-30, explicit user correction). Falls back to the max date in
// the legacy lockedDates audit array for any tenant that only has old-shape data (lazy self-heal,
// same convention as getCurrentBusinessDate's asOfDate handling above).
async function getLockedThrough(tenantId) {
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId }).select("businessDate").lean();
  if (tenant?.businessDate?.lockedThrough) return tenant.businessDate.lockedThrough;

  const legacy = tenant?.businessDate?.lockedDates || [];
  if (!legacy.length) return "";
  return legacy.reduce((max, l) => (l.date > max ? l.date : max), "");
}

async function isBusinessDateLocked(tenantId, date) {
  const through = await getLockedThrough(tenantId);
  return !!through && date <= through;
}

// Day End Report's "Day End" button calls this to close a date out permanently. Only ever moves
// the cutoff forward — rejects a date that's already covered by the current cutoff (whether it
// was this exact date or a later one already locked), since re-locking it is either a no-op or,
// worse, would look like a fresh action on an already-closed day.
async function lockBusinessDate(tenantId, date, userId) {
  const through = await getLockedThrough(tenantId);
  if (through && date <= through) {
    throw new ErrorHandler(`${date} is already closed — Day End has been locked through ${through}`, 400);
  }

  const Tenant = getTenantModel();
  await Tenant.updateOne(
    { tenantId },
    {
      $set: { "businessDate.lockedThrough": date },
      $push: { "businessDate.lockedDates": { date, lockedBy: userId || null, lockedAt: new Date() } },
    }
  );
}

// Unlock (2026-10-31, agent.md, explicit user request, SUPER_ADMIN-only) — reverses a Day End
// lock. The cascading single-cutoff model has no independently-toggleable per-date lock records,
// so unlocking `date` moves lockedThrough back to the day BEFORE it — which also reopens every
// LATER date that was locked (the model can't unlock a date in isolation while keeping later
// dates closed; the caller/UI must make this consequence explicit to the user before confirming).
async function unlockBusinessDate(tenantId, date, userId) {
  const through = await getLockedThrough(tenantId);
  if (!through || date > through) {
    throw new ErrorHandler(`${date} is not currently locked`, 400);
  }

  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const newThrough = dt.toISOString().slice(0, 10);

  const Tenant = getTenantModel();
  await Tenant.updateOne(
    { tenantId },
    {
      $set: { "businessDate.lockedThrough": newThrough },
      $push: { "businessDate.unlockedDates": { date, unlockedBy: userId || null, unlockedAt: new Date() } },
    }
  );
  return newThrough;
}

// Single gate shared by every businessDate edit path (the chip's PATCH, and the per-bill Bill
// Date correction fields in hotelBillingController.js x2 and posController.js) — Super Admin
// only, and the only value ever accepted is exactly yesterday (IST), rejected outright if that
// date has already been closed via Day End. Throws ErrorHandler, so callers just await it before
// applying the edit; a no-op (date unchanged) should skip calling this entirely, same as the
// existing businessDateChangeReason convention.
async function assertBusinessDateEditAllowed(tenantId, role, date) {
  if (normalizeRole(role) !== ROLES.SUPER_ADMIN) {
    throw new ErrorHandler("Only a Super Admin can change the Bill Date", 403);
  }
  const y = yesterdayIST();
  if (date !== y) {
    throw new ErrorHandler(`Bill Date can only be set to ${y} (yesterday)`, 400);
  }
  if (await isBusinessDateLocked(tenantId, date)) {
    throw new ErrorHandler(`${date} has already been closed via Day End and can no longer be edited`, 400);
  }
}

// Stored on the tenant's own Tenant document in adminDB (Tenant.businessDate.date), NOT as a
// dedicated per-tenant collection — a per-tenant "BusinessDate" singleton collection was the
// original design, but it hit "cannot create a new collection -- already using 500 collections of
// 500" on most real tenant databases (this deployment's shared-tier MongoDB cluster is at its
// collection-count cap). The Tenant doc already exists for every tenant, so reusing it costs zero
// new collections. Self-bootstraps on first call — no seed/migration step needed.
//
// Auto-rollover (2026-08-22, explicit user ask, replacing the original pure-manual design) — the
// business date now tracks the real IST date automatically, once per real calendar day, unless a
// Super Admin has explicitly overridden it for THAT SAME real day (businessDateController.js's
// advanceBusinessDate, which now also allows setting an earlier date, Super-Admin-only). The
// override always loses at the next real-day boundary: `asOfDate` records which real day the
// stored `date` was last confirmed/set on (by either path), so a value left over from a previous
// day — whatever it is, an old auto-tracked date OR an old manual override — is detected and
// snapped to today the next time anything reads it. This is intentionally lazy (checked on read,
// not a cron): the very next request after midnight self-heals it, and if nothing reads it
// overnight there was nothing depending on the stale value anyway.
async function getCurrentBusinessDate(tenantId) {
  if (!tenantId) throw new Error("getCurrentBusinessDate requires a tenantId");

  const Tenant = getTenantModel();
  const existing = await Tenant.findOne({ tenantId }).select("businessDate").lean();
  const today = todayIST();

  if (existing?.businessDate?.date && existing.businessDate.asOfDate === today) {
    return existing.businessDate.date;
  }

  // Either never set, or last confirmed on an earlier real day — auto-roll to today. Clears
  // advancedBy/advancedAt too: this value is now auto-tracked, not the result of a manual action,
  // so attributing it to whoever last manually touched it (possibly days ago) would be misleading.
  await Tenant.updateOne(
    { tenantId },
    { $set: { "businessDate.date": today, "businessDate.asOfDate": today, "businessDate.advancedBy": null, "businessDate.advancedAt": null } }
  );
  return today;
}

module.exports = {
  getCurrentBusinessDate,
  todayIST,
  yesterdayIST,
  getLockedThrough,
  isBusinessDateLocked,
  lockBusinessDate,
  unlockBusinessDate,
  assertBusinessDateEditAllowed,
};
