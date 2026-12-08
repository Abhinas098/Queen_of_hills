import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/memo.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/headed_list.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../../shared/widgets/app_sheet.dart';

/// The reports added on the web in Nov 2026, one screen each, sharing this layout: date range, a
/// filter row, search, summary figures, one card per row with a detail sheet, and the web's Excel
/// columns for export.
///   * happy-hour     — web report/HappyHourReport.jsx  (GET /reports/happy-hour-report)
///   * special-offer  — web report/SpecialOfferReport.jsx (GET /special-customers/report)
///   * discount       — web report/DiscountReport.jsx   (GET /reports/discount-report)
///   * modified-bills — web report/ModifiedBillsReport.jsx (GET /reports/modified-bills-report)
///   * modified-kot   — web report/ModifiedKotReport.jsx (GET /reports/modified-kot-report)
class MiniReportScreen extends ConsumerStatefulWidget {
  final String kind;
  const MiniReportScreen({super.key, required this.kind});

  static const titles = {
    'happy-hour': 'Happy Hour Report',
    'special-offer': 'Special Offer Report',
    'discount': 'Discount Report',
    'modified-bills': 'Modified Bills Report',
    'modified-kot': 'Modified KOT Report',
  };

  @override
  ConsumerState<MiniReportScreen> createState() => _MiniReportScreenState();
}

typedef _Col = ({String header, String Function(Map<String, dynamic> m) value});

class _MiniReportScreenState extends ConsumerState<MiniReportScreen> {
  late DateTimeRange _range = () {
    final n = DateTime.now();
    final d = DateTime(n.year, n.month, n.day);
    return DateTimeRange(start: d, end: d);
  }();
  String _preset = 'today';
  final _search = TextEditingController();
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _rows = [];
  Map<String, dynamic> _extra = {};
  /// One server-side choice per report (discount type / occasion) and one client-side one
  /// (discounted by / edited by / channel).
  String _serverFilter = '';
  String _localFilter = '';

  String get _title => MiniReportScreen.titles[widget.kind] ?? 'Report';

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  String _d(DateTime d) => dayStr(d);

  /// Only the newest request may answer (the range or a filter changed while one was running).
  int _request = 0;

  Future<void> _load() async {
    final request = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    final api = ref.read(restaurantRepoProvider).api;
    final from = _d(_range.start), to = _d(_range.end);
    try {
      var rows = _rows;
      var extra = _extra;
      switch (widget.kind) {
        case 'happy-hour':
          final data = await ref.read(restaurantRepoProvider).happyHourReport({'dateFrom': from, 'dateTo': to});
          rows = _maps(data['rows']);
          extra = data;
        case 'special-offer':
          rows = await api.get('/api/v1/special-customers/report',
              query: {'dateFrom': from, 'dateTo': to, if (_serverFilter.isNotEmpty) 'occasion': _serverFilter},
              decode: _maps);
        case 'discount':
          rows = await api.get('/api/v1/reports/discount-report',
              query: {'dateFrom': from, 'dateTo': to, if (_serverFilter.isNotEmpty) 'discountType': _serverFilter},
              decode: _maps);
        case 'modified-bills':
          rows = await api.get('/api/v1/reports/modified-bills-report',
              query: {'dateFrom': from, 'dateTo': to}, decode: _maps);
        case 'modified-kot':
          rows = await api.get('/api/v1/reports/modified-kot-report',
              query: {'dateFrom': from, 'dateTo': to}, decode: _maps);
      }
      if (!mounted || request != _request) return;
      setState(() {
        _rows = rows;
        _extra = extra;
        _loading = false;
      });
    } catch (e) {
      if (mounted && request == _request) {
        setState(() {
          _loading = false;
          _error = errorMessage(e);
        });
      }
    }
  }

  static List<Map<String, dynamic>> _maps(dynamic j) =>
      j is List ? [for (final e in j) if (e is Map) Map<String, dynamic>.from(e)] : const [];

  String _s(Map m, String k) => (m[k] ?? '').toString().trim();
  String _dash(Map m, String k) => _s(m, k).isEmpty ? '—' : _s(m, k);

  // ── per report ─────────────────────────────────────────────────────────────────────────────

