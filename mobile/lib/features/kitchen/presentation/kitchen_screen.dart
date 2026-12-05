import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../notifications/presentation/notification_sheet.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/memo.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../data/ops_models.dart';
import '../kitchen_logic.dart';
import '../kitchen_state.dart';
import '../../menu/menu_state.dart';
import '../../tables/floor_state.dart';
import '../../tables/combo_kot.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Kitchen Display — same rules as the web (Kitchen.jsx / CookingStationCard / EditTicketDialog),
/// laid out as a phone app rather than a web grid:
///  * a segmented status control with live counts, quiet zone chips, "mark all ready" strip;
///  * one card per KOT with a status rail, big table name, live timer, a prepared-progress bar,
///    tick-circle items (struck through once prepared / cancelled) and ONE large action button;
///  * swipe → to advance (Dish Ready → Serve Table), swipe ← to dismiss, ⋮ for everything else;
///  * a cooking ticket whose items are all prepared moves to Ready by itself (web effect);
///  * phones get a single column showing every item; a tablet / rotated phone gets a grid.

Color _statusColor(String st) => st == 'ready'
    ? AppColors.success
    : st == 'served'
        ? AppColors.muted
        : AppColors.primary;

class KitchenScreen extends ConsumerStatefulWidget {
  const KitchenScreen({super.key});

  @override
  ConsumerState<KitchenScreen> createState() => _KitchenScreenState();
}

class _KitchenScreenState extends ConsumerState<KitchenScreen> {
  Timer? _tick;

  /// The 1-second heartbeat. Only the cards listen to it; the whole screen is rebuilt only when a
  /// ticket enters or leaves the board.
  final _clock = ValueNotifier<DateTime>(DateTime.now());
  DateTime get _now => _clock.value;
  String _board = '';
  final _kdsMemo = Memo<List<KitchenTicket>>();

  final _search = TextEditingController();
  String _type = '';
  String _age = 'Any';
  static const _ageBands = ['Any', 'u10', '10-20', '20+'];
  static const _ageLabels = {
    'Any': 'Any time',
    'u10': 'Under 10 min',
    '10-20': '10 – 20 min',
    '20+': '20 min +',
  };

  int _ageMin(KitchenTicket t) {
    final d = DateTime.tryParse(t.sentAt)?.toLocal();
    return d == null ? 0 : _now.difference(d).inMinutes;
  }

  bool _ageOk(KitchenTicket t, String band) => switch (band) {
        'u10' => _ageMin(t) < 10,
        '10-20' => _ageMin(t) >= 10 && _ageMin(t) < 20,
        '20+' => _ageMin(t) >= 20,
        _ => true,
      };

  /// Status tab + zone (kept in the kitchen provider, as before) + the filter sheet + search.
  /// [skip] leaves one group out so its options can show live counts.
  bool _matches(KitchenTicket t, {String? skip}) {
    final k = ref.read(kitchenProvider);
    if (skip != 'status' && k.filter.isNotEmpty && t.status != k.filter) return false;
    if (skip != 'zone' && k.zone.isNotEmpty && t.area.trim().toLowerCase() != k.zone.toLowerCase()) return false;
    if (skip != 'type' && _type.isNotEmpty && t.orderType != _type) return false;
    if (skip != 'age' && !_ageOk(t, _age)) return false;
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return true;
    return '${t.ticketNo} ${t.tableName} ${t.tableCode} ${t.area} ${t.items.map((i) => i.name).join(' ')}'
        .toLowerCase()
        .contains(q);
  }

  /// What the KDS shows: without bar items when Tenant.barItemsHiddenFromKdsEnabled is on (a ticket
  /// with only bar items is left out), and without served cards older than 10 s. The counts follow.
  List<KitchenTicket> _kds() {
    final tickets = ref.read(kitchenProvider).tickets;
    final hideBar = ref.read(currentUserProvider)?.printConfig['barItemsHiddenFromKdsEnabled'] == true;
    final menuCategory = hideBar ? ref.read(menuCategoryByIdProvider) : const <String, String>{};
    final orders = hideBar ? ref.read(floorProvider).orders : const [];
    return _kdsMemo([tickets, hideBar, menuCategory, orders, _now], () {
      var list = tickets;
      if (hideBar) {
        // An Open Item has its category only on the order line.
        final open = <String, String>{
          for (final o in ref.read(floorProvider).orders)
            for (final it in o.items)
              if (it.isOpenItem && it.category.isNotEmpty) it.itemId: it.category,
        };
        list = withoutBarItems(list, (id) => open[id] ?? menuCategory[id] ?? '');
      }
      final here = ref.read(kitchenProvider.notifier).servedHere;
      return [for (final t in list) if (!servedGone(t, _now, here)) t];
    });
  }

