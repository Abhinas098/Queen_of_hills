import 'dart:convert';

/// Web `mergeBillLines` (tables/mergeBillLines.js): a customer bill shows one line for the same sale
/// ordered in several KOTs. Display only: saved bills, totals and kitchen tickets are not changed.
List<Map<String, dynamic>> mergeBillLines(Iterable<Map> items) {
  double num_(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
  double round3(double v) => (v * 1000).round() / 1000;

  // Lines join only when everything the bill shows about them is the same, the price included.
  String key(Map i) {
    final quantity = num_(i['quantity']);
    return jsonEncode([
      '${i['itemId'] ?? ''}',
      i['name'],
      i['shortName'] ?? '',
      i['rateLabel'] ?? '',
      i['selectedUom'] ?? '',
      i['hsn'] ?? '',
      i['status'] == 'cancelled',
      num_(i['price'] ?? i['unitPrice']),
      quantity == 0 ? '' : (num_(i['lineTotal']) / quantity).toStringAsFixed(2),
      i['happyHourOffers'],
      i['regularPrice'] == null ? null : num_(i['regularPrice']),
      i['happyHourBuyGet'],
      i['happyHourBill'],
      i['comboItems'],
      num_(i['itemDiscPct']),
    ]);
  }

  final lines = <String, Map<String, dynamic>>{};
  for (final item in items) {
    final k = key(item);
    final earlier = lines[k];
    if (earlier == null) {
      lines[k] = Map<String, dynamic>.from(item);
      continue;
    }
    if (num_(earlier['itemDiscAmt']) != 0) {
      earlier['itemDiscAmt'] = round3(num_(earlier['itemDiscAmt']) + num_(item['itemDiscAmt']));
    }
    earlier['quantity'] = round3(num_(earlier['quantity']) + num_(item['quantity']));
    if (earlier.containsKey('lineTotal')) earlier['lineTotal'] = round3(num_(earlier['lineTotal']) + num_(item['lineTotal']));
  }
  return lines.values.toList();
}
