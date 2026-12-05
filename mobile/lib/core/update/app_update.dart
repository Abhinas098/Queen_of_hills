import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../config/server_endpoint.dart';

/// In-app updates for builds installed directly (APK) until the app is on the stores.
///
/// The app asks its server `GET /api/v1/mobile-app/release?platform=…&build=…`
/// (server/controller/mobileReleaseController.js), which answers from `mobile-updates/release.json`.
/// A newer build is offered (or required, below `minBuild`). On Android it is downloaded inside the
/// app (update_installer.dart) and handed to the system installer. Nothing is installed silently.
///
/// The same manifest may carry `serverUrl`: every phone then moves to that server after checking
/// it answers as a ServeOps server — the way to change servers later without asking each
/// restaurant to type a new address.
///
/// Store builds (`--dart-define=DISTRIBUTION=store`) never self-update: Google Play / the App Store
/// deliver updates and do not allow an app to install other APKs.
class AppUpdate {
  AppUpdate._();

  static const distribution = String.fromEnvironment('DISTRIBUTION', defaultValue: 'direct');
  static bool get selfUpdateEnabled => distribution != 'store' && !kIsWeb;

  /// An offer found by "Check for updates"; the UpdateWatcher shows it.
  static final ValueNotifier<UpdateCheck?> requested = ValueNotifier(null);

  static PackageInfo? _info;
  static Future<PackageInfo> info() async => _info ??= await PackageInfo.fromPlatform();

  static String get platform => defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  /// Asks the server. Never throws: a failed check is just "no update" ([UpdateCheck.failed]).
  static Future<UpdateCheck> check({Dio? client}) async {
    final PackageInfo pkg;
    try {
      pkg = await info();
    } catch (_) {
      return const UpdateCheck.failed('Could not read this app’s version.');
    }
    final build = int.tryParse(pkg.buildNumber) ?? 0;
    final dio = client ??
        Dio(BaseOptions(
            connectTimeout: const Duration(seconds: 10),
            receiveTimeout: const Duration(seconds: 15)));
    try {
      final res = await dio.get('${ServerEndpoint.current}/api/v1/mobile-app/release',
          queryParameters: {'platform': platform, 'build': build});
      final body = res.data;
      final data = body is Map ? body['data'] : null;
      if (data is! Map) return UpdateCheck.failed('Unexpected answer from the server.', build: build, version: pkg.version);
      final result = UpdateCheck.fromJson(Map<String, dynamic>.from(data), build: build, version: pkg.version);
      await _maybeMoveServer(result.serverUrl);
      return result;
    } catch (_) {
      return UpdateCheck.failed('Could not reach the server to check for updates.',
          build: build, version: pkg.version);
    } finally {
      if (client == null) dio.close(force: true);
    }
  }

  /// Server move pushed by the manifest: only to a different https server that answers /ping.
  static Future<void> _maybeMoveServer(String? url) async {
    if (url == null || url.isEmpty) return;
    final target = url.replaceAll(RegExp(r'/+$'), '');
    if (target == ServerEndpoint.current) return;
    if (!target.toLowerCase().startsWith('https://')) return;
    if (ServerEndpoint.validate(target) != null) return;
    if (!await ServerEndpoint.probe(target)) return;
    await ServerEndpoint.set(target);
  }

  // A required (critical) update is remembered on the phone, so the block also shows after a
  // restart without internet or while the server is down — it can only be lifted by installing the
  // new build, or by the server withdrawing the requirement (a later successful check).
  static const _kRequired = 'serveops.update.required';

  static Future<void> rememberRequired(UpdateCheck c) async {
    final r = c.release;
    if (r == null) return;
    final p = await SharedPreferences.getInstance();
    await p.setString(_kRequired, jsonEncode({
      'version': r.version,
      'build': r.build,
      'minBuild': r.minBuild,
      'url': r.url,
      'sha256': r.sha256,
      'notes': r.notes,
    }));
  }

  static Future<void> clearRequired() async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_kRequired);
  }

  /// The remembered critical update, if this installed build is still below its minBuild.
  static Future<UpdateCheck?> rememberedRequired() async {
    try {
      final p = await SharedPreferences.getInstance();
      final raw = p.getString(_kRequired);
      if (raw == null) return null;
      final pkg = await info();
      final c = UpdateCheck(
        release: AppRelease.fromJson(jsonDecode(raw)),
        currentBuild: int.tryParse(pkg.buildNumber) ?? 0,
        currentVersion: pkg.version,
      );
      if (c.mandatory) return c;
      await p.remove(_kRequired); // already installed: forget it
      return null;
    } catch (_) {
      return null;
    }
  }

}

class AppRelease {
  final String version;
  final int build;
  final int minBuild;
  final String url;
  final List<String> notes;

  /// Fingerprint of the published APK; the download is checked against it. '' = not published.
  final String sha256;

  const AppRelease({
    required this.version,
    required this.build,
    required this.minBuild,
    required this.url,
    this.notes = const [],
    this.sha256 = '',
  });

  static AppRelease? fromJson(Object? json) {
    if (json is! Map) return null;
    final build = int.tryParse('${json['build']}') ?? 0;
    final url = '${json['url'] ?? ''}'.trim();
    if (build <= 0 || url.isEmpty) return null;
    final uri = Uri.tryParse(url);
    if (uri == null || !(uri.scheme == 'https' || uri.scheme == 'http')) return null;
    final sha = '${json['sha256'] ?? ''}'.trim().toLowerCase();
    return AppRelease(
      sha256: RegExp(r'^[a-f0-9]{64}$').hasMatch(sha) ? sha : '',
      version: '${json['version'] ?? build}',
      build: build,
      minBuild: int.tryParse('${json['minBuild']}') ?? 0,
      url: url,
      notes: json['notes'] is List ? [for (final n in json['notes'] as List) '$n'] : const [],
    );
  }
}

class UpdateCheck {
  final AppRelease? release;
  final int currentBuild;
  final String currentVersion;
  final String? serverUrl;
  final String? error;

  const UpdateCheck({
    this.release,
    required this.currentBuild,
    required this.currentVersion,
    this.serverUrl,
    this.error,
  });

  const UpdateCheck.failed(String this.error, {int build = 0, String version = ''})
      : release = null,
        currentBuild = build,
        currentVersion = version,
        serverUrl = null;

  /// Decided on the phone from the release itself (the server's flags are advisory).
  bool get updateAvailable => release != null && release!.build > currentBuild;
  bool get mandatory => updateAvailable && currentBuild < release!.minBuild;

  factory UpdateCheck.fromJson(Map<String, dynamic> json, {required int build, required String version}) =>
      UpdateCheck(
        release: AppRelease.fromJson(json['release']),
        currentBuild: build,
        currentVersion: version,
        serverUrl: json['serverUrl'] is String ? json['serverUrl'] as String : null,
      );
}
