// One-time backfill (2026-10-22, agent.md) — fixes HotelTransaction.balanceDue left stale after
// a BTC/HO-Advance bill was actually settled via settleHotelTransaction (hotelBillingController.js).
// That endpoint always does a FULL settlement of whatever was pending (no partial-amount field in
// its dialog), so every bill matching status:"paid" with a non-null settledFromPendingAt (i.e. it
// genuinely went through a BTC->paid transition) should have balanceDue:0. Confirmed live bug:
// Sinclairs SLGFOM/26/2124 — status paid, CASH, balanceDue still showed 3150.
//
// Usage: node scripts/backfillStaleBalanceDue.js <tenantDbName>
// Permanent record per agent.md §13 — do not delete after running.
require("dotenv").config();
const mongoose = require("mongoose");
const HotelTransaction = require("../models/hotel/HotelTransaction");

async function main() {
  const base = process.env.MONGO_BASE_URI;
  const dbName = process.argv[2];
  if (!dbName) {
    console.error("Usage: node backfillStaleBalanceDue.js <tenantDbName>");
    process.exit(1);
  }
  await mongoose.connect(`${base}/${dbName}`, {
    authSource: process.env.MONGO_AUTH_SOURCE || "admin",
  });

  const filter = {
    status: "paid",
    settledFromPendingAt: { $ne: null },
    balanceDue: { $gt: 0 },
  };

  const affected = await HotelTransaction.find(filter).select("billNo balanceDue totalAmount").lean();
  console.log(`Found ${affected.length} bill(s) with stale balanceDue:`);
  affected.forEach((b) => console.log(`  ${b.billNo || b._id} — balanceDue was ${b.balanceDue}`));

  if (affected.length) {
    const res = await HotelTransaction.updateMany(filter, { $set: { balanceDue: 0 } });
    console.log(`\nUpdated ${res.modifiedCount} record(s) — balanceDue set to 0.`);
  }

  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