  /// Which tickets the board and the current filters show — changes with time (a served card
  /// leaving, a ticket crossing a waiting-time band).
  String _boardOf(List<KitchenTicket> all, List<KitchenTicket> shown) =>
      '${all.map((t) => t.id).join(',')}|${shown.map((t) => t.id).join(',')}';

  bool get _isWaiter => normalizeRole(ref.read(currentUserProvider)?.role ?? '') == 'waiter';

  List<KitchenTicket> _visibleTickets() => _kds().where((t) => _matches(t)).toList();

  List<FilterGroup> _filterGroups() {
    final k = ref.read(kitchenProvider);
    final all = _kds();
    int n(String skip, bool Function(KitchenTicket) test) =>
        all.where((t) => _matches(t, skip: skip) && test(t)).length;
    final types = <String>{for (final t in all) t.orderType}.toList()..sort();
    return [
      // The same switch as the tabs above the search (kitchen provider's `filter`), so both stay in sync.
      FilterGroup(
        id: 'status',
        title: 'Ticket status',
        icon: Icons.radio_button_checked_rounded,
        selected: {k.filter},
        onSelect: (v) => ref.read(kitchenProvider.notifier).filter(v),
        onClear: () => ref.read(kitchenProvider.notifier).filter(''),
        options: [
          FilterPillItem(value: '', label: 'All', count: n('status', (_) => true)),
          FilterPillItem(
              value: 'cooking', label: 'Cooking', dot: AppColors.primary, count: n('status', (t) => t.status == 'cooking')),
          FilterPillItem(
              value: 'ready', label: 'Ready', dot: AppColors.success, count: n('status', (t) => t.status == 'ready')),
          FilterPillItem(
              value: 'served', label: 'Served', dot: AppColors.muted, count: n('status', (t) => t.status == 'served')),
        ],
      ),
      if (k.zones.isNotEmpty)
        FilterGroup(
          id: 'zone',
          title: 'Zone',
          icon: Icons.place_outlined,
          selected: {k.zone},
          onSelect: (v) => ref.read(kitchenProvider.notifier).zone(v),
          onClear: () => ref.read(kitchenProvider.notifier).zone(''),
          options: [
            FilterPillItem(value: '', label: 'All zones', count: n('zone', (_) => true)),
            for (final z in k.zones)
              FilterPillItem(
                  value: z, label: z, count: n('zone', (t) => t.area.trim().toLowerCase() == z.toLowerCase())),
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
    ];
  }

  @override
  void initState() {
    super.initState();
    // 1-second heartbeat: live timers, items turning "Prepared", and the auto-Ready rule.
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      _clock.value = DateTime.now();
      if (_boardOf(_kds(), _visibleTickets()) != _board) setState(() {});
      // The prep timer never marks a ticket ready from a waiter's screen (web serveOnly).
      if (!_isWaiter) {
        ref.read(kitchenProvider.notifier).autoAdvance(ref.read(kitchenManualDoneProvider), _now);
      }
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    _clock.dispose();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final k = ref.watch(kitchenProvider);
    final manual = ref.watch(kitchenManualDoneProvider);
    final kds = _kds();
    final list = _visibleTickets();
    _board = _boardOf(kds, list);
    final visibleCooking = list.where((t) => t.status == 'cooking').length;
    int count(String s) => kds.where((t) => t.status == s).length;

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(children: [
                const Text('Kitchen',
                    style: TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -0.3)),
                const SizedBox(width: 8),
                const _LiveDot(),
              ]),
              Text(
                  '${count('cooking')} cooking · ${count('ready')} ready · ${count('served')} served',
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate)),
            ]),
        actions: [
          if (NotificationBell.shownFor(ref)) const NotificationBell(),
          IconButton(
              tooltip: 'Refresh',
              icon: const Icon(Icons.refresh_rounded),
              onPressed: () {
                HapticFeedback.selectionClick();
                ref.read(kitchenProvider.notifier).load();
              }),
        ],
      ),
      body: AdaptiveColumn(
        children: [
          _StatusTabs(
            selected: k.filter,
            counts: {'': kds.length, 'cooking': count('cooking'), 'ready': count('ready'), 'served': count('served')},
            onSelect: (id) => ref.read(kitchenProvider.notifier).filter(id),
          ),
          SearchFilterBar(
            controller: _search,
            hint: 'Search ticket, table, item…',
            padding: const EdgeInsets.fromLTRB(16, 2, 16, 2),
            onChanged: (_) => setState(() {}),
            sheetTitle: 'Filter tickets',
            groupsBuilder: _filterGroups,
            resultLabel: () {
              final n = _visibleTickets().length;
              return 'Show $n ticket${n == 1 ? '' : 's'}';
            },
          ),
          AnimatedSize(
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            // A waiter has no Mark All Ready (web onMarkAllReady undefined for a waiter).
            child: visibleCooking == 0 || _isWaiter
                ? const SizedBox(width: double.infinity)
                : TextScaleCap(child: Container(
                    margin: const EdgeInsets.fromLTRB(16, 2, 16, 4),
                    padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: AppColors.lineSoft),
                    ),
                    child: Row(children: [
                      const _PulseDot(color: AppColors.primary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text('$visibleCooking cooking now',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.bodySm.copyWith(fontWeight: FontWeight.w800, color: AppColors.ink)),
                      ),
                      TextButton.icon(
                        style: TextButton.styleFrom(
                            foregroundColor: AppColors.slate, visualDensity: VisualDensity.compact),
                        icon: const Icon(Icons.done_all_rounded, size: 18),
                        label: const Text('Mark all ready'),
                        onPressed: () async {
                          try {
                            await ref.read(kitchenProvider.notifier).markAllReady();
                            if (context.mounted) showAppSnack(context, 'Cooking tickets marked ready');
                          } catch (e) {
                            if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
                          }
                        },
                      ),
                    ]),
                  )),
          ),
          Expanded(
            child: k.loading && k.tickets.isEmpty
                ? const ListSkeleton()
                : k.error != null && k.tickets.isEmpty
                    ? ErrorState(message: k.error!, onRefresh: () => ref.read(kitchenProvider.notifier).load())
                    : list.isEmpty
                        ? const EmptyState(
                            icon: Icons.soup_kitchen_rounded,
                            title: 'No tickets in this view',
                            subtitle: 'Try another status or zone.')
                        : RefreshIndicator(
                            onRefresh: () => ref.read(kitchenProvider.notifier).load(),
                            child: LayoutBuilder(builder: (_, box) {
                              // Tablet / rotated phone → grid of fixed-height cards; phone portrait →
                              // one card per row listing every item.
                              if (box.maxWidth >= 560) {
                                return GridView.builder(
                                  padding: EdgeInsets.fromLTRB(16, 6, 16, dockClearance(context)),
                                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                                    maxCrossAxisExtent: 400,
                                    mainAxisExtent: 322,
                                    mainAxisSpacing: 12,
                                    crossAxisSpacing: 12,
                                  ),
                                  itemCount: list.length,
                                  itemBuilder: (_, i) => TextScaleCap(
                                      max: 1.25,
                                      child: ValueListenableBuilder<DateTime>(
                                          valueListenable: _clock,
                                          builder: (_, now, _) => _TicketCard(
                                              ticket: list[i], now: now, manual: manual, fixed: true, index: i))),
                                );
                              }
                              return ListView.separated(
                                padding: EdgeInsets.fromLTRB(16, 6, 16, dockClearance(context)),
                                itemCount: list.length,
                                separatorBuilder: (_, _) => const SizedBox(height: 12),
                                itemBuilder: (_, i) => TextScaleCap(
                                  key: ValueKey(list[i].id),
                                  max: 1.25,
                                  child: ValueListenableBuilder<DateTime>(
                                      valueListenable: _clock,
                                      builder: (_, now, _) => _TicketCard(
                                          ticket: list[i], now: now, manual: manual, fixed: false, index: i))),
                              );
                            }),
                          ),
          ),
        ],
      ),
    );
  }
}

