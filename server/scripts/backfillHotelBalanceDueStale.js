// One-time backfill (2026-08-26) — run AFTER reviewing auditHotelBalanceDueStale.js's output.
//   node server/scripts/backfillHotelBalanceDueStale.js
//
// Fixes Case A from auditHotelBalanceDueStale.js: a whole-bill hotel checkout (HotelBillingDialog.
// jsx / HotelMergeBillDialog.jsx, non-split, non-btc/hoadvance) that was saved BEFORE the
// 2026-08-24 code fix (commit c0bf166) with balanceDue stored as the full pre-payment amount
// instead of 0 — e.g. SLGFOM/26/1680 (Sinclairs, cash, totalPaid=4725, balanceDue was 4725).
// Pre-flight-verified (2026-08-26): all 26 candidate records have totalPaid + advancePaid ==
// totalAmount, active:true, no voidReason — genuinely fully collected, safe to zero.
//
// Scope is IDENTICAL to the audit's Case A query — only these are touched:
//   isSplitBill != true, paymentMethod NOT IN (btc, hoadvance, split), status:"paid", balanceDue>0
// Case B (split-settle stale zero) and Case C (split-payment-method mismatch) had 0 matches in the
// audit — nothing to backfill for those, not touched here.
//
// Safe to re-run: only touches documents still matching the exact bug signature; already-fixed
// documents no longer match (balanceDue:0 fails the balanceDue>0 filter) and are skipped.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const DEFERRED = ["btc", "hoadvance"];

async function backfillTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const filter = {
    isSplitBill: { $ne: true },
    paymentMethod: { $nin: [...DEFERRED, "split"] },
    status: "paid",
    balanceDue: { $gt: 0 },
  };
  const affected = await HotelTransaction.find(filter).select("billNo invoiceNumber").lean();
  if (affected.length === 0) return { modifiedCount: 0, bills: [] };

  const result = await HotelTransaction.updateMany(filter, { $set: { balanceDue: 0 } });

  return { modifiedCount: result.modifiedCount, bills: affected.map((d) => d.billNo || d.invoiceNumber) };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[BackfillHotelBalanceDue] Found ${tenants.length} tenant(s).`);

  const failed = [];
  let totalModified = 0;

  for (const tenant of tenants) {
    try {
      const { modifiedCount, bills } = await backfillTenant(tenant);
      if (modifiedCount > 0) {
        totalModified += modifiedCount;
        console.log(`[BackfillHotelBalanceDue] ${tenant.tenantId} (${tenant.dbName}): fixed ${modifiedCount} bill(s) — ${bills.join(", ")}`);
      }
    } catch (err) {
      console.error(`[BackfillHotelBalanceDue] FAILED for ${tenant.tenantId}:`, err.message);
      failed.push({ tenantId: tenant.tenantId, message: err.message });
    }
  }

  await mongoose.disconnect();

  if (failed.length) {
    console.error(`\n[BackfillHotelBalanceDue] ✖ DONE WITH ${failed.length}/${tenants.length} TENANT(S) FAILED:`);
    failed.forEach((f) => console.error(`  - ${f.tenantId}: ${f.message}`));
    process.exit(1);
  }

  console.log(`\n[BackfillHotelBalanceDue] ✔ Done — ${totalModified} bill(s) fixed across ${tenants.length} tenant(s) checked.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[BackfillHotelBalanceDue] Fatal error:", err);
  process.exit(1);
});
