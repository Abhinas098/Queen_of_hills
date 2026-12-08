import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/memo.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/auth_state.dart';
import '../data/report_columns.dart';
import 'report_send_sheet.dart';
import '../../../shared/widgets/app_sheet.dart';

/// KOT Register: date-filtered ticket history with status + search.
class KotRegisterScreen extends ConsumerStatefulWidget {
  const KotRegisterScreen({super.key});

  @override
  ConsumerState<KotRegisterScreen> createState() =>
      _KotRegisterScreenState();
}

class _KotRegisterScreenState extends ConsumerState<KotRegisterScreen> {
  final _search = TextEditingController();
  DateTime _from = DateTime.now();
  DateTime _to = DateTime.now();
  bool _noDates = false; // web clear filters → From/To empty → all KOTs
  String _status = 'all'; // all | cooking | ready | served | cancelled
  List<Map<String, dynamic>> _rows = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _search.addListener(() => setState(() {}));
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  String _type = '';
  String _area = '';
  String _by = '';

  String get _rangeText => _noDates ? 'All dates' : '${dayStr(_from)} → ${dayStr(_to)}';

  /// Web reset: clears search, every filter and the date range → all KOTs.
  void _resetAll() {
    _search.clear();
    setState(() {
      _status = 'all';
      _type = '';
      _area = '';
      _by = '';
      _noDates = true;
    });
    _load();
  }

  String _s(Map<String, dynamic> r, String k) => (r[k] ?? '').toString();

  /// Status + order type + area + sent-by + (optionally) the search box. Done on the loaded range so
  /// every option shows a live count; [skip] leaves one group out.
  bool _matches(Map<String, dynamic> r, {String? skip, bool search = true}) {
    if (skip != 'status' && _status != 'all' && _s(r, 'status').toLowerCase() != _status) return false;
    if (skip != 'type' && _type.isNotEmpty && _s(r, 'orderType') != _type) return false;
    if (skip != 'area' && _area.isNotEmpty && _s(r, 'area') != _area) return false;
    if (skip != 'by' && _by.isNotEmpty && _s(r, 'sentByName') != _by) return false;
    if (!search) return true;
    final q = _search.text.trim().toLowerCase();
    if (q.isEmpty) return true;
    return (_searchText[r] ??= () {
      final items = r['items'];
      final itemNames = items is List ? items.map((e) => (e is Map ? e['name'] : '').toString()).join(' ') : '';
      return '${r['ticketNo']} ${r['tableName']} ${r['tableCode']} $itemNames'.toLowerCase();
    }())
        .contains(q);
  }

  /// Lower-case search text of a row, worked out once per row.
  final _searchText = Expando<String>();

  /// Everything the answers below depend on.
  List<Object?> get _filterInputs => [_rows, _status, _type, _area, _by];
  final _filteredMemo = Memo<List<Map<String, dynamic>>>();
  final _visibleMemo = Memo<List<Map<String, dynamic>>>();
  final _groupsMemo = Memo<List<FilterGroup>>();
  List<Map<String, dynamic>> get _filtered =>
      _filteredMemo(_filterInputs, () => _rows.where((r) => _matches(r, search: false)).toList());
  List<Map<String, dynamic>> get _visible => _visibleMemo(
      [..._filterInputs, _search.text.trim().toLowerCase()], () => _rows.where((r) => _matches(r)).toList());

  List<FilterGroup> _filterGroups() =>
      _groupsMemo([..._filterInputs, _search.text.trim().toLowerCase()], _buildFilterGroups);