/// Small green "LIVE" marker beside the title.
class _LiveDot extends StatelessWidget {
  const _LiveDot();

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: AppColors.successSoft, borderRadius: BorderRadius.circular(999)),
        child: const Row(mainAxisSize: MainAxisSize.min, children: [
          _PulseDot(color: AppColors.success, size: 6),
          SizedBox(width: 5),
          Text('LIVE',
              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppColors.successDark, letterSpacing: 0.6)),
        ]),
      );
}

/// Softly pulsing dot (live / cooking indicator).
class _PulseDot extends StatefulWidget {
  final Color color;
  final double size;
  const _PulseDot({required this.color, this.size = 8});

  @override
  State<_PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends State<_PulseDot> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1400))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        width: widget.size * 2.2,
        height: widget.size * 2.2,
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, _) => Stack(alignment: Alignment.center, children: [
            Transform.scale(
              scale: 1 + _c.value * 1.1,
              child: Opacity(
                opacity: (1 - _c.value) * 0.55,
                child: Container(
                    width: widget.size, height: widget.size, decoration: BoxDecoration(shape: BoxShape.circle, color: widget.color)),
              ),
            ),
            Container(
                width: widget.size, height: widget.size, decoration: BoxDecoration(shape: BoxShape.circle, color: widget.color)),
          ]),
        ),
      );
}

