import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/print/print_service.dart';
import '../../../core/print/print_ui.dart';
import '../data/register_receipt.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/memo.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../kitchen/data/ops_models.dart';
import '../../tables/data/table_models.dart';
import 'bill_edit_sheet.dart';
import '../data/bill_rules.dart';
import 'settle_sheet.dart';
import 'remark_dialog.dart';
import 'report_send_sheet.dart';
import 'select_all_bar.dart';
import '../data/billing_export.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Billing Register: date + method filters, settle pending (BTC), edit,
/// void (bill-cancel-access), mark reprint.
class BillingRegisterScreen extends ConsumerStatefulWidget {
  const BillingRegisterScreen({super.key});

  @override
  ConsumerState<BillingRegisterScreen> createState() =>
      _BillingRegisterScreenState();
}

class _BillingRegisterScreenState
    extends ConsumerState<BillingRegisterScreen> {
  final _search = TextEditingController();
  String _method = 'All';
  String _orderType = 'All';
  bool _discOnly = false;
  DateTime _from = DateTime.now();
  DateTime _to = DateTime.now();
  bool _noDates = false; // web Reset → From/To empty → whole register
  List<PosTransaction> _bills = [];
  bool _loading = true;
  String? _error;

  /// Ticked bill ids (web row checkboxes). Export, Send and bulk E-Invoice act on these only;
  /// like web, changing the search, a filter or the dates clears them.
  final Set<String> _selected = {};
  String _lastQuery = '';

  List<PosTransaction> get _picked =>
      _visible.where((b) => _selected.contains(b.id)).toList();

  void _filter(VoidCallback change) => setState(() {
        change();
        _selected.clear();
      });

  @override
  void initState() {
    super.initState();
    _search.addListener(() => setState(() {
          // the listener also fires on cursor moves — only a changed query clears the ticks
          if (_search.text != _lastQuery) {
            _lastQuery = _search.text;
            _selected.clear();
          }
        }));
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  String _cashier = '';
  String _settle = 'All'; // All | Settled | Pending
  /// Web guestTypeFilter (server rule): In-House = the bill is tagged to a hotel room.
  String _guest = 'All'; // All | In-House | Walk-in
  /// Web einvoiceFilter (utils/einvoiceFilter.js), shown only when the tenant has e-invoicing on.
  String _einv = 'all'; // all | related | generated | pending
  /// Web Year / Month selects — picking one sets the date range (a year, or that month of it).
  String _year = '';
  String _month = '';

  static const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  bool _guestHit(PosTransaction b, String g) =>
      g == 'All' || (g == 'In-House' ? b.hotelRoomNumber.trim().isNotEmpty : b.hotelRoomNumber.trim().isEmpty);

  /// Web matchesEinvoiceFilter.
  bool _einvHit(PosTransaction b, String f) {
    if (f == 'all') return true;
    final generated = b.einvoiceStatus == 'generated';
    final cancelled = b.einvoiceStatus == 'cancelled';
    final bar = b.orderType == 'bar' ||
        (b.orderType == 'room-service' && (b.raw['roomServiceBillMode'] ?? '').toString() == 'bar');
    final applicable = _einvOn && b.gstin.trim().isNotEmpty && !generated && !bar;
    switch (f) {
      case 'generated':
        return generated;
      case 'pending':
        return applicable;
      case 'related':
        return generated || cancelled || applicable;
    }
    return true;
  }

  bool get _einvOn => ref.read(currentUserProvider)?.printConfig['einvoiceEnabled'] == true;

  /// Web handleYearChange / handleMonthChange.
  void _setYearMonth({String? year, String? month}) {
    final y = year ?? _year;
    final m = month ?? _month;
    final effective = int.tryParse(y.isEmpty ? '${DateTime.now().year}' : y)!;
    setState(() {
      _year = m.isNotEmpty && y.isEmpty ? '$effective' : y;
      _month = m;
      _selected.clear();
      if (m.isNotEmpty) {
        final mi = int.parse(m);
        _from = DateTime(effective, mi, 1);
        _to = DateTime(effective, mi + 1, 0);
        _noDates = false;
      } else if (_year.isNotEmpty) {
        _from = DateTime(effective, 1, 1);
        _to = DateTime(effective, 12, 31);
        _noDates = false;
      } else {
        _noDates = true;
      }
    });
    _load();
  }

  String get _rangeText => _noDates ? 'All dates' : '${dayStr(_from)} → ${dayStr(_to)}';

  /// Web resetFilters: clears search, every filter and the date range → whole register.
  void _resetAll() {
    _search.clear();
    setState(() {
      _method = 'All';
      _orderType = 'All';
      _discOnly = false;
      _cashier = '';
      _settle = 'All';
      _guest = 'All';
      _einv = 'all';
      _year = '';
      _month = '';
      _noDates = true;
    });
    _load();
  }

  /// Web server payment filter: a split bill counts under every method of its legs, and
  /// "Online" means UPI + Wallet.
  bool _methodHit(PosTransaction b, String label) {
    if (label == 'All') return true;
    final value = _methodValue(label);
    final targets = value == 'online' ? const {'upi', 'wallet'} : {value};
    final method = b.paymentMethod.toLowerCase();
    if (targets.contains(method)) return true;
    return method == 'split' &&
        b.splitPayments.any((l) => targets.contains((l['method'] ?? '').toString().toLowerCase()));
  }

  /// Web search box ("Search Bill No or Table…" → bill / order / table / invoice number), plus
  /// the guest, phone, company and room mobile staff already search by.
  static bool _searchHit(PosTransaction b, String q) => [
        b.billNo,
        b.raw['orderNo'],
        b.raw['invoiceNo'],
        b.tableName,
        b.tableCode,
        b.hotelRoomNumber,
        b.customerName,
        b.customerPhone,
        b.companyName,
      ].join(' ').toLowerCase().contains(q);

  bool _typeHit(PosTransaction b, String label) =>
      label == 'All' || b.orderType.toLowerCase() == _orderTypeValue(label);

  bool _settleHit(PosTransaction b, String s) =>
      s == 'All' || (s == 'Pending' ? b.pending : !b.pending);

  /// All active filters (payment method, order type, cashier, settlement, discount) + optional
  /// search. Filtering is done here on the loaded range so every option can show a live count;
  /// [skip] leaves one group out ('method' / 'type' / 'cashier' / 'settle' / 'disc').
  bool _matches(PosTransaction b, {String? skip, bool search = true}) {
    if (skip != 'method' && !_methodHit(b, _method)) return false;
    if (skip != 'type' && !_typeHit(b, _orderType)) return false;
    if (skip != 'cashier' && _cashier.isNotEmpty && b.cashier != _cashier) return false;
    if (skip != 'settle' && !_settleHit(b, _settle)) return false;
    if (skip != 'disc' && _discOnly && !(b.discountAmount > 0)) return false;
    if (skip != 'guest' && !_guestHit(b, _guest)) return false;
    if (skip != 'einv' && !_einvHit(b, _einv)) return false;
    if (!search) return true;
    final q = _search.text.trim().toLowerCase();
    return q.isEmpty || _searchHit(b, q);
  }

  /// Everything the answers below depend on.
  List<Object?> get _filterInputs => [_bills, _method, _orderType, _cashier, _settle, _discOnly, _guest, _einv];

  final _filteredMemo = Memo<List<PosTransaction>>();
  final _visibleMemo = Memo<List<PosTransaction>>();
  List<PosTransaction> get _filtered =>
      _filteredMemo(_filterInputs, () => _bills.where((b) => _matches(b, search: false)).toList());
  List<PosTransaction> get _visible => _visibleMemo(
      [..._filterInputs, _search.text.trim().toLowerCase()], () => _bills.where((b) => _matches(b)).toList());

  /// Web pendingPrintedTables: a table whose Final Bill is printed but not paid yet (Occupied,
  /// billPrinted, a saved billDraft), not merged away / into, no split session, and its bill number
  /// not already a row in the register. Newest first. Shown above the bills as "Payment Pending".
  List<RestaurantTable> _tables = [];
  final _pendingMemo = Memo<List<RestaurantTable>>();
  List<RestaurantTable> get _pendingTables => _pendingMemo([_tables, _bills], _findPendingTables);

  List<RestaurantTable> _findPendingTables() {
    final mergedAway = {for (final t in _tables) ...t.mergedWith};
    final settled = {for (final b in _bills) if (b.billNo.isNotEmpty) b.billNo};
    String savedAt(RestaurantTable t) => (t.billDraft?['savedAt'] ?? '').toString();
    final list = _tables.where((t) {
      final no = (t.billDraft?['billNo'] ?? '').toString();
      return t.status == 'Occupied' &&
          t.billPrinted &&
          savedAt(t).isNotEmpty &&
          t.mergedWith.isEmpty &&
          !t.hasSplitSession &&
          !mergedAway.contains(t.id) &&
          !(no.isNotEmpty && settled.contains(no));
    }).toList()
      ..sort((a, b) => savedAt(b).compareTo(savedAt(a)));
    return list;
  }

  final _groupsMemo = Memo<List<FilterGroup>>();
  /// The filter bar asks on every redraw; the counts are only worked out again when something changed.
  List<FilterGroup> _filterGroups() => _groupsMemo(
      [..._filterInputs, _search.text.trim().toLowerCase(), _year, _month, _einvOn], _buildFilterGroups);

  List<FilterGroup> _buildFilterGroups() {
    int n(String skip, bool Function(PosTransaction) test) =>
        _bills.where((b) => _matches(b, skip: skip) && test(b)).length;
    final cashiers = <String>{for (final b in _bills) if (b.cashier.isNotEmpty) b.cashier}.toList()..sort();
    return [
      FilterGroup(
        id: 'method',
        title: 'Payment method',
        icon: Icons.payments_outlined,
        selected: {_method},
        onSelect: (v) => _filter(() => _method = v),
        onClear: () => _filter(() => _method = 'All'),
        options: [
          for (final m in _methods) FilterPillItem(value: m, label: m, count: n('method', (b) => _methodHit(b, m))),
        ],
      ),
      FilterGroup(
        id: 'type',
        title: 'Order type',
        icon: Icons.restaurant_menu_rounded,
        selected: {_orderType},
        onSelect: (v) => _filter(() => _orderType = v),
        onClear: () => _filter(() => _orderType = 'All'),
        options: [
          for (final t in _orderTypes) FilterPillItem(value: t, label: t, count: n('type', (b) => _typeHit(b, t))),
        ],
      ),
      FilterGroup(
        id: 'settle',
        title: 'Settlement',
        icon: Icons.check_circle_outline_rounded,
        selected: {_settle},
        onSelect: (v) => _filter(() => _settle = v),
        onClear: () => _filter(() => _settle = 'All'),
        options: [
          FilterPillItem(value: 'All', label: 'All', count: n('settle', (_) => true)),
          FilterPillItem(value: 'Settled', label: 'Settled', dot: AppColors.success, count: n('settle', (b) => !b.pending)),
          FilterPillItem(value: 'Pending', label: 'Pending', dot: AppColors.warning, count: n('settle', (b) => b.pending)),
        ],
      ),
      FilterGroup(
        id: 'disc',
        title: 'Discount',
        icon: Icons.local_offer_outlined,
        selected: {_discOnly ? 'disc' : ''},
        onSelect: (v) => _filter(() => _discOnly = v == 'disc'),
        onClear: () => _filter(() => _discOnly = false),
        options: [
          FilterPillItem(value: '', label: 'Any', count: n('disc', (_) => true)),
          FilterPillItem(value: 'disc', label: 'Discounted only', count: n('disc', (b) => b.discountAmount > 0)),
        ],
      ),
      FilterGroup(
        id: 'guest',
        title: 'Guest',
        icon: Icons.hotel_rounded,
        selected: {_guest},
        onSelect: (v) => _filter(() => _guest = v),
        onClear: () => _filter(() => _guest = 'All'),
        options: [
          for (final g in const ['All', 'In-House', 'Walk-in'])
            FilterPillItem(value: g, label: g, count: n('guest', (b) => _guestHit(b, g))),
        ],
      ),
      if (_einvOn)
        FilterGroup(
          id: 'einv',
          title: 'E-Invoice',
          icon: Icons.receipt_long_outlined,
          selected: {_einv},
          onSelect: (v) => _filter(() => _einv = v),
          onClear: () => _filter(() => _einv = 'all'),
          options: [
            for (final o in const [
              ('all', 'All Bills'),
              ('related', 'E-Invoice Bills (Generated + Applicable)'),
              ('generated', 'E-Invoice Generated'),
              ('pending', 'E-Invoice Applicable — Not Generated'),
            ])
              FilterPillItem(value: o.$1, label: o.$2, count: n('einv', (b) => _einvHit(b, o.$1))),
          ],
        ),
      FilterGroup(
        id: 'year',
        title: 'Year',
        icon: Icons.event_rounded,
        selected: {_year},
        onSelect: (v) => _setYearMonth(year: v),
        onClear: () => _setYearMonth(year: '', month: ''),
        options: [
          const FilterPillItem(value: '', label: 'Any'),
          // Web YEAR_OPTIONS: this year back to 2023.
          for (var y = DateTime.now().year; y > 2022; y--) FilterPillItem(value: '$y', label: '$y'),
        ],
      ),
      FilterGroup(
        id: 'month',
        title: 'Month',
        icon: Icons.calendar_view_month_rounded,
        selected: {_month},
        onSelect: (v) => _setYearMonth(month: v),
        onClear: () => _setYearMonth(month: ''),
        options: [
          const FilterPillItem(value: '', label: 'Any'),
          for (var i = 0; i < 12; i++) FilterPillItem(value: '${i + 1}', label: _months[i]),
        ],
      ),
      if (cashiers.length > 1)
        FilterGroup(
          id: 'cashier',
          title: 'Cashier',
          icon: Icons.person_outline_rounded,
          selected: {_cashier},
          onSelect: (v) => _filter(() => _cashier = v),
          onClear: () => _filter(() => _cashier = ''),
          options: [
            FilterPillItem(value: '', label: 'Anyone', count: n('cashier', (_) => true)),
            for (final c in cashiers) FilterPillItem(value: c, label: c, count: n('cashier', (b) => b.cashier == c)),
          ],
        ),
    ];
  }

  /// Only the newest request may answer: changing the dates quickly must not leave an older range
  /// on screen.
  int _request = 0;

  Future<void> _load() async {
    final request = ++_request;
    setState(() {
      _loading = true;
      _error = null;
      _selected.clear();
    });
    try {
      final repo = ref.read(restaurantRepoProvider);
      // Web fetchTablesOnly — feeds the "Payment Pending" rows; optional (the register still loads).
      final tablesLoad = Future.sync(repo.tables).catchError((Object _) => <RestaurantTable>[]);
      final bills = await repo.billingRegister({
        'dateFrom': _noDates ? null : dayStr(_from),
        'dateTo': _noDates ? null : dayStr(_to),
      });
      final tables = await tablesLoad;
      if (!mounted || request != _request) return;
      setState(() {
        _tables = tables;
        _bills = bills;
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
    // KPIs follow the filters (not the search box); the list also follows the search.
    final filtered = _filtered;
    final list = _visible;
    final waiting = _pendingTables;
    final picked = _picked;
    final einvoicePicked = picked.where(BillCard.einvoiceEligible).toList();
    final pending = filtered.where((b) => b.pending).toList();
    final collected = filtered
        .where((b) => !b.pending)
        .fold<double>(0, (s, b) => s + b.total);
    // Collection split (web Cash / Card / UPI columns) — split legs count
    // toward their own method, pending bills toward none.
    final coll = <String, double>{};
    for (final b in filtered.where((b) => !b.pending)) {
      if (b.splitPayments.isNotEmpty) {
        for (final leg in b.splitPayments) {
          final m = (leg['method'] ?? '').toString().toLowerCase();
          coll[m] = (coll[m] ?? 0) + toDouble(leg['amount']);
        }
      } else {
        final m = b.paymentMethod.toLowerCase();
        coll[m] = (coll[m] ?? 0) + b.total;
      }
    }
    double collOf(String m) => coll[m] ?? 0;

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Billing Register',
                  style: TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3)),
              Text('${filtered.length} bills · $_rangeText',
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate)),
            ]),
        actions: [
          if (ref.watch(currentUserProvider)?.printConfig['einvoiceEnabled'] == true &&
              (ref.watch(currentUserProvider)?.can(Permits.einvoice) ?? true) &&
              einvoicePicked.isNotEmpty)
            IconButton(
                tooltip: 'Generate E-Invoices (${einvoicePicked.length})',
                icon: const Icon(Icons.receipt_rounded),
                onPressed: () => BillCard._bulkEinvoice(context, ref, einvoicePicked,
                    onDone: _load)),
          if (reportSendEnabled(ref.watch(currentUserProvider)?.printConfig ?? const {}))
            IconButton(
                tooltip: 'Send report',
                icon: const Icon(Icons.send_rounded),
                onPressed: list.isEmpty ? null : _send),
          IconButton(
              tooltip: 'Export CSV',
              icon: const Icon(Icons.download_rounded),
              onPressed: list.isEmpty ? null : _export),
          IconButton(
              tooltip: 'Reset filters & dates (show all)',
              icon: const Icon(Icons.restart_alt_rounded),
              onPressed: _resetAll),
          IconButton(
              tooltip: 'Date range',
              icon: const Icon(Icons.calendar_month_rounded),
              onPressed: () => _pickDates()),
        ],
      ),
      body: AdaptiveColumn(
        children: [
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
              // StatStrip keeps every amount on one line; a too-wide value re-flows the strip
              // onto a second centred row instead of breaking "₹1,19,956" mid-number.
              StatStrip(items: [
                StatItem('${filtered.length}', 'bills'),
                StatItem(inr0(collected), 'Collected'),
                StatItem('${pending.length}', 'Pending', color: AppColors.peach),
              ]),
              const SizedBox(height: 10),
              Container(
                  height: 1,
                  color: Colors.white.withValues(alpha: 0.10)),
              const SizedBox(height: 10),
              StatStrip(items: [
                StatItem(inr0(collOf('cash')), 'Cash'),
                StatItem(inr0(collOf('card')), 'Card'),
                StatItem(inr0(collOf('upi')), 'UPI'),
                StatItem(inr0(collOf('btc')), 'BTC', color: AppColors.peach),
                StatItem(inr0(collOf('hoadvance')), 'HO Adv'),
              ]),
            ]),
          ),
          SearchFilterBar(
            controller: _search,
            hint: 'Search bill no, table, guest…',
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
            onChanged: (_) => setState(() {}),
            sheetTitle: 'Filter bills',
            onClearAll: _resetAll,
            groupsBuilder: _filterGroups,
            resultLabel: () {
              final n = _visible.length;
              return 'Show $n bill${n == 1 ? '' : 's'}';
            },
          ),
          if (!_loading && _error == null && list.isNotEmpty)
            SelectAllBar(
              total: list.length,
              selected: picked.length,
              onChanged: (all) => setState(() {
                _selected.clear();
                if (all) _selected.addAll(list.map((b) => b.id));
              }),
            ),
          Expanded(
            child: _loading
                ? const ListSkeleton()
                : _error != null
                    ? ErrorState(
                        message: _error!, onRefresh: _load)
                    : list.isEmpty && waiting.isEmpty
                        ? const EmptyState(
                            icon: Icons.receipt_long_rounded,
                            title: 'No bills',
                            subtitle:
                                'Bills for this range will appear here.')
                        : RefreshIndicator(
                            onRefresh: _load,
                            child: ListView.separated(
                              padding: const EdgeInsets.fromLTRB(
                                  16, 8, 16, 24),
                              itemCount: waiting.length + list.length,
                              separatorBuilder: (_, __) =>
                                  const SizedBox(height: 10),
                              itemBuilder: (_, i) {
                                if (i < waiting.length) return _PendingTableCard(table: waiting[i]);
                                final b = list[i - waiting.length];
                                return BillCard(
                                    tx: b,
                                    onChanged: _load,
                                    selected: _selected.contains(b.id),
                                    onSelected: (v) => setState(() => v
                                        ? _selected.add(b.id)
                                        : _selected.remove(b.id)));
                              },
                            ),
                          ),
          ),
        ],
      ),
    );
  }

  /// Server payment-method values (posController VALID_PM) behind display labels.
  static String _methodValue(String label) {
    switch (label) {
      case 'Bank Transfer':
        return 'banktransfer';
      case 'Cheque':
        return 'check';
      case 'HO Advance':
        return 'hoadvance';
      case 'Guest A/c':
        return 'room';
      // case 'Wallet':
      //   return 'wallet';
      case 'Split':
        return 'split';
      default:
        return label.toLowerCase();
    }
  }

  /// Server order-type values behind display labels (web filter parity).
  static String _orderTypeValue(String label) {
    switch (label) {
      case 'Dine-In':
        return 'dine-in';
      case 'Bar':
        return 'bar';
      case 'Take-away':
        return 'take-away';
      case 'Delivery':
        return 'delivery';
      default:
        return label.toLowerCase();
    }
  }

  static const _orderTypes = [
    'All',
    'Dine-In',
    'Bar',
    'Take-away',
    'Delivery',
  ];

  static const _methods = [
    'All',
    'Cash',
    'UPI',
    'Card',
    'Online',
    'BTC',
    'Guest A/c',
    'Bank Transfer',
    'Cheque',
    'HO Advance',
    'Split',
    // 'Wallet', // web has no Wallet filter; wallet bills are under 'Online'
  ];

  static const _reportTitle = 'Billing Register';

  /// Web export columns + totals for the ticked bills (same table for CSV and send).
  ReportTable _table(List<PosTransaction> bills) {
    final x = billingExport(bills);
    return ReportTable(
        title: _reportTitle,
        subtitle: _noDates
            ? 'Date Range: All'
            : 'Date Range: ${billingDate(dayStr(_from))} to ${billingDate(dayStr(_to))}',
        headers: billingExportHeaders,
        rows: x.rows,
        totals: x.totals,
        layout: billingExportLayout);
  }

  /// Null (with a hint) when nothing is ticked — web disables Send / Export then.
  List<PosTransaction>? _requirePicked() {
    final bills = _picked;
    if (bills.isNotEmpty) return bills;
    showAppSnack(context, 'Tick the bills first, or use Select all.', error: true);
    return null;
  }

  void _send() {
    final bills = _requirePicked();
    if (bills == null) return;
    showReportSendSheet(context, ref, title: _reportTitle, table: _table(bills));
  }

  void _export() {
    final bills = _requirePicked();
    if (bills == null) return;
    final t = _table(bills);
    final csv = buildCsv(t.headers, [...t.rows, t.totals!]);
    shareCsv(context,
        'billing-register-${_noDates ? 'all-dates' : '${dayStr(_from)}-to-${dayStr(_to)}'}.csv', csv);
  }

  Future<void> _pickDates() async {
    final r = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime.now(),
      initialDateRange: DateTimeRange(start: _from, end: _to),
    );
    if (r != null) {
      setState(() {
        _from = r.start;
        _to = r.end;
        _noDates = false;
        // Web handleDateFromChange / handleDateToChange: a hand-picked range clears Year / Month.
        _year = '';
        _month = '';
      });
      _load();
    }
  }
}

