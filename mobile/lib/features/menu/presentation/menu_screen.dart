import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../data/menu_models.dart';
import '../menu_state.dart';
import '../station_routing.dart';
import '../bar_menu_link.dart';
import '../../tables/cart_controller.dart' show rateOptionLabel;
import 'stock_groups_screen.dart';
import 'combos_screen.dart';
import 'bill_sections_screen.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../core/utils/memo.dart';

/// Menu Items Catalog — mobile-first, richer than the web version.
///
/// Web parity (client/src/views/restaurant/Menu.jsx):
///  - search across name / category / sub-category + exact item-code lookup
///  - diet filter (All / Veg / Non-veg) with live counts
///  - category + sub-category filters, stock toggle, create/edit/delete
///  - print stations + rate categories CRUD, KOT routing, HSN, UOM, rate options,
///    portion-control recipe costing, photo upload
///
/// Mobile upgrades over web:
///  - gradient hero header with live availability stats
///  - 2-column photo cards with glass stock pill, veg mark, quick actions
///  - tap-any-card detail sheet (description, rates, UOM, recipe costing)
///  - gallery/camera photo picker with upload progress
///  - sort (name / price) + stock filter + one-tap clear-filters
/// Legacy terracotta accents, remapped onto the brand ember so the menu
/// module speaks the same warm language as Floor / Kitchen / Dashboard.
const _terracotta = AppColors.primary;
const _terracottaDark = AppColors.primaryDeep;

/// Natural UOM conversions — port of KNOWN_FACTORS in web Menu.jsx.
/// Value = "how many alt units = 1 base unit" (e.g. 1 KG = 1000 GM).
const Map<String, Map<String, double>> _knownFactors = {
  'kg': {'g': 1000, 'gm': 1000, 'gram': 1000, 'grams': 1000, '500g': 2, '250g': 4, '100g': 10, '50g': 20},
  'g': {'kg': 0.001},
  'gm': {'kg': 0.001},
  'gram': {'kg': 0.001},
  'l': {'ml': 1000},
  'litre': {'ml': 1000},
  'liter': {'ml': 1000},
  'lt': {'ml': 1000},
  'ml': {'l': 0.001, 'litre': 0.001, 'liter': 0.001, 'lt': 0.001},
  'dozen': {'pcs': 12, 'piece': 12, 'pieces': 12},
  'pcs': {'piece': 1},
};

double? _autoFactor(String base, String alt) {
  final b = base.trim().toLowerCase();
  final a = alt.trim().toLowerCase();
  if (b.isEmpty || a.isEmpty || b == a) return null;
  return _knownFactors[b]?[a];
}

String _slug(String v) => v
    .toLowerCase()
    .trim()
    .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
    .replaceAll(RegExp(r'^-+|-+$'), '');

class MenuScreen extends ConsumerStatefulWidget {
  const MenuScreen({super.key});

  @override
  ConsumerState<MenuScreen> createState() => _MenuScreenState();
}