/// Segmented All / Cooking / Ready / Served control with live counts.
class _StatusTabs extends StatelessWidget {
  final String selected;
  final Map<String, int> counts;
  final ValueChanged<String> onSelect;
  const _StatusTabs({required this.selected, required this.counts, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    // Black thumb like the Floor room tabs; the status colour lives in
    // the unselected count badge.
    return SegmentTabs<String>(
      selected: selected,
      activeGradient: AppColors.inkGradient,
      activeGlow: AppColors.ink,
      onSelect: onSelect,
      items: [
        SegmentTabItem(value: '', label: 'All', count: counts[''] ?? 0),
        SegmentTabItem(value: 'cooking', label: 'Cooking', count: counts['cooking'] ?? 0),
        SegmentTabItem(value: 'ready', label: 'Ready', count: counts['ready'] ?? 0),
        SegmentTabItem(value: 'served', label: 'Served', count: counts['served'] ?? 0),
      ],
    );
  }
}

/// Tick-circle item row: circle (tap = prepared), name struck through once prepared / cancelled
/// (the web "cut"), quantity, and a short state / prep note. `roomy` = the details sheet.
class _ItemTile extends StatelessWidget {
  final KotItem item;
  final bool prepared;
  final bool roomy;
  final VoidCallback? onTap;
  final String? caption;
  const _ItemTile({required this.item, required this.prepared, this.roomy = false, this.onTap, this.caption});

  @override
  Widget build(BuildContext context) {
    final cancelled = item.cancelled;
    final done = !cancelled && prepared;
    final ring = cancelled ? AppColors.error : (done ? AppColors.success : AppColors.faint);
    final textColor = cancelled ? AppColors.error : (done ? AppColors.muted : AppColors.ink);
    final note = cancelled ? 'Cancelled' : (done ? 'Prepared' : prepTagLabel(item));
    final noteColor = cancelled ? AppColors.error : (done ? AppColors.success : AppColors.muted);
    final box = roomy ? 26.0 : 22.0;
    return Opacity(
      // Prepared / cancelled lines step back so the remaining work pops.
      opacity: done || cancelled ? 0.62 : 1,
      child: InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: roomy ? 10 : 6, horizontal: 2),
        child: Row(children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutBack,
            width: box,
            height: box,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: done || cancelled ? ring : Colors.transparent,
              border: Border.all(color: ring, width: 1.8),
            ),
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 180),
              child: done
                  ? Icon(Icons.check_rounded, key: const ValueKey('c'), size: box - 8, color: Colors.white)
                  : cancelled
                      ? Icon(Icons.close_rounded, key: const ValueKey('x'), size: box - 8, color: Colors.white)
                      : const SizedBox.shrink(key: ValueKey('n')),
            ),
          ),
          SizedBox(width: roomy ? 12 : 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text.rich(
                TextSpan(children: [
                  TextSpan(
                      text: '${_qty(item.quantity)}×  ',
                      style: TextStyle(fontWeight: FontWeight.w800, color: done || cancelled ? textColor : AppColors.slate)),
                  TextSpan(text: item.name),
                ]),
                maxLines: roomy ? 3 : 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: roomy ? 16 : 14.5,
                  fontWeight: FontWeight.w600,
                  height: 1.2,
                  color: textColor,
                  decoration: done || cancelled ? TextDecoration.lineThrough : null,
                  decorationColor: textColor,
                ),
              ),
              if (caption != null)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(caption!, style: AppText.caption),
                ),
            ]),
          ),
          const SizedBox(width: 8),
          Text(note,
              style: TextStyle(
                  fontSize: roomy ? 12 : 11.5,
                  fontWeight: done || cancelled ? FontWeight.w700 : FontWeight.w600,
                  color: noteColor)),
        ]),
      ),
      ),
    );
  }

  static String _qty(double q) => q == q.roundToDouble() ? q.round().toString() : q.toString();
}

/// Status pill (details sheet): Cooking (pulsing dot) / Ready / Served.
class _StatusPill extends StatelessWidget {
  final String status;
  const _StatusPill(this.status);

  @override
  Widget build(BuildContext context) {
    final c = _statusColor(status);
    final label = status == 'cooking' ? 'Cooking' : kotStatusLabel(status);
    return Container(
      padding: const EdgeInsets.fromLTRB(8, 3, 10, 3),
      decoration: BoxDecoration(color: c.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(999)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (status == 'cooking')
          _PulseDot(color: c, size: 6)
        else
          Padding(
            padding: const EdgeInsets.only(right: 4),
            child: Icon(status == 'ready' ? Icons.check_circle_rounded : Icons.done_all_rounded, size: 14, color: c),
          ),
        Text(label,
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: status == 'served' ? AppColors.slate : c)),
      ]),
    );
  }
}

class _TicketCard extends ConsumerWidget {
  final KitchenTicket ticket;
  final DateTime now;
  final Set<String> manual;

