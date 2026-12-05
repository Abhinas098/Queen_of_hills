// READ-ONLY audit (2026-08-26) — makes NO changes, only reports.
//   node server/scripts/auditHotelBalanceDueStale.js
//
// Checks HotelTransaction for the exact same class of bug just found+fixed+backfilled in Banquet
// (a code fix on 2026-08-24 that was never backfilled into already-saved records), across every
// place hotelBillingController.js/HotelBillingDialog.jsx/HotelMergeBillDialog.jsx write
// `balanceDue` — per the 2026-08-24 commit's own comments, a REAL live example was already found
// and cited there (SLGFOM/26/1677, paid by card, saved with balanceDue=totalPaid=4146) but never
// corrected in the database itself. Three independent stored-`balanceDue` bugs existed pre-fix, so
// three separate checks:
//
//   A) Whole-bill checkout (HotelBillingDialog.jsx / HotelMergeBillDialog.jsx, non-split):
//      balanceDue used to always be saved as the PRE-payment figure regardless of method — so any
//      genuinely-collected method (everything except btc/hoadvance) sitting at status:"paid" with
//      balanceDue > 0 is stale, should be 0.
//
//   B) Per-payer split-settle docs (hotelBillingController.js splitSettle, isSplitBill:true):
//      balanceDue used to be hardcoded 0 for every payer regardless of method — so a btc/hoadvance
//      payer (status:"settlement_pending" by design, genuinely still owed) sitting at balanceDue:0
//      is stale, should equal totalPaid (nothing was actually collected from that payer).
//
//   C) Split-PAYMENT-method whole bill (HotelBillingDialog.jsx isSplit, paymentMethod:"split",
//      splitPayments[] legs on ONE record): balanceDue should equal the sum of btc/hoadvance legs
//      only — flagged if the stored value doesn't match that recomputation.
//
// Reports findings only. Nothing is written.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const DEFERRED = ["btc", "hoadvance"];

async function auditTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const fields = "invoiceNumber billNo guestName paymentMethod status balanceDue totalPaid totalAmount isSplitBill splitPayments paidAt businessDate";

  const caseA = await HotelTransaction.find({
    isSplitBill: { $ne: true },
    paymentMethod: { $nin: [...DEFERRED, "split"] },
    status: "paid",
    balanceDue: { $gt: 0 },
  }).select(fields).lean();

  const caseB = await HotelTransaction.find({
    isSplitBill: true,
    paymentMethod: { $in: DEFERRED },
    balanceDue: 0,
    totalPaid: { $gt: 0 },
  }).select(fields).lean();

  const splitDocs = await HotelTransaction.find({
    paymentMethod: "split",
    "splitPayments.0": { $exists: true },
  }).select(fields).lean();

  const caseC = splitDocs.filter((d) => {
    const expected = (d.splitPayments || []).reduce((s, leg) => s + (DEFERRED.includes(leg.method) ? (Number(leg.amount) || 0) : 0), 0);
    return Math.abs((Number(d.balanceDue) || 0) - expected) > 0.5;
  }).map((d) => ({ ...d, expectedBalanceDue: (d.splitPayments || []).reduce((s, leg) => s + (DEFERRED.includes(leg.method) ? (Number(leg.amount) || 0) : 0), 0) }));

  return { caseA, caseB, caseC };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[AuditHotelBalanceDue] Found ${tenants.length} tenant(s). Scanning (read-only)...\n`);

  let totalA = 0, totalB = 0, totalC = 0;

  for (const tenant of tenants) {
    try {
      const { caseA, caseB, caseC } = await auditTenant(tenant);
      if (caseA.length || caseB.length || caseC.length) {
        console.log(`\n=== ${tenant.tenantId} (${tenant.dbName}) ===`);
      }
      if (caseA.length) {
        totalA += caseA.length;
        console.log(`  [A: stale non-zero balanceDue on a paid, non-deferred bill] ${caseA.length}`);
        caseA.forEach((d) => console.log(`    - ${d.invoiceNumber || d.billNo}  ${d.guestName || ''}  method=${d.paymentMethod}  storedBalanceDue=${d.balanceDue}  totalPaid=${d.totalPaid}  paidAt=${d.paidAt?.toISOString?.() || d.paidAt}`));
      }
      if (caseB.length) {
        totalB += caseB.length;
        console.log(`  [B: stale zero balanceDue on a still-pending split-settle btc/hoadvance payer] ${caseB.length}`);
        caseB.forEach((d) => console.log(`    - ${d.invoiceNumber || d.billNo}  ${d.guestName || ''}  method=${d.paymentMethod}  storedBalanceDue=0  shouldBe=${d.totalPaid}  paidAt=${d.paidAt?.toISOString?.() || d.paidAt}`));
      }
      if (caseC.length) {
        totalC += caseC.length;
        console.log(`  [C: split-payment-method bill, stored balanceDue doesn't match btc/hoadvance leg sum] ${caseC.length}`);
        caseC.forEach((d) => console.log(`    - ${d.invoiceNumber || d.billNo}  ${d.guestName || ''}  storedBalanceDue=${d.balanceDue}  expected=${d.expectedBalanceDue}  paidAt=${d.paidAt?.toISOString?.() || d.paidAt}`));
      }
    } catch (err) {
      console.error(`[AuditHotelBalanceDue] FAILED for ${tenant.tenantId}:`, err.message);
    }
  }

  await mongoose.disconnect();

  console.log(`\n[AuditHotelBalanceDue] TOTAL — A: ${totalA}, B: ${totalB}, C: ${totalC}. Nothing was changed (read-only).`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[AuditHotelBalanceDue] Fatal error:", err);
  process.exit(1);
});
