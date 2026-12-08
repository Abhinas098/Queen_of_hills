import {
  IconBed,
  IconBuilding,
  IconBuildingSkyscraper,
  IconCategory,
  IconCalendarEvent,
  IconToolsKitchen2,
  IconLayoutDashboard,
  IconCash,
  IconReportAnalytics,
  IconChartBar,
  IconCreditCard,
  IconBedFlat,
  IconBox,
  IconClipboardList,
  IconReceipt,
  IconReceipt2,
  IconWorld,
  IconAddressBook,
  IconUserOff,
  IconBriefcase,
  IconGift,
  IconLogout,
  IconMessage2,
  IconTrash,
  IconBan,
  IconFileInvoice,
  IconReceiptOff,
  IconRepeat,
} from '@tabler/icons-react';

const icons = {
  IconBed,
  IconBuilding,
  IconBuildingSkyscraper,
  IconCategory,
  IconCalendarEvent,
  IconToolsKitchen2,
  IconLayoutDashboard,
  IconCash,
  IconReportAnalytics,
  IconChartBar,
  IconCreditCard,
  IconBedFlat,
  IconBox,
  IconClipboardList,
  IconReceipt,
  IconReceipt2,
  IconWorld,
  IconAddressBook,
  IconUserOff,
  IconBriefcase,
  IconGift,
  IconLogout,
  IconMessage2,
  IconTrash,
  IconBan,
  IconFileInvoice,
  IconReceiptOff,
  IconRepeat,
};

