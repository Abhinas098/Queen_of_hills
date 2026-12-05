import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/auth/permissions.dart';
import '../../core/network/api_exception.dart';
import '../auth/auth_state.dart';
import 'data/online_order_models.dart';
import 'data/online_orders_repository.dart';

/// The orders waiting for Accept / Reject. Drives the ringing alert on every screen.
class OnlineAlertState {
  final List<OnlineOrder> orders;
  final int defaultPrepMinutes;
  final bool muted;

  /// Bumps every time the list of waiting orders changes, so the Online Orders page knows to reload.
  final int version;
  const OnlineAlertState({this.orders = const [], this.defaultPrepMinutes = 20, this.muted = false, this.version = 0});

  OnlineAlertState copyWith({List<OnlineOrder>? orders, int? defaultPrepMinutes, bool? muted, int? version}) => OnlineAlertState(
        orders: orders ?? this.orders,
        defaultPrepMinutes: defaultPrepMinutes ?? this.defaultPrepMinutes,
        muted: muted ?? this.muted,
        version: version ?? this.version,
      );
}

const _pollEvery = Duration(seconds: 5);
const _ringEvery = Duration(seconds: 3);

/// Polls `/online-orders/pending` while the app is on screen and signed in, and rings (system alert
/// sound + vibration) until every waiting order is answered or the sound is muted.
///
/// A phone app cannot ring while it is closed (there is no push service in this app), so staff keep
/// the app open on the device that takes online orders. Polling backs off on errors and stops for
/// good when the server says this person or company has no access (401 / 403 / 404).
class OnlineAlertNotifier extends StateNotifier<OnlineAlertState> {
  final OnlineOrdersRepository _repo;
  final bool enabled;
  OnlineAlertNotifier(this._repo, {required this.enabled}) : super(const OnlineAlertState()) {
    if (enabled) {
      _lifecycle = AppLifecycleListener(
        onResume: () {
          _foreground = true;
          _ensurePolling(immediately: true);
        },
        onHide: () {
          _foreground = false;
          _stopRinging();
        },
      );
      _ensurePolling(immediately: true);
    }
  }

  AppLifecycleListener? _lifecycle;
  Timer? _pollTimer;
  Timer? _ringTimer;
  bool _foreground = true;
  bool _inFlight = false;
  bool _stopped = false;
  int _failures = 0;

  void _ensurePolling({bool immediately = false}) {
    if (_stopped || !mounted) return;
    _pollTimer?.cancel();
    _pollTimer = Timer(immediately ? Duration.zero : _pollEvery, _tick);
  }

  Future<void> _tick() async {
    if (!mounted || _stopped) return;
    if (!_foreground) return; // resumed later by the lifecycle listener
    await refresh();
    if (!mounted || _stopped) return;
    final step = _failures > 3 ? 3 : _failures;
    final wait = _failures == 0 ? _pollEvery : Duration(seconds: 5 * (1 << step));
    _pollTimer = Timer(wait, _tick);
  }

  /// One look at the waiting orders. Safe to call at any time (a second call while one runs is dropped).
  Future<void> refresh() async {
    if (_inFlight || !mounted || !enabled || _stopped) return;
    _inFlight = true;
    try {
      final r = await _repo.pending();
      _failures = 0;
      if (!mounted) return;
      final before = state.orders.map((o) => o.id).join(',');
      final after = r.orders.map((o) => o.id).join(',');
      state = state.copyWith(
        orders: r.orders,
        defaultPrepMinutes: r.defaultPrepMinutes,
        version: before == after ? state.version : state.version + 1,
      );
      _syncRinging();
    } catch (e) {
      final code = e is ApiException ? e.statusCode : null;
      if (code == 401 || code == 403 || code == 404) {
        _stopped = true; // no access / feature off / old server: stop asking
        _stopRinging();
      } else {
        _failures += 1;
      }
    } finally {
      _inFlight = false;
    }
  }

  /// Take an answered order off the list at once, before the next poll confirms it.
  void drop(String id) {
    if (!mounted) return;
    state = state.copyWith(orders: state.orders.where((o) => o.id != id).toList(), version: state.version + 1);
    _syncRinging();
  }

  void toggleMute() {
    state = state.copyWith(muted: !state.muted);
    _syncRinging();
  }

  void _syncRinging() {
    final shouldRing = enabled && _foreground && !state.muted && state.orders.isNotEmpty;
    if (!shouldRing) {
      _stopRinging();
      return;
    }
    if (_ringTimer != null) return;
    _ring();
    _ringTimer = Timer.periodic(_ringEvery, (_) => _ring());
  }

  void _ring() {
    SystemSound.play(SystemSoundType.alert);
    HapticFeedback.heavyImpact();
  }

  void _stopRinging() {
    _ringTimer?.cancel();
    _ringTimer = null;
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _stopRinging();
    _lifecycle?.dispose();
    super.dispose();
  }
}

/// Active only for someone who may answer online orders (switch on + `online-orders` permission);
/// everyone else gets an inert notifier that never calls the server.
final onlineAlertProvider = StateNotifierProvider<OnlineAlertNotifier, OnlineAlertState>((ref) {
  final user = ref.watch(currentUserProvider.select((u) => u?.id));
  final eligible = ref.watch(currentUserProvider.select((u) {
    if (u == null) return false;
    final g = gateForPath('/online-orders');
    return g == null || u.allows(g);
  }));
  return OnlineAlertNotifier(ref.watch(onlineOrdersRepoProvider), enabled: user != null && eligible);
});
