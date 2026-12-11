import 'dart:async';
import 'dart:convert';

import '../../../core/i18n/material.dart';
import '../bill_part.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/widgets/cheque_photo_field.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/billing/bill_calc.dart';
import '../../../core/billing/on_account.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/print_service.dart';
import '../../../core/print/print_ui.dart';
import '../../../core/print/receipt_builder.dart';
import '../../../core/print/receipt_template.dart';
import '../../../core/print/section_bill.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/gstin.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../menu/menu_state.dart';
import '../cart_controller.dart';
import '../../orders/data/order_models.dart';
import '../data/table_models.dart';
import '../floor_state.dart';
import '../happy_hour.dart';
import '../bill_pricing.dart';
import 'happy_hour_widgets.dart';
import 'kot_history_card.dart';
import '../../reports/data/register_receipt.dart' show discountTitle;
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Process Payment (web: ProcessPaymentDialog) — three steps with the web's names:
///   1 · Bill Review      items, Overall / Per Item discount, Discount Type, Service Charge, taxes
///   2 · Customer Details name, phone, discount reason, Company Bill (GST invoice), Print Final Bill,
///                        White Bill, NC — Non-Chargeable
///   3 · Payment          Payment Method, Split Payment, Cash Received, method details, Post to Room
///
/// A table bill settles EVERY open KOT on the table in one transaction (checkout by `tableId`);
/// a takeaway/delivery bill (no table) uses the standalone checkout.
void showPaymentSheet(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable table,
  required List<RestaurantOrder> orders,
  List<Map<String, dynamic>>? standaloneItems,
  String orderType = 'dine-in',
  bool startInSplit = false,
  VoidCallback? onDone,
  Map<String, dynamic>? initialRoom,
}) {
  // A table bill first prices Happy Hour bill-time offers (web runAfterBillPricing('open')), then,
  // with separate food and bar bills, asks which of the two to take (web bill gate).
  // Take-away / delivery carts are priced by their own screen; room service is not a table bill.
  final pc = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
  final isTable = (standaloneItems == null || standaloneItems.isEmpty) && table.id.isNotEmpty && orderType != 'room-service';
  final tableBill = isTable && pc['happyHourEnabled'] == true;
  final twoBills = isTable && orderType == 'dine-in' && !table.isBar && pc['separateBarBillEnabled'] == true;
  if (tableBill || twoBills) {
    () async {
      var billing = orders;
      var on = table;
      var part = '';
      if (tableBill) {
        final priced = await priceTableBill(context, ref, table: table, orders: orders);
        if (priced == null || !context.mounted) return;
        billing = priced;
      }
      if (twoBills) {
        final chosen = await chooseBillPart(context, ref, table: table, orders: billing);
        if (chosen == null || !context.mounted) return;
        (on, billing, part) = (chosen.table, chosen.orders, chosen.part);
      }
      _openPaymentSheet(context, ref,
          table: on,
          orders: billing,
          standaloneItems: standaloneItems,
          orderType: orderType,
          startInSplit: startInSplit,
          onDone: onDone,
          initialRoom: initialRoom,
          billPart: part);
    }();
    return;
  }
  _openPaymentSheet(context, ref,
      table: table,
      orders: orders,
      standaloneItems: standaloneItems,
      orderType: orderType,
      startInSplit: startInSplit,
      onDone: onDone,
      initialRoom: initialRoom);
}

void _openPaymentSheet(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable table,
  required List<RestaurantOrder> orders,
  List<Map<String, dynamic>>? standaloneItems,
  String orderType = 'dine-in',
  bool startInSplit = false,
  VoidCallback? onDone,
  Map<String, dynamic>? initialRoom,
  String billPart = '',
}) {
  showAppSheet(
    context: context,
    // The sheet does not move for the keyboard by itself: lift it, so its fields and footer stay visible.
    builder: (ctx) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.96,
        minChildSize: 0.6,
        maxChildSize: 0.99,
        builder: (_, scroll) => _PaymentSheet(
          scroll: scroll,
          table: table,
          orders: orders,
          standaloneItems: standaloneItems,
          orderType: orderType,
          startInSplit: startInSplit,
          onDone: onDone,
          initialRoom: initialRoom,
          billPart: billPart,
        ),
      ),
    ),
  );
}

class _Line {
  final String orderNo;
  final String name;
  final double qty;
  final double rate;
  final String hsn;
  final bool isBar;
  /// Peg / unit size ("200ML") and Rate Option label ("300 ml") — printed on the bill.
  final String selectedUom;
  final String rateLabel;
  /// Happy Hour fields of an offer line (empty = normal line) — printed as "Happy Hour (normal …)".
  final Map<String, dynamic> happyHour;
  /// Menu item id (+ Open Item category) — the Section-wise Bill groups lines by menu category.
  final String itemId;
  final bool isOpenItem;
  final String category;
  const _Line(this.orderNo, this.name, this.qty, this.rate,
      {this.hsn = '',
      this.isBar = false,
      this.selectedUom = '',
      this.rateLabel = '',
      this.happyHour = const {},
      this.itemId = '',
      this.isOpenItem = false,
      this.category = ''});
  double get amount => qty * rate;
}

/// Room number of a checked-in booking, whichever shape the API returned.
String roomNumberOf(Map<String, dynamic> booking) =>
    ((booking['room'] is Map ? booking['room']['roomNumber'] : booking['roomNumber']) ?? '').toString();

class _PaymentSheet extends ConsumerStatefulWidget {
  final ScrollController scroll;
  final RestaurantTable table;
  final List<RestaurantOrder> orders;
  /// Room Service bill (web initialPostToRoom): the order's own checked-in booking — Post to Room
  /// is pre-selected with it. Null for every other bill.
  final Map<String, dynamic>? initialRoom;
  final List<Map<String, dynamic>>? standaloneItems;
  final String orderType;
  final bool startInSplit;
  final VoidCallback? onDone;
  /// 'food' or 'bar' when this is one of a table's two bills, else empty.
  final String billPart;
  const _PaymentSheet({
    required this.scroll,
    required this.table,
    required this.orders,
    required this.standaloneItems,
    required this.orderType,
    required this.startInSplit,
    required this.onDone,
    this.initialRoom,
    this.billPart = '',
  });

