import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/billing/bill_calc.dart';

void main() {
  const food = BillLine(1000);
  const bar = BillLine(500, isBar: true);

  group('non-registered tenant: tax is absent, not zeroed', () {
    test('no GST / VAT rows or amounts', () {
      final t = computeBill([food], discount: 0, cfg: const BillConfig());
      expect(t.tax, 0);
      expect(t.cgst, 0);
      expect(t.vat, 0);
      expect(t.grandRounded, 1000);
    });
  });

  group('GST-registered (5% on non-bar, split CGST/SGST)', () {
    const cfg = BillConfig(gstRegistered: true);
    test('5% on a food bill', () {
      final t = computeBill([food], discount: 0, cfg: cfg);
      expect(t.gst, 50);
      expect(t.cgst, 25);
      expect(t.sgst, 25);
      expect(t.grandRounded, 1050);
    });

    test('bar items are excluded from GST', () {
      final t = computeBill([food, bar], discount: 0, cfg: cfg);
      // taxBase 1500, bar fraction 1/3 -> GST on 1000 only
      expect(t.gst, 50);
      expect(t.vat, 0);
    });

    test('discount reduces the tax base (post-discount subtotal)', () {
      final t = computeBill([food], discount: 100, cfg: cfg);
      expect(t.postDiscSubtotal, 900);
      expect(t.gst, 45);
      expect(t.grandRounded, 945);
    });
  });

  group('VAT', () {
    test('VAT-only tenant: 10% on the whole base', () {
      final t = computeBill([food, bar],
          discount: 0, cfg: const BillConfig(vatRegistered: true));
      expect(t.vat, 150);
      expect(t.gst, 0);
    });

    test('GST + VAT: VAT only on the bar portion', () {
      final t = computeBill([food, bar],
          discount: 0,
          cfg: const BillConfig(gstRegistered: true, vatRegistered: true));
      expect(t.vat, 50); // 1500 * (1/3) * 10%
      expect(t.gst, 50); // 1500 * (2/3) * 5%
    });
  });

  group('service charge', () {
    test('applies on the post-discount subtotal and feeds the tax base', () {
      final t = computeBill([food],
          discount: 100,
          cfg: const BillConfig(gstRegistered: true, serviceChargePercent: 10));
      expect(t.serviceCharge, 90); // 10% of 900
      expect(t.gst, 49.5); // 5% of (900 + 90)
      expect(t.grandExact, 1039.5);
      expect(t.grandRounded, 1040);
      expect(t.roundOff, 0.5);
    });

    test('explicitly disabled tenant never charges it', () {
      final t = computeBill([food],
          discount: 0,
          cfg: const BillConfig(
              serviceChargeEnabled: false, serviceChargePercent: 10));
      expect(t.serviceCharge, 0);
    });

    test('flag defaults to ON only when absent from printConfig', () {
      expect(BillConfig.fromPrintConfig({}).serviceChargeEnabled, isTrue);
      expect(BillConfig.fromPrintConfig({'serviceChargeEnabled': false}).serviceChargeEnabled,
          isFalse);
    });
  });

  group('edge cases', () {
    test('empty bill', () {
      final t = computeBill(const [], discount: 50, cfg: const BillConfig(gstRegistered: true));
      expect(t.grandRounded, 0);
      expect(t.tax, 0);
    });

    test('discount can never exceed the subtotal', () {
      final t = computeBill([food], discount: 5000, cfg: const BillConfig());
      expect(t.discount, 1000);
      expect(t.grandRounded, 0);
    });

    test('bar category detection mirrors the web (substring, case-insensitive)', () {
      expect(isBarCategory('Bar-Snacks'), isTrue);
      expect(isBarCategory('main-course'), isFalse);
    });
  });
}
