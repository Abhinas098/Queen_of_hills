import 'dart:async';
import 'dart:io' show Platform;

import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../network/api_client.dart';
import 'firebase_config.dart';

/// Push notifications (Firebase): a new online order or a kitchen / stock / reservation alert reaches the
/// phone with the app CLOSED, as a normal Android notification (Firebase / Android draw it, so this app does
/// not need to be running). While the app is open the existing in-app alert and bell are used instead.
///
/// Everything here is best effort: with no Firebase settings in the build (see [FirebaseConfig]), no network,
/// or notifications switched off in Android, push quietly stays off and nothing else in the app is affected.
class PushService {
  PushService._();
  static final PushService instance = PushService._();

  bool _started = false;
  String? _token;
  ApiClient? _api;
  void Function(String route)? _open;

  @visibleForTesting
  String? get token => _token;

  /// Call once a person is signed in (and again on every start with a saved session). Asks for the
  /// notification permission, gets this phone's token and tells the server who is using it.
  Future<void> start({required ApiClient api, required void Function(String route) openRoute}) async {
    _api = api;
    _open = openRoute;
    if (!FirebaseConfig.isSet || kIsWeb || !(Platform.isAndroid || Platform.isIOS)) return;
    try {
      if (!_started) {
        await Firebase.initializeApp(options: FirebaseConfig.options);
        FirebaseMessaging.onMessageOpenedApp.listen(_tapped);
        FirebaseMessaging.instance.onTokenRefresh.listen((t) {
          _token = t;
          unawaited(_register());
        });
        _started = true;
      }
      await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
      _token = await FirebaseMessaging.instance.getToken();
      await _register();
      // The app was opened by tapping a notification while it was closed.
      final first = await FirebaseMessaging.instance.getInitialMessage();
      if (first != null) _tapped(first);
    } catch (e) {
      if (kDebugMode) debugPrint('[push] not started: $e');
    }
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
      });
    } on DioException catch (e) {
      if (kDebugMode) debugPrint('[push] register failed: ${e.message}');
    }
  }

  /// Sign-out: this phone stops receiving the signed-out person's alerts. Must run BEFORE the session is
  /// cleared (the server needs the person's login to remove the token).
  Future<void> stop({bool serverCall = true}) async {
    final token = _token;
    final api = _api;
    _token = null;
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
