// Backfill: fix HotelTransaction.roomCharges for old bills where plan was not included.
// Root cause: old billing code stored roomCharges = room-only instead of room + plan.
// This caused Booking Register to show roomOnly = roomCharges - planCharges (double-deducting plan).
// Fix: for bills where roomCharges + planCharges ≈ taxableValue - extraChargesSum (old-style),
// set roomCharges = roomCharges + planCharges.
// Safe: only roomCharges breakdown field is changed. taxableValue, totalAmount, GST, dates — untouched.
// Safe to rerun — skips bills already correct.

'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { connectAdminDB, getTenantModel } = require('../config/adminDb');
const { getTenantDB } = require('../config/tenantDb');

async function run() {
  await connectAdminDB();
  console.log('Connected to admin DB');

  const tenants = await getTenantModel().find({ active: true }).lean();
  let grandFixed = 0, grandSkipped = 0;

  for (const tenant of tenants) {
    const conn = await getTenantDB(tenant);
    const HotelTransaction = conn.model('HotelTransactions');

    const txs = await HotelTransaction.find({
      planCharges: { $gt: 0 },
      active: { $ne: false },
    }).select('_id billNo roomCharges planCharges taxableValue extraCharges').lean();

    let fixed = 0, skipped = 0;
    for (const tx of txs) {
      const plan    = Number(tx.planCharges)  || 0;
      const room    = Number(tx.roomCharges)  || 0;
      const taxable = Number(tx.taxableValue) || 0;
      const extraTotal = (tx.extraCharges || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);

      // Old-style: roomCharges + planCharges ≈ taxableValue - extraChargesTotal
      // New-style: roomCharges ≈ taxableValue - extraChargesTotal (plan already inside)
      const expectedOldStyle = taxable - extraTotal;
      const isOldStyle = Math.abs((room + plan) - expectedOldStyle) < 0.5;

      if (!isOldStyle) { skipped++; continue; }

      const newRoomCharges = room + plan;
      await HotelTransaction.updateOne({ _id: tx._id }, { $set: { roomCharges: newRoomCharges } });
      console.log(`  [${tenant.name}] ${tx.billNo}: roomCharges ${room} → ${newRoomCharges}`);
      fixed++;
    }

    console.log(`${tenant.name}: fixed=${fixed}, skipped=${skipped}`);
    grandFixed += fixed; grandSkipped += skipped;
  }

  console.log(`\nDone. Total fixed=${grandFixed}, skipped=${grandSkipped}`);
}

run().catch((e) => { console.error(e); process.exit(1); });
