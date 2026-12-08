import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/billing/gstin_lookup.dart';
import '../../../core/utils/gstin.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/notice_slip.dart';
import '../../../core/print/print_service.dart';
import '../../../core/print/print_ui.dart';
import '../../../core/print/receipt_builder.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../kitchen/data/ops_models.dart';
import '../../kitchen/kitchen_state.dart';
import '../../menu/data/menu_models.dart';
import '../../menu/menu_state.dart';
import '../../menu/menu_visibility.dart';
import '../../orders/data/order_models.dart';
import '../cart_controller.dart';
import '../add_item.dart';
import '../data/table_models.dart';
import '../floor_state.dart';
import '../happy_hour_cart.dart';
import '../happy_hour_state.dart';
import '../kot_print.dart';
import '../combo_kot.dart';
import '../category_search.dart';
import '../open_item_sheet.dart';
import '../../menu/menu_search.dart';
import '../table_actions.dart';
import 'payment_sheet.dart' show roomNumberOf, showPaymentSheet;
import 'split_bill_sheet.dart' show showSplitBillSheet;
import 'table_ops_menu.dart';
import 'happy_hour_widgets.dart';
import '../../reports/presentation/remark_dialog.dart' show askBillRemark;
import '../../../shared/widgets/app_sheet.dart';

final _orderStaffProvider = FutureProvider.autoDispose((ref) async {
  try {
    return await ref.watch(restaurantRepoProvider).staff();
  } catch (_) {
    return <StaffMember>[];
  }
});

final _saleTypesProvider = FutureProvider.autoDispose((ref) async {
  try {
    final rows = await ref.watch(restaurantRepoProvider).saleTypeMasters();
    return [
      for (final r in rows)
        if (r['active'] != false && (r['name'] ?? '').toString().isNotEmpty) r['name'].toString()
    ];
  } catch (_) {
    return <String>[];
  }
});

bool _live(RestaurantOrder o) =>
    o.items.isNotEmpty && o.status != 'cancelled' && o.status != 'completed';

/// Order panel for a table (web: the Add KOT / Edit KOT window). Flow, with the web's names:
///   Add KOT → pick dishes (Menu) → Order Items → **Confirmation** (KOT Confirmation preview →
/// "Okay, Send KOT": saves the order, creates the kitchen ticket and prints it) → **KOT Print**.
/// As on the web there is no billing on this screen — Split Bill, Merge and Make Bill are in
/// Table Ops. Every Add KOT round is its own order (a "KOT"); the table's bill settles them all.
class TableOrderScreen extends ConsumerStatefulWidget {
  final String tableId;
  final String? editOrderId;
  /// Opened from the floor's Event pill → a new order here is an event order.
  final bool isEvent;
  const TableOrderScreen({super.key, required this.tableId, this.editOrderId, this.isEvent = false});

  @override
  ConsumerState<TableOrderScreen> createState() => _TableOrderScreenState();
}

/// Order menu layout: list rows or large photo cards (web "Cards" / "Visual Photo"). Kept while the app runs.
final menuPhotoViewProvider = StateProvider<bool>((ref) => false);

