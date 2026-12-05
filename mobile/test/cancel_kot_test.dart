import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/reports/data/cancel_kot.dart';

List<Map<String, dynamic>> rows(String name) =>
    (jsonDecode(File('test/fixtures/$name.json').readAsStringSync()) as List)
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

void main() {
  // Fixtures are REAL kot-register responses (an item cancelled on a running order + whole-order
  // cancellations), so the "Item cancelled — Name ×Qty — Reason" text is the server's own.
  final active = rows('kot_register_active');
  final cancelled = rows('kot_register_cancelled');
  final out = cancelKotEntries(active, cancelled);

  test('a partial item cancellation on an active order becomes an Item Cancel row', () {
    final items = out.where((e) => e['cancelType'] == 'Item Cancel').toList();
    expect(items, isNotEmpty);
    final r = items.first;
    expect(r['particulars'], 'Fresh Lime Soda ×4');
    expect(r['remark'], 'Guest changed mind');
    expect(r['status'], 'Item Cancelled');
    expect((r['editLog'] as List).length, 1); // only the cancel entry, not "KOT created"
  });

  test('every whole-order cancellation becomes a Full KOT row dated at the cancellation instant', () {
    final full = out.where((e) => e['cancelType'] == 'Full KOT').toList();
    expect(full.length, cancelled.length);
    for (final r in full) {
      final src = cancelled.firstWhere((c) => c['orderId'] == r['orderId']);
      expect(r['status'], 'Cancelled');
      expect(r['date'], src['departureTime'] ?? src['date']);
    }
  });

  test('result is newest first', () {
    final dates = out.map((e) => DateTime.parse(e['date'].toString())).toList();
    for (var i = 1; i < dates.length; i++) {
      expect(dates[i - 1].isBefore(dates[i]), isFalse);
    }
  });

  test('an order present in both calls is listed once', () {
    final dup = cancelKotEntries([...cancelled], [...cancelled]);
    expect(dup.length, cancelled.length);
  });

  test('orders with no cancellations are excluded', () {
    final plain = {'orderId': 'x', 'status': 'cooking', 'editLog': [{'summary': 'KOT created'}]};
    expect(cancelKotEntries([plain], const []), isEmpty);
  });

  test('an unparseable item-cancel summary still yields a row instead of throwing', () {
    final odd = {
      'orderId': 'y', 'status': 'cooking', 'date': '2026-10-01T10:00:00Z',
      'editLog': [{'at': '2026-10-01T10:05:00Z', 'summary': 'Item cancelled by someone'}]
    };
    final r = cancelKotEntries([odd], const []).single;
    expect(r['particulars'], 'Cancelled Item ×1');
  });
}
