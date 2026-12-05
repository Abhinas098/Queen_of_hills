import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/print/print_service.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/reports/data/report_columns.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/payment_sheet.dart';

/// Web vs mobile gaps closed before go-live (26/11/2026).
class _Repo implements RestaurantRepository {
  @override
  Future<List<Map<String, dynamic>>> companyMaster() async => [];
  @override
  Future<List<Map<String, dynamic>>> saleTypeMasters() async => [];
  @override
  Future<Map<String, dynamic>> businessDate() async => {'date': '2026-11-26'};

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
    // Paneer was 300 when ordered; the menu now says 350.
    state = const MenuState(items: [
      MenuItem(id: 'm1', name: 'Paneer', price: 350, hsn: '9963'),
      MenuItem(id: 'm2', name: 'Whisky', price: 900),
    ]);
  }
  @override
  Future<void> load() async {}
}

Map<String, dynamic> _bill({bool decimals = false, Map<String, dynamic>? company, String method = ''}) =>
    billReceipt(
      tableName: 'T1',
      orderNo: 'ORD-T1/021',
      orderType: 'dine-in',
      items: const [ReceiptItem(name: 'Tea', quantity: 1, price: 315)],
      subtotal: 315,
      grandTotal: 315,
      grandTotalRounded: 315,
      roundOff: 0,
      finalAmountDecimals: decimals,
      companyBillDetails: company,
      isPaid: method.isNotEmpty,
      paymentMethod: method,
    );

