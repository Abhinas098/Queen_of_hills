// One-time backfill (2026-11-13) — run AFTER confirming the affected bill list:
//   node server/scripts/backfillPostToRoomSettledViaHotelDesync.js
//
// Bug (fixed 2026-11-08, commit 96b5760, see project_restaurant_edit_paymentmethod_settledviahotel_2026-11-07.md):
// the Billing Register Edit-correction endpoint (posController.js updateTransactionInfo) used to
// write only `paymentMethod` on a postToRoom bill, never `settledViaHotel`. So correcting a
// room-posted bill's paymentMethod to a real-money method (e.g. "split", "cash") left
// settledViaHotel:false, and the bill kept showing as "Pending" in Billing Register/Day
// End/Tally/Party Ledger even though it had already been collected. posController.js:952-956 now
// syncs settledViaHotel on every new Edit save; this backfill fixes documents already stuck in the
// desynced state from BEFORE that fix shipped.
//
// Scope: postToRoom:true, settledViaHotel:false, and paymentMethod is a real-money method — i.e.
// not "btc"/"hoadvance" outright, and if paymentMethod is "split", no splitPayments leg is
// btc/hoadvance either (a split with a btc/hoadvance leg is still genuinely part-pending and must
// NOT be flipped).
//
// roomSettledAt is stamped with each document's own `updatedAt` (the time the Edit correction that
// caused the desync was actually saved) — never "now" — per feedback_backfill_never_changes_dates.
// businessDate/paidAt are left completely untouched.
//
// Safe to re-run: only touches documents still matching the exact bug signature; already-fixed
// documents no longer match and are skipped.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const DEFERRED_METHODS = ["btc", "hoadvance"];

function isGenuinelyPending(tx) {
  if (DEFERRED_METHODS.includes(tx.paymentMethod)) return true;
  if (tx.paymentMethod === "split") {
    return (tx.splitPayments || []).some((leg) => DEFERRED_METHODS.includes(leg.method));
  }
  return false;
}

async function backfillTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const PosTransaction = conn.model("PosTransactions");

  const candidates = await PosTransaction.find({
    postToRoom: true,
    settledViaHotel: false,
  }).select("billNo paymentMethod splitPayments updatedAt").lean();

  const toFix = candidates.filter((tx) => !isGenuinelyPending(tx));
  if (toFix.length === 0) return { modifiedCount: 0, billNos: [] };

  for (const tx of toFix) {
    await PosTransaction.updateOne(
      { _id: tx._id },
      { $set: { settledViaHotel: true, roomSettledAt: tx.updatedAt } }
    );
  }

  return { modifiedCount: toFix.length, billNos: toFix.map((d) => d.billNo) };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[BackfillSettledViaHotelDesync] Found ${tenants.length} tenant(s).`);

  const failed = [];
  let totalModified = 0;

  for (const tenant of tenants) {
    try {
      const { modifiedCount, billNos } = await backfillTenant(tenant);
      if (modifiedCount > 0) {
        totalModified += modifiedCount;
        console.log(`[BackfillSettledViaHotelDesync] ${tenant.tenantId} (${tenant.dbName}): fixed ${modifiedCount} bill(s) — ${billNos.join(", ")}`);
      }
    } catch (err) {
      console.error(`[BackfillSettledViaHotelDesync] FAILED for ${tenant.tenantId}:`, err.message);
      failed.push({ tenantId: tenant.tenantId, message: err.message });
    }
  }

  await mongoose.disconnect();

  if (failed.length) {
    console.error(`\n[BackfillSettledViaHotelDesync] ✖ DONE WITH ${failed.length}/${tenants.length} TENANT(S) FAILED:`);
    failed.forEach((f) => console.error(`  - ${f.tenantId}: ${f.message}`));
    process.exit(1);
  }

  console.log(`\n[BackfillSettledViaHotelDesync] ✔ Done — ${totalModified} bill(s) fixed across ${tenants.length} tenant(s) checked.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[BackfillSettledViaHotelDesync] Fatal error:", err);
  process.exit(1);
});
