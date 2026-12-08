import '../../../shared/widgets/adaptive_layout.dart';
import 'package:fl_chart/fl_chart.dart';
import '../../../core/i18n/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../kitchen/kitchen_state.dart';
import '../../notifications/presentation/notification_sheet.dart';
import 'peak_heatmap.dart';
import '../dashboard_logic.dart';
import '../../reports/data/cancel_kot.dart';
import '../../menu/menu_state.dart';
import '../../../core/naming.dart';
import '../../tables/data/table_models.dart';
import '../../tables/floor_state.dart';
import '../../takeaway/presentation/takeaway_bills_screen.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/app_sheet.dart';

enum _DashRange { today, yesterday, week, month, days3, days15, months3, months6, year1, custom }

/// Web dashboard rolling ranges: "Last N days" = today and the N-1 days before it.
const _rollingDays = {
  _DashRange.days3: 3,
  _DashRange.week: 7,
  _DashRange.days15: 15,
  _DashRange.month: 30,
  _DashRange.months3: 90,
  _DashRange.months6: 180,
  _DashRange.year1: 365,
};

const _rangeLabels = {
  _DashRange.days3: 'Last 3 days',
  _DashRange.week: 'Last 7 days',
  _DashRange.days15: 'Last 15 days',
  _DashRange.month: 'Last 30 days',
  _DashRange.months3: 'Last 3 months',
  _DashRange.months6: 'Last 6 months',
  _DashRange.year1: 'Last 1 year',
};

/// Reporting window for the whole dashboard (KPIs, hero, trend, top dishes).
class _DashFilter {
  final _DashRange kind;
  final DateTimeRange? custom;
  const _DashFilter(this.kind, [this.custom]);

  bool get isToday => kind == _DashRange.today;

  DateTimeRange get range {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    switch (kind) {
      case _DashRange.today:
        return DateTimeRange(start: today, end: today);
      case _DashRange.yesterday:
        final y = today.subtract(const Duration(days: 1));
        return DateTimeRange(start: y, end: y);
      case _DashRange.custom:
        return custom ?? DateTimeRange(start: today, end: today);
      default:
        final days = _rollingDays[kind] ?? 1;
        return DateTimeRange(start: DateTime(today.year, today.month, today.day - (days - 1)), end: today);
    }
  }

  String get label {
    switch (kind) {
      case _DashRange.today:
        return 'Today';
      case _DashRange.yesterday:
        return 'Yesterday';
      case _DashRange.custom:
        final r = range;
        return r.start == r.end
            ? dayStr(r.start)
            : '${dayStr(r.start)} → ${dayStr(r.end)}';
      default:
        return _rangeLabels[kind]!;
    }
  }
}

final _dashFilterProvider =
    StateProvider<_DashFilter>((_) => const _DashFilter(_DashRange.today));

final _dashProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  final repo = ref.watch(restaurantRepoProvider);
  final r = ref.watch(_dashFilterProvider).range;
  final from = dayStr(r.start);
  final to = dayStr(r.end);
  // A one-day window has no trend, so the chart shows the 7 days ending on that day.
  final trendFrom =
      r.start == r.end ? dayStr(r.end.subtract(const Duration(days: 6))) : from;
  Future<List<Map<String, dynamic>>> soft(Future<List<Map<String, dynamic>>> f) =>
      f.catchError((Object e) {
        // Optional panels: an absent module (403/404) simply hides the panel; real errors on the
        // core figures below still surface through the dashboard's own error state.
        return <Map<String, dynamic>>[];
      });
  final results = await Future.wait([
    repo.dashboardSummary(dateFrom: from, dateTo: to),
    repo.dailySales(dateFrom: trendFrom, dateTo: to),
    repo.billingRegisterRows({'dateFrom': from, 'dateTo': to}),
    soft(repo.voidBills(f: from, t: to)),
    soft(repo.kotRegister({'dateFrom': from, 'dateTo': to})),
    soft(repo.kotRegister({'dateFrom': from, 'dateTo': to, 'status': 'cancelled'})),
    soft(repo.ncReport(f: from, t: to)),
    soft(repo.storeStock()),
    // Web Box 4D "Staff & System Health" — every staff member's name (web activeStaff).
    soft(repo.staff().then((l) => [for (final st in l) {'name': st.name}])),
  ]);
  final summary = normalizeDashboardSummary(
      results[0] as Map<String, dynamic>, results[2] as List<Map<String, dynamic>>);
  summary['byOrderType'] = (results[0] as Map<String, dynamic>)['byOrderType'];
  summary['voidBills'] = results[3];
  summary['cancelKots'] =
      cancelKotEntries(results[4] as List<Map<String, dynamic>>, results[5] as List<Map<String, dynamic>>);
  summary['ncRows'] = results[6];
  summary['lowStock'] = _lowStock(results[7] as List<Map<String, dynamic>>);
  summary['staffNames'] = [
    for (final m in results[8] as List<Map<String, dynamic>>)
      (m['name'] ?? '').toString().trim().isEmpty ? 'Staff Member' : m['name'].toString().trim()
  ];
  return {'summary': summary, 'daily': results[1]};
});