  List<FilterGroup> _buildFilterGroups() {
    int n(String skip, bool Function(Map<String, dynamic>) test) =>
        _rows.where((r) => _matches(r, skip: skip) && test(r)).length;
    List<String> distinct(String k) =>
        <String>{for (final r in _rows) if (_s(r, k).isNotEmpty) _s(r, k)}.toList()..sort();
    final types = distinct('orderType');
    final areas = distinct('area');
    final staff = distinct('sentByName');
    return [
      FilterGroup(
        id: 'status',
        title: 'Status',
        icon: Icons.radio_button_checked_rounded,
        selected: {_status},
        onSelect: (v) => setState(() => _status = v),
        onClear: () => setState(() => _status = 'all'),
        options: [
          for (final s in const ['all', 'pending', 'cooking', 'ready', 'served', 'completed', 'cancelled'])
            FilterPillItem(
              value: s,
              label: s == 'all' ? 'All' : s[0].toUpperCase() + s.substring(1),
              dot: switch (s) {
                'cooking' => AppColors.primary,
                'ready' => AppColors.success,
                'served' => AppColors.muted,
                'cancelled' => AppColors.error,
                _ => null,
              },
              count: n('status', (r) => s == 'all' || _s(r, 'status').toLowerCase() == s),
            ),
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
            for (final t in types)
              FilterPillItem(value: t, label: orderTypeLabel(t), count: n('type', (r) => _s(r, 'orderType') == t)),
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
            for (final a in areas) FilterPillItem(value: a, label: a, count: n('area', (r) => _s(r, 'area') == a)),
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
            for (final s in staff) FilterPillItem(value: s, label: s, count: n('by', (r) => _s(r, 'sentByName') == s)),
          ],
        ),
    ];
  }

  /// `/reports/kot-register` rows are order-grain (`kotNo`, `date`, `particulars` "Name ×2, …") —
  /// this screen reads ticket-style keys, so map them (otherwise KOT no / items / time were blank).
  static final _partRe = RegExp(r'\s*(.+?) ×(\d+(?:\.\d+)?)\s*(?:,|$)');
  Map<String, dynamic> _normalize(Map<String, dynamic> r) {
    final m = Map<String, dynamic>.from(r);
    m['ticketNo'] = (m['ticketNo'] ?? m['kotNo'] ?? '').toString();
    m['sentAt'] = m['sentAt'] ?? m['arrivalTime'] ?? m['date'];
    if (m['items'] is! List) {
      m['items'] = [
        for (final x in _partRe.allMatches((m['particulars'] ?? '').toString()))
          {'name': x.group(1), 'quantity': double.tryParse(x.group(2) ?? '1') ?? 1}
      ];
    }
    return m;
  }

  /// Only the newest request may answer (the dates changed while one was running).
  int _request = 0;

