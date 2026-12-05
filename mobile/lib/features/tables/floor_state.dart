import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../orders/data/order_models.dart';
import 'data/table_models.dart';
import '../../core/network/api_exception.dart';

/// Live floor state: tables + active orders + refresh. Pull-to-refresh
/// re-fetches tables + active orders only (cheap), not the full snapshot.
class FloorState {
  final List<RestaurantTable> tables;
  final List<RestaurantOrder> orders;
  final bool loading;
  final String? error;
  const FloorState(
      {this.tables = const [],
      this.orders = const [],
      this.loading = false,
      this.error});

  List<RestaurantOrder> ordersFor(String tableId) =>
      orders.where((o) => o.tableId == tableId).toList();

  Map<String, List<RestaurantTable>> get byArea {
    final map = <String, List<RestaurantTable>>{};
    for (final t in tables) {
      final area = t.area.isEmpty ? 'Hall' : t.area;
      map.putIfAbsent(area, () => []).add(t);
    }
    return map;
  }

  int get occupied => tables.where((t) => t.occupied).length;
}

class FloorNotifier extends StateNotifier<FloorState> {
  final RestaurantRepository _repo;
  FloorNotifier(this._repo) : super(const FloorState(loading: true));

  int _request = 0;
  Future<void>? _latest;

  /// Only the newest request may write the board: on a slow network an older answer can arrive
  /// last and would put stale tables back. A caller of a superseded load waits for the newer one.
  Future<void> load() => _latest = _load(++_request);

  Future<void> _load(int request) async {
    if (!mounted) return;
    state = FloorState(
        tables: state.tables, orders: state.orders, loading: true);
    try {
      final results = await Future.wait([
        _repo.tables(),
        _repo.activeOrders(),
      ]);
      if (!mounted) return;
      if (request != _request) return await _latest;
      state = FloorState(
          tables: results[0] as List<RestaurantTable>,
          orders: results[1] as List<RestaurantOrder>);
    } catch (e) {
      if (!mounted) return;
      if (request != _request) return await _latest;
      state = FloorState(
          tables: state.tables,
          orders: state.orders,
          error: errorMessage(e));
    }
  }

  /// A change made here while a load is on its way may be missing from that answer: ask again.
  void _reloadIfLoading() {
    if (state.loading) load();
  }

  /// Optimistic status flip for snappy table ops; server is source of truth.
  void patchTable(RestaurantTable t) {
    final loading = state.loading;
    state = FloorState(
        tables: [for (final x in state.tables) x.id == t.id ? t : x],
        orders: state.orders,
        loading: loading);
    _reloadIfLoading();
  }

  void upsertOrder(RestaurantOrder o) {
    final list = [
      for (final x in state.orders)
        if (x.id != o.id) x,
      o,
    ];
    state = FloorState(tables: state.tables, orders: list, loading: state.loading);
    _reloadIfLoading();
  }

  void removeOrder(String id) {
    state = FloorState(
        tables: state.tables,
        orders: [for (final x in state.orders) if (x.id != id) x],
        loading: state.loading);
    _reloadIfLoading();
  }
}

final floorProvider =
    StateNotifierProvider<FloorNotifier, FloorState>((ref) {
  final n = FloorNotifier(ref.watch(restaurantRepoProvider));
  // Lazy kick-off on first watch.
  Future.microtask(n.load);
  return n;
});
