// One-off — set companyName = "TOURIST" for specific bills, per user instruction 2026-10-30.
// SLGRES/26/4225 (PosTransaction), SLGFOM/26/2131 (HotelTransaction). Sinclairs tenant only.
// Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const CANONICAL = "TOURIST";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const PosTransaction   = conn.model("PosTransactions");
  const HotelTransaction = conn.model("HotelTransactions");

  const resRes = await PosTransaction.findOne({ $or: [{ billNo: "SLGRES/26/4225" }, { invoiceNumber: "SLGRES/26/4225" }] });
  if (!resRes) {
    console.log("SLGRES/26/4225: NOT FOUND");
  } else {
    console.log(`SLGRES/26/4225: before companyName = ${JSON.stringify(resRes.companyName)}`);
    resRes.companyName = CANONICAL;
    await resRes.save();
    console.log(`SLGRES/26/4225: after companyName = ${JSON.stringify(resRes.companyName)}`);
  }

  const fomRes = await HotelTransaction.findOne({ $or: [{ billNo: "SLGFOM/26/2131" }, { invoiceNumber: "SLGFOM/26/2131" }] });
  if (!fomRes) {
    console.log("SLGFOM/26/2131: NOT FOUND");
  } else {
    console.log(`SLGFOM/26/2131: before companyName = ${JSON.stringify(fomRes.companyName)}`);
    fomRes.companyName = CANONICAL;
    await fomRes.save();
    console.log(`SLGFOM/26/2131: after companyName = ${JSON.stringify(fomRes.companyName)}`);
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
