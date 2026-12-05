/// KOT Vs Billing: a port of the web views/restaurant/report/KotVsBillingReport.jsx. One row for each
/// order that still has a kitchen ticket (the ticket is deleted at checkout), its value against the
/// bill it would make: round(value + tax − discount). Grouped by table, as on the web.
///
/// One difference: a cancelled line is left out. The web page still adds it, while the server never
/// bills it.
library;

import '../../../core/billing/bill_calc.dart' show isBarCategory;
import '../../../core/billing/restaurant_tax.dart';
import '../../../core/utils/format.dart';
import '../../orders/data/order_models.dart';

const kotVsBillingHeaders = [
  'S.No', 'Date', 'KOT No', 'Table', 'Type', 'KOT Amt', 'Tax', 'Discount', 'Bill Amt', 'Diff', 'Diff %'
];

/// [from] / [to] are local days (inclusive); null means no limit.
List<Map<String, dynamic>> kotVsBillingRows({
  required List<RestaurantOrder> orders,
  required Set<String> ticketOrderIds,
  required Map<String, String> categoryById,
  required Map<String, StockTax> stockTaxById,
  required bool gstRegistered,
  required bool vatRegistered,
  double foodDefaultGst = 0,
  DateTime? from,
  DateTime? to,
}) {
  final start = from == null ? null : DateTime(from.year, from.month, from.day);
  final end = to == null ? null : DateTime(to.year, to.month, to.day + 1);
  final byTable = <String, List<RestaurantOrder>>{};
  for (final o in orders) {
    if (ticketOrderIds.contains(o.id)) (byTable[o.tableId ?? 'unknown'] ??= []).add(o);
  }

  final rows = <Map<String, dynamic>>[];
  for (final o in byTable.values.expand((list) => list)) {
    final at = DateTime.tryParse(o.startedAt ?? o.createdAt)?.toLocal();
    if (at != null && start != null && at.isBefore(start)) continue;
    if (at != null && end != null && !at.isBefore(end)) continue;

    final lines = [for (final i in o.items) if (!i.cancelled) i];
    final value = lines.fold<double>(0, (s, i) => s + i.unitPrice * i.quantity);
    final tax = computeRestaurantTax(
      [
        for (final i in lines)
          (
            amount: i.unitPrice * i.quantity,
            isBar: isBarCategory(i.category.isNotEmpty ? i.category : categoryById[i.itemId] ?? ''),
            group: stockTaxById[i.itemId]?.rateAt(),
          )
      ],
      gstRegistered: gstRegistered,
      vatRegistered: vatRegistered,
      foodDefaultGst: foodDefaultGst,
    ).tax;
    final bill = (value + tax - o.discountAmount).roundToDouble();
    final diff = bill - value;
    final id = o.id;
    rows.add({
      '_id': id,
      'date': at == null ? '—' : '${_two(at.day)}/${_two(at.month)}/${at.year}',
      'kotNo': o.orderNo.isNotEmpty ? o.orderNo : 'KOT/${id.substring(id.length > 4 ? id.length - 4 : 0).toUpperCase()}',
      'tableName': o.tableName.isEmpty ? '—' : o.tableName,
      'orderType': o.orderType,
      'orderItems': [
        for (final i in lines)
          {'name': i.name, 'quantity': i.quantity, 'price': i.unitPrice, 'lineTotal': i.unitPrice * i.quantity}
      ],
      'kvbKot': value,
      'kvbTax': tax,
      'kvbDisc': o.discountAmount,
      'kvbBill': bill,
      'kvbDiff': diff,
      'kvbPct': value > 0 ? diff / value * 100 : 0.0,
    });
  }
  return rows;
}

/// Web search: KOT No or table name.
bool kotVsBillingMatches(Map row, String term) {
  final q = term.trim().toLowerCase();
  return q.isEmpty ||
      '${row['kotNo']}'.toLowerCase().contains(q) ||
      ('${row['tableName']}' != '—' && '${row['tableName']}'.toLowerCase().contains(q));
}

/// "+₹12.00" / "−₹3.50".
String signedMoney(double v) => '${v >= 0 ? '+' : '−'}${inr(v.abs())}';

String signedPct(double v) => '${v >= 0 ? '+' : '−'}${v.abs().toStringAsFixed(1)}%';

/// One export row; [number] is the row's S.No in the list as shown.
List<Object?> kotVsBillingExportRow(Map row, int number) {
  double n(String k) => toDouble(row[k]);
  return [
    number,
    row['date'],
    row['kotNo'],
    row['tableName'],
    '${row['orderType']}'.replaceFirst('-', ' ').toUpperCase(),
    n('kvbKot').toStringAsFixed(2),
    n('kvbTax').toStringAsFixed(2),
    n('kvbDisc').toStringAsFixed(2),
    n('kvbBill').toStringAsFixed(2),
    n('kvbDiff').toStringAsFixed(2),
    n('kvbPct').toStringAsFixed(1),
  ];
}

String _two(int n) => n.toString().padLeft(2, '0');
