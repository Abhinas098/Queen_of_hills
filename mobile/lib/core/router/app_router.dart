import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/auth/permissions.dart';
import '../../core/network/api_client.dart';
import '../../features/auth/auth_state.dart';
import '../../features/auth/data/app_user.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/legal/presentation/legal_screen.dart';
import '../../features/legal/presentation/legal_doc_screen.dart';
import '../legal/legal_config.dart';
import '../legal/legal_texts.dart';
import '../../features/auth/presentation/splash_screen.dart';
import '../../features/dashboard/presentation/dashboard_screen.dart';
import '../../features/tables/presentation/floor_screen.dart';
import '../../features/tables/presentation/table_order_screen.dart';
import '../../features/orders/presentation/orders_screen.dart';
import '../../features/kitchen/presentation/kitchen_screen.dart';
import '../../features/more/presentation/more_screen.dart';
import '../../features/takeaway/presentation/room_service_screen.dart';
import '../../features/takeaway/presentation/takeaway_screen.dart';
import '../../features/takeaway/presentation/takeaway_bills_screen.dart';
import '../../features/menu/presentation/menu_screen.dart';
import '../../features/reports/presentation/reports_hub_screen.dart';
import '../../features/reports/presentation/day_end_screen.dart';
import '../../features/reports/presentation/gst_report_screen.dart';
import '../../features/reports/presentation/more_reports_screens.dart';
import '../../features/reports/presentation/billing_register_screen.dart';
import '../../features/reports/presentation/kot_register_screen.dart';
import '../../features/reports/presentation/generic_report_screen.dart';
import '../../features/reports/presentation/mini_report_screen.dart';
import '../../features/happy_hour/presentation/happy_hour_screen.dart';
import '../../features/special_customers/presentation/special_customers_screen.dart';
import '../../features/bar_inventory/presentation/bar_inventory_screen.dart';
import '../../features/inventory_transfer/presentation/section_inventory_screen.dart';
import '../../features/staff/presentation/staff_screen.dart';
import '../../features/inventory/presentation/inventory_screen.dart';
import '../../features/inventory/presentation/spoilage_report_screen.dart';
import '../../features/masters/presentation/masters_screen.dart';
import '../../features/menu/presentation/stock_groups_screen.dart';
import '../../features/takeaway/presentation/takeaway_pending_screen.dart';
import '../../features/online_orders/presentation/online_orders_screen.dart';
import '../../features/qr_orders/presentation/qr_orders_screen.dart';
import '../../features/profile/presentation/profile_screen.dart';
import '../../features/settings/presentation/settings_screen.dart';
import '../../features/notifications/presentation/notification_settings_screen.dart';
import '../../shared/widgets/adaptive_layout.dart';
import 'app_shell.dart';

/// Where a signed-in user lands, and where a blocked deep link falls back to: the first TAB they may
/// open. Waiters / cashiers have no Dashboard permission, so sending everyone to `/dashboard` put
/// them on a "Forbidden" error as the very first screen after login.
String homeRouteFor(AppUser? user) {
  if (user == null) return '/dashboard';
  for (final p in const ['/dashboard', '/floor', '/kitchen']) {
    final g = gateForPath(p);
    if (g == null || user.allows(g)) return p;
  }
  return '/more'; // always available
}

/// Notifies GoRouter on auth changes WITHOUT rebuilding the router itself.
/// (Rebuilding GoRouter reset navigation to initialLocation — that was the
/// dashboard-flash + setState-after-dispose login crash.)
class AuthRefresh extends ChangeNotifier {
  AuthRefresh(Ref ref) {
    ref.listen(authStateProvider, (_, __) => notifyListeners());
    ref.listen(authExpiredProvider, (_, __) => notifyListeners());
  }
}

final _authRefreshProvider = Provider<AuthRefresh>((ref) {
  final r = AuthRefresh(ref);
  ref.onDispose(r.dispose);
  return r;
});

const _publicLegal = {'/legal/terms', '/legal/privacy'};

