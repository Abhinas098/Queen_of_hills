import 'dart:async';
import '../../../core/i18n/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/print/daily_sales_print.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/auth_state.dart';
import '../data/cancel_kot.dart';
import '../../kitchen/data/ops_models.dart';
import 'billing_register_screen.dart' show BillCard;
import 'cash_register_sheet.dart';
import 'more_reports_screens.dart';
import '../data/report_columns.dart';
import 'report_send_sheet.dart';
import 'select_all_bar.dart';
import '../data/billing_export.dart';
import '../data/kot_vs_billing.dart';
import '../../../core/billing/restaurant_tax.dart' show serverTaxesFoodByStockGroup;
import '../../menu/menu_state.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Full restaurant-reports experience — every web report, nothing missing.
///
/// kind: cancelled-kot | daily-sales | food/beverage/bar/bakery/open-item-sale
/// | waiter-report | cashier-report | repeat-customer-report | gst-wise
/// | nc-report | void-bill-report | deleted-bills-report
/// | kot-vs-billing | sale-dashboard | btc-report | event-report
/// | on-account-report | receipt-register | bar-stock-report | excise-report
///
/// Each report gets, like its web page:
///  * an overview hero on top with the important KPIs,
///  * its own filters (date range, presets, payment, module, search),
///  * rich rows carrying the web columns (chips for status / payment /
///    module / reason), and
///  * tap-through detail: audit logs, visit history, item breakdowns or a
///    complete all-fields sheet — so no web field is unreachable.
class GenericReportScreen extends ConsumerStatefulWidget {
  final String kind;
  const GenericReportScreen({super.key, required this.kind});

  @override
  ConsumerState<GenericReportScreen> createState() =>
      _GenericReportScreenState();
}

class _Kpi {
  final String value;
  final String label;
  final Color? color;
  const _Kpi(this.value, this.label, [this.color]);
}

class _Field {
  final String label;
  final String value;
  final bool mono;
  final Color? color;
  const _Field(this.label, this.value,
      {this.mono = false, this.color});
}

class _GenericReportScreenState extends ConsumerState<GenericReportScreen> {
  late DateTime _from;
  late DateTime _to;

  /// Web Reset clears From/To (empty = no date limit; server skips the date filter). Only the
  /// reports whose web page has that Reset (+ KOT vs Billing, which opens empty) can be in this
  /// state; the others reset back to their opening range, exactly like web.
  bool _noDates = false;
  bool get _canClearDates => const {
        'cancelled-kot',
        'all-item-sale',
        'food-sale',
        'beverage-sale',
        'bar-sale',
        'bakery-sale',
        'open-item-sale',
        'gst-wise',
        'nc-report',
        'void-bill-report',
        'deleted-bills-report',
        'kot-vs-billing',
        'btc-report',
        'event-report',
        'on-account-report',
      }.contains(widget.kind);
  String? get _fromQ => _noDates ? null : dayStr(_from);
  String? get _toQ => _noDates ? null : dayStr(_to);
  List _rows = [];
  Map<String, dynamic> _extra = {};
  Map<String, dynamic> _summary = {};
  bool _loading = true;
  String? _error;
  final _search = TextEditingController();
  Timer? _deb;
  String _serverQ = '';

  /// Category-sale payment filter (web values, sent straight through).
  String _pay = 'all';

  /// Deleted-bills module filter (web values; All omits the param).
  String _module = 'All';

  /// NC Report toggle (web NcReport.jsx): All / NC Orders / White Bills.
  String _ncType = 'all';

  /// Bar Stock / Excise "Item" picker ('' = every liquor item).
  String _item = '';

  bool get _isLiquorReport => widget.kind == 'bar-stock-report' || widget.kind == 'excise-report';

  /// Quick date chips each web report offers.
  List<String> get _presets => switch (widget.kind) {
        'daily-sales' || 'sale-dashboard' => const ['today', 'yesterday', 'month', 'days30'],
        'bar-stock-report' || 'excise-report' => const ['today', 'week', 'month'],
        _ => const [],
      };

  String get _ncNoun => switch (_ncType) {
        'nc' => 'NC orders',
        'white' => 'White Bills',
        _ => 'NC & White Bills',
      };

  bool get _isCategory => const {
        'all-item-sale',
        'food-sale',
        'beverage-sale',
        'bar-sale',
        'bakery-sale',
        'open-item-sale'
      }.contains(widget.kind);

  bool get _isSaleDash => widget.kind == 'sale-dashboard';

  /// Web renders these through BillingRegister itself, so they get its row checkboxes: Export
  /// and Send act on the ticked bills.
  bool get _isRegister =>
      const {'btc-report', 'event-report', 'on-account-report'}.contains(widget.kind);
  final Set<String> _selected = {};

  String _txId(Map m) => (m['txId'] ?? m['_id'] ?? '').toString();

  List<PosTransaction> _picked() => [
        for (final raw in _filtered())
          if (raw is Map && _selected.contains(_txId(raw)))
            PosTransaction.fromJson(Map<String, dynamic>.from(raw))
      ];

  /// Web export columns + totals for the ticked bills; null (with a hint) when none are ticked.
  ReportTable? _registerTable() {
    final bills = _picked();
    if (bills.isEmpty) {
      showAppSnack(context, 'Tick the bills first, or use Select all.', error: true);
      return null;
    }
    final x = billingExport(bills);
    return ReportTable(
        title: _title,
        subtitle: _noDates
            ? 'Date Range: All'
            : 'Date Range: ${billingDate(dayStr(_from))} to ${billingDate(dayStr(_to))}',
        headers: billingExportHeaders,
        rows: x.rows,
        totals: x.totals,
        layout: billingExportLayout);
  }

  bool get _isKvb => widget.kind == 'kot-vs-billing';

  /// Reports whose search runs server-side (web `search` param).
  bool get _serverSearch => const {
        'waiter-report',
        'repeat-customer-report',
        'void-bill-report',
        'btc-report',
        'event-report',
        'on-account-report',
        'receipt-register',
      }.contains(widget.kind);

  String get _title {
    switch (widget.kind) {
      case 'cancelled-kot':
        return 'Cancel KOT Report';
      case 'daily-sales':
        return 'Daily Sales Report';
      case 'all-item-sale':
        return 'All Item Sales';
      case 'food-sale':
        return 'Food Sale';
      case 'beverage-sale':
        return 'Beverage Sale';
      case 'bar-sale':
        return 'Bar Sale';
      case 'bakery-sale':
        return 'Bakery Sale';
      case 'open-item-sale':
        return 'Open Item Report';
      case 'waiter-report':
        return 'Waiter Report';
      case 'cashier-report':
        return 'Cashier Report';
      case 'repeat-customer-report':
        return 'Repeated Customer Report';
      case 'gst-wise':
        return 'Gst Wise Guest';
      case 'nc-report':
        return 'NC Report';
      case 'void-bill-report':
        return 'Cancel Bill Report';
      case 'deleted-bills-report':
        return 'Cancelled Bills Report';
      case 'kot-vs-billing':
        return 'KOT vs Billing';
      case 'sale-dashboard':
        return 'Sale Dashboard';
      case 'btc-report':
        return 'BTC Report';
      case 'event-report':
        return 'Event Report';
      case 'on-account-report':
        return 'On Account Report';
      case 'bar-stock-report':
        return 'Bar Stock Report';
      case 'excise-report':
        return 'Excise Report';
      case 'receipt-register':
        return 'Receipt Register';
      default:
        return 'Report';
    }
  }

  IconData get _icon {
    switch (widget.kind) {
      case 'cancelled-kot':
        return Icons.cancel_outlined;
      case 'daily-sales':
        return Icons.calendar_month_rounded;
      case 'all-item-sale':
        return Icons.list_alt_rounded;
      case 'food-sale':
        return Icons.lunch_dining_rounded;
      case 'beverage-sale':
        return Icons.local_cafe_rounded;
      case 'bar-sale':
        return Icons.local_bar_rounded;
      case 'bakery-sale':
        return Icons.cake_rounded;
      case 'open-item-sale':
        return Icons.edit_note_rounded;
      case 'waiter-report':
        return Icons.room_service_rounded;
      case 'cashier-report':
        return Icons.point_of_sale_rounded;
      case 'repeat-customer-report':
        return Icons.repeat_rounded;
      case 'gst-wise':
        return Icons.badge_rounded;
      case 'nc-report':
        return Icons.card_giftcard_rounded;
      case 'void-bill-report':
        return Icons.delete_outline_rounded;
      case 'deleted-bills-report':
        return Icons.history_rounded;
      case 'kot-vs-billing':
        return Icons.compare_arrows_rounded;
      case 'sale-dashboard':
        return Icons.dashboard_rounded;
      case 'btc-report':
        return Icons.currency_bitcoin_rounded;
      case 'event-report':
        return Icons.celebration_rounded;
      case 'on-account-report':
        return Icons.account_balance_wallet_rounded;
      case 'bar-stock-report':
        return Icons.local_bar_rounded;
      case 'excise-report':
        return Icons.gavel_rounded;
      case 'receipt-register':
        return Icons.receipt_long_rounded;
      default:
        return Icons.bar_chart_rounded;
    }
  }

  String get _searchHint {
    switch (widget.kind) {
      case 'cancelled-kot':
        return 'Search KOT, table, item, remark…';
      case 'all-item-sale':
      case 'food-sale':
      case 'beverage-sale':
      case 'bar-sale':
      case 'bakery-sale':
      case 'open-item-sale':
        return 'Search dish, bill, table…';
      case 'waiter-report':
        return 'Search waiter name…';
      case 'cashier-report':
        return 'Search cashier…';
      case 'repeat-customer-report':
        return 'Search name or mobile…';
      case 'gst-wise':
        return 'Search guest, company, bill, GSTIN…';
      case 'nc-report':
        return 'Search order, bill, table, waiter, reason…';
      case 'void-bill-report':
        return 'Search bill, order, guest, reason, staff…';
      case 'deleted-bills-report':
        return 'Search bill, guest, reference, staff…';
      case 'kot-vs-billing':
        return 'Search KOT No or Table…';
      case 'btc-report':
      case 'event-report':
      case 'on-account-report':
        return 'Search bill, guest, company, table…';
      case 'bar-stock-report':
      case 'excise-report':
        return 'Search item, brand, supplier…';
      case 'receipt-register':
        return 'Search receipt, bill, guest, method…';
      default:
        return 'Search…';
    }
  }

  bool get _showSearch =>
      !_isSaleDash && widget.kind != 'daily-sales';

