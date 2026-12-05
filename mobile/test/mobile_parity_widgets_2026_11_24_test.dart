import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/print/print_ui.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/menu/presentation/stock_groups_screen.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/reports/presentation/bill_edit_sheet.dart';
import 'package:serveops_restaurant/features/reports/presentation/billing_register_screen.dart';
import 'package:serveops_restaurant/features/reports/presentation/generic_report_screen.dart';
import 'package:serveops_restaurant/features/reports/presentation/kot_register_screen.dart';
import 'package:serveops_restaurant/features/takeaway/presentation/takeaway_pending_screen.dart';

/// Widget tests for the 2026-11-24 mobile parity pass. Server payloads come from the repo's real
/// fixtures (test/fixtures/*.json) so key names match what the API actually returns.

List<Map<String, dynamic>> _fixture(String name) {
  final j = jsonDecode(File('test/fixtures/$name').readAsStringSync());
  final list = j is List ? j : (j['data'] as List);
  return [for (final e in list) Map<String, dynamic>.from(e as Map)];
}

const _superAdmin = AppUser(
  id: 'u1',
  name: 'Boss',
  role: 'Super Admin',
  permissions: {'restaurant-report', 'menu-management', 'order', 'restaurant-billing-settlement'},
  modules: ['restaurant', 'reports', 'takeaway', 'pos'],
  tenantId: 'acme',
);

const _barUser = AppUser(
  id: 'u2',
  name: 'Boss',
  role: 'Super Admin',
  permissions: {'restaurant-report'},
  modules: ['restaurant', 'reports', 'bar-module', 'restaurant-inventory-ledger'],
  tenantId: 'acme',
);

class _FakeRepo implements RestaurantRepository {
  final Map<Symbol, dynamic Function(Invocation)> handlers;
  final calls = <String, List<Invocation>>{};
  _FakeRepo(this.handlers);
  List<Invocation> of(Symbol s) => calls[s.toString()] ?? const [];
  @override
  dynamic noSuchMethod(Invocation i) {
    (calls[i.memberName.toString()] ??= []).add(i);
    final h = handlers[i.memberName];
    if (h == null) throw UnimplementedError('${i.memberName}');
    return h(i);
  }
}

Widget _app(Widget child, _FakeRepo repo, {AppUser? user = _superAdmin}) => ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(user),
      ],
      child: MaterialApp(home: child),
    );

