import 'dart:async';

import 'package:dio/dio.dart';
import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/fields.dart';
import 'report_rows.dart';

// The website's columns (views/hotel/reports/GstReports.jsx, COLS).
const _taxCols = [
  ReportCol('taxable', 'Taxable Amount', money: true),
  ReportCol('igst', 'IGST', money: true),
  ReportCol('cgst', 'CGST', money: true),
  ReportCol('sgst', 'SGST/UTGST', money: true),
  ReportCol('cess', 'Cess', money: true),
  ReportCol('tax', 'Tax Amount', money: true),
];
const _invoice = ReportCol('invoice', 'Invoice Amount', money: true);
const _voucher = [ReportCol('vchType', 'Vch Type'), ReportCol('billNo', 'Vch No.')];
const _nilCols = [
  ReportCol('nil', 'Nil Rated', money: true),
  ReportCol('exempt', 'Exempted', money: true),
  ReportCol('nonGst', 'Non-GST', money: true),
];
const Map<String, List<ReportCol>> gstColumns = {
  'b2b': [
    ReportCol('gstin', 'GSTIN/UIN of Recipient'),
    ReportCol('partyName', 'Party Name'),
    ReportCol('count', 'Voucher Count', count: true),
    ..._taxCols,
    _invoice,
  ],
  'b2c': [ReportCol('particulars', 'Particulars (State - Rate)'), ..._taxCols, _invoice],
  'b2bDetail': [
    ReportCol('gstin', 'GST No'),
    ReportCol('partyName', 'Party Name'),
    ReportCol('vchType', 'Vch Type'),
    ReportCol('billNo', 'Bill No'),
    ReportCol('dateFmt', 'Bill Date'),
    ReportCol('taxable', 'Taxable Amount', money: true),
    ReportCol('cgst', 'CGST', money: true),
    ReportCol('sgst', 'SGST/UTGST', money: true),
    ReportCol('tax', 'Tax Amount', money: true),
    _invoice,
  ],
  'b2cDetail': [ReportCol('dateFmt', 'Date'), ReportCol('partyName', 'Particulars (Party)'), ..._voucher, ..._taxCols, _invoice],
  'nil': [ReportCol('label', 'Particulars'), ..._nilCols],
  'nilDetail': [ReportCol('dateFmt', 'Date'), ReportCol('partyName', 'Particulars (Party)'), ..._voucher, ..._nilCols, _invoice],
  'hsn': [
    ReportCol('hsn', 'HSN/SAC'),
    ReportCol('section', 'Supplies'),
    ReportCol('uqc', 'UQC'),
    ReportCol('qtyFmt', 'Quantity'),
    ReportCol('total', 'Total Amount', money: true),
    ReportCol('rateFmt', 'Tax Rate'),
    ..._taxCols,
  ],
  'docs': [
    ReportCol('vchType', 'Nature of Document'),
    ReportCol('from', 'Vch No. From'),
    ReportCol('to', 'Vch No. To'),
    ReportCol('count', 'Voucher Count', count: true),
    ReportCol('cancelled', 'Cancelled', count: true),
    ReportCol('net', 'Nett Issued', count: true),
  ],
};

const _tabs = [
  ('b2b', 'B2B Invoices'),
  ('b2bv', 'B2B Vouchers'),
  ('b2c', 'B2C Invoices'),
  ('nil', 'Nil Rated Invoices'),
  ('hsn', 'HSN/SAC Summary'),
  ('docs', 'Document Summary'),
];

/// A long period reads many bills, so these calls may take longer than the app's usual limit.
const _slow = Duration(seconds: 120);
const _pageSize = 50;

String _dmy(String iso) => iso.split('-').reversed.join('-');
List<Map<String, dynamic>> _maps(Object? list) => [
      for (final r in (list is List ? list : const []))
        if (r is Map) Map<String, dynamic>.from(r),
    ];
Map<String, dynamic> _dated(Map<String, dynamic> d) => {...d, 'dateFmt': _dmy('${d['date'] ?? ''}')};

Future<Map<String, dynamic>> _read(WidgetRef ref, String path, Map<String, dynamic> query) async {
  try {
    final res = await ref
        .read(apiClientProvider)
        .dio
        .get('/api/v1/reports/gst/$path', queryParameters: query, options: Options(receiveTimeout: _slow));
    return Map<String, dynamic>.from(res.data as Map);
  } on DioException catch (e) {
    throw ApiException.fromDio(e);
  }
}

/// Restaurant GST reports (web /report/gst): restaurant bills only, the same six reports, filters and
/// drill-downs as the website.
class RestaurantGstScreen extends ConsumerStatefulWidget {
  const RestaurantGstScreen({super.key});

  @override
  ConsumerState<RestaurantGstScreen> createState() => _RestaurantGstScreenState();
}

