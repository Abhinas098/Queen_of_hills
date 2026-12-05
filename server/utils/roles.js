const ROLES = Object.freeze({
  SUPER_ADMIN: "super admin",
  MANAGER: "manager",
  CASHIER: "cashier",
  WAITER: "waiter",
  CHEF: "chef",
});

const ROLE_ALIASES = new Map([
  ["super admin", ROLES.SUPER_ADMIN],
  ["super-admin", ROLES.SUPER_ADMIN],
  ["super_admin", ROLES.SUPER_ADMIN],
  ["admin", ROLES.SUPER_ADMIN],
  ["manager", ROLES.MANAGER],
  ["cashier", ROLES.CASHIER],
  ["biller", ROLES.CASHIER],
  ["billing", ROLES.CASHIER],
  ["cahier", ROLES.CASHIER],
  ["waiter", ROLES.WAITER],
  ["chef", ROLES.CHEF],
  ["chief", ROLES.CHEF],
  ["kitchen", ROLES.CHEF],
]);

const APP_ROLES = Object.freeze([
  ROLES.SUPER_ADMIN,
  ROLES.MANAGER,
  ROLES.CASHIER,
  ROLES.WAITER,
  ROLES.CHEF,
]);

function normalizeRole(role) {
  const value = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  return ROLE_ALIASES.get(value) || value;
}

module.exports = {
  APP_ROLES,
  ROLES,
  ROLE_ALIASES,
  normalizeRole,
};