  /// Grid mode: fixed height, first 3 items + "+N more". Otherwise every item is listed.
  final bool fixed;
  final int index;
  const _TicketCard(
      {required this.ticket,
      required this.now,
      required this.manual,
      required this.fixed,
      this.index = 0});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final st = ticket.status.isEmpty ? 'cooking' : ticket.status;
    final cooking = st == 'cooking';
    final ready = st == 'ready';
    final served = st == 'served';
    final user = ref.watch(currentUserProvider);
    // Web Kitchen.jsx (2026-11-29): a waiter only serves (Dish Ready off while cooking, no status
    // menu / delete / edit); a chef cannot serve. Manager and Admin can do both.
    final role = normalizeRole(user?.role ?? '');
    final serveOnly = role == 'waiter';
    final noServe = role == 'chef';
    // The server only lets Super Admin / Manager delete a ticket.
    final canDismiss = !serveOnly && (user == null || user.superAdmin || user.role.toLowerCase() == 'manager');

    final tableLabel = ticket.tableName.isNotEmpty ? ticket.tableName : (ticket.tableCode.isNotEmpty ? ticket.tableCode : 'KOT');
    // Table + order on ONE line ("T1 · IN1/0001"); the quiet line below carries type · zone · items.
    final titleLine = ticket.ticketNo.isNotEmpty ? '$tableLabel · ${ticket.ticketNo}' : tableLabel;
    final meta = [
      orderTypeLabel(ticket.orderType),
      if (ticket.area.isNotEmpty) ticket.area,
    ].join(' · ');
    final elapsed = elapsedSeconds(ticket.sentAt, now);
    // KDS urgency — a cooking ticket waiting 15+ min goes red everywhere
    // on the card (wash, border, status, timer, progress) so it can't be missed.
    final urgent = cooking && elapsed >= 900;

    final active = ticket.items.where((i) => !i.cancelled).toList();
    final preparedCount = active.where((i) => itemPrepared(ticket, i, now, manual)).length;
    final progress = active.isEmpty ? 1.0 : preparedCount / active.length;
    // A waiter cannot open the edit view, so every item is listed on the card (web serveOnly).
    final shown = fixed && !serveOnly ? ticket.items.take(3).toList() : ticket.items;
    final more = fixed && !serveOnly ? ticket.items.length - shown.length : 0;
    final nextStatus = cooking ? (serveOnly ? null : 'ready') : (ready && !noServe ? 'served' : null);
    // A served card stays 10 s, then leaves the KDS (web leavesAt countdown).
    final leavesIn = served
        ? servedTimeOf(ticket, ref.read(kitchenProvider.notifier).servedHere).add(servedVisible).difference(now).inSeconds
        : 0;

    final menu = SizedBox(
      width: 32,
      height: 32,
      child: PopupMenuButton<String>(
        tooltip: 'More',
        padding: EdgeInsets.zero,
        icon: const Icon(Icons.more_vert_rounded, size: 20, color: AppColors.muted),
        onSelected: (v) {
          switch (v) {
            case 'details':
              _openDetails(context);
            case 'table':
              context.push('/floor/table/${ticket.tableId}');
            case 'dismiss':
              _dismiss(context, ref);
            default:
              if (v.startsWith('status:')) _set(context, ref, v.substring(7));
          }
        },
        itemBuilder: (_) => [
          const PopupMenuItem(value: 'details', child: Text('Ticket details')),
          if (ticket.tableId.isNotEmpty) const PopupMenuItem(value: 'table', child: Text('View table order')),
          const PopupMenuDivider(),
          // Waiter: status menu disabled. Chef: no Served option (the kitchen API refuses it).
          for (final s in kotFlow)
            if (!(noServe && s == 'served'))
            PopupMenuItem(
              value: 'status:$s',
              enabled: s != st && !serveOnly,
              child: Row(children: [
                Expanded(child: Text('Mark ${kotStatusLabel(s)}')),
                if (s == st) const Icon(Icons.check_rounded, size: 16, color: AppColors.primary),
              ]),
            ),
          if (canDismiss) ...[
            const PopupMenuDivider(),
            const PopupMenuItem(
                value: 'dismiss',
                child: Text('Cancel / Dismiss ticket', style: TextStyle(color: AppColors.error))),
          ],
        ],
      ),
    );