class _TableOrderScreenState extends ConsumerState<TableOrderScreen>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late final TabController _tabs;
  final _search = TextEditingController();
  final _searchFocus = FocusNode();
  final _menuScroll = ScrollController();
  /// The Pax / waiter card and the Happy Hour bar, which sit above the menu search.
  final _topKey = GlobalKey();
  /// True once the menu search has scrolled out of sight: a button then brings it back.
  final _searchGone = ValueNotifier<bool>(false);
  bool _keyboardOpen = false;
  /// Searching with the keyboard open.
  bool _typing = false;
  final _orderNoteCtrl = TextEditingController();
  bool _sending = false;
  List<RestaurantOrder> _orders = [];
  bool _loading = true;
  String? _error;
  String _diet = '';
  String _sub = '';
  /// The "Happy Hour" chip (web MenuList): only the dishes with an offer running now.
  bool _hhTab = false;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this);
    _tabs.addListener(() {
      if (_tabs.index != 0) {
        _searchFocus.unfocus();
        _searchGone.value = false;
      }
      setState(() {});
    });
    _search.addListener(() => setState(() {}));
    _searchFocus.addListener(_syncKeyboard);
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(_boot);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tabs.dispose();
    _search.dispose();
    _searchFocus.dispose();
    _menuScroll.dispose();
    _searchGone.dispose();
    _orderNoteCtrl.dispose();
    super.dispose();
  }

  @override
  void didChangeMetrics() => _syncKeyboard();

  // Read from the window itself: the app shell around this screen has already used up the keyboard inset.
  void _syncKeyboard() {
    if (!mounted) return;
    final open = View.of(context).viewInsets.bottom > 0;
    final typing = open && _searchFocus.hasFocus;
    if (open == _keyboardOpen && typing == _typing) return;
    final started = typing && !_typing;
    setState(() {
      _keyboardOpen = open;
      _typing = typing;
    });
    if (started) _showSearchAtTop();
  }

  double get _topHeight => _topKey.currentContext?.size?.height ?? 0;

  bool _watchSearch(ScrollMetrics metrics, int depth) {
    if (depth == 0) _searchGone.value = metrics.pixels > _topHeight + 70;
    return false;
  }

  /// Scrolls the cards above the search out of the way, so the keyboard leaves room for the results.
  void _showSearchAtTop() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _menuScroll.positions.length != 1) return;
      _menuScroll.animateTo(math.min(_topHeight, _menuScroll.position.maxScrollExtent),
          duration: const Duration(milliseconds: 220), curve: Curves.easeOut);
    });
  }

  RestaurantTable? get _table {
    try {
      return ref.read(floorProvider).tables.firstWhere((t) => t.id == widget.tableId);
    } catch (_) {
      return null;
    }
  }

  String get _orderType => (_table?.isBar ?? false) ? 'bar' : 'dine-in';

  /// What a new KOT of this table is saved as: its Channel Master zone (web resolveTableZoneKey) —
  /// 'dine-in' or 'bar' unless the table belongs to another channel.
  String get _newOrderType => _table?.channelZone ?? _orderType;

  /// Floor-only login: new KOTs, print and cancel. No edit, transfer, billing or discount.
  bool get _tableOnly => ref.read(currentUserProvider)?.tableOnly ?? false;

  Future<void> _boot() async {
    await _reload();
    if (!mounted) return;
    final cart = ref.read(cartProvider);
    final t = _table;
    final editId = _tableOnly ? null : widget.editOrderId;
    if (editId != null) {
      final o = _orders.where((x) => x.id == editId).toList();
      if (o.isNotEmpty) _loadIntoCart(o.first);
    } else if (cart.tableId != widget.tableId) {
      final last = _orders.where(_live).toList();
      ref.read(cartProvider.notifier).start(
            tableId: widget.tableId,
            tableName: t?.name ?? 'Table',
            orderType: _orderType,
            guests: last.isNotEmpty ? last.last.guests : (t?.guestsCurrent ?? 0),
            waiterId: last.isNotEmpty ? last.last.waiter : '',
            waiterName: last.isNotEmpty ? last.last.waiterName : '',
          );
    }
    // Event: opened from the floor's Event pill (web openTable isEvent) or the table already runs
    // an event order — every KOT on it stays an event order (isEvent on order + bill).
    final eventOrder = widget.isEvent || _orders.where(_live).any((o) => o.isEvent);
    if (eventOrder && editId == null) {
      ref.read(cartProvider.notifier).meta(isEvent: true);
    }
  }

  Future<void> _reload() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(restaurantRepoProvider).tableOrders(widget.tableId);
      if (mounted) {
        setState(() => _orders = list);
        // A KOT was edited / cancelled / transferred from here — keep the Kitchen & Orders boards in step.
        ref.read(kitchenProvider.notifier).load();
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = errorMessage(e);
          _orders = ref.read(floorProvider).ordersFor(widget.tableId);
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// A saved order line as a cart line. [sent] false = a fresh, fully editable copy (Copy KOT).
  CartLine _lineFrom(OrderItem it, Map<String, MenuItem> byId, {bool sent = true}) {
    final m = it.isOpenItem ? null : byId[it.itemId];
    final plain = it.selectedUom.isEmpty && it.rateLabel.isEmpty;
    return CartLine(
        item: m ??
            MenuItem(
                id: it.itemId.isEmpty ? 'open-${it.id}' : it.itemId,
                name: it.name,
                category: it.category,
                categoryLabel: 'Open Item',
                price: it.unitPrice),
        qty: it.quantity,
        notes: it.notes,
        isOpenItem: m == null,
        openPrice: it.unitPrice,
        kotStationId: it.kotStation,
        selectedUom: it.selectedUom,
        uomFactor: it.uomFactor,
        rateLabel: it.rateLabel,
        // A plain dish follows the live menu price (as on web); a unit / rate line keeps its own.
        // An offer line keeps its offer price while it is the same sale (Edit KOT); a copy is a NEW
        // sale at the normal price, priced again by the server (web Copy KOT: normalUnitPrice).
        fixedPrice: sent && it.isHappyHourLine
            ? it.unitPrice
            : (m != null && plain ? null : it.normalUnitPrice),
        happyHour: sent ? it.happyHour : const {},
        status: sent ? it.status : '',
        minQty: sent ? (it.sentQuantity > 0 ? it.sentQuantity : it.quantity) : 0);
  }

  /// Edit KOT — load an existing order's lines into the cart; Confirmation then updates that order.
  void _loadIntoCart(RestaurantOrder o) {
    final byId = {for (final m in ref.read(menuProvider).items) m.id: m};
    ref.read(cartProvider.notifier).start(
          tableId: widget.tableId,
          tableName: o.tableName,
          orderType: o.orderType,
          editingOrderId: o.id,
          guests: o.guests,
          waiterId: o.waiter,
          waiterName: o.waiterName,
          initial: [for (final it in o.items.where((i) => !i.cancelled)) _lineFrom(it, byId)],
        );
    _tabs.animateTo(1);
  }

  /// NC tag button (web: shown only when the restaurant has NC enabled, and never to a waiter).
  bool get _ncAvailable {
    final u = ref.read(currentUserProvider);
    if (u == null || u.tableOnly) return false;
    return u.printConfig['ncEnabled'] == true && normalizeRole(u.role) != 'waiter';
  }

  Widget _ncButton() {
    final tag = ref.watch(ncTagProvider(widget.tableId));
    return Tooltip(
      message: tr(tag != null
          ? 'NC Tagged ✓${tag.reason.isEmpty ? '' : ' — ${tag.reason}'} (tap to clear)'
          : 'NC — Non-Chargeable'),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () {
            if (tag != null) {
              ref.read(ncTagProvider(widget.tableId).notifier).state = null;
              showAppSnack(context, 'NC tag removed');
              return;
            }
            _tagNc();
          },
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            width: 38,
            height: 34,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: tag != null ? AppColors.warning : Colors.transparent,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppColors.warning, width: 1.5),
            ),
            child: Text('NC',
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    color: tag != null ? Colors.white : AppColors.warningDark)),
          ),
        ),
      ),
    );
  }

  /// "Mark as Non-Chargeable" (web OrderPanel NC dialog) — reason optional; the order carries on as
  /// normal (KOT, print) and Make Bill then offers NC straight away.
  Future<void> _tagNc() async {
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        scrollable: true,
        title: const Text('Mark as Non-Chargeable'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text(
              'Continue the order as normal — print KOT, then complete billing. A price-less bill (no amount shown) will be generated and recorded in the NC Report.',
              style: AppText.bodySm),
          const SizedBox(height: 12),
          TextField(
              controller: c,
              autofocus: true,
              minLines: 2,
              maxLines: 3,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                  labelText: tr('Reason (optional)'), hintText: tr('e.g. Staff meal, Complimentary, Spoilage…'))),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text(L.cancel)),
          FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.warning),
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Confirm NC')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    ref.read(ncTagProvider(widget.tableId).notifier).state = (reason: c.text.trim());
    showAppSnack(context, 'Tagged Non-Chargeable — complete it from Make Bill');
  }

  /// The KOT being edited (Edit KOT), from the freshly loaded orders.
  RestaurantOrder? get _editingOrder {
    final id = ref.read(cartProvider).editingOrderId;
    if (id == null) return null;
    for (final o in _orders) {
      if (o.id == id) return o;
    }
    return null;
  }

  /// The server-side (already sent) item behind a cart line of the KOT being edited.
  OrderItem? _sentItemFor(CartLine l) {
    final o = _editingOrder;
    if (o == null) return null;
    for (final it in o.items) {
      if (it.cancelled) continue;
      final key = it.itemId.isEmpty ? 'open-${it.id}' : it.itemId;
      if (key == l.item.id && it.selectedUom == l.selectedUom && it.rateLabel == l.rateLabel) return it;
    }
    return null;
  }

  /// After an item of the edited KOT was cancelled / transferred, reload that KOT into the cart so the
  /// sent quantities are right again — keeping whatever NEW (unsent) lines and units were already added.
  Future<void> _resyncEditCart() async {
    final cart = ref.read(cartProvider);
    final id = cart.editingOrderId;
    if (id == null || !mounted) return;
    final newLines = [for (final l in cart.lines.values) if (l.minQty == 0) l];
    final extra = {for (final l in cart.lines.values) if (l.minQty > 0 && l.qty > l.minQty) l.key: l.qty - l.minQty};
    final o = _editingOrder;
    if (o == null || o.status == 'cancelled' || o.items.every((i) => i.cancelled)) {
      // the whole KOT is gone — nothing left to edit
      ref.read(cartProvider.notifier).start(
          tableId: widget.tableId, tableName: _table?.name ?? 'Table', orderType: _orderType, guests: cart.guests);
      if (newLines.isNotEmpty) ref.read(cartProvider.notifier).addLines(newLines);
      return;
    }
    _loadIntoCart(o);
    final n = ref.read(cartProvider.notifier);
    if (newLines.isNotEmpty) n.addLines(newLines);
    extra.forEach((key, d) {
      final cur = ref.read(cartProvider).lines[key];
      if (cur != null) n.setQty(key, cur.qty + d);
    });
  }

  Widget _editBanner(CartState cart) {
    final o = _editingOrder;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.fromLTRB(12, 8, 6, 8),
      decoration: BoxDecoration(
          color: AppColors.primaryFaint,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.primary.withValues(alpha: 0.3))),
      child: Row(children: [
        const Icon(Icons.edit_note_rounded, color: AppColors.primaryDeep),
        const SizedBox(width: 8),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('EDIT MODE${o == null || o.orderNo.isEmpty ? '' : ' · ${o.orderNo}'}',
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: AppColors.primaryDeep, letterSpacing: 0.5)),
            const Text('Sent items can be cancelled or transferred; add more from the Menu.', style: AppText.caption),
          ]),
        ),
        TextButton(
          onPressed: () {
            ref.read(cartProvider.notifier).start(
                tableId: widget.tableId, tableName: _table?.name ?? 'Table', orderType: _orderType, guests: cart.guests);
            _tabs.animateTo(0);
          },
          child: const Text('Exit'),
        ),
      ]),
    );
  }

  // ── Happy Hour (web useHappyHourOnScreen + HappyHourBar + freeUnitHints) ──────────────────────

  /// While a switch change is being saved: the "off" value it is changing to (null = idle).
  bool? _hhPending;

  HappyHourScreen _hhScreen(CartState cart, List<RestaurantOrder> active) {
    final offers = ref.watch(runningHappyHourProvider);
    if (offers.isEmpty) return HappyHourScreen.none;
    final channel = happyHourChannelFor(
        isEvent: cart.isEvent || active.any((o) => o.isEvent),
        orderType: active.isNotEmpty ? active.first.orderType : null,
        tableZone: _table?.channelZone ?? _orderType);
    return happyHourScreenFor(
        offers: offers,
        channel: channel,
        menu: ref.read(menuProvider).items,
        off: active.any((o) => o.happyHourOff),
        graceOn: active.any((o) => o.happyHourGraceOn));
  }

  Widget _happyHourBar(CartState cart, List<RestaurantOrder> active) {
    final s = _hhScreen(cart, active);
    final orderOff = active.any((o) => o.happyHourOff);
    if (!s.running && !orderOff) return const SizedBox.shrink();
    final u = ref.read(currentUserProvider);
    // Web canSwitchHappyHour: the permission, and a saved order on this table to switch.
    final canSwitch = (u?.can(Permits.happyHourSwitch) ?? false) && active.isNotEmpty;
    return HappyHourBarView(
      running: s.running,
      endsAt: s.endsAt,
      grace: s.grace,
      graceSeconds: s.graceSeconds,
      off: _hhPending ?? hhBarOff(s, orderOff: orderOff, graceOn: active.any((o) => o.happyHourGraceOn)),
      busy: _hhPending != null,
      onSwitch: canSwitch ? (on) => _switchHappyHour(on, inGrace: s.grace) : null,
    );
  }

  Future<void> _switchHappyHour(bool on, {required bool inGrace}) async {
    // Unsaved KOT edits must be saved or dropped before prices change (web requestKotSave).
    if (ref.read(cartProvider).editingOrderId != null) {
      showAppSnack(context, 'Save or discard the KOT changes first.', error: true);
      return;
    }
    setState(() => _hhPending = !on);
    try {
      await ref.read(restaurantRepoProvider).setTableHappyHour(
          inGrace ? {'tableId': widget.tableId, 'grace': on} : {'tableId': widget.tableId, 'off': !on});
      await _reload();
      ref.read(floorProvider.notifier).load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _hhPending = null);
    }
  }

  /// The server's prices for the unsent units (see happy_hour_cart.dart), kept while a newer quote loads.
  Map<String, HhQuoted> _hhQuoted = const {};

  void _watchHappyHourQuote(CartState cart, List<RestaurantOrder> active) {
    final s = _hhScreen(cart, active);
    final edited = cart.editingOrderId == null ? null : _editingOrder;
    final body = hhQuoteBody(cart,
        // The channel the server prices this KOT on when it is saved.
        channel: cart.isEvent || (edited?.isEvent ?? false) ? 'event' : (edited?.orderType ?? _newOrderType),
        offered: s.labels.keys.toSet(),
        graceOn: active.any((o) => o.happyHourGraceOn),
        offers: s.offers);
    if (body == null) {
      _hhQuoted = const {};
      return;
    }
    final quote = ref.watch(happyHourQuoteProvider(body)).valueOrNull;
    if (quote != null && quote.isNotEmpty) _hhQuoted = quote;
  }

  /// The cart with Happy Hour prices, beside the table's saved KOTs.
  HhCartView _hhView(CartState cart, List<RestaurantOrder> active) => happyHourCartView(cart, _hhQuoted, [
        for (final o in active)
          if (o.id != cart.editingOrderId)
            for (final it in o.items)
              (
                itemId: it.itemId,
                rateLabel: it.rateLabel,
                selectedUom: it.selectedUom,
                qty: it.quantity,
                cancelled: it.cancelled,
                hh: it.happyHour
              ),
      ]);

  /// Earned Buy X Get Y free units not on the order yet, across the table's KOTs and this new KOT.
  Map<String, ({int free, Map<String, dynamic> paidHh, String itemId, String rateLabel})> _freeHints(
      CartState cart, List<RestaurantOrder> active) {
    final s = _hhScreen(cart, active);
    if (s.offers.isEmpty) return const {};
    return freeUnitHints(_hhView(cart, active).counted, s.offers);
  }

  /// "Add 1 Free": a free claim beside the paid line, in this KOT. The server grants it only while
  /// the paid units earn it, otherwise it is charged (web addFreeItemToOrder / addFreeUnit).
  void _addFreeUnit(({int free, Map<String, dynamic> paidHh, String itemId, String rateLabel}) h) {
    final menuItem = ref.read(menuProvider).items.where((m) => m.id == h.itemId).firstOrNull;
    if (menuItem == null) return;
    ref.read(cartProvider.notifier).addLines([
      CartLine(item: menuItem, qty: 1, rateLabel: h.rateLabel, fixedPrice: 0, happyHour: freeClaimOf(h.paidHh)),
    ]);
    showAppSnack(context, '1 free ${menuItem.name} added');
  }

  // ── build ────────────────────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    ref.watch(floorProvider); // keep the table card data live
    final menu = ref.watch(menuProvider);
    final cart = ref.watch(cartProvider);
    final table = _table;
    final active = _orders.where(_live).toList();
    _watchHappyHourQuote(cart, active);

    return Scaffold(
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Flexible(child: Text(table?.name ?? 'Table', style: AppText.title, overflow: TextOverflow.ellipsis)),
            if (active.isNotEmpty) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                    color: AppColors.warningSoft, borderRadius: BorderRadius.circular(999)),
                child: const Text(L.activeOrder,
                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppColors.warningDark)),
              ),
            ],
          ]),
          if (table != null)
            Text('${table.area} · ${table.seats}s · ${orderTypeLabel(_orderType)}', style: AppText.caption),
        ]),
        actions: [
          if (_ncAvailable) _ncButton(),
          if (table != null)
            IconButton(
              tooltip: tr(L.tableOps),
              icon: const Icon(Icons.restaurant_rounded),
              onPressed: () => showTableOpsMenu(context, ref,
                  table: table, orders: active, onChanged: _reload),
            ),
        ],
        bottom: TabBar(
          controller: _tabs,
          tabs: [
            Tab(text: tr('Menu')),
            Tab(text: tr('${L.orderItems}${cart.isEmpty ? '' : ' (${cart.count})'}')),
          ],
        ),
      ),
      // Only the title bar and its tabs stay fixed: the Pax / waiter card, Happy Hour bar, search and
      // filters scroll with each tab's content, so the dishes keep the screen when the keyboard is open.
      body: Column(
        children: [
          Expanded(
            child: TabBarView(
              controller: _tabs,
              children: [_menuTab(menu, cart, active), _itemsTab(cart, active)],
            ),
          ),
          if (!cart.isEmpty && _tabs.index == 0) _cartBar(cart, _hhView(cart, active).subtotal),
        ],
      ),
    );
  }

  // ── header: Pax · waiter · guest details ────────────────────────────────────────────────────

  Widget _header(CartState cart, {EdgeInsets margin = const EdgeInsets.fromLTRB(16, 8, 16, 0)}) {
    final staff = ref.watch(_orderStaffProvider);
    final waiters = (staff.valueOrNull ?? [])
        .where((s) => ['waiter', 'manager'].contains(s.role.toLowerCase()))
        .toList();
    return Container(
      margin: margin,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
          color: AppColors.canvas,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.line)),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
        const Icon(Icons.group_rounded, size: 18, color: AppColors.muted),
        const SizedBox(width: 2),
        const Text('${L.pax} ', style: AppText.caption),
        IconButton(
            visualDensity: VisualDensity.compact,
            onPressed: cart.guests > 0
                ? () => ref.read(cartProvider.notifier).meta(guests: cart.guests - 1)
                : null,
            icon: const Icon(Icons.remove_circle_outline_rounded, size: 20)),
        Text(cart.guests == 0 ? '—' : '${cart.guests}', style: const TextStyle(fontWeight: FontWeight.w800)),
        IconButton(
            visualDensity: VisualDensity.compact,
            onPressed: () => ref.read(cartProvider.notifier).meta(guests: cart.guests + 1),
            icon: const Icon(Icons.add_circle_outline_rounded, size: 20, color: AppColors.primaryDeep)),
        Expanded(
          child: DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              isExpanded: true,
              value: waiters.any((w) => w.id == cart.waiterId) ? cart.waiterId : null,
              hint: const Text(L.selectWaiter, style: TextStyle(fontSize: 13)),
              items: [
                for (final w in waiters)
                  DropdownMenuItem(value: w.id, child: Text(w.name, style: const TextStyle(fontSize: 13))),
              ],
              onChanged: (v) {
                final w = waiters.firstWhere((e) => e.id == v, orElse: () => waiters.first);
                ref.read(cartProvider.notifier).meta(waiterId: v ?? '', waiterName: w.name);
              },
            ),
          ),
        ),
        IconButton(
          tooltip: tr(L.guestDetails),
          visualDensity: VisualDensity.compact,
          icon: const Icon(Icons.badge_outlined),
          onPressed: _guestDetails,
        ),
        ]),
        _tagChips(),
      ]),
    );
  }

  /// Web Add KOT header buttons: Post to Room / In-House Guest (hotel tenants) and Staff Discount.
  Widget _tagChips() {
    final user = ref.watch(currentUserProvider);
    final tableOnly = user?.tableOnly ?? false;
    // Post to Room and Staff Discount are billing tags.
    final hotel = !tableOnly && (user?.modules ?? const []).contains('hotel');
    final staffOn = !tableOnly && user?.printConfig['staffDiscountEnabled'] == true;
    final saleTypes = ref.watch(_saleTypesProvider).valueOrNull ?? const <String>[];
    if (!hotel && !staffOn && saleTypes.isEmpty) return const SizedBox.shrink();
    final saleType = ref.watch(cartProvider.select((c) => c.channelType));
    final tag = ref.watch(roomTagProvider(widget.tableId));
    final staff = ref.watch(staffDiscountTagProvider(widget.tableId));
    Widget room(String label, IconData icon, bool charge) {
      final on = tag != null && tag.chargeToRoom == charge;
      return FilterChip(
        avatar: on ? null : Icon(icon, size: 16),
        label: Text(on ? '$label · ${roomNumberOf(tag.booking)}' : label, style: const TextStyle(fontSize: 12)),
        visualDensity: VisualDensity.compact,
        selected: on,
        onSelected: (_) => _pickRoom(chargeToRoom: charge),
      );
    }

    return Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
      if (saleTypes.isNotEmpty)
        DropdownButtonHideUnderline(
          child: DropdownButton<String>(
            isDense: true,
            value: saleTypes.contains(saleType) ? saleType : '',
            style: AppText.bodySm,
            items: [
              const DropdownMenuItem(value: '', child: Text('Sale Type')),
              for (final s in saleTypes) DropdownMenuItem(value: s, child: Text(s)),
            ],
            onChanged: (v) => ref.read(cartProvider.notifier).meta(channelType: v ?? ''),
          ),
        ),
      if (hotel) room(L.postToRoom, Icons.hotel_rounded, true),
      if (hotel) room('In-House Guest', Icons.badge_rounded, false),
      if (staffOn)
        FilterChip(
          avatar: staff ? null : const Icon(Icons.discount_outlined, size: 16),
          label: const Text(L.staffDiscount, style: TextStyle(fontSize: 12)),
          visualDensity: VisualDensity.compact,
          selected: staff,
          onSelected: (v) => ref.read(staffDiscountTagProvider(widget.tableId).notifier).state = v,
        ),
    ]);
  }

  /// Checked-in room picker for the two room tags — tags only; billing happens at Make Bill.
  Future<void> _pickRoom({required bool chargeToRoom}) async {
    final rooms = ref.read(restaurantRepoProvider).checkedInBookings();
    final notifier = ref.read(roomTagProvider(widget.tableId).notifier);
    final tagged = notifier.state != null;
    var query = '';
    await showAppSheet<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(chargeToRoom ? L.postToRoom : 'In-House Guest', style: AppText.h3),
            const SizedBox(height: 8),
            TextField(
              onChanged: (v) => setS(() => query = v.trim().toLowerCase()),
              decoration: InputDecoration(
                  hintText: tr('Search by room number or guest name…'), prefixIcon: Icon(Icons.search_rounded)),
            ),
            Flexible(
              child: FutureBuilder<List<Map<String, dynamic>>>(
                future: rooms,
                builder: (_, snap) {
                  if (snap.hasError) {
                    return Padding(padding: const EdgeInsets.all(12), child: Text(errorMessage(snap.error!)));
                  }
                  if (!snap.hasData) {
                    return const Padding(padding: EdgeInsets.all(12), child: LinearProgressIndicator());
                  }
                  final list = snap.data!
                      .where((b) => '${roomNumberOf(b)} ${b['guestName'] ?? ''}'.toLowerCase().contains(query))
                      .toList();
                  if (list.isEmpty) {
                    return const Padding(padding: EdgeInsets.all(12), child: Text('No checked-in guests found.'));
                  }
                  return ListView.builder(
                    shrinkWrap: true,
                    itemCount: list.length,
                    itemBuilder: (_, i) {
                      final b = list[i];
                      return ListTile(
                        title: Text('Room ${roomNumberOf(b)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text((b['guestName'] ?? '').toString()),
                        onTap: () {
                          notifier.state = (booking: b, chargeToRoom: chargeToRoom);
                          Navigator.of(ctx).pop();
                        },
                      );
                    },
                  );
                },
              ),
            ),
            if (tagged)
              TextButton(
                onPressed: () {
                  notifier.state = null;
                  Navigator.of(ctx).pop();
                },
                child: const Text('Remove room tag'),
              ),
          ]),
        ),
      ),
    );
  }

  /// Guest Details (web CreateOrderDialog): Pax, waiter, customer and company — kept for the bill.
  void _guestDetails() {
    final g = ref.read(guestDetailsProvider(widget.tableId));
    final name = TextEditingController(text: g?.name ?? '');
    final phone = TextEditingController(text: g?.phone ?? '');
    final address = TextEditingController(text: g?.address ?? '');
    final company = TextEditingController(text: g?.company ?? '');
    final gstin = TextEditingController(text: g?.gstin ?? '');
    final state = TextEditingController(text: g?.state ?? '');
    final stateCode = TextEditingController(text: g?.stateCode ?? '');
    final pincode = TextEditingController(text: g?.pincode ?? '');
    final notes = TextEditingController(
        text: g?.notes ?? ref.read(orderNoteProvider(widget.tableId)));
    var isCompany = g?.isCompany ?? false;
    // Web OrderPanel GstinField: a typed GSTIN fills company and billing address.
    var gstFetched = (g?.gstin ?? '').trim().toUpperCase();
    Future<void> fillFromGstin(String value) async {
      final v = value.trim().toUpperCase();
      if (!isValidGstin(v) || v == gstFetched) return;
      gstFetched = v;
      final found = await lookupGstin(ref.read(restaurantRepoProvider), v);
      if (!mounted) return;
      company.text = found['company'] ?? company.text;
      address.text = found['address'] ?? address.text;
      state.text = found['state'] ?? state.text;
      stateCode.text = found['stateCode'] ?? stateCode.text;
      pincode.text = found['pincode'] ?? pincode.text;
    }

    final pax = TextEditingController(text: ref.read(cartProvider).guests > 0 ? '${ref.read(cartProvider).guests}' : '');
    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text(L.guestDetails, style: AppText.h2),
              const Text('Optional — for bill & records', style: AppText.caption),
              const SizedBox(height: 12),
              TextField(
                  controller: pax,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(labelText: tr('Number of Guests'), hintText: tr('Number of guests'))),
              const SizedBox(height: 10),
              SegmentedButton<bool>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: false, label: Text('Personal Info')),
                  ButtonSegment(value: true, label: Text('Company / GST')),
                ],
                selected: {isCompany},
                onSelectionChanged: (s) => setS(() => isCompany = s.first),
              ),
              const SizedBox(height: 10),
              TextField(controller: name, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: tr('Guest Name'), hintText: tr('Enter guest name'))),
              const SizedBox(height: 10),
              TextField(controller: phone, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: tr('Phone Number'), hintText: '+91 00000 00000')),
              const SizedBox(height: 10),
              TextField(controller: address, decoration: InputDecoration(labelText: tr('Address'), hintText: tr('Street, City, State'))),
              const SizedBox(height: 10),
              // State on its own line, State Code + PIN Code side by side — three fields in one row left
              // "State Code" too narrow to read or type (label cut to "Co…").
              TextField(
                  controller: state,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(labelText: tr('State'))),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                    child: TextField(
                        controller: stateCode,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(labelText: tr('State Code')))),
                const SizedBox(width: 10),
                Expanded(
                    child: TextField(
                        controller: pincode,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(labelText: tr('PIN Code')))),
              ]),
              const SizedBox(height: 10),
              TextField(
                  controller: notes,
                  maxLines: 2,
                  decoration: InputDecoration(
                      labelText: tr('Order note (KOT + bill)'),
                      hintText: tr('e.g. Jain food, birthday, less spicy…'))),
              if (isCompany) ...[
                const SizedBox(height: 10),
                TextField(controller: company, decoration: InputDecoration(labelText: tr('Company Name'), hintText: tr('Company / Business name'))),
                const SizedBox(height: 10),
                TextField(controller: gstin, textCapitalization: TextCapitalization.characters, onChanged: fillFromGstin, decoration: InputDecoration(labelText: tr('GST Number'), hintText: tr('22AAAAA0000A1Z5'))),
              ],
              const SizedBox(height: 16),
              Row(children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      ref.read(guestDetailsProvider(widget.tableId).notifier).state = null;
                      Navigator.of(ctx).pop();
                    },
                    child: const Text('Clear All'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    onPressed: () {
                      ref.read(guestDetailsProvider(widget.tableId).notifier).state = GuestDetails(
                          name: name.text.trim(),
                          phone: phone.text.trim(),
                          address: address.text.trim(),
                          isCompany: isCompany,
                          company: company.text.trim(),
                          gstin: gstin.text.trim().toUpperCase(),
                          state: state.text.trim(),
                          stateCode: stateCode.text.trim(),
                          pincode: pincode.text.trim(),
                          notes: notes.text.trim());
                      ref.read(orderNoteProvider(widget.tableId).notifier).state =
                          notes.text.trim();
                      final p = int.tryParse(pax.text);
                      if (p != null && p > 0) ref.read(cartProvider.notifier).meta(guests: p);
                      Navigator.of(ctx).pop();
                    },
                    child: const Text('Save Details'),
                  ),
                ),
              ]),
            ]),
          ),
        ),
      ),
    );
  }

  // ── Menu tab ─────────────────────────────────────────────────────────────────────────────────

  Widget _menuTab(MenuState menu, CartState cart, List<RestaurantOrder> active) {
    if (menu.loading && menu.items.isEmpty) return const ListSkeleton();
    if (menu.error != null && menu.items.isEmpty) {
      return ErrorState(message: menu.error!, onRefresh: () => ref.read(menuProvider.notifier).load());
    }
    final q = _search.text.trim().toLowerCase();
    // Dining vs Bar menu split (tenant switches dineInBarMenuEnabled / barDineInMenuEnabled) — the same
    // rule as the web; without it a dining table was offered every bar item.
    final pc = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    final orderable = [for (final m in menu.items) if (m.available && menuItemVisible(m, _orderType, pc)) m];
    final cats = [for (final c in menu.categories) if (menuCategoryVisible(c, _orderType, pc)) c];
    // The category filter is shared with other screens — ignore one that this table cannot order from.
    final selCat = cats.contains(menu.category) ? menu.category : '';
    final hasPhotos = orderable.any((m) => m.image.isNotEmpty);
    final photoView = hasPhotos && ref.watch(menuPhotoViewProvider);
    final hh = _hhScreen(cart, _orders.where(_live).toList());
    // Category search (web 2026-11-27): the search also matches category names and the pills narrow.
    final catSearch = ref.watch(categorySearchProvider);
    final pillCats = matchingCategories(cats, orderable, q, categorySearch: catSearch);
    // The Happy Hour chip disappears with the last offer, and its filter with it.
    final hasHh = hh.labels.isNotEmpty;
    final onlyHh = _hhTab && hasHh;
    final matched = [
      for (final m in orderable)
        if ((selCat.isEmpty || m.categoryLabel == selCat) &&
            (_diet != 'veg' || m.veg) &&
            (_diet != 'non-veg' || !m.veg) &&
            (!onlyHh || hh.labels.containsKey(m.id)) &&
            menuSearchMatches(m, q, categorySearch: catSearch))
          m
    ];
    final subs = onlyHh
        ? const <({String key, String label})>[]
        : barSubCategories(matched, selCat, enabled: pc['barSubCategoryEnabled'] == true);
    // A search can take the chosen sub category off the screen; the row then falls back to All.
    final sub = subs.any((s) => s.key == _sub) ? _sub : '';
    final items = sub.isEmpty ? matched : [for (final m in matched) if (subCategoryKey(m) == sub) m];
    final top = Column(key: _topKey, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _header(cart),
      _happyHourBar(cart, active),
    ]);
    final search = Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
      child: Row(children: [
        Expanded(
          child: TextField(
            controller: _search,
            focusNode: _searchFocus,
            textInputAction: TextInputAction.search,
            // Web: typing while category search is on selects "All".
            onChanged: (_) {
              if (catSearch && selCat.isNotEmpty) ref.read(menuProvider.notifier).filter(category: '');
              if (_typing) _showSearchAtTop();
            },
            decoration: InputDecoration(
                hintText: tr(catSearch ? 'Search items or categories' : L.searchMenu),
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: tr('Clear search'),
                        icon: const Icon(Icons.close_rounded),
                        onPressed: _search.clear)),
          ),
        ),
        const SizedBox(width: 8),
        IconButton.outlined(
          tooltip: tr(catSearch ? 'Category search on' : 'Category search off'),
          isSelected: catSearch,
          onPressed: () => ref.read(categorySearchProvider.notifier).toggle(),
          icon: Icon(catSearch ? Icons.manage_search_rounded : Icons.category_outlined),
        ),
        if (hasPhotos) ...[
          const SizedBox(width: 8),
          IconButton.outlined(
            tooltip: tr(photoView ? 'List view' : 'Visual Photo'),
            isSelected: photoView,
            onPressed: () => ref.read(menuPhotoViewProvider.notifier).state = !photoView,
            icon: Icon(photoView ? Icons.view_list_rounded : Icons.photo_library_outlined),
          ),
        ],
      ]),
    );
    // Diet + sub-category (web parity, light chips)
    final diet = Padding(
      padding: const EdgeInsets.fromLTRB(16, 2, 16, 0),
      child: Row(children: [
        ChoiceChip(
          label: const Text('Veg'),
          avatar: const DietMark('veg'),
          selected: _diet == 'veg',
          visualDensity: VisualDensity.compact,
          onSelected: (_) => setState(() => _diet = _diet == 'veg' ? '' : 'veg'),
        ),
        const SizedBox(width: 8),
        ChoiceChip(
          label: const Text('Non-veg'),
          avatar: const DietMark('non-veg'),
          selected: _diet == 'non-veg',
          visualDensity: VisualDensity.compact,
          onSelected: (_) =>
              setState(() => _diet = _diet == 'non-veg' ? '' : 'non-veg'),
        ),
        if (subs.isNotEmpty) ...[
          const SizedBox(width: 8),
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                for (final s in subs)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(s.label),
                      selected: sub == s.key,
                      visualDensity: VisualDensity.compact,
                      onSelected: (_) =>
                          setState(() => _sub = sub == s.key ? '' : s.key),
                    ),
                  ),
              ]),
            ),
          ),
        ],
      ]),
    );
    final pills = SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        itemCount: pillCats.length + (hasHh ? 3 : 2),
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          if (i == pillCats.length + (hasHh ? 2 : 1)) {
            return ActionChip(
              avatar: const Icon(Icons.edit_note_rounded, size: 18),
              label: const Text(L.openItem),
              onPressed: _openItemDialog,
            );
          }
          if (hasHh && i == 1) {
            return ChoiceChip(
              label: const Text('Happy Hour'),
              selected: onlyHh,
              onSelected: (_) {
                setState(() => _hhTab = true);
                ref.read(menuProvider.notifier).filter(category: '');
              },
            );
          }
          final c = i == 0 ? '' : pillCats[i - (hasHh ? 2 : 1)];
          return ChoiceChip(
            label: Text(c.isEmpty ? L.all : c),
            selected: !onlyHh && selCat == c,
            onSelected: (_) {
              setState(() {
                _hhTab = false;
                _sub = '';
              });
              ref.read(menuProvider.notifier).filter(category: c);
            },
          );
        },
      ),
    );
    Widget results() {
      if (items.isEmpty) {
        return const SliverToBoxAdapter(
          child: EmptyState(
              icon: Icons.restaurant_menu_rounded,
              title: 'No dishes match this category.',
              subtitle: 'Try selecting another category or typing a different keyword in search.'),
        );
      }
      if (photoView) {
        return SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          sliver: SliverGrid.builder(
            // Two across on a phone, more on a tablet / in landscape.
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                maxCrossAxisExtent: 220, mainAxisExtent: 232, crossAxisSpacing: 10, mainAxisSpacing: 10),
            itemCount: items.length,
            itemBuilder: (_, i) => RepaintBoundary(child: _MenuPhotoCard(item: items[i], hhLabel: hh.labels[items[i].id] ?? '', hhOffers: hh.offers)),
          ),
        );
      }
      return SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        sliver: SliverList.builder(
          itemCount: items.length,
          itemBuilder: (_, i) => RepaintBoundary(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _MenuRow(item: items[i], hhLabel: hh.labels[items[i].id] ?? '', hhOffers: hh.offers),
            ),
          ),
        ),
      );
    }

    return LayoutBuilder(builder: (context, box) {
      // While typing, leave enough room below for the search to stay at the top even with one result.
      final columns = photoView ? math.max(1, (box.maxWidth / 230).ceil()) : 1;
      final resultsHeight = (items.length / columns).ceil() * (photoView ? 232.0 : 80.0);
      final clearance = dockClearance(context);
      final bottom = _typing ? math.max(clearance, box.maxHeight - resultsHeight) : clearance;
      return Stack(children: [
        // Dragging the dishes puts the keyboard away (swiping the category pills does not).
        NotificationListener<ScrollMetricsNotification>(
          onNotification: (n) => _watchSearch(n.metrics, n.depth),
          child: NotificationListener<ScrollUpdateNotification>(
            onNotification: (n) {
              if (n.depth == 0 && n.dragDetails != null) _searchFocus.unfocus();
              return _watchSearch(n.metrics, n.depth);
            },
            child: CustomScrollView(
              controller: _menuScroll,
              slivers: [
                SliverToBoxAdapter(child: top),
                SliverToBoxAdapter(child: search),
                SliverToBoxAdapter(child: diet),
                SliverToBoxAdapter(child: pills),
                results(),
                SliverToBoxAdapter(child: SizedBox(height: bottom)),
              ],
            ),
          ),
        ),
        Positioned(
          right: 16,
          bottom: (cart.isEmpty ? MediaQuery.paddingOf(context).bottom : 0) + 12,
          child: ValueListenableBuilder<bool>(
            valueListenable: _searchGone,
            builder: (_, gone, _) => !gone || _keyboardOpen
                ? const SizedBox.shrink()
                : FloatingActionButton.small(
                    heroTag: null,
                    tooltip: tr('Back to search'),
                    backgroundColor: AppColors.navy,
                    foregroundColor: Colors.white,
                    onPressed: () {
                      _searchFocus.requestFocus();
                      _showSearchAtTop();
                    },
                    child: const Icon(Icons.search_rounded),
                  ),
          ),
        ),
      ]);
    });
  }

  Widget _cartBar(CartState cart, double subtotal) => SafeArea(
        top: false,
        child: Container(
          margin: EdgeInsets.fromLTRB(16, 0, 16, _keyboardOpen ? 6 : 12),
          decoration: BoxDecoration(
            color: AppColors.navy,
            borderRadius: BorderRadius.circular(18),
            boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 20, offset: const Offset(0, 8))],
          ),
          child: InkWell(
            onTap: () => _tabs.animateTo(1),
            borderRadius: BorderRadius.circular(18),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 16, vertical: _keyboardOpen ? 8 : 14),
              child: Row(children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(color: AppColors.primary, borderRadius: BorderRadius.circular(999)),
                  child: Text('${cart.count}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                ),
                const SizedBox(width: 10),
                const Expanded(
                    child: Text(L.orderItems,
                        style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700))),
                Text(inr(subtotal),
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 17)),
                const SizedBox(width: 6),
                const Icon(Icons.chevron_right_rounded, color: Colors.white),
              ]),
            ),
          ),
        ),
      );

  // ── Order Items tab ──────────────────────────────────────────────────────────────────────────

  Widget _itemsTab(CartState cart, List<RestaurantOrder> active) {
    final user = ref.watch(currentUserProvider);
    final canEditKot = user == null ? true : user.can(Permits.editKot);
    final table = _table;
    final locked = (table?.billPrinted ?? false) && !(user?.superAdmin ?? false);
    final hhLines = _hhView(cart, active).lines;

    return ListView(
      padding: EdgeInsets.only(bottom: dockClearance(context)),
      children: [
        _header(cart),
        _happyHourBar(cart, active),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (_loading) const Padding(padding: EdgeInsets.only(bottom: 8), child: LinearProgressIndicator()),
            if (_error != null)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: AppColors.errorSoft, borderRadius: BorderRadius.circular(10)),
                child: Row(children: [
                  Expanded(child: Text('Could not load the KOTs for this table: $_error', style: AppText.caption)),
                  TextButton(onPressed: _reload, child: const Text('Retry')),
                ]),
              ),
            if (cart.editingOrderId != null) _editBanner(cart),
            Row(children: [
              Expanded(
                  child: Text(cart.editingOrderId != null ? 'Edit KOT' : L.orderItems, style: AppText.h3)),
              TextButton.icon(
                  onPressed: _openItemDialog,
                  icon: const Icon(Icons.edit_note_rounded, size: 18),
                  label: const Text(L.openItem)),
              // Web: tenant switch, and only when there is a KOT to copy.
              if (user?.printConfig['copyKotEnabled'] == true && _orders.any((o) => o.items.isNotEmpty))
                TextButton.icon(
                    onPressed: _copyKot,
                    icon: const Icon(Icons.copy_rounded, size: 18),
                    label: const Text(L.copyKot)),
            ]),
            if (cart.isEmpty)
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                    color: AppColors.canvas, borderRadius: BorderRadius.circular(14), border: Border.all(color: AppColors.line)),
                child: Row(children: [
                  const Expanded(
                      child: Text('No items added yet — tap any item on the menu to add.', style: AppText.bodySm)),
                  FilledButton(
                      style: FilledButton.styleFrom(
                          minimumSize: const Size(64, 40),
                          backgroundColor: AppColors.ink,
                          padding:
                              const EdgeInsets.symmetric(horizontal: 16),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12))),
                      onPressed: () => _tabs.animateTo(0),
                      child: const Text(L.addItem,
                          style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800))),
                ]),
              )
            else
              for (final l in cart.lines.values)
                () {
                  // Edit KOT: an already-sent line gets per-item Transfer / Cancel (web), not a stepper.
                  final sentItem = cart.editingOrderId != null && l.minQty > 0 && l.qty <= l.minQty && !locked
                      ? _sentItemFor(l)
                      : null;
                  final order = sentItem == null ? null : _editingOrder;
                  return CartLineTile(
                    key: ValueKey(l.key),
                    line: l,
                    shown: hhLines[l.key],
                    onCancelItem: sentItem == null || order == null ? null : () => _cancelItem(order, sentItem),
                    onTransferItem: sentItem == null || order == null ? null : () => _transferItem(order, sentItem),
                  );
                }(),
            // Buy X Get Y: earned free units staff can add (web FreeUnitHint) — never added by themselves.
            for (final h in _freeHints(cart, active).values)
              FreeUnitHintTile(
                name: [
                  ref.read(menuProvider).items.where((m) => m.id == h.itemId).firstOrNull?.name ?? 'Item',
                  if (h.rateLabel.isNotEmpty) '(${h.rateLabel})',
                ].join(' '),
                free: h.free,
                onAdd: () => _addFreeUnit(h),
              ),
            // Edit KOT: lines cancelled earlier stay visible, struck through, with their reason (web).
            if (cart.editingOrderId != null && _editingOrder != null)
              for (final it in _editingOrder!.items.where((i) => i.cancelled)) CancelledLineTile(item: it),
            const SizedBox(height: 14),
            // The KOT being edited is already listed above as editable lines — don't show it a second time.
            if (active.any((o) => o.id != cart.editingOrderId)) ...[
              Row(children: [
                const Expanded(child: Text('ACTIVE KOTs', style: AppText.label)),
                Text('${active.where((o) => o.id != cart.editingOrderId).length}', style: AppText.caption),
              ]),
              const SizedBox(height: 6),
              for (final o in active.where((o) => o.id != cart.editingOrderId))
                _kotCard(o, canEdit: canEditKot && !locked && !_tableOnly, canTransfer: !locked && !_tableOnly, canCancel: !locked),
              const SizedBox(height: 10),
            ],
            _actions(cart, active, table),
          ]),
        ),
      ],
    );
  }

  /// A running KOT's value at today's menu price — the figure the bill will use.
  double _kotTotal(RestaurantOrder o) {
    final prices = ref.read(menuPriceByIdProvider);
    return o.items
        .where((i) => !i.cancelled)
        .fold(0.0, (s, i) => s + i.quantity * tableLinePrice(i, prices));
  }

  Widget _kotCard(RestaurantOrder o, {required bool canEdit, required bool canTransfer, required bool canCancel}) => Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text(o.orderNo.isEmpty ? 'KOT' : o.orderNo, style: AppText.title),
              const Spacer(),
              StatusChip.order(o.status),
            ]),
            Text('${o.itemCount} items · ${inr0(_kotTotal(o))} · ${elapsedSince(o.startedAt ?? o.createdAt)}',
                style: AppText.caption),
            const Divider(height: 16),
            for (final it in o.items)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${numQty(it.quantity)} × ${it.name}',
                          style: AppText.body.copyWith(
                              decoration: it.cancelled ? TextDecoration.lineThrough : null,
                              color: it.cancelled ? AppColors.muted : AppColors.ink)),
                      if (it.isHappyHourLine && !it.cancelled) HappyHourLineNote(text: it.happyHourText),
                    ]),
                  ),
                  if (it.cancelled)
                    const Text(L.cancelled, style: TextStyle(fontSize: 11, color: AppColors.error))
                  else ...[
                    Text(inr(it.quantity * tableLinePrice(it, ref.read(menuPriceByIdProvider))),
                        style: AppText.bodySm),
                    if (canTransfer)
                      IconButton(
                        tooltip: tr(L.transferThisItem),
                        visualDensity: VisualDensity.compact,
                        icon: const Icon(Icons.drive_file_move_outline, size: 20),
                        onPressed: () => _transferItem(o, it),
                      ),
                    if (canCancel)
                      IconButton(
                        tooltip: tr(L.cancelThisItem),
                        visualDensity: VisualDensity.compact,
                        icon: const Icon(Icons.cancel_outlined, size: 20, color: AppColors.error),
                        onPressed: () => _cancelItem(o, it),
                      ),
                  ],
                ]),
              ),
            if (canEdit)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: () => _loadIntoCart(o),
                  icon: const Icon(Icons.edit_rounded, size: 16),
                  label: const Text(L.editKot),
                ),
              ),
          ]),
        ),
      );

  Future<void> _cancelItem(RestaurantOrder o, OrderItem it) async {
    final c = TextEditingController();
    final user = ref.read(currentUserProvider);
    final slipOn = cancelSlipEnabled(user?.printConfig ?? const {});
    // Web CancelItemDialog "Print cancellation notice" — defaults on.
    var printNotice = true;
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          scrollable: true,
          title: const Text('Cancel Item'),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${numQty(it.quantity)} × ${it.name}', style: AppText.title),
            const SizedBox(height: 10),
            TextField(
                controller: c,
                autofocus: true,
                decoration: InputDecoration(
                    labelText: tr('Reason for Cancellation *'),
                    hintText: tr('e.g. Guest changed mind, kitchen out of stock…'))),
            if (slipOn)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: printNotice,
                onChanged: (v) => setD(() => printNotice = v ?? false),
                title: const Text('Print cancellation notice'),
              ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.back)),
            FilledButton(
                style: FilledButton.styleFrom(backgroundColor: AppColors.error),
                onPressed: () => Navigator.of(ctx).pop(c.text.trim().isEmpty ? null : c.text.trim()),
                child: const Text('Cancel Item')),
          ],
        ),
      ),
    );
    if (reason == null) return;
    try {
      final updated = await ref.read(restaurantRepoProvider).cancelOrderItem(o.id, it.id, reason);
      ref.read(floorProvider.notifier).upsertOrder(updated);
      await _reload();
      await _resyncEditCart();
      if (mounted) showAppSnack(context, 'Item cancelled');
      if (slipOn && printNotice) {
        printSlips(context, ref.read(printServiceProvider), [
          cancelledItemSlip(
              itemName: it.name,
              quantity: it.quantity,
              tableName: _table?.name ?? '',
              orderNo: o.orderNo,
              reason: reason,
              cancelledBy: user?.name ?? '',
              stationId: stationIdOfItem(ref, it)),
        ], restaurantName: (user?.printConfig['name'] ?? '').toString());
      }
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _transferItem(RestaurantOrder o, OrderItem it) async {
    final others = ref.read(floorProvider).tables.where((t) => t.id != widget.tableId).toList();
    // Web TransferItemDialog "Print transfer slip" — defaults on.
    var printSlip = true;
    final target = await showAppSheet<RestaurantTable>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => SafeArea(
          child: ListView(shrinkWrap: true, padding: const EdgeInsets.all(16), children: [
            const Text('Transfer Item', style: AppText.h3),
            Text('Select Destination Table for ${it.name}', style: AppText.caption),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: printSlip,
              onChanged: (v) => setS(() => printSlip = v ?? false),
              title: const Text('Print transfer slip'),
            ),
            if (others.isEmpty) const Text('No other tables available to transfer to.'),
            for (final t in others)
              ListTile(
                title: Text(t.name),
                subtitle: Text(t.area),
                trailing: StatusChip.table(t.status),
                onTap: () => Navigator.of(ctx).pop(t),
              ),
          ]),
        ),
      ),
    );
    if (target == null || _table == null) return;
    final source = _table!;
    try {
      final newOrderNo = await TableActions(ref.read(restaurantRepoProvider)).transferItem(
          order: o,
          item: it,
          source: _table!,
          target: target,
          sourceTableOrders: _orders.where(_live).toList());
      await ref.read(floorProvider.notifier).load();
      await _reload();
      await _resyncEditCart();
      if (mounted) showAppSnack(context, '${it.name} moved to ${target.name}');
      if (printSlip) {
        final user = ref.read(currentUserProvider);
        printSlips(context, ref.read(printServiceProvider), [
          transferredItemSlip(
              itemName: it.name,
              quantity: it.quantity,
              fromTable: source.name,
              toTable: target.name,
              orderNo: newOrderNo,
              transferredBy: user?.name ?? '',
              stationId: stationIdOfItem(ref, it)),
        ], restaurantName: (user?.printConfig['name'] ?? '').toString());
      }
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  /// Copy KOT — pick an existing (or cancelled) KOT and add its items to the new KOT.
  void _copyKot() {
    final byId = {for (final m in ref.read(menuProvider).items) m.id: m};
    final activeKots = _orders.where(_live).toList();
    final cancelled = _orders.where((o) => o.status == 'cancelled' && o.items.isNotEmpty).toList();
    var showCancelled = false;
    showAppSheet(
      scrollable: true,
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          final list = showCancelled ? cancelled : activeKots;
          return SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('SELECT TO COPY', style: AppText.label),
                const Text(L.copyKot, style: AppText.h2),
                const Text('Select a KOT to copy its items into the new order', style: AppText.caption),
                const SizedBox(height: 8),
                SegmentedButton<bool>(
                  showSelectedIcon: false,
                  segments: const [
                    ButtonSegment(value: false, label: Text('ACTIVE KOTs')),
                    ButtonSegment(value: true, label: Text('CANCELLED KOTs')),
                  ],
                  selected: {showCancelled},
                  onSelectionChanged: (s) => setS(() => showCancelled = s.first),
                ),
                const SizedBox(height: 8),
                if (list.isEmpty) const Padding(padding: EdgeInsets.all(12), child: Text('No KOTs here yet.', style: AppText.bodySm)),
                for (final o in list)
                  Card(
                    child: ListTile(
                      title: Text(o.orderNo.isEmpty ? 'KOT' : o.orderNo, style: AppText.title),
                      subtitle: Text(o.items.where((i) => !i.cancelled || showCancelled).map((i) => '${numQty(i.quantity)}× ${i.name}').join(', '),
                          maxLines: 2, overflow: TextOverflow.ellipsis, style: AppText.caption),
                      trailing: FilledButton(
                        style: FilledButton.styleFrom(minimumSize: const Size(64, 36)),
                        onPressed: () {
                          ref.read(cartProvider.notifier).addLines([
                            for (final it in o.items.where((i) => showCancelled || !i.cancelled))
                              _lineFrom(it, byId, sent: false)
                          ]);
                          Navigator.of(ctx).pop();
                          showAppSnack(context, 'Items copied to the new KOT');
                        },
                        child: const Text('Copy Items to New KOT'),
                      ),
                    ),
                  ),
              ]),
            ),
          );
        },
      ),
    );
  }

  void _openItemDialog() => showOpenItemSheet(context, ref, orderType: _orderType);

  // ── actions ─────────────────────────────────────────────────────────────────────────────────

  /// Web Table.jsx `isCashierRole` → OrderPanel `cashierTableView`: a cashier / biller login gets the
  /// billing row (Disc · Split · Bill · Process Payment) on the Add KOT panel. Same substring rule as
  /// the web (custom designations such as "Senior Cashier" count too).
  bool get _cashierView {
    final r = (ref.read(currentUserProvider)?.role ?? '').toLowerCase();
    return const ['cashier', 'biller', 'billing', 'cahier'].any(r.contains);
  }

  /// Web OrderPanel cashier row. Disc = the web "Apply Discount" dialog (stored per table in
  /// [appliedDiscountProvider] and pre-applied by the payment sheet); Split / Process Payment need
  /// Billing & Settlement (web `canBillSettle`); Bill opens the payment sheet on its Bill Review
  /// (Estimated Bill + Print) step — the mobile equivalent of the web bill preview.
  Widget _cashierRow(List<RestaurantOrder> active, RestaurantTable? table) {
    final u = ref.watch(currentUserProvider);
    final canSettle = u?.can(Permits.billingSettlement) ?? false;
    final disc = ref.watch(appliedDiscountProvider(widget.tableId));
    final ready = table != null && active.isNotEmpty;
    void done() {
      if (mounted) context.go('/floor');
    }

    void pay() {
      if (!ready) return;
      // A saved split resumes instead (web handleTableSelect / floor card) — never a second bill.
      if (table.hasSplitSession) {
        showSplitBillSheet(context, ref, table: table, orders: active, onDone: done);
        return;
      }
      showPaymentSheet(context, ref, table: table, orders: active, onDone: done);
    }

    Widget btn(String label, IconData icon, VoidCallback? onTap, {String? tip, bool on = false}) => Expanded(
          child: Tooltip(
            message: tr(tip ?? ''),
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(64, 44),
                foregroundColor: on ? AppColors.successDark : null,
                side: on ? const BorderSide(color: AppColors.successDark) : null,
              ),
              icon: Icon(icon, size: 18),
              label: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
              onPressed: onTap,
            ),
          ),
        );
    const noPerm = 'You do not have permission to generate/settle bills';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        btn(disc == null ? 'Disc' : 'Disc ${disc.type == 'percent' ? '${numQty(disc.value)}%' : inr0(disc.value)}',
            Icons.discount_rounded, _discountDialog,
            on: disc != null,
            tip: disc == null ? 'Apply a discount to this order' : 'Discount applied'),
        const SizedBox(width: 8),
        btn('Split', Icons.call_split_rounded,
            canSettle && ready ? () => showSplitBillSheet(context, ref, table: table, orders: active, onDone: done) : null,
            tip: canSettle ? 'Split the bill by people or per item' : noPerm),
      ]),
      const SizedBox(height: 8),
      Row(children: [
        btn('Bill', Icons.receipt_rounded, ready ? pay : null, tip: 'Preview the bill before payment'),
        const SizedBox(width: 8),
        btn('Process Payment', Icons.payments_rounded, canSettle && ready ? pay : null,
            tip: canSettle ? '' : noPerm),
      ]),
      const SizedBox(height: 8),
    ]);
  }

  /// Web OrderPanel "Apply Discount" dialog: % Percent / ₹ Flat, value, Remove when one is active.
  Future<void> _discountDialog() async {
    final msg = await showAppSheet<String>(
      context: context,
      scrollable: true,
      builder: (_) => _DiscountSheet(tableId: widget.tableId),
    );
    if (msg != null && mounted) showAppSnack(context, msg);
  }

  Widget _actions(CartState cart, List<RestaurantOrder> active, RestaurantTable? table) {
    final confirmed = cart.isEmpty && active.isNotEmpty;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (_cashierView && !_tableOnly) _cashierRow(active, table),
      Align(
        alignment: Alignment.centerLeft,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(
              color: confirmed ? AppColors.successSoft : AppColors.warningSoft,
              borderRadius: BorderRadius.circular(999)),
          child: Text(confirmed ? L.kotConfirmed : L.kotPending,
              style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  color: confirmed ? AppColors.successDark : AppColors.warningDark)),
        ),
      ),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(
          child: FilledButton.icon(
            style: FilledButton.styleFrom(minimumSize: const Size(64, 50)),
            icon: _sending
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.check_circle_outline_rounded),
            label: const Text(L.confirmation),
            onPressed: cart.isEmpty || _sending ? null : _requestKotConfirm,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Tooltip(
            message: tr('Print Kitchen Order Ticket (KOT)'),
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size(64, 50)),
              icon: const Icon(Icons.print_rounded, size: 18),
              label: const Text(L.kotPrint),
              onPressed: confirmed && table != null ? () => _printLatestKot(active, table) : null,
            ),
          ),
        ),
      ]),
    ]);
  }

  Future<void> _printLatestKot(List<RestaurantOrder> active, RestaurantTable table) async {
    if (active.length == 1) {
      await printKotForOrder(context, ref, table: table, order: active.first, reprint: true);
    } else {
      showPrintKotSheet(context, ref, table, active);
    }
  }

  // ── Confirmation → KOT Confirmation → Okay, Send KOT ────────────────────────────────────────

  bool get _paxMandatory => (ref.read(currentUserProvider)?.printConfig['paxMandatoryOnKotEnabled'] == true) &&
      _orderType != 'take-away';

  void _requestKotConfirm() {
    final cart = ref.read(cartProvider);
    if (cart.isEmpty) return;
    final needsPax = _paxMandatory &&
        cart.guests == 0 &&
        (_table?.guestsCurrent ?? 0) == 0 &&
        _orders.where(_live).isEmpty;
    if (needsPax) {
      _askPax();
      return;
    }
    _kotConfirmation();
  }

  void _askPax() {
    final c = TextEditingController();
    final seats = _table?.seats ?? 0;
    List<Map<String, dynamic>> saleTypes = const [];
    String? saleType = ref.read(cartProvider).channelType;
    void Function(void Function())? rebuild;
    ref.read(restaurantRepoProvider).saleTypeMasters().then((rows) {
      rebuild?.call(() => saleTypes = rows.where((r) => r['active'] != false).toList());
    }).catchError((_) {});
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        rebuild = setS;
        return AlertDialog(
          title: const Text(L.enterPax),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(
                controller: c,
                autofocus: true,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                    labelText: tr('Pax *'),
                    helperText: tr(seats > 0 ? 'This table seats $seats' : null))),
              if (saleTypes.isNotEmpty) ...[
                const SizedBox(height: 12),
                const Text('Sale Type', style: AppText.caption),
                Wrap(spacing: 6, children: [
                  for (final st in saleTypes)
                    ChoiceChip(
                      label: Text((st['name'] ?? '').toString()),
                      selected: saleType == (st['name'] ?? '').toString(),
                      onSelected: (v) => setS(() =>
                          saleType = v ? (st['name'] ?? '').toString() : null),
                    ),
                ]),
              ],
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel)),
            FilledButton(
              onPressed: () {
                final p = int.tryParse(c.text) ?? 0;
                if (p < 1) {
                  showAppSnack(ctx, 'Pax is required', error: true);
                  return;
                }
                ref.read(cartProvider.notifier).meta(guests: p, channelType: saleType);
                Navigator.of(ctx).pop();
                _kotConfirmation();
              },
              child: const Text(L.continueToKot),
            ),
          ],
        );
      }),
    );
  }

  void _kotConfirmation() {
    final cart = ref.read(cartProvider);
    final view = _hhView(cart, _orders.where(_live).toList());
    showAppSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text(L.reviewBeforeSending, style: AppText.label),
            Text(cart.editingOrderId != null ? 'KOT Confirmation — Edit' : L.kotConfirmation, style: AppText.h2),
            Container(
              margin: const EdgeInsets.only(top: 8),
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(color: AppColors.primaryFaint, borderRadius: BorderRadius.circular(8)),
              child: const Text(L.kotWillBeSaved,
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
            ),
            const SizedBox(height: 10),
            Flexible(
              child: ListView(shrinkWrap: true, children: [
                for (final l in cart.lines.values)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Row(children: [
                      Container(
                        width: 30,
                        height: 30,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: AppColors.primarySoft, borderRadius: BorderRadius.circular(8)),
                        child: Text(numQty(l.qty), style: const TextStyle(fontWeight: FontWeight.w900, color: AppColors.primary)),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(l.item.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                          if (l.notes.isNotEmpty)
                            Text(l.notes, style: const TextStyle(fontSize: 12, fontStyle: FontStyle.italic, color: AppColors.muted)),
                          if ((view.lines[l.key]?.note ?? '').isNotEmpty) HappyHourLineNote(text: view.lines[l.key]!.note),
                        ]),
                      ),
                      Text(inr(view.lines[l.key]?.total ?? l.total), style: const TextStyle(fontWeight: FontWeight.w700)),
                    ]),
                  ),
              ]),
            ),
            const Divider(),
            Row(children: [
              Text('${cart.count} item${cart.count == 1 ? '' : 's'}', style: AppText.title),
              const Spacer(),
              Text(inr(view.subtotal), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: AppColors.primary)),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: OutlinedButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel))),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(minimumSize: const Size(64, 50)),
                  icon: const Icon(Icons.check_circle_outline_rounded),
                  label: const Text(L.okaySendKot),
                  onPressed: () {
                    Navigator.of(ctx).pop();
                    _sendKot();
                  },
                ),
              ),
            ]),
          ]),
        ),
      ),
    );
  }

  Future<void> _sendKot() async {
    final cart = ref.read(cartProvider);
    if (cart.isEmpty || _sending) return;
    final table = _table;
    // KOT Remark Popup (web 2026-11-25): with both Super Admin switches on, an edited KOT is saved
    // only with a remark, which lands in its edit log (Modified KOT Report). Cancelling saves nothing.
    String kotRemark = '';
    final pcfg = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    if (cart.editingOrderId != null && pcfg['modifiedKotReportEnabled'] == true && pcfg['kotRemarkPopupEnabled'] == true) {
      final r = await askBillRemark(context, billNo: _editingOrder?.orderNo ?? '', kot: true);
      if (r == null || !mounted) return;
      kotRemark = r;
    }
    setState(() => _sending = true);
    try {
      final repo = ref.read(restaurantRepoProvider);
      RestaurantOrder order;
      final wasEdit = cart.editingOrderId != null;
      final orderNote = ref.read(orderNoteProvider(widget.tableId));
      final guest = ref.read(guestDetailsProvider(widget.tableId));
      final mergedNote = [
        if (orderNote.trim().isNotEmpty) orderNote.trim(),
        if ((guest?.notes ?? '').trim().isNotEmpty &&
            (guest!.notes.trim() != orderNote.trim()))
          guest.notes.trim(),
      ].join(' | ');
      if (wasEdit) {
        order = await repo.updateOrder(cart.editingOrderId!, {
          // The server replaces the item list — cancelled lines must go back or they are erased.
          'items': [
            ...cart.toPayload(),
            for (final it in _editingOrder?.items.where((i) => i.cancelled) ?? const <OrderItem>[])
              {...it.toPayload(), 'status': 'cancelled'},
          ],
          'guests': cart.guests,
          if (cart.waiterId.isNotEmpty) 'waiter': cart.waiterId,
          if (cart.waiterName.isNotEmpty) 'waiterName': cart.waiterName,
          if (cart.channelType != null) 'channelType': cart.channelType,
          if (cart.isEvent) 'isEvent': true,
          if (mergedNote.isNotEmpty) 'notes': mergedNote,
          if (kotRemark.isNotEmpty) 'editRemark': kotRemark,
        });
      } else {
        // Every Add KOT round is its own order (KOT) — the table's bill settles them all together.
        order = await repo.createOrder({
          'table': widget.tableId,
          'tableCode': table?.code,
          'tableName': table?.name,
          'orderType': _newOrderType,
          'guests': cart.guests > 0 ? cart.guests : (table?.guestsCurrent ?? 1),
          if (cart.waiterId.isNotEmpty) 'waiter': cart.waiterId,
          if (cart.waiterName.isNotEmpty) 'waiterName': cart.waiterName,
          if (cart.channelType != null) 'channelType': cart.channelType,
          if (cart.isEvent) 'isEvent': true,
          if (mergedNote.isNotEmpty) 'notes': mergedNote,
          'items': cart.toPayload(),
        });
        if (table != null && !table.occupied) {
          try {
            final fresh = await repo.tableStatus(table.id, {
              'status': 'Occupied',
              'guestsCurrent': cart.guests > 0 ? cart.guests : 1,
              'startedAt': table.startedAt ?? DateTime.now().toUtc().toIso8601String(),
            });
            ref.read(floorProvider.notifier).patchTable(fresh);
          } catch (_) {/* the floor refresh below corrects the card */}
        }
      }
      ref.read(floorProvider.notifier).upsertOrder(order);

      // Kitchen ticket — the order is already saved, so a failure is shown with a Retry.
      final kotError = await _raiseKot(order, table);

      // Print the KOT: only what the kitchen has not seen yet. An edit that added nothing (a note
      // change, say) re-prints the whole order, marked as a reprint.
      final stations = ref.read(menuProvider).stations;
      final view = _hhView(cart, _orders.where(_live).toList());
      final fresh = [
        for (final l in cart.lines.values)
          if (l.qty > l.minQty)
            () {
              final stationId = l.isOpenItem ? l.kotStationId : (l.item.kotStationId ?? '');
              final st = stations.where((s) => s.id == stationId).firstOrNull;
              return ReceiptItem(
                name: l.item.name,
                shortName: l.item.shortName,
                quantity: l.qty - l.minQty,
                price: view.lines[l.key]?.unitPrice ?? l.unitPrice,
                note: l.notes,
                selectedUom: l.selectedUom,
                rateLabel: l.rateLabel,
                itemId: l.item.id,
                stationId: st?.id ?? '',
                stationName: st?.name ?? '',
                stationPrinter: st?.printerName ?? '',
              );
            }()
      ];
      // Same as every web KOT: paid + free Buy X Get Y units on one line, combo parts listed.
      final byId = {for (final m in ref.read(menuProvider).items) m.id: m};
      final merged = mergeKotLines(fresh);
      final combos = ref.read(currentUserProvider)?.printConfig['comboEnabled'] == true;
      List<ReceiptItem> kotLines({required bool split}) => combos
          ? expandCombosForKot(merged, byId, {for (final s in stations) s.id: (name: s.name, printer: s.printerName)},
              splitByStation: split)
          : merged;
      final items = merged.isEmpty ? null : kotLines(split: false);
      final stationItems = combos && merged.isNotEmpty ? kotLines(split: true) : null;
      ref.read(cartProvider.notifier).clear();
      ref.read(floorProvider.notifier).load();
      if (mounted) {
        await printKotForOrder(context, ref,
            table: table, order: order, onlyItems: items, onlyStationItems: stationItems, reprint: wasEdit && items == null);
      }
      if (!mounted) return;
      if (kotError != null) {
        showAppSnack(context, 'Order saved, but the kitchen was NOT notified: $kotError',
            error: true, actionLabel: 'RETRY', onAction: () => _retryKot(order, table));
      }
      context.go('/floor');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  /// Creates the kitchen ticket. null = success. A 400 means nothing new to send — benign.
  Future<String?> _raiseKot(RestaurantOrder order, RestaurantTable? table) async {
    try {
      await ref.read(restaurantRepoProvider).createTicket({
        'order': order.id,
        'tableCode': table?.code ?? order.tableCode,
        'tableName': table?.name ?? order.tableName,
        // Web sends the table's area — without it every ticket says "General" and the Kitchen
        // Display's ZONE filter has nothing to filter by.
        'area': (table?.area ?? '').trim().isEmpty ? 'General' : table!.area,
        'orderType': order.orderType,
        'status': 'cooking',
      });
      // The Kitchen / Orders boards only fetch on start-up and on a manual refresh — without this the
      // ticket just raised was missing from them until someone pulled to refresh.
      ref.read(kitchenProvider.notifier).load();
      return null;
    } on ApiException catch (e) {
      if (e.statusCode == 403) {
        return '${e.message} Ask your manager to give your role the Kitchen permission in Access Control.';
      }
      return e.statusCode == 400 ? null : e.message;
    } catch (e) {
      return errorMessage(e);
    }
  }

  Future<void> _retryKot(RestaurantOrder order, RestaurantTable? table) async {
    final err = await _raiseKot(order, table);
    if (!mounted) return;
    if (err == null) {
      showAppSnack(context, 'KOT sent to the kitchen');
    } else {
      showAppSnack(context, 'Still could not notify the kitchen: $err',
          error: true, actionLabel: 'RETRY', onAction: () => _retryKot(order, table));
    }
  }
}

// ── menu rows & cart lines ──────────────────────────────────────────────────────────────────────

class _MenuRow extends StatelessWidget {
  final MenuItem item;
  /// Happy Hour badge text for this dish ('' = none).
  final String hhLabel;
  final List<Map<String, dynamic>> hhOffers;
  const _MenuRow({required this.item, this.hhLabel = '', this.hhOffers = const []});

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: item.available ? 1 : 0.55,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: item.image.isEmpty
                  ? Container(
                      width: 62,
                      height: 62,
                      color: AppColors.primarySoft,
                      child: const Icon(Icons.restaurant_menu_rounded, color: AppColors.primaryDeep))
                  : CachedNetworkImage(
                      imageUrl: item.image,
                      width: 62,
                      height: 62,
                      fit: BoxFit.cover,
                      memCacheWidth: 160,
                      errorWidget: (_, __, ___) => Container(
                          width: 62,
                          height: 62,
                          color: AppColors.primarySoft,
                          child: const Icon(Icons.restaurant_menu_rounded, color: AppColors.primaryDeep)),
                    ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  DietMark(item.dietaryType),
                  const SizedBox(width: 6),
                  Expanded(child: Text(item.name, style: AppText.title, maxLines: 1, overflow: TextOverflow.ellipsis)),
                ]),
                const SizedBox(height: 2),
                Text(
                    '${inr(item.price)}${item.shortName.isNotEmpty ? ' · KOT ${item.shortName}' : ''}${item.prepTimeLabel.isNotEmpty ? ' · ${item.prepTimeLabel}' : ''}${item.uomConversions.isNotEmpty || item.rateOptions.isNotEmpty ? ' · options' : ''}',
                    style: AppText.bodySm,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis),
                if (!item.available)
                  const Text('Out of stock', style: TextStyle(color: AppColors.error, fontSize: 12)),
                if (hhLabel.isNotEmpty) HappyHourBadge(text: hhLabel),
              ]),
            ),
            // Info + stepper share one centered row, so the (i) always lines up
            // with the pill no matter how tall the name/price block grows.
            Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                if (item.description.isNotEmpty) _DescriptionButton(item: item),
                if (item.isCombo) _ComboInfoButton(item: item),
                _MenuQty(item: item, hhOffers: hhOffers),
              ],
            ),
          ]),
        ),
      ),
    );
  }
}

