import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/auth_state.dart';
import '../../features/kitchen/kitchen_state.dart';
import '../../features/menu/menu_state.dart';
import '../../features/online_orders/online_orders_state.dart';
import '../../features/qr_orders/qr_orders_state.dart';
import '../../features/tables/floor_state.dart';
import '../../features/tables/waiters_state.dart';
import '../alerts/alert_settings.dart';
import '../auth/permissions.dart';
import '../network/api_client.dart';

/// The phone's side of the web's live signal (`GET /api/v1/live/stream`, client utils/liveSignals.js):
/// the server only says that something changed, and whatever is open reads its own data again.
/// Connected while the app is on screen, and in the background too while [watchWhenHidden] says so
/// (order alerts). Without it the screens keep their own refreshes.
class LiveSync {
  final ApiClient api;

  /// `change` or `menu`.
  final void Function(String topic) onSignal;
  /// Stay connected while the app is not on screen.
  final bool Function() watchWhenHidden;
  bool get hidden => _hidden;

  LiveSync(this.api, {required this.onSignal, this.watchWhenHidden = _never}) {
    _lifecycle = AppLifecycleListener(
      onShow: () {
        _hidden = false;
        _failures = 0;
        // Whatever changed while the app was away.
        _tell('change');
        _connect();
      },
      onHide: () {
        _hidden = true;
        if (!watchWhenHidden()) _close();
      },
    );
    _connect();
  }

  static bool _never() => false;

  AppLifecycleListener? _lifecycle;
  CancelToken? _cancel;
  Timer? _retry;
  Timer? _gather;
  final Set<String> _topics = {};
  bool _hidden = false;
  bool _disposed = false;
  bool _connectedBefore = false;
  int _failures = 0;

  /// Several signals close together (one order writes several times) become one read.
  void _tell(String topic) {
    _topics.add(topic);
    _gather ??= Timer(const Duration(milliseconds: 600), () {
      _gather = null;
      final topics = _topics.toList();
      _topics.clear();
      if (!_disposed) topics.forEach(onSignal);
    });
  }

  Future<void> _connect() async {
    _close();
    if (_disposed || (_hidden && !watchWhenHidden())) return;
    final own = CancelToken();
    _cancel = own;
    Duration? wait;
    try {
      final res = await api.dio.get<ResponseBody>(
        '/api/v1/live/stream',
        cancelToken: own,
        // The server pings every 25 seconds: longer silence means the line is dead.
        options: Options(responseType: ResponseType.stream, receiveTimeout: const Duration(seconds: 60)),
      );
      final body = res.data;
      if (body != null) {
        _failures = 0;
        if (_connectedBefore) _tell('change');
        _connectedBefore = true;
        final lines = body.stream.cast<List<int>>().transform(utf8.decoder).transform(const LineSplitter());
        await for (final line in lines.timeout(const Duration(seconds: 60))) {
          if (line.startsWith('event: ')) _tell(line.substring(7).trim());
        }
      }
    } on DioException catch (e) {
      final code = e.response?.statusCode;
      if (code == 404) return; // a server without the live route
      if (code == 401 || code == 403) wait = const Duration(seconds: 60);
      _failures += 1;
    } catch (_) {
      _failures += 1;
    }
    if (_disposed || (_hidden && !watchWhenHidden()) || own.isCancelled || _cancel != own) return;
    final step = _failures > 5 ? 5 : _failures;
    _retry = Timer(wait ?? Duration(seconds: (1 << step).clamp(1, 30)), _connect);
  }

  void _close() {
    _retry?.cancel();
    _retry = null;
    final cancel = _cancel;
    _cancel = null;
    cancel?.cancel();
  }

  void dispose() {
    _disposed = true;
    _gather?.cancel();
    _close();
    _lifecycle?.dispose();
  }
}

/// Watched once from `app.dart`. Only a restaurant or take-away login has anything to follow.
final liveSyncProvider = Provider<void>((ref) {
  final eligible = ref.watch(currentUserProvider.select((u) => u != null && u.hasAnyModule([Modules.restaurant, Modules.takeaway])));
  if (!eligible) return;
  late final LiveSync sync;
  sync = LiveSync(
    ref.watch(apiClientProvider),
    watchWhenHidden: () => AlertSettings.current.background && (ref.exists(qrAlertProvider) || ref.exists(onlineAlertProvider)),
    onSignal: (topic) {
      // In the background only the order alerts matter; the screens reload when the app returns.
      if (sync.hidden) {
        if (ref.exists(qrAlertProvider)) ref.read(qrAlertProvider.notifier).refresh();
        if (ref.exists(onlineAlertProvider)) ref.read(onlineAlertProvider.notifier).refresh();
        return;
      }
      if (topic == 'menu') {
        if (ref.exists(menuProvider)) ref.read(menuProvider.notifier).load();
        return;
      }
      if (ref.exists(floorProvider)) ref.read(floorProvider.notifier).load();
      if (ref.exists(kitchenProvider)) ref.read(kitchenProvider.notifier).load();
      if (ref.exists(qrAlertProvider)) ref.read(qrAlertProvider.notifier).refresh();
      if (ref.exists(onlineAlertProvider)) ref.read(onlineAlertProvider.notifier).refresh();
      if (ref.exists(readyFoodProvider)) ref.read(readyFoodProvider.notifier).refresh();
    },
  );
  ref.onDispose(sync.dispose);
});
