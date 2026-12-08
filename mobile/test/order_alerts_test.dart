import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:serveops_restaurant/core/alerts/alert_device.dart';
import 'package:serveops_restaurant/core/alerts/alert_settings.dart';
import 'package:serveops_restaurant/core/alerts/order_alerts.dart';
import 'package:serveops_restaurant/features/qr_orders/data/qr_order_models.dart';
import 'package:serveops_restaurant/features/qr_orders/qr_orders_state.dart';

class _Phone extends AlertDevice {
  final log = <String>[];

  @override
  Future<void> vibrate(VibrationStrength strength, {bool short = false}) async => log.add('vibrate ${strength.name}');
  @override
  Future<void> stopVibrating() async => log.add('stop');
  @override
  Future<void> show({required String tag, required String title, required String body, required String route, bool sound = true}) async =>
      log.add('show $tag${sound ? '' : ' silent'}');
  @override
  Future<void> cancel(String tag) async => log.add('cancel $tag');
}

AlertEntry _entry(String tag, {bool info = false}) => AlertEntry(tag: tag, title: tag, body: '', route: '/qr-orders', info: info);

void main() {
  late _Phone phone;
  late AlertSettings settings;
  OrderAlerts alerts() => OrderAlerts(device: phone, settings: () => settings, repeatEvery: const Duration(milliseconds: 20));

  setUp(() {
    phone = _Phone();
    settings = const AlertSettings();
  });

  test('on screen the card rings, so nothing is posted; in the background a new order is', () {
    final a = alerts()..update('qr', [_entry('qr-1')]);
    expect(phone.log, isEmpty);
    a
      ..setHidden(true)
      ..update('qr', [_entry('qr-1'), _entry('qr-2')]);
    expect(phone.log, ['show qr-2', 'vibrate strong']);
    a.dispose();
  });

  test('keeps vibrating until answered, then withdraws the notification', () async {
    final a = alerts()
      ..setHidden(true)
      ..update('qr', [_entry('qr-1')]);
    await Future<void>.delayed(const Duration(milliseconds: 70));
    expect(phone.log.where((l) => l == 'vibrate strong').length, greaterThan(1));

    a.update('qr', []);
    phone.log.clear();
    await Future<void>.delayed(const Duration(milliseconds: 60));
    expect(phone.log, isEmpty);
    a.dispose();
  });

  test('answering takes the notification away', () {
    final a = alerts()
      ..setHidden(true)
      ..update('qr', [_entry('qr-1')])
      ..update('qr', []);
    expect(phone.log.last, 'cancel qr-1');
    a.dispose();
  });

  test('news of an auto accepted order is told once, never repeated or withdrawn', () async {
    final a = alerts()
      ..setHidden(true)
      ..update('qr', [_entry('qr-9', info: true)]);
    await Future<void>.delayed(const Duration(milliseconds: 60));
    a.update('qr', []);
    expect(phone.log, ['show qr-9', 'vibrate strong']);
    a.dispose();
  });

  test('muted, repeat off and vibration off all stop the repeating', () async {
    for (final muted in [true, false]) {
      phone.log.clear();
      settings = muted ? const AlertSettings() : const AlertSettings(repeat: false);
      final a = alerts()
        ..setHidden(true)
        ..update('qr', [_entry('qr-1')], muted: muted);
      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(phone.log.where((l) => l.startsWith('vibrate')).length, 1, reason: 'only the arrival');
      a.dispose();
    }
  });

  test('sound off posts a silent notification', () {
    settings = const AlertSettings(sound: false);
    final a = alerts()
      ..setHidden(true)
      ..update('qr', [_entry('qr-1')]);
    expect(phone.log.first, 'show qr-1 silent');
    a.dispose();
  });

  test('table orders and calls share the tag the push uses', () {
    final entries = qrEntries(const QrAlertState(
      orders: [QrOrderRequest(id: 'a1', requestNo: 'Q-3', tableName: '5', items: [QrOrderLine(name: 'Momo', quantity: 2)])],
      calls: [QrCall(id: 'c1', type: 'waiter', tableName: '7')],
    ));
    expect(entries.map((e) => e.tag), ['qr-a1', 'qr-c1']);
    expect(entries.first.title, 'Table 5: new order Q-3');
    expect(entries.first.body, '2 x Momo');
    expect(entries.last.title, 'Table 7: Calling a waiter');
  });

  test('settings are kept on the phone and choose the push channel', () async {
    SharedPreferences.setMockInitialValues({});
    await AlertSettings.load();
    expect(AlertSettings.current.vibration, VibrationStrength.strong);
    expect(AlertSettings.current.background, isTrue);
    expect(AlertSettings.current.pushChannel, 'orders_urgent');

    await AlertSettings.save(const AlertSettings(vibration: VibrationStrength.off, background: false));
    AlertSettings.current = const AlertSettings();
    await AlertSettings.load();
    expect(AlertSettings.current.pushChannel, 'orders_no_vibrate');
    expect(AlertSettings.current.background, isFalse);
  });
}
