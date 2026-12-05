// One-off — fix-up for SLGMIS/26/506: paymentMethod/splitPayments were already set to the cash
// 993 + card 4257 split (_splitPaymentMis506.js), but settledMethod was left stale at "card" — the
// register/export's effectiveMethod() prefers settledMethod over paymentMethod
// (AllBillingRegister.jsx:89), so the Card column was still showing the full total (5250) instead
// of the split leg (4257). Sets settledMethod to "split" to match, same convention
// hotelBillingController's own settle flow uses (tx.settledMethod = pm). Sinclairs tenant only.
// Delete after use (agent.md §13).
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

  console.log(`${BILL_NO}: before settledMethod = ${JSON.stringify(tx.settledMethod)}`);
  tx.settledMethod = "split";
  await tx.save();
  console.log(`${BILL_NO}: after settledMethod = ${JSON.stringify(tx.settledMethod)}`);
  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