  /// Client-side filter values present in the data (web: users / channels in the loaded rows).
  List<(String, String)> get _localOptions {
    final key = switch (widget.kind) {
      'discount' => 'discountedBy',
      'modified-bills' => 'editedBy',
      'modified-kot' => 'channel',
      _ => '',
    };
    if (key.isEmpty) return const [];
    final values = <String>{for (final r in _rows) if (_s(r, key).isNotEmpty) _s(r, key)}.toList()..sort();
    // Web Modified KOT channel filter: Dine-In / Bar / Event always, plus any other channel in data.
    if (widget.kind == 'modified-kot') {
      for (final c in const ['event', 'bar', 'dine-in']) {
        if (!values.contains(c)) values.insert(0, c);
      }
    }
    return [for (final v in values) (v, widget.kind == 'modified-kot' ? orderTypeLabel(v) : v)];
  }

  String get _localLabel => switch (widget.kind) {
        'discount' => 'Discounted By',
        'modified-bills' => 'Edited By',
        'modified-kot' => 'Channel',
        _ => '',
      };

  List<(String, String)> get _serverOptions => switch (widget.kind) {
        'discount' => const [('general', 'General'), ('staff', 'Staff'), ('promotional', 'Promotional')],
        'special-offer' => const [('birthday', 'Birthday'), ('anniversary', 'Anniversary')],
        _ => const [],
      };

  bool _localMatch(Map<String, dynamic> m) => switch (widget.kind) {
        'discount' => _localFilter.isEmpty || _s(m, 'discountedBy') == _localFilter,
        'modified-bills' => _localFilter.isEmpty || _s(m, 'editedBy') == _localFilter,
        'modified-kot' => _localFilter.isEmpty || _s(m, 'channel') == _localFilter,
        _ => true,
      };

  final _visibleMemo = Memo<List<Map<String, dynamic>>>();
  /// Lower-case search text of a row, worked out once per row.
  final _searchText = Expando<String>();

  List<Map<String, dynamic>> get _visible {
    final q = _search.text.trim().toLowerCase();
    return _visibleMemo(
        [_rows, _localFilter, q],
        () => [
              for (final m in _rows)
                if (_localMatch(m) && (q.isEmpty || (_searchText[m] ??= m.values.join(' ').toLowerCase()).contains(q)))
                  m
            ]);
  }

  double _sum(List<Map<String, dynamic>> rows, String k) => rows.fold(0.0, (s, m) => s + toDouble(m[k]));

  String _date(Map m, String k) {
    final v = _s(m, k);
    if (v.isEmpty) return '—';
    if (v.length == 10) {
      final p = v.split('-');
      return p.length == 3 ? '${p[2]}/${p[1]}/${p[0]}' : v;
    }
    final d = DateTime.tryParse(v)?.toLocal();
    return d == null ? v : '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
  }

