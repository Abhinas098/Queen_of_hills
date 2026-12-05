// One-off — set Payment Receipt Date (paidAt) to 2026-10-05 for SLGFOM/26/2029, per user
// instruction 2026-10-30. Keeps original time-of-day, only the calendar date changes.
// Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGFOM/26/2029";
const NEW_DATE = { year: 2026, month: 9, day: 5 }; // month is 0-indexed -> October

function withNewDate(oldDate) {
  const next = new Date(oldDate);
  next.setUTCFullYear(NEW_DATE.year, NEW_DATE.month, NEW_DATE.day);
  return next;
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] });
  if (!tx) { console.log(`${BILL_NO}: NOT FOUND`); process.exit(0); }

  const before = tx.paidAt;
  tx.paidAt = withNewDate(tx.paidAt);
  await tx.save();
  console.log(`${BILL_NO}: paidAt before = ${before?.toISOString()}  after = ${tx.paidAt.toISOString()}`);
  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
