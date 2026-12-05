// One-off — set payment-receipt date to 2026-10-11 for 7 bills.
// Checks each bill's actual settlement state first: if it's a room-posted bill that's been
// settled (settledViaHotel/roomSettledAt present), the real "payment receipt date" field is
// roomSettledAt; otherwise (direct-paid bill) it's paidAt. Refuses to touch a bill that's still
// Due (postToRoom && !settledViaHotel) — there's no real receipt yet to date.
// IST-safe (same logic as _setReceiptDate.js's 2026-10-30 fix): converts to IST wall-clock, swaps
// only the calendar date, converts back — keeps each bill's original time-of-day.
// All 7 are SLGRES/SLGBAR -> PosTransaction. Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const NEW_DATE = { year: 2026, month: 10, day: 11 };
const BILL_NOS = [
  "SLGRES/26/4169",
  "SLGBAR/26/538",
  "SLGBAR/26/537",
  "SLGBAR/26/536",
  "SLGRES/26/4153",
  "SLGRES/26/4152",
  "SLGBAR/26/535",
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

function istDateStr(d) {
  return d ? new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10) : null;
}

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const PosTransaction = conn.model("PosTransactions");

  for (const billNo of BILL_NOS) {
    const tx = await PosTransaction.findOne({ $or: [{ billNo }, { invoiceNumber: billNo }] });
    if (!tx) { console.log(`${billNo}: NOT FOUND`); continue; }

    if (tx.postToRoom && !tx.settledViaHotel) {
      console.log(`${billNo}: STILL DUE (postToRoom, not settled) — refusing to set a receipt date; nothing's actually been paid yet. Skipped.`);
      continue;
    }

    const field = tx.postToRoom ? "roomSettledAt" : "paidAt";
    const before = tx[field];
    if (!before) {
      console.log(`${billNo}: ${field} not set — nothing to shift. Skipped.`);
      continue;
    }
    tx[field] = withNewIstDate(before, NEW_DATE.year, NEW_DATE.month, NEW_DATE.day);
    await tx.save();
    console.log(`${billNo}: field=${field}  IST date before = ${istDateStr(before)}  after = ${istDateStr(tx[field])}`);
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
