const User = require("../models/User");
const ErrorHandler = require("../middlewares/errorHandler");
const { getPermissionEntry } = require("../utils/accessControl");
const { ROLES, normalizeRole } = require("../utils/roles");

function checkAccess(allowedRoles = [], options = {}) {
  const fallbackAllowed = new Set(
    (Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles]).map(normalizeRole)
  );

  if (options.adminOnly) {
    fallbackAllowed.add(ROLES.SUPER_ADMIN);
    fallbackAllowed.add(ROLES.MANAGER);
  }

  return async (req, res, next) => {
    if (!req.user) {
      return next(new ErrorHandler("Unauthorised: Please login first", 401));
    }

    const userRole = normalizeRole(req.user.role);
    req.user.role = userRole;

    if (userRole === ROLES.SUPER_ADMIN) {
      return next();
    }

    let allowed = new Set(fallbackAllowed);
    const permissionKeys = [
      ...(options.permissionKey ? [options.permissionKey] : []),
      ...((Array.isArray(options.permissionKeys) ? options.permissionKeys : []).filter(Boolean)),
    ];

    if (permissionKeys.length) {
      allowed = new Set();

      // In parallel: each lookup is a round trip to the database.
      const permissions = await Promise.all(
        permissionKeys.map((permissionKey) => getPermissionEntry(permissionKey, [...fallbackAllowed]))
      );
      for (const permission of permissions) {
        for (const role of permission.allowedRoles.map(normalizeRole)) {
          allowed.add(role);
        }
      }
    }

    if (!userRole || !allowed.has(userRole)) {
      return next(new ErrorHandler("Forbidden: You do not have access to this resource", 403));
    }

    return next();
  };
}

async function getUserHierarchyInfo(userId) {
  const user = await User.findById(userId).select("role active");
  if (!user) {
    throw new Error("User not found");
  }

  const userRole = normalizeRole(user.role);
  const hierarchy = [
    ROLES.SUPER_ADMIN,
    ROLES.MANAGER,
    ROLES.CASHIER,
    ROLES.WAITER,
    ROLES.CHEF,
  ];

  return {
    role: userRole,
    hierarchy,
    userIndex: hierarchy.indexOf(userRole),
  };
}

module.exports = {
  ROLES,
  normalizeRole,
  checkAccess,
  getUserHierarchyInfo,
};
