import { hasPermission, normalizeRole } from './accessControl';

// Same filtering rules as MenuList/index.jsx — kept here so the sidebar and
// the header search box can never drift out of sync on what a user is allowed to see.
export function filterMenuByAccess(items, { user, modules, isSuperAdmin, offlineMode, printConfig }) {
  const normalizedRole = normalizeRole(user?.role);

  return items
    .map((item) => {
      const nextItem = { ...item };

      if (Array.isArray(item.children)) {
        nextItem.children = filterMenuByAccess(item.children, { user, modules, isSuperAdmin, offlineMode, printConfig });
      }

      if (item.superAdminOnly && !isSuperAdmin) return null;
      if (!item.superAdminOnly && isSuperAdmin) return null;

      // Cloud Sync only makes sense on an offline install pushing up to the cloud —
      // the route/API doesn't exist at all on the online multi-tenant server (app.js),
      // so the menu entry must not exist there either (agent.md rule 8).
      if (item.offlineOnly && !offlineMode) return null;

      if (modules && item.moduleKey) {
        const keys = Array.isArray(item.moduleKey) ? item.moduleKey : [item.moduleKey];
        if (!keys.some((k) => modules.includes(k))) return null;
      }

      // Per-tenant switch (Super Admin) — the entry is absent unless this tenant has it turned on.
      if (item.tenantFlag && !printConfig?.[item.tenantFlag]) return null;
      if (item.permissionKey && !hasPermission(user, item.permissionKey)) return null;

      if (Array.isArray(item.hideInMenuForRoles) && item.hideInMenuForRoles.map((role) => normalizeRole(role)).includes(normalizedRole)) {
        return null;
      }

      if (Array.isArray(nextItem.children) && item.type !== 'item' && nextItem.children.length === 0) return null;

      return nextItem;
    })
    .filter(Boolean);
}

// Walks an already access-filtered menu tree and collects every navigable leaf
// (type: 'item' with a url) with a breadcrumb-style group label for display.
export function flattenSearchableMenu(items, path = []) {
  const results = [];

  items.forEach((item) => {
    if (item.type === 'item' && item.url) {
      results.push({
        id: item.id,
        title: item.title,
        url: item.url,
        icon: item.icon,
        group: path.join(' / ') || 'General'
      });
    } else if (Array.isArray(item.children) && item.children.length) {
      results.push(...flattenSearchableMenu(item.children, [...path, item.title]));
    }
  });

  return results;
}
