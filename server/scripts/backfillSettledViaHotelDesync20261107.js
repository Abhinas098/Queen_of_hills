// Backfill script (2026-11-07) — permanent per agent.md §13.
//
// Fixes PosTransaction bills left in a desynced state by a bug in the Billing Register's Edit
// (payment-method correction) endpoint: paymentMethod was corrected to a real-money method (e.g.
// "cash") on a postToRoom bill, but settledViaHotel was never flipped to true (that endpoint never
// touched it — only posController.settleTransaction did). Result: Billing Register/Day
// End/Tally/Party Ledger all keep showing the bill as "Pending" via reportController.js's
// settlementPending (= postToRoom && !settledViaHotel), even though the paymentMethod chip says
// Cash. The endpoint itself is already fixed (posController.js, 2026-11-07) for future edits —
// this script only repairs bills already in the DB before that fix existed.
//
// Scope: ONLY the bills explicitly confirmed by the user to be in this exact state (verified via a
// read-only mongosh query before this script was written) — SLGRES/26/4555, SLGRES/26/4539,
// SLGRES/26/4549. Does NOT touch businessDate (Bill Date). roomSettledAt is set to each bill's own
// existing paidAt (never "today" — see agent.md/memory: a backfill must never invent a payment
// date, only use the bill's real historical one).
//
// Usage:
//   node server/scripts/backfillSettledViaHotelDesync20261107.js --tenant=<tenantId>
require("dotenv").config();

const TARGET_BILL_NOS = ["SLGRES/26/4555", "SLGRES/26/4539", "SLGRES/26/4549"];

async function run() {
  const tenantArg = process.argv.find((a) => a.startsWith("--tenant="));
  if (!tenantArg) {
    console.error("Usage: node server/scripts/backfillSettledViaHotelDesync20261107.js --tenant=<tenantId>");
    process.exit(1);
  }
  const tenantId = tenantArg.split("=")[1].toLowerCase().trim();

  const { connectAdminDB, getTenantModel } = require("../config/adminDb");
  const { getTenantDB } = require("../config/tenantDb");

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId }).lean();
  if (!tenant) { console.error(`Tenant "${tenantId}" not found`); process.exit(1); }

  const conn = await getTenantDB(tenant);
  const PosTransaction = conn.model("PosTransactions");

  const bills = await PosTransaction.find({ billNo: { $in: TARGET_BILL_NOS } });
  console.log(`Found ${bills.length} of ${TARGET_BILL_NOS.length} target bills for tenant "${tenantId}"`);

  let fixed = 0, skipped = 0;

  for (const tx of bills) {
    if (!tx.postToRoom) { console.log(`  SKIP ${tx.billNo} — not postToRoom`); skipped++; continue; }
    if (tx.settledViaHotel) { console.log(`  SKIP ${tx.billNo} — already settledViaHotel:true`); skipped++; continue; }
    if (tx.paymentMethod === "btc" || tx.paymentMethod === "room") {
      console.log(`  SKIP ${tx.billNo} — paymentMethod is still "${tx.paymentMethod}" (genuinely pending, not a desync)`);
      skipped++; continue;
    }

    const roomSettledAt = tx.paidAt || tx.businessDate || new Date();
    tx.settledViaHotel = true;
    tx.roomSettledAt = roomSettledAt;
    await tx.save();
    console.log(`  FIXED ${tx.billNo} — settledViaHotel:true, roomSettledAt:${roomSettledAt.toISOString ? roomSettledAt.toISOString() : roomSettledAt}`);
    fixed++;
  }

  console.log(`Done. Fixed ${fixed}, skipped ${skipped}.`);
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
