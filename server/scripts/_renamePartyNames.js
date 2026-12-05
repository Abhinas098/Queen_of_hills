// One-off — rename two parties in Party Ledger (companyName field) across bill models.
// PRATUL KUMAR MONDAL -> Ideal Leisure Holiday
// Rana Majumdar -> Srk Media & Advertising
// Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const RENAMES = [
  { from: "PRATUL KUMAR MONDAL", to: "Ideal Leisure Holiday" },
  { from: "Rana Majumdar", to: "Srk Media & Advertising" },
];

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);
  const HotelTransaction = conn.model("HotelTransactions");
  const PosTransaction = conn.model("PosTransactions");
  const HotelWalkInTransaction = conn.model("HotelWalkInTransactions");
  const BanquetReservation = conn.model("BanquetReservations");

  for (const { from, to } of RENAMES) {
    const rx = new RegExp(`^${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    for (const Model of [HotelTransaction, PosTransaction, HotelWalkInTransaction, BanquetReservation]) {
      const res = await Model.updateMany({ companyName: rx }, { $set: { companyName: to } });
      console.log(`${Model.modelName}.companyName: "${from}" -> "${to}": matched ${res.matchedCount}, modified ${res.modifiedCount}`);
    }
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