const hotelManagement = {
  id: 'hotel-management',
  title: 'Hotel Management',
  type: 'group',
  moduleKey: 'hotel',
  color: '#60a5fa',
  icon: icons.IconBed,
  children: [
    {
      id: 'hotel-masters',
      title: 'Masters',
      type: 'collapse',
      icon: icons.IconCategory,
      children: [
        {
          id: 'hotel-floor',
          title: 'Floor',
          type: 'item',
          url: '/hotel/floor',
          permissionKey: 'hotel',
          icon: icons.IconBuildingSkyscraper,
          breadcrumbs: false
        },
        {
          id: 'hotel-room-category',
          title: 'Room Category',
          type: 'item',
          url: '/hotel/room-type',
          permissionKey: 'hotel',
          icon: icons.IconBuilding,
          breadcrumbs: false
        },
        {
          id: 'hotel-bed-type',
          title: 'Bed Type',
          type: 'item',
          url: '/hotel/bed-type',
          permissionKey: 'hotel',
          icon: icons.IconBedFlat,
          breadcrumbs: false
        },
        {
          id: 'hotel-booking-type',
          title: 'Booking Type',
          type: 'item',
          url: '/hotel/booking-type',
          permissionKey: 'hotel',
          icon: icons.IconCalendarEvent,
          breadcrumbs: false
        },
        {
          id: 'hotel-food-plan',
          title: 'Food Plan',
          type: 'item',
          url: '/hotel/food-plan',
          permissionKey: 'hotel',
          icon: icons.IconToolsKitchen2,
          breadcrumbs: false
        },
        {
          id: 'hotel-service-types',
          title: 'Service Types',
          type: 'item',
          url: '/hotel/service-types',
          permissionKey: 'hotel',
          icon: icons.IconCategory,
          breadcrumbs: false
        },
        {
          id: 'hotel-billing-instructions',
          title: 'Billing Instructions',
          type: 'item',
          url: '/hotel/billing-instructions',
          permissionKey: 'hotel',
          icon: icons.IconReceipt,
          breadcrumbs: false
        },
        {
          id: 'hotel-booked-via',
          title: 'Booked Via',
          type: 'item',
          url: '/hotel/booked-via',
          permissionKey: 'hotel',
          icon: icons.IconWorld,
          breadcrumbs: false
        },
        {
          id: 'hotel-companies',
          title: 'Company Master',
          type: 'item',
          url: '/hotel/companies',
          permissionKey: 'hotel',
          icon: icons.IconAddressBook,
          breadcrumbs: false
        },
        {
          id: 'hotel-rooms',
          title: 'Room',
          type: 'item',
          url: '/hotel/rooms',
          permissionKey: 'hotel',
          icon: icons.IconBed,
          breadcrumbs: false
        },
        {
          id: 'hotel-inventory-items',
          title: 'Inventory',
          type: 'item',
          url: '/hotel/inventory-items',
          permissionKey: 'hotel',
          icon: icons.IconBox,
          breadcrumbs: false
        },
        {
          id: 'hotel-inventory-categories',
          title: 'Inventory Categories',
          type: 'item',
          url: '/hotel/inventory-categories',
          permissionKey: 'hotel',
          icon: icons.IconCategory,
          breadcrumbs: false
        }
      ]
    },
    {
      id: 'hotel-transactions',
      title: 'Transactions',
      type: 'collapse',
      icon: icons.IconCash,
      children: [
        {
          id: 'hotel-dashboard',
          title: 'Dashboard',
          type: 'item',
          url: '/hotel/dashboard',
          permissionKey: 'hotel',
          icon: icons.IconLayoutDashboard,
          breadcrumbs: false
        },
        {
          id: 'hotel-billing',
          title: 'Billing',
          type: 'item',
          url: '/hotel/billing',
          permissionKey: 'hotel',
          icon: icons.IconCreditCard,
          breadcrumbs: false
        },
        // Receipt Collection Register (2026-11-03, agent.md) — standalone screen, separate from
        // Guest Account's own Collect Payment dialog, to search any tagged bill (Restaurant/Other
        // Services/Banquet) across bookings and collect a partial or full receipt against it,
        // independent of Day End lock on the rest of its folio.
        {
          // Own permissionKey, not the blanket 'hotel' (2026-11-04, agent.md) — this screen
          // collects payment on any room-posted Restaurant/Other Services/Banquet bill, so a role
          // without full Hotel access can still be granted this one permission independently from
          // Access Control (same pattern as 'deleted-bills-report' below).
          id: 'hotel-receipt-collection',
          title: 'Receipt Collection',
          type: 'item',
          url: '/hotel/receipt-collection',
          permissionKey: 'hotel-receipt-collection',
          icon: icons.IconReceipt,
          breadcrumbs: false
        }
      ]
    },
    {
      id: 'hotel-reports',
      title: 'Reports',
      type: 'collapse',
      icon: icons.IconReportAnalytics,
      children: [
        {
          id: 'hotel-inventory-report',
          title: 'Inventory Report',
          type: 'item',
          url: '/hotel/report/inventory',
          permissionKey: 'hotel',
          icon: icons.IconClipboardList,
          breadcrumbs: false
        },
        {
          // Deleted -> Cancelled (2026-09-02, brain.md §145) — label/icon only; id/url/
          // permissionKey kept as-is (permissionKey is matched against already-granted per-role
          // DB permissions — see restaurantManagement.js's matching entry for the full reasoning).
          id: 'deleted-bills-report',
          title: 'Cancelled Bills Report',
          type: 'item',
          // /hotel suffix (2026-09-09) — deep-links straight into this module's own rows on the
          // shared cross-module report instead of defaulting to "All Modules" (see
          // DeletedBillsReport.jsx's matching comment; mirrors banquetManagement.js's fix).
          url: '/report/deleted-bills-report/hotel',
          permissionKey: 'deleted-bills-report',
          icon: icons.IconBan,
          breadcrumbs: false
        },
        {
          id: 'hotel-mis-report',
          title: 'Hotel MIS Report',
          type: 'collapse',
          icon: icons.IconChartBar,
          children: [
            { id: 'mis-inhouse',            title: 'Company InHouse Report',            type: 'item', url: '/hotel/report/inhouse',            permissionKey: 'hotel', icon: icons.IconBed,             breadcrumbs: false },
            { id: 'mis-occupancy-room',     title: 'Occupancy Analysis (Room)',         type: 'item', url: '/hotel/report/occupancy-room',      permissionKey: 'hotel', icon: icons.IconChartBar,        breadcrumbs: false },
            { id: 'mis-occupancy-others',   title: 'Occupancy Analysis (Others)',       type: 'item', url: '/hotel/report/occupancy-others',    permissionKey: 'hotel', icon: icons.IconChartBar,        breadcrumbs: false },
            { id: 'mis-room-sales',         title: 'Room Sales Report',                 type: 'item', url: '/hotel/report/room-sales',          permissionKey: 'hotel', icon: icons.IconCash,            breadcrumbs: false },
            { id: 'mis-room-plan',          title: 'Room Plan Report',                  type: 'item', url: '/hotel/report/room-plan',           permissionKey: 'hotel', icon: icons.IconBed,             breadcrumbs: false },
            { id: 'mis-guest',              title: 'Guest Report',                      type: 'item', url: '/hotel/report/guest',               permissionKey: 'hotel', icon: icons.IconReportAnalytics, breadcrumbs: false },
            { id: 'mis-repeat-customer',    title: 'Repeated Customer Report',          type: 'item', url: '/hotel/report/repeat-customer',     permissionKey: 'hotel', icon: icons.IconRepeat,          breadcrumbs: false },
            { id: 'mis-guest-gst',          title: 'Guest Wise GST Report',             type: 'item', url: '/hotel/report/guest-gst',           permissionKey: 'hotel', icon: icons.IconReportAnalytics, breadcrumbs: false },
            { id: 'mis-special-requests',   title: 'Guest Special Requests',            type: 'item', url: '/hotel/report/special-requests',    permissionKey: 'hotel', icon: icons.IconMessage2,        breadcrumbs: false },
            { id: 'mis-guest-feedback',     title: 'Guest Feedback Report',             type: 'item', url: '/hotel/report/guest-feedback',      permissionKey: 'hotel', icon: icons.IconReportAnalytics, breadcrumbs: false },
            { id: 'mis-day-end',            title: 'Day End Report',                    type: 'item', url: '/hotel/report/day-end',             permissionKey: 'hotel', icon: icons.IconCalendarEvent,   breadcrumbs: false },
            { id: 'mis-manager-report',     title: 'Manager Report',                    type: 'item', url: '/hotel/report/manager-report',      permissionKey: 'hotel', icon: icons.IconBriefcase,       breadcrumbs: false },
            { id: 'mis-future-booking',     title: 'Future Booking',                    type: 'item', url: '/hotel/report/future-booking',      permissionKey: 'hotel', icon: icons.IconCalendarEvent,   breadcrumbs: false },
            { id: 'mis-future-adv',         title: 'Future Booking Adv. Receipt',       type: 'item', url: '/hotel/report/future-booking-adv',  permissionKey: 'hotel', icon: icons.IconCalendarEvent,   breadcrumbs: false },
            { id: 'mis-no-show',            title: 'No Show Report',                    type: 'item', url: '/hotel/report/no-show',             permissionKey: 'hotel', icon: icons.IconUserOff,         breadcrumbs: false },
            { id: 'mis-early-checkout',     title: 'Early Checkout Report',             type: 'item', url: '/hotel/report/early-checkout',      permissionKey: 'hotel', icon: icons.IconLogout,          breadcrumbs: false },
            { id: 'mis-commission',         title: 'Commission Report',                 type: 'item', url: '/hotel/report/commission',          permissionKey: 'hotel', icon: icons.IconCash,            breadcrumbs: false },
            { id: 'mis-booking-register',   title: 'Booking Register',                  type: 'item', url: '/hotel/report/booking-register',    permissionKey: 'hotel', icon: icons.IconCalendarEvent,   breadcrumbs: false },
            { id: 'mis-consolidated-billing', title: 'Consolidated Billing Report',     type: 'item', url: '/hotel/report/consolidated-billing', permissionKey: 'hotel', icon: icons.IconReceipt2,       breadcrumbs: false },
            { id: 'mis-all-billing-register', title: 'All Billing Register',            type: 'item', url: '/hotel/report/all-billing-register', permissionKey: 'hotel', icon: icons.IconReceipt2,       breadcrumbs: false },
            { id: 'mis-receipt-register',    title: 'Receipt Register',                type: 'item', url: '/hotel/report/receipt-register',     permissionKey: 'hotel', icon: icons.IconCreditCard,     breadcrumbs: false },
            { id: 'mis-advance-receipt',     title: 'Advance Receipt Report',          type: 'item', url: '/hotel/report/advance-receipt-register', permissionKey: 'hotel', icon: icons.IconCreditCard,  breadcrumbs: false },
            { id: 'mis-cashier-summary',     title: 'Cashier Summary Report',          type: 'item', url: '/hotel/report/cashier-summary',     permissionKey: 'hotel', icon: icons.IconCreditCard,     breadcrumbs: false },
            { id: 'mis-party-ledger',       title: 'Party Ledger',                      type: 'item', url: '/hotel/report/party-ledger',        permissionKey: 'hotel', icon: icons.IconCreditCard,     breadcrumbs: false },
            { id: 'mis-third-party-ledger', title: 'Third Party Ledger',                type: 'item', url: '/hotel/report/third-party-ledger',  permissionKey: 'hotel', icon: icons.IconWorld,          breadcrumbs: false },
            { id: 'mis-forecast',           title: 'Forecast Report',                  type: 'item', url: '/hotel/report/forecast',            permissionKey: 'hotel', icon: icons.IconChartBar,        breadcrumbs: false },
            { id: 'mis-room-register',      title: 'Room Register',                     type: 'item', url: '/hotel/report/room-register',       permissionKey: 'hotel', icon: icons.IconBed,             breadcrumbs: false },
            { id: 'mis-complimentary',      title: 'Complimentary Room Report',         type: 'item', url: '/hotel/report/complimentary',       permissionKey: 'hotel', icon: icons.IconGift,            breadcrumbs: false },
            { id: 'mis-room-cancellations', title: 'Room Cancellation Register',        type: 'item', url: '/hotel/report/room-cancellations',  permissionKey: 'hotel', icon: icons.IconBan,             breadcrumbs: false }
          ]
        }
      ]
    },
    // GST Reports (2026-10-04) — company-wide GSTR-1 style reports (GstReports.jsx), one page with
    // a tab per report; each item deep-links to its own tab.
    // Hidden from the Hotel sidebar (2026-12-07): GST Reports are shown under Restaurant Report.
    // The /hotel/report/gst/* routes are kept; uncomment to show this menu again.
    // {
    //   id: 'hotel-gst-reports',
    //   title: 'GST Reports',
    //   type: 'collapse',
    //   icon: icons.IconFileInvoice,
    //   children: [
    //     { id: 'gst-b2b',  title: 'B2B Invoices',       type: 'item', url: '/hotel/report/gst/b2b',  permissionKey: 'hotel', icon: icons.IconReceipt2,        breadcrumbs: false },
    //     { id: 'gst-b2c',  title: 'B2C Invoices',       type: 'item', url: '/hotel/report/gst/b2c',  permissionKey: 'hotel', icon: icons.IconReceipt,         breadcrumbs: false },
    //     { id: 'gst-nil',  title: 'Nil Rated Invoices', type: 'item', url: '/hotel/report/gst/nil',  permissionKey: 'hotel', icon: icons.IconReceiptOff,      breadcrumbs: false },
    //     { id: 'gst-hsn',  title: 'HSN/SAC Summary',    type: 'item', url: '/hotel/report/gst/hsn',  permissionKey: 'hotel', icon: icons.IconReportAnalytics, breadcrumbs: false },
    //     { id: 'gst-docs', title: 'Document Summary',   type: 'item', url: '/hotel/report/gst/docs', permissionKey: 'hotel', icon: icons.IconClipboardList,   breadcrumbs: false }
    //   ]
    // }
  ]
};

export default hotelManagement;
