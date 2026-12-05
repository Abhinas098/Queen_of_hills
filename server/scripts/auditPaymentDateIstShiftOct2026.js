// READ-ONLY audit (2026-10-28) — makes NO changes, only reports.
//   node server/scripts/auditPaymentDateIstShiftOct2026.js
//
// Bug: the "Payment Date" field added 2026-10-22 (agent.md, hotelBillingController.js
// settleHotelBill/mergeBills/settleHotelTransaction) converts the staff-typed date via
// istDayStart() from server/utils/istDateRange.js — a helper built for report $gte/$lte day
// BOUNDARIES, not for "store this calendar date as a timestamp". istDayStart(dateStr) returns
// dateStr's UTC midnight MINUS 5.5h, which always lands on dateStr's UTC-midnight minus
// IST_OFFSET_MS — i.e. the stored paidAt/roomSettledAt always has a UTC time-of-day of EXACTLY
// 18:30:00.000. Every print path that reads this back with the fmtDate/fmtShort pattern
// (`d.slice(0,10)` then local-midnight) reads only the UTC date portion, which is ONE DAY
// EARLIER than what the staff actually typed into the Payment Date field.
//
// This script finds every record carrying that exact 18:30:00.000 UTC fingerprint on paidAt
// (HotelTransaction) or roomSettledAt (PosTransaction), created since the feature shipped
// (2026-10-22), so affected bill numbers can be cross-checked against filed GST returns and
// corrected individually — NOT bulk-reverted, since some of these dates may already be correct
// by coincidence and some bills' returns are already filed against the (wrong) printed date.
//
// Reports findings only. Nothing is written.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const FEATURE_LIVE_SINCE = new Date("2026-10-22T00:00:00.000Z");

function has1830Fingerprint(d) {
  if (!d) return false;
  const dt = new Date(d);
  return dt.getUTCHours() === 18 && dt.getUTCMinutes() === 30 && dt.getUTCSeconds() === 0 && dt.getUTCMilliseconds() === 0;
}

async function auditTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");
  const PosTransaction   = conn.model("PosTransactions");

  const txCandidates = await HotelTransaction.find({
    paidAt: { $gte: FEATURE_LIVE_SINCE },
  }).select("invoiceNumber billNo guestName paymentMethod businessDate paidAt").lean();
  const txHits = txCandidates.filter((d) => has1830Fingerprint(d.paidAt));

  const posCandidates = await PosTransaction.find({
    roomSettledAt: { $gte: FEATURE_LIVE_SINCE },
    settledViaHotel: true,
  }).select("invoiceNumber billNo hotelRoomNumber businessDate roomSettledAt").lean();
  const posHits = posCandidates.filter((d) => has1830Fingerprint(d.roomSettledAt));

  return { txHits, posHits };
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[AuditPaymentDateIstShift] Found ${tenants.length} tenant(s). Scanning (read-only)...\n`);

  let totalTx = 0, totalPos = 0;

  for (const tenant of tenants) {
    try {
      const { txHits, posHits } = await auditTenant(tenant);
      if (txHits.length || posHits.length) {
        console.log(`\n=== ${tenant.tenantId} (${tenant.dbName}) ===`);
      }
      if (txHits.length) {
        totalTx += txHits.length;
        console.log(`  [HotelTransaction.paidAt shifted] ${txHits.length}`);
        txHits.forEach((d) => {
          const shown = new Date(d.paidAt).toISOString().slice(0, 10);
          console.log(`    - ${d.invoiceNumber || d.billNo}  ${d.guestName || ''}  method=${d.paymentMethod}  businessDate=${d.businessDate}  paidAt=${new Date(d.paidAt).toISOString()}  printedDate=${shown} (staff likely typed ${new Date(new Date(d.paidAt).getTime() + 5.5 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000 - 5.5 * 60 * 60 * 1000).toISOString().slice(0,10)})`);
        });
      }
      if (posHits.length) {
        totalPos += posHits.length;
        console.log(`  [PosTransaction.roomSettledAt shifted] ${posHits.length}`);
        posHits.forEach((d) => {
          const shown = new Date(d.roomSettledAt).toISOString().slice(0, 10);
          console.log(`    - ${d.invoiceNumber || d.billNo}  room=${d.hotelRoomNumber}  businessDate=${d.businessDate}  roomSettledAt=${new Date(d.roomSettledAt).toISOString()}  printedDate=${shown}`);
        });
      }
    } catch (err) {
      console.error(`[AuditPaymentDateIstShift] FAILED for ${tenant.tenantId}:`, err.message);
    }
  }

  await mongoose.disconnect();

  console.log(`\n[AuditPaymentDateIstShift] TOTAL — HotelTransaction: ${totalTx}, PosTransaction: ${totalPos}. Nothing was changed (read-only).`);
  console.log(`[AuditPaymentDateIstShift] For each hit, printedDate = what the reprinted bill shows; the actual staff-typed Payment Date is printedDate + 1 day.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[AuditPaymentDateIstShift] Fatal error:", err);
  process.exit(1);
});