void main() {
  group('printed text', () {
    test('time is 12-hour with am / pm, like web', () {
      expect(_bill()['timeStr'], matches(RegExp(r'^\d{2}:\d{2} (am|pm)$')));
      final kot = kotReceipt(tableName: 'T1', orderNo: '1', orderType: 'dine-in', items: const []);
      expect(kot['timeStr'], matches(RegExp(r'^\d{2}:\d{2} (am|pm)$')));
    });

    test('split bill prints the final amount with two decimals', () {
      expect(receiptToText(_bill(decimals: true)), contains('Rs.315.00\n---'));
      expect(receiptToText(_bill()), contains('Rs.315\n---'));
    });

    test('two-word payment methods and company State / PIN', () {
      expect(receiptToText(_bill(method: 'hoadvance')), contains('PAYMENT: HO ADVANCE'));
      expect(receiptToText(_bill(method: 'onaccount')), contains('PAYMENT: ON ACCOUNT'));
      final text = receiptToText(_bill(company: {
        'enabled': true,
        'companyName': 'Acme',
        'billingState': 'Odisha',
        'billingStateCode': '21',
        'billingPincode': '751001',
      }));
      expect(text, contains('Odisha (21)'));
      expect(text, contains('751001'));
    });
  });

  test('a menu item keeps its Stock Group ID, not its name (a rename-safe save)', () {
    final m = MenuItem.fromJson({
      '_id': 'm1',
      'name': 'Paneer',
      'stockGroup': {'_id': '64b000000000000000000001', 'name': 'Food 5%'},
    });
    expect(m.stockGroup, '64b000000000000000000001');
  });

  test('only a plain dish follows the live menu price', () {
    const prices = {'m1': 350.0};
    expect(tableLinePrice(const OrderItem(id: 'a', itemId: 'm1', name: 'P', unitPrice: 300), prices), 350);
    expect(
        tableLinePrice(
            const OrderItem(id: 'a', itemId: 'm1', name: 'P', unitPrice: 120, rateLabel: '200 ml'), prices),
        120);
    expect(
        tableLinePrice(
            const OrderItem(id: 'a', itemId: 'm1', name: 'P', unitPrice: 80, selectedUom: '30ML'), prices),
        80);
    expect(
        tableLinePrice(
            const OrderItem(id: 'a', itemId: 'm1', name: 'P', unitPrice: 50, isOpenItem: true), prices),
        50);
  });

  group('report export columns and TOTAL row', () {
    Object? at(ReportExport t, List<Object?> row, String header) => row[t.headers.indexOf(header)];

    test('KOT Register', () {
      final t = webReportExport('kot-register', [
        {'kotNo': 'K1', 'date': '2026-11-26T10:00:00', 'area': 'Hall', 'pax': 2, 'amount': 100, 'hoAdvance': 0},
        {'kotNo': 'K2', 'date': '2026-11-26T11:00:00', 'pax': 3, 'amount': 50.5, 'hoAdvance': 20},
      ])!;
      expect(t.headers, [
        'S.No', 'Date', 'KOT No', 'Table', 'Area', 'Arrival', 'Departure', 'Particulars', 'Pax', 'Amount',
        'Advance'
      ]);
      expect(at(t, t.rows[1], 'S.No'), 2);
      expect(at(t, t.rows[0], 'Date'), '26/11/2026');
      expect(at(t, t.rows[0], 'Area'), 'Hall');
      expect(at(t, t.totals!, 'Particulars'), 'Total');
      expect(at(t, t.totals!, 'Pax'), 5);
      expect(at(t, t.totals!, 'Amount'), 150.5);
      expect(t.csvRows.last, contains('150.50'));
    });

    test('Category sale reads the server rate field', () {
      final t = webReportExport('food-sale', [
        {'particular': 'Dal', 'rate': 200, 'quantity': 2, 'lineTotal': 400, 'paymentMethod': 'upi'},
      ])!;
      expect(at(t, t.rows.single, 'Rate (Rs.)'), 200);
      expect(at(t, t.rows.single, 'Payment'), 'UPI');
      expect(at(t, t.totals!, 'Qty'), 2);
      expect(at(t, t.totals!, 'Amount (Rs.)'), 400);
    });

    test('GST-wise taxable value is subtotal minus discount; NC shows its type', () {
      final gst = webReportExport('gst-wise', [
        {'subtotal': 500, 'discountAmount': 50, 'taxAmount': 22.5, 'amount': 473},
      ])!;
      expect(at(gst, gst.rows.single, 'Taxable Value'), 450);
      expect(at(gst, gst.totals!, 'Invoice Value'), 473);
      final nc = webReportExport('nc-report', [
        {'type': 'white-bill', 'amount': 90},
      ])!;
      expect(at(nc, nc.rows.single, 'Type'), 'White Bill');
      expect(at(nc, nc.rows.single, 'S.No'), 1);
    });

    test('no rows means no TOTAL row; text reports add up the named columns', () {
      expect(webReportExport('void-bill-report', const [])!.totals, isNull);
      expect(
          totalsOf(['Waiter', 'Bills', 'Sale'], [
            ['A', '2', '10.50'],
            ['B', '3', '4.25'],
          ], {'Bills', 'Sale'}),
          ['Total', '5', '14.75']);
    });
  });

  testWidgets('table bill prints size, live price, HSN and every KOT number', (t) async {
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
                    RestaurantOrder(id: 'o1', orderNo: 'ORD-T1/021', items: [
                      OrderItem(id: 'a', itemId: 'm1', name: 'Paneer', quantity: 1, unitPrice: 300),
                    ]),
                    RestaurantOrder(id: 'o2', orderNo: 'ORD-T1/022', items: [
                      OrderItem(
                          id: 'b', itemId: 'm2', name: 'Whisky', quantity: 1, unitPrice: 180, selectedUom: '60ML'),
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
    await t.tap(find.text('Print'));
    await t.pumpAndSettle();

    final slip = printer.printed.single;
    final items = (slip['items'] as List).cast<Map>();
    expect(items[0]['price'], 350); // today's menu price, as web
    expect(items[0]['hsn'], '9963');
    expect(items[1]['price'], 180); // a peg keeps its own price
    expect(items[1]['selectedUom'], '60ML');
    expect(slip['subtotal'], 530);
    expect(slip['orderNoLabel'], '#ORD-T1/021, ORD-T1/022');
    await t.pump(const Duration(seconds: 6));
  });
}
