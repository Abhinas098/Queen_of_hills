// One-time enablement (2026-08-29) — run once after deploying the restaurantInventoryLedgerEnabled
// tenant flag.
//   node server/scripts/enableRestaurantInventoryLedgerForDemo.js
//
// Why this is needed: the Store/Allotment/Consumption/Reports tabs (/inventory) were pure UI
// scaffolding — static DUMMY_* sample rows, no persistence (brain.md §23.7). The user asked to
// make this real ("our project is production level"). Two tenants currently have
// restaurantInventoryEnabled (the tabs exist at all): "softynex-demo" and
// "chai-chun-private-limited" — a real, active company already using the (dummy) feature. The
// user explicitly asked to turn the new REAL ledger on ONLY for the demo account and leave every
// other company (Chai Chun included) unaffected, so they can validate the real feature on the
// demo tenant first without disrupting anyone else's existing experience.
//
// Deliberately hardcodes ONE tenantId rather than a query — this is a one-off, deliberate rollout
// decision, not a backfill rule that should ever silently apply to more tenants later. Safe to
// re-run (idempotent — only sets the flag, never unsets it).
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { invalidateTenantCache } = require("../middlewares/tenantResolver");

const DEMO_TENANT_ID = "softynex-demo";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();

  const tenant = await Tenant.findOne({ tenantId: DEMO_TENANT_ID }).select("tenantId name domain restaurantInventoryLedgerEnabled");
  if (!tenant) {
    console.error(`[EnableRestaurantInventoryLedgerForDemo] Tenant "${DEMO_TENANT_ID}" not found — nothing changed.`);
    await mongoose.disconnect();
    process.exit(1);
  }

  if (tenant.restaurantInventoryLedgerEnabled) {
    console.log(`[EnableRestaurantInventoryLedgerForDemo] "${tenant.tenantId}" (${tenant.name}) already has the real ledger enabled — nothing to do.`);
    await mongoose.disconnect();
    process.exit(0);
  }

  tenant.restaurantInventoryLedgerEnabled = true;
  await tenant.save();
  invalidateTenantCache(tenant.tenantId);
  invalidateTenantCache(tenant.domain);

  console.log(`[EnableRestaurantInventoryLedgerForDemo] Enabled the real Restaurant Inventory ledger for "${tenant.tenantId}" (${tenant.name}). Every other tenant is unaffected.`);

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("[EnableRestaurantInventoryLedgerForDemo] Fatal error:", err);
  process.exit(1);
});
