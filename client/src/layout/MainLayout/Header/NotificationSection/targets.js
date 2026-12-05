import { hasAnyPermission } from '../../../../utils/accessControl';

// Where tapping each alert goes, with the same gates as that screen's menu entry.
const TARGETS = {
  kds: { path: '/kitchen', permission: 'kitchen', module: 'kitchen' },
  'table-reservation': { path: '/table', permission: 'table', module: 'restaurant' },
  'item-reorder': { path: '/inventory', permission: 'inventory', module: 'restaurant-inventory' },
  'online-order': { path: '/online-orders', permission: 'online-orders', flag: 'onlineOrdersEnabled' }
};

// The screen for an alert, or null when this person or company cannot open it.
export function notificationTarget(item, { user, modules, printConfig }) {
  const target = TARGETS[item?.type];
  if (!target) return null;
  if (target.module && modules?.length && !modules.includes(target.module)) return null;
  if (target.flag && !printConfig?.[target.flag]) return null;
  return hasAnyPermission(user, target.permission) ? target.path : null;
}
