import {
  IconClipboardList,
  IconChefHat,
  IconLayoutGrid,
  IconNotebook,
  IconReceipt2,
  IconSalad,
  IconUsersGroup,
  IconReportAnalytics,
  IconFileDescription,
  IconFileInvoice,
  IconChartBar,
  IconReceiptTax,
  IconShoppingBag,
  IconGlass,
  IconGlassCocktail,
  IconBread,
  IconBan,
  IconFileX,
  IconDashboard,
  IconEdit,
  IconCircleX,
  IconTrash,
  IconDatabase,
  IconBuildingWarehouse,
  IconBox,
  IconMapPin,
  IconCategory,
  IconRuler2,
  IconUserStar,
  IconCash,
  IconRepeat,
  IconBrandWhatsapp,
  IconConfetti,
  IconWallet,
  IconRoute,
  IconTags,
  IconClockHour4,
  IconCake,
  IconBell,
  IconTruckDelivery,
  IconPrinter,
  IconQrcode,
  IconDeviceMobile
} from '@tabler/icons-react';

const icons = {
  IconQrcode,
  IconDeviceMobile,
  IconTruckDelivery,
  IconClipboardList,
  IconChefHat,
  IconLayoutGrid,
  IconNotebook,
  IconReceipt2,
  IconSalad,
  IconUsersGroup,
  IconReportAnalytics,
  IconFileDescription,
  IconFileInvoice,
  IconChartBar,
  IconReceiptTax,
  IconShoppingBag,
  IconGlass,
  IconGlassCocktail,
  IconBread,
  IconBan,
  IconFileX,
  IconDashboard,
  IconEdit,
  IconCircleX,
  IconTrash,
  IconDatabase,
  IconBuildingWarehouse,
  IconBox,
  IconMapPin,
  IconCategory,
  IconRuler2,
  IconUserStar,
  IconCash,
  IconRepeat,
  IconBrandWhatsapp,
  IconConfetti,
  IconWallet,
  IconRoute,
  IconTags,
  IconClockHour4,
  IconCake,
  IconBell,
  IconPrinter
};

