// One-off check (2026-11-23) — list tenant name/tenantId/dbName so the right DB can be picked
// for checkStuckBookings.js. Read-only. Delete after use per agent.md §13.
require("dotenv").config();
const { connectAdminDB, getTenantModel } = require("../config/adminDb");

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}, "tenantId name domain dbName").lean();
  for (const t of tenants) {
    console.log(`${t.tenantId}\t${t.name}\t${t.domain}\t${t.dbName}`);
  }
  process.exit(0);
}

main();
