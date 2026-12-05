// One-time backfill (2026-08-27) — run BEFORE/immediately after deploying the
// restaurantInventoryEnabled tenant flag.
//   node server/scripts/backfillRestaurantInventoryEnabled.js
//
// Why this is needed: /inventory (Purchase/Receipt Note, and now the Store/Allotment/Consumption
// tabs) used to be gated only by the "restaurant" plan module. It is now gated by a NEW,
// independent per-tenant switch (restaurantInventoryEnabled, default false — see
// tenantModel.js / tenantResolver.js / brain.md §23.7) so a Super Admin can grant it per company.
// Defaulting every tenant to false would silently take Inventory away from every existing
// restaurant-plan company that already relies on it (real Receipt Note purchase records already
// exist for some of them). This backfill preserves today's behavior for existing tenants by
// turning the new switch ON for every tenant that already has "restaurant" in modules[] — i.e.
// every tenant that can see /inventory today keeps seeing it after this deploy. Brand-new
// tenants provisioned after this point default to OFF and need an explicit Super Admin opt-in
// (Create/Edit Company → "Restaurant Inventory" toggle).
//
// Safe to re-run: only touches tenants that qualify and don't already have the flag set.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();

  const affected = await Tenant.find({ modules: "restaurant", restaurantInventoryEnabled: { $ne: true } })
    .select("tenantId name")
    .lean();

  if (affected.length === 0) {
    console.log("[BackfillRestaurantInventoryEnabled] Nothing to do — no qualifying tenants found.");
    await mongoose.disconnect();
    process.exit(0);
  }

  const result = await Tenant.updateMany(
    { modules: "restaurant", restaurantInventoryEnabled: { $ne: true } },
    { $set: { restaurantInventoryEnabled: true } }
  );

  console.log(`[BackfillRestaurantInventoryEnabled] Enabled Restaurant Inventory for ${result.modifiedCount} tenant(s):`);
  affected.forEach((t) => console.log(`  - ${t.tenantId} (${t.name})`));

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("[BackfillRestaurantInventoryEnabled] Fatal error:", err);
  process.exit(1);
});
