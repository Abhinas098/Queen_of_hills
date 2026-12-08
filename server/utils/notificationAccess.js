const accessControlCatalog = require("../config/accessControlCatalog");
const { ROLES, normalizeRole } = require("./roles");

// Who gets which alert. The phone push (utils/pushNotifier.js) and the bell inbox on web and phone
// (controller/notificationController.js) both ask here, so the two can never disagree.
// permissionKey = the same access key as the screen the alert opens; modules (any one) and flag = what the
// company must have for that alert to exist at all.
const ALERT_TYPES = Object.freeze({
  "online-order": { permissionKey: "online-orders", modules: ["restaurant", "takeaway"], flag: "onlineOrdersEnabled" },
  kds: { permissionKey: "kitchen", modules: ["kitchen"] },
  "qr-order": { permissionKey: "qr-orders", modules: ["restaurant"], flag: "qrOrderingEnabled" },
  "table-reservation": { permissionKey: "table", modules: ["restaurant"] },
  // Phone push only, to the table's own waiters; it is not kept in the bell inbox.
  "food-ready": { permissionKey: "table", modules: ["restaurant"] },
  "item-reorder": { permissionKey: "inventory", modules: ["restaurant-inventory", "restaurant-inventory-ledger"] },
});

// `tenant` carries the effective modules[] (tenantResolver.deriveEffectiveModules). Without a company
// (single-tenant build) or a module list, nothing is hidden, the same as requireModule.
function companyHasAlert(type, tenant) {
  const spec = ALERT_TYPES[type];
  if (!spec) return false;
  if (!tenant) return true;
  if (Array.isArray(tenant.modules) && !spec.modules.some((m) => tenant.modules.includes(m))) return false;
  if (spec.flag && Array.isArray(tenant.modules) && tenant[spec.flag] !== true) return false;
  return true;
}

// A floor-only login (phone: AppUser.tableOnly) holds `table`, plus `kitchen` only because the server asks
// for it before it accepts a KOT. That does not make a waiter kitchen staff.
function isFloorOnly(keys, tenant) {
  return (
    keys.has("table") &&
    [...keys].every(
      (k) => k === "table" || k === "kitchen" || k === "qr-orders" || (k === "online-orders" && Boolean(tenant) && tenant.onlineOrdersEnabled !== true)
    )
  );
}

/**
 * Reads the company's access settings once and returns `(role) => [alert types that role gets]`.
 * Same role rule as the menu and the API: the saved Access Control entry, else the catalog default.
 */
async function loadAlertAccess(AccessControl, tenant = null) {
  const overrides = new Map();
  try {
    const rows = await AccessControl.find({ key: { $in: accessControlCatalog.map((e) => e.key) } }).lean();
    for (const row of rows) if (row.allowedRoles?.length) overrides.set(row.key, row.allowedRoles);
  } catch {
    /* keep the defaults */
  }
  const matrix = accessControlCatalog.map((e) => [e.key, new Set((overrides.get(e.key) || e.defaultRoles || []).map(normalizeRole))]);
  const available = Object.keys(ALERT_TYPES).filter((type) => companyHasAlert(type, tenant));

  return (role) => {
    const wanted = normalizeRole(role);
    if (wanted === ROLES.SUPER_ADMIN) return available;
    const keys = new Set(matrix.filter(([, roles]) => roles.has(wanted)).map(([key]) => key));
    const floorOnly = isFloorOnly(keys, tenant);
    return available.filter((type) => keys.has(ALERT_TYPES[type].permissionKey) && !(floorOnly && type === "kds"));
  };
}

module.exports = { ALERT_TYPES, companyHasAlert, loadAlertAccess };
