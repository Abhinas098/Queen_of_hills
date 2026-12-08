import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/print/print_service.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/payment_sheet.dart';

/// Web Make Bill: a per-item discount and an overall discount STACK, and
/// Subtotal (after item discounts) − overall Discount = the amount saved and taxed.
class _Repo implements RestaurantRepository {
  Map<String, dynamic>? body;

  @override
  Future<List<Map<String, dynamic>>> companyMaster() async => [];
  @override
  Future<List<Map<String, dynamic>>> saleTypeMasters() async => [];
  @override
  Future<Map<String, dynamic>> businessDate() async => {'date': '2026-11-25'};
  @override
  Future<String> nextBillNo({bool isBar = false}) async => 'RES/1';
  @override
  Future<void> reserveBillNo(String tableId, String billNo, {String billPart = ''}) async {}
  @override
  Future<Map<String, dynamic>> checkoutTable(String tableId, Map<String, dynamic> b) async {
    body = b;
    return {'_id': 'tx1'};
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

class _Menu extends MenuNotifier {
  _Menu(RestaurantRepository r) : super(r) {
    state = const MenuState(items: [MenuItem(id: 'm1', name: 'Paneer', price: 300)]);
  }
  @override
  Future<void> load() async {}
}

void main() {
  testWidgets('item discount + overall discount stack, and the subtotal adds up', (t) async {
    t.view.physicalSize = const Size(900, 3600);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final original = FlutterError.onError;
    FlutterError.onError = (d) {
      if (d.toString().contains('overflowed')) return; // test font is wider than a phone's
      original?.call(d);
    };
    addTearDown(() => FlutterError.onError = original);
    final repo = _Repo();
    final printer = _Printer();
    const user = AppUser(id: 'u1', name: 'Cashier', role: 'Super Admin', tenantId: 'acme', printConfig: {});
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(user),
        printServiceProvider.overrideWithValue(printer),
        menuProvider.overrideWith((ref) => _Menu(repo)),
      ],
      child: MaterialApp(
        home: Consumer(
          builder: (context, ref, _) => Scaffold(
            body: ElevatedButton(
              onPressed: () => showPaymentSheet(context, ref,
                  table: const RestaurantTable(id: 't1', name: 'IN 6'),
                  orders: const [
                    RestaurantOrder(id: 'o1', orderNo: 'K1', items: [
                      OrderItem(id: 'a', itemId: 'm1', name: 'Paneer', quantity: 1, unitPrice: 300),
                      OrderItem(id: 'b', itemId: 'm2', name: 'Dal', quantity: 1, unitPrice: 200),
                    ]),
                  ]),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();

    // 10% on the first dish: 300 → 270, subtotal 470
    await t.tap(find.text('Per Item'));
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextField, 'Disc %').first, '10');
    await t.pumpAndSettle();
    // then 10% overall on 470 = 47 — the item discount must still be there
    await t.tap(find.text('Overall Discount'));
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextField, 'Discount value'), '10');
    await t.tap(find.text('Apply'));
    await t.pumpAndSettle();

    expect(find.text('₹470.00'), findsWidgets); // Subtotal
    expect(find.text('− ₹47.00'), findsOneWidget);
    expect(find.text('₹423.00'), findsWidgets); // Grand Total

    // The printed receipt: items 500 (after item discount 470), Subtotal − Discount = taxable.
    await t.tap(find.text('Print'));
    await t.pumpAndSettle();
    final slip = printer.printed.single;
    expect(slip['subtotal'], 470);
    expect(slip['discountAmount'], 47);
    expect((slip['items'] as List).map((i) => i['lineTotal']), [270, 200]);
    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();

    await t.tap(find.text('Next'));
    await t.pumpAndSettle();
    await t.tap(find.text('Next'));
    await t.pumpAndSettle();
    await t.tap(find.text('Cash'));
    await t.pumpAndSettle();
    await t.tap(find.text('Process'));
    await t.pump(const Duration(seconds: 1));
    expect(repo.body, isNull); // web: cash needs Cash Received first
    await t.pump(const Duration(seconds: 6));
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextField, 'Cash Received'), '423');
    await t.pumpAndSettle();
    await t.tap(find.text('Process'));
    await t.pumpAndSettle();

    expect(repo.body!['subtotal'], 423); // server: discount = 500 − 423
    expect(repo.body!['discountAmount'], 47);
    await t.pump(const Duration(seconds: 6));
  });

  for (final size in const [Size(390, 844), Size(844, 390)]) {
    testWidgets('the payment sheet stays above the keyboard ($size)', (t) async {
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
      const user = AppUser(id: 'u1', name: 'Cashier', role: 'Super Admin', tenantId: 'acme', printConfig: {});
      await t.pumpWidget(ProviderScope(
        overrides: [
          restaurantRepoProvider.overrideWithValue(repo),
          currentUserProvider.overrideWithValue(user),
          printServiceProvider.overrideWithValue(printer),
          menuProvider.overrideWith((ref) => _Menu(repo)),
        ],
        child: MaterialApp(
          home: Consumer(
            builder: (context, ref, _) => Scaffold(
              body: ElevatedButton(
                onPressed: () => showPaymentSheet(context, ref,
                    table: const RestaurantTable(id: 't1', name: 'IN 6'),
                    orders: const [
                      RestaurantOrder(id: 'o1', orderNo: 'K1', items: [
                        OrderItem(id: 'a', itemId: 'm1', name: 'Paneer', quantity: 1, unitPrice: 300),
                        OrderItem(id: 'b', itemId: 'm2', name: 'Dal', quantity: 1, unitPrice: 200),
                      ]),
                    ]),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();
      await t.scrollUntilVisible(find.text('Per Item'), 100, scrollable: find.byType(Scrollable).last);
      await t.tap(find.text('Per Item'));
      await t.pumpAndSettle();
      t.view.viewInsets = const FakeViewPadding(bottom: keyboard);
      await t.pumpAndSettle();
      final field = find.widgetWithText(TextField, 'Disc %').last;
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
