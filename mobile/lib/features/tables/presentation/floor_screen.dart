import '../../../core/i18n/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../notifications/presentation/notification_sheet.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../auth/data/app_user.dart';
import '../data/table_models.dart';
import '../floor_state.dart';
import '../table_actions.dart';
import '../table_order.dart';
import '../waiters_state.dart';
import 'assign_chips.dart';
import 'payment_sheet.dart';
import 'split_bill_sheet.dart';
import 'table_ops_menu.dart';
import '../../../shared/widgets/app_sheet.dart';

/// UI trial: two compact table cards per row on a regular phone (one full card on a very small
/// phone). Set to `false` to get the previous one-card-per-row layout back — nothing else changes.
const bool kTwoUpTableCards = true;

/// Floor Operations (web: FloorOperationsHeader + TableGrid + TableCard).
///
/// Header "Floor Operations · Live Feed · Create", sections "Dining Room" / "Bar Counter",
/// status filter All / Available / Occupied / Cleaning / Reserved, and table cards whose buttons
/// follow the table status exactly like the web card:
///   Available → Add KOT · reserve   Reserved → Add KOT · add reservation
///   Occupied  → Table Ops · quick KOT (or quick pay once the bill is printed)
///   Cleaning  → Mark as Cleaned     (every card has the ⋮ menu)
class FloorScreen extends ConsumerStatefulWidget {
  const FloorScreen({super.key});

  @override
  ConsumerState<FloorScreen> createState() => _FloorScreenState();
}

/// True while the floor shows the Channel Master "Event" pill (anyTable) — a table opened from it
/// starts an event order (web openTable(tableId, { isEvent: selectedTableView === 'event' })).
final floorEventViewProvider = StateProvider<bool>((_) => false);

class _FloorScreenState extends ConsumerState<FloorScreen> {
  /// Floor pill = a Channel Master row key (web floorViewPills, 2026-11-22): seeded 'dine-in' /
  /// 'bar' / 'event' + any custom channel. Falls back to Dining / Bar when the list is empty.
  String _view = 'dine-in';
  List<Map<String, dynamic>> _channels = [];
  bool get _bar => _view == 'bar';
  Map<String, dynamic>? get _viewMeta {
    for (final c in _channels) {
      if ((c['key'] ?? '').toString() == _view) return c;
    }
    return null;
  }

  bool get _anyTableView => _viewMeta?['anyTable'] == true;

  @override
  void initState() {
    super.initState();
    ref.read(restaurantRepoProvider).channelMasters().then((list) {
      // Channel Master Hide/Show (2026-11-29): a hidden channel (active:false) has no pill.
      final active = [for (final c in list) if (c['active'] != false && (c['key'] ?? '').toString().isNotEmpty) c];
      if (mounted) {
        setState(() {
          _channels = active;
          // Web follow-up fix: the selected pill was hidden (e.g. Dine In) → first visible pill.
          if (active.isNotEmpty && !active.any((c) => (c['key'] ?? '').toString() == _view)) {
            _view = (active.first['key'] ?? 'dine-in').toString();
          }
        });
      }
    }).catchError((Object _) {});
  }
  String _area = 'All';
  String _status = 'All';
  String _seats = 'Any';
  String _activity = 'Any';
  final _search = TextEditingController();

  // A waiter starts on their own tables, plus any table where the open order is theirs. With none
  // assigned they see every table.
  bool _onlyMine = true;
  String _me = '';

  List<RestaurantTable> _myTables(FloorState floor) {
    if (_me.isEmpty || !floor.tables.any((t) => t.looksAfter(_me))) return const [];
    return [
      for (final t in floor.tables)
        if (t.looksAfter(_me) || floor.ordersFor(t.id).any((o) => o.waiter == _me)) t,
    ];
  }