  /// Web gates report send on these tenant flags; when absent, an older server
  /// simply doesn't offer the action.
  bool get _canSend {
    final pc = ref.read(currentUserProvider)?.printConfig ?? const {};
    return pc['whatsappReportEnabled'] == true || pc['emailReportEnabled'] == true;
  }

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    // Web defaults: most reports open on today; repeat + sale dashboard
    // open on the running month.
    if (widget.kind == 'repeat-customer-report' || _isSaleDash) {
      _from = DateTime(now.year, now.month, 1);
    } else {
      _from = DateTime(now.year, now.month, now.day);
    }
    _to = DateTime(now.year, now.month, now.day);
    _noDates = widget.kind == 'kot-vs-billing'; // web opens this one with empty From/To
    _search.addListener(_onSearch);
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _deb?.cancel();
    _search.removeListener(_onSearch);
    _search.dispose();
    super.dispose();
  }

  void _onSearch() {
    setState(() {});
    if (!_serverSearch) return;
    _deb?.cancel();
    _deb = Timer(const Duration(milliseconds: 600), () {
      final q = _search.text.trim();
      if (q != _serverQ) {
        _serverQ = q;
        _load();
      }
    });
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
      });
      _load();
    }
  }

  String get _rangeLabel {
    String d(DateTime v) =>
        '${v.day.toString().padLeft(2, '0')} ${_mon(v.month)} ${v.year}';
    return _noDates ? 'All dates' : '${d(_from)} → ${d(_to)}';
  }

  /// Web "Reset": clears search + every filter and, where web does, the dates (no date selected
  /// → all data). Reports without a date reset on web return to their opening range instead.
  void _resetAll() {
    final now = DateTime.now();
    _search.clear();
    setState(() {
      _serverQ = '';
      _pay = 'all';
      _module = 'All';
      _ncType = 'all'; // web default view
      _item = '';
      if (_canClearDates) {
        _noDates = true;
      } else {
        _from = (widget.kind == 'repeat-customer-report' || _isSaleDash)
            ? DateTime(now.year, now.month, 1)
            : DateTime(now.year, now.month, now.day);
        _to = DateTime(now.year, now.month, now.day);
      }
    });
    _load();
  }

  static String _mon(int m) => const [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
      ][m - 1];

  /// Only the newest request may answer (dates or filters changed while one was running).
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
      final f = _fromQ;
      final t = _toQ;
      List rows = [];
      Map<String, dynamic> extra = {};
      Map<String, dynamic> summary = {};
      switch (widget.kind) {
        case 'cancelled-kot':
          final kots = await Future.wait([
            repo.kotRegister({'dateFrom': f, 'dateTo': t}),
            repo.kotRegister(
                {'dateFrom': f, 'dateTo': t, 'status': 'cancelled'}),
          ]);
          rows = cancelKotEntries(kots[0], kots[1]);
          break;
        case 'daily-sales':
          final d = await repo.dailySales(dateFrom: f, dateTo: t);
          rows = (d['rows'] as List?) ?? [];
          extra = {
            'mtd': d['mtd'],
            'mtdPrevMonth': d['mtdPrevMonth'],
            'apd': d['apd']
          };
          break;
        case 'all-item-sale':
        case 'food-sale':
        case 'beverage-sale':
        case 'bar-sale':
        case 'bakery-sale':
        case 'open-item-sale':
          final cat = widget.kind == 'all-item-sale' ? 'all' : widget.kind.replaceAll('-sale', '');
          rows = await repo.categorySale({
            'category': cat,
            'dateFrom': f,
            'dateTo': t,
            if (_pay != 'all') 'paymentMethod': _pay,
          });
          break;
        case 'waiter-report':
          rows = await repo.waiterReport({
            'dateFrom': f,
            'dateTo': t,
            if (_serverQ.isNotEmpty) 'search': _serverQ,
          });
          break;
        case 'cashier-report':
          rows =
              await repo.cashierReport({'dateFrom': f, 'dateTo': t});
          break;
        case 'repeat-customer-report':
          final d = await repo.repeatCustomers(
              f: f, t: t, s: _serverQ.isEmpty ? null : _serverQ);
          rows = (d['rows'] as List?) ?? [];
          extra = {
            'summary': (d['summary'] is Map)
                ? Map<String, dynamic>.from(d['summary'])
                : <String, dynamic>{}
          };
          break;
        case 'gst-wise':
          rows = await repo.billingRegisterRows(
              {'dateFrom': f, 'dateTo': t, 'gstOnly': 'true'});
          break;
        case 'nc-report': {
          final all = await repo.ncReport(
              f: f,
              t: t,
              includeWhiteBill: true); // web always asks; the toggle filters on screen
          rows = _ncType == 'all'
              ? all
              : all.where((r) {
                  final type = (r['type'] ?? '').toString();
                  return _ncType == 'white'
                      ? type == 'white-bill'
                      : type != 'white-bill';
                }).toList();
          break;
        }
        case 'void-bill-report':
          rows = await repo.voidBills(
              f: f, t: t, s: _serverQ.isEmpty ? null : _serverQ);
          break;
        case 'deleted-bills-report':
          rows = await repo.deletedBills(
              f: f,
              t: t,
              m: _module == 'All' ? null : _module.toLowerCase());
          break;
        case 'kot-vs-billing':
          rows = await _loadKotVsBilling(repo);
          break;
        case 'sale-dashboard':
          summary = await repo.dashboardSummary(
              dateFrom: f, dateTo: t);
          break;
        case 'btc-report':
          rows = await repo.billingRegisterRows({
            'dateFrom': f,
            'dateTo': t,
            'paymentMethod': 'btc',
            if (_serverQ.isNotEmpty) 'search': _serverQ,
          });
          break;
        case 'event-report':
          rows = await repo.billingRegisterRows({
            'dateFrom': f,
            'dateTo': t,
            'isEvent': 'true',
            if (_serverQ.isNotEmpty) 'search': _serverQ,
          });
          break;
        case 'on-account-report':
          rows = await repo.billingRegisterRows({
            'dateFrom': f,
            'dateTo': t,
            'paymentMethod': 'onaccount',
            if (_serverQ.isNotEmpty) 'search': _serverQ,
          });
          break;
        case 'receipt-register':
          rows = [
            for (final r in await repo.receiptRegister(f: f, t: t)) _receiptRow(r)
          ];
          break;
        // Web BarStockReport / ExciseReport: only items tagged "Liquor Item" in Stock Item Master —
        // the ledger itself carries every raw material ever moved.
        case 'bar-stock-report':
          rows = [
            for (final r in await repo.inventorySectionReport(section: 'Bar', from: f, to: t))
              if (r['isLiquor'] == true) r
          ];
          break;
        case 'excise-report':
          rows = [
            for (final r in await repo.ledgerReport(f: f, t: t))
              if (r['isLiquor'] == true) r
          ];
          break;
      }
      if (!mounted || request != _request) return;
      setState(() {
        _rows = rows;
        _extra = extra;
        _summary = summary;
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

  /// `/reports/receipt-register` rows are {source, date, billNo, guestName, mode, amount,
  /// receivedBy, isPartial} (web hotel ReceiptRegister). Map them onto the keys this screen's
  /// card / drawer / export read, so Module / Method / Date are not blank.
  Map<String, dynamic> _receiptRow(Map<String, dynamic> r) {
    const sources = {
      'restaurant': 'Restaurant',
      'hotel': 'Hotel Checkout',
      'other-services': 'Other Services',
      'banquet': 'Banquet',
    };
    final src = (r['source'] ?? '').toString();
    return {
      ...r,
      'module': sources[src] ?? src,
      'paymentMethod': (r['mode'] ?? '').toString(),
      'receiptDate': r['date'],
      'status': r['isPartial'] == true ? 'Partial receipt' : '',
    };
  }

  /// Web KotVsBillingReport: the running orders that have a kitchen ticket, from the same two
  /// endpoints the web page reads (rules in data/kot_vs_billing.dart).
  Future<List<Map<String, dynamic>>> _loadKotVsBilling(RestaurantRepository repo) async {
    final config = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    final gst = config['gstRegistered'] == true;
    final vat = config['vatRegistered'] == true;
    // The tax of a line comes from its menu item's Stock Group.
    if ((gst || vat) && ref.read(menuProvider).items.isEmpty) {
      await ref.read(menuProvider.notifier).load();
      final menu = ref.read(menuProvider);
      if (menu.items.isEmpty && menu.error != null) throw ApiException(menu.error!);
    }
    final orders = repo.activeOrders();
    final tickets = repo.kitchenTickets();
    await Future.wait<Object>([orders, tickets]);
    return kotVsBillingRows(
      orders: await orders,
      ticketOrderIds: {for (final t in await tickets) if ((t.orderId ?? '').isNotEmpty) t.orderId!},
      categoryById: ref.read(menuCategoryByIdProvider),
      stockTaxById: ref.read(menuStockTaxByIdProvider),
      gstRegistered: gst,
      vatRegistered: vat,
      foodDefaultGst: serverTaxesFoodByStockGroup(config) ? 0 : 5,
      from: _noDates ? null : _from,
      to: _noDates ? null : _to,
    );
  }

  // ── Overview ──────────────────────────────────────────────────────

  List<Map<String, dynamic>>? _maps;
  List? _mapsFrom;

  List<_Kpi> _kpis() {
    List<Map<String, dynamic>> maps() {
      if (_maps == null || !identical(_mapsFrom, _rows)) {
        _mapsFrom = _rows;
        _maps = _rows.whereType<Map>().map(Map<String, dynamic>.from).toList();
      }
      return _maps!;
    }
    double sum(String k) =>
        maps().fold<double>(0, (s, m) => s + toDouble(m[k]));
    int distinct(String k) =>
        maps().map((m) => (m[k] ?? '').toString()).toSet().length;

    switch (widget.kind) {
      case 'cancelled-kot': {
        final v = sum('amount');
        final n = _rows.length;
        return [
          _Kpi('$n', 'cancelled'),
          _Kpi(inr0(v), 'value lost'),
          _Kpi(inr0(n > 0 ? v / n : 0), 'avg / KOT'),
        ];
      }
      case 'daily-sales': {
        final food = sum('foodSale');
        final bev = sum('beverageSale');
        final liquor = sum('liquorSale');
        final net = sum('netSale');
        final tax = sum('tax');
        final gross = sum('grossSale');
        final bills = maps().fold<int>(0, (s, m) => s + toInt(m['billCount']));
        final pax = maps().fold<int>(0, (s, m) => s + toInt(m['pax']));
        // Web mtdTrend: arrow + % change of This Month's MTD vs last month's same-date MTD.
        final mtd = toDouble(_extra['mtd']);
        final prev = toDouble(_extra['mtdPrevMonth']);
        final trend = mtd == prev
            ? ''
            : ' ${mtd > prev ? '↑' : '↓'}${prev > 0 ? ' ${((mtd - prev).abs() / prev * 100).toStringAsFixed(1)}%' : ''}';
        return [
          _Kpi(inr0(gross), 'gross sale'),
          _Kpi(inr0(net), 'net sale'),
          _Kpi(inr0(tax), 'GST tax'),
          _Kpi('$bills', 'bills'),
          _Kpi(inr0(food), 'food'),
          _Kpi(inr0(bev), 'beverage'),
          _Kpi(inr0(liquor), 'liquor'),
          // Web "Cash / Card / UPI Collection" cards.
          _Kpi(inr0(sum('cash')), 'cash collection'),
          _Kpi(inr0(sum('card')), 'card collection'),
          _Kpi(inr0(sum('upi')), 'UPI collection'),
          _Kpi(pax > 0 ? inr0(gross / pax) : inr0(0), 'avg / cover'),
          _Kpi('${toInt(maps().isNotEmpty ? pax : 0)}', 'covers'),
          _Kpi('${inr0(mtd)}$trend', 'MTD this month'),
          _Kpi(inr0(prev), 'MTD last month'),
          _Kpi(inr0(toDouble(_extra['apd'])), 'avg / day',
              AppColors.peach),
        ];
      }
      case 'all-item-sale':
      case 'food-sale':
      case 'beverage-sale':
      case 'bar-sale':
      case 'bakery-sale':
      case 'open-item-sale': {
        var qty = 0.0;
        for (final m in maps()) {
          qty += toDouble(m['quantity']);
        }
        final rev = sum('lineTotal');
        final bills = distinct('billNo');
        return [
          _Kpi(numQty(qty), 'items sold'),
          _Kpi(inr0(rev), 'revenue'),
          _Kpi('$bills', 'bills'),
          _Kpi(inr0(qty > 0 ? rev / qty : 0), 'avg price'),
        ];
      }
      case 'waiter-report': {
        final kots = maps().fold<int>(0, (s, m) => s + toInt(m['totalKot']));
        final bills =
            maps().fold<int>(0, (s, m) => s + toInt(m['totalBills']));
        final net = sum('netSale');
        final disc = sum('discountGiven');
        return [
          _Kpi('$kots', 'KOTs'),
          _Kpi('$bills', 'bills'),
          _Kpi(inr0(net), 'net sale'),
          _Kpi(inr0(disc), 'discount'),
        ];
      }
      case 'cashier-report': {
        final bills =
            maps().fold<int>(0, (s, m) => s + toInt(m['totalBills']));
        final net = sum('netSale');
        final cash = sum('cash');
        final exp = sum('expectedCash');
        return [
          _Kpi('$bills', 'bills'),
          _Kpi(inr0(net), 'net sale'),
          _Kpi(inr0(cash), 'cash'),
          _Kpi(inr0(exp), 'expected'),
        ];
      }
      case 'repeat-customer-report': {
        final s = _extra['summary'];
        if (s is Map && s.isNotEmpty) {
          final total = toInt(s['totalUniqueCustomers'] ?? s['totalCustomers'] ?? s['uniqueCustomers']);
          return [
            _Kpi('$total', 'unique guests'),
            _Kpi('${toInt(s['repeatedCustomers'])}', 'repeated'),
            _Kpi('${toInt(s['totalVisitsByRepeated'])}', 'repeat visits'),
            _Kpi(inr0(toDouble(s['totalSalesFromRepeated'])), 'repeat sales',
                AppColors.peach),
          ];
        }
        final rep =
            maps().where((m) => toInt(m['visitCount']) > 1).toList();
        return [
          _Kpi('${maps().length}', 'unique guests'),
          _Kpi('${rep.length}', 'repeated'),
          _Kpi(
              '${rep.fold<int>(0, (a, m) => a + toInt(m['visitCount']))}',
              'repeat visits'),
          _Kpi(
              inr0(rep.fold<double>(
                  0, (a, m) => a + toDouble(m['totalSales']))),
              'repeat sales',
              AppColors.peach),
        ];
      }
      case 'gst-wise': {
        var taxable = 0.0;
        var tax = 0.0;
        var total = 0.0;
        for (final m in maps()) {
          final t = toDouble(m['taxAmount'] ?? m['tax']);
          final a = toDouble(m['amount']);
          tax += t;
          total += a;
          final tb = toDouble(m['taxable'],
              toDouble(m['subtotal']) > 0 ? toDouble(m['subtotal']) : a - t);
          taxable += tb;
        }
        return [
          _Kpi('${maps().length}', 'invoices'),
          _Kpi(inr0(taxable), 'taxable'),
          _Kpi(inr0(tax), 'GST tax'),
          _Kpi(inr0(total), 'invoice value', AppColors.peach),
        ];
      }
      case 'nc-report': {
        final v = sum('amount');
        final n = _rows.length;
        var pax = 0;
        for (final m in maps()) {
          pax += toInt(m['pax'], 1);
        }
        return [
          _Kpi('$n', _ncNoun),
          _Kpi('$pax', 'total guests (pax)'),
          _Kpi(inr0(v), 'total value'),
          _Kpi(inr0(n > 0 ? v / n : 0), 'avg / order'),
        ];
      }
      case 'void-bill-report': {
        final v = sum('amount');
        final n = _rows.length;
        return [
          _Kpi('$n', 'void bills'),
          _Kpi(inr0(v), 'void value'),
          _Kpi('${distinct('tableName')}', 'tables hit'),
          _Kpi(inr0(n > 0 ? v / n : 0), 'avg void'),
        ];
      }
      case 'deleted-bills-report': {
        final v = sum('amount');
        final n = _rows.length;
        return [
          _Kpi('$n', 'cancelled'),
          _Kpi(inr0(v), 'value lost'),
          _Kpi('${distinct('module')}', 'modules'),
          _Kpi(inr0(n > 0 ? v / n : 0), 'avg bill'),
        ];
      }
      case 'kot-vs-billing': {
        // Web summary chips follow the search.
        final shown = _filtered().whereType<Map>();
        double total(String k) => shown.fold<double>(0, (s, m) => s + toDouble(m[k]));
        final diff = total('kvbDiff');
        return [
          _Kpi('${shown.length}', 'records'),
          _Kpi(inr(total('kvbKot')), 'KOT total'),
          _Kpi(inr(total('kvbTax')), 'tax'),
          _Kpi(inr(total('kvbBill')), 'bill total'),
          _Kpi(signedMoney(diff), 'difference', diff >= 0 ? AppColors.success : AppColors.error),
        ];
      }
      case 'sale-dashboard': {
        final total = _summary['total'] is Map
            ? Map<String, dynamic>.from(_summary['total'])
            : <String, dynamic>{};
        final byCat = _summary['byCategory'];
        final cats = byCat is Map ? byCat.length : 0;
        final count = toInt(total['count']);
        final revenue = toDouble(total['amount']);
        return [
          _Kpi('$count', 'invoices'),
          _Kpi(inr0(revenue), 'revenue', AppColors.peach),
          _Kpi(inr0(count > 0 ? revenue / count : 0), 'avg bill'),
          _Kpi('$cats', 'categories live'),
        ];
      }
      case 'btc-report':
      case 'event-report':
      case 'on-account-report': {
        final v = sum('amount');
        final n = _rows.length;
        return [
          _Kpi('$n', 'bills'),
          _Kpi(inr0(v), 'total value', AppColors.peach),
          _Kpi(inr0(n > 0 ? v / n : 0), 'avg bill'),
          _Kpi('${distinct('companyName')}', 'companies'),
        ];
      }
      case 'bar-stock-report': {
        final qty = sum('closing');
        return [
          _Kpi('${maps().length}', 'liquor items'),
          _Kpi(numQty(sum('opening')), 'opening'),
          _Kpi(numQty(sum('allottedIn')), 'received'),
          _Kpi(numQty(sum('consumedOut')), 'sold'),
          _Kpi(numQty(qty), 'closing', AppColors.peach),
        ];
      }
      case 'excise-report': {
        final bl = maps().fold<double>(0, (s, m) {
          final unit = (m['unit'] ?? '').toString().toUpperCase();
          return s + (unit == 'ML' ? toDouble(m['closing']) / 1000 : 0);
        });
        return [
          _Kpi('${maps().length}', 'brands'),
          _Kpi(numQty(sum('opening')), 'opening'),
          _Kpi(numQty(sum('purchased')), 'receipts'),
          _Kpi(numQty(sum('allotted')), 'issues'),
          _Kpi('${bl.toStringAsFixed(3)} BL', 'closing (BL)', AppColors.peach),
        ];
      }
      case 'receipt-register': {
        final v = sum('amount');
        return [
          _Kpi('${_rows.length}', 'receipts'),
          _Kpi(inr0(v), 'collected', AppColors.peach),
          _Kpi('${distinct('paymentMethod')}', 'methods'),
          _Kpi('${distinct('companyName')}', 'parties'),
        ];
      }
      default: {
        final total = _rows.fold<double>(
            0,
            (s, r) => s +
                (r is Map
                    ? _spec(Map<String, dynamic>.from(r)).amount
                    : 0));
        return [
          _Kpi('${_rows.length}', 'rows'),
          _Kpi(inr0(total), 'total', AppColors.peach),
        ];
      }
    }
  }

  Widget _hero() {
    final kpis = _kpis();
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.char, Color(0xFF3A2415)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(AppSpacing.radiusXl),
        boxShadow: [
          BoxShadow(
            color: AppColors.char.withValues(alpha: 0.28),
            blurRadius: 22,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(_icon, color: AppColors.peach, size: 20),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            color: Colors.white,
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.2)),
                    const SizedBox(height: 1),
                    Text(_rangeLabel,
                        style: AppText.caption.copyWith(
                            color: Colors.white60,
                            fontFeatures: const [
                              FontFeature.tabularFigures()
                            ])),
                  ]),
            ),
          ]),
          const SizedBox(height: 12),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate:
                SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              // sized by the two text lines, not by screen width (clipped on narrow phones)
              mainAxisExtent: 18 + MediaQuery.textScalerOf(context).scale(42),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
            ),
            itemCount: kpis.length,
            itemBuilder: (_, i) => Container(
              padding: const EdgeInsets.symmetric(
                  horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.07),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                    color: Colors.white.withValues(alpha: 0.09)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(kpis[i].value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                          color: kpis[i].color ?? Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          fontFeatures: const [
                            FontFeature.tabularFigures()
                          ])),
                  Text(kpis[i].label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption
                          .copyWith(color: Colors.white60)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ── Filters ───────────────────────────────────────────────────────

  static const _payMethods = [
    'all', 'cash', 'card', 'upi', 'wallet', 'split',
    'btc', 'check', 'banktransfer', 'room',
    // 'online', // web Category Sale has no Online option (the server matches it literally)
  ];

  static String _payLabel(String v) {
    switch (v) {
      case 'btc':
        return 'Company (BTC)';
      case 'check':
        return 'Cheque';
      case 'banktransfer':
        return 'Bank Transfer';
      case 'online':
        return 'Online';
      default:
        return v[0].toUpperCase() + v.substring(1);
    }
  }

  /// Filters this report offers (they re-query the server, so options carry no counts):
  /// payment method on the category-sale reports, module on Deleted Bills.
  List<FilterGroup> _reportFilterGroups() => [
        if (_isCategory)
          FilterGroup(
            id: 'pay',
            title: 'Payment method',
            icon: Icons.payments_outlined,
            selected: {_pay},
            onSelect: (v) {
              setState(() => _pay = v);
              _load();
            },
            onClear: () {
              setState(() => _pay = 'all');
              _load();
            },
            options: [for (final p in _payMethods) FilterPillItem(value: p, label: p == 'all' ? 'All' : _payLabel(p))],
          ),
        if (widget.kind == 'nc-report')
          FilterGroup(
            id: 'ncType',
            title: 'Bill type',
            icon: Icons.card_giftcard_rounded,
            selected: {_ncType},
            onSelect: (v) {
              setState(() => _ncType = v);
              _load();
            },
            onClear: () {
              setState(() => _ncType = 'all');
              _load();
            },
            options: const [
              FilterPillItem(value: 'all', label: 'All'),
              FilterPillItem(value: 'nc', label: 'NC Orders'),
              FilterPillItem(value: 'white', label: 'White Bills'),
            ],
          ),
        if (_isLiquorReport)
          FilterGroup(
            id: 'item',
            title: 'Item',
            icon: Icons.local_bar_rounded,
            selected: {_item},
            onSelect: (v) => setState(() => _item = v),
            onClear: () => setState(() => _item = ''),
            options: [
              const FilterPillItem(value: '', label: 'All items'),
              for (final name in _distinct('item')) FilterPillItem(value: name, label: name),
            ],
          ),

        // Receipt Register Source / Payment Mode filters — commented out: web has this report under
        // Hotel, not Restaurant. To enable, add the fields `String _source = 'all', _mode = 'all';`,
        // reset them in _resetAll, uncomment these groups and the matching check in _filtered().
        // if (widget.kind == 'receipt-register') ...[
          // FilterGroup(
            // id: 'source',
            // title: 'Source',
            // icon: Icons.apps_rounded,
            // selected: {_source},
            // onSelect: (v) => setState(() => _source = v),
            // onClear: () => setState(() => _source = 'all'),
            // options: [
              // const FilterPillItem(value: 'all', label: 'All Sources'),
              // for (final name in _distinct('module')) FilterPillItem(value: name, label: name),
            // ],
          // ),
          // FilterGroup(
            // id: 'mode',
            // title: 'Payment Mode',
            // icon: Icons.payments_outlined,
            // selected: {_mode},
            // onSelect: (v) => setState(() => _mode = v),
            // onClear: () => setState(() => _mode = 'all'),
            // options: [
              // const FilterPillItem(value: 'all', label: 'All Modes'),
              // for (final m in _distinct('paymentMethod'))
                // FilterPillItem(value: m, label: paymentMethodLabel(m)),
            // ],
          // ),
        // ],
        if (widget.kind == 'deleted-bills-report')
          FilterGroup(
            id: 'module',
            title: 'Module',
            icon: Icons.apps_rounded,
            selected: {_module},
            onSelect: (v) {
              setState(() => _module = v);
              _load();
            },
            onClear: () {
              setState(() => _module = 'All');
              _load();
            },
            options: const [
              FilterPillItem(value: 'All', label: 'All modules'),
              FilterPillItem(value: 'Restaurant', label: 'Restaurant'),
              FilterPillItem(value: 'Hotel', label: 'Hotel'),
              FilterPillItem(value: 'Banquet', label: 'Banquet'),
            ],
          ),
      ];

  void _preset(DateTime from, DateTime to) {
    setState(() {
      _from = from;
      _to = to;
      _noDates = false;
    });
    _load();
  }

  Widget _filters() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Date range — always visible, one tap.
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
          child: GestureDetector(
            onTap: () {
              HapticFeedback.selectionClick();
              _pickDates();
            },
            behavior: HitTestBehavior.opaque,
            child: Container(
              padding: const EdgeInsets.symmetric(
                  horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius:
                    BorderRadius.circular(AppSpacing.radiusMd),
                border: Border.all(color: AppColors.lineSoft),
              ),
              child: Row(children: [
                Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                      color: AppColors.primaryFaint,
                      borderRadius: BorderRadius.circular(10)),
                  child: const Icon(
                      Icons.calendar_month_rounded,
                      size: 17,
                      color: AppColors.primaryDeep),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                      crossAxisAlignment:
                          CrossAxisAlignment.start,
                      children: [
                        Text(_rangeLabel,
                            style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                                fontFeatures: [
                                  FontFeature.tabularFigures()
                                ])),
                        const Text('Tap to change range',
                            style: AppText.caption),
                      ]),
                ),
                TextButton.icon(
                  onPressed: _resetAll,
                  icon: const Icon(Icons.restart_alt_rounded, size: 18),
                  label: const Text('Reset'),
                  style: TextButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(horizontal: 8)),
                ),
                const Icon(Icons.expand_more_rounded,
                    color: AppColors.muted),
              ]),
            ),
          ),
        ),
        if (_presets.isNotEmpty)
          _PresetRail(
            presets: _presets,
            onSelect: (from, to) => _preset(from, to),
          ),
        if (_showSearch)
          _reportFilterGroups().isEmpty
              ? Padding(
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 6),
                  child: MobileSearchBar(
                    controller: _search,
                    hint: _searchHint,
                    onChanged: (_) {},
                  ),
                )
              : SearchFilterBar(
                  controller: _search,
                  hint: _searchHint,
                  padding: const EdgeInsets.fromLTRB(16, 6, 16, 2),
                  onChanged: (_) {},
                  sheetTitle: 'Filters',
                  onClearAll: _resetAll,
                  groupsBuilder: _reportFilterGroups,
                  resultLabel: () {
                    final n = _filtered().length;
                    return 'Show $n result${n == 1 ? '' : 's'}';
                  },
                ),
      ],
    );
  }

  /// Distinct non-empty values of [key] across the loaded rows (filter options).
  List<String> _distinct(String key) => ({
        for (final r in _rows.whereType<Map>())
          if ((r[key] ?? '').toString().isNotEmpty) r[key].toString()
      }.toList()
        ..sort());

  // ── Rows ──────────────────────────────────────────────────────────

  List? _shown;
  List? _shownFrom;
  String _shownKey = '';
  /// Lower-case search text of a row, worked out once per row.
  final _searchText = Expando<String>();

  /// Rows after search and item filter. Asked for many times a frame (once per drawn row), so the
  /// answer is kept until the rows or the filters change.
  List _filtered() {
    final q = _search.text.trim().toLowerCase();
    final key = '$q|$_item';
    if (_shown != null && identical(_shownFrom, _rows) && key == _shownKey) return _shown!;
    final list = _rows.where((raw) {
      if (raw is! Map) return true;
      if (widget.kind == 'sale-dashboard') return true;
      final m = Map<String, dynamic>.from(raw);
      String s(String k) => (m[k] ?? '').toString();
      if (_isLiquorReport && _item.isNotEmpty && s('item') != _item) return false;
      // if (widget.kind == 'receipt-register') {
      //   if (_source != 'all' && s('module') != _source) return false;
      //   if (_mode != 'all' && s('paymentMethod') != _mode) return false;
      // }

      if (q.isEmpty) return true;
      if (_isKvb) return kotVsBillingMatches(raw, q);
      return (_searchText[raw] ??= () {
        final spec = _spec(m);
        // Web GstWiseGuest searches Guest, Company, Voucher No and GSTIN.
        final extra = widget.kind == 'gst-wise'
            ? '${s('custName')} ${s('companyName')} ${s('billNo')} ${s('orderNo')} ${s('gstin')}'
            : '';
        return '${spec.title} ${spec.sub} $extra'.toLowerCase();
      }())
          .contains(q);
    }).toList();
    _shownFrom = _rows;
    _shownKey = key;
    return _shown = list;
  }

  ({String title, String sub, double amount, List<Widget> tags, bool drill})
      _spec(Map<String, dynamic> m) {
    String s(String k) => (m[k] ?? '').toString().trim();
    String day(String k) {
      final v = s(k);
      return v.length >= 10 ? v.substring(0, 10) : v;
    }

    String join(List<String> parts) =>
        parts.where((p) => p.isNotEmpty && p != '—').join(' • ');
    String money(String label, String k) =>
        toDouble(m[k]) > 0 ? '$label ${inr0(toDouble(m[k]))}' : '';
    String moneyV(String label, double v) =>
        v > 0 ? '$label ${inr0(v)}' : '';
    String count(String k, String noun) =>
        toInt(m[k]) > 0 ? '${toInt(m[k])} $noun' : '';

    Widget tag(String text, Color fg, Color bg) => Container(
          padding:
              const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
              color: bg, borderRadius: BorderRadius.circular(99)),
          child: Text(text,
              style: TextStyle(
                  fontSize: 10.5,
                  height: 1.2,
                  fontWeight: FontWeight.w800,
                  color: fg)),
        );

    switch (widget.kind) {
      case 'cancelled-kot': {
        final full = s('cancelType') == 'Full KOT';
        return (
          title: 'KOT ${s('kotNo').isEmpty ? s('ticketNo') : s('kotNo')}',
          sub: join([
            day('date'),
            s('tableName'),
            s('particulars'),
            s('remark')
          ]),
          amount: toDouble(m['amount']),
          tags: [
            tag(full ? 'Full KOT' : 'Item cancel',
                full ? AppColors.errorDark : AppColors.warningDark,
                full ? AppColors.errorSoft : AppColors.warningSoft),
          ],
          drill: true,
        );
      }
      case 'daily-sales': {
        return (
          title: day('date'),
          sub: join([
            money('Net', 'netSale'),
            money('Tax', 'tax'),
            money('Food', 'foodSale'),
            money('Bev', 'beverageSale'),
            money('Liquor', 'liquorSale'),
            count('billCount', 'bills'),
            count('pax', 'covers'),
            money('Cash', 'cash'),
            money('Card', 'card'),
            money('UPI', 'upi'),
          ]),
          amount: toDouble(m['grossSale']),
          tags: const [],
          drill: true,
        );
      }
      case 'all-item-sale':
      case 'food-sale':
      case 'beverage-sale':
      case 'bar-sale':
      case 'bakery-sale':
      case 'open-item-sale': {
        return (
          title: s('particular'),
          sub: join([
            day('date'),
            s('billNo').isEmpty ? '' : 'Bill ${s('billNo')}',
            s('tableName'),
            'Qty ${numQty(toDouble(m['quantity']))}',
          ]),
          amount: toDouble(m['lineTotal']),
          tags: [
            if (s('paymentMethod').isNotEmpty)
              tag(s('paymentMethod').toUpperCase(),
                  AppColors.primaryDeep, AppColors.primarySoft),
          ],
          drill: true,
        );
      }
      case 'waiter-report': {
        final cancelled =
            toInt(m['cancelledKot']) + toInt(m['cancelledBills']);
        return (
          title: s('waiterName').isEmpty ? 'Unassigned' : s('waiterName'),
          sub: join([
            count('totalBills', 'bills'),
            count('totalKot', 'KOTs'),
            money('Disc', 'discountGiven'),
            money('Gross', 'grossSale'),
            money('GST', 'gst'),
          ]),
          amount: toDouble(m['netSale']),
          tags: [
            if (cancelled > 0)
              tag('$cancelled cancelled', AppColors.errorDark,
                  AppColors.errorSoft),
          ],
          drill: true,
        );
      }
      case 'cashier-report': {
        final short = toDouble(m['cashShortExcess']);
        final hasCount = m['actualCash'] != null;
        return (
          title: s('cashierName').isEmpty ? '—' : s('cashierName'),
          sub: join([
            count('totalBills', 'bills'),
            money('Cash', 'cash'),
            money('Card', 'card'),
            money('UPI', 'upi'),
            // Web CashierReport column "Cash Paid Out" (server key cashPaidOut).
            if (toDouble(m['cashPaidOut']) > 0) money('Paid out', 'cashPaidOut'),
            money('Expected', 'expectedCash'),
            if (hasCount)
              'Counted ${inr0(toDouble(m['actualCash']))}',
            if (hasCount && short != 0)
              '${short < 0 ? 'Short' : 'Excess'} ${inr0(short.abs())}',
          ]),
          amount: toDouble(m['netSale']),
          tags: [
            if (hasCount)
              tag(
                  short == 0
                      ? 'Tally OK'
                      : (short < 0 ? 'Short' : 'Excess'),
                  short == 0
                      ? AppColors.successDark
                      : (short < 0
                          ? AppColors.errorDark
                          : AppColors.warningDark),
                  short == 0
                      ? AppColors.successSoft
                      : (short < 0
                          ? AppColors.errorSoft
                          : AppColors.warningSoft)),
          ],
          drill: true,
        );
      }
      case 'repeat-customer-report': {
        final visits = toInt(m['visitCount']);
        return (
          title: s('name').isEmpty ? s('mobile') : s('name'),
          sub: join([
            s('mobile'),
            visits > 0 ? '$visits visit${visits == 1 ? '' : 's'}' : '',
            s('lastVisit').isEmpty
                ? ''
                : 'last ${day('lastVisit')}',
            money('Disc', 'totalDiscount'),
          ]),
          amount: toDouble(m['totalSales']),
          tags: [
            if (visits > 1)
              tag('Repeated ×$visits', AppColors.primaryDeep,
                  AppColors.primarySoft),
          ],
          drill: true,
        );
      }
      case 'gst-wise': {
        final name = s('companyName').isNotEmpty
            ? s('companyName')
            : s('custName');
        final gstin = s('gstin');
        final tax = toDouble(m['taxAmount'] ?? m['tax']);
        final amt = toDouble(m['amount']);
        final sub = toDouble(m['subtotal']);
        return (
          title: name.isEmpty ? 'Guest' : name,
          sub: join([
            s('billNo').isEmpty ? '' : 'Bill ${s('billNo')}',
            day('date'),
            moneyV('Taxable', sub > 0 ? sub : amt - tax),
            moneyV('Tax', tax),
          ]),
          amount: amt,
          tags: [
            tag(gstin.isEmpty ? 'No GSTIN' : gstin,
                gstin.isEmpty ? AppColors.muted : AppColors.successDark,
                gstin.isEmpty
                    ? AppColors.canvasDeep
                    : AppColors.successSoft),
          ],
          drill: true,
        );
      }
      case 'nc-report': {
        return (
          title: s('billNo').isNotEmpty ? s('billNo') : s('orderNo'),
          sub: join([
            day('date'),
            s('tableName'),
            s('waiterName'),
            if (s('generatedBy').isNotEmpty) 'billed by ${s('generatedBy')}',
            s('particulars')
          ]),
          amount: toDouble(m['amount']),
          tags: [
            tag(s('type') == 'white-bill' ? 'White Bill' : 'NC',
                AppColors.primaryDeep, AppColors.primarySoft),
            if (s('ncReason').isNotEmpty)
              tag(s('ncReason'), AppColors.warningDark,
                  AppColors.warningSoft),
          ],
          drill: true,
        );
      }
      case 'void-bill-report': {
        return (
          title:
              s('billNo').isEmpty ? s('orderNo').isEmpty ? 'Bill' : s('orderNo') : s('billNo'),
          sub: join([
            day('date'),
            s('tableName'),
            s('voidReason'),
            s('voidedByName').isEmpty
                ? ''
                : 'by ${s('voidedByName')}',
          ]),
          amount: toDouble(m['amount']),
          tags: [
            tag('Void', AppColors.errorDark, AppColors.errorSoft),
          ],
          drill: true,
        );
      }
      case 'deleted-bills-report': {
        return (
          title: s('billNo'),
          sub: join([
            day('billDate'),
            s('guestName'),
            s('reason'),
            s('deletedBy').isEmpty ? '' : 'by ${s('deletedBy')}',
          ]),
          amount: toDouble(m['amount']),
          tags: [
            if (s('module').isNotEmpty)
              tag(s('module')[0].toUpperCase() + s('module').substring(1),
                  AppColors.primaryDeep, AppColors.primarySoft),
          ],
          drill: true,
        );
      }
      case 'kot-vs-billing': {
        final diff = toDouble(m['kvbDiff']);
        return (
          title: s('kotNo'),
          sub: join([
            s('date'),
            s('tableName'),
            orderTypeLabel(s('orderType')),
            moneyV('KOT', toDouble(m['kvbKot'])),
            moneyV('Tax', toDouble(m['kvbTax'])),
            moneyV('Disc', toDouble(m['kvbDisc'])),
          ]),
          amount: toDouble(m['kvbBill']),
          tags: [
            tag(
                '${signedMoney(diff)} (${signedPct(toDouble(m['kvbPct']))})',
                diff >= 0
                    ? AppColors.successDark
                    : AppColors.errorDark,
                diff >= 0
                    ? AppColors.successSoft
                    : AppColors.errorSoft),
          ],
          drill: true,
        );
      }
      case 'btc-report':
      case 'event-report':
      case 'on-account-report': {
        return (
          title: s('billNo').isEmpty ? s('orderNo') : s('billNo'),
          sub: join([
            day('businessDate').isEmpty ? day('date') : day('businessDate'),
            s('companyName'),
            s('custName'),
            s('tableName'),
            s('guestName'),
            s('paymentMethod').isEmpty ? '' : s('paymentMethod').toUpperCase(),
          ]),
          amount: toDouble(m['amount']),
          tags: [
            if (s('settlementPending') == 'true' ||
                toDouble(m['settlementPending']) > 0)
              tag('Pending', AppColors.warningDark, AppColors.warningSoft),
            if (widget.kind == 'event-report')
              tag('Event', AppColors.primaryDeep, AppColors.primarySoft),
          ],
          drill: true,
        );
      }
      case 'bar-stock-report': {
        return (
          title: s('item'),
          sub: join([
            'Opening ${formatQty(toDouble(m['opening']), s('unit'))}',
            'In ${formatQty(toDouble(m['allottedIn']), s('unit'))}',
            'Sold ${formatQty(toDouble(m['consumedOut']), s('unit'))}',
          ]),
          amount: toDouble(m['closing']),
          tags: [
            tag('Liquor', AppColors.primaryDeep, AppColors.primarySoft),
          ],
          drill: true,
        );
      }
      case 'excise-report': {
        final unit = s('unit').toUpperCase();
        final bl = unit == 'ML' ? toDouble(m['closing']) / 1000 : 0.0;
        return (
          title: s('item'),
          sub: join([
            s('party'),
            'Open ${formatQty(toDouble(m['opening']), s('unit'))}',
            'Receipts ${formatQty(toDouble(m['purchased']), s('unit'))}',
            'Issues ${formatQty(toDouble(m['allotted']), s('unit'))}',
          ]),
          amount: toDouble(m['closing']),
          tags: [
            if (bl > 0) tag('${bl.toStringAsFixed(3)} BL', AppColors.primaryDeep, AppColors.primarySoft),
            tag('FL-3', AppColors.successDark, AppColors.successSoft),
          ],
          drill: true,
        );
      }
      case 'receipt-register': {
        return (
          title: s('receiptNo').isEmpty ? s('billNo') : s('receiptNo'),
          sub: join([
            day('receiptDate').isEmpty ? day('date') : day('receiptDate'),
            s('companyName'),
            s('guestName'),
            s('module'),
            s('paymentMethod').toUpperCase(),
            s('referenceNo'),
          ]),
          amount: toDouble(m['amount']),
          tags: [
            if (s('status').isNotEmpty)
              tag(s('status'), AppColors.primaryDeep, AppColors.primarySoft),
          ],
          drill: true,
        );
      }
    }
    return (title: '', sub: '', amount: 0.0, tags: const [], drill: false);
  }

  Widget _rowCard(dynamic raw) {
    final m = raw is Map
        ? Map<String, dynamic>.from(raw)
        : <String, dynamic>{};
    final spec = _spec(m);
    final isCashier = widget.kind == 'cashier-report';
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
        border: Border.all(color: AppColors.lineSoft),
        boxShadow: [
          BoxShadow(
            color: AppColors.shadow.withValues(alpha: 0.05),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Material(
        color: Colors.transparent,
        borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
          onTap: (spec.drill || isCashier)
              ? () {
                  HapticFeedback.selectionClick();
                  _detail(m);
                }
              : null,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (_isRegister) ...[
                  SizedBox(
                    width: 28,
                    height: 28,
                    child: Checkbox(
                        value: _selected.contains(_txId(m)),
                        onChanged: (v) => setState(() => v == true
                            ? _selected.add(_txId(m))
                            : _selected.remove(_txId(m)))),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                          spec.title.isEmpty ? '—' : spec.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                              fontSize: 14.5,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.1)),
                      if (spec.sub.isNotEmpty) ...[
                        const SizedBox(height: 3),
                        Text(spec.sub,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.bodySm.copyWith(fontSize: 12)),
                      ],
                      if (spec.tags.isNotEmpty) ...[
                        const SizedBox(height: 7),
                        Wrap(
                            spacing: 6,
                            runSpacing: 5,
                            children: spec.tags),
                      ],
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                        (widget.kind == 'bar-stock-report' ||
                                widget.kind == 'excise-report')
                            ? formatQty(spec.amount, _s(m, 'unit'))
                            : inr(spec.amount),
                        style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 15,
                            fontFeatures: [
                              FontFeature.tabularFigures()
                            ])),
                    if (spec.drill || isCashier)
                      const Padding(
                        padding: EdgeInsets.only(top: 4),
                        child: Icon(Icons.chevron_right_rounded,
                            size: 18, color: AppColors.faint),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ── Detail sheets ─────────────────────────────────────────────────

  void _detail(Map<String, dynamic> m) {
    switch (widget.kind) {
      case 'waiter-report':
        _waiterDetail(m);
        return;
      case 'cashier-report':
        _cashierDetail(m);
        return;
      case 'repeat-customer-report':
        _visitsDetail(m);
        return;
      case 'cancelled-kot':
        _logDetail(m);
        return;
      case 'kot-vs-billing':
        _kvbDetail(m);
        return;
      case 'btc-report':
      case 'event-report':
      case 'on-account-report':
        // Web renders these through BillingRegister itself — same full bill drawer here.
        BillCard(tx: PosTransaction.fromJson(m), onChanged: _load)
            .showDetail(context, ref, canEdit: m['isWhiteBill'] != true);
        return;
      default:
        _fieldsDetail(m);
    }
  }

  String _s(Map<String, dynamic> m, String k) =>
      (m[k] ?? '').toString().trim();
  /// Date part in device-local time (an ISO timestamp sliced as text is UTC, which shows the
  /// previous day for anything after 18:30 UTC / before 05:30 IST).
  String _day(Map<String, dynamic> m, String k) {
    final v = _s(m, k);
    if (v.length <= 10) return v;
    final d = DateTime.tryParse(v);
    return d == null ? v.substring(0, 10) : dayStr(d.toLocal());
  }

  String _stamp(Map<String, dynamic> m, String k) => fmtDateTime(m[k]);

  Future<void> _sheet(Widget child) {
    return showAppSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(ctx).size.height * 0.86,
        child: SafeArea(child: child),
      ),
    );
  }

  Widget _sheetHead(String title, String sub) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.2)),
            if (sub.isNotEmpty) ...[
              const SizedBox(height: 2),
              Text(sub,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.bodySm),
            ],
          ],
        ),
      );

  /// Complete all-fields sheet — every web column for the row, nothing hidden.
  void _fieldsDetail(Map<String, dynamic> m) {
    final fields = _fields(m);
    _sheet(Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sheetHead(_spec(m).title, _spec(m).sub),
        Expanded(
          child: ListView.separated(
            shrinkWrap: true,
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
            itemCount: fields.length,
            separatorBuilder: (_, __) =>
                const Divider(height: 20, color: AppColors.lineSoft),
            itemBuilder: (_, i) => Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(fields[i].label,
                      style: AppText.caption.copyWith(fontSize: 12.5)),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(fields[i].value,
                      textAlign: TextAlign.right,
                      style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                          color: fields[i].color ?? AppColors.ink,
                          fontFeatures: const [
                            FontFeature.tabularFigures()
                          ],
                          fontFamily:
                              fields[i].mono ? 'monospace' : null)),
                ),
              ],
            ),
          ),
        ),
        // NC Report Edit Log (web shared EditLogDialog, 2026-11-29).
        if (widget.kind == 'nc-report')
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
            child: OutlinedButton.icon(
              icon: const Icon(Icons.history_rounded, size: 18),
              label: Text('Edit Log (${m['editLog'] is List ? (m['editLog'] as List).length : 0})'),
              onPressed: () {
                Navigator.of(context).pop();
                _logDetail(m, title: _spec(m).title, empty: 'No changes recorded for this bill.');
              },
            ),
          ),
      ],
    ));
  }

  List<_Field> _fields(Map<String, dynamic> m) {
    String money(String k) => inr(toDouble(m[k]));
    String num(String k) => '${toInt(m[k])}';
    switch (widget.kind) {
      case 'cancelled-kot':
        return [
          _Field('KOT no',
              _s(m, 'kotNo').isEmpty ? _s(m, 'ticketNo') : _s(m, 'kotNo'),
              mono: true),
          _Field('Date', _stamp(m, 'date')),
          _Field('Table', _s(m, 'tableName')),
          _Field('Area', _s(m, 'area')),
          _Field('Order type', orderTypeLabel(_s(m, 'orderType'))),
          _Field('Arrival', _stamp(m, 'arrivalTime')),
          _Field('Departure / cancelled at', _stamp(m, 'departureTime')),
          _Field('Particulars', _s(m, 'particulars')),
          _Field('Pax', num('pax')),
          _Field('Cancel type', _s(m, 'cancelType')),
          _Field('Status', _s(m, 'status')),
          _Field('Remark', _s(m, 'remark')),
          _Field('Amount', money('amount'), color: AppColors.errorDark),
        ];
      case 'daily-sales':
        return [
          _Field('Date', _day(m, 'date')),
          _Field('Food sale', money('foodSale')),
          _Field('Beverage sale', money('beverageSale')),
          _Field('Liquor sale', money('liquorSale')),
          _Field('Net sale', money('netSale')),
          _Field('GST tax', money('tax')),
          _Field('Gross sale', money('grossSale')),
          _Field('Cash', money('cash')),
          _Field('Card', money('card')),
          _Field('UPI', money('upi')),
          _Field('BTC', money('btc')),
          _Field('Bills', num('billCount')),
          _Field('Covers', num('pax')),
          _Field('Avg / cover', money('apc')),
        ];
      case 'all-item-sale':
      case 'food-sale':
      case 'beverage-sale':
      case 'bar-sale':
      case 'bakery-sale':
      case 'open-item-sale':
        return [
          _Field('Particular', _s(m, 'particular')),
          _Field('Date', _day(m, 'date')),
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          _Field('Table', _s(m, 'tableName')),
          _Field('Company', _s(m, 'companyName')),
          _Field('Rate', money('rate')),
          _Field('Qty', numQty(toDouble(m['quantity']))),
          _Field('Payment', _s(m, 'paymentMethod').toUpperCase()),
          _Field('Amount', money('lineTotal')),
        ];
      case 'waiter-report':
        return [
          _Field('Waiter', _s(m, 'waiterName')),
          _Field('Total KOT', num('totalKot')),
          _Field('Items sold', num('totalItems')),
          _Field('Bills', num('totalBills')),
          _Field('Cancelled KOT', num('cancelledKot'),
              color: AppColors.errorDark),
          _Field('Cancelled bills', num('cancelledBills'),
              color: AppColors.errorDark),
          _Field('Discount given', money('discountGiven')),
          _Field('Complimentary bills', num('complimentaryBills')),
          _Field('Gross sale', money('grossSale')),
          _Field('GST', money('gst')),
          _Field('Net sale', money('netSale')),
          _Field('Cash', money('cash')),
          _Field('Card', money('card')),
          _Field('UPI', money('upi')),
          _Field('Bank transfer', money('bankTransfer')),
          _Field('BTC', money('btc')),
          _Field('HO advance', money('hoAdvance')),
          _Field('Other', money('other')),
        ];
      case 'gst-wise':
        return [
          _Field('Guest', _s(m, 'custName')),
          _Field('Company', _s(m, 'companyName')),
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          _Field('Date', _day(m, 'date')),
          _Field('Taxable value',
              money('subtotal').replaceAll('₹0.00', inr(toDouble(m['amount']) - toDouble(m['taxAmount'] ?? m['tax'])))),
          _Field('GST tax',
              money('taxAmount').replaceAll('₹0.00', money('tax'))),
          _Field('Invoice value', money('amount')),
          _Field('Party GSTIN', _s(m, 'gstin').isEmpty ? '—' : _s(m, 'gstin'),
              mono: true,
              color: _s(m, 'gstin').isEmpty
                  ? AppColors.muted
                  : AppColors.successDark),
        ];
      case 'nc-report':
        return [
          // Order no field commented out (2026-12-08, client requirement): only the Bill no shows.
          // _Field('Order no', _s(m, 'orderNo'), mono: true),
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          _Field('Type', _s(m, 'type') == 'white-bill' ? 'White Bill' : 'NC'),
          _Field('Date', _day(m, 'date')),
          _Field('Time', fmtClock(m['date'])),
          _Field('Order type', orderTypeLabel(_s(m, 'orderType'))),
          _Field('Table', _s(m, 'tableName')),
          _Field('Table code', _s(m, 'tableCode')),
          _Field('Waiter', _s(m, 'waiterName')),
          _Field('Billed by', _s(m, 'generatedBy').isEmpty ? '—' : _s(m, 'generatedBy')),
          _Field('Particulars', _s(m, 'particulars')),
          _Field('NC reason', _s(m, 'ncReason')),
          _Field('Covers', num('pax')),
          _Field('NC value', money('amount'), color: AppColors.errorDark),
        ];
      case 'void-bill-report':
        return [
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          // Order no field commented out (2026-12-08, client requirement).
          // _Field('Order no', _s(m, 'orderNo'), mono: true),
          _Field('Bill date', _day(m, 'date')),
          _Field('Cancelled at', _stamp(m, 'voidedAt')),
          _Field('Table / room', _s(m, 'tableName')),
          _Field('Guest', _s(m, 'custName')),
          _Field('Particulars', _s(m, 'particulars')),
          _Field('Void reason', _s(m, 'voidReason'),
              color: AppColors.errorDark),
          _Field('Cancelled by', _s(m, 'voidedByName')),
          _Field('Amount', money('amount'), color: AppColors.errorDark),
        ];
      case 'deleted-bills-report':
        return [
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          _Field('Module', _s(m, 'module')),
          _Field('Reference', _s(m, 'reference')),
          _Field('Guest', _s(m, 'guestName')),
          _Field('Bill date', _day(m, 'billDate')),
          _Field('Void reason', _s(m, 'reason'),
              color: AppColors.errorDark),
          _Field('Cancelled by', _s(m, 'deletedBy')),
          _Field('Cancelled at', _stamp(m, 'deletedAt')),
          _Field('Amount', money('amount'), color: AppColors.errorDark),
        ];
      case 'btc-report':
      case 'event-report':
      case 'on-account-report':
        return [
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          // Order no field commented out (2026-12-08, client requirement).
          // _Field('Order no', _s(m, 'orderNo'), mono: true),
          _Field('Business date', _day(m, 'businessDate').isEmpty ? _day(m, 'date') : _day(m, 'businessDate')),
          _Field('Guest', _s(m, 'custName')),
          _Field('Company', _s(m, 'companyName')),
          _Field('Table', _s(m, 'tableName')),
          _Field('Payment', _s(m, 'paymentMethod').toUpperCase()),
          _Field('Settled via', _s(m, 'settledViaHotel') == 'true' ? 'Hotel folio' : 'Counter'),
          _Field('Settlement pending', money('settlementPending')),
          _Field('Amount', money('amount'), color: AppColors.primaryDeep),
        ];
      case 'bar-stock-report':
        return [
          _Field('Item', _s(m, 'item')),
          _Field('Unit', _s(m, 'unit')),
          _Field('Opening', formatQty(toDouble(m['opening']), _s(m, 'unit'))),
          _Field('Received (allotted in)', '+ ${formatQty(toDouble(m['allottedIn']), _s(m, 'unit'))}'),
          _Field('Sold (consumed)', '− ${formatQty(toDouble(m['consumedOut']), _s(m, 'unit'))}'),
          _Field('Closing', formatQty(toDouble(m['closing']), _s(m, 'unit')), color: AppColors.primaryDeep),
        ];
      case 'excise-report':
        return [
          _Field('Brand / label', _s(m, 'item')),
          _Field('Supplier / party', _s(m, 'party')),
          _Field('Unit', _s(m, 'unit')),
          _Field('Opening balance', formatQty(toDouble(m['opening']), _s(m, 'unit'))),
          _Field('Receipts (purchase)', '+ ${formatQty(toDouble(m['purchased']), _s(m, 'unit'))}'),
          _Field('Receipts (BL)', formatBL(toDouble(m['purchased']), _s(m, 'unit'))),
          _Field('Issues', '− ${formatQty(toDouble(m['allotted']), _s(m, 'unit'))}'),
          _Field('Closing balance', formatQty(toDouble(m['closing']), _s(m, 'unit')), color: AppColors.primaryDeep),
          _Field('Closing (BL)', formatBL(toDouble(m['closing']), _s(m, 'unit'))),
        ];
      case 'receipt-register':
        return [
          _Field('Date & time', _stamp(m, 'date')),
          _Field('Source', _s(m, 'module')),
          _Field('Bill no', _s(m, 'billNo'), mono: true),
          _Field('Guest', _s(m, 'guestName')),
          _Field('Payment mode', paymentMethodLabel(_s(m, 'paymentMethod'))),
          _Field('Received by', _s(m, 'receivedBy')),
          _Field('Type', m['isPartial'] == true ? 'Partial receipt' : 'Full settlement'),
          _Field('Amount', money('amount'), color: AppColors.primaryDeep),
        ];
      default:
        return [
          for (final e in m.entries)
            if (e.key != 'orderItems' &&
                e.key != 'items' &&
                e.key != 'visits' &&
                e.key != 'itemWise' &&
                e.key != 'editLog' &&
                e.value != null &&
                e.value.toString().isNotEmpty)
              _Field(e.key, e.value.toString()),
        ];
    }
  }

  /// KOT audit log (web EditLogDialog) — manual edits vs system events,
  /// newest first, with who and when on every entry.
  void _logDetail(Map<String, dynamic> m, {String? title, String? empty}) {
    final log = m['editLog'];
    final entries = log is List ? log.whereType<Map>().toList() : <Map>[];
    title ??= 'KOT ${_s(m, 'kotNo').isEmpty ? _s(m, 'ticketNo') : _s(m, 'kotNo')}';
    _sheet(Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sheetHead(title,
            '${_s(m, 'tableName')}${_s(m, 'remark').isEmpty ? '' : ' • ${_s(m, 'remark')}'}'),
        Expanded(
          child: entries.isEmpty
              ? Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
                  child: Text(
                      empty ?? 'This ticket was cancelled without subsequent modifications.',
                      style: AppText.bodySm),
                )
              : ListView.separated(
                  shrinkWrap: true,
                  padding:
                      const EdgeInsets.fromLTRB(20, 0, 20, 24),
                  itemCount: entries.length,
                  separatorBuilder: (_, __) =>
                      const Divider(height: 18, color: AppColors.lineSoft),
                  itemBuilder: (_, i) {
                    final e = Map<String, dynamic>.from(entries[i]);
                    final summary = (e['summary'] ?? '').toString();
                    final manual = !summary
                        .toLowerCase()
                        .startsWith('system');
                    final by = (e['by'] ?? e['user'] ?? '').toString();
                    final at = (e['at'] ?? e['date'] ?? '').toString();
                    return Column(
                      crossAxisAlignment:
                          CrossAxisAlignment.start,
                      children: [
                        Row(children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 3),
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
                                    fontWeight: FontWeight.w800,
                                    color: manual
                                        ? AppColors.warningDark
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
                        const SizedBox(height: 5),
                        Text(summary,
                            style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                                height: 1.45)),
                      ],
                    );
                  },
                ),
        ),
      ],
    ));
  }

  /// KOT-vs-billing line detail: every order item with its value, then
  /// the KOT / tax / discount / billed / difference strip.
  void _kvbDetail(Map<String, dynamic> m) {
    final items =
        (m['orderItems'] as List? ?? []).whereType<Map>().toList();
    _sheet(Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sheetHead(_s(m, 'kotNo'), '${_s(m, 'date')} · ${_s(m, 'tableName')} · ${orderTypeLabel(_s(m, 'orderType'))}'),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            _statChip('KOT ${inr(toDouble(m['kvbKot']))}'),
            _statChip('Bill ${inr(toDouble(m['kvbBill']))}'),
            _statChip(
                '${toDouble(m['kvbDiff']) >= 0 ? '+' : '−'}${inr(toDouble(m['kvbDiff']).abs())}'),
          ]),
        ),
        Expanded(
          child: items.isEmpty
              ? const Padding(
                  padding: EdgeInsets.fromLTRB(20, 4, 20, 28),
                  child: Text('No item lines on this KOT.',
                      style: AppText.bodySm),
                )
              : ListView.separated(
                  shrinkWrap: true,
                  padding:
                      const EdgeInsets.fromLTRB(20, 0, 20, 24),
                  itemCount: items.length + 1,
                  separatorBuilder: (_, __) => const Divider(
                      height: 18, color: AppColors.lineSoft),
                  itemBuilder: (_, i) {
                    if (i == items.length) {
                      return Column(children: [
                        _kvRow('Tax', inr(toDouble(m['kvbTax']))),
                        const SizedBox(height: 6),
                        _kvRow('Discount',
                            inr(toDouble(m['kvbDisc']))),
                        const SizedBox(height: 6),
                        _kvRow(
                            'Difference',
                            '${toDouble(m['kvbDiff']) >= 0 ? '+' : '−'}${inr(toDouble(m['kvbDiff']).abs())} (${toDouble(m['kvbPct']).abs().toStringAsFixed(1)}%)',
                            bold: true,
                            color: toDouble(m['kvbDiff']) >= 0
                                ? AppColors.successDark
                                : AppColors.errorDark),
                      ]);
                    }
                    final it =
                        Map<String, dynamic>.from(items[i]);
                    final qty = toDouble(it['quantity'], 1);
                    final line = toDouble(it['lineTotal'],
                        toDouble(it['price'] ?? it['unitPrice']) * qty);
                    return Row(children: [
                      Expanded(
                        child: Column(
                            crossAxisAlignment:
                                CrossAxisAlignment.start,
                            children: [
                              Text(
                                  (it['name'] ?? 'Item')
                                      .toString(),
                                  maxLines: 1,
                                  overflow:
                                      TextOverflow.ellipsis,
                                  style: const TextStyle(
                                      fontSize: 13.5,
                                      fontWeight:
                                          FontWeight.w700)),
                              const SizedBox(height: 2),
                              Text(
                                  '${numQty(qty)} × ${inr(toDouble(it['price'] ?? it['unitPrice']))}',
                                  style: AppText.caption),
                            ]),
                      ),
                      const SizedBox(width: 10),
                      Text(inr(line),
                          style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                              fontFeatures: [
                                FontFeature.tabularFigures()
                              ])),
                    ]);
                  },
                ),
        ),
      ],
    ));
  }

  Widget _kvRow(String label, String value,
      {bool bold = false, Color? color}) {
    return Row(children: [
      Expanded(
          child: Text(label,
              style: AppText.caption
                  .copyWith(fontSize: 12.5))),
      Text(value,
          style: TextStyle(
              fontSize: 13.5,
              fontWeight:
                  bold ? FontWeight.w800 : FontWeight.w600,
              color: color ?? AppColors.ink,
              fontFeatures: const [
                FontFeature.tabularFigures()
              ])),
    ]);
  }

  /// Repeat-guest visit history (web eye dialog) with visit rows + totals.
  void _visitsDetail(Map<String, dynamic> m) {
    final visits =
        (m['visits'] as List? ?? []).whereType<Map>().toList();
    final name = _s(m, 'name');
    _sheet(Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sheetHead(name.isEmpty ? _s(m, 'mobile') : name,
            _s(m, 'mobile')),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            _statChip('${toInt(m['visitCount'])} visits'),
            if (_s(m, 'firstVisit').isNotEmpty)
              _statChip('First ${_day(m, 'firstVisit')}'),
            if (_s(m, 'lastVisit').isNotEmpty)
              _statChip('Last ${_day(m, 'lastVisit')}'),
            _statChip('Bills ${toInt(m['totalBills'])}'),
            _statChip(inr(toDouble(m['totalSales']))),
            if (toDouble(m['totalDiscount']) > 0)
              _statChip('Disc ${inr(toDouble(m['totalDiscount']))}'),
            if (toDouble(m['avgBillValue']) > 0)
              _statChip('Avg ${inr(toDouble(m['avgBillValue']))}'),
          ]),
        ),
        Expanded(
          child: visits.isEmpty
              ? const Padding(
                  padding: EdgeInsets.fromLTRB(20, 4, 20, 28),
                  child: Text('No visits in this range.',
                      style: AppText.bodySm),
                )
              : ListView.separated(
                  shrinkWrap: true,
                  padding:
                      const EdgeInsets.fromLTRB(20, 0, 20, 24),
                  itemCount: visits.length,
                  separatorBuilder: (_, __) => const Divider(
                      height: 18, color: AppColors.lineSoft),
                  itemBuilder: (_, i) {
                    final v =
                        Map<String, dynamic>.from(visits[i]);
                    String d(String k) {
                      final s = (v[k] ?? '').toString();
                      return s.length >= 10
                          ? s.substring(0, 10)
                          : s;
                    }

                    return Row(children: [
                      Expanded(
                        child: Column(
                            crossAxisAlignment:
                                CrossAxisAlignment.start,
                            children: [
                              Text(d('date'),
                                  style: const TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w700)),
                              const SizedBox(height: 2),
                              Text(
                                  [
                                    (v['billNo'] ?? '').toString(),
                                    (v['tableNo'] ?? '').toString(),
                                    (v['waiter'] ?? '').toString(),
                                    (v['paymentMode'] ?? '')
                                        .toString()
                                        .toUpperCase(),
                                  ]
                                      .where((e) =>
                                          e.isNotEmpty &&
                                          e != '—')
                                      .join(' • '),
                                  style: AppText.caption,
                                  maxLines: 2,
                                  overflow:
                                      TextOverflow.ellipsis),
                            ]),
                      ),
                      const SizedBox(width: 10),
                      Text(inr(toDouble(v['amount'])),
                          style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 14,
                              fontFeatures: [
                                FontFeature.tabularFigures()
                              ])),
                    ]);
                  },
                ),
        ),
      ],
    ));
  }

  /// Waiter item-wise sale breakdown (web eye dialog): net + collection
  /// chips on top, then one row per dish with rate / gross / discount / net.
  void _waiterDetail(Map<String, dynamic> m) {
    final items =
        (m['itemWise'] as List? ?? []).whereType<Map>().toList();
    final coll = toDouble(m['cash']) +
        toDouble(m['card']) +
        toDouble(m['upi']) +
        toDouble(m['bankTransfer']) +
        toDouble(m['btc']) +
        toDouble(m['hoAdvance']) +
        toDouble(m['other']);
    _sheet(Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sheetHead(
            _s(m, 'waiterName').isEmpty
                ? 'Unassigned'
                : _s(m, 'waiterName'),
            '${_rangeLabel} · item-wise sale'),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            _statChip('Net ${inr(toDouble(m['netSale']))}'),
            _statChip('Collection ${inr(coll)}'),
            _statChip('${toInt(m['totalBills'])} bills'),
          ]),
        ),
        Expanded(
          child: items.isEmpty
              ? const Padding(
                  padding: EdgeInsets.fromLTRB(20, 4, 20, 28),
                  child: Text('No item sales in this range.',
                      style: AppText.bodySm),
                )
              : ListView.separated(
                  shrinkWrap: true,
                  padding:
                      const EdgeInsets.fromLTRB(20, 0, 20, 24),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(
                      height: 18, color: AppColors.lineSoft),
                  itemBuilder: (_, i) {
                    final it =
                        Map<String, dynamic>.from(items[i]);
                    final name =
                        (it['name'] ?? 'Item').toString();
                    return Row(children: [
                      Expanded(
                        child: Column(
                            crossAxisAlignment:
                                CrossAxisAlignment.start,
                            children: [
                              Text(name,
                                  maxLines: 1,
                                  overflow:
                                      TextOverflow.ellipsis,
                                  style: const TextStyle(
                                      fontSize: 13.5,
                                      fontWeight:
                                          FontWeight.w700)),
                              const SizedBox(height: 2),
                              Text(
                                  'Qty ${numQty(toDouble(it['qty']))} · Rate ${inr(toDouble(it['rate']))}${toDouble(it['discount']) > 0 ? ' · Disc ${inr(toDouble(it['discount']))}' : ''}',
                                  style: AppText.caption,
                                  maxLines: 2,
                                  overflow:
                                      TextOverflow.ellipsis),
                            ]),
                      ),
                      const SizedBox(width: 10),
                      Column(
                          crossAxisAlignment:
                              CrossAxisAlignment.end,
                          children: [
                            Text(inr(toDouble(it['net'])),
                                style: const TextStyle(
                                    fontWeight:
                                        FontWeight.w800,
                                    fontSize: 14,
                                    fontFeatures: [
                                      FontFeature
                                          .tabularFigures()
                                    ])),
                            Text(
                                'gross ${inr(toDouble(it['gross']))}',
                                style: AppText.caption),
                          ]),
                    ]);
                  },
                ),
        ),
      ],
    ));
  }

  Widget _statChip(String text) => Container(
        padding:
            const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: AppColors.primaryFaint,
          borderRadius: BorderRadius.circular(99),
          border: Border.all(color: AppColors.lineSoft),
        ),
        child: Text(text,
            style: const TextStyle(
                fontSize: 12,
                height: 1.2,
                fontWeight: FontWeight.w800,
                color: AppColors.primaryDeep,
                fontFeatures: [
                  FontFeature.tabularFigures()
                ])),
      );

  /// Cashier drawer — every web column, the per-payment bill drill-down (web: tap Cash / Card /
  /// UPI / Bank amount) and the entry point into the Cash Register (opening / actual / paid-out).
  void _cashierDetail(Map<String, dynamic> m) {
    String money(String k) => inr(toDouble(m[k]));
    final bills = (m['bills'] as List? ?? []).whereType<Map>().toList();
    const typeLabel = {
      'restaurant': 'Restaurant',
      'hotel': 'Hotel',
      'walkin': 'Other Services'
    };
    const groups = [
      ['cash', 'Cash'],
      ['card', 'Card'],
      ['upi', 'UPI'],
      ['bankTransfer', 'Bank transfer'],
      ['btc', 'BTC'],
      ['hoAdvance', 'HO advance'],
      ['other', 'Other'],
    ];
    final short = m['cashShortExcess'];
    final fields = <_Field>[
      _Field('Bills', '${toInt(m['totalBills'])}'),
      _Field('Cancelled bills', '${toInt(m['cancelledBills'] ?? m['cancelled'])}',
          color: AppColors.errorDark),
      _Field('Discount', money('discountGiven')),
      _Field('Complimentary bills',
          '${toInt(m['complimentaryBills'] ?? m['complimentary'])}'),
      _Field('Gross sale', money('grossSale')),
      _Field('GST', money('gst')),
      _Field('Net sale', money('netSale'), color: AppColors.primaryDeep),
      _Field('Cash', money('cash')),
      _Field('Card', money('card')),
      _Field('UPI', money('upi')),
      _Field('Bank transfer', money('bankTransfer')),
      _Field('BTC', money('btc')),
      _Field('HO advance', money('hoAdvance')),
      _Field('Other', money('other')),
      _Field('Refund', money('refund')),
      _Field('Opening cash', money('openingCash')),
      _Field('Cash paid out', money('cashPaidOut')),
      _Field('Expected cash', money('expectedCash')),
      _Field('Actual cash', m['actualCash'] == null ? '—' : money('actualCash')),
      _Field('Short / excess', short == null ? '—' : inr(toDouble(short)),
          color: short == null
              ? null
              : (toDouble(short) < 0 ? AppColors.errorDark : AppColors.successDark)),
    ];
    final hotelAdv = (m['cashierId'] ?? '').toString() == 'hotel-advances';
    _sheet(Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sheetHead(_s(m, 'cashierName').isEmpty ? 'Cashier' : _s(m, 'cashierName'),
            _rangeLabel),
        Expanded(
          child: _lazyList(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
            children: [
              for (final f in fields)
                () => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Row(children: [
                    Expanded(
                        child: Text(f.label,
                            style: AppText.caption.copyWith(fontSize: 12.5))),
                    Text(f.value,
                        style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w700,
                            color: f.color ?? AppColors.ink,
                            fontFeatures: const [FontFeature.tabularFigures()])),
                  ]),
                ),
              for (final g in groups)
                if (bills.any((b) => b['pmField'] == g[0])) ...[
                  () => const Divider(height: 24, color: AppColors.lineSoft),
                  () => Text('${g[1]} bills',
                      style: const TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: AppColors.slate)),
                  () => const SizedBox(height: 8),
                  for (final b in bills.where((b) => b['pmField'] == g[0]))
                    () => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Row(children: [
                        Expanded(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text((b['billNo'] ?? '—').toString(),
                                    style: const TextStyle(
                                        fontSize: 13.5, fontWeight: FontWeight.w700)),
                                Text(
                                    [
                                      typeLabel[b['type']] ?? (b['type'] ?? '').toString(),
                                      (b['label'] ?? '').toString(),
                                    ].where((x) => x.isNotEmpty).join(' • '),
                                    style: AppText.caption,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis),
                              ]),
                        ),
                        Text(inr(toDouble(b['amount'])),
                            style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 14,
                                fontFeatures: [FontFeature.tabularFigures()])),
                      ]),
                    ),
                ],
              if (!hotelAdv) ...[
                () => const SizedBox(height: 14),
                () => FilledButton.icon(
                  onPressed: () {
                    Navigator.of(context).pop();
                    _openCashRegister(m);
                  },
                  icon: const Icon(Icons.account_balance_wallet_outlined, size: 18),
                  label: const Text('Cash register — opening / actual / paid out'),
                ),
              ],
            ],
          ),
        ),
      ],
    ));
  }

  /// A list whose rows are only built when they scroll into view.
  Widget _lazyList({required EdgeInsets padding, required List<Widget Function()> children}) => ListView.builder(
      padding: padding, itemCount: children.length, itemBuilder: (_, i) => children[i]());

  void _openCashRegister(Map<String, dynamic> m) {
    final id = (m['cashierId'] ?? '').toString().trim();
    final cashierId = id.isNotEmpty
        ? id
        : (ref.read(currentUserProvider)?.id ?? '');
    if (cashierId.isEmpty) {
      showAppSnack(context, 'No cashier on this row.', error: true);
      return;
    }
    showAppSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (_) => CashRegisterSheet(
        cashierId: cashierId,
        cashierName: (m['cashierName'] ?? '').toString(),
        date: _to,
        onSaved: _load,
      ),
    );
  }

  // ── Send report (WhatsApp / Email) ────────────────────────────────

  /// Web `ReportExportSendButton` (2026-11-16) — sends the currently filtered report, with its
  /// export columns, as PDF or Excel through the tenant's WhatsApp/SMTP settings. Daily Sales uses
  /// its own endpoint (web DailySalesReport `handleExportAndSend`): totals + MTD/APD + day rows.
  /// Web handlePrintThermal → printDailySalesReport: header, one block per day (date only on a
  /// multi-day range), TOTAL, then MTD / APD for this and the previous month.
  Future<void> _printDailySales() async {
    final rows = [for (final r in _rows) if (r is Map) Map<String, dynamic>.from(r)];
    final mtdPrev = toDouble(_extra['mtdPrevMonth']);
    final text = dailySalesReportText(
      dateFrom: dayStr(_from),
      dateTo: dayStr(_to),
      rows: rows,
      totals: dailySalesTotals(rows),
      mtd: toDouble(_extra['mtd']),
      apd: toDouble(_extra['apd']),
      mtdPrevMonth: mtdPrev,
      apdPrevMonth: dailySalesApdPrevMonth(mtdPrev, dayStr(_to)),
      restaurant: ref.read(currentUserProvider)?.printConfig ?? const {},
    );
    try {
      final bytes = await buildDailySalesPdf(text);
      await Printing.layoutPdf(name: 'Daily Sales Report', onLayout: (_) async => bytes);
    } catch (_) {
      if (mounted) showAppSnack(context, 'Could not open the print dialog on this device.', error: true);
    }
  }

  void _sendReport() {
    if (widget.kind == 'daily-sales') {
      final rows = [
        for (final raw in _filtered())
          if (raw is Map) Map<String, dynamic>.from(raw)
      ];
      if (rows.isEmpty) {
        showAppSnack(context, 'Nothing to send.', error: true);
        return;
      }
      const keys = ['foodSale', 'beverageSale', 'liquorSale', 'netSale', 'tax', 'grossSale', 'cash', 'card', 'upi', 'btc', 'pax'];
      final totals = <String, dynamic>{
        for (final k in keys) k: rows.fold<double>(0, (a, r) => a + toDouble(r[k])),
      };
      final pax = toDouble(totals['pax']);
      totals['apc'] = pax > 0 ? ((toDouble(totals['grossSale']) / pax) * 100).round() / 100 : 0;
      final sendRows = [
        for (final r in rows)
          {
            'date': (r['date'] ?? '').toString(),
            for (final k in [...keys, 'apc']) k: toDouble(r[k]),
          }
      ];
      showReportSendSheet(context, ref, title: _title, sender: (channel, format) {
        final repo = ref.read(restaurantRepoProvider);
        final body = <String, dynamic>{
          'dateFrom': dayStr(_from),
          'dateTo': dayStr(_to),
          'totals': totals,
          'mtd': toDouble(_extra['mtd']),
          'mtdPrevMonth': toDouble(_extra['mtdPrevMonth']),
          'apd': toDouble(_extra['apd']),
          'rowCount': rows.length,
          'rows': sendRows,
          'format': format,
        };
        return channel == 'whatsapp'
            ? repo.sendDailySalesWhatsapp(body)
            : repo.sendDailySalesEmail(body);
      });
      return;
    }
    if (_isRegister) {
      final table = _registerTable();
      if (table != null) {
        showReportSendSheet(context, ref, title: _title, table: table);
      }
      return;
    }
    final t = _exportTable();
    showReportSendSheet(context, ref,
        title: _title,
        table: ReportTable(
            title: _title,
            subtitle: _rangeLabel,
            headers: t.headers,
            rows: t.rows,
            totals: t.totals,
            layout: t.layout));
  }

  // ── Export ────────────────────────────────────────────────────────

  /// The report as a flat table — shared by CSV export and WhatsApp/Email send, so the file
  /// a recipient gets has exactly the exported columns (web passes its export columns to
  /// ReportExportSendButton the same way).
  ReportExport _exportTable() {
    final filtered = [
      for (final raw in _filtered())
        raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{}
    ];
    // Reports whose columns and TOTAL row mirror the web list.
    final web = webReportExport(widget.kind, filtered);
    if (web != null) return web;
    String s(Map<String, dynamic> m, String k) =>
        (m[k] ?? '').toString().trim();
    String day(Map<String, dynamic> m, String k) {
      final v = s(m, k);
      return v.length >= 10 ? v.substring(0, 10) : v;
    }

    final headers = <String>[];
    List<Object?> Function(Map<String, dynamic>) row = (_) => [];
    switch (widget.kind) {
      case 'daily-sales':
        headers.addAll([
          'Date', 'Food sale', 'Beverage sale', 'Liquor sale', 'Net sale', 'Tax',
          'Gross sale', 'Cash', 'Card', 'UPI', 'BTC', 'Bills', 'Pax', 'APC'
        ]);
        row = (m) => [
              day(m, 'date'),
              toDouble(m['foodSale']).toStringAsFixed(2),
              toDouble(m['beverageSale']).toStringAsFixed(2),
              toDouble(m['liquorSale']).toStringAsFixed(2),
              toDouble(m['netSale']).toStringAsFixed(2),
              toDouble(m['tax']).toStringAsFixed(2),
              toDouble(m['grossSale']).toStringAsFixed(2),
              toDouble(m['cash']).toStringAsFixed(2),
              toDouble(m['card']).toStringAsFixed(2),
              toDouble(m['upi']).toStringAsFixed(2),
              toDouble(m['btc']).toStringAsFixed(2),
              toInt(m['billCount']).toString(),
              toInt(m['pax']).toString(),
              toDouble(m['apc']).toStringAsFixed(2)
            ];
      case 'waiter-report':
        headers.addAll([
          'Waiter', 'Total KOT', 'Items', 'Bills', 'Cancelled KOT',
          'Cancelled bills', 'Discount', 'Complimentary', 'Gross sale',
          'GST', 'Net sale', 'Cash', 'Card', 'UPI', 'Bank', 'BTC',
          'HO advance', 'Other'
        ]);
        row = (m) => [
              s(m, 'waiterName'),
              toInt(m['totalKot']).toString(),
              toInt(m['totalItems']).toString(),
              toInt(m['totalBills']).toString(),
              toInt(m['cancelledKot']).toString(),
              toInt(m['cancelledBills']).toString(),
              toDouble(m['discountGiven']).toStringAsFixed(2),
              toInt(m['complimentaryBills']).toString(),
              toDouble(m['grossSale']).toStringAsFixed(2),
              toDouble(m['gst']).toStringAsFixed(2),
              toDouble(m['netSale']).toStringAsFixed(2),
              toDouble(m['cash']).toStringAsFixed(2),
              toDouble(m['card']).toStringAsFixed(2),
              toDouble(m['upi']).toStringAsFixed(2),
              toDouble(m['bankTransfer']).toStringAsFixed(2),
              toDouble(m['btc']).toStringAsFixed(2),
              toDouble(m['hoAdvance']).toStringAsFixed(2),
              toDouble(m['other']).toStringAsFixed(2)
            ];
      case 'cashier-report':
        headers.addAll([
          'Cashier', 'Bills', 'Cancelled', 'Discount', 'Complimentary',
          'Gross sale', 'GST', 'Net sale', 'Cash', 'Card', 'UPI', 'Bank',
          'BTC', 'HO advance', 'Other', 'Refund', 'Opening cash',
          'Paid out', 'Expected cash', 'Actual cash', 'Short/Excess'
        ]);
        row = (m) => [
              s(m, 'cashierName'),
              toInt(m['totalBills']).toString(),
              toInt(m['cancelledBills'] ?? m['cancelled']).toString(),
              toDouble(m['discountGiven']).toStringAsFixed(2),
              toInt(m['complimentaryBills'] ?? m['complimentary']).toString(),
              toDouble(m['grossSale']).toStringAsFixed(2),
              toDouble(m['gst']).toStringAsFixed(2),
              toDouble(m['netSale']).toStringAsFixed(2),
              toDouble(m['cash']).toStringAsFixed(2),
              toDouble(m['card']).toStringAsFixed(2),
              toDouble(m['upi']).toStringAsFixed(2),
              toDouble(m['bankTransfer']).toStringAsFixed(2),
              toDouble(m['btc']).toStringAsFixed(2),
              toDouble(m['hoAdvance']).toStringAsFixed(2),
              toDouble(m['other']).toStringAsFixed(2),
              toDouble(m['refund']).toStringAsFixed(2),
              toDouble(m['openingCash']).toStringAsFixed(2),
              toDouble(m['cashPaidOut'] ?? m['paidOut']).toStringAsFixed(2),
              toDouble(m['expectedCash']).toStringAsFixed(2),
              m['actualCash'] == null
                  ? ''
                  : toDouble(m['actualCash']).toStringAsFixed(2),
              m['cashShortExcess'] == null
                  ? ''
                  : toDouble(m['cashShortExcess']).toStringAsFixed(2)
            ];
      case 'repeat-customer-report':
        headers.addAll([
          'Name', 'Mobile', 'Visits', 'First visit', 'Last visit',
          'Bills', 'Total sales', 'Discount', 'Avg bill'
        ]);
        row = (m) => [
              s(m, 'name'), s(m, 'mobile'),
              toInt(m['visitCount']).toString(),
              day(m, 'firstVisit'), day(m, 'lastVisit'),
              toInt(m['totalBills']).toString(),
              toDouble(m['totalSales']).toStringAsFixed(2),
              toDouble(m['totalDiscount']).toStringAsFixed(2),
              toDouble(m['avgBillValue']).toStringAsFixed(2)
            ];
      case 'kot-vs-billing':
        headers.addAll(kotVsBillingHeaders);
        var number = 0;
        row = (m) => kotVsBillingExportRow(m, ++number);
      case 'sale-dashboard': {
        final typeRows = _typeRows();
        final catRows = _catRows();
        final totalMap =
            _summary['total'] is Map ? _summary['total'] as Map : null;
        final rev = toDouble(totalMap?['amount']);
        final inv = _saleCount();
        final out = <List<Object?>>[
          ['Overall Sales Summary'],
          ['Total invoices', '$inv'],
          ['Total revenue', rev.toStringAsFixed(2)],
          ['Avg bill value',
              (inv > 0 ? rev / inv : 0).toStringAsFixed(2)],
          [],
          ['Revenue by order type'],
          ['Order type', 'Bills', 'Value'],
          for (final t in typeRows)
            [t.label, '${t.bills}', t.amount.toStringAsFixed(2)],
          [],
          ['Revenue by menu category'],
          ['Category', 'Qty', 'Value', 'Share %'],
          for (final c in catRows)
            [c.label, '${c.qty}', c.amount.toStringAsFixed(2), c.share.toStringAsFixed(1)],
        ];
        return ReportExport(const ['Sale Dashboard', '', '', ''], out);
      }
      case 'receipt-register':
        headers.addAll(['Date', 'Source', 'Bill no', 'Guest', 'Payment mode', 'Amount', 'Received by']);
        row = (m) => [
              fmtDateTime(m['date']),
              s(m, 'module'), s(m, 'billNo'), s(m, 'guestName'),
              paymentMethodLabel(s(m, 'paymentMethod')),
              toDouble(m['amount']).toStringAsFixed(2),
              s(m, 'receivedBy'),
            ];
      default:
        headers.addAll(['Title', 'Detail', 'Amount']);
        row = (m) {
          final spec = _spec(m);
          return [spec.title, spec.sub, spec.amount.toStringAsFixed(2)];
        };
    }
    final rows = [for (final m in filtered) row(m)];
    // Web TOTAL rows for the reports built above.
    List<Object?>? totals;
    switch (widget.kind) {
      case 'daily-sales':
        totals = totalsOf(headers, rows, const {
          'Food sale', 'Beverage sale', 'Net sale', 'Tax', 'Gross sale', 'Cash', 'Card', 'UPI', 'BTC',
          'Bills', 'Pax'
        });
        if (totals != null) {
          final pax = filtered.fold<double>(0, (a, m) => a + toDouble(m['pax']));
          final gross = filtered.fold<double>(0, (a, m) => a + toDouble(m['grossSale']));
          totals[headers.indexOf('APC')] = (pax > 0 ? gross / pax : 0).toStringAsFixed(2);
        }
      case 'waiter-report':
        totals = totalsOf(headers, rows, headers.skip(1).toSet());
      case 'cashier-report':
        totals = totalsOf(headers, rows,
            headers.skip(1).toSet()..removeAll(const ['Actual cash', 'Short/Excess']));
      case 'receipt-register':
        totals = totalsOf(headers, rows, const {'Amount'});
    }
    return ReportExport(headers, rows, totals: totals);
  }

  void _export() {
    final List<String> headers;
    final List<List<Object?>> rows;
    if (_isRegister) {
      final table = _registerTable();
      if (table == null) return;
      headers = table.headers;
      rows = [...table.rows, table.totals!];
    } else {
      final t = _exportTable();
      headers = t.headers;
      rows = t.csvRows;
    }
    final csv = buildCsv(headers, rows);
    final slug = _title
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-+|-+$'), '');
    shareCsv(context,
        '$slug-${_noDates ? 'all-dates' : '${dayStr(_from)}-to-${dayStr(_to)}'}.csv', csv);
  }

  // ── Sale dashboard body ───────────────────────────────────────────

  int _saleCount() {
    final total = _summary['total'];
    return total is Map ? toInt(total['count']) : 0;
  }

  double _saleRevenue() {
    final total = _summary['total'];
    return total is Map ? toDouble(total['amount']) : 0;
  }

  List<({String label, double amount, int bills, double share})>
      _typeRows() {
    final byType = _summary['byOrderType'];
    if (byType is! Map) return [];
    final revenue = _saleRevenue();
    final rows = <({String label, double amount, int bills, double share})>[];
    byType.forEach((k, v) {
      final amt = v is Map
          ? toDouble(v['amount'])
          : toDouble(v);
      if (amt <= 0) return;
      final bills = v is Map
          ? toInt(v['count'] ?? v['bills'])
          : 0;
      rows.add((
        label: orderTypeLabel(k.toString()),
        amount: amt,
        bills: bills,
        share: revenue > 0 ? amt / revenue * 100 : 0,
      ));
    });
    rows.sort((a, b) => b.amount.compareTo(a.amount));
    return rows;
  }

  List<({String label, double amount, double qty, double share})>
      _catRows() {
    final byCat = _summary['byCategory'];
    if (byCat is! Map) return [];
    final revenue = _saleRevenue();
    final rows = <({String label, double amount, double qty, double share})>[];
    byCat.forEach((k, v) {
      double amt = 0;
      var label = k.toString();
      var qty = 0.0;
      if (v is Map) {
        amt = toDouble(v['amount']);
        if (v['label'] != null) label = v['label'].toString();
        qty = toDouble(v['qty'] ?? v['quantity']);
      } else {
        amt = toDouble(v);
      }
      if (amt <= 0) return;
      rows.add((
        label: label,
        amount: amt,
        qty: qty,
        share: revenue > 0 ? amt / revenue * 100 : 0,
      ));
    });
    rows.sort((a, b) => b.amount.compareTo(a.amount));
    return rows;
  }

  Widget _saleDashBody() {
    final types = _typeRows();
    final cats = _catRows();
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: EdgeInsets.fromLTRB(16, 4, 16, dockClearance(context)),
        children: [
          const SizedBox(height: 4),
          EyebrowRow('Revenue by order type'),
          const SizedBox(height: 8),
          if (types.isEmpty)
            const Padding(
              padding: EdgeInsets.all(20),
              child: Text('No channel sales in this range.',
                  style: AppText.bodySm),
            )
          else
            for (final t in types)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _channelCard(t.label, t.bills, t.amount, t.share),
              ),
          const SizedBox(height: 12),
          EyebrowRow('Revenue by menu category'),
          const SizedBox(height: 8),
          if (cats.isEmpty)
            const Padding(
              padding: EdgeInsets.all(20),
              child: Text('No category sales in this range.',
                  style: AppText.bodySm),
            )
          else
            Card(
              child: Padding(
                padding:
                    const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: Column(children: [
                  for (var i = 0; i < cats.length; i++)
                    Padding(
                      padding: EdgeInsets.only(
                          bottom: i == cats.length - 1 ? 0 : 10),
                      child: Column(children: [
                        Row(children: [
                          SizedBox(
                            width: 24,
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
                                  Text(cats[i].label,
                                      maxLines: 1,
                                      overflow:
                                          TextOverflow.ellipsis,
                                      style: const TextStyle(
                                          fontWeight:
                                              FontWeight.w700,
                                          fontSize: 13)),
                                  const SizedBox(height: 4),
                                  ClipRRect(
                                    borderRadius:
                                        BorderRadius.circular(99),
                                    child:
                                        LinearProgressIndicator(
                                      value: (cats[i].share / 100)
                                          .clamp(0, 1),
                                      minHeight: 5,
                                      backgroundColor:
                                          AppColors.lineSoft,
                                      color: AppColors.primary,
                                    ),
                                  ),
                                ]),
                          ),
                          const SizedBox(width: 10),
                          Column(
                              crossAxisAlignment:
                                  CrossAxisAlignment.end,
                              children: [
                                Text(inr0(cats[i].amount),
                                    style: const TextStyle(
                                        fontWeight:
                                            FontWeight.w800,
                                        fontSize: 13)),
                                Text(
                                    '${cats[i].qty > 0 ? '${numQty(cats[i].qty)} · ' : ''}${cats[i].share.toStringAsFixed(1)}%',
                                    style: AppText.caption),
                              ]),
                        ]),
                      ]),
                    ),
                ]),
              ),
            ),
        ],
      ),
    );
  }

  Widget _channelCard(
      String label, int bills, double amount, double share) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(children: [
          Expanded(
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label,
                      style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: -0.1)),
                  const SizedBox(height: 2),
                  Text(
                      '${bills > 0 ? '$bills bills · ' : ''}${share.toStringAsFixed(1)}% of revenue',
                      style: AppText.caption),
                ]),
          ),
          Text(inr0(amount),
              style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 16,
                  fontFeatures: [
                    FontFeature.tabularFigures()
                  ])),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final canExport = _isSaleDash
        ? _saleCount() > 0
        : _filtered().isNotEmpty;
    // Bar reports need both the Bar Module and the real inventory ledger (web parity).
    if ((widget.kind == 'bar-stock-report' || widget.kind == 'excise-report')) {
      final u = ref.watch(currentUserProvider);
      if (u != null &&
          (!u.hasModule('bar-module') ||
              !u.hasModule('restaurant-inventory-ledger'))) {
        return Scaffold(
          backgroundColor: AppColors.canvas,
          appBar: AppBar(title: Text(_title)),
          body: Center(
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.local_bar_rounded,
                    size: 52, color: AppColors.muted),
                const SizedBox(height: 14),
                Text('Bar Module is not enabled',
                    style: AppText.h3, textAlign: TextAlign.center),
                const SizedBox(height: 8),
                const Text(
                  'Ask a Super Admin to turn on the Bar Module and the Restaurant Inventory Ledger for this property.',
                  textAlign: TextAlign.center,
                  style: AppText.bodySm),
              ]),
            ),
          ),
        );
      }
    }
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_title,
                  style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3)),
              Text(_rangeLabel,
                  style: const TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: AppColors.slate)),
            ]),
        actions: [
          // Web DailySalesReport "Print Receipt" — the day summary on an 80 mm roll.
          if (widget.kind == 'daily-sales')
            IconButton(
                tooltip: tr('Print Receipt'),
                icon: const Icon(Icons.receipt_long_rounded),
                onPressed: _loading ? null : _printDailySales),
          // Web All Item Sales opens item by item; this screen lists the bill lines.
          if (widget.kind == 'all-item-sale')
            IconButton(
                tooltip: tr('Item wise'),
                icon: const Icon(Icons.summarize_rounded),
                onPressed: _loading
                    ? null
                    : () => Navigator.of(context).push(MaterialPageRoute(
                        builder: (_) => ItemWiseSalesScreen(lines: [
                              for (final r in _filtered())
                                if (r is Map) Map<String, dynamic>.from(r)
                            ])))),
          if (_canSend)
            IconButton(
                tooltip: tr('Send report'),
                icon: const Icon(Icons.send_rounded),
                onPressed: (!canExport || _loading) ? null : _sendReport),
          IconButton(
              tooltip: tr('Export CSV'),
              icon: const Icon(Icons.download_rounded),
              onPressed: (!canExport || _loading) ? null : _export),
          IconButton(
              tooltip: tr('Date range'),
              icon: const Icon(Icons.calendar_month_rounded),
              onPressed: _pickDates),
        ],
      ),
      body: AdaptiveColumn(children: [
        _hero(),
        _filters(),
        if (_isRegister && !_loading && _error == null && _filtered().isNotEmpty)
          SelectAllBar(
            total: _filtered().length,
            selected: _filtered().where((r) => r is Map && _selected.contains(_txId(r))).length,
            onChanged: (all) => setState(() {
              _selected.clear();
              if (all) {
                _selected.addAll([
                  for (final raw in _filtered())
                    if (raw is Map) _txId(raw)
                ]);
              }
            }),
          ),
        Expanded(
          child: _loading
              ? const ListSkeleton()
              : _error != null
                  ? ErrorState(
                      message: _error!, onRefresh: _load)
                  : _isSaleDash
                      ? (_saleCount() == 0
                          ? EmptyState(
                              icon: _icon,
                              title: 'No sales',
                              subtitle:
                                  'Nothing recorded for $_rangeLabel.')
                          : _saleDashBody())
                      : _filtered().isEmpty
                          ? EmptyState(
                              icon: _icon,
                              title: 'No data',
                              subtitle: _isKvb
                                  ? 'No KOTs found for $_rangeLabel. Only KOTs still open in the kitchen are listed.'
                                  : 'Nothing recorded for $_rangeLabel.')
                          : RefreshIndicator(
                              onRefresh: _load,
                              child: ListView.separated(
                                padding: EdgeInsets.fromLTRB(
                                    16, 8, 16,
                                    dockClearance(context)),
                                itemCount: _filtered().length,
                                separatorBuilder: (_, __) =>
                                    const SizedBox(height: 10),
                                itemBuilder: (_, i) => Entrance(
                                    index: i,
                                    child: _rowCard(
                                        _filtered()[i])),
                              ),
                            ),
        ),
      ]),
    );
  }
}

