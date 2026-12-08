import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/alerts/alert_ring.dart';
import '../../core/alerts/alert_settings.dart';

import '../../core/auth/permissions.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_exception.dart';
import '../auth/auth_state.dart';
import '../kitchen/kitchen_state.dart';
import '../tables/floor_state.dart';
import 'data/qr_order_models.dart';
import 'data/qr_orders_repository.dart';

/// What guests have sent from their phones and nobody has taken yet: new orders and table calls.
class QrAlertState {
  final List<QrOrderRequest> orders;
  final List<QrCall> calls;
  final bool muted;

  /// Orders of the last few minutes that went to the kitchen without anyone accepting them.
  final List<QrOrderRequest> autoAccepted;

  /// Bumped when the person must be shown the card again: something new, or a tapped notification.
  final int attention;

  /// Bumped every time the waiting list changes, so the QR Orders page knows to reload its history.
  final int version;
  const QrAlertState(
      {this.orders = const [], this.calls = const [], this.muted = false, this.attention = 0, this.version = 0, this.autoAccepted = const []});

  int get waiting => orders.length + calls.length;

  QrAlertState copyWith(
          {List<QrOrderRequest>? orders, List<QrCall>? calls, bool? muted, int? attention, int? version, List<QrOrderRequest>? autoAccepted}) =>
      QrAlertState(
        autoAccepted: autoAccepted ?? this.autoAccepted,
        orders: orders ?? this.orders,
        calls: calls ?? this.calls,
        muted: muted ?? this.muted,
        attention: attention ?? this.attention,
        version: version ?? this.version,
      );
}

// The live signal (core/live) reads at once; this is only the safety net behind it.
const _pollEvery = Duration(seconds: 10);
const _ringEvery = Duration(seconds: 3);

class QrAlertNotifier extends StateNotifier<QrAlertState> {
  final QrOrdersRepository _repo;
  final bool enabled;

  /// Reads the tables and kitchen again after this phone changed them.
  final void Function() onFloorChanged;

  QrAlertNotifier(this._repo, {required this.enabled, required this.onFloorChanged}) : super(const QrAlertState()) {
    if (!enabled) return;
    _lifecycle = AppLifecycleListener(
      onResume: () {
        _foreground = true;
        _schedule(Duration.zero);
        _syncRinging();
      },
      onHide: () {
        _foreground = false;
        _stopRinging();
      },
    );
    _schedule(Duration.zero);
  }

  AppLifecycleListener? _lifecycle;
  Timer? _pollTimer;
  Timer? _ringTimer;
  bool _foreground = true;
  bool _inFlight = false;
  bool _again = false;
  bool _stopped = false;

  /// Answered here: kept off the list even if an answer that was already on its way still has them.
  final Set<String> _answered = {};

  void _schedule(Duration wait) {
    if (_stopped || !mounted) return;
    _pollTimer?.cancel();
    _pollTimer = Timer(wait, () async {
      // In the background it goes on only with "alert me in the background".
      if (!mounted || _stopped || (!_foreground && !AlertSettings.current.background)) return;
      await refresh();
      _schedule(_pollEvery);
    });
  }