class _MenuScreenState extends ConsumerState<MenuScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  late final bool _rates;
  final _search = TextEditingController();
  String _diet = '';
  String _stock = 'all'; // all | in | out
  String _sort = 'name'; // name | priceAsc | priceDesc
  String _sub = 'all';

  @override
  void initState() {
    super.initState();
    _rates = ref.read(currentUserProvider)?.printConfig['rateOptionsEnabled'] == true;
    _tabs = TabController(length: _rates ? 3 : 2, vsync: this);
    _search.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _tabs.dispose();
    _search.dispose();
    super.dispose();
  }

  // ── Filtering ────────────────────────────────────────────────
  /// Lower-case name (for sorting) and search text of a dish, worked out once per dish.
  static final _keys = Expando<({String name, String text, String code})>();
  static ({String name, String text, String code}) _key(MenuItem m) => _keys[m] ??= (
        name: m.name.toLowerCase(),
        text: '${m.name}\n${m.categoryLabel}\n${m.subCategory}'.toLowerCase(),
        code: m.itemCode.toLowerCase(),
      );

  bool _searchHit(MenuItem m, String q) => q.isEmpty || _key(m).code == q || _key(m).text.contains(q);

  bool _dietHit(MenuItem m) => _diet == 'veg' ? m.veg : (_diet != 'non-veg' || !m.veg);

  bool _stockHit(MenuItem m) => _stock == 'in' ? m.available : (_stock != 'out' || !m.available);

  final _filteredMemo = Memo<List<MenuItem>>();

  List<MenuItem> _filtered(MenuState menu) {
    final q = _search.text.trim().toLowerCase();
    return _filteredMemo([menu.items, menu.category, _sub, _diet, _stock, _sort, q], () {
      final out = [
        for (final m in menu.items)
          if ((menu.category.isEmpty || m.categoryLabel == menu.category) &&
              (_sub == 'all' || m.subCategory == _sub) &&
              _dietHit(m) &&
              _stockHit(m) &&
              _searchHit(m, q))
            m
      ];
      switch (_sort) {
        case 'priceAsc':
          out.sort((a, b) => a.price.compareTo(b.price));
        case 'priceDesc':
          out.sort((a, b) => b.price.compareTo(a.price));
        default:
          out.sort((a, b) => _key(a).name.compareTo(_key(b).name));
      }
      return out;
    });
  }

  /// Live count of every filter option in one pass: each group counts what the search and the
  /// OTHER groups let through.
  ({int diet, int veg, int stock, int inStock, int cat, Map<String, int> byCat, int sub, Map<String, int> bySub})
      _counts(MenuState menu) {
    final q = _search.text.trim().toLowerCase();
    var diet = 0, veg = 0, stock = 0, inStock = 0, cat = 0, sub = 0;
    final byCat = <String, int>{}, bySub = <String, int>{};
    for (final m in menu.items) {
      if (!_searchHit(m, q)) continue;
      final c = menu.category.isEmpty || m.categoryLabel == menu.category;
      final s = _sub == 'all' || m.subCategory == _sub;
      final d = _dietHit(m);
      final a = _stockHit(m);
      if (c && s && a) {
        diet++;
        if (m.veg) veg++;
      }
      if (c && s && d) {
        stock++;
        if (m.available) inStock++;
      }
      if (s && d && a) {
        cat++;
        byCat[m.categoryLabel] = (byCat[m.categoryLabel] ?? 0) + 1;
      }
      if (c && d && a) {
        sub++;
        bySub[m.subCategory] = (bySub[m.subCategory] ?? 0) + 1;
      }
    }
    return (diet: diet, veg: veg, stock: stock, inStock: inStock, cat: cat, byCat: byCat, sub: sub, bySub: bySub);
  }

  List<FilterGroup> _filterGroups() {
    final menu = ref.read(menuProvider);
    final counts = _counts(menu);
    final subs = menu.category.isEmpty ? const <String>[] : _subCategories(menu);
    return [
      FilterGroup(
        id: 'diet',
        title: 'Food type',
        icon: Icons.eco_outlined,
        selected: {_diet},
        onSelect: (v) => setState(() => _diet = v),
        onClear: () => setState(() => _diet = ''),
        options: [
          FilterPillItem(value: '', label: 'All', count: counts.diet),
          FilterPillItem(value: 'veg', label: 'Veg', dot: AppColors.veg, count: counts.veg),
          FilterPillItem(value: 'non-veg', label: 'Non-veg', dot: AppColors.nonVeg, count: counts.diet - counts.veg),
        ],
      ),
      FilterGroup(
        id: 'stock',
        title: 'Availability',
        icon: Icons.inventory_2_outlined,
        selected: {_stock},
        onSelect: (v) => setState(() => _stock = v),
        onClear: () => setState(() => _stock = 'all'),
        options: [
          FilterPillItem(value: 'all', label: 'All', count: counts.stock),
          FilterPillItem(value: 'in', label: 'In stock', dot: AppColors.success, count: counts.inStock),
          FilterPillItem(value: 'out', label: 'Out of stock', dot: AppColors.error, count: counts.stock - counts.inStock),
        ],
      ),
      if (menu.categories.isNotEmpty)
        FilterGroup(
          id: 'cat',
          title: 'Category',
          icon: Icons.category_outlined,
          selected: {menu.category},
          onSelect: (v) {
            // A sub-category belongs to one category — drop it when the category changes.
            setState(() => _sub = 'all');
            ref.read(menuProvider.notifier).filter(category: v);
          },
          onClear: () {
            setState(() => _sub = 'all');
            ref.read(menuProvider.notifier).filter(category: '');
          },
          options: [
            FilterPillItem(value: '', label: 'All', count: counts.cat),
            for (final c in menu.categories)
              FilterPillItem(
                  value: c,
                  label: c,
                  count: counts.byCat[c] ?? 0),
          ],
        ),
      if (subs.isNotEmpty)
        FilterGroup(
          id: 'sub',
          title: 'Sub-category',
          icon: Icons.account_tree_outlined,
          selected: {_sub},
          onSelect: (v) => setState(() => _sub = v),
          onClear: () => setState(() => _sub = 'all'),
          options: [
            FilterPillItem(value: 'all', label: 'All', count: counts.sub),
            for (final s in subs) FilterPillItem(value: s, label: s, count: counts.bySub[s] ?? 0),
          ],
        ),
    ];
  }

  List<String> _subCategories(MenuState menu) {
    final seen = <String>{};
    for (final i in menu.items) {
      if (menu.category.isNotEmpty && i.categoryLabel != menu.category) continue;
      if (i.subCategory.trim().isNotEmpty) seen.add(i.subCategory);
    }
    final l = seen.toList()..sort();
    return l;
  }

  bool get _hasActiveFilters =>
      _diet.isNotEmpty ||
      _stock != 'all' ||
      _sub != 'all' ||
      _search.text.trim().isNotEmpty ||
      ref.read(menuProvider).category.isNotEmpty;

  void _clearFilters() {
    _search.clear();
    ref.read(menuProvider.notifier).filter(category: '');
    setState(() {
      _diet = '';
      _stock = 'all';
      _sub = 'all';
      _sort = 'name';
    });
  }

  @override
  Widget build(BuildContext context) {
    final menu = ref.watch(menuProvider);
    final user = ref.watch(currentUserProvider);
    final canEdit = user == null ? true : user.can(Permits.menuManagement);

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: const Text('Menu Items Catalog'),
        bottom: TabBar(controller: _tabs, tabs: [
          const Tab(text: 'Menu Items'),
          const Tab(text: 'Print Stations'),
          if (_rates) const Tab(text: 'Rate Categories'),
        ]),
        actions: [
          // Web Menu → "Stock Groups" (HSN + GST/VAT % groups, rate history, load from categories).
          if (canEdit)
            IconButton(
              icon: const Icon(Icons.local_offer_outlined),
              tooltip: 'Stock Groups',
              onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const SystemBarSafe(child: StockGroupsScreen()))),
            ),
          // Web Menu "Combos" (Tenant.comboEnabled) and "Bill Sections" (Tenant.sectionBillEnabled).
          if (canEdit && ref.watch(currentUserProvider)?.printConfig['comboEnabled'] == true)
            IconButton(
              icon: const Icon(Icons.layers_rounded),
              tooltip: 'Combos',
              onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const SystemBarSafe(child: CombosScreen()))),
            ),
          if (canEdit && ref.watch(currentUserProvider)?.printConfig['sectionBillEnabled'] == true)
            IconButton(
              icon: const Icon(Icons.view_agenda_outlined),
              tooltip: 'Bill Sections',
              onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const SystemBarSafe(child: BillSectionsScreen()))),
            ),
          if (canEdit && _tabs.index == 0)
            IconButton(
              icon: const Icon(Icons.add_rounded),
              tooltip: 'New item',
              onPressed: () => _itemEditor(context, ref, null),
            ),
        ],
      ),
      // No floating "New …" button: every tab already has its own add button in the header, and
      // the floating one covered the card actions and mislabelled itself on the other tabs.
      body: TabBarView(
        controller: _tabs,
        children: [
          // Builder: a tab is only worked out while it is on screen.
          Builder(builder: (_) => _itemsTab(menu, canEdit)),
          Builder(builder: (_) => _stationsTab(menu, canEdit)),
          if (_rates) Builder(builder: (_) => _ratesTab(menu, canEdit)),
        ],
      ),
    );
  }

  // ══ Items tab ════════════════════════════════════════════════
  Widget _itemsTab(MenuState menu, bool canEdit) {
    if (menu.loading && menu.items.isEmpty) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: const [
          CardSkeleton(height: 170),
          SizedBox(height: 12),
          CardSkeleton(height: 90),
          SizedBox(height: 12),
          CardSkeleton(height: 220),
          SizedBox(height: 12),
          CardSkeleton(height: 220),
        ],
      );
    }
    if (menu.error != null && menu.items.isEmpty) {
      return ErrorState(
          message: menu.error!, onRefresh: () => ref.read(menuProvider.notifier).load());
    }

    final items = _filtered(menu);
    final activeCount = menu.items.where((e) => e.available).length;

    return RefreshIndicator(
      onRefresh: () => ref.read(menuProvider.notifier).load(),
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(child: _hero(menu, activeCount, canEdit)),
          SliverToBoxAdapter(
            child: SearchFilterBar(
              controller: _search,
              hint: 'Search dish, category, sub-category or code…',
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              onChanged: (_) => setState(() {}),
              sheetTitle: 'Filter dishes',
              groupsBuilder: _filterGroups,
              resultLabel: () {
                final n = _filtered(ref.read(menuProvider)).length;
                return 'Show $n dish${n == 1 ? '' : 'es'}';
              },
            ),
          ),
          // Results header: count + sort + clear
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${items.length} dish${items.length == 1 ? '' : 'es'}${menu.category.isNotEmpty ? ' • ${menu.category}' : ''}',
                      style: AppText.title.copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                  if (_hasActiveFilters)
                    TextButton.icon(
                      onPressed: _clearFilters,
                      icon: const Icon(Icons.filter_alt_off_outlined, size: 16),
                      label: const Text('Clear'),
                    ),
                  PopupMenuButton<String>(
                    tooltip: 'Sort',
                    icon: const Icon(Icons.sort_rounded, color: AppColors.slate),
                    onSelected: (v) => setState(() => _sort = v),
                    itemBuilder: (_) => [
                      CheckedPopupMenuItem(
                          value: 'name',
                          checked: _sort == 'name',
                          child: const Text('Name A–Z')),
                      CheckedPopupMenuItem(
                          value: 'priceAsc',
                          checked: _sort == 'priceAsc',
                          child: const Text('Price: low to high')),
                      CheckedPopupMenuItem(
                          value: 'priceDesc',
                          checked: _sort == 'priceDesc',
                          child: const Text('Price: high to low')),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (items.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.restaurant_menu_rounded,
                title: 'No menu items found',
                subtitle: _hasActiveFilters
                    ? 'Try a different search term or clear the filters.'
                    : 'Tap “New Item” to add the first dish to the catalog.',
                actionLabel: _hasActiveFilters
                    ? 'Clear filters'
                    : (canEdit ? 'Add item' : null),
                onAction: _hasActiveFilters
                    ? _clearFilters
                    : (canEdit ? () => _itemEditor(context, ref, null) : null),
              ),
            )
          else
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
              sliver: SliverGrid(
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 12,
                  crossAxisSpacing: 12,
                  mainAxisExtent: 288,
                ),
                delegate: SliverChildBuilderDelegate(
                  (_, i) => _MenuCard(
                    item: items[i],
                    canEdit: canEdit,
                    onTap: () => _showDetail(context, ref, items[i], canEdit),
                    onEdit: () => _itemEditor(context, ref, items[i]),
                    onDelete: () => _deleteItem(context, ref, items[i]),
                  ),
                  childCount: items.length,
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _hero(MenuState menu, int activeCount, bool canEdit) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.char, Color(0xFF3A2415)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: AppColors.char.withValues(alpha: 0.30),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 46,
                height: 46,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: const Icon(Icons.restaurant_rounded,
                    color: Colors.white, size: 24),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Menu Items Catalog',
                        style: TextStyle(
                            color: Colors.white,
                            fontSize: 19,
                            fontWeight: FontWeight.w900,
                            letterSpacing: -0.3)),
                    const SizedBox(height: 2),
                    Text(
                      '${menu.items.length} dishes • prices & station routing',
                      style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.85),
                          fontSize: 12,
                          fontWeight: FontWeight.w500),
                    ),
                  ],
                ),
              ),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                        width: 7,
                        height: 7,
                        decoration: const BoxDecoration(
                            color: AppColors.success,
                            shape: BoxShape.circle)),
                    const SizedBox(width: 6),
                    Text('$activeCount live',
                        style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: AppColors.successDark)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              _heroStat('${menu.items.length}', 'Total'),
              _heroStat('$activeCount', 'In stock'),
              _heroStat('${menu.items.length - activeCount}', 'Out'),
              _heroStat('${menu.categories.length}', 'Categories'),
              const Spacer(),
              if (canEdit)
                FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: AppColors.ink,
                    minimumSize: const Size(0, 38),
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    textStyle: const TextStyle(
                        fontWeight: FontWeight.w800, fontSize: 13),
                  ),
                  onPressed: () => _itemEditor(context, ref, null),
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('New Item'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _heroStat(String value, String label) {
    return Padding(
      padding: const EdgeInsets.only(right: 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(value,
              style: const TextStyle(
                  color: Colors.white,
                  fontSize: 17,
                  fontWeight: FontWeight.w900)),
          Text(label,
              style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.75),
                  fontSize: 11,
                  fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }

  // ══ Stations / Rates tabs ═══════════════════════════════════
  Widget _stationsTab(MenuState menu, bool canEdit) {
    final categoryNames = menuCategoryLabels(menu.items);
    return RefreshIndicator(
      onRefresh: () => ref.read(menuProvider.notifier).load(),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
        itemCount: menu.stations.length + 2,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, i) {
          if (i == 0) {
            return _tabHero(
              icon: Icons.print_rounded,
              title: 'Print Stations',
              subtitle:
                  '${menu.stations.length} stations • KOT routing for kitchen printers',
              gradient: const [AppColors.char, Color(0xFF3A2415)],
              actionLabel: canEdit ? 'Add station' : null,
              onAction:
                  canEdit ? () => _stationEditor(context, ref, null) : null,
            );
          }
          if (i == menu.stations.length + 1) {
            if (!canEdit) return const SizedBox.shrink();
            // if (menu.stations.isNotEmpty)
            //   OutlinedButton.icon(
            //     onPressed: () => _assignByStockGroup(context, ref),
            //     icon: const Icon(Icons.account_tree_outlined),
            //     label: const Text('Assign by Stock Group'),
            //   ),
            return OutlinedButton.icon(
              onPressed: () => _stationEditor(context, ref, null),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add print station'),
            );
          }
          final s = menu.stations[i - 1];
          final usedBy =
              menu.items.where((m) => m.kotStationId == s.id).length;
          return Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lineSoft),
            ),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: AppColors.primarySoft,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.print_rounded,
                      color: AppColors.primaryDeep),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(s.name,
                          style: const TextStyle(
                              fontWeight: FontWeight.w800, fontSize: 15)),
                      const SizedBox(height: 2),
                      Text('Printer: ${s.printerName}',
                          style: AppText.bodySm),
                      if (s.categories.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Wrap(spacing: 4, runSpacing: 4, children: [
                            for (final c in s.categories)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                    color: AppColors.primarySoft, borderRadius: BorderRadius.circular(8)),
                                child: Text(categoryNames[c] ?? c, style: AppText.caption),
                              ),
                          ]),
                        ),
                      if (usedBy > 0)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: AppColors.canvas,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: AppColors.line),
                            ),
                            child: Text('$usedBy item${usedBy == 1 ? '' : 's'} routed',
                                style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.slate)),
                          ),
                        ),
                    ],
                  ),
                ),
                if (canEdit) ...[
                  _miniBtn(Icons.edit_outlined, AppColors.primaryDeep,
                      AppColors.primarySoft, AppColors.primaryFaint, () {
                    _stationEditor(context, ref, s);
                  }),
                  const SizedBox(width: 6),
                  _miniBtn(Icons.delete_outline_rounded, AppColors.errorDark,
                      AppColors.errorSoft, const Color(0xFFFECACA), () {
                    _deleteStation(context, ref, s);
                  }),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _ratesTab(MenuState menu, bool canEdit) {
    return RefreshIndicator(
      onRefresh: () => ref.read(menuProvider.notifier).load(),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
        itemCount: menu.rateCategories.length + 2,
        separatorBuilder: (_, __) => const SizedBox(height: 10),
        itemBuilder: (_, i) {
          if (i == 0) {
            return _tabHero(
              icon: Icons.sell_outlined,
              title: 'Rate Categories',
              subtitle:
                  '${menu.rateCategories.length} tiers • alternate pricing per customer type',
              gradient: const [AppColors.char, Color(0xFF3A2415)],
              actionLabel: canEdit ? 'Add category' : null,
              onAction:
                  canEdit ? () => _rateEditor(context, ref, null) : null,
            );
          }
          if (i == menu.rateCategories.length + 1) {
            if (!canEdit) return const SizedBox.shrink();
            return OutlinedButton.icon(
              onPressed: () => _rateEditor(context, ref, null),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add rate category'),
            );
          }
          final c = menu.rateCategories[i - 1];
          final usedBy = menu.items
              .where((m) =>
                  m.rateOptions.any((r) => r['category'] == c.id))
              .length;
          return Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.lineSoft),
            ),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: AppColors.primarySoft,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.sell_outlined,
                      color: AppColors.primaryDeep),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(c.name,
                          style: const TextStyle(
                              fontWeight: FontWeight.w800, fontSize: 15)),
                      Text(
                        usedBy == 0
                            ? 'Not used on any item yet'
                            : 'Used on $usedBy item${usedBy == 1 ? '' : 's'}',
                        style: AppText.bodySm,
                      ),
                    ],
                  ),
                ),
                if (canEdit) ...[
                  _miniBtn(Icons.edit_outlined, AppColors.primaryDeep,
                      AppColors.primarySoft, AppColors.primaryFaint, () {
                    _rateEditor(context, ref, c);
                  }),
                  const SizedBox(width: 6),
                  _miniBtn(Icons.delete_outline_rounded, AppColors.errorDark,
                      AppColors.errorSoft, const Color(0xFFFECACA), () {
                    _deleteRate(context, ref, c);
                  }),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _tabHero({
    required IconData icon,
    required String title,
    required String subtitle,
    required List<Color> gradient,
    String? actionLabel,
    VoidCallback? onAction,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
            colors: gradient,
            begin: Alignment.topLeft,
            end: Alignment.bottomRight),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        children: [
          Container(
            width: 46,
            height: 46,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.18),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(icon, color: Colors.white, size: 24),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: const TextStyle(
                        color: Colors.white,
                        fontSize: 17,
                        fontWeight: FontWeight.w900)),
                Text(subtitle,
                    style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.85),
                        fontSize: 12)),
              ],
            ),
          ),
          if (actionLabel != null)
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: Colors.white,
                foregroundColor: gradient.last,
                minimumSize: const Size(0, 36),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                textStyle: const TextStyle(
                    fontWeight: FontWeight.w800, fontSize: 12.5),
              ),
              onPressed: onAction,
              child: Text(actionLabel),
            ),
        ],
      ),
    );
  }

  Widget _miniBtn(IconData icon, Color fg, Color bg, Color border,
      VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: border),
        ),
        child: Icon(icon, size: 17, color: fg),
      ),
    );
  }

  // ══ Detail sheet ════════════════════════════════════════════
  void _showDetail(
      BuildContext context, WidgetRef ref, MenuItem item, bool canEdit) {
    final menu = ref.read(menuProvider);
    String stationName = item.kotStation;
    if (stationName.isEmpty && (item.kotStationId ?? '').isNotEmpty) {
      final st = menu.stations
          .where((s) => s.id == item.kotStationId)
          .toList();
      if (st.isNotEmpty) stationName = st.first.name;
    }
    final pc = item.portionControl;
    final pcOn = pc['enabled'] == true;
    final ingredients = pc['ingredients'] is List
        ? List<Map>.from(pc['ingredients'] as List)
        : const [];
    double totalCost = 0;
    for (final ing in ingredients) {
      final net = toDouble(ing['netQty']);
      final wast = toDouble(ing['wastagePercent']);
      final rate = toDouble(ing['purchaseRate']);
      final f = 1 - wast / 100;
      final gross = f > 0 ? net / f : net;
      totalCost += gross * rate;
    }
    totalCost = (totalCost * 100).round() / 100;
    final foodPct =
        item.price > 0 ? (totalCost / item.price * 100 * 100).round() / 100 : 0;

    showAppSheet(
      context: context,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.88,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        builder: (_, ctrl) => SingleChildScrollView(
          controller: ctrl,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Hero photo
              Stack(
                children: [
                  SizedBox(
                    height: 220,
                    width: double.infinity,
                    child: item.image.isEmpty
                        ? Container(
                            color: const Color(0xFFFFF7ED),
                            child: const Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(Icons.restaurant_rounded,
                                    size: 46, color: _terracotta),
                                SizedBox(height: 6),
                                Text('No photo',
                                    style: TextStyle(
                                        color: _terracotta,
                                        fontWeight: FontWeight.w800)),
                              ],
                            ),
                          )
                        : CachedNetworkImage(
                            imageUrl: item.image,
                            fit: BoxFit.cover,
                            width: double.infinity,
                            height: 220,
                            errorWidget: (_, __, ___) => Container(
                              color: const Color(0xFFFFF7ED),
                              child: const Icon(Icons.restaurant_rounded,
                                  size: 46, color: _terracotta),
                            ),
                          ),
                  ),
                  Container(
                    height: 220,
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        colors: [Colors.transparent, Colors.black54],
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                      ),
                    ),
                  ),
                  Positioned(
                    top: 12,
                    right: 12,
                    child: _stockGlassPill(item.available),
                  ),
                  Positioned(
                    top: 12,
                    left: 12,
                    child: GestureDetector(
                      onTap: () => Navigator.of(ctx).pop(),
                      child: Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.4),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(Icons.close_rounded,
                            color: Colors.white, size: 20),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 20,
                    right: 20,
                    bottom: 14,
                    child: Row(
                      children: [
                        DietMark(item.dietaryType),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(item.name,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 22,
                                  fontWeight: FontWeight.w900,
                                  height: 1.15)),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(inr0(item.price),
                            style: const TextStyle(
                                fontSize: 26,
                                fontWeight: FontWeight.w900,
                                color: AppColors.inkDark,
                                letterSpacing: -0.5)),
                        const Spacer(),
                        _metaChip(Icons.schedule_rounded,
                            item.prepTimeLabel.isEmpty ? '—' : item.prepTimeLabel),
                        if (item.itemCode.isNotEmpty) ...[
                          const SizedBox(width: 6),
                          _metaChip(Icons.tag_rounded, '#${item.itemCode}'),
                        ],
                      ],
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        if (item.categoryLabel.isNotEmpty)
                          _tag(item.categoryLabel, const Color(0xFFF1F5F9),
                              AppColors.slate),
                        if (item.subCategory.isNotEmpty)
                          _tag(item.subCategory, const Color(0xFFFFF7ED),
                              const Color(0xFFC2410C)),
                        if (item.shortName.isNotEmpty)
                          _tag('KOT: ${item.shortName}',
                              const Color(0xFFEFF6FF), const Color(0xFF1D4ED8)),
                        if (item.uom.isNotEmpty)
                          _tag(item.uom, const Color(0xFFF5F3FF),
                              const Color(0xFF7C3AED)),
                        StatusChip(
                            item.available ? 'Available' : 'Out of stock'),
                      ],
                    ),
                    if (item.description.trim().isNotEmpty) ...[
                      const SizedBox(height: 14),
                      _sectionCard('Recipe & notes', Icons.notes_rounded,
                          Text(item.description, style: AppText.body)),
                    ],
                    const SizedBox(height: 12),
                    _sectionCard(
                      'Kitchen & tax',
                      Icons.kitchen_rounded,
                      Column(
                        children: [
                          _kv('KOT station',
                              stationName.isEmpty ? 'Default printer' : stationName),
                          _kv('HSN code',
                              item.hsn.isEmpty ? '—' : item.hsn),
                          if (item.uomConversions.isNotEmpty)
                            _kv(
                                'Alt UOMs',
                                item.uomConversions
                                    .map((c) =>
                                        '${c['label']} (×${c['factor']})')
                                    .join(', ')),
                        ],
                      ),
                    ),
                    if (item.rateOptions.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      _sectionCard(
                        'Alternate rates',
                        Icons.sell_outlined,
                        Column(
                          children: [
                            for (final r in item.rateOptions)
                              _kv(
                                _rateName(menu, (r['category'] ?? '').toString(),
                                    (r['categoryName'] ?? '').toString()),
                                inr0(toDouble(r['price'])),
                              ),
                          ],
                        ),
                      ),
                    ],
                    if (pcOn) ...[
                      const SizedBox(height: 12),
                      _sectionCard(
                        'Recipe costing',
                        Icons.calculate_outlined,
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if ((pc['recipeCode'] ?? '').toString().isNotEmpty)
                              _kv('Recipe code',
                                  (pc['recipeCode'] ?? '').toString()),
                            _kv('Ingredients', '${ingredients.length} lines'),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                _costChip('Cost ${inr(totalCost)}',
                                    const Color(0xFFFFF7ED), _terracottaDark),
                                _costChip('Food $foodPct%',
                                    const Color(0xFFFEF3C7), AppColors.warningDark),
                                _costChip(
                                    'Profit ${inr(item.price - totalCost)}',
                                    const Color(0xFFF0FDF4),
                                    AppColors.successDark),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    if (canEdit)
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () {
                                Navigator.of(ctx).pop();
                                _itemEditor(context, ref, item);
                              },
                              icon: const Icon(Icons.edit_outlined, size: 18),
                              label: const Text('Edit'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(
                                backgroundColor: AppColors.ink,
                              ),
                              onPressed: () async {
                                try {
                                  await ref
                                      .read(menuProvider.notifier)
                                      .toggleStock(item);
                                  if (ctx.mounted) Navigator.of(ctx).pop();
                                } catch (e) {
                                  if (ctx.mounted) {
                                    showAppSnack(ctx, errorMessage(e),
                                        error: true);
                                  }
                                }
                              },
                              icon: Icon(
                                  item.available
                                      ? Icons.remove_circle_outline_rounded
                                      : Icons.check_circle_outline_rounded,
                                  size: 18),
                              label: Text(item.available
                                  ? 'Mark out'
                                  : 'Mark in stock'),
                            ),
                          ),
                        ],
                      ),
                    if (canEdit) ...[
                      const SizedBox(height: 10),
                      TextButton.icon(
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          _deleteItem(context, ref, item);
                        },
                        icon: const Icon(Icons.delete_outline_rounded,
                            size: 18, color: AppColors.errorDark),
                        label: const Text('Remove from menu',
                            style: TextStyle(color: AppColors.errorDark)),
                      ),
                    ],
                    const SizedBox(height: 12),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _rateName(MenuState menu, String id, String fallback) {
    for (final c in menu.rateCategories) {
      if (c.id == id) return c.name;
    }
    return fallback.isNotEmpty ? fallback : 'Rate';
  }

  Widget _metaChip(IconData icon, String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.canvas,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.line),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: AppColors.muted),
          const SizedBox(width: 5),
          Text(text,
              style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: AppColors.slate)),
        ],
      ),
    );
  }

  Widget _tag(String text, Color bg, Color fg) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: fg.withValues(alpha: 0.25)),
      ),
      child: Text(text,
          style: TextStyle(
              fontSize: 12, fontWeight: FontWeight.w800, color: fg)),
    );
  }

  Widget _costChip(String text, Color bg, Color fg) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: fg.withValues(alpha: 0.3)),
      ),
      child: Text(text,
          style: TextStyle(
              fontSize: 12, fontWeight: FontWeight.w800, color: fg)),
    );
  }

  Widget _sectionCard(String title, IconData icon, Widget body) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 16, color: _terracotta),
              const SizedBox(width: 6),
              Text(title.toUpperCase(),
                  style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.6,
                      color: _terracotta)),
            ],
          ),
          const SizedBox(height: 10),
          body,
        ],
      ),
    );
  }

  Widget _kv(String k, String v) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        children: [
          Expanded(
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 13, color: AppColors.muted))),
          const SizedBox(width: 12),
          Flexible(
            child: Text(v,
                textAlign: TextAlign.right,
                style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: AppColors.ink)),
          ),
        ],
      ),
    );
  }

  Widget _stockGlassPill(bool inStock) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.95),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
            color: inStock
                ? const Color(0xFF86EFAC)
                : const Color(0xFFFECACA)),
        boxShadow: const [
          BoxShadow(color: Colors.black26, blurRadius: 8, offset: Offset(0, 2))
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 7,
            height: 7,
            decoration: BoxDecoration(
              color: inStock ? AppColors.veg : AppColors.nonVeg,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Text(inStock ? 'IN STOCK' : 'OUT OF STOCK',
              style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 0.5,
                  color: inStock
                      ? AppColors.successDark
                      : AppColors.errorDark)),
        ],
      ),
    );
  }

  // ══ Delete ══════════════════════════════════════════════════
  Future<void> _deleteItem(
      BuildContext context, WidgetRef ref, MenuItem item) async {
    final ok = await confirmDialog(context,
        title: 'Remove Menu Item',
        message:
            'Remove "${item.name}" from the menu? This action cannot be undone.',
        confirmLabel: 'Remove',
        danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteMenuItem(item.id);
      ref.read(menuProvider.notifier).remove(item.id);
      if (context.mounted) {
        showAppSnack(context, '"${item.name}" removed from menu');
      }
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _deleteStation(
      BuildContext context, WidgetRef ref, PrintStation s) async {
    final usedBy = ref
        .read(menuProvider)
        .items
        .where((m) => m.kotStationId == s.id)
        .length;
    final ok = await confirmDialog(context,
        title: 'Remove Print Station',
        message: usedBy > 0
            ? '"${s.name}" routes $usedBy item${usedBy == 1 ? '' : 's'}. Remove it anyway? Those items fall back to the default printer.'
            : 'Remove "${s.name}" print station?',
        confirmLabel: 'Remove',
        danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteStation(s.id);
      await ref.read(menuProvider.notifier).load();
      if (context.mounted) showAppSnack(context, '"${s.name}" station removed');
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _deleteRate(
      BuildContext context, WidgetRef ref, RateCategory c) async {
    final ok = await confirmDialog(context,
        title: 'Remove Rate Category',
        message: 'Remove "${c.name}" rate category?',
        confirmLabel: 'Remove',
        danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteRateCategory(c.id);
      await ref.read(menuProvider.notifier).load();
      if (context.mounted) showAppSnack(context, '"${c.name}" category removed');
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  /// "Beverage · HSN 2202 · GST 12%" — name, HSN and the rate in force today.
  String _groupLabel(Map<String, dynamic> g) {
    final now = DateTime.now();
    Map? cur;
    DateTime? at;
    for (final r in (g['rateHistory'] as List? ?? const [])) {
      if (r is! Map) continue;
      final d = DateTime.tryParse((r['effectiveFrom'] ?? '').toString());
      if (d == null || d.isAfter(now)) continue;
      if (at == null || d.isAfter(at)) {
        cur = r;
        at = d;
      }
    }
    final hsn = (g['hsn'] ?? '').toString();
    return [
      (g['name'] ?? '').toString(),
      if (hsn.isNotEmpty) 'HSN $hsn',
      if (cur != null) '${(g['taxType'] ?? 'GST')} ${cur['rate']}%',
    ].join(' · ');
  }

  // ══ Create / edit editor ════════════════════════════════════
  void _itemEditor(BuildContext context, WidgetRef ref, MenuItem? m) {
    final pc = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    final user = ref.read(currentUserProvider);
    final kotShortNameOn = pc['kotShortNameEnabled'] == true;
    final itemCodeOn = pc['itemCodeEnabled'] == true;
    // Web Menu.jsx uomFeatureEnabled = isSweetShop || printConfig.itemUomEnabled (explicit module
    // match — an empty module list must not switch UOM on for everyone).
    final uomOn = pc['itemUomEnabled'] == true || (user?.modules.contains('sweet-shop') ?? false);
    final ratesOn = pc['rateOptionsEnabled'] == true;
    final portionOn = user == null || user.hasModule('portion-control');
    // Web `modules.includes('bar-module')` — the server folds Tenant.barModuleEnabled into modules
    // (tenantResolver.js); there is no printConfig flag for it.
    final barOn = user?.modules.contains(Modules.barModule) ?? false;
    final menu = ref.read(menuProvider);
    // Bar Module + effective-dated tax groups (2026-11-23).
    bool liquor = m?.isLiquor ?? false;
    // "Bar Item" (module `bar-inventory`, 2026-11-27): the item's sizes become bar lines linked to bar
    // stock. With it on: Liquor Item is on and locked, Veg/Non-Veg is hidden (2026-11-29); with
    // Bar Sub Category on, Prep Time and the Selling Price are locked too (2026-11-30).
    final barInvOn = user?.modules.contains(Modules.barInventory) ?? false;
    final barSubOn = pc['barSubCategoryEnabled'] == true;
    final bar = BarLinkDraft();
    void Function(void Function())? rebuildBar;
    if (barInvOn) {
      final api = ref.read(restaurantRepoProvider).api;
      api.get('/api/v1/bar-inventory/items', decode: (j) => j is List ? j : const []).then((rows) {
        bar.barItems = [
          for (final r in rows)
            if (r is Map && r['active'] != false) Map<String, dynamic>.from(r)
        ];
        rebuildBar?.call(() {});
      }).catchError((Object _) {});
      if (m != null) {
        bar.ready = false;
        api.get('/api/v1/bar-inventory/links', decode: (j) => j is List ? j : const []).then((rows) {
          final links = [
            for (final r in rows)
              if (r is Map && (r['menuItem'] is Map ? r['menuItem']['_id'] : r['menuItem']).toString() == m.id)
                Map<String, dynamic>.from(r)
          ];
          final names = {for (final c in menu.rateCategories) c.id: c.name};
          bar.load([
            for (final r in m.rateOptions)
              if ((r['category'] ?? '').toString().isNotEmpty)
                (name: names[r['category'].toString()] ?? rateOptionLabel(r), price: '${r['price'] ?? ''}')
          ], links);
          // An item that already had bar links gets Liquor Item on (web editBarOn effect).
          if (bar.on) liquor = true;
          rebuildBar?.call(() {});
        }).catchError((Object _) {
          bar.ready = true;
          rebuildBar?.call(() {});
        });
      }
    }
    String? stockGroup =
        (m?.stockGroup ?? '').isEmpty ? null : m!.stockGroup;
    List<Map<String, dynamic>> stockGroups = const [];
    void Function(void Function())? rebuildGroups;
    ref.read(restaurantRepoProvider).stockGroups().then((rows) {
      stockGroups = rows;
      rebuildGroups?.call(() {});
    }).catchError((_) {});
    // Bar Module: a rate tier deducts a real Liquor Item (web `liquorStockItems`).
    List<Map<String, dynamic>> liquorItems = const [];
    if (barOn) {
      ref.read(restaurantRepoProvider).masterEntries('stock-items').then((rows) {
        liquorItems = rows.where((r) => r['isLiquor'] == true).toList();
        rebuildGroups?.call(() {});
      }).catchError((_) {});
    }

    final name = TextEditingController(text: m?.name ?? '');
    final shortName = TextEditingController(text: m?.shortName ?? '');
    final itemCode = TextEditingController(text: m?.itemCode ?? '');
    final desc = TextEditingController(text: m?.description ?? '');
    final price = TextEditingController(text: m != null ? '${m.price}' : '');
    final category = TextEditingController(text: m?.categoryLabel ?? '');
    final subCat = TextEditingController(text: m?.subCategory ?? '');
    final prep = TextEditingController(
        text: m?.prepTimeLabel.replaceAll(RegExp(r'[^0-9]'), '') ?? '');
    final hsn = TextEditingController(text: m?.hsn ?? '');
    final uom = TextEditingController(text: m?.uom ?? '');
    String diet = m?.dietaryType ?? 'veg';
    String? station = m?.kotStationId;
    if (station != null && !menu.stations.any((s) => s.id == station)) {
      station = null;
    }
    bool decimalQty = m?.allowDecimalQty ?? false;

    // Rate rows
    final rates = <Map<String, dynamic>>[
      for (final r in (m?.rateOptions ?? const <Map<String, dynamic>>[]))
        {
          'category': (r['category'] ?? '').toString(),
          'ctl': TextEditingController(text: '${r['price'] ?? ''}'),
          'stockItem': TextEditingController(
              text: (r['stockItem'] ?? '').toString()),
          'stockItemName': (r['stockItemName'] ?? '').toString(),
          'consumeQty': TextEditingController(
              text: _numStr(r['consumeQty'])),
        }
    ];
    // UOM conversions (label + natural units per base)
    final convs = <Map<String, TextEditingController>>[
      for (final c in (m?.uomConversions ?? const []))
        {
          'label': TextEditingController(text: (c['label'] ?? '').toString()),
          'units': TextEditingController(
              text: (c['factor'] is num && (c['factor'] as num) > 0)
                  ? _trimNum(1 / (c['factor'] as num).toDouble())
                  : ''),
        }
    ];
    // Portion control
    final rawPc = m?.portionControl ?? const {};
    bool pcEnabled = rawPc['enabled'] == true;
    final recipeCode =
        TextEditingController(text: (rawPc['recipeCode'] ?? '').toString());
    final serving =
        TextEditingController(text: _numStr(rawPc['servingSizeGm']));
    final yieldPct = TextEditingController(text: _numStr(rawPc['yieldPercent']));
    final applicable = <String>[
      if (rawPc['applicableFor'] is List)
        for (final e in rawPc['applicableFor'] as List) e.toString()
    ];
    final ings = <Map<String, TextEditingController>>[
      if (rawPc['ingredients'] is List)
        for (final e in rawPc['ingredients'] as List)
          if (e is Map)
            {
              'name': TextEditingController(text: (e['name'] ?? '').toString()),
              'unit': TextEditingController(text: (e['unit'] ?? '').toString()),
              'net': TextEditingController(text: _numStr(e['netQty'])),
              'wastage': TextEditingController(text: _numStr(e['wastagePercent'])),
              'rate': TextEditingController(text: _numStr(e['purchaseRate'])),
            }
    ];

    String? photoUrl = (m?.image ?? '').isEmpty ? null : m!.image;
    String? photoAssetId;
    bool photoRemoved = false;
    String? pickedPath;
    bool saving = false;
    bool uploadingPhoto = false;
    List<Map<String, dynamic>> ingRates = const [];

    // Load ingredient purchase history for auto-fill (no-op when gated off).
    if (portionOn) {
      ref.read(restaurantRepoProvider).ingredientRates().then((v) {
        ingRates = v;
      }, onError: (_) {});
    }

    Widget lbl(String t, {bool req = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 5, top: 14),
          child: RichText(
            text: TextSpan(
              text: t,
              style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.4,
                  color: AppColors.slate),
              children: req
                  ? const [
                      TextSpan(
                          text: ' *',
                          style: TextStyle(color: _terracotta))
                    ]
                  : null,
            ),
          ),
        );

    Widget section(String title, IconData icon, List<Widget> children) {
      return Container(
        margin: const EdgeInsets.only(top: 14),
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: AppColors.line),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 8,
                  height: 8,
                  decoration: const BoxDecoration(
                      color: _terracotta, shape: BoxShape.circle),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(title.toUpperCase(),
                      style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.6,
                          color: _terracotta)),
                ),
                Icon(icon, size: 18, color: AppColors.muted),
              ],
            ),
            const SizedBox(height: 4),
            ...children,
          ],
        ),
      );
    }

    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          rebuildGroups = setS;
          rebuildBar = setS;
          double pcTotal() {
            double t = 0;
            for (final g in ings) {
              final net = double.tryParse(g['net']!.text) ?? 0;
              final w = double.tryParse(g['wastage']!.text) ?? 0;
              final r = double.tryParse(g['rate']!.text) ?? 0;
              final f = 1 - w / 100;
              t += (f > 0 ? net / f : net) * r;
            }
            return (t * 100).round() / 100;
          }

          Future<void> pickPhoto(ImageSource src) async {
            try {
              final f = await ImagePicker()
                  .pickImage(source: src, maxWidth: 1200, imageQuality: 82);
              if (f == null) return;
              setS(() {
                pickedPath = f.path;
                photoRemoved = false;
              });
            } catch (e) {
              if (ctx.mounted) {
                showAppSnack(ctx, errorMessage(e), error: true);
              }
            }
          }

          Future<void> save() async {
            // Bar Item: the first bar rate is the Selling Price (web firstPrice).
            if (bar.on && ratesOn && bar.lines.isNotEmpty && (barSubOn || price.text.trim().isEmpty)) {
              final first = bar.lines.first.price.trim();
              if (first.isNotEmpty) price.text = first;
            }
            final barProblem = bar.problem(withRates: ratesOn, menuName: name.text);
            if (barProblem.isNotEmpty) {
              showAppSnack(ctx, barProblem, error: true);
              return;
            }
            if (barInvOn && !bar.ready) {
              showAppSnack(ctx, 'Loading the bar item links — try again in a moment.', error: true);
              return;
            }
            final p = double.tryParse(price.text);
            if (name.text.trim().isEmpty ||
                category.text.trim().isEmpty ||
                subCat.text.trim().isEmpty ||
                prep.text.trim().isEmpty ||
                p == null ||
                p <= 0) {
              showAppSnack(ctx,
                  'Name, Category, Sub Category, Price and Prep Time are required',
                  error: true);
              return;
            }
            setS(() => saving = true);
            try {
              final repo = ref.read(restaurantRepoProvider);
              // Upload photo first (web parity: imageAssetIds payload).
              String? assetId = photoAssetId;
              if (pickedPath != null) {
                setS(() => uploadingPhoto = true);
                final up = await repo.uploadMenuImage(pickedPath!);
                assetId = up['id']!.isEmpty ? null : up['id'];
                if ((up['url'] ?? '').isNotEmpty) photoUrl = up['url'];
                setS(() => uploadingPhoto = false);
              }
              final cat = category.text.trim();
              // Bar Item: missing rate names are created first (web prepare()).
              final barPrepared = bar.on
                  ? await bar.prepare(repo, withRates: ratesOn, menuName: name.text.trim())
                  : const <({String label, String category, String use, String qty, String price})>[];
              final body = <String, dynamic>{
                'name': name.text.trim(),
                'shortName': shortName.text.trim(),
                'itemCode': itemCode.text.trim(),
                'description': desc.text.trim(),
                'category': _slug(cat),
                'categoryLabel': cat,
                'subCategory': subCat.text.trim(),
                'dietaryType': diet,
                'price': p,
                'prepTime': prep.text.trim(),
                'hsn': hsn.text.trim(),
                'kotStation': station,
                // Always sent (web): an omitted flag / link would be reset by the server.
                // A Bar Item is always a Liquor Item (web 2026-11-29).
                'isLiquor': liquor || bar.on,
                // Always sent (web): null is how a removed Stock Group is saved.
                'stockGroup': stockGroup,
                'rateOptions': bar.on && ratesOn
                    ? [
                        for (final t in barPrepared)
                          {'category': t.category, 'price': double.tryParse(t.price) ?? 0, 'stockItem': null, 'consumeQty': 0}
                      ]
                    : [
                  for (final r in rates)
                    if ((r['category'] as String).isNotEmpty &&
                        (r['ctl'] as TextEditingController).text.trim().isNotEmpty)
                      {
                        'category': r['category'],
                        'price': double.tryParse(
                                (r['ctl'] as TextEditingController).text) ??
                            0,
                        'stockItem': (r['stockItem'] as TextEditingController).text.trim().isEmpty
                            ? null
                            : (r['stockItem'] as TextEditingController).text.trim(),
                        'consumeQty': double.tryParse(
                                (r['consumeQty'] as TextEditingController).text) ??
                            0,
                      }
                ],
                // Web: an edit also sends a BLANK unit (that is how it is removed); a new item only a filled one.
                if (uomOn && (m != null || uom.text.trim().isNotEmpty)) ...{
                  'uom': uom.text.trim(),
                  'allowDecimalQty': decimalQty,
                  'uomConversions': [
                    for (final c in convs)
                      if (c['label']!.text.trim().isNotEmpty &&
                          (double.tryParse(c['units']!.text) ?? 0) > 0)
                        {
                          'label': c['label']!.text.trim(),
                          'factor': 1 /
                              (double.tryParse(c['units']!.text) ?? 1),
                        }
                  ],
                },
                if (portionOn)
                  'portionControl': {
                    'enabled': pcEnabled,
                    'recipeCode': recipeCode.text.trim(),
                    'servingSizeGm': double.tryParse(serving.text) ?? 0,
                    'yieldPercent': double.tryParse(yieldPct.text) ?? 0,
                    'applicableFor': applicable,
                    'ingredients': [
                      for (final g in ings)
                        if (g['name']!.text.trim().isNotEmpty)
                          {
                            'name': g['name']!.text.trim(),
                            'unit': g['unit']!.text.trim(),
                            'netQty':
                                double.tryParse(g['net']!.text) ?? 0,
                            'wastagePercent':
                                double.tryParse(g['wastage']!.text) ?? 0,
                            'purchaseRate':
                                double.tryParse(g['rate']!.text) ?? 0,
                          }
                    ],
                  },
                if (m == null) 'status': 'available',
              };
              if (pickedPath != null && assetId != null) {
                body['imageAssetIds'] = [assetId];
              } else if (m != null && photoRemoved) {
                body['imageAssetIds'] = [];
              }
              if (m == null) {
                final saved = await repo.createMenuItem(body);
                ref.read(menuProvider.notifier).upsert(saved);
                if (bar.on) await bar.save(repo, saved.id, barPrepared, menuName: name.text.trim());
                if (ctx.mounted) {
                  showAppSnack(ctx, '"${name.text.trim()}" added to menu');
                }
              } else {
                ref
                    .read(menuProvider.notifier)
                    .upsert(await repo.updateMenuItem(m.id, body));
                // Saves new links (from now on) and removes links of rates no longer listed, or all
                // of them when Bar Item was switched off.
                if (barInvOn && (bar.on || bar.existing.isNotEmpty)) {
                  await bar.save(repo, m.id, barPrepared, menuName: name.text.trim());
                }
                if (ctx.mounted) {
                  showAppSnack(
                      ctx, '"${name.text.trim()}" updated successfully');
                }
              }
              if (ctx.mounted) Navigator.of(ctx).pop();
            } catch (e) {
              if (ctx.mounted) showAppSnack(ctx, errorMessage(e), error: true);
            } finally {
              if (ctx.mounted) {
                setS(() {
                  saving = false;
                  uploadingPhoto = false;
                });
              }
            }
          }

          final total = pcEnabled ? pcTotal() : 0.0;
          final sellP = double.tryParse(price.text) ?? 0;

          return Padding(
            padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 8,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 110,
                      height: 110,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(24),
                        border: Border.all(color: const Color(0xFFFCDCD5)),
                        color: const Color(0xFFFFF7ED),
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(23),
                        child: pickedPath != null
                            ? Image.file(File(pickedPath!),
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) =>
                                    const Icon(Icons.image_rounded,
                                        size: 40, color: _terracotta))
                            : (photoUrl != null && !photoRemoved)
                                ? CachedNetworkImage(
                                    imageUrl: photoUrl!,
                                    fit: BoxFit.cover,
                                    errorWidget: (_, __, ___) => const Icon(
                                        Icons.restaurant_rounded,
                                        size: 40,
                                        color: _terracotta),
                                  )
                                : const Icon(Icons.restaurant_rounded,
                                    size: 40, color: _terracotta),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      TextButton.icon(
                        onPressed: uploadingPhoto
                            ? null
                            : () => pickPhoto(ImageSource.gallery),
                        icon: const Icon(Icons.photo_library_outlined,
                            size: 17),
                        label: Text(pickedPath != null || photoUrl != null
                            ? 'Change photo'
                            : 'Add photo'),
                      ),
                      TextButton.icon(
                        onPressed: uploadingPhoto
                            ? null
                            : () => pickPhoto(ImageSource.camera),
                        icon:
                            const Icon(Icons.photo_camera_outlined, size: 17),
                        label: const Text('Camera'),
                      ),
                      if (pickedPath != null ||
                          (photoUrl != null && !photoRemoved))
                        TextButton(
                          onPressed: () => setS(() {
                            pickedPath = null;
                            photoRemoved = true;
                            if (pickedPath == null) photoUrl = null;
                          }),
                          child: const Text('Remove',
                              style:
                                  TextStyle(color: AppColors.errorDark)),
                        ),
                    ],
                  ),
                  if (uploadingPhoto)
                    const LinearProgressIndicator(minHeight: 3),
                  Text(
                    m == null ? 'Create New Menu Item' : 'Edit Menu Item',
                    style: AppText.h2,
                    textAlign: TextAlign.center,
                  ),
                  Text(
                    'Pricing, dietary tags, kitchen routing & recipe costing',
                    style: AppText.caption,
                    textAlign: TextAlign.center,
                  ),
                  section('Item identity', Icons.badge_outlined, [
                    lbl('Dish / beverage name', req: true),
                    TextField(
                        controller: name,
                        textCapitalization: TextCapitalization.words,
                        decoration: const InputDecoration(
                            hintText: 'e.g. Crispy Corn Salt & Pepper')),
                    if (kotShortNameOn) ...[
                      lbl('KOT short code'),
                      TextField(
                          controller: shortName,
                          maxLength: 20,
                          decoration: const InputDecoration(
                              hintText: 'e.g. CCSP')),
                    ],
                    if (itemCodeOn) ...[
                      lbl('Item SKU / code'),
                      TextField(
                          controller: itemCode,
                          maxLength: 20,
                          decoration: const InputDecoration(
                              hintText: 'e.g. 104')),
                    ],
                    lbl('Recipe description & allergens'),
                    TextField(
                        controller: desc,
                        maxLines: 3,
                        decoration: const InputDecoration(
                            hintText:
                                'Spices, taste profile, gluten / nut alerts…')),
                  ]),
                  section('Category & diet', Icons.category_outlined, [
                    // Liquor is not veg / non-veg classified: the selector is absent for a Bar Item.
                    if (!bar.on) ...[
                    lbl('Dietary type'),
                    Row(
                      children: [
                        Expanded(
                            child: _dietCard('Veg', 'veg', diet,
                                AppColors.veg, () => setS(() => diet = 'veg'))),
                        const SizedBox(width: 10),
                        Expanded(
                            child: _dietCard('Non-veg', 'non-veg', diet,
                                AppColors.nonVeg, () => setS(() => diet = 'non-veg'))),
                      ],
                    ),
                    ],
                    lbl('Main category', req: true),
                    TextField(
                        controller: category,
                        textCapitalization: TextCapitalization.words,
                        decoration: const InputDecoration(
                            hintText: 'e.g. Bakery')),
                    if (menu.categories.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          for (final c in menu.categories)
                            GestureDetector(
                              onTap: () => setS(() => category.text =
                                  category.text.trim() == c ? '' : c),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: category.text.trim() == c
                                      ? const Color(0xFFFFF1EE)
                                      : Colors.white,
                                  borderRadius: BorderRadius.circular(9),
                                  border: Border.all(
                                      color: category.text.trim() == c
                                          ? _terracotta
                                          : AppColors.line),
                                ),
                                child: Text(c,
                                    style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: category.text.trim() == c
                                            ? _terracottaDark
                                            : AppColors.slate)),
                              ),
                            ),
                        ],
                      ),
                    ],
                    lbl('Sub category', req: true),
                    TextField(
                        controller: subCat,
                        textCapitalization: TextCapitalization.words,
                        decoration: const InputDecoration(
                            hintText: 'e.g. Specials')),
                  ]),
                  section('Pricing & kitchen', Icons.kitchen_outlined, [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              lbl('Price (₹)', req: true),
                              TextField(
                                controller: price,
                                // Bar Sub Category: the Selling Price follows the first bar rate.
                                readOnly: barSubOn && bar.on && ratesOn,
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                        decimal: true),
                                onChanged: (_) => setS(() {}),
                                decoration: const InputDecoration(
                                    hintText: '250', prefixText: '₹ '),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              lbl('Prep mins', req: true),
                              TextField(
                                controller: prep,
                                // Bar Sub Category: Prep Time is locked for a Bar Item (filled with 1).
                                readOnly: barSubOn && bar.on,
                                keyboardType: TextInputType.number,
                                decoration: const InputDecoration(
                                    hintText: '15',
                                    prefixIcon: Icon(
                                        Icons.schedule_rounded,
                                        size: 18)),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    lbl('HSN / tax code'),
                    TextField(
                        controller: hsn,
                        // Web: manual HSN is disabled once a Stock Group is chosen — the group's HSN
                        // and GST/VAT rate (effective-dated) drive the item's tax instead.
                        enabled: stockGroup == null,
                        decoration: InputDecoration(
                            hintText: 'e.g. 996331',
                            helperText: stockGroup == null ? null : 'Taken from the Stock Group below')),
                    if (menu.stations.isNotEmpty) ...[
                      lbl('KOT print station'),
                      DropdownButtonFormField<String?>(
                        key: ValueKey('station-$station'),
                        initialValue: station,
                        isExpanded: true,
                        items: [
                          const DropdownMenuItem<String?>(
                              value: null,
                              child: Text('Default printer')),
                          for (final s in menu.stations)
                            DropdownMenuItem<String?>(
                                value: s.id, child: Text(s.name)),
                        ],
                        onChanged: (v) => setS(() => station = v),
                      ),
                    ],
                    // Web: always offered ("Stock Group (HSN + GST/VAT %)"), "Not assigned — use manual
                    // HSN above" is the empty choice.
                    lbl('Stock Group (HSN + GST/VAT %)'),
                    DropdownButtonFormField<String?>(
                      key: ValueKey('stockgroup-$stockGroup-${stockGroups.length}'),
                      initialValue: stockGroups.any((g) => (g['_id'] ?? g['id'] ?? g['name']).toString() == stockGroup)
                          ? stockGroup
                          : null,
                      isExpanded: true,
                      items: [
                        const DropdownMenuItem<String?>(
                            value: null, child: Text('Not assigned — use manual HSN above')),
                        for (final g in stockGroups)
                          DropdownMenuItem<String?>(
                              value: (g['_id'] ?? g['id'] ?? g['name']).toString(),
                              child: Text(_groupLabel(g), overflow: TextOverflow.ellipsis)),
                      ],
                      onChanged: (v) => setS(() => stockGroup = v),
                    ),
                    if (stockGroups.isEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text('No stock groups yet — create them from the Stock Groups button (tag icon) on the Menu screen.',
                            style: AppText.caption),
                      ),
                    if (barOn)
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Liquor item'),
                        // Web 2026-11-29: Bar Item on turns Liquor Item on and locks it.
                        subtitle: Text(bar.on
                            ? 'On for every Bar Item — turn Bar Item off to change it'
                            : 'Tracked in Bar Stock & Excise reports'),
                        value: liquor || bar.on,
                        onChanged: bar.on ? null : (v) => setS(() => liquor = v),
                      ),
                  ]),
                  if (barInvOn)
                    section('Bar Item (stock)', Icons.liquor_rounded, [
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Bar Item'),
                        subtitle: Text(!bar.ready
                            ? 'Loading this item’s bar links…'
                            : 'Each sale takes ML or bottles from Bar Inventory stock'),
                        value: bar.on,
                        onChanged: !bar.ready
                            ? null
                            : (v) => setS(() {
                                  if (v) {
                                    bar.turnOn([
                                      for (final r in rates)
                                        (category: r['category'] as String, price: (r['ctl'] as TextEditingController).text.trim())
                                    ], {for (final c in menu.rateCategories) c.id: c.name});
                                    liquor = true;
                                    // Web BarStockSection fill: category Bar, sub category Liquor, prep 1.
                                    if (category.text.trim().isEmpty) category.text = 'Bar';
                                    if (subCat.text.trim().isEmpty) subCat.text = 'Liquor';
                                    if (prep.text.trim().isEmpty || barSubOn) prep.text = '1';
                                    if (ratesOn && pc['hideNormalPriceWithRateOptionsEnabled'] != true) {
                                      showAppSnack(ctx,
                                          'Tip: turn on "Hide Normal Price (Rate Options)" so only the bar sizes are offered.');
                                    }
                                  } else {
                                    bar.on = false;
                                  }
                                }),
                      ),
                      if (bar.on) ...[
                        DropdownButtonFormField<String>(
                          key: ValueKey('baritem-${bar.barItem}-${bar.barItems.length}'),
                          initialValue: bar.barItem == barNewItem || bar.chosen != null ? bar.barItem : barNewItem,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Stock item'),
                          items: [
                            const DropdownMenuItem(value: barNewItem, child: Text('New bar item (name follows the menu item)')),
                            for (final i in bar.barItems)
                              DropdownMenuItem(
                                  value: i['_id'].toString(),
                                  child: Text('${i['name']} (${numQty(toDouble(i['bottleSizeMl']))} ml)',
                                      overflow: TextOverflow.ellipsis)),
                          ],
                          onChanged: (v) => setS(() => bar.barItem = v ?? barNewItem),
                        ),
                        if (bar.chosen == null) ...[
                          const SizedBox(height: 8),
                          Row(children: [
                            Expanded(
                              child: TextFormField(
                                key: ValueKey('barname-${bar.ownName == null}'),
                                initialValue: bar.stockName(name.text),
                                onChanged: (v) => bar.ownName = v,
                                decoration: const InputDecoration(labelText: 'Stock name'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            SizedBox(
                              width: 110,
                              child: TextFormField(
                                initialValue: bar.bottleSize,
                                keyboardType: TextInputType.number,
                                onChanged: (v) => setS(() => bar.bottleSize = v),
                                decoration: const InputDecoration(labelText: 'Bottle ML'),
                              ),
                            ),
                          ]),
                        ],
                        if (ratesOn) ...[
                          for (var i = 0; i < bar.lines.length; i++)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: Column(children: [
                                Row(children: [
                                  Expanded(
                                    flex: 3,
                                    child: DropdownButtonFormField<String>(
                                      key: ValueKey('barsize-$i-${bar.lines[i].size}'),
                                      initialValue: bar.lines[i].size,
                                      isExpanded: true,
                                      decoration: const InputDecoration(labelText: 'One sale takes', isDense: true),
                                      items: [
                                        for (final s in barSizes) DropdownMenuItem(value: s.$1, child: Text(s.$2)),
                                        const DropdownMenuItem(value: barOther, child: Text('Other')),
                                      ],
                                      onChanged: (v) => setS(() => bar.lines[i].size = v ?? '30'),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    flex: 2,
                                    child: TextFormField(
                                      initialValue: bar.lines[i].price,
                                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                      onChanged: (v) {
                                        bar.lines[i].price = v;
                                        if (i == 0 && barSubOn) setS(() => price.text = v);
                                      },
                                      decoration: const InputDecoration(labelText: 'Rate ₹', isDense: true),
                                    ),
                                  ),
                                  IconButton(
                                    onPressed: bar.lines.length <= 1 ? null : () => setS(() => bar.lines.removeAt(i)),
                                    icon: const Icon(Icons.close_rounded, size: 18),
                                  ),
                                ]),
                                if (bar.lines[i].size == barOther)
                                  Row(children: [
                                    Expanded(
                                      flex: 3,
                                      child: TextFormField(
                                        initialValue: bar.lines[i].rateName,
                                        onChanged: (v) => bar.lines[i].rateName = v,
                                        decoration: const InputDecoration(labelText: 'Rate name', isDense: true),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      flex: 2,
                                      child: TextFormField(
                                        initialValue: bar.lines[i].qty,
                                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                        onChanged: (v) => bar.lines[i].qty = v,
                                        decoration: InputDecoration(labelText: bar.lines[i].use == 'bottle' ? 'Bottles' : 'ML', isDense: true),
                                      ),
                                    ),
                                    TextButton(
                                      onPressed: () => setS(() => bar.lines[i].use = bar.lines[i].use == 'ml' ? 'bottle' : 'ml'),
                                      child: Text(bar.lines[i].use == 'ml' ? 'ML' : 'Bottle'),
                                    ),
                                  ]),
                              ]),
                            ),
                          TextButton.icon(
                            onPressed: () => setS(() => bar.lines.add(BarLine(size: barOther))),
                            icon: const Icon(Icons.add_rounded, size: 18),
                            label: const Text('Add size'),
                          ),
                        ] else
                          Padding(
                            padding: const EdgeInsets.only(top: 8),
                            child: Row(children: [
                              Expanded(
                                child: TextFormField(
                                  initialValue: bar.plain?.qty ?? barGuessTake(name.text, bar.bottle).qty,
                                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                  onChanged: (v) => bar.plain = (use: bar.plain?.use ?? 'ml', qty: v),
                                  decoration: InputDecoration(
                                      labelText: 'One sale takes (${(bar.plain?.use ?? 'ml') == 'ml' ? 'ML' : 'bottles'})'),
                                ),
                              ),
                              TextButton(
                                onPressed: () => setS(() => bar.plain = (
                                      use: (bar.plain?.use ?? 'ml') == 'ml' ? 'bottle' : 'ml',
                                      qty: bar.plain?.qty ?? ''
                                    )),
                                child: Text((bar.plain?.use ?? 'ml') == 'ml' ? 'ML' : 'Bottle'),
                              ),
                            ]),
                          ),
                      ],
                    ]),
                  if (ratesOn && !bar.on)
                    section('Rate options', Icons.sell_outlined, [
                      if (rates.isEmpty)
                        const Padding(
                          padding: EdgeInsets.only(top: 8),
                          child: Text(
                              'No alternate rates — item always bills at the price above.',
                              style: AppText.caption),
                        ),
                      for (var i = 0; i < rates.length; i++)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    flex: 3,
                                    child: DropdownButtonFormField<String>(
                                      key: ValueKey(
                                          'rate-$i-${rates[i]['category']}'),
                                      initialValue: menu.rateCategories.any((c) =>
                                              c.id == rates[i]['category'])
                                          ? rates[i]['category'] as String
                                          : null,
                                      isExpanded: true,
                                      hint: const Text('Category'),
                                      items: [
                                        for (final c in menu.rateCategories)
                                          DropdownMenuItem(
                                              value: c.id,
                                              child: Text(c.name,
                                                  overflow:
                                                      TextOverflow.ellipsis)),
                                      ],
                                      onChanged: (v) => setS(
                                          () => rates[i]['category'] = v ?? ''),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    flex: 2,
                                    child: TextField(
                                      controller: rates[i]['ctl']
                                          as TextEditingController,
                                      keyboardType: const TextInputType
                                          .numberWithOptions(decimal: true),
                                      decoration: const InputDecoration(
                                          hintText: '₹ price'),
                                    ),
                                  ),
                                  IconButton(
                                    icon: const Icon(Icons.close_rounded,
                                        size: 18),
                                    onPressed: () =>
                                        setS(() => rates.removeAt(i)),
                                  ),
                                ],
                              ),
                              if (barOn) ...[
                                const SizedBox(height: 6),
                                _liquorLink(rates[i], liquorItems, setS),
                              ],
                            ],
                          ),
                        ),
                      if (menu.rateCategories.isNotEmpty)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton.icon(
                            onPressed: () => setS(() => rates.add({
                              'category': '',
                              'ctl': TextEditingController(),
                              'stockItem': TextEditingController(),
                              'stockItemName': '',
                              'consumeQty': TextEditingController(),
                            })),
                            icon: const Icon(Icons.add_rounded, size: 18),
                            label: const Text('Add rate'),
                          ),
                        )
                      else
                        const Padding(
                          padding: EdgeInsets.only(top: 8),
                          child: Text(
                              'No rate categories yet — add one in the Rate Categories tab first.',
                              style: AppText.caption),
                        ),
                    ]),
                  if (uomOn)
                    section('Unit of measure', Icons.scale_outlined, [
                      lbl('Base UOM'),
                      TextField(
                          controller: uom,
                          textCapitalization: TextCapitalization.characters,
                          decoration: const InputDecoration(
                              hintText: 'e.g. KG, ML, PCS')),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Allow decimal quantity',
                            style: TextStyle(
                                fontSize: 14, fontWeight: FontWeight.w600)),
                        value: decimalQty,
                        onChanged: (v) => setS(() => decimalQty = v),
                      ),
                      if (uom.text.trim().isNotEmpty) ...[
                        const Text('Alternate UOMs',
                            style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                                color: AppColors.slate)),
                        const SizedBox(height: 6),
                        for (var i = 0; i < convs.length; i++)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              children: [
                                Expanded(
                                  child: TextField(
                                    controller: convs[i]['label']!,
                                    textCapitalization:
                                        TextCapitalization.characters,
                                    decoration: const InputDecoration(
                                        hintText: 'GM'),
                                    onChanged: (v) {
                                      final auto = _autoFactor(
                                          uom.text, v);
                                      if (auto != null) {
                                        convs[i]['units']!.text =
                                            _trimNum(auto);
                                      }
                                      setS(() {});
                                    },
                                  ),
                                ),
                                const Padding(
                                  padding:
                                      EdgeInsets.symmetric(horizontal: 6),
                                  child: Text('per 1',
                                      style: AppText.caption),
                                ),
                                Expanded(
                                  child: TextField(
                                    controller: convs[i]['units']!,
                                    keyboardType: const TextInputType
                                        .numberWithOptions(decimal: true),
                                    decoration: InputDecoration(
                                        hintText:
                                            'e.g. 1000 / ${uom.text.trim()}'),
                                  ),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.close_rounded,
                                      size: 18),
                                  onPressed: () =>
                                      setS(() => convs.removeAt(i)),
                                ),
                              ],
                            ),
                          ),
                        OutlinedButton.icon(
                          onPressed: () => setS(() => convs.add({
                            'label': TextEditingController(),
                            'units': TextEditingController(),
                          })),
                          icon: const Icon(Icons.add_rounded, size: 18),
                          label: const Text('Add alternate UOM'),
                        ),
                      ],
                    ]),
                  if (portionOn)
                    section('Portion control', Icons.calculate_outlined, [
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Recipe & ingredient costing',
                            style: TextStyle(
                                fontSize: 14, fontWeight: FontWeight.w700)),
                        subtitle: const Text(
                            'Track food cost % and gross profit per portion',
                            style: AppText.caption),
                        value: pcEnabled,
                        onChanged: (v) => setS(() => pcEnabled = v),
                      ),
                      if (pcEnabled) ...[
                        Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment:
                                    CrossAxisAlignment.start,
                                children: [
                                  lbl('Recipe code'),
                                  TextField(
                                      controller: recipeCode,
                                      decoration: const InputDecoration(
                                          hintText: 'RC001')),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment:
                                    CrossAxisAlignment.start,
                                children: [
                                  lbl('Serving (gm)'),
                                  TextField(
                                      controller: serving,
                                      keyboardType: TextInputType.number,
                                      decoration: const InputDecoration(
                                          hintText: 'e.g. 150')),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment:
                                    CrossAxisAlignment.start,
                                children: [
                                  lbl('Yield %'),
                                  TextField(
                                      controller: yieldPct,
                                      keyboardType: TextInputType.number,
                                      decoration: const InputDecoration(
                                          hintText: 'e.g. 100')),
                                ],
                              ),
                            ),
                          ],
                        ),
                        lbl('Applicable for'),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            for (final o in const [
                              'dine-in',
                              'bar',
                              'take-away',
                              'delivery',
                              'room-service'
                            ])
                              GestureDetector(
                                onTap: () => setS(() {
                                  if (applicable.contains(o)) {
                                    applicable.remove(o);
                                  } else {
                                    applicable.add(o);
                                  }
                                }),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 10, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: applicable.contains(o)
                                        ? const Color(0xFFFFF1EE)
                                        : Colors.white,
                                    borderRadius: BorderRadius.circular(9),
                                    border: Border.all(
                                        color: applicable.contains(o)
                                            ? _terracotta
                                            : AppColors.line),
                                  ),
                                  child: Text(o,
                                      style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w700,
                                          color: applicable.contains(o)
                                              ? _terracottaDark
                                              : AppColors.slate)),
                                ),
                              ),
                          ],
                        ),
                        lbl('Ingredients'),
                        if (ings.isEmpty)
                          const Text(
                              'No ingredients yet — add the first row below.',
                              style: AppText.caption),
                        for (var i = 0; i < ings.length; i++)
                          Container(
                            margin: const EdgeInsets.only(top: 8),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFAF8F7),
                              borderRadius: BorderRadius.circular(12),
                              border:
                                  Border.all(color: AppColors.line),
                            ),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      flex: 3,
                                      child: TextField(
                                        controller: ings[i]['name']!,
                                        decoration:
                                            const InputDecoration(
                                                hintText:
                                                    'Ingredient name',
                                                contentPadding:
                                                    EdgeInsets.symmetric(
                                                        horizontal: 10,
                                                        vertical: 10)),
                                        onChanged: (v) {
                                          final hit = ingRates
                                              .where((r) =>
                                                  (r['itemName'] ?? '')
                                                      .toString()
                                                      .trim()
                                                      .toLowerCase() ==
                                                  v.trim().toLowerCase())
                                              .toList();
                                          if (hit.isNotEmpty) {
                                            ings[i]['rate']!.text =
                                                '${hit.first['avgRate'] ?? ''}';
                                            setS(() {});
                                          }
                                        },
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      flex: 2,
                                      // Web PORTION_CONTROL_UNITS select (a saved legacy unit stays listed).
                                      child: DropdownButtonFormField<String>(
                                        key: ObjectKey(ings[i]['unit']),
                                        initialValue: ings[i]['unit']!.text.trim(),
                                        isExpanded: true,
                                        isDense: true,
                                        decoration: const InputDecoration(
                                            contentPadding:
                                                EdgeInsets.symmetric(
                                                    horizontal: 10,
                                                    vertical: 10)),
                                        items: [
                                          const DropdownMenuItem(value: '', child: Text('Unit')),
                                          for (final u in {
                                            'GM', 'KG', 'ML', 'L', 'PCS',
                                            if (ings[i]['unit']!.text.trim().isNotEmpty) ings[i]['unit']!.text.trim(),
                                          })
                                            DropdownMenuItem(value: u, child: Text(u)),
                                        ],
                                        onChanged: (v) => ings[i]['unit']!.text = v ?? '',
                                      ),
                                    ),
                                    IconButton(
                                      icon: const Icon(
                                          Icons.close_rounded,
                                          size: 17,
                                          color: AppColors.errorDark),
                                      onPressed: () =>
                                          setS(() => ings.removeAt(i)),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Row(
                                  children: [
                                    Expanded(
                                        child: TextField(
                                            controller: ings[i]['net']!,
                                            keyboardType:
                                                TextInputType.number,
                                            onChanged: (_) => setS(() {}),
                                            decoration:
                                                const InputDecoration(
                                                    hintText: 'Net qty',
                                                    contentPadding:
                                                        EdgeInsets.symmetric(
                                                            horizontal: 10,
                                                            vertical: 10)))),
                                    const SizedBox(width: 6),
                                    Expanded(
                                        child: TextField(
                                            controller:
                                                ings[i]['wastage']!,
                                            keyboardType:
                                                TextInputType.number,
                                            onChanged: (_) => setS(() {}),
                                            decoration:
                                                const InputDecoration(
                                                    hintText: 'Waste %',
                                                    contentPadding:
                                                        EdgeInsets.symmetric(
                                                            horizontal: 10,
                                                            vertical: 10)))),
                                    const SizedBox(width: 6),
                                    Expanded(
                                        child: TextField(
                                            controller: ings[i]['rate']!,
                                            keyboardType: const TextInputType
                                                .numberWithOptions(
                                                    decimal: true),
                                            onChanged: (_) => setS(() {}),
                                            decoration:
                                                const InputDecoration(
                                                    hintText: '₹ rate',
                                                    contentPadding:
                                                        EdgeInsets.symmetric(
                                                            horizontal: 10,
                                                            vertical: 10)))),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton.icon(
                            onPressed: () => setS(() => ings.add({
                              'name': TextEditingController(),
                          'unit': TextEditingController(),
                              'net': TextEditingController(),
                              'wastage': TextEditingController(),
                              'rate': TextEditingController(),
                            })),
                            icon:
                                const Icon(Icons.add_rounded, size: 18),
                            label: const Text('Add ingredient'),
                          ),
                        ),
                        Container(
                          margin: const EdgeInsets.only(top: 6),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFFF7ED),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                                color: const Color(0xFFFED7AA)),
                          ),
                          child: Text(
                            // Web computePortionControlSummary: the five recipe-costing figures.
                            sellP > 0
                                ? 'Total Recipe Cost ${inr(total)} • Menu Selling Price ${inr(sellP)}\n'
                                    'Food Cost ${(total / sellP * 100).toStringAsFixed(1)}% • Gross Profit ${inr(sellP - total)}'
                                    ' • Margin ${((sellP - total) / sellP * 100).toStringAsFixed(1)}%'
                                : 'Total Recipe Cost ${inr(total)} — enter the selling price above to see food-cost %',
                            style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w800,
                                color: _terracottaDark),
                          ),
                        ),
                      ],
                    ]),
                  const SizedBox(height: 18),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: _terracotta,
                      minimumSize: const Size.fromHeight(52),
                      textStyle: const TextStyle(
                          fontWeight: FontWeight.w800, fontSize: 15),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: (saving || uploadingPhoto) ? null : save,
                    child: Text(saving
                        ? (uploadingPhoto
                            ? 'Uploading photo…'
                            : 'Saving…')
                        : (m == null
                            ? 'Create Menu Item'
                            : 'Save Changes')),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Changes sync across POS terminals & kitchen displays',
                    style: AppText.caption,
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _dietCard(
      String label, String value, String current, Color color, VoidCallback onTap) {
    final selected = current == value;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(
          color: selected
              ? (value == 'veg'
                  ? const Color(0xFFF0FDF4)
                  : const Color(0xFFFEF2F2))
              : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
              color: selected ? color : AppColors.line, width: selected ? 2 : 1.2),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            DietMark(value),
            const SizedBox(width: 8),
            Text(label,
                style: TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 13.5,
                    color: selected ? color : AppColors.slate)),
          ],
        ),
      ),
    );
  }

  // ══ Station / rate editors ═══════════════════════════════════

  /// Bar Module rate-tier link (web Menu.jsx): which Liquor Item this tier consumes and how much per
  /// sale. The quantity only applies once an item is picked.
  Widget _liquorLink(Map<String, dynamic> row, List<Map<String, dynamic>> liquorItems, StateSetter setS) {
    final id = row['stockItem'] as TextEditingController;
    final current = id.text.trim();
    String idOf(Map<String, dynamic> r) => (r['_id'] ?? r['id'] ?? '').toString();
    final known = liquorItems.any((r) => idOf(r) == current);
    final linkedName = (row['stockItemName'] ?? '').toString();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(
          flex: 3,
          child: DropdownButtonFormField<String>(
            key: ValueKey('liquor-${identityHashCode(id)}-$current-${liquorItems.length}'),
            initialValue: current,
            isExpanded: true,
            isDense: true,
            decoration: const InputDecoration(labelText: 'Stock item', isDense: true),
            items: [
              const DropdownMenuItem(value: '', child: Text('No stock deduction', overflow: TextOverflow.ellipsis)),
              if (current.isNotEmpty && !known)
                DropdownMenuItem(
                    value: current,
                    child: Text(linkedName.isEmpty ? 'Linked item' : linkedName, overflow: TextOverflow.ellipsis)),
              for (final r in liquorItems)
                DropdownMenuItem(
                    value: idOf(r),
                    child: Text('${r['name'] ?? ''} (${r['unit'] ?? ''})', overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) => setS(() => id.text = v ?? ''),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          flex: 2,
          child: TextField(
            controller: row['consumeQty'] as TextEditingController,
            enabled: current.isNotEmpty,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Qty per sale', isDense: true),
          ),
        ),
      ]),
      if (liquorItems.isEmpty)
        const Padding(
          padding: EdgeInsets.only(top: 4),
          child: Text('No Liquor Items in Stock Item Master yet — tag one there to link a rate tier to real stock.',
              style: AppText.caption),
        ),
    ]);
  }

  // Commented out, not deleted: the separate "Assign by Stock Group" sheet. Web (and now mobile)
  // routes Stock Groups with checkboxes inside the station editor below. To bring it back, uncomment
  // this method and its button in _stationsTab.
  // /// Bulk-assign a KOT Print Station to every item in a Stock Group (2026-11-24).
  // /// The group's `kotStation` becomes the source of truth on the server.
  // void _assignByStockGroup(BuildContext context, WidgetRef ref) {
    // final menu = ref.read(menuProvider);
    // final groups = <Map<String, dynamic>>[];
    // String? groupId;
    // String? stationId;
    // showAppSheet(
      // context: context,
      // builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        // return Padding(
          // padding: EdgeInsets.fromLTRB(
              // 20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          // child: SingleChildScrollView(
            // child: Column(
              // mainAxisSize: MainAxisSize.min,
              // crossAxisAlignment: CrossAxisAlignment.stretch,
              // children: [
                // Text('Assign by Stock Group', style: AppText.h3),
                // const SizedBox(height: 4),
                // const Text(
                  // 'Every menu item in the group will route its KOT to this station.',
                  // style: AppText.caption),
                // const SizedBox(height: 12),
                // FutureBuilder<List<Map<String, dynamic>>>(
                  // future: ref.read(restaurantRepoProvider).stockGroups(),
                  // builder: (_, snap) {
                    // if (snap.connectionState != ConnectionState.done) {
                      // return const Padding(
                          // padding: EdgeInsets.all(16),
                          // child: LinearProgressIndicator());
                    // }
                    // groups
                      // ..clear()
                      // ..addAll(snap.data ?? const []);
                    // if (groups.isEmpty) {
                      // return const Text('No stock groups yet.',
                          // style: AppText.bodySm);
                    // }
                    // groupId ??= (groups.first['_id'] ?? groups.first['id'])
                        // .toString();
                    // return DropdownButtonFormField<String>(
                      // initialValue: groupId,
                      // isExpanded: true,
                      // decoration: const InputDecoration(labelText: 'Stock group'),
                      // items: [
                        // for (final g in groups)
                          // DropdownMenuItem<String>(
                              // value: (g['_id'] ?? g['id']).toString(),
                              // child: Text((g['name'] ?? '').toString())),
                      // ],
                      // onChanged: (v) => setS(() => groupId = v),
                    // );
                  // },
                // ),
                // const SizedBox(height: 12),
                // DropdownButtonFormField<String>(
                  // initialValue: stationId,
                  // isExpanded: true,
                  // decoration: const InputDecoration(labelText: 'Print station'),
                  // items: [
                    // for (final s in menu.stations)
                      // DropdownMenuItem<String>(value: s.id, child: Text(s.name)),
                  // ],
                  // onChanged: (v) => setS(() => stationId = v),
                // ),
                // const SizedBox(height: 16),
                // FilledButton(
                  // onPressed: (groupId == null || stationId == null)
                      // ? null
                      // : () async {
                          // try {
                            // await ref
                                // .read(restaurantRepoProvider)
                                // .assignPrintStationToStockGroup(
                                    // groupId!, stationId!);
                            // if (ctx.mounted) Navigator.of(ctx).pop();
                            // ref.read(menuProvider.notifier).load();
                            // if (context.mounted) {
                              // showAppSnack(context, 'Station assigned to group');
                            // }
                          // } catch (e) {
                            // if (ctx.mounted) {
                              // showAppSnack(ctx, errorMessage(e), error: true);
                            // }
                          // }
                        // },
                  // child: const Text('Assign station'),
                // ),
              // ],
            // ),
          // ),
        // );
      // }),
    // );
  // }

  void _stationEditor(BuildContext context, WidgetRef ref, PrintStation? s) {
    final name = TextEditingController(text: s?.name ?? '');
    final printer = TextEditingController(text: s?.printerName ?? '');
    bool saving = false;
    // Web "Categories in this station".
    final menu = ref.read(menuProvider);
    final categoryNames = menuCategoryLabels(menu.items);
    final saved = s?.categories ?? const <String>[];
    final picked = <String>{...saved};
    final owners = categoryOwners(menu.stations, s?.id ?? '');
    final offered = <String>{...categoryNames.keys, ...saved}.toList();
    var change = (moving: 0, leaving: 0);
    // Web "Stock Groups routed here" — loaded once; null while loading.
    List<Map<String, dynamic>>? groups;
    Set<String> original = {};
    final selected = <String>{};
    void Function()? rebuild;
    ref.read(restaurantRepoProvider).stockGroups().then((rows) {
      groups = rows;
      original = groupsRoutedTo(rows, s?.id ?? '');
      selected.addAll(original);
      rebuild?.call();
    }).catchError((_) {
      groups = const [];
      rebuild?.call();
    });
    showAppSheet(
      scrollable: true,
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          rebuild = () {
            if (ctx.mounted) setS(() {});
          };
          final available = groupsAvailableFor(groups ?? const [], s?.id ?? '');
          return Padding(
            padding: EdgeInsets.only(left: 20, right: 20, top: 12, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(s == null ? 'Add Print Station' : 'Edit Print Station', style: AppText.h2),
                const SizedBox(height: 4),
                const Text(
                    'Route KOT items to different kitchen printers. The printer name must exactly match the printer on the restaurant PC.',
                    style: AppText.caption),
                const SizedBox(height: 12),
                TextField(
                    controller: name,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(labelText: 'Station name *', hintText: 'e.g. Kitchen, Bar, Beverage')),
                const SizedBox(height: 10),
                TextField(
                    controller: printer,
                    decoration: const InputDecoration(labelText: 'Windows printer name *', hintText: 'e.g. KOT-Printer-1')),
                const SizedBox(height: 12),
                Text('Categories in this station', style: AppText.caption.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                if (offered.isEmpty)
                  const Text('No menu categories yet.', style: AppText.caption)
                else
                  Wrap(spacing: 6, runSpacing: 2, children: [
                    for (final c in offered)
                      FilterChip(
                        label: Text(owners.containsKey(c)
                            ? '${categoryNames[c] ?? c} (in ${owners[c]})'
                            : categoryNames[c] ?? c),
                        selected: picked.contains(c),
                        onSelected: owners.containsKey(c)
                            ? null
                            : (v) => setS(() {
                                  v ? picked.add(c) : picked.remove(c);
                                  change = stationCategoryChange(menu.items, picked, saved, s?.id ?? '');
                                }),
                      ),
                  ]),
                if (change.moving > 0)
                  Text('On save, ${change.moving} item(s) will move to this station.',
                      style: AppText.caption.copyWith(color: AppColors.warning, fontWeight: FontWeight.w700)),
                if (change.leaving > 0)
                  Text('On save, ${change.leaving} item(s) will have no station.',
                      style: AppText.caption.copyWith(color: AppColors.warning, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                Text(s == null ? 'Stock Groups to route here (optional)' : 'Stock Groups routed here',
                    style: AppText.caption.copyWith(fontWeight: FontWeight.w800)),
                if (groups == null)
                  const Padding(padding: EdgeInsets.all(8), child: LinearProgressIndicator())
                else if (groups!.isEmpty)
                  const Text('No stock groups yet.', style: AppText.caption)
                else if (available.isEmpty)
                  const Text('No Stock Groups available — every group is already routed to another station.',
                      style: AppText.caption)
                else
                  for (final g in available)
                    CheckboxListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      value: selected.contains(groupId(g)),
                      title: Text((g['name'] ?? '').toString()),
                      onChanged: (v) => setS(() => v == true ? selected.add(groupId(g)) : selected.remove(groupId(g))),
                    ),
                const SizedBox(height: 16),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: AppColors.ink),
                  onPressed: saving
                      ? null
                      : () async {
                          if (name.text.trim().isEmpty || printer.text.trim().isEmpty) {
                            showAppSnack(ctx, 'Station name and printer name are required', error: true);
                            return;
                          }
                          setS(() => saving = true);
                          try {
                            final repo = ref.read(restaurantRepoProvider);
                            final id = await repo.saveStation(id: s?.id, body: {
                              'name': name.text.trim(),
                              'printerName': printer.text.trim(),
                              'categories': picked.toList(),
                            });
                            if (id.isNotEmpty) {
                              final diff = stationGroupDiff(original, selected);
                              for (final g in diff.assign) {
                                await repo.assignPrintStationToStockGroup(g, id);
                              }
                              for (final g in diff.clear) {
                                await repo.assignPrintStationToStockGroup(g, null);
                              }
                            }
                            await ref.read(menuProvider.notifier).load();
                            if (ctx.mounted) {
                              showAppSnack(ctx, 'Print station saved');
                              Navigator.of(ctx).pop();
                            }
                          } catch (e) {
                            if (ctx.mounted) {
                              setS(() => saving = false);
                              showAppSnack(ctx, errorMessage(e), error: true);
                            }
                          }
                        },
                  child: Text(saving ? 'Saving…' : 'Save Station'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  void _rateEditor(BuildContext context, WidgetRef ref, RateCategory? c) {
    final name = TextEditingController(text: c?.name ?? '');
    bool saving = false;
    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          // Keyboard-aware: the sheet rides above the keyboard instead of hiding under it.
          padding: EdgeInsets.fromLTRB(20, 12, 20, 24 + MediaQuery.of(ctx).viewInsets.bottom),
          child: SingleChildScrollView(
            child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(c == null ? 'Add Rate Category' : 'Edit Rate Category',
                  style: AppText.h2),
              const SizedBox(height: 4),
              const Text(
                  'Named pricing tiers (e.g. Student, Staff). Set the actual price per category on each menu item.',
                  style: AppText.caption),
              const SizedBox(height: 12),
              TextField(
                  controller: name,
                  autofocus: true,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(
                      labelText: 'Category name *',
                      hintText: 'e.g. Student')),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(
                    backgroundColor: AppColors.ink),
                onPressed: saving
                    ? null
                    : () async {
                        if (name.text.trim().isEmpty) {
                          showAppSnack(
                              ctx, 'Category name is required',
                              error: true);
                          return;
                        }
                        setS(() => saving = true);
                        try {
                          await ref
                              .read(restaurantRepoProvider)
                              .saveRateCategory(
                                  id: c?.id,
                                  body: {'name': name.text.trim()});
                          await ref.read(menuProvider.notifier).load();
                          if (ctx.mounted) {
                            Navigator.of(ctx).pop();
                            showAppSnack(ctx, 'Rate category saved');
                          }
                        } catch (e) {
                          if (ctx.mounted) {
                            showAppSnack(ctx, errorMessage(e), error: true);
                          }
                        } finally {
                          if (ctx.mounted) setS(() => saving = false);
                        }
                      },
                child: Text(saving ? 'Saving…' : 'Save Category'),
              ),
            ],
            ),
          ),
        ),
      ),
    );
  }
}

