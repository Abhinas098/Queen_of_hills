// Throwaway diagnostic — SLGFOM/26/2037 Grand Total check (Room 4,410 + Restaurant 419 shown, but
// Grand Total prints 4,410). Same question as SLGFOM/26/2033: was the restaurant bill actually
// folded into totalAmount, or collected/paid separately? Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");
  const PosTransaction   = conn.model("PosTransactions");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: "SLGFOM/26/2037" }, { invoiceNumber: "SLGFOM/26/2037" }] }).lean();
  if (!tx) { console.log("SLGFOM/26/2037: NOT FOUND"); process.exit(0); }
  console.log("SLGFOM/26/2037:");
  console.log({
    _id: tx._id,
    status: tx.status,
    totalAmount: tx.totalAmount,
    totalPaid: tx.totalPaid,
    paymentMethod: tx.paymentMethod,
    splitPayments: tx.splitPayments,
    restaurantBillIds: tx.restaurantBillIds,
    pendingRestaurantBillIds: tx.pendingRestaurantBillIds,
    businessDate: tx.businessDate,
    companyName: tx.companyName,
  });

  const res = await PosTransaction.findOne({ $or: [{ billNo: "SLGRES/26/4044" }, { invoiceNumber: "SLGRES/26/4044" }] }).lean();
  if (!res) { console.log("SLGRES/26/4044: NOT FOUND"); process.exit(0); }
  console.log("\nSLGRES/26/4044:");
  console.log({
    _id: res._id,
    status: res.status,
    totalPaid: res.totalPaid,
    roomPostAmount: res.roomPostAmount,
    paymentMethod: res.paymentMethod,
    splitPayments: res.splitPayments,
    postToRoom: res.postToRoom,
    settledViaHotel: res.settledViaHotel,
    hotelBookingId: res.hotelBookingId,
    businessDate: res.businessDate,
    companyName: res.companyName,
  });

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
