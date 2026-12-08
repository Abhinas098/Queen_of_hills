import { IconBuilding, IconBuildingSkyscraper, IconHeadset, IconUserShield } from '@tabler/icons-react';

const superAdminMenu = {
  id: 'platform-admin',
  title: 'Platform Admin',
  type: 'group',
  superAdminOnly: true,
  children: [
    {
      id: 'companies-page',
      title: 'Companies',
      type: 'item',
      url: '/admin/companies',
      icon: IconBuilding,
      superAdminOnly: true,
      breadcrumbs: false,
    },
    {
      id: 'groups-page',
      title: 'Groups',
      type: 'item',
      url: '/admin/groups',
      icon: IconBuildingSkyscraper,
      superAdminOnly: true,
      breadcrumbs: false,
    },
    {
      id: 'restaurant-admins-page',
      title: 'Restaurant Admins',
      type: 'item',
      url: '/admin/restaurant-admins',
      icon: IconUserShield,
      superAdminOnly: true,
      breadcrumbs: false,
    },
    {
      id: 'platform-settings-page',
      title: 'Platform Settings',
      type: 'item',
      url: '/admin/platform-settings',
      icon: IconHeadset,
      superAdminOnly: true,
      breadcrumbs: false,
    },
  ],
};

export default superAdminMenu;
