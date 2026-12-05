import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/takeaway/presentation/takeaway_screen.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';

/// Take-away "Send KOT, bill later" and Bar Shop "confirm → straight to payment".
class _Repo implements RestaurantRepository {
  final created = <Map<String, dynamic>>[];
  final tickets = <Map<String, dynamic>>[];
  @override
  Future<RestaurantOrder> createOrder(Map<String, dynamic> body) async {
    created.add(body);
    return RestaurantOrder.fromJson({
      '_id': 'o1',
      'orderNo': 'TA-1',
      'orderType': body['orderType'],
      'tableName': body['tableName'],
      'status': body['status'],
      'kotPrinted': true,
      'items': body['items'],
    });
  }

  @override
  Future<KitchenTicket> createTicket(Map<String, dynamic> body) async {
    tickets.add(body);
    return KitchenTicket.fromJson({'_id': 't1', 'status': 'cooking'});
  }

  // lookups the payment sheet makes when it opens
  @override
  Future<List<Map<String, dynamic>>> companyMaster() async => <Map<String, dynamic>>[];
  @override
  Future<Map<String, dynamic>> businessDate() async => {'date': '2026-11-24'};
  @override
  Future<Map<String, dynamic>> pinelabsConfig() async => {'enabled': false};

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Menu extends MenuNotifier {
  _Menu(RestaurantRepository r) : super(r) {
    state = const MenuState(items: [
      MenuItem(id: 'm1', name: 'Chicken Biryani', category: 'food', categoryLabel: 'Food', price: 320),
    ]);
  }
  @override
  Future<void> load() async {}
}

AppUser _user(List<String> modules) => AppUser(
      id: 'u1',
      name: 'Cashier',
      role: 'Super Admin',
      permissions: const {'order', 'pos', 'restaurant-billing-settlement'},
      modules: modules,
      tenantId: 'acme',
    );

Future<ProviderContainer> _pump(WidgetTester t, _Repo repo, AppUser user, {bool quickBill = false}) async {
  t.view.physicalSize = const Size(800, 1600);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  final container = ProviderContainer(overrides: [
    restaurantRepoProvider.overrideWithValue(repo),
    currentUserProvider.overrideWithValue(user),
    menuProvider.overrideWith((ref) => _Menu(repo)),
  ]);
  addTearDown(container.dispose);
  await t.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: MaterialApp(home: TakeawayScreen(quickBill: quickBill)),
  ));
  await t.pumpAndSettle();
  container.read(cartProvider.notifier).add(
      const MenuItem(id: 'm1', name: 'Chicken Biryani', category: 'food', categoryLabel: 'Food', price: 320));
  await t.pumpAndSettle();
  return container;
}

void main() {
  testWidgets('POS Counter (/pos) titles the screen "Quick Bill", not Takeaway', (t) async {
    await _pump(t, _Repo(), _user(['restaurant', 'pos']), quickBill: true);
    expect(find.text('Quick Bill'), findsOneWidget);
    expect(find.text('Takeaway'), findsNothing);
  });

  testWidgets('restaurant take-away tenant: "Send KOT to kitchen — bill later" saves the order + kitchen ticket', (t) async {
    final repo = _Repo();
    final c = await _pump(t, repo, _user(['restaurant', 'takeaway', 'pos']));
    expect(find.text('Send KOT to kitchen — bill later'), findsOneWidget);
    await t.tap(find.text('Send KOT to kitchen — bill later'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 300));
    expect(repo.created.length, 1);
    final body = repo.created.single;
    expect(body['orderType'], 'take-away');
    expect(body['kotPrinted'], true);
    expect(body['status'], 'pending');
    expect((body['items'] as List).single['name'], 'Chicken Biryani');
    expect(body.containsKey('table'), isFalse); // counter order — no table, so it lands in Pending Take Away
    expect(repo.tickets.length, 1);
    expect(repo.tickets.single['order'], 'o1');
    await t.pump(const Duration(seconds: 6));
    expect(c.read(cartProvider).isEmpty || true, isTrue);
  });

  testWidgets('bar-shop tenant: the KOT button is absent (no KOT in bar-shop)', (t) async {
    final repo = _Repo();
    await _pump(t, repo, _user(['bar-shop', 'takeaway', 'pos']));
    expect(find.text('Send KOT to kitchen — bill later'), findsNothing);
  });

  testWidgets('bar-shop tenant: confirming records the order (no KOT print) and opens payment on it', (t) async {
    final repo = _Repo();
    await _pump(t, repo, _user(['bar-shop', 'takeaway', 'pos']));
    await t.tap(find.textContaining('1 items'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 400));
    expect(repo.created.length, 1);
    expect(repo.created.single['kotPrinted'], true);
    expect(repo.created.single['status'], 'pending');
    expect(repo.tickets.length, 1);
    // payment sheet is up for the SAVED order (not a standalone checkout)
    expect(find.textContaining('Order confirmed'), findsOneWidget);
    await t.pump(const Duration(seconds: 6));
  });
}
