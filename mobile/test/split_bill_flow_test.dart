import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/print/print_service.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/split_bill_sheet.dart';
import 'package:serveops_restaurant/features/tables/split_math.dart';

/// Split Bill follows the web: type amounts → Print All (saved to the Billing Register as pending) →
/// Mark as Paid → Complete Order & Checkout.
const _kots = [
  RestaurantOrder(id: 'o2', orderNo: 'KOT-12', items: [
    OrderItem(id: 'a', itemId: 'm1', name: 'Butter Naan', quantity: 1, unitPrice: 240),
  ]),
  RestaurantOrder(id: 'o1', orderNo: 'KOT-11', items: [
    OrderItem(id: 'b', itemId: 'm2', name: 'Dal Makhani', quantity: 1, unitPrice: 250),
  ]),
];

class _Repo implements RestaurantRepository {
  final checkouts = <({String orderId, List<Map<String, dynamic>> bills, bool provisional})>[];
  Map<String, dynamic>? session;
  var billed = 0;
  var _no = 0;

  @override
  Future<List<RestaurantOrder>> tableOrders(String tableId) async => _kots;
  @override
  Future<String> nextBillNo({bool isBar = false}) async => 'RES/${++_no}';
  /// The server's table rate (GET /pos/split-tax-rate): plain 5 % GST dine-in items.
  @override
  Future<double> splitTaxRate(String orderId) async => 0.05;
  @override
  Future<List<dynamic>> splitCheckout(String orderId, List<Map<String, dynamic>> bills,
      {bool provisional = false}) async {
    checkouts.add((orderId: orderId, bills: bills, provisional: provisional));
    return [];
  }

  @override
  Future<void> saveSplitSession(String id, Map<String, dynamic>? s) async => session = s;
  @override
  Future<RestaurantTable> markBillPrinted(String id, Map<String, dynamic> body) async {
    billed++;
    return const RestaurantTable(id: 't1', name: 'IN 6');
  }

