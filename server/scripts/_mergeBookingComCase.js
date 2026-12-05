// One-off — merge the "BOOKING.COM" companyName duplicate into "Booking.com" (canonical spelling,
// per user instruction 2026-10-30) across every collection that stores companyName, plus the
// Company Master. Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const CANONICAL = "Booking.com";
const DUPE_RX = /^booking\.com$/i;

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);

  const HotelCompany = conn.model("HotelCompanies");
  const del = await HotelCompany.deleteOne({ name: "BOOKING.COM" });
  console.log(`Company Master: deleted "BOOKING.COM" duplicate = ${del.deletedCount}`);
  const upsertCanonical = await HotelCompany.updateOne(
    { name: CANONICAL },
    { $setOnInsert: { name: CANONICAL, active: true } },
    { upsert: true }
  );
  console.log(`Company Master: ensured "${CANONICAL}" exists = ${JSON.stringify(upsertCanonical)}`);

  const sources = [
    ["HotelBookings", conn.model("HotelBookings")],
    ["HotelTransactions", conn.model("HotelTransactions")],
    ["PosTransactions", conn.model("PosTransactions")],
    ["HotelWalkInTransactions", conn.model("HotelWalkInTransactions")],
    ["BanquetReservations", conn.model("BanquetReservations")],
  ];
  for (const [label, Model] of sources) {
    const res = await Model.updateMany({ companyName: DUPE_RX }, { $set: { companyName: CANONICAL } });
    console.log(`${label}: matched ${res.matchedCount}, modified ${res.modifiedCount}`);
  }

  console.log("Done.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
