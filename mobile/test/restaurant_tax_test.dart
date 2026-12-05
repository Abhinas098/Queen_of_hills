import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/billing/bill_calc.dart';
import 'package:serveops_restaurant/core/billing/restaurant_tax.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';

/// test/fixtures/restaurant_tax_web.json was produced by the WEBSITE's own tables/restaurantTax.js.
void main() {
  final f = jsonDecode(File('test/fixtures/restaurant_tax_web.json').readAsStringSync()) as Map<String, dynamic>;
  final menu = {for (final m in f['menu'] as List) '${m['id']}': m as Map<String, dynamic>};

  test('the app taxes a bill exactly as the website does', () {
    for (final c in f['cases'] as List) {
      final lines = <TaxLine>[
        for (final l in c['lines'] as List)
          (
            amount: (l['amount'] as num).toDouble(),
            isBar: isBarCategory('${menu[l['itemId']]!['category']}'),
            group: StockTax.fromJson(menu[l['itemId']]!['stockGroup'])?.rateAt(DateTime.utc(2026, 12, 4)),
          )
      ];
      final t = computeRestaurantTax(lines,
          netAmount: (c['net'] as num?)?.toDouble(), gstRegistered: c['gst'] == true, vatRegistered: c['vat'] == true);
      expect({
        'cgst': t.cgst,
        'vat': t.vat,
        'gst': t.gst,
        'tax': t.tax,
        'label': t.label,
        'splitGst': t.splitGst,
        'halfRateLabel': t.halfRateLabel,
        'half': halfRateSuffix(t.label),
        'vatRow': vatRowLabel(t.label),
      }, c['out'], reason: jsonEncode(c));
    }
  });

  test('food without a Stock Group: no GST on a new server, 5% on one not yet updated', () {
    const lines = [BillLine(1000)];
    final now = computeBill(lines, discount: 0, cfg: BillConfig.fromPrintConfig({'gstRegistered': true, 'compactKotEnabled': false}));
    expect([now.gst, now.grandRounded], [0, 1000]);
    final old = computeBill(lines, discount: 0, cfg: BillConfig.fromPrintConfig({'gstRegistered': true}));
    expect([old.gst, old.grandRounded, old.taxLabel], [50, 1050, 'GST (5%)']);
  });

  test('a Stock Group rate sets the bill tax and its row labels', () {
    const group = (rate: 12.0, vat: false);
    final t = computeBill(const [BillLine(1000, group: group)],
        discount: 100, cfg: const BillConfig(gstRegistered: true, serviceChargeEnabled: false, stockGroupTax: true));
    expect([t.cgst, t.sgst, t.gst, t.taxLabel, t.halfRateLabel], [54, 54, 108, 'GST (12%)', ' (6%)']);
  });

  test('the menu answer keeps the group id for editing and reads its rates', () {
    final m = MenuItem.fromJson({
      '_id': 'x',
      'name': 'Cake',
      'stockGroup': {
        '_id': 'g1',
        'taxType': 'GST',
        'active': true,
        'rateHistory': [
          {'rate': 18, 'effectiveFrom': '2025-01-01T00:00:00.000Z'}
        ]
      }
    });
    expect(m.stockGroup, 'g1');
    expect(m.stockTax?.rateAt(), (rate: 18.0, vat: false));
    expect(m.copyWith(price: 5).stockTax, isNotNull);
    expect(m.copyWith(stockGroup: 'g2').stockTax, isNull);
  });
}
