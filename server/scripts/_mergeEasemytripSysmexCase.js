// One-off — merge two more party duplicates (2026-10-30, same request as Booking.com):
//   "EASEMYTRIP.COM"              -> "Easemytrip.com"            (case variant)
//   "SYSMEX INDIA PRIVATE LTD"    -> "SYSMEX INDIA PRIVATE LIMITED" (abbreviation variant)
// Sinclairs tenant only. Delete after use (agent.md §13).
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");

const MERGES = [
  { rx: /^easemytrip\.com$/i, canonical: "Easemytrip.com" },
  { rx: /^sysmex india private (ltd\.?|limited)$/i, canonical: "SYSMEX INDIA PRIVATE LIMITED" },
];

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ domain: /sinclair/i }).lean();
  if (!tenant) throw new Error("Sinclairs tenant not found");

  const conn = await getTenantDB(tenant);

  const HotelCompany = conn.model("HotelCompanies");
  const sources = [
    ["HotelBookings", conn.model("HotelBookings")],
    ["HotelTransactions", conn.model("HotelTransactions")],
    ["PosTransactions", conn.model("PosTransactions")],
    ["HotelWalkInTransactions", conn.model("HotelWalkInTransactions")],
    ["BanquetReservations", conn.model("BanquetReservations")],
  ];

  for (const { rx, canonical } of MERGES) {
    console.log(`\n== Merging into "${canonical}" ==`);

    const dupes = await HotelCompany.find({ $and: [{ name: rx }, { name: { $ne: canonical } }] }).lean();
    for (const d of dupes) {
      const del = await HotelCompany.deleteOne({ _id: d._id });
      console.log(`Company Master: deleted "${d.name}" duplicate = ${del.deletedCount}`);
    }
    const upsertCanonical = await HotelCompany.updateOne(
      { name: canonical },
      { $setOnInsert: { name: canonical, active: true } },
      { upsert: true }
    );
    console.log(`Company Master: ensured "${canonical}" exists = ${JSON.stringify(upsertCanonical)}`);

    for (const [label, Model] of sources) {
      const res = await Model.updateMany({ companyName: rx }, { $set: { companyName: canonical } });
      console.log(`${label}: matched ${res.matchedCount}, modified ${res.modifiedCount}`);
    }
  }

  console.log("\nDone.");
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
