import '../../../core/i18n/material.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../shared/widgets/fields.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/router/app_router.dart';
import '../../../core/utils/format.dart';
import '../../../core/naming.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../menu/data/menu_models.dart';
import '../../auth/auth_state.dart';
import '../../menu/menu_state.dart';
import '../../menu/menu_search.dart';
import '../../menu/menu_visibility.dart';
import '../../tables/add_item.dart';
import '../../tables/category_search.dart';
import '../../tables/happy_hour_state.dart';
import '../../tables/open_item_sheet.dart';
import '../../tables/cart_controller.dart';
import '../../tables/presentation/payment_sheet.dart';
import '../../tables/data/table_models.dart';
import '../../tables/kot_print.dart';
import '../../../core/billing/bill_calc.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';

/// Takeaway / delivery counter: order-type switch, fast menu add,
/// standalone checkout without a table.
class TakeawayScreen extends ConsumerStatefulWidget {
  const TakeawayScreen({super.key, this.channelKey, this.channelName, this.roomBooking, this.quickBill = false});

  /// POS Counter (/pos): header title is "Quick Bill", not the Take Away counter name.
  final bool quickBill;

  /// Room Service (web RestaurantTablesPOSModule room-service flow): a checked-in hotel booking
  /// (GET /hotel/bookings/checked-in row). The order is SENT as a KOT (status pending, shown in
  /// the Room Service pending panel) instead of being billed here.
  final Map<String, dynamic>? roomBooking;

  /// Web Channel.jsx (/channel/:channelKey, 2026-11-22): a Channel Master row's own order page —
  /// same no-table flow as Take Away with the order type LOCKED to the channel key
  /// (lockOrderType + forcePosMode). Null = the normal Take Away / Delivery / Bar counter.
  final String? channelKey;
  final String? channelName;

  @override
  ConsumerState<TakeawayScreen> createState() => _TakeawayScreenState();
}

class _TakeawayScreenState extends ConsumerState<TakeawayScreen> {
  late String _type = widget.roomBooking != null ? 'room-service' : (widget.channelKey ?? 'take-away');
  bool get _isRoom => widget.roomBooking != null;
  bool get _barShop => (ref.read(currentUserProvider)?.modules ?? const <String>[]).contains('bar-shop');
  String get _roomNo {
    final b = widget.roomBooking ?? const {};
    final r = b['room'];
    return ((r is Map ? r['roomNumber'] : null) ?? b['roomNumber'] ?? '').toString();
  }

  String get _roomGuest => (widget.roomBooking?['guestName'] ?? '').toString();
  bool _sending = false;
  bool get _isChannel => widget.channelKey != null && widget.channelKey!.isNotEmpty;
  String get _counterName => _isRoom
      ? 'Room $_roomNo'
      : _isChannel ? ((widget.channelName ?? '').isEmpty ? widget.channelKey! : widget.channelName!) : 'Take Away';
  String _diet = '';
  String _sub = '';
  bool _hhTab = false;
  final _search = TextEditingController();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _address = TextEditingController();

  String _price = 'Any';
  static const _priceBands = ['Any', 'u100', '100-250', '250-500', '500+'];
  static const _priceLabels = {
    'Any': 'Any price',
    'u100': 'Under ₹100',
    '100-250': '₹100 – 250',
    '250-500': '₹250 – 500',
    '500+': '₹500 & above',
  };

