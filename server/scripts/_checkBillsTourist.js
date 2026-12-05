// Throwaway diagnostic — inspect why SLGRES/26/3995 and SLGRES/26/4004 aren't appearing in the
// TOURIST party ledger for 2026-10-01. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NOS = ["SLGRES/26/3995", "SLGRES/26/4004"];

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const PosTransaction = conn.model("PosTransactions");
  const HotelTransaction = conn.model("HotelTransactions");

  for (const billNo of BILL_NOS) {
    const tx = await PosTransaction.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] }).lean();
    if (!tx) {
      console.log(`\n${billNo}: NOT FOUND in PosTransactions`);
      continue;
    }
    console.log(`\n${billNo}:`);
    console.log({
      _id: tx._id,
      status: tx.status,
      companyName: JSON.stringify(tx.companyName),
      custName: tx.custName,
      businessDate: tx.businessDate,
      paidAt: tx.paidAt,
      paymentMethod: tx.paymentMethod,
      splitPayments: tx.splitPayments,
      postToRoom: tx.postToRoom,
      settledViaHotel: tx.settledViaHotel,
      roomPostAmount: tx.roomPostAmount,
      totalPaid: tx.totalPaid,
      btcSettledAt: tx.btcSettledAt,
      roomSettledAt: tx.roomSettledAt,
      hotelBookingId: tx.hotelBookingId,
    });

    if (tx.hotelBookingId) {
      const claimer = await HotelTransaction.findOne({
        status: { $ne: "void" },
        $or: [
          { restaurantBillIds: tx._id },
          { otherServiceBillIds: tx._id },
          { banquetBillIds: tx._id },
        ],
      }).select("billNo invoiceNumber status companyName").lean();
      console.log("Claimed by hotel checkout:", claimer || null);
    }
  }

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
