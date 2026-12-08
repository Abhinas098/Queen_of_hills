// Permission keys mirror the web accessControl catalog.
// Web route -> Flutter gate mapping lives in the router + guards.

/// Mirrors server/utils/roles.js normalizeRole: the API returns the RAW
/// stored role string (e.g. the seeded "super-admin"), so comparison must
/// normalize first — never compare role strings directly.
String normalizeRole(String role) {
  final r = role
      .trim()
      .toLowerCase()
      .replaceAll(RegExp(r'[-_]+'), ' ')
      .replaceAll(RegExp(r'\s+'), ' ');
  switch (r) {
    case 'admin':
    case 'super admin':
    case 'superadmin':
      return 'super admin';
    case 'biller':
    case 'billing':
    case 'cahier':
      return 'cashier';
    case 'chief':
    case 'kitchen':
      return 'chef';
    default:
      return r;
  }
}

bool isSuperAdmin(String role) => normalizeRole(role) == 'super admin';
abstract final class Permits {
  static const dashboard = 'dashboard';
  static const pos = 'pos';
  static const table = 'table';
  static const order = 'order';
  static const kitchen = 'kitchen';
  static const menuManagement = 'menu-management';
  static const inventory = 'inventory';
  static const staff = 'staff';
  static const accessControl = 'access-control';
  static const printSettings = 'print-settings';
  static const restaurantReport = 'restaurant-report';
  static const deletedBills = 'deleted-bills-report';
  static const editKot = 'restaurant-edit-kot';
  static const billCancel = 'bill-cancel-access';
  static const banquet = 'banquet';
  /// Web access-control key "E-Invoice (GST)" (2026-10-09) — manager-configurable.
  static const einvoice = 'e-invoice';
  /// Web route /communication-settings (WhatsApp & Email Settings page).
  static const communicationSettings = 'communication-settings';
  static const billingSettlement = 'restaurant-billing-settlement';
  /// Happy Hour offers page (web /happy-hour, 2026-11-26).
  static const happyHour = 'happy-hour';
  /// Turn Happy Hour off / on for one order (web HappyHourBar switch).
  static const happyHourSwitch = 'happy-hour-switch';
  /// Birthday / anniversary customers page (web /special-customers, 2026-11-27).
  static const specialCustomers = 'special-customers';
  /// Bar Inventory page (web /bar-inventory, 2026-11-27).
  static const barInventory = 'bar-inventory';
  /// Kitchen / Puff Inventory pages (web /kitchen-inventory, /puff-inventory).
  static const kitchenInventory = 'kitchen-inventory';
  static const puffInventory = 'puff-inventory';
  /// Online Orders (Zomato / Swiggy): the ringing alert, the page and Accept / Reject (web `online-orders`).
  static const onlineOrders = 'online-orders';
  /// Table QR ordering: the ringing alert, the page and Accept / Reject (web `qr-orders`).
  static const qrOrders = 'qr-orders';
}

/// Per-tenant Super Admin switches (Tenant booleans sent in `printConfig`). A gate that lists a
/// flag is absent unless the switch is on (web `tenantFlag` on the menu item + TenantFlagGuard).
abstract final class TenantFlags {
  static const happyHour = 'happyHourEnabled';
  static const birthdayOffer = 'birthdayOfferEnabled';
  static const discountReport = 'discountReportEnabled';
  static const modifiedBillsReport = 'modifiedBillsReportEnabled';
  static const modifiedKotReport = 'modifiedKotReportEnabled';
  /// Online Orders (Zomato / Swiggy) switch: the alert, page and menu entry are absent without it.
  static const onlineOrders = 'onlineOrdersEnabled';
  /// Customer ordering from a table QR code or NFC tag.
  static const qrOrdering = 'qrOrderingEnabled';
  /// Separate Bar Order Tickets (KOT for food, BOT for the bar).
  static const bot = 'botEnabled';
  static const separateBarBill = 'separateBarBillEnabled';
  static const allItemSales = 'allItemSalesReportEnabled';
}

