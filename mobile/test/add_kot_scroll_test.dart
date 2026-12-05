import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_order_screen.dart';

// Add KOT screen with the keyboard open: only the title bar and tabs stay put, everything else scrolls.

class _Repo implements RestaurantRepository {
  @override
  Future<List<RestaurantTable>> tables() async => [const RestaurantTable(id: 't1', name: 'IN 6')];
  @override
  Future<List<RestaurantOrder>> activeOrders() async => [];
  @override
  Future<List<RestaurantOrder>> tableOrders(String tableId) async => [];
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Menu extends MenuNotifier {
  _Menu(RestaurantRepository r, List<MenuItem> items) : super(r) {
    state = MenuState(items: items);
  }
  @override
  Future<void> load() async {}
}

Future<void> _open(WidgetTester t, Size size) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  final repo = _Repo();
  await t.pumpWidget(ProviderScope(
    overrides: [
      restaurantRepoProvider.overrideWithValue(repo),
      currentUserProvider.overrideWithValue(const AppUser(id: 'u1', name: 'Sam', role: 'Waiter', modules: ['restaurant'], tenantId: 'acme')),
      menuProvider.overrideWith((ref) =>
          _Menu(repo, [for (var i = 1; i <= 30; i++) MenuItem(id: 'm$i', name: 'Dish $i', price: 100)])),
    ],
    child: const MaterialApp(home: TableOrderScreen(tableId: 't1')),
  ));
  await t.pumpAndSettle();
}

Future<void> _keyboard(WidgetTester t, double height) async {
  t.view.viewInsets = FakeViewPadding(bottom: height);
  await t.pumpAndSettle();
}

final _pax = find.byIcon(Icons.group_rounded);
final _search = find.byType(TextField);
final _backToSearch = find.byTooltip('Back to search');

void main() {
  testWidgets('everything under the tabs scrolls away, and a button brings the search back', (t) async {
    await _open(t, const Size(390, 844));
    expect(_pax.hitTestable(), findsOneWidget);
    expect(_backToSearch, findsNothing);
    await t.drag(find.byType(CustomScrollView), const Offset(0, -600));
    await t.pumpAndSettle();
    expect(_pax.hitTestable(), findsNothing);
    expect(_search.hitTestable(), findsNothing); // not pinned
    expect(find.text('Menu').hitTestable(), findsOneWidget); // the tabs are
    await t.tap(_backToSearch);
    await t.pumpAndSettle();
    expect(_search.hitTestable(), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  for (final size in const [Size(320, 640), Size(390, 844), Size(844, 390)]) {
    testWidgets('keyboard open: the search moves to the top and dishes show above the keyboard ($size)', (t) async {
      await _open(t, size);
      final before = t.getTopLeft(_search).dy;
      await t.showKeyboard(_search);
      await _keyboard(t, size.height < 500 ? 180 : 300);
      expect(t.getTopLeft(_search).dy, lessThan(before));
      expect(_pax.hitTestable(), findsNothing);

      // One result: the search still stays at the top.
      final atTop = t.getTopLeft(_search).dy;
      await t.enterText(_search, 'Dish 17');
      await t.pumpAndSettle();
      expect(t.getTopLeft(_search).dy, closeTo(atTop, 24));
      // A phone on its side leaves about 100 px over the keyboard: the dish is one swipe below the filters.
      expect(find.text('ADD', skipOffstage: size.height > 500), findsOneWidget);
      await t.tap(find.byTooltip('Clear search'));
      await t.pumpAndSettle();
      expect(find.text('Dish 1', skipOffstage: size.height > 500), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('dragging the dishes puts the keyboard away; the cards come back with it closed', (t) async {
    await _open(t, const Size(390, 844));
    await t.showKeyboard(_search);
    await _keyboard(t, 300);
    await t.enterText(_search, 'Dish 17');
    await t.pumpAndSettle();
    await t.drag(find.byType(CustomScrollView), const Offset(0, 80));
    await t.pump();
    expect(t.widget<TextField>(_search).focusNode!.hasFocus, isFalse);
    await _keyboard(t, 0);
    expect(_pax.hitTestable(), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('Order Items: the Pax card scrolls with the list', (t) async {
    await _open(t, const Size(390, 844));
    await t.tap(find.descendant(of: find.byType(Tab), matching: find.textContaining('Order Items')));
    await t.pumpAndSettle();
    expect(find.ancestor(of: _pax, matching: find.byType(ListView)), findsOneWidget);
    expect(t.takeException(), isNull);
  });
}