class _DescriptionButton extends StatelessWidget {
  final MenuItem item;
  const _DescriptionButton({required this.item});

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: () => showDialog(
          context: context,
          builder: (ctx) => AlertDialog(
            scrollable: true,
            title: Text(item.name),
            content: Text(item.description, style: AppText.bodySm),
            actions: [TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Close'))],
          ),
        ),
        borderRadius: BorderRadius.circular(20),
        child: const SizedBox(
          width: 32,
          height: 40,
          child: Icon(Icons.info_outline_rounded, size: 18, color: AppColors.muted),
        ),
      );
}

/// Combo info (web ComboInfoButton): the items in the combo, their separate prices and the saving.
class _ComboInfoButton extends ConsumerWidget {
  final MenuItem item;
  const _ComboInfoButton({required this.item});

  @override
  Widget build(BuildContext context, WidgetRef ref) => InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () {
          final byId = {for (final m in ref.read(menuProvider).items) m.id: m};
          final rows = [
            for (final p in item.comboItems)
              () {
                final m = byId[(p['menuItem'] ?? '').toString()];
                final rate = (p['rateLabel'] ?? '').toString();
                final q = toDouble(p['quantity'], 1);
                var unit = m?.price ?? 0;
                if (m != null && rate.isNotEmpty) {
                  for (final r in m.rateOptions) {
                    if (rateOptionLabel(r) == rate) unit = toDouble(r['price']);
                  }
                }
                final name = m?.name ?? 'Item no longer on the menu';
                return (name: rate.isEmpty ? name : '$name ($rate)', qty: q, amount: unit * q);
              }(),
          ];
          final separate = rows.fold<double>(0, (s, r) => s + r.amount);
          showDialog(
            context: context,
            builder: (ctx) => AlertDialog(
              scrollable: true,
              title: Text(item.name),
              content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                for (final r in rows)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 3),
                    child: Row(children: [
                      Expanded(child: Text('${numQty(r.qty)} × ${r.name}', style: AppText.bodySm)),
                      Text(inr(r.amount), style: AppText.bodySm),
                    ]),
                  ),
                const Divider(),
                Row(children: [
                  const Expanded(child: Text('Separately', style: AppText.caption)),
                  Text(inr(separate), style: AppText.caption.copyWith(decoration: TextDecoration.lineThrough)),
                ]),
                Row(children: [
                  const Expanded(child: Text('Combo price', style: TextStyle(fontWeight: FontWeight.w800))),
                  Text(inr(item.price), style: const TextStyle(fontWeight: FontWeight.w800)),
                ]),
                if (separate > item.price)
                  Text('You save ${inr(separate - item.price)}',
                      style: const TextStyle(color: AppColors.successDark, fontWeight: FontWeight.w700)),
              ]),
              actions: [TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Close'))],
            ),
          );
        },
        child: const SizedBox(
          width: 32,
          height: 40,
          child: Icon(Icons.layers_rounded, size: 18, color: AppColors.primaryDeep),
        ),
      );
}

