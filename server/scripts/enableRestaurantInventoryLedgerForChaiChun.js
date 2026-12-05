// One-time enablement (2026-09-02) — companion to enableRestaurantInventoryLedgerForDemo.js.
//   node server/scripts/enableRestaurantInventoryLedgerForChaiChun.js
//
// Why this is needed: enableRestaurantInventoryLedgerForDemo.js (2026-08-29) deliberately turned
// the real Restaurant Inventory ledger on for ONLY the demo tenant, explicitly leaving Chai Chun
// ("chai-chun-private-limited", a real active company) on the dummy sample-data tabs — that was a
// deliberate "validate on demo first, don't disrupt Chai Chun" decision at the time. The user has
// now explicitly asked (2026-09-02, opening-stock bulk import request — see brain.md §146 and
// .claude/session-notes) to bring Chai Chun onto the real ledger for real, as part of importing
// their actual September 2026 opening stock — confirmed via AskUserQuestion before running this.
//
// Deliberately hardcodes ONE tenantId, same reasoning as the demo script it's a companion to — a
// one-off rollout decision, not a rule that should ever silently widen to more tenants on a future
// re-run. Safe to re-run: only sets the flag, never unsets it.
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");
const { invalidateTenantCache } = require("../middlewares/tenantResolver");

const CHAI_CHUN_TENANT_ID = "chai-chun-private-limited";

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();

  const tenant = await Tenant.findOne({ tenantId: CHAI_CHUN_TENANT_ID }).select("tenantId name domain restaurantInventoryLedgerEnabled");
  if (!tenant) {
    console.error(`[EnableRestaurantInventoryLedgerForChaiChun] Tenant "${CHAI_CHUN_TENANT_ID}" not found — nothing changed.`);
    await mongoose.disconnect();
    process.exit(1);
  }

  if (tenant.restaurantInventoryLedgerEnabled) {
    console.log(`[EnableRestaurantInventoryLedgerForChaiChun] "${tenant.tenantId}" (${tenant.name}) already has the real ledger enabled — nothing to do.`);
    await mongoose.disconnect();
    process.exit(0);
  }

  tenant.restaurantInventoryLedgerEnabled = true;
  await tenant.save();
  invalidateTenantCache(tenant.tenantId);
  invalidateTenantCache(tenant.domain);

  console.log(`[EnableRestaurantInventoryLedgerForChaiChun] Enabled the real Restaurant Inventory ledger for "${tenant.tenantId}" (${tenant.name}). Every other tenant is unaffected.`);

  await mongoose.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error("[EnableRestaurantInventoryLedgerForChaiChun] Fatal error:", err);
  process.exit(1);
});
