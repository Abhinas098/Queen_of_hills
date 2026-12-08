/// Three website reports the app did not have: Food / Liquor Billing Register, BOT Register and
/// Online Orders Report.
library;

import 'dart:async';

import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/print_ui.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import 'report_rows.dart';

String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
List<Map<String, dynamic>> _maps(Object? list) => [
      for (final r in (list is List ? list : const []))
        if (r is Map) Map<String, dynamic>.from(r),
    ];
String _when(Object? at, String pattern) {
  final d = DateTime.tryParse('${at ?? ''}')?.toLocal();
  return d == null ? '—' : DateFormat(pattern).format(d);
}

/// Dates, search and loading, the same for the three screens.
abstract class _ReportState<W extends ConsumerStatefulWidget> extends ConsumerState<W> {
  late DateTimeRange range;
  final search = TextEditingController();
  Timer? _wait;
  String term = '';
  Object? data;
  String? error;
  bool loading = true;
  int _request = 0;

  /// Days before today the report opens with.
  int get openingDays => 0;
  Future<Object?> fetch(String from, String to);

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    range = DateTimeRange(start: today.subtract(Duration(days: openingDays)), end: today);
    load();
  }

  @override
  void dispose() {
    _wait?.cancel();
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final request = ++_request;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final d = await fetch(_iso(range.start), _iso(range.end));
      if (!mounted || request != _request) return;
      setState(() {
        data = d;
        loading = false;
      });
    } catch (e) {
      if (!mounted || request != _request) return;
      setState(() {
        data = null;
        error = errorMessage(e);
        loading = false;
      });
    }
  }

  void onSearch(String v) {
    _wait?.cancel();
    _wait = Timer(const Duration(milliseconds: 350), () {
      if (!mounted || v.trim() == term) return;
      term = v.trim();
      load();
    });
  }

  Future<void> _pick() async {
    final picked = await showDateRangePicker(context: context, initialDateRange: range, firstDate: DateTime(2024), lastDate: DateTime(2100));
    if (picked == null) return;
    range = picked;
    await load();
  }

  Widget page({required String title, required String hint, VoidCallback? onExport, List<Widget> filters = const [], required List<Widget> body}) {
    final format = DateFormat('dd/MM/yyyy');
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: [
        IconButton(tooltip: tr('Export'), onPressed: loading || data == null ? null : onExport, icon: const Icon(Icons.ios_share_rounded)),
      ]),
      body: RefreshIndicator(
        onRefresh: load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 90),
          children: [
            OutlinedButton.icon(
                onPressed: _pick,
                icon: const Icon(Icons.date_range_rounded, size: 18),
                label: Text('${format.format(range.start)} to ${format.format(range.end)}')),
            const SizedBox(height: 8),
            SearchField(controller: search, hint: hint, onChanged: onSearch),
            ...filters,
            const SizedBox(height: 8),
            if (loading) const Center(child: Padding(padding: EdgeInsets.all(28), child: CircularProgressIndicator())),
            if (error != null) ...[
              Text(error!, style: AppText.body.copyWith(color: AppColors.errorDark)),
              TextButton(onPressed: load, child: const Text('Try again')),
            ],
            if (!loading && data != null) ...body,
          ],
        ),
      ),
    );
  }

  Widget chips(Map<String, String> options, String selected, ValueChanged<String> onSelected) => SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(children: [
          for (final e in options.entries)
            Padding(
              padding: const EdgeInsets.only(right: 6, top: 6),
              child: ChoiceChip(label: Text(e.value), selected: selected == e.key, onSelected: (_) => onSelected(e.key)),
            ),
        ]),
      );

  static const empty = Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Nothing in this period.', style: AppText.caption)));
}

// ── Food / Liquor Billing Register (web KindBillingRegister.jsx, read only) ──────────────────────

class KindBillingScreen extends ConsumerStatefulWidget {
  /// 'food' or 'bar'.
  final String kind;
  const KindBillingScreen({super.key, required this.kind});

