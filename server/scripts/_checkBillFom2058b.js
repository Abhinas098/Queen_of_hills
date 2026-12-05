// Throwaway diagnostic — follow-up on SLGFOM/26/2058: Extra Bed breakdown in Day End buckets by
// arrivalDate, not businessDate, and skips isMergedBill. Check both. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGFOM/26/2058";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] }).lean();
  if (!tx) { console.log(`${BILL_NO}: NOT FOUND`); process.exit(0); }
  console.log(`${BILL_NO}:`);
  console.log({
    arrivalDate: tx.arrivalDate,
    isMergedBill: tx.isMergedBill,
    businessDate: tx.businessDate,
    extraBedAmount: tx.extraBedAmount,
    booking: tx.booking,
    mergedBookings: tx.mergedBookings,
  });

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
