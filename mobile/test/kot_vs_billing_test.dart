import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/billing/restaurant_tax.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/reports/data/kot_vs_billing.dart';

RestaurantOrder _order(String id, String table, String at, {double discount = 0}) => RestaurantOrder.fromJson({
      '_id': id,
      'orderNo': 'ORD-$id',
      'table': {'_id': table, 'name': table.toUpperCase()},
      'orderType': 'dine-in',
      'startedAt': at,
      'discountAmount': discount,
      'items': [
        {'itemId': 'beer', 'name': 'Beer', 'quantity': 2, 'unitPrice': 100},
        {'itemId': 'naan', 'name': 'Naan', 'quantity': 1, 'unitPrice': 50},
        {'itemId': 'naan', 'name': 'Naan', 'quantity': 4, 'unitPrice': 50, 'status': 'cancelled'},
      ],
    });

void main() {
  List<Map<String, dynamic>> rows(List<RestaurantOrder> orders, Set<String> tickets, {DateTime? from, DateTime? to}) =>
      kotVsBillingRows(
        orders: orders,
        ticketOrderIds: tickets,
        categoryById: {'beer': 'bar', 'naan': 'breads'},
        stockTaxById: {
          'naan': StockTax(vat: false, history: [(from: DateTime(2020), rate: 12.0)]),
        },
        gstRegistered: true,
        vatRegistered: true,
        from: from,
        to: to,
      );

  test('value, tax, bill and difference as the web page works them out', () {
    final r = rows([_order('1', 't1', '2026-12-04T10:00:00', discount: 10)], {'1'}).single;
    expect(r['kotNo'], 'ORD-1');
    expect(r['tableName'], 'T1');
    expect(r['date'], '04/12/2026');
    expect(r['kvbKot'], 250); // the cancelled line is not billed
    expect(r['kvbTax'], 26); // bar VAT 10% of 200 + Stock Group GST 12% of 50
    expect(r['kvbBill'], 266);
    expect(r['kvbDiff'], 16);
    expect(kotVsBillingExportRow(r, 1),
        [1, '04/12/2026', 'ORD-1', 'T1', 'DINE IN', '250.00', '26.00', '10.00', '266.00', '16.00', '6.4']);
    expect(kotVsBillingExportRow(r, 1).length, kotVsBillingHeaders.length);
  });

  test('only orders with a kitchen ticket, grouped by table, within the dates', () {
    final orders = [
      _order('3', 't2', '2026-12-04T12:00:00'),
      _order('2', 't1', '2026-12-04T11:00:00'),
      _order('1', 't2', '2026-12-04T10:00:00'),
      _order('0', 't3', '2026-12-01T10:00:00'),
      _order('9', 't4', '2026-12-04T10:00:00'),
    ];
    const tickets = {'0', '1', '2', '3'};
    expect(rows(orders, tickets).map((r) => r['kotNo']), ['ORD-3', 'ORD-1', 'ORD-2', 'ORD-0']);
    final day = DateTime(2026, 12, 4);
    expect(rows(orders, tickets, from: day, to: day).map((r) => r['kotNo']), ['ORD-3', 'ORD-1', 'ORD-2']);
  });

  test('search is by KOT No or table', () {
    final r = rows([_order('7', 't5', '2026-12-04T10:00:00')], {'7'}).single;
    expect(kotVsBillingMatches(r, 'ord-7'), isTrue);
    expect(kotVsBillingMatches(r, 't5'), isTrue);
    expect(kotVsBillingMatches(r, 'beer'), isFalse);
  });
}