  @override
  ConsumerState<KindBillingScreen> createState() => _KindBillingState();
}

class _KindBillingState extends _ReportState<KindBillingScreen> {
  String _mode = '';

  @override
  Future<Object?> fetch(String from, String to) => ref.read(apiClientProvider).get('/api/v1/reports/billing-register', query: {
        'billKind': widget.kind,
        'dateFrom': from,
        'dateTo': to,
        if (_mode.isNotEmpty) 'paymentMethod': _mode,
        if (term.isNotEmpty) 'search': term,
      }, decode: (j) => _maps(j));

  /// A column for a tax the business does not charge is left out.
  List<ReportCol> get _money {
    final pc = ref.read(currentUserProvider)?.printConfig ?? const {};
    final gst = pc['gstRegistered'] == true;
    final vat = pc['vatRegistered'] == true;
    final food = widget.kind == 'food';
    return [
      const ReportCol('subtotal', 'Net Amount', money: true),
      const ReportCol('discountAmount', 'Discount', money: true),
      if (gst && (food || !vat)) const ReportCol('gstTax', 'GST', money: true),
      if (vat && (!food || !gst)) const ReportCol('vatTax', 'VAT', money: true),
      const ReportCol('serviceCharge', 'Service Chg', money: true),
      const ReportCol('amount', 'Amount', money: true),
    ];
  }

  List<Map<String, dynamic>> get _rows => [
        for (final r in _maps(data))
          {
            ...r,
            'day': '${r['businessDate'] ?? ''}'.isEmpty ? _when(r['date'], 'dd/MM/yyyy') : '${r['businessDate']}'.split('-').reversed.join('/'),
            'mode': r['isProvisional'] == true ? 'PENDING' : '${r['paymentMethod'] ?? ''}'.toUpperCase(),
          },
      ];

  String get _title => widget.kind == 'food' ? 'Food Billing Register' : 'Liquor Billing Register';

  List<ReportCol> get _cols => [
        const ReportCol('billNo', 'Bill No'),
        const ReportCol('day', 'Date'),
        const ReportCol('tableName', 'Table / Room'),
        const ReportCol('custName', 'Guest'),
        const ReportCol('particulars', 'Items'),
        ..._money,
        const ReportCol('mode', 'Payment'),
      ];

  @override
  Widget build(BuildContext context) {
    final rows = data == null ? const <Map<String, dynamic>>[] : _rows;
    final totals = reportTotals(rows, _money);
    return page(
      title: _title,
      hint: 'Bill no, order or table',
      onExport: () => shareCsv(context, '${widget.kind}-billing-register', rows.isEmpty ? '' : reportCsv(rows, _cols, totals)),
      filters: [
        chips(const {'': 'All', 'cash': 'Cash', 'card': 'Card', 'upi': 'UPI', 'split': 'Split', 'btc': 'BTC', 'room': 'Room'}, _mode, (v) {
          _mode = v;
          load();
        }),
      ],
      body: [
        if (rows.isEmpty)
          _ReportState.empty
        else ...[
          ReportRowCard(cols: _money, row: totals, title: 'TOTAL · ${rows.length} bills', strong: true),
          for (final r in rows)
            ReportRowCard(
                cols: _cols,
                row: r,
                title: '${r['billNo']}${r['shared'] == true ? ' · part of ${inr(toDouble(r['billAmount']))}' : ''}'),
        ],
      ],
    );
  }
}

// ── BOT Register (web BotRegister.jsx) ───────────────────────────────────────────────────────────


class BotRegisterScreen extends ConsumerStatefulWidget {
  const BotRegisterScreen({super.key});

  @override
  ConsumerState<BotRegisterScreen> createState() => _BotRegisterState();
}

class _BotRegisterState extends _ReportState<BotRegisterScreen> {
  String _busy = '';

