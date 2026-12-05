import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/core/print/receipt_pdf_a4.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/split_bill_sheet.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_ops_menu.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_order_screen.dart';

/// Table module web parity, 27/11/2026: split resume from the server, merge / transfer targets,
/// Split Bill GSTIN auto-fill, Print All format choice, cashier billing row on the Add KOT screen.

const _kot = RestaurantOrder(id: 'o1', orderNo: 'ORD-1', status: 'ordering', items: [
  OrderItem(id: 'a', itemId: 'm1', name: 'Paneer Tikka', quantity: 2, unitPrice: 300),
]);

class _Repo implements RestaurantRepository {
  RestaurantTable server;
  Map<String, dynamic> gst = const {};
  _Repo(this.server);

  @override
  Future<List<RestaurantOrder>> tableOrders(String tableId) async => [_kot];
  @override
  Future<RestaurantTable> table(String id) async => server;
  @override
  Future<double> splitTaxRate(String orderId) async => 0.05;
  @override
  Future<List<RestaurantTable>> tables() async => [server];
  @override
  Future<List<RestaurantOrder>> activeOrders() async => [_kot];
  @override
  Future<Map<String, dynamic>> gstLookup(String gstin) async => gst;
  @override
  Future<Map<String, dynamic>> companyLookup({String? gstin, String? phone}) async => {'found': false};
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Menu extends MenuNotifier {
  _Menu(RestaurantRepository r) : super(r);
  @override
  Future<void> load() async {}
}

AppUser _user(String role) => AppUser(
    id: 'u-$role',
    name: role,
    role: role,
    modules: const ['restaurant', 'kitchen'],
    tenantId: 'acme',
    permissions: const {'table', 'pos', 'order', 'restaurant-billing-settlement'},
    printConfig: const {'gstRegistered': true});

Widget _host(_Repo repo, AppUser user, Widget Function(BuildContext, WidgetRef) body) => ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(user),
        menuProvider.overrideWith((ref) => _Menu(repo)),
      ],
      child: MaterialApp(home: Scaffold(body: Consumer(builder: (c, ref, _) => body(c, ref)))),
    );

/// The order screen runs a 1 s clock (elapsed time), so pumpAndSettle never settles there.
Future<void> _settle(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 200));
  }
}

