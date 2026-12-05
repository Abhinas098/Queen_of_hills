// One-time migration (2026-09-07) — run manually after deploying the sandbox/production
// einvoiceConfig split:
//   node server/scripts/migrateEinvoiceConfigSandboxProduction.js
//
// tenantModel.js's einvoiceConfig used to be one FLAT set of Whitebooks credentials
// (gstin/username/password/clientId/clientSecret/email/ipAddress directly on einvoiceConfig).
// It's now split into einvoiceConfig.sandbox / einvoiceConfig.production — two fully independent
// credential sets, since Whitebooks issues a separate Client ID/Secret/GSTIN per environment and a
// Super Admin needs to keep testing Sandbox after Production goes live without either one
// overwriting the other (see tenantModel.js's einvoiceConfig comment).
//
// Without this migration, any tenant that already had sandbox credentials configured under the OLD
// flat shape would silently show BLANK credentials in Edit Company after this deploy — the new
// schema/UI only ever reads einvoiceConfig.sandbox.*, and those old flat fields are dead data the
// app no longer looks at. This moves them into .sandbox (every tenant configured so far was
// Sandbox — none has gone live in Production yet), leaves .production blank for a Super Admin to
// fill in when ready, and removes the old flat fields so they don't linger as confusing dead data.
//
// Safe to re-run: skips any tenant that already has einvoiceConfig.sandbox populated AND no
// leftover flat fields (fully migrated, idempotent), and skips any tenant with no e-invoice
// credentials ever configured (nothing to migrate). Uses { strict: false } on the update — the
// $unset targets fields no longer declared in tenantModel.js's schema, which Mongoose's default
// strict mode silently drops otherwise (confirmed live: a first pass moved data into .sandbox
// correctly but left the old flat fields dangling untouched for exactly this reason).
require("dotenv").config();
const mongoose = require("mongoose");
const { connectAdminDB, getTenantModel } = require("../config/adminDb");

async function main() {
  await connectAdminDB();
  const Tenant = getTenantModel();
  const tenants = await Tenant.find({}).lean();

  console.log(`[MigrateEinvoiceConfig] Found ${tenants.length} tenant(s). Migrating...\n`);

  let migrated = 0, alreadyDone = 0, nothingToMigrate = 0;

  for (const t of tenants) {
    const cfg = t.einvoiceConfig;
    if (!cfg) { nothingToMigrate++; continue; }

    const hadFlatCreds = cfg.gstin || cfg.username || cfg.password || cfg.clientId || cfg.clientSecret || cfg.email || cfg.ipAddress;
    const alreadyMigrated = cfg.sandbox && typeof cfg.sandbox === "object";

    if (alreadyMigrated && !hadFlatCreds) {
      alreadyDone++;
      continue;
    }
    if (!alreadyMigrated && !hadFlatCreds) {
      nothingToMigrate++;
      continue;
    }

    const unsetOps = {
      "einvoiceConfig.gstin": "", "einvoiceConfig.username": "", "einvoiceConfig.password": "",
      "einvoiceConfig.clientId": "", "einvoiceConfig.clientSecret": "", "einvoiceConfig.email": "", "einvoiceConfig.ipAddress": "",
    };

    if (alreadyMigrated) {
      // sandbox/production already correctly populated (e.g. a previous run of this script before
      // the strict-mode fix) — just clean up the dangling old flat fields, don't touch .sandbox.
      await Tenant.collection.updateOne({ _id: t._id }, { $unset: unsetOps });
      migrated++;
      console.log(`  [cleaned up] ${t.tenantId} — removed leftover flat fields (sandbox/production already correct)`);
      continue;
    }

    const sandbox = {
      gstin: cfg.gstin || "",
      username: cfg.username || "",
      password: cfg.password || "",
      clientId: cfg.clientId || "",
      clientSecret: cfg.clientSecret || "",
      email: cfg.email || "",
      ipAddress: cfg.ipAddress || "",
    };
    const blankEnv = { gstin: "", username: "", password: "", clientId: "", clientSecret: "", email: "", ipAddress: "" };

    // Raw collection.updateOne (not the Mongoose model) — bypasses strict-mode filtering so the
    // $unset of fields no longer in the current schema actually takes effect.
    await Tenant.collection.updateOne(
      { _id: t._id },
      {
        $set: { "einvoiceConfig.sandbox": sandbox, "einvoiceConfig.production": blankEnv },
        $unset: unsetOps,
      }
    );
    migrated++;
    console.log(`  [migrated] ${t.tenantId} — flat credentials moved into einvoiceConfig.sandbox`);
  }

  await mongoose.disconnect();
  console.log(`\n[MigrateEinvoiceConfig] Done. Migrated: ${migrated}, already done: ${alreadyDone}, nothing to migrate: ${nothingToMigrate}.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[MigrateEinvoiceConfig] Fatal error:", err);
  process.exit(1);
});
