// One-off — correct SLGFOM/26/2007's Bill Date (businessDate) from 2026-09-30 to 2026-10-01, per
// user instruction 2026-10-30 (stay was Arrival 01 Oct / Departure 01 Oct, 1 night — Bill Date was
// off by one day). Mirrors the audit fields hotelBillingController's own Bill Date correction
// endpoint sets (businessDateChangeReason/By/At). Sinclairs tenant only. Delete after use
// (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NO = "SLGFOM/26/2007";
const NEW_BUSINESS_DATE = "2026-10-01";
const REASON = "Bill Date corrected to match stay date (Arrival/Departure 01 Oct) — user request 2026-10-30";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const tx = await HotelTransaction.findOne({ $or: [{ billNo: BILL_NO }, { invoiceNumber: BILL_NO }] });
  if (!tx) {
    console.log(`${BILL_NO}: NOT FOUND`);
    process.exit(0);
  }
  console.log(`${BILL_NO}: before businessDate = ${JSON.stringify(tx.businessDate)}`);
  if (tx.businessDate === NEW_BUSINESS_DATE) {
    console.log("Already correct — no change needed.");
    process.exit(0);
  }
  tx.businessDate = NEW_BUSINESS_DATE;
  await tx.save();
  console.log(`${BILL_NO}: after businessDate = ${JSON.stringify(tx.businessDate)}`);
  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
