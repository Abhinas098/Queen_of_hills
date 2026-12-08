import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/billing/bill_calc.dart' show isBarCategory;
import '../../../core/billing/restaurant_tax.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/print_ui.dart';
import '../../../core/print/receipt_builder.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/gstin.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../menu/menu_state.dart';
import '../../orders/data/order_models.dart';
import '../cart_controller.dart';
import '../data/table_models.dart';
import '../floor_state.dart';
import '../split_math.dart';
import 'payment_sheet.dart' show roomNumberOf;
import '../bill_pricing.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Split Bill — the web's SplitBillDialog, same rules and same order of steps:
/// type each bill's amount (By People) or assign dishes (By Items) → **Print All Split Bills**
/// (draws bill numbers, locks the bills, saves them to the Billing Register as pending) → choose each
/// bill's payment and **Mark as Paid** → **Complete Order & Checkout**.
///
/// Like the web, the split covers EVERY open KOT of the table — no "which KOT?" step. The server
/// takes one `orderId` (the table's current order) and closes all the table's open KOTs with it.
Future<void> showSplitBillSheet(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable table,
  required List<RestaurantOrder> orders,
  VoidCallback? onDone,
}) async {
  // Fresh fetch first (web resumeOrStartSplitBill → fetchTableWithOrders): a KOT sent a moment ago
  // must be on the split, AND the saved split session must be read from the server — the floor list
  // the caller holds can predate the save made when a split bill was printed. Resuming off that stale
  // table found no session and silently started a NEW split (fresh bill numbers drawn again).
  final repo = ref.read(restaurantRepoProvider);
  // Happy Hour bill-time offers are priced before the split shares the bill out (web
  // runAfterBillPricing('open') on onOpenSplit). The fetch below then reads the priced lines.
  if (await priceTableBill(context, ref, table: table, orders: orders) == null) return;
  if (!context.mounted) return;
  var source = orders;
  var fresh = table;
  await Future.wait([
    () async {
      try {
        source = await repo.tableOrders(table.id);
      } catch (_) {/* offline — fall back to what the caller already had */}
    }(),
    () async {
      try {
        fresh = await repo.table(table.id);
      } catch (_) {/* offline — fall back to the caller's table */}
    }(),
  ]);
  if (!context.mounted) return;
  final live = splitOrders(source);
  if (live.isEmpty) {
    showAppSnack(context, 'No active KOT to split.', error: true);
    return;
  }
  final floor = ref.read(floorProvider.notifier);
  await showAppSheet(
    context: context,
    // The sheet does not move for the keyboard by itself: lift it, so its fields and footer stay visible.
    builder: (ctx) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.96,
        maxChildSize: 0.99,
        builder: (_, scroll) => _SplitSheet(scroll: scroll, table: fresh, orders: live, onDone: onDone),
      ),
    ),
  );
  // Closed — completed OR just closed mid-way after printing (web closeSplitDialog + its refetch).
  // Reload the floor so the card shows "Split Bill Printed" and the next tap resumes this split
  // instead of opening Table Ops / Quick Pay on a table whose split bills are already numbered.
  // (Not if the session ended while the sheet was open — sign-out disposes the whole container.)
  if (floor.mounted) floor.load();
}

/// The KOTs a table split covers, in the server's order (newest first, as the web lists them).
List<RestaurantOrder> splitOrders(List<RestaurantOrder> orders) => orders
    .where((o) => o.items.isNotEmpty && o.status != 'cancelled' && o.status != 'completed')
    .toList();

/// Every billable line of those KOTs (web `activeBillingItems`).
List<OrderItem> splitItems(List<RestaurantOrder> orders) =>
    [for (final o in orders) ...o.items.where((i) => !i.cancelled)];

/// Web `activeBillingOrderNo` — also the saved session's `orderKey`.
String splitOrderKey(List<RestaurantOrder> orders) =>
    orders.map((o) => o.orderNo).where((n) => n.isNotEmpty).join(', ');

/// Web `getSplitItemKey` — so item assignments saved on one platform resume on the other.
String splitItemKey(OrderItem it, int index) =>
    '${it.itemId.isNotEmpty ? it.itemId : (it.name.isNotEmpty ? it.name : 'item')}-$index';

class _Bill {
  final amount = TextEditingController(); // By People "Subtotal for this bill"
  final discountPct = TextEditingController();
  final name = TextEditingController();
  final phone = TextEditingController();
  final company = TextEditingController();
  final gstin = TextEditingController();
  final address = TextEditingController();
  final state = TextEditingController();
  final stateCode = TextEditingController();
  final pincode = TextEditingController();
  final chequeNo = TextEditingController();
  final chequeDate = TextEditingController();
  final chequeBank = TextEditingController();
  final bank = TextEditingController();
  final utr = TextEditingController();
  final upiTxn = TextEditingController();
  final upiApp = TextEditingController();
  final cardNo = TextEditingController();
  final cardUtr = TextEditingController();
  /// Why this bill has a discount — required with Tenant.discountReasonMandatory (server splitCheckout).
  final discountReason = TextEditingController();
  /// Split Payment inside this bill (method 'split', 2026-11-30): two or more of Cash / Card / UPI /
  /// Bank Transfer / HO Advance whose amounts equal the bill total. BTC and Post to Room are not parts.
  final List<SplitLeg> legs = [];
  bool includeTax = true;
  String type = 'individual'; // individual | company
  String method = 'cash';
  String bookingId = '', roomNumber = '', guestName = '';
  bool paid = false;
  bool printed = false;
  /// This bill's paper copy already went out once: the next print is DUPLICATE (billCopyMarkEnabled).
  bool copyPrinted = false;
  String billNo = '';
  /// Web GstinField: the GSTIN last looked up, so the same number is not fetched twice.
  String gstFetched = '';
  bool gstBusy = false;

  Map<String, TextEditingController> get _saved => {
        'custName': name,
        'customerPhone': phone,
        'companyName': company,
        'gstin': gstin,
        'billingAddress': address,
        'billingState': state,
        'billingStateCode': stateCode,
        'billingPincode': pincode,
        'chequeNo': chequeNo,
        'chequeDate': chequeDate,
        'chequeBankName': chequeBank,
        'bankTransferBankName': bank,
        'bankTransferUtrId': utr,
        'upiTransactionId': upiTxn,
        'upiApp': upiApp,
        'cardNo': cardNo,
        'cardUtrId': cardUtr,
        'discountReason': discountReason,
      };

  /// Legs with an amount, in the server's `splitPayments` shape.
  List<Map<String, dynamic>> get filledLegs => [
        for (final l in legs)
          if ((double.tryParse(l.amount.text) ?? 0) > 0) l.toJson()
      ];

  /// Web saved-session shape (`splitBills[i]`).
  Map<String, dynamic> toJson() => {
        for (final e in _saved.entries) e.key: e.value.text,
        if (legs.isNotEmpty) 'splitPayments': [for (final l in legs) l.toJson(keepEmpty: true)],
        'type': type,
        'paymentMethod': method,
        'subtotal': double.tryParse(amount.text) ?? '',
        'discountPercent': double.tryParse(discountPct.text) ?? 0,
        'includeTax': includeTax,
        'hotelBookingId': bookingId,
        'hotelRoomNumber': roomNumber,
        'hotelGuestName': guestName,
      };

