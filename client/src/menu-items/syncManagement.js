import {
  IconRefresh,
  IconBuildingBank,
  IconCloudNetwork,
  IconCloudUpload,
  IconFileInvoice,
  IconReceipt2,
  IconDatabaseExport,
} from '@tabler/icons-react';

const icons = {
  IconRefresh,
  IconBuildingBank,
  IconCloudNetwork,
  IconCloudUpload,
  IconFileInvoice,
  IconReceipt2,
  IconDatabaseExport,
};

const syncManagement = {
  id: 'sync-management',
  title: 'Sync',
  type: 'group',
  color: '#f59e0b',
  icon: icons.IconRefresh,
  children: [
    {
      id: 'sync-cloud',
      title: 'Cloud Sync',
      type: 'item',
      url: '/sync/cloud',
      icon: icons.IconCloudUpload,
      offlineOnly: true,
      breadcrumbs: false
    },
    {
      id: 'sync-tally',
      title: 'Sync to Tally',
      type: 'collapse',
      icon: icons.IconBuildingBank,
      children: [
        {
          id: 'sync-tally-sales',
          title: 'Sales Report',
          type: 'item',
          url: '/sync/tally/sales-report',
          icon: icons.IconFileInvoice,
          breadcrumbs: false
        },
        {
          id: 'sync-tally-receipts',
          title: 'Receipt Report',
          type: 'item',
          url: '/sync/tally/receipt-report',
          icon: icons.IconReceipt2,
          breadcrumbs: false
        }
      ]
    },
    {
      id: 'sync-channel-manager',
      title: 'Sync to Channel Manager',
      type: 'item',
      url: '/sync/channel-manager',
      icon: icons.IconCloudNetwork,
      breadcrumbs: false
    },
    {
      id: 'data-backup-page',
      title: 'Data Backup',
      type: 'item',
      url: '/data-backup',
      permissionKey: 'data-backup',
      moduleKey: 'data-backup',
      icon: icons.IconDatabaseExport,
      breadcrumbs: false
    }
  ]
};

export default syncManagement;
