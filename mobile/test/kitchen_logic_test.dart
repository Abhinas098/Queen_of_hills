import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/kitchen/kitchen_logic.dart';

KotItem item(String id, {String prep = '', bool done = false, bool cancelled = false}) =>
    KotItem(id: id, name: 'Dish $id', prepTimeLabel: prep, done: done, cancelled: cancelled);

KitchenTicket ticket(DateTime sent, List<KotItem> items, {String status = 'cooking'}) => KitchenTicket(
    id: 't1', ticketNo: 'IN2/0001', status: status, sentAt: sent.toUtc().toIso8601String(), items: items);

void main() {
  final now = DateTime(2026, 10, 3, 12, 0, 0);

  group('prepSeconds (web parsePrepSeconds)', () {
    test('minutes in several spellings', () {
      expect(prepSeconds('20m'), 1200);
      expect(prepSeconds('12 min'), 720);
      expect(prepSeconds('3 mins'), 180);
      expect(prepSeconds('15 M'), 900);
    });
    test('bare number = minutes; blank / junk = 20 minutes', () {
      expect(prepSeconds('10'), 600);
      expect(prepSeconds(''), 1200);
      expect(prepSeconds('soon'), 1200);
    });
  });

  group('formatElapsed (web formatElapsed)', () {
    test('seconds, minutes+seconds, hours+minutes', () {
      expect(formatElapsed(38), '38s');
      expect(formatElapsed(12 * 60 + 40), '12m 40s');
      expect(formatElapsed(3 * 3600 + 5 * 60 + 9), '3h 5m');
    });
  });

  group('prepared items and auto-Ready', () {
    test('an item is prepared once its prep time has elapsed', () {
      final t = ticket(now.subtract(const Duration(minutes: 4)), [item('a', prep: '3 mins'), item('b', prep: '10 mins')]);
      expect(itemPrepared(t, t.items[0], now, {}), isTrue);
      expect(itemPrepared(t, t.items[1], now, {}), isFalse);
      expect(allItemsPrepared(t, now, {}), isFalse);
    });

    test('marking the last item done (manual or server) makes the ticket fully prepared', () {
      final t = ticket(now.subtract(const Duration(minutes: 1)), [item('a', prep: '10 mins'), item('b', prep: '10 mins')]);
      expect(allItemsPrepared(t, now, {itemKey(t, t.items[0])}), isFalse);
      expect(allItemsPrepared(t, now, {itemKey(t, t.items[0]), itemKey(t, t.items[1])}), isTrue);
      final viaServer = ticket(now.subtract(const Duration(minutes: 1)),
          [item('a', prep: '10 mins', done: true), item('b', prep: '10 mins', done: true)]);
      expect(allItemsPrepared(viaServer, now, {}), isTrue);
    });

    test('cancelled items never block; a ticket with only cancelled items counts as prepared (web)', () {
      final t = ticket(now.subtract(const Duration(minutes: 1)),
          [item('a', prep: '10 mins', cancelled: true), item('b', prep: '10 mins', done: true)]);
      expect(allItemsPrepared(t, now, {}), isTrue);
    });

    test('blank prep time defaults to 20 minutes', () {
      final fresh = ticket(now.subtract(const Duration(minutes: 19)), [item('a')]);
      final old = ticket(now.subtract(const Duration(minutes: 21)), [item('a')]);
      expect(allItemsPrepared(fresh, now, {}), isFalse);
      expect(allItemsPrepared(old, now, {}), isTrue);
    });

    test('a ticket without items is never "all prepared"', () {
      expect(allItemsPrepared(ticket(now, const []), now, {}), isFalse);
    });

    test('elapsed time is never negative (clock skew)', () {
      expect(elapsedSeconds(now.add(const Duration(minutes: 5)).toUtc().toIso8601String(), now), 0);
      expect(elapsedSeconds('', now), 0);
    });
  });
}
