// Throwaway diagnostic — re-check SLGMIS/26/506 after the split-payment script, including
// settledMethod (not fetched by the first diagnostic), since the register still shows "CARD" and
// the old total instead of the cash/card split. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGMIS/26/506";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");

  const tx = await HotelWalkInTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] }).lean();
  if (!tx) { console.log(`${BILL_NO}: NOT FOUND`); process.exit(0); }
  console.log(`${BILL_NO}:`);
  console.log({
    status: tx.status,
    totalAmount: tx.totalAmount,
    totalPaid: tx.totalPaid,
    paymentMethod: tx.paymentMethod,
    settledMethod: tx.settledMethod,
    settled: tx.settled,
    settledAt: tx.settledAt,
    splitPayments: tx.splitPayments,
    cardDetails: tx.cardDetails,
  });

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
