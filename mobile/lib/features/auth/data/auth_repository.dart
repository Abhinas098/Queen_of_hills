import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/storage/session_store.dart';
import 'app_user.dart';

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(ref.watch(apiClientProvider), ref.watch(sessionStoreProvider));
});

class AuthRepository {
  final ApiClient _api;
  final SessionStore _session;
  AuthRepository(this._api, this._session);

  /// POST /api/v1/auth/login — {contactValue, password, isMobile:true}
  /// Server returns {token, data: user}.
  Future<AppUser> login(
      {required String contact, required String password}) async {
    final raw = await _api.dio.post('/api/v1/auth/login', data: {
      'contactValue': contact.trim(),
      'password': password,
      'isMobile': true,
    });
    final body = raw.data;
    final token = (body is Map ? body['token'] : null)?.toString() ?? '';
    final data = body is Map ? body['data'] : null;
    if (token.isEmpty || data is! Map) {
      throw Exception('Invalid sign-in response. Please try again.');
    }
    final loginUser = AppUser.fromJson(Map<String, dynamic>.from(data));
    await _session.purgeLegacyTenant();
    await _session.saveSession(token: token, userJson: loginUser.encode());

    // The login payload is deliberately slim: no `accessControl` (permissions) and a 23-key
    // printConfig WITHOUT the tenant switches (GST/VAT/service charge/rate options…). Only /auth/me
    // returns them (55 keys) — the web does the same follow-up call. Skipping it left every
    // non-super-admin with no permissions and every tenant with no tax flags until the next app
    // restart. If the profile cannot be loaded, fail the sign-in rather than run half-authorised.
    try {
      final full = await me();
      await _session.saveSession(token: token, userJson: full.encode());
      return full;
    } catch (e) {
      await _session.clear();
      throw const ApiException(
          'Signed in, but your profile could not be loaded. Please try again.');
    }
  }

  /// GET /api/v1/auth/me — restores profile + permissions + printConfig.
  Future<AppUser> me() async {
    return _api.get('/api/v1/auth/me?_t=${DateTime.now().millisecondsSinceEpoch}',
        decode: (json) {
      final m = json is Map ? Map<String, dynamic>.from(json) : <String, dynamic>{};
      return AppUser.fromJson(m);
    });
  }

  Future<void> logout() async {
    try {
      await _api.dio.post('/api/v1/auth/logout');
    } catch (_) {
      // Best effort — local session is cleared regardless.
    }
    await _session.clear();
  }
}
