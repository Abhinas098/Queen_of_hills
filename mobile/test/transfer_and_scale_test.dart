import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/network/api_client.dart';
import 'package:serveops_restaurant/core/print/agent/print_plan.dart';
import 'package:serveops_restaurant/core/print/compact_kot.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/inventory_transfer/presentation/section_inventory_screen.dart';
import 'package:serveops_restaurant/features/inventory_transfer/presentation/transfer_requests.dart';
import 'package:serveops_restaurant/features/inventory_transfer/transfer_logic.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_search.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/menu/station_routing.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/combo_kot.dart';
import 'package:serveops_restaurant/features/tables/kot_print.dart';
import 'package:serveops_restaurant/features/takeaway/presentation/takeaway_screen.dart';

class _Api implements ApiClient {
  final Map<String, dynamic> answers;
  final posted = <({String path, Object? body})>[];
  _Api(this.answers);

  @override
  Future<T> get<T>(String path, {Map<String, dynamic>? query, required T Function(dynamic json) decode}) async =>
      decode(answers[path] ?? const []);

  @override
  Future<T> post<T>(String path, {Object? body, dynamic options, required T Function(dynamic json) decode}) async {
    posted.add((path: path, body: body));
    return decode({'voucherNo': 'ST-9'});
  }

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Repo implements RestaurantRepository {
  @override
  final ApiClient api;
  _Repo(this.api);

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

Future<void> _phone(WidgetTester t, Widget home, List<Override> overrides) async {
  t.view.physicalSize = const Size(320, 640);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(ProviderScope(overrides: overrides, child: MaterialApp(home: home)));
  await t.pumpAndSettle();
}

const _stock = [
  {'item': 'Basmati Rice', 'unit': 'GM', 'qty': 2500},
  {'item': 'Cooking Oil', 'unit': 'ML', 'qty': -500},
];

Map<String, dynamic> _request(int i, String status) => {
      '_id': 'r$i',
      'voucherNo': 'ST-$i',
      'toInventory': 'kitchen',
      'date': '2026-12-04T00:00:00.000Z',
      'status': status,
      'requestedBy': 'Chef',
      'items': [
        {'_id': 'l$i', 'itemName': 'Basmati Rice', 'unit': 'KG', 'requestedQty': 2, 'approvedQty': 1.5},
      ],
    };

void main() {
  group('inventory transfer rules (web inventoryTransfer/*)', () {
    test('units, quantities and dates', () {
      expect(unitChoices('GM'), ['KG', 'GM']);
      expect(unitChoices('PCS'), ['PCS']);
      expect(unitFactor('ML', 'L'), 1000);
      expect(unitFactor('PCS', 'PCS'), 1);
      expect(transferQty(2.5), '2.5');
      expect(transferQty(100), '100');
      expect(transferQty(0.00012, 4), '0.0001');
      expect(shownStock(_stock.first).unit, 'KG');
      expect(shownStock(_stock.first).qty, 2.5);
      expect(transferDate('2026-12-04T00:00:00.000Z'), '04/12/2026');
    });

    test('request lines, audit, filters and search', () {
      final r = _request(1, 'confirmed')..['confirmedBy'] = 'Store';
      expect(requestLineText(r, requestItems(r).first), 'Basmati Rice — asked 2 KG, sent 1.5 KG');
      expect(requestAuditText(r), 'Confirmed by Store');
      expect(transferFilterMatches('closed', _request(2, 'rejected')), isTrue);
      expect(transferFilterMatches('closed', r), isFalse);
      expect(requestMatchesSearch(r, 'basmati'), isTrue);
      expect(requestMatchesSearch(r, 'st-1'), isTrue);
      expect(requestMatchesSearch(r, 'paneer'), isFalse);
    });

    test('a Bar request offers only PCS items and sends the bar item', () {
      final main = [
        {'item': 'Whisky 750', 'unit': 'PCS', 'qty': 4},
        {'item': 'Sugar', 'unit': 'GM', 'qty': 900},
      ];
      expect(requestableStock(main, isBar: true).map((r) => r['item']), ['Whisky 750']);
      final body = transferRequestBody(
        target: 'bar',
        date: '2026-12-04',
        note: '',
        lines: [(itemName: 'Whisky 750', unit: 'PCS', qty: '2', barItem: 'b1')],
        stockByName: {for (final r in main) '${r['item']}': r},
      );
      expect(body['items'], [
        {'itemName': 'Whisky 750', 'unit': 'PCS', 'requestedQty': 2.0, 'barItem': 'b1'}
      ]);
      expect(overStockWarning(main[1], '1', 'KG'), 'Main has only 0.9 KG. Main may send less.');
      expect(overStockWarning(main[1], '0.5', 'KG'), isNull);
    });

    test('Store locations offered for a line', () {
      final rows = storeRowsByItem([
        {'item': 'Basmati Rice', 'location': 'Rack A', 'qty': 2500, 'unit': 'GM'},
        {'item': 'basmati rice ', 'location': 'Rack B', 'qty': 0, 'unit': 'GM'},
      ]);
      expect(rows['basmati rice']!.map((r) => storeOptionLabel(r, 'KG')), ['Rack A (2.5 KG)']);
    });

    test('Kitchen and Puff pages need their own module and permission', () {
      AppUser user(List<String> modules, Set<String> permissions) => AppUser(
          id: 'u', name: 'u', role: 'Manager', modules: modules, permissions: permissions, tenantId: 't');
      final gate = routeGates['/kitchen-inventory']!;
      expect(user(['kitchen-inventory'], {'kitchen-inventory'}).allows(gate), isTrue);
      expect(user(['restaurant'], {'kitchen-inventory'}).allows(gate), isFalse);
      expect(user(['kitchen-inventory'], {'inventory'}).allows(gate), isFalse);
      expect(routeGates['/puff-inventory']!.modules, ['puff-inventory']);
    });

    testWidgets('Kitchen Inventory shows stock in KG / L on a 320 px phone', (t) async {
      final api = _Api({'/api/v1/inventory-transfer/section-stock': _stock});
      await _phone(t, const SectionInventoryScreen(target: 'kitchen'),
          [restaurantRepoProvider.overrideWithValue(_Repo(api))]);
      expect(find.text('2.5 KG'), findsOneWidget);
      expect(find.text('-0.5 L'), findsOneWidget);
    });

    testWidgets('Allocation opens on Pending and builds only the cards in view', (t) async {
      final api = _Api({
        '/api/v1/inventory-transfer': [
          for (var i = 0; i < 600; i++) _request(i, i.isEven ? 'pending' : 'confirmed'),
        ],
      });
      await _phone(t, const TransferRequests(), [restaurantRepoProvider.overrideWithValue(_Repo(api))]);
      expect(find.text('ST-0'), findsOneWidget);
      expect(find.text('ST-1'), findsNothing); // confirmed, filtered out
      expect(find.text('Confirm').evaluate().length, lessThan(10));
      expect(t.takeException(), isNull);
    });

    testWidgets('a request is sent from the Request Stock form', (t) async {
      final api = _Api({'/api/v1/inventory-transfer/main-stock': _stock});
      await _phone(t, const TransferRequests(target: 'kitchen'),
          [restaurantRepoProvider.overrideWithValue(_Repo(api))]);
      expect(find.text('No requests yet.'), findsOneWidget);
      await t.tap(find.text('Request Stock'));
      await t.pumpAndSettle();
      await t.tap(find.text('Select item'));
      await t.pumpAndSettle();
      await t.tap(find.text('Basmati Rice'));
      await t.pumpAndSettle();
      await t.enterText(find.byType(TextField).last, '3');
      await t.pumpAndSettle();
      expect(find.textContaining('Main has only 2.5 KG'), findsOneWidget);
      await t.tap(find.text('Send Request'));
      await t.pumpAndSettle();
      final sent = api.posted.single.body as Map;
      expect(sent['toInventory'], 'kitchen');
      expect(sent['items'], [
        {'itemName': 'Basmati Rice', 'unit': 'KG', 'requestedQty': 3.0}
      ]);
      await t.pump(const Duration(seconds: 6)); // the toast
    });
  });

  test('print station categories: owners and what saving moves', () {
    const items = [
      MenuItem(id: '1', name: 'Naan', category: 'breads', categoryLabel: 'Breads'),
      MenuItem(id: '2', name: 'Roti', category: 'breads', categoryLabel: 'Breads', kotStationId: 's1'),
      MenuItem(id: '3', name: 'Cola', category: 'drinks', categoryLabel: 'Drinks', kotStationId: 's1'),
    ];
    final stations = [
      PrintStation.fromJson({'_id': 's1', 'name': 'Kitchen', 'categories': ['drinks']}),
      PrintStation.fromJson({'_id': 's2', 'name': 'Bar'}),
    ];
    expect(menuCategoryLabels(items), {'breads': 'Breads', 'drinks': 'Drinks'});
    expect(categoryOwners(stations, 's2'), {'drinks': 'Kitchen'});
    expect(categoryOwners(stations, 's1'), isEmpty);
    expect(stationCategoryChange(items, {'breads'}, ['drinks'], 's1'), (moving: 1, leaving: 1));
  });

  test('menu search: name, exact item code, category only when category search is on', () {
    const m = MenuItem(id: '1', name: 'Paneer Tikka', category: 'starters', categoryLabel: 'Starters', itemCode: '10');
    expect(menuSearchMatches(m, 'paneer', categorySearch: false), isTrue);
    expect(menuSearchMatches(m, '10', categorySearch: false), isTrue);
    expect(menuSearchMatches(m, '1', categorySearch: false), isFalse);
    expect(menuSearchMatches(m, 'starter', categorySearch: false), isFalse);
    expect(menuSearchMatches(m, 'starter', categorySearch: true), isTrue);
    expect(matchingCategories(['Starters', 'Soups'], [m], 'star', categorySearch: true), ['Starters']);
  });

  group('compact KOT (web buildCompactKotHtml)', () {
    final config = <String, dynamic>{
      'compactKot': true,
      'receiptType': 'kot',
      'kotRunning': true,
      'compactKotNo': '17',
      'orderTypeLabel': 'DINE-IN',
      'tableName': 'T1',
      'mergedTableNames': ['T2'],
      'enteredByName': 'Ravi',
      'items': [
        {'name': 'Butter Naan', 'quantity': 2, 'note': 'less butter'},
      ],
    };

    test('fields and text', () {
      expect(isCompactKot(config), isTrue);
      expect(isCompactKot({...config, 'receiptType': 'bill'}), isFalse);
      final k = compactKot(config, now: DateTime(2026, 12, 4, 9, 5));
      expect(k.stamp, '04/12/26 09:05');
      expect(k.orderType, 'Dine In');
      expect(k.place, 'Table No: T1 + T2');
      expect(k.rows.single.item, 'BUTTER NAAN');
      expect(k.footer, 'KOT COPY');
      final text = compactKotText(config, columns: 32);
      expect(text, contains('KOT - 17'));
      expect(text, contains('Running Table'));
      expect(text, contains('[Note]'));
      expect(text.split('\n').every((l) => l.length <= 32), isTrue);
    });

    testWidgets('picture for the counter printer', (t) async {
      final picture = await t.runAsync(() => compactKotPng(config));
      expect(picture, isNotNull);
      expect(picture!.width, 576);
      expect(picture.png.length, greaterThan(100));
    });
  });

  test('running table: only from the second KOT of a sitting', () {
    RestaurantOrder order(String id, String at, [String status = 'pending']) => RestaurantOrder.fromJson({
          '_id': id,
          'createdAt': at,
          'status': status,
          'items': [
            {'name': 'Naan', 'quantity': 1}
          ],
        });
    final first = order('a', '2026-12-04T10:00:00Z');
    final second = order('b', '2026-12-04T10:20:00Z');
    expect(isRunningKot([second, first], first), isFalse);
    expect(isRunningKot([second, first], second), isTrue);
    expect(isRunningKot([order('c', '2026-12-04T09:00:00Z', 'completed'), first], first), isFalse);
  });

  test('a counter splits a KOT by the per-station combo list, the phone keeps one list', () {
    const byId = {
      'c': MenuItem(id: 'c', name: 'Thali', isCombo: true, comboItems: [
        {'menuItem': 'n', 'quantity': 2},
      ]),
      'n': MenuItem(id: 'n', name: 'Naan', kotStationId: 'tandoor'),
    };
    expect(comboPartsOf('c', byId).single.stationId, 'tandoor');
    const counter = PrintCounter(
      id: 'k',
      name: 'Counter',
      printers: [AgentPrinter(id: 'p1'), AgentPrinter(id: 'p2')],
      kot: 'p1',
      stations: {'tandoor': 'p2'},
    );
    final plan = planReceipt({
      'receiptType': 'kot',
      'items': [
        {'name': 'Thali', 'quantity': 1}
      ],
      'stationItems': [
        {'name': 'Thali', 'quantity': 1, 'kotStation': 'tandoor'},
        {'name': '+ Naan', 'quantity': 2, 'kotStation': 'tandoor'},
      ],
    }, counter);
    expect(plan.jobs.single.printerId, 'p2');
    expect((plan.jobs.single.config['items'] as List).length, 2);
    expect(plan.jobs.single.config.containsKey('stationItems'), isFalse);
  });

  testWidgets('Take Away with 720 dishes builds only what is on screen', (t) async {
    final items = [
      for (var i = 0; i < 720; i++)
        MenuItem(id: 'm$i', name: 'Dish $i', category: 'food', categoryLabel: 'Food', price: 100),
    ];
    final repo = _Repo(_Api(const {}));
    await _phone(t, const TakeawayScreen(), [
      restaurantRepoProvider.overrideWithValue(repo),
      currentUserProvider.overrideWithValue(const AppUser(
          id: 'u', name: 'u', role: 'Super Admin', modules: ['takeaway'], permissions: {'order'}, tenantId: 't')),
      menuProvider.overrideWith((ref) => _Menu(repo, items)),
    ]);
    expect(find.textContaining('Dish ').evaluate().length, lessThan(60));
    expect(t.takeException(), isNull);
  });
}