  /// The tables on this person's floor: the cards and every count come from these.
  List<RestaurantTable> _floorTables(FloorState floor) {
    final mine = _onlyMine ? _myTables(floor) : const <RestaurantTable>[];
    return mine.isEmpty ? floor.tables : mine;
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  // anyTable channel → every table (no zone filter); otherwise the tables in that channel's zone.
  List<RestaurantTable> _section(FloorState f) => _anyTableView
      ? _floorTables(f).toList()
      : _floorTables(f).where((t) => t.channelZone == _view).toList();

  static const _seatBands = ['Any', '1-2', '3-4', '5-6', '7+'];
  static const _activityOpts = ['Any', 'Bill printed', 'Running bill'];

  bool _seatsOk(RestaurantTable t, String band) => switch (band) {
        '1-2' => t.seats <= 2,
        '3-4' => t.seats >= 3 && t.seats <= 4,
        '5-6' => t.seats >= 5 && t.seats <= 6,
        '7+' => t.seats >= 7,
        _ => true,
      };

  bool _activityOk(RestaurantTable t, String a) => switch (a) {
        'Bill printed' => t.isBillPrinted,
        'Running bill' => t.runningBill > 0,
        _ => true,
      };

  /// Every active filter + the search text; [skip] leaves one group out so its own options can show
  /// "how many would I get if I picked this" (live counts that follow the other filters).
  bool _matches(RestaurantTable t, {String? skip}) {
    if (skip != 'area' && _area != 'All' && floorZone(t.area) != _area) return false;
    if (skip != 'status' && _status != 'All' && t.status.toLowerCase() != _status.toLowerCase()) return false;
    if (skip != 'seats' && !_seatsOk(t, _seats)) return false;
    if (skip != 'activity' && !_activityOk(t, _activity)) return false;
    final q = _search.text.trim().toLowerCase();
    if (q.isNotEmpty && !('${t.name} ${t.code}'.toLowerCase().contains(q))) return false;
    return true;
  }

  List<RestaurantTable> _visible(FloorState floor) => sortFloorTables(_section(floor).where(_matches));

  /// Filter sheet content — rebuilt on every change so counts stay live.
  List<FilterGroup> _filterGroups() {
    final floor = ref.read(floorProvider);
    final section = _section(floor);
    final canCreate = canManageTables(ref.read(currentUserProvider));
    final areas = floorZones(section);
    int n(String skip, bool Function(RestaurantTable) test) =>
        section.where((t) => _matches(t, skip: skip) && test(t)).length;
    int status(String s) =>
        n('status', (t) => s == 'All' || t.status.toLowerCase() == s.toLowerCase());

    return [
      FilterGroup(
        id: 'status',
        title: 'Status',
        icon: Icons.radio_button_checked_rounded,
        selected: {_status},
        onSelect: (v) => setState(() => _status = v),
        onClear: () => setState(() => _status = 'All'),
        options: [
          FilterPillItem(value: 'All', label: 'All', count: status('All')),
          FilterPillItem(value: 'Available', label: 'Available', dot: AppColors.success, count: status('Available')),
          FilterPillItem(value: 'Occupied', label: 'Occupied', dot: AppColors.error, count: status('Occupied')),
          FilterPillItem(value: 'Cleaning', label: 'Cleaning', dot: AppColors.slate, count: status('Cleaning')),
          FilterPillItem(value: 'Reserved', label: 'Reserved', dot: AppColors.warning, count: status('Reserved')),
        ],
      ),
      // A single zone would only repeat "All", so the group shows from two zones up. Managers
      // long-press a zone to delete it (the web offers the same on the Create Table quick-area chips).
      if (areas.length > 1)
        FilterGroup(
          id: 'area',
          title: 'Area',
          icon: Icons.place_outlined,
          selected: {_area},
          hint: canCreate ? 'Long-press an area to delete it' : null,
          onSelect: (v) => setState(() => _area = v),
          onClear: () => setState(() => _area = 'All'),
          onLongPress: canCreate
              ? (z) async {
                  if (z == 'All') return;
                  if (await deleteFloorArea(context, ref, z, bar: _bar)) {
                    if (mounted) setState(() => _area = 'All');
                  }
                }
              : null,
          options: [
            FilterPillItem(value: 'All', label: 'All areas', count: n('area', (_) => true)),
            for (final z in areas)
              FilterPillItem(value: z, label: z, count: n('area', (t) => floorZone(t.area) == z)),
          ],
        ),
      FilterGroup(
        id: 'seats',
        title: 'Seats',
        icon: Icons.event_seat_outlined,
        selected: {_seats},
        onSelect: (v) => setState(() => _seats = v),
        onClear: () => setState(() => _seats = 'Any'),
        options: [
          for (final b in _seatBands)
            FilterPillItem(
                value: b,
                label: b == 'Any' ? 'Any size' : '$b seats',
                count: n('seats', (t) => _seatsOk(t, b))),
        ],
      ),
      FilterGroup(
        id: 'activity',
        title: 'Billing',
        icon: Icons.receipt_long_outlined,
        selected: {_activity},
        onSelect: (v) => setState(() => _activity = v),
        onClear: () => setState(() => _activity = 'Any'),
        options: [
          for (final a in _activityOpts)
            FilterPillItem(
                value: a,
                label: a == 'Any' ? 'Any' : a,
                count: n('activity', (t) => _activityOk(t, a))),
        ],
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final floor = ref.watch(floorProvider);
    final user = ref.watch(currentUserProvider);
    final canCreate = canManageTables(user);
    final isWaiter = user != null && normalizeRole(user.role) == 'waiter';
    _me = isWaiter ? (ref.watch(tableWaitersProvider).valueOrNull?.me ?? '') : '';
    final myCount = _myTables(floor).length;
    final onFloor = _floorTables(floor);

    final section = _section(floor);
    // Web order: the grid is sorted by area then table number.
    final areas = floorZones(section);
    if (_area != 'All' && !areas.contains(_area)) _area = 'All';

    final tables = _visible(floor);

    final occupied = section.where((t) => t.occupied).length;
    final running = section.fold<double>(0, (s, t) => s + t.runningBill);

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          const Text('Floor', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, letterSpacing: -0.3)),
          Row(mainAxisSize: MainAxisSize.min, children: [
            Container(
                width: 7, height: 7, decoration: const BoxDecoration(color: AppColors.success, shape: BoxShape.circle)),
            const SizedBox(width: 5),
            Flexible(
              child: Text('$occupied/${section.length} occupied · ${inr0(running)} running',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate,
                      fontFeatures: [FontFeature.tabularFigures()])),
            ),
          ]),
        ]),
        actions: [
          if (NotificationBell.shownFor(ref)) const NotificationBell(),
          IconButton(
              tooltip: tr('Refresh'),
              icon: const Icon(Icons.refresh_rounded),
              onPressed: () {
                HapticFeedback.selectionClick();
                ref.read(floorProvider.notifier).load();
              }),
          if (canCreate)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: GradientButton(
                label: 'New Table',
                icon: Icons.add_rounded,
                tone: ActionTone.ink,
                expand: false,
                height: 38,
                radius: 12,
                fontSize: 13,
                onPressed: () => showTableEditor(context, ref, null, bar: _bar),
              ),
            ),
        ],
      ),
      body: AdaptiveColumn(
        children: [
          SegmentTabs<String>(
            selected: _view,
            // Black thumb + white text up top; the orange lives one rail down.
            activeGradient: AppColors.inkGradient,
            activeGlow: AppColors.ink,
            onSelect: (v) => setState(() {
              _view = v;
              _area = 'All';
              ref.read(floorEventViewProvider.notifier).state = v == 'event' && _anyTableView;
            }),
            items: _channels.isEmpty
                ? [
                    SegmentTabItem(
                        value: 'dine-in',
                        label: L.diningRoom,
                        icon: Icons.restaurant_rounded,
                        count: onFloor.where((t) => t.channelZone == 'dine-in').length),
                    SegmentTabItem(
                        value: 'bar',
                        label: L.barCounter,
                        icon: Icons.local_bar_rounded,
                        count: onFloor.where((t) => t.channelZone == 'bar').length),
                  ]
                : [
                    for (final c in _channels)
                      SegmentTabItem(
                          value: (c['key'] ?? '').toString(),
                          label: (c['name'] ?? c['key'] ?? '').toString(),
                          icon: switch ((c['key'] ?? '').toString()) {
                            'dine-in' => Icons.restaurant_rounded,
                            'bar' => Icons.local_bar_rounded,
                            'event' => Icons.celebration_rounded,
                            _ => Icons.receipt_rounded,
                          },
                          count: c['anyTable'] == true
                              ? onFloor.length
                              : onFloor.where((t) => t.channelZone == (c['key'] ?? '').toString()).length),
                  ],
          ),
          // Search + filter button (Status / Area / Seats / Billing live inside the sheet, with
          // counts). The Dining / Bar tabs above stay as the main switch.
          SearchFilterBar(
            controller: _search,
            hint: 'Search table, code, area…',
            onChanged: (_) => setState(() {}),
            sheetTitle: 'Filter tables',
            groupsBuilder: _filterGroups,
            resultLabel: () {
              final n = _visible(ref.read(floorProvider)).length;
              return 'Show $n table${n == 1 ? '' : 's'}';
            },
          ),
          if (isWaiter && _me.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
              child: myCount == 0
                  ? const Text('No tables are assigned to you yet, so all tables are shown.', style: AppText.caption)
                  : Wrap(spacing: 8, children: [
                      ChoiceChip(
                          label: Text('My tables ($myCount)'),
                          selected: _onlyMine,
                          onSelected: (_) => setState(() => _onlyMine = true)),
                      ChoiceChip(
                          label: Text('All tables (${floor.tables.length})'),
                          selected: !_onlyMine,
                          onSelected: (_) => setState(() => _onlyMine = false)),
                    ]),
            ),
          Expanded(
            child: floor.loading && floor.tables.isEmpty
                ? const ListSkeleton()
                : floor.error != null && floor.tables.isEmpty
                    ? ErrorState(message: floor.error!, onRefresh: () => ref.read(floorProvider.notifier).load())
                    : tables.isEmpty
                        ? const EmptyState(
                            icon: Icons.table_restaurant_rounded,
                            title: L.noTablesFound,
                            subtitle: 'Try a different area, status or search.')
                        : RefreshIndicator(
                            onRefresh: () => ref.read(floorProvider.notifier).load(),
                            child: LayoutBuilder(builder: (_, box) {
                              // Two compact cards per row on a regular phone (≥ 340 dp wide), one
                              // full card on a very small phone, 2–3 full cards on a tablet.
                              final w = box.maxWidth;
                              final compact = kTwoUpTableCards && w >= 340 && w < 560;
                              // Tablet / wide window: one column per ~270 dp (≥ 2), so cards keep
                              // phone-card proportions instead of stretching across the screen.
                              final cols = compact
                                  ? 2
                                  : (w < 340 ? 1 : (w / 270).floor().clamp(2, 6));
                              return GridView.builder(
                                padding: EdgeInsets.fromLTRB(16, 8, 16, dockClearance(context)),
                                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                                  crossAxisCount: cols,
                                  mainAxisSpacing: 12,
                                  crossAxisSpacing: 12,
                                  // One card design everywhere — fixed rhythm, no squeeze.
                                  mainAxisExtent: (user?.tableOnly ?? false) ? kTableOnlyCardHeight : kTableCardHeight,
                                ),
                                itemCount: tables.length,
                                itemBuilder: (_, i) => RepaintBoundary(
                                  child: Entrance(
                                    index: i,
                                    // Fixed-height cards: cap the system text scale so a huge font
                                    // cannot push the bill / buttons out of the card.
                                    child: TextScaleCap(child: TableCard(table: tables[i], compact: compact)),
                                  ),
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

/// Web "Delete Area": removes every table in the area (and with them the zone chip). Safety:
/// refused while any table in the area is not Available (the server would archive a table with a
/// running order). Returns true once the area is gone. Used by the floor zone chips (long-press)
/// and by the Quick Area chips of the Create Table sheet.
Future<bool> deleteFloorArea(BuildContext context, WidgetRef ref, String area, {required bool bar}) async {
  final zone = floorZone(area);
  final inArea = ref
      .read(floorProvider)
      .tables
      .where((t) => t.isBar == bar && floorZone(t.area) == zone)
      .toList();
  if (inArea.any((t) => !t.free)) {
    showAppSnack(context, 'Free every table in "$zone" before deleting the area.', error: true);
    return false;
  }
  final ok = await confirmDialog(context,
      title: 'Delete Area',
      message:
          '$zone (${bar ? 'Bar' : 'Dining'})\n${inArea.isEmpty ? 'No tables in this area' : '${inArea.length} table${inArea.length == 1 ? '' : 's'} in this area'}\n\n${inArea.isEmpty ? 'This will only remove the area chip from Quick Area.' : 'Deleting this area will also delete all ${inArea.length} table${inArea.length == 1 ? '' : 's'} inside it.'}\nThis action cannot be undone.',
      confirmLabel: 'Delete Area',
      danger: true);
  if (!ok) return false;
  try {
    final repo = ref.read(restaurantRepoProvider);
    for (final t in inArea) {
      await repo.deleteTable(t.id);
    }
    await ref.read(floorProvider.notifier).load();
    if (context.mounted) showAppSnack(context, '$zone removed with ${inArea.length} table${inArea.length == 1 ? '' : 's'}');
    return true;
  } catch (e) {
    if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    return false;
  }
}

// ── Table identity helpers (ported from web RestaurantTablesPOSModule.jsx) ───────────────────────

/// Web-style countdown for a reservation time ("07:30 PM" or "19:30").
/// Returns e.g. "in 25m", "in 1h 5m", "12m ago", or '' when unparseable.
String _reservationCountdown(String v) {
  final m = RegExp(r'(\d{1,2}):(\d{2})\s*(AM|PM)?', caseSensitive: false)
      .firstMatch(v.trim());
  if (m == null) return '';
  var h = int.parse(m.group(1)!);
  final min = int.parse(m.group(2)!);
  final p = m.group(3)?.toUpperCase();
  if (p == 'PM' && h != 12) h += 12;
  if (p == 'AM' && h == 12) h = 0;
  final now = DateTime.now();
  var dt = DateTime(now.year, now.month, now.day, h, min);
  var diff = dt.difference(now).inMinutes;
  // A time earlier today is usually tomorrow's slot showing as past — keep web simple: show ago.
  if (diff >= 0 && diff < 60) return 'in ${diff}m';
  if (diff >= 60) return 'in ${diff ~/ 60}h ${diff % 60}m';
  if (diff >= -180) return '${-diff}m ago';
  return '';
}

/// Web `deriveAreaPrefix`: single word → first 2 letters ("Indoor" → "IN"); several words →
/// initials, max 3 ("VIP Garden" → "VG"); blank → B (bar) / T (dining).
String _areaPrefix(String area, bool isBar) {
  final words = area.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  if (words.isEmpty) return isBar ? 'B' : 'T';
  if (words.length == 1) {
    final w = words.first.toUpperCase();
    return w.length >= 2 ? w.substring(0, 2) : w;
  }
  final initials = words.map((w) => w[0]).join().toUpperCase();
  return initials.length > 3 ? initials.substring(0, 3) : initials;
}

({String prefix, int number})? _tableIdentity(String value) {
  final m = RegExp(r'^(.*?)(\d+)$').firstMatch(value.trim().toUpperCase());
  if (m == null) return null;
  return (prefix: m.group(1)!.trim(), number: int.parse(m.group(2)!));
}

/// Web `getNextTableIdentity`: numbering is scoped per area AND per Dining/Bar section; an area keeps
/// the prefix of its highest-numbered table, a brand-new area derives one from its name.
({String code, String name}) nextTableIdentity(List<RestaurantTable> tables, String area, bool isBar) {
  final key = area.trim().toUpperCase();
  var max = 0;
  var prefix = '';
  for (final t in tables) {
    if (t.isBar != isBar || t.area.trim().toUpperCase() != key) continue;
    final id = _tableIdentity(t.code) ?? _tableIdentity(t.name);
    if (id != null && id.number > max) {
      max = id.number;
      prefix = id.prefix;
    }
  }
  if (prefix.isEmpty) prefix = _areaPrefix(area, isBar);
  return (code: '$prefix${max + 1}', name: '$prefix ${max + 1}');
}

/// Web `createTableConflict` / `editTableConflict`: code and display name must be unique
/// (case-insensitive); [selfId] excludes the table being edited.
String? tableConflict(List<RestaurantTable> tables, String code, String name, {String? selfId}) {
  final c = code.trim().toUpperCase();
  final n = name.trim().toUpperCase();
  for (final t in tables) {
    if (t.id == selfId) continue;
    if (c.isNotEmpty && t.code.trim().toUpperCase() == c) return 'Table code $c already exists';
  }
  for (final t in tables) {
    if (t.id == selfId) continue;
    if (n.isNotEmpty && t.name.trim().toUpperCase() == n) return 'Display name ${name.trim()} already exists';
  }
  return null;
}

/// Only Super Admin / Admin / Manager may create, edit or delete tables (web `canCreateTables`;
/// the server enforces the same on POST/PUT/DELETE /tables).
bool canManageTables(AppUser? u) {
  if (u == null || u.tableOnly) return false;
  final r = normalizeRole(u.role);
  return r.contains('manager') || r.contains('super admin') || r == 'admin';
}

/// Create Table / Edit Table (web CreateTableDialog / EditTableDialog).
/// Create: section (Dining Room / Bar Counter) + area + code/name auto-suggested per area.
/// Edit: code, display name, seats, notes only — a table's area and section cannot be changed
/// after creation (same as the web), so they are shown read-only.
void showTableEditor(BuildContext context, WidgetRef ref, RestaurantTable? t, {bool bar = false}) {
  final editing = t != null;
  final code = TextEditingController(text: t?.code ?? '');
  final name = TextEditingController(text: t?.name ?? '');
  final area = TextEditingController(text: t?.area ?? '');
  final seats = TextEditingController(text: t != null ? '${t.seats}' : '2');
  final notes = TextEditingController(text: t?.notes ?? '');
  var isBar = t?.isBar ?? bar;
  var lastCode = '';
  var lastName = '';
  var busy = false;
  String? touchedError;
  final hadWaiters = {for (final w in t?.assignedWaiters ?? const <TableWaiter>[]) w.id};
  var waiterIds = {...hadWaiters};

  Widget lbl(String s) => FieldLabel(s);

  showAppSheet(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) {
        // Read live: deleting a Quick Area from this sheet changes the table list under it.
        final all = ref.read(floorProvider).tables;
        // Auto-fill code/name from the area while the user has not typed their own value.
        void suggest() {
          if (editing || area.text.trim().isEmpty) return;
          final s = nextTableIdentity(all, area.text, isBar);
          if (code.text.trim().isEmpty || code.text == lastCode) code.text = s.code;
          if (name.text.trim().isEmpty || name.text == lastName) name.text = s.name;
          lastCode = s.code;
          lastName = s.name;
        }

        final quickAreas = <String>{
          for (final x in all)
            if (x.isBar == isBar && x.area.isNotEmpty) x.area
        }.toList()
          ..sort();
        final conflict = tableConflict(all, code.text, name.text, selfId: t?.id);
        final valid = code.text.trim().isNotEmpty &&
            name.text.trim().isNotEmpty &&
            (editing || area.text.trim().isNotEmpty) &&
            conflict == null;

        return Padding(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(editing ? L.editTable : 'Create Table', style: AppText.h2),
                Text(
                    editing
                        ? 'Update ${t.name}. Area and section cannot be changed.'
                        : 'Create restaurant and BAR tables with separate numbering.',
                    style: AppText.caption),
                const SizedBox(height: 12),
                if (editing)
                  // Section is fixed once the table exists — show it, don't offer a dead switch.
                  Align(
                      alignment: Alignment.centerLeft,
                      child: Chip(
                          avatar: Icon(isBar ? Icons.local_bar_rounded : Icons.restaurant_rounded, size: 16),
                          label: Text(isBar ? L.barCounter : L.diningRoom)))
                else
                  SegmentedButton<bool>(
                    showSelectedIcon: false,
                    segments: const [
                      ButtonSegment(value: false, label: Text(L.diningRoom)),
                      ButtonSegment(value: true, label: Text(L.barCounter)),
                    ],
                    selected: {isBar},
                    onSelectionChanged: (s) => setS(() {
                      isBar = s.first;
                      suggest();
                    }),
                  ),
                lbl('Area *'),
                TextField(
                  controller: area,
                  enabled: !editing,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(
                      hintText: tr(isBar ? 'Indoor, Outdoor, Lounge…' : 'Indoor, Garden, Lounge…')),
                  onChanged: (_) => setS(suggest),
                ),
                if (!editing && quickAreas.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text('Quick Area', style: AppText.label),
                  const SizedBox(height: 4),
                  // Same as the web: tap to fill the area, × deletes the whole area (and its tables).
                  Wrap(spacing: 8, runSpacing: 4, children: [
                    for (final a in quickAreas)
                      InputChip(
                        label: Text(a),
                        selected: area.text.trim().toLowerCase() == a.toLowerCase(),
                        showCheckmark: false,
                        deleteIcon: const Icon(Icons.cancel_rounded, size: 18),
                        deleteButtonTooltipMessage: 'Delete area',
                        onPressed: () => setS(() {
                          area.text = a;
                          suggest();
                        }),
                        onDeleted: () async {
                          if (await deleteFloorArea(ctx, ref, a, bar: isBar)) {
                            if (area.text.trim().toLowerCase() == a.toLowerCase()) area.clear();
                            if (ctx.mounted) setS(() {});
                          }
                        },
                      ),
                  ]),
                ],
                lbl('Table Code *'),
                TextField(
                  controller: code,
                  textCapitalization: TextCapitalization.characters,
                  decoration: InputDecoration(
                      hintText: tr('T1'),
                      helperText: tr(editing ? null : 'Auto-filled from area, but you can change it')),
                  onChanged: (_) => setS(() {}),
                ),
                lbl('Display Name *'),
                TextField(
                  controller: name,
                  decoration: InputDecoration(hintText: tr('T 1')),
                  onChanged: (_) => setS(() {}),
                ),
                lbl('Seats'),
                TextField(
                    controller: seats,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                        hintText: tr('e.g. 4'), helperText: tr('Optional — defaults to 1'))),
                lbl('Waiters (optional)'),
                Consumer(builder: (_, sheetRef, _) {
                  final waiters = sheetRef.watch(tableWaitersProvider);
                  return waiters.when(
                    loading: () => const Text('Loading waiters…', style: AppText.caption),
                    error: (e, _) => Text(errorMessage(e), style: AppText.caption),
                    data: (d) => AssignChips(
                      options: [for (final w in d.waiters) (id: w.id, label: w.name)],
                      selected: waiterIds,
                      onChanged: (v) => setS(() => waiterIds = v),
                      empty: 'No staff member has the Waiter role yet.',
                    ),
                  );
                }),
                const Text('They get the alerts of this table. With none chosen, every waiter is alerted.',
                    style: AppText.caption),
                lbl('Notes'),
                TextField(controller: notes, decoration: InputDecoration(hintText: tr('Optional notes'))),
                if (conflict != null || touchedError != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(conflict ?? touchedError!,
                        style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
                  ),
                const SizedBox(height: 16),
                GradientButton(
                  height: 52,
                  fontSize: 15,
                  label: busy ? 'Saving…' : (editing ? 'Save Changes' : 'Create Table'),
                  onPressed: !valid || busy
                      ? null
                      : () async {
                          setS(() {
                            busy = true;
                            touchedError = null;
                          });
                          final repo = ref.read(restaurantRepoProvider);
                          final label = name.text.trim();
                          try {
                            if (editing) {
                              // Web payload: code, name, seats (blank keeps the current value), notes.
                              final u = await repo.updateTable(t.id, {
                                'code': code.text.trim().toUpperCase(),
                                'name': label,
                                'seats': int.tryParse(seats.text.trim()) ?? (t.seats > 0 ? t.seats : 1),
                                'notes': notes.text.trim(),
                                // Sent only when changed here, so an edit never undoes someone else's choice.
                                if (waiterIds.length != hadWaiters.length || !waiterIds.containsAll(hadWaiters))
                                  'assignedWaiters': waiterIds.toList(),
                              });
                              ref.read(floorProvider.notifier).patchTable(u);
                            } else {
                              await repo.createTable({
                                'code': code.text.trim().toUpperCase(),
                                'name': label,
                                'area': area.text.trim(),
                                'isBar': isBar,
                                'seats': (int.tryParse(seats.text.trim()) ?? 0) > 0
                                    ? int.parse(seats.text.trim())
                                    : 1,
                                'notes': notes.text.trim(),
                                if (waiterIds.isNotEmpty) 'assignedWaiters': waiterIds.toList(),
                              });
                            }
                            await ref.read(floorProvider.notifier).load();
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (context.mounted) {
                              showAppSnack(context, '$label ${editing ? 'updated' : 'created'} successfully');
                            }
                          } catch (e) {
                            if (ctx.mounted) {
                              setS(() {
                                busy = false;
                                touchedError = errorMessage(e);
                              });
                            }
                          }
                        },
                ),
              ],
            ),
          ),
        );
      },
    ),
  );
}

/// Web DeleteTableDialog: names the table, warns the Quick Area may disappear, confirm = "Delete Table".
Future<void> confirmDeleteTable(BuildContext context, WidgetRef ref, RestaurantTable table) async {
  final others = ref
      .read(floorProvider)
      .tables
      .where((x) => x.id != table.id && x.isBar == table.isBar && x.area == table.area);
  // Deleting is offered on every status (web parity). An occupied table deletes without settling its
  // bill, so say so loudly before the user confirms.
  final running = table.occupied
      ? '⚠ This table has a running bill${table.runningBill > 0 ? ' of ${inr0(table.runningBill)}' : ''}. '
          'Deleting it will NOT settle or cancel that order.\n\n'
      : '';
  final reserved = table.reservations.isNotEmpty
      ? '⚠ ${table.reservations.length} upcoming reservation${table.reservations.length == 1 ? '' : 's'} on this table will be lost.\n\n'
      : '';
  final ok = await confirmDialog(context,
      title: L.deleteTable,
      message: '${table.name.isEmpty ? table.code : table.name} · ${table.area} · ${table.seats} seats\n\n'
          '$running$reserved'
          '${others.isEmpty ? 'This is the last table in ${table.area.toLowerCase()}, so that area will also disappear from Quick Area.\n\n' : ''}'
          'This action removes the table from the floor. Delete only if you are sure.',
      confirmLabel: L.deleteTable,
      danger: true);
  if (!ok) return;
  try {
    await ref.read(restaurantRepoProvider).deleteTable(table.id);
    await ref.read(floorProvider.notifier).load();
    if (context.mounted) showAppSnack(context, '${table.name} deleted successfully');
  } catch (e) {
    if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
  }
}

/// Fixed card height for the floor grid — one rhythm for every status.
const double kTableCardHeight = 240;

/// Floor-only logins have no ⋮ menu, so their card is shorter.
const double kTableOnlyCardHeight = 224;

/// One table on the floor — mobile-grade card.
///
/// A white card with a faint wash of its status colour fading down from the top, 22 radius.
/// Name + area + ⋯ on top, the status pill under it, the one figure that matters in the middle
/// (running bill / reservation / "ready to seat") and ONE gradient action at the bottom. A printed
/// bill flips the primary to a green Collect button.
class TableCard extends ConsumerWidget {
  final RestaurantTable table;

  /// Two-per-row layout for a regular phone (see [kTwoUpTableCards]).
  final bool compact;
  const TableCard({super.key, required this.table, this.compact = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final floor = ref.watch(floorProvider);
    final user = ref.watch(currentUserProvider);
    final canManage = user == null ? true : user.canAny([Permits.table, Permits.pos]);
    final isSuper = user?.superAdmin ?? false;
    final canEditTables = canManageTables(user);
    final tableOnly = user?.tableOnly ?? false;

    final orders = floor.ordersFor(table.id).where((o) => o.items.isNotEmpty).toList();
    final ordersTotal = orders.fold<double>(0, (s, o) => s + o.effectiveSubtotal);
    final bill = table.runningBill > 0 ? table.runningBill : ordersTotal;
    final isCleaning = table.status == 'Cleaning';
    final isReserved = table.status == 'Reserved';
    final isOccupied = table.occupied;

    void addKot() {
      HapticFeedback.mediumImpact();
      // From the Event pill a NEW order is an event order (web openTable isEvent).
      final event = ref.read(floorEventViewProvider) && !isOccupied;
      context.push('/floor/table/${table.id}${event ? '?event=1' : ''}');
    }

    void openOps() {
      HapticFeedback.selectionClick();
      // A split in progress resumes directly (web handleTableSelect) — "Make Bill" from the menu
      // would settle the table again and orphan the already-numbered split bills, and an Add KOT
      // would change the order key so the split could no longer resume. Web does this for EVERY
      // role (no permission check), so a non-billing user cannot reach those actions either.
      if (table.hasSplitSession) {
        if (tableOnly) {
          showAppSnack(context, 'A split bill is in progress on this table — please ask the cashier.');
          return;
        }
        showSplitBillSheet(context, ref,
            table: table, orders: orders.cast(), onDone: () => ref.read(floorProvider.notifier).load());
        return;
      }
      showTableOpsMenu(context, ref,
          table: table, orders: orders, onChanged: () => ref.read(floorProvider.notifier).load());
    }

    final name = table.name.isEmpty ? table.code : table.name;
    final area = [
      table.area.isEmpty ? (table.isBar ? 'Bar' : 'Dining') : table.area,
      '${table.seats} seats',
      if (table.waiterLabel.isNotEmpty) table.waiterLabel,
    ].join(' · ');

    // Light status tint for the card background (shared-image spec) — the app theme is untouched.
    final billed = table.isBillPrinted;
    final Color cardBg;
    final Color cardLine;
    if (billed) {
      cardBg = const Color(0xFFF2F5FF);
      cardLine = const Color(0xFFC9D5F8);
    } else if (isOccupied) {
      cardBg = const Color(0xFFFFF6F2);
      cardLine = const Color(0xFFF3CFC0);
    } else if (isReserved) {
      cardBg = const Color(0xFFFAF5FF);
      cardLine = const Color(0xFFDDD6FE);
    } else if (isCleaning) {
      cardBg = const Color(0xFFF6F9FB);
      cardLine = AppColors.lineSoft;
    } else {
      cardBg = const Color(0xFFF2FBF4);
      cardLine = const Color(0xFFD9EBDD);
    }

    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(22),
        onTap: isOccupied ? openOps : (isCleaning ? null : addKot),
        child: Ink(
          // ONE inset for every line of content — name, area, pill, middle and actions share
          // the same left edge.
          padding: EdgeInsets.fromLTRB(13, tableOnly ? 8 : 10, 6, tableOnly ? 9 : 11),
          decoration: BoxDecoration(
            // Faint status wash (shared-image spec) — the status still lives in the pill too.
            color: cardBg,
            border: Border.all(color: cardLine),
            borderRadius: BorderRadius.circular(20),
            boxShadow: [
              BoxShadow(color: AppColors.shadow.withValues(alpha: 0.05), blurRadius: 12, offset: const Offset(0, 4)),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Shared-image layout: name + ⋯ on top, area under it, status pill below that.
              SizedBox(
                height: tableOnly ? 24 : 30,
                child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(right: 7),
                      child: Text(name,
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, letterSpacing: -0.3, height: 1.2),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis),
                    ),
                  ),
                  if (!tableOnly)
                    _moreMenu(context, ref,
                        canManage: canManage,
                        canEditTables: canEditTables,
                        isSuper: isSuper,
                        isReserved: isReserved,
                        isCleaning: isCleaning),
                ]),
              ),
              Padding(
                padding: const EdgeInsets.only(right: 7),
                child: Text(area, style: AppText.caption.copyWith(fontSize: 11.5), maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
              SizedBox(height: tableOnly ? 4 : 5),
              // Optically aligned with the name above: nudge the paint box left by its
              // own side padding so both labels share one edge. Paint-only, layout untouched.
              Transform.translate(
                offset: const Offset(-10, 0),
                child: Align(alignment: Alignment.centerLeft, child: _statusPill()),
              ),
              SizedBox(height: tableOnly ? 4 : 6),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(right: 7),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: _middle(context, orders, bill, isOccupied, isReserved, isCleaning),
                  ),
                ),
              ),
              SizedBox(height: tableOnly ? 6 : 8),
              Padding(
                padding: const EdgeInsets.only(right: 7),
                child: _actions(context, ref,
                    orders: orders,
                    isOccupied: isOccupied,
                    isReserved: isReserved,
                    isCleaning: isCleaning,
                    canManage: canManage,
                    tableOnly: tableOnly,
                    addKot: addKot,
                    openOps: openOps),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Rounded status pill with a dot, left-aligned under the area line (shared-image layout).
  Widget _statusPill() {
    final r = tableStatusStyle(table.status,
        billPrinted: table.billPrinted,
        hasSplitSession: table.hasSplitSession,
        isSplitPrinted: table.isSplitPrinted);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: r.style.bg, borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: r.style.fg, shape: BoxShape.circle)),
        const SizedBox(width: 6),
        Text(r.label,
            maxLines: 1,
            style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: r.style.fg)),
      ]),
    );
  }

  /// Middle block — the one figure that matters, plus a quiet meta line.
  Widget _middle(BuildContext context, List orders, double bill, bool isOccupied, bool isReserved, bool isCleaning) {
    if (isOccupied) {
      final kots = orders.length;
      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => showTableLiveSummary(context, table, orders.cast()),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
          Text(inr0(bill),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 22,
                  height: 1.05,
                  letterSpacing: -0.5,
                  fontFeatures: [FontFeature.tabularFigures()])),
          const SizedBox(height: 5),
          // Shared-image stack: "1 KOT 2 guests" on its own line, elapsed below it.
          Text('$kots KOT${kots == 1 ? '' : 's'}  ${table.guestsCurrent} guests',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.slate,
                  fontFeatures: [FontFeature.tabularFigures()])),
          const SizedBox(height: 2),
          Text(table.startedAt == null ? '--' : elapsedSince(table.startedAt),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.slate,
                  fontFeatures: [FontFeature.tabularFigures()])),
          if (table.mergedTableNames.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Text('+ ${table.mergedTableNames.join(', ')}',
                  style: AppText.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
        ]),
      );
    }
    if (isReserved && table.reservations.isNotEmpty) {
      final r = table.reservations.first;
      final cd = _reservationCountdown(r.time);
      return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
        if (r.time.isNotEmpty)
          Row(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.schedule_rounded, size: 15, color: AppColors.warningDark),
            const SizedBox(width: 4),
            Flexible(
              child: Text(r.time,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w800, color: AppColors.warningDark),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
            ),
          ]),
        const SizedBox(height: 2),
        Text(r.name, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700), maxLines: 1, overflow: TextOverflow.ellipsis),
        Text([if (cd.isNotEmpty) cd, r.guests > 0 ? '${r.guests} pax' : 'Guest'].join(' · '),
            style: AppText.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
        if (r.advance > 0)
          Text('Advance ${inr0(r.advance)}', style: AppText.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
      ]);
    }
    return Row(children: [
      Container(
        width: 34,
        height: 34,
        decoration: BoxDecoration(
            color: isCleaning ? AppColors.canvasDeep : AppColors.successSoft,
            borderRadius: BorderRadius.circular(11)),
        child: Icon(isCleaning ? Icons.cleaning_services_outlined : Icons.event_seat_rounded,
            size: 18, color: isCleaning ? AppColors.slate : AppColors.successDark),
      ),
      const SizedBox(width: 9),
      Expanded(
        child: Text(isCleaning ? 'Needs cleaning' : 'Ready to seat',
            style: AppText.bodySm.copyWith(color: AppColors.slate, fontWeight: FontWeight.w700, height: 1.25),
            maxLines: 2,
            overflow: TextOverflow.ellipsis),
      ),
    ]);
  }


  /// Shared-image button colours (floor card only — the app theme is untouched).
  static const _kBeige = Color(0xFFFFF4E5);
  static const _kBeigeFg = Color(0xFF9A5B13);
  static const _kBeigeLine = Color(0xFFF5D9B8);
  static const _kOrange = Color(0xFFE4572E);
  static const _kTeal = Color(0xFF5FBF9F);
  static const _kCardBlack = Color(0xFF101828);
  static const _kPurpleTint = Color(0xFFEDE9FE);
  static const _kPurple = Color(0xFF7C3AED);

  /// Beige / black primary button that fills the row (shared-image spec).
  Widget _imgPrimary(
      {required String label, required VoidCallback? onTap, required Color bg, required Color fg, Color? border}) {
    return Expanded(
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Ink(
            height: 40,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(10),
              border: border == null ? null : Border.all(color: border),
            ),
            child: Center(
              child: Text(label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: fg)),
            ),
          ),
        ),
      ),
    );
  }

  /// Quiet 40px square icon button beside the primary (shared-image spec).
  Widget _imgSquare(
      {required IconData icon,
      required VoidCallback? onTap,
      required Color bg,
      required Color fg,
      String? tooltip}) {
    final btn = Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Ink(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(10)),
          child: Icon(icon, size: 20, color: fg),
        ),
      ),
    );
    return tooltip == null ? btn : Tooltip(message: tr(tooltip), child: btn);
  }

  /// Bottom action — shared-image spec: beige "Table Ops" + orange + / teal pay,
  /// black "Add KOT" + purple seat icon. Cleaning keeps its existing button.
  Widget _actions(BuildContext context, WidgetRef ref,
      {required List orders,
      required bool isOccupied,
      required bool isReserved,
      required bool isCleaning,
      required bool canManage,
      required bool tableOnly,
      required VoidCallback addKot,
      required VoidCallback openOps}) {
    if (isCleaning) {
      return CardActions(
        primaryLabel: L.markAsCleaned,
        primaryIcon: Icons.auto_awesome_rounded,
        primaryTone: ActionTone.info,
        onPrimary: () => _markAvailable(context, ref),
      );
    }
    if (isOccupied) {
      // Bill printed → beige Table Ops + teal pay square. Otherwise beige Table
      // Ops + orange + square.
      final u = ref.read(currentUserProvider);
      // Quick pay = checkout → needs 'restaurant-billing-settlement' (web canBillSettle).
      if (table.isBillPrinted && (u == null || u.can(Permits.billingSettlement))) {
        void settle() {
          if (table.hasSplitSession) {
            openOps(); // resumes the split
            return;
          }
          showPaymentSheet(context, ref,
              table: table, orders: orders.cast(), onDone: () => ref.read(floorProvider.notifier).load());
        }

        return Row(children: [
          _imgPrimary(label: L.settleBill, onTap: settle, bg: _kTeal, fg: Colors.white),
          const SizedBox(width: 8),
          _imgSquare(icon: Icons.more_horiz_rounded, bg: _kBeige, fg: _kBeigeFg, tooltip: tr('Table Ops'), onTap: openOps),
        ]);
      }
      return Row(children: [
        _imgPrimary(label: 'Table Ops', onTap: openOps, bg: _kBeige, fg: _kBeigeFg, border: _kBeigeLine),
        const SizedBox(width: 8),
        _imgSquare(icon: Icons.add_rounded, bg: _kOrange, fg: Colors.white, tooltip: tr('Add KOT'), onTap: addKot),
      ]);
    }
    return Row(children: [
      _imgPrimary(label: L.addKot, onTap: addKot, bg: _kCardBlack, fg: Colors.white),
      if (!tableOnly) ...[
        const SizedBox(width: 8),
        _imgSquare(
            icon: Icons.event_seat_rounded,
            bg: _kPurpleTint,
            fg: _kPurple,
            tooltip: tr(isReserved ? 'Add reservation' : 'Reserve table'),
            onTap: canManage
                ? () => showReserveTable(context, ref, table, onChanged: () => ref.read(floorProvider.notifier).load())
                : null),
      ],
    ]);
  }

  /// The ⋮ menu (reserve / mark available / edit / delete / undo bill printed).
  Widget _moreMenu(BuildContext context, WidgetRef ref,
      {required bool canManage,
      required bool canEditTables,
      required bool isSuper,
      required bool isReserved,
      required bool isCleaning}) {
    return SizedBox(
      width: 34,
      height: 34,
      child: PopupMenuButton<String>(
        tooltip: tr('More'),
        padding: EdgeInsets.zero,
        style: IconButton.styleFrom(
            minimumSize: const Size(34, 34), tapTargetSize: MaterialTapTargetSize.shrinkWrap, padding: EdgeInsets.zero),
        icon: const Icon(Icons.more_horiz_rounded, color: AppColors.muted, size: 21),
        onSelected: (v) => _menu(context, ref, v),
        itemBuilder: (_) => [
          if (canManage)
            PopupMenuItem(
                value: 'reserve',
                child: Text(isReserved || table.reservations.isNotEmpty ? 'Reservation' : L.reserveTable)),
          if (isCleaning) const PopupMenuItem(value: 'available', child: Text(L.markAvailable)),
          if (canEditTables) const PopupMenuItem(value: 'edit', child: Text(L.editTable)),
          if (canEditTables)
            const PopupMenuItem(value: 'delete', child: Text(L.deleteTable, style: TextStyle(color: AppColors.error))),
          if (isSuper && table.billPrinted) const PopupMenuItem(value: 'undo', child: Text(L.undoBillPrinted)),
        ],
      ),
    );
  }

  Future<void> _markAvailable(BuildContext context, WidgetRef ref) async {
    try {
      final t = await TableActions(ref.read(restaurantRepoProvider)).markAvailable(table.id);
      ref.read(floorProvider.notifier).patchTable(t);
      await ref.read(floorProvider.notifier).load();
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _menu(BuildContext context, WidgetRef ref, String v) async {
    switch (v) {
      case 'reserve':
        showReserveTable(context, ref, table, onChanged: () => ref.read(floorProvider.notifier).load());
      case 'available':
        await _markAvailable(context, ref);
      case 'edit':
        showTableEditor(context, ref, table);
      case 'delete':
        await confirmDeleteTable(context, ref, table);
      case 'undo':
        try {
          final t = await ref.read(restaurantRepoProvider).clearBillPrinted(table.id);
          ref.read(floorProvider.notifier).patchTable(t);
        } catch (e) {
          if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
        }
    }
  }
}