  @override
  Future<Object?> fetch(String from, String to) => ref.read(apiClientProvider).get('/api/v1/tickets/bot-register',
      query: {'dateFrom': from, 'dateTo': to, if (term.isNotEmpty) 'search': term}, decode: (j) => _maps(j));

  static const _cols = [
    ReportCol('botNo', 'BOT No'),
    ReportCol('day', 'Date'),
    ReportCol('tableName', 'Table'),
    ReportCol('area', 'Area'),
    ReportCol('arrival', 'Arrival'),
    ReportCol('departure', 'Departure'),
    ReportCol('particulars', 'Particulars'),
    ReportCol('pax', 'Pax'),
    ReportCol('amount', 'Amount', money: true),
    ReportCol('advance', 'Advance', money: true),
  ];

  List<Map<String, dynamic>> get _rows => [
        for (final r in _maps(data))
          {
            ...r,
            'day': _when(r['date'], 'dd/MM/yyyy'),
            'area': '${r['area'] ?? ''}'.isEmpty ? '${(r['ticket'] as Map?)?['orderType'] ?? ''}' : r['area'],
            'arrival': _when(r['arrivalTime'], 'hh:mm a'),
            'departure': _when(r['departureTime'], 'hh:mm a'),
            'advance': toDouble(r['hoAdvance']) > 0 ? r['hoAdvance'] : null,
            // No status column (bar items are served directly), but a cancelled BOT must still show.
            if (r['status'] == 'cancelled') 'botNo': '${r['botNo']} (Cancelled)',
          },
      ];

  /// Records the reprint, then prints that one ticket (web ticketShared.jsx useTicketReprint).
  Future<void> _reprint(Map<String, dynamic> ticket) async {
    final id = '${ticket['_id']}';
    setState(() => _busy = id);
    try {
      final res = await ref.read(apiClientProvider).dio.post('/api/v1/tickets/$id/reprint');
      final saved = Map<String, dynamic>.from((res.data as Map)['data'] as Map);
      final pc = ref.read(currentUserProvider)?.printConfig ?? const {};
      if (!mounted) return;
      await printReceiptWithFeedback(context, ref, botReprintConfig(saved, pc), okMessage: 'BOT sent to printer');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
    if (mounted) setState(() => _busy = '');
  }

  @override
  Widget build(BuildContext context) {
    final rows = data == null ? const <Map<String, dynamic>>[] : _rows;
    // A cancelled BOT stays listed but counts for nothing; covers are counted once per order.
    final counted = rows.where((r) => r['status'] != 'cancelled').toList();
    final covers = {for (final r in counted) '${(r['ticket'] as Map?)?['order'] ?? (r['ticket'] as Map?)?['_id']}': toDouble(r['pax'])};
    final pax = covers.values.fold<double>(0, (s, v) => s + v).round();
    final amount = counted.fold<double>(0, (s, r) => s + toDouble(r['amount']));
    return page(
      title: 'BOT Register',
      hint: 'BOT no, table or item',
      onExport: () => shareCsv(context, 'bot-register',
          rows.isEmpty ? '' : reportCsv(rows, _cols, {'pax': pax, 'amount': amount})),
      body: [
        Text('${counted.length} BOTs · $pax guests · ${inr(amount)} · average ${inr(counted.isEmpty ? 0 : amount / counted.length)}',
            style: AppText.caption),
        const SizedBox(height: 8),
        if (rows.isEmpty) _ReportState.empty,
        for (final r in rows)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            ReportRowCard(cols: _cols, row: r),
            if (r['status'] != 'cancelled' && r['ticket'] is Map)
              _actions(Map<String, dynamic>.from(r['ticket'] as Map)),
          ]),
      ],
    );
  }

  Widget _actions(Map<String, dynamic> ticket) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Align(
          alignment: Alignment.centerRight,
          child: OutlinedButton.icon(
              onPressed: _busy.isNotEmpty ? null : () => _reprint(ticket),
              icon: const Icon(Icons.print_rounded, size: 16),
              label: const Text('Reprint')),
        ),
      );
}

