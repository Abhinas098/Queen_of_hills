// One-time backfill (2026-08-18) — run manually after deploying the totalPaid fix:
//   node server/scripts/backfillOtherServicesTotalPaid.js
//
// Found while testing the new Tally hotel sync endpoints against live data: settleHotelBill/
// mergeBills/settleHotelTransaction's bundled-checkout sweep for room-tied Other Services bills
// (HotelWalkInTransaction) set settled:true/settledMethod/settledAt but never updated totalPaid
// from its creation-time 0 — unlike the single-bill settleOtherServiceBill endpoint, which
// correctly sets `tx.totalPaid = tx.totalAmount`. A bill collected this way showed settled:true
// forever with totalPaid stuck at 0 — invisible to any report/API reading totalPaid (Billing
// Register, the new Tally hotel/other-services endpoint, etc.), even though it was genuinely paid.
// The going-forward fix (hotelBillingController.js, all 3 sweep sites) is separate from this
// backfill — this only repairs records that were ALREADY marked settled before that fix shipped
// (the sweep's own `settled: false` filter means it will never re-touch these).
//
// Bug signature, unambiguous: settled: true, totalPaid: 0, totalAmount > 0. A bill that's
// genuinely unpaid never has settled:true; a bill correctly settled always has totalPaid ===
// totalAmount by this point (no partial payments/discounts applied after settlement in this flow).
// Safe to re-run: only touches documents still matching the bug signature.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

async function backfillTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");

  const result = await HotelWalkInTransaction.updateMany(
    { settled: true, totalPaid: 0, totalAmount: { $gt: 0 } },
    [{ $set: { totalPaid: "$totalAmount" } }],
    { updatePipeline: true }
  );

  console.log(`[Backfill] ${tenant.tenantId}: matched=${result.matchedCount} modified=${result.modifiedCount}`);
  return result;
}

(async () => {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({ active: true, modules: "hotel" }).lean();

  console.log(`[Backfill] Running across ${tenants.length} active hotel-module tenant(s)...\n`);
  let totalModified = 0;
  for (const tenant of tenants) {
    const result = await backfillTenant(tenant);
    totalModified += result.modifiedCount;
  }
  console.log(`\n[Backfill] Done. ${totalModified} record(s) corrected across all tenants.`);
  process.exit(0);
})().catch((e) => {
  console.error("[Backfill] FATAL:", e);
  process.exit(1);
});
