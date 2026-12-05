import { IconShieldLock, IconId } from '@tabler/icons-react';

const icons = {
  IconShieldLock,
  IconId
};

const accessManagement = {
  id: 'access-management',
  title: 'Access Management',
  type: 'group',
  moduleKey: 'staff',
  children: [
    {
      id: 'designation-master-page',
      title: 'Designation Master',
      type: 'item',
      url: '/master/designation',
      permissionKey: 'staff',
      icon: icons.IconId,
      breadcrumbs: false
    },
    {
      id: 'access-control-page',
      title: 'Access Control',
      type: 'item',
      url: '/access-control',
      permissionKey: 'access-control',
      icon: icons.IconShieldLock,
      breadcrumbs: false
    }
  ]
};

export default accessManagement;
