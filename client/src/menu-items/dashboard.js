import { IconDashboard, IconChartBarPopular } from '@tabler/icons-react';

const icons = {
  IconDashboard,
  IconChartBarPopular
};

const dashboard = {
  id: 'executive-overview',
  title: 'Main Modules',
  icon: icons.IconChartBarPopular,
  type: 'group',
  children: [
    {
      id: 'dashboard-page',
      title: 'Dashboard',
      type: 'item',
      url: '/dashboard',
      permissionKey: 'dashboard',
      icon: icons.IconDashboard,
      breadcrumbs: false
    }
  ]
};

export default dashboard;