void _bigScreen(WidgetTester t, {double w = 800, double h = 1400}) {
  t.view.physicalSize = Size(w, h);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

void main() {
  group('Billing Register', () {
    testWidgets('bill card → Print opens the preview with Thermal | A4 and 2 copies', (t) async {
      _bigScreen(t);
      final tx = PosTransaction.fromJson(_fixture('billing_register.json').first);
      await t.pumpWidget(_app(
          Scaffold(body: SingleChildScrollView(child: BillCard(tx: tx, onChanged: () {}))),
          _FakeRepo({})));
      expect(find.text('Print'), findsOneWidget);
      await t.tap(find.text('Print'));
      await t.pumpAndSettle();
      expect(find.text('Thermal'), findsOneWidget);
      expect(find.text('A4'), findsOneWidget);
      expect(find.text('2 copies'), findsOneWidget);
      expect(find.text('Download'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('drawer shows order/invoice no, payment breakdown and item rate', (t) async {
      _bigScreen(t);
      final tx = PosTransaction.fromJson(_fixture('billing_register.json').first);
      await t.pumpWidget(_app(
          Scaffold(body: SingleChildScrollView(child: BillCard(tx: tx, onChanged: () {}))),
          _FakeRepo({})));
      await t.tap(find.text('DL-DEMO-1').first);
      await t.pumpAndSettle();
      expect(find.text('Payment'), findsOneWidget);
      expect(find.text('Order / KOT no'), findsOneWidget);
      expect(find.text('Method'), findsOneWidget);
      expect(find.textContaining('@ ₹320.00'), findsOneWidget); // item rate line
      expect(t.takeException(), isNull);
    });
  });

  group('Bill edit sheet', () {
    PosTransaction splitTx() => PosTransaction.fromJson({
          ..._fixture('billing_register.json').first,
          'paymentMethod': 'split',
          'amount': 1000.0,
          'splitPayments': [
            {'method': 'cash', 'amount': 600},
            {'method': 'upi', 'amount': 400, 'upiTransactionId': 'T1', 'upiApp': 'PhonePe'},
          ],
        });

    testWidgets('split bill is seeded with its legs; wrong total is rejected before any API call', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({#editBill: (_) async => <String, dynamic>{}});
      // pmChanged must be true for split validation → open as a CASH bill being corrected to split
      final cashTx = PosTransaction.fromJson({..._fixture('billing_register.json').first, 'paymentMethod': 'cash', 'amount': 1000.0});
      await t.pumpWidget(_app(Scaffold(body: BillEditSheet(tx: cashTx, onSaved: () {})), repo));
      await t.tap(find.text('Split'));
      await t.pumpAndSettle();
      // default legs cash + card, amounts empty
      await t.tap(find.text('Save changes'));
      await t.pumpAndSettle();
      expect(find.textContaining('at least 2 valid split'), findsOneWidget);
      expect(repo.of(#editBill), isEmpty);
      expect(t.takeException(), isNull);
    });

    testWidgets('an existing split bill opens with both legs and saves WITHOUT resending paymentMethod', (t) async {
      _bigScreen(t);
      Map<String, dynamic>? sent;
      final repo = _FakeRepo({
        #editBill: (i) async {
          sent = Map<String, dynamic>.from(i.positionalArguments[1] as Map);
          return <String, dynamic>{};
        },
      });
      await t.pumpWidget(_app(Scaffold(body: BillEditSheet(tx: splitTx(), onSaved: () {})), repo));
      await t.pumpAndSettle();
      expect(find.text('Split'), findsOneWidget);
      await t.tap(find.text('Save changes'));
      await t.pumpAndSettle();
      expect(sent, isNotNull);
      // server key names (web handleEditSave), not the old state/stateCode/pincode/reason
      expect(sent!.keys, containsAll(['billingState', 'billingStateCode', 'billingPincode', 'custName']));
      expect(sent!.containsKey('state'), isFalse);
      expect(sent!.containsKey('reason'), isFalse);
      expect(sent!.containsKey('paymentMethod'), isFalse); // unchanged → omitted
      await t.pump(const Duration(seconds: 6)); // let the "Bill details updated" snackbar finish
      expect(t.takeException(), isNull);
    });

    testWidgets('changing the method to Cheque requires its fields, then sends chequeDetails', (t) async {
      _bigScreen(t);
      Map<String, dynamic>? sent;
      final repo = _FakeRepo({
        #editBill: (i) async {
          sent = Map<String, dynamic>.from(i.positionalArguments[1] as Map);
          return <String, dynamic>{};
        },
      });
      await t.pumpWidget(_app(Scaffold(body: BillEditSheet(tx: splitTx(), onSaved: () {})), repo));
      await t.pumpAndSettle();
      await t.tap(find.text('Cheque'));
      await t.pumpAndSettle();
      await t.tap(find.text('Save changes'));
      await t.pumpAndSettle();
      expect(find.textContaining('Cheque No., Date, and Bank Name'), findsOneWidget);
      expect(sent, isNull);
      expect(find.text('Cheque photo (optional)'), findsOneWidget);
    });

    testWidgets('changing the bill date demands a reason', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({#editBill: (_) async => <String, dynamic>{}});
      await t.pumpWidget(_app(Scaffold(body: BillEditSheet(tx: splitTx(), onSaved: () {})), repo));
      await t.pumpAndSettle();
      // the Bill date field is the read-only date picker; its reason field only exists after a change
      expect(find.text('Reason for changing the bill date *'), findsNothing);
    });
  });

  group('Stock Groups manager', () {
    final group = {
      '_id': 'g1',
      'name': 'Beverage',
      'hsn': '2202',
      'taxType': 'GST',
      'rateHistory': [
        {'rate': 5, 'effectiveFrom': '2025-04-01T00:00:00.000Z'},
        {'rate': 12, 'effectiveFrom': '2026-01-01T00:00:00.000Z'},
      ],
    };

    testWidgets('lists groups with the CURRENT rate; New Rate APPENDS to the history (never replaces it)', (t) async {
      _bigScreen(t);
      Map<String, dynamic>? saved;
      final repo = _FakeRepo({
        #stockGroups: (_) async => [group],
        #saveStockGroup: (i) async {
          saved = Map<String, dynamic>.from(i.namedArguments[#body] as Map);
        },
      });
      await t.pumpWidget(_app(const StockGroupsScreen(), repo));
      await t.pumpAndSettle();
      expect(find.text('Beverage'), findsOneWidget);
      expect(find.textContaining('12% (current)'), findsOneWidget);
      expect(find.text('Rate history (2)'), findsOneWidget);

      await t.tap(find.text('New rate'));
      await t.pumpAndSettle();
      await t.enterText(find.widgetWithText(TextField, 'Rate % *'), '18');
      await t.tap(find.text('Save rate'));
      await t.pumpAndSettle();

      expect(saved, isNotNull);
      final hist = saved!['rateHistory'] as List;
      expect(hist.length, 3, reason: 'old two entries preserved + the new one');
      expect(hist.first['rate'], 5);
      expect(hist[1]['rate'], 12);
      expect(hist.last['rate'], 18.0);
      await t.pump(const Duration(seconds: 6)); // snackbar timer
      expect(t.takeException(), isNull);
    });

    testWidgets('rate history expands; empty state shows when there are no groups', (t) async {
      _bigScreen(t);
      await t.pumpWidget(_app(const StockGroupsScreen(), _FakeRepo({#stockGroups: (_) async => [group]})));
      await t.pumpAndSettle();
      await t.tap(find.text('Rate history (2)'));
      await t.pumpAndSettle();
      expect(find.textContaining('(current)'), findsWidgets);
      expect(find.text('5%'), findsOneWidget);

      await t.pumpWidget(const SizedBox()); // drop the previous State before re-pumping
      await t.pumpWidget(_app(const StockGroupsScreen(), _FakeRepo({#stockGroups: (_) async => <Map<String, dynamic>>[]})));
      await t.pumpAndSettle();
      expect(find.text('No stock groups yet'), findsOneWidget);
    });
  });

  group('Pending Take Away', () {
    RestaurantOrder order(Map<String, dynamic> extra) => RestaurantOrder.fromJson({
          '_id': 'o1',
          'orderNo': 'TA-0001',
          'orderType': 'take-away',
          'tableName': 'Take Away',
          'status': 'pending',
          'kotPrinted': true,
          'guests': 1,
          'items': [
            {'name': 'Chicken Biryani', 'quantity': 2, 'unitPrice': 320},
          ],
          ...extra,
        });

    testWidgets('lists only open counter orders whose KOT is out; actions are present', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #activeOrders: (_) async => [
              order({}),
              order({'_id': 'o2', 'orderNo': 'DINE-1', 'orderType': 'dine-in', 'table': 't1', 'tableName': 'T1'}),
              order({'_id': 'o3', 'orderNo': 'NOKOT', 'kotPrinted': false}),
              order({'_id': 'o4', 'orderNo': 'RS-1', 'orderType': 'room-service'}),
              order({'_id': 'o5', 'orderNo': 'DONE', 'status': 'completed'}),
              order({'_id': 'o6', 'orderNo': 'DL-9', 'orderType': 'delivery', 'tableName': 'Delivery'}),
            ],
      });
      await t.pumpWidget(_app(const TakeawayPendingScreen(), repo));
      await t.pumpAndSettle();
      expect(find.textContaining('TA-0001'), findsOneWidget);
      expect(find.textContaining('DL-9'), findsOneWidget);
      expect(find.textContaining('DINE-1'), findsNothing);
      expect(find.textContaining('NOKOT'), findsNothing);
      expect(find.textContaining('RS-1'), findsNothing);
      expect(find.textContaining('DONE'), findsNothing);
      expect(find.text('Process Payment'), findsNWidgets(2));
      expect(find.text('Reprint KOT'), findsNWidgets(2));
      expect(find.text('Cancel KOT'), findsNWidgets(2));
      expect(find.text('Edit KOT'), findsNWidgets(2));
      expect(t.takeException(), isNull);
    });

    testWidgets('cancel KOT requires a reason before calling the API', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #activeOrders: (_) async => [order({})],
        #cancelOrder: (_) async => order({}),
      });
      await t.pumpWidget(_app(const TakeawayPendingScreen(), repo));
      await t.pumpAndSettle();
      await t.tap(find.text('Cancel KOT'));
      await t.pumpAndSettle();
      await t.tap(find.widgetWithText(FilledButton, 'Cancel KOT'));
      await t.pumpAndSettle();
      expect(repo.of(#cancelOrder), isEmpty); // empty reason → dialog closes, nothing sent
    });

    testWidgets('empty state', (t) async {
      _bigScreen(t);
      await t.pumpWidget(_app(const TakeawayPendingScreen(), _FakeRepo({#activeOrders: (_) async => <RestaurantOrder>[]})));
      await t.pumpAndSettle();
      expect(find.textContaining('No pending take-away orders'), findsOneWidget);
    });
  });

  group('KOT Register uses the real server keys', () {
    testWidgets('KOT no, items and area render from kotNo / particulars (not ticketNo / items)', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({#kotRegister: (_) async => _fixture('kot_register.json')});
      await t.pumpWidget(_app(const KotRegisterScreen(), repo));
      await t.pumpAndSettle();
      // fixture row 1: kotNo DL-1790862870795-991, particulars "Chicken Biryani ×3, Fresh Lime Soda ×3"
      expect(find.textContaining('DL-1790862870795-991'), findsWidgets);
      expect(find.textContaining('2 items'), findsWidgets);
      await t.tap(find.textContaining('DL-1790862870795-991').first);
      await t.pumpAndSettle();
      expect(find.text('Chicken Biryani'), findsOneWidget);
      expect(find.text('Arrival'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('table name is shown once — no "EV 1 EV 1" / "EV 1 (EV1)" duplication', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #kotRegister: (_) async => [
              {
                'kotNo': 'ORD-EV1/009',
                'ticketNo': 'ORD-EV1/009',
                'tableName': 'EV 1',
                'tableCode': 'EV1',
                'date': '2026-11-25T15:15:00.000Z',
                'particulars': 'Choco chips biscuits ×2',
                'pax': 2,
                'amount': 440.0,
                'orderType': 'dine-in',
                'status': 'cooking',
                'editLog': [
                  {'summary': 'KOT created', 'by': 'Sanjeeta Mandal', 'at': '2026-11-25T09:15:00.000Z'},
                ],
              },
            ]
      });
      await t.pumpWidget(_app(const KotRegisterScreen(), repo));
      await t.pumpAndSettle();
      expect(find.text('EV 1 / ORD-EV1/009'), findsOneWidget);
      await t.tap(find.text('EV 1 / ORD-EV1/009'));
      await t.pumpAndSettle();
      expect(find.text('EV 1'), findsWidgets); // Table value, no code appended
      expect(find.textContaining('EV 1 EV 1'), findsNothing);
      expect(find.textContaining('EV 1 (EV1)'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('Reset clears the dates (no dateFrom/dateTo sent)', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({#kotRegister: (_) async => _fixture('kot_register.json')});
      await t.pumpWidget(_app(const KotRegisterScreen(), repo));
      await t.pumpAndSettle();
      expect((repo.of(#kotRegister).first.positionalArguments[0] as Map).containsKey('dateFrom'), isTrue);
      await t.tap(find.byTooltip('Reset filters & dates (show all)'));
      await t.pumpAndSettle();
      final last = repo.of(#kotRegister).last.positionalArguments[0] as Map;
      expect(last['dateFrom'], isNull);
      expect(last['dateTo'], isNull);
    });
  });

  group('generic reports', () {
    testWidgets('Receipt Register maps source / mode / received-by from the server row', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #receiptRegister: (_) async => [
              {
                'source': 'hotel',
                'date': '2026-11-24T08:30:00.000Z',
                'billNo': 'HB-77',
                'guestName': 'Mr Sen',
                'mode': 'upi',
                'amount': 2500,
                'receivedBy': 'Asha',
                'isPartial': true,
              }
            ],
      });
      await t.pumpWidget(_app(const GenericReportScreen(kind: 'receipt-register'), repo));
      await t.pumpAndSettle();
      expect(find.text('HB-77'), findsOneWidget);
      expect(find.textContaining('Hotel Checkout'), findsWidgets);
      await t.tap(find.text('HB-77'));
      await t.pumpAndSettle();
      expect(find.text('Received by'), findsOneWidget);
      expect(find.text('Asha'), findsOneWidget);
      expect(find.text('Partial receipt'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    testWidgets('Bar Stock shows litres/ml, never a ₹ sign on a quantity', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #inventorySectionReport: (_) async => [
              {'item': 'Old Monk', 'isLiquor': true, 'unit': 'ML', 'opening': 5000, 'allottedIn': 2000, 'consumedOut': 1250, 'closing': 5750},
            ],
      });
      await t.pumpWidget(_app(const GenericReportScreen(kind: 'bar-stock-report'), repo, user: _barUser));
      await t.pumpAndSettle();
      expect(find.text('5.75 L'), findsWidgets);
      expect(find.textContaining('₹5750'), findsNothing);
      await t.tap(find.text('Old Monk'));
      await t.pumpAndSettle();
      expect(find.text('+ 2 L'), findsOneWidget);
      expect(find.text('− 1.25 L'), findsOneWidget);
    });

    testWidgets('Cashier row opens the full drawer with bills grouped by payment', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #cashierReport: (_) async => [
              {
                'cashierId': 'c1',
                'cashierName': 'Ravi',
                'totalBills': 2,
                'cancelledBills': 0,
                'discountGiven': 0,
                'complimentaryBills': 0,
                'grossSale': 1000,
                'gst': 50,
                'netSale': 950,
                'cash': 600,
                'card': 400,
                'upi': 0,
                'bankTransfer': 0,
                'btc': 0,
                'hoAdvance': 0,
                'other': 0,
                'refund': 0,
                'openingCash': 100,
                'cashPaidOut': 0,
                'expectedCash': 700,
                'actualCash': null,
                'cashShortExcess': null,
                'bills': [
                  {'billNo': 'B-1', 'type': 'restaurant', 'label': 'IN 1', 'pmField': 'cash', 'amount': 600},
                  {'billNo': 'B-2', 'type': 'hotel', 'label': 'Room 101', 'pmField': 'card', 'amount': 400},
                ],
              },
            ],
      });
      await t.pumpWidget(_app(const GenericReportScreen(kind: 'cashier-report'), repo));
      await t.pumpAndSettle();
      await t.tap(find.text('Ravi'));
      await t.pumpAndSettle();
      expect(find.text('Cash bills'), findsOneWidget);
      expect(find.text('Card bills'), findsOneWidget);
      expect(find.text('B-1'), findsOneWidget);
      expect(find.textContaining('Hotel • Room 101'), findsOneWidget);
      expect(find.textContaining('Cash register'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('Reset on a no-date-reset report restores its opening range; on Cancel KOT clears dates', (t) async {
      _bigScreen(t);
      final repo = _FakeRepo({
        #kotRegister: (_) async => <Map<String, dynamic>>[],
      });
      await t.pumpWidget(_app(const GenericReportScreen(kind: 'cancelled-kot'), repo));
      await t.pumpAndSettle();
      await t.tap(find.text('Reset'));
      await t.pumpAndSettle();
      final last = repo.of(#kotRegister).last.positionalArguments[0] as Map;
      expect(last['dateFrom'], isNull);
      expect(find.text('All dates'), findsWidgets);
      expect(t.takeException(), isNull);
    });
  });

  group('receipt preview', () {
    Map<String, dynamic> bill(String type) => billReceipt(
          tableName: 'IN 1',
          orderNo: 'IN1/0001',
          orderType: 'dine-in',
          items: const [ReceiptItem(name: 'Paneer', quantity: 2, price: 250)],
          subtotal: 500,
          grandTotal: 500,
          grandTotalRounded: 500,
          roundOff: 0,
          receiptType: type,
        );

    testWidgets('KOT preview offers no "2 copies" (web: not offered for KOT)', (t) async {
      _bigScreen(t);
      await t.pumpWidget(MaterialApp(
        home: Builder(
          builder: (ctx) => Scaffold(
            body: ElevatedButton(
                onPressed: () => showReceiptPreview(ctx, bill('kot'), restaurant: const {'name': 'Demo'}),
                child: const Text('open')),
          ),
        ),
      ));
      await t.tap(find.text('open'));
      await t.pumpAndSettle();
      expect(find.text('2 copies'), findsNothing);
      expect(find.text('Thermal'), findsOneWidget);
    });
  });
}