  void load(Map m) {
    String f(String key) => (m[key] ?? '').toString();
    for (final e in _saved.entries) {
      e.value.text = f(e.key);
    }
    type = f('type') == 'company' ? 'company' : 'individual';
    method = f('paymentMethod').isEmpty ? 'cash' : f('paymentMethod');
    amount.text = f('subtotal').isEmpty ? '' : numQty(double.tryParse(f('subtotal')) ?? 0);
    final d = double.tryParse(f('discountPercent')) ?? 0;
    discountPct.text = d > 0 ? numQty(d) : '';
    includeTax = m['includeTax'] != false;
    bookingId = f('hotelBookingId');
    roomNumber = f('hotelRoomNumber');
    guestName = f('hotelGuestName');
    for (final l in legs) {
      l.dispose();
    }
    legs
      ..clear()
      ..addAll([
        for (final p in (m['splitPayments'] as List? ?? const []))
          if (p is Map) SplitLeg.fromJson(p)
      ]);
  }

  void dispose() {
    for (final c in [amount, discountPct, ..._saved.values]) {
      c.dispose();
    }
    for (final l in legs) {
      l.dispose();
    }
  }
}

/// One part of a split payment inside a split bill (web tablesoperation/SplitLegsEditor.jsx).
/// [refA]/[refB] = Transaction ID + App (UPI), Card No + UTR (card), Bank Name + UTR (bank transfer).
class SplitLeg {
  String method;
  final amount = TextEditingController();
  final refA = TextEditingController();
  final refB = TextEditingController();
  SplitLeg(this.method);

  factory SplitLeg.fromJson(Map p) {
    final l = SplitLeg((p['method'] ?? 'cash').toString());
    final a = double.tryParse('${p['amount'] ?? ''}') ?? 0;
    l.amount.text = a > 0 ? numQty(a) : '';
    switch (l.method) {
      case 'upi':
        l.refA.text = (p['upiTransactionId'] ?? '').toString();
        l.refB.text = (p['upiApp'] ?? '').toString();
      case 'card':
        l.refA.text = (p['cardNo'] ?? '').toString();
        l.refB.text = (p['cardUtrId'] ?? '').toString();
      case 'banktransfer':
        l.refA.text = (p['bankName'] ?? '').toString();
        l.refB.text = (p['utrId'] ?? '').toString();
    }
    return l;
  }

  Map<String, dynamic> toJson({bool keepEmpty = false}) {
    final a = refA.text.trim(), b = refB.text.trim();
    return {
      'method': method,
      'amount': double.tryParse(amount.text) ?? (keepEmpty ? '' : 0),
      if (method == 'upi') ...{'upiTransactionId': a, 'upiApp': b},
      if (method == 'card') ...{'cardNo': a, 'cardUtrId': b},
      if (method == 'banktransfer') ...{'bankName': a, 'utrId': b},
    };
  }

  void dispose() {
    amount.dispose();
    refA.dispose();
    refB.dispose();
  }
}

class _SplitSheet extends ConsumerStatefulWidget {
  final ScrollController scroll;
  final RestaurantTable table;
  final List<RestaurantOrder> orders;
  final VoidCallback? onDone;
  const _SplitSheet({required this.scroll, required this.table, required this.orders, this.onDone});

  @override
  ConsumerState<_SplitSheet> createState() => _SplitSheetState();
}

class _SplitSheetState extends ConsumerState<_SplitSheet> {
  String _mode = 'people'; // people | items
  final Map<int, int> _assign = {}; // line index -> bill index
  final List<_Bill> _bills = [_Bill()];
  bool _busy = false;
  bool _done = false;
  List<Map<String, dynamic>> _bookings = [];
  /// The By People amounts are still the automatic equal shares (nothing typed yet), so they follow
  /// the table total if it changes (menu prices arriving after the sheet opens).
  bool _autoShare = false;

  static const _methods = [
    ('cash', L.cash),
    ('card', L.card),
    ('upi', L.upi),
    ('check', 'Cheque'),
    ('banktransfer', L.bankTransfer),
    ('btc', 'BTC'),
    ('hoadvance', L.hoAdvance),
  ];

  /// Plain dishes at today's menu price, as the table bill (web activeBillingItems).
  List<OrderItem> get _items {
    final prices = ref.read(menuPriceByIdProvider);
    return [for (final it in splitItems(widget.orders)) it.withUnitPrice(tableLinePrice(it, prices))];
  }
  String get _orderKey => splitOrderKey(widget.orders);
  /// Web `currentOrder`: the newest KOT still being ordered, else the newest.
  RestaurantOrder get _current =>
      widget.orders.firstWhere((o) => o.status == 'ordering', orElse: () => widget.orders.first);
  /// Web default: an item nobody has moved belongs to Bill 1.
  int _billOf(int i) => _assign[i] ?? 0;
  Map<String, dynamic> get _pc => ref.read(currentUserProvider)?.printConfig ?? const {};
  bool get _hasHotel => (ref.read(currentUserProvider)?.modules ?? const []).contains('hotel');

  /// The table's real tax rate from the server (items can carry their own Stock Group rate), so the
  /// printed and the saved tax are the same (web serverSplitRate). null while loading / after a failure.
  double? _serverRate;
  bool _rateFailed = false;

  ({double rate, String label, bool splitGst}) get _tax {
    if (serverTaxesFoodByStockGroup(Map<String, dynamic>.from(_pc))) return _itemTax;
    final flat = splitTaxConfig(_current.orderType,
        gstRegistered: _pc['gstRegistered'] == true, vatRegistered: _pc['vatRegistered'] == true);
    final r = _serverRate;
    if (r == null) return flat;
    // Web activeTaxLabel: "GST (x%)" / "VAT (x%)" at the server rate.
    final label = r > 0 && flat.rate > 0 ? '${flat.splitGst ? 'GST' : 'VAT'} (${numQty(round2(r * 10000) / 100)}%)' : flat.label;
    return (rate: r, label: label, splitGst: flat.splitGst);
  }

  /// Web splitTaxes / activeTaxRate / activeTaxLabel: the rate the server gives, else the one worked
  /// out from the items' Stock Groups.
  ({double rate, String label, bool splitGst}) get _itemTax {
    final categories = ref.read(menuCategoryByIdProvider);
    final groups = ref.read(menuStockTaxByIdProvider);
    final lines = <TaxLine>[
      for (final it in _items)
        (
          amount: it.total,
          isBar: isBarCategory(lineCategory(it.category, it.itemId, categories)),
          group: groups[it.itemId]?.rateAt()
        )
    ];
    final t = computeRestaurantTax(lines,
        gstRegistered: _pc['gstRegistered'] == true, vatRegistered: _pc['vatRegistered'] == true);
    final raw = lines.fold<double>(0, (s, l) => s + l.amount);
    final rate = _serverRate ?? (raw > 0 ? t.tax / raw : 0.0);
    final name = t.splitGst ? 'GST' : (t.vat > 0 && t.gst == 0 ? 'VAT' : 'Tax');
    return (rate: rate, label: rate > 0 ? '$name (${taxPct(rate * 100)}%)' : '', splitGst: t.splitGst);
  }

  bool get _cardRefsMandatory => _pc['cardUpiDetailsMandatory'] == true;
  bool get _discountReasonMandatory => _pc['discountReasonMandatory'] == true;
  bool get _copyMarkOn => _pc['billCopyMarkEnabled'] == true;

  /// Why Print All / Mark as Paid / Complete must wait, or null (web 2026-11-30 split fixes: the rate
  /// is loaded, the full amount is split, no bill is empty, mandatory discount reasons are filled).
  String? get _blockReason {
    if (_serverRate == null) {
      return _rateFailed ? 'Could not load the tax rate. Close Split Bill and open it again.' : 'Loading the tax rate…';
    }
    if (_mode == 'people' && _remaining.abs() >= 0.01) {
      return _remaining > 0
          ? 'Split the full amount first (${inr(_remaining)} not on any bill).'
          : 'The bills are ${inr(-_remaining)} more than the table total.';
    }
    final empty = [for (var i = 0; i < _bills.length; i++) if (_isEmptyBill(i)) 'Bill ${i + 1}'];
    if (empty.isNotEmpty) return 'No items on ${empty.join(', ')} — assign an item or reduce the number of bills.';
    if (_discountReasonMandatory) {
      for (var i = 0; i < _bills.length; i++) {
        if (_amounts(i).discount > 0 && _bills[i].discountReason.text.trim().isEmpty) {
          return 'Enter the discount reason for Bill ${i + 1}.';
        }
      }
    }
    return null;
  }

