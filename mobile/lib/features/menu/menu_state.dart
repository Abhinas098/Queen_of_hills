import '../../core/billing/restaurant_tax.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../menu/data/menu_models.dart';
import '../orders/data/order_models.dart';
import '../auth/auth_state.dart';
import '../../core/network/api_exception.dart';

class MenuState {
  final List<MenuItem> items;
  final List<PrintStation> stations;
  final List<RateCategory> rateCategories;
  final bool loading;
  final String? error;
  final String search;
  final String category;
  final String diet; // '', 'veg', 'non-veg'

  const MenuState(
      {this.items = const [],
      this.stations = const [],
      this.rateCategories = const [],
      this.loading = false,
      this.error,
      this.search = '',
      this.category = '',
      this.diet = ''});

  /// Worked out once per menu list: screens read this many times in one frame.
  List<String> get categories => _categories[items] ??= List.unmodifiable(
      <String>{for (final i in items) if (i.categoryLabel.isNotEmpty) i.categoryLabel}.toList()..sort());

  static final _categories = Expando<List<String>>();

  List<MenuItem> get filtered {
    final q = search.trim().toLowerCase();
    return items.where((i) {
      if (category.isNotEmpty && i.categoryLabel != category) return false;
      if (diet == 'veg' && !i.veg) return false;
      if (diet == 'non-veg' && i.veg) return false;
      if (q.isNotEmpty && !i.name.toLowerCase().contains(q)) return false;
      return true;
    }).toList();
  }
}

class MenuNotifier extends StateNotifier<MenuState> {
  final RestaurantRepository _repo;
  /// Tenant switch (printConfig.rateOptionsEnabled). When off, the feature is absent: no
  /// rate-category request is made at all (the server answers 403 "Rate Options is not enabled").
  final bool rateOptions;
  MenuNotifier(this._repo, {this.rateOptions = false})
      : super(const MenuState(loading: true));

  Future<void> load() async {
    state = MenuState(
        items: state.items,
        stations: state.stations,
        rateCategories: state.rateCategories,
        search: state.search,
        category: state.category,
        diet: state.diet,
        loading: true);
    try {
      // All three at once: the screen waits for the slowest, not for the sum.
      final stationsLoad = Future.sync(_repo.stations).then<List<PrintStation>?>((v) => v, onError: (_) => null);
      final catsLoad = rateOptions
          ? Future.sync(_repo.rateCategories).then<List<RateCategory>?>((v) => v, onError: (_) => null)
          : Future<List<RateCategory>?>.value(null);
      final items = await _repo.menuItems();
      final stations = await stationsLoad ?? state.stations;
      final cats = await catsLoad ?? state.rateCategories;
      if (!mounted) return;
      state = MenuState(
          items: items,
          stations: stations,
          rateCategories: cats,
          search: state.search,
          category: state.category,
          diet: state.diet);
    } catch (e) {
      if (!mounted) return;
      state = MenuState(
          items: state.items,
          stations: state.stations,
          rateCategories: state.rateCategories,
          search: state.search,
          category: state.category,
          diet: state.diet,
          error: errorMessage(e));
    }
  }

  void filter({String? search, String? category, String? diet}) {
    state = MenuState(
        items: state.items,
        stations: state.stations,
        rateCategories: state.rateCategories,
        search: search ?? state.search,
        category: category ?? state.category,
        diet: diet ?? state.diet);
  }

  /// Optimistic stock toggle — instant UI, rollback on failure.
  /// Preserves the full item (image, rates, UOM, portion control) — only flips availability.
  Future<void> toggleStock(MenuItem item) async {
    final prev = item.available;
    _replace(item.id, item.copyWith(available: !prev));
    try {
      final updated = await _repo.toggleMenuStock(item.id);
      _replace(item.id, updated);
    } catch (_) {
      _replace(item.id, item);
      rethrow;
    }
  }

  void _replace(String id, MenuItem m) {
    state = MenuState(
        items: [for (final x in state.items) x.id == id ? m : x],
        stations: state.stations,
        rateCategories: state.rateCategories,
        search: state.search,
        category: state.category,
        diet: state.diet);
  }

  void upsert(MenuItem m) {
    final exists = state.items.any((x) => x.id == m.id);
    state = MenuState(
        items: exists
            ? [for (final x in state.items) x.id == m.id ? m : x]
            : [...state.items, m],
        stations: state.stations,
        rateCategories: state.rateCategories,
        search: state.search,
        category: state.category,
        diet: state.diet);
  }

  void remove(String id) {
    state = MenuState(
        items: [for (final x in state.items) if (x.id != id) x],
        stations: state.stations,
        rateCategories: state.rateCategories,
        search: state.search,
        category: state.category,
        diet: state.diet);
  }
}

final menuProvider = StateNotifierProvider<MenuNotifier, MenuState>((ref) {
  final n = MenuNotifier(ref.watch(restaurantRepoProvider),
      rateOptions: ref.watch(currentUserProvider
          .select((u) => u?.printConfig['rateOptionsEnabled'] == true)));
  Future.microtask(n.load);
  return n;
});

/// menu item id → its category. Order lines coming back from the server carry a BLANK `category` for
/// catalog items (the server only trusts the menu), so "is this a bar item?" — which decides VAT 10 %
/// vs GST 5 % on a bill — must be resolved here, by item id, exactly like the web does against its
/// menu catalog. Without it every bar bill was charged GST instead of VAT.
final menuCategoryByIdProvider = Provider<Map<String, String>>((ref) {
  final items = ref.watch(menuProvider.select((m) => m.items));
  return {for (final m in items) m.id: m.category};
});

/// menu item id → the item, built once per menu.
final menuByIdProvider = Provider<Map<String, MenuItem>>((ref) {
  final items = ref.watch(menuProvider.select((m) => m.items));
  return {for (final m in items) m.id: m};
});

/// menu item id → its Stock Group tax rates (only items with a usable group).
final menuStockTaxByIdProvider = Provider<Map<String, StockTax>>((ref) {
  final items = ref.watch(menuProvider.select((m) => m.items));
  return {
    for (final m in items)
      if (m.stockTax != null) m.id: m.stockTax!
  };
});

/// menu item id → its current price.
final menuPriceByIdProvider = Provider<Map<String, double>>((ref) {
  final items = ref.watch(menuProvider.select((m) => m.items));
  return {for (final m in items) m.id: m.price};
});

/// Web `activeBillingItems`: until a table is settled, a plain dish bills at the menu's CURRENT
/// price. A unit (peg) / rate-option / open-item / Happy Hour line keeps its own saved price.
double tableLinePrice(OrderItem it, Map<String, double> menuPrices) =>
    it.isOpenItem || it.selectedUom.isNotEmpty || it.rateLabel.isNotEmpty || it.isHappyHourLine
        ? it.unitPrice
        : (menuPrices[it.itemId] ?? it.unitPrice);

/// Category of a billed order line: its own (open items) or the menu's (catalog items).
String lineCategory(String lineCategory, String itemId, Map<String, String> menuCategoryById) =>
    lineCategory.isNotEmpty ? lineCategory : (menuCategoryById[itemId] ?? '');
