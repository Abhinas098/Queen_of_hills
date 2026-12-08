import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/memo.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/headed_list.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../reports/presentation/report_send_sheet.dart';

/// Web inventory "Spoilage Report" tab (SpoilageReportTab.jsx, ledger tenants only): every
/// Return / Spoilage entry with Date / Item / Section / Type / Qty / Amount excl. + incl. GST,
/// filters (date range, item, type), a Total Value footer, export and send.
class SpoilageReportScreen extends ConsumerStatefulWidget {
  const SpoilageReportScreen({super.key});

  @override
  ConsumerState<SpoilageReportScreen> createState() => _SpoilageReportScreenState();
}

class _SpoilageReportScreenState extends ConsumerState<SpoilageReportScreen> {
  List<Map<String, dynamic>> _rows = [];
  bool _loading = true;
  String? _error;
  String _from = '';
  String _to = '';
  String _item = '';
  String _type = ''; // '' | 'return' | 'spoilage'

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await ref.read(restaurantRepoProvider).returnSpoilage();
      if (mounted) setState(() => _rows = r);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _day(Map<String, dynamic> r) {
    final v = (r['date'] ?? '').toString();
    return v.length >= 10 ? v.substring(0, 10) : v;
  }

  final _filteredMemo = Memo<List<Map<String, dynamic>>>();
  List<Map<String, dynamic>> get _filtered => _filteredMemo(
      [_rows, _from, _to, _item, _type],
      () => [
            for (final r in _rows)
              if ((_from.isEmpty || _day(r).compareTo(_from) >= 0) &&
                  (_to.isEmpty || _day(r).compareTo(_to) <= 0) &&
                  (_item.isEmpty || (r['itemName'] ?? '').toString() == _item) &&
                  (_type.isEmpty || (r['type'] ?? '').toString() == _type))
                r
          ]);

  /// Web: value = quantity × rate (excl.), × (1 + gst%) for incl.; a row without a rate counts 0.
  double _excl(Map<String, dynamic> r) =>
      r['rate'] == null ? 0 : toDouble(r['quantity']) * toDouble(r['rate']);
  double _incl(Map<String, dynamic> r) => r['rate'] == null
      ? 0
      : toDouble(r['quantity']) * toDouble(r['rate']) * (1 + toDouble(r['gstRate']) / 100);

  List<String> get _headers =>
      ['Date', 'Item Name', 'Section', 'Type', 'Returned/Spoilage', 'Amount Excl. GST', 'Amount Incl. GST'];

  List<List<Object?>> _tableRows() => [
        for (final r in _filtered)
          [
            _day(r),
            (r['itemName'] ?? '').toString(),
            (r['fromLocation'] ?? r['section'] ?? '').toString(),
            (r['type'] ?? '').toString() == 'return' ? 'Return' : 'Spoilage',
            '${numQty(toDouble(r['quantity']))} ${(r['unit'] ?? '').toString()}'.trim(),
            r['rate'] == null ? '—' : _excl(r).toStringAsFixed(2),
            r['rate'] == null ? '—' : _incl(r).toStringAsFixed(2),
          ]
      ];

  List<Object?> _totals() => [
        '', '', '', 'Total Value', '',
        _filtered.fold<double>(0, (s, r) => s + _excl(r)).toStringAsFixed(2),
        _filtered.fold<double>(0, (s, r) => s + _incl(r)).toStringAsFixed(2),
      ];

  String get _range => _from.isEmpty && _to.isEmpty
      ? 'Date Range: All'
      : 'Date Range: ${_from.isEmpty ? '—' : _from} to ${_to.isEmpty ? '—' : _to}';

  Future<void> _pick(bool from) async {
    final now = DateTime.now();
    final cur = DateTime.tryParse(from ? _from : _to) ?? now;
    final d = await showDatePicker(
        context: context, initialDate: cur, firstDate: DateTime(now.year - 3), lastDate: DateTime(now.year + 1));
    if (d == null) return;
    setState(() => from ? _from = dayStr(d) : _to = dayStr(d));
  }

