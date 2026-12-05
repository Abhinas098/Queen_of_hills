// Throwaway diagnostic — re-verify SLGFOM/26/2085's paidAt (Payment Receipt Date) in IST, to
// confirm the earlier fix stuck. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGFOM/26/2085";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] }).lean();
  if (!tx) { console.log(`${BILL_NO}: NOT FOUND`); process.exit(0); }
  const istStr = tx.paidAt ? new Date(tx.paidAt.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16) + ' IST' : null;
  console.log(`${BILL_NO}: paidAt = ${tx.paidAt?.toISOString()}  (${istStr})`);

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
