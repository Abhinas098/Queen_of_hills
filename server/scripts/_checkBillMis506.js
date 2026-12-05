// Throwaway diagnostic — check SLGMIS/26/506's current amount/payment fields before converting it
// to a split payment (cash 993 + card 4257). Delete after use (agent.md §13).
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
    _id: tx._id,
    status: tx.status,
    totalAmount: tx.totalAmount,
    totalPaid: tx.totalPaid,
    paymentMethod: tx.paymentMethod,
    splitPayments: tx.splitPayments,
    businessDate: tx.businessDate,
    paidAt: tx.paidAt,
  });
  console.log(`\ncash 993 + card 4257 = ${993 + 4257} — matches totalAmount? ${(993 + 4257) === Number(tx.totalAmount)}`);

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