  @override
  Widget build(BuildContext context) {
    final list = _filtered;
    final items = ({for (final r in _rows) (r['itemName'] ?? '').toString()}..remove('')).toList()..sort();
    final pc = ref.watch(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: const Text('Spoilage Report'),
        actions: [
          if (reportSendEnabled(pc))
            IconButton(
                tooltip: tr('Send report'),
                icon: const Icon(Icons.send_rounded),
                onPressed: list.isEmpty
                    ? null
                    : () => showReportSendSheet(context, ref,
                        title: 'Spoilage Report',
                        table: ReportTable(
                            title: 'Spoilage Report',
                            subtitle: _range,
                            headers: _headers,
                            rows: _tableRows(),
                            totals: _totals()))),
          IconButton(
              tooltip: tr('Export CSV'),
              icon: const Icon(Icons.download_rounded),
              onPressed: list.isEmpty
                  ? null
                  : () => shareCsv(
                      context,
                      'spoilage-report${_from.isEmpty ? '' : '-$_from'}${_to.isEmpty ? '' : '-to-$_to'}.csv',
                      buildCsv(_headers, _tableRows(), totals: _totals()))),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRefresh: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: HeadedList(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), head: [
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      ActionChip(
                          avatar: const Icon(Icons.event_rounded, size: 16),
                          label: Text(_from.isEmpty ? 'From date' : _from),
                          onPressed: () => _pick(true)),
                      ActionChip(
                          avatar: const Icon(Icons.event_rounded, size: 16),
                          label: Text(_to.isEmpty ? 'To date' : _to),
                          onPressed: () => _pick(false)),
                      if (_from.isNotEmpty || _to.isNotEmpty || _item.isNotEmpty || _type.isNotEmpty)
                        ActionChip(
                            avatar: const Icon(Icons.close_rounded, size: 16),
                            label: const Text('Clear'),
                            onPressed: () => setState(() {
                                  _from = _to = _item = _type = '';
                                })),
                    ]),
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: items.contains(_item) ? _item : null,
                          isExpanded: true,
                          hint: const Text('All items'),
                          items: [for (final i in items) DropdownMenuItem(value: i, child: Text(i))],
                          onChanged: (v) => setState(() => _item = v ?? ''),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _type.isEmpty ? null : _type,
                          isExpanded: true,
                          hint: const Text('All types'),
                          items: const [
                            DropdownMenuItem(value: 'return', child: Text('Return')),
                            DropdownMenuItem(value: 'spoilage', child: Text('Spoilage')),
                          ],
                          onChanged: (v) => setState(() => _type = v ?? ''),
                        ),
                      ),
                    ]),
                    const SizedBox(height: 12),
                    if (list.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 48),
                        child: Center(child: Text('No returns or spoilage recorded.', style: AppText.bodySm)),
                      ),
                  ], itemCount: list.length, itemBuilder: (_, i) {
                    final r = list[i];
                    return Card(
                          child: ListTile(
                            title: Text((r['itemName'] ?? '').toString(),
                                style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text(
                                [
                                  _day(r),
                                  (r['fromLocation'] ?? '').toString(),
                                  '${numQty(toDouble(r['quantity']))} ${(r['unit'] ?? '').toString()}'.trim(),
                                  if ((r['reason'] ?? '').toString().isNotEmpty) (r['reason']).toString(),
                                ].where((x) => x.trim().isNotEmpty).join(' · '),
                                style: AppText.caption),
                            trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text((r['type'] ?? '').toString() == 'return' ? 'Return' : 'Spoilage',
                                      style: TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w800,
                                          color: (r['type'] ?? '').toString() == 'return'
                                              ? AppColors.info
                                              : AppColors.errorDark)),
                                  Text(r['rate'] == null ? '—' : inr(_incl(r)),
                                      style: const TextStyle(fontWeight: FontWeight.w800)),
                                ]),
                          ),
                        );
                  }, tail: [
                    if (list.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppColors.line)),
                        child: Column(children: [
                          Row(children: [
                            const Expanded(child: Text('Total Value (excl. GST)')),
                            Text(inr(list.fold<double>(0, (s, r) => s + _excl(r))),
                                style: const TextStyle(fontWeight: FontWeight.w800)),
                          ]),
                          const SizedBox(height: 4),
                          Row(children: [
                            const Expanded(child: Text('Total Value (incl. GST)')),
                            Text(inr(list.fold<double>(0, (s, r) => s + _incl(r))),
                                style: const TextStyle(fontWeight: FontWeight.w900)),
                          ]),
                        ]),
                      ),
                    ],
                  ]),
                ),
    );
  }
}