/// Tenant plan modules — mirror `moduleKey` in client/src/menu-items/restaurantManagement.js
/// and server/middlewares/moduleGuard.js. The login/me payload already carries the *effective*
/// list (plan modules + virtual ones such as `kitchen`, `restaurant-inventory`, `portion-control`).
abstract final class Modules {
  static const restaurant = 'restaurant';
  static const takeaway = 'takeaway';
  static const kitchen = 'kitchen';
  static const inventory = 'restaurant-inventory';
  static const inventoryLedger = 'restaurant-inventory-ledger';
  static const portionControl = 'portion-control';
  static const staff = 'staff';
  static const reports = 'reports';
  static const barModule = 'bar-module';
  static const sweetShop = 'sweet-shop';
  static const hotel = 'hotel';
  /// Tenant.barInventoryEnabled, merged into modules by the server (tenantResolver.js).
  static const barInventory = 'bar-inventory';
  /// Tenant.kitchenInventoryEnabled / puffInventoryEnabled, merged into modules by the server.
  static const kitchenInventory = 'kitchen-inventory';
  static const puffInventory = 'puff-inventory';
  /// Stock requests from Bar / Kitchen / Puff to Main Inventory.
  static const inventoryTransfer = 'inventory-transfer';
}

/// One gate = a web permission key (any-of) AND a tenant module (any-of) AND every tenant flag
/// listed. Empty list = no requirement on that axis. Feature absent, not disabled (agent.md §8).
class Gate {
  final List<String> permits;
  final List<String> modules;
  final List<String> flags;
  const Gate({this.permits = const [], this.modules = const [], this.flags = const []});
}