  /// Web export columns for each report.
  List<_Col> get _cols {
    String money(Map m, String k) => toDouble(m[k]).toStringAsFixed(2);
    switch (widget.kind) {
      case 'happy-hour':
        return [
          (header: 'Bill Date', value: (m) => _date(m, 'businessDate')),
          (header: 'Bill No', value: (m) => _dash(m, 'billNo')),
          (header: 'Channel', value: (m) => orderTypeLabel(_s(m, 'orderType'))),
          (header: 'Item', value: (m) => _dash(m, 'item')),
          (header: 'Offer', value: (m) => _dash(m, 'offer')),
          (header: 'Qty', value: (m) => numQty(toDouble(m['quantity']))),
          (header: 'Normal Rate', value: (m) => money(m, 'normalRate')),
          (header: 'Offer Rate', value: (m) => money(m, 'rate')),
          (header: 'Normal Amount', value: (m) => money(m, 'normalAmount')),
          (header: 'Amount', value: (m) => money(m, 'amount')),
          (header: 'Saved', value: (m) => money(m, 'saved')),
        ];
      case 'special-offer':
        return [
          (header: 'Bill Date', value: (m) => _date(m, 'businessDate')),
          (header: 'Time', value: (m) => fmtClock(m['time'])),
          (header: 'Bill No', value: (m) => _dash(m, 'billNo')),
          (header: 'Customer', value: (m) => _dash(m, 'customer')),
          (header: 'Phone', value: (m) => _dash(m, 'phone')),
          (header: 'Occasion', value: (m) => _s(m, 'occasion') == 'anniversary' ? 'Anniversary' : 'Birthday'),
          (header: 'Bill Amount', value: (m) => money(m, 'gross')),
          (header: 'Discount', value: (m) => money(m, 'discount')),
          (header: 'Bill Total', value: (m) => money(m, 'billTotal')),
          (header: 'Settled By', value: (m) => _dash(m, 'settledBy')),
        ];
      case 'discount':
        return [
          (header: 'Date', value: (m) => _date(m, 'businessDate').isEmpty ? _date(m, 'date') : _date(m, 'businessDate')),
          (header: 'Time', value: (m) => fmtClock(m['createdAt'])),
          (header: 'Bill No', value: (m) => _dash(m, 'billNo')),
          (header: 'Order Type', value: (m) => orderTypeLabel(_s(m, 'orderType'))),
          (header: 'Table', value: (m) => _dash(m, 'table')),
          (header: 'Customer Name', value: (m) => _dash(m, 'custName')),
          (header: 'Customer Phone', value: (m) => _dash(m, 'customerPhone')),
          (header: 'Gross Amount', value: (m) => money(m, 'gross')),
          (header: 'Discount Type', value: (m) => _discountType(_s(m, 'discountType'))),
          (header: 'Discount %', value: (m) => toDouble(m['discountPct']).toStringAsFixed(2)),
          (header: 'Discount Amount', value: (m) => money(m, 'discountAmount')),
          (header: 'Net Amount', value: (m) => money(m, 'net')),
          (header: 'Discounted By', value: (m) => _dash(m, 'discountedBy')),
          (header: 'Remarks', value: (m) => _dash(m, 'remarks')),
        ];
      case 'modified-bills':
        return [
          (header: 'Edited On', value: (m) => fmtDateTime(m['editedAt'])),
          (header: 'Bill No', value: (m) => _dash(m, 'billNo')),
          (header: 'Order Type', value: (m) => orderTypeLabel(_s(m, 'orderType'))),
          (header: 'Table', value: (m) => _dash(m, 'table')),
          (header: 'Customer', value: (m) => _dash(m, 'custName')),
          (header: 'Phone', value: (m) => _dash(m, 'customerPhone')),
          (header: 'Bill Amount', value: (m) => money(m, 'billAmount')),
          (header: 'Edited By', value: (m) => _dash(m, 'editedBy')),
          (header: 'What Changed', value: (m) => _dash(m, 'whatChanged')),
          (header: 'Current Split', value: (m) => _dash(m, 'currentSplit')),
          (header: 'Remarks', value: (m) => _dash(m, 'remarks')),
        ];
      case 'modified-kot':
        return [
          (header: 'Edited On', value: (m) => fmtDateTime(m['editedAt'])),
          (header: 'Order No', value: (m) => _dash(m, 'orderNo')),
          (header: 'Channel', value: (m) => orderTypeLabel(_s(m, 'channel'))),
          (header: 'Table', value: (m) => _dash(m, 'table')),
          (header: 'Bill No', value: (m) => _dash(m, 'billNo')),
          (header: 'Arrival', value: (m) => fmtClock(m['arrivalTime'])),
          (header: 'Depart', value: (m) => fmtClock(m['departureTime'])),
          (header: 'Edited By', value: (m) => _dash(m, 'editedBy')),
          (header: 'What Changed', value: (m) => _dash(m, 'whatChanged')),
          (header: 'Remarks', value: (m) => _dash(m, 'remarks')),
        ];
    }
    return const [];
  }

  static String _discountType(String t) => switch (t) {
        'staff' => 'Staff',
        'promotional' => 'Promotional',
        _ => 'General',
      };

  ({String title, String sub, double amount, String tag, Color tagColor}) _card(Map<String, dynamic> m) {
    switch (widget.kind) {
      case 'happy-hour':
        return (
          title: _dash(m, 'item'),
          sub: '${_date(m, 'businessDate')} · ${_dash(m, 'billNo')} · ${numQty(toDouble(m['quantity']))} × ${inr(toDouble(m['rate']))} (normal ${inr(toDouble(m['normalRate']))})',
          amount: toDouble(m['saved']),
          tag: _dash(m, 'offer'),
          tagColor: const Color(0xFF6D28D9),
        );
      case 'special-offer':
        return (
          title: _dash(m, 'customer'),
          sub: '${_date(m, 'businessDate')} · ${_dash(m, 'billNo')} · ${_dash(m, 'phone')}',
          amount: toDouble(m['discount']),
          tag: _s(m, 'occasion') == 'anniversary' ? 'Anniversary' : 'Birthday',
          tagColor: AppColors.primaryDeep,
        );
      case 'discount':
        return (
          title: _dash(m, 'billNo'),
          sub: '${_date(m, 'businessDate')} · ${_dash(m, 'table')} · ${_s(m, 'custName').isEmpty ? orderTypeLabel(_s(m, 'orderType')) : _s(m, 'custName')} · by ${_dash(m, 'discountedBy')}',
          amount: toDouble(m['discountAmount']),
          tag: '${_discountType(_s(m, 'discountType'))} ${toDouble(m['discountPct']).toStringAsFixed(1)}%',
          tagColor: AppColors.successDark,
        );
      case 'modified-bills':
        return (
          title: _dash(m, 'billNo'),
          sub: '${fmtDateTime(m['editedAt'])} · by ${_dash(m, 'editedBy')}\n${_dash(m, 'whatChanged')}',
          amount: toDouble(m['billAmount']),
          tag: orderTypeLabel(_s(m, 'orderType')),
          tagColor: AppColors.primaryDeep,
        );
      default:
        return (
          title: '${_dash(m, 'orderNo')} · ${_dash(m, 'table')}',
          sub: '${fmtDateTime(m['editedAt'])} · by ${_dash(m, 'editedBy')}\n${_dash(m, 'whatChanged')}',
          amount: 0,
          tag: switch (_s(m, 'type')) {
            'cancel-kot' => 'KOT cancelled',
            'cancel-item' => 'Item cancelled',
            _ => 'Edited',
          },
          tagColor: _s(m, 'type') == 'edit' ? AppColors.primaryDeep : AppColors.errorDark,
        );
    }
  }