  Map<String, dynamic> get _pc => ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};

  /// The dishes this order type can add, in name order, and its categories. Web POS: out-of-stock
  /// dishes are not offered. Worked out once per menu, not on every redraw.
  ({List<MenuItem> items, List<String> cats}) _orderable() {
    final menu = ref.read(menuProvider);
    final pc = _pc;
    final last = _base;
    if (last != null && identical(menu.items, _baseMenu) && identical(pc, _basePc) && _type == _baseType) return last;
    final named = [
      for (final m in menu.items)
        if (m.available && menuItemVisible(m, _type, pc)) (name: m.name.toLowerCase(), item: m)
    ]..sort((a, b) => a.name.compareTo(b.name));
    _baseMenu = menu.items;
    _basePc = pc;
    _baseType = _type;
    return _base = (
      items: [for (final n in named) n.item],
      cats: [for (final c in menu.categories) if (menuCategoryVisible(c, _type, pc)) c],
    );
  }

  ({List<MenuItem> items, List<String> cats})? _base;
  List<MenuItem>? _baseMenu;
  Map<String, dynamic>? _basePc;
  String _baseType = '';

  /// Happy Hour badges for this counter (web useHappyHourOnScreen with the order type as channel).
  Map<String, String> _hhLabels = const {};

  bool _priceOk(MenuItem m, String band) => switch (band) {
        'u100' => m.price < 100,
        '100-250' => m.price >= 100 && m.price < 250,
        '250-500' => m.price >= 250 && m.price < 500,
        '500+' => m.price >= 500,
        _ => true,
      };

  bool _dietOk(MenuItem m) => _diet == 'veg' ? m.veg : (_diet != 'non-veg' || !m.veg);

  /// Everything the category chips, search, Happy Hour chip and sub category chips leave on screen,
  /// before the diet and price filters of the sheet.
  ({List<MenuItem> items, List<String> cats, String category, bool onlyHh, List<({String key, String label})> subs, String sub})
      _scope() {
    final base = _orderable();
    final chosen = ref.read(menuProvider).category;
    // The category filter is shared with other screens — ignore one this counter cannot order from.
    final category = base.cats.contains(chosen) ? chosen : '';
    final q = _search.text.trim().toLowerCase();
    final catSearch = ref.read(categorySearchProvider);
    final onlyHh = _hhTab && _hhLabels.isNotEmpty;
    final matched = [
      for (final m in base.items)
        if ((category.isEmpty || m.categoryLabel == category) &&
            (!onlyHh || _hhLabels.containsKey(m.id)) &&
            menuSearchMatches(m, q, categorySearch: catSearch))
          m
    ];
    final subs = onlyHh
        ? const <({String key, String label})>[]
        : barSubCategories(matched, category, enabled: _pc['barSubCategoryEnabled'] == true);
    final sub = subs.any((s) => s.key == _sub) ? _sub : '';
    return (
      items: sub.isEmpty ? matched : [for (final m in matched) if (subCategoryKey(m) == sub) m],
      cats: matchingCategories(base.cats, base.items, q, categorySearch: catSearch),
      category: category,
      onlyHh: onlyHh,
      subs: subs,
      sub: sub,
    );
  }

  List<MenuItem> _filtered(List<MenuItem> scoped) =>
      _diet.isEmpty && _price == 'Any' ? scoped : [for (final m in scoped) if (_dietOk(m) && _priceOk(m, _price)) m];

  /// Diet and price live in the filter sheet; categories are the chips under the search box.
  List<FilterGroup> _filterGroups() {
    // One pass for every live count: each group counts what the OTHER group lets through.
    var all = 0, veg = 0;
    final byPrice = {for (final b in _priceBands) b: 0};
    for (final m in _scope().items) {
      if (_priceOk(m, _price)) {
        all++;
        if (m.veg) veg++;
      }
      if (_dietOk(m)) {
        for (final b in _priceBands) {
          if (_priceOk(m, b)) byPrice[b] = byPrice[b]! + 1;
        }
      }
    }
    return [
      FilterGroup(
        id: 'diet',
        title: 'Food type',
        icon: Icons.eco_outlined,
        selected: {_diet},
        onSelect: (v) => setState(() => _diet = v),
        onClear: () => setState(() => _diet = ''),
        options: [
          FilterPillItem(value: '', label: 'All', count: all),
          FilterPillItem(value: 'veg', label: 'Veg', dot: AppColors.veg, count: veg),
          FilterPillItem(value: 'non-veg', label: 'Non-veg', dot: AppColors.nonVeg, count: all - veg),
        ],
      ),
      FilterGroup(
        id: 'price',
        title: 'Price',
        icon: Icons.payments_outlined,
        selected: {_price},
        onSelect: (v) => setState(() => _price = v),
        onClear: () => setState(() => _price = 'Any'),
        options: [
          for (final b in _priceBands) FilterPillItem(value: b, label: _priceLabels[b]!, count: byPrice[b]),
        ],
      ),
    ];
  }

  void _pickCategory(String category, {bool happyHour = false}) {
    setState(() {
      _hhTab = happyHour;
      _sub = '';
    });
    ref.read(menuProvider.notifier).filter(category: category);
  }

  /// All · Happy Hour · the categories · Open Item (web MenuList's top bar).
  Widget _categoryRow(List<String> cats, String category, bool onlyHh) {
    final hasHh = _hhLabels.isNotEmpty;
    final lead = hasHh ? 2 : 1;
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        itemCount: cats.length + lead + 1,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          if (i == cats.length + lead) {
            return ActionChip(
              avatar: const Icon(Icons.edit_note_rounded, size: 18),
              label: const Text(L.openItem),
              onPressed: () => showOpenItemSheet(context, ref, orderType: _type),
            );
          }
          if (hasHh && i == 1) {
            return ChoiceChip(
                label: const Text('Happy Hour'),
                selected: onlyHh,
                onSelected: (_) => _pickCategory('', happyHour: true));
          }
          final c = i == 0 ? '' : cats[i - lead];
          return ChoiceChip(
              label: Text(c.isEmpty ? L.all : c),
              selected: !onlyHh && category == c,
              onSelected: (_) => _pickCategory(c));
        },
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    _search.addListener(() => setState(() {}));
    _name.addListener(_pushGuest);
    _phone.addListener(_pushGuest);
    _address.addListener(_pushGuest);
    Future.microtask(() => ref
        .read(cartProvider.notifier)
        .start(orderType: _type, tableName: _counterName));
  }

  /// Standalone bills carry no table, so the guest card feeds the payment
  /// sheet through the same guest-details slot the table flow uses (key '').
  void _pushGuest() {
    ref.read(guestDetailsProvider('').notifier).state = GuestDetails(
      name: _name.text.trim(),
      phone: _phone.text.trim(),
      address: _address.text.trim(),
    );
  }

  @override
  void dispose() {
    _search.dispose();
    _name.dispose();
    _phone.dispose();
    _address.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Watching keeps the screen in sync with menu / profile changes; the filters read them in _scope.
    final menu = ref.watch(menuProvider);
    ref.watch(currentUserProvider);
    final cart = ref.watch(cartProvider);
    final catSearch = ref.watch(categorySearchProvider);
    final offers = ref.watch(runningHappyHourProvider);
    _hhLabels = offers.isEmpty || _isRoom
        ? const {}
        : happyHourScreenFor(offers: offers, channel: _type, menu: menu.items, off: false, graceOn: false).labels;
    final scope = _scope();
    final items = _filtered(scope.items);
    // Open Items are not on the menu, so their tray lines are listed first.
    final openLines = [for (final l in cart.lines.values) if (l.isOpenItem) l];

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_isRoom
                  ? 'Room Service · Room $_roomNo'
                  : _isChannel
                      ? _counterName
                      : widget.quickBill
                          ? L.quickBill
                          : 'Takeaway',
                  style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3)),
              Text(
                  '${items.length} dishes · ${cart.count} in tray · ${inr(cart.subtotal)}',
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate)),
            ]),
        actions: [
          // Bills needs the takeaway module — pushing a gated route the tenant lacks
          // trips a duplicate page-key crash (red screen in debug, blank in release),
          // so the button only shows where it can actually open.
          if (!_isRoom && canOpen(ref, '/takeaway-pending'))
            IconButton(
              tooltip: tr('Pending orders (KOT sent, not billed)'),
              icon: const Icon(Icons.pending_actions_rounded),
              onPressed: () => context.push('/takeaway-pending'),
            ),
          if (canOpen(ref, '/takeaway'))
            IconButton(
              tooltip: tr('Bills'),
              icon: const Icon(Icons.receipt_long_rounded),
              onPressed: () => context.push('/takeaway'),
            ),
        ],
      ),
      body: AdaptiveColumn(
        children: [
          if (_isRoom && _roomGuest.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
              child: Text('Guest: $_roomGuest', style: AppText.bodySm),
            ),
          if (!_isChannel && !_isRoom)
          SegmentTabs<String>(
            selected: _type,
            // Same quiet black thumb as the table floor — no extra colour.
            activeGradient: AppColors.inkGradient,
            activeGlow: AppColors.ink,
            onSelect: (v) {
              setState(() => _type = v);
              ref.read(cartProvider.notifier).meta(orderType: v);
            },
            items: const [
              SegmentTabItem(value: 'take-away', label: 'Take Away', icon: Icons.takeout_dining_rounded),
              SegmentTabItem(value: 'delivery', label: 'Delivery', icon: Icons.delivery_dining_rounded),
              SegmentTabItem(value: 'bar', label: 'Bar', icon: Icons.local_bar_rounded),
            ],
          ),
          SearchFilterBar(
            controller: _search,
            hint: catSearch ? 'Search category or item…' : 'Search dishes…',
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
            // Web: typing while category search is on selects "All".
            onChanged: (v) {
              if (catSearch && v.isNotEmpty && ref.read(menuProvider).category.isNotEmpty) {
                ref.read(menuProvider.notifier).filter(category: '');
              }
              setState(() {});
            },
            trailing: IconButton.outlined(
              tooltip: tr(catSearch ? 'Category search on' : 'Category search off'),
              isSelected: catSearch,
              onPressed: () => ref.read(categorySearchProvider.notifier).toggle(),
              icon: Icon(catSearch ? Icons.manage_search_rounded : Icons.category_outlined),
            ),
            sheetTitle: 'Filter dishes',
            groupsBuilder: _filterGroups,
            resultLabel: () {
              final n = _filtered(_scope().items).length;
              return 'Show $n dish${n == 1 ? '' : 'es'}';
            },
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
            child: Container(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppColors.line),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(children: [
                    Icon(Icons.person_outline_rounded,
                        size: 16, color: AppColors.muted),
                    SizedBox(width: 6),
                    Flexible(
                      child: Text('Guest (for the bill)',
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.4,
                              color: AppColors.slate)),
                    ),
                  ]),
                  const SizedBox(height: 8),
                  Row(children: [
                    Expanded(
                        child: TextField(
                            controller: _name,
                            textCapitalization:
                                TextCapitalization.words,
                            decoration: InputDecoration(
                                hintText: tr('Name'),
                                contentPadding:
                                    EdgeInsets.symmetric(
                                        horizontal: 12,
                                        vertical: 11)))),
                    const SizedBox(width: 8),
                    Expanded(
                        child: TextField(
                            controller: _phone,
                            keyboardType: TextInputType.phone,
                            decoration: InputDecoration(
                                hintText: tr('Phone'),
                                contentPadding:
                                    EdgeInsets.symmetric(
                                        horizontal: 12,
                                        vertical: 11)))),
                  ]),
                  if (_type == 'delivery') ...[
                    const SizedBox(height: 8),
                    TextField(
                        controller: _address,
                        textCapitalization: TextCapitalization.sentences,
                        maxLines: 2,
                        decoration: InputDecoration(
                            hintText: tr('Delivery address — house, street, landmark…'),
                            contentPadding: EdgeInsets.symmetric(
                                horizontal: 12, vertical: 11))),
                  ],
                ],
              ),
            ),
          ),
          _categoryRow(scope.cats, scope.category, scope.onlyHh),
          if (scope.subs.isNotEmpty)
            SizedBox(
              height: 40,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                itemCount: scope.subs.length,
                separatorBuilder: (_, _) => const SizedBox(width: 6),
                itemBuilder: (_, i) {
                  final s = scope.subs[i];
                  return ChoiceChip(
                    label: Text(s.label),
                    selected: scope.sub == s.key,
                    visualDensity: VisualDensity.compact,
                    onSelected: (_) => setState(() => _sub = scope.sub == s.key ? '' : s.key),
                  );
                },
              ),
            ),
          Expanded(
            child: menu.loading && menu.items.isEmpty
                ? const ListSkeleton()
                : menu.error != null && menu.items.isEmpty
                    ? ErrorState(message: menu.error!, onRefresh: () => ref.read(menuProvider.notifier).load())
                    : items.isEmpty && openLines.isEmpty
                        ? const EmptyState(icon: Icons.takeout_dining_rounded, title: 'No dishes found')
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                            itemCount: openLines.length + items.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 10),
                            itemBuilder: (_, i) {
                              if (i < openLines.length) return _OpenLine(line: openLines[i]);
                              final m = items[i - openLines.length];
                              return _Row(key: ValueKey(m.id), item: m, hhLabel: _hhLabels[m.id] ?? '');
                            },
                          ),
          ),
          // Web take-away "KOT Print": save the order, send the ticket to the kitchen, bill LATER from
          // Pending Take Away. Not offered for bar-shop (no KOT there) or Room Service (own flow).
          if (!cart.isEmpty && !_isRoom && !_barShop)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: OutlinedButton.icon(
                onPressed: _sending ? null : () => _sendCounterKot(context, ref, cart),
                icon: const Icon(Icons.soup_kitchen_rounded, size: 18),
                label: const Text('Send KOT to kitchen — bill later'),
              ),
            ),
          if (!cart.isEmpty)
            SafeArea(
              top: false,
              // Tray bar: ember gradient, count bubble left, amount + arrow right.
              child: Container(
                margin: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                decoration: BoxDecoration(
                  gradient: AppColors.emberGradient,
                  borderRadius: BorderRadius.circular(18),
                  boxShadow: [
                    BoxShadow(
                        color: AppColors.primary.withValues(alpha: 0.34),
                        blurRadius: 16,
                        offset: const Offset(0, 6)),
                  ],
                ),
                child: Material(
                  type: MaterialType.transparency,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: _sending
                        ? null
                        : () => _isRoom ? _sendRoomKot(context, ref, cart) : _bill(context, ref, cart),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 12),
                      child: Row(children: [
                        Container(
                          height: 30,
                          padding: const EdgeInsets.symmetric(horizontal: 11),
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.22),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text('${cart.count} items',
                              style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 13,
                                  height: 1.0,
                                  fontWeight: FontWeight.w800)),
                        ),
                        const Spacer(),
                        Text(inr(cart.subtotal),
                            style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                                fontSize: 17,
                                fontFeatures: [FontFeature.tabularFigures()])),
                        const SizedBox(width: 8),
                        const Icon(Icons.arrow_forward_rounded,
                            color: Colors.white),
                      ]),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  /// Web: Room Service saves the order on its first KOT print (orderType 'room-service', status
  /// 'pending', room + guest + booking, bill mode auto-derived: any bar item → 'bar' else 'dine')
  /// and prints the KOT; billing happens later from the Room Service pending panel.
  Future<void> _sendRoomKot(BuildContext context, WidgetRef ref, CartState cart) async {
    if (cart.isEmpty) return;
    setState(() => _sending = true);
    final repo = ref.read(restaurantRepoProvider);
    final b = widget.roomBooking!;
    final hasBar = cart.lines.values.any((l) => isBarCategory(l.item.category));
    try {
      final order = await repo.createOrder({
        'orderType': 'room-service',
        'roomServiceBillMode': hasBar ? 'bar' : 'dine',
        'items': cart.toPayload(),
        'kotPrinted': true,
        'status': 'pending',
        'tableName': 'Room $_roomNo',
        'hotelRoomNumber': _roomNo,
        'hotelGuestName': _roomGuest,
        'hotelBookingId': (b['bookingId'] ?? b['_id'] ?? '').toString(),
        'guests': cart.guests > 0 ? cart.guests : 1,
        if (cart.waiterId.isNotEmpty) 'waiter': cart.waiterId,
        if (cart.waiterName.isNotEmpty) 'waiterName': cart.waiterName,
        'startedAt': DateTime.now().toUtc().toIso8601String(),
      });
      try {
        await repo.createTicket({
          'order': order.id,
          'tableCode': 'R$_roomNo',
          'tableName': 'Room $_roomNo',
          'area': 'Room Service',
          'orderType': 'room-service',
          'status': 'cooking',
        });
      } catch (_) {/* kitchen board refresh shows it later */}
      if (!context.mounted) return;
      await printKotForOrder(context, ref, table: null, order: order);
      ref.read(cartProvider.notifier).start(orderType: _type, tableName: _counterName);
      if (context.mounted) {
        showAppSnack(context, 'KOT sent for Room $_roomNo');
        Navigator.of(context).maybePop();
      }
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  /// Take-away / delivery / channel counter order: save it as a confirmed KOT order, raise the
  /// kitchen ticket, print the KOT, then clear the tray — billing happens from Pending Take Away.
  Future<void> _sendCounterKot(BuildContext context, WidgetRef ref, CartState cart) async {
    if (cart.isEmpty || _sending) return;
    setState(() => _sending = true);
    final repo = ref.read(restaurantRepoProvider);
    try {
      final order = await repo.createOrder({
        'orderType': _type,
        'tableName': _counterName,
        'items': cart.toPayload(),
        'kotPrinted': true,
        'status': 'pending',
        'guests': cart.guests > 0 ? cart.guests : 1,
        if (cart.waiterId.isNotEmpty) 'waiter': cart.waiterId,
        if (cart.waiterName.isNotEmpty) 'waiterName': cart.waiterName,
        if (cart.channelType != null) 'channelType': cart.channelType,
        if (cart.isEvent) 'isEvent': true,
        'startedAt': DateTime.now().toUtc().toIso8601String(),
      });
      try {
        await repo.createTicket({
          'order': order.id,
          'tableCode': _counterName,
          'tableName': _counterName,
          'area': _counterName,
          'orderType': _type,
          'status': 'cooking',
        });
      } catch (_) {/* kitchen board refresh shows it later */}
      if (!context.mounted) return;
      await printKotForOrder(context, ref, table: null, order: order);
      ref.read(cartProvider.notifier).clear();
      ref.read(cartProvider.notifier).start(orderType: _type, tableName: _counterName);
      if (mounted) {
        _name.clear();
        _phone.clear();
        _address.clear();
      }
      if (context.mounted) {
        showAppSnack(context, 'KOT sent to the kitchen — bill it from Pending Take Away.');
      }
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _bill(BuildContext context, WidgetRef ref, CartState cart) {
    // Standalone checkout needs 'restaurant-billing-settlement' (web OrderPanel disables
    // Generate Bill without it; the server's checkAccess rejects it too).
    final u = ref.read(currentUserProvider);
    if (u != null && !u.can(Permits.billingSettlement)) {
      showAppSnack(context, 'You do not have permission to generate/settle bills.', error: true);
      return;
    }
    // Bar Shop (web OrderPanel `isBarShop = modules.includes('bar-shop') && orderType !== 'dine-in'`):
    // "Confirmation" records the order exactly as a KOT would, prints NO KOT, and drops straight into
    // Process Payment on that order (the same `/pos/checkout {orderId}` path every table bill uses).
    if ((u?.modules ?? const <String>[]).contains('bar-shop') && _type != 'dine-in' && !_isRoom) {
      _confirmBarShopOrder(context, ref, cart);
      return;
    }
    final items = cart.toPayload();
    void open(List<Map<String, dynamic>> lines) => showPaymentSheet(context, ref,
        table: RestaurantTable(
            id: '', name: _isChannel ? _counterName : (_type == 'bar' ? 'Bar Counter' : 'Take Away')),
        orders: const [],
        standaloneItems: lines,
        orderType: _type, onDone: _afterPaid);
    // Happy Hour: a take-away / delivery cart has no order on the server, so the server prices it
    // here (web quoteHappyHourPrices + runAfterBillPricing('open') for the cart). The standalone
    // checkout saves the prices it is sent, so the bill must not open with unchecked prices.
    if (u?.printConfig['happyHourEnabled'] == true && !_isRoom) {
      ref.read(restaurantRepoProvider).quoteHappyHourPrices({
        'orderType': _type,
        'previousItems': const <Map<String, dynamic>>[],
        'items': items,
        'billStage': 'open',
      }).then((priced) {
        if (context.mounted) open(priced.isEmpty ? items : priced);
      }).catchError((Object e) {
        if (context.mounted) {
          showAppSnack(context, 'Could not check Happy Hour prices. Please try again.', error: true);
        }
      });
      return;
    }
    open(items);
  }

  void _afterPaid() {
    if (mounted) {
      _name.clear();
      _phone.clear();
      _address.clear();
    }
    ref.read(cartProvider.notifier).clear();
    ref.read(cartProvider.notifier).start(orderType: _type, tableName: _counterName);
  }

  Future<void> _confirmBarShopOrder(BuildContext context, WidgetRef ref, CartState cart) async {
    if (cart.isEmpty || _sending) return;
    setState(() => _sending = true);
    final repo = ref.read(restaurantRepoProvider);
    try {
      final order = await repo.createOrder({
        'orderType': _type,
        'tableName': _counterName,
        'items': cart.toPayload(),
        'kotPrinted': true, // recorded as confirmed; the ticket itself is never printed for bar-shop
        'status': 'pending',
        'guests': cart.guests > 0 ? cart.guests : 1,
        if (cart.waiterId.isNotEmpty) 'waiter': cart.waiterId,
        if (cart.waiterName.isNotEmpty) 'waiterName': cart.waiterName,
        if (cart.channelType != null) 'channelType': cart.channelType,
        if (cart.isEvent) 'isEvent': true,
        'startedAt': DateTime.now().toUtc().toIso8601String(),
      });
      try {
        await repo.createTicket({
          'order': order.id,
          'tableCode': _counterName,
          'tableName': _counterName,
          'area': _counterName,
          'orderType': _type,
          'status': 'cooking',
        });
      } catch (_) {/* kitchen board refresh shows it later */}
      if (!context.mounted) return;
      showAppSnack(context, 'Order confirmed');
      showPaymentSheet(context, ref,
          table: RestaurantTable(id: '', name: _counterName),
          orders: [order],
          orderType: _type,
          onDone: _afterPaid);
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }
}

/// An Open Item on the tray, with its own quantity buttons.
class _OpenLine extends ConsumerWidget {
  final CartLine line;
  const _OpenLine({required this.line});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Container(
        padding: const EdgeInsets.fromLTRB(14, 8, 8, 8),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
          border: Border.all(color: AppColors.primary.withValues(alpha: 0.35)),
        ),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(line.item.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
              const SizedBox(height: 3),
              Text('${inr(line.unitPrice)} • Open Item', style: AppText.bodySm),
            ]),
          ),
          IconButton(
              tooltip: tr('Less'),
              onPressed: () => ref.read(cartProvider.notifier).dec(line.key),
              icon: const Icon(Icons.remove_circle_outline_rounded)),
          Text(numQty(line.qty), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
          IconButton(
              tooltip: tr('More'),
              onPressed: () => ref.read(cartProvider.notifier).setQty(line.key, line.qty + 1),
              icon: const Icon(Icons.add_circle_outline_rounded)),
        ]),
      );
}