/// ADD button, or the quantity stepper once the dish is in the cart.
class _MenuQty extends ConsumerWidget {
  final MenuItem item;
  final List<Map<String, dynamic>> hhOffers;
  const _MenuQty({required this.item, this.hhOffers = const []});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final qty = ref.watch(cartProvider).qtyOf(item.id);
    if (!item.available) return const SizedBox.shrink();
    if (qty == 0) {
      return FilledButton(
        // Theme default is Size.fromHeight (infinite width) — unbounded inside a Row.
        style: FilledButton.styleFrom(
            minimumSize: const Size(76, 40),
            backgroundColor: AppColors.ink,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
        onPressed: () => addMenuItem(context, ref, item, offers: hhOffers),
        child: const Text('ADD', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
      );
    }
    return Container(
      decoration: BoxDecoration(color: AppColors.ink, borderRadius: BorderRadius.circular(999)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        _step(Icons.remove_rounded, () => ref.read(cartProvider.notifier).decItem(item.id)),
        Text(numQty(qty), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
        _step(Icons.add_rounded, () => addMenuItem(context, ref, item, offers: hhOffers)),
      ]),
    );
  }

  Widget _step(IconData icon, VoidCallback onTap) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: SizedBox(
            width: AppSpacing.touchTarget - 8,
            height: AppSpacing.touchTarget - 8,
            child: Icon(icon, color: Colors.white, size: 20)),
      );
}

