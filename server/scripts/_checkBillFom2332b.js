// Throwaway diagnostic — SLGFOM/26/2332 shows 32,665 live, but the stored restaurantBillIds (8
// bills, 15,960) + otherServiceBillIds (9,975) only account for 25,935 subtracted (61,215-25,935=
// 35,280). 61,215-32,665=28,550 subtracted — 2,615 extra. Checking if an auto-discovered bundled
// bill (same booking, postToRoom+settledViaHotel+ROOM_CHARGED, NOT in stored restaurantBillIds) is
// the source — same auto-discovery the real controller's restDocs query performs via its $or clause.
// Delete after use (agent.md §13).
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

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: "SLGFOM/26/2332" }, { invoiceNumber: "SLGFOM/26/2332" }] })
    .select("billNo totalAmount paidAt booking mergedBookings restaurantBillIds").lean();
  console.log("booking:", String(tx.booking), "mergedBookings:", (tx.mergedBookings || []).map(String));
  const storedIds = (tx.restaurantBillIds || []).map(String);
  console.log("stored restaurantBillIds:", storedIds);

  const ROOM_CHARGED = { $or: [{ paymentMethod: 'room' }, { paymentMethod: 'split', 'splitPayments.method': 'room' }] };
  const allRoomCharged = await PosTransaction.find({
    hotelBookingId: { $in: [tx.booking, ...(tx.mergedBookings || [])] },
    postToRoom: true,
    settledViaHotel: true,
    status: { $ne: 'void' },
    ...ROOM_CHARGED,
  }).select("billNo invoiceNumber totalPaid roomPostAmount paymentMethod roomSettledAt").lean();

  console.log("\nAll room-charged bills for this booking (auto-discovery query):");
  allRoomCharged.forEach((b) => {
    const inStored = storedIds.includes(String(b._id));
    console.log({ billNo: b.billNo || b.invoiceNumber, amount: b.roomPostAmount || b.totalPaid, inStored });
  });

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