/// Low Stock Alerts — web Dashboard.jsx: current <= reorder level (default 10).
List<Map<String, dynamic>> _lowStock(List<Map<String, dynamic>> stock) {
  final out = <Map<String, dynamic>>[];
  for (final i in stock) {
    final cur = toDouble(i['currentStock'] ?? i['quantity']);
    final min = toDouble(i['minStock'] ?? i['reorderLevel'] ?? i['minimumStock'], 10);
    if (cur <= min) {
      out.add({
        'name': (i['itemName'] ?? i['name'] ?? i['item'] ?? 'Raw Material').toString(),
        'stock': cur,
        'min': min,
        'unit': (i['unit'] ?? i['baseUnit'] ?? 'kg').toString(),
        'critical': cur <= 0,
      });
    }
  }
  return out;
}

/// The server's dashboard-summary is { total:{count,amount}, byCategory, collections, … } — it has
/// no pending/covers/top-dish figures. The web Dashboard derives those from the billing register
/// (settlementPending > 0, Σ pax, Σ orderItems); this mirrors it so every KPI is real data.
Map<String, dynamic> normalizeDashboardSummary(
    Map<String, dynamic> summary, List<Map<String, dynamic>> register) {
  final total = summary['total'] is Map
      ? Map<String, dynamic>.from(summary['total'] as Map)
      : <String, dynamic>{};
  var pendingAmount = 0.0;
  var pendingCount = 0;
  var covers = 0;
  final dishes = <String, Map<String, double>>{};
  for (final r in register) {
    final owed = toDouble(r['settlementPending']);
    if (owed > 0) {
      pendingAmount += owed;
      pendingCount++;
    }
    covers += toInt(r['pax']);
    final items = r['orderItems'];
    if (items is List) {
      for (final it in items.whereType<Map>()) {
        final name = (it['name'] ?? '').toString();
        if (name.isEmpty) continue;
        final d = dishes.putIfAbsent(name, () => {'quantity': 0, 'amount': 0});
        d['quantity'] = d['quantity']! + toDouble(it['quantity']);
        d['amount'] = d['amount']! + toDouble(it['lineTotal']);
      }
    }
  }
  final top = dishes.entries.toList()
    ..sort((a, b) => b.value['amount']!.compareTo(a.value['amount']!));
  final sold = <String>{};
  for (final r in register) {
    for (final it in (r['orderItems'] as List? ?? const []).whereType<Map>()) {
      final n = (it['name'] ?? '').toString();
      if (n.isNotEmpty) sold.add(n);
    }
  }
  return {
    'soldNames': sold.toList(),
    'netSale': toDouble(total['amount']),
    'settledBills': toInt(total['count']),
    'pendingAmount': pendingAmount,
    'pendingCount': pendingCount,
    'covers': covers,
    'topItems': [
      for (final e in top.take(5))
        {'name': e.key, 'quantity': e.value['quantity'], 'amount': e.value['amount']}
    ],
    'collections': summary['collections'],
    'byCategory': summary['byCategory'],
  };
}