/// One dish in the photo view (web MenuItemCard, "visual").
class _MenuPhotoCard extends StatelessWidget {
  final MenuItem item;
  final String hhLabel;
  final List<Map<String, dynamic>> hhOffers;
  const _MenuPhotoCard({required this.item, this.hhLabel = '', this.hhOffers = const []});

  @override
  Widget build(BuildContext context) {
    const placeholder = ColoredBox(
        color: AppColors.primarySoft,
        child: Center(child: Icon(Icons.restaurant_menu_rounded, size: 34, color: AppColors.primaryDeep)));
    return Opacity(
      opacity: item.available ? 1 : 0.55,
      // The card is a fixed height, so very large phone font settings are capped here.
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.15,
        child: Card(
          margin: EdgeInsets.zero,
          clipBehavior: Clip.antiAlias,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Expanded(
              child: item.image.isEmpty
                  ? placeholder
                  : CachedNetworkImage(
                      imageUrl: item.image,
                      fit: BoxFit.cover,
                      memCacheWidth: 440,
                      errorWidget: (_, _, _) => placeholder,
                    ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 8, 8, 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  DietMark(item.dietaryType),
                  const SizedBox(width: 6),
                  Expanded(child: Text(item.name, style: AppText.title, maxLines: 1, overflow: TextOverflow.ellipsis)),
                ]),
                Row(children: [
                  Expanded(
                    child: Text(item.available ? inr(item.price) : 'Out of stock',
                        style: AppText.bodySm, maxLines: 1, overflow: TextOverflow.ellipsis),
                  ),
                  if (item.description.isNotEmpty) _DescriptionButton(item: item),
                  if (item.isCombo) _ComboInfoButton(item: item),
                ]),
                if (hhLabel.isNotEmpty) HappyHourBadge(text: hhLabel),
                SizedBox(height: 40, child: Align(alignment: Alignment.centerRight, child: _MenuQty(item: item, hhOffers: hhOffers))),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

/// One line of the order being built / edited (web OrderPanel item row).
///
///  * New line, or the NEW units of a line: quantity stepper, tap the number to type, Special
///    Instruction.
///  * A line whose quantity has ALREADY BEEN SENT to the kitchen (Edit KOT): NO stepper — exactly like
///    the web, a sent quantity cannot be reduced here (that has to go through Cancel Item, which asks
///    for a reason and leaves an audit record). The row shows "N sent" and the per-item Transfer /
///    Cancel actions instead. Extra units are added from the Menu; the line then gets the stepper
///    for the new units only.
class CartLineTile extends ConsumerStatefulWidget {
  final CartLine line;

  /// Edit KOT only: cancel / transfer THIS already-sent item (null = not offered).
  final VoidCallback? onCancelItem;
  final VoidCallback? onTransferItem;

  /// Happy Hour price of the line as shown (null = the line's own price).
  final HhShownLine? shown;
  const CartLineTile({super.key, required this.line, this.onCancelItem, this.onTransferItem, this.shown});

  @override
  ConsumerState<CartLineTile> createState() => CartLineTileState();
}

class CartLineTileState extends ConsumerState<CartLineTile> {
  late bool _noteOpen = widget.line.notes.isNotEmpty;

  void _blocked() {
    showAppSnack(context, 'That qty is already sent to the kitchen — use Cancel Item to reduce it.', error: true);
  }

  @override
  Widget build(BuildContext context) {
    final line = widget.line;
    final id = line.key;
    final sent = line.minQty;
    final draft = line.qty - sent;
    final confirmed = sent > 0 && draft <= 0; // everything on this line has gone to the kitchen
    final variant = [
      if (line.selectedUom.isNotEmpty) line.selectedUom,
      if (line.rateLabel.isNotEmpty) line.rateLabel,
    ].join(' · ');
    final caption = [
      '${inr((widget.shown?.splitNewUnits ?? 0) > 0 ? line.unitPrice : widget.shown?.unitPrice ?? line.unitPrice)} each',
      if (variant.isNotEmpty) variant,
      if (sent > 0 && draft > 0) '${numQty(sent)} sent · +${numQty(draft)} new',
    ].join(' · ');

    final veg = line.item.veg;
    final vegDot = Container(
      width: 14,
      height: 14,
      margin: const EdgeInsets.only(right: 6),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(3),
        border: Border.all(color: veg ? AppColors.veg : AppColors.nonVeg, width: 1.3),
      ),
      child: Center(
        child: Container(
          width: 6,
          height: 6,
          decoration: BoxDecoration(shape: BoxShape.circle, color: veg ? AppColors.veg : AppColors.nonVeg),
        ),
      ),
    );

    Widget noteField() => Padding(
          padding: const EdgeInsets.only(top: 6),
          child: TextFormField(
            initialValue: line.notes,
            autofocus: confirmed && widget.line.notes.isEmpty,
            onChanged: (v) => ref.read(cartProvider.notifier).setNotes(id, v),
            style: const TextStyle(fontSize: 13),
            decoration: InputDecoration(
              isDense: true,
              hintText: tr('e.g. Extra spicy, no onion, less oil...'),
              labelText: tr(L.specialInstruction),
              prefixIcon: Icon(Icons.sticky_note_2_outlined, size: 18),
            ),
          ),
        );

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          // name + line total
          Row(children: [
            vegDot,
            Expanded(
              child: Row(children: [
                Flexible(child: Text(line.item.name, style: AppText.title, overflow: TextOverflow.ellipsis)),
                if (line.isOpenItem)
                  Container(
                    margin: const EdgeInsets.only(left: 6),
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                    decoration: BoxDecoration(color: AppColors.infoSoft, borderRadius: BorderRadius.circular(6)),
                    child: const Text(L.openItem, style: TextStyle(fontSize: 9, fontWeight: FontWeight.w800, color: AppColors.info)),
                  ),
                if (line.isHappyHourLine || (widget.shown?.hh.isNotEmpty ?? false))
                  HappyHourChip(free: widget.shown?.free ?? line.isFreeUnit),
              ]),
            ),
            const SizedBox(width: 8),
            Text(inr(widget.shown?.total ?? line.total), style: const TextStyle(fontWeight: FontWeight.w800)),
          ]),
          Padding(
            padding: const EdgeInsets.only(left: 20, top: 2),
            child: Text(caption, style: AppText.caption),
          ),
          if ((widget.shown?.note ?? '').isNotEmpty)
            Padding(padding: const EdgeInsets.only(left: 20), child: HappyHourLineNote(text: widget.shown!.note)),
          const SizedBox(height: 4),
          if (confirmed)
            // Already sent: read-only quantity + the per-item actions the web offers.
            Row(children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(color: AppColors.successSoft, borderRadius: BorderRadius.circular(999)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.check_circle_rounded, size: 14, color: AppColors.successDark),
                  const SizedBox(width: 4),
                  Text('${numQty(sent)} sent',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.successDark)),
                ]),
              ),
              const Spacer(),
              IconButton(
                tooltip: tr(_noteOpen ? 'Close note' : 'Add note for kitchen'),
                visualDensity: VisualDensity.compact,
                icon: Icon(Icons.sticky_note_2_outlined,
                    color: line.notes.isNotEmpty ? AppColors.warning : AppColors.muted),
                onPressed: () => setState(() => _noteOpen = !_noteOpen),
              ),
              if (widget.onTransferItem != null)
                IconButton(
                  tooltip: tr(L.transferThisItem),
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.swap_horiz_rounded, color: AppColors.bar),
                  onPressed: widget.onTransferItem,
                ),
              if (widget.onCancelItem != null)
                IconButton(
                  tooltip: tr(L.cancelThisItem),
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.cancel_rounded, color: AppColors.error),
                  onPressed: widget.onCancelItem,
                ),
            ])
          else
            Row(children: [
              IconButton(
                  visualDensity: VisualDensity.compact,
                  icon: Icon(line.qty <= 1 && sent <= 0 ? Icons.delete_outline_rounded : Icons.remove_circle_outline_rounded,
                      color: line.qty <= 1 && sent <= 0 ? AppColors.error : null),
                  onPressed: () {
                    final before = ref.read(cartProvider).lines[id]?.qty ?? 0;
                    ref.read(cartProvider.notifier).dec(id);
                    final after = ref.read(cartProvider).lines[id]?.qty ?? 0;
                    if (before == after && context.mounted) _blocked();
                  }),
              // A free Buy X Get Y line: no + and no typed quantity (web) — free units come only from
              // "Add Free", and the server grants them while the paid units earn them.
              InkWell(
                onTap: line.isFreeUnit ? null : () => _editQty(context),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  child: Text(numQty(line.qty), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                ),
              ),
              if (!line.isFreeUnit)
                IconButton(
                    visualDensity: VisualDensity.compact,
                    icon: const Icon(Icons.add_circle_outline_rounded, color: AppColors.primaryDeep),
                    onPressed: () => ref.read(cartProvider.notifier).setQty(id, line.qty + 1)),
              const Spacer(),
            ]),
          if (!confirmed || _noteOpen) noteField(),
        ]),
      ),
    );
  }

  void _editQty(BuildContext context) {
    final line = widget.line;
    final c = TextEditingController(text: numQty(line.qty));
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit quantity'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          TextField(
              controller: c,
              autofocus: true,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(labelText: tr('Quantity'))),
          if (line.minQty > 0)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('${numQty(line.minQty)} already sent to the kitchen — cannot go below. Use Cancel Item to remove sent quantity.',
                  style: AppText.caption),
            ),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel)),
          FilledButton(
              onPressed: () {
                final ok = ref.read(cartProvider.notifier).setQty(line.key, double.tryParse(c.text) ?? 0);
                Navigator.of(ctx).pop();
                if (!ok && context.mounted) _blocked();
              },
              child: const Text(L.save)),
        ],
      ),
    );
  }
}

