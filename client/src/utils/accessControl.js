export function normalizeRole(role) {
  return String(role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function getAllowedKeys(user) {
  return user?.accessControl?.allowedKeys || [];
}

export function hasPermission(user, permissionKey) {
  if (!permissionKey) return true;

  const normalizedRole = normalizeRole(user?.role);
  if (normalizedRole === 'super admin' || normalizedRole === 'super-admin' || normalizedRole === 'admin') {
    return true;
  }

  return getAllowedKeys(user).includes(permissionKey);
}

export function hasAnyPermission(user, permissionKeys = []) {
  const keys = Array.isArray(permissionKeys) ? permissionKeys.filter(Boolean) : [permissionKeys].filter(Boolean);
  if (!keys.length) return true;
  return keys.some((key) => hasPermission(user, key));
}

export function getAllowedRoutes(user) {
  return user?.accessControl?.allowedRoutes || [];
}

export function getDefaultLandingRoute(user) {
  const allowedRoutes = getAllowedRoutes(user);
  const fallbackOrder = [
    '/dashboard',
    '/banquet',
    '/hotel/dashboard',
    '/table',
    // '/order', // Order tab hidden for now (2026-12-08)
    '/pos',
    '/kitchen',
    '/menu',
    '/inventory',
    '/bar-inventory',
    '/kitchen-inventory',
    '/puff-inventory',
    '/staff',
    '/access-control'
  ];
  return fallbackOrder.find((route) => allowedRoutes.includes(route)) || '/dashboard';
}
