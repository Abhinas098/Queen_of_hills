const net = require("net");
const jwt = require("jsonwebtoken");
const { getTenantModel } = require("../config/adminDb");
const { getTenantDB } = require("../config/tenantDb");
const { runWithTenantDB } = require("../utils/tenantContext");

// Simple in-memory cache — avoids hitting adminDB on every request.
// Key: tenantId or domain string. Value: { tenant, ts }
// Replace with Redis when scaling beyond ~50 active tenants.
const cache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Fallback: derive modules from plan for tenant records created before modules were tracked
const PLAN_MODULES = {
  full:                  ["hotel", "restaurant", "takeaway", "banquet", "pos", "staff", "reports"],
  restaurant:            ["restaurant", "pos", "staff", "reports"],
  takeaway:              ["takeaway", "pos", "reports"],
  "hotel-restaurant":         ["hotel", "restaurant", "pos", "staff", "reports"],
  "hotel-restaurant-banquet": ["hotel", "restaurant", "banquet", "pos", "staff", "reports"],
  "hotel-banquet":            ["hotel", "restaurant", "banquet", "pos", "staff", "reports"],
  "restaurant-takeaway":      ["restaurant", "takeaway", "pos", "staff", "reports"],
};

// Derives the *effective* modules[] for a raw (lean) tenant doc: legacy plan-based fallback
// plus every independent per-tenant boolean switch merged in as a virtual module string.
// Shared by resolveTenantByIdentifier (cached, identifier-based lookup) AND authController.js's
// signIn fallback (which finds the tenant by scanning tenant DBs for the user, not by
// identifier) — both paths must apply the exact same merge or a user logging in without an
// X-Tenant-ID header/subdomain/JWT yet (i.e. every fresh login) gets a login response whose
// modules[] is missing "restaurant-inventory"/"portion-control"/"restaurant-inventory-ledger"
// even when the tenant has those flags on, until the follow-up /auth/me call corrects it.
function deriveEffectiveModules(tenant) {
  let modules = Array.isArray(tenant.modules) ? tenant.modules : [];
  // Derive modules from plan if field is missing or empty (handles legacy records)
  if (modules.length === 0) {
    modules = PLAN_MODULES[tenant.plan] || PLAN_MODULES.restaurant;
  }
  // Restaurant Inventory (Store/Allotment/Consumption) is gated by its own dedicated tenant
  // flag, independent of the `restaurant` plan module — merge it into the effective modules[]
  // here (not stored in the DB array) so every existing moduleKey/requireModule check keeps
  // working unchanged for it. See restaurantInventoryEnabled's comment in tenantModel.js.
  if (tenant.restaurantInventoryEnabled && !modules.includes("restaurant-inventory")) {
    modules = [...modules, "restaurant-inventory"];
  }
  // Menu Item Portion Control + its "Master" data (Company/Stock Item/Location) — same
  // independent-switch merge as restaurant-inventory above. See portionControlEnabled's
  // comment in tenantModel.js.
  if (tenant.portionControlEnabled && !modules.includes("portion-control")) {
    modules = [...modules, "portion-control"];
  }
  // Real Restaurant Inventory ledger — separate from "restaurant-inventory" (which just gates
  // the tabs existing at all). See restaurantInventoryLedgerEnabled's comment in tenantModel.js.
  if (tenant.restaurantInventoryLedgerEnabled && !modules.includes("restaurant-inventory-ledger")) {
    modules = [...modules, "restaurant-inventory-ledger"];
  }
  // Bar Module — gates Bar Stock Report/Excise Report visibility, independent of the ledger data
  // switch above. See barModuleEnabled's comment in tenantModel.js.
  if (tenant.barModuleEnabled && !modules.includes("bar-module")) {
    modules = [...modules, "bar-module"];
  }
  // Bar Inventory — its own switch, separate from "bar-module" and the restaurant inventory ones.
  if (tenant.barInventoryEnabled && !modules.includes("bar-inventory")) {
    modules = [...modules, "bar-inventory"];
  }
  // Kitchen / Puff Inventory and Inventory Transfer — each its own switch.
  if (tenant.kitchenInventoryEnabled && !modules.includes("kitchen-inventory")) {
    modules = [...modules, "kitchen-inventory"];
  }
  if (tenant.puffInventoryEnabled && !modules.includes("puff-inventory")) {
    modules = [...modules, "puff-inventory"];
  }
  if (tenant.inventoryTransferEnabled && !modules.includes("inventory-transfer")) {
    modules = [...modules, "inventory-transfer"];
  }
  // Kitchen/Order disable switch — INVERTED polarity (opt-out, not opt-in): "kitchen" is merged
  // in by default (kitchenEnabled defaults true) and only left out when a Super Admin explicitly
  // set it false. Only relevant for a tenant that already has "restaurant" — no "kitchen" module
  // is ever added for a tenant without it. See kitchenEnabled's comment in tenantModel.js.
  if (modules.includes("restaurant") && tenant.kitchenEnabled !== false && !modules.includes("kitchen")) {
    modules = [...modules, "kitchen"];
  }
  // Data Backup self-serve download — same independent-switch merge as restaurant-inventory
  // above. See dataBackupEnabled's comment in tenantModel.js.
  if (tenant.dataBackupEnabled && !modules.includes("data-backup")) {
    modules = [...modules, "data-backup"];
  }
  // Data Restore — separate switch from data-backup above, deliberately: a platform Super Admin
  // turns this on only for the duration of an actual recovery operation. See dataRestoreEnabled's
  // comment in tenantModel.js.
  if (tenant.dataRestoreEnabled && !modules.includes("data-restore")) {
    modules = [...modules, "data-restore"];
  }
  return modules;
}

