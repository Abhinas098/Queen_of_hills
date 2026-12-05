import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/naming.dart';
import 'data/ops_models.dart';
import 'kitchen_logic.dart';
import '../../core/network/api_exception.dart';

class KitchenState {
  final List<KitchenTicket> tickets;
  final bool loading;
  final String? error;
  final String filter; // '' (All) | cooking | ready | served
  final String zone; // '' (All Zones) | area name
  const KitchenState(
      {this.tickets = const [],
      this.loading = false,
      this.error,
      this.filter = '',
      this.zone = ''});

  KitchenState copyWith(
          {List<KitchenTicket>? tickets,
          bool? loading,
          String? error,
          bool clearError = false,
          String? filter,
          String? zone}) =>
      KitchenState(
          tickets: tickets ?? this.tickets,
          loading: loading ?? this.loading,
          error: clearError ? null : (error ?? this.error),
          filter: filter ?? this.filter,
          zone: zone ?? this.zone);

  /// Zones are the distinct table areas present on tickets (web: "ZONE: All Zones").
  List<String> get zones {
    final s = <String>{
      for (final t in tickets)
        if (t.area.trim().isNotEmpty) t.area.trim()
    };
    return s.toList()..sort();
  }

  List<KitchenTicket> get visible => tickets.where((t) {
        if (filter.isNotEmpty && t.status != filter) return false;
        if (zone.isNotEmpty && t.area.trim().toLowerCase() != zone.toLowerCase()) {
          return false;
        }
        return true;
      }).toList();

  int get cooking => tickets.where((t) => t.status == 'cooking').length;
  int get ready => tickets.where((t) => t.status == 'ready').length;
  int get served => tickets.where((t) => t.status == 'served').length;
}

class KitchenNotifier extends StateNotifier<KitchenState> {
  final RestaurantRepository _repo;
  KitchenNotifier(this._repo) : super(const KitchenState(loading: true));

  int _request = 0;
  Future<void>? _latest;

  /// Only the newest request may write the board: an older answer arriving last would put a
  /// ticket back in its old status. A caller of a superseded load waits for the newer one.
  Future<void> load() => _latest = _load(++_request);

  Future<void> _load(int request) async {
    if (!mounted) return;
    _autoTried.clear();
    state = state.copyWith(loading: true, clearError: true);
    try {
      final tickets = await _repo.kitchenTickets();
      if (!mounted) return;
      if (request != _request) return await _latest;
      state = state.copyWith(tickets: tickets, loading: false);
    } catch (e) {
      if (!mounted) return;
      if (request != _request) return await _latest;
      state = state.copyWith(loading: false, error: errorMessage(e));
    }
  }

  void filter(String f) => state = state.copyWith(filter: f);
  void zone(String z) => state = state.copyWith(zone: z);

  void _replace(KitchenTicket updated) {
    if (!mounted) return;
    state = state.copyWith(tickets: [
      for (final x in state.tickets) x.id == updated.id ? updated : x
    ]);
    // A load already on its way was asked before this change: ask again.
    if (state.loading) load();
  }

  /// Orders / Kitchen status change — web `syncRestaurantKitchenTicket`: only cooking, ready and
  /// served exist. (`preparing` is not a valid status and is rejected by the server.)
  Future<void> setStatus(KitchenTicket t, String status) async {
    if (!kotFlow.contains(status)) {
      throw ApiException('"$status" is not a valid kitchen status.');
    }
    final updated = await _repo.ticketStatus(t.id, {'status': status});
    if (status == 'served') servedHere[t.id] = DateTime.now();
    _replace(updated);
  }

  /// When a ticket was served from THIS device — its card leaves the KDS 10 s after the tap
  /// (web servedHereRef); others use the ticket's completedAt.
  final servedHere = <String, DateTime>{};

  /// "Cancel / Dismiss Ticket" — the web deletes the ticket (sync status `pending`).
  Future<void> dismiss(KitchenTicket t) async {
    await _repo.deleteTicket(t.id);
    if (!mounted) return;
    state = state.copyWith(tickets: [for (final x in state.tickets) if (x.id != t.id) x]);
    if (state.loading) load();
  }

  /// Header "Mark all ready" — every ticket still cooking in the current view.
  /// Fired in parallel (the old sequential loop took N round-trips); partial
  /// failures reload state and report how many actually flipped.
  Future<void> markAllReady() async {
    final targets =
        state.visible.where((t) => t.status == 'cooking').toList();
    if (targets.isEmpty) return;
    var ok = 0;
    await Future.wait(targets.map((t) async {
      try {
        final updated = await _repo.ticketStatus(t.id, {'status': 'ready'});
        _replace(updated);
        ok++;
      } catch (_) {}
    }));
    await load();
    if (ok < targets.length) {
      throw ApiException(
          '$ok of ${targets.length} tickets marked ready — the rest failed. Pulled the latest status.');
    }
  }

  // Tickets already auto-advanced (or attempted) this session — so a failure is not retried every
  // second, and a ticket staff moved back to Cooking by hand is not flipped to Ready again.
  final _autoTried = <String>{};

  /// Web `CookingStationCard` effect: a cooking ticket whose items are all prepared (marked done,
  /// or their prep time has elapsed) moves to Ready by itself. Called once a second while the
  /// Kitchen screen is open.
  Future<void> autoAdvance(Set<String> manualDone, DateTime now) async {
    for (final t in state.tickets) {
      if (t.status != 'cooking' || _autoTried.contains(t.id)) continue;
      if (!allItemsPrepared(t, now, manualDone)) continue;
      _autoTried.add(t.id);
      try {
        await setStatus(t, 'ready');
      } catch (_) {
        // stays Cooking; a manual refresh (load) clears _autoTried and retries
      }
    }
  }
}

/// Per-item "done" marks made on this device (key = `ticketId:itemId`). The server only stores a
/// ticket's status — `PATCH /kitchen/:id/status` ignores items and `PUT` would wipe the cancelled
/// flags — so, like the web, item completion is local; it resets when the app restarts.
final kitchenManualDoneProvider = StateProvider<Set<String>>((_) => <String>{});

final kitchenProvider =
    StateNotifierProvider<KitchenNotifier, KitchenState>((ref) {
  final n = KitchenNotifier(ref.watch(restaurantRepoProvider));
  Future.microtask(n.load);
  return n;
});
