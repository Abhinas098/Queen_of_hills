// Fix script (2026-09-27) — permanent per agent.md §13.
// Incident: Sinclairs Siliguri, table T1. Bill SLGRES/26/3926 was genuinely settled (paid by
// card, totalPaid 1050) — that transaction is correct and untouched. But the previous checkout's
// table-reset never applied (same atomicity-gap class as fixStuckRestaurantTable.js, 2026-09-24),
// so T1 kept reservedBillNo/billPrinted/billDraft pointing at that already-paid bill. A brand new
// order (ORD-T1/33487) has since started cooking on T1 — a genuine new occupancy — but it
// inherited the OLD bill's stale lock instead of starting clean (RestaurantTable.js's own
// EMPTY_BILL_DRAFT comment: "a table's next, new occupancy must always start clean").
//
// This clears ONLY the stale bill-lock fields. It deliberately does NOT touch:
//   - status (table stays exactly as-is — Occupied, with its live order untouched)
//   - the PosTransaction for SLGRES/26/3926 (already correctly paid, left alone)
//   - the active order/KOT currently cooking (left alone)
//
// Usage:
//   node server/scripts/clearStaleBillLockSinclairsT1Sep2026.js --dry-run
//   node server/scripts/clearStaleBillLockSinclairsT1Sep2026.js
require("dotenv").config();

const TENANT_ID = "sinclairs-hotels-lld-slg";
const TABLE_CODE = "T1";

const EMPTY_BILL_DRAFT = {
  customerName: "", customerPhone: "", customerAddress: "",
  isCompany: false, companyName: "", gstin: "",
  discountAmount: 0, discountLabel: "",
  discountType: "", discountValue: 0,
  billNo: "", savedAt: null,
};

async function run() {
  const isDryRun = process.argv.includes("--dry-run");
  if (isDryRun) console.log("DRY RUN — no writes will be made\n");

  const { connectAdminDB, getTenantModel } = require("../config/adminDb");
  const { getTenantDB } = require("../config/tenantDb");

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: TENANT_ID }).lean();
  if (!tenant) { console.error(`Tenant "${TENANT_ID}" not found`); process.exit(1); }

  const conn = await getTenantDB(tenant);
  const RestaurantTable = conn.model("RestaurantTables");
  const PosTransaction  = conn.model("PosTransactions");

  const table = await RestaurantTable.findOne({ code: TABLE_CODE });
  if (!table) { console.error(`Table "${TABLE_CODE}" not found`); process.exit(1); }

  console.log(`Table ${table.name} (${table.code}) — status: ${table.status} (left untouched)`);
  console.log(`  reservedBillNo: "${table.reservedBillNo || ""}"`);
  console.log(`  billPrinted: ${table.billPrinted}`);

  // Safety check — confirm the billNo we're about to clear really is a legitimately settled bill,
  // not something still awaiting payment, before touching anything.
  const billNo = table.reservedBillNo || table.billDraft?.billNo || "";
  if (billNo) {
    const tx = await PosTransaction.findOne({ billNo }).select("billNo paymentMethod totalPaid status").lean();
    console.log(`\nTransaction for "${billNo}" (left untouched):`, tx || "(none found)");
    if (tx && tx.status !== "paid" && tx.paymentMethod !== "btc" && tx.paymentMethod !== "hoadvance") {
      console.error(`\nRefusing — billNo "${billNo}" transaction status is "${tx?.status}", not confirmed paid. Investigate before clearing.`);
      process.exit(1);
    }
  }

  if (isDryRun) {
    console.log("\nDRY RUN complete — run without --dry-run to clear reservedBillNo/billPrinted/billDraft only.");
    process.exit(0);
  }

  await RestaurantTable.findByIdAndUpdate(table._id, {
    billPrinted: false,
    reservedBillNo: "",
    billDraft: EMPTY_BILL_DRAFT,
  });

  console.log(`\n✔ Cleared reservedBillNo/billPrinted/billDraft on table "${table.name}".`);
  console.log("  Status and the active order/KOT were left completely untouched.");
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
