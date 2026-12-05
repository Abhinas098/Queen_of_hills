import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

import Loadable from '../ui-component/Loadable';
import GroupAdminGuard from '../utils/route-guard/GroupAdminGuard';

const GroupDashboard = Loadable(lazy(() => import('../views/group/GroupDashboard')));

// Deliberately its OWN top-level route tree, sibling to MainRoutes — NOT nested inside
// MainLayout's Sidebar/Header. A Group Admin has no role in the tenant RBAC model at all, so
// forcing this through the same shell that Super Admin reuses would mean either building a fake
// role for the menu catalog or suppressing every operational menu item; a small dedicated route
// tree is simpler and structurally impossible to accidentally expand into operational routes.
// See docs/FUTURE-PLAN-multi-property.md §7.3.
const GroupRoutes = {
  path: '/group',
  children: [
    {
      index: true,
      element: <Navigate to="/group/dashboard" replace />
    },
    {
      path: 'dashboard',
      element: (
        <GroupAdminGuard>
          <GroupDashboard />
        </GroupAdminGuard>
      )
    }
  ]
};

export default GroupRoutes;