class _RestaurantGstScreenState extends ConsumerState<RestaurantGstScreen> {
  late DateTimeRange _range;
  Map<String, dynamic>? _data;
  String? _error;
  bool _loading = true;
  int _request = 0;
  String _tab = 'b2b';
  String _vchType = '';
  String _party = '';
  final _search = TextEditingController();
  Timer? _wait;

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _range = DateTimeRange(start: DateTime(now.year, now.month), end: DateTime(now.year, now.month, now.day));
    _load();
  }

  @override
  void dispose() {
    _wait?.cancel();
    _search.dispose();
    super.dispose();
  }

  Map<String, dynamic> get _query {
    final f = DateFormat('yyyy-MM-dd');
    return {
      'dateFrom': f.format(_range.start),
      'dateTo': f.format(_range.end),
      if (_party.isNotEmpty) 'party': _party,
      if (_vchType.isNotEmpty) 'vchType': _vchType,
    };
  }

  Future<void> _load({bool fresh = false}) async {
    final request = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _read(ref, 'summary', {..._query, if (fresh) 'fresh': 1});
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
    final picked = await showDateRangePicker(context: context, initialDateRange: _range, firstDate: DateTime(2024), lastDate: DateTime(2100));
    if (picked == null) return;
    _range = picked;
    await _load();
  }

  void _today() {
    final now = DateTime.now();
    final day = DateTime(now.year, now.month, now.day);
    _range = DateTimeRange(start: day, end: day);
    _load();
  }

  void _onSearch(String v) {
    _wait?.cancel();
    _wait = Timer(const Duration(milliseconds: 400), () {
      if (!mounted || v.trim() == _party) return;
      _party = v.trim();
      _load();
    });
  }

  String get _stateLabel {
    final name = '${(_data?['company'] as Map?)?['stateName'] ?? ''}';
    return name.isEmpty ? 'Local' : name;
  }

  List<Map<String, dynamic>> _rows(String tab) {
    final data = _data;
    if (data == null) return const [];
    switch (tab) {
      case 'b2b':
        return _maps(data['b2b']);
      case 'b2c':
        return [for (final r in _maps(data['b2cSummary'])) {...r, 'particulars': '$_stateLabel - ${r['rate']}%'}];
      case 'nil':
        return _maps(data['nilSummary']);
      case 'hsn':
        final hsn = data['hsn'] as Map?;
        return [
          for (final (key, label) in const [('B2B', 'B2B Supplies'), ('B2C', 'B2C Supplies')])
            for (final r in _maps(hsn?[key]))
              {...r, 'section': label, 'qtyFmt': (r['qty'] ?? 0) == 0 ? '' : '${r['qty']}', 'rateFmt': '${r['rate']}%'},
        ];
      default:
        return _maps(data['docs']);
    }
  }

  void _drill(Map<String, dynamic> r) {
    final (kind, key, label) = switch (_tab) {
      'b2b' => ('b2b', '${r['gstin']}', '${r['partyName']}'),
      'b2c' => ('b2c', '${r['rate']}', '$_stateLabel (${r['rate']}%)'),
      _ => ('nil', '${r['key']}', '${r['label']}'),
    };
    Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => Scaffold(
              appBar: AppBar(title: Text(label, overflow: TextOverflow.ellipsis)),
              body: SafeArea(child: _GstVouchers(kind: kind, voucherKey: key, query: _query)),
            )));
  }

  void _export() {
    final cols = gstColumns[_tab]!;
    final rows = _rows(_tab);
    shareCsv(context, 'restaurant-gst-$_tab-${_query['dateFrom']}-to-${_query['dateTo']}',
        rows.isEmpty ? '' : reportCsv(rows, cols, reportTotals(rows, cols)));
  }

  Widget _summaryBody() {
    final cols = gstColumns[_tab]!;
    final rows = _rows(_tab);
    if (rows.isEmpty) return const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Nothing in this period.', style: AppText.caption)));
    final drillable = _tab == 'b2b' || _tab == 'b2c' || _tab == 'nil';
    final totals = reportTotals(rows, cols);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final r in rows) ReportRowCard(cols: cols, row: r, onTap: drillable ? () => _drill(r) : null),
      ReportRowCard(cols: [for (final c in cols) if (totals.containsKey(c.key)) c], row: totals, title: 'TOTAL', strong: true),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final format = DateFormat('dd/MM/yyyy');
    final data = _data;
    final registered = data?['gstRegistered'] != false;
    final company = data?['company'] as Map?;
    final vchTypes = [for (final v in (data?['vchTypes'] as List? ?? const [])) '$v'];
    return Scaffold(
      appBar: AppBar(title: const Text('Restaurant GST Report'), actions: [
        IconButton(tooltip: tr('Refresh'), onPressed: () => _load(fresh: true), icon: const Icon(Icons.refresh_rounded)),
        if (_tab != 'b2bv')
          IconButton(tooltip: tr('Export'), onPressed: data == null || _loading ? null : _export, icon: const Icon(Icons.ios_share_rounded)),
      ]),
      body: RefreshIndicator(
        onRefresh: () => _load(fresh: true),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 90),
          children: [
            Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                    onPressed: _pick,
                    icon: const Icon(Icons.date_range_rounded, size: 18),
                    label: FittedBox(child: Text('${format.format(_range.start)} to ${format.format(_range.end)}'))),
              ),
              TextButton(onPressed: _today, child: const Text('Today')),
            ]),
            const SizedBox(height: 8),
            SearchField(controller: _search, hint: 'Search party', onChanged: _onSearch),
            const SizedBox(height: 8),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                for (final (key, label) in _tabs)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(label: Text(label), selected: _tab == key, onSelected: (_) => setState(() => _tab = key)),
                  ),
              ]),
            ),
            if (vchTypes.length > 1 || _vchType.isNotEmpty)
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(children: [
                  for (final v in ['', ...vchTypes])
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: FilterChip(
                          label: Text(v.isEmpty ? 'All types' : v),
                          selected: _vchType == v,
                          onSelected: (_) {
                            _vchType = v;
                            _load();
                          }),
                    ),
                ]),
              ),
            if (company != null && '${company['gstin'] ?? ''}'.isNotEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Text('${company['name']} · GSTIN ${company['gstin']}', style: AppText.caption),
              ),
            const SizedBox(height: 6),
            if (_loading) const Center(child: Padding(padding: EdgeInsets.all(28), child: CircularProgressIndicator())),
            if (_error != null) ...[
              Text(_error!, style: AppText.body.copyWith(color: AppColors.errorDark)),
              TextButton(onPressed: _load, child: const Text('Try again')),
            ],
            if (!_loading && data != null && !registered)
              const Text('This company is not GST registered, so it has no GST reports.', style: AppText.body),
            if (!_loading && data != null && registered)
              _tab == 'b2bv'
                  ? _GstVouchers(key: ValueKey('$_query'), kind: 'b2b', voucherKey: 'all', query: _query, embedded: true)
                  : _summaryBody(),
          ],
        ),
      ),
    );
  }
}

