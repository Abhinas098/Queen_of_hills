// One-time data fix (2026-09-21) — run once:
//   node server/scripts/backfillChaichunPax20Sep2026.js
//
// CHAICHUN TEA ROOM, business date 2026-09-20: client-supplied Pax count per bill (confirmed by
// client, sums to 58 across the 10 bills below). Sets Order.guests on EVERY Order linked to each
// bill (tx.orders, not just tx.order) — several of these bills have multiple KOT-round Order
// documents under one table session, and Pax is a per-session fact, not per-KOT-round, so every
// round for the same bill must agree.
//
// Safe to re-run: idempotent, just sets guests to the target value each time.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const PAX_BY_BILL = {
  "SO/26-27/109": 38,
  "SO/26-27/111": 5,
  "SO/26-27/110": 2,
  "SO/26-27/108": 2,
  "SO/26-27/107": 2,
  "SO/26-27/106": 1,
  "SO/26-27/105": 2,
  "SO/26-27/104": 2,
  "SO/26-27/103": 2,
  "SO/26-27/102": 2,
};

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId: "chai-chun-private-limited" }).lean();
  if (!tenant) throw new Error("chai-chun-private-limited tenant not found");

  const conn = await getTenantDB(tenant);
  const PosTransaction = conn.model("PosTransactions");
  const Order = conn.model("Orders");

  let totalSet = 0;
  for (const [billNo, pax] of Object.entries(PAX_BY_BILL)) {
    const tx = await PosTransaction.findOne({ billNo }).lean();
    if (!tx) { console.log(`${billNo} -> NOT FOUND, skipped`); continue; }

    const orderIds = Array.from(new Set([
      ...(tx.order ? [String(tx.order)] : []),
      ...((tx.orders || []).map(String)),
    ]));
    if (!orderIds.length) { console.log(`${billNo} -> no linked orders, skipped`); continue; }

    const result = await Order.updateMany({ _id: { $in: orderIds } }, { $set: { guests: pax } });
    console.log(`${billNo} -> pax=${pax}, ${result.modifiedCount}/${orderIds.length} order(s) updated`);
    totalSet += pax;
  }

  console.log(`Total pax across all bills: ${totalSet} (expected 58)`);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