  /// One look at what is waiting. A call made while one runs is repeated after it, so a signal that
  /// arrives mid-read is not lost.
  Future<void> refresh() async {
    if (!mounted || !enabled || _stopped) return;
    if (_inFlight) {
      _again = true;
      return;
    }
    _inFlight = true;
    try {
      final (waiting, calls) = await (_repo.waiting(), _repo.calls()).wait;
      final orders = waiting.orders;
      if (!mounted) return;
      final nextOrders = orders.where((o) => !_answered.contains(o.id)).toList();
      final nextCalls = calls.where((c) => !_answered.contains(c.id)).toList();
      final before = {...state.orders.map((o) => o.id), ...state.calls.map((c) => c.id)};
      final after = {...nextOrders.map((o) => o.id), ...nextCalls.map((c) => c.id)};
      final fresh = after.difference(before).isNotEmpty;
      final changed = fresh || before.difference(after).isNotEmpty;
      state = state.copyWith(
        orders: nextOrders,
        calls: nextCalls,
        autoAccepted: waiting.autoAccepted,
        // A new one rings even if the earlier ones were silenced.
        muted: fresh ? false : state.muted,
        attention: fresh ? state.attention + 1 : state.attention,
        version: changed ? state.version + 1 : state.version,
      );
      // Somebody else took one, or a new one arrived: the board may have changed with it.
      if (changed && before.isNotEmpty) onFloorChanged();
      _syncRinging();
    } catch (e) {
      Object first = e;
      if (e is ParallelWaitError) {
        final errors = e.errors;
        if (errors is (AsyncError?, AsyncError?)) first = errors.$1?.error ?? errors.$2?.error ?? e;
      }
      final code = first is ApiException ? first.statusCode : null;
      if (code == 401 || code == 403 || code == 404) {
        _stopped = true; // no access / feature off / older server
        _stopRinging();
      }
    } finally {
      _inFlight = false;
      if (_again) {
        _again = false;
        unawaited(refresh());
      }
    }
  }

  /// A notification was tapped: show the waiting card, with its sound.
  void bringForward() {
    if (!enabled || !mounted) return;
    state = state.copyWith(muted: false, attention: state.attention + 1);
    unawaited(refresh());
  }

  /// Takes one request. Returns the sentence to show; throws [ApiException] when it could not.
  Future<String> accept(QrOrderRequest order) => _answer(order.id, () => _repo.accept(order.id), floor: true);

  Future<String> reject(QrOrderRequest order, String reason) => _answer(order.id, () => _repo.reject(order.id, reason));

  Future<String> attend(QrCall call) => _answer(call.id, () => _repo.done(call.id));

  Future<String> _answer(String id, Future<String> Function() send, {bool floor = false}) async {
    try {
      final message = await send();
      _drop(id);
      if (floor) onFloorChanged();
      return message;
    } on ApiException catch (e) {
      // 409 = a colleague was first: it leaves this phone too.
      if (e.statusCode == 409) {
        _drop(id);
        onFloorChanged();
      }
      rethrow;
    }
  }

  void _drop(String id) {
    if (!mounted) return;
    _answered.add(id);
    state = state.copyWith(
      orders: state.orders.where((o) => o.id != id).toList(),
      calls: state.calls.where((c) => c.id != id).toList(),
      version: state.version + 1,
    );
    _syncRinging();
  }

  void toggleMute() {
    state = state.copyWith(muted: !state.muted);
    _syncRinging();
  }

  void _syncRinging() {
    if (!enabled || !_foreground || state.muted || state.waiting == 0) {
      _stopRinging();
      return;
    }
    if (_ringTimer != null) return;
    _ring();
    _ringTimer = Timer.periodic(_ringEvery, (_) => _ring());
  }

  void _ring() => ringOnce();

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

/// Active only for someone who may answer table orders (switch on + `qr-orders` permission).
final qrAlertProvider = StateNotifierProvider<QrAlertNotifier, QrAlertState>((ref) {
  final signedIn = ref.watch(currentUserProvider.select((u) => u?.id)) != null;
  final eligible = ref.watch(currentUserProvider.select((u) {
    if (u == null) return false;
    final gate = gateForPath('/qr-orders');
    return gate != null && u.allows(gate);
  }));
  return QrAlertNotifier(
    QrOrdersRepository(ref.watch(apiClientProvider)),
    enabled: signedIn && eligible,
    onFloorChanged: () {
      if (ref.exists(floorProvider)) ref.read(floorProvider.notifier).load();
      if (ref.exists(kitchenProvider)) ref.read(kitchenProvider.notifier).load();
    },
  );
});