/// The receipt config of a numbered ticket's reprint (web ticketPrint.js ticketConfig).
Map<String, dynamic> botReprintConfig(Map<String, dynamic> ticket, Map<String, dynamic> printConfig) => {
      'tableName': ticket['tableName'] ?? '',
      'orderNoLabel': '${ticket['orderNo'] ?? ''}'.isEmpty ? '' : '#${ticket['orderNo']}',
      'orderTypeLabel': '${ticket['orderType'] ?? ''}'.replaceAll('-', ' ').toUpperCase(),
      'dateStr': _when(ticket['sentAt'], 'dd/MM/yyyy'),
      'timeStr': _when(ticket['sentAt'], 'hh:mm a'),
      'roomNumber': ticket['roomNumber'] ?? '',
      'waiterName': ticket['waiterName'] ?? '',
      'enteredByName': ticket['sentByName'] ?? '',
      'kotShortNameEnabled': printConfig['kotShortNameEnabled'] == true,
      'compactKot': printConfig['compactKotEnabled'] == true,
      'gstRegistered': false,
      'items': [
        for (final line in _maps(ticket['items']))
          if (toDouble(line['liveQuantity']) > 0)
            {
              'itemId': line['itemId'],
              'name': line['name'],
              'shortName': line['shortName'],
              'rateLabel': line['rateLabel'],
              'selectedUom': line['selectedUom'],
              'note': line['notes'] ?? '',
              'kotStation': line['kotStation'],
              'quantity': line['liveQuantity'],
              'price': 0,
              'lineTotal': 0,
            },
      ],
      'ticketKind': ticket['kind'],
      'ticketNo': ticket['ticketNo'],
      'receiptType': 'latest-kot',
    };

// ── Online Orders Report (web OnlineOrdersReport.jsx) ────────────────────────────────────────────

const _outcomes = {
  'billed': 'Billed',
  'in progress': 'In progress',
  'waiting': 'Waiting',
  'rejected': 'Rejected',
  'expired': 'Not answered',
  'cancelled by platform': 'Cancelled by platform',
  'cancelled after accept': 'Cancelled after accept',
};
const _paymentLabel = {'banktransfer': 'Platform payout (bank transfer)', 'cash': 'Cash', 'upi': 'UPI', 'card': 'Card'};

class OnlineOrdersReportScreen extends ConsumerStatefulWidget {
  const OnlineOrdersReportScreen({super.key});

  @override
  ConsumerState<OnlineOrdersReportScreen> createState() => _OnlineReportState();
}

class _OnlineReportState extends _ReportState<OnlineOrdersReportScreen> {
  String _source = 'all';
  String _outcome = 'all';
  String _tab = 'orders';

  @override
  int get openingDays => 6;

  @override
  Future<Object?> fetch(String from, String to) => ref.read(apiClientProvider).get('/api/v1/online-orders/report',
      query: {'dateFrom': from, 'dateTo': to, 'source': _source}, decode: (j) => Map<String, dynamic>.from(j as Map));

  /// Search and outcome filter what is already loaded, as on the website.
  @override
  void onSearch(String v) => setState(() => term = v.trim());

  static const _cols = [
    ReportCol('orderNo', 'Order No'),
    ReportCol('received', 'Received'),
    ReportCol('source', 'Source'),
    ReportCol('externalId', 'Platform Order Id'),
    ReportCol('outcomeLabel', 'Outcome'),
    ReportCol('customer', 'Customer'),
    ReportCol('itemCount', 'Items'),
    ReportCol('total', 'Order Value', money: true),
    ReportCol('billNo', 'Bill No'),
    ReportCol('billTotal', 'Bill Total', money: true),
    ReportCol('payment', 'Payment'),
    ReportCol('responseSeconds', 'Answered In (s)'),
    ReportCol('reason', 'Note'),
  ];

