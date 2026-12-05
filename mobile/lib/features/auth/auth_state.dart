import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/auth/session_reset.dart';
import '../../../core/network/api_client.dart';
import '../../../core/push/push_service.dart';
import 'data/app_user.dart';
import 'data/auth_repository.dart';

/// Authentication state: bootstraps from secure storage, restores /me.
final authStateProvider =
    StateNotifierProvider<AuthState, AsyncValue<AppUser?>>((ref) {
  return AuthState(ref);
});

final currentUserProvider = Provider<AppUser?>((ref) {
  return ref.watch(authStateProvider).valueOrNull;
});

/// Set when the server rejects the session (401) mid-use so the login
/// screen can explain why the user was signed out. Reset after display.
/// Sign-out recreates the whole ProviderScope, so the flag is carried across by [SessionReset].
final sessionExpiredNoticeProvider =
    StateProvider<bool>((_) => SessionReset.endedByExpiry);

class AuthState extends StateNotifier<AsyncValue<AppUser?>> {
  final Ref _ref;
  AuthState(this._ref) : super(const AsyncValue.loading()) {
    bootstrap();
  }

  Future<void> bootstrap() async {
    final session = _ref.read(sessionStoreProvider);
    await session.purgeLegacyTenant();
    final token = await session.token;
    if (token == null || token.isEmpty) {
      state = const AsyncValue.data(null);
      return;
    }
    state = const AsyncValue.loading();
    try {
      final cached = AppUser.decode(await session.userJson);
      if (cached != null) state = AsyncValue.data(cached);
      final fresh = await _ref.read(authRepositoryProvider).me();
      await session.saveSession(token: token, userJson: fresh.encode());
      state = AsyncValue.data(fresh);
    } catch (_) {
      // Offline with cached session: stay signed in with cached profile.
      final cached = AppUser.decode(await session.userJson);
      if (cached != null) {
        state = AsyncValue.data(cached);
      } else {
        await session.clear();
        state = const AsyncValue.data(null);
      }
    }
  }

  /// The state stays "signed out" while signing in. Turning it to loading made the router open the
  /// splash screen, which threw away the login screen together with its error message; the screen
  /// shows its own spinner. A failure is thrown to the caller.
  Future<void> login({required String contact, required String password}) async {
    final user =
        await _ref.read(authRepositoryProvider).login(contact: contact, password: password);
    _ref.read(authExpiredProvider.notifier).state = false;
    state = AsyncValue.data(user);
  }

  /// Re-reads /auth/me in place (web JWTContext `refreshUser`, called after Access Control is
  /// saved) so new permissions apply without signing out. Failure keeps the current profile.
  Future<void> refreshUser() async {
    final session = _ref.read(sessionStoreProvider);
    final token = await session.token;
    if (token == null || token.isEmpty) return;
    try {
      final fresh = await _ref.read(authRepositoryProvider).me();
      await session.saveSession(token: token, userJson: fresh.encode());
      state = AsyncValue.data(fresh);
    } catch (_) {/* keep the current profile */}
  }

  /// Sign-out: server blacklists the token, storage is cleared, then the ENTIRE provider
  /// container is discarded ([SessionReset.end]) so no data of this user survives into the next
  /// session. Nothing may run on this notifier after `end()` — the container is gone next frame.
  Future<void> logout() async {
    // Stop push to this phone while the login is still valid (the server needs it to remove the token).
    await PushService.instance.stop();
    await _ref.read(authRepositoryProvider).logout();
    _ref.read(authExpiredProvider.notifier).state = false;
    state = const AsyncValue.data(null);
    SessionReset.end();
  }

  /// 401 interceptor path — same full reset; the next login screen shows "Session expired".
  Future<void> sessionExpired() async {
    await PushService.instance.stop(serverCall: false);
    await _ref.read(sessionStoreProvider).clear();
    state = const AsyncValue.data(null);
    SessionReset.end(expired: true);
  }
}