  @override
  Future<List<RestaurantTable>> tables() async => [];
  @override
  Future<List<RestaurantOrder>> activeOrders() async => [];

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Printer implements PrintService {
  final printed = <Map<String, dynamic>>[];
  @override
  Future<PrintResult> print(Map<String, dynamic> config, {String? printerName}) async {
    printed.add(config);
    return const PrintResult(true, '');
  }

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

/// No shop printer reachable.
class _Offline implements PrintService {
  @override
  Future<PrintResult> print(Map<String, dynamic> config, {String? printerName}) async =>
      const PrintResult(false, 'Print agent not reachable.');

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

void main() {
  test('web split arithmetic: equal share, last bill takes the rest, discount before tax', () {
    expect(equalShare(100, 3), 33.33);
    expect(rebalanceLast([300, 245], 0, 490), [300, 190]);
    // Editing the last bill moves the difference to the one before it (mobile rule).
    expect(rebalanceLast([300, 100], 1, 490), [390, 100]);
    expect(rebalanceLast([200, 100, 190], 2, 490), [200, 100, 190]);
    expect(rebalanceLast([300, 245], 0, 490, locked: {1}), [300, 245]); // a printed bill never moves
    expect(splitShares(100, 3), [33.33, 33.33, 33.34]);
    final a = splitAmounts(subtotal: 200, discountPercent: 10, includeTax: true, rate: 0.05);
    expect([a.discount, a.tax, a.grandTotal], [20, 9, 189]);
    expect(splitAmounts(subtotal: 200, discountPercent: 0, includeTax: false, rate: 0.05).grandTotal, 200);
    expect(splitTaxConfig('dine-in', gstRegistered: false, vatRegistered: false).rate, 0);
  });

  testWidgets('thermal Print All with no printer shows every bill in one preview', (t) async {
    t.view.physicalSize = const Size(800, 4000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final repo = _Repo();
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(const AppUser(
            id: 'u1', name: 'Cashier', role: 'Super Admin', modules: ['restaurant'], tenantId: 'acme')),
        printServiceProvider.overrideWithValue(_Offline()),
      ],
      child: MaterialApp(
        home: Consumer(
          builder: (context, ref, _) => Scaffold(
            body: ElevatedButton(
              onPressed: () => showSplitBillSheet(context, ref,
                  table: const RestaurantTable(id: 't1', name: 'IN 6'), orders: _kots),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    for (var i = 0; i < 2; i++) {
      await t.tap(find.byIcon(Icons.add_circle_outline_rounded));
      await t.pump();
    }
    await t.tap(find.text('Print All Split Bills'));
    await t.pumpAndSettle();
    await t.tap(find.text('Print'));
    await t.pumpAndSettle();

    // One preview holding all three bills, not Bill 1 alone.
    expect(find.text('Bill × 3'), findsOneWidget);
    for (var n = 1; n <= 3; n++) {
      expect(find.text('$n of 3'), findsOneWidget);
      expect(find.textContaining('RES/$n'), findsWidgets);
    }
  });

  testWidgets('By Items: no more bills than items, and no ₹0 card for an empty bill', (t) async {
    t.view.physicalSize = const Size(800, 4000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final repo = _Repo();
    final printer = _Printer();
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(const AppUser(
            id: 'u1', name: 'Cashier', role: 'Super Admin', modules: ['restaurant'], tenantId: 'acme')),
        printServiceProvider.overrideWithValue(printer),
      ],
      child: MaterialApp(
        home: Consumer(
          builder: (context, ref, _) => Scaffold(
            body: ElevatedButton(
              onPressed: () => showSplitBillSheet(context, ref,
                  table: const RestaurantTable(id: 't1', name: 'IN 6'), orders: _kots),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    IconButton plus() => t.widget<IconButton>(
        find.ancestor(of: find.byIcon(Icons.add_circle_outline_rounded), matching: find.byType(IconButton)));

    // Four people can share two dishes; item-wise they cannot, so the extra bills are dropped.
    for (var i = 0; i < 3; i++) {
      await t.tap(find.byIcon(Icons.add_circle_outline_rounded));
      await t.pump();
    }
    await t.tap(find.text('By Items'));
    await t.pumpAndSettle();
    expect(find.text('Bill 3'), findsNothing);
    expect(find.text('2 items, so at most 2 bills.'), findsOneWidget);
    expect(plus().onPressed, isNull);

    // Both dishes are still on Bill 1: Bill 2 is a prompt, not a ₹0 bill, and nothing prints.
    expect(find.text('No items yet. Choose "Bill 2" for an item above.'), findsOneWidget);
    expect(find.textContaining('× Butter Naan'), findsWidgets);
    await t.tap(find.text('Print All Split Bills'));
    await t.pumpAndSettle();
    expect(printer.printed, isEmpty);
    expect(repo.checkouts, isEmpty);
    await t.pump(const Duration(seconds: 5)); // let the toast leave
  });

  testWidgets('amounts, discount, Print All saves pending rows, then Mark as Paid and Complete', (t) async {
    t.view.physicalSize = const Size(800, 4000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final repo = _Repo();
    final printer = _Printer();
    const user = AppUser(
        id: 'u1',
        name: 'Cashier',
        role: 'Super Admin',
        modules: ['restaurant'],
        tenantId: 'acme',
        printConfig: {'gstRegistered': true});
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(user),
        printServiceProvider.overrideWithValue(printer),
      ],
      child: MaterialApp(
        home: Consumer(
          builder: (context, ref, _) => Scaffold(
            body: ElevatedButton(
              onPressed: () => showSplitBillSheet(context, ref,
                  table: const RestaurantTable(id: 't1', name: 'IN 6'), orders: _kots),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();

    // A new split opens with the whole table already on Bill 1.
    final amounts = find.widgetWithText(TextField, 'Subtotal for this bill');
    expect(t.widget<TextField>(amounts).controller!.text, '490');

    await t.tap(find.byIcon(Icons.add_circle_outline_rounded));
    await t.pumpAndSettle();
    expect(amounts, findsNWidgets(2));
    expect(t.widget<TextField>(amounts.first).controller!.text, '245');
    // Typing either bill adjusts the other.
    await t.enterText(amounts.last, '100');
    await t.pump();
    expect(t.widget<TextField>(amounts.first).controller!.text, '390');
    await t.enterText(amounts.first, '300');
    await t.enterText(find.widgetWithText(TextField, 'Discount').first, '10');
    await t.pumpAndSettle();
    expect(t.widget<TextField>(amounts.last).controller!.text, '190');
    expect(find.text('Mark as Paid'), findsNothing); // payment only after printing

    await t.tap(find.text('Print All Split Bills'));
    await t.pumpAndSettle();
    await t.tap(find.text('Print'));
    await t.pumpAndSettle();

    final pending = repo.checkouts.single;
    expect(pending.provisional, isTrue);
    expect(pending.orderId, 'o2');
    expect(pending.bills.map((b) => b['billIndex']), [0, 1]);
    expect(pending.bills.map((b) => b['billNo']), ['RES/1', 'RES/2']);
    expect(pending.bills.first['subtotal'], 300);
    expect(pending.bills.first['discountAmount'], 30);
    expect(pending.bills.first['taxAmount'], 13.5);
    expect(printer.printed.length, 2);
    expect(printer.printed.first['finalAmountDecimals'], isTrue); // web prints "315.00" on split bills
    expect(repo.session!['printedIndices'], [0, 1]);
    expect(repo.billed, 1);
    expect(t.widget<TextField>(amounts.first).enabled, isFalse); // printed bills are locked

    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();
    await t.tap(find.text('Mark as Paid').first);
    await t.pumpAndSettle();
    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();
    expect(find.text('Complete Order & Checkout'), findsNothing);
    await t.tap(find.text('Mark as Paid'));
    await t.pumpAndSettle();
    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();
    await t.tap(find.text('Complete Order & Checkout'));
    await t.pumpAndSettle();

    final done = repo.checkouts.last;
    expect(done.provisional, isFalse);
    expect(done.bills.map((b) => b['paymentMethod']), ['cash', 'cash']);
    expect(done.bills.map((b) => b['billNo']), ['RES/1', 'RES/2']);
    await t.pump(const Duration(seconds: 6));
  });

  for (final size in const [Size(390, 844), Size(844, 390)]) {
    testWidgets('the split sheet stays above the keyboard ($size)', (t) async {
      const keyboard = 200.0;
      t.view.physicalSize = size;
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final overflows = <String>[];
      final original = FlutterError.onError;
      FlutterError.onError = (d) {
        final text = d.toString();
        if (text.contains('overflowed')) {
          overflows.add(text);
          return;
        }
        original?.call(d);
      };
      addTearDown(() => FlutterError.onError = original);
      final repo = _Repo();
      final printer = _Printer();
      const user = AppUser(
          id: 'u1',
          name: 'Cashier',
          role: 'Super Admin',
          modules: ['restaurant'],
          tenantId: 'acme',
          printConfig: {'gstRegistered': true});
      await t.pumpWidget(ProviderScope(
        overrides: [
          restaurantRepoProvider.overrideWithValue(repo),
          currentUserProvider.overrideWithValue(user),
          printServiceProvider.overrideWithValue(printer),
        ],
        child: MaterialApp(
          home: Consumer(
            builder: (context, ref, _) => Scaffold(
              body: ElevatedButton(
                onPressed: () => showSplitBillSheet(context, ref,
                    table: const RestaurantTable(id: 't1', name: 'IN 6'), orders: _kots),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();

      t.view.viewInsets = const FakeViewPadding(bottom: keyboard);
      await t.pumpAndSettle();
      final field = find.widgetWithText(TextField, 'Discount').last;
      await t.ensureVisible(field);
      await t.pumpAndSettle();

      expect(t.getRect(field).bottom, lessThanOrEqualTo(size.height - keyboard));
      WidgetController.hitTestWarningShouldBeFatal = true; // a tap that misses must fail
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      await t.tap(field);
      FlutterError.onError = original;
      expect(overflows.where((o) => o.contains('on the bottom')), isEmpty);
    });
  }
}