  List<Map<String, dynamic>> _rows(Map d) {
    final needle = term.toLowerCase();
    return [
      for (final r in _maps(d['rows']))
        if ((_outcome == 'all' || r['outcome'] == _outcome) &&
            (needle.isEmpty ||
                ['orderNo', 'externalId', 'customer', 'source', 'billNo', 'reason'].any((k) => '${r[k] ?? ''}'.toLowerCase().contains(needle))))
          {
            ...r,
            'received': _when(r['receivedAt'], 'dd MMM yyyy, hh:mm a'),
            'outcomeLabel': _outcomes['${r['outcome']}'] ?? '${r['outcome']}',
            'payment': _paymentLabel['${r['paymentMethod']}'] ?? '${r['paymentMethod'] ?? ''}',
          },
    ];
  }

  Widget _panel(String title, List<(String, String)> lines) => Card(
        margin: const EdgeInsets.only(bottom: 8),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(title, style: AppText.h3),
            const SizedBox(height: 4),
            if (lines.isEmpty) const Text('Nothing in this period.', style: AppText.caption),
            for (final (label, value) in lines)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(label, style: AppText.body)),
                  const SizedBox(width: 10),
                  Flexible(child: Text(value, textAlign: TextAlign.right, style: AppText.body.copyWith(fontWeight: FontWeight.w700))),
                ]),
              ),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final d = data is Map ? data as Map : const {};
    final rows = _rows(d);
    final s = d['summary'] as Map? ?? const {};
    num n(Object? v) => v is num ? v : 0;
    return page(
      title: 'Online Orders Report',
      hint: 'Order no, customer, bill no',
      onExport: () => shareCsv(context, 'online-orders-report',
          rows.isEmpty ? '' : reportCsv(rows, _cols, reportTotals(rows, _cols))),
      filters: [
        chips(const {'all': 'All apps', 'Zomato': 'Zomato', 'Swiggy': 'Swiggy'}, _source, (v) {
          _source = v;
          load();
        }),
        chips({'all': 'All outcomes', ..._outcomes}, _outcome, (v) => setState(() => _outcome = v)),
        chips(const {'orders': 'Orders', 'summary': 'Summary'}, _tab, (v) => setState(() => _tab = v)),
      ],
      body: [
        _panel('Totals', [
          ('Received', '${n(s['received'])}'),
          ('Accepted', '${n(s['accepted'])} (${n(s['acceptanceRate'])}%)'),
          ('Rejected · not answered · cancelled',
              '${n(s['rejected'])} · ${n(s['expired'])} · ${n(s['cancelledByPlatform']) + n(s['cancelledAfterAccept'])}'),
          ('Avg. answer time', n(s['avgResponseSeconds']) > 0 ? '${n(s['avgResponseSeconds'])} s' : '—'),
          ('Billed orders', '${n(s['billed'])} (${n(s['inProgress'])} in progress)'),
          ('Billed total', inr(n(s['billedTotal']))),
          ('Items value', inr(n(s['itemsValue']))),
          ('Tax on bills', inr(n(s['taxCollected']))),
        ]),
        if (_tab == 'orders') ...[
          if (rows.isEmpty) _ReportState.empty,
          for (final r in rows) ReportRowCard(cols: _cols, row: r),
        ] else ...[
          _panel('By source', [
            for (final r in _maps(d['bySource']))
              ('${r['source']} · ${r['received']} orders · ${r['acceptanceRate']}% accepted', inr(n(r['billedTotal']))),
          ]),
          _panel('By day', [
            for (final r in _maps(d['byDay'])) ('${r['date']} · ${r['received']} orders, ${r['billed']} billed', inr(n(r['billedTotal']))),
          ]),
          _panel('Payments', [
            for (final e in (d['payments'] as Map? ?? const {}).entries) (_paymentLabel['${e.key}'] ?? '${e.key}', inr(n(e.value))),
          ]),
          _panel('Top items', [for (final r in _maps(d['topItems'])) ('${r['quantity']}× ${r['name']}', inr(n(r['value'])))]),
          _panel('Reasons for rejecting', [for (final r in _maps(d['rejectReasons'])) ('${r['reason']}', '${r['count']}')]),
        ],
      ],
    );
  }
}

