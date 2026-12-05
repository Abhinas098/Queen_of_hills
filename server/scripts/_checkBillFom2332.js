// Throwaway diagnostic — SLGFOM/26/2332 mismatch: Billing Register shows Room=35,280 (correct,
// confirmed: 61,215 - 15,960 restaurant - 9,975 other-services = 35,280), but Party Ledger (after
// the 2026-11-20 isStillOnRoom fix) reportedly shows 32,665 — a further 2,615 unexplained.
// My earlier verify script (_verifyPartyLedgerFix2026-11-20.js) only recomputed the restaurant
// bundle, never otherServiceBillIds/banquetBillIds — need the FULL picture here. Delete after use
// (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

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
  const HotelTransaction       = conn.model("HotelTransactions");
  const PosTransaction         = conn.model("PosTransactions");
  const BanquetReservation     = conn.model("BanquetReservations");
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: "SLGFOM/26/2332" }, { invoiceNumber: "SLGFOM/26/2332" }] }).lean();
  console.log("totalAmount:", tx.totalAmount, "paidAt:", tx.paidAt);
  console.log("restaurantBillIds:", (tx.restaurantBillIds || []).length);
  console.log("banquetBillIds:", (tx.banquetBillIds || []).length);
  console.log("otherServiceBillIds:", (tx.otherServiceBillIds || []).length);

  let restSum = 0;
  const restIds = (tx.restaurantBillIds || []).map(String);
  if (restIds.length) {
    const bills = await PosTransaction.find({ _id: { $in: restIds } })
      .select("billNo invoiceNumber totalPaid roomPostAmount paymentMethod splitPayments settledViaHotel roomSettledAt").lean();
    console.log("\nRestaurant bundled bills:");
    bills.forEach((b) => {
      const amt = num(b.roomPostAmount) || num(b.totalPaid);
      const excluded = b.settledViaHotel && !isStillOnRoom(b.paymentMethod, b.splitPayments) && settledBeforeParent(b.roomSettledAt, tx.paidAt);
      if (!excluded) restSum += amt;
      console.log({ billNo: b.billNo || b.invoiceNumber, amt, paymentMethod: b.paymentMethod, settledViaHotel: b.settledViaHotel, roomSettledAt: b.roomSettledAt, excluded });
    });
  }

  let banqSum = 0;
  const banqIds = (tx.banquetBillIds || []).map(String);
  if (banqIds.length) {
    const bills = await BanquetReservation.find({ _id: { $in: banqIds } })
      .select("billNumber reservationId billFinalAmount billPaymentMethod billSplitPayments billSettledViaHotel billPaidAt").lean();
    console.log("\nBanquet bundled bills:");
    bills.forEach((b) => {
      const amt = num(b.billFinalAmount);
      const excluded = b.billSettledViaHotel && !isStillOnRoom(b.billPaymentMethod, b.billSplitPayments) && settledBeforeParent(b.billPaidAt, tx.paidAt);
      if (!excluded) banqSum += amt;
      console.log({ billNo: b.billNumber || b.reservationId, amt, billPaymentMethod: b.billPaymentMethod, billSettledViaHotel: b.billSettledViaHotel, billPaidAt: b.billPaidAt, excluded });
    });
  }

  let otherSum = 0;
  const otherIds = (tx.otherServiceBillIds || []).map(String);
  if (otherIds.length) {
    const bills = await HotelWalkInTransaction.find({ _id: { $in: otherIds } })
      .select("billNo invoiceNumber totalAmount totalPaid").lean();
    console.log("\nOther-service bundled bills (always subtracted, unconditional):");
    bills.forEach((b) => {
      const amt = num(b.totalAmount) || num(b.totalPaid);
      otherSum += amt;
      console.log({ billNo: b.billNo || b.invoiceNumber, amt });
    });
  }

  const bundledSum = restSum + banqSum + otherSum;
  const roomOnly = Math.max(0, num(tx.totalAmount) - bundledSum);
  console.log(`\nrestSum=${restSum}  banqSum=${banqSum}  otherSum=${otherSum}  bundledSum=${bundledSum}`);
  console.log(`NEW ROOM SALES (full recompute) = ${roomOnly}`);

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