    // Card language: a faint wash of the ticket status (white only once served),
    // one soft border, comfortable — not large — rhythm.
    final Color wash;
    final Color washLine;
    if (urgent) {
      wash = AppColors.errorSoft;
      washLine = AppColors.error.withValues(alpha: 0.55);
    } else if (cooking) {
      wash = AppColors.primaryFaint;
      washLine = AppColors.primary.withValues(alpha: 0.30);
    } else if (ready) {
      wash = AppColors.successSoft;
      washLine = AppColors.success.withValues(alpha: 0.30);
    } else {
      wash = Colors.white;
      washLine = AppColors.lineSoft;
    }
    Widget content = Column(
      mainAxisSize: fixed ? MainAxisSize.max : MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // header — tap for details. Table + order own line one; line two is
        // a quiet type · zone · items row with the live timer parked right.
        InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () => _openDetails(context),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              // Table + order on one line, ⋯ on the right.
              SizedBox(
                height: 30,
                child: Row(children: [
                  Expanded(
                    child: Text(titleLine,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            height: 1.15,
                            letterSpacing: -0.3,
                            color: AppColors.ink)),
                  ),
                  menu,
                ]),
              ),
              // Status pill + live timer + item count on one quiet row.
              Row(children: [
                StatusTag.kot(st),
                const SizedBox(width: 10),
                // Live timer — the number a kitchen watches. Plain text; it only turns red when late.
                Icon(served ? Icons.done_all_rounded : Icons.timer_outlined,
                    size: 15, color: urgent ? AppColors.errorDark : AppColors.muted),
                const SizedBox(width: 4),
                Text(formatElapsed(elapsed),
                    maxLines: 1,
                    style: TextStyle(
                        fontSize: 13.5,
                        height: 1.0,
                        fontWeight: FontWeight.w800,
                        color: urgent ? AppColors.errorDark : (served ? AppColors.muted : AppColors.slate),
                        fontFeatures: const [FontFeature.tabularFigures()])),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                      [meta, '${active.length} item${active.length == 1 ? '' : 's'}']
                          .where((s) => s.isNotEmpty)
                          .join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption),
                ),
              ]),
            ],
          ),
        ),
        const SizedBox(height: 8),
        // prepared progress — speaks the ticket status colour.
        TweenAnimationBuilder<double>(
          tween: Tween(end: progress),
          duration: const Duration(milliseconds: 400),
          curve: Curves.easeOutCubic,
          builder: (_, v, _) => ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: v,
              minHeight: 5,
              backgroundColor: AppColors.lineSoft,
              valueColor: AlwaysStoppedAnimation(
                  served ? AppColors.faint : (urgent ? AppColors.error : (ready ? AppColors.success : AppColors.primary))),
            ),
          ),
        ),
        const SizedBox(height: 4),
        // items
        if (fixed)
          Expanded(
            child: ClipRect(
              child: SingleChildScrollView(
                physics: const NeverScrollableScrollPhysics(),
                child: _items(context, ref, shown, more),
              ),
            ),
          )
        else
          _items(context, ref, shown, more),
      ],
    );

    // The next step is ONE big button inside the card: ember "Dish Ready" while
    // cooking, green "Serve Table" once ready. A served ticket just says so.
    final Widget footer = served
        ? Container(
            height: 44,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: AppColors.canvasDeep,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.done_all_rounded, size: 18, color: AppColors.muted),
              const SizedBox(width: 7),
              Text('Served  ·  $preparedCount/${active.length}${leavesIn > 0 ? '  ·  ${leavesIn}s' : ''}',
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: AppColors.muted)),
            ]),
          )
        : (cooking
            ? GradientButton(
                height: 48,
                tone: ActionTone.ember,
                icon: Icons.local_fire_department_rounded,
                label: 'Dish Ready  ·  $preparedCount/${active.length}',
                onPressed: nextStatus == null ? null : () => _set(context, ref, nextStatus),
              )
            : GradientButton(
                height: 48,
                tone: ActionTone.success,
                icon: Icons.room_service_rounded,
                label: 'Serve Table',
                onPressed: nextStatus == null ? null : () => _set(context, ref, nextStatus),
              ));

    Widget card = Container(
      decoration: BoxDecoration(
        // Status wash card. Colour still means something: peach = cooking, green = ready,
        // grey = served — and a LATE ticket goes red all over so it can't be missed down the pass.
        color: wash,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: washLine, width: urgent ? 1.4 : 1),
        boxShadow: [
          BoxShadow(color: AppColors.shadow.withValues(alpha: 0.05), blurRadius: 12, offset: const Offset(0, 4)),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        mainAxisSize: fixed ? MainAxisSize.max : MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (fixed)
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
                child: content,
              ),
            )
          else
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
              child: content,
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            child: footer,
          ),
        ],
      ),
    );

    if (!fixed) {
      // swipe → advances, ← dismisses (when allowed); the button and ⋮ menu do the same.
      final dir = served || nextStatus == null
          ? (canDismiss ? DismissDirection.endToStart : DismissDirection.none)
          : (canDismiss ? DismissDirection.horizontal : DismissDirection.startToEnd);
      card = Dismissible(
        key: ValueKey('swipe-${ticket.id}'),
        direction: dir,
        background: _SwipeBg(
            color: AppColors.ink,
            icon: cooking ? Icons.local_fire_department_rounded : Icons.room_service_rounded,
            label: cooking ? 'Dish Ready' : 'Serve Table',
            alignment: Alignment.centerLeft),
        secondaryBackground: const _SwipeBg(
            color: AppColors.error, icon: Icons.delete_outline_rounded, label: 'Dismiss', alignment: Alignment.centerRight),
        confirmDismiss: (d) async {
          if (d == DismissDirection.startToEnd) {
            if (nextStatus != null) {
              HapticFeedback.mediumImpact();
              await _set(context, ref, nextStatus);
            }
          } else {
            await _dismiss(context, ref);
          }
          return false;
        },
        child: card,
      );
    }

    // gentle entrance for the first few cards
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 300 + (index.clamp(0, 6) * 55)),
      curve: Curves.easeOutCubic,
      builder: (_, v, child) => Opacity(
        opacity: v,
        child: Transform.translate(offset: Offset(0, (1 - v) * 12), child: child),
      ),
      child: Opacity(opacity: served ? 0.8 : 1, child: card),
    );
  }

  Widget _items(BuildContext context, WidgetRef ref, List<KotItem> shown, int more) => Column(children: [
        for (var i = 0; i < shown.length; i++) ...[
          if (i > 0)
            const Divider(
                height: 1, indent: 32, color: AppColors.lineSoft),
          _ItemTile(
            item: shown[i],
            prepared: itemPrepared(ticket, shown[i], now, manual),
            onTap: shown[i].cancelled || normalizeRole(ref.read(currentUserProvider)?.role ?? '') == 'waiter'
                ? null
                : () => _toggle(ref, shown[i]),
          ),
          // Combo (Tenant.comboEnabled): the parts to cook, under the combo (web comboTexts).
          if (ref.read(currentUserProvider)?.printConfig['comboEnabled'] == true)
            () {
              final t = comboText(shown[i].itemId, ref.read(menuByIdProvider));
              return t.isEmpty
                  ? const SizedBox.shrink()
                  : Padding(
                      padding: const EdgeInsets.only(left: 32, bottom: 4),
                      child: Align(
                          alignment: Alignment.centerLeft,
                          child: Text('+ $t', style: AppText.caption.copyWith(fontWeight: FontWeight.w700))),
                    );
            }(),
        ],
        if (more > 0)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              style: TextButton.styleFrom(visualDensity: VisualDensity.compact, padding: const EdgeInsets.symmetric(horizontal: 4)),
              onPressed: () => _openDetails(context),
              child: Text('+$more more item${more == 1 ? '' : 's'}'),
            ),
          ),
      ]);

  /// Tap an item = mark it done / not done (local; prepared-by-time items cannot be un-done).
  void _toggle(WidgetRef ref, KotItem it) {
    final byTime = it.done || elapsedSeconds(ticket.sentAt, DateTime.now()) >= prepSeconds(it.prepTimeLabel);
    if (byTime) return;
    HapticFeedback.selectionClick();
    final key = itemKey(ticket, it);
    final next = {...ref.read(kitchenManualDoneProvider)};
    if (!next.remove(key)) next.add(key);
    ref.read(kitchenManualDoneProvider.notifier).state = next;
  }

  void _openDetails(BuildContext context) => showAppSheet<void>(
        context: context,
        showDragHandle: true,
        backgroundColor: AppColors.canvas,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
        builder: (_) => _TicketSheet(ticketId: ticket.id),
      );

  Future<void> _set(BuildContext context, WidgetRef ref, String status) async {
    try {
      await ref.read(kitchenProvider.notifier).setStatus(ticket, status);
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _dismiss(BuildContext context, WidgetRef ref) async {
    final ok = await confirmDialog(context,
        title: 'Cancel / Dismiss ticket?',
        message: 'Ticket ${ticket.ticketNo} will be removed from the Kitchen Display.',
        confirmLabel: 'Dismiss',
        danger: true);
    if (!ok) return;
    try {
      await ref.read(kitchenProvider.notifier).dismiss(ticket);
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }
}

class _SwipeBg extends StatelessWidget {
  final Color color;
  final IconData icon;
  final String label;
  final Alignment alignment;
  const _SwipeBg({required this.color, required this.icon, required this.label, required this.alignment});

  @override
  Widget build(BuildContext context) => Container(
        alignment: alignment,
        padding: const EdgeInsets.symmetric(horizontal: 22),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(20)),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, color: Colors.white, size: 26),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800)),
        ]),
      );
}

