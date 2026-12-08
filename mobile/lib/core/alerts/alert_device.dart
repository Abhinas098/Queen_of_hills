import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'alert_settings.dart';

/// The phone itself: strong vibration, status-bar notifications and the "watching for orders"
/// service that keeps the app running in the background (Android: OrderAlerts.kt). Everything is
/// best effort and does nothing on other platforms.
class AlertDevice {
  static AlertDevice instance = AlertDevice();

  static const _channel = MethodChannel('serveops/order_alerts');

  bool get supported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  Future<T?> _call<T>(String method, [Map<String, Object?>? args]) async {
    if (!supported) return null;
    try {
      return await _channel.invokeMethod<T>(method, args);
    } catch (e) {
      if (kDebugMode) debugPrint('[alerts] $method failed: $e');
      return null;
    }
  }

  Future<void> startWatching() => _call('startWatching');

  Future<void> stopWatching() => _call('stopWatching');

  /// [strength] is `normal` or `strong`; [short] is the single pulse used while the order card is on screen.
  Future<void> vibrate(VibrationStrength strength, {bool short = false}) async {
    if (strength == VibrationStrength.off) return;
    await _call('vibrate', {'strength': strength.name, 'short': short});
  }

  Future<void> stopVibrating() => _call('stopVibrating');

  /// A notification with this [tag]; the same tag again replaces it (a push for the same order uses
  /// the same tag, so the two never stack).
  Future<void> show({required String tag, required String title, required String body, required String route, bool sound = true}) =>
      _call('show', {'tag': tag, 'title': title, 'body': body, 'route': route, 'sound': sound});

  Future<void> cancel(String tag) => _call('cancel', {'tag': tag});

  Future<void> cancelAll() => _call('cancelAll');

  Future<bool> notificationsAllowed() async => await _call<bool>('notificationsAllowed') ?? true;

  /// Asks for the Android 13+ notification permission (nothing happens when it was already answered).
  Future<void> requestNotifications() => _call('requestNotifications');

  Future<void> openNotificationSettings() => _call('openNotificationSettings');

  /// Where a tapped notification wants to go, while the app runs and when it was opened by the tap.
  Future<void> listenForTaps(void Function(String route) onTap) async {
    if (!supported) return;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'tapped' && call.arguments is String) onTap(call.arguments as String);
    });
    final first = await _call<String>('takeTappedRoute');
    if (first != null && first.isNotEmpty) onTap(first);
  }
}
