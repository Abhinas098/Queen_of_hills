/// Direct printing for online orders — a port of the web views/restaurant/onlineOrders/onlinePrint.js
/// (a change there must be made here too). What prints, and on which printer, is chosen per restaurant
/// ID on the web: Print Stations → Online order printing.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/data/restaurant_repository.dart';
import '../../core/network/api_exception.dart';
import '../../core/print/agent/print_plan.dart';
import '../../core/print/print_service.dart';
import '../../core/print/receipt_builder.dart';
import '../auth/auth_state.dart';
import '../menu/menu_state.dart';
import '../reports/data/register_receipt.dart';
import '../tables/combo_kot.dart';
import 'data/online_order_models.dart';

/// Every method returns '' when there is nothing to tell, else the sentence to show. None throws: a
/// print never undoes the accept or the bill.
class OnlinePrinter {
  final Ref _ref;
  OnlinePrinter(this._ref);

  Map<String, dynamic> get _config => _ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};

  /// The counters and this order's choices; null when the Print Agent is off or nothing is chosen.
  Future<({PrintOverview seen, OnlineRule rule})?> _setup(OnlineOrder o) async {
    if (_config['printAgentEnabled'] != true) return null;
    final seen = await _ref.read(printServiceProvider).overview();
    final rule = seen.onlineRules[o.outletKey.isEmpty ? 'other' : o.outletKey];
    return rule == null ? null : (seen: seen, rule: rule);
  }

  /// Straight after Accept: the kitchen ticket and the order copy, as chosen for the restaurant ID.
  Future<String> afterAccept(OnlineOrder o) async {
    try {
      final s = await _setup(o);
      if (s == null) return '';
      final problems = <String>[
        if (s.rule.autoKot) await _kot(o, s.seen, s.rule, reprint: false, requestKey: 'k-${o.id}'),
        if (s.rule.autoBill)
          await _send('Order copy', s.seen, s.rule, _orderCopy(o, s.seen), kot: false, requestKey: 'c-${o.id}'),
      ];
      return problems.where((p) => p.isNotEmpty).join(' ');
    } catch (e) {
      return 'Not printed: ${errorMessage(e)}';
    }
  }

  /// The "Print KOT" button. Null = nothing chosen for this restaurant ID: print as usual.
  Future<String?> reprintKot(OnlineOrder o) async {
    try {
      final s = await _setup(o);
      if (s == null || !s.rule.directKot) return null;
      if (s.rule.kot == 'off') return 'KOT is set to "Do not print" for this restaurant ID.';
      final problem = await _kot(o, s.seen, s.rule, reprint: true);
      return problem.isEmpty ? 'KOT sent to the printer.' : problem;
    } catch (e) {
      return 'KOT not printed: ${errorMessage(e)}';
    }
  }

  /// Whether the bill of [o] has its own printing choice: [auto] = it prints by itself when created.
  Future<({bool direct, bool auto})> billChoice(OnlineOrder o) async {
    try {
      final rule = (await _setup(o))?.rule;
      return (direct: rule?.directBill ?? false, auto: rule?.autoBill ?? false);
    } catch (_) {
      return (direct: false, auto: false);
    }
  }

  /// The real bill, exactly like a Billing Register reprint. [auto] must not print twice.
  Future<String> bill(OnlineOrder o, String billNo, {bool auto = false}) async {
    try {
      final s = await _setup(o);
      if (s == null) return 'No printer is chosen for this restaurant ID.';
      if (s.rule.bill == 'off') return 'Bill is set to "Do not print" for this restaurant ID.';
      final repo = _ref.read(restaurantRepoProvider);
      final rows = await repo.billingRegister({'search': billNo});
      if (rows.isEmpty) return 'Bill not printed: it is not in the Billing Register yet.';
      final row = rows.firstWhere((r) => r.billNo == billNo, orElse: () => rows.first);
      final config = _config;
      final receipt = await attachSectionBill(repo, registerReceiptConfig(row, config), config, unsaved: false);
      final problem = await _send('Bill', s.seen, s.rule, receipt, kot: false, requestKey: auto ? 'b-${o.id}' : '');
      return problem.isEmpty ? 'Bill sent to the printer.' : problem;
    } catch (e) {
      return 'Bill not printed: ${errorMessage(e)}';
    }
  }

  Future<String> _kot(OnlineOrder o, PrintOverview seen, OnlineRule rule,
      {required bool reprint, String requestKey = ''}) async {
    try {
      return await _send('KOT', seen, rule, await _ticket(o, seen, reprint: reprint), kot: true, requestKey: requestKey);
    } catch (e) {
      return 'KOT not printed: ${errorMessage(e)}';
    }
  }

  Future<String> _send(String what, PrintOverview seen, OnlineRule rule, Map<String, dynamic> config,
      {required bool kot, String requestKey = ''}) async {
    if ((kot ? rule.kot : rule.bill) == 'off') return '';
    final r = await _ref.read(printServiceProvider).printOnline(config, seen, rule, requestKey: requestKey);
    if (!r.ok) {
      return r.message == noPrinterSet
          ? '$what not printed: no printer is chosen in Print Stations.'
          : '$what not printed: ${r.message}';
    }
    return r.rest.isEmpty ? '' : '$what: some items have no printer chosen in Print Stations.';
  }

  String _place(OnlineOrder o, PrintOverview seen) => [
        o.source,
        seen.onlineOutlets[o.outletKey] ?? '',
        o.externalId.isEmpty ? o.orderNo : o.externalId,
      ].where((p) => p.isNotEmpty).join(' ');

  Future<List<ReceiptItem>> _lines(OnlineOrder o, {required bool splitByStation}) async {
    if (_ref.read(menuProvider).items.isEmpty) await _ref.read(menuProvider.notifier).load();
    final menu = _ref.read(menuProvider);
    final byId = {for (final m in menu.items) m.id: m};
    final stations = {for (final s in menu.stations) s.id: (name: s.name, printer: s.printerName)};
    final merged = mergeKotLines([
      for (final it in o.items)
        () {
          final m = byId[it.menuItem];
          final station = m?.kotStationId ?? '';
          return ReceiptItem(
            name: it.name,
            shortName: m?.shortName ?? '',
            quantity: it.quantity,
            price: it.unitPrice,
            note: it.notes,
            itemId: it.menuItem,
            stationId: stations.containsKey(station) ? station : '',
            stationName: stations[station]?.name ?? '',
            stationPrinter: stations[station]?.printer ?? '',
          );
        }(),
    ]);
    if (_config['comboEnabled'] != true) return merged;
    return expandCombosForKot(merged, byId, stations, splitByStation: splitByStation);
  }

  Future<Map<String, dynamic>> _ticket(OnlineOrder o, PrintOverview seen, {required bool reprint}) async {
    final config = _config;
    String? compactNo;
    if (config['compactKotEnabled'] == true) {
      compactNo = '';
      if (config['compactKotDaySerialEnabled'] == true) {
        try {
          compactNo = await _ref.read(restaurantRepoProvider).kotNumber([o.orderNo], fresh: !reprint);
        } catch (_) {/* the order number is printed instead */}
      }
      if (compactNo!.isEmpty) compactNo = orderNoLabel(o.orderNo);
    }
    return {
      ...kotReceipt(
        tableName: _place(o, seen),
        orderNo: o.orderNo,
        orderType: o.isDelivery ? 'delivery' : 'take-away',
        items: await _lines(o, splitByStation: false),
        stationItems: config['comboEnabled'] == true ? await _lines(o, splitByStation: true) : null,
        enteredByName: _ref.read(currentUserProvider)?.name ?? '',
        reprint: reprint,
        compactKotNo: compactNo,
      ),
      'customerName': o.customerName,
      'customerPhone': o.customerPhone,
    };
  }

  /// The copy for the bag: not a bill. With a line that has no menu match (so no price) it lists the
  /// items without amounts.
  Map<String, dynamic> _orderCopy(OnlineOrder o, PrintOverview seen) {
    final config = _config;
    final amounts = o.copy ?? OnlineBillPreview(subtotal: o.total, total: o.total.roundToDouble());
    final gst = amounts.showTax && config['gstRegistered'] == true;
    final vat = amounts.showTax && !gst && config['vatRegistered'] == true;
    final payment =
        o.paymentMode == 'prepaid' ? 'Paid via Online [${o.source}]' : (o.cashOnDelivery ? 'Cash on Delivery - Collect' : '');
    return {
      ...billReceipt(
        tableName: _place(o, seen),
        orderNo: o.orderNo,
        orderType: o.isDelivery ? 'delivery' : 'take-away',
        items: [
          for (final it in o.items)
            ReceiptItem(name: it.name, quantity: it.quantity, price: it.unitPrice, note: it.notes, itemId: it.menuItem),
        ],
        subtotal: amounts.subtotal,
        grandTotal: amounts.total - amounts.roundOff,
        grandTotalRounded: amounts.total,
        roundOff: amounts.roundOff,
        receiptType: 'order-copy',
        gstRegistered: gst,
        taxAmount: gst || vat ? amounts.tax : 0,
        vatAmount: vat ? amounts.tax : 0,
        taxLabel: gst ? 'GST' : (vat ? 'VAT' : ''),
        whiteBill: o.unmatchedItems > 0,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
      ),
      'orderCopyPayment': payment,
      'platformName': o.source,
      'platformOrderId': o.externalId,
      'outletName': seen.onlineOutlets[o.outletKey] ?? '',
      'cashierName': _ref.read(currentUserProvider)?.name ?? '',
      // A platform order's instructions hold only its outlet label (printed above), not a customer note.
      'customerNote': o.platformManaged ? '' : o.instructions,
      'taxByPlatform': o.taxByPlatform,
    };
  }
}

final onlinePrinterProvider = Provider<OnlinePrinter>(OnlinePrinter.new);
