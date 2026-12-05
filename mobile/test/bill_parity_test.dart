import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/billing/bill_calc.dart';

/// 600 randomised bills whose expected figures were produced by the WEB's formulas
/// (ProcessPaymentDialog.jsx lines ~417-471, copied line-for-line into a generator): GST / VAT /
/// both, service charge, per-item % discounts, overall % and flat discounts, bar/dining split, round-off.
/// The mobile code path under test is the real one the payment sheet uses.
void main() {
  final cases = (jsonDecode(File('test/fixtures/bill_parity.json').readAsStringSync()) as List)
      .cast<Map<String, dynamic>>();

  test('fixture is present and varied', () {
    expect(cases.length, 600);
    expect(cases.any((c) => c['cfg']['gstRegistered'] == true && c['cfg']['vatRegistered'] == true), isTrue);
    expect(cases.any((c) => c['overall'] == null), isTrue);
  });

  test('mobile bill maths == web bill maths for every case', () {
    var checked = 0;
    for (final c in cases) {
      final cfgJ = c['cfg'] as Map<String, dynamic>;
      final cfg = BillConfig(
        gstRegistered: cfgJ['gstRegistered'] == true,
        vatRegistered: cfgJ['vatRegistered'] == true,
        serviceChargeEnabled: cfgJ['serviceChargeEnabled'] == true,
        serviceChargePercent: (cfgJ['serviceChargePercent'] as num).toDouble(),
      );
      final lines = [
        for (final l in (c['lines'] as List))
          BillLine(
              itemDiscountedAmount((l['amount'] as num).toDouble(), (l['itemPct'] as num).toDouble()),
              isBar: l['isBar'] == true)
      ];
      final subtotalAdj = lines.fold<double>(0, (s, l) => s + l.amount);
      final o = c['overall'] as Map<String, dynamic>?;
      final overall = o == null
          ? 0.0
          : overallDiscountAmount(subtotalAdj, o['type'] as String, (o['value'] as num).toDouble());
      final t = computeBill(lines, discount: overall, cfg: cfg);
      final e = c['expect'] as Map<String, dynamic>;

      void same(String what, double got, num want) =>
          expect(got, closeTo(want.toDouble(), 0.0051), reason: '$what in case ${cases.indexOf(c)}: ${jsonEncode(c)}');

      same('subtotal (after item discounts)', subtotalAdj, e['subtotalAdj']);
      same('overall discount', t.discount, e['overallDiscAmt']);
      same('post-discount subtotal', t.postDiscSubtotal, e['postDiscSubtotal']);
      same('service charge', t.serviceCharge, e['serviceChargeAmt']);
      same('VAT', t.vat, e['vatAmount']);
      same('CGST', t.cgst, e['cgstAmount']);
      same('SGST', t.sgst, e['sgstAmount']);
      same('tax total', t.tax, e['taxAmount']);
      same('grand total exact', t.grandExact, e['grandTotalExact']);
      same('grand total rounded', t.grandRounded, e['grandTotalRounded']);
      same('round off', t.roundOff, e['roundOff']);
      // The bill must always add up on its own terms.
      expect(t.postDiscSubtotal + t.serviceCharge + t.tax + t.roundOff, closeTo(t.grandRounded, 0.0101));
      checked++;
    }
    expect(checked, 600);
  });

  test('hand-checked bills', () {
    // ₹910 dining, GST 5 %, no service charge: 45.50 tax → 955.50 → rounds to 956 (+0.50)
    var t = computeBill(const [BillLine(910)], discount: 0, cfg: const BillConfig(gstRegistered: true, serviceChargeEnabled: false));
    expect(t.gst, 45.5);
    expect(t.cgst, 22.75);
    expect(t.sgst, 22.75);
    expect(t.grandExact, 955.5);
    expect(t.grandRounded, 956);
    expect(t.roundOff, 0.5);

    // 10 % overall off ₹910 = ₹91 → ₹819, GST 40.95 → 859.95 → 860 (+0.05)
    t = computeBill(const [BillLine(910)],
        discount: overallDiscountAmount(910, 'percent', 10),
        cfg: const BillConfig(gstRegistered: true, serviceChargeEnabled: false));
    expect(t.discount, 91);
    expect(t.gst, 40.95);
    expect(t.grandRounded, 860);
    expect(t.roundOff, 0.05);

    // Service charge 10 % on ₹1000, then 5 % GST on (1000 + 100) = 55 → 1155
    t = computeBill(const [BillLine(1000)],
        discount: 0, cfg: const BillConfig(gstRegistered: true, serviceChargePercent: 10));
    expect(t.serviceCharge, 100);
    expect(t.gst, 55);
    expect(t.grandRounded, 1155);

    // Bar bill, VAT-only tenant: 10 % VAT on the whole bill
    t = computeBill(const [BillLine(660, isBar: true)],
        discount: 0, cfg: const BillConfig(vatRegistered: true, serviceChargeEnabled: false));
    expect(t.vat, 66);
    expect(t.gst, 0);
    expect(t.grandRounded, 726);

    // GST + VAT tenant, mixed bill: bar share gets 10 % VAT, dining share 5 % GST
    t = computeBill(const [BillLine(600), BillLine(400, isBar: true)],
        discount: 0, cfg: const BillConfig(gstRegistered: true, vatRegistered: true, serviceChargeEnabled: false));
    expect(t.vat, 40);
    expect(t.gst, 30);
    expect(t.grandRounded, 1070);

    // Discount can never exceed the bill; nothing registered = no tax rows at all
    t = computeBill(const [BillLine(100)], discount: overallDiscountAmount(100, 'flat', 99999), cfg: const BillConfig(serviceChargeEnabled: false));
    expect(t.discount, 100);
    expect(t.grandRounded, 0);
    expect(t.tax, 0);
  });
}