/// Edit KOT: an item that was cancelled earlier stays visible, struck through, with its reason —
/// read-only, it cannot be un-cancelled from here (web OrderPanel).
class CancelledLineTile extends StatelessWidget {
  final OrderItem item;
  const CancelledLineTile({required this.item});

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: 8),
        color: AppColors.lineSoft,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          child: Row(children: [
            const Icon(Icons.cancel_outlined, size: 18, color: AppColors.error),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${numQty(item.quantity)} × ${item.name}',
                    style: AppText.body.copyWith(decoration: TextDecoration.lineThrough, color: AppColors.muted)),
                if (item.cancelReason.isNotEmpty)
                  Text('Reason: ${item.cancelReason}', style: AppText.caption),
              ]),
            ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: AppColors.errorSoft, borderRadius: BorderRadius.circular(999)),
              child: const Text(L.cancelled,
                  style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: AppColors.errorDark)),
            ),
          ]),
        ),
      );
}

/// Web OrderPanel "Apply Discount" dialog (cashier Disc button): % Percent / ₹ Flat and a value, plus
/// Remove while one is active. Stored per table in [appliedDiscountProvider]; the payment sheet starts
/// with it applied. Pops with the snack message to show (null = closed without a change).
class _DiscountSheet extends ConsumerStatefulWidget {
  final String tableId;
  const _DiscountSheet({required this.tableId});