  List<StatItem> _kpis(List<Map<String, dynamic>> rows) {
    switch (widget.kind) {
      case 'happy-hour':
        return [
          StatItem(numQty(_sum(rows, 'quantity')), 'units'),
          StatItem(inr0(_sum(rows, 'normalAmount')), 'normal'),
          StatItem(inr0(_sum(rows, 'amount')), 'charged'),
          StatItem(inr0(_sum(rows, 'saved')), 'saved'),
        ];
      case 'special-offer':
        return [
          StatItem('${rows.length}', 'bills'),
          StatItem('${rows.where((r) => _s(r, 'occasion') == 'birthday').length}', 'birthday'),
          StatItem('${rows.where((r) => _s(r, 'occasion') == 'anniversary').length}', 'anniversary'),
          StatItem(inr0(_sum(rows, 'discount')), 'discount'),
        ];
      case 'discount':
        return [
          StatItem('${rows.length}', 'bills'),
          StatItem(inr0(_sum(rows, 'gross')), 'gross'),
          StatItem(inr0(_sum(rows, 'discountAmount')), 'discount'),
          StatItem(inr0(_sum(rows, 'net')), 'net'),
        ];
      case 'modified-bills':
        return [
          StatItem('${rows.length}', 'changes'),
          StatItem('${{for (final r in rows) _s(r, 'billNo')}.length}', 'bills'),
          StatItem('${{for (final r in rows) _s(r, 'editedBy')}.length}', 'users'),
        ];
      default:
        return [
          StatItem('${rows.length}', 'changes'),
          StatItem('${rows.where((r) => _s(r, 'type') == 'edit').length}', 'edits'),
          StatItem('${rows.where((r) => _s(r, 'type') != 'edit').length}', 'cancels'),
        ];
    }
  }

  // ── actions ────────────────────────────────────────────────────────────────────────────────

  Future<void> _pickPreset(String p) async {
    final n = DateTime.now();
    final today = DateTime(n.year, n.month, n.day);
    DateTimeRange? r;
    switch (p) {
      case 'today':
        r = DateTimeRange(start: today, end: today);
      case 'yesterday':
        final y = today.subtract(const Duration(days: 1));
        r = DateTimeRange(start: y, end: y);
      case '7':
        r = DateTimeRange(start: today.subtract(const Duration(days: 6)), end: today);
      case '30':
        r = DateTimeRange(start: today.subtract(const Duration(days: 29)), end: today);
      case 'month':
        r = DateTimeRange(start: DateTime(today.year, today.month), end: today);
      case 'custom':
        r = await showDateRangePicker(
            context: context, firstDate: DateTime(2023), lastDate: today, initialDateRange: _range);
    }
    if (r == null) return;
    setState(() {
      _range = r!;
      _preset = p;
    });
    _load();
  }

  void _export() {
    final rows = _visible;
    final cols = _cols;
    final csv = buildCsv([for (final c in cols) c.header], [
      for (final m in rows) [for (final c in cols) c.value(m)]
    ]);
    shareCsv(context, '${_title.replaceAll(' ', '_')}_${_d(_range.start)}_to_${_d(_range.end)}', csv);
  }