// ══ Menu card (2-column grid, web-card look, mobile-smooth) ═══
class _MenuCard extends ConsumerWidget {
  final MenuItem item;
  final bool canEdit;
  final VoidCallback onTap;
  final VoidCallback onEdit;
  final VoidCallback onDelete;
  const _MenuCard(
      {required this.item,
      required this.canEdit,
      required this.onTap,
      required this.onEdit,
      required this.onDelete});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final inStock = item.available;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedOpacity(
        duration: const Duration(milliseconds: 200),
        opacity: inStock ? 1 : 0.75,
        child: Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: AppColors.lineSoft, width: 1),
            boxShadow: [
              BoxShadow(
                color: AppColors.shadow.withValues(alpha: 0.05),
                blurRadius: 12,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Photo with glass stock pill
              Stack(
                children: [
                  ClipRRect(
                    borderRadius: const BorderRadius.vertical(
                        top: Radius.circular(17)),
                    child: SizedBox(
                      height: 108,
                      width: double.infinity,
                      child: item.image.isEmpty
                          ? Container(
                              color: AppColors.canvasDeep,
                              child: const Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(Icons.restaurant_rounded,
                                      size: 26, color: AppColors.muted),
                                  SizedBox(height: 3),
                                  Text('No Photo',
                                      style: TextStyle(
                                          fontSize: 10,
                                          height: 1.2,
                                          fontWeight: FontWeight.w800,
                                          color: AppColors.faint)),
                                ],
                              ),
                            )
                          : CachedNetworkImage(
                              imageUrl: item.image,
                              fit: BoxFit.cover,
                              errorWidget: (_, __, ___) => Container(
                                color: AppColors.canvasDeep,
                                child: const Icon(
                                    Icons.restaurant_rounded,
                                    size: 26,
                                    color: AppColors.muted),
                              ),
                            ),
                    ),
                  ),
                  Positioned(
                    top: 7,
                    right: 7,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.96),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                            color: inStock
                                ? AppColors.success.withValues(alpha: 0.45)
                                : AppColors.error.withValues(alpha: 0.45)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              color: inStock
                                  ? AppColors.veg
                                  : AppColors.nonVeg,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 4),
                          Text(inStock ? 'IN STOCK' : 'OUT',
                              style: TextStyle(
                                  fontSize: 9,
                                  height: 1.2,
                                  letterSpacing: 0.4,
                                  fontWeight: FontWeight.w900,
                                  color: inStock
                                      ? AppColors.successDark
                                      : AppColors.errorDark)),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          DietMark(item.dietaryType),
                          if (item.subCategory.isNotEmpty) ...[
                            const SizedBox(width: 6),
                            Flexible(
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 7, vertical: 4),
                                decoration: BoxDecoration(
                                  color: AppColors.canvasDeep,
                                  borderRadius: BorderRadius.circular(7),
                                  border: Border.all(
                                      color: AppColors.lineSoft),
                                ),
                                child: Text(item.subCategory,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        fontSize: 10,
                                        height: 1.25,
                                        fontWeight: FontWeight.w800,
                                        color: AppColors.slate)),
                              ),
                            ),
                          ],
                          const Spacer(),
                          Text(inr0(item.price),
                              style: TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 16,
                                  height: 1.2,
                                  letterSpacing: -0.3,
                                  color: inStock
                                      ? AppColors.ink
                                      : AppColors.muted)),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(item.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13.5,
                              color: AppColors.ink,
                              height: 1.25)),
                      const SizedBox(height: 3),
                      _CardMetaRow(
                          category:
                              item.categoryLabel.isEmpty ? 'General' : item.categoryLabel,
                          prep: item.prepTimeLabel.isEmpty
                              ? '-'
                              : item.prepTimeLabel),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.only(top: 7),
                        decoration: const BoxDecoration(
                          border: Border(
                              top: BorderSide(
                                  color: Color(0xFFF1ECE8), width: 1)),
                        ),
                        child: Row(
                          children: [
                            SizedBox(
                              height: 26,
                              child: FittedBox(
                                child: Switch(
                                  value: inStock,
                                  activeThumbColor: AppColors.primary,
                                  activeTrackColor:
                                      AppColors.primarySoft,
                                  materialTapTargetSize:
                                      MaterialTapTargetSize.shrinkWrap,
                                  onChanged: !canEdit
                                      ? null
                                      : (_) async {
                                          try {
                                            await ref
                                                .read(menuProvider.notifier)
                                                .toggleStock(item);
                                          } catch (e) {
                                            if (context.mounted) {
                                              showAppSnack(context,
                                                  errorMessage(e),
                                                  error: true);
                                            }
                                          }
                                        },
                                ),
                              ),
                            ),
                            const Spacer(),
                            _cardIcon(
                                Icons.visibility_outlined,
                                AppColors.slate,
                                AppColors.canvasDeep,
                                AppColors.lineSoft,
                                onTap),
                            const SizedBox(width: 5),
                            if (canEdit) ...[
                              _cardIcon(
                                  Icons.edit_outlined,
                                  AppColors.primaryDeep,
                                  AppColors.primarySoft,
                                  AppColors.primaryFaint,
                                  onEdit),
                              const SizedBox(width: 5),
                              _cardIcon(
                                  Icons.delete_outline_rounded,
                                  AppColors.errorDark,
                                  AppColors.errorSoft,
                                  const Color(0xFFFECACA),
                                  onDelete),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _cardIcon(
      IconData icon, Color fg, Color bg, Color border, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 29,
        height: 29,
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(9),
          border: Border.all(color: border),
        ),
        child: Icon(icon, size: 15, color: fg),
      ),
    );
  }
}

class _CardMetaRow extends StatelessWidget {
  final String category;
  final String prep;
  const _CardMetaRow({required this.category, required this.prep});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Flexible(
          child: Text(category,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: AppColors.muted)),
        ),
        Container(
          width: 3,
          height: 3,
          margin: const EdgeInsets.symmetric(horizontal: 6),
          decoration: const BoxDecoration(
              color: AppColors.line, shape: BoxShape.circle),
        ),
        const Icon(Icons.schedule_rounded,
            size: 12, color: AppColors.muted),
        const SizedBox(width: 3),
        Flexible(
          child: Text(prep,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w600,
                  color: AppColors.muted)),
        ),
      ],
    );
  }
}

String _trimNum(double v) {
  if (v == v.roundToDouble()) return v.round().toString();
  return v
      .toStringAsPrecision(8)
      .replaceAll(RegExp(r'0+\$'), '')
      .replaceAll(RegExp(r'\.\$'), '');
}

String _numStr(dynamic v) {
  if (v == null) return '';
  if (v is num) {
    if (v == 0) return '';
    return _trimNum(v.toDouble());
  }
  final s = v.toString();
  if (s == '0' || s == '0.0') return '';
  return s;
}
