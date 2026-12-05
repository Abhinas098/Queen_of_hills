// Backfill script (2026-09-24) — permanent per agent.md §13.
// Fixes all existing WBTDCL-synced bookings in place using the raw WBTDCL payload already stored
// in externalRef.raw. Patches: gender (lowercase → Title case), idType (e.g. "Voter ID Card" →
// "Voter ID"), idNumber, roomCount, and resId (BookingKey "BK26..." → BookingNo-derived "BK260...").
//
// Safe to run multiple times — each booking is only updated if at least one field needs changing.
// Does NOT touch room assignments, rate periods, billing, or any field staff may have edited.
//
// Usage:
//   node server/scripts/backfillWbtdclBookings.js --tenant=<tenantId>
require("dotenv").config();

const { normalizeRow } = require("../utils/bookingChannelProviders/wbtdcl");

async function run() {
  const tenantArg = process.argv.find((a) => a.startsWith("--tenant="));
  if (!tenantArg) {
    console.error("Usage: node server/scripts/backfillWbtdclBookings.js --tenant=<tenantId>");
    process.exit(1);
  }
  const tenantId = tenantArg.split("=")[1].toLowerCase().trim();

  const { connectAdminDB, getTenantModel } = require("../config/adminDb");
  const { getTenantDB } = require("../config/tenantDb");

  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenant = await Tenant.findOne({ tenantId }).lean();
  if (!tenant) { console.error(`Tenant "${tenantId}" not found`); process.exit(1); }

  const conn = await getTenantDB(tenant);
  const HotelBooking = conn.model("HotelBookings");

  const bookings = await HotelBooking.find({ "externalRef.channel": "wbtdcl" })
    .select("_id resId gender idType idNumber pax roomCount billingInstructions specialInstructions externalRef")
    .lean();

  console.log(`Found ${bookings.length} WBTDCL bookings for tenant "${tenantId}"`);

  let updated = 0, skipped = 0;

  for (const b of bookings) {
    const raw = b.externalRef?.raw;
    if (!raw) { console.log(`  SKIP ${b._id} — no raw data stored`); skipped++; continue; }

    let n;
    try { n = normalizeRow(raw); } catch (e) { console.log(`  SKIP ${b._id} — normalizeRow failed: ${e.message}`); skipped++; continue; }

    const patch = {};
    const correctResId = n.displayRef || n.externalId;
    if (correctResId && b.resId !== correctResId) patch.resId = correctResId;
    if (n.gender && b.gender !== n.gender) patch.gender = n.gender;
    if (n.idType && b.idType !== n.idType) patch.idType = n.idType;
    if (n.idNumber && b.idNumber !== n.idNumber) patch.idNumber = n.idNumber;
    if (n.pax && b.pax !== n.pax) patch.pax = n.pax;
    if (n.roomCount && b.roomCount !== n.roomCount) patch.roomCount = n.roomCount;
    if (b.billingInstructions !== n.billingInstructionsNote) patch.billingInstructions = n.billingInstructionsNote || "";
    if (b.specialInstructions && b.specialInstructions.startsWith("WBTDCL booking ")) patch.specialInstructions = "";

    if (Object.keys(patch).length === 0) { skipped++; continue; }

    await HotelBooking.updateOne(
      { _id: b._id },
      {
        $set: patch,
        $push: { editLog: { at: new Date(), by: "WBTDCL Backfill", source: "system", summary: `Backfill 2026-09-24 (pass 2): patched ${Object.keys(patch).join(", ")}` } },
      }
    );
    console.log(`  UPDATED ${b._id} (${b.resId || "no resId"}): ${JSON.stringify(patch)}`);
    updated++;
  }

  console.log(`\nDone — ${updated} updated, ${skipped} skipped`);
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
