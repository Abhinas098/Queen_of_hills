/**
 * Client for the VPS Mongo provisioning API (runs on the DB host with admin-level Mongo access
 * that this app's own DB user does not have — see project_db_migration_atlas_to_vps memory).
 *
 * Used by provisionClient.js to create a brand-new tenant database BEFORE any admin-DB record
 * is written, instead of relying on this app's restricted Mongo user to implicitly create the DB
 * on first write.
 */

const PROVISIONER_BASE_URL = process.env.PROVISIONER_BASE_URL || "https://vps2.db.techbuildersco.com";

// Creates the tenant database on the VPS Mongo host. The API signals outcome via `success` in
// the JSON body, NOT the HTTP status code (confirmed with the API owner) — a database that was
// already provisioned by an earlier retry comes back as `success: true, already_provisioned:
// true`, which is a valid outcome, not a failure. Only `success: false` (or an unreachable host /
// unparseable body) is treated as a real failure.
async function createTenantDatabase(dbName) {
  const apiKey = process.env.PROVISIONER_API_KEY;
  if (!apiKey) throw new Error("PROVISIONER_API_KEY is not set in .env");

  let res;
  try {
    res = await fetch(`${PROVISIONER_BASE_URL}/api/v1/tenants`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ database: dbName }),
    });
  } catch (err) {
    throw new Error(`Provisioner API unreachable while creating database "${dbName}": ${err.message}`);
  }

  let body;
  try {
    body = await res.json();
  } catch (err) {
    throw new Error(`Provisioner API returned an unparseable response for database "${dbName}" (status ${res.status})`);
  }

  if (body.success !== true) {
    throw new Error(`Provisioner API failed to create database "${dbName}": ${body.message || JSON.stringify(body)}`);
  }

  if (body.already_provisioned) {
    console.log(`[Provision] Tenant database "${dbName}" was already provisioned (retry) — continuing`);
  }

  return body;
}

module.exports = { createTenantDatabase };
