import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/utils/format.dart';

void main() {
  group('currency', () {
    test('inr formats with symbol + 2 decimals', () {
      expect(inr(1234.5), contains('₹'));
      expect(inr(1234.5), contains('1,234.50'));
    });
    test('inr0 drops decimals', () {
      expect(inr0(1500), contains('₹'));
      expect(inr0(1500), isNot(contains('.')));
    });
    test('null-safe', () {
      expect(inr(null), contains('0.00'));
      expect(numQty(null), '0');
    });
  });

  group('numQty', () {
    test('whole numbers without decimals', () {
      expect(numQty(2), '2');
      expect(numQty(2.0), '2');
    });
    test('fractional with 2 decimals', () {
      expect(numQty(1.5), '1.50');
    });
  });

  group('dates', () {
    test('dayStr zero-pads', () {
      expect(dayStr(DateTime(2026, 3, 5)), '2026-03-05');
    });
    test('elapsedSince minutes', () {
      final five = DateTime.now().subtract(const Duration(minutes: 5));
      expect(elapsedSince(five.toIso8601String()), '5m');
    });
    test('timeAgo hours', () {
      final two = DateTime.now().subtract(const Duration(hours: 2));
      expect(timeAgo(two.toIso8601String()), '2h ago');
    });
    test('invalid input is safe', () {
      expect(timeAgo(null), '');
      expect(timeAgo('not-a-date'), '');
      expect(elapsedSince(null), '');
    });
  });

  group('coercion', () {
    test('toDouble handles strings + null', () {
      expect(toDouble('12.5'), 12.5);
      expect(toDouble(null), 0);
      expect(toDouble('abc', 7), 7);
    });
    test('toInt handles strings + null', () {
      expect(toInt('4'), 4);
      expect(toInt(null), 0);
      expect(toInt(3.9), 3);
    });
  });
}
