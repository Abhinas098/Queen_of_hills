// One-off — convert SLGMIS/26/506 from paymentMethod 'room' to a split payment (cash 993 + card
// 4257 = 5250, matches totalAmount, verified via _checkBillMis506.js). Only touches paymentMethod
// and splitPayments, per user instruction 2026-10-30. Sinclairs tenant only. Delete after use
// (agent.md §13).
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

  const tx = await HotelWalkInTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] });
  if (!tx) { console.log(`${BILL_NO}: NOT FOUND`); process.exit(0); }

  console.log(`${BILL_NO}: before paymentMethod = ${JSON.stringify(tx.paymentMethod)}, splitPayments = ${JSON.stringify(tx.splitPayments)}`);
  tx.paymentMethod = "split";
  tx.splitPayments = [
    { method: "cash", amount: 993 },
    { method: "card", amount: 4257 },
  ];
  await tx.save();
  console.log(`${BILL_NO}: after paymentMethod = ${JSON.stringify(tx.paymentMethod)}, splitPayments = ${JSON.stringify(tx.splitPayments)}`);
  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
