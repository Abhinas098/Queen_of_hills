// One-time backfill (2026-08-26) — run AFTER reviewing auditHoAdvanceSettlementPending.js's output:
//   node server/scripts/backfillHoAdvanceSettled.js
//
// BanquetMakeBillDialog.jsx's isDeferred bug (fixed same day) forced a fresh whole-bill HO Advance
// selection through the "Settle Later" path, saving billStatus:"settlement_pending" even though HO
// Advance is money already collected at billing time (same tier as Cash/Card/UPI) — the server's
// own patchBanquetBill invariant already treats whole-bill HO Advance as belonging in "paid"
// (banquetController.js: "a whole-bill HO Advance correction represents money already held/
// advanced ... so it stays 'paid'"). This backfill applies the SAME state transition
// patchBanquetBill performs on a real settlement_pending -> paid resettle, to the records already
// stuck there by the bug — narrowly scoped to billPaymentMethod:"hoadvance" (whole-bill only,
// never split — a split leg never set billStatus this way) AND still settlement_pending.
//
// Mirrors patchBanquetBill's own settlement_pending -> paid transition fields exactly:
//   - billStatus: "paid"
//   - billSettledFromPendingAt: stamped now (Tally receipts sync, tallyBanquetController.js, reads
//     this field — leaving it null would make these bills invisible to Tally export even after
//     billStatus is corrected)
//   - billBusinessDate: left untouched (patchBanquetBill's own businessDate stays null on this
//     transition — matches "never re-stamped by a later correction")
// Safe to re-run: only touches documents still matching the exact bug signature; already-fixed
// documents no longer match and are skipped.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

async function backfillTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const BanquetReservation = conn.model("BanquetReservations");

  const filter = { billStatus: "settlement_pending", billPaymentMethod: "hoadvance" };
  const affected = await BanquetReservation.find(filter).select("reservationId").lean();
  if (affected.length === 0) return { modifiedCount: 0, reservationIds: [] };

  const result = await BanquetReservation.updateMany(filter, {
    $set: { billStatus: "paid", billSettledFromPendingAt: new Date() },
  });

  return { modifiedCount: result.modifiedCount, reservationIds: affected.map((d) => d.reservationId) };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[BackfillHoAdvance] Found ${tenants.length} tenant(s).`);

  const failed = [];
  let totalModified = 0;

  for (const tenant of tenants) {
    try {
      const { modifiedCount, reservationIds } = await backfillTenant(tenant);
      if (modifiedCount > 0) {
        totalModified += modifiedCount;
        console.log(`[BackfillHoAdvance] ${tenant.tenantId} (${tenant.dbName}): fixed ${modifiedCount} bill(s) — ${reservationIds.join(", ")}`);
      }
    } catch (err) {
      console.error(`[BackfillHoAdvance] FAILED for ${tenant.tenantId}:`, err.message);
      failed.push({ tenantId: tenant.tenantId, message: err.message });
    }
  }

  await mongoose.disconnect();

  if (failed.length) {
    console.error(`\n[BackfillHoAdvance] ✖ DONE WITH ${failed.length}/${tenants.length} TENANT(S) FAILED:`);
    failed.forEach((f) => console.error(`  - ${f.tenantId}: ${f.message}`));
    process.exit(1);
  }

  console.log(`\n[BackfillHoAdvance] ✔ Done — ${totalModified} bill(s) fixed across ${tenants.length} tenant(s) checked.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[BackfillHoAdvance] Fatal error:", err);
  process.exit(1);
});
