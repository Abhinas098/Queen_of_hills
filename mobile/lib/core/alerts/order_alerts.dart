import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/auth_state.dart';
import '../../features/online_orders/online_orders_state.dart';
import '../../features/qr_orders/qr_orders_state.dart';
import '../auth/permissions.dart';
import '../push/push_service.dart';
import '../router/app_router.dart';
import 'alert_device.dart';
import 'alert_settings.dart';

/// One thing waiting for the person holding the phone.
class AlertEntry {
  /// Notification tag; the push for the same order carries the same one.
  final String tag;
  final String title;
  final String body;
  final String route;

  /// Only news (an order that went to the kitchen by itself): told once, never repeated or withdrawn.
  final bool info;
  const AlertEntry({required this.tag, required this.title, required this.body, required this.route, this.info = false});
}

/// What happens beyond the on-screen card: while another app is in front, a new order vibrates the
/// phone and shows a notification, again and again until it is answered if the settings say so.
class OrderAlerts {
  final AlertDevice device;
  final AlertSettings Function() settings;
  final Duration repeatEvery;
  OrderAlerts({required this.device, required this.settings, this.repeatEvery = const Duration(seconds: 15)});

  final Map<String, Map<String, AlertEntry>> _waiting = {};
  final Set<String> _muted = {};
  final Set<String> _told = {};
  Timer? _repeat;
  bool _hidden = false;

  bool get _needsAnswer =>
      _waiting.entries.any((source) => !_muted.contains(source.key) && source.value.values.any((e) => !e.info));

  /// Everything one source (`qr`, `online`) has waiting now.
  void update(String source, List<AlertEntry> entries, {bool muted = false}) {
    muted ? _muted.add(source) : _muted.remove(source);
    final before = _waiting[source] ?? const <String, AlertEntry>{};
    final after = {for (final e in entries) e.tag: e};
    _waiting[source] = after;

    for (final gone in before.values.where((e) => !after.containsKey(e.tag))) {
      if (!gone.info) device.cancel(gone.tag);
    }
    final fresh = [for (final e in entries) if (!before.containsKey(e.tag) && _told.add(e.tag)) e];
    if (_hidden && fresh.isNotEmpty) _announce(fresh);
    _syncRepeat();
  }

  void setHidden(bool hidden) {
    if (_hidden == hidden) return;
    _hidden = hidden;
    if (!hidden) device.stopVibrating();
    _syncRepeat();
  }

  void _announce(List<AlertEntry> entries) {
    final s = settings();
    for (final e in entries) {
      device.show(tag: e.tag, title: e.title, body: e.body, route: e.route, sound: s.sound);
    }
    device.vibrate(s.vibration);
  }

  void _syncRepeat() {
    final s = settings();
    final wanted = _hidden && s.repeat && s.vibration != VibrationStrength.off && _needsAnswer;
    if (!wanted) {
      _repeat?.cancel();
      _repeat = null;
      return;
    }
    _repeat ??= Timer.periodic(repeatEvery, (_) => device.vibrate(settings().vibration));
  }

  /// A setting changed: start or stop repeating accordingly.
  void settingsChanged() {
    _repeat?.cancel();
    _repeat = null;
    _syncRepeat();
  }

  void dispose() {
    _repeat?.cancel();
    _repeat = null;
  }
}

List<AlertEntry> qrEntries(QrAlertState s) => [
      for (final o in s.orders)
        AlertEntry(
          tag: 'qr-${o.id}',
          title: 'Table ${o.tableName}: new order ${o.requestNo}',
          body: o.items.map((i) => '${i.quantity} x ${i.name}').join(', '),
          route: '/qr-orders',
        ),
      for (final c in s.calls)
        AlertEntry(
          tag: 'qr-${c.id}',
          title: 'Table ${c.tableName}: ${c.title}',
          body: c.message.isNotEmpty ? c.message : 'Open the app to answer.',
          route: '/qr-orders',
        ),
      for (final o in s.autoAccepted)
        AlertEntry(
          tag: 'qr-${o.id}',
          title: 'Table ${o.tableName}: order ${o.requestNo} sent to kitchen',
          body: o.items.map((i) => '${i.quantity} x ${i.name}').join(', '),
          route: '/qr-orders',
          info: true,
        ),
    ];

List<AlertEntry> onlineEntries(OnlineAlertState s) => [
      for (final o in s.orders)
        AlertEntry(
          tag: 'online-order:${o.id}',
          title: 'New ${o.source} order',
          body: '${o.orderNo} · ${o.items.length} item${o.items.length == 1 ? '' : 's'}',
          route: '/online-orders',
        ),
    ];

/// Watched once from `app.dart`. The ringing is only for a login that may answer table or online
/// orders; a tapped notification opens its screen for everyone.
final orderAlertsProvider = Provider<void>((ref) {
  bool may(String path) => ref.watch(currentUserProvider.select((u) {
        final gate = gateForPath(path);
        return u != null && gate != null && u.allows(gate);
      }));
  final qr = may('/qr-orders');
  final online = may('/online-orders');
  final signedIn = ref.watch(currentUserProvider.select((u) => u != null));
  if (!signedIn) return;

  final device = AlertDevice.instance;
  device.listenForTaps((route) {
    if (route == '/qr-orders' && qr) {
      ref.read(qrAlertProvider.notifier).bringForward();
      ref.read(routerProvider).push(route);
    } else if (route == '/online-orders' && online) {
      ref.read(routerProvider).push(route);
    } else if (route == '/floor' || route == '/kitchen') {
      ref.read(routerProvider).go(route);
    } else if (route == '/inventory') {
      ref.read(routerProvider).push(route);
    }
  });
  if (!qr && !online) return;

  final alerts = OrderAlerts(device: device, settings: () => AlertSettings.current);
  void watch() => AlertSettings.current.background ? device.startWatching() : device.stopWatching();

  device.requestNotifications();
  watch();
  ref.listen<AlertSettings>(alertSettingsProvider, (before, now) {
    watch();
    alerts.settingsChanged();
    if (before?.pushChannel != now.pushChannel) PushService.instance.reregister();
  });

  final lifecycle = AppLifecycleListener(
    onHide: () => alerts.setHidden(true),
    onShow: () => alerts.setHidden(false),
    // The service ends when Android reclaims it, and its notice is lost when the notification
    // permission is only given afterwards: start it again whenever the app comes to the front.
    onResume: watch,
  );

  if (qr) {
    ref.listen<QrAlertState>(qrAlertProvider, (_, s) => alerts.update('qr', qrEntries(s), muted: s.muted),
        fireImmediately: true);
  }
  if (online) {
    ref.listen<OnlineAlertState>(onlineAlertProvider, (_, s) => alerts.update('online', onlineEntries(s), muted: s.muted),
        fireImmediately: true);
  }

  ref.onDispose(() {
    lifecycle.dispose();
    alerts.dispose();
    device.stopWatching();
    device.cancelAll();
  });
});
