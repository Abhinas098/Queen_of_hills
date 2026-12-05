// One-off — set Payment Receipt Date (paidAt) to 2026-10-13 for 8 bills, per user instruction
// 2026-10-30. IST-safe (same logic as _setReceiptDate.js): converts to IST wall-clock, swaps only
// the calendar date, converts back. Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const NEW_DATE = { year: 2026, month: 10, day: 13 };
const BILL_NOS = [
  "SLGFOM/26/2099",
  "SLGRES/26/4126",
  "SLGRES/26/4170",
  "SLGRES/26/4171",
  "SLGRES/26/4173",
  "SLGRES/26/4185",
  "SLGBAR/26/543",
  "SLGBAR/26/544",
];

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function withNewIstDate(oldDate, year, month, day) {
  const istMs = new Date(oldDate).getTime() + IST_OFFSET_MS;
  const ist = new Date(istMs);
  const newIst = new Date(Date.UTC(
    year, month - 1, day,
    ist.getUTCHours(), ist.getUTCMinutes(), ist.getUTCSeconds(), ist.getUTCMilliseconds()
  ));
  return new Date(newIst.getTime() - IST_OFFSET_MS);
}

function modelForBillNo(conn, billNo) {
  if (billNo.startsWith("SLGFOM")) return conn.model("HotelTransactions");
  if (billNo.startsWith("SLGMIS")) return conn.model("HotelWalkInTransactions");
  if (billNo.startsWith("SLGRES") || billNo.startsWith("SLGBAR")) return conn.model("PosTransactions");
  throw new Error(`Unrecognized bill-number prefix: ${billNo}`);
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);

  for (const billNo of BILL_NOS) {
    const Model = modelForBillNo(conn, billNo);
    const tx = await Model.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] });
    if (!tx) { console.log(`${billNo}: NOT FOUND`); continue; }
    const before = tx.paidAt;
    tx.paidAt = withNewIstDate(tx.paidAt, NEW_DATE.year, NEW_DATE.month, NEW_DATE.day);
    const beforeIst = before ? new Date(before.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16) + ' IST' : null;
    const afterIst = new Date(tx.paidAt.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16) + ' IST';
    await tx.save();
    console.log(`${billNo}: before = ${beforeIst}  after = ${afterIst}`);
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
