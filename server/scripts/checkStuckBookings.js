// One-off check (2026-11-23) — confirm HotelTransaction records (incl. voided) for
// BK/26-27/482, 479, 454 to verify the BookingRegisterReport.jsx fallback bug. Read-only.
// Delete after use per agent.md §13.
//
// Usage: node scripts/checkStuckBookings.js <tenantDbName>
require("dotenv").config();
const mongoose = require("mongoose");
const HotelBooking = require("../models/hotel/HotelBooking");
const HotelTransaction = require("../models/hotel/HotelTransaction");

async function main() {
  const dbName = process.argv[2];
  if (process.env.MONGO_BASE_URI && dbName) {
    await mongoose.connect(`${process.env.MONGO_BASE_URI}/${dbName}`, {
      authSource: process.env.MONGO_AUTH_SOURCE || "admin",
    });
  } else if (process.env.MONGO_URI) {
    await mongoose.connect(process.env.MONGO_URI);
  } else {
    console.error("Neither MONGO_BASE_URI nor MONGO_URI is set in .env");
    process.exit(1);
  }

  const bookings = await HotelBooking.find({
    bookingNo: { $in: ["BK/26-27/482", "BK/26-27/479", "BK/26-27/454"] },
  }).lean();

  for (const b of bookings) {
    const txs = await HotelTransaction.find({ booking: b._id }).lean();
    console.log(JSON.stringify({
      bookingNo: b.bookingNo,
      bookingId: String(b._id),
      status: b.status,
      transactions: txs.map(t => ({ billNo: t.billNo, status: t.status, active: t.active, amount: t.amount })),
    }, null, 2));
  }

  await mongoose.disconnect();
}

main();