  /// The amount a bill collects: the whole-rupee total (server splitBillAmounts; Post to Room is
  /// not rounded).
  double _payableOf(int i) {
    final g = _amounts(i).grandTotal;
    return _bills[i].method == 'room' ? round2(g) : g.roundToDouble();
  }
  double get _tableSubtotal => _items.fold(0.0, (s, i) => s + i.total);

  @override
  void initState() {
    super.initState();
    _resume();
    // A new split opens with the amount already filled (web leaves it blank). A resumed split keeps
    // what was saved.
    if (_bills.every((b) => !b.printed && !b.paid && b.amount.text.trim().isEmpty)) {
      _autoShare = true;
      _fillShares();
    }
    ref.listenManual(menuPriceByIdProvider, (_, _) {
      if (mounted && _autoShare) setState(_fillShares);
    });
    ref.read(restaurantRepoProvider).splitTaxRate(_current.id).then((r) {
      if (mounted) setState(() => _serverRate = r);
    }).catchError((Object _) {
      if (!mounted) return;
      setState(() => _rateFailed = true);
      showAppSnack(context, 'Could not load the tax rate. Close Split Bill and open it again.', error: true);
    });
  }

  bool _isLocked(int i) => _bills[i].printed || _bills[i].paid;

  /// By Items needs a dish for every bill, so there can be no more bills than item lines.
  int get _maxBills => _mode == 'items' ? _items.length.clamp(1, 20) : 20;

  /// A By Items bill with nothing assigned to it: there is nothing to price, print or collect.
  bool _isEmptyBill(int i) => _mode == 'items' && !_isLocked(i) && _itemsOf(i).isEmpty;

  void _setMode(String mode) {
    setState(() {
      _mode = mode;
      // Bills added for an equal split may outnumber the dishes.
      if (_bills.length > _maxBills && !_bills.any((b) => b.printed || b.paid)) {
        _resizeBills(_maxBills);
        _autoShare = true;
        _fillShares();
      }
    });
  }

  /// Equal shares of whatever is not already on a printed / paid bill.
  void _fillShares() {
    final open = [for (var i = 0; i < _bills.length; i++) if (!_isLocked(i)) i];
    if (open.isEmpty) return;
    var fixed = 0.0;
    for (var i = 0; i < _bills.length; i++) {
      if (_isLocked(i)) fixed += double.tryParse(_bills[i].amount.text) ?? 0;
    }
    final rest = round2(_tableSubtotal - fixed);
    final shares = splitShares(rest > 0 ? rest : 0, open.length);
    for (var k = 0; k < open.length; k++) {
      _bills[open[k]].amount.text = numQty(shares[k]);
    }
  }

  void _resume() {
    final s = widget.table.splitSession;
    if (s == null || s['orderKey']?.toString() != _orderKey) return;
    _mode = (s['mode'] ?? 'people').toString();
    _resizeBills(int.tryParse('${s['billCount']}') ?? 1);
    final a = s['itemAssignments'];
    if (a is Map) {
      final items = _items;
      for (var i = 0; i < items.length; i++) {
        final v = int.tryParse('${a[splitItemKey(items[i], i)] ?? ''}');
        if (v != null && v >= 0 && v < _bills.length) _assign[i] = v;
      }
    }
    final paid = (s['paidIndices'] as List? ?? const []).map((e) => (e as num).toInt()).toSet();
    final printed = (s['printedIndices'] as List? ?? const []).map((e) => (e as num).toInt()).toSet();
    final nos = s['billNos'] is Map ? Map<String, dynamic>.from(s['billNos'] as Map) : {};
    final saved = s['splitBills'] as List? ?? const [];
    for (var i = 0; i < _bills.length; i++) {
      _bills[i].paid = paid.contains(i);
      _bills[i].printed = printed.contains(i);
      _bills[i].copyPrinted = _bills[i].paid || _bills[i].printed;
      _bills[i].billNo = (nos['$i'] ?? '').toString();
      if (i < saved.length && saved[i] is Map) _bills[i].load(saved[i] as Map);
    }
    if (_bills.any((b) => b.method == 'room')) Future.microtask(_loadBookings);
  }

  Map<String, dynamic> _sessionJson() {
    final items = _items;
    return {
      'orderKey': _orderKey,
      'mode': _mode,
      'billCount': _bills.length,
      'itemAssignments': {for (var i = 0; i < items.length; i++) splitItemKey(items[i], i): _billOf(i)},
      'paidIndices': [for (var i = 0; i < _bills.length; i++) if (_bills[i].paid) i],
      'printedIndices': [for (var i = 0; i < _bills.length; i++) if (_bills[i].printed) i],
      'billNos': {
        for (var i = 0; i < _bills.length; i++)
          if (_bills[i].billNo.isNotEmpty) '$i': _bills[i].billNo
      },
      'splitBills': [for (final b in _bills) b.toJson()],
    };
  }

  Future<void> _save() async {
    // Web: a session exists only once a split bill is printed or paid — just opening the sheet
    // must not flag the table as "Split Bill".
    if (!_bills.any((b) => b.printed || b.paid)) return;
    try {
      await ref.read(restaurantRepoProvider).saveSplitSession(widget.table.id, _sessionJson());
    } catch (_) {/* best effort — the on-screen state is the source of truth until Complete */}
  }

  void _resizeBills(int n) {
    final count = n.clamp(1, 20);
    while (_bills.length < count) {
      _bills.add(_Bill());
    }
    while (_bills.length > count) {
      _bills.removeLast().dispose();
    }
    _assign.removeWhere((_, b) => b >= count);
  }

  /// Web `handleSplitBillCountChange`: every bill gets an equal share of the table.
  void _setCount(int n) {
    setState(() {
      _resizeBills(n);
      _autoShare = true;
      _fillShares();
    });
  }

  void _amountChanged(int i) {
    _autoShare = false;
    final before = [for (final b in _bills) double.tryParse(b.amount.text)];
    final next = rebalanceLast(before, i, _tableSubtotal,
        locked: {for (var k = 0; k < _bills.length; k++) if (_isLocked(k)) k});
    setState(() {
      for (var k = 0; k < _bills.length; k++) {
        if (next[k] != before[k]) _bills[k].amount.text = numQty(next[k]);
      }
    });
  }

  @override
  void dispose() {
    for (final b in _bills) {
      b.dispose();
    }
    super.dispose();
  }

  // ── numbers ──────────────────────────────────────────────────────────────────────────────────

  List<OrderItem> _itemsOf(int b) {
    final items = _items;
    return [for (var i = 0; i < items.length; i++) if (_billOf(i) == b) items[i]];
  }

  SplitAmounts _amounts(int i) {
    final b = _bills[i];
    return splitAmounts(
      subtotal: _mode == 'people'
          ? (double.tryParse(b.amount.text) ?? 0)
          : _itemsOf(i).fold(0.0, (s, it) => s + it.total),
      discountPercent: double.tryParse(b.discountPct.text) ?? 0,
      includeTax: b.includeTax,
      rate: _tax.rate,
    );
  }

  double get _remaining {
    var s = 0.0;
    for (var i = 0; i < _bills.length; i++) {
      s += _amounts(i).subtotal;
    }
    return round2(_tableSubtotal - s);
  }

  // ── payloads ─────────────────────────────────────────────────────────────────────────────────

