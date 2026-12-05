// One-off, reusable for this session — set Payment Receipt Date (paidAt) for a single bill to a
// given IST calendar date, keeping its original IST time-of-day. Auto-picks the model from the
// bill-number prefix:
//   SLGFOM -> HotelTransaction, SLGRES/SLGBAR -> PosTransaction, SLGMIS -> HotelWalkInTransaction
// Usage: node scripts/_setReceiptDate.js <billNo> <YYYY-MM-DD>
//
// IST-safe (2026-10-30 fix) — the naive version of this script set the UTC date directly, which is
// wrong whenever the stored time-of-day crosses the UTC/IST day boundary (IST = UTC+5:30, so any
// paidAt with UTC clock >= 18:30 is already the NEXT day in IST — e.g. 2026-10-09T18:30:00.000Z is
// IST 2026-10-10T00:00:00). Confirmed live: SLGFOM/26/2085's paidAt was 2026-10-09T18:30:00.000Z
// (IST 10 Oct midnight); setting the UTC date straight to 11 Oct produced 2026-10-11T18:30:00.000Z,
// which is IST 12 Oct — one day off from what was asked. This version converts the ORIGINAL paidAt
// to its IST wall-clock time first, swaps only the calendar date on that IST wall-clock, then
// converts back to UTC for storage — so the IST date actually matches what was requested.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function withNewIstDate(oldDate, year, month, day) {
  const istMs = new Date(oldDate).getTime() + IST_OFFSET_MS;
  const ist = new Date(istMs); // wall-clock IST fields, read via UTC getters on this shifted value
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
  const [billNo, dateStr] = process.argv.slice(2);
  if (!billNo || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr || "")) {
    console.error("Usage: node scripts/_setReceiptDate.js <billNo> <YYYY-MM-DD>");
    process.exit(1);
  }
  const [year, month, day] = dateStr.split("-").map(Number);

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const Model = modelForBillNo(conn, billNo);

  const tx = await Model.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] });
  if (!tx) { console.log(`${billNo}: NOT FOUND`); process.exit(0); }

  const before = tx.paidAt;
  tx.paidAt = withNewIstDate(tx.paidAt, year, month, day);
  const beforeIst = before ? new Date(before.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16) + ' IST' : null;
  const afterIst = new Date(tx.paidAt.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16) + ' IST';
  await tx.save();
  console.log(`${billNo}: paidAt before = ${before?.toISOString()} (${beforeIst})  after = ${tx.paidAt.toISOString()} (${afterIst})`);
  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