  void _detail(Map<String, dynamic> m) {
    showAppSheet<void>(
      context: context,
      showDragHandle: true,
      scrollable: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
            Text(_card(m).title, style: AppText.h3),
            const SizedBox(height: 10),
            for (final c in _cols)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(c.header, style: AppText.caption)),
                  const SizedBox(width: 12),
                  Expanded(
                      flex: 2,
                      child: Text(c.value(m),
                          textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w700))),
                ]),
              ),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final rows = _visible;
    final local = _localOptions;
    final hhOffers = widget.kind == 'happy-hour' && _extra['offers'] is List
        ? _maps(_extra['offers'])
        : const <Map<String, dynamic>>[];
    return Scaffold(
      appBar: AppBar(
        title: Text(_title),
        actions: [
          IconButton(tooltip: tr('Export'), icon: const Icon(Icons.file_download_outlined), onPressed: _export),
        ],
      ),
      body: AdaptiveColumn(children: [
        FilterPills<String>(
          items: const [
            FilterPillItem(value: 'today', label: 'Today'),
            FilterPillItem(value: 'yesterday', label: 'Yesterday'),
            FilterPillItem(value: '7', label: 'Last 7 days'),
            FilterPillItem(value: '30', label: 'Last 30 days'),
            FilterPillItem(value: 'month', label: 'This month'),
            FilterPillItem(value: 'custom', label: 'Custom…', icon: Icons.date_range_rounded),
          ],
          selected: _preset,
          onSelect: _pickPreset,
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
          child: Text('${_date({'d': _d(_range.start)}, 'd')} – ${_date({'d': _d(_range.end)}, 'd')}',
              style: AppText.caption),
        ),
        if (_serverOptions.isNotEmpty)
          FilterPills<String>(
            items: [
              FilterPillItem(value: '', label: widget.kind == 'discount' ? 'All types' : 'All occasions'),
              for (final o in _serverOptions) FilterPillItem(value: o.$1, label: o.$2),
            ],
            selected: _serverFilter,
            onSelect: (v) {
              setState(() => _serverFilter = v);
              _load();
            },
          ),
        if (local.isNotEmpty)
          FilterPills<String>(
            items: [
              FilterPillItem(value: '', label: 'All · $_localLabel'),
              for (final o in local) FilterPillItem(value: o.$1, label: o.$2),
            ],
            selected: _localFilter,
            onSelect: (v) => setState(() => _localFilter = v),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
          child: MobileSearchBar(controller: _search, hint: 'Search', onChanged: (_) => setState(() {})),
        ),
        if (!_loading && _error == null)
          Container(
            margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
            decoration: BoxDecoration(color: AppColors.char, borderRadius: BorderRadius.circular(16)),
            child: StatStrip(items: _kpis(rows)),
          ),
        Expanded(
          child: _loading
              ? const ListSkeleton()
              : _error != null
                  ? ErrorState(message: _error!, onRefresh: _load)
                  : rows.isEmpty
                      ? EmptyState(
                          icon: Icons.receipt_long_rounded,
                          title: 'Nothing in this period',
                          subtitle: 'Try another date range or filter.')
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: HeadedList(
                            padding: EdgeInsets.fromLTRB(16, 0, 16, dockClearance(context)),
                            head: [
                              // Web Happy Hour Report "By Offer" summary.
                              if (hhOffers.isNotEmpty) ...[
                                const Text('BY OFFER', style: AppText.label),
                                const SizedBox(height: 4),
                                for (final o in hhOffers)
                                  Card(
                                    child: ListTile(
                                      dense: true,
                                      title: Text(_dash(o, 'offer'), style: AppText.title),
                                      subtitle: Text(
                                          '${numQty(toDouble(o['quantity']))} units · normal ${inr(toDouble(o['normalAmount']))} · charged ${inr(toDouble(o['amount']))}',
                                          style: AppText.caption),
                                      trailing: Text('Saved ${inr(toDouble(o['saved']))}',
                                          style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF6D28D9))),
                                    ),
                                  ),
                                const SizedBox(height: 10),
                                const Text('BILL DETAILS', style: AppText.label),
                                const SizedBox(height: 4),
                              ],
                            ],
                            itemCount: rows.length,
                            itemBuilder: (_, i) => _rowCard(rows[i]),
                          ),
                        ),
        ),
      ]),
    );
  }

  Widget _rowCard(Map<String, dynamic> m) {
    final c = _card(m);
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => _detail(m),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(c.title, style: AppText.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 2),
                Text(c.sub, style: AppText.caption, maxLines: 3, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                      color: c.tagColor.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(8)),
                  child: Text(c.tag,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: c.tagColor)),
                ),
              ]),
            ),
            if (c.amount > 0) ...[
              const SizedBox(width: 8),
              Text(inr(c.amount), style: const TextStyle(fontWeight: FontWeight.w800)),
            ],
          ]),
        ),
      ),
    );
  }
}
