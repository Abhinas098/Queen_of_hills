// One-time backfill (2026-10-23, agent.md) — PosTransaction.roomSettledAt for room-posted restaurant
// bills that were collected at the restaurant counter (posController.settleTransaction) BEFORE that
// endpoint started stamping the date. Those bills only had paidAt (bill creation time), so Receipt
// Register / Party Ledger showed the bill date instead of the day the money came in (confirmed live:
// Sinclairs SLGRES/26/4375 — billed 22 Oct, card collected 23 Oct at checkout).
//
// Best available date is updatedAt: settleTransaction is the last write on such a bill unless it was
// edited afterwards. When updatedAt is a bulk-edit time (see the guard below) the guest's hotel
// checkout time is used instead. It is an approximation, so the script runs DRY by default and prints
// every bill (billNo, paidAt, chosen date) for review before anything is written. The write uses
// timestamps:false so running it does not itself bump updatedAt.
//
// Match: postToRoom:true, roomSettledAt null, not void, and no longer charged to the room —
// paymentMethod cash/card/upi/... (not room/split/btc), or split whose room leg was cleared
// (roomPostAmount 0).
//
// Usage: node scripts/backfillRoomSettledAt.js <tenantDbName>          (dry run)
//        node scripts/backfillRoomSettledAt.js <tenantDbName> --apply  (write)
// Permanent record per agent.md §13 — do not delete after running.
require("dotenv").config();
const mongoose = require("mongoose");
const PosTransaction = require("../models/PosTransaction");
const HotelTransaction = require("../models/hotel/HotelTransaction");

async function main() {
  const base = process.env.MONGO_BASE_URI;
  const dbName = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!dbName) {
    console.error("Usage: node backfillRoomSettledAt.js <tenantDbName> [--apply]");
    process.exit(1);
  }
  await mongoose.connect(`${base}/${dbName}`, {
    authSource: process.env.MONGO_AUTH_SOURCE || "admin",
  });

  const filter = {
    status: { $ne: "void" },
    postToRoom: true,
    roomSettledAt: null,
    $or: [
      { paymentMethod: { $nin: ["room", "split", "btc"] } },
      // A split with no room leg left (roomPostAmount can be stale — SLGRES/26/4323). Re-run safe:
      // only bills still missing roomSettledAt are touched.
      { paymentMethod: "split", "splitPayments.method": { $ne: "room" } },
    ],
  };
  const docs = await PosTransaction.find(filter).select("billNo paymentMethod paidAt updatedAt hotelBookingId").lean();

  // Bulk-edit guard (found on the first Sinclairs dry run): hundreds of bills share updatedAt
  // 22/10/2026 4:33 pm — a mass update (company-name cleanup), not a payment. Any minute shared by
  // 5+ bills is treated as a bulk edit, and those bills fall back to the guest's hotel checkout
  // time (HotelTransaction.paidAt for the same booking — staff collect these at checkout).
  // If no checkout is found the bill is skipped and keeps falling back to paidAt.
  const minuteKey = (d) => (d ? Math.floor(new Date(d).getTime() / 60000) : null);
  const perMinute = new Map();
  docs.forEach((d) => { const k = minuteKey(d.updatedAt); perMinute.set(k, (perMinute.get(k) || 0) + 1); });

  const bookingIds = [...new Set(docs.map((d) => String(d.hotelBookingId || "")).filter(Boolean))]
    .map((id) => new mongoose.Types.ObjectId(id));
  const hotelTxs = bookingIds.length
    ? await HotelTransaction.find({ status: { $ne: "void" }, $or: [{ booking: { $in: bookingIds } }, { mergedBookings: { $in: bookingIds } }, { _id: { $in: bookingIds } }] })
        .select("booking mergedBookings paidAt").lean()
    : [];
  const checkoutAt = new Map();
  hotelTxs.forEach((t) => [t._id, t.booking, ...(t.mergedBookings || [])].filter(Boolean)
    .forEach((id) => { if (!checkoutAt.has(String(id))) checkoutAt.set(String(id), t.paidAt); }));

  const fmt = (d) => (d ? new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—");
  const plan = [];
  let skipped = 0;
  docs.forEach((d) => {
    const bulk = !d.updatedAt || (perMinute.get(minuteKey(d.updatedAt)) || 0) >= 5;
    const date = bulk ? checkoutAt.get(String(d.hotelBookingId || "")) : d.updatedAt;
    if (!date) { skipped += 1; console.log(`${d.billNo}\t${d.paymentMethod}\tbilled ${fmt(d.paidAt)}\t-> SKIPPED (bulk-edit time, no checkout found)`); return; }
    plan.push({ d, date });
    console.log(`${d.billNo}\t${d.paymentMethod}\tbilled ${fmt(d.paidAt)}\t-> settled ${fmt(date)}${bulk ? "  [hotel checkout]" : ""}`);
  });
  console.log(`${apply ? "APPLY" : "DRY RUN"} — ${docs.length} bill(s) in ${dbName}: ${plan.length} to set, ${skipped} skipped`);

  if (apply && plan.length) {
    let n = 0;
    for (const { d, date } of plan) {
      const r = await PosTransaction.updateOne({ _id: d._id, roomSettledAt: null }, { $set: { roomSettledAt: date } }, { timestamps: false });
      n += r.modifiedCount || 0;
    }
    console.log(`Updated ${n} bill(s).`);
  } else if (!apply) {
    console.log("Nothing written. Re-run with --apply after checking the list.");
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