// ── All Item Sales, item by item (web itemSalesSummary.js) ───────────────────────────────────────

/// 75 rather than 75.0, as the website writes it.
num _plain(num v) => v == v.roundToDouble() ? v.round() : v;

/// One row per item and category from the report's bill lines, the biggest sale first.
List<Map<String, dynamic>> summariseItemSales(List<Map<String, dynamic>> lines) {
  final items = <String, Map<String, dynamic>>{};
  final bills = <String, Set<Object?>>{};
  for (final line in lines) {
    final label = '${line['categoryLabel'] ?? ''}';
    final category = label == 'all' ? '' : label;
    final name = '${line['particular'] ?? ''}';
    final key = '${name.trim().toLowerCase()}|${category.toLowerCase()}';
    final item = items.putIfAbsent(
        key,
        () => {
              'particular': name.isEmpty ? '—' : name,
              'category': category.isEmpty ? '—' : category,
              'quantity': 0.0,
              'amount': 0.0,
            });
    item['quantity'] = (item['quantity'] as double) + toDouble(line['quantity']);
    item['amount'] = (item['amount'] as double) + toDouble(line['lineTotal']);
    bills.putIfAbsent(key, () => {}).add(line['txId']);
  }
  final total = items.values.fold<double>(0, (s, i) => s + (i['amount'] as double));
  final out = [
    for (final e in items.entries)
      () {
        final quantity = e.value['quantity'] as double;
        final amount = e.value['amount'] as double;
        final rounded = (quantity * 1000).round() / 1000;
        return <String, dynamic>{
          ...e.value,
          'quantity': _plain(rounded),
          'amount': (amount * 100).round() / 100,
          'bills': bills[e.key]!.length,
          'avgRate': quantity > 0 ? (amount / quantity * 100).round() / 100 : 0,
          'share': '${_plain(total > 0 ? (amount / total * 1000).round() / 10 : 0)}%',
        };
      }(),
  ];
  out.sort((a, b) {
    final byAmount = (b['amount'] as num).compareTo(a['amount'] as num);
    return byAmount != 0 ? byAmount : '${a['particular']}'.compareTo('${b['particular']}');
  });
  return out;
}

class ItemWiseSalesScreen extends StatelessWidget {
  final List<Map<String, dynamic>> lines;
  const ItemWiseSalesScreen({super.key, required this.lines});

  static const _cols = [
    ReportCol('particular', 'Item'),
    ReportCol('category', 'Category'),
    ReportCol('quantity', 'Qty Sold'),
    ReportCol('bills', 'Bills'),
    ReportCol('avgRate', 'Avg Rate', money: true),
    ReportCol('amount', 'Amount', money: true),
    ReportCol('share', 'Share'),
  ];

  @override
  Widget build(BuildContext context) {
    final rows = summariseItemSales(lines);
    final total = rows.fold<double>(0, (s, r) => s + toDouble(r['amount']));
    return Scaffold(
      appBar: AppBar(title: const Text('Item Wise Sales'), actions: [
        IconButton(
            tooltip: tr('Export'),
            onPressed: () => shareCsv(context, 'item-wise-sales', rows.isEmpty ? '' : reportCsv(rows, _cols, {'amount': total})),
            icon: const Icon(Icons.ios_share_rounded)),
      ]),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(14), children: [
          Text('${rows.length} items · ${inr(total)}', style: AppText.caption),
          const SizedBox(height: 8),
          for (final r in rows) ReportRowCard(cols: _cols, row: r),
        ]),
      ),
    );
  }
}
