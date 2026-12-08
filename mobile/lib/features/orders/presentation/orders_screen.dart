import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../notifications/presentation/notification_sheet.dart';
import 'package:go_router/go_router.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/memo.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../kitchen/data/ops_models.dart';
import '../../kitchen/kitchen_state.dart';
import '../../menu/menu_state.dart';
import '../../tables/floor_state.dart';
import '../../../shared/widgets/app_sheet.dart';

/// UI trial: two compact order cards per row on a regular phone (one full card on a very small
/// phone). Set to `false` to get the previous one-card-per-row list back — nothing else changes.
const bool kTwoUpOrderCards = true;

/// Order Management → Live Order Table (web: Order.jsx).
///
/// Like the web, the rows are KITCHEN TICKETS (the source of truth for live operations) and the
/// status control only offers Cooking / Ready / Completed (server values cooking / ready / served).
/// Filters: All · Cooking · Ready · Completed. Actions: View Table Order, Edit Order in POS, cancel.
class OrdersScreen extends ConsumerStatefulWidget {
  const OrdersScreen({super.key});

  @override
  ConsumerState<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends ConsumerState<OrdersScreen> {
  String _filter = 'all'; // all | cooking | ready | completed
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  String _type = ''; // order type ('' = all)
  String _area = '';
  String _by = '';
  String _age = 'Any';
  static const _ageBands = ['Any', 'u15', '15-30', '30+'];
  static const _ageLabels = {
    'Any': 'Any time',
    'u15': 'Under 15 min',
    '15-30': '15 – 30 min',
    '30+': '30 min +',
  };

  int _ageMin(KitchenTicket t) {
    final d = DateTime.tryParse(t.sentAt)?.toLocal();
    return d == null ? 0 : DateTime.now().difference(d).inMinutes;
  }

  bool _ageOk(KitchenTicket t, String band) => switch (band) {
        'u15' => _ageMin(t) < 15,
        '15-30' => _ageMin(t) >= 15 && _ageMin(t) < 30,
        '30+' => _ageMin(t) >= 30,
        _ => true,
      };

  String _statusOf(KitchenTicket t) => t.status.isEmpty ? 'cooking' : t.status;

  bool _statusOk(KitchenTicket t, String f) => switch (f) {
        'cooking' => _statusOf(t) == 'cooking',
        'ready' => _statusOf(t) == 'ready',
        'completed' => _statusOf(t) == 'served' || _statusOf(t) == 'completed',
        _ => true,
      };

  /// Status tabs + the filter sheet + search. [skip] leaves one group out ('status' = the tabs) so
  /// its options / counts reflect "what I'd get if I picked this".
  bool _matches(KitchenTicket t, {String? skip}) {
    if (skip != 'status' && !_statusOk(t, _filter)) return false;
    if (skip != 'type' && _type.isNotEmpty && t.orderType != _type) return false;
    if (skip != 'area' && _area.isNotEmpty && t.area != _area) return false;
    if (skip != 'by' && _by.isNotEmpty && t.sentByName != _by) return false;
    if (skip != 'age' && !_ageOk(t, _age)) return false;
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return true;
    final tables = ref.read(floorProvider).tables;
    final names = _tableNames([tables], () => {for (final x in tables) x.id: x.name});
    // Built once per ticket: every filter option's count runs this on every redraw.
    final hay = _hays([tables], () => Expando<String>());
    return (hay[t] ??= '${t.ticketNo} ${t.tableName} ${t.tableCode} ${names[t.tableId] ?? ''} '
            '${t.items.map((i) => i.name).join(' ')}'
        .toLowerCase())
        .contains(q);
  }

  final _tableNames = Memo<Map<String, String>>();
  final _hays = Memo<Expando<String>>();

  List<KitchenTicket> get _all => ref.read(kitchenProvider).tickets;

  List<FilterGroup> _filterGroups() {
    int n(String skip, bool Function(KitchenTicket) test) =>
        _all.where((t) => _matches(t, skip: skip) && test(t)).length;
    final types = <String>{for (final t in _all) t.orderType}.toList()..sort();
    final areas = <String>{for (final t in _all) if (t.area.isNotEmpty) t.area}.toList()..sort();
    final staff = <String>{for (final t in _all) if (t.sentByName.isNotEmpty) t.sentByName}.toList()..sort();
    return [
      // The same switch as the tabs above the search — both read and write `_filter`, so they stay in sync.
      FilterGroup(
        id: 'status',
        title: 'Order status',
        icon: Icons.radio_button_checked_rounded,
        selected: {_filter},
        onSelect: (v) => setState(() => _filter = v),
        onClear: () => setState(() => _filter = 'all'),
        options: [
          FilterPillItem(value: 'all', label: L.all, count: n('status', (_) => true)),
          FilterPillItem(
              value: 'cooking', label: L.cooking, dot: AppColors.primary, count: n('status', (t) => _statusOk(t, 'cooking'))),
          FilterPillItem(
              value: 'ready', label: L.ready, dot: AppColors.success, count: n('status', (t) => _statusOk(t, 'ready'))),
          FilterPillItem(
              value: 'completed',
              label: L.completed,
              dot: AppColors.muted,
              count: n('status', (t) => _statusOk(t, 'completed'))),
        ],
      ),
      if (types.length > 1)
        FilterGroup(
          id: 'type',
          title: 'Order type',
          icon: Icons.restaurant_menu_rounded,
          selected: {_type},
          onSelect: (v) => setState(() => _type = v),
          onClear: () => setState(() => _type = ''),
          options: [
            FilterPillItem(value: '', label: 'All', count: n('type', (_) => true)),
            for (final ty in types)
              FilterPillItem(value: ty, label: orderTypeLabel(ty), count: n('type', (t) => t.orderType == ty)),
          ],
        ),
      if (areas.length > 1)
        FilterGroup(
          id: 'area',
          title: 'Area',
          icon: Icons.place_outlined,
          selected: {_area},
          onSelect: (v) => setState(() => _area = v),
          onClear: () => setState(() => _area = ''),
          options: [
            FilterPillItem(value: '', label: 'All areas', count: n('area', (_) => true)),
            for (final a in areas) FilterPillItem(value: a, label: a, count: n('area', (t) => t.area == a)),
          ],
        ),
      FilterGroup(
        id: 'age',
        title: 'Waiting time',
        icon: Icons.timer_outlined,
        selected: {_age},
        onSelect: (v) => setState(() => _age = v),
        onClear: () => setState(() => _age = 'Any'),
        options: [
          for (final b in _ageBands)
            FilterPillItem(value: b, label: _ageLabels[b]!, count: n('age', (t) => _ageOk(t, b))),
        ],
      ),
      if (staff.length > 1)
        FilterGroup(
          id: 'by',
          title: 'Sent by',
          icon: Icons.person_outline_rounded,
          selected: {_by},
          onSelect: (v) => setState(() => _by = v),
          onClear: () => setState(() => _by = ''),
          options: [
            FilterPillItem(value: '', label: 'Anyone', count: n('by', (_) => true)),
            for (final s in staff) FilterPillItem(value: s, label: s, count: n('by', (t) => t.sentByName == s)),
          ],
        ),
    ];
  }

  List<KitchenTicket> _visibleTickets() => _all.where((t) => _matches(t)).toList()
    ..sort((a, b) => b.sentAt.compareTo(a.sentAt));

  double _amount(KitchenTicket t, Map<String, double> priceById) {
    var sum = 0.0;
    for (final i in t.items) {
      if (i.cancelled) continue;
      var p = i.price;
      if (p <= 0) p = priceById[i.itemId] ?? 0;
      sum += p * i.quantity;
    }
    return sum;
  }

  @override
  Widget build(BuildContext context) {
    final k = ref.watch(kitchenProvider);
    final priceById = ref.watch(menuPriceByIdProvider);
    final floor = ref.watch(floorProvider);
    final tableName = {for (final t in floor.tables) t.id: t.name};

    final rows = _visibleTickets();
    // Tab counts follow search + the filter sheet, but not the tab itself.
    int tabCount(String s) => k.tickets.where((t) => _matches(t, skip: 'status') && _statusOk(t, s)).length;

    final active = rows.where((t) => t.status == 'cooking').length;
    final ready = rows.where((t) => t.status == 'ready').length;
    final value = rows.fold<double>(0, (s, t) => s + _amount(t, priceById));

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Orders',
                  style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3)),
              Text('${rows.length} visible · ${inr0(value)} on screen',
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate)),
            ]),
        actions: [
          if (NotificationBell.shownFor(ref)) const NotificationBell(),
          IconButton(
              tooltip: tr('Refresh'),
              icon: const Icon(Icons.refresh_rounded),
              onPressed: () => ref.read(kitchenProvider.notifier).load()),
        ],
      ),
      body: AdaptiveColumn(
        children: [
          MobileHero(
            title: '${rows.length} live orders',
            subtitle: 'Live orders · $active cooking · $ready ready',
            stats: [
              MobileHeroStat('$active', 'cooking'),
              MobileHeroStat('$ready', 'ready'),
              MobileHeroStat(inr0(value), 'visible value'),
            ],
          ),
          const SizedBox(height: 8),
          SegmentTabs<String>(
            selected: _filter,
            // Black thumb, same as the Floor room tabs.
            activeGradient: AppColors.inkGradient,
            activeGlow: AppColors.ink,
            onSelect: (v) => setState(() => _filter = v),
            items: [
              SegmentTabItem(value: 'all', label: L.all, count: tabCount('all')),
              SegmentTabItem(value: 'cooking', label: L.cooking, count: tabCount('cooking')),
              SegmentTabItem(value: 'ready', label: L.ready, count: tabCount('ready')),
              SegmentTabItem(value: 'completed', label: L.completed, count: tabCount('completed')),
            ],
          ),
          SearchFilterBar(
            controller: _search,
            hint: 'Search order, table, item…',
            padding: const EdgeInsets.fromLTRB(16, 2, 16, 2),
            onChanged: (_) => setState(() {}),
            sheetTitle: 'Filter orders',
            groupsBuilder: _filterGroups,
            resultLabel: () {
              final n = _visibleTickets().length;
              return 'Show $n order${n == 1 ? '' : 's'}';
            },
          ),
          Expanded(
            child: k.loading && k.tickets.isEmpty
                ? const ListSkeleton()
                : k.error != null && k.tickets.isEmpty
                    ? ErrorState(
                        message: k.error!,
                        onRefresh: () => ref.read(kitchenProvider.notifier).load())
                    : rows.isEmpty
                        ? const EmptyState(
                            icon: Icons.receipt_long_rounded,
                            title: 'No orders found',
                            subtitle: 'Try adjusting your search or switching status tabs.')
                        : RefreshIndicator(
                            onRefresh: () => ref.read(kitchenProvider.notifier).load(),
                            child: LayoutBuilder(builder: (_, box) {
                              String labelOf(KitchenTicket t) =>
                                  tableName[t.tableId] ?? (t.tableName.isEmpty ? 'Walk-in' : t.tableName);
                              final w = box.maxWidth;
                              // Compact cards: two per row on a phone, one per ~270 dp on a tablet; a full-width card on a
                              // very small phone (< 340 dp).
                              if (kTwoUpOrderCards && w >= 340) {
                                return GridView.builder(
                                  padding: EdgeInsets.fromLTRB(16, 8, 16, dockClearance(context)),
                                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: w < 560 ? 2 : (w / 270).floor().clamp(2, 6),
                                    mainAxisSpacing: 12,
                                    crossAxisSpacing: 12,
                                    mainAxisExtent: 238,
                                  ),
                                  itemCount: rows.length,
                                  itemBuilder: (_, i) => RepaintBoundary(
                                    child: TextScaleCap(child: _OrderRow(
                                      ticket: rows[i],
                                      amount: _amount(rows[i], priceById),
                                      tableLabel: labelOf(rows[i]),
                                      compact: true,
                                    )),
                                  ),
                                );
                              }
                              return ListView.separated(
                                padding: EdgeInsets.fromLTRB(16, 10, 16, dockClearance(context)),
                                itemCount: rows.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 10),
                                itemBuilder: (_, i) => _OrderRow(
                                  ticket: rows[i],
                                  amount: _amount(rows[i], priceById),
                                  tableLabel: labelOf(rows[i]),
                                ),
                              );
                            }),
                          ),
          ),
        ],
      ),
    );
  }
}

