// READ-ONLY audit (2026-08-26) — run before backfillHoAdvanceSettled.js.
//   node server/scripts/auditHoAdvanceSettlementPending.js
//
// Lists every BanquetReservation stuck at billStatus:"settlement_pending" purely because of the
// now-removed isDeferred bug (BanquetMakeBillDialog.jsx) that forced a fresh whole-bill HO
// Advance selection through the same "Settle Later" path as BTC. Scope is deliberately narrow:
// billPaymentMethod === "hoadvance" (whole-bill only — a split leg never set billStatus this way,
// see banquetController.js's "isSplit always takes the normal Confirm & Print path" comment) AND
// still settlement_pending. Makes NO changes — just reports what backfillHoAdvanceSettled.js would
// touch, per tenant, so it can be reviewed before anything is written.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

async function auditTenant(tenant) {
  const conn = await getTenantDB(tenant);
  const BanquetReservation = conn.model("BanquetReservations");

  const docs = await BanquetReservation.find({
    billStatus: "settlement_pending",
    billPaymentMethod: "hoadvance",
  }).select("reservationId guestName companyName billFinalAmount billBusinessDate updatedAt").lean();

  return docs;
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[AuditHoAdvance] Found ${tenants.length} tenant(s). Scanning (read-only)...\n`);

  let totalCount = 0;
  const perTenant = [];

  for (const tenant of tenants) {
    try {
      const docs = await auditTenant(tenant);
      if (docs.length > 0) {
        perTenant.push({ tenant, docs });
        totalCount += docs.length;
        console.log(`${tenant.tenantId} (${tenant.dbName}): ${docs.length} bill(s)`);
        docs.forEach((d) => {
          console.log(`  - ${d.reservationId}  ${d.guestName || d.companyName || ''}  ₹${d.billFinalAmount}  billBusinessDate=${d.billBusinessDate || '(none)'}  updatedAt=${d.updatedAt?.toISOString?.() || d.updatedAt}`);
        });
      }
    } catch (err) {
      console.error(`[AuditHoAdvance] FAILED for ${tenant.tenantId}:`, err.message);
    }
  }

  await mongoose.disconnect();

  console.log(`\n[AuditHoAdvance] TOTAL: ${totalCount} bill(s) across ${perTenant.length} tenant(s) would be flipped to billStatus:"paid" by backfillHoAdvanceSettled.js.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[AuditHoAdvance] Fatal error:", err);
  process.exit(1);
});
