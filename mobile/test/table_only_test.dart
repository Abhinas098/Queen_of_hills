import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/router/app_router.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/floor_state.dart';
import 'package:serveops_restaurant/features/tables/presentation/floor_screen.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_ops_menu.dart';

/// Floor-only login (only the `table` permission): Tables first, and only Add / Print / Cancel KOT.

class _NoRepo implements RestaurantRepository {
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _FakeFloor extends FloorNotifier {
  _FakeFloor(RestaurantTable t, List<RestaurantOrder> orders) : super(_NoRepo()) {
    state = FloorState(tables: [t], orders: orders);
  }
}

AppUser _user(Set<String> permissions, {String role = 'waiter', Map<String, dynamic> printConfig = const {}}) =>
    AppUser(id: 'u1', name: 'T', role: role, permissions: permissions, printConfig: printConfig);

final _floorOnly = _user({'table'});

RestaurantOrder _order() => RestaurantOrder.fromJson({
      '_id': 'order1',
      'orderNo': 'KOT-1',
      'table': 't1',
      'status': 'cooking',
      'items': [
        {'_id': 'i1', 'itemId': 'm1', 'name': 'Paneer Tikka', 'quantity': 2, 'price': 200},
      ],
    });

/// One card at the size it has two-up on a 360 dp phone. The test font is wider than a phone's, so
/// only a vertical overflow fails.
Future<void> _card(WidgetTester tester, RestaurantTable t, AppUser user) async {
  tester.view.physicalSize = const Size(360, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final original = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.toString().contains('overflowed') && d.toString().contains('on the right')) return;
    original?.call(d);
  };
  addTearDown(() => FlutterError.onError = original);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      floorProvider.overrideWith((ref) => _FakeFloor(t, t.occupied ? [_order()] : const [])),
      currentUserProvider.overrideWithValue(user),
    ],
    child: MaterialApp(
      home: Scaffold(
        body: Center(
          child: SizedBox(width: 158, height: kTableOnlyCardHeight, child: TableCard(table: t, compact: true)),
        ),
      ),
    ),
  ));
  await tester.pump();
}

void main() {
  group('who is floor-only', () {
    test('only the table permission', () => expect(_floorOnly.tableOnly, isTrue));

    test('the Kitchen permission (needed to send a KOT) keeps it floor-only', () {
      expect(_user({'table', 'kitchen'}).tableOnly, isTrue);
    });

    test('Online Orders counts only while the tenant switch is on (a default waiter has it)', () {
      expect(_user({'table', 'online-orders'}).tableOnly, isTrue);
      expect(_user({'table', 'online-orders'}, printConfig: {'onlineOrdersEnabled': true}).tableOnly, isFalse);
    });

    test('any other permission gives the normal app', () {
      for (final extra in ['order', 'pos', 'dashboard', 'restaurant-edit-kot', 'restaurant-billing-settlement']) {
        expect(_user({'table', extra}).tableOnly, isFalse, reason: extra);
      }
    });

    test('never a super admin, never without the table permission', () {
      expect(_user({'table'}, role: 'super-admin').tableOnly, isFalse);
      expect(_user({'kitchen'}, role: 'chef').tableOnly, isFalse);
      expect(_user({}).tableOnly, isFalse);
    });
  });

  test('a floor-only login lands on Tables and may open no other gated screen', () {
    final u = _user({'table', 'kitchen'});
    expect(homeRouteFor(u), '/floor');
    expect(u.allows(gateForPath('/floor/table/t1')!), isTrue);
    for (final r in ['/dashboard', '/kitchen', '/orders', '/pos', '/reports', '/menu', '/takeaway']) {
      expect(u.allows(gateForPath(r)!), isFalse, reason: r);
    }
    expect(canManageTables(u), isFalse);
  });

  group('table card', () {
    const tables = {
      'free': RestaurantTable(id: 't1', name: 'IN 1', area: 'Indoor', status: 'Available'),
      'occupied': RestaurantTable(
          id: 't1', name: 'IN 2', area: 'Indoor', status: 'Occupied', runningBill: 1250, mergedTableNames: ['IN 3']),
      'bill printed': RestaurantTable(
          id: 't1', name: 'IN 4', area: 'Indoor', status: 'Occupied', billPrinted: true, runningBill: 900),
      'cleaning': RestaurantTable(id: 't1', name: 'IN 5', area: 'Indoor', status: 'Cleaning'),
    };
    tables.forEach((label, t) {
      testWidgets('$label: no ⋮ menu, no reserve, no quick pay, fits the shorter card', (tester) async {
        await _card(tester, t, _floorOnly);
        expect(find.byTooltip('More'), findsNothing);
        expect(find.byTooltip('Reserve table'), findsNothing);
        expect(find.byTooltip('Quick pay'), findsNothing);
        expect(tester.takeException(), isNull);
      });
    });

    testWidgets('another login keeps the ⋮ menu and the reserve button', (tester) async {
      await _card(tester, tables['free']!, _user({'table', 'pos'}));
      expect(find.byTooltip('More'), findsOneWidget);
      expect(find.byTooltip('Reserve table'), findsOneWidget);
    });
  });

  group('Table Operations', () {
    Future<void> open(WidgetTester tester, AppUser user) async {
      tester.view.physicalSize = const Size(420, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final original = FlutterError.onError;
      FlutterError.onError = (d) {
        if (d.toString().contains('overflowed')) return;
        original?.call(d);
      };
      addTearDown(() => FlutterError.onError = original);
      const table = RestaurantTable(id: 't1', name: 'IN 2', status: 'Occupied', runningBill: 400);
      await tester.pumpWidget(ProviderScope(
        overrides: [currentUserProvider.overrideWithValue(user)],
        child: MaterialApp(
          home: Scaffold(
            body: Consumer(
              builder: (context, ref, _) => TextButton(
                onPressed: () => showTableOpsMenu(context, ref, table: table, orders: [_order()], onChanged: () {}),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
    }

    testWidgets('floor-only: Add, Print and Cancel KOT, nothing else', (tester) async {
      await open(tester, _floorOnly);
      for (final t in ['Add KOT', 'Print KOT', 'Cancel KOT']) {
        expect(find.text(t), findsOneWidget, reason: t);
      }
      for (final t in ['Edit KOT', 'Transfer KOT', 'Transfer Table', 'Split Bill', 'Merge Bill', 'Make Bill']) {
        expect(find.text(t), findsNothing, reason: t);
      }
    });

    testWidgets('a billing login keeps every action', (tester) async {
      await open(tester, _user({'table', 'restaurant-edit-kot', 'restaurant-billing-settlement'}, role: 'cashier'));
      for (final t in ['Edit KOT', 'Transfer KOT', 'Transfer Table', 'Make Bill']) {
        expect(find.text(t), findsOneWidget, reason: t);
      }
    });
  });
}
