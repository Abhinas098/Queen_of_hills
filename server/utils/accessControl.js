const AccessControl = require("../models/AccessControl");
const accessControlCatalog = require("../config/accessControlCatalog");
const { APP_ROLES, ROLES, normalizeRole } = require("./roles");

function normalizeRoles(roles = []) {
  return [...new Set((Array.isArray(roles) ? roles : [roles]).map(normalizeRole).filter(Boolean))];
}

function getCatalogEntry(permissionKey) {
  return accessControlCatalog.find((entry) => entry.key === permissionKey) || null;
}

function serializePermissionEntry(catalogEntry, overrideDoc) {
  const defaultRoles = normalizeRoles(catalogEntry.defaultRoles);
  const allowedRoles = normalizeRoles([ROLES.SUPER_ADMIN, ...(overrideDoc?.allowedRoles?.length ? overrideDoc.allowedRoles : defaultRoles)]);

  return {
    key: catalogEntry.key,
    title: catalogEntry.title,
    description: catalogEntry.description,
    route: catalogEntry.route,
    menuItemId: catalogEntry.menuItemId,
    defaultRoles,
    allowedRoles,
    updatedAt: overrideDoc?.updatedAt || null,
  };
}

async function getPermissionMatrix() {
  const overrides = await AccessControl.find({
    key: { $in: accessControlCatalog.map((entry) => entry.key) },
  }).lean();

  const overrideMap = new Map(overrides.map((entry) => [entry.key, entry]));
  return accessControlCatalog.map((entry) => serializePermissionEntry(entry, overrideMap.get(entry.key)));
}

async function getPermissionEntry(permissionKey, fallbackRoles = []) {
  const catalogEntry = getCatalogEntry(permissionKey);
  if (!catalogEntry) {
    return {
      key: permissionKey,
      allowedRoles: normalizeRoles(fallbackRoles),
      defaultRoles: normalizeRoles(fallbackRoles),
    };
  }

  const overrideDoc = await AccessControl.findOne({ key: permissionKey }).lean();
  const entry = serializePermissionEntry(catalogEntry, overrideDoc);

  if (!entry.allowedRoles.length) {
    entry.allowedRoles = normalizeRoles(fallbackRoles);
  }

  return entry;
}

async function getUserAccessSummary(role) {
  const normalizedRole = normalizeRole(role);
  const matrix = await getPermissionMatrix();
  const effectiveKeys =
    normalizedRole === ROLES.SUPER_ADMIN
      ? matrix.map((entry) => entry.key)
      : matrix.filter((entry) => entry.allowedRoles.includes(normalizedRole)).map((entry) => entry.key);

  const allowedMenuIds = matrix
    .filter((entry) => effectiveKeys.includes(entry.key))
    .map((entry) => entry.menuItemId)
    .filter(Boolean);

  const allowedRoutes = matrix
    .filter((entry) => effectiveKeys.includes(entry.key))
    .map((entry) => entry.route)
    .filter(Boolean);

  return {
    availableRoles: APP_ROLES,
    permissions: matrix,
    allowedKeys: effectiveKeys,
    allowedMenuIds,
    allowedRoutes,
  };
}

module.exports = {
  getCatalogEntry,
  getPermissionEntry,
  getPermissionMatrix,
  getUserAccessSummary,
  normalizeRoles,
};