  Future<void> _load() async {
    final request = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await ref.read(restaurantRepoProvider).kotRegister({
        'dateFrom': _noDates ? null : dayStr(_from),
        'dateTo': _noDates ? null : dayStr(_to),
      });
      if (!mounted || request != _request) return;
      setState(() {
        _rows = [for (final r in rows) _normalize(r)];
        _loading = false;
      });
    } catch (e) {
      if (!mounted || request != _request) return;
      setState(() {
        _error = errorMessage(e);
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = _visible;
    // KPIs follow the filters (not the search box).
    final filtered = _filtered;

    // Overview (web KPIs): tickets raised, guest covers, gross KOT value,
    // average value per KOT.
    var covers = 0;
    var value = 0.0;
    for (final r in filtered) {
      covers += toInt(r['pax'] ?? r['guests']);
      value += toDouble(r['amount'] ?? r['total']);
    }

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('KOT Register',
                  style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3)),
              Text('${filtered.length} tickets · $_rangeText',
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate)),
            ]),
        actions: [
          if (reportSendEnabled(ref.watch(currentUserProvider)?.printConfig ?? const {}))
            IconButton(
                tooltip: tr('Send report'),
                icon: const Icon(Icons.send_rounded),
                onPressed: list.isEmpty
                    ? null
                    : () {
                        final t = _exportTable();
                        showReportSendSheet(context, ref,
                            title: 'KOT Register',
                            table: ReportTable(
                                title: 'KOT Register',
                                subtitle: _rangeText,
                                headers: t.headers,
                                rows: t.rows,
                                totals: t.totals,
                                layout: t.layout));
                      }),
          IconButton(
              tooltip: tr('Export CSV'),
              icon: const Icon(Icons.download_rounded),
              onPressed: list.isEmpty ? null : _export),
          IconButton(
              tooltip: tr('Reset filters & dates (show all)'),
              icon: const Icon(Icons.restart_alt_rounded),
              onPressed: _resetAll),
          IconButton(
              tooltip: tr('Date range'),
              icon: const Icon(Icons.calendar_month_rounded),
              onPressed: () async {
                final r = await showDateRangePicker(
                  context: context,
                  firstDate: DateTime(2020),
                  lastDate: DateTime.now(),
                  initialDateRange:
                      DateTimeRange(start: _from, end: _to),
                );
                if (r != null) {
                  setState(() {
                    _from = r.start;
                    _to = r.end;
                    _noDates = false;
                  });
                  _load();
                }
              }),
        ],
      ),
      body: AdaptiveColumn(children: [
        Container(
          margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          padding: const EdgeInsets.fromLTRB(14, 13, 14, 13),
          decoration: BoxDecoration(
            gradient: AppColors.inkGradient,
            borderRadius: BorderRadius.circular(18),
            boxShadow: [
              BoxShadow(
                color: AppColors.ink.withValues(alpha: 0.28),
                blurRadius: 20,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: Column(children: [
            StatStrip(items: [
              StatItem('${filtered.length}', 'KOTs raised'),
              StatItem('$covers', 'covers'),
            ]),
            const SizedBox(height: 10),
            Container(
                height: 1,
                color: Colors.white.withValues(alpha: 0.10)),
            const SizedBox(height: 10),
            StatStrip(items: [
              StatItem(inr0(value), 'KOT value'),
              StatItem(inr0(filtered.isNotEmpty ? value / filtered.length : 0), 'avg / KOT',
                  color: AppColors.peach),
            ]),
          ]),
        ),
        SearchFilterBar(
          controller: _search,
          hint: 'Search ticket, table, item…',
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
          onChanged: (_) => setState(() {}),
          sheetTitle: 'Filter KOTs',
          onClearAll: _resetAll,
          groupsBuilder: _filterGroups,
          resultLabel: () {
            final n = _visible.length;
            return 'Show $n KOT${n == 1 ? '' : 's'}';
          },
        ),
        Expanded(
          child: _loading
              ? const ListSkeleton()
              : _error != null
                  ? ErrorState(
                      message: _error!, onRefresh: _load)
                  : list.isEmpty
                      ? const EmptyState(
                          icon: Icons.soup_kitchen_rounded,
                          title: 'No KOTs',
                          subtitle:
                              'Tickets fired in this range appear here.')
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(
                                16, 8, 16, 24),
                            itemCount: list.length,
                            separatorBuilder: (_, __) =>
                                const SizedBox(height: 10),
                            itemBuilder: (_, i) {
                              final r = list[i];
                              final items = r['items'];
                              final count = items is List
                                  ? items.length
                                  : 0;
                              final pax =
                                  toInt(r['pax'] ?? r['guests']);
                              final adv =
                                  toDouble(r['hoAdvance']);
                              final amt = toDouble(
                                  r['amount'] ?? r['total']);
                              final area =
                                  (r['area'] ?? '').toString();
                              return Container(
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius:
                                      BorderRadius.circular(
                                          AppSpacing.radiusLg),
                                  border: Border.all(
                                      color: AppColors.lineSoft),
                                  boxShadow: [
                                    BoxShadow(
                                      color: AppColors.shadow
                                          .withValues(alpha: 0.05),
                                      blurRadius: 12,
                                      offset:
                                          const Offset(0, 4),
                                    ),
                                  ],
                                ),
                                child: Material(
                                  color: Colors.transparent,
                                  borderRadius:
                                      BorderRadius.circular(
                                          AppSpacing.radiusLg),
                                  child: InkWell(
                                    borderRadius:
                                        BorderRadius.circular(
                                            AppSpacing.radiusLg),
                                    onTap: () => _detail(r),
                                    child: Padding(
                                      padding:
                                          const EdgeInsets.fromLTRB(
                                              14, 12, 12, 12),
                                      child: Row(
                                        crossAxisAlignment:
                                            CrossAxisAlignment
                                                .start,
                                        children: [
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment
                                                      .start,
                                              children: [
                                                Text(
                                                    [r['tableName'], r['ticketNo']]
                                                            .map((v) => (v ?? '').toString())
                                                            .where((v) => v.isNotEmpty && v != '—')
                                                            .join(' / '),
                                                    maxLines: 1,
                                                    overflow:
                                                        TextOverflow
                                                            .ellipsis,
                                                    style: const TextStyle(
                                                        fontSize:
                                                            14.5,
                                                        fontWeight:
                                                            FontWeight
                                                                .w700,
                                                        letterSpacing:
                                                            -0.1)),
                                                const SizedBox(
                                                    height: 3),
                                                Text(
                                                    [
                                                      timeAgo(r['sentAt'] ??
                                                          r['createdAt']),
                                                      if (pax > 0)
                                                        '$pax pax',
                                                      if (area.isNotEmpty &&
                                                          area != '—')
                                                        area,
                                                      if ((r['sentByName'] ??
                                                                  '') !=
                                                              null &&
                                                          (r['sentByName'] ??
                                                                  '')
                                                              .toString()
                                                              .isNotEmpty)
                                                        (r['sentByName'])
                                                            .toString(),
                                                      if (adv > 0)
                                                        'Adv ${inr0(adv)}',
                                                    ].join(' • '),
                                                    maxLines: 2,
                                                    overflow:
                                                        TextOverflow
                                                            .ellipsis,
                                                    style: AppText
                                                        .bodySm
                                                        .copyWith(
                                                            fontSize:
                                                                12)),
                                                const SizedBox(
                                                    height: 7),
                                                Wrap(
                                                    spacing: 6,
                                                    runSpacing: 5,
                                                    children: [
                                                      StatusChip.kot(
                                                          (r['status'] ??
                                                                  'cooking')
                                                              .toString(),
                                                          fontSize:
                                                              10.5),
                                                      Container(
                                                        padding:
                                                            const EdgeInsets.symmetric(
                                                                horizontal:
                                                                    8,
                                                                vertical:
                                                                    3),
                                                        decoration:
                                                            BoxDecoration(
                                                          color: AppColors
                                                              .canvasDeep,
                                                          borderRadius:
                                                              BorderRadius.circular(
                                                                  99),
                                                        ),
                                                        child: Text(
                                                            '$count item${count == 1 ? '' : 's'}',
                                                            style: const TextStyle(
                                                                fontSize:
                                                                    10.5,
                                                                height:
                                                                    1.2,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w800,
                                                                color: AppColors
                                                                    .slate)),
                                                      ),
                                                    ]),
                                              ],
                                            ),
                                          ),
                                          const SizedBox(width: 10),
                                          Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment
                                                    .end,
                                            mainAxisSize:
                                                MainAxisSize.min,
                                            children: [
                                              Text(inr(amt),
                                                  style: const TextStyle(
                                                      fontWeight:
                                                          FontWeight
                                                              .w800,
                                                      fontSize:
                                                          15,
                                                      fontFeatures: [
                                                        FontFeature
                                                            .tabularFigures()
                                                      ])),
                                              const Padding(
                                                padding: EdgeInsets.only(
                                                    top: 4),
                                                child: Icon(
                                                    Icons
                                                        .chevron_right_rounded,
                                                    size: 18,
                                                    color: AppColors
                                                        .faint),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
        ),
      ]),
    );
  }

  /// Web KotRegister export columns + TOTAL row, shared by CSV export and WhatsApp/Email send.
  ReportExport _exportTable() => webReportExport('kot-register', _visible)!;

  void _export() {
    final t = _exportTable();
    shareCsv(context, 'kot-register-${_noDates ? 'all-dates' : '${dayStr(_from)}-to-${dayStr(_to)}'}.csv',
        buildCsv(t.headers, t.csvRows));
  }

  /// Ticket detail — every captured field (web columns) plus items and
  /// the KOT audit log (manual edits vs system events).
  void _detail(Map<String, dynamic> r) {
    final items = r['items'] is List
        ? List<Map>.from(r['items'] as List)
        : const [];
    final log = r['editLog'];
    final entries =
        log is List ? log.whereType<Map>().toList() : <Map>[];
    String s(Object? v) => (v ?? '').toString();
    Widget kv(String k, String v) => Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(children: [
            Expanded(
                child: Text(k,
                    style: const TextStyle(
                        fontSize: 13, color: AppColors.muted))),
            Flexible(
                child: Text(v,
                    textAlign: TextAlign.right,
                    style: const TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w700))),
          ]),
        );
    showAppSheet(
      context: context,
      showDragHandle: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.85,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        builder: (_, ctrl) => SingleChildScrollView(
          controller: ctrl,
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Expanded(
                    child: Text((r['ticketNo'] ?? 'KOT').toString(),
                        style: AppText.h2)),
                StatusChip.kot((r['status'] ?? 'cooking').toString()),
              ]),
              Text(
                  '${(r['tableName'] ?? '').toString()} • ${timeAgo(r['sentAt'] ?? r['createdAt'])}${(r['sentByName'] ?? '').toString().isNotEmpty ? ' • ${r['sentByName']}' : ''}',
                  style: AppText.caption),
              const SizedBox(height: 12),
              kv('Date', fmtDateTime(r['date'] ?? r['sentAt'] ?? r['createdAt']).split(',').first),
              if (fmtClock(r['arrivalTime']).isNotEmpty)
                kv('Arrival', fmtDateTime(r['arrivalTime'])),
              if (fmtClock(r['departureTime']).isNotEmpty)
                kv('Departure', fmtDateTime(r['departureTime'])),
              if (s(r['tableName']).isNotEmpty)
                kv('Table', s(r['tableName'])),
              if ((r['area'] ?? '').toString().isNotEmpty &&
                  (r['area'] ?? '').toString() != '—')
                kv('Area', s(r['area'])),
              kv('Order type', orderTypeLabel(s(r['orderType']))),
              kv('Covers', '${toInt(r['pax'] ?? r['guests'])}'),
              kv('Amount', inr(toDouble(r['amount'] ?? r['total']))),
              if (toDouble(r['hoAdvance']) > 0)
                kv('HO advance', inr(toDouble(r['hoAdvance']))),
              if ((r['particulars'] ?? '').toString().isNotEmpty)
                kv('Particulars', s(r['particulars'])),
              if ((r['remark'] ?? '').toString().isNotEmpty)
                kv('Remark', s(r['remark'])),
              const SizedBox(height: 6),
              const Text('Items',
                  style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate)),
              const SizedBox(height: 6),
              for (final e in items)
                Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding: const EdgeInsets.symmetric(
                      horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.lineSoft),
                  ),
                  child: Row(children: [
                    Expanded(
                        child: Text((e['name'] ?? '—').toString(),
                            style: const TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 13.5))),
                    Text(
                        '${numQty(toDouble(e['quantity']))}${(e['unit'] ?? '').toString().isNotEmpty ? ' ${(e['unit'])}' : ''}',
                        style: const TextStyle(
                            fontWeight: FontWeight.w800)),
                  ]),
                ),
              if (items.isEmpty)
                const Text('No item lines recorded.',
                    style: AppText.caption),
              const SizedBox(height: 12),
              const Text('Audit log',
                  style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate)),
              const SizedBox(height: 6),
              if (entries.isEmpty)
                const Text('No edits recorded yet.',
                    style: AppText.caption)
              else
                for (var i = 0; i < entries.length; i++)
                  Builder(builder: (_) {
                    final en =
                        Map<String, dynamic>.from(entries[i]);
                    final summary =
                        (en['summary'] ?? '').toString();
                    final manual = !summary
                        .toLowerCase()
                        .startsWith('system');
                    final by =
                        (en['by'] ?? en['user'] ?? '').toString();
                    final at =
                        (en['at'] ?? en['date'] ?? '').toString();
                    return Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(10),
                        border:
                            Border.all(color: AppColors.lineSoft),
                      ),
                      child: Column(
                          crossAxisAlignment:
                              CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Container(
                                padding:
                                    const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 3),
                                decoration: BoxDecoration(
                                  color: manual
                                      ? AppColors.warningSoft
                                      : AppColors.infoSoft,
                                  borderRadius:
                                      BorderRadius.circular(99),
                                ),
                                child: Text(
                                    manual
                                        ? 'Manual edit'
                                        : 'System event',
                                    style: TextStyle(
                                        fontSize: 10.5,
                                        fontWeight:
                                            FontWeight.w800,
                                        color: manual
                                            ? AppColors
                                                .warningDark
                                            : AppColors.info)),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                    '${by.isEmpty ? '' : 'by $by '}${at.length >= 16 ? at.substring(0, 16).replaceAll('T', ', ') : at}',
                                    style: AppText.caption,
                                    maxLines: 1,
                                    overflow:
                                        TextOverflow.ellipsis),
                              ),
                            ]),
                            if (summary.isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Text(summary,
                                  style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w600,
                                      height: 1.45)),
                            ],
                          ]),
                    );
                  }),
            ],
          ),
        ),
      ),
    );
  }
}
