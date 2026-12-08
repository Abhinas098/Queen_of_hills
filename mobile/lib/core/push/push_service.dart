import 'dart:async';
import 'dart:io' show Platform;

import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show AppLifecycleListener;
import 'package:package_info_plus/package_info_plus.dart';

import '../alerts/alert_device.dart';
import '../alerts/alert_settings.dart';
import '../network/api_client.dart';
import 'firebase_config.dart';
import 'push_guard.dart';

/// Push notifications (Firebase): a new online order or a kitchen / stock / reservation alert reaches the
/// phone with the app CLOSED, as a normal Android notification (Firebase / Android draw it, so this app does
/// not need to be running). While the app is open, table and online orders ring through their own
/// in-app card; every other push is drawn here, because Android draws nothing for an app on screen.
///
/// Everything here is best effort: with no Firebase settings in the build (see [FirebaseConfig]), no network,
/// or notifications switched off in Android, push quietly stays off and nothing else in the app is affected.
class PushService {
  PushService._();
  static final PushService instance = PushService._();

  bool _started = false;
  // Between sign-out and the next sign-in: the token Firebase makes after deleteToken() must not be
  // registered, or the signed-out phone keeps getting the old person's alerts.
  bool _signedOut = false;
  bool _openedFromPush = false;
  AppLifecycleListener? _lifecycle;
  String? _token;
  ApiClient? _api;
  void Function(String route)? _open;
  void Function(String route)? _arrived;

  @visibleForTesting
  String? get token => _token;

  /// Call once a person is signed in (and again on every start with a saved session). Asks for the
  /// notification permission, gets this phone's token and tells the server who is using it.
  Future<void> start(
      {required ApiClient api, required void Function(String route) openRoute, void Function(String route)? onArrived}) async {
    _api = api;
    _open = openRoute;
    _arrived = onArrived;
    _signedOut = false;
    if (!FirebaseConfig.isSet || kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return;
    try {
      if (!_started) {
        await Firebase.initializeApp(options: FirebaseConfig.options);
        FirebaseMessaging.onMessageOpenedApp.listen(_tapped);
        // With the app on screen Android draws nothing: the matching list is read at once instead.
        FirebaseMessaging.onMessage.listen(_onForeground);
        FirebaseMessaging.instance.onTokenRefresh.listen((t) {
          if (_signedOut) return;
          _token = t;
          unawaited(_register());
        });
        // Back to the app: a token that could not be fetched or sent earlier is tried again.
        _lifecycle ??= AppLifecycleListener(onResume: () => unawaited(_refresh()));
        _started = true;
      }
      await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
      _token = await FirebaseMessaging.instance.getToken();
      await _register();
      // The app was opened by tapping a notification while it was closed.
      final first = await FirebaseMessaging.instance.getInitialMessage();
      if (first != null && !_openedFromPush) {
        _openedFromPush = true;
        _tapped(first);
      }
    } catch (e) {
      if (kDebugMode) debugPrint('[push] not started: $e');
    }
  }

  Future<void> _refresh() async {
    if (_signedOut) return;
    try {
      _token = await FirebaseMessaging.instance.getToken();
      await _register();
    } catch (e) {
      if (kDebugMode) debugPrint('[push] refresh failed: $e');
    }
  }

  Future<void> _onForeground(RemoteMessage message) async {
    final data = message.data;
    final route = data['route']?.toString() ?? '';
    _arrived?.call(route);
    final type = data['type']?.toString() ?? '';
    final shown = message.notification;
    if (_signedOut || shown == null || type == 'qr-order' || type == 'online-order') return;
    if (PushGuard.isStale(data['sentAt']?.toString())) return;
    final id = data['notificationId']?.toString() ?? '';
    if (!await PushGuard.firstTime(id)) return;
    // The same tag as the push itself, so the two can never stack.
    await AlertDevice.instance.show(
      tag: id.isEmpty ? (message.messageId ?? type) : id,
      title: shown.title ?? 'ServeOps',
      body: shown.body ?? '',
      route: route,
      sound: AlertSettings.current.sound,
    );
    await AlertDevice.instance.vibrate(AlertSettings.current.vibration, short: true);
  }

  Future<void> _register() async {
    final token = _token;
    final api = _api;
    if (token == null || token.isEmpty || api == null) return;
    String version = '';
    try {
      final info = await PackageInfo.fromPlatform();
      version = '${info.version}+${info.buildNumber}';
    } catch (_) {}
    try {
      await api.dio.post('/api/v1/notifications/devices', data: {
        'token': token,
        'platform': Platform.isIOS ? 'ios' : 'android',
        'appVersion': version,
        'alertChannel': AlertSettings.current.pushChannel,
      });
    } on DioException catch (e) {
      if (kDebugMode) debugPrint('[push] register failed: ${e.message}');
    }
  }

  /// The alert settings changed: tell the server which channel this phone now wants.
  Future<void> reregister() => _register();

  /// Sign-out: this phone stops receiving the signed-out person's alerts. Must run BEFORE the session is
  /// cleared (the server needs the person's login to remove the token).
  Future<void> stop({bool serverCall = true}) async {
    final token = _token;
    final api = _api;
    _token = null;
    _signedOut = true;
    if (!_started) return;
    try {
      if (serverCall && token != null && api != null) {
        await api.dio.post('/api/v1/notifications/devices/remove', data: {'token': token});
      }
      // A fresh token for the next person, so the old one can never be used again.
      await FirebaseMessaging.instance.deleteToken();
    } catch (e) {
      if (kDebugMode) debugPrint('[push] stop failed: $e');
    }
  }

  void _tapped(RemoteMessage message) {
    final route = message.data['route']?.toString() ?? '';
    // Only app screens we know about; never an address from outside.
    if (route.startsWith('/') && !route.contains('//') && !route.contains(':')) _open?.call(route);
  }
}
