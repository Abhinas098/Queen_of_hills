import 'dart:async';

import '../../core/i18n/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/alerts/alert_ring.dart';
import '../../core/auth/permissions.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/network/api_exception.dart';
import '../../core/push/firebase_config.dart';
import '../auth/auth_state.dart';
import 'data/table_models.dart';

/// The waiters a table can be given to, and who of them is signed in. Read again each time a screen
/// that needs it opens.
final tableWaitersProvider = FutureProvider.autoDispose<({List<TableWaiter> waiters, String me})>(
    (ref) => ref.watch(restaurantRepoProvider).tableWaiters());

typedef ReadyFood = ({String id, String tableName, String items});

const _pollEvery = Duration(seconds: 30);

/// Food the kitchen has finished for the signed-in waiter's tables. A notice goes when it is closed,
/// or by itself once the food is marked served (web layout/MainLayout/FoodReadyAlert.jsx).
class ReadyFoodNotifier extends StateNotifier<List<ReadyFood>> {
  final RestaurantRepository _repo;
  final bool enabled;
  ReadyFoodNotifier(this._repo, {required this.enabled}) : super(const []) {
    if (!enabled) return;
    _lifecycle = AppLifecycleListener(onResume: refresh);
    _timer = Timer.periodic(_pollEvery, (_) => refresh());
    Future.microtask(refresh);
  }

  AppLifecycleListener? _lifecycle;
  Timer? _timer;
  bool _busy = false;
  final Set<String> _closed = {};
  final Set<String> _announced = {};

  Future<void> refresh() async {
    if (!enabled || !mounted || _busy) return;
    _busy = true;
    try {
      final ready = await _repo.readyForMe();
      if (!mounted) return;
      var fresh = false;
      for (final t in ready) {
        if (_announced.add(t.id)) fresh = true;
      }
      state = [for (final t in ready) if (!_closed.contains(t.id)) t];
      // With push in this build the notification itself makes the sound.
      if (fresh && !FirebaseConfig.isSet) ringOnce();
    } catch (e) {
      final code = e is ApiException ? e.statusCode : null;
      // No access, or a server without this route: stop asking.
      if (code == 403 || code == 404) _timer?.cancel();
    } finally {
      _busy = false;
    }
  }

  void close(String id) {
    _closed.add(id);
    state = [for (final t in state) if (t.id != id) t];
  }

  @override
  void dispose() {
    _timer?.cancel();
    _lifecycle?.dispose();
    super.dispose();
  }
}

final readyFoodProvider = StateNotifierProvider<ReadyFoodNotifier, List<ReadyFood>>((ref) {
  final eligible = ref.watch(currentUserProvider.select((u) {
    if (u == null || normalizeRole(u.role) != 'waiter') return false;
    final gate = gateForPath('/floor');
    return gate != null && u.allows(gate);
  }));
  return ReadyFoodNotifier(ref.watch(restaurantRepoProvider), enabled: eligible);
});
