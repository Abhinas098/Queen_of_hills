import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/agent/agent_blocks.dart';
import 'package:serveops_restaurant/core/print/agent/print_plan.dart';
import 'package:serveops_restaurant/features/online_orders/data/online_order_models.dart';

const _counter = PrintCounter(
  id: 'c1',
  name: 'Front',
  receipt: 'r',
  kot: 'k',
  stations: {'bar': 'b'},
  printers: [AgentPrinter(id: 'r'), AgentPrinter(id: 'k'), AgentPrinter(id: 'b')],
);

Map<String, dynamic> _kot() => {
      'receiptType': 'kot',
      'tableName': 'Swiggy 123',
      'items': [
        {'name': 'Paneer', 'quantity': 1, 'kotStation': {'_id': 'food', 'name': 'Kitchen'}},
        {'name': 'Beer', 'quantity': 1, 'kotStation': {'_id': 'bar', 'name': 'Bar'}},
      ],
    };

List<String> _to(PrintPlan p) => [for (final j in p.jobs) j.printerId];

void main() {
  test('online KOT follows the restaurant ID choice', () {
    expect(_to(planOnline(_kot(), _counter, const OnlineRule(autoKot: true))), ['k', 'b']);
    expect(_to(planOnline(_kot(), _counter, const OnlineRule(kot: 'b'))), ['b']);
    expect(_to(planOnline(_kot(), _counter, const OnlineRule(kot: 'off'))), isEmpty);
    expect(_to(planOnline(_kot(), _counter, const OnlineRule(kot: 'gone'))), ['k', 'b']);
  });

  test('online bill and copies', () {
    final bill = {'receiptType': 'order-copy', 'tableName': 'Swiggy 123', 'items': const []};
    expect(_to(planOnline(bill, _counter, const OnlineRule())), ['r']);
    expect(_to(planOnline(bill, _counter, const OnlineRule(bill: 'k', billCopies: 2))), ['k', 'k']);
    expect(_to(planOnline(bill, _counter, const OnlineRule(bill: 'off', billCopies: 2))), isEmpty);
    expect(planOnline(bill, _counter, const OnlineRule()).jobs.single.title, startsWith('Order copy'));
  });

  test('the order copy is not stamped as a bill', () {
    final blocks = receiptBlocks({
      'receiptType': 'order-copy',
      'orderCopyPayment': 'PAID ONLINE',
      'items': const [],
      'subtotal': 100,
      'grandTotalRounded': 100,
    }).toString();
    expect(blocks, contains('ORDER COPY'));
    expect(blocks, contains('PAID ONLINE'));
    expect(blocks, isNot(contains('BILL COPY')));
  });

  test('rules, outlet and line menu item are read from the server', () {
    final seen = PrintOverview.fromJson({
      'online': {
        'outlets': [{'key': 'swiggy:1', 'label': 'Bar'}],
        'rules': {'swiggy:1': {'autoKot': true, 'billCopies': 2}},
      },
    });
    expect(seen.onlineRules['swiggy:1']!.directKot, isTrue);
    expect(seen.onlineRules['swiggy:1']!.billCopies, 2);
    expect(seen.onlineOutlets['swiggy:1'], 'Bar');
    final o = OnlineOrder.fromJson({'id': 'a', 'outletKey': 'swiggy:1', 'items': [{'menuItem': 'm1', 'name': 'x'}]});
    expect(o.items.single.menuItem, 'm1');
    expect(o.outletKey, 'swiggy:1');
  });

  // The blocks the web draws for the same order copy (tables/utils.js buildOrderCopyHtml).
  test('order copy prints the same as on the web', () {
    final cases = jsonDecode(File('test/fixtures/order_copy_blocks.json').readAsStringSync()) as List;
    for (final c in cases) {
      final config = Map<String, dynamic>.from(c['config'] as Map);
      final restaurant = Map<String, dynamic>.from(config.remove('restaurant') as Map);
      expect(receiptBlocks(config, restaurant: restaurant), c['blocks']);
    }
  });
}
