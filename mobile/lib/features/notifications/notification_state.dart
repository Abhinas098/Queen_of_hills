import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/data/restaurant_repository.dart';
import '../../core/network/api_exception.dart';
import 'data/notification_models.dart';

class NotificationState {
  final List<AppNotification> items;
  final int unread;
  final bool loading;
  final String? error;
  final NotificationPrefs prefs;

  const NotificationState({
    this.items = const <AppNotification>[],
    this.unread = 0,
    this.loading = false,
    this.error,
    this.prefs = const NotificationPrefs(),
  });

  NotificationState copyWith({
    List<AppNotification>? items,
    int? unread,
    bool? loading,
    String? error,
    bool clearError = false,
    NotificationPrefs? prefs,
  }) =>
      NotificationState(
        items: items ?? this.items,
        unread: unread ?? this.unread,
        loading: loading ?? this.loading,
        error: clearError ? null : (error ?? this.error),
        prefs: prefs ?? this.prefs,
      );
}

/// Shared inbox + preferences for the signed-in tenant. One poll a minute keeps the bell current
/// without a push-token dependency (there is no FCM/APNs setup in this app).
class NotificationNotifier extends StateNotifier<NotificationState> {
  final RestaurantRepository _repo;

  NotificationNotifier(this._repo) : super(const NotificationState(loading: true));

  bool _inFlight = false;

  /// True once the server said the inbox is not available to this user / property (403 / 404,
  /// e.g. a server without the notification routes yet). Polling then stops for the session
  /// instead of failing every minute; an explicit refresh (pull / sheet open) still retries.
  bool unavailable = false;

  /// [silent] = background poll: never shows a spinner and never replaces a good list with an
  /// error banner because of one dropped request (the next poll retries).
  Future<void> load({bool silent = false}) async {
    if (_inFlight || !mounted) return;
    if (silent && unavailable) return;
    _inFlight = true;
    if (!silent) state = state.copyWith(loading: true, clearError: true);
    try {
      final (unreadRows, readRows, unread) = await (
        _repo.notifications(status: 'unread'),
        _repo.notifications(status: 'read'),
        _repo.notificationUnreadCount(),
      ).wait;
      unavailable = false;
      if (!mounted) return;
      state = state.copyWith(
        // A server without the tabs ignores `status`, so each answer is filtered here as well.
        items: [
          ...unreadRows.map(AppNotification.fromJson).where((n) => !n.read),
          ...readRows.map(AppNotification.fromJson).where((n) => n.read),
        ],
        unread: unread,
        loading: false,
        clearError: true,
      );
    } catch (e) {
      // Record `.wait` wraps failures in ParallelWaitError; unwrap to the first real API error.
      Object first = e;
      if (e is ParallelWaitError) {
        final errs = e.errors;
        if (errs is (AsyncError?, AsyncError?, AsyncError?)) {
          first = errs.$1?.error ?? errs.$2?.error ?? errs.$3?.error ?? e;
        }
      }
      final code = first is ApiException ? first.statusCode : null;
      if (code == 403 || code == 404) unavailable = true;
      if (!mounted) return;
      if (silent) {
        if (state.loading) state = state.copyWith(loading: false);
      } else {
        state = state.copyWith(loading: false, error: errorMessage(first));
      }
    } finally {
      _inFlight = false;
    }
  }

  Future<void> loadConfig() async {
    try {
      final json = await _repo.notificationConfig();
      state = state.copyWith(prefs: NotificationPrefs.fromJson(json), clearError: true);
    } catch (e) {
      state = state.copyWith(error: errorMessage(e));
    }
  }

  Future<void> saveConfig(NotificationPrefs value) async {
    try {
      await _repo.saveNotificationConfig(value.toJson());
      state = state.copyWith(prefs: value, clearError: true);
    } catch (e) {
      state = state.copyWith(error: errorMessage(e));
      rethrow;
    }
  }

  Future<void> markRead(String id) async {
    final before = state;
    state = state.copyWith(
      items: [
        for (final n in state.items)
          if (n.id == id) AppNotification(id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, createdAt: n.createdAt, read: true)
          else n,
      ],
      unread: state.unread > 0 ? state.unread - 1 : 0,
      clearError: true,
    );
    try {
      await _repo.markNotificationRead(id);
    } catch (e) {
      state = before.copyWith(error: errorMessage(e));
    }
  }

  Future<void> markAllRead() async {
    final before = state;
    state = state.copyWith(
      items: [
        for (final n in state.items)
          AppNotification(id: n.id, type: n.type, title: n.title, body: n.body, data: n.data, createdAt: n.createdAt, read: true),
      ],
      unread: 0,
      clearError: true,
    );
    try {
      await _repo.markAllNotificationsRead();
    } catch (e) {
      state = before.copyWith(error: errorMessage(e));
    }
  }
}

final notificationProvider = StateNotifierProvider<NotificationNotifier, NotificationState>((ref) {
  final notifier = NotificationNotifier(ref.watch(restaurantRepoProvider));
  Future.microtask(() => notifier.load(silent: true));
  // Poll once a minute only while the app is on screen; refresh at once when it comes back.
  var foreground = true;
  final timer = Timer.periodic(const Duration(seconds: 60), (_) {
    if (foreground) notifier.load(silent: true);
  });
  final lifecycle = AppLifecycleListener(
    onResume: () {
      foreground = true;
      notifier.load(silent: true);
    },
    onHide: () => foreground = false,
  );
  ref.onDispose(() {
    timer.cancel();
    lifecycle.dispose();
  });
  return notifier;
});