void _tall(WidgetTester t) {
  t.view.physicalSize = const Size(800, 3000);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

void main() {
  test('merge / transfer targets: never a bill-printed or split table; bar only to bar (web)', () {
    const from = RestaurantTable(id: 'a', name: 'T1', status: 'Occupied');
    const tables = [
      from,
      RestaurantTable(id: 'b', name: 'T2'),
      RestaurantTable(id: 'c', name: 'T3', status: 'Occupied', billPrinted: true),
      RestaurantTable(id: 'd', name: 'T4', status: 'Occupied', hasSplitSession: true),
      RestaurantTable(id: 'e', name: 'B1', isBar: true),
    ];
    expect(moveTargets(from, tables, printConfig: const {}).map((t) => t.id), ['b']);
    // Tenant lets bar items onto dining tables → kinds may mix (web sameKindTransferTargets).
    expect(moveTargets(from, tables, printConfig: const {'dineInBarMenuEnabled': true}).map((t) => t.id),
        ['b', 'e']);
  });

  testWidgets('Split Bill resumes from the SERVER session, not the stale floor table', (t) async {
    _tall(t);
    // The floor still holds the table from before the split was printed — no session on it.
    const stale = RestaurantTable(id: 't1', name: 'IN 6', status: 'Occupied');
    final repo = _Repo(const RestaurantTable(
        id: 't1',
        name: 'IN 6',
        status: 'Occupied',
        hasSplitSession: true,
        splitSession: {
          'orderKey': 'ORD-1',
          'mode': 'people',
          'billCount': 3,
          'printedIndices': [0],
          'paidIndices': [],
          'billNos': {'0': 'RES/9'},
          'splitBills': [],
        }));
    await t.pumpWidget(_host(repo, _user('Super Admin'), (c, ref) => ElevatedButton(
        onPressed: () => showSplitBillSheet(c, ref, table: stale, orders: const [_kot]),
        child: const Text('open'))));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    expect(find.text('Bill 3'), findsOneWidget, reason: 'resumed the saved 3-bill split');
    expect(find.textContaining('RES/9'), findsOneWidget, reason: 'kept the already-drawn bill number');
  });

  testWidgets('Split Bill: a valid GSTIN fills the company details (web GstinField auto-fill)', (t) async {
    _tall(t);
    final repo = _Repo(const RestaurantTable(id: 't1', name: 'IN 6', status: 'Occupied'))
      ..gst = {
        'legalName': 'Acme Foods Pvt Ltd',
        'tradeName': 'Acme Foods',
        'address': '12 MG Road',
        'state': 'Odisha',
        'stateCode': '21',
        'pincode': '751001',
      };
    await t.pumpWidget(_host(repo, _user('Super Admin'), (c, ref) => ElevatedButton(
        onPressed: () => showSplitBillSheet(c, ref, table: repo.server, orders: const [_kot]),
        child: const Text('open'))));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    await t.tap(find.text('Company').first);
    await t.pumpAndSettle();
    await t.enterText(find.widgetWithText(TextField, 'GSTIN *').first, '21aabca1234b1z5');
    await t.pumpAndSettle();
    expect(find.widgetWithText(TextField, 'Acme Foods'), findsOneWidget);
    expect(find.widgetWithText(TextField, '12 MG Road'), findsOneWidget);
    expect(find.widgetWithText(TextField, '751001'), findsOneWidget);
    // Typed in lower case → upper-cased like the web field.
    expect(find.widgetWithText(TextField, '21AABCA1234B1Z5'), findsOneWidget);
  });

  testWidgets('Split Bill: Print All asks Thermal | A4 and shows the Total (web dialog)', (t) async {
    _tall(t);
    final repo = _Repo(const RestaurantTable(id: 't1', name: 'IN 6', status: 'Occupied'));
    await t.pumpWidget(_host(repo, _user('Super Admin'), (c, ref) => ElevatedButton(
        onPressed: () => showSplitBillSheet(c, ref, table: repo.server, orders: const [_kot]),
        child: const Text('open'))));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    await t.tap(find.text('Print All Split Bills'));
    await t.pumpAndSettle();
    expect(find.text('Print as'), findsOneWidget);
    expect(find.text('Thermal'), findsOneWidget);
    expect(find.text('A4'), findsOneWidget);
    expect(find.text('Total'), findsOneWidget);
    await t.tap(find.text('Cancel'));
    await t.pumpAndSettle();
  });

  test('A4: several split bills go into ONE pdf (web printA4ReceiptsInBrowser)', () async {
    Map<String, dynamic> bill(String no) => billReceipt(
        tableName: 'IN 6',
        orderNo: 'ORD-1',
        orderType: 'dine-in',
        items: const [ReceiptItem(name: 'Tea', quantity: 1, price: 100)],
        subtotal: 100,
        grandTotal: 100,
        grandTotalRounded: 100,
        roundOff: 0,
        receiptLabel: no);
    final one = await buildA4ReceiptPdf(bill('RES/1'));
    final both = await buildA4ReceiptsPdf([bill('RES/1'), bill('RES/2')]);
    expect(String.fromCharCodes(both.take(4)), '%PDF');
    int pages(List<int> b) => RegExp(r'/Type\s*/Page[^s]').allMatches(String.fromCharCodes(b)).length;
    expect(pages(both), pages(one) * 2);
  });

  group('Add KOT screen: cashier billing row (web OrderPanel cashierTableView)', () {
    Future<void> open(WidgetTester t, String role) async {
      _tall(t);
      final repo = _Repo(const RestaurantTable(id: 't1', name: 'IN 6', status: 'Occupied'));
      await t.pumpWidget(_host(repo, _user(role), (c, ref) => const TableOrderScreen(tableId: 't1')));
      await _settle(t);
      // The billing row sits with Confirmation / KOT Print on the Order Items tab.
      await t.tap(find.descendant(of: find.byType(Tab), matching: find.textContaining('Order Items')));
      await _settle(t);
    }

    testWidgets('a cashier gets Disc · Split · Bill · Process Payment', (t) async {
      await open(t, 'Cashier');
      for (final l in ['Disc', 'Split', 'Bill', 'Process Payment']) {
        expect(find.text(l), findsOneWidget, reason: l);
      }
    });

    testWidgets('a waiter / manager does not (web: Confirmation + KOT Print only)', (t) async {
      await open(t, 'Waiter');
      expect(find.text('Process Payment'), findsNothing);
      expect(find.text('Disc'), findsNothing);
    });

    testWidgets('Disc applies a table discount the payment sheet picks up, and Remove clears it',
        (t) async {
      await open(t, 'Cashier');
      await t.tap(find.text('Disc'));
      await _settle(t);
      await t.enterText(find.widgetWithText(TextField, 'Discount %'), '10');
      await t.tap(find.widgetWithText(FilledButton, 'Apply Discount'));
      await _settle(t);
      final c = ProviderScope.containerOf(t.element(find.byType(TableOrderScreen)));
      expect(c.read(appliedDiscountProvider('t1')), (type: 'percent', value: 10.0));
      expect(find.text('Disc 10%'), findsOneWidget);

      await t.tap(find.text('Disc 10%'));
      await _settle(t);
      await t.tap(find.text('Remove'));
      await _settle(t);
      expect(c.read(appliedDiscountProvider('t1')), isNull);
      expect(find.text('Disc'), findsOneWidget);
      expect(t.takeException(), isNull);
      await t.pump(const Duration(seconds: 6)); // let the snack's auto-hide timer run out
    });
  });
}