  @override
  ConsumerState<_PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends ConsumerState<_PaymentSheet> {
  int _step = 0;
  bool _busy = false;
  bool _done = false;
  String _doneMessage = '';
  Map<String, dynamic>? _paidReceipt;

  // bill number
  String _billNo = '';
  String? _finalTxId;
  bool _finalPrinted = false;
  /// Original/Duplicate mark (Tenant.billCopyMarkEnabled): this bill's paper copy already went out
  /// once (table "bill printed", or the order's billCopyPrinted). The next print is DUPLICATE.
  late bool _copyPrinted =
      widget.table.billPrinted || widget.orders.any((o) => o.billCopyPrinted);
  /// The settled bill's id — the paid receipt marks it printed after it is printed.
  String? _paidTxId;

  // discount
  String _discTab = 'overall'; // overall | item
  String _overallType = 'percent'; // percent | flat
  final _overallValue = TextEditingController();
  ({String type, double value, bool locked})? _applied;
  String _discCategory = 'general'; // general | staff | promotional
  final Map<int, double> _itemDisc = {};
  // One persistent controller per line: a controller rebuilt on every keystroke drops the cursor and
  // swallows a typed "." (so "2.5" could never be entered).
  final Map<int, TextEditingController> _itemCtl = {};
  final _scPct = TextEditingController();

  // customer
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _address = TextEditingController();
  final _state = TextEditingController();
  final _stateCode = TextEditingController();
  final _pincode = TextEditingController();
  final _company = TextEditingController();
  final _gstin = TextEditingController();
  final _discReason = TextEditingController();
  bool _isCompany = false;
  bool _gstBusy = false;

  // payment
  String _method = '';
  bool _split = false;
  final _cashReceived = TextEditingController();
  final _bankName = TextEditingController();
  final _utr = TextEditingController();
  final _upiTxn = TextEditingController();
  String _upiApp = '';
  final _cardNo = TextEditingController();
  final _cardUtr = TextEditingController();
  String _chequeImg = '';
  final _chequeNo = TextEditingController();
  final _chequeDate = TextEditingController();
  final _chequeBank = TextEditingController();

  // Birthday / anniversary offer (Tenant.birthdayOfferEnabled, 2026-11-27): the applied offer and
  // what the phone lookup found. One discount only — it replaces any other.
  ({String customerId, String occasion, String label})? _special;
  Map<String, dynamic>? _specialFound;
  String _specialPhone = '';
  Timer? _specialDeb;
  Timer? _draftDeb;

  // 2026-11 additions — On Account wallet, sale type picker, event billing.
  final _onAccountTendered = TextEditingController();
  final _emailController = TextEditingController();
  Map<String, dynamic>? _accountBalance;
  bool _accountBusy = false;
  Timer? _balanceDeb;
  List<Map<String, dynamic>> _saleTypes = [];
  String? _saleType;
  bool _isEvent = false;
  // Send-on-print (web BillReceiptDialog 2026-11-16): opt-in, default OFF, consumed per bill.
  // "Print" = the Final Bill preview (provisional checkout); "Pay" = the settled receipt.
  bool _waOnPrint = false;
  bool _emailOnPrint = false;
  bool _waOnPay = false;
  bool _emailOnPay = false;
  /// Web ProcessPaymentDialog "Payment Date" (2026-10-22) — defaults to the server business date.
  final _payDate = TextEditingController();
  /// Company Master (web ProcessPaymentDialog fetchCompanies → GET /hotel/companies) for the
  /// Company Name picker; empty when the tenant has none / no access.
  List<Map<String, dynamic>> _companies = [];
  // Pine Labs card terminal (web ProcessPaymentDialog, printConfig.pinelabsEnabled).
  List<Map<String, dynamic>> _terminals = [];
  String _terminalId = '';
  Map<String, dynamic>? _terminalTxn; // {transactionNumber, status, approvalCode, ...}
  String _terminalError = '';
  Timer? _terminalPoll;
  bool get _pinelabsEnabled => _pc['pinelabsEnabled'] == true;
  bool get _terminalPending => _terminalTxn != null && _terminalTxn!['status'] == 'PENDING';
  bool get _enforceCompanyMaster => _pc['enforceCompanyMaster'] == true && _companies.isNotEmpty;
  /// Each split leg can carry its own UPI / card / bank reference (web parity,
  /// 2026-11-24). `refA`/`refB` map to Transaction ID + App (UPI), Card No + UTR
  /// (card), or Bank Name + UTR (bank transfer).
  final List<({
    String method,
    TextEditingController amount,
    TextEditingController refA,
    TextEditingController refB
  })> _legs = [];

  ({String method, TextEditingController amount, TextEditingController refA,
      TextEditingController refB}) _newLeg(String method) => (
        method: method,
        amount: TextEditingController(),
        refA: TextEditingController(),
        refB: TextEditingController(),
      );

  // post to room
  List<Map<String, dynamic>> _bookings = [];
  bool _bookingsLoading = false;
  Map<String, dynamic>? _room;
  final _roomSearch = TextEditingController();

  bool get _standalone =>
      widget.standaloneItems != null && widget.standaloneItems!.isNotEmpty;

  ({Map<String, dynamic> booking, bool chargeToRoom})? get _roomTag =>
      _tableBill && widget.initialRoom == null ? ref.read(roomTagProvider(widget.table.id)) : null;

  BillConfig get _baseCfg =>
      BillConfig.fromPrintConfig(ref.read(currentUserProvider)?.printConfig ?? const {});
  Map<String, dynamic> get _pc => ref.read(currentUserProvider)?.printConfig ?? const {};

  /// Web: omitted for whole-bill Post to Room / BTC / HO Advance (nothing is collected now).
  bool get _showPayDate =>
      _split || !(['btc', 'hoadvance', 'post-to-room'].contains(_method));

  bool get _waBillEnabled => _pc['whatsappBillEnabled'] == true;
  /// Table bills only — web offers send-on-print for the dine-in Bill Preview / Final Receipt;
  /// standalone (take-away / delivery) checkout never sends a bill on web or the server.
  bool get _tableBill => !_standalone && _t.id.isNotEmpty;
  static bool _validEmail(String e) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(e.trim());

  bool get _ncEnabled => _pc['ncEnabled'] == true && !_standalone && !_isWaiter;
  bool get _whiteEnabled => _pc['whiteBillEnabled'] == true && !_standalone && !_isWaiter;
  bool get _staffEnabled =>
      _pc['staffDiscountEnabled'] == true && toDouble(_pc['staffDiscountPercent']) > 0;
  /// 2026-11-14 tenant switch: card number / UPI transaction ID become required
  /// in every checkout, resettlement and split leg (mirrors the web dialog).
  bool get _cardRefsMandatory => _pc['cardUpiDetailsMandatory'] == true;
  bool get _onAccountEnabled => _pc['onAccountEnabled'] == true;
  bool get _eventEnabled => _pc['eventEnabled'] == true;
  bool get _hasHotel => (ref.read(currentUserProvider)?.modules ?? const []).contains('hotel');
  bool get _isWaiter {
    final u = ref.read(currentUserProvider);
    return u != null && normalizeRole(u.role) == 'waiter';
  }

  String get _role => normalizeRole(ref.read(currentUserProvider)?.role ?? '');

  /// Web `billLocked`: a table whose Final Bill is printed is locked for everyone except a Super
  /// Admin — reprint and payment only (no items / discount changes, no White Bill / NC).
  bool get _billLocked => _tableBill && _finalPrinted && _role != 'super admin';

  /// Web `canEditLockedGuestDiscount`: a Manager may still correct guest / company / reason.
  bool get _managerCorrection => _role.contains('manager');

  bool _canGoTo(int step) =>
      step == _step || (step < _step && (!_billLocked || (_managerCorrection && step == 1)));

  @override
  void initState() {
    super.initState();
    _payDate.text = dayStr(DateTime.now());
    if (widget.initialRoom != null) {
      _bookings = [widget.initialRoom!];
      _room = widget.initialRoom;
      _method = 'post-to-room';
    }
    // Web initialIsEvent = currentOrder.isEvent (floor Event pill / earlier Event tag).
    _isEvent = widget.orders.any((o) => o.isEvent);
    if (_pinelabsEnabled) {
      ref.read(restaurantRepoProvider).pinelabsConfig().then((cfg) {
        final t = [
          for (final e in (cfg['terminals'] as List? ?? const []))
            if (e is Map) Map<String, dynamic>.from(e)
        ];
        if (mounted) {
          setState(() {
            _terminals = t;
            _terminalId = t.isEmpty ? '' : (t.first['terminalId'] ?? '').toString();
          });
        }
      }).catchError((Object _) {});
    }
    ref.read(restaurantRepoProvider).companyMaster().then((c) {
      if (mounted) setState(() => _companies = c);
    }).catchError((Object _) {});
    ref.read(restaurantRepoProvider).businessDate().then((b) {
      final d = (b['date'] ?? '').toString();
      if (mounted && d.length >= 10) setState(() => _payDate.text = d.substring(0, 10));
    }).catchError((Object _) {});
    final cfg = _baseCfg;
    _scPct.text = cfg.serviceChargeEnabled && cfg.serviceChargePercent > 0
        ? numQty(cfg.serviceChargePercent)
        : '';
    // Resume what "Print Final Bill" saved on the table (web: billDraft / reservedBillNo).
    final d = widget.table.billDraft;
    _billNo = widget.table.reservedBillNo ?? '';
    if (d != null) {
      if ((d['billNo'] ?? '').toString().isNotEmpty) _billNo = d['billNo'].toString();
      _name.text = (d['customerName'] ?? '').toString();
      _phone.text = (d['customerPhone'] ?? '').toString();
      _address.text = (d['customerAddress'] ?? '').toString();
      _isCompany = d['isCompany'] == true;
      _company.text = (d['companyName'] ?? '').toString();
      _gstin.text = (d['gstin'] ?? '').toString();
      final v = toDouble(d['discountValue']);
      if (v > 0) {
        _applied = (
          type: (d['discountType'] ?? 'flat').toString() == 'percent' ? 'percent' : 'flat',
          value: v,
          locked: false
        );
        _restoreSpecial(d['specialOffer']);
      }
    }
    if (d == null) {
      // Nothing saved by Print Final Bill yet → use what the order panel collected.
      final g = ref.read(guestDetailsProvider(widget.table.id));
      if (g != null) {
        _name.text = g.name;
        _phone.text = g.phone;
        _address.text = g.address;
        _isCompany = g.isCompany;
        _company.text = g.company;
        _gstin.text = g.gstin;
      }
      final ad = ref.read(appliedDiscountProvider(widget.table.id));
      if (ad != null && ad.value > 0) _applied = (type: ad.type, value: ad.value, locked: false);
    }
    _finalPrinted = widget.table.billPrinted;
    // Tags set on the KOT screen (web initialPostToRoom / staffDiscountApplied).
    final roomTag = _roomTag;
    if (roomTag != null) {
      _bookings = [roomTag.booking];
      _room = roomTag.booking;
      if (roomTag.chargeToRoom) _method = 'post-to-room';
      final guest = (roomTag.booking['guestName'] ?? '').toString();
      if (guest.isNotEmpty) _name.text = guest;
      final phone = (roomTag.booking['phone'] ?? '').toString();
      if (phone.isNotEmpty) _phone.text = phone;
    }
    // Make Bill discount kept on the table (web savedDiscountDraft, 2026-11-29) — it wins over the
    // printed snapshot, but only while one of its orders is still on this bill (a new guest at the
    // same table starts clean). A removed discount was saved as 0, so it stays removed.
    final dd = widget.table.discountDraft;
    final billIds = {for (final o in widget.orders) o.id};
    if (_tableBill && dd != null && (dd['orderIds'] as List? ?? const []).any((x) => billIds.contains(x.toString()))) {
      final v = toDouble(dd['value']);
      _applied = v > 0 ? (type: dd['type'] == 'percent' ? 'percent' : 'flat', value: v, locked: false) : null;
      _special = null;
      final cat = (dd['category'] ?? 'general').toString();
      _discCategory = const ['general', 'staff', 'promotional'].contains(cat) ? cat : 'general';
      _discReason.text = (dd['reason'] ?? '').toString();
      if (v > 0) _restoreSpecial(dd['specialOffer']);
      _restoreItemDiscounts(dd['itemDiscounts']);
    }
    if (_tableBill && _staffEnabled && ref.read(staffDiscountTagProvider(widget.table.id))) {
      _discCategory = 'staff';
      _applied = (type: 'percent', value: toDouble(_pc['staffDiscountPercent']), locked: true);
    }
    if (widget.startInSplit) _initSplitStep();
    // Web initialStep: a table whose Final Bill is already printed resumes on Payment.
    if (_tableBill && widget.table.billPrinted && !widget.startInSplit) _step = 2;
    // Unified sale-type picker replaces the old Event switch (web 2026-11-23).
    Future.microtask(_loadSaleTypes);
  }

  Future<void> _loadSaleTypes() async {
    try {
      final rows = await ref.read(restaurantRepoProvider).saleTypeMasters();
      if (!mounted) return;
      setState(() => _saleTypes = rows.where((r) => r['active'] != false).toList());
    } catch (_) {
      // Optional feature — an older server has no sale-types endpoint; hide the picker.
    }
  }

  void _scheduleBalanceLookup() {
    if (_method != 'onaccount') return;
    _balanceDeb?.cancel();
    _balanceDeb = Timer(const Duration(milliseconds: 500), _lookupBalance);
  }

  OnAccountPreview get _onAccountPreview => onAccountPreview(
      balance: toDouble(_accountBalance?['balance']),
      tendered: double.tryParse(_onAccountTendered.text) ?? 0,
      total: _payable);

  Future<void> _lookupBalance() async {
    final phone = _phone.text.trim();
    final company = _isCompany ? _company.text.trim() : '';
    if (phone.isEmpty && company.isEmpty) {
      if (mounted) setState(() => _accountBalance = null);
      return;
    }
    setState(() => _accountBusy = true);
    try {
      final r = await ref.read(restaurantRepoProvider).customerAccountBalance(
          phone: phone, companyName: company);
      if (!mounted) return;
      setState(() {
        _accountBalance = r;
      });
    } catch (_) {
      if (mounted) setState(() => _accountBalance = null);
    } finally {
      if (mounted) setState(() => _accountBusy = false);
    }
  }

  void _initSplitStep() {
    _step = 2;
    _split = true;
    _ensureLegs();
  }

  List<String> get _itemKeys => itemDiscountKeys([
        for (final l in _lines)
          (orderNo: l.orderNo, itemId: l.itemId, name: l.name, rateLabel: l.rateLabel, uom: l.selectedUom, price: l.rate)
      ]);

  /// Item discounts saved with this bill, here or on the website (web restoredItemDiscounts).
  void _restoreItemDiscounts(dynamic saved) {
    if (saved is! List || saved.isEmpty) return;
    final values = {for (final e in saved) if (e is Map) '${e['key']}': toDouble(e['value'])};
    final keys = _itemKeys;
    for (var i = 0; i < keys.length; i++) {
      final v = values[keys[i]] ?? 0;
      if (v > 0) _itemDisc[i] = v.clamp(0, 100).toDouble();
    }
  }

  List<Map<String, dynamic>> get _savedItemDiscounts {
    if (_itemDisc.isEmpty) return const [];
    final keys = _itemKeys;
    return [
      for (final e in _itemDisc.entries)
        if (e.value > 0 && e.key < keys.length) {'key': keys[e.key], 'value': e.value}
    ];
  }

  void _restoreSpecial(dynamic sp) {
    if (sp is! Map || (sp['customerId'] ?? '').toString().isEmpty) return;
    _special = (
      customerId: sp['customerId'].toString(),
      occasion: (sp['occasion'] ?? '').toString(),
      label: (sp['label'] ?? '').toString(),
    );
    _discCategory = 'promotional';
  }

  /// Web onDiscountChange → saveTableDiscountDraft: the Make Bill discount stays when staff go back
  /// without printing or paying. Table bills only (take-away keeps it in memory); the locked Staff
  /// Discount is not saved (its own toggle drives it). The short delay groups typing.
  void _saveDiscountDraft() {
    _syncOrderDiscount();
    if (!_tableBill || _applied?.locked == true) return;
    _draftDeb?.cancel();
    final repo = ref.read(restaurantRepoProvider);
    final a = _applied;
    final draft = {
      'type': a?.type ?? 'flat',
      'value': a?.value ?? 0,
      'itemDiscounts': _savedItemDiscounts,
      'category': _discCategory,
      'reason': _discReason.text,
      if (_special != null)
        'specialOffer': {'customerId': _special!.customerId, 'occasion': _special!.occasion, 'label': _special!.label},
      'orderIds': [for (final o in widget.orders) o.id],
      'savedAt': DateTime.now().millisecondsSinceEpoch,
    };
    final tableId = widget.table.id;
    _draftDeb = Timer(const Duration(milliseconds: 400), () {
      Future.sync(() => repo.saveTableDiscountDraft(tableId, draft)).catchError((Object _) {
        if (mounted) {
          showAppSnack(context, 'The discount could not be saved. It may be lost if the app is closed.', error: true);
        }
      });
    });
  }

  /// Web SpecialOfferBanner: once a 10-digit phone is typed, look it up (after typing stops).
  void _scheduleSpecialLookup() {
    if (_pc['birthdayOfferEnabled'] != true) return;
    final digits = _phone.text.replaceAll(RegExp(r'\D'), '');
    final ten = digits.length >= 10 ? digits.substring(digits.length - 10) : '';
    _specialDeb?.cancel();
    if (ten != _specialPhone) setState(() => _specialFound = null);
    _specialPhone = ten;
    if (ten.isEmpty) return;
    final repo = ref.read(restaurantRepoProvider);
    _specialDeb = Timer(const Duration(milliseconds: 400), () async {
      try {
        final r = await repo.lookupSpecialOffer(ten);
        if (mounted && _specialPhone == ten) setState(() => _specialFound = r == null ? null : {...r, 'phone': ten});
      } catch (_) {/* only the suggestion depends on this; billing goes on */}
    });
  }

  /// Web handleApplySpecialOffer: one discount only — it replaces any other (item discounts too).
  void _applySpecial(Map offer) {
    final f = _specialFound!;
    setState(() {
      _itemDisc.clear();
      for (final c in _itemCtl.values) {
        c.clear();
      }
      _applied = (type: offer['type'] == 'flat' ? 'flat' : 'percent', value: toDouble(offer['value']), locked: false);
      _special = (
        customerId: (f['customerId'] ?? '').toString(),
        occasion: (offer['occasion'] ?? '').toString(),
        label: (offer['label'] ?? '').toString(),
      );
      _discCategory = 'promotional';
      _discReason.text = (offer['label'] ?? '').toString();
      if (_name.text.trim().isEmpty) _name.text = (f['name'] ?? '').toString();
    });
    _saveDiscountDraft();
  }

  /// Web handleRemoveSpecialOffer.
  void _removeSpecial({bool save = true}) {
    setState(() {
      _applied = null;
      _special = null;
      _discCategory = 'general';
      _discReason.clear();
    });
    if (save) _saveDiscountDraft();
  }

  /// Web SpecialOfferBanner: the offer for a listed phone with Apply / Remove, or why there is none.
  Widget _specialBanner() {
    final f = _specialFound;
    if (f == null || f['phone'] != _specialPhone) return const SizedBox.shrink();
    final offers = [for (final o in (f['offers'] as List? ?? const [])) if (o is Map) o];
    const pink = Color(0xFFBE185D);
    String dm(Map? d) {
      const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      final mo = toInt(d?['month']);
      return '${toInt(d?['day'])} ${mo >= 1 && mo <= 12 ? m[mo] : ''}';
    }

    if (offers.isEmpty) {
      return Container(
        margin: const EdgeInsets.only(top: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: const Color(0xFFF8FAFC),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFFCBD5E1))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${f['name']} is a special customer', style: const TextStyle(fontWeight: FontWeight.w800)),
          for (final e in (f['occasions'] as List? ?? const []))
            if (e is Map)
              Text(
                  () {
                    final name = e['occasion'] == 'anniversary' ? 'Anniversary' : 'Birthday';
                    if (e['state'] == 'used') {
                      return '$name offer already used this year${(e['usedBillNo'] ?? '').toString().isNotEmpty ? ' (bill ${e['usedBillNo']})' : ''}';
                    }
                    if (e['state'] == 'no-offer') return 'No ${name.toLowerCase()} offer is set in Offer Settings';
                    return '$name is on ${dm(e['date'] as Map?)}, so the offer cannot be used today';
                  }(),
                  style: AppText.caption),
        ]),
      );
    }
    return Column(children: [
      for (final o in offers)
        Container(
          margin: const EdgeInsets.only(top: 10),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
              color: const Color(0xFFFDF2F8),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFF9A8D4), width: 1.5)),
          child: Row(children: [
            const Icon(Icons.cake_rounded, color: pink),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                    '${o['label']}: ${o['type'] == 'flat' ? inr(toDouble(o['value'])) : '${numQty(toDouble(o['value']))}%'} off',
                    style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF831843))),
                Text(
                    '${f['name']}${toInt(o['daysAway']) == 0 ? ' · today' : toInt(o['daysAway']) > 0 ? ' · in ${toInt(o['daysAway'])} days' : ' · ${-toInt(o['daysAway'])} days ago'}',
                    style: AppText.caption),
              ]),
            ),
            if (!_billLocked)
              () {
                final applied = _special != null &&
                    _special!.customerId == (f['customerId'] ?? '').toString() &&
                    _special!.occasion == o['occasion'];
                return applied
                    ? OutlinedButton(
                        style: OutlinedButton.styleFrom(foregroundColor: pink, side: const BorderSide(color: pink)),
                        onPressed: () => _removeSpecial(),
                        child: const Text('Remove'))
                    : FilledButton(
                        style: FilledButton.styleFrom(backgroundColor: pink, minimumSize: const Size(72, 38)),
                        onPressed: () => _applySpecial(o),
                        child: const Text('Apply'));
              }(),
          ]),
        ),
    ]);
  }

  /// The offer is sent with the bill only while it is the bill's one discount (web specialOffer).
  bool get _specialActive => _special != null && _overallAmt > 0 && !_itemDisc.values.any((v) => v > 0);

  @override
  void dispose() {
    _balanceDeb?.cancel();
    _specialDeb?.cancel();
    _terminalPoll?.cancel();
    for (final c in [
      _overallValue, _scPct, _name, _phone, _address, _state, _stateCode, _pincode, _company,
      _gstin, _discReason, _cashReceived, _bankName, _utr, _upiTxn, _cardNo, _cardUtr,
      _chequeNo, _chequeDate, _chequeBank, _roomSearch, _onAccountTendered,
      _emailController,
    ]) {
      c.dispose();
    }
    for (final l in _legs) {
      l.amount.dispose();
      l.refA.dispose();
      l.refB.dispose();
    }
    for (final c in _itemCtl.values) {
      c.dispose();
    }
    super.dispose();
  }

  // ── bill data ────────────────────────────────────────────────────────────────────────────────

  List<_Line> get _lines {
    final hsnById = {for (final m in ref.read(menuProvider).items) m.id: m.hsn};
    if (_standalone) {
      return [
        for (final e in widget.standaloneItems!)
          _Line('', '${e['name']}', toDouble(e['quantity']), toDouble(e['unitPrice']),
              hsn: hsnById[(e['itemId'] ?? '').toString()] ?? '',
              isBar: isBarCategory((e['category'] ?? '').toString()),
              selectedUom: (e['selectedUom'] ?? '').toString(),
              rateLabel: (e['rateLabel'] ?? '').toString(),
              happyHour: happyHourFieldsOf(e),
              itemId: (e['itemId'] ?? e['menuItem'] ?? '').toString(),
              isOpenItem: e['isOpenItem'] == true,
              category: (e['category'] ?? '').toString()),
      ];
    }
    final catById = ref.read(menuCategoryByIdProvider);
    // Web: only a real table's bill follows today's menu price (Room Service keeps the saved one).
    final prices = _tableBill ? ref.read(menuPriceByIdProvider) : const <String, double>{};
    return [
      for (final o in widget.orders)
        for (final it in o.items)
          if (!it.cancelled)
            _Line(o.orderNo, it.name, it.quantity, tableLinePrice(it, prices),
                hsn: hsnById[it.itemId] ?? '',
                isBar: isBarCategory(lineCategory(it.category, it.itemId, catById)),
                selectedUom: it.selectedUom,
                rateLabel: it.rateLabel,
                happyHour: it.happyHour,
                itemId: it.itemId,
                isOpenItem: it.isOpenItem,
                category: it.category),
    ];
  }

  double _lineAdjusted(int i) => itemDiscountedAmount(_lines[i].amount, _itemDisc[i] ?? 0);

  /// The bill's lines by the KOT they came from (web kotGroups).
  List<KotHistoryGroup> get _kotHistory {
    final lines = _lines;
    final at = {for (final o in widget.orders) o.orderNo: o.startedAt ?? o.createdAt};
    final groups = <String, List<({String name, double qty, double amount})>>{};
    for (var i = 0; i < lines.length; i++) {
      final kot = lines[i].orderNo.isEmpty ? 'KOT' : lines[i].orderNo;
      (groups[kot] ??= []).add((name: lines[i].name, qty: lines[i].qty, amount: _lineAdjusted(i)));
    }
    return [for (final e in groups.entries) (kotNo: e.key, at: at[e.key] ?? '', items: e.value)];
  }

  double get _subtotalAdj {
    var s = 0.0;
    for (var i = 0; i < _lines.length; i++) {
      s += _lineAdjusted(i);
    }
    return s;
  }

  double get _overallAmt {
    final a = _applied;
    return a == null ? 0 : overallDiscountAmount(_subtotalAdj, a.type, a.value);
  }

  BillConfig get _cfg {
    final b = _baseCfg;
    final pct = double.tryParse(_scPct.text) ?? 0;
    return b.withServiceCharge(
        enabled: b.serviceChargeEnabled, percent: b.serviceChargeEnabled ? pct.clamp(0, 100).toDouble() : 0);
  }

  BillTotals get _baseCalc {
    final groups = ref.read(menuStockTaxByIdProvider);
    final lines = _lines;
    return computeBill([
      for (var i = 0; i < lines.length; i++)
        BillLine(_lineAdjusted(i), isBar: lines[i].isBar, group: groups[lines[i].itemId]?.rateAt())
    ], discount: _overallAmt, cfg: _cfg);
  }

  /// A registered company's tax needs the menu (item category and Stock Group rate).
  bool get _menuMissing {
    if (!_baseCfg.gstRegistered && !_baseCfg.vatRegistered) return false;
    final menu = ref.read(menuProvider);
    return menu.items.isEmpty && (menu.loading || menu.error != null);
  }

  /// The bill as the guest pays it. With Section-wise Bill on and two or more sections, each section
  /// (and the service charge) is rounded on its own and added (web sectionRounding) — the Net Payable,
  /// round off, split / cash checks and the print all follow this one figure.
  BillTotals get _calc {
    final c = _baseCalc;
    final s = _sectionTotals;
    if (s == null) return c;
    return c.payableAt(s.payable);
  }

  // ── Section-wise Bill (Tenant.sectionBillEnabled) ─────────────────────────────────────────────
  // The server works the sections out (POST /bill-sections/compute); until it answers, payment waits.
  // A per-item discount, room service or a failed request keeps the one round off, and
  // `sectionRoundOff` tells checkout which one was shown (web ProcessPaymentDialog).
  String _secAsked = '';
  String _secFor = '';
  List<Map<String, dynamic>>? _sections;

  bool get _sectionOn =>
      _pc['sectionBillEnabled'] == true &&
      widget.orderType != 'room-service' &&
      !_itemDisc.values.any((v) => v > 0) &&
      _lines.isNotEmpty;

  List<Map<String, dynamic>> get _sectionLines => [
        for (var i = 0; i < _lines.length; i++)
          {
            'itemId': _lines[i].itemId,
            'isOpenItem': _lines[i].isOpenItem,
            'category': _lines[i].category,
            'quantity': _lines[i].qty,
            'unitPrice': _lines[i].qty > 0 ? _lineAdjusted(i) / _lines[i].qty : 0,
          }
      ];

  String get _sectionKey => _sectionOn ? jsonEncode([_sectionLines, _overallAmt]) : '';

  void _ensureSections() {
    final k = _sectionKey;
    if (k.isEmpty || k == _secAsked) return;
    _secAsked = k;
    final repo = ref.read(restaurantRepoProvider);
    Future.sync(() => repo.computeSectionBill({'items': _sectionLines, 'discountAmount': _overallAmt})).then((d) {
      if (!mounted || _secAsked != k) return;
      setState(() {
        _sections = [for (final s in (d['sections'] as List? ?? const [])) if (s is Map) Map<String, dynamic>.from(s)];
        _secFor = k;
      });
    }).catchError((Object _) {
      if (!mounted || _secAsked != k) return;
      setState(() {
        _sections = null;
        _secFor = k;
      });
    });
  }

  bool get _sectionPending => _sectionKey.isNotEmpty && _secFor != _sectionKey;

  /// Web: until the sections are worked out, payment and print wait. So does a bill whose tax cannot
  /// be worked out yet.
  String? get _sectionWait => _menuMissing
      ? 'The menu is not loaded yet, so the tax is not known. Check the internet and try again.'
      : _sectionPending
          ? 'Working out the bill sections — try again in a moment.'
          : null;

  ({List<double> rounded, double roundedCharge, double payable})? get _sectionTotals {
    final k = _sectionKey;
    if (k.isEmpty || _secFor != k) return null;
    return sectionRounding(_sections, _baseCalc.serviceCharge);
  }

  /// The section layout for a printed bill (web attachSectionBill), or null for the normal one.
  Map<String, dynamic>? _sectionBillFor(Map<String, dynamic> config, String type) {
    final k = _sectionKey;
    if (k.isEmpty || _secFor != k || _sections == null || _sections!.isEmpty) return null;
    if (sectionComputeRequest(config, _pc) == null) return null;
    return buildSectionBill(config, _sections!,
        unsaved: type == 'bill' || type == 'estimate', sectionRoundOff: _sectionTotals != null);
  }

  bool get _hasAnyDiscount => _overallAmt > 0 || _itemDisc.values.any((v) => v > 0);
  String get _tableLabel {
    final names = [widget.table.name, ...widget.table.mergedTableNames].where((n) => n.isNotEmpty);
    return names.isEmpty ? (_standalone ? orderTypeLabel(widget.orderType) : 'Table') : names.join('+');
  }

  String get _orderNos => widget.orders.map((o) => o.orderNo).where((n) => n.isNotEmpty).join(', ');
  bool get _isBarBill => widget.billPart.isNotEmpty
      ? widget.billPart == 'bar' // a part bill takes its series from what it covers
      : widget.table.isBar || widget.orderType == 'bar' || (widget.orderType == 'room-service' && _rsBarBill);

  /// Room service has no table to decide the bill sequence, so web offers a Dine / Bar choice when
  /// the tenant keeps a separate bar sequence; it starts from the mode saved on the order.
  late bool _rsBarBill = widget.orders.any((o) => o.roomServiceBillMode == 'bar');
  bool get _showBillSequence =>
      widget.orderType == 'room-service' && _billNo.isEmpty && _pc['separateBarBillSequence'] == true;
  RestaurantTable get _t => widget.table;

  // ── receipts ─────────────────────────────────────────────────────────────────────────────────

  List<ReceiptItem> get _receiptItems => [
        for (var i = 0; i < _lines.length; i++)
          ReceiptItem(
            name: _lines[i].name,
            quantity: _lines[i].qty,
            price: _lines[i].rate,
            total: _lineAdjusted(i),
            itemDiscAmt: (_itemDisc[i] ?? 0) > 0 ? double.parse((_lines[i].amount - _lineAdjusted(i)).toStringAsFixed(2)) : 0,
            itemDiscPct: _itemDisc[i] ?? 0,
            hsn: _lines[i].hsn,
            selectedUom: _lines[i].selectedUom,
            rateLabel: _lines[i].rateLabel,
            happyHour: _lines[i].happyHour,
            itemId: _lines[i].itemId,
            isOpenItem: _lines[i].isOpenItem,
            category: _lines[i].category,
            note: (_itemDisc[i] ?? 0) > 0
                ? 'Disc applied: -Rs.${((_lines[i].amount - _lineAdjusted(i))).toStringAsFixed(2)}'
                : '',
          ),
      ];

  Map<String, dynamic> _receiptBase(
      {String type = 'bill', bool white = false, bool nc = false, bool paid = false, String method = ''}) {
    final c = _calc;
    final user = ref.read(currentUserProvider);
    return billReceipt(
      tableName: _tableLabel,
      tableCode: _t.code,
      // A table bill covers every KOT, so it carries every order number (web activeBillingOrderNo).
      orderNo: _orderNos,
      orderType: widget.orderType,
      items: _receiptItems,
      // Subtotal − Discount must equal the taxable amount on paper.
      subtotal: c.subtotal,
      grandTotal: c.grandExact,
      grandTotalRounded: c.grandRounded,
      roundOff: c.roundOff,
      receiptLabel: _billNo,
      receiptType: type,
      isPaid: paid,
      taxAmount: c.tax,
      taxLabel: c.taxLabel,
      vatAmount: c.vat,
      cgstAmount: c.cgst,
      sgstAmount: c.sgst,
      discountAmount: _overallAmt,
      discountLabel: _discountLabel,
      serviceChargeAmt: c.serviceCharge,
      scPct: double.tryParse(_scPct.text) ?? 0,
      paymentMethod: method,
      // The paid receipt must show HOW the bill was settled (web: paymentMethod + split legs + the
      // bank / UPI / card references) — they were never passed, so the receipt had no payment mode.
      splitPayments: paid && method == 'split' ? _filledLegs : const [],
      bankTransferDetails: paid && method == 'banktransfer'
          ? {'bankName': _bankName.text.trim(), 'utrId': _utr.text.trim()}
          : null,
      upiDetails: paid && method == 'upi'
          ? {'transactionId': _upiTxn.text.trim(), 'app': _upiApp}
          : null,
      cardDetails: paid && method == 'card'
          ? {'cardNo': _cardNo.text.trim(), 'utrId': _cardUtr.text.trim()}
          : null,
      customerName: _name.text.trim(),
      customerPhone: _phone.text.trim(),
      companyBillDetails: _isCompany
          ? {
              'enabled': true,
              'companyName': _company.text.trim(),
              'gstin': _gstin.text.trim().toUpperCase(),
              'billingAddress': _address.text.trim(),
              'billingState': _state.text.trim(),
              'billingStateCode': _stateCode.text.trim(),
              'billingPincode': _pincode.text.trim(),
            }
          : null,
      waiterName: widget.orders.map((o) => o.waiterName).firstWhere((n) => n.isNotEmpty, orElse: () => ''),
      pax: _t.guestsCurrent,
      enteredByName: user?.name ?? '',
      gstRegistered: _baseCfg.gstRegistered,
      whiteBill: white,
      whiteBillShowRate: white && !nc,
      mergedTableNames: _t.mergedTableNames,
      roomNumber: widget.orders.isNotEmpty ? widget.orders.first.hotelRoomNumber : '',
      // Web BillReceiptDialog: the mark is only on a priced bill (never KOT / White / NC / estimate).
      billCopyLabel: white || nc || type == 'estimate' ? '' : _copyLabel,
      // Screen / file title only — the paper itself is the White Bill layout, as on the web.
    )..addAll({
        if (nc) 'ncBill': true,
        // A bar-only bill: the plain bar bill rule applies to it.
        if (widget.billPart == 'bar' || (_lines.isNotEmpty && _lines.every((l) => l.isBar))) 'billPart': 'bar',
      });
  }

  /// [_receiptBase] with the Section-wise Bill layout attached when it applies.
  Map<String, dynamic> _receipt(
      {String type = 'bill', bool white = false, bool nc = false, bool paid = false, String method = ''}) {
    final cfg = _receiptBase(type: type, white: white, nc: nc, paid: paid, method: method);
    final section = white || nc ? null : _sectionBillFor(cfg, type);
    return section == null ? cfg : {...cfg, 'sectionBill': section, 'sectionRoundOff': _sectionTotals != null};
  }

  String get _copyLabel =>
      _pc['billCopyMarkEnabled'] != true ? '' : (_copyPrinted ? 'DUPLICATE' : 'ORIGINAL');

  /// A bill really printed: the next print is DUPLICATE. Saved on the orders (before checkout) or on
  /// the settled bill (paid receipt), best effort — printing never waits for it.
  void _billCopyWasPrinted() {
    if (_pc['billCopyMarkEnabled'] != true || _copyPrinted && _paidTxId == null) {
      if (mounted) setState(() => _copyPrinted = true);
      return;
    }
    final repo = ref.read(restaurantRepoProvider);
    final txId = _paidTxId;
    if (txId != null && txId.isNotEmpty) {
      repo.markTransactionBillCopyPrinted(txId).catchError((Object _) {});
    } else {
      final ids = [for (final o in widget.orders) if (o.id.isNotEmpty) o.id];
      if (ids.isNotEmpty) repo.markOrdersBillCopyPrinted(ids).catchError((Object _) {});
    }
    if (mounted) setState(() => _copyPrinted = true);
  }

  // ── bill number ──────────────────────────────────────────────────────────────────────────────

  Future<String> _ensureBillNo() async {
    if (_billNo.isNotEmpty) return _billNo;
    final repo = ref.read(restaurantRepoProvider);
    final no = await repo.nextBillNo(isBar: _isBarBill);
    if (no.isNotEmpty) {
      _billNo = no;
      if (!_standalone && _t.id.isNotEmpty) {
        try {
          await repo.reserveBillNo(_t.id, no, billPart: widget.billPart);
        } catch (_) {/* reservation is a convenience; the checkout still carries the number */}
      }
      if (mounted) setState(() {});
    }
    return _billNo;
  }

  // ── actions ──────────────────────────────────────────────────────────────────────────────────

  TextEditingController _itemController(int i) => _itemCtl.putIfAbsent(i, () {
        final v = _itemDisc[i] ?? 0;
        return TextEditingController(text: v > 0 ? numQty(v) : '');
      });

  /// Keep the order panel's "Disc" value in step with what this bill really uses, so a discount that
  /// was removed (or replaced by per-item ones) here does not come back the next time the sheet opens.
  void _syncOrderDiscount() {
    final a = _applied;
    ref.read(appliedDiscountProvider(widget.table.id).notifier).state =
        (a == null || a.locked) ? null : (type: a.type, value: a.value);
  }

  void _applyOverall() {
    final v = double.tryParse(_overallValue.text) ?? 0;
    if (v <= 0) {
      showAppSnack(context, 'Enter a discount value', error: true);
      return;
    }
    setState(() {
      _applied = (type: _overallType, value: _overallType == 'percent' ? v.clamp(0, 100).toDouble() : v, locked: false);
      _overallValue.clear();
      // A typed discount replaces a birthday / anniversary offer, and its reason with it.
      if (_special != null) {
        _special = null;
        if (RegExp(r'^(Birthday|Anniversary) Offer$').hasMatch(_discReason.text)) _discReason.clear();
      }
    });
    _saveDiscountDraft();
  }

  void _removeOverall() {
    if (_special != null) return _removeSpecial();
    setState(() => _applied = null);
    _saveDiscountDraft();
  }

  void _setItemDisc(int i, String text) {
    final d = double.tryParse(text) ?? 0;
    // An item discount removes a birthday / anniversary offer (one discount only, web).
    if (d > 0 && _special != null) _removeSpecial();
    setState(() {
      if (d > 0) {
        _itemDisc[i] = d.clamp(0, 100).toDouble();
      } else {
        _itemDisc.remove(i);
      }
    });
    _saveDiscountDraft();
  }

  void _setCategory(String c) {
    setState(() => _discCategory = c);
    _saveDiscountDraft();
  }

  Future<void> _gstAutofill() async {
    final g = _gstin.text.trim().toUpperCase();
    if (!isValidGstin(g)) {
      showAppSnack(context, 'Enter a valid GSTIN first', error: true);
      return;
    }
    setState(() => _gstBusy = true);
    try {
      final repo = ref.read(restaurantRepoProvider);
      Map<String, dynamic> found = {};
      try {
        found = await repo.gstLookup(g);
      } catch (_) {}
      if (found.isEmpty) {
        try {
          final c = await repo.companyLookup(gstin: g, phone: _phone.text.trim());
          if (c['found'] == true) {
            found = {
              'legalName': c['companyName'],
              'address': c['billingAddress'],
              'state': c['billingState'],
              'stateCode': c['billingStateCode'],
              'pincode': c['billingPincode'],
            };
          }
        } catch (_) {}
      }
      if (found.isEmpty) {
        if (mounted) showAppSnack(context, 'No record found for this GSTIN', error: true);
        return;
      }
      void fill(TextEditingController c, dynamic v) {
        final s = (v ?? '').toString();
        if (s.isNotEmpty && c.text.trim().isEmpty) c.text = s;
      }

      setState(() {
        fill(_company, found['legalName'] ?? found['tradeName'] ?? found['companyName']);
        fill(_address, found['address']);
        fill(_state, found['state']);
        fill(_stateCode, found['stateCode']);
        fill(_pincode, found['pincode']);
      });
      if (mounted) showAppSnack(context, 'GST details filled');
    } finally {
      if (mounted) setState(() => _gstBusy = false);
    }
  }

  String? _customerProblem({bool forFinal = false}) {
    if (_cfg.discountReasonMandatory && _hasAnyDiscount) {
      if (_name.text.trim().isEmpty || _phone.text.trim().isEmpty || _discReason.text.trim().isEmpty) {
        return 'A discount needs Customer Name, Phone Number and a Reason for Discount.';
      }
    }
    if (_isCompany) {
      if (_name.text.trim().isEmpty) return 'Customer Name is required for a Company Bill.';
      if (_company.text.trim().isEmpty) return 'Company Name is required for a Company Bill.';
      // Web restrictToMaster (enforceCompanyMaster): only a Company Master pick is accepted.
      if (_enforceCompanyMaster &&
          !_companies.any((c) =>
              (c['name'] ?? '').toString().trim().toLowerCase() ==
              _company.text.trim().toLowerCase())) {
        return 'Pick the company from Company Master (new names are blocked for this property).';
      }
      if (!isValidGstin(_gstin.text)) return 'Enter a valid GSTIN for a Company Bill.';
    }
    return null;
  }

  /// Web BillReceiptDialog (Print Final Bill / White Bill / NC Bill): the bill opens in a preview where
  /// staff pick **Thermal | A4** and **2 copies**, then print. True only once it was actually printed or
  /// downloaded — like the web `onAfterPrint`, closing the preview without printing changes nothing.
  Future<bool> _printViaPreview(Map<String, dynamic> cfg) async {
    final svc = ref.read(printServiceProvider);
    var printed = false;
    await showReceiptPreview(context, cfg,
        restaurant: ref.read(currentUserProvider)?.printConfig ?? const {},
        printerFirst: true,
        sendToPrinter: retrySend(svc, [cfg]),
        onPrinted: () => printed = true);
    return printed;
  }

  Future<void> _printEstimate() async {
    await printReceiptWithFeedback(context, ref, _receipt(type: 'estimate'),
        okMessage: 'Estimate sent to printer');
  }

  /// Print Final Bill — prints, then (dine-in table) marks the table "bill printed" with the customer
  /// snapshot and saves a provisional bill so it shows in the register immediately (web onFinalBillPrinted).
  Future<void> _printFinalBill() async {
    final problem = _sectionWait ?? _customerProblem(forFinal: true) ?? _sendProblem(email: _emailOnPrint && !_finalPrinted);
    if (problem != null) {
      showAppSnack(context, problem, error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      final no = await _ensureBillNo();
      if (!mounted) return;
      // Preview first (Thermal / A4, 2 copies); the table is marked Bill Printed only after a print.
      if (!await _printViaPreview(_receipt(type: 'bill')) || !mounted) return;
      _billCopyWasPrinted();
      if (!_standalone && _t.id.isNotEmpty && (widget.orderType == 'dine-in' || widget.orderType == 'bar')) {
        final repo = ref.read(restaurantRepoProvider);
        final c = _calc;
        try {
          final t = await repo.markBillPrinted(_t.id, {
            'customerName': _name.text.trim(),
            'customerPhone': _phone.text.trim(),
            'customerAddress': _address.text.trim(),
            'isCompany': _isCompany,
            'companyName': _company.text.trim(),
            'gstin': _gstin.text.trim().toUpperCase(),
            'billingState': _state.text.trim(),
            'billingStateCode': _stateCode.text.trim(),
            'billingPincode': _pincode.text.trim(),
            'discountAmount': _overallAmt,
            'discountLabel': _applied == null ? '' : _discountLabel,
            'discountType': _applied != null && !_applied!.locked ? _applied!.type : '',
            'discountValue': _applied != null && !_applied!.locked ? _applied!.value : 0,
            // Reopening a printed bill keeps the birthday / anniversary offer (billDraft.specialOffer).
            if (_specialActive)
              'specialOffer': {'customerId': _special!.customerId, 'occasion': _special!.occasion, 'label': _special!.label},
            'billNo': no,
            if (widget.billPart.isNotEmpty) 'billPart': widget.billPart,
          });
          ref.read(floorProvider.notifier).patchTable(t);
          if (no.isNotEmpty) {
            final provisional = await repo.checkoutTable(_t.id, {
              'provisional': true,
              if (widget.billPart.isNotEmpty) 'billPart': widget.billPart,
              'billNo': no,
              'paymentMethod': 'btc',
              'subtotal': c.postDiscSubtotal,
              if (c.tax > 0) 'taxAmount': c.tax,
              'discountAmount': _overallAmt,
              'discountType': _overallAmt > 0 ? _discCategory : 'general',
              if (c.serviceCharge > 0) 'serviceCharge': c.serviceCharge,
        // Section-wise Bill: the Net Payable shown was rounded per section (server roundedBillTotal).
        if (_sectionTotals != null) 'sectionRoundOff': true,
              if (c.roundOff != 0) 'roundOff': c.roundOff,
              'custName': _name.text.trim(),
              'customerPhone': _phone.text.trim(),
              'companyName': _company.text.trim(),
              'gstin': _gstin.text.trim().toUpperCase(),
              // Manual send-on-print (web 2026-11-16): the only point a Final Bill preview can
              // reach the guest on WhatsApp — the server sends only when this is explicitly true.
              'sendWhatsapp': _waOnPrint && _waBillEnabled && _phone.text.trim().isNotEmpty,
            }).catchError((_) => <String, dynamic>{});
            _finalTxId = (provisional['txId'] ?? provisional['_id'] ?? provisional['id']
                    ?? provisional['transactionId'])
                ?.toString();
            if (_emailOnPrint) _emailBillQuietly(_finalTxId, _emailController.text.trim());
          }
        } catch (_) {/* best-effort, the real Process call still commits the bill */}
      }
      if (mounted) setState(() => _finalPrinted = true);
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<String?> _askReason(String title, String hint) {
    final c = TextEditingController();
    String? error;
    // A reason is mandatory: keep the dialog open and say so, instead of closing silently.
    return showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: Text(title),
          content: TextField(
              controller: c,
              autofocus: true,
              textCapitalization: TextCapitalization.sentences,
              onChanged: (_) {
                if (error != null) setD(() => error = null);
              },
              decoration: InputDecoration(hintText: tr(hint), errorText: tr(error))),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel)),
            FilledButton(
                onPressed: () {
                  final r = c.text.trim();
                  if (r.isEmpty) {
                    setD(() => error = 'Please enter a reason');
                    return;
                  }
                  Navigator.of(ctx).pop(r);
                },
                child: const Text('Continue')),
          ],
        ),
      ),
    );
  }

  /// White Bill / NC: a price-less bill is printed and the table closes without taking payment.
  Future<void> _closeWithoutPayment({required bool nc}) async {
    // NC already tagged from the order screen (web `initialNc`): its reason was captured there, so
    // don't ask again (the web reason is optional — fall back to a plain label).
    final tag = nc ? ref.read(ncTagProvider(_t.id)) : null;
    final reason = tag != null
        ? (tag.reason.isEmpty ? 'Non-Chargeable' : tag.reason)
        : await _askReason(
            nc ? 'Mark as Non-Chargeable' : 'Reason for White Bill *',
            nc ? 'e.g. Staff meal, guest complaint waiver…' : 'Reason required — no payment will be collected');
    if (reason == null) return;
    if (!mounted) return;
    final container = ProviderScope.containerOf(context, listen: false);
    setState(() => _busy = true);
    try {
      final no = await _ensureBillNo();
      if (!mounted) return;
      final slip = _receipt(type: 'bill', white: true, nc: nc);
      // Web: the White / NC bill opens in the bill preview and the table closes only after it is
      // printed (onWhiteBillComplete / onNcComplete run from onAfterPrint).
      if (!await _printViaPreview(slip) || !mounted) return;
      final repo = ref.read(restaurantRepoProvider);
      await repo.checkoutTable(_t.id, nc
          ? {'isNonChargeable': true, 'billNo': no, 'ncReason': reason}
          : {'isWhiteBillCheckout': true, 'billNo': no, 'whiteBillRemark': reason});
      clearTableSession(container, _t.id);
      await ref.read(floorProvider.notifier).load();
      widget.onDone?.call();
      if (mounted) {
        setState(() {
          _done = true;
          _doneMessage = nc ? 'Order closed as Non-Chargeable' : 'White Bill generated';
        });
      }
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  // ── payment ──────────────────────────────────────────────────────────────────────────────────

  void _ensureLegs() {
    if (_legs.isNotEmpty) return;
    _legs.add(_newLeg('cash'));
    _legs.add(_newLeg('card'));
  }

  double get _payable => _calc.grandRounded;

  double get _roomLegAmount => !_split
      ? 0
      : _legs.where((l) => l.method == 'room').fold(0.0, (s, l) => s + (double.tryParse(l.amount.text) ?? 0));

  double get _legTotal => _legs.fold(0.0, (s, l) => s + (double.tryParse(l.amount.text) ?? 0));

  /// Legs with an amount — what is sent to checkout and printed on the receipt.
  List<Map<String, dynamic>> get _filledLegs => [
        for (final l in _legs)
          if ((double.tryParse(l.amount.text) ?? 0) > 0)
            {
              'method': l.method,
              'amount': double.parse(l.amount.text),
              if (l.method == 'upi') ...{
                if (l.refA.text.trim().isNotEmpty) 'upiTransactionId': l.refA.text.trim(),
                if (l.refB.text.trim().isNotEmpty) 'upiApp': l.refB.text.trim(),
              },
              if (l.method == 'card') ...{
                if (l.refA.text.trim().isNotEmpty) 'cardNo': l.refA.text.trim(),
                if (l.refB.text.trim().isNotEmpty) 'cardUtrId': l.refB.text.trim(),
              },
              if (l.method == 'banktransfer') ...{
                if (l.refA.text.trim().isNotEmpty) 'bankName': l.refA.text.trim(),
                if (l.refB.text.trim().isNotEmpty) 'utrId': l.refB.text.trim(),
              },
            }
      ];

  /// Legs whose amount was filled in by [_autoFillLeg] (not typed) — wiped again when the user edits
  /// another amount so a different split can be entered freely (web: `autoFilledRef`).
  final Set<int> _autoFilled = {};

  /// "Fill remainder": spreads what is still unpaid over the legs so the split always ends up
  /// complete (never one leg full and the others blank):
  ///  * some legs still empty → the remainder is shared equally between exactly those legs
  ///    (all empty = the bill is split evenly across every source);
  ///  * every leg already has an amount → the difference goes on the last leg.
  void _fillRemainder() {
    final remaining = double.parse((_payable - _legTotal).toStringAsFixed(2));
    if (remaining.abs() < 0.005) return;
    final empties = [
      for (var i = 0; i < _legs.length; i++)
        if (_legs[i].amount.text.trim().isEmpty) i
    ];
    _autoFilled.clear();
    if (empties.isNotEmpty && remaining > 0) {
      // Whole paise shared out; the last empty leg takes the rounding difference.
      final share = (remaining / empties.length * 100).floorToDouble() / 100;
      var left = remaining;
      for (var k = 0; k < empties.length; k++) {
        final v = k == empties.length - 1 ? left : share;
        _legs[empties[k]].amount.text = numQty(double.parse(v.toStringAsFixed(2)));
        left = double.parse((left - v).toStringAsFixed(2));
        _autoFilled.add(empties[k]);
      }
    } else {
      final last = _legs.length - 1;
      final cur = double.tryParse(_legs[last].amount.text) ?? 0;
      final v = double.parse((cur + remaining).toStringAsFixed(2));
      if (v > 0) {
        _legs[last].amount.text = numQty(v);
        _autoFilled.add(last);
      }
    }
    setState(() {});
  }

  /// Web `updateSplit` parity: after an amount is typed, if exactly ONE leg is still empty it gets
  /// the remaining balance (`net payable − the other legs`). Editing any other amount first clears
  /// the previously auto-filled leg so the figures never go stale.
  void _onLegAmountChanged(int idx) {
    for (final i in _autoFilled) {
      if (i != idx && i < _legs.length) _legs[i].amount.clear();
    }
    _autoFilled.clear();
    final empty = [
      for (var i = 0; i < _legs.length; i++)
        if (_legs[i].amount.text.trim().isEmpty) i
    ];
    if (empty.length == 1) {
      final others = _legs.asMap().entries
          .where((e) => e.key != empty.first)
          .fold(0.0, (s, e) => s + (double.tryParse(e.value.amount.text) ?? 0));
      final remaining = double.parse((_payable - others).toStringAsFixed(2));
      if (remaining > 0) {
        _legs[empty.first].amount.text = numQty(remaining);
        _autoFilled.add(empty.first);
      }
    }
    setState(() {});
  }

  Future<void> _loadBookings() async {
    if (_bookings.isNotEmpty || _bookingsLoading) return;
    setState(() => _bookingsLoading = true);
    try {
      _bookings = await ref.read(restaurantRepoProvider).checkedInBookings();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _bookingsLoading = false);
    }
  }

  static const _dupMethodMsg =
      'Each split leg must use a different payment method — remove or change the duplicate.';
  bool get _splitMethodsUnique => _legs.map((l) => l.method).toSet().length == _legs.length;

  String? _paymentProblem() {
    if (_split) {
      if ((_payable - _legTotal).abs() >= 1) {
        return 'Split amounts must add up to ${inr(_payable)} (remaining ${inr(_payable - _legTotal)}).';
      }
      // Web splitMethodsUnique (2026-11-26) + server guard: a second Card/Cash/… leg was silently
      // dropped from every per-method report column, so two legs may never share a method.
      if (!_splitMethodsUnique) return _dupMethodMsg;
      final methods = _legs.where((l) => (double.tryParse(l.amount.text) ?? 0) > 0).map((l) => l.method).toList();
      if (methods.isEmpty) return 'Enter the split amounts.';
      if (_roomLegAmount > 0 && _room == null) return 'Select a hotel room for the Room part of the split.';
      if (methods.contains('btc') && !_payerKnown) return 'BTC needs a customer name or company and a phone number.';
      if (_cardRefsMandatory) {
        for (final l in _legs) {
          if ((double.tryParse(l.amount.text) ?? 0) <= 0) continue;
          if (l.method == 'card' && l.refA.text.trim().isEmpty) {
            return 'Card number is required on every Card split leg.';
          }
          if (l.method == 'upi' && l.refA.text.trim().isEmpty) {
            return 'UPI transaction ID is required on every UPI split leg.';
          }
        }
      }
      return null;
    }
    if (_method.isEmpty) return 'Select a Payment Method.';
    if (_method == 'cash') {
      final recv = double.tryParse(_cashReceived.text) ?? 0;
      // Web: Process stays disabled until Cash Received covers the bill.
      if (recv < _payable) {
        return _cashReceived.text.trim().isEmpty
            ? 'Enter the Cash Received.'
            : 'Cash received is short by ${inr(_payable - recv)} — collect the full amount first.';
      }
    }
    if (_method == 'btc' && !_payerKnown) {
      return 'BTC — Pay Later needs a customer name or company and a phone number (Customer Details).';
    }
    if (_method == 'banktransfer' && (_bankName.text.trim().isEmpty || _utr.text.trim().isEmpty)) {
      return 'Bank Transfer needs the Bank Name and UTR ID.';
    }
    if (_method == 'post-to-room' && _room == null) return 'Select a hotel room to post this bill to.';
    if (_cardRefsMandatory && _method == 'card' && _cardNo.text.trim().isEmpty) {
      return 'Card number is required for this tenant.';
    }
    if (_cardRefsMandatory && _method == 'upi' && _upiTxn.text.trim().isEmpty) {
      return 'UPI transaction ID is required for this tenant.';
    }
    if (_method == 'onaccount') {
      // Web onAccountCustomerValid: guest name + phone, or a Company Bill.
      if (!_isCompany && (_name.text.trim().isEmpty || _phone.text.trim().isEmpty)) {
        return 'On Account needs the guest name and phone, or a Company Bill.';
      }
      // The balance is the server's to check when it could not be read here.
      if (_accountBalance != null) {
        final preview = _onAccountPreview;
        if (!preview.sufficient) return preview.message;
      }
    }
    return null;
  }

  bool get _payerKnown =>
      (_name.text.trim().isNotEmpty || (_isCompany && _company.text.trim().isNotEmpty)) &&
      _phone.text.trim().isNotEmpty;

  Future<void> _process() async {
    if (_terminalPending) {
      showAppSnack(context, 'Waiting for the card terminal — complete or cancel it first.', error: true);
      return;
    }
    final problem = _sectionWait ?? _customerProblem() ?? _paymentProblem() ?? _sendProblem(email: _emailOnPay);
    if (problem != null) {
      showAppSnack(context, problem, error: true);
      return;
    }
    final isBtc = !_split && _method == 'btc';
    if (isBtc) {
      final ok = await confirmDialog(context,
          title: L.btcPayLater,
          message: 'This bill will be marked as ${L.settlementPending}.',
          confirmLabel: 'Confirm');
      if (!ok) return;
    }
    if (!mounted) return;
    final container = ProviderScope.containerOf(context, listen: false);
    setState(() => _busy = true);
    try {
      final no = await _ensureBillNo();
      final repo = ref.read(restaurantRepoProvider);
      final c = _calc;
      final method = _split ? 'split' : (_method == 'post-to-room' ? 'room' : _method);
      final legs = _split ? _filledLegs : <Map<String, dynamic>>[];
      final roomLeg = _roomLegAmount;
      final room = (_split ? roomLeg > 0 : _method == 'post-to-room') ? _room : null;
      // A tagged guest who pays now is still recorded against the room (web: postToRoom false).
      final tagged = room == null ? _roomTag?.booking : null;
      final body = <String, dynamic>{
        'billNo': no.isEmpty ? null : no,
        'paymentMethod': method,
        if (_split) 'splitPayments': legs,
        'subtotal': c.postDiscSubtotal,
        if (c.tax > 0) 'taxAmount': c.tax,
        'discountAmount': _overallAmt,
        'discountType': _overallAmt > 0 ? _discCategory : 'general',
        if (_overallAmt > 0 || _hasAnyDiscount) 'discountReason': _discReason.text.trim(),
        // Birthday / anniversary offer: the server checks it (once a year) and the size.
        if (_specialActive)
          'specialOffer': {'customerId': _special!.customerId, 'occasion': _special!.occasion, 'label': _special!.label},
        if (c.serviceCharge > 0) 'serviceCharge': c.serviceCharge,
        // Section-wise Bill: the Net Payable shown was rounded per section (server roundedBillTotal).
        if (_sectionTotals != null) 'sectionRoundOff': true,
        'custName': _name.text.trim(),
        'customerPhone': _phone.text.trim(),
        'companyName': _isCompany ? _company.text.trim() : '',
        // Web dine-in checkout always sends this explicitly (opt-in checkbox, default off) —
        // without it the server auto-sends WhatsApp on every bill (posController default true).
        if (_tableBill)
          'sendWhatsapp': _waOnPay && _waBillEnabled && _phone.text.trim().isNotEmpty,
        if (_saleType != null) 'channelType': _saleType,
        if (_showPayDate && _payDate.text.trim().isNotEmpty) 'paymentDate': _payDate.text.trim(),
        if (_isEvent) 'isEvent': true,
        if (!_split && _method == 'onaccount')
          'onAccountTendered': double.tryParse(_onAccountTendered.text) ?? 0,
        'gstin': _isCompany ? _gstin.text.trim().toUpperCase() : '',
        if (_isCompany) 'billingAddress': _address.text.trim(),
        if (_isCompany) 'billingState': _state.text.trim(),
        if (_isCompany) 'billingStateCode': _stateCode.text.trim(),
        if (_isCompany) 'billingPincode': _pincode.text.trim(),
        if (_phone.text.trim().isNotEmpty) 'notes': 'Customer: ${_phone.text.trim()}',
        'bankTransferDetails': !_split && _method == 'banktransfer'
            ? {'bankName': _bankName.text.trim(), 'utrId': _utr.text.trim()}
            : <String, dynamic>{},
        'upiDetails': !_split && _method == 'upi' && (_upiTxn.text.trim().isNotEmpty || _upiApp.isNotEmpty)
            ? {'transactionId': _upiTxn.text.trim(), 'app': _upiApp}
            : <String, dynamic>{},
        'cardDetails': !_split && _method == 'card' && (_cardNo.text.trim().isNotEmpty || _cardUtr.text.trim().isNotEmpty)
            ? {'cardNo': _cardNo.text.trim(), 'utrId': _cardUtr.text.trim()}
            : <String, dynamic>{},
        'chequeDetails': !_split && _method == 'check'
            ? {
                'chequeNo': _chequeNo.text.trim(),
                'chequeDate': _chequeDate.text.trim(),
                'bankName': _chequeBank.text.trim(),
                if (_chequeImg.isNotEmpty) 'chequeImageUrl': _chequeImg,
              }
            : <String, dynamic>{},
        if (room != null) ...{
          'postToRoom': true,
          'hotelBookingId': (room['bookingId'] ?? room['_id'] ?? '').toString(),
          'hotelRoomNumber': ((room['room'] is Map ? room['room']['roomNumber'] : room['roomNumber']) ?? '').toString(),
          'hotelGuestName': (room['guestName'] ?? '').toString(),
          'roomPostAmount': _split ? roomLeg : c.grandRounded,
        },
        if (tagged != null) ...{
          'hotelBookingId': (tagged['bookingId'] ?? tagged['_id'] ?? '').toString(),
          'hotelRoomNumber': roomNumberOf(tagged),
          'hotelGuestName': (tagged['guestName'] ?? '').toString(),
        },
      };
      String? txIdOf(Map<String, dynamic> tx) {
        final inner = tx['transaction'] is Map ? tx['transaction'] as Map : tx;
        return (inner['_id'] ?? inner['id'] ?? tx['txId'] ?? tx['transactionId'])?.toString();
      }
      var otherBillWaiting = false;
      if (_standalone) {
        final tx = await repo.standaloneCheckout({
          ...body,
          'orderType': widget.orderType,
          'items': widget.standaloneItems,
          // A take-away bill printed on this screen before payment (web billCopyPrinted).
          if (_copyPrinted) 'billCopyPrinted': true,
        });
        _paidTxId = txIdOf(tx);
      } else if (_t.id.isEmpty && widget.orders.isNotEmpty) {
        // Room Service (no table): checkout by order id, like the web pending panel.
        _paidTxId = txIdOf(await repo.checkout(widget.orders.first.id, body));
      } else {
        final tx = await repo.checkoutTable(_t.id, {
          ...body,
          if (_copyPrinted) 'billCopyPrinted': true,
          if (widget.billPart.isNotEmpty) 'billPart': widget.billPart,
        });
        _paidTxId = txIdOf(tx);
        otherBillWaiting = tx['tableStillOpen'] == true;
        if (_emailOnPay) _emailBillQuietly(_paidTxId, _emailController.text.trim());
      }
      clearTableSession(container, _t.id); // the bill is settled — nothing may leak into the next one
      await ref.read(floorProvider.notifier).load();
      widget.onDone?.call();
      if (!mounted) return;
      setState(() {
        _done = true;
        _paidReceipt = _receipt(
            type: isBtc ? 'due' : 'paid',
            paid: !isBtc,
            method: method);
        _doneMessage = isBtc
            ? 'Saved as ${L.settlementPending} • Bill $no'
            : room != null
                ? 'Posted to Room ${(room['room'] is Map ? room['room']['roomNumber'] : '') ?? ''} • Bill $no'
                : 'Payment collected • Bill $no';
        if (otherBillWaiting) {
          _doneMessage = '$_doneMessage\nThe ${widget.billPart == 'bar' ? 'food' : 'bar'} bill of this table is still to be paid.';
        }
      });
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  // ── UI ───────────────────────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    ref.watch(menuPriceByIdProvider); // re-price the lines once the menu has loaded
    ref.watch(menuStockTaxByIdProvider); // and re-tax them
    _ensureSections(); // Section-wise Bill: ask the server once per change of lines / discount
    if (_done) return _successView();
    final titles = [L.stepBillReview, L.stepCustomerDetails, L.stepPayment];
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
                  const Text(L.processPayment, style: AppText.h2),
                  Text(
                      '$_tableLabel${widget.billPart.isEmpty ? '' : widget.billPart == 'bar' ? ' · Bar bill' : ' · Food bill'}${_orderNos.isEmpty ? '' : ' · $_orderNos'}',
                      style: AppText.caption),
                ]),
              ),
              IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(context).pop()),
            ]),
          ),
        ),
        Visibility(visible: !tight, child: _stepper(titles)),
        Expanded(
          child: ListView(
            controller: widget.scroll,
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
            children: [
              if (_step == 0) ..._stepReview(),
              if (_step == 1) ..._stepCustomer(),
              if (_step == 2) ..._stepPayment(),
              if (_step == 2 && _pinelabsEnabled && !_split && (_method == 'card' || _method == 'upi'))
                _terminalPanel(),
              if (_step == 2 && _showPayDate)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: TextField(
                    controller: _payDate,
                    readOnly: true,
                    onTap: () async {
                      final now = DateTime.now();
                      final d = await showDatePicker(
                          context: context,
                          initialDate: DateTime.tryParse(_payDate.text) ?? now,
                          firstDate: DateTime(now.year - 2),
                          lastDate: DateTime(now.year + 1));
                      if (d != null) setState(() => _payDate.text = dayStr(d));
                    },
                    decoration: InputDecoration(
                        labelText: tr('Payment Date'),
                        suffixIcon: Icon(Icons.calendar_today_rounded, size: 18)),
                  ),
                ),
              if (_step == 2 && _tableBill)
                _sendOptions(
                  caption: 'Send the settled receipt',
                  wa: _waOnPay,
                  email: _emailOnPay,
                  onWa: (v) => setState(() => _waOnPay = v),
                  onEmail: (v) => setState(() => _emailOnPay = v),
                ),
            ],
          ),
        ),
        Visibility(visible: !tight, child: _footer()),
      ]),
    );
  }

  Widget _stepper(List<String> titles) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
        child: Row(children: [
          for (var i = 0; i < titles.length; i++) ...[
            Expanded(
              child: GestureDetector(
                onTap: _canGoTo(i) ? () => setState(() => _step = i) : null,
                child: Column(children: [
                  Container(
                    height: 4,
                    decoration: BoxDecoration(
                        color: i <= _step ? AppColors.primary : AppColors.line,
                        borderRadius: BorderRadius.circular(4)),
                  ),
                  const SizedBox(height: 4),
                  Text(titles[i],
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: i == _step ? AppColors.primaryDeep : AppColors.muted)),
                ]),
              ),
            ),
            if (i < titles.length - 1) const SizedBox(width: 6),
          ],
        ]),
      );

  Widget _footer() {
    final total = _payable;
    // Web bill-lockdown: once the Final Bill is printed only Reprint is allowed — no going back to
    // edit the bill. Exception (web `canEditLockedGuestDiscount`): a Manager may return from
    // Payment to Customer Details to correct guest / company / discount reason; Bill Review (items,
    // bill number) stays locked.
    final backAllowed = _step > 0 && _canGoTo(_step - 1);
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 12),
      decoration: const BoxDecoration(
          color: Colors.white, border: Border(top: BorderSide(color: AppColors.line))),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        if (_billLocked)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(children: [
              const Icon(Icons.lock_outline_rounded,
                  size: 14, color: AppColors.warningDark),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                    _managerCorrection
                        ? 'Final bill printed — items are locked. Guest details and discount reason can still be corrected.'
                        : 'Final bill printed — reprint only. Ask a super-admin to unlock for edits.',
                    style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: AppColors.warningDark)),
              ),
            ]),
          ),
        Row(children: [
          Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            const Text(L.netPayable, style: AppText.caption),
            Text(inr(total), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
          ]),
          const Spacer(),
          if (backAllowed)
            OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size(72, 48)),
                onPressed: _busy ? null : () => setState(() => _step--),
                child: const Text(L.back)),
          if (backAllowed) const SizedBox(width: 8),
        if (_step < 2)
          FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(96, 48)),
              onPressed: _busy
                  ? null
                  : () {
                      if (_step == 1) {
                        final p = _customerProblem();
                        if (p != null) {
                          showAppSnack(context, p, error: true);
                          return;
                        }
                      }
                      setState(() => _step++);
                    },
              child: const Text(L.next))
        else
          FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(110, 48)),
              onPressed: _busy ? null : _process,
              child: _busy
                  ? const SizedBox(
                      width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text(L.process)),
        ]),
      ]),
    );
  }

  Widget _successView() => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            const Icon(Icons.check_circle_rounded, color: AppColors.success, size: 72),
            const SizedBox(height: 14),
            Text(_doneMessage, style: AppText.h3, textAlign: TextAlign.center),
            const SizedBox(height: 22),
            if (_paidReceipt != null)
              FilledButton.icon(
                style: FilledButton.styleFrom(minimumSize: const Size(220, 50)),
                icon: const Icon(Icons.print_rounded),
                label: const Text('Print Receipt'),
                onPressed: () async {
                  // The mark follows each real print: ORIGINAL first, DUPLICATE after.
                  final cfg = {
                    ..._paidReceipt!,
                    if (_copyLabel.isNotEmpty) 'billCopyLabel': _copyLabel,
                  };
                  await printReceiptWithFeedback(context, ref, cfg, okMessage: 'Receipt sent to printer');
                  _billCopyWasPrinted();
                },
              ),
            const SizedBox(height: 10),
            OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size(220, 50)),
                onPressed: () => Navigator.of(context).pop(),
                child: const Text(L.done)),
          ]),
        ),
      );

  // ── step 1 · Bill Review ─────────────────────────────────────────────────────────────────────

  List<Widget> _stepReview() {
    final c = _calc;
    final lines = _lines;
    // Web: the room tagged on the KOT screen shows its Special Instruction right in Bill Review, so
    // the cashier sees it (e.g. a discount the hotel promised) before billing.
    final tag = _roomTag?.booking;
    final tagNote = (tag?['specialInstructions'] ?? '').toString().trim();
    return [
      if (tagNote.isNotEmpty)
        _specialInstruction(
            'Special Instruction — Room ${roomNumberOf(tag!)} (${(tag['guestName'] ?? '').toString()})', tagNote),
      Row(children: [
        const Expanded(child: Text(L.estimatedBillTitle, style: AppText.h3)),
        TextButton.icon(
            onPressed: _printEstimate,
            icon: const Icon(Icons.print_rounded, size: 18),
            label: const Text('Print')),
      ]),
      if (!_standalone && widget.orders.isNotEmpty) KotHistoryCard(groups: _kotHistory),
      Card(
        child: Column(children: [
          for (var i = 0; i < lines.length; i++)
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
              child: Column(children: [
                Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(lines[i].name, style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text(
                          '${numQty(lines[i].qty)} × ${inr(lines[i].rate)}${lines[i].orderNo.isEmpty ? '' : '  ·  ${lines[i].orderNo}'}',
                          style: AppText.caption),
                      if (isHappyHour(lines[i].happyHour))
                        HappyHourLineNote(text: happyHourNote(lines[i].happyHour, lines[i].rate)),
                    ]),
                  ),
                  if ((_itemDisc[i] ?? 0) > 0)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: Text(inr(lines[i].amount),
                          style: AppText.caption.copyWith(decoration: TextDecoration.lineThrough)),
                    ),
                  Text(inr(_lineAdjusted(i)), style: const TextStyle(fontWeight: FontWeight.w800)),
                ]),
                if (_discTab == 'item' && _applied?.locked != true)
                  Align(
                    alignment: Alignment.centerRight,
                    child: SizedBox(
                      width: 120,
                      child: TextField(
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: InputDecoration(labelText: tr('Disc %'), isDense: true),
                        controller: _itemController(i),
                        onChanged: (v) => _setItemDisc(i, v),
                      ),
                    ),
                  ),
                const Divider(height: 14),
              ]),
            ),
        ]),
      ),
      const SizedBox(height: 12),
      const Text('Discount', style: AppText.title),
      const SizedBox(height: 6),
      SegmentedButton<String>(
        showSelectedIcon: false,
        segments: const [
          ButtonSegment(value: 'overall', label: Text(L.overallDiscount)),
          ButtonSegment(value: 'item', label: Text(L.perItem)),
        ],
        selected: {_discTab},
        onSelectionChanged: (s) => setState(() => _discTab = s.first),
      ),
      const SizedBox(height: 8),
      if (_discTab == 'overall') ...[
        if (_applied != null)
          Chip(
            label: Text(_applied!.type == 'percent'
                ? '${L.discount} (${numQty(_applied!.value)}%)${_applied!.locked ? ' · Locked' : ''}'
                : '${L.discount} (Flat ${inr(_applied!.value)})'),
            onDeleted: _applied!.locked ? null : _removeOverall,
          )
        else ...[
          Row(children: [
            Expanded(
              child: TextField(
                controller: _overallValue,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(labelText: tr('Discount value')),
              ),
            ),
            const SizedBox(width: 8),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: 'percent', label: Text('%')),
                ButtonSegment(value: 'flat', label: Text('₹')),
              ],
              selected: {_overallType},
              onSelectionChanged: (s) => setState(() => _overallType = s.first),
            ),
            const SizedBox(width: 8),
            FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size(72, 52)),
                onPressed: _applyOverall,
                child: const Text('Apply')),
          ]),
        ],
      ] else ...[
        const Text('Enter a discount % per item directly in the table above.', style: AppText.caption),
      ],
      const SizedBox(height: 10),
      if (_applied?.locked != true) const Text(L.discountType, style: AppText.label),
      if (_applied?.locked != true) Wrap(spacing: 8, children: [
        ChoiceChip(
            label: const Text(L.general),
            selected: _discCategory == 'general',
            onSelected: (_) => _setCategory('general')),
        if (_staffEnabled)
          ChoiceChip(
              label: const Text(L.staffDiscount),
              selected: _discCategory == 'staff',
              onSelected: (_) => _setCategory('staff')),
        ChoiceChip(
            label: const Text(L.promotional),
            selected: _discCategory == 'promotional',
            onSelected: (_) => _setCategory('promotional')),
      ]),
      const SizedBox(height: 14),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(children: [
            _row(L.subtotal, inr(c.subtotal)),
            if (c.discount > 0) _row(_discountLabel, '− ${inr(c.discount)}', green: true),
            if (_baseCfg.serviceChargeEnabled && _baseCfg.serviceChargePercent > 0)
              Row(children: [
                Text(L.serviceCharge, style: AppText.bodySm),
                const SizedBox(width: 10),
                // Wide enough for "12.5 %" — at 52 px the value was hidden behind the % sign.
                SizedBox(
                  width: 84,
                  child: TextField(
                    controller: _scPct,
                    textAlign: TextAlign.center,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                        isDense: true,
                        suffixText: '%',
                        contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 9)),
                  ),
                ),
                const Spacer(),
                Text(inr(c.serviceCharge), style: const TextStyle(fontWeight: FontWeight.w600)),
              ]),
            if (c.vat > 0) _row(c.vatLabel, inr(c.vat)),
            if (c.gst > 0) ...[
              _row('CGST${c.halfRateLabel}', inr(c.cgst)),
              _row('SGST${c.halfRateLabel}', inr(c.sgst)),
            ],
            const Divider(height: 18),
            // Grand Total → Round Off → Net Payable (same order as the thermal bill), so the
            // adjustment reads as "this total, rounded by this much, is what is paid".
            _row(L.grandTotal, inr(c.grandExact), bold: true),
            if (c.roundOff != 0) _row(L.roundOff, c.roundOff > 0 ? '+${inr(c.roundOff)}' : inr(c.roundOff)),
            _row(L.netPayable, inr(c.grandRounded), bold: true),
          ]),
        ),
      ),
    ];
  }

  /// Web discountLabel: the line is named for why the customer got it (Birthday / Anniversary Offer,
  /// Staff Discount), with the % for a percentage; "(Flat)" only for a plain discount.
  String get _discountLabel {
    final a = _applied;
    if (a == null) return 'Discount';
    final name = discountTitle(occasion: _specialActive ? _special!.occasion : '', discountType: _discCategory);
    if (a.type == 'percent') return '$name (${numQty(a.value)}%)';
    return name == 'Discount' ? 'Discount (Flat)' : name;
  }

  Widget _row(String l, String v, {bool bold = false, bool green = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Text(l, style: bold ? AppText.title : AppText.bodySm),
          const Spacer(),
          Text(v,
              style: TextStyle(
                  fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
                  color: green ? AppColors.successDark : null)),
        ]),
      );

  // ── step 2 · Customer Details ────────────────────────────────────────────────────────────────

  /// Name + Phone are mandatory once a discount is applied and the tenant requires a reason (web marks them *).
  bool get _detailsRequired => _cfg.discountReasonMandatory && _hasAnyDiscount;

  List<Widget> _stepCustomer() => [
        const Text(L.customerDetails, style: AppText.h3),
        const SizedBox(height: 8),
        TextField(
            controller: _name,
            textCapitalization: TextCapitalization.words,
            decoration: InputDecoration(labelText: tr(_detailsRequired ? 'Customer Name *' : 'Customer Name'), hintText: tr('Enter customer name'))),
        const SizedBox(height: 10),
        TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            onChanged: (_) {
              // The offer belongs to the number it was applied for (web).
              if (_special != null) _removeSpecial();
              _scheduleBalanceLookup();
              _scheduleSpecialLookup();
            },
            decoration: InputDecoration(labelText: tr(_detailsRequired ? 'Phone Number *' : 'Phone Number'), hintText: tr('+91 XXXXX XXXXX'))),
        if (_pc['birthdayOfferEnabled'] == true) _specialBanner(),
        if (_hasAnyDiscount) ...[
          const SizedBox(height: 10),
          TextField(
              controller: _discReason,
              onChanged: (_) => _saveDiscountDraft(),
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                  labelText: tr(_cfg.discountReasonMandatory ? L.reasonForDiscount : 'Reason for Discount (Optional)'),
                  hintText: tr('e.g. Regular guest, loyalty offer, complaint waiver…'))),
        ],
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text(L.companyBill),
          subtitle: const Text(L.generateGstInvoice),
          value: _isCompany,
          onChanged: (v) => setState(() => _isCompany = v),
        ),
        if (_isCompany) ...[
          TextField(
              controller: _company,
              textCapitalization: TextCapitalization.words,
              onChanged: (_) {
                _scheduleBalanceLookup();
                setState(() {});
              },
              decoration: InputDecoration(
                  labelText: tr('Company Name *'),
                  hintText: tr(_enforceCompanyMaster ? 'Search Company Master' : 'Legal entity name'))),
          // Company Master suggestions (web CompanyAutocompleteField): picking one fills GSTIN /
          // state / state code / PIN like the web onSelectCompany.
          if (_companies.isNotEmpty && _company.text.trim().isNotEmpty)
            Builder(builder: (_) {
              final q = _company.text.trim().toLowerCase();
              final hits = _companies
                  .where((c) => (c['name'] ?? '').toString().toLowerCase().contains(q) &&
                      (c['name'] ?? '').toString().toLowerCase() != q)
                  .take(5)
                  .toList();
              if (hits.isEmpty) return const SizedBox.shrink();
              return Card(
                margin: const EdgeInsets.only(top: 4),
                child: Column(children: [
                  for (final c in hits)
                    ListTile(
                      dense: true,
                      title: Text((c['name'] ?? '').toString()),
                      subtitle: (c['gstin'] ?? '').toString().isEmpty
                          ? null
                          : Text((c['gstin'] ?? '').toString(), style: AppText.caption),
                      onTap: () => setState(() {
                        _company.text = (c['name'] ?? '').toString();
                        if ((c['gstin'] ?? '').toString().isNotEmpty) _gstin.text = c['gstin'].toString();
                        if ((c['state'] ?? '').toString().isNotEmpty) _state.text = c['state'].toString();
                        if ((c['stateCode'] ?? '').toString().isNotEmpty) _stateCode.text = c['stateCode'].toString();
                        if ((c['pincode'] ?? '').toString().isNotEmpty) _pincode.text = c['pincode'].toString();
                        if ((c['address'] ?? '').toString().isNotEmpty && _address.text.trim().isEmpty) {
                          _address.text = c['address'].toString();
                        }
                        _scheduleBalanceLookup();
                      }),
                    ),
                ]),
              );
            }),
          const SizedBox(height: 10),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: TextField(
                  controller: _gstin,
                  textCapitalization: TextCapitalization.characters,
                  decoration: InputDecoration(labelText: tr('GSTIN *'), hintText: tr('22AAAAA0000A1Z5'))),
            ),
            const SizedBox(width: 8),
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: IconButton.filled(
                  onPressed: _gstBusy ? null : _gstAutofill,
                  icon: _gstBusy
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.search_rounded)),
            ),
          ]),
          const SizedBox(height: 10),
          TextField(controller: _address, decoration: InputDecoration(labelText: tr('Address'))),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(flex: 3, child: TextField(controller: _state, decoration: InputDecoration(labelText: tr('State')))),
            const SizedBox(width: 8),
            Expanded(flex: 2, child: TextField(controller: _stateCode, decoration: InputDecoration(labelText: tr('State Code')))),
          ]),
          const SizedBox(height: 10),
          TextField(
              controller: _pincode,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: tr('PIN Code'))),
        ],
        const SizedBox(height: 16),
        Row(children: [
          const Text('${L.billNo}: ', style: AppText.bodySm),
          Text(_billNo.isEmpty ? 'Assigned when printed' : _billNo, style: const TextStyle(fontWeight: FontWeight.w800)),
        ]),
        if (_showBillSequence) ...[
          const SizedBox(height: 8),
          Row(children: [
            Text('Bill Sequence', style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(width: 10),
            for (final choice in const [(false, 'Dine'), (true, 'Bar')])
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                    label: Text(choice.$2),
                    selected: _rsBarBill == choice.$1,
                    onSelected: (_) => setState(() => _rsBarBill = choice.$1)),
              ),
          ]),
        ],
        const SizedBox(height: 10),
        if (_tableBill && !_finalPrinted)
          _sendOptions(
            caption: 'Send the final bill when printed',
            wa: _waOnPrint,
            email: _emailOnPrint,
            onWa: (v) => setState(() => _waOnPrint = v),
            onEmail: (v) => setState(() => _emailOnPrint = v),
          ),
        FilledButton.icon(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
          icon: const Icon(Icons.print_rounded),
          label: Text(_finalPrinted ? L.reprintFinalBill : L.printFinalBill),
          onPressed: _busy ? null : _printFinalBill,
        ),
        // Resend after printing (same server routes as the Billing Register row buttons).
        if (_tableBill && _finalPrinted)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(spacing: 8, children: [
              if (_pc['whatsappBillEnabled'] == true)
                OutlinedButton.icon(
                    onPressed: _busy ? null : () => _sendFinalBill('whatsapp'),
                    icon: const Icon(Icons.chat_rounded, size: 16),
                    label: const Text('Send via WhatsApp')),
              OutlinedButton.icon(
                    onPressed: _busy ? null : () => _sendFinalBill('email'),
                    icon: const Icon(Icons.email_outlined, size: 16),
                    label: const Text('Email bill')),
            ]),
          ),
        if (_ncEnabled && ref.watch(ncTagProvider(_t.id)) != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
                color: AppColors.warningSoft, borderRadius: BorderRadius.circular(12)),
            child: Row(children: [
              const Icon(Icons.label_rounded, size: 18, color: AppColors.warningDark),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                    'Tagged Non-Chargeable${ref.read(ncTagProvider(_t.id))!.reason.isEmpty ? '' : ' — ${ref.read(ncTagProvider(_t.id))!.reason}'}. Tap NC below to close it without payment.',
                    style: AppText.caption.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w700)),
              ),
              TextButton(
                  onPressed: () => ref.read(ncTagProvider(_t.id).notifier).state = null,
                  child: const Text('Clear')),
            ]),
          ),
        ],
        // Web: a locked (printed) bill offers Reprint only — no White Bill / NC. Both close the whole
        // table, so they are not offered on one of a table's two bills.
        if ((_whiteEnabled || _ncEnabled) && !_billLocked && widget.billPart.isEmpty) ...[
          const SizedBox(height: 10),
          Row(children: [
            if (_whiteEnabled)
              Expanded(
                child: OutlinedButton(
                    style: OutlinedButton.styleFrom(minimumSize: const Size(64, 46)),
                    onPressed: _busy ? null : () => _closeWithoutPayment(nc: false),
                    child: const Text(L.whiteBill)),
              ),
            if (_whiteEnabled && _ncEnabled) const SizedBox(width: 10),
            if (_ncEnabled)
              Expanded(
                child: OutlinedButton(
                    style: OutlinedButton.styleFrom(minimumSize: const Size(64, 46)),
                    onPressed: _busy ? null : () => _closeWithoutPayment(nc: true),
                    child: const Text(L.ncNonChargeable, textAlign: TextAlign.center)),
              ),
          ]),
        ],
      ];

  // ── Pine Labs terminal (web startTerminalPayment / cancelTerminalPayment) ────────────────────

  Future<void> _startTerminal() async {
    setState(() => _terminalError = '');
    final amount = _payable;
    final upi = _method == 'upi';
    try {
      final res = await ref.read(restaurantRepoProvider).pinelabsInitiate(
            amountRupees: amount,
            mode: upi ? 'UPI' : 'DEBIT CARD',
            payment: {'debitCardAmount': upi ? 0 : amount, 'upiAmount': upi ? amount : 0},
            terminalId: _terminalId,
          );
      final txn = (res['transactionNumber'] ?? '').toString();
      if (!mounted) return;
      setState(() => _terminalTxn = {...res, 'status': 'PENDING'});
      _terminalPoll?.cancel();
      _terminalPoll = Timer.periodic(const Duration(seconds: 3), (_) async {
        try {
          final st = await ref.read(restaurantRepoProvider).pinelabsStatus(txn);
          if (!mounted) return;
          final status = (st['status'] ?? '').toString();
          if (status == 'APPROVED') {
            _terminalPoll?.cancel();
            setState(() {
              _terminalTxn = st;
              _cardNo.text = (st['cardNumberMasked'] ?? '').toString();
              _cardUtr.text = (st['approvalCode'] ?? '').toString();
            });
          } else if (status == 'DECLINED') {
            _terminalPoll?.cancel();
            setState(() {
              _terminalTxn = null;
              _terminalError = (st['reason'] ?? 'Payment declined on terminal').toString();
            });
          } else {
            setState(() => _terminalTxn = {..._terminalTxn ?? {}, ...st});
          }
        } catch (_) {/* keep polling */}
      });
    } catch (e) {
      if (mounted) setState(() => _terminalError = errorMessage(e));
    }
  }

  Future<void> _cancelTerminal() async {
    final txn = (_terminalTxn?['transactionNumber'] ?? '').toString();
    _terminalPoll?.cancel();
    if (txn.isNotEmpty) {
      try {
        await ref.read(restaurantRepoProvider).pinelabsCancel(txn);
      } catch (_) {}
    }
    if (mounted) setState(() => _terminalTxn = null);
  }

  Widget _terminalPanel() {
    final t = _terminalTxn;
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
          color: AppColors.primaryFaint,
          border: Border.all(color: AppColors.line),
          borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text('PINE LABS TERMINAL', style: AppText.label),
        if (t == null) ...[
          if (_terminals.length > 1)
            DropdownButtonFormField<String>(
              initialValue: _terminalId.isEmpty ? null : _terminalId,
              isExpanded: true,
              items: [
                for (final x in _terminals)
                  DropdownMenuItem(
                      value: (x['terminalId'] ?? '').toString(),
                      child: Text((x['name'] ?? x['terminalId'] ?? '').toString())),
              ],
              onChanged: (v) => setState(() => _terminalId = v ?? ''),
            ),
          const SizedBox(height: 8),
          FilledButton.icon(
            onPressed: _busy ? null : _startTerminal,
            icon: const Icon(Icons.point_of_sale_rounded),
            label: Text('Send ${inr(_payable)} to card terminal'),
          ),
          if (_terminalError.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(_terminalError,
                  style: AppText.caption.copyWith(color: AppColors.errorDark, fontWeight: FontWeight.w700)),
            ),
        ] else if (t['status'] == 'PENDING') ...[
          const SizedBox(height: 6),
          const Row(children: [
            SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
            SizedBox(width: 10),
            Expanded(child: Text('Waiting for customer to tap / swipe...', style: TextStyle(fontWeight: FontWeight.w700))),
          ]),
          Text('Transaction: ${t['transactionNumber'] ?? ''}', style: AppText.caption),
          Align(
            alignment: Alignment.centerRight,
            child: OutlinedButton(onPressed: _cancelTerminal, child: const Text('Cancel')),
          ),
        ] else
          Text(
              'Terminal approved ✓ — Approval code: ${t['approvalCode'] ?? ''}'
              '${(t['cardType'] ?? '').toString().isEmpty ? '' : ' · ${t['cardType']}'}'
              '${(t['cardNumberMasked'] ?? '').toString().isEmpty ? '' : ' · ${t['cardNumberMasked']}'}',
              style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.successDark)),
      ]),
    );
  }

  String? _sendProblem({required bool email}) {
    if (!email) return null;
    final e = _emailController.text.trim();
    if (e.isEmpty) return "Email not provided — enter the guest's email or untick Email.";
    if (!_validEmail(e)) return 'Enter a valid email address.';
    return null;
  }

  /// Email a saved bill without blocking the flow (web: sendBillEmailById(...).catch → warning).
  void _emailBillQuietly(String? txId, String email) {
    if (txId == null || txId.isEmpty || email.isEmpty) return;
    final messenger = ScaffoldMessenger.maybeOf(context);
    ref.read(restaurantRepoProvider).sendBillEmail(txId, email).then(
      (_) => messenger?.showSnackBar(SnackBar(content: Text('Bill emailed to $email'))),
      onError: (Object _) => messenger?.showSnackBar(
          const SnackBar(content: Text('Bill saved, but sending it via Email failed.'))),
    );
  }

  /// WhatsApp / Email opt-in row (web BillReceiptDialog icon checkboxes + email field).
  /// WhatsApp only when the tenant has whatsappBillEnabled, and it needs the customer phone.
  Widget _sendOptions({
    required String caption,
    required bool wa,
    required bool email,
    required ValueChanged<bool> onWa,
    required ValueChanged<bool> onEmail,
  }) {
    final hasPhone = _phone.text.trim().isNotEmpty;
    return Container(
      margin: const EdgeInsets.only(top: 12, bottom: 10),
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      decoration: BoxDecoration(
          border: Border.all(color: AppColors.line), borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(caption.toUpperCase(), style: AppText.label),
        const SizedBox(height: 4),
        Wrap(spacing: 6, children: [
          if (_waBillEnabled)
            FilterChip(
              avatar: const Icon(Icons.chat_rounded, size: 16),
              label: Text(hasPhone ? 'WhatsApp' : 'WhatsApp (no phone)'),
              selected: wa && hasPhone,
              onSelected: hasPhone ? (v) => onWa(v) : null,
            ),
          FilterChip(
            avatar: const Icon(Icons.email_outlined, size: 16),
            label: const Text('Email'),
            selected: email,
            onSelected: (v) => onEmail(v),
          ),
        ]),
        if (email) ...[
          const SizedBox(height: 6),
          TextField(
            controller: _emailController,
            keyboardType: TextInputType.emailAddress,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
                labelText: tr('Guest email'),
                hintText: tr('guest@example.com'),
                errorText: tr(_emailController.text.trim().isEmpty ? 'Email not provided' : null)),
          ),
        ],
      ]),
    );
  }

  /// Manual send-on-print for the Final Bill (web 2026-11-16). Uses the bill id
  /// saved by the provisional checkout; if the platform has no tx id yet it
  /// asks the cashier to settle/open the bill from the register first.
  Future<void> _sendFinalBill(String channel) async {
    final tx = _finalTxId;
    if (tx == null || tx.isEmpty) {
      showAppSnack(context,
          'Print the final bill first — the bill is then available to send.',
          error: true);
      return;
    }
    String? email;
    if (channel == 'email') {
      final c = TextEditingController(text: _emailController.text);
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Email final bill'),
          content: TextField(
              controller: c,
              keyboardType: TextInputType.emailAddress,
              decoration: InputDecoration(labelText: tr('Email address'))),
          actions: [
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('Cancel')),
            TextButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('Send')),
          ],
        ),
      );
      if (ok != true || !mounted) return;
      email = c.text.trim();
      if (email.isEmpty) {
        showAppSnack(context, 'Enter an email address', error: true);
        return;
      }
      _emailController.text = email;
    }
    try {
      final repo = ref.read(restaurantRepoProvider);
      final res = channel == 'whatsapp'
          ? await repo.sendBillWhatsapp(tx)
          : await repo.sendBillEmail(tx, email!);
      if (!mounted) return;
      showAppSnack(context,
          'Final bill sent via ${channel == 'whatsapp' ? 'WhatsApp' : 'Email'}${(res['sent'] == null) ? '' : ' to ${res['sent']} recipient(s)'}.');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  // ── step 3 · Payment ─────────────────────────────────────────────────────────────────────────

  List<Widget> _stepPayment() {
    final methods = <(String, String, IconData)>[
      ('cash', L.cash, Icons.money_rounded),
      ('card', L.card, Icons.credit_card_rounded),
      ('upi', L.upi, Icons.qr_code_rounded),
      ('banktransfer', L.bankTransfer, Icons.account_balance_rounded),
      ('btc', L.btcPayLater, Icons.schedule_rounded),
      ('hoadvance', L.hoAdvance, Icons.account_balance_wallet_rounded),
      if (_onAccountEnabled && !_standalone)
        ('onaccount', 'On Account', Icons.savings_rounded),
      if (_hasHotel && !_standalone) ('post-to-room', L.postToRoom, Icons.hotel_rounded),
    ];
    return [
      // A printed bill resumes here, so another copy has to be reachable from this step (web).
      if (_tableBill && _finalPrinted) ...[
        OutlinedButton.icon(
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
          icon: const Icon(Icons.print_rounded, size: 18),
          label: const Text(L.reprintFinalBill),
          onPressed: _busy ? null : _printFinalBill,
        ),
        const SizedBox(height: 14),
      ],
      // Sale Type (2026-11-23) — one flat list offered on every channel; writes
      // `channelType` on the order + bill. Replaces the removed Event switch.
      if (_saleTypes.isNotEmpty) ...[
        const Text('Sale Type', style: AppText.h3),
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          for (final st in _saleTypes)
            ChoiceChip(
              label: Text((st['name'] ?? '').toString()),
              selected: _saleType == (st['name'] ?? '').toString(),
              onSelected: (v) => setState(
                  () => _saleType = v ? (st['name'] ?? '').toString() : null),
            ),
        ]),
        const SizedBox(height: 14),
      ],
      if (_eventEnabled && !_standalone)
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Event billing'),
          subtitle: const Text('Mark this bill as an event sale'),
          value: _isEvent,
          onChanged: (v) => setState(() => _isEvent = v),
        ),
      if (_roomTag != null && _method != 'post-to-room')
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Text(
              'In-House Guest — Room ${roomNumberOf(_roomTag!.booking)} (${_roomTag!.booking['guestName'] ?? ''}) · paying now',
              style: AppText.bodySm.copyWith(color: AppColors.info, fontWeight: FontWeight.w700)),
        ),
      const Text(L.paymentMethod, style: AppText.h3),
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final m in methods)
          ChoiceChip(
            avatar: Icon(m.$3, size: 16),
            label: Text(m.$2),
            selected: !_split && _method == m.$1,
            onSelected: (_) {
              setState(() {
                _split = false;
                _method = m.$1;
              });
              if (m.$1 == 'post-to-room') _loadBookings();
              if (m.$1 == 'onaccount') {
                // Web: tendered defaults to the bill total (nothing drawn from the balance).
                _onAccountTendered.text = numQty(_payable);
                _lookupBalance();
              }
            },
          ),
        ChoiceChip(
          avatar: const Icon(Icons.call_split_rounded, size: 16),
          label: const Text(L.splitPayment),
          selected: _split,
          onSelected: (_) => setState(() {
            _split = true;
            _ensureLegs();
          }),
        ),
      ]),
      if (_split) ...[
        const SizedBox(height: 6),
        const Text(L.splitPaymentHint, style: AppText.caption),
        ..._splitLegsUi(),
      ] else ...[
        const SizedBox(height: 12),
        ..._methodDetails(),
      ],
    ];
  }

  List<Widget> _methodDetails() {
    switch (_method) {
      case 'cash':
        final recv = double.tryParse(_cashReceived.text) ?? 0;
        final change = recv - _payable;
        return [
          TextField(
            controller: _cashReceived,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(labelText: tr(L.cashReceived), prefixText: '₹ '),
          ),
          Wrap(spacing: 8, children: [
            for (final amt in [100, 200, 500, 2000])
              ActionChip(label: Text('₹$amt'), onPressed: () => setState(() => _cashReceived.text = '$amt')),
            ActionChip(
                label: const Text('Exact'),
                onPressed: () => setState(() => _cashReceived.text = _payable.toStringAsFixed(0))),
          ]),
          if (recv > 0)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(change >= 0 ? 'Change to return: ${inr(change)}' : 'Short by ${inr(-change)}',
                  style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: change >= 0 ? AppColors.successDark : AppColors.error)),
            ),
        ];
      case 'banktransfer':
        return [
          TextField(
              controller: _bankName,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: tr('Bank Name *'))),
          const SizedBox(height: 10),
          TextField(
              controller: _utr,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: tr('UTR ID *'))),
        ];
      case 'upi':
        return [
          TextField(
              controller: _upiTxn,
              decoration: InputDecoration(
                  labelText: tr(_cardRefsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'))),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [
            for (final a in ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'])
              ChoiceChip(
                  label: Text(a),
                  selected: _upiApp == a,
                  onSelected: (s) => setState(() => _upiApp = s ? a : '')),
          ]),
        ];
      case 'card':
        return [
          Row(children: [
            Expanded(
                child: TextField(
                    controller: _cardNo,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: tr(_cardRefsMandatory ? 'Card No. *' : 'Card No. (optional)')))),
            const SizedBox(width: 10),
            Expanded(
                child: TextField(
                    controller: _cardUtr,
                    decoration: InputDecoration(labelText: tr('UTR ID (optional)')))),
          ]),
        ];
      case 'check':
        return [
          TextField(
              controller: _chequeNo,
              onChanged: (_) => setState(() {}),
              decoration:
                  InputDecoration(labelText: tr('Cheque No. *'))),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(
                child: GestureDetector(
              onTap: () async {
                final d = await showDatePicker(
                  context: context,
                  initialDate: DateTime.now(),
                  firstDate: DateTime(2020),
                  lastDate:
                      DateTime.now().add(const Duration(days: 365)),
                );
                if (d != null) {
                  setState(() => _chequeDate.text =
                      '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}');
                }
              },
              child: AbsorbPointer(
                child: TextField(
                    controller: _chequeDate,
                    decoration: InputDecoration(
                        labelText: tr('Cheque Date *'),
                        hintText: tr('YYYY-MM-DD'),
                        suffixIcon:
                            Icon(Icons.calendar_month_rounded))),
              ),
            )),
            const SizedBox(width: 10),
            Expanded(
                child: TextField(
                    controller: _chequeBank,
                    textCapitalization:
                        TextCapitalization.words,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                        labelText: tr('Bank Name *')))),
          ]),
          const SizedBox(height: 10),
          ChequePhotoField(url: _chequeImg, onChanged: (u) => setState(() => _chequeImg = u)),
        ];
      case 'btc':
        return [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
                color: AppColors.warningSoft, borderRadius: BorderRadius.circular(12)),
            child: Text(
                'This bill will be marked as ${L.settlementPending}. Needs a customer name or company and a phone number (${L.stepCustomerDetails}).',
                style: AppText.caption),
          ),
        ];
      case 'onaccount':
        return [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
                color: AppColors.primaryFaint,
                borderRadius: BorderRadius.circular(12)),
            child: Row(children: [
              const Icon(Icons.account_balance_wallet_rounded,
                  color: AppColors.primaryDeep),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  _accountBusy
                      ? 'Checking balance…'
                      : _accountBalance == null
                          ? 'Enter the guest phone or company name in Customer Details to see the wallet balance.'
                          : 'Current Balance: ${inr(toDouble(_accountBalance!['balance']))}',
                  style: AppText.caption),
              ),
              if (!_accountBusy)
                IconButton(
                    tooltip: tr('Refresh balance'),
                    icon: const Icon(Icons.refresh_rounded, size: 18),
                    onPressed: _lookupBalance),
            ]),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _onAccountTendered,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
                labelText: tr('Amount Tendered Now'),
                prefixText: '₹ ',
                helperMaxLines: 3,
                helperText:
                    tr('Less than the bill draws the rest from the balance above; more than the bill deposits the extra as new credit.')),
          ),
          if (_accountBalance != null) ...[
            const SizedBox(height: 8),
            Text(_onAccountPreview.message,
                style: AppText.caption.copyWith(
                    fontWeight: FontWeight.w700,
                    color: _onAccountPreview.sufficient ? AppColors.successDark : AppColors.errorDark)),
          ],
        ];
      case 'post-to-room':
        return _roomPicker();
    }
    return const [];
  }

  List<Widget> _roomPicker() {
        final q = _roomSearch.text.trim().toLowerCase();
        final list = _bookings.where((b) {
          final room = (b['room'] is Map ? b['room']['roomNumber'] : b['roomNumber'] ?? '').toString();
          return q.isEmpty || '$room ${b['guestName'] ?? ''}'.toLowerCase().contains(q);
        }).toList();
        return [
          const Text('Select Hotel Room', style: AppText.title),
          const SizedBox(height: 6),
          TextField(
            controller: _roomSearch,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
                hintText: tr('Search by room number or guest name…'), prefixIcon: Icon(Icons.search_rounded)),
          ),
          if (_bookingsLoading)
            const Padding(padding: EdgeInsets.all(12), child: LinearProgressIndicator())
          else if (list.isEmpty)
            const Padding(
                padding: EdgeInsets.all(12),
                child: Text('No checked-in guests found.', style: AppText.bodySm))
          else
            for (final b in list.take(30))
              Card(
                color: identical(_room, b) ? AppColors.primaryFaint : null,
                child: ListTile(
                  dense: true,
                  title: Text('Room ${b['room'] is Map ? b['room']['roomNumber'] : b['roomNumber'] ?? '—'}',
                      style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text((b['guestName'] ?? '').toString()),
                  trailing: identical(_room, b) ? const Icon(Icons.check_circle_rounded, color: AppColors.primary) : null,
                  onTap: () => setState(() => _room = b),
                ),
              ),
          // Web renderRoomPicker "Hotel Special Instruction" banner under the chosen room.
          if (_room != null && (_room!['specialInstructions'] ?? '').toString().trim().isNotEmpty)
            _specialInstruction('Hotel Special Instruction', (_room!['specialInstructions']).toString().trim()),
        ];
  }

  /// Amber banner with the hotel booking's Special Instruction (web ProcessPaymentDialog).
  Widget _specialInstruction(String title, String text) => Container(
        margin: const EdgeInsets.only(top: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.warningSoft,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.warning.withValues(alpha: 0.4)),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.info_outline_rounded, color: AppColors.warningDark, size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.warningDark)),
              const SizedBox(height: 2),
              Text(text, style: AppText.bodySm),
            ]),
          ),
        ]),
      );

  List<Widget> _splitLegsUi() {
    final options = [
      ('cash', L.cash),
      ('card', L.card),
      ('upi', L.upi),
      ('hoadvance', L.hoAdvance),
      ('btc', 'BTC'),
      if (_hasHotel) ('room', 'Room'),
    ];
    final remaining = _payable - _legTotal;
    return [
      for (var i = 0; i < _legs.length; i++)
        Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              SizedBox(
                width: 120,
                child: DropdownButtonFormField<String>(
                  initialValue: _legs[i].method,
                  isExpanded: true,
                  items: [for (final o in options) DropdownMenuItem(value: o.$1, child: Text(o.$2))],
                  onChanged: (v) => setState(() {
                        if (v == 'room') {
                          // Web: only one part can go to a room — any other room part becomes cash.
                          for (var k = 0; k < _legs.length; k++) {
                            if (k != i && _legs[k].method == 'room') {
                              final o = _legs[k];
                              _legs[k] = (method: 'cash', amount: o.amount, refA: o.refA, refB: o.refB);
                            }
                          }
                          _loadBookings();
                        }
                        final old = _legs[i];
                        _legs[i] = (
                          method: v ?? 'cash',
                          amount: old.amount,
                          refA: old.refA,
                          refB: old.refB,
                        );
                      }),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: _legs[i].amount,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => _onLegAmountChanged(i),
                  decoration: InputDecoration(labelText: tr('Amount ${i + 1}'), prefixText: '₹ '),
                ),
              ),
              if (_legs.length > 2)
                IconButton(
                    icon: const Icon(Icons.remove_circle_outline_rounded, color: AppColors.error),
                    onPressed: () => setState(() {
                          _autoFilled.clear();
                          final gone = _legs.removeAt(i);
                          gone.amount.dispose();
                          gone.refA.dispose();
                          gone.refB.dispose();
                        })),
            ]),
            if (_legs[i].method == 'upi') ...[
              const SizedBox(height: 6),
              TextField(
                controller: _legs[i].refA,
                decoration: InputDecoration(
                    labelText: tr(_cardRefsMandatory ? 'UPI Transaction ID *' : 'UPI Transaction ID (optional)'),
                    isDense: true),
              ),
              const SizedBox(height: 6),
              TextField(
                controller: _legs[i].refB,
                decoration: InputDecoration(
                    labelText: tr('Payment App (optional)'), isDense: true),
              ),
            ] else if (_legs[i].method == 'card') ...[
              const SizedBox(height: 6),
              TextField(
                controller: _legs[i].refA,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                    labelText: tr(_cardRefsMandatory ? 'Card No. *' : 'Card No. (optional)'), isDense: true),
              ),
              const SizedBox(height: 6),
              TextField(
                controller: _legs[i].refB,
                decoration: InputDecoration(
                    labelText: tr('UTR ID (optional)'), isDense: true),
              ),
            ] else if (_legs[i].method == 'banktransfer') ...[
              const SizedBox(height: 6),
              TextField(
                controller: _legs[i].refA,
                decoration: InputDecoration(
                    labelText: tr('Bank Name'), isDense: true),
              ),
              const SizedBox(height: 6),
              TextField(
                controller: _legs[i].refB,
                decoration: InputDecoration(
                    labelText: tr('UTR ID'), isDense: true),
              ),
            ],
          ]),
        ),
      Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Wrap(spacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
          TextButton.icon(
            onPressed: _legs.length >= 4
                ? null
                : () => setState(() {
                      _autoFilled.clear();
                      // First method not already used (web adds Cash and then flags the duplicate).
                      final used = _legs.map((l) => l.method).toSet();
                      final next = options.map((o) => o.$1).firstWhere(
                          (m) => m != 'room' && !used.contains(m),
                          orElse: () => 'cash');
                      _legs.add(_newLeg(next));
                    }),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add source'),
          ),
          TextButton(
            // Spreads the remainder over the empty legs (or all legs when none is filled yet).
            onPressed: remaining.abs() < 0.5 ? null : _fillRemainder,
            child: const Text('Fill remainder'),
          ),
        ]),
      ),
      // Own line: beside the buttons it was clipped on a phone ("Remaining ₹568.").
      Text(
          remaining.abs() < 0.5 ? 'Fully allocated ✓' : 'Remaining ${inr(remaining)}',
          style: TextStyle(
              fontWeight: FontWeight.w800,
              color: remaining.abs() < 0.5 ? AppColors.successDark : AppColors.warningDark)),
      if (!_splitMethodsUnique)
        const Padding(
          padding: EdgeInsets.only(top: 6),
          child: Text(_dupMethodMsg,
              style: TextStyle(color: AppColors.error, fontWeight: FontWeight.w700, fontSize: 12.5)),
        ),
      if (_legs.any((l) => l.method == 'room')) ..._roomPicker(),
      if (_legs.any((l) => l.method == 'btc'))
        const Text('BTC needs a customer name or company and a phone number (Customer Details).',
            style: AppText.caption),
    ];
  }
}