  @override
  ConsumerState<_DiscountSheet> createState() => _DiscountSheetState();
}

class _DiscountSheetState extends ConsumerState<_DiscountSheet> {
  final _value = TextEditingController();
  late final _cur = ref.read(appliedDiscountProvider(widget.tableId));
  late String _type = _cur?.type ?? 'percent';
  String? _err;

  @override
  void dispose() {
    _value.dispose();
    super.dispose();
  }

  void _apply() {
    // Web handleApplyDiscount: more than 0, and a percentage no more than 100.
    final v = double.tryParse(_value.text.trim()) ?? 0;
    if (v <= 0) return setState(() => _err = 'Enter a discount greater than 0');
    if (_type == 'percent' && v > 100) return setState(() => _err = 'A percentage cannot be over 100');
    ref.read(appliedDiscountProvider(widget.tableId).notifier).state = (type: _type, value: v);
    Navigator.of(context).pop('Discount applied: ${_type == 'percent' ? '${numQty(v)}%' : '${inr0(v)} flat'}');
  }

  @override
  Widget build(BuildContext context) {
    final cur = _cur;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 4, 20, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const Icon(Icons.discount_rounded, color: AppColors.successDark),
          const SizedBox(width: 8),
          const Expanded(child: Text('Apply Discount', style: AppText.h3)),
          IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(context).pop()),
        ]),
        if (cur != null)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
            decoration: BoxDecoration(color: AppColors.successSoft, borderRadius: BorderRadius.circular(10)),
            child: Row(children: [
              Expanded(
                child: Text(
                    'Active: ${cur.type == 'percent' ? '${numQty(cur.value)}% off' : '${inr0(cur.value)} flat off'}',
                    style: const TextStyle(color: AppColors.successDark, fontWeight: FontWeight.w700)),
              ),
              TextButton(
                style: TextButton.styleFrom(foregroundColor: AppColors.error),
                onPressed: () {
                  ref.read(appliedDiscountProvider(widget.tableId).notifier).state = null;
                  Navigator.of(context).pop('Discount removed');
                },
                child: const Text('Remove'),
              ),
            ]),
          ),
        SegmentedButton<String>(
          showSelectedIcon: false,
          segments: const [
            ButtonSegment(value: 'percent', label: Text('% Percent')),
            ButtonSegment(value: 'flat', label: Text('₹ Flat')),
          ],
          selected: {_type},
          onSelectionChanged: (s) => setState(() => _type = s.first),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _value,
          autofocus: true,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          onSubmitted: (_) => _apply(),
          decoration: InputDecoration(
              labelText: tr(_type == 'percent' ? 'Discount %' : 'Discount Amount (₹)'),
              hintText: tr(_type == 'percent' ? 'e.g. 10' : 'e.g. 50'),
              errorText: tr(_err)),
        ),
        const SizedBox(height: 14),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          onPressed: _apply,
          child: const Text('Apply Discount'),
        ),
      ]),
    );
  }
}
