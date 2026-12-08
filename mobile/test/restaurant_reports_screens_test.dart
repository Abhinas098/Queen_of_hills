import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/network/api_client.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/kitchen/kitchen_logic.dart';
import 'package:serveops_restaurant/features/reports/presentation/day_end_screen.dart';
import 'package:serveops_restaurant/features/reports/presentation/gst_report_screen.dart';
import 'package:serveops_restaurant/features/reports/presentation/more_reports_screens.dart';

/// Day End, GST and the reports added on 2026-12-08, fed with the server's response shapes.
class _Api implements ApiClient {
  final asked = <({String path, Map<String, dynamic> query})>[];
  final Map<String, Object> answers;
  _Api(this.answers);

  @override
  late final Dio dio = Dio()
    ..interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
      asked.add((path: o.path, query: o.queryParameters));
      h.resolve(Response(requestOptions: o, statusCode: 200, data: answers[o.path]));
    }));

  @override
  Future<T> get<T>(String path, {Map<String, dynamic>? query, required T Function(dynamic json) decode}) async {
    asked.add((path: path, query: query ?? const {}));
    return decode(answers[path]);
  }

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Repo implements RestaurantRepository {
  @override
  Future<Map<String, dynamic>> businessDate() async => {'date': '2026-12-07'};
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

const _user = AppUser(
    id: 'u', name: 'Boss', role: 'super-admin', modules: ['restaurant', 'reports'], printConfig: {'gstRegistered': true, 'vatRegistered': true});

Future<_Api> _pump(WidgetTester t, Widget screen, Map<String, Object> answers) async {
  t.view.physicalSize = const Size(400, 3000);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  final api = _Api(answers);
  await t.pumpWidget(ProviderScope(
    overrides: [
      apiClientProvider.overrideWithValue(api),
      restaurantRepoProvider.overrideWithValue(_Repo()),
      currentUserProvider.overrideWithValue(_user),
    ],
    child: MaterialApp(home: screen),
  ));
  await t.pumpAndSettle();
  expect(t.takeException(), isNull);
  return api;
}

Map<String, Object> _cells(num net) => {
      for (final b in ['day', 'month', 'year']) b: {'amount': net + 10, 'allowance': 10, 'net': net},
    };

void main() {
  testWidgets('Day End opens on the business date and shows amount, discount and net', (t) async {
    final api = await _pump(t, const RestaurantDayEndScreen(), {
      '/api/v1/reports/day-end': {
        'date': '2026-12-07',
        'fyYear': 2026,
        'billCount': {'day': 3, 'month': 20, 'year': 200},
        'voids': {'day': {'count': 0, 'amount': 0}},
        'sections': [
          {
            'key': 'collections',
            'title': 'Collections',
            'totalLabel': 'Total Collection (E)',
            'total': _cells(900),
            'rows': [{'label': 'Cash', 'method': 'cash', 'cells': _cells(900)}],
          },
        ],
        'receipts': [{'billNo': 'B-1', 'method': 'cash', 'amount': 900, 'at': '2026-12-07T10:00:00Z'}],
      },
    });
    // The server refuses a call without a date.
    expect(api.asked.single.query['date'], '2026-12-07');
    expect(find.text('07-12-2026'), findsOneWidget);
    expect(find.text('Discount'), findsOneWidget);
    expect(find.textContaining('3 today'), findsOneWidget);
    await t.tap(find.text('Cash'));
    await t.pumpAndSettle();
    expect(find.text('B-1'), findsOneWidget);
  });

  testWidgets('GST: the six reports, totals and the vouchers behind a row', (t) async {
    final tax = {'taxable': 100, 'igst': 0, 'cgst': 2.5, 'sgst': 2.5, 'cess': 0, 'tax': 5, 'invoice': 105};
    final api = await _pump(t, const RestaurantGstScreen(), {
      '/api/v1/reports/gst/summary': {
        'gstRegistered': true,
        'company': {'name': 'Cafe', 'gstin': '19ABCDE1234F1Z5', 'stateName': 'West Bengal'},
        'vchTypes': ['Restaurant'],
        'b2b': [{'gstin': '29ABCDE1234F1Z5', 'partyName': 'Acme', 'count': 1, ...tax}],
        'b2cSummary': [{'rate': 5, 'count': 4, ...tax}],
        'nilSummary': [{'key': 'intra-unreg', 'label': 'Intrastate supplies', 'nil': 0, 'exempt': 20, 'nonGst': 0}],
        'hsn': {'B2B': [], 'B2C': [{'hsn': '996331', 'uqc': 'NA', 'rate': 5, 'qty': 2, 'total': 105, ...tax}]},
        'docs': [{'vchType': 'Restaurant', 'from': 'B-1', 'to': 'B-9', 'count': 9, 'cancelled': 1, 'net': 8}],
      },
      '/api/v1/reports/gst/details': {
        'total': 1,
        'totals': tax,
        'rows': [{'gstin': '29ABCDE1234F1Z5', 'partyName': 'Acme', 'vchType': 'Restaurant', 'billNo': 'B-1', 'date': '2026-12-07', ...tax}],
      },
    });
    expect(find.text('29ABCDE1234F1Z5'), findsOneWidget);
    expect(find.text('TOTAL'), findsOneWidget);
    for (final (tab, seen) in [
      ('B2C Invoices', 'West Bengal - 5%'),
      ('Nil Rated Invoices', 'Intrastate supplies'),
      ('HSN/SAC Summary', '996331'),
      ('Document Summary', 'B-9'),
      ('B2B Vouchers', '07-12-2026'),
    ]) {
      await t.ensureVisible(find.text(tab));
      await t.tap(find.text(tab));
      await t.pumpAndSettle();
      expect(find.text(seen), findsOneWidget, reason: tab);
      expect(t.takeException(), isNull);
    }
    await t.ensureVisible(find.text('B2B Invoices'));
    await t.tap(find.text('B2B Invoices'));
    await t.pumpAndSettle();
    await t.tap(find.text('29ABCDE1234F1Z5'));
    await t.pumpAndSettle();
    expect(find.text('B-1'), findsOneWidget);
    expect(api.asked.last.query['key'], '29ABCDE1234F1Z5');
  });

  testWidgets('Food and Liquor registers show the tax the bill kind carries', (t) async {
    final row = {'billNo': 'F-1', 'businessDate': '2026-12-08', 'subtotal': 100, 'gstTax': 5, 'vatTax': 0, 'amount': 105, 'paymentMethod': 'cash'};
    final api = await _pump(t, const KindBillingScreen(kind: 'food'), {'/api/v1/reports/billing-register': [row]});
    expect(api.asked.single.query['billKind'], 'food');
    expect(find.text('GST'), findsWidgets);
    expect(find.text('VAT'), findsNothing);
  });

  testWidgets('BOT Register lists tickets with reprint only, and marks a cancelled one', (t) async {
    await _pump(t, const BotRegisterScreen(), {
      '/api/v1/tickets/bot-register': [
        {'botNo': 'BOT-7', 'status': 'pending', 'pax': 2, 'amount': 300, 'tableName': 'T3', 'ticket': {'_id': 't1', 'order': 'o1'}},
        {'botNo': 'BOT-8', 'status': 'cancelled', 'pax': 2, 'amount': 100, 'tableName': 'T4', 'ticket': {'_id': 't2', 'order': 'o2'}},
      ],
    });
    expect(find.text('BOT-7'), findsOneWidget);
    expect(find.text('BOT-8 (Cancelled)'), findsOneWidget);
    expect(find.text('Status'), findsNothing);
    expect(find.text('Ready'), findsNothing);
    expect(find.text('Reprint'), findsOneWidget);
  });

  test('with separate BOT on, the kitchen leaves drinks out', () {
    KitchenTicket ticket(String id, List<bool> drinks) => KitchenTicket.fromJson({
          '_id': id,
          'items': [for (final bot in drinks) {'name': bot ? 'Beer' : 'Momo', if (bot) 'bot': true}],
        });
    final shown = withoutBotItems([ticket('food', [false]), ticket('mixed', [false, true]), ticket('bar', [true])]);
    expect([for (final t in shown) t.id], ['food', 'mixed']);
    expect([for (final i in shown.last.items) i.name], ['Momo']);
  });

  test('a BOT reprint keeps only what is still live on the ticket', () {
    final config = botReprintConfig({
      'kind': 'BOT',
      'ticketNo': 'BOT-7',
      'orderType': 'dine-in',
      'items': [{'name': 'Beer', 'liveQuantity': 2}, {'name': 'Cancelled', 'liveQuantity': 0}],
    }, {'compactKotEnabled': true});
    expect([for (final i in config['items'] as List) (i as Map)['name']], ['Beer']);
    expect(config['receiptType'], 'latest-kot');
    expect(config['compactKot'], true);
  });

  testWidgets('Online Orders Report: orders and summary', (t) async {
    await _pump(t, const OnlineOrdersReportScreen(), {
      '/api/v1/online-orders/report': {
        'summary': {'received': 2, 'accepted': 1, 'acceptanceRate': 50},
        'rows': [{'orderNo': 'OL-1', 'source': 'Zomato', 'outcome': 'billed', 'total': 250}],
        'bySource': [{'source': 'Zomato', 'received': 2, 'acceptanceRate': 50, 'billedTotal': 250}],
        'byDay': [],
        'payments': {'banktransfer': 250},
        'topItems': [{'name': 'Momo', 'quantity': 2, 'value': 200}],
        'rejectReasons': [],
      },
    });
    expect(find.text('OL-1'), findsOneWidget);
    await t.ensureVisible(find.text('Summary'));
    await t.tap(find.text('Summary'));
    await t.pumpAndSettle();
    expect(find.text('2× Momo'), findsOneWidget);
  });

  test('item-wise sales add up the lines of one item', () {
    final rows = summariseItemSales([
      {'particular': 'Momo', 'categoryLabel': 'Food', 'quantity': 2, 'lineTotal': 200, 'txId': 'a'},
      {'particular': 'momo', 'categoryLabel': 'Food', 'quantity': 1, 'lineTotal': 100, 'txId': 'b'},
      {'particular': 'Tea', 'categoryLabel': 'all', 'quantity': 1, 'lineTotal': 100, 'txId': 'a'},
    ]);
    expect(rows.first['quantity'], 3);
    expect(rows.first['amount'], 300);
    expect(rows.first['bills'], 2);
    expect(rows.first['share'], '75%');
    expect(rows.last['category'], '—');
  });
}