class _Row extends ConsumerWidget {
  final MenuItem item;
  final String hhLabel;
  const _Row({super.key, required this.item, this.hhLabel = ''});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final qty = ref.watch(cartProvider.select((c) => c.qtyOf(item.id)));
    return Container(
        padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
          border: Border.all(
              color: qty > 0
                  ? AppColors.primary.withValues(alpha: 0.35)
                  : AppColors.lineSoft),
          boxShadow: [
            BoxShadow(
                color: AppColors.shadow.withValues(alpha: 0.05),
                blurRadius: 12,
                offset: const Offset(0, 4)),
          ],
        ),
        child: Row(children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: item.image.isEmpty
                ? Container(
                    width: 56,
                    height: 56,
                    color: AppColors.primarySoft,
                    child: const Icon(Icons.restaurant_menu_rounded, color: AppColors.primaryDeep))
                : CachedNetworkImage(
                    imageUrl: item.image,
                    width: 56,
                    height: 56,
                    fit: BoxFit.cover,
                    memCacheWidth: 160,
                    errorWidget: (_, __, ___) => Container(
                        width: 56,
                        height: 56,
                        color: AppColors.primarySoft,
                        child: const Icon(Icons.restaurant_menu_rounded, color: AppColors.primaryDeep)),
                  ),
          ),
          const SizedBox(width: 12),
          Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                Row(children: [
                  DietMark(item.veg ? 'veg' : 'non-veg'),
                  const SizedBox(width: 8),
                  Expanded(
                      child: Text(item.name,
                          style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.1),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis)),
                ]),
                const SizedBox(height: 3),
                if (hhLabel.isNotEmpty)
                  Text(hhLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption.copyWith(color: AppColors.primaryDeep, fontWeight: FontWeight.w800)),
                Text(
                    '${inr(item.price)} • ${item.categoryLabel.isEmpty ? 'General' : item.categoryLabel}${item.uomConversions.isNotEmpty || item.rateOptions.isNotEmpty ? ' • options' : ''}',
                    style: AppText.bodySm.copyWith(
                        fontFeatures: const [
                          FontFeature.tabularFigures()
                        ])),
              ])),
          const SizedBox(width: 10),
          if (qty == 0)
            SizedBox(
              width: 82,
              child: GradientButton(
                label: 'ADD',
                tone: ActionTone.ink,
                height: 40,
                radius: 12,
                fontSize: 13,
                onPressed: () => addMenuItem(context, ref, item),
              ),
            )
          else
            Container(
              decoration: BoxDecoration(
                gradient: AppColors.inkGradient,
                borderRadius: BorderRadius.circular(12),
                boxShadow: [
                  BoxShadow(
                      color: AppColors.ink.withValues(alpha: 0.26),
                      blurRadius: 10,
                      offset: const Offset(0, 4)),
                ],
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                SizedBox(
                  width: 36,
                  height: 40,
                  child: IconButton(
                      padding: EdgeInsets.zero,
                      onPressed: () =>
                          ref.read(cartProvider.notifier).decItem(item.id),
                      icon: const Icon(Icons.remove_rounded,
                          color: Colors.white, size: 18)),
                ),
                Container(
                  constraints: const BoxConstraints(minWidth: 26),
                  alignment: Alignment.center,
                  child: Text(numQty(qty),
                      style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                          fontSize: 15,
                          fontFeatures: [
                            FontFeature.tabularFigures()
                          ])),
                ),
                SizedBox(
                  width: 36,
                  height: 40,
                  child: IconButton(
                      padding: EdgeInsets.zero,
                      onPressed: () =>
                          addMenuItem(context, ref, item),
                      icon: const Icon(Icons.add_rounded,
                          color: Colors.white, size: 18)),
                ),
              ]),
            ),
        ]),
    );
  }
}