const restaurantManagement = {
  id: 'restaurant-management',
  title: 'Restaurant Management',
  type: 'group',
  color: '#4ade80',
  icon: icons.IconChefHat,
  children: [
    // ── Set up, in the order it is done: tables, then the menu, their QR codes and the printers.
    {
      id: 'table-page',
      title: 'Table',
      type: 'item',
      url: '/table',
      permissionKey: 'table',
      moduleKey: 'restaurant',
      icon: icons.IconLayoutGrid,
      breadcrumbs: false
    },
    {
      id: 'menu-page',
      title: 'Menu Item',
      type: 'item',
      url: '/menu',
      permissionKey: 'menu-management',
      moduleKey: ['restaurant', 'takeaway'],
      icon: icons.IconSalad,
      breadcrumbs: false
    },
    {
      id: 'qr-setup-page',
      title: 'Table QR & NFC',
      type: 'item',
      url: '/qr-setup',
      permissionKey: 'qr-ordering',
      moduleKey: 'restaurant',
      tenantFlag: 'qrOrderingEnabled',
      icon: icons.IconQrcode,
      breadcrumbs: false
    },
    {
      // Kitchen grouping and, with the Print Agent, the printers. Same access as the Menu Item page.
      id: 'print-stations-page',
      title: 'Print Stations',
      type: 'item',
      url: '/print-stations',
      permissionKey: 'menu-management',
      moduleKey: ['restaurant', 'takeaway'],
      icon: icons.IconPrinter,
      breadcrumbs: false
    },
    // ── Taking an order and cooking it.
    {
      id: 'pos-page',
      title: 'POS',
      type: 'item',
      url: '/pos',
      permissionKey: 'pos',
      moduleKey: 'restaurant',
      hideInMenuForRoles: ['manager', 'super admin', 'super-admin', 'admin'],
      icon: icons.IconReceipt2,
      breadcrumbs: false
    },
    {
      id: 'takeaway-page',
      title: 'Take Away',
      type: 'item',
      url: '/takeaway',
      permissionKey: 'order',
      moduleKey: 'takeaway',
      icon: icons.IconShoppingBag,
      breadcrumbs: false
    },
    {
      id: 'qr-orders-page',
      title: 'QR Orders',
      type: 'item',
      url: '/qr-orders',
      permissionKey: 'qr-orders',
      moduleKey: 'restaurant',
      tenantFlag: 'qrOrderingEnabled',
      icon: icons.IconDeviceMobile,
      breadcrumbs: false
    },
    {
      // Online Orders (2026-12-02): accepted Zomato / Swiggy / website orders, from ready to billed.
      id: 'online-orders-page',
      title: 'Online Orders',
      type: 'item',
      url: '/online-orders',
      permissionKey: 'online-orders',
      moduleKey: 'restaurant',
      tenantFlag: 'onlineOrdersEnabled',
      icon: icons.IconTruckDelivery,
      breadcrumbs: false
    },
    {
      // moduleKey: 'kitchen' (2026-09-10, agent.md) — a tenant-level disable switch
      // (tenantModel.kitchenEnabled) merges/omits this virtual module independently of the
      // 'restaurant' plan module, so a Super Admin can hide this screen even for tenants that
      // otherwise have the restaurant module.
      id: 'kitchen-page',
      title: 'Kitchen',
      type: 'item',
      url: '/kitchen',
      permissionKey: 'kitchen',
      moduleKey: 'kitchen',
      icon: icons.IconChefHat,
      breadcrumbs: false
    },
    // Order tab hidden for now (2026-12-08): the Kitchen screen is enough. The page and its
    // /order route are kept; remove these comment marks to bring the tab back.
    // {
    //   // moduleKey: 'kitchen' (2026-09-10, agent.md) — same tenant-level disable switch as the
    //   // Kitchen page above; grouped together since the client's ask named them as a pair.
    //   id: 'order-page',
    //   title: 'Order',
    //   type: 'item',
    //   url: '/order',
    //   permissionKey: 'order',
    //   moduleKey: 'kitchen',
    //   icon: icons.IconClipboardList,
    //   breadcrumbs: false
    // },
    // ── Stock.
    {
      id: 'inventory-page',
      title: 'Inventory',
      type: 'item',
      url: '/inventory',
      permissionKey: 'inventory',
      moduleKey: 'restaurant-inventory',
      icon: icons.IconNotebook,
      breadcrumbs: false
    },
    {
      // Super Admin per-tenant switch (Tenant.barInventoryEnabled), as the 'bar-inventory' module.
      id: 'bar-inventory-page',
      title: 'Bar Inventory',
      type: 'item',
      url: '/bar-inventory',
      permissionKey: 'bar-inventory',
      moduleKey: 'bar-inventory',
      icon: icons.IconGlass,
      breadcrumbs: false
    },
    {
      // Super Admin per-tenant switch (Tenant.kitchenInventoryEnabled), as the 'kitchen-inventory' module.
      id: 'kitchen-inventory-page',
      title: 'Kitchen Inventory',
      type: 'item',
      url: '/kitchen-inventory',
      permissionKey: 'kitchen-inventory',
      moduleKey: 'kitchen-inventory',
      icon: icons.IconChefHat,
      breadcrumbs: false
    },
    {
      // Super Admin per-tenant switch (Tenant.puffInventoryEnabled), as the 'puff-inventory' module.
      id: 'puff-inventory-page',
      title: 'Puff Inventory',
      type: 'item',
      url: '/puff-inventory',
      permissionKey: 'puff-inventory',
      moduleKey: 'puff-inventory',
      icon: icons.IconBread,
      breadcrumbs: false
    },
    // ── Offers and customers.
    {
      // Super Admin per-tenant switch (Tenant.happyHourEnabled) — absent unless turned on.
      id: 'happy-hour-page',
      title: 'Happy Hour',
      type: 'item',
      url: '/happy-hour',
      permissionKey: 'happy-hour',
      moduleKey: 'restaurant',
      tenantFlag: 'happyHourEnabled',
      icon: icons.IconClockHour4,
      breadcrumbs: false
    },
    {
      // Super Admin per-tenant switch (Tenant.birthdayOfferEnabled) — absent unless turned on.
      id: 'special-customers-page',
      title: 'Special Customers',
      type: 'item',
      url: '/special-customers',
      permissionKey: 'special-customers',
      moduleKey: 'restaurant',
      tenantFlag: 'birthdayOfferEnabled',
      icon: icons.IconCake,
      breadcrumbs: false
    },
    // ── Masters, staff and settings.
    {
      id: 'restaurant-master',
      title: 'Master',
      type: 'collapse',
      // Independent per-tenant switch (Super Admin's Portion Control toggle) — same one that
      // gates the Menu Item dialog's Portion Control section, see brain.md §137.
      moduleKey: 'portion-control',
      icon: icons.IconDatabase,
      children: [
        {
          id: 'master-company',
          title: 'Company Master',
          type: 'item',
          url: '/master/company',
          permissionKey: 'menu-management',
          icon: icons.IconBuildingWarehouse,
          breadcrumbs: false
        },
        {
          id: 'master-stock-item',
          title: 'Stock Item Master',
          type: 'item',
          url: '/master/stock-item',
          permissionKey: 'menu-management',
          icon: icons.IconBox,
          breadcrumbs: false
        },
        {
          id: 'master-location',
          title: 'Location Master',
          type: 'item',
          url: '/master/location',
          permissionKey: 'menu-management',
          icon: icons.IconMapPin,
          breadcrumbs: false
        },
        {
          id: 'master-item-type',
          title: 'Item Type Master',
          type: 'item',
          url: '/master/item-type',
          permissionKey: 'menu-management',
          icon: icons.IconCategory,
          breadcrumbs: false
        },
        {
          id: 'master-unit',
          title: 'Unit Master',
          type: 'item',
          url: '/master/unit',
          permissionKey: 'menu-management',
          icon: icons.IconRuler2,
          breadcrumbs: false
        }
      ]
    },
    {
      // Single item, not a collapse group (2026-11-22, simplified per user feedback) — "Event" is
      // no longer a separate master; it's just another Channel Master row, same as Dine In/Bar.
      // Not gated by moduleKey 'portion-control' (unlike the group above) — Channel Master is a
      // general restaurant feature, every tenant with the restaurant module can use it.
      id: 'master-channel',
      title: 'Channel Master',
      type: 'item',
      url: '/master/channel',
      permissionKey: 'menu-management',
      icon: icons.IconRoute,
      breadcrumbs: false
    },
    {
      // Sale Type Master (2026-11-23) — flat, channel-independent list (Birthday Sale, Event Sale,
      // Corporate Sale). Unlike Channel Master's own per-channel nested Types, these show up as a
      // dropdown on every channel's order screen without ever needing to create/edit a channel.
      id: 'master-sale-type',
      title: 'Sale Type Master',
      type: 'item',
      url: '/master/sale-type',
      permissionKey: 'menu-management',
      icon: icons.IconTags,
      breadcrumbs: false
    },
    {
      id: 'staff-page',
      title: 'Staff',
      type: 'item',
      url: '/staff',
      permissionKey: 'staff',
      moduleKey: 'staff',
      icon: icons.IconUsersGroup,
      breadcrumbs: false
    },
    {
      id: 'communication-settings-page',
      title: 'WhatsApp & Email Settings',
      type: 'item',
      url: '/communication-settings',
      permissionKey: 'communication-settings',
      moduleKey: 'restaurant',
      icon: icons.IconBrandWhatsapp,
      breadcrumbs: false
    },
    {
      id: 'notification-settings-page',
      title: 'Notification Settings',
      type: 'item',
      url: '/notification-settings',
      permissionKey: 'communication-settings',
      moduleKey: 'restaurant',
      icon: icons.IconBell,
      breadcrumbs: false
    },
    // ── Reports.
    {
      id: 'restaurant-report',
      title: 'Restaurant Report',
      type: 'collapse',
      moduleKey: 'reports',
      icon: icons.IconReportAnalytics,
      children: [
        {
          id: 'kot-register',
          title: 'KOT Register',
          type: 'item',
          url: '/report/kot-register',
          permissionKey: 'restaurant-report',
          icon: icons.IconFileDescription,
          breadcrumbs: false
        },
        {
          // Bar tickets, for a company with separate KOT / BOT switched on.
          id: 'bot-register',
          title: 'BOT Register',
          type: 'item',
          url: '/report/bot-register',
          permissionKey: 'restaurant-report',
          tenantFlag: 'botEnabled',
          icon: icons.IconGlassCocktail,
          breadcrumbs: false
        },
        {
          id: 'billing-register',
          title: 'All Billing Register',
          type: 'item',
          url: '/report/billing-register',
          permissionKey: 'restaurant-report',
          icon: icons.IconFileInvoice,
          breadcrumbs: false
        },
        {
          id: 'food-billing-register',
          title: 'Food Billing Register',
          type: 'item',
          url: '/report/food-billing-register',
          permissionKey: 'restaurant-report',
          tenantFlag: 'separateBarBillEnabled',
          icon: icons.IconFileInvoice,
          breadcrumbs: false
        },
        {
          id: 'liquor-billing-register',
          title: 'Liquor Billing Register',
          type: 'item',
          url: '/report/liquor-billing-register',
          permissionKey: 'restaurant-report',
          tenantFlag: 'separateBarBillEnabled',
          icon: icons.IconGlassCocktail,
          breadcrumbs: false
        },
        {
          // Online Orders Report: only for a company with Online Orders switched on.
          id: 'online-orders-report',
          title: 'Online Orders Report',
          type: 'item',
          url: '/report/online-orders',
          permissionKey: 'online-orders-report',
          tenantFlag: 'onlineOrdersEnabled',
          icon: icons.IconTruckDelivery,
          breadcrumbs: false
        },
        {
          id: 'cancel-kot',
          title: 'Cancel Order Report',
          type: 'item',
          url: '/report/cancel-kot',
          permissionKey: 'restaurant-report',
          icon: icons.IconFileX,
          breadcrumbs: false
        },
        {
          id: 'event-report',
          title: 'Event Report',
          type: 'item',
          url: '/report/event-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconConfetti,
          breadcrumbs: false
        },
        {
          id: 'btc-report',
          title: 'BTC Report',
          type: 'item',
          url: '/report/btc-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconCash,
          breadcrumbs: false
        },
        {
          id: 'on-account-report',
          title: 'On Account Report',
          type: 'item',
          url: '/report/on-account-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconWallet,
          breadcrumbs: false
        },
        {
          id: 'bar-stock-report',
          title: 'Bar Stock Report',
          type: 'item',
          url: '/report/bar-stock-report',
          permissionKey: 'restaurant-report',
          moduleKey: 'bar-module',
          icon: icons.IconGlassCocktail,
          breadcrumbs: false
        },
        {
          id: 'excise-report',
          title: 'Excise Report',
          type: 'item',
          url: '/report/excise-report',
          permissionKey: 'restaurant-report',
          moduleKey: 'bar-module',
          icon: icons.IconReceiptTax,
          breadcrumbs: false
        },
        // {
        //   id: 'kot-vs-billing',
        //   title: 'KOT Vs Billing Report',
        //   type: 'item',
        //   url: '/report/kot-vs-billing',
        //   permissionKey: 'restaurant-report',
        //   icon: icons.IconChartBar,
        //   breadcrumbs: false
        // },
        {
          id: 'restaurant-day-end',
          title: 'Day End Report',
          type: 'item',
          url: '/report/day-end',
          permissionKey: 'restaurant-report',
          icon: icons.IconClipboardList,
          breadcrumbs: false
        },
        {
          id: 'restaurant-gst-reports',
          title: 'GST Reports',
          type: 'collapse',
          icon: icons.IconReceiptTax,
          tenantFlag: 'gstRegistered',
          children: [
            ['b2b', 'B2B Invoices'],
            ['b2c', 'B2C Invoices'],
            ['nil', 'Nil Rated Invoices'],
            ['hsn', 'HSN/SAC Summary'],
            ['docs', 'Document Summary']
          ].map(([tab, title]) => ({
            id: `restaurant-gst-${tab}`,
            title,
            type: 'item',
            url: `/report/gst/${tab}`,
            permissionKey: 'restaurant-report',
            tenantFlag: 'gstRegistered',
            icon: icons.IconReceiptTax,
            breadcrumbs: false
          }))
        },
        {
          id: 'gst-wise-guest',
          title: 'Gst Wise Guest',
          type: 'item',
          url: '/report/gst-wise-guest',
          permissionKey: 'restaurant-report',
          icon: icons.IconReceiptTax,
          breadcrumbs: false
        },
        {
          id: 'nc-report',
          title: 'NC Report',
          type: 'item',
          url: '/report/nc-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconBan,
          breadcrumbs: false
        },
        // "Cancel Bill Report" menu entry removed (2026-10-02) — it listed the same restaurant void bills
        // as "Cancelled Bills Report" below (getDeletedBillsReport reads PosTransaction status:'void'), so
        // the menu showed the same report twice. Only the menu item is gone: the /report/void-bill-report
        // route, VoidBillReport.jsx and fetchVoidBillReport stay (the Dashboard still uses the API).
        {
          // Deleted -> Cancelled (2026-09-02, brain.md §145) — user-facing label/icon only.
          // id/url/permissionKey deliberately kept as "deleted-bills-report": permissionKey is
          // matched against accessControlCatalog.js's `key`, which is itself matched against
          // already-granted per-role permissions stored in the DB — renaming it would silently
          // revoke this report from every role that currently has it. The route/component behind
          // the scenes is unchanged too (still DeletedBillsReport.jsx/getDeletedBillsReport);
          // only what a user actually reads/sees changed.
          id: 'deleted-bills-report',
          title: 'Cancelled Bills Report',
          type: 'item',
          // /restaurant suffix (2026-09-09) — deep-links straight into this module's own rows on
          // the shared cross-module report instead of defaulting to "All Modules" (see
          // DeletedBillsReport.jsx's matching comment; mirrors banquetManagement.js's fix).
          url: '/report/deleted-bills-report/restaurant',
          permissionKey: 'deleted-bills-report',
          icon: icons.IconBan,
          breadcrumbs: false
        },
        {
          id: 'all-item-sale',
          title: 'All Item Sales',
          // Super Admin per-tenant switch — absent unless turned on.
          tenantFlag: 'allItemSalesReportEnabled',
          type: 'item',
          url: '/report/all-item-sale',
          permissionKey: 'restaurant-report',
          icon: icons.IconReceiptTax,
          breadcrumbs: false
        },
        {
          id: 'beverage-sale',
          title: 'Beverage Sale',
          type: 'item',
          url: '/report/beverage-sale',
          permissionKey: 'restaurant-report',
          icon: icons.IconGlass,
          breadcrumbs: false
        },
        {
          id: 'food-sale',
          title: 'Food Sale',
          type: 'item',
          url: '/report/food-sale',
          permissionKey: 'restaurant-report',
          icon: icons.IconSalad,
          breadcrumbs: false
        },
        {
          id: 'bar-sale',
          title: 'Bar Sale',
          type: 'item',
          url: '/report/bar-sale',
          permissionKey: 'restaurant-report',
          icon: icons.IconGlassCocktail,
          breadcrumbs: false
        },
        {
          id: 'open-item-sale',
          title: 'Open Item Report',
          type: 'item',
          url: '/report/open-item-sale',
          permissionKey: 'restaurant-report',
          icon: icons.IconEdit,
          breadcrumbs: false
        },
        {
          id: 'sale-dashboard',
          title: 'Sale Dashboard',
          type: 'item',
          url: '/report/sale-dashboard',
          permissionKey: 'restaurant-report',
          icon: icons.IconDashboard,
          breadcrumbs: false
        },
        {
          id: 'daily-sales-report',
          title: 'Daily Sales Report',
          type: 'item',
          url: '/report/daily-sales',
          permissionKey: 'restaurant-report',
          icon: icons.IconChartBar,
          breadcrumbs: false
        },
        {
          id: 'waiter-report',
          title: 'Waiter Report',
          type: 'item',
          url: '/report/waiter-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconUserStar,
          breadcrumbs: false
        },
        {
          id: 'cashier-report',
          title: 'Cashier Report',
          type: 'item',
          url: '/report/cashier-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconCash,
          breadcrumbs: false
        },
        {
          id: 'repeat-customer-report',
          title: 'Repeated Customer Report',
          type: 'item',
          url: '/report/repeat-customer-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconRepeat,
          breadcrumbs: false
        },
        {
          id: 'happy-hour-report',
          tenantFlag: 'happyHourEnabled',
          title: 'Happy Hour Report',
          type: 'item',
          url: '/report/happy-hour-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconClockHour4,
          breadcrumbs: false
        },
        {
          // Comes with the same switch as the Special Customers page.
          id: 'special-offer-report',
          tenantFlag: 'birthdayOfferEnabled',
          title: 'Special Offer Report',
          type: 'item',
          url: '/report/special-offer-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconCake,
          breadcrumbs: false
        },
        {
          id: 'discount-report',
          tenantFlag: 'discountReportEnabled',
          title: 'Discount Report',
          type: 'item',
          url: '/report/discount-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconReceipt2,
          breadcrumbs: false
        },
        {
          id: 'modified-bills-report',
          tenantFlag: 'modifiedBillsReportEnabled',
          title: 'Modified Bills Report',
          type: 'item',
          url: '/report/modified-bills-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconReceipt2,
          breadcrumbs: false
        },
        {
          id: 'modified-kot-report',
          tenantFlag: 'modifiedKotReportEnabled',
          title: 'Modified Orders Report',
          type: 'item',
          url: '/report/modified-kot-report',
          permissionKey: 'restaurant-report',
          icon: icons.IconReceipt2,
          breadcrumbs: false
        }
      ]
    }
  ]
};

export default restaurantManagement;
