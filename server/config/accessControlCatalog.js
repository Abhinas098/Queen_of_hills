const { ROLES } = require("../utils/roles");

const accessControlCatalog = Object.freeze([
  {
    key: "dashboard",
    title: "Dashboard",
    description: "Restaurant overview, sales pulse, and live shift summary.",
    route: "/dashboard",
    menuItemId: "dashboard-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "banquet",
    title: "Banquet",
    description: "Banquet reservation, event planning, and billing workspace.",
    route: "/banquet",
    menuItemId: "banquet-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  // Was missing entirely (2026-07-09 bug fix) — every /hotel/* route is already wrapped in
  // withAccess('hotel', ...) (MainRoutes.jsx) and every hotelManagement.js menu item already
  // carries permissionKey: 'hotel', but with no catalog entry for "hotel", getUserAccessSummary()
  // could never include it in ANY non-super-admin role's allowedKeys — the module was completely
  // invisible/unreachable for Manager (and every other role) regardless of the tenant's plan.
  // Not a security hole (nothing was over-permitted) — the opposite: a real module was
  // unreachable for the role that should have it.
  {
    key: "hotel",
    title: "Hotel Management",
    description: "Hotel front office — room status, bookings, checkout billing, and hotel reports.",
    route: "/hotel/dashboard",
    menuItemId: "hotel-management",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "pos",
    title: "POS",
    description: "Point of sale checkout, billing, and transaction tools.",
    route: "/pos",
    menuItemId: "pos-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER],
  },
  {
    key: "kitchen",
    title: "Kitchen",
    description: "Kitchen tickets, prep flow, and order execution board.",
    route: "/kitchen",
    menuItemId: "kitchen-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CHEF],
  },
  {
    key: "table",
    title: "Table",
    description: "Floor tables, reservations, and active dine-in operations.",
    route: "/table",
    menuItemId: "table-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER],
  },
  {
    key: "order",
    title: "Order",
    description: "Order tracking, edits, and payment state management.",
    route: "/order",
    menuItemId: "order-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER],
  },
  {
    key: "menu-management",
    title: "Menu Item",
    description: "Menu catalog, pricing, and stock availability control.",
    route: "/menu",
    menuItemId: "menu-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  // Happy Hour (2026-11-26). Both are shown only to tenants with happyHourEnabled (AccessControl.jsx).
  {
    key: "happy-hour",
    title: "Happy Hour Offers",
    description: "See, add, edit, turn on or off and delete Happy Hour offers.",
    route: "/happy-hour",
    menuItemId: "happy-hour-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "special-customers",
    title: "Special Customers",
    description: "Add customers for birthday and anniversary offers, and set those offers.",
    route: "/special-customers",
    menuItemId: "special-customers-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "happy-hour-switch",
    title: "Happy Hour On/Off on an Order",
    description: "Turn Happy Hour off, or on again, for one order. This changes the bill.",
    route: null,
    menuItemId: null,
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER],
  },
  {
    key: "inventory",
    title: "Inventory",
    description: "Inventory and stock planning workspace.",
    route: "/inventory",
    menuItemId: "inventory-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    // Shown only to tenants with barInventoryEnabled (AccessControl.jsx).
    key: "bar-inventory",
    title: "Bar Inventory",
    description: "Bar stock: bottles, receipt notes and stock balance.",
    route: "/bar-inventory",
    menuItemId: "bar-inventory-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    // Shown only to tenants with kitchenInventoryEnabled (AccessControl.jsx).
    key: "kitchen-inventory",
    title: "Kitchen Inventory",
    description: "Kitchen stock received from Main Inventory, and requests for more.",
    route: "/kitchen-inventory",
    menuItemId: "kitchen-inventory-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    // Shown only to tenants with puffInventoryEnabled (AccessControl.jsx).
    key: "puff-inventory",
    title: "Puff Inventory",
    description: "Puff stock received from Main Inventory, and requests for more.",
    route: "/puff-inventory",
    menuItemId: "puff-inventory-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "staff",
    title: "Staff",
    description: "Team directory, staffing overview, and role assignment area.",
    route: "/staff",
    menuItemId: "staff-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "access-control",
    title: "Access Control",
    description: "Super admin control center for menu and module permissions.",
    route: "/access-control",
    menuItemId: "access-control-page",
    defaultRoles: [ROLES.SUPER_ADMIN],
  },
  // Online orders (Zomato / Swiggy). Shown in Access Control, the menu and the routes only for a company with
  // Tenant.onlineOrdersEnabled. One key per job, so the menu, the page, the alert and the API always agree.
  {
    key: "online-orders",
    title: "Online Orders",
    description: "Ringing new-order alert, accept / reject, the Online Orders page, kitchen ticket and billing of online orders.",
    route: "/online-orders",
    menuItemId: "online-orders-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER],
  },
  {
    key: "online-orders-report",
    title: "Online Orders Report",
    description: "Zomato / Swiggy orders by source: acceptance, answer time, billed totals, payments, export and send.",
    route: "/report/online-orders",
    menuItemId: "online-orders-report",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "online-orders-settings",
    title: "Online Orders Settings",
    description: "Zomato / Swiggy connections (Dyno), GST rule and ready-in time.",
    route: null,
    menuItemId: null,
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  // Customer ordering from a table QR code or NFC tag (Tenant.qrOrderingEnabled).
  {
    key: "qr-orders",
    title: "QR Table Orders",
    description: "Alert for orders customers place from their phones, and accepting or rejecting them.",
    route: "/qr-orders",
    menuItemId: "qr-orders-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER, ROLES.WAITER],
  },
  {
    key: "qr-ordering",
    title: "Table QR & NFC",
    description: "Create, print and switch off table QR codes and NFC tags, and set up customer ordering.",
    route: "/qr-setup",
    menuItemId: "qr-setup-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "restaurant-report",
    title: "Restaurant Report",
    description: "KOT register, billing register, and GST-wise guest reports.",
    route: "/report",
    menuItemId: "restaurant-report",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    // Deleted -> Cancelled (2026-09-02, brain.md §145) — title/description only (what a Super
    // Admin actually reads in the Access Control permission picker). `key`/`route`/`menuItemId`
    // deliberately unchanged — `key` is matched against already-granted per-role permissions
    // stored in the DB; renaming it would silently revoke this report from every role that
    // currently has it.
    key: "deleted-bills-report",
    title: "Cancelled Bills Report",
    description: "Cross-module audit of cancelled/voided bills — Restaurant, Hotel, and Banquet.",
    route: "/report/deleted-bills-report",
    menuItemId: "deleted-bills-report",
    // Deliberately excludes CASHIER (unlike restaurant-report's other entries, where a stray
    // CASHIER in the route's own checkAccess call does nothing anyway — see the RBAC gotcha noted
    // on posRoutes.js's void route) — this report exists specifically because of a security
    // incident, so viewing deletion history stays Manager+ only even though performing a deletion
    // itself is stricter still (Super Admin only, enforced separately on each delete route).
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  // Receipt Collection Register (2026-11-04, agent.md) — same reasoning as "deleted-bills-report"
  // above: this screen collects payment on any room-posted bill from Restaurant, Other Services, or
  // Banquet, so it gets its own key instead of riding the blanket "hotel" permission. Without this,
  // a role that only has Restaurant/POS access (no Hotel) could never collect a restaurant bill that
  // was mistakenly tagged post-to-room, even though the company has the Hotel module enabled.
  {
    key: "hotel-receipt-collection",
    title: "Receipt Collection",
    description: "Collect payment against any room-posted bill (Restaurant, Other Services, Banquet), independent of the rest of its folio.",
    route: "/hotel/receipt-collection",
    menuItemId: "hotel-receipt-collection",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "communication-settings",
    title: "WhatsApp & Email Settings",
    description: "Configure the company's own WhatsApp (Swiftly) API key and SMTP email account used for sending bills and reports.",
    route: "/communication-settings",
    menuItemId: "communication-settings-page",
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  {
    key: "data-backup",
    title: "Data Backup",
    description: "Download a ZIP backup of this company's own data for a chosen date range, to keep on a local drive.",
    route: "/data-backup",
    menuItemId: "data-backup-page",
    defaultRoles: [ROLES.SUPER_ADMIN],
  },
  {
    key: "data-restore",
    title: "Data Restore",
    description: "Restore a previously downloaded backup ZIP for its exact date range, replacing only that window's data.",
    route: "/data-backup",
    menuItemId: "data-backup-page",
    defaultRoles: [ROLES.SUPER_ADMIN],
  },
  {
    key: "restaurant-edit-kot",
    title: "Edit KOT",
    description: "Allow staff to edit existing Kitchen Order Tickets from the table operations menu.",
    route: null,
    menuItemId: null,
    defaultRoles: [],
  },
  // Security Access point 3/5 (agent.md, 2026-08-28) — off by default (only Super Admin, via its
  // unconditional bypass) so a Super Admin must explicitly grant this per role from the Access
  // Control admin page. Covers Cancel/Delete Bill on Restaurant, Hotel, and Banquet, INCLUDING a
  // bill that already has a GST e-invoice — deliberately NOT the e-invoice's own IRN cancel
  // (generateEinvoice/cancelEinvoice stay hardcoded Super-Admin(+Manager)-only, untouched).
  {
    key: "bill-cancel-access",
    title: "Cancel / Delete Bill",
    description: "Allow cancelling or deleting a settled bill, including one that already has a GST e-invoice.",
    route: null,
    menuItemId: null,
    defaultRoles: [],
  },
  // Billing & Settlement (2026-11-05, agent.md) — fixes a real gap: every checkout/settle/
  // split-checkout/standalone-checkout/collect-partial-payment/edit-info/retag-room/
  // upload-cheque/mark-final-printed/send-whatsapp/send-email route in posRoutes.js was gated
  // with permissionKeys: ["pos", "table"], and the "table" catalog entry's defaultRoles already
  // includes WAITER (it has to, for the floor/KOT screen) — so any Waiter could actually hit the
  // checkout/settle API today even though nobody intended that, and the Make Bill/Settlement UI
  // was never hidden from them either. Giving money-moving actions their OWN key (same pattern as
  // bill-cancel-access/e-invoice above) decouples "can see the table screen" from "can bill/
  // settle" — a role or custom Designation Master designation can now have one without the other.
  // Default excludes WAITER (closing the gap); Super Admin can still grant it to any role,
  // including a custom designation, from the Access Control page.
  {
    key: "restaurant-billing-settlement",
    title: "Billing & Settlement",
    description: "Generate/settle bills, checkout, split/standalone checkout, partial payment collection, edit bill info, upload cheque, and send/mark-printed a bill. Without this, a role is limited to KOT creation/printing only.",
    route: null,
    menuItemId: null,
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER, ROLES.CASHIER],
  },
  // Dashboard Banner Photo (2026-11-07) — who can replace the Hospitality Dashboard's decorative
  // panel with the tenant's own uploaded photo (dashboardBannerRoutes.js). Off by default beyond
  // Manager — a waiter/cashier/chef login shouldn't be able to change branding every other staff
  // member sees on login.
  {
    key: "dashboard-branding",
    title: "Dashboard Banner Photo",
    description: "Upload or replace the custom photo shown on the Hospitality Dashboard's banner panel.",
    route: null,
    menuItemId: null,
    defaultRoles: [ROLES.SUPER_ADMIN, ROLES.MANAGER],
  },
  // E-Invoice generate access — off by default (Super Admin only via unconditional bypass).
  // Enable this for a role (e.g. Manager) from the Access Control page to let that role generate
  // GST IRNs across Restaurant, Hotel, and Banquet. Cancel-IRN stays Super-Admin-only always
  // (it reverses a filed govt record — not configurable).
  {
    key: "e-invoice",
    title: "E-Invoice (GST)",
    description: "Generate GST e-invoices (IRN) for Restaurant, Hotel, and Banquet bills.",
    route: null,
    menuItemId: null,
    defaultRoles: [ROLES.SUPER_ADMIN],
  },
]);

module.exports = accessControlCatalog;