/// Mobile-first operations dashboard: today's takings, live floor pulse,
/// trend and best sellers — dense enough for real service use.
class DashboardScreen extends ConsumerWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    // Web Dashboard.jsx: a take-away-only tenant (takeaway module, no restaurant module) gets the
    // Take Away Dashboard instead of the restaurant KPI dashboard. Checked before anything loads.
    final mods = user?.modules ?? const <String>[];
    if (mods.contains(Modules.takeaway) && !mods.contains(Modules.restaurant)) {
      return const TakeawayBillsScreen();
    }
    final dash = ref.watch(_dashProvider);
    final floor = ref.watch(floorProvider);
    final kitchen = ref.watch(kitchenProvider);

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Hello, ${user?.name.split(' ').first ?? 'Chef'}',
                style: AppText.title),
            Text('${todayLabel()} • ${user?.role ?? ''}',
                style: AppText.caption),
          ],
        ),
        actions: [
          if (NotificationBell.shownFor(ref)) const NotificationBell(),
          Padding(
            padding: const EdgeInsets.only(right: 12),
            // Tap the avatar → Profile (details + Sign out).
            child: Tooltip(
              message: tr('Profile'),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: () => context.push('/profile'),
                child: CircleAvatar(
                  backgroundColor: AppColors.primary,
                  child: Text(
                      (user?.name.isNotEmpty == true ? user!.name[0] : '?')
                          .toUpperCase(),
                      style: const TextStyle(
                          color: Colors.white, fontWeight: FontWeight.w800)),
                ),
              ),
            ),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(_dashProvider);
          await ref.read(floorProvider.notifier).load();
          await ref.read(kitchenProvider.notifier).load();
        },
        child: ListView(
          padding: EdgeInsets.fromLTRB(16, 4, 16, dockClearance(context)),
          children: [
            _rangeBar(context, ref, ref.watch(_dashFilterProvider)),
            const SizedBox(height: 12),
            dash.when(
              loading: () => const Column(children: [
                CardSkeleton(height: 170),
                SizedBox(height: 12),
                CardSkeleton(height: 110),
                SizedBox(height: 12),
                CardSkeleton(height: 200),
              ]),
              error: (e, _) => ErrorState(
                  message: errorMessage(e),
                  onRefresh: () => ref.invalidate(_dashProvider)),
              data: (d) => _body(context, ref, d, floor, kitchen, user),
            ),
          ],
        ),
      ),
    );
  }

  Widget _rangeBar(BuildContext context, WidgetRef ref, _DashFilter cur) {
    const presets = [
      (_DashRange.today, 'Today'),
      (_DashRange.yesterday, 'Yesterday'),
      (_DashRange.week, '7 days'),
      (_DashRange.month, '30 days'),
    ];
    // Anything without its own segment (the longer ranges and a hand-picked one).
    final custom = !presets.any((p) => p.$1 == cur.kind);

    Future<void> pickRange() async {
      final picked = await showDateRangePicker(
        context: context,
        firstDate: DateTime(2020),
        lastDate: DateTime.now(),
        initialDateRange: cur.range,
      );
      if (picked != null) {
        ref.read(_dashFilterProvider.notifier).state = _DashFilter(_DashRange.custom, picked);
      }
    }

    // Same black segmented control as the Floor / Orders / Kitchen toggles; a custom range has no
    // segment, so the thumb steps aside and the calendar button + range chip show it instead.
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Expanded(
          child: SegmentTabs<_DashRange>(
            margin: EdgeInsets.zero,
            selected: cur.kind,
            activeGradient: AppColors.inkGradient,
            activeGlow: AppColors.ink,
            onSelect: (v) => ref.read(_dashFilterProvider.notifier).state = _DashFilter(v),
            items: [for (final p in presets) SegmentTabItem(value: p.$1, label: p.$2)],
          ),
        ),
        const SizedBox(width: 10),
        // Same white card as the search / filter buttons; the edge + icon tint when a custom range is on.
        PopupMenuButton<_DashRange>(
            tooltip: tr('Custom date range'),
            position: PopupMenuPosition.under,
            onSelected: (v) {
              HapticFeedback.selectionClick();
              if (v == _DashRange.custom) {
                pickRange();
              } else {
                ref.read(_dashFilterProvider.notifier).state = _DashFilter(v);
              }
            },
            itemBuilder: (_) => [
              for (final k in const [
                _DashRange.days3,
                _DashRange.days15,
                _DashRange.months3,
                _DashRange.months6,
                _DashRange.year1,
              ])
                PopupMenuItem(value: k, child: Text(_rangeLabels[k]!)),
              const PopupMenuItem(value: _DashRange.custom, child: Text('Custom range…')),
            ],
            child: AnimatedContainer(
              duration: AppSpacing.fast,
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                border: Border.all(color: custom ? AppColors.primary.withValues(alpha: 0.5) : AppColors.lineSoft),
                boxShadow: [
                  BoxShadow(
                      color: (custom ? AppColors.primary : AppColors.shadow).withValues(alpha: custom ? 0.10 : 0.04),
                      blurRadius: 10,
                      offset: const Offset(0, 3)),
                ],
              ),
              child: Icon(Icons.date_range_rounded, size: 22, color: custom ? AppColors.primary : AppColors.ink),
            ),
          ),
      ]),
      if (custom)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: GestureDetector(
            onTap: () => ref.read(_dashFilterProvider.notifier).state = const _DashFilter(_DashRange.today),
            child: Container(
              height: 30,
              padding: const EdgeInsets.fromLTRB(11, 0, 7, 0),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(AppSpacing.radiusFull),
                border: Border.all(color: AppColors.line),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.date_range_rounded, size: 14, color: AppColors.primary),
                const SizedBox(width: 6),
                Text(cur.label,
                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.ink)),
                const SizedBox(width: 4),
                const Icon(Icons.close_rounded, size: 15, color: AppColors.muted),
              ]),
            ),
          ),
        ),
    ]);
  }

  Widget _body(BuildContext context, WidgetRef ref,
      Map<String, dynamic> d, FloorState floor, KitchenState kitchen, dynamic user) {
    final filter = ref.watch(_dashFilterProvider);
    final s = d['summary'] as Map<String, dynamic>;
    final netSale = toDouble(s['netSale'] ?? s['totalSales'] ?? s['netSales']);
    final pending = toDouble(s['pendingAmount'] ?? s['settlementPending']);
    final pendingCount = toInt(s['pendingCount'] ?? s['pendingBills']);
    final bills = toInt(s['settledBills'] ?? s['bills'] ?? s['transactions']);
    final covers = toInt(s['covers'] ?? s['totalCovers']);
    final aov = bills > 0 ? netSale / bills : 0.0;
    final occupied = floor.tables.where((t) => t.occupied).length;
    final totalTables =
        floor.tables.isEmpty ? toInt(s['totalTables']) : floor.tables.length;
    final occRate =
        totalTables > 0 ? occupied / totalTables : 0.0;
    final pendingOrders =
        floor.orders.where((o) => o.status == 'pending').length;

    // Permission AND tenant-module gate — same rule as the router/nav (core/auth/permissions.dart).
    bool open(String route) {
      final g = gateForPath(route);
      return user == null || g == null || (user.allows(g) as bool);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Web: while "Today" is on, running (unsettled) orders count towards the takings.
        Builder(builder: (_) {
          final live = filter.isToday
              ? liveRunningAmount(floor.orders, floor.tables, ref.watch(menuPriceByIdProvider))
              : 0.0;
          return _hero(netSale + live, bills, covers, aov, filter, live);
        }),
        const SizedBox(height: 14),
        _quickActions(context, open),
        const SizedBox(height: 16),
        SectionHeader(filter.isToday ? 'Today at a glance' : '${filter.label} at a glance'),
        const SizedBox(height: 10),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.2,
          children: [
            _kpi(
              icon: Icons.schedule_rounded,
              tint: AppColors.warningSoft,
              color: AppColors.warningDark,
              label: 'SETTLEMENT PENDING',
              value: inr0(pending),
              sub: '$pendingCount bills due',
              onTap: open('/reports')
                  ? () => context.push('/reports/billing')
                  : null,
            ),
            _kpi(
              icon: Icons.table_restaurant_rounded,
              tint: AppColors.infoSoft,
              color: AppColors.info,
              label: 'ACTIVE TABLES',
              value: '$occupied/$totalTables',
              sub: '${(occRate * 100).round()}% occupied',
              bar: occRate,
              onTap: () => context.go('/floor'),
            ),
            _kpi(
              icon: Icons.group_rounded,
              tint: const Color(0xFFFED7AA),
              color: AppColors.primaryDeep,
              label: 'TOTAL COVERS',
              value: '$covers',
              sub: 'guests served',
            ),
            _kpi(
              icon: Icons.local_fire_department_rounded,
              tint: AppColors.primarySoft,
              color: AppColors.primaryDeep,
              label: 'ACTIVE ORDERS',
              value: '${kitchen.cooking}',
              sub: '${kitchen.ready} ready • $bills bills',
              onTap: () => context.go('/kitchen'),
            ),
          ],
        ),
        const SizedBox(height: 14),
        _livePulse(context, occupied, totalTables, pendingOrders,
            kitchen.cooking, kitchen.ready),
        const SizedBox(height: 20),
        const SectionHeader('SALES PERFORMANCE TREND'),
        const SizedBox(height: 8),
        _trendCard(d['daily'] as Map<String, dynamic>),
        const SizedBox(height: 20),
        const SectionHeader('TOP SELLING'),
        const SizedBox(height: 8),
        _topDishes(s),
        // Web "PEAK HEATMAP (MONTHLY AVERAGE)": orders + kitchen tickets per weekday × hour.
        const SizedBox(height: 20),
        const SectionHeader('PEAK HEATMAP'),
        const SizedBox(height: 8),
        PeakHeatmap(
            matrix: buildHeatmap([
          for (final o in floor.orders) (o.createdAt.isNotEmpty ? o.createdAt : (o.startedAt ?? '')),
          for (final k in kitchen.tickets) k.sentAt,
        ])),
        // Sections below appear only when the server returned data for them (absent, not empty).
        ..._salesMix(context, s),
        ..._extras(context, ref, s, floor),
      ],
    );
  }

  /// Web Dashboard panels beyond the sales views: Unselling, Channels, Upcoming Reservations,
  /// Cancellations & Void Audit, Low Stock Alerts. Each appears only when it has something to say.
  List<Widget> _extras(BuildContext context, WidgetRef ref, Map<String, dynamic> s, FloorState floor) {
    final out = <Widget>[];

    // UNSELLING — menu dishes with no sale in the selected range.
    final sold = (s['soldNames'] as List? ?? const []).map((e) => e.toString()).toSet();
    final menu = ref.watch(menuProvider).items;
    final unselling = menu.where((m) => m.available && !sold.contains(m.name)).take(6).toList();
    if (menu.isNotEmpty && sold.isNotEmpty && unselling.isNotEmpty) {
      out.addAll([
        const SizedBox(height: 20),
        const SectionHeader('UNSELLING'),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              for (final m in unselling)
                Chip(label: Text(m.name, style: const TextStyle(fontSize: 12)), visualDensity: VisualDensity.compact),
            ]),
          ),
        ),
      ]);
    }

    // Channels — sales by order type.
    final byType = s['byOrderType'];
    if (byType is Map && byType.isNotEmpty) {
      final rows = <({String label, double amount})>[];
      byType.forEach((k, v) {
        if (v is Map && toDouble(v['amount']) > 0) {
          // Custom channels (and the old "event" bucket) have no fixed label.
          final key = k.toString();
          final label = orderTypeLabel(key);
          rows.add((
            label: label == key && key.isNotEmpty ? key[0].toUpperCase() + key.substring(1) : label,
            amount: toDouble(v['amount'])
          ));
        }
      });
      rows.sort((a, b) => b.amount.compareTo(a.amount));
      if (rows.isNotEmpty) {
        out.addAll([
          const SizedBox(height: 20),
          const SectionHeader('Channels'),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Wrap(spacing: 8, runSpacing: 8, children: [
                for (final r in rows)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(color: AppColors.infoSoft, borderRadius: BorderRadius.circular(12)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(inr0(r.amount), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                      Text(r.label, style: AppText.caption),
                    ]),
                  ),
              ]),
            ),
          ),
        ]);
      }
    }

    // UPCOMING RESERVATIONS
    final res = <({RestaurantTable table, TableReservation r})>[];
    for (final t in floor.tables) {
      for (final r in t.reservations) {
        res.add((table: t, r: r));
      }
    }
    res.sort((a, b) => a.r.time.compareTo(b.r.time));
    out.addAll([
      const SizedBox(height: 20),
      SectionHeader('UPCOMING RESERVATIONS', actionLabel: res.isEmpty ? null : 'VIEW ALL', onAction: () => context.go('/floor')),
      const SizedBox(height: 8),
      Card(
        child: res.isEmpty
            ? const Padding(
                padding: EdgeInsets.all(16),
                child: Text('No Upcoming Reservations — all reserved slots are currently clear.', style: AppText.bodySm))
            : Column(children: [
                for (final e in res.take(5))
                  ListTile(
                    dense: true,
                    leading: const Icon(Icons.event_seat_rounded, color: Color(0xFF7E22CE)),
                    title: Text(e.r.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(
                        [
                          e.table.name,
                          e.r.time,
                          if (e.r.guests > 0) '${e.r.guests} pax',
                          if (e.r.phone.isNotEmpty) e.r.phone,
                          if (e.r.advance > 0) 'Advance ${inr0(e.r.advance)}',
                        ].where((x) => x.isNotEmpty).join(' · '),
                        style: AppText.caption),
                  ),
              ]),
      ),
    ]);

    // CANCELLATIONS & VOID AUDIT
    final voids = (s['voidBills'] as List? ?? const []).whereType<Map>().toList();
    final kots = (s['cancelKots'] as List? ?? const []).whereType<Map>().toList();
    final fullKots = kots.where((k) => k['cancelType'] == 'Full KOT').toList();
    final itemCancels = kots.where((k) => k['cancelType'] == 'Item Cancel').toList();
    final nc = (s['ncRows'] as List? ?? const []).whereType<Map>().toList();
    if (voids.isNotEmpty || kots.isNotEmpty || nc.isNotEmpty) {
      // Web cancellationData.loss = cancelled bills + cancelled KOTs + cancelled items.
      final loss = [...voids, ...fullKots, ...itemCancels].fold<double>(0, (a, v) => a + toDouble(v['amount']));
      Widget tile(String label, int n, int tab) => Expanded(
            child: InkWell(
              onTap: () => _voidAudit(context, tab, voids, fullKots, itemCancels, nc, loss),
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: AppColors.errorSoft, borderRadius: BorderRadius.circular(12)),
                child: Column(children: [
                  Text('$n', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: AppColors.errorDark)),
                  Text(label, style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w800), textAlign: TextAlign.center),
                ]),
              ),
            ),
          );
      out.addAll([
        const SizedBox(height: 20),
        const SectionHeader('CANCELLATIONS & VOID AUDIT'),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                tile('CANCEL BILL', voids.length, 0),
                const SizedBox(width: 8),
                tile('CANCEL KOT', fullKots.length, 1),
                const SizedBox(width: 8),
                tile('CANCEL ITEM', itemCancels.length, 2),
                const SizedBox(width: 8),
                tile('NC', nc.length, 3),
              ]),
              const SizedBox(height: 10),
              for (final v in voids.take(3))
                Text('${v['billNo'] ?? ''} — Reason: ${v['voidReason'] ?? '—'}', style: AppText.caption),
              for (final n in nc.take(3))
                Text('NC Reason: ${n['ncReason'] ?? '—'}', style: AppText.caption),
              const SizedBox(height: 6),
              Row(children: [
                const Text('TOTAL CANCELLATION & VOID LOSS', style: AppText.label),
                const Spacer(),
                Text(inr0(loss), style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.errorDark)),
              ]),
            ]),
          ),
        ),
      ]);
    }

    // LOW STOCK ALERTS (only when the inventory module returned data)
    final low = s['lowStock'] as List? ?? const [];
    out.addAll([
      const SizedBox(height: 20),
      Row(children: [
        const Expanded(child: SectionHeader('LOW STOCK ALERTS')),
        Chip(
          visualDensity: VisualDensity.compact,
          backgroundColor: low.isEmpty ? AppColors.successSoft : AppColors.errorSoft,
          label: Text(low.isEmpty ? 'Healthy' : '${low.length} Low',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: low.isEmpty ? AppColors.successDark : AppColors.errorDark)),
        ),
      ]),
      const SizedBox(height: 8),
      Card(
        child: low.isEmpty
            ? const Padding(
                padding: EdgeInsets.all(16),
                child: Text('All items are currently above reorder level.', style: AppText.bodySm))
            : Column(children: [
                for (final i in low.take(5))
                  ListTile(
                    dense: true,
                    leading: Icon(Icons.warning_amber_rounded, color: (i as Map)['critical'] == true ? AppColors.error : AppColors.warning),
                    title: Text(i['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w600)),
                    trailing: Text('${numQty(toDouble(i['stock']))} / ${numQty(toDouble(i['min']))} ${i['unit']}', style: AppText.caption),
                    onTap: () => context.push('/inventory'),
                  ),
              ]),
      ),
    ]);

    // STAFF & SYSTEM HEALTH — web Box 4D: "Active Staff (N Checked-in)" with every staff name
    // (web falls back to one "Staff Active" chip when the list is empty), then the health bar.
    final staff = (s['staffNames'] as List? ?? const []).map((e) => e.toString()).toList();
    final shown = staff.isEmpty ? const ['Staff Active'] : staff;
    out.addAll([
      const SizedBox(height: 20),
      const SectionHeader('STAFF & SYSTEM HEALTH'),
      const SizedBox(height: 8),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.groups_rounded, size: 16, color: AppColors.primaryDeep),
              const SizedBox(width: 6),
              Text('Active Staff (${shown.length} Checked-in)',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.primaryDeep)),
            ]),
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final n in shown)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: AppColors.primaryFaint, borderRadius: BorderRadius.circular(999)),
                  child: Text(n, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                ),
            ]),
            const SizedBox(height: 12),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(color: AppColors.successSoft, borderRadius: BorderRadius.circular(10)),
              child: const Row(children: [
                Icon(Icons.check_circle_rounded, size: 16, color: AppColors.successDark),
                SizedBox(width: 6),
                Text('System Health: All Systems Online',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.successDark)),
              ]),
            ),
          ]),
        ),
      ),
    ]);
    return out;
  }

  /// Sales by category + payment collections — the web Sale Dashboard's two core views, read from
  /// dashboard-summary's byCategory / collections (reportController.getDashboardSummary).
  List<Widget> _salesMix(BuildContext context, Map<String, dynamic> s) {
    final cats = <({String label, double amount})>[];
    final byCat = s['byCategory'];
    if (byCat is Map) {
      for (final e in byCat.entries) {
        final v = e.value;
        if (v is! Map) continue;
        final amt = toDouble(v['amount']);
        if (amt <= 0) continue;
        cats.add((label: (v['label'] ?? e.key).toString(), amount: amt));
      }
      cats.sort((a, b) => b.amount.compareTo(a.amount));
    }
    const names = {
      'cash': 'Cash',
      'card': 'Card',
      'upi': 'UPI',
      'wallet': 'Wallet',
      'cheque': 'Cheque',
      'btc': 'Pay later',
      'banktransfer': 'Bank',
      'advance': 'HO Advance',
    };
    final pays = <({String label, double amount})>[];
    final col = s['collections'];
    if (col is Map) {
      for (final e in col.entries) {
        final amt = toDouble(e.value);
        if (amt > 0) pays.add((label: names[e.key] ?? e.key.toString(), amount: amt));
      }
      pays.sort((a, b) => b.amount.compareTo(a.amount));
    }
    return [
      if (pays.isNotEmpty) ...[
        const SizedBox(height: 20),
        const SectionHeader('Payments'),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              for (final p in pays)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                      color: AppColors.primarySoft,
                      borderRadius: BorderRadius.circular(12)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(inr0(p.amount),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                    Text(p.label, style: AppText.caption),
                  ]),
                ),
            ]),
          ),
        ),
      ],
      if (cats.isNotEmpty) ...[
        const SizedBox(height: 20),
        SectionHeader('Category',
            actionLabel: 'VIEW ALL',
            onAction: () => _allCategories(context, [for (final c in cats) (c.label, c.amount)])),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(children: [
              for (final c in cats.take(6))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: Column(children: [
                    Row(children: [
                      Expanded(
                          child: Text(c.label,
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis)),
                      Text(inr0(c.amount),
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                    ]),
                    const SizedBox(height: 4),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: LinearProgressIndicator(
                        value: (c.amount / cats.first.amount).clamp(0, 1),
                        minHeight: 5,
                        backgroundColor: AppColors.line,
                        color: AppColors.primary,
                      ),
                    ),
                  ]),
                ),
            ]),
          ),
        ),
      ],
    ];
  }

  /// Web "Cancellations & Void Audit" modal: Bills / KOTs / Items / NC tabs with each entry.
  void _voidAudit(BuildContext context, int tab, List<Map> bills, List<Map> kots, List<Map> items,
      List<Map> nc, double loss) {
    String s(Map m, List<String> keys) {
      for (final k in keys) {
        final v = (m[k] ?? '').toString().trim();
        if (v.isNotEmpty) return v;
      }
      return '';
    }

    Widget rows(List<Map> list, String Function(Map) title, String Function(Map) sub) => list.isEmpty
        ? const Center(child: Text('Nothing in this range.', style: AppText.bodySm))
        : ListView.separated(
            itemCount: list.length,
            separatorBuilder: (_, _) => const Divider(height: 1),
            itemBuilder: (_, i) => ListTile(
              dense: true,
              title: Text(title(list[i]), style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(sub(list[i]), style: AppText.caption),
              trailing: Text(inr(toDouble(list[i]['amount'])),
                  style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          );
    String join(List<String> parts) => parts.where((p) => p.isNotEmpty).join(' • ');

    showAppSheet(
      context: context,
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(ctx).size.height * 0.7,
        child: DefaultTabController(
          length: 4,
          initialIndex: tab,
          child: Column(children: [
            const Text('CANCELLATIONS & VOID AUDIT', style: AppText.title),
            TabBar(isScrollable: true, tabAlignment: TabAlignment.center, tabs: [
              Tab(text: tr('Cancelled Bills (${bills.length})')),
              Tab(text: tr('KOTs (${kots.length})')),
              Tab(text: tr('Items (${items.length})')),
              Tab(text: tr('NC (${nc.length})')),
            ]),
            Expanded(
              child: TabBarView(children: [
                rows(bills, (m) => s(m, ['billNo', 'orderNo']),
                    (m) => join([s(m, ['tableName']), s(m, ['voidReason']), s(m, ['voidedByName'])])),
                rows(kots, (m) => s(m, ['kotNo', 'ticketNo']),
                    (m) => join([s(m, ['tableName']), s(m, ['remark', 'particulars']), s(m, ['waiterName'])])),
                rows(items, (m) => s(m, ['particulars']),
                    (m) => join([s(m, ['tableName']), s(m, ['remark']), s(m, ['kotNo'])])),
                rows(nc, (m) => s(m, ['billNo', 'orderNo']),
                    (m) => join([s(m, ['tableName']), s(m, ['ncReason']), s(m, ['waiterName'])])),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
              child: Row(children: [
                const Text('TOTAL CANCELLATION & VOID LOSS', style: AppText.label),
                const Spacer(),
                Text(inr0(loss), style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.errorDark)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  /// Web Category "VIEW ALL": every category with its sale, and the total.
  void _allCategories(BuildContext context, List<(String, double)> cats) {
    final total = cats.fold<double>(0, (a, c) => a + c.$2);
    showAppSheet(
      context: context,
      builder: (ctx) => ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.7),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('Sales by Category', style: AppText.title),
          Flexible(
            child: ListView(shrinkWrap: true, children: [
              for (final c in cats)
                ListTile(
                    dense: true,
                    title: Text(c.$1),
                    trailing: Text(inr0(c.$2), style: const TextStyle(fontWeight: FontWeight.w800))),
            ]),
          ),
          const Divider(height: 1),
          ListTile(
              title: const Text('Total', style: TextStyle(fontWeight: FontWeight.w800)),
              trailing: Text(inr0(total), style: const TextStyle(fontWeight: FontWeight.w800))),
        ]),
      ),
    );
  }

  Widget _hero(double netSale, int bills, int covers, double aov, _DashFilter filter, double live) {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.navy, Color(0xFF3A2415)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
        boxShadow: [
          BoxShadow(
              color: AppColors.navy.withValues(alpha: 0.35),
              blurRadius: 24,
              offset: const Offset(0, 12)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(
                width: 8,
                height: 8,
                decoration: const BoxDecoration(
                    color: AppColors.success,
                    shape: BoxShape.circle)),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                  filter.isToday
                      ? "TODAY'S TAKINGS • LIVE"
                      : 'TAKINGS • ${filter.label.toUpperCase()}',
                  style: AppText.label
                      .copyWith(color: AppColors.peach),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
            ),
          ]),
          const SizedBox(height: 10),
          Text(inr(netSale),
              style: AppText.h1.copyWith(
                  color: Colors.white, fontSize: 34, letterSpacing: -0.5)),
          if (live > 0)
            Text('includes ${inr(live)} running on open tables',
                style: AppText.caption.copyWith(color: Colors.white70)),
          const SizedBox(height: 12),
          Row(children: [
            _heroStat('$bills', 'bills'),
            _heroDiv(),
            _heroStat('$covers', 'covers'),
            _heroDiv(),
            _heroStat(inr0(aov), 'avg bill'),
          ]),
        ],
      ),
    );
  }

  Widget _heroStat(String v, String l) => Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(v,
                style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 15)),
            Text(l,
                style: AppText.caption
                    .copyWith(color: Colors.white60)),
          ],
        ),
      );

  Widget _heroDiv() => Container(
      width: 1,
      height: 28,
      margin: const EdgeInsets.only(right: 12),
      color: Colors.white.withValues(alpha: 0.15));

  Widget _kpi({
    required IconData icon,
    required Color tint,
    required Color color,
    required String label,
    required String value,
    required String sub,
    double? bar,
    VoidCallback? onTap,
  }) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(13),
          decoration: BoxDecoration(
            border: Border.all(color: AppColors.line),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                      color: tint,
                      borderRadius: BorderRadius.circular(10)),
                  child: Icon(icon, color: color, size: 19),
                ),
                const Spacer(),
                if (onTap != null)
                  const Icon(Icons.arrow_outward_rounded,
                      size: 16, color: AppColors.muted),
              ]),
              const Spacer(),
              Text(value,
                  style: const TextStyle(
                      fontWeight: FontWeight.w800, fontSize: 19)),
              const SizedBox(height: 1),
              Text(label,
                  style: AppText.caption,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
              Text(sub,
                  style: AppText.caption.copyWith(
                      color: color, fontWeight: FontWeight.w700),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
              if (bar != null) ...[
                const SizedBox(height: 6),
                ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    value: bar.clamp(0, 1),
                    minHeight: 5,
                    backgroundColor: AppColors.line,
                    color: AppColors.primary,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _quickActions(
      BuildContext context, bool Function(String) open) {
    final actions = <Map<String, dynamic>>[
      if (open('/floor'))
        {
          'icon': Icons.table_restaurant_rounded,
          'label': 'Table',
          'route': '/floor',
          'go': true
        },
      if (open('/pos'))
        {
          'icon': Icons.point_of_sale_rounded,
          'label': 'POS',
          'route': '/pos'
        },
      if (open('/takeaway'))
        {
          'icon': Icons.takeout_dining_rounded,
          'label': 'Take Away',
          'route': '/takeaway'
        },
      if (open('/kitchen'))
        {
          'icon': Icons.soup_kitchen_rounded,
          'label': 'Kitchen',
          'route': '/kitchen',
          'go': true
        },
      if (open('/reports'))
        {
          'icon': Icons.bar_chart_rounded,
          'label': 'Reports',
          'route': '/reports'
        },
      if (open('/menu'))
        {
          'icon': Icons.restaurant_menu_rounded,
          'label': 'Menu',
          'route': '/menu'
        },
    ];
    if (actions.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 88,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: actions.length,
        separatorBuilder: (_, __) => const SizedBox(width: 10),
        itemBuilder: (_, i) {
          final a = actions[i];
          return Material(
            color: AppColors.navy,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () {
                if (a['go'] == true) {
                  context.go(a['route'] as String);
                } else {
                  context.push(a['route'] as String);
                }
              },
              child: Container(
                width: 92,
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(a['icon'] as IconData,
                        color: AppColors.peach, size: 24),
                    const SizedBox(height: 6),
                    Text(a['label'] as String,
                        style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: Colors.white)),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _livePulse(BuildContext context, int occupied, int total,
      int pendingOrders, int cooking, int ready) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(children: [
          _pulseRow(context, Icons.table_restaurant_rounded,
              AppColors.primaryDeep, '$occupied of $total tables occupied',
              () => context.go('/floor')),
          const Divider(height: 1, indent: 56),
          // Opens the Orders tab, which is hidden for now (2026-12-08).
          // _pulseRow(context, Icons.pending_actions_rounded,
          //     AppColors.warningDark, '$pendingOrders orders awaiting KOT',
          //     () => context.go('/orders')),
          // const Divider(height: 1, indent: 56),
          _pulseRow(context, Icons.soup_kitchen_rounded,
              AppColors.info, '$cooking cooking • $ready ready to serve',
              () => context.go('/kitchen')),
        ]),
      ),
    );
  }

  Widget _pulseRow(BuildContext context, IconData icon, Color color,
      String label, VoidCallback onTap) {
    return ListTile(
      dense: true,
      leading: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
            color: color.withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(10)),
        child: Icon(icon, color: color, size: 19),
      ),
      title: Text(label,
          style:
              const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
      trailing: const Icon(Icons.chevron_right_rounded,
          color: AppColors.muted),
      onTap: onTap,
    );
  }

  Widget _trendCard(Map<String, dynamic> daily) {
    final rows = daily['rows'];
    final spots = <FlSpot>[];
    if (rows is List && rows.isNotEmpty) {
      final start = rows.length > 14 ? rows.length - 14 : 0;
      for (var i = start; i < rows.length; i++) {
        final r = rows[i];
        double v = 0;
        if (r is Map) {
          v = toDouble(r['netSale'] ?? r['total'] ?? r['sales'] ?? r['amount']);
        }
        spots.add(FlSpot((i - start).toDouble(), v));
      }
    }
    final mtd = toDouble(daily['mtd']);
    if (spots.isEmpty) {
      return const Card(
          child: Padding(
              padding: EdgeInsets.all(20),
              child: Text('No sales data for today yet.',
                  style: AppText.bodySm)));
    }
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Text('Last ${spots.length} days',
                  style: AppText.caption),
              const Spacer(),
              Text('MTD ${inr0(mtd)}',
                  style: AppText.caption.copyWith(
                      color: AppColors.primaryDeep,
                      fontWeight: FontWeight.w800)),
            ]),
            const SizedBox(height: 8),
            SizedBox(
              height: 170,
              child: LineChart(
                LineChartData(
                  gridData: FlGridData(
                      show: true,
                      drawVerticalLine: false,
                      getDrawingHorizontalLine: (_) => FlLine(
                          color: AppColors.line,
                          strokeWidth: 1)),
                  borderData: FlBorderData(show: false),
                  titlesData: const FlTitlesData(
                      topTitles: AxisTitles(
                          sideTitles:
                              SideTitles(showTitles: false)),
                      rightTitles: AxisTitles(
                          sideTitles:
                              SideTitles(showTitles: false)),
                      leftTitles: AxisTitles(
                          sideTitles: SideTitles(
                              showTitles: false))),
                  lineTouchData: LineTouchData(
                    touchTooltipData: LineTouchTooltipData(
                      getTooltipItems: (t) => [
                        for (final s in t)
                          LineTooltipItem(
                              inr0(s.y),
                              const TextStyle(
                                  fontWeight: FontWeight.w800)),
                      ],
                    ),
                  ),
                  lineBarsData: [
                    LineChartBarData(
                      spots: spots,
                      isCurved: true,
                      color: AppColors.primary,
                      barWidth: 3,
                      dotData: const FlDotData(show: false),
                      belowBarData: BarAreaData(
                          show: true,
                          color: AppColors.primary
                              .withValues(alpha: 0.14)),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _topDishes(Map<String, dynamic> s) {
    var top = s['topItems'] ?? s['topDishes'] ?? s['topSelling'];
    final List list = top is List ? top : [];
    if (list.isEmpty) {
      return const Card(
          child: Padding(
              padding: EdgeInsets.all(20),
              child: Text('Top dishes will appear once sales sync.',
                  style: AppText.bodySm)));
    }
    return Card(
      child: Column(
        children: [
          for (var i = 0; i < list.length && i < 5; i++)
            Builder(builder: (_) {
              final m = list[i] is Map
                  ? Map<String, dynamic>.from(list[i])
                  : <String, dynamic>{};
              final name =
                  (m['name'] ?? m['itemName'] ?? '').toString();
              final qty =
                  toDouble(m['qty'] ?? m['quantity'] ?? m['count']);
              final amt =
                  toDouble(m['amount'] ?? m['sales'] ?? m['total']);
              final maxAmt = toDouble(
                  (list.first is Map
                          ? Map<String, dynamic>.from(list.first)
                          : <String, dynamic>{})['amount'] ??
                      amt);
              return Padding(
                padding: EdgeInsets.fromLTRB(
                    16, i == 0 ? 12 : 8, 16, i == 4 ? 12 : 8),
                child: Row(children: [
                  SizedBox(
                    width: 22,
                    child: Text('${i + 1}',
                        style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: i == 0
                                ? AppColors.primaryDeep
                                : AppColors.muted)),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment:
                          CrossAxisAlignment.start,
                      children: [
                        Text(name,
                            style: const TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 13),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis),
                        const SizedBox(height: 4),
                        ClipRRect(
                          borderRadius:
                              BorderRadius.circular(99),
                          child: LinearProgressIndicator(
                            value: maxAmt > 0
                                ? (amt / maxAmt).clamp(0, 1)
                                : 0,
                            minHeight: 5,
                            backgroundColor: AppColors.line,
                            color: AppColors.primary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(inr0(amt),
                          style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13)),
                      Text('${numQty(qty)} sold',
                          style: AppText.caption),
                    ],
                  ),
                ]),
              );
            }),
        ],
      ),
    );
  }

  String todayLabel() {
    final n = DateTime.now();
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    return '${days[n.weekday - 1]}, ${n.day} ${months[n.month - 1]}';
  }
}