/// One drill-down (or every B2B voucher): the server sends it page by page.
class _GstVouchers extends ConsumerStatefulWidget {
  final String kind;
  final String voucherKey;
  final Map<String, dynamic> query;
  /// Inside the report's own list, which already scrolls.
  final bool embedded;
  const _GstVouchers({super.key, required this.kind, required this.voucherKey, required this.query, this.embedded = false});

  @override
  ConsumerState<_GstVouchers> createState() => _GstVouchersState();
}

class _GstVouchersState extends ConsumerState<_GstVouchers> {
  final List<Map<String, dynamic>> _list = [];
  Map<String, dynamic> _totals = const {};
  int _total = 0;
  int _page = 0;
  bool _busy = false;
  String? _error;

  List<ReportCol> get _cols => gstColumns['${widget.kind}Detail']!;

  @override
  void initState() {
    super.initState();
    _more();
  }

  Future<Map<String, dynamic>> _fetch(int page, int limit) =>
      _read(ref, 'details', {...widget.query, 'kind': widget.kind, 'key': widget.voucherKey, 'page': page, 'limit': limit});

  Future<void> _more() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await _fetch(_page, _pageSize);
      if (!mounted) return;
      setState(() {
        _list.addAll(_maps(res['rows']).map(_dated));
        _total = (res['total'] as num?)?.toInt() ?? _list.length;
        _totals = res['totals'] is Map ? Map<String, dynamic>.from(res['totals'] as Map) : const {};
        _page++;
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = errorMessage(e);
        _busy = false;
      });
    }
  }

  /// Every page, not only what is on screen.
  Future<void> _export() async {
    try {
      final rows = _maps((await _fetch(0, 0))['rows']).map(_dated).toList();
      if (!mounted) return;
      await shareCsv(context, 'restaurant-gst-${widget.kind}-vouchers-${widget.query['dateFrom']}-to-${widget.query['dateTo']}',
          rows.isEmpty ? '' : reportCsv(rows, _cols, _totals));
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final children = <Widget>[
      if (_list.isNotEmpty)
        Row(children: [
          Expanded(child: Text('$_total voucher${_total == 1 ? '' : 's'}', style: AppText.caption)),
          TextButton.icon(onPressed: _export, icon: const Icon(Icons.ios_share_rounded, size: 16), label: const Text('Export')),
        ]),
      for (final r in _list) ReportRowCard(cols: _cols, row: r),
      if (_list.isNotEmpty)
        ReportRowCard(cols: [for (final c in _cols) if (_totals.containsKey(c.key)) c], row: _totals, title: 'TOTAL', strong: true),
      if (_busy) const Center(child: Padding(padding: EdgeInsets.all(20), child: CircularProgressIndicator())),
      if (_error != null) Text(_error!, style: AppText.body.copyWith(color: AppColors.errorDark)),
      if (!_busy && _error == null && _list.isEmpty)
        const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Nothing in this period.', style: AppText.caption))),
      if (!_busy && (_error != null || _list.length < _total))
        TextButton(onPressed: _more, child: Text(_error != null ? 'Try again' : 'Load more (${_total - _list.length})')),
    ];
    return widget.embedded
        ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children)
        : ListView(padding: const EdgeInsets.all(14), children: children);
  }
}
