import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/notifications/data/notification_models.dart';
import 'package:serveops_restaurant/features/notifications/presentation/notification_sheet.dart';

void main() {
  group('notification config contract', () {
    test('defaults are opted out and the lead time is 30 minutes', () {
      final prefs = NotificationPrefs.fromJson(const {});
      expect(prefs.itemReorderEnabled, isFalse);
      expect(prefs.kdsEnabled, isFalse);
      expect(prefs.tableReservationEnabled, isFalse);
      expect(prefs.newOnlineOrderEnabled, isFalse);
      expect(prefs.reservationLeadMinutes, 30);
    });

    test('alerts are cleared after 1 day by default; the setting stays within 0 to 30', () {
      expect(NotificationPrefs.fromJson(const {}).retentionDays, 1);
      expect(NotificationPrefs.fromJson(const {'retentionDays': 0}).retentionDays, 0);
      expect(NotificationPrefs.fromJson(const {'retentionDays': 99}).retentionDays, 30);
      expect(NotificationPrefs.fromJson(const {'retentionDays': -4}).retentionDays, 0);
      expect(const NotificationPrefs(retentionDays: 7).toJson()['retentionDays'], 7);
    });

    test('switches and lead time round-trip; out-of-range lead time is clamped', () {
      final prefs = NotificationPrefs.fromJson({
        'itemReorderEnabled': true,
        'kdsEnabled': true,
        'tableReservationEnabled': true,
        'newOnlineOrderEnabled': true,
        'reservationLeadMinutes': 9999,
      });
      expect(prefs.itemReorderEnabled, isTrue);
      expect(prefs.kdsEnabled, isTrue);
      expect(prefs.tableReservationEnabled, isTrue);
      expect(prefs.newOnlineOrderEnabled, isTrue);
      expect(prefs.reservationLeadMinutes, 1440);

      final again = NotificationPrefs.fromJson(prefs.toJson());
      expect(again.toJson(), prefs.toJson());
      expect(prefs.copyWith(kdsEnabled: false).kdsEnabled, isFalse);
      expect(prefs.kdsEnabled, isTrue);
    });

    test('a notification row carries type, body, read state and a safe timestamp', () {
      final n = AppNotification.fromJson({
        'id': 'n1',
        'type': 'table-reservation',
        'title': 'Table reservation coming up',
        'body': 'T1 • Guest at 19:30',
        'createdAt': '2026-12-01T19:00:00.000Z',
        'read': false,
      });
      expect(n.id, 'n1');
      expect(n.type, 'table-reservation');
      expect(n.body, 'T1 • Guest at 19:30');
      expect(n.read, isFalse);
      expect(n.createdAt.toUtc().toIso8601String(), '2026-12-01T19:00:00.000Z');
    });
  });

  test('the unread count never shows more than two digits', () {
    expect(unreadLabel(7), '7');
    expect(unreadLabel(99), '99');
    expect(unreadLabel(100), '99+');
  });

  group('notification settings route', () {
    test('requires communication-settings, without gating /settings', () {
      final gate = routeGates['/notification-settings']!;
      expect(gate.permits, [Permits.communicationSettings]);
      expect(gateForPath('/settings'), isNull);

      AppUser withPerm = AppUser(
        id: 'u1', name: 'Manager', role: 'manager',
        permissions: {Permits.communicationSettings}, modules: ['restaurant']);
      AppUser without = AppUser(
        id: 'u2', name: 'Waiter', role: 'waiter', modules: ['restaurant']);

      expect(withPerm.allows(gate), isTrue);
      expect(without.allows(gate), isFalse);
    });
  });
}