/// Ticket details (web EditTicketDialog) as a phone bottom sheet: big table + timer, status,
/// every item with its prep state, and the next-step button. Live — ticks every second and
/// follows status changes made elsewhere.
class _TicketSheet extends ConsumerStatefulWidget {
  final String ticketId;
  const _TicketSheet({required this.ticketId});

  @override
  ConsumerState<_TicketSheet> createState() => _TicketSheetState();
}

class _TicketSheetState extends ConsumerState<_TicketSheet> {
  Timer? _t;
  DateTime _now = DateTime.now();

  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  void _toggle(KitchenTicket t, KotItem it) {
    final byTime = it.done || elapsedSeconds(t.sentAt, DateTime.now()) >= prepSeconds(it.prepTimeLabel);
    if (byTime) return;
    HapticFeedback.selectionClick();
    final key = itemKey(t, it);
    final next = {...ref.read(kitchenManualDoneProvider)};
    if (!next.remove(key)) next.add(key);
    ref.read(kitchenManualDoneProvider.notifier).state = next;
  }

  @override
  Widget build(BuildContext context) {
    final k = ref.watch(kitchenProvider);
    final manual = ref.watch(kitchenManualDoneProvider);
    final matches = k.tickets.where((x) => x.id == widget.ticketId);
    if (matches.isEmpty) {
      // dismissed from the card while the sheet was open
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && Navigator.of(context).canPop()) Navigator.of(context).pop();
      });
      return const SizedBox(height: 120);
    }
    final t = matches.first;
    final st = t.status.isEmpty ? 'cooking' : t.status;
    final cooking = st == 'cooking';
    final ready = st == 'ready';
    final served = st == 'served';
    final color = _statusColor(st);
    final tableLabel = t.tableName.isNotEmpty ? t.tableName : (t.tableCode.isNotEmpty ? t.tableCode : 'KOT');
    // Table + order on ONE line, matching the ticket card.
    final titleLine = t.ticketNo.isNotEmpty ? '$tableLabel · ${t.ticketNo}' : tableLabel;
    final meta = [
      if (t.area.isNotEmpty) t.area,
      orderTypeLabel(t.orderType),
    ].join(' · ');
    final elapsed = elapsedSeconds(t.sentAt, _now);

    return Column(mainAxisSize: MainAxisSize.min, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(titleLine, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, height: 1.1)),
              const SizedBox(height: 3),
              Text(meta, style: AppText.bodySm),
              if (t.sentByName.isNotEmpty) Text('Sent by ${t.sentByName}', style: AppText.caption),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            _StatusPill(st),
            const SizedBox(height: 8),
            Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.timer_outlined, size: 18, color: color),
              const SizedBox(width: 4),
              Text(formatElapsed(elapsed),
                  style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: color,
                      fontFeatures: const [FontFeature.tabularFigures()])),
            ]),
          ]),
        ]),
      ),
      Flexible(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            decoration: BoxDecoration(
                color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: AppColors.lineSoft)),
            child: Column(children: [
              for (var i = 0; i < t.items.length; i++) ...[
                if (i > 0) const Divider(height: 1, color: AppColors.lineSoft),
                _ItemTile(
                  item: t.items[i],
                  prepared: itemPrepared(t, t.items[i], _now, manual),
                  roomy: true,
                  caption: t.items[i].cancelled
                      ? 'Removed from the kitchen'
                      : (itemPrepared(t, t.items[i], _now, manual)
                          ? 'Prepared'
                          : 'Est. ${prepTagLabel(t.items[i])} · tap when done'),
                  onTap: t.items[i].cancelled ? null : () => _toggle(t, t.items[i]),
                ),
              ],
            ]),
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
        child: Text('When every item is prepared the ticket moves to Ready by itself.',
            textAlign: TextAlign.center, style: AppText.caption),
      ),
      SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
          child: Row(children: [
            if (t.tableId.isNotEmpty) ...[
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 50), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                icon: const Icon(Icons.table_restaurant_rounded, size: 18),
                label: const Text('Table'),
                onPressed: () {
                  Navigator.of(context).pop();
                  context.push('/floor/table/${t.tableId}');
                },
              ),
              const SizedBox(width: 10),
            ],
            Expanded(
              child: FilledButton.icon(
                style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 50),
                    backgroundColor: AppColors.ink,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                icon: Icon(
                    served
                        ? Icons.done_all_rounded
                        : (cooking ? Icons.local_fire_department_rounded : Icons.room_service_rounded),
                    size: 20),
                label: Text(cooking ? 'Dish Ready' : (ready ? 'Serve Table' : 'Served'),
                    style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800)),
                // Waiter: only Serve Table on a ready ticket; chef: never Serve (web serveOnly / noServe).
                onPressed: served ||
                        (cooking && normalizeRole(ref.read(currentUserProvider)?.role ?? '') == 'waiter') ||
                        (ready && normalizeRole(ref.read(currentUserProvider)?.role ?? '') == 'chef')
                    ? null
                    : () async {
                        try {
                          await ref.read(kitchenProvider.notifier).setStatus(t, cooking ? 'ready' : 'served');
                        } catch (e) {
                          if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
                        }
                      },
              ),
            ),
          ]),
        ),
      ),
    ]);
  }
}
