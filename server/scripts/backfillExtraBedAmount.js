// Backfill: fix HotelTransaction.extraBedAmount for multi-period bookings
// Root cause: settleHotelBill only saved the first rate period's extraBedAmount instead of the
// sum of all enabled periods. Bills where the room rate changed per night (multiple ratePeriods)
// had extraBedAmount understated — e.g. 2 nights × ₹700 = ₹1,400 billed but only ₹700 stored.
// Impact: Day End Report Extra Bed row, Tally sync breakdown. No money fields changed.
// Safe to rerun — skips bills already correct (stored value matches recomputed sum).

'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

const { getTenantDB } = require('../config/tenantDb');
const { connectAdminDB, getTenantModel } = require('../config/adminDb');

async function run() {
  await connectAdminDB();
  console.log('Connected to admin DB');

  const tenants = await getTenantModel().find({ active: true }).lean();
  let grandFixed = 0, grandSkipped = 0;

  for (const tenant of tenants) {
    const conn = await getTenantDB(tenant);
    const HotelTransaction = conn.model('HotelTransactions');
    const HotelBooking     = conn.model('HotelBookings');

    // Only bills with extraBedEnabled — others are already correct (0)
    const txs = await HotelTransaction.find({ extraBedEnabled: true, active: { $ne: false } })
      .select('_id extraBedAmount booking')
      .lean();

    let fixed = 0, skipped = 0;
    for (const tx of txs) {
      if (!tx.booking) { skipped++; continue; }
      const booking = await HotelBooking.findById(tx.booking).select('ratePeriods').lean();
      if (!booking?.ratePeriods?.length) { skipped++; continue; }

      const correctAmount = booking.ratePeriods
        .filter((p) => p.extraBedEnabled)
        .reduce((s, p) => s + (Number(p.extraBedAmount) || 0), 0);

      if (Math.abs(correctAmount - (Number(tx.extraBedAmount) || 0)) < 0.01) { skipped++; continue; }

      await HotelTransaction.updateOne({ _id: tx._id }, { $set: { extraBedAmount: correctAmount } });
      console.log(`  [${tenant.name}] Fixed ${tx._id}: ${tx.extraBedAmount} → ${correctAmount}`);
      fixed++;
    }

    console.log(`${tenant.name}: fixed=${fixed}, skipped=${skipped}`);
    grandFixed += fixed; grandSkipped += skipped;
  }

  console.log(`\nDone. Total fixed=${grandFixed}, skipped=${grandSkipped}`);
}

run().catch((e) => { console.error(e); process.exit(1); });