class _OrderRow extends ConsumerWidget {
  final KitchenTicket ticket;
  final double amount;
  final String tableLabel;
  final bool compact;
  const _OrderRow(
      {required this.ticket, required this.amount, required this.tableLabel, this.compact = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final st = ticket.status.isEmpty ? 'cooking' : ticket.status;
    final totalItems = ticket.items.fold<double>(0, (s, i) => i.cancelled ? s : s + i.quantity);
    final preview = ticket.items.where((i) => !i.cancelled).map((i) => i.name).take(3).join(', ');
    final itemsLabel = '${numQty(totalItems)} item${totalItems == 1 ? '' : 's'}';
    final at = kotFlow.indexOf(st);
    final next = at >= 0 && at < kotFlow.length - 1 ? kotFlow[at + 1] : null;
    final live = st == 'cooking' || st == 'ready';

    // Button that moves the ticket one step: Mark Ready (ember) → Complete (green) → View.
    Widget action({double height = 42}) => next == null
        ? OutlinedButton(
            style: OutlinedButton.styleFrom(
                minimumSize: Size(0, height),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
            onPressed: () => _detail(context, amount, tableLabel),
            child: const Text('View', style: TextStyle(fontWeight: FontWeight.w800)))
        : GradientButton(
            height: height,
            fontSize: 13.5,
            tone: next == 'ready' ? ActionTone.ember : ActionTone.success,
            icon: next == 'ready' ? Icons.notifications_active_rounded : Icons.done_all_rounded,
            label: next == 'ready' ? 'Mark Ready' : 'Complete',
            onPressed: () => _setStatus(context, ref, next),
          );

    final menu = SizedBox(
      width: 32,
      height: 32,
      child: PopupMenuButton<String>(
        tooltip: tr('More'),
        padding: EdgeInsets.zero,
        // (`constraints` would size the open menu, not the button — use `style`.)
        style: IconButton.styleFrom(
            minimumSize: const Size(32, 32), tapTargetSize: MaterialTapTargetSize.shrinkWrap, padding: EdgeInsets.zero),
        icon: const Icon(Icons.more_horiz_rounded, color: AppColors.muted, size: 21),
        onSelected: (v) => _onMenu(context, ref, v),
        itemBuilder: (_) => [
          const PopupMenuItem(value: 'view', child: Text('Order details')),
          const PopupMenuItem(value: 'edit', child: Text('Edit Order in POS')),
          const PopupMenuDivider(),
          for (final s in kotFlow)
            PopupMenuItem(value: 'status:$s', enabled: s != st, child: Text('Mark ${orderStatusLabel(s)}')),
          const PopupMenuDivider(),
          const PopupMenuItem(
              value: 'cancel', child: Text('Cancel Order', style: TextStyle(color: AppColors.error))),
        ],
      ),
    );

    final title = ticket.ticketNo.isEmpty ? 'KOT' : ticket.ticketNo;
    // Plain white paper — the status colour lives only in the small tag.
    final decoration = BoxDecoration(
      color: Colors.white,
      border: Border.all(color: live ? AppColors.line : AppColors.lineSoft),
      borderRadius: BorderRadius.circular(20),
      boxShadow: [
        BoxShadow(color: AppColors.shadow.withValues(alpha: 0.05), blurRadius: 12, offset: const Offset(0, 4)),
      ],
    );

    if (compact) {
      // Two-per-row card (~158 dp): KOT no + ⋮, table · type, status + age, the amount, an item
      // preview, and ONE button that moves the ticket to its next step.
      return Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(22),
          onTap: () => _detail(context, amount, tableLabel),
          child: Ink(
            decoration: decoration,
            padding: const EdgeInsets.fromLTRB(13, 10, 13, 11),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              // KOT number first with ⋯, status pill below it — same order as the table cards.
              SizedBox(
                height: 30,
                // The ⋯ button's icon sits ~7 dp inside its box; nudge it out so it lines up
                // with the card's right padding.
                child: Transform.translate(
                  offset: const Offset(7, 0),
                  child: Row(children: [
                    Expanded(
                      child: Transform.translate(
                        offset: const Offset(-7, 0),
                        child: Text(title,
                            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, letterSpacing: -0.3),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis),
                      ),
                    ),
                    menu,
                  ]),
                ),
              ),
              Align(
                  alignment: Alignment.centerLeft,
                  // Optical alignment: the pill's own side padding would otherwise start
                  // its label right of the KOT number above — nudge the paint box left so
                  // both labels share one edge. Paint-only, layout untouched.
                  child: Transform.translate(
                    offset: const Offset(-8, 0),
                    child: StatusTag.order(st),
                  )),
              const SizedBox(height: 4),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text('$tableLabel · ${orderTypeLabel(ticket.orderType)} · ${timeAgo(ticket.sentAt)}',
                    style: AppText.caption.copyWith(fontSize: 11.5), maxLines: 1),
              ),
              const SizedBox(height: 8),
              Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
                Flexible(
                  child: Text(inr0(amount),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 20,
                          height: 1.1,
                          letterSpacing: -0.4,
                          fontFeatures: [FontFeature.tabularFigures()])),
                ),
                const SizedBox(width: 6),
                Text(itemsLabel, style: AppText.caption.copyWith(fontSize: 11), maxLines: 1),
              ]),
              const SizedBox(height: 3),
              Expanded(
                child: Text(preview,
                    style: AppText.bodySm.copyWith(fontSize: 12, height: 1.3),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis),
              ),
              action(height: 40),
            ]),
          ),
        ),
      );
    }

    // Full-width card (very small phone / tablet): same content, laid out as one roomy block.
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(22),
        onTap: () => _detail(context, amount, tableLabel),
        child: Ink(
          decoration: decoration,
          padding: const EdgeInsets.fromLTRB(16, 12, 10, 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                child: Text(title,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, letterSpacing: -0.2),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis),
              ),
              menu,
            ]),
            const SizedBox(height: 4),
            Transform.translate(
              offset: const Offset(-8, 0),
              child: Align(alignment: Alignment.centerLeft, child: StatusTag.order(st)),
            ),
            const SizedBox(height: 4),
            Text('$tableLabel · ${orderTypeLabel(ticket.orderType)} · ${timeAgo(ticket.sentAt)}',
                style: AppText.caption.copyWith(fontWeight: FontWeight.w600, color: AppColors.slate),
                maxLines: 1,
                overflow: TextOverflow.ellipsis),
            const SizedBox(height: 10),
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: Text('$itemsLabel${preview.isEmpty ? '' : ' · $preview'}',
                  style: AppText.bodySm, maxLines: 2, overflow: TextOverflow.ellipsis),
            ),
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: Row(children: [
                Text(inr0(amount),
                    style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 21,
                        letterSpacing: -0.4,
                        fontFeatures: [FontFeature.tabularFigures()])),
                const Spacer(),
                SizedBox(width: 150, child: action(height: 44)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  void _onMenu(BuildContext context, WidgetRef ref, String v) {
    switch (v) {
      case 'view':
        _detail(context, amount, tableLabel);
      case 'edit':
        if (ticket.tableId.isNotEmpty) {
          context.push('/floor/table/${ticket.tableId}');
        } else {
          showAppSnack(context, 'This order is not attached to a table — takeaway orders are edited from the POS counter.', error: true);
        }
      case 'cancel':
        _cancel(context, ref);
      default:
        if (v.startsWith('status:')) _setStatus(context, ref, v.substring(7));
    }
  }

  /// Order detail sheet (web Order.jsx row expand): full item list with
  /// quantities and prices, ticket meta, quick status + POS actions.
  void _detail(BuildContext context, double amount, String tableLabel) {
    final st = ticket.status.isEmpty ? 'cooking' : ticket.status;
    showAppSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Expanded(
                    child: Text(
                        ticket.ticketNo.isEmpty ? 'KOT' : ticket.ticketNo,
                        style: AppText.h2)),
                StatusTag.order(st),
              ]),
              Text(
                  '$tableLabel • ${orderTypeLabel(ticket.orderType)} • ${timeAgo(ticket.sentAt)}${ticket.sentByName.isNotEmpty ? ' • ${ticket.sentByName}' : ''}',
                  style: AppText.caption),
              const SizedBox(height: 12),
              Flexible(
                child: SingleChildScrollView(
                  child: Column(
                    children: [
                      for (final i in ticket.items)
                        Container(
                          margin: const EdgeInsets.only(bottom: 6),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: AppColors.line),
                          ),
                          child: Row(children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment:
                                    CrossAxisAlignment.start,
                                children: [
                                  Text(i.name,
                                      style: TextStyle(
                                          fontWeight: FontWeight.w600,
                                          fontSize: 13.5,
                                          decoration: i.cancelled
                                              ? TextDecoration
                                                  .lineThrough
                                              : null)),
                                  if (i.cancelled)
                                    const Text('Cancelled',
                                        style: TextStyle(
                                            fontSize: 11,
                                            color: AppColors.error)),
                                ],
                              ),
                            ),
                            Text(
                                '${numQty(i.quantity)}${i.price > 0 ? ' × ${inr0(i.price)}' : ''}',
                                style: const TextStyle(
                                    fontWeight: FontWeight.w800)),
                          ]),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Row(children: [
                const Text('Ticket value',
                    style: TextStyle(fontWeight: FontWeight.w800)),
                const Spacer(),
                Text(inr(amount),
                    style: const TextStyle(
                        fontWeight: FontWeight.w900, fontSize: 17)),
              ]),
              if (ticket.tableId.isNotEmpty) ...[
                const SizedBox(height: 12),
                FilledButton(
                  style: FilledButton.styleFrom(
                      backgroundColor: AppColors.ink,
                      shape: RoundedRectangleBorder(
                          borderRadius:
                              BorderRadius.circular(12))),
                  onPressed: () {
                    Navigator.of(ctx).pop();
                    context.push('/floor/table/${ticket.tableId}');
                  },
                  child: const Text('Open in POS',
                      style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _setStatus(BuildContext context, WidgetRef ref, String status) async {
    try {
      await ref.read(kitchenProvider.notifier).setStatus(ticket, status);
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _cancel(BuildContext context, WidgetRef ref) async {
    final orderId = ticket.orderId;
    if (orderId == null || orderId.isEmpty) {
      showAppSnack(context, 'This ticket has no order to cancel.', error: true);
      return;
    }
    final reason = await _askReason(context, 'Cancellation Reason *',
        'e.g. Guest walked out, ordered by mistake…');
    if (reason == null) return;
    try {
      await ref.read(restaurantRepoProvider).cancelOrder(orderId, {'remark': reason});
      ref.read(floorProvider.notifier).removeOrder(orderId);
      await ref.read(kitchenProvider.notifier).load();
      if (context.mounted) showAppSnack(context, 'Order cancelled');
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }
}

/// Shared "reason" prompt — same wording as the web cancel dialogs (reason is mandatory).
Future<String?> _askReason(BuildContext context, String title, String hint) {
  final c = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: TextField(
          controller: c,
          autofocus: true,
          decoration: InputDecoration(hintText: tr(hint))),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.back)),
        FilledButton(
            onPressed: () =>
                Navigator.of(ctx).pop(c.text.trim().isEmpty ? null : c.text.trim()),
            child: const Text('Confirm Cancel')),
      ],
    ),
  );
}
