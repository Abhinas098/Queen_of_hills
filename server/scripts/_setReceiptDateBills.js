// One-off — set Payment Receipt Date (paidAt) to 2026-10-02 for 4 bills, per user instruction
// 2026-10-30. Keeps each bill's original time-of-day, only the calendar date changes.
// SLGMIS/26/506 -> HotelWalkInTransaction, SLGRES/26/4025, /4013, /4012 -> PosTransaction.
// Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const NEW_DATE = { year: 2026, month: 9, day: 2 }; // month is 0-indexed -> October

function withNewDate(oldDate) {
  const d = new Date(oldDate);
  const next = new Date(d);
  next.setUTCFullYear(NEW_DATE.year, NEW_DATE.month, NEW_DATE.day);
  return next;
}

async function setPaidAt(Model, billNo, label) {
  const tx = await Model.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] });
  if (!tx) {
    console.log(`${billNo}: NOT FOUND in ${label}`);
    return;
  }
  const before = tx.paidAt;
  tx.paidAt = withNewDate(tx.paidAt);
  await tx.save();
  console.log(`${billNo}: paidAt before = ${before?.toISOString()}  after = ${tx.paidAt.toISOString()}`);
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");
  const PosTransaction = conn.model("PosTransactions");

  await setPaidAt(HotelWalkInTransaction, "SLGMIS/26/506", "HotelWalkInTransactions");
  await setPaidAt(PosTransaction, "SLGRES/26/4025", "PosTransactions");
  await setPaidAt(PosTransaction, "SLGRES/26/4013", "PosTransactions");
  await setPaidAt(PosTransaction, "SLGRES/26/4012", "PosTransactions");

  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
