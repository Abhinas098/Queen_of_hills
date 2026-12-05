// One-time backfill (2026-08-11) — run manually after deploying the Business Date feature:
//   node server/scripts/backfillBusinessDate.js
//
// Every HotelTransaction / HotelWalkInTransaction / PosTransaction / BanquetReservation created
// before this feature shipped has no businessDate (or billBusinessDate) value. Billing Register
// and Tally export now filter server-side on that field — without this backfill, old bills would
// silently vanish from any date-filtered report. This derives businessDate from each document's
// own paidAt (updatedAt for BanquetReservation, which has no paidAt) converted to its IST calendar
// date — the best available approximation for a bill that predates the real business-date concept.
// Safe to re-run: only touches documents where the field is still missing/blank.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

// $dateToString with a timezone (MongoDB 4.2+ aggregation-pipeline update) — computes each
// document's own IST calendar date directly in the update, no per-document JS loop needed.
function backfillPipeline(sourceField, targetField) {
  return [
    {
      $set: {
        [targetField]: {
          $dateToString: { date: `$${sourceField}`, format: "%Y-%m-%d", timezone: "Asia/Kolkata" },
        },
      },
    },
  ];
}

const MISSING = (field) => ({ $or: [{ [field]: { $exists: false } }, { [field]: "" }] });

async function backfillTenant(tenant) {
  const conn = await getTenantDB(tenant);

  const HotelTransaction = conn.model("HotelTransactions");
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");
  const PosTransaction = conn.model("PosTransactions");
  const BanquetReservation = conn.model("BanquetReservations");

  const results = {};

  // { updatePipeline: true } (2026-08-14) — required by Mongoose 9.x whenever the update argument
  // is an array (backfillPipeline() returns one) instead of a plain update object; without it,
  // updateMany throws "Cannot pass an array to query updates unless the `updatePipeline` option is
  // set." This script had never actually run successfully on any tenant since that Mongoose
  // version was adopted — confirmed live: Sinclairs alone still had 179 bills missing businessDate
  // as of 2026-08-14, despite this being "the one-time backfill" meant to have already fixed them.
  results.hotelTransactions = await HotelTransaction.updateMany(
    MISSING("businessDate"),
    backfillPipeline("paidAt", "businessDate"),
    { updatePipeline: true }
  );
  results.hotelWalkInTransactions = await HotelWalkInTransaction.updateMany(
    MISSING("businessDate"),
    backfillPipeline("paidAt", "businessDate"),
    { updatePipeline: true }
  );
  results.posTransactions = await PosTransaction.updateMany(
    MISSING("businessDate"),
    backfillPipeline("paidAt", "businessDate"),
    { updatePipeline: true }
  );
  // BanquetReservation has no paidAt — only reservations that were actually billed (billStatus
  // paid/settlement_pending) need a billBusinessDate; unbilled reservations correctly stay blank.
  results.banquetReservations = await BanquetReservation.updateMany(
    { billStatus: { $in: ["paid", "settlement_pending"] }, ...MISSING("billBusinessDate") },
    backfillPipeline("updatedAt", "billBusinessDate"),
    { updatePipeline: true }
  );

  return results;
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[BackfillBusinessDate] Found ${tenants.length} tenant(s).`);

  // Loud failure (2026-08-14) — this script ran silently broken for every tenant for 3 days
  // (Mongoose 9's updatePipeline requirement, see the comment above) because a per-tenant failure
  // was only ever logged inline and the script still exited 0 ("success") regardless. Nobody
  // reading a wall of console output caught it. Now: track every failure, print an unmissable
  // summary, and exit 1 if even one tenant failed — so "did this actually work" never again
  // depends on someone scrolling back through the log by hand.
  const failed = [];

  for (const tenant of tenants) {
    try {
      const results = await backfillTenant(tenant);
      console.log(`[BackfillBusinessDate] ${tenant.tenantId} (${tenant.dbName}):`, {
        hotelTransactions: results.hotelTransactions.modifiedCount,
        hotelWalkInTransactions: results.hotelWalkInTransactions.modifiedCount,
        posTransactions: results.posTransactions.modifiedCount,
        banquetReservations: results.banquetReservations.modifiedCount,
      });
    } catch (err) {
      console.error(`[BackfillBusinessDate] FAILED for ${tenant.tenantId}:`, err.message);
      failed.push({ tenantId: tenant.tenantId, message: err.message });
    }
  }

  await mongoose.disconnect();

  if (failed.length) {
    console.error(`\n[BackfillBusinessDate] ✖ DONE WITH ${failed.length}/${tenants.length} TENANT(S) FAILED:`);
    failed.forEach((f) => console.error(`  - ${f.tenantId}: ${f.message}`));
    console.error("This backfill did NOT fully succeed — re-run after fixing the error(s) above.");
    process.exit(1);
  }

  console.log(`[BackfillBusinessDate] ✔ Done — all ${tenants.length} tenant(s) succeeded.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[BackfillBusinessDate] Fatal error:", err);
  process.exit(1);
});
