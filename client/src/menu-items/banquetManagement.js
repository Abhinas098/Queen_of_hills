import { IconCalendarEvent, IconClipboardList, IconReceiptRupee, IconToolsKitchen2, IconDoor, IconTrash, IconBan, IconBuildingSkyscraper, IconConfetti } from '@tabler/icons-react';

const icons = {
  IconCalendarEvent,
  IconClipboardList,
  IconReceiptRupee,
  IconToolsKitchen2,
  IconDoor,
  IconTrash,
  IconBan,
  IconBuildingSkyscraper,
  IconConfetti
};

const banquetManagement = {
  id: 'banquet-management',
  title: 'Banquet Management',
  icon: icons.IconCalendarEvent,
  type: 'group',
  moduleKey: 'banquet',
  color: '#fb923c',
  children: [
    {
      id: 'banquet-module',
      title: 'Banquet',
      type: 'collapse',
      icon: icons.IconCalendarEvent,
      children: [
        {
          id: 'banquet-page',
          title: 'Reservations',
          type: 'item',
          url: '/banquet',
          permissionKey: 'banquet',
          icon: icons.IconClipboardList,
          breadcrumbs: false
        },
        {
          id: 'banquet-invoice-page',
          title: 'Invoice List',
          type: 'item',
          url: '/banquet/invoice',
          permissionKey: 'banquet',
          icon: icons.IconReceiptRupee,
          breadcrumbs: false
        },
        {
          // Deleted -> Cancelled (2026-09-02, brain.md §145) — label/icon only; id/url/
          // permissionKey kept as-is (permissionKey is matched against already-granted per-role
          // DB permissions — see restaurantManagement.js's matching entry for the full reasoning).
          id: 'deleted-bills-report',
          title: 'Cancelled Bills Report',
          type: 'item',
          // /banquet suffix (2026-09-09) — deep-links straight into this module's own rows on the
          // shared cross-module report instead of defaulting to "All Modules" (see
          // DeletedBillsReport.jsx's matching comment). A route param, not a query string — the
          // sidebar's active-highlight (NavItem/NavCollapse) does exact `item.url === pathname`
          // matching that a query string would silently break.
          url: '/report/deleted-bills-report/banquet',
          permissionKey: 'deleted-bills-report',
          icon: icons.IconBan,
          breadcrumbs: false
        }
      ]
    },
    {
      id: 'banquet-masters',
      title: 'Masters',
      type: 'collapse',
      icon: icons.IconToolsKitchen2,
      children: [
        {
          id: 'banquet-service-items',
          title: 'Service Items',
          type: 'item',
          url: '/banquet/masters/service-items',
          permissionKey: 'banquet',
          icon: icons.IconToolsKitchen2,
          breadcrumbs: false
        },
        {
          id: 'banquet-function-rooms',
          title: 'Function Rooms',
          type: 'item',
          url: '/banquet/masters/function-rooms',
          permissionKey: 'banquet',
          icon: icons.IconDoor,
          breadcrumbs: false
        },
        {
          id: 'banquet-properties',
          title: 'Property Master',
          type: 'item',
          url: '/banquet/masters/properties',
          permissionKey: 'banquet',
          icon: icons.IconBuildingSkyscraper,
          breadcrumbs: false
        },
        {
          id: 'banquet-event-types',
          title: 'Event Type Master',
          type: 'item',
          url: '/banquet/masters/event-types',
          permissionKey: 'banquet',
          icon: icons.IconConfetti,
          breadcrumbs: false
        }
      ]
    }
  ]
};

export default banquetManagement;
