// One-off — merge the "Tourist"/"TOURIST" Company Master duplicate into one uppercase entry, and
// also re-sync companyName on bookings/bills to the same uppercase form (consistency with the
// master). Delete after use (agent.md §13).
require('dotenv').config();
const mongoose = require('mongoose');
const HotelCompany        = require('../models/hotel/HotelCompany');
const HotelBooking        = require('../models/hotel/HotelBooking');
const HotelTransaction    = require('../models/hotel/HotelTransaction');
const PosTransaction      = require('../models/PosTransaction');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');
const BanquetReservation  = require('../models/BanquetReservation');

async function main() {
  const base = process.env.MONGO_BASE_URI;
  const dbName = process.argv[2];
  if (!dbName) {
    console.error('Usage: node _mergeTouristCase.js <tenantDbName>');
    process.exit(1);
  }
  await mongoose.connect(`${base}/${dbName}`, {
    authSource: process.env.MONGO_AUTH_SOURCE || 'admin',
  });

  // Delete the lowercase-casing duplicate from Company Master, keep "TOURIST".
  const del = await HotelCompany.deleteOne({ name: 'Tourist' });
  console.log(`Company Master: deleted "Tourist" duplicate = ${del.deletedCount}`);

  const sources = [
    ['HotelBooking', HotelBooking],
    ['HotelTransaction', HotelTransaction],
    ['PosTransaction', PosTransaction],
    ['HotelWalkInTransaction', HotelWalkInTransaction],
    ['BanquetReservation', BanquetReservation],
  ];
  for (const [label, Model] of sources) {
    const res = await Model.updateMany({ companyName: 'Tourist' }, { $set: { companyName: 'TOURIST' } });
    console.log(`${label}: matched ${res.matchedCount}, modified ${res.modifiedCount}`);
  }

  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
