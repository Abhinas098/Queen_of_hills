// Throwaway diagnostic — verify the 2026-11-20 partyLedgerController.js isStillOnRoom fix:
// recomputes ROOM SALES (old logic vs new logic) for the 11 confirmed-bug Sinclairs FO bills.
// Read-only — does not call the controller, just re-derives both numbers from raw data so you can
// confirm the new figure before trusting the live UI. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NOS = [
  "SLGFOM/26/1663", "SLGFOM/26/1672", "SLGFOM/26/1749", "SLGFOM/26/1995", "SLGFOM/26/2015",
  "SLGFOM/26/2038", "SLGFOM/26/2252", "SLGFOM/26/2253", "SLGFOM/26/2259", "SLGFOM/26/2331",
  "SLGFOM/26/2332",
];

function num(v) { return Number(v) || 0; }
function isStillOnRoom(paymentMethod, splitPayments) {
  const pm = String(paymentMethod || "").toLowerCase();
  if (pm === "room") return true;
  if (pm === "split") return (splitPayments || []).some((p) => String(p.method || "").toLowerCase() === "room");
  return false;
}
function settledBeforeParent(settledAt, paidAt) {
  return !!(settledAt && paidAt && new Date(settledAt) < new Date(paidAt));
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");
  const PosTransaction   = conn.model("PosTransactions");

  for (const billNo of BILL_NOS) {
    const tx = await HotelTransaction.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] })
      .select("billNo totalAmount paidAt restaurantBillIds").lean();
    if (!tx) { console.log(`${billNo}: NOT FOUND`); continue; }

    const restIds = (tx.restaurantBillIds || []).map(String);
    const bills = restIds.length
      ? await PosTransaction.find({ _id: { $in: restIds } })
          .select("billNo invoiceNumber totalPaid roomPostAmount paymentMethod splitPayments settledViaHotel roomSettledAt").lean()
      : [];

    let oldSum = 0;
    let newSum = 0;
    for (const b of bills) {
      const amt = num(b.roomPostAmount) || num(b.totalPaid);
      const oldExcluded = b.settledViaHotel && settledBeforeParent(b.roomSettledAt, tx.paidAt);
      const newExcluded = b.settledViaHotel && !isStillOnRoom(b.paymentMethod, b.splitPayments) && settledBeforeParent(b.roomSettledAt, tx.paidAt);
      if (!oldExcluded) oldSum += amt;
      if (!newExcluded) newSum += amt;
    }

    const oldRoomOnly = Math.max(0, num(tx.totalAmount) - oldSum);
    const newRoomOnly = Math.max(0, num(tx.totalAmount) - newSum);
    console.log(`${billNo}: totalAmount=${tx.totalAmount}  OLD ROOM SALES=${oldRoomOnly}  NEW ROOM SALES=${newRoomOnly}`);
  }

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
