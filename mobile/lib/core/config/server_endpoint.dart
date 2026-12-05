import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app_config.dart';

/// Which ServeOps server this phone talks to.
///
/// Order of precedence:
///  1. a saved override — set from the hidden Server Settings screen (7 taps on the login logo +
///     support PIN) or pushed by the current server's release manifest (`serverUrl`), see
///     `core/update/app_update.dart`;
///  2. the build default (`AppConfig.baseUrl`: `--dart-define=API_URL`, else the prod default).
///
/// This is DEVICE configuration, not session data, so it deliberately lives in a static and
/// survives the per-session provider reset (core/auth/session_reset.dart). It is loaded once in
/// `main()` before the first frame; every API request reads [current] at send time, so a change
/// applies to the very next request without restarting the app.
class ServerEndpoint {
  ServerEndpoint._();

  static const _kOverride = 'serveops.serverUrl';

  static String _default = AppConfig.fromEnv.baseUrl;
  static String? _override;

  /// The URL every request goes to (no trailing slash).
  static String get current => _strip(_override ?? _default);

  /// The URL this build ships with.
  static String get buildDefault => _strip(_default);

  static bool get isOverridden => _override != null && _strip(_override!) != buildDefault;

  static Future<void> load({AppConfig? config}) async {
    if (config != null) _default = config.baseUrl;
    try {
      final p = await SharedPreferences.getInstance();
      final saved = p.getString(_kOverride);
      _override = (saved != null && validate(saved) == null) ? _strip(saved) : null;
    } catch (_) {
      _override = null; // storage unavailable: fall back to the build default
    }
  }

  /// Saves [url] as the server (null / the build default clears the override).
  static Future<void> set(String? url) async {
    final p = await SharedPreferences.getInstance();
    final clean = url == null ? null : _strip(url.trim());
    if (clean == null || clean.isEmpty || clean == buildDefault) {
      _override = null;
      await p.remove(_kOverride);
      return;
    }
    final err = validate(clean);
    if (err != null) throw ArgumentError(err);
    _override = clean;
    await p.setString(_kOverride, clean);
  }

  /// null when [url] is usable, otherwise a message for the user. Production builds only accept
  /// https (logins and bills must never travel in clear text); dev builds also accept http for a
  /// LAN server.
  static String? validate(String url, {AppFlavor? flavor}) {
    final f = flavor ?? AppConfig.fromEnv.flavor;
    final u = Uri.tryParse(url.trim());
    if (u == null || !u.hasScheme || u.host.isEmpty) return 'Enter a full address, e.g. https://example.com';
    final scheme = u.scheme.toLowerCase();
    if (scheme != 'https' && scheme != 'http') return 'The address must start with https://';
    if (f == AppFlavor.prod && scheme != 'https') return 'Only https:// servers are allowed in this build';
    if (u.hasQuery || u.hasFragment) return 'Remove anything after the domain (no ? or #)';
    return null;
  }

  /// Checks that [url] is a ServeOps server (`GET /ping` answers `success: true`).
  static Future<bool> probe(String url, {Duration timeout = const Duration(seconds: 8)}) async {
    final dio = Dio(BaseOptions(connectTimeout: timeout, receiveTimeout: timeout));
    try {
      final res = await dio.get('${_strip(url)}/ping');
      final body = res.data;
      return res.statusCode == 200 && body is Map && body['success'] == true;
    } catch (_) {
      return false;
    } finally {
      dio.close(force: true);
    }
  }

  static String _strip(String u) => u.trim().replaceAll(RegExp(r'/+$'), '');
}