/// Quick date presets (web Daily Sales / Sale Dashboard chips).
class _PresetRail extends StatelessWidget {
  final List<String> presets;
  final void Function(DateTime from, DateTime to) onSelect;
  const _PresetRail({required this.presets, required this.onSelect});

  static const _labels = {
    'today': 'Today',
    'yesterday': 'Yesterday',
    'week': 'This week',
    'month': 'This month',
    'days30': 'Last 30 days',
  };

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final monthStart = DateTime(now.year, now.month, 1);
    return FilterPills<String>(
      selected: '__none__',
      onSelect: (v) {
        if (v == 'today') {
          onSelect(today, today);
        } else if (v == 'yesterday') {
          final y = today.subtract(const Duration(days: 1));
          onSelect(y, y);
        } else if (v == 'week') {
          // Web "This Week" starts on Monday.
          onSelect(DateTime(today.year, today.month, today.day - (today.weekday - 1)), today);
        } else if (v == 'month') {
          onSelect(monthStart, today);
        } else if (v == 'days30') {
          // Web: from = today − 30 days.
          onSelect(DateTime(today.year, today.month, today.day - 30), today);
        }
      },
      items: [
        for (final p in presets) FilterPillItem(value: p, label: _labels[p]!),
      ],
    );
  }
}

/// Small section label used above the sale-dashboard groups.
class EyebrowRow extends StatelessWidget {
  final String title;
  const EyebrowRow(this.title, {super.key});

  @override
  Widget build(BuildContext context) {
    return Row(children: [
      Container(
        width: 18,
        height: 3,
        decoration: BoxDecoration(
          color: AppColors.primary,
          borderRadius: BorderRadius.circular(99),
        ),
      ),
      const SizedBox(width: 8),
      Expanded(
        child: Text(title,
            style: AppText.eyebrow.copyWith(color: AppColors.slate),
            maxLines: 1,
            overflow: TextOverflow.ellipsis),
      ),
    ]);
  }
}
