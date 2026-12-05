import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Sensitive credentials -> encrypted storage.
/// Non-sensitive prefs (remember-me) -> SharedPreferences.
///
/// Tenant context is NEVER stored client-side: the server derives it from the JWT
/// (middlewares/tenantResolver.js), and an `X-Tenant-ID` header would OVERRIDE the JWT,
/// so a stale stored value could route a different user's requests to the wrong tenant DB.
/// Nothing secret ever lands in plain storage or logs.
class SessionStore {
  static const _kToken = 'serveops.token';
  /// Legacy key from earlier builds — only ever deleted, never read or written.
  static const _kLegacyTenant = 'serveops.tenant';
  static const _kUserJson = 'serveops.user';
  static const _kContact = 'serveops.contact';
  static const _kRemember = 'serveops.remember';

  final FlutterSecureStorage _secure = const FlutterSecureStorage();

  Future<String?> get token => _secure.read(key: _kToken);
  Future<String?> get userJson => _secure.read(key: _kUserJson);

  Future<void> saveSession(
      {required String token, String? userJson}) async {
    await _secure.write(key: _kToken, value: token);
    if (userJson != null) await _secure.write(key: _kUserJson, value: userJson);
  }

  Future<void> clear() async {
    await _secure.delete(key: _kToken);
    await _secure.delete(key: _kUserJson);
    await purgeLegacyTenant();
    // Remembered contact (plain prefs) is kept for next sign-in convenience.
  }

  /// Removes the tenant override written by pre-fix builds so it cannot misroute requests.
  Future<void> purgeLegacyTenant() => _secure.delete(key: _kLegacyTenant);

  Future<void> fullReset() async => _secure.deleteAll();

  Future<String?> rememberedContact() async {
    final p = await SharedPreferences.getInstance();
    if (p.getBool(_kRemember) != true) return null;
    return p.getString(_kContact);
  }

  Future<void> setRememberedContact(String? contact) async {
    final p = await SharedPreferences.getInstance();
    if (contact == null || contact.isEmpty) {
      await p.setBool(_kRemember, false);
      await p.remove(_kContact);
    } else {
      await p.setBool(_kRemember, true);
      await p.setString(_kContact, contact);
    }
  }
}