class BillCard extends ConsumerWidget {
  final PosTransaction tx;
  final VoidCallback onChanged;
  final bool selected;
  /// Non-null shows the row checkbox (register list only).
  final ValueChanged<bool>? onSelected;
  const BillCard(
      {super.key,
      required this.tx,
      required this.onChanged,
      this.selected = false,
      this.onSelected});

  /// Web bulk "Generate E-Invoice" eligibility.
  static bool einvoiceEligible(PosTransaction t) => BillRules.einvoiceBulkEligible(t);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final rules = BillRules(tx, user);
    final canVoid = user != null && rules.canVoid;
    final pending = tx.pending && !tx.isWhiteBill;
    // Settle = PATCH /pos/transactions/:id/settle — server checkAccess 'restaurant-billing-settlement'.
    final canSettle = rules.canSettle;
    final einvOn = user?.printConfig['einvoiceEnabled'] == true && tx.gstin.isNotEmpty && !tx.isWhiteBill;
    final canGenEinv = rules.canGenerateEinvoice;
    final canCancelEinv = rules.canCancelEinvoice;
    final canEdit = rules.canEdit;
    return GestureDetector(
      onTap: () => showDetail(context, ref, canEdit: canEdit),
      child: Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                if (onSelected != null) ...[
                  SizedBox(
                    width: 28,
                    height: 28,
                    child: Checkbox(
                        value: selected, onChanged: (v) => onSelected!(v ?? false)),
                  ),
                  const SizedBox(width: 6),
                ],
                Expanded(
                  child: Text(tx.billNo.isEmpty ? 'Bill' : tx.billNo,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.title),
                ),
                const SizedBox(width: 8),
                StatusChip(pending ? 'pending' : tx.paymentMethod),
              ]),
              const SizedBox(height: 4),
              Text(
                  '${tx.customerName.isEmpty ? orderTypeLabel(tx.orderType) : tx.customerName}${tx.companyName.isNotEmpty ? ' • ${tx.companyName}' : ''}${tx.tableName.isNotEmpty ? ' • Table ${tx.tableName}' : ''}${tx.hotelRoomNumber.isNotEmpty ? ' • Room ${tx.hotelRoomNumber}' : ''} • ${timeAgo(tx.createdAt)}',
                  style: AppText.caption,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
              if (tx.splitPayments.isNotEmpty) ...[
                const SizedBox(height: 5),
                Text(
                    tx.splitPayments
                        .map((l) =>
                            '${paymentMethodLabel((l['method'] ?? '').toString())} ${inr0(toDouble(l['amount']))}')
                        .join('  +  '),
                    style: AppText.caption.copyWith(
                        color: AppColors.primaryDeep,
                        fontWeight: FontWeight.w700),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis),
              ],
              const SizedBox(height: 8),
              Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(
                  child: Wrap(spacing: 10, runSpacing: 2, children: [
                    if (tx.discountAmount > 0)
                      Text('Disc ${inr(tx.discountAmount)}',
                          style: AppText.caption
                              .copyWith(color: AppColors.successDark)),
                    if (pending && tx.settlementPending != null)
                      Text('Due ${inr(tx.settlementPending!)}',
                          style: AppText.caption.copyWith(
                              color: AppColors.errorDark,
                              fontWeight: FontWeight.w800)),
                  ]),
                ),
                const SizedBox(width: 8),
                Text(inr(tx.total),
                    style: const TextStyle(
                        fontWeight: FontWeight.w800, fontSize: 17)),
              ]),
              if (einvOn && tx.einvoiceStatus == 'generated')
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('E-Invoice generated — IRN ${tx.irn}',
                      style: AppText.caption.copyWith(color: AppColors.successDark),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis),
                ),
              if (rules.heldByRoom)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                      'Still tagged to a room — untag it from Guest Account (or settle it there) first',
                      style: AppText.caption.copyWith(color: AppColors.muted)),
                ),
              if (pending && rules.heldByPos)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('Still open on the POS. Collect the payment from the table so it gets cleared.',
                      style: AppText.caption.copyWith(color: AppColors.warningDark)),
                ),
              // One compact footer for every row action. Web row "Print" → bill preview with
              // Thermal / A4 toggle (+ best-effort markTransactionFinalPrinted). Row-level send
              // (web BillingRegister, 2026-11-16): Email has no tenant switch (always offered);
              // WhatsApp needs whatsappBillEnabled (server enforces it too). A white bill has no
              // priced bill to send. Void (destructive) sits apart at the end.
              CardActionBar(
                actions: [
                  if (canSettle)
                    CardAction(
                        label: 'Settle now',
                        icon: Icons.payments_rounded,
                        tone: CardActionTone.solid,
                        onPressed: () => _settle(context, ref)),
                  if (pending && rules.heldByPos)
                    CardAction(
                        label: 'Complete in POS',
                        icon: Icons.table_restaurant_rounded,
                        tone: CardActionTone.solid,
                        onPressed: () => context.go('/floor')),
                  CardAction(
                      label: 'Print',
                      icon: Icons.print_rounded,
                      tone: CardActionTone.primary,
                      onPressed: () => _reprint(context, ref)),
                  if (!tx.isWhiteBill &&
                      user?.printConfig['whatsappBillEnabled'] == true)
                    CardAction(
                        label: 'WhatsApp',
                        icon: Icons.chat_rounded,
                        onPressed: () => _sendBill(context, ref, tx, 'whatsapp')),
                  if (!tx.isWhiteBill)
                    CardAction(
                        label: 'Email',
                        icon: Icons.email_outlined,
                        onPressed: () => _sendBill(context, ref, tx, 'email')),
                  if (canGenEinv)
                    CardAction(
                        label: 'Generate E-Invoice',
                        icon: Icons.receipt_long_rounded,
                        onPressed: () => _einvoice(context, ref, cancel: false)),
                  if (canCancelEinv)
                    CardAction(
                        label: 'Cancel E-Invoice',
                        icon: Icons.block_rounded,
                        onPressed: () => _einvoice(context, ref, cancel: true)),
                ],
                trailing: canVoid
                    ? CardAction(
                        label: 'Void',
                        icon: Icons.delete_outline_rounded,
                        tone: CardActionTone.danger,
                        onPressed: () => _void(context, ref))
                    : null,
              ),
            ]),
      ),
      ),
    );
  }

  Future<void> _reprint(BuildContext context, WidgetRef ref, {PosTransaction? row}) async {
    final tx = row ?? this.tx;
    final pc = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    final repo = ref.read(restaurantRepoProvider);
    final svc = ref.read(printServiceProvider);
    // Section-wise Bill reprints use the current section setup (web printReceiptViaServer →
    // attachSectionBill); a bill whose sections do not add up keeps the normal layout.
    final cfg = await attachSectionBill(repo, registerReceiptConfig(tx, pc), pc, unsaved: false);
    if (!context.mounted) return;
    await showReceiptPreview(
      context,
      cfg,
      restaurant: pc,
      sendToPrinter: retrySend(svc, [cfg]),
      onPrinted: () async {
        if (tx.id.isEmpty || tx.isWhiteBill || tx.id.contains('_leg')) return;
        // Original/Duplicate mark: the next reprint of this bill says DUPLICATE (web
        // markTransactionBillCopyPrinted, fired alongside the lockdown mark).
        if (pc['billCopyMarkEnabled'] == true && tx.raw['billCopyPrinted'] != true) {
          repo.markTransactionBillCopyPrinted(tx.id).then((_) => onChanged()).catchError((Object _) {});
        }
        // Post-Print Bill Lockdown — best effort, never blocks the print.
        if (tx.finalBillPrinted) return;
        try {
          await repo.markFinalPrinted(tx.id);
          onChanged();
        } catch (_) {}
      },
    );
  }

  /// Bill detail — every captured field (web BillingRegister row expand).
  void showDetail(BuildContext context, WidgetRef ref,
      {required bool canEdit}) {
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
    final r = tx.raw;
    String rs(String k) => (r[k] ?? '').toString().trim();
    Map<String, dynamic> rm(String k) =>
        r[k] is Map ? Map<String, dynamic>.from(r[k] as Map) : <String, dynamic>{};
    String cap(String v) =>
        v.isEmpty ? v : v[0].toUpperCase() + v.substring(1).replaceAll('-', ' ');
    Widget head(String t) => Padding(
          padding: const EdgeInsets.only(top: 4, bottom: 6),
          child: Text(t,
              style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w800,
                  color: AppColors.slate)),
        );
    // Payment reference text — same wording as the web "Payment Details" column.
    String payRef(String method, Map<String, dynamic> d) {
      String v(String k) => (d[k] ?? '').toString().trim();
      switch (method) {
        case 'card':
          return [
            if (v('cardNo').isNotEmpty) 'Card: ${v('cardNo')}',
            if (v('utrId').isNotEmpty) 'UTR: ${v('utrId')}'
          ].join(' · ');
        case 'upi':
          return [
            if (v('app').isNotEmpty) v('app'),
            if (v('transactionId').isNotEmpty) 'Txn: ${v('transactionId')}'
          ].join(' · ');
        case 'banktransfer':
          return [
            if (v('bankName').isNotEmpty) v('bankName'),
            if (v('utrId').isNotEmpty) 'UTR: ${v('utrId')}'
          ].join(' · ');
        case 'check':
        case 'cheque':
          return [
            if (v('chequeNo').isNotEmpty) 'Cheque: ${v('chequeNo')}',
            if (v('chequeDate').isNotEmpty)
              v('chequeDate').length >= 10 ? v('chequeDate').substring(0, 10) : v('chequeDate'),
            if (v('bankName').isNotEmpty) v('bankName')
          ].join(' · ');
      }
      return '';
    }

    final pmKey = tx.paymentMethod.toLowerCase();
    final refs = <MapEntry<String, String>>[];
    if (pmKey == 'split') {
      for (final sp in tx.splitPayments) {
        final m = (sp['method'] ?? '').toString().toLowerCase();
        final t = m == 'card'
            ? payRef('card', {'cardNo': sp['cardNo'], 'utrId': sp['cardUtrId']})
            : m == 'upi'
                ? payRef('upi', {'transactionId': sp['upiTransactionId'], 'app': sp['upiApp']})
                : m == 'banktransfer'
                    ? payRef('banktransfer', {'bankName': sp['bankName'], 'utrId': sp['utrId']})
                    : m == 'check'
                        ? payRef('check', {
                            'chequeNo': sp['chequeNo'],
                            'chequeDate': sp['chequeDate'],
                            'bankName': sp['chequeBankName'] ?? sp['bankName']
                          })
                        : '';
        if (t.isNotEmpty) refs.add(MapEntry(paymentMethodLabel(m), t));
      }
    } else {
      final t = payRef(
          pmKey,
          pmKey == 'card'
              ? rm('cardDetails')
              : pmKey == 'upi'
                  ? rm('upiDetails')
                  : pmKey == 'banktransfer'
                      ? rm('bankTransferDetails')
                      : rm('chequeDetails'));
      if (t.isNotEmpty) refs.add(MapEntry(paymentMethodLabel(pmKey), t));
    }
    final pay = <MapEntry<String, double>>[
      MapEntry('Cash', toDouble(r['cash'])),
      MapEntry('Card', toDouble(r['card'])),
      MapEntry('UPI', toDouble(r['upi'])),
      MapEntry('Wallet', toDouble(r['wallet'])),
      MapEntry('Cheque', toDouble(r['check'])),
      MapEntry('Bank transfer', toDouble(r['bankTransfer'])),
      MapEntry('HO Advance', toDouble(r['hoAdvance'])),
      MapEntry('BTC (credit)', toDouble(r['btc'])),
    ].where((e) => e.value > 0).toList();

    showAppSheet(
      context: context,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.8,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        builder: (_, ctrl) => SingleChildScrollView(
          controller: ctrl,
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Expanded(
                    child: Text(
                        tx.billNo.isEmpty ? 'Bill' : tx.billNo,
                        style: AppText.h2)),
                StatusChip(
                    tx.pending ? 'pending' : tx.paymentMethod),
              ]),
              Text(
                  [fmtDateTime(tx.createdAt), timeAgo(tx.createdAt)]
                      .where((x) => x.isNotEmpty)
                      .join(' · '),
                  style: AppText.caption),
              if (tx.isProvisional)
                const Padding(
                  padding: EdgeInsets.only(top: 6),
                  child: Text('PROVISIONAL — final bill printed, payment not yet settled',
                      style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: AppColors.warningDark)),
                ),
              const SizedBox(height: 12),
              kv('Guest',
                  tx.customerName.isEmpty ? '—' : tx.customerName),
              kv('Phone',
                  tx.customerPhone.isEmpty ? '—' : tx.customerPhone),
              if (tx.companyName.isNotEmpty)
                kv('Company', tx.companyName),
              if (tx.gstin.isNotEmpty) kv('GSTIN', tx.gstin),
              if (tx.billingAddress.isNotEmpty)
                kv('Address', tx.billingAddress),
              if (tx.billingState.isNotEmpty)
                kv('State',
                    '${tx.billingState}${tx.billingStateCode.isNotEmpty ? ' (${tx.billingStateCode})' : ''}'),
              if (tx.billingPincode.isNotEmpty)
                kv('Pincode', tx.billingPincode),
              if (tx.isWhiteBill)
                const Padding(
                  padding: EdgeInsets.only(bottom: 6),
                  child: Text('WHITE BILL — price-less bill, no payment collected',
                      style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: AppColors.info)),
                ),
              if (rs('remark').isNotEmpty) kv('Remark', rs('remark')),
              kv('Order type', orderTypeLabel(tx.orderType)),
              if (rs('orderNo').isNotEmpty && rs('orderNo') != '—')
                kv('Order / KOT no', rs('orderNo')),
              if (rs('invoiceNo').isNotEmpty && rs('invoiceNo') != '—' && rs('invoiceNo') != tx.billNo)
                kv('Invoice no', rs('invoiceNo')),
              if (tx.businessDate.isNotEmpty)
                kv('Business date', fmtDateTime(tx.businessDate)),
              if (fmtDateTime(r['date']).isNotEmpty)
                kv('Billed at', fmtDateTime(r['date'])),
              if (fmtDateTime(r['arrivalTime']).isNotEmpty)
                kv('Arrival', fmtDateTime(r['arrivalTime'])),
              if (fmtDateTime(r['departureTime']).isNotEmpty)
                kv('Departure', fmtDateTime(r['departureTime'])),
              if (rs('channelType').isNotEmpty)
                kv('Sale type', cap(rs('channelType'))),
              if (r['isEvent'] == true) kv('Event bill', 'Yes'),
              if (rs('roomServiceBillMode').isNotEmpty && tx.orderType == 'room-service')
                kv('Room service mode', cap(rs('roomServiceBillMode'))),
              if (tx.tableName.isNotEmpty)
                kv('Table',
                    '${tx.tableName}${tx.tableCode.isNotEmpty ? ' (${tx.tableCode})' : ''}'),
              if (tx.mergedTableNames.isNotEmpty)
                kv('Merged tables', tx.mergedTableNames.join(', ')),
              if (tx.waiterName.isNotEmpty)
                kv('Waiter', tx.waiterName),
              if (tx.pax > 0) kv('Covers', '${tx.pax}'),
              kv('Cashier',
                  tx.cashier.isEmpty ? '—' : tx.cashier),
              if (tx.hotelRoomNumber.isNotEmpty)
                kv('Room', tx.hotelRoomNumber),
              if (rs('hotelGuestName').isNotEmpty &&
                  rs('hotelGuestName') != tx.customerName)
                kv('Hotel guest', rs('hotelGuestName')),
              if (rs('hotelBookingId').isNotEmpty)
                kv('Hotel booking', rs('hotelBookingId')),
              if (r['postToRoom'] == true) kv('Posted to room', 'Yes'),
              if (r['settledViaHotel'] == true)
                kv('Settled via hotel checkout', 'Yes'),
              if (tx.settlementPending != null && tx.settlementPending! > 0)
                kv('Settlement due', inr(tx.settlementPending!)),
              if (fmtDateTime(r['btcSettledAt']).isNotEmpty)
                kv('BTC settled on', fmtDateTime(r['btcSettledAt'])),
              if (fmtDateTime(r['roomSettledAt']).isNotEmpty)
                kv('Room bill settled on', fmtDateTime(r['roomSettledAt'])),
              const Divider(height: 24),
              kv('Subtotal', inr(tx.subtotal)),
              kv('Tax', inr(tx.taxAmount)),
              if (tx.discountAmount > 0)
                kv('Discount${rs('discountType').isNotEmpty && rs('discountType') != 'general' ? ' (${cap(rs('discountType'))})' : ''}',
                    inr(tx.discountAmount)),
              if (tx.serviceCharge > 0)
                kv('Service charge', inr(tx.serviceCharge)),
              if (tx.paymentMethod == 'onaccount' && tx.onAccountBalance != null)
                kv('On Account balance', inr(tx.onAccountBalance!)),
              if (tx.einvoiceAckNo.isNotEmpty)
                kv('E-invoice Ack', '${tx.einvoiceAckNo}${tx.einvoiceAckDate.isNotEmpty ? ' · ${tx.einvoiceAckDate.length >= 10 ? tx.einvoiceAckDate.substring(0, 10) : tx.einvoiceAckDate}' : ''}'),
              const Divider(height: 24),
              head('Payment'),
              kv('Method', paymentMethodLabel(tx.paymentMethod)),
              if (rs('receivedBy').isNotEmpty) kv('Received by', rs('receivedBy')),
              for (final e in pay) kv(e.key, inr(e.value)),
              for (final e in refs) kv('${e.key} ref', e.value),
              if (tx.splitPayments.isNotEmpty) ...[
                const SizedBox(height: 4),
                head('Split legs'),
                for (final l in tx.splitPayments)
                  kv(
                      paymentMethodLabel(
                          (l['method'] ?? '').toString()),
                      inr(toDouble(l['amount']))),
              ],
              if (tx.orderItems.isNotEmpty) ...[
                const Divider(height: 24),
                const Text('Order items',
                    style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: AppColors.slate)),
                const SizedBox(height: 6),
                for (final it in tx.orderItems)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                                '${numQty(toDouble(it['quantity']))} × ${(it['name'] ?? 'Item').toString()}',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600)),
                            Text(
                                [
                                  '@ ${inr(toDouble(it['price']))}',
                                  if ((it['rateLabel'] ?? '').toString().isNotEmpty)
                                    it['rateLabel'].toString(),
                                  if ((it['selectedUom'] ?? '').toString().isNotEmpty)
                                    it['selectedUom'].toString(),
                                  if ((it['hsn'] ?? '').toString().isNotEmpty)
                                    'HSN ${it['hsn']}',
                                ].join(' · '),
                                style: AppText.caption),
                          ],
                        ),
                      ),
                      const SizedBox(width: 10),
                      Text(inr(toDouble(it['lineTotal'])),
                          style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                              fontFeatures: [
                                FontFeature.tabularFigures()
                              ])),
                    ]),
                  ),
              ],
              Row(children: [
                const Text('Grand total',
                    style:
                        TextStyle(fontWeight: FontWeight.w900)),
                const Spacer(),
                Text(inr(tx.total),
                    style: const TextStyle(
                        fontWeight: FontWeight.w900, fontSize: 18)),
              ]),
              // Web BillingRegister "Edit Log" (history icon, never hidden): every change made to
              // this bill (and its linked hotel booking), oldest first.
              const Divider(height: 24),
              Text('Edit log (${tx.editLog.length})',
                  style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate)),
              const SizedBox(height: 6),
              if (tx.editLog.isEmpty)
                const Text('No edits recorded for this bill.', style: AppText.caption)
              else
                for (final e in tx.editLog)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text((e['summary'] ?? e['message'] ?? '').toString(),
                          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                      Text(
                          [
                            (e['by'] is Map ? (e['by']['name'] ?? '') : (e['by'] ?? '')).toString(),
                            timeAgo((e['at'] ?? '').toString()),
                          ].where((x) => x.trim().isNotEmpty).join(' · '),
                          style: AppText.caption),
                    ]),
                  ),
              if (tx.einvoiceStatus == 'generated')
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text('E-Invoice IRN ${tx.irn}',
                      style: AppText.caption.copyWith(
                          color: AppColors.successDark)),
                ),
              if (canEdit) ...[
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: () {
                    Navigator.of(ctx).pop();
                    _editBill(context, ref);
                  },
                  icon: const Icon(Icons.edit_outlined, size: 18),
                  label: const Text('Edit bill info'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  /// Web "Edit" dialog — see [BillEditSheet] (guest/company/GST, bill date + reason, payment
  /// method incl. split re-tagging with references, change room).
  Future<void> _editBill(BuildContext context, WidgetRef ref) async {
    final saved = await showAppSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (_) => BillEditSheet(tx: tx, onSaved: onChanged),
    );
    if (saved != true || !context.mounted) return;
    // Web handleEditSave: after a save the Print Preview of the UPDATED bill opens (a filter can
    // leave it out of the reloaded list, so it is fetched on its own bill date).
    try {
      final day = tx.businessDate.length >= 10
          ? tx.businessDate.substring(0, 10)
          : dayStr(DateTime.tryParse(tx.createdAt)?.toLocal() ?? DateTime.now());
      final rows = await ref
          .read(restaurantRepoProvider)
          .billingRegister({'dateFrom': day, 'dateTo': day, 'search': tx.billNo});
      final updated = rows.where((r) => r.id == tx.id).firstOrNull;
      if (updated != null && context.mounted) await _reprint(context, ref, row: updated);
    } catch (_) {/* the edit is saved; the preview is a convenience */}
  }

  Future<void> _sendBill(BuildContext context, WidgetRef ref,
      PosTransaction tx, String channel) async {
    String? email;
    if (channel == 'email') {
      final c = TextEditingController();
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Email final bill'),
          content: TextField(
              controller: c,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email address')),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('Send')),
          ],
        ),
      );
      if (ok != true) return;
      email = c.text.trim();
      if (!context.mounted) return;
      if (email.isEmpty) {
        showAppSnack(context, 'Enter an email address', error: true);
        return;
      }
    }
    try {
      final repo = ref.read(restaurantRepoProvider);
      final res = channel == 'whatsapp'
          ? await repo.sendBillWhatsapp(tx.id)
          : await repo.sendBillEmail(tx.id, email!);
      if (context.mounted) {
        showAppSnack(context, 'Bill sent via $channel'
            '${res['sent'] == null ? '' : ' to ${res['sent']} recipient(s)'}.');
      }
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  /// Bulk e-invoice (web `Generate E-Invoices (n)`, 2026-10-26) — files IRNs for
  /// every eligible GST bill in the current filtered range. Credentials are
  /// re-entered once and never stored on the device.
  static Future<void> _bulkEinvoice(BuildContext context, WidgetRef ref,
      List<dynamic> filtered, {VoidCallback? onDone}) async {
    final eligible = filtered.whereType<PosTransaction>().where(einvoiceEligible).toList();
    if (eligible.isEmpty) {
      showAppSnack(context, 'No eligible GST bills in this range.', error: true);
      return;
    }
    final uid = TextEditingController();
    final pwd = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        scrollable: true,
        title: const Text('Generate E-Invoices'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('${eligible.length} eligible bills will be filed with the GST portal.',
              style: AppText.caption),
          const SizedBox(height: 10),
          TextField(controller: uid, decoration: const InputDecoration(labelText: 'User ID *')),
          const SizedBox(height: 10),
          TextField(controller: pwd, obscureText: true,
              decoration: const InputDecoration(labelText: 'Password *')),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.of(ctx).pop(
                  uid.text.trim().isNotEmpty && pwd.text.isNotEmpty),
              child: const Text('Generate')),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    var done = 0;
    var failed = 0;
    try {
      final repo = ref.read(restaurantRepoProvider);
      for (final tx in eligible) {
        try {
          await repo.generateEinvoice(tx.id, uid.text.trim(), pwd.text);
          done++;
        } catch (_) {
          failed++;
        }
      }
      if (context.mounted) {
        showAppSnack(context, 'E-invoices generated: $done'
            '${failed > 0 ? ' • failed: $failed' : ''}');
        onDone?.call();
      }
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  /// Web "Confirm E-Invoice" gate: files / reverses a real government IRN, so the portal user id
  /// and password are re-entered every time (never stored on the device).
  Future<void> _einvoice(BuildContext context, WidgetRef ref, {required bool cancel}) async {
    final uid = TextEditingController();
    final pwd = TextEditingController();
    final reason = TextEditingController();
    String? error;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setD) => AlertDialog(
        title: Text(cancel ? 'Cancel E-Invoice' : 'Confirm E-Invoice'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(
                cancel
                    ? 'Reverses a filed GST record. Re-enter your e-invoice credentials to confirm.'
                    : 'Files a real government IRN — re-enter to confirm',
                style: AppText.caption),
            if (cancel) ...[
              const SizedBox(height: 10),
              TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason for Cancellation *')),
            ],
            const SizedBox(height: 10),
            TextField(controller: uid, decoration: const InputDecoration(labelText: 'User ID *')),
            const SizedBox(height: 10),
            TextField(controller: pwd, obscureText: true, decoration: const InputDecoration(labelText: 'Password *')),
            if (error != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(error!,
                    style: AppText.bodySm
                        .copyWith(color: AppColors.errorDark, fontWeight: FontWeight.w700)),
              ),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Back')),
          FilledButton(
              onPressed: () {
                final valid = uid.text.trim().isNotEmpty &&
                    pwd.text.isNotEmpty &&
                    (!cancel || reason.text.trim().isNotEmpty);
                if (!valid) {
                  setD(() => error = cancel
                      ? 'Reason, User ID and Password are required.'
                      : 'User ID and Password are required.');
                  return;
                }
                Navigator.of(ctx).pop(true);
              },
              child: Text(cancel ? 'Cancel E-Invoice' : 'Generate E-Invoice')),
        ],
      )),
    );
    if (ok != true) return;
    try {
      final repo = ref.read(restaurantRepoProvider);
      if (cancel) {
        await repo.cancelEinvoice(tx.id, reason.text.trim(), uid.text.trim(), pwd.text);
      } else {
        final r = await repo.generateEinvoice(tx.id, uid.text.trim(), pwd.text);
        final irn = (r['irn'] ?? '').toString();
        if (context.mounted) {
          showAppSnack(context, 'E-Invoice generated — IRN ${irn.length > 12 ? irn.substring(0, 12) : irn}…');
        }
      }
      onChanged();
      if (cancel && context.mounted) showAppSnack(context, 'E-Invoice cancelled');
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _settle(BuildContext context, WidgetRef ref) async {
    final repo = ref.read(restaurantRepoProvider);
    final pc = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    // Web resetSettleForm: Payment Date defaults to the server's business date (never the device
    // clock), today as a fallback.
    var payDate = dayStr(DateTime.now());
    try {
      final b = await repo.businessDate();
      final d = (b['date'] ?? '').toString();
      if (d.length >= 10) payDate = d.substring(0, 10);
    } catch (_) {}
    if (!context.mounted) return;
    // Amount to settle = what is still pending (web isSplitSettleValid uses settlementPending).
    final due = (tx.settlementPending ?? 0) > 0 ? tx.settlementPending! : tx.total;
    final body = await showAppSheet<Map<String, dynamic>>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SettleSheet(
        billNo: tx.billNo,
        amount: due,
        paymentDate: payDate,
        cardUpiMandatory: pc['cardUpiDetailsMandatory'] == true,
        roomLeg: tx.paymentMethod == 'split' && tx.hotelRoomNumber.isNotEmpty,
      ),
    );
    if (body == null || !context.mounted) return;
    // Web handleSettle: Settle first asks a remark when the bill remark popup is on.
    if (billRemarkPopupOn(pc)) {
      final remark = await askBillRemark(context, billNo: tx.billNo, settle: true);
      if (remark == null) return;
      body['editRemark'] = remark;
    }
    try {
      await repo.settle(tx.id, body);
      onChanged();
      if (context.mounted) showAppSnack(context, 'Bill settled');
      // Web handleSettle: the same receipt as a reprint of this row (GST split, company, HSN,
      // round off, room, bill date), marked paid with the method just used.
      if (context.mounted) {
        final config = <String, dynamic>{
          ...registerReceiptConfig(tx, pc),
          'paymentMethod': (body['paymentMethod'] ?? '').toString(),
          'isPaid': true,
          'receiptType': 'paid',
          // The legs / references typed just now; the row itself does not carry them yet.
          for (final k in ['splitPayments', 'bankTransferDetails', 'upiDetails', 'cardDetails'])
            if (body[k] != null) k: body[k],
        };
        await printReceiptWithFeedback(context, ref, config, okMessage: 'Settled receipt sent to printer');
      }
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _void(BuildContext context, WidgetRef ref) async {
    final c = TextEditingController();
    String? error;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: const Text('Void bill?'),
          content: TextField(
              controller: c,
              autofocus: true,
              onChanged: (_) {
                if (error != null) setD(() => error = null);
              },
              decoration: InputDecoration(
                  labelText: 'Reason (mandatory) *', errorText: error)),
          actions: [
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('Back')),
            FilledButton(
                style: FilledButton.styleFrom(
                    backgroundColor: AppColors.error),
                onPressed: () {
                  if (c.text.trim().isEmpty) {
                    setD(() => error = 'Please enter a reason');
                    return;
                  }
                  Navigator.of(ctx).pop(true);
                },
                child: const Text('Void bill')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    try {
      await ref
          .read(restaurantRepoProvider)
          .voidBill(tx.id, c.text.trim());
      try {
        await ref.read(restaurantRepoProvider).markFinalPrinted(tx.id);
      } catch (_) {}
      onChanged();
      if (context.mounted) showAppSnack(context, 'Bill voided');
    } catch (e) {
      if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }
}

/// Web BillingRegister "Payment Pending" row: a table whose Final Bill is printed but not paid —
/// bill number, table, guest, ≈ running bill, NOT PAID, and **Complete in POS** (web → /table).
class _PendingTableCard extends StatelessWidget {
  final RestaurantTable table;
  const _PendingTableCard({required this.table});

  @override
  Widget build(BuildContext context) {
    final d = table.billDraft ?? const <String, dynamic>{};
    final billNo = (d['billNo'] ?? '').toString();
    final name = (d['customerName'] ?? '').toString();
    final phone = (d['customerPhone'] ?? '').toString();
    final saved = DateTime.tryParse((d['savedAt'] ?? '').toString())?.toLocal();
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF7ED),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.warning.withValues(alpha: 0.35)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          const Icon(Icons.schedule_rounded, size: 16, color: AppColors.warningDark),
          Text(billNo.isEmpty ? 'Draft' : billNo, style: AppText.title),
          _tag('Payment Pending', AppColors.warningDark, AppColors.warningSoft),
          _tag('NOT PAID', AppColors.error, AppColors.errorSoft),
        ]),
        const SizedBox(height: 6),
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Table ${table.name.isEmpty ? table.code : table.name}',
                  style: const TextStyle(fontWeight: FontWeight.w700)),
              Text([if (name.isNotEmpty) name, if (phone.isNotEmpty) phone].join(' · ').ifEmpty('—'),
                  style: AppText.caption),
              if (saved != null) Text(fmtDateTime(saved.toIso8601String()), style: AppText.caption),
            ]),
          ),
          Text('≈ ${inr0(table.runningBill)}',
              style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.muted)),
        ]),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.tonalIcon(
            icon: const Icon(Icons.point_of_sale_rounded, size: 18),
            label: const Text('Complete in POS'),
            onPressed: () => context.go('/floor'),
          ),
        ),
      ]),
    );
  }

  static Widget _tag(String t, Color fg, Color bg) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
        child: Text(t, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: fg)),
      );
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}
