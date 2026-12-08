import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/app_sheet.dart';

const _buckets = [('day', 'Day'), ('month', 'Month'), ('year', 'Year')];
const _measures = [('amount', 'Amount'), ('allowance', 'Discount'), ('net', 'Net')];

/// The restaurant's Day End (web /report/day-end, RestaurantDayEnd.jsx): restaurant and bar only, for
/// the day, the month so far and the financial year so far. The server works every figure out.
/// Locking a day stays on the website.
class RestaurantDayEndScreen extends ConsumerStatefulWidget {
  const RestaurantDayEndScreen({super.key});

  @override
  ConsumerState<RestaurantDayEndScreen> createState() => _RestaurantDayEndScreenState();
}

class _RestaurantDayEndScreenState extends ConsumerState<RestaurantDayEndScreen> {
  String _date = ''; // yyyy-MM-dd; the server requires it
  String _businessDate = '';
  Map<String, dynamic>? _data;
  String? _error;
  bool _loading = true;
  String _span = 'day';
  int _request = 0;

  static String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
  static String _shown(String iso) => iso.split('-').reversed.join('-');

  @override
  void initState() {
    super.initState();
    _start();
  }

  /// The business date until another is picked, as on the website; today if it cannot be read.
  Future<void> _start() async {
    var date = '';
    try {
      final b = await ref.read(restaurantRepoProvider).businessDate();
      final d = '${b['date'] ?? ''}';
      if (d.length >= 10) date = d.substring(0, 10);
    } catch (_) {}
    if (!mounted) return;
    _businessDate = date;
    if (_date.isEmpty) _date = date.isEmpty ? _iso(DateTime.now()) : date;
    await _load();
  }