final routerProvider = Provider<GoRouter>((ref) {
  // Watch ONLY the stable notifier — the GoRouter instance is created once.
  final refresh = ref.watch(_authRefreshProvider);
  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refresh,
    redirect: (ctx, state) {
      final auth = ref.read(authStateProvider);
      final expired = ref.read(authExpiredProvider);
      final signedIn = auth.valueOrNull != null && !expired;
      final loc = state.matchedLocation;
      // Session restoring: hold the splash, never flash inner pages or login.
      if (auth.isLoading) return loc == '/splash' ? null : '/splash';
      // Terms / Privacy are linked from the login screen, so they open without a session.
      if (!signedIn) return (loc == '/login' || _publicLegal.contains(loc)) ? null : '/login';
      final user = auth.valueOrNull;
      if (loc == '/login' || loc == '/splash') return homeRouteFor(user);
      // Deep-link guard: same permission + tenant-module rule the nav uses. UX only — the
      // server's requireModule / permission middleware remain the real protection.
      final gate = gateForPath(loc);
      if (gate != null && user != null && !user.allows(gate)) return homeRouteFor(user);
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      // More → Privacy & legal (Google Play: in-app privacy policy link + account deletion).
      // No permission/module gate: every signed-in user must be able to reach it.
      GoRoute(path: '/legal', builder: (_, __) => const SystemBarSafe(child: LegalScreen())),
      GoRoute(
          path: '/legal/terms',
          builder: (_, __) => const SystemBarSafe(
              child: LegalDocScreen(doc: LegalTexts.terms, webUrl: LegalConfig.termsUrl))),
      GoRoute(
          path: '/legal/privacy',
          builder: (_, __) => const SystemBarSafe(
              child: LegalDocScreen(doc: LegalTexts.privacy, webUrl: LegalConfig.privacyUrl))),
      StatefulShellRoute.indexedStack(
        builder: (ctx, state, shell) => AppShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/dashboard',
                builder: (_, __) => const DashboardScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/floor',
                builder: (_, __) => const FloorScreen(),
                routes: [
                  GoRoute(
                    path: 'table/:id',
                    builder: (_, s) => TableOrderScreen(
                        tableId: s.pathParameters['id'] ?? '',
                        editOrderId: s.uri.queryParameters['edit'],
                        isEvent: s.uri.queryParameters['event'] == '1'),
                  ),
                ]),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/orders', builder: (_, __) => const OrdersScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/kitchen', builder: (_, __) => const KitchenScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/more', builder: (_, __) => const MoreScreen()),
          ]),
        ],
      ),
      GoRoute(path: '/pos', builder: (_, __) => const SystemBarSafe(child: TakeawayScreen(quickBill: true))),
      // Web /channel/:channelKey (Channel.jsx) — a Channel Master row's own order page.
      GoRoute(
          path: '/channel/:key',
          builder: (_, s) => SystemBarSafe(child: TakeawayScreen(
              channelKey: s.pathParameters['key'],
              channelName: s.uri.queryParameters['name']))),
      GoRoute(path: '/takeaway', builder: (_, __) => const SystemBarSafe(child: TakeawayBillsScreen())),
      // Room Service (hotel tenants) — web room-service order type + pending panel.
      GoRoute(path: '/takeaway-pending', builder: (_, __) => const SystemBarSafe(child: TakeawayPendingScreen())),
      GoRoute(path: '/room-service', builder: (_, __) => const SystemBarSafe(child: RoomServiceScreen())),
      // Web /qr-orders: what guests sent from their tables (features/qr_orders/).
      GoRoute(path: '/qr-orders', builder: (_, __) => const SystemBarSafe(child: QrOrdersScreen())),
      // Web /online-orders (Zomato / Swiggy): see features/online_orders/.
      GoRoute(path: '/online-orders', builder: (_, __) => const SystemBarSafe(child: OnlineOrdersScreen())),
      GoRoute(path: '/menu', builder: (_, __) => const SystemBarSafe(child: MenuScreen())),
      GoRoute(path: '/reports', builder: (_, __) => const SystemBarSafe(child: ReportsHubScreen())),
      GoRoute(path: '/reports/day-end', builder: (_, __) => const SystemBarSafe(child: RestaurantDayEndScreen())),
      GoRoute(path: '/reports/gst', builder: (_, __) => const SystemBarSafe(child: RestaurantGstScreen())),
      GoRoute(path: '/reports/bot-register', builder: (_, _) => const SystemBarSafe(child: BotRegisterScreen())),
      GoRoute(path: '/reports/food-billing', builder: (_, _) => const SystemBarSafe(child: KindBillingScreen(kind: 'food'))),
      GoRoute(path: '/reports/liquor-billing', builder: (_, _) => const SystemBarSafe(child: KindBillingScreen(kind: 'bar'))),
      GoRoute(path: '/reports/online-orders-report', builder: (_, _) => const SystemBarSafe(child: OnlineOrdersReportScreen())),
      GoRoute(
          path: '/reports/billing',
          builder: (_, __) => const SystemBarSafe(child: BillingRegisterScreen())),
      GoRoute(
          path: '/reports/kot', builder: (_, __) => const SystemBarSafe(child: KotRegisterScreen())),
      // Nov 2026 web reports (each gated by its tenant switch in routeGates).
      for (final k in MiniReportScreen.titles.keys)
        GoRoute(path: '/reports/$k', builder: (_, _) => SystemBarSafe(child: MiniReportScreen(kind: k))),
      GoRoute(
        path: '/reports/:kind',
        builder: (_, s) => SystemBarSafe(child: GenericReportScreen(kind: s.pathParameters['kind'] ?? '')),
      ),
      GoRoute(path: '/staff', builder: (_, __) => const SystemBarSafe(child: StaffScreen())),
      GoRoute(path: '/inventory', builder: (_, __) => const SystemBarSafe(child: InventoryScreen())),
      // Web inventory "Spoilage Report" tab (ledger tenants).
      GoRoute(path: '/inventory/spoilage-report', builder: (_, __) => const SystemBarSafe(child: SpoilageReportScreen())),
      GoRoute(
        path: '/masters',
        builder: (_, __) => const SystemBarSafe(child: MastersScreen()),
        routes: [
          // /masters/suppliers | stock-items | locations | item-types | units — same '/masters' gate.
          GoRoute(
              path: ':group',
              builder: (_, state) => SystemBarSafe(child: state.pathParameters['group'] == 'stock-groups'
                  // Rate history is effective-dated and replaced wholesale by the server — only the
                  // dedicated manager appends to it safely.
                  ? const StockGroupsScreen()
                  : MasterListScreen(group: state.pathParameters['group'] ?? 'suppliers'))),
        ],
      ),
      // Web /happy-hour (Tenant.happyHourEnabled + `happy-hour`).
      GoRoute(path: '/happy-hour', builder: (_, _) => const SystemBarSafe(child: HappyHourScreen())),
      // Web /bar-inventory (module `bar-inventory` + permission `bar-inventory`).
      GoRoute(path: '/bar-inventory', builder: (_, _) => const SystemBarSafe(child: BarInventoryScreen())),
      // Web /kitchen-inventory and /puff-inventory (Super Admin switches, as modules).
      GoRoute(
          path: '/kitchen-inventory',
          builder: (_, _) => const SystemBarSafe(child: SectionInventoryScreen(target: 'kitchen'))),
      GoRoute(
          path: '/puff-inventory',
          builder: (_, _) => const SystemBarSafe(child: SectionInventoryScreen(target: 'puff'))),
      // Web /special-customers (Tenant.birthdayOfferEnabled + `special-customers`).
      GoRoute(path: '/special-customers', builder: (_, _) => const SystemBarSafe(child: SpecialCustomersScreen())),
      GoRoute(path: '/settings', builder: (_, __) => const SystemBarSafe(child: SettingsScreen())),
      GoRoute(
          path: '/notification-settings',
          builder: (_, __) => const SystemBarSafe(child: NotificationSettingsScreen())),
      GoRoute(path: '/profile', builder: (_, __) => const SystemBarSafe(child: ProfileScreen())),
    ],
  );
});

/// Visibility helper honoring the web permission model AND the tenant's plan modules.
bool canOpen(WidgetRef ref, String route) {
  final u = ref.watch(currentUserProvider);
  if (u == null) return false;
  final g = gateForPath(route);
  return g == null || u.allows(g);
}
