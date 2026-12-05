// assets
import { IconApps, IconBorderAll,IconReportSearch } from '@tabler/icons-react';

// constant
const icons = {
  IconApps,
  IconBorderAll,
  IconReportSearch
};

// ==============================|| MENU ITEMS - APPLICATION ||============================== //

const application = {
  id: 'application',
  title: 'Report Analysis',
  icon: icons.IconApps,
  type: 'group',
  children: [
    {
      id: 'tables',
      title: 'Report',
      type: 'collapse',
      icon: icons.IconReportSearch,
      children: [
        {
          id: 'tbl-collapse',
          title: 'Report-Table',
          type: 'item',
          url: '/tables/tbl-collapse',
          breadcrumbs: false
        }
      ]
    }
  ]
};

export default application;