async function resolveTenantByIdentifier(identifier) {
  const cached = cache.get(identifier);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.tenant;
  }

  const Tenant = getTenantModel();
  let tenant = await Tenant.findOne({
    $or: [{ tenantId: identifier }, { domain: identifier }],
    active: true,
  }).lean();

  if (tenant) {
    tenant = { ...tenant, modules: deriveEffectiveModules(tenant) };
    cache.set(identifier, { tenant, ts: Date.now() });
  }
  return tenant || null;
}

// Call this to clear a tenant from cache (e.g. after updating their config)
function invalidateTenantCache(identifier) {
  cache.delete(identifier);
}

async function tenantResolver(req, res, next) {
  // On the main domain, skip subdomain extraction (subdomain = "restrohub" is not a tenant).
  // X-Tenant-ID header and JWT-based resolution still run so authenticated users
  // get their correct tenant DB on every request after login.
  // MAIN_DOMAIN may list several main domains, comma-separated (e.g. restrohub.tallyaddons.in,second.example.in).
  const mainDomains = (process.env.MAIN_DOMAIN || "").split(",").map((d) => d.trim().toLowerCase()).filter(Boolean);
  const isMainDomain = mainDomains.includes(String(req.hostname || "").toLowerCase());

  // Priority 1: X-Tenant-ID header (useful for local dev and API testing)
  let identifier = req.headers["x-tenant-id"];

  // Priority 2: Subdomain — e.g. "teesta.tallyaddons.in" → identifier = "teesta"
  // Skipped on the main domain to avoid extracting a non-tenant segment like "restrohub".
  if (!identifier && !isMainDomain) {
    const host = req.hostname || "";
    const parts = host.split(".");
    // Only treat first segment as subdomain when there are 3+ parts (not localhost).
    // An IP address (LAN access) also has dots but never carries a subdomain.
    if (parts.length >= 3 && !net.isIP(host)) {
      identifier = parts[0].toLowerCase();
    }
  }

  // Priority 3: Extract tenantId from JWT (for requests without header/subdomain)
  if (!identifier) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
        if (decoded.tenantId) identifier = decoded.tenantId;
      } catch (_) {}
    }
  }

  if (!identifier) {
    // No tenant identified — fall through to single-tenant mode (default DB)
    return runWithTenantDB(null, next);
  }

  let tenant;
  try {
    tenant = await resolveTenantByIdentifier(identifier);
  } catch (err) {
    console.error(`[tenantResolver] Failed to resolve tenant "${identifier}":`, err.message);
    return res.status(503).json({
      success: false,
      status: 503,
      message: "Database temporarily unavailable. Please try again.",
    });
  }

  if (!tenant) {
    return res.status(404).json({
      success: false,
      status: 404,
      message: "Tenant not found.",
    });
  }

  if (!tenant.active) {
    return res.status(403).json({
      success: false,
      status: 403,
      message: "This account has been suspended. Please contact support.",
    });
  }

  req.tenant = tenant;

  try {
    req.tenantDB = await getTenantDB(tenant);
  } catch (err) {
    console.error(`[tenantResolver] Failed to connect tenant DB "${tenant.dbName}":`, err.message);
    return res.status(503).json({
      success: false,
      status: 503,
      message: "Database temporarily unavailable. Please try again.",
    });
  }

  runWithTenantDB(req.tenantDB, next);
}

module.exports = { tenantResolver, resolveTenantByIdentifier, invalidateTenantCache, deriveEffectiveModules };