  Future<void> _load() async {
    if (_date.isEmpty) return;
    final request = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await ref.read(apiClientProvider).get('/api/v1/reports/day-end',
          query: {'date': _date}, decode: (j) => Map<String, dynamic>.from(j as Map));
      if (!mounted || request != _request) return;
      setState(() {
        _data = data;
        _loading = false;
      });
    } catch (e) {
      if (!mounted || request != _request) return;
      setState(() {
        _data = null;
        _error = errorMessage(e);
        _loading = false;
      });
    }
  }

  Future<void> _pick() async {
    final picked = await showDatePicker(
        context: context, initialDate: DateTime.tryParse(_date) ?? DateTime.now(), firstDate: DateTime(2024), lastDate: DateTime(2100));
    if (picked == null) return;
    _date = _iso(picked);
    await _load();
  }

  List<Map<String, dynamic>> get _sections =>
      [for (final s in (_data?['sections'] as List? ?? const [])) Map<String, dynamic>.from(s as Map)];

  num _cell(Object? cells, String bucket, String measure) => (((cells as Map?)?[bucket] as Map?)?[measure] as num?) ?? 0;

  num _dayTotal(String key) {
    for (final s in _sections) {
      if (s['key'] == key) return _cell(s['total'], 'day', 'net');
    }
    return 0;
  }

  /// Each section's rows, then its total.
  List<Map<String, dynamic>> _rows(Map<String, dynamic> section) => [
        for (final r in (section['rows'] as List? ?? const [])) Map<String, dynamic>.from(r as Map),
        {'label': section['totalLabel'], 'cells': section['total'], 'isTotal': true},
      ];

  void _export() {
    final headers = [
      'Section',
      'Description',
      for (final (_, bucket) in _buckets)
        for (final (_, measure) in _measures) '$bucket $measure',
    ];
    final rows = <List<Object?>>[
      for (final s in _sections)
        for (final r in _rows(s))
          [
            s['title'],
            r['label'],
            for (final (b, _) in _buckets)
              for (final (m, _) in _measures) _cell(r['cells'], b, m).toStringAsFixed(2),
          ],
    ];
    shareCsv(context, 'restaurant-day-end-$_date', buildCsv(headers, rows));
  }

  void _receipts(Map<String, dynamic> row) {
    final list = [
      for (final r in (_data?['receipts'] as List? ?? const []))
        if (r is Map && r['method'] == row['method']) r,
    ];
    showAppSheet<void>(
      context: context,
      scrollable: true,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('${row['label']} receipts · ${_shown(_date)}', style: AppText.h3),
            const SizedBox(height: 8),
            if (list.isEmpty) const Text('Nothing was received this way on this day.', style: AppText.caption),
            for (final r in list)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(children: [
                  Expanded(child: Text('${r['billNo'] ?? '—'}', style: AppText.body)),
                  Text(_time(r['at']), style: AppText.caption),
                  const SizedBox(width: 12),
                  Text(inr(r['amount'] as num?), style: AppText.body.copyWith(fontWeight: FontWeight.w700)),
                ]),
              ),
          ]),
        ),
      ),
    );
  }

  static String _time(Object? at) {
    final d = DateTime.tryParse('${at ?? ''}')?.toLocal();
    return d == null ? '' : DateFormat('hh:mm a').format(d);
  }

  Widget _card(String label, num value) => Expanded(
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FittedBox(fit: BoxFit.scaleDown, child: Text(inr(value), style: AppText.h3)),
              Text(label, style: AppText.caption),
            ]),
          ),
        ),
      );

  Widget _numbers(List<String> values, TextStyle style) => Row(children: [
        for (final v in values)
          Expanded(
            child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerRight, child: Text(v, style: style)),
          ),
      ]);

  Widget _line(Map<String, dynamic> row) {
    final strong = row['isTotal'] == true;
    final tappable = row['method'] != null;
    final style = AppText.body.copyWith(fontWeight: strong ? FontWeight.w800 : FontWeight.w600);
    return InkWell(
      onTap: tappable ? () => _receipts(row) : null,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('${row['label']}', style: strong ? style : AppText.body)),
            if (tappable) const Icon(Icons.chevron_right_rounded, size: 18),
          ]),
          const SizedBox(height: 2),
          _numbers([for (final (m, _) in _measures) inr(_cell(row['cells'], _span, m))], style),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final counts = data?['billCount'] as Map?;
    final voidDay = (data?['voids'] as Map?)?['day'] as Map?;
    final fy = (data?['fyYear'] as num?)?.toInt();
    return Scaffold(
      appBar: AppBar(title: const Text('Restaurant Day End'), actions: [
        IconButton(tooltip: tr('Export'), onPressed: data == null || _loading ? null : _export, icon: const Icon(Icons.ios_share_rounded)),
      ]),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 90),
          children: [
            OutlinedButton.icon(
                onPressed: _pick,
                icon: const Icon(Icons.calendar_today_rounded, size: 18),
                label: Text(_date.isEmpty ? 'Pick a date' : _shown(_date))),
            if (_businessDate.isNotEmpty && _date != _businessDate)
              TextButton(
                  onPressed: () {
                    _date = _businessDate;
                    _load();
                  },
                  child: const Text('Back to Business Date')),
            const SizedBox(height: 8),
            if (_loading) const Center(child: Padding(padding: EdgeInsets.all(28), child: CircularProgressIndicator())),
            if (_error != null) ...[
              Text(_error!, style: AppText.body.copyWith(color: AppColors.errorDark)),
              TextButton(onPressed: _load, child: const Text('Try again')),
            ],
            if (!_loading && data != null) ...[
              Row(children: [_card("Day's Sales", _dayTotal('sales')), _card("Day's Taxes", _dayTotal('taxes'))]),
              Row(children: [_card("Day's Billed", _dayTotal('summary')), _card("Day's Collection", _dayTotal('collections'))]),
              if (counts != null)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Text(
                      'Bills: ${counts['day']} today, ${counts['month']} this month, ${counts['year']} in '
                      'FY ${fy == null ? '' : '$fy-${((fy + 1) % 100).toString().padLeft(2, '0')}'}.'
                      '${((voidDay?['count'] as num?) ?? 0) > 0 ? ' Void today: ${voidDay!['count']} (${inr(voidDay['amount'] as num?)}).' : ''}',
                      style: AppText.caption),
                ),
              SegmentedButton<String>(
                segments: [for (final (key, label) in _buckets) ButtonSegment(value: key, label: Text(label))],
                selected: {_span},
                onSelectionChanged: (s) => setState(() => _span = s.first),
              ),
              const SizedBox(height: 10),
              for (final section in _sections)
                Card(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Text('${section['title']}', style: AppText.h3),
                      const SizedBox(height: 6),
                      _numbers([for (final (_, label) in _measures) label], AppText.caption),
                      for (final row in _rows(section)) ...[
                        if (row['isTotal'] == true) const Divider(height: 8),
                        _line(row),
                      ],
                    ]),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
