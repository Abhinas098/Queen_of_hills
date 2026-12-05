// Throwaway diagnostic — party/company name (ledger) for each of the 21 settledBeforeParent-affected
// Sinclairs FO bills found in the 2026-11-20 audit. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const BILL_NOS = [
  "SLGFOM/26/1663", "SLGFOM/26/1672", "SLGFOM/26/1749", "SLGFOM/26/1995", "SLGFOM/26/2015",
  "SLGFOM/26/2033", "SLGFOM/26/2037", "SLGFOM/26/2038", "SLGFOM/26/2041", "SLGFOM/26/2252",
  "SLGFOM/26/2253", "SLGFOM/26/2259", "SLGFOM/26/2280", "SLGFOM/26/2281", "SLGFOM/26/2291",
  "SLGFOM/26/2297", "SLGFOM/26/2298", "SLGFOM/26/2301", "SLGFOM/26/2310", "SLGFOM/26/2331",
  "SLGFOM/26/2332",
];

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");

  const txs = await HotelTransaction.find({ $or: BILL_NOS.map((b) => ({ billNo: b })) })
    .select("billNo invoiceNumber companyName guestName businessDate").lean();

  const byBillNo = new Map(txs.map((t) => [t.billNo || t.invoiceNumber, t]));
  for (const billNo of BILL_NOS) {
    const t = byBillNo.get(billNo);
    if (!t) { console.log(`${billNo}: NOT FOUND`); continue; }
    console.log(`${billNo} (${t.businessDate}) — ${t.companyName || t.guestName || "—"}`);
  }

  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