  /// Web: only a by-items split has a real per-bill item assignment to send.
  List<Map<String, dynamic>> _itemSnapshot(int i) => _mode != 'items'
      ? []
      : [
          for (final it in _itemsOf(i))
            {
              'itemId': it.itemId,
              'name': it.name,
              'quantity': it.quantity,
              'unitPrice': it.unitPrice,
              'selectedUom': it.selectedUom,
              'rateLabel': it.rateLabel,
              'isOpenItem': it.isOpenItem,
              'category': it.category,
              ...it.happyHour,
            }
        ];

  Map<String, dynamic> _billPayload(int i) {
    final b = _bills[i];
    final a = _amounts(i);
    return {
      'billNo': b.billNo,
      'custName': b.name.text.trim(),
      'customerPhone': b.phone.text.trim(),
      'companyName': b.company.text.trim(),
      'gstin': b.gstin.text.trim().toUpperCase(),
      'billingAddress': b.address.text.trim(),
      'billingState': b.state.text.trim(),
      'billingStateCode': b.stateCode.text.trim(),
      'billingPincode': b.pincode.text.trim(),
      'subtotal': a.subtotal,
      'taxAmount': a.tax,
      'discountAmount': a.discount,
      // The server taxes each bill at its own rate unless this is false ("No Tax").
      'includeTax': b.includeTax,
      if (a.discount > 0 && b.discountReason.text.trim().isNotEmpty) 'discountReason': b.discountReason.text.trim(),
      if (b.copyPrinted) 'billCopyPrinted': true,
      'items': _itemSnapshot(i),
    };
  }

  /// 'ORIGINAL' on a bill's first print, 'DUPLICATE' after (Tenant.billCopyMarkEnabled).
  String _copyLabel(int i) => !_copyMarkOn ? '' : (_bills[i].copyPrinted ? 'DUPLICATE' : 'ORIGINAL');

  /// Web `buildSplitBillReceiptConfig`. By People prints every dish at its real rate and shows the
  /// other guests' share as part of the Discount line, so Subtotal − Discount is this bill's share.
  Map<String, dynamic> _receipt(int i) {
    final b = _bills[i];
    final a = _amounts(i);
    final total = _tableSubtotal;
    final byPeople = _mode == 'people';
    final fullPrice = byPeople && total > 0 && a.subtotal <= total + 0.005;
    final shareDiscount = fullPrice ? round2(total - a.subtotal) : 0.0;
    final scale = byPeople && !fullPrice && total > 0 ? a.subtotal / total : 1.0;
    final pct = double.tryParse(b.discountPct.text) ?? 0;
    final deferred = b.method == 'btc' || b.method == 'room';
    final tax = _tax;
    final grand = a.grandTotal;
    final hsnById = {for (final m in ref.read(menuProvider).items) m.id: m.hsn};
    return billReceipt(
      tableName: widget.table.name,
      tableCode: widget.table.code,
      orderNo: '$_orderKey-B${i + 1}',
      orderType: _current.orderType,
      items: [
        for (final it in byPeople ? _items : _itemsOf(i))
          ReceiptItem(
              name: it.name,
              quantity: it.quantity,
              price: it.unitPrice * scale,
              hsn: hsnById[it.itemId] ?? '',
              selectedUom: it.selectedUom,
              rateLabel: it.rateLabel,
              // The offer note is printed only at the real rate (By Items / full-price By People).
              happyHour: scale == 1.0 ? it.happyHour : const {})
      ],
      billCopyLabel: _copyLabel(i),
      finalAmountDecimals: true,
      subtotal: fullPrice ? round2(total) : a.subtotal,
      discountAmount: round2(a.discount + shareDiscount),
      discountLabel: pct > 0
          ? (shareDiscount > 0 ? 'Discount (incl. ${numQty(pct)}%)' : 'Discount (${numQty(pct)}%)')
          : 'Discount',
      grandTotal: grand,
      grandTotalRounded: grand.roundToDouble(),
      roundOff: round2(grand.roundToDouble() - grand),
      receiptLabel: b.billNo,
      receiptType: deferred && b.paid ? 'due' : 'bill',
      isPaid: !deferred && b.paid,
      taxAmount: a.tax,
      taxLabel: tax.label,
      vatAmount: tax.splitGst ? 0 : a.tax,
      cgstAmount: tax.splitGst ? round2(a.tax / 2) : 0,
      sgstAmount: tax.splitGst ? round2(a.tax / 2) : 0,
      paymentMethod: b.paid ? b.method : '',
      splitPayments: b.paid && b.method == 'split' ? b.filledLegs : const [],
      customerName: b.name.text.trim(),
      companyBillDetails: b.type == 'company'
          ? {
              'enabled': true,
              'companyName': b.company.text.trim(),
              'gstin': b.gstin.text.trim().toUpperCase(),
              'billingAddress': b.address.text.trim(),
              'billingState': b.state.text.trim(),
              'billingStateCode': b.stateCode.text.trim(),
              'billingPincode': b.pincode.text.trim(),
            }
          : null,
      bankTransferDetails: {'bankName': b.bank.text.trim(), 'utrId': b.utr.text.trim()},
      upiDetails: {'transactionId': b.upiTxn.text.trim(), 'app': b.upiApp.text.trim()},
      cardDetails: {'cardNo': b.cardNo.text.trim(), 'utrId': b.cardUtr.text.trim()},
      gstRegistered: _pc['gstRegistered'] == true,
    );
  }

  // ── actions ──────────────────────────────────────────────────────────────────────────────────

  Future<void> _markTableBilled() async {
    try {
      await ref.read(restaurantRepoProvider).markBillPrinted(widget.table.id, {'billPrinted': true});
    } catch (_) {/* the card flag only — printing and checkout do not depend on it */}
  }

  List<int> get _unprinted =>
      [for (var i = 0; i < _bills.length; i++) if (!_bills[i].printed && !_bills[i].paid) i];

