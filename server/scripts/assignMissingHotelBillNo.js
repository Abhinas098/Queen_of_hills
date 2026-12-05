// One-time fix (2026-10-23, agent.md) — gives a proper hotel bill number to a HotelTransaction that
// was settled with an EMPTY billNo (the bill-number fetch failed on a network drop and the old code
// settled anyway; fixed the same day in HotelBillingDialog/HotelMergeBillDialog + settleHotelBill).
// Confirmed live: Sinclairs Room 309, Mr. Arvind Verma, 15 Oct, _id 6ad0978e0306bab9824c0977 —
// Tally received its internal id HTLINV-1792055182835-184 instead.
//
// Draws the number from the SAME counter every hotel checkout uses (BillSequence "htl_<yy>",
// hotelBillingController.nextHotelBillNo), so it can never collide with a normal bill. Duplicate
// guards: refuses if the bill already has a number, if the counter is behind the highest number
// already issued, or if the drawn number is somehow already on another bill/draft.
//
// Usage: node scripts/assignMissingHotelBillNo.js <tenantDbName> <hotelTransactionId>          (dry run)
//        node scripts/assignMissingHotelBillNo.js <tenantDbName> <hotelTransactionId> --apply  (write)
// Permanent record per agent.md §13 — do not delete after running.
require("dotenv").config();
const mongoose = require("mongoose");
const HotelTransaction = require("../models/hotel/HotelTransaction");
const HotelBooking = require("../models/hotel/HotelBooking");
const BillSequence = require("../models/BillSequence");

async function main() {
  const [dbName, txId] = process.argv.slice(2);
  const apply = process.argv.includes("--apply");
  if (!dbName || !txId || !mongoose.isValidObjectId(txId)) {
    console.error("Usage: node assignMissingHotelBillNo.js <tenantDbName> <hotelTransactionId> [--apply]");
    process.exit(1);
  }
  await mongoose.connect(`${process.env.MONGO_BASE_URI}/${dbName}`, {
    authSource: process.env.MONGO_AUTH_SOURCE || "admin",
  });

  const tx = await HotelTransaction.findById(txId).select("billNo invoiceNumber guestName roomNumber totalAmount paidAt").lean();
  if (!tx) throw new Error("Bill not found");
  if (String(tx.billNo || "").trim()) throw new Error(`Bill already has a number: ${tx.billNo} — nothing to do`);

  // Same FY + counter id as nextHotelBillNo (current FY, "htl_<yy>").
  const now = new Date();
  const fyStart = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  const docId = `htl_${String(fyStart).slice(-2)}`;

  // Prefix + FY label exactly as already printed on this FY's bills (tenant config lives in the
  // admin DB, so read it off the latest real number instead of guessing).
  const latest = await HotelTransaction.findOne({ billNo: /^.+\/.+\/\d+$/ }).sort({ createdAt: -1 }).select("billNo").lean();
  if (!latest) throw new Error("No existing numbered hotel bill to take the prefix from");
  const m = /^(.+)\/([^/]+)\/(\d+)$/.exec(latest.billNo);
  const [, prefix, fyLabel] = m;
  const series = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/${fyLabel}/(\\d+)$`);

  // Highest number already used in this series (settled bills + reserved Final-Bill drafts).
  const used = [
    ...(await HotelTransaction.find({ billNo: series }).select("billNo").lean()).map((d) => d.billNo),
    ...(await HotelBooking.find({ "billDraft.billNo": series }).select("billDraft.billNo").lean()).map((d) => d.billDraft.billNo),
  ];
  const maxUsed = used.reduce((mx, b) => Math.max(mx, Number(series.exec(b)[1])), 0);
  const seqDoc = await BillSequence.findById(docId).lean();
  const seq = seqDoc?.seq || 0;

  const fmt = (d) => (d ? new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—");
  console.log(`Bill: ${tx.invoiceNumber} | Room ${tx.roomNumber} | ${tx.guestName} | ₹${tx.totalAmount} | ${fmt(tx.paidAt)}`);
  console.log(`Series ${prefix}/${fyLabel}/ — counter ${docId} = ${seq}, highest number in use = ${maxUsed}`);
  if (seq < maxUsed) throw new Error("Counter is BEHIND numbers already issued — stopping, nothing written");

  if (!apply) {
    console.log(`DRY RUN — would assign ${prefix}/${fyLabel}/${String(seq + 1).padStart(3, "0")} (exact number decided at --apply; a checkout in between takes the next one)`);
    await mongoose.disconnect();
    return;
  }

  const doc = await BillSequence.findOneAndUpdate({ _id: docId }, { $inc: { seq: 1 } }, { new: true });
  const newNo = `${prefix}/${fyLabel}/${String(doc.seq).padStart(3, "0")}`;
  const clash = await HotelTransaction.exists({ billNo: newNo }) || await HotelBooking.exists({ "billDraft.billNo": newNo });
  if (clash) throw new Error(`${newNo} is already in use — stopping, bill NOT updated (that counter value is simply skipped)`);

  const r = await HotelTransaction.updateOne({ _id: tx._id, $or: [{ billNo: "" }, { billNo: null }] }, { $set: { billNo: newNo } }, { timestamps: false });
  console.log(r.modifiedCount === 1 ? `DONE — ${tx.invoiceNumber} is now ${newNo}` : "Bill was not updated (it got a number in the meantime) — nothing written");
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("ERROR:", err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