/// Route prefix -> gate, copied from the web menu definition so deep links and
/// the nav grid can never disagree about who may open a screen.
const Map<String, Gate> routeGates = {
  // Dashboard = super admin / manager only (web access-control catalog). Without a gate here every
  // role got the Home tab, and a waiter or cashier landed on "Forbidden: You do not have access".
  '/dashboard': Gate(permits: [Permits.dashboard]),
  '/floor': Gate(permits: [Permits.table, Permits.pos], modules: [Modules.restaurant]),
  // Web /order = withAccess('order') + moduleKey 'kitchen'. It used to also admit `table`/`pos`, so
  // a WAITER got an Orders tab that renders the kitchen ticket board — which the server refuses
  // them (GET /kitchen needs `kitchen`), so it could only ever show a previous session's tickets.
  '/orders': Gate(permits: [Permits.order], modules: [Modules.kitchen]),
  '/kitchen': Gate(permits: [Permits.kitchen], modules: [Modules.kitchen]),
  // POS = where take-away / delivery orders are taken; Take Away = the daily dashboard (web menu).
  '/pos': Gate(permits: [Permits.pos], modules: [Modules.restaurant]),
  '/takeaway': Gate(permits: [Permits.order], modules: [Modules.takeaway]),
  // Room Service needs a hotel property: the picker reads checked-in bookings (hotel module) and
  // the order is charged to the room folio.
  '/takeaway-pending': Gate(permits: [Permits.order], modules: [Modules.takeaway]),
  '/room-service': Gate(permits: [Permits.order], modules: [Modules.hotel]),
  // Web route /channel/:channelKey = withAccess('order').
  '/channel': Gate(permits: [Permits.order]),
  '/menu': Gate(permits: [Permits.menuManagement], modules: [Modules.restaurant, Modules.takeaway]),
  '/inventory': Gate(permits: [Permits.inventory], modules: [Modules.inventory]),
  // Web Inventory.jsx: the Spoilage Report tab exists only with the real inventory ledger.
  '/inventory/spoilage-report':
      Gate(permits: [Permits.inventory], modules: [Modules.inventoryLedger]),
  // Masters hub — web menu: the inventory masters (Company/Stock Item/Location/Item Type/Unit)
  // sit under moduleKey 'portion-control'; Channel + Sale Type are ungated restaurant features
  // (menu-management); Stock Groups live on the web Menu page (menu-management); Designation
  // Master is the staff route (/master/designation, permission 'staff'). The hub opens for anyone
  // who can reach at least one card; each card/deep link is gated below (longest prefix wins).
  '/masters': Gate(permits: [Permits.menuManagement, Permits.staff]),
  '/masters/suppliers': Gate(permits: [Permits.menuManagement], modules: [Modules.portionControl]),
  '/masters/stock-items': Gate(permits: [Permits.menuManagement], modules: [Modules.portionControl]),
  '/masters/locations': Gate(permits: [Permits.menuManagement], modules: [Modules.portionControl]),
  '/masters/item-types': Gate(permits: [Permits.menuManagement], modules: [Modules.portionControl]),
  '/masters/units': Gate(permits: [Permits.menuManagement], modules: [Modules.portionControl]),
  // No module requirement on these four — they were reachable before (portion-control tenants) and
  // the web shows them without it, so nobody loses access.
  '/masters/stock-groups': Gate(permits: [Permits.menuManagement]),
  '/masters/channels': Gate(permits: [Permits.menuManagement]),
  '/masters/sale-types': Gate(permits: [Permits.menuManagement]),
  '/masters/designations': Gate(permits: [Permits.staff, Permits.menuManagement]),
  '/staff': Gate(permits: [Permits.staff], modules: [Modules.staff]),
  '/reports': Gate(permits: [Permits.restaurantReport], modules: [Modules.reports]),
  // Reports that come with a Super Admin switch (web menu-items tenantFlag).
  // Absent for a company that is not GST registered (web menu).
  '/reports/gst': Gate(permits: [Permits.restaurantReport], modules: [Modules.reports], flags: ['gstRegistered']),
  '/reports/bot-register': Gate(permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.bot]),
  '/reports/food-billing': Gate(permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.separateBarBill]),
  '/reports/liquor-billing': Gate(permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.separateBarBill]),
  '/reports/all-item-sale': Gate(permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.allItemSales]),
  '/reports/online-orders-report': Gate(permits: ['online-orders-report'], modules: [Modules.reports], flags: [TenantFlags.onlineOrders]),
  '/reports/happy-hour': Gate(
      permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.happyHour]),
  '/reports/special-offer': Gate(
      permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.birthdayOffer]),
  '/reports/discount': Gate(
      permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.discountReport]),
  '/reports/modified-bills': Gate(
      permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.modifiedBillsReport]),
  '/reports/modified-kot': Gate(
      permits: [Permits.restaurantReport], modules: [Modules.reports], flags: [TenantFlags.modifiedKotReport]),
  // Web /happy-hour, /special-customers, /bar-inventory.
  '/happy-hour': Gate(
      permits: [Permits.happyHour], modules: [Modules.restaurant], flags: [TenantFlags.happyHour]),
  '/special-customers': Gate(
      permits: [Permits.specialCustomers], modules: [Modules.restaurant], flags: [TenantFlags.birthdayOffer]),
  '/bar-inventory': Gate(permits: [Permits.barInventory], modules: [Modules.barInventory]),
  '/kitchen-inventory': Gate(permits: [Permits.kitchenInventory], modules: [Modules.kitchenInventory]),
  '/puff-inventory': Gate(permits: [Permits.puffInventory], modules: [Modules.puffInventory]),
  // Web /online-orders (Tenant.onlineOrdersEnabled + `online-orders`; the API accepts the restaurant OR takeaway plan).
  '/online-orders': Gate(
      permits: [Permits.onlineOrders], modules: [Modules.restaurant, Modules.takeaway], flags: [TenantFlags.onlineOrders]),
  // Web /qr-orders (Tenant.qrOrderingEnabled + `qr-orders`).
  '/qr-orders': Gate(permits: [Permits.qrOrders], modules: [Modules.restaurant], flags: [TenantFlags.qrOrdering]),
  // Reuses the existing communication-settings key: no new permission has to be granted to every
  // existing role. The notification inbox itself (dashboard bell) remains available to all roles.
  '/notification-settings': Gate(permits: [Permits.communicationSettings]),
};

/// Longest-prefix match so `/reports/billing` resolves to `/reports`.
Gate? gateForPath(String path) {
  Gate? best;
  var bestLen = -1;
  for (final e in routeGates.entries) {
    if ((path == e.key || path.startsWith('${e.key}/')) && e.key.length > bestLen) {
      best = e.value;
      bestLen = e.key.length;
    }
  }
  return best;
}