  /// Web PrintAllSplitBillsDialog: pick **Print as: Thermal | A4** once, review exactly which bills are
  /// about to print (with the Total), then print them all. Reprint defaults to A4 (its usual purpose is
  /// the merged PDF). Returns 'thermal' / 'a4', or null when cancelled.
  Future<String?> _confirmPrint(String title, List<int> indices, {bool a4Default = false}) {
    var format = a4Default ? 'a4' : 'thermal';
    final total = indices.fold<double>(0, (s, i) => s + _amounts(i).grandTotal);
    return showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, set) => AlertDialog(
          title: Text(title),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Print as', style: AppText.label),
              const SizedBox(height: 6),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: 'thermal', label: Text('Thermal')),
                  ButtonSegment(value: 'a4', label: Text('A4')),
                ],
                selected: {format},
                onSelectionChanged: (s) => set(() => format = s.first),
              ),
              const SizedBox(height: 12),
              for (final i in indices)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: Row(children: [
                    Expanded(
                        child: Text(_bills[i].name.text.trim().isEmpty ? 'Bill ${i + 1}' : _bills[i].name.text.trim())),
                    Text(inr(_amounts(i).grandTotal), style: const TextStyle(fontWeight: FontWeight.w700)),
                  ]),
                ),
              const Divider(height: 16),
              Row(children: [
                const Expanded(child: Text('Total', style: TextStyle(fontWeight: FontWeight.w800))),
                Text(inr(total), style: const TextStyle(fontWeight: FontWeight.w800)),
              ]),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel)),
            FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size(88, 44)),
                onPressed: () => Navigator.of(ctx).pop(format),
                child: const Text('Print')),
          ],
        ),
      ),
    );
  }

  Map<String, dynamic> get _restaurantCfg => ref.read(currentUserProvider)?.printConfig ?? const {};

  /// Print All (web): number + print every pending bill, then save those as pending rows so they are
  /// in the Billing Register straight away. The order and table stay open.
  Future<void> _printAll() async {
    final pending = _unprinted;
    if (pending.isEmpty) return;
    // Checked before anything prints, so a split is never left half numbered.
    final blocked = _blockReason;
    if (blocked != null) {
      showAppSnack(context, blocked, error: true);
      return;
    }
    final format = await _confirmPrint('Print All Split Bills', pending);
    if (format == null || !mounted) return;
    setState(() => _busy = true);
    final failed = <String>[];
    final provisional = <Map<String, dynamic>>[];
    final a4 = <int>[];
    final thermal = <int>[];
    final repo = ref.read(restaurantRepoProvider);
    try {
      for (final i in pending) {
        final b = _bills[i];
        if (b.type == 'company' && (b.company.text.trim().isEmpty || b.gstin.text.trim().isEmpty)) {
          failed.add('Bill ${i + 1} (missing company name/GSTIN)');
          continue;
        }
        if (_amounts(i).subtotal <= 0) {
          failed.add('Bill ${i + 1} (no amount)');
          continue;
        }
        if (b.billNo.isEmpty) b.billNo = await repo.nextBillNo(isBar: widget.table.isBar);
        if (!mounted) return;
        if (format == 'a4') {
          a4.add(i); // all A4 bills go out together in one PDF below
          continue;
        }
        thermal.add(i); // numbered first, then printed together below
      }
      if (thermal.isNotEmpty) {
        await printReceiptsWithFeedback(context, ref, [for (final i in thermal) _receipt(i)],
            okMessage: '${thermal.length} bill${thermal.length == 1 ? '' : 's'} sent to printer');
        if (!mounted) return;
        setState(() {
          for (final i in thermal) {
            _bills[i].printed = true;
            _bills[i].copyPrinted = true;
          }
        });
        for (final i in thermal) {
          provisional.add({'billIndex': i, ..._billPayload(i)});
        }
      }
      if (a4.isNotEmpty) {
        try {
          await printA4Receipts(context, [for (final i in a4) _receipt(i)],
              restaurant: _restaurantCfg, name: '${widget.table.name} split bills');
          if (!mounted) return;
          setState(() {
            for (final i in a4) {
              _bills[i].printed = true;
              _bills[i].copyPrinted = true;
            }
          });
          for (final i in a4) {
            provisional.add({'billIndex': i, ..._billPayload(i)});
          }
        } catch (_) {
          // Numbers stay drawn (saved below only if something printed) — Print All can be retried.
          failed.add('A4 print dialog could not open on this device');
        }
      }
      if (provisional.isNotEmpty) {
        await _markTableBilled();
        await _save();
        try {
          await repo.splitCheckout(_current.id, provisional, provisional: true);
        } catch (e) {
          // Complete Order & Checkout creates/updates these rows anyway.
          failed.add('Billing Register not updated yet (${errorMessage(e)})');
        }
        if (!mounted) return;
        await ref.read(floorProvider.notifier).load();
      }
      if (!mounted) return;
      showAppSnack(context, failed.isEmpty ? 'All split bills printed' : 'Could not print: ${failed.join(', ')}',
          error: failed.isNotEmpty);
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Redo printed/paid bills with the numbers they already have.
  Future<void> _reprint() async {
    final done = [
      for (var i = 0; i < _bills.length; i++)
        if ((_bills[i].printed || _bills[i].paid) && _bills[i].billNo.isNotEmpty) i
    ];
    if (done.isEmpty) return;
    final format = await _confirmPrint('Reprint', done, a4Default: true);
    if (format == null || !mounted) return;
    if (format == 'a4') {
      try {
        await printA4Receipts(context, [for (final i in done) _receipt(i)],
            restaurant: _restaurantCfg, name: '${widget.table.name} split bills');
      } catch (_) {
        if (mounted) showAppSnack(context, 'Could not open the print dialog on this device.', error: true);
      }
      return;
    }
    await printReceiptsWithFeedback(context, ref, [for (final i in done) _receipt(i)],
        okMessage: '${done.length} bill${done.length == 1 ? '' : 's'} sent to printer');
    if (mounted) {
      setState(() {
        for (final i in done) {
          _bills[i].copyPrinted = true;
        }
      });
    }
  }

  /// Why bill [i] cannot be marked paid yet, or null — web disabled rules: BTC needs the customer,
  /// Post to Room needs a room, Card / UPI need their reference when cardUpiDetailsMandatory is on
  /// (single method too, 2026-11-30), and a Split Payment must add up to the bill (splitLegsError).
  String? _payProblem(int i) {
    final b = _bills[i];
    switch (b.method) {
      case 'room':
        return b.bookingId.isEmpty ? 'Select the hotel room.' : null;
      case 'btc':
        if (b.name.text.trim().isEmpty || b.phone.text.trim().isEmpty) return 'BTC needs the customer name and phone.';
        if (b.type == 'company' && (b.company.text.trim().isEmpty || b.gstin.text.trim().isEmpty)) {
          return 'Enter the company name and GSTIN.';
        }
        return null;
      case 'card':
        return _cardRefsMandatory && b.cardNo.text.trim().isEmpty ? 'Enter the Card No.' : null;
      case 'upi':
        return _cardRefsMandatory && b.upiTxn.text.trim().isEmpty ? 'Enter the UPI Transaction ID.' : null;
      case 'split':
        final used = b.filledLegs;
        if (used.length < 2) return 'Split Payment needs at least 2 amounts.';
        if ({for (final l in used) l['method']}.length != used.length) {
          return 'Each part must use a different payment method.';
        }
        final rest = round2(_payableOf(i) - used.fold<double>(0, (s, l) => s + (l['amount'] as num).toDouble()));
        if (rest.abs() >= 0.01) {
          return rest > 0
              ? 'Rs ${rest.toStringAsFixed(2)} is still not paid.'
              : 'The amounts are Rs ${(-rest).toStringAsFixed(2)} more than the bill.';
        }
        if (_cardRefsMandatory) {
          if (used.any((l) => l['method'] == 'card' && (l['cardNo'] ?? '').toString().isEmpty)) return 'Enter the Card No.';
          if (used.any((l) => l['method'] == 'upi' && (l['upiTransactionId'] ?? '').toString().isEmpty)) {
            return 'Enter the UPI Transaction ID.';
          }
        }
        return null;
    }
    return null;
  }

  Future<void> _markPaid(int i) async {
    final blocked = _blockReason ?? _payProblem(i);
    if (blocked != null) {
      showAppSnack(context, blocked, error: true);
      return;
    }
    setState(() => _bills[i].paid = true);
    await _save();
    await _markTableBilled();
    if (!mounted) return;
    await printReceiptWithFeedback(context, ref, _receipt(i), okMessage: 'Bill ${i + 1} sent to printer');
    if (mounted) setState(() => _bills[i].copyPrinted = true);
  }

  Future<void> _complete() async {
    final blocked = _blockReason;
    if (blocked != null) {
      showAppSnack(context, blocked, error: true);
      return;
    }
    final container = ProviderScope.containerOf(context, listen: false);
    setState(() => _busy = true);
    try {
      final bills = <Map<String, dynamic>>[];
      for (var i = 0; i < _bills.length; i++) {
        final b = _bills[i];
        final room = b.method == 'room';
        bills.add({
          ..._billPayload(i),
          'paymentMethod': b.method,
          'chequeDetails': {
            'chequeNo': b.chequeNo.text.trim(),
            'chequeDate': b.chequeDate.text.trim(),
            'bankName': b.chequeBank.text.trim(),
          },
          'bankTransferDetails': {'bankName': b.bank.text.trim(), 'utrId': b.utr.text.trim()},
          'upiDetails': {'transactionId': b.upiTxn.text.trim(), 'app': b.upiApp.text.trim()},
          'cardDetails': {'cardNo': b.cardNo.text.trim(), 'utrId': b.cardUtr.text.trim()},
          if (b.method == 'split') 'splitPayments': b.filledLegs,
          'postToRoom': room,
          'hotelBookingId': room ? b.bookingId : '',
          'hotelRoomNumber': room ? b.roomNumber : '',
          'hotelGuestName': room ? b.guestName : '',
        });
      }
      await ref.read(restaurantRepoProvider).splitCheckout(_current.id, bills);
      clearTableSession(container, widget.table.id);
      await ref.read(floorProvider.notifier).load();
      widget.onDone?.call();
      if (mounted) setState(() => _done = true);
    } catch (e) {
      if (mounted) {
        showAppSnack(context, 'Split bills were printed but NOT saved (${errorMessage(e)}). Please retry.', error: true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _loadBookings() async {
    if (_bookings.isNotEmpty) return;
    try {
      _bookings = await ref.read(restaurantRepoProvider).checkedInBookings();
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  // ── UI ───────────────────────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    ref.watch(menuPriceByIdProvider); // re-price the lines once the menu has loaded
    if (_done) {
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            const Icon(Icons.check_circle_rounded, color: AppColors.success, size: 72),
            const SizedBox(height: 12),
            Text('${_bills.length} bills settled', style: AppText.h3),
            const SizedBox(height: 18),
            FilledButton(onPressed: () => Navigator.of(context).pop(), child: const Text(L.done)),
          ]),
        ),
      );
    }
    final anyPrinted = _bills.any((b) => b.printed || b.paid);
    final allPaid = _bills.every((b) => b.paid);
    final remaining = _remaining;
    final blockReason = _blockReason;
    // Landscape with the keyboard up leaves ~190dp: give all of it to the fields. Visibility (not `if`)
    // keeps the list in the same slot, so the field being typed in keeps its focus.
    final tight = isShortScreen(context) && MediaQuery.viewInsetsOf(context).bottom > 0;
    return SafeArea(
      child: Column(children: [
        Visibility(
          visible: !tight,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 8, 0),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text(L.splitBill, style: AppText.h2),
                  Text('${widget.table.name} · $_orderKey', style: AppText.caption),
                ]),
              ),
              if (anyPrinted)
                TextButton.icon(
                    onPressed: _busy ? null : _reprint,
                    icon: const Icon(Icons.print_rounded, size: 18),
                    label: const Text('Reprint')),
              IconButton(
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () async {
                    await _save();
                    if (context.mounted) Navigator.of(context).pop();
                  }),
            ]),
          ),
        ),
        Expanded(
          child: ListView(
            controller: widget.scroll,
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
            children: [
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: 'people', label: Text('By People')),
                  ButtonSegment(value: 'items', label: Text('By Items')),
                ],
                selected: {_mode},
                // Once a bill is printed or paid, the split type and the bill count are fixed (web).
                onSelectionChanged: anyPrinted ? null : (s) => _setMode(s.first),
              ),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                    child: Text(_mode == 'people' ? 'Equal split by people' : 'Manual item-wise split',
                        style: AppText.bodySm)),
                IconButton(
                    onPressed: !anyPrinted && _bills.length > 1 ? () => _setCount(_bills.length - 1) : null,
                    icon: const Icon(Icons.remove_circle_outline_rounded)),
                Text('${_bills.length}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                IconButton(
                    onPressed: !anyPrinted && _bills.length < _maxBills ? () => _setCount(_bills.length + 1) : null,
                    color: AppColors.primaryDeep,
                    icon: const Icon(Icons.add_circle_outline_rounded)),
              ]),
              if (_mode == 'items' && _bills.length >= _maxBills)
                Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Text(
                      _items.length == 1
                          ? 'Only 1 item, so it cannot be split item-wise. Use By People to share the amount.'
                          : '${_items.length} items, so at most $_maxBills bills.',
                      style: AppText.caption.copyWith(color: AppColors.warningDark)),
                ),
              Row(children: [
                const Text('Table subtotal', style: AppText.bodySm),
                const Spacer(),
                Text(inr(_tableSubtotal), style: const TextStyle(fontWeight: FontWeight.w800)),
              ]),
              if (_mode == 'people') ...[
                Row(children: [
                  const Text('Remaining to allocate', style: AppText.bodySm),
                  const Spacer(),
                  Text(inr(remaining),
                      style: TextStyle(
                          fontWeight: FontWeight.w800,
                          color: remaining < 0
                              ? AppColors.error
                              : (remaining == 0 ? AppColors.successDark : AppColors.warningDark))),
                ]),
                if (remaining < 0)
                  Text('Over-allocated by ${inr(-remaining)} — reduce bill amounts before printing.',
                      style: AppText.caption.copyWith(color: AppColors.error)),
              ],
              if (_mode == 'items') ...[
                const SizedBox(height: 8),
                ..._assignUi(),
              ],
              const SizedBox(height: 10),
              for (var i = 0; i < _bills.length; i++) _billCard(i),
            ],
          ),
        ),
        Visibility(
          visible: !tight,
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 12),
            decoration: const BoxDecoration(
                color: Colors.white, border: Border(top: BorderSide(color: AppColors.line))),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (blockReason != null && (allPaid || _unprinted.isNotEmpty))
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Text(blockReason,
                      textAlign: TextAlign.center, style: AppText.caption.copyWith(color: AppColors.warningDark)),
                ),
              allPaid
                ? FilledButton.icon(
                    style: FilledButton.styleFrom(
                        minimumSize: const Size(64, 48), backgroundColor: AppColors.successDark),
                    icon: _busy
                        ? const SizedBox(
                            width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(Icons.shopping_cart_checkout_rounded),
                    label: const Text('Complete Order & Checkout'),
                    onPressed: _busy || blockReason != null ? null : _complete,
                  )
                : _unprinted.isNotEmpty
                    ? FilledButton.icon(
                        style: FilledButton.styleFrom(minimumSize: const Size(64, 48)),
                        icon: const Icon(Icons.print_rounded, size: 18),
                        label: const Text('Print All Split Bills'),
                        onPressed: _busy || blockReason != null ? null : _printAll,
                      )
                    : const Text('Mark every bill as paid to complete the order.',
                        textAlign: TextAlign.center, style: AppText.bodySm),
            ]),
          ),
        ),
      ]),
    );
  }

  List<Widget> _assignUi() {
    final items = _items;
    return [
      const Text('Choose which bill pays each item.', style: AppText.caption),
      for (var i = 0; i < items.length; i++)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [
            Expanded(
                child: Text('${numQty(items[i].quantity)} × ${items[i].name}',
                    maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.bodySm)),
            Text(inr0(items[i].total), style: AppText.caption),
            const SizedBox(width: 8),
            // A dish on a printed / paid bill stays there, and nothing more can be added to such a bill.
            DropdownButton<int>(
              value: _billOf(i),
              items: [
                for (var b = 0; b < _bills.length; b++)
                  if (!_isLocked(b) || b == _billOf(i)) DropdownMenuItem(value: b, child: Text('Bill ${b + 1}'))
              ],
              onChanged: _isLocked(_billOf(i)) ? null : (v) => setState(() => _assign[i] = v ?? 0),
            ),
          ]),
        ),
    ];
  }

  /// Web GstinField (SplitBillDialog `onAutoFill`): once a valid 15-character GSTIN is typed, look it
  /// up and fill Company name / Address / State / State Code / PIN. Silent when nothing is found —
  /// manual entry stays fully usable. Falls back to the tenant's own saved companies, like the
  /// payment sheet's lookup.
  Future<void> _gstAutofill(_Bill b) async {
    final g = b.gstin.text.trim().toUpperCase();
    if (!isValidGstin(g) || g == b.gstFetched) return;
    b.gstFetched = g;
    setState(() => b.gstBusy = true);
    final repo = ref.read(restaurantRepoProvider);
    Map<String, dynamic> d = {};
    try {
      final r = await repo.gstLookup(g);
      if (r['found'] != false) d = r;
    } catch (_) {}
    if (d.isEmpty || (d['legalName'] ?? d['tradeName']) == null) {
      try {
        final c = await repo.companyLookup(gstin: g);
        if (c['found'] == true) {
          d = {
            'tradeName': c['companyName'],
            'address': c['billingAddress'],
            'state': c['billingState'],
            'stateCode': c['billingStateCode'],
            'pincode': c['billingPincode'],
          };
        }
      } catch (_) {}
    }
    if (!mounted) return;
    setState(() {
      b.gstBusy = false;
      // Web: `data.x || bill.x` — a found value replaces the field, a missing one keeps what is there.
      void put(TextEditingController c, dynamic v) {
        final s = (v ?? '').toString().trim();
        if (s.isNotEmpty) c.text = s;
      }

      // (A locked field cannot be typed in, so this only runs from an editable GSTIN box — including
      // the BTC section's repeat of an empty company after Print All, which the web also fills.)
      put(b.company, d['tradeName'] ?? d['legalName']);
      put(b.address, d['address']);
      put(b.state, d['state']);
      put(b.stateCode, d['stateCode']);
      put(b.pincode, d['pincode']);
    });
  }

  Widget _gstinField(_Bill b, {bool locked = false}) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: TextField(
          controller: b.gstin,
          enabled: !locked,
          textCapitalization: TextCapitalization.characters,
          maxLength: 15,
          onChanged: (v) {
            // Web GstinField: upper-case, letters/digits only, 15 max.
            final f = v.toUpperCase().replaceAll(RegExp(r'[^0-9A-Z]'), '');
            if (f != v) {
              b.gstin.value = TextEditingValue(text: f, selection: TextSelection.collapsed(offset: f.length));
            }
            setState(() {});
            _gstAutofill(b);
          },
          decoration: InputDecoration(
            labelText: tr('GSTIN *'),
            counterText: '',
            suffixIcon: b.gstBusy
                ? const Padding(
                    padding: EdgeInsets.all(12),
                    child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                : (isValidGstin(b.gstin.text.trim())
                    ? const Icon(Icons.check_circle_rounded, color: AppColors.successDark, size: 20)
                    : null),
          ),
        ),
      );

  Widget _field(TextEditingController c, String label,
          {bool locked = false, TextInputType? keyboard, ValueChanged<String>? onChanged, String? suffix}) =>
      Padding(
        padding: const EdgeInsets.only(top: 8),
        child: TextField(
          controller: c,
          enabled: !locked,
          keyboardType: keyboard,
          onChanged: onChanged ?? (_) => setState(() {}),
          decoration: InputDecoration(labelText: tr(label), suffixText: suffix),
        ),
      );

  Widget _billCard(int i) {
    final b = _bills[i];
    final a = _amounts(i);
    final tax = _tax;
    final locked = b.printed;
    final pct = double.tryParse(b.discountPct.text) ?? 0;
    const decimal = TextInputType.numberWithOptions(decimal: true);
    Widget row(String l, String v, {bool bold = false}) => Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Row(children: [
            Text(l, style: bold ? AppText.title : AppText.caption),
            const Spacer(),
            Text(v, style: bold ? AppText.title : AppText.bodySm),
          ]),
        );
    // No ₹0.00 card for a bill with nothing on it — just say what to do.
    if (_isEmptyBill(i)) {
      return Card(
        key: ValueKey('split-bill-$i'),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Bill ${i + 1}', style: AppText.title),
            const SizedBox(height: 4),
            Text('No items yet. Choose "Bill ${i + 1}" for an item above.', style: AppText.caption),
          ]),
        ),
      );
    }
    return Card(
      key: ValueKey('split-bill-$i'),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Text('Bill ${i + 1}', style: AppText.title),
            Expanded(
                child: Text(b.billNo.isEmpty ? '' : '  ·  ${b.billNo}',
                    style: AppText.caption, overflow: TextOverflow.ellipsis)),
            if (_mode == 'items')
              Text('${_itemsOf(i).length} item${_itemsOf(i).length == 1 ? '' : 's'}', style: AppText.caption),
          ]),
          // Which dishes this bill's amount is made of.
          if (_mode == 'items')
            for (final it in _itemsOf(i)) row('${numQty(it.quantity)} × ${it.name}', inr(it.total)),
          _field(b.name, 'Customer / Biller name', locked: locked),
          const SizedBox(height: 8),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'individual', label: Text('Individual')),
              ButtonSegment(value: 'company', label: Text('Company')),
            ],
            selected: {b.type},
            onSelectionChanged: locked ? null : (s) => setState(() => b.type = s.first),
          ),
          if (_mode == 'people')
            _field(b.amount, 'Subtotal for this bill',
                locked: locked, keyboard: decimal, onChanged: (_) => _amountChanged(i)),
          _field(b.discountPct, 'Discount', locked: locked, keyboard: decimal, suffix: '%', onChanged: (v) {
            if ((double.tryParse(v) ?? 0) > 100) b.discountPct.text = '100';
            setState(() {});
          }),
          if (a.discount > 0)
            _field(b.discountReason, _discountReasonMandatory ? 'Discount Reason *' : 'Discount Reason', locked: locked),
          if (tax.rate > 0)
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              value: b.includeTax,
              onChanged: locked ? null : (v) => setState(() => b.includeTax = v),
              title: Text(!b.includeTax ? 'No Tax' : (tax.splitGst ? 'CGST & SGST included' : '${tax.label} included')),
            ),
          if (b.type == 'company') ...[
            _gstinField(b, locked: locked),
            _field(b.company, 'Company name *', locked: locked),
            _field(b.address, 'Billing address', locked: locked),
            _field(b.state, 'State', locked: locked),
            Row(children: [
              Expanded(child: _field(b.stateCode, 'State Code', locked: locked)),
              const SizedBox(width: 10),
              Expanded(child: _field(b.pincode, 'PIN Code', locked: locked, keyboard: TextInputType.number)),
            ]),
          ],
          const SizedBox(height: 8),
          row('Subtotal', inr(a.subtotal)),
          if (a.discount > 0) row('Discount (${numQty(pct)}%)', '− ${inr(a.discount)}'),
          if (a.tax > 0 && tax.splitGst) ...[
            row('CGST${halfRateSuffix(tax.label)}', inr(a.tax / 2)),
            row('SGST${halfRateSuffix(tax.label)}', inr(a.tax / 2)),
          ] else if (a.tax > 0)
            row(tax.label, inr(a.tax)),
          row(L.grandTotal, inr(a.grandTotal), bold: true),
          // Web SplitBillDialog (2026-11-29): Round Off + whole-rupee Net Payable, as the print shows.
          if ((a.grandTotal.roundToDouble() - a.grandTotal).abs() >= 0.005) ...[
            row('Round Off',
                '${a.grandTotal.roundToDouble() - a.grandTotal > 0 ? '+' : ''}${round2(a.grandTotal.roundToDouble() - a.grandTotal).toStringAsFixed(2)}'),
            row('Net Payable', inr(a.grandTotal.roundToDouble()), bold: true),
          ],
          const SizedBox(height: 10),
          if (b.paid)
            Align(
              alignment: Alignment.centerLeft,
              child: Chip(
                avatar: const Icon(Icons.check_circle_rounded, size: 18, color: AppColors.successDark),
                label: Text(b.method == 'btc'
                    ? 'BTC — Settle Later'
                    : b.method == 'room'
                        ? 'Posted to Room ${b.roomNumber} — Settle at Checkout'
                        : 'Paid'),
              ),
            )
          else if (!b.printed)
            const Text('Use "Print All" below to print this bill', style: AppText.caption)
          else
            ..._paymentUi(i),
        ]),
      ),
    );
  }

  /// Shown once the bill is printed: how it is paid, then Mark as Paid.
  List<Widget> _paymentUi(int i) {
    final b = _bills[i];
    final problem = _payProblem(i);
    return [
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final m in [..._methods, ('split', 'Split Payment'), if (_hasHotel) ('room', L.postToRoom)])
          ChoiceChip(
            label: Text(m.$2, style: const TextStyle(fontSize: 12)),
            visualDensity: VisualDensity.compact,
            selected: b.method == m.$1,
            onSelected: (_) {
              setState(() {
                b.method = m.$1;
                // Web defaultSplitLegs: Cash + Card, amounts blank.
                if (m.$1 == 'split' && b.legs.isEmpty) b.legs.addAll([SplitLeg('cash'), SplitLeg('card')]);
              });
              if (m.$1 == 'room') _loadBookings();
            },
          ),
      ]),
      ..._methodFields(b),
      if (b.method == 'split') ..._legsUi(i),
      const SizedBox(height: 10),
      if (problem != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Text(problem, style: AppText.caption.copyWith(color: AppColors.warningDark)),
        ),
      FilledButton.icon(
        style: FilledButton.styleFrom(minimumSize: const Size(64, 46), backgroundColor: AppColors.successDark),
        icon: const Icon(Icons.check_circle_rounded, size: 18),
        label: Text(b.method == 'btc' ? 'Confirm BTC (Due)' : (b.method == 'room' ? L.postToRoom : 'Mark as Paid')),
        onPressed: _busy || problem != null || _blockReason != null ? null : () => _markPaid(i),
      ),
    ];
  }

  static const _legMethods = [
    ('cash', L.cash),
    ('card', L.card),
    ('upi', L.upi),
    ('banktransfer', L.bankTransfer),
    ('hoadvance', L.hoAdvance),
  ];

  /// Web SplitLegsEditor: one row per part (method, amount, its references), Add payment, remove.
  List<Widget> _legsUi(int i) {
    final b = _bills[i];
    final total = _payableOf(i);
    final used = b.filledLegs.fold<double>(0, (s, l) => s + (l['amount'] as num).toDouble());
    final rest = round2(total - used);
    return [
      const SizedBox(height: 8),
      Text('Pay ${inr(total)} with two or more methods', style: AppText.caption),
      for (var k = 0; k < b.legs.length; k++) ...[
        Row(children: [
          Expanded(
            child: DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: b.legs[k].method,
              decoration: InputDecoration(labelText: tr('Method'), isDense: true),
              items: [for (final m in _legMethods) DropdownMenuItem(value: m.$1, child: Text(m.$2))],
              onChanged: (v) => setState(() => b.legs[k].method = v ?? b.legs[k].method),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: TextField(
              controller: b.legs[k].amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: tr('Amount'), isDense: true),
            ),
          ),
          IconButton(
            tooltip: tr('Remove payment'),
            onPressed: b.legs.length <= 2
                ? null
                : () => setState(() => b.legs.removeAt(k).dispose()),
            icon: const Icon(Icons.close_rounded, size: 18),
          ),
        ]),
        if (b.legs[k].method == 'upi')
          Row(children: [
            Expanded(child: _field(b.legs[k].refA, _cardRefsMandatory ? 'Transaction ID *' : 'Transaction ID')),
            const SizedBox(width: 8),
            Expanded(child: _field(b.legs[k].refB, 'Payment App')),
          ]),
        if (b.legs[k].method == 'card')
          Row(children: [
            Expanded(
                child: _field(b.legs[k].refA, _cardRefsMandatory ? 'Card No. *' : 'Card No.',
                    keyboard: TextInputType.number)),
            const SizedBox(width: 8),
            Expanded(child: _field(b.legs[k].refB, 'UTR ID')),
          ]),
        if (b.legs[k].method == 'banktransfer')
          Row(children: [
            Expanded(child: _field(b.legs[k].refA, 'Bank Name')),
            const SizedBox(width: 8),
            Expanded(child: _field(b.legs[k].refB, 'UTR ID')),
          ]),
      ],
      Row(children: [
        TextButton(
          onPressed: b.legs.length >= _legMethods.length
              ? null
              : () => setState(() => b.legs.add(SplitLeg(
                  _legMethods.map((m) => m.$1).firstWhere((m) => !b.legs.any((l) => l.method == m), orElse: () => 'cash')))),
          child: const Text('+ Add payment'),
        ),
        const Spacer(),
        Text(rest.abs() < 0.01 ? 'Balanced' : 'Remaining ${inr(rest)}',
            style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w800,
                color: rest.abs() < 0.01 ? AppColors.successDark : AppColors.warningDark)),
      ]),
      // Web SplitLegsEditor: the last row takes what is missing (or gives back what is over).
      if (rest.abs() >= 0.01)
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () => setState(() {
              final last = b.legs.last.amount;
              final value = round2((double.tryParse(last.text) ?? 0) + rest);
              last.text = numQty(value < 0 ? 0 : value);
            }),
            child: const Text('Put the rest in the last row'),
          ),
        ),
    ];
  }

  List<Widget> _methodFields(_Bill b) {
    switch (b.method) {
      case 'btc':
        return [
          _field(b.name, 'Customer Name *'),
          _field(b.phone, 'Phone Number *', keyboard: TextInputType.phone),
          _field(b.address, 'Address'),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            value: b.type == 'company',
            onChanged: (v) => setState(() => b.type = v ? 'company' : 'individual'),
            title: const Text('GST Bill (Company)'),
          ),
          // A bill already of type Company shows these fields above; once printed those are locked,
          // so they are only repeated here when still empty.
          if (b.type == 'company' && b.printed && (b.company.text.trim().isEmpty || b.gstin.text.trim().isEmpty)) ...[
            _gstinField(b),
            _field(b.company, 'Company name *'),
          ],
        ];
      case 'check':
        return [
          _field(b.chequeNo, 'Cheque No.'),
          _field(b.chequeDate, 'Cheque Date (YYYY-MM-DD)'),
          _field(b.chequeBank, 'Bank Name'),
        ];
      case 'banktransfer':
        return [_field(b.bank, 'Bank Name'), _field(b.utr, 'UTR ID')];
      case 'upi':
        return [
          _field(b.upiTxn, _cardRefsMandatory ? 'Transaction ID *' : 'Transaction ID'),
          _field(b.upiApp, 'Payment App'),
        ];
      case 'card':
        return [
          _field(b.cardNo, _cardRefsMandatory ? 'Card No. *' : 'Card No.', keyboard: TextInputType.number),
          _field(b.cardUtr, 'UTR ID'),
        ];
      case 'room':
        String idOf(Map<String, dynamic> bk) => (bk['bookingId'] ?? bk['_id'] ?? '').toString();
        return [
          const SizedBox(height: 8),
          if (_bookings.isEmpty)
            const Text('Loading checked-in guests…', style: AppText.caption)
          else
            DropdownButtonFormField<String>(
              isExpanded: true,
              hint: const Text('Hotel Room *'),
              initialValue: _bookings.any((bk) => idOf(bk) == b.bookingId) ? b.bookingId : null,
              items: [
                for (final bk in _bookings)
                  DropdownMenuItem(
                      value: idOf(bk),
                      child: Text('Room ${roomNumberOf(bk)} — ${bk['guestName'] ?? ''}',
                          overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (v) => setState(() {
                final bk = _bookings.firstWhere((e) => idOf(e) == v);
                b.bookingId = v ?? '';
                b.roomNumber = roomNumberOf(bk);
                b.guestName = (bk['guestName'] ?? '').toString();
              }),
            ),
        ];
    }
    return const [];
  }
}
