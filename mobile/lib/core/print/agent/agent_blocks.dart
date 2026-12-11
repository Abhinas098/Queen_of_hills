/// The receipt as Print Agent blocks (INTEGRATION.md part 5), drawn the SAME as the website's print:
/// a port of client .../tables/utils.js `buildThermalReceiptHtml` and sectionReceiptHtml.js, read the
/// way .../printing/htmlBlocks.js reads them. `test/print_agent_blocks_test.dart` compares the result
/// with blocks produced by that web code (test/fixtures/print_agent_blocks.json). A change to the web
/// receipt must be made here too.
library;

import '../../billing/restaurant_tax.dart';
import 'package:intl/intl.dart';

import '../../../features/tables/happy_hour.dart';
import '../compact_kot.dart';
import '../merge_bill_lines.dart';
import '../notice_slip.dart';
import '../receipt_builder.dart';
import '../receipt_template.dart';

typedef Block = Map<String, dynamic>;

const _small = 20;
const _base = 24;
const _large = 30;
const _huge = 34;
const _roomService = 35;
const _normal = 600;
const _light = 500;
const _endLine = 29; // web 11 pt
const _bold = 800;

/// A row's right side stays on one line, so a long value is written out as text, which wraps.
const _maxRight = 22;

final _space = RegExp(r'[\s ]+');
final _inr2 = NumberFormat.decimalPatternDigits(locale: 'en_IN', decimalDigits: 2);

String _clean(Object? v) => '${v ?? ''}'.replaceAll(_space, ' ').trim();
double _n(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
String _money(Object? v) => _inr2.format(_n(v));
String _fixed(Object? v) => _n(v).toStringAsFixed(2);

/// A number the way the browser prints it: 2, not 2.0.
String _num(Object? v) {
  final n = _n(v);
  return n == n.roundToDouble() ? n.round().toString() : n.toString();
}

class _Doc {
  final String serverUrl;
  final _out = <Block>[];
  _Doc(this.serverUrl);

  void raw(String text, {String align = 'left', int size = _base, int weight = _normal}) =>
      _out.add({'type': 'text', 'text': text, 'align': align, 'size': size, 'weight': weight});

  /// A line of the page; an empty one is left out.
  void line(Object? text, {String align = 'left', int size = _base, int weight = _normal}) {
    final value = _clean(text);
    if (value.isNotEmpty) raw(value, align: align, size: size, weight: weight);
  }

  void center(Object? text, {int size = _base, int weight = _normal}) =>
      line(text, align: 'center', size: size, weight: weight);

  /// "Label ... value".
  void row(Object? left, Object? right, {int size = _base, int weight = _normal}) {
    final l = _clean(left), r = _clean(right);
    if (l.isEmpty) {
      if (r.isNotEmpty) raw(r, align: 'right', size: size, weight: weight);
    } else if (r.length > _maxRight) {
      raw('$l: $r', size: size, weight: weight);
    } else {
      _out.add({'type': 'row', 'left': l, 'right': r, 'size': size, 'weight': weight});
    }
  }

  /// Two columns, kept even when one is empty or long (the compact KOT's table).
  void pair(String left, String right, {required int weight}) =>
      _out.add({'type': 'row', 'left': _clean(left), 'right': _clean(right), 'size': _base, 'weight': weight});

  void picture(String url, String fallback) => _out.add({'type': 'logo', 'url': url, 'fallback': fallback});

  void rule({bool strong = false}) => _out.add({'type': 'rule', if (strong) 'strong': true});
  void space() => _out.add({'type': 'space', 'height': 10});
  void stamp(String text) => raw('*** $text ***', align: 'center', size: _huge, weight: _bold);
  void note(Object? text) => raw('   ${_clean(text)}', size: _small);

  /// Kitchen ticket and white bill: bigger, so it can be read across a kitchen.
  void kitchenRow(String name, String qty, {bool header = false}) => _out.add(
      {'type': 'row', 'left': _clean(name), 'right': _clean(qty), 'size': header ? _base : _large, 'weight': _bold});

  /// A priced line: the name, then "qty x rate ... amount" (the agent has two columns).
  void pricedItem(Object? name, Object? qty, String rate, String amount, {String hsn = '', String disc = ''}) {
    raw(_clean(name));
    final code = _clean(hsn);
    // An item's discount sits beside "qty x rate", so it takes no line of its own.
    final detail =
        '   ${_clean(qty)} x $rate${code.isNotEmpty && code != '—' ? '   HSN $code' : ''}${disc.isEmpty ? '' : '   $disc'}';
    _out.add({'type': 'row', 'left': detail, 'right': amount, 'size': _base, 'weight': _normal});
  }

  void pricedHeader(String amountLabel) => _out
      .add({'type': 'row', 'left': 'ITEM  (QTY x RATE)', 'right': amountLabel, 'size': _base, 'weight': _bold});

  /// A picture on our server is given its full address, so the counter computer can fetch it.
  void logo(Object? url, {String size = ''}) {
    var u = '${url ?? ''}'.trim();
    if (u.isEmpty) return;
    if (u.startsWith('/')) u = '$serverUrl$u';
    _out.add({'type': 'logo', 'url': u, 'fallback': '', if (size.isNotEmpty) 'logoSize': size});
  }

  void qr(String data) => _out.add({'type': 'qr', 'data': data});
  void barcode(String data) => _out.add({'type': 'barcode', 'data': data});

  /// Two rules in a row print as a thick smudge; keep one.
  List<Block> done() => [
        for (var i = 0; i < _out.length; i++)
          if (!(_out[i]['type'] == 'rule' &&
              i > 0 &&
              _out[i - 1]['type'] == 'rule' &&
              (_out[i - 1]['strong'] == true) == (_out[i]['strong'] == true)))
            _out[i]
      ];
}

String _str(Map m, String k) => '${m[k] ?? ''}';
Map<String, dynamic> _map(Object? v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
List<Map<String, dynamic>> _maps(Object? v) =>
    [for (final e in (v as List? ?? const [])) if (e is Map) Map<String, dynamic>.from(e)];

void _header(_Doc d, Map<String, dynamic> r) {
  if (r['printLogoEnabled'] == true) d.logo(r['logo'], size: logoSizeMark(r));
  d.center(_str(r, 'name').toUpperCase(), size: _large, weight: _bold);
  for (final l in headerLines(r)) {
    d.center(l, size: _small);
  }
}

/// "Thank You, Visit Again" on an unpaid bill, then a compact-header bill's FSSAI line.
void _closing(_Doc d, Map<String, dynamic> r, {required bool thanks}) {
  if (thanks) d.center('Thank You, Visit Again', weight: _bold);
  d.center(endLine(r), size: _endLine, weight: _bold);
}

/// Time … Pax. [kot] adds "Entered By".
void _meta(_Doc d, Map<String, dynamic> c, {required bool kot, bool billNoOnTop = false}) {
  void bold(String label, Object? value) => d.row(label, value, weight: _bold);
  final time = _str(c, 'timeStr'), date = _str(c, 'dateStr');
  if (time.isNotEmpty && date.isNotEmpty) {
    d.row('Time', time);
    d.row('Date', date);
  } else if (time.isNotEmpty) {
    bold('Time', time);
  } else if (date.isNotEmpty) {
    bold('Date', date);
  }
  final merged = [for (final t in (c['mergedTableNames'] as List? ?? const [])) '$t'];
  final table = merged.isEmpty ? _str(c, 'tableName') : '${_str(c, 'tableName')} + ${merged.join(', ')}';
  if (table.isNotEmpty) bold('Table', table);
  if (_str(c, 'roomNumber').isNotEmpty) bold('Room No', c['roomNumber']);
  final name = _str(c, 'customerName'), phone = _str(c, 'customerPhone');
  if (name.isNotEmpty && phone.isNotEmpty) {
    d.row('Name', name);
    d.row('Ph', phone);
  } else if (name.isNotEmpty) {
    bold('Name', name);
  } else if (phone.isNotEmpty) {
    bold('Phone', phone);
  }
  final co = _map(c['companyBillDetails']);
  if (co['enabled'] == true) bold('Company', co['companyName']);
  if (_str(co, 'gstin').isNotEmpty) bold('GSTIN', co['gstin']);
  if (_str(co, 'billingAddress').isNotEmpty) bold('Address', co['billingAddress']);
  if (_str(co, 'billingState').isNotEmpty) {
    final code = _str(co, 'billingStateCode');
    bold('State', '${co['billingState']}${code.isEmpty ? '' : ' ($code)'}');
  }
  if (_str(co, 'billingPincode').isNotEmpty) bold('PIN', co['billingPincode']);
  if (!billNoOnTop && _str(c, 'receiptLabel').isNotEmpty) bold('Bill No', c['receiptLabel']);
  // Order No row commented out (2026-12-08, client requirement; web utils.js parity): a bill
  // shows its Bill No, a KOT/BOT its ticket number — never an order number alongside.
  // if (_str(c, 'orderNoLabel').isNotEmpty) bold('Order No', c['orderNoLabel']);
  if (_str(c, 'waiterName').isNotEmpty) bold('Waiter', c['waiterName']);
  if (_n(c['pax']) > 0) bold('Pax', _num(c['pax']));
  if (kot && _str(c, 'enteredByName').isNotEmpty) bold('Entered By', c['enteredByName']);
}

String _qtyOf(Map<String, dynamic> i, {bool zeroIsBlank = true}) {
  final uom = _str(i, 'selectedUom');
  final q = _n(i['quantity']);
  if (uom.isNotEmpty) return '${_num(q)} $uom';
  return q == 0 && zeroIsBlank ? '' : _num(q);
}

String? _happyHour(Map<String, dynamic> i) {
  final hh = happyHourFieldsOf(i);
  return isHappyHour(hh) ? happyHourNote(hh, _n(i['unitPrice'] ?? i['price'])) : null;
}

/// The same upi:// link the web puts in its Payment QR (BillReceiptDialog), or '' when it is not due.
String _paymentQr(Map<String, dynamic> r, Object? amount) {
  final upi = _str(r, 'paymentUpiId').trim();
  if (r['paymentQrEnabled'] != true || upi.isEmpty) return '';
  final payee = _str(r, 'name').isEmpty ? 'Restaurant' : _str(r, 'name');
  return 'upi://pay?pa=${Uri.encodeComponent(upi)}&pn=${Uri.encodeComponent(payee)}&am=${_fixed(amount)}&cu=INR';
}

void _payQr(_Doc d, String data) {
  if (data.isEmpty) return;
  d.qr(data);
  d.center('Scan to Pay via UPI', size: _small);
}

void _reviewQrs(_Doc d, Map<String, dynamic> r) {
  if (r['reviewQrEnabled'] == true && _str(r, 'reviewQrImage').trim().isNotEmpty) {
    d.logo(r['reviewQrImage']);
    d.center('Scan to Leave a Review', size: _small);
  }
  final link = _str(r, 'reviewQrLink').trim();
  if (r['reviewQrLinkEnabled'] == true && link.isNotEmpty) {
    d.qr(link);
    d.center('Scan to Leave a Review', size: _small);
  }
}

void _poweredBy(_Doc d) => d.center('POWERED BY SOFTYNEX', size: _small);

void _end(_Doc d) {
  d.space();
  d.center('— end of receipt —', size: _small);
}

void _due(_Doc d, String qr) {
  d.center('PAYMENT: BTC — SETTLEMENT PENDING', weight: _bold);
  d.stamp('DUE');
  d.space();
  d.center('Please settle the amount at earliest convenience.', size: _small);
  _payQr(d, qr);
}

void _splitLegs(_Doc d, Map<String, dynamic> c) {
  if (_str(c, 'paymentMethod') != 'split') return;
  for (final p in _maps(c['splitPayments'])) {
    d.row(paymentModeLabel(_str(p, 'method'), fallback: ''), 'Rs.${_money(p['amount'])}', size: _small);
  }
}

/// The compact KOT in text blocks, as the website sends it; its boxed stamp is the website's picture.
List<Block> _compactKotBlocks(Map<String, dynamic> c, Map<String, dynamic> restaurant, String serverUrl) {
  final k = compactKot(c, restaurant: restaurant);
  final d = _Doc(serverUrl);
  if (k.running) d.center('Running Table');
  d.center(k.stamp);
  d.center(k.numberLine);
  d.center(k.orderType, weight: _bold);
  d.center(k.station, weight: _bold);
  d.center(k.place, weight: _bold);
  if (k.copyLabel.isNotEmpty) {
    d.space();
    d.center('*** ${k.copyLabel} ***', weight: _bold);
  }
  d.rule();
  d.line('Entry By: ${k.enteredBy}');
  d.rule();
  d.pair('Item', 'Qty.', weight: _normal);
  for (final r in k.rows) {
    d.pair(r.item, r.qty, weight: _light);
    if (r.note.isNotEmpty) d.raw('   Note: ${_clean(r.note)}', size: _small, weight: _light);
  }
  d.rule();
  // The website has pictures for "KOT COPY" and "REPRINT" only; a BOT's stamp prints as text.
  if (k.reprint || k.footer == 'KOT COPY') {
    d.picture('$serverUrl/${k.reprint ? 'kot-stamp-reprint.png' : 'kot-stamp-copy.png'}', '*** ${k.footer} ***');
  } else {
    d.stamp(k.footer);
  }
  return d.done();
}

/// Online order copy: a port of the web buildOrderCopyHtml (tables/utils.js). Printed at accept, so it has
/// no bill number.
List<Block> _orderCopyBlocks(Map<String, dynamic> c, Map<String, dynamic> r, String serverUrl) {
  final d = _Doc(serverUrl);
  String money(Object? v) => 'Rs.${_money(v)}';
  void meta(String label, Object? value) {
    if (_clean(value).isNotEmpty) d.row(label, value, weight: _bold);
  }

  if (r['printLogoEnabled'] == true) d.logo(r['logo'], size: logoSizeMark(r));
  d.center(_str(r, 'name').toUpperCase(), size: _large, weight: _bold);
  for (final (key, label) in const [
    ('address', ''),
    ('city', ''),
    ('pin', 'PIN: '),
    ('stateName', 'State: '),
    ('tel', 'Tel: '),
    ('gstin', 'GSTIN: '),
    ('fssai', 'FSSAI: '),
  ]) {
    if (_str(r, key).isNotEmpty) d.center('$label${_str(r, key)}', size: _small);
  }
  d.rule();
  final id = _str(c, 'platformOrderId');
  d.center('From ${_str(c, 'platformName')}${id.isEmpty ? '' : ' [$id]'}', size: _large, weight: _bold);
  d.center(c['outletName'], size: _small);
  d.center('ORDER COPY', size: _small);
  d.rule();
  meta('Name', c['customerName']);
  meta('Phone', c['customerPhone']);
  meta('Date', [_str(c, 'dateStr'), _str(c, 'timeStr')].where((p) => p.isNotEmpty).join(' '));
  d.center(c['orderTypeLabel'], size: _large, weight: _bold);
  meta('Cashier', c['cashierName']);
  meta('Order No', c['orderNoLabel']);
  d.rule();

  final priced = c['whiteBill'] != true;
  final items = _maps(c['items']);
  if (priced) {
    d.pricedHeader('AMOUNT');
  } else {
    d.kitchenRow('ITEM', 'QTY', header: true);
  }
  d.rule();
  for (final i in items) {
    if (priced) {
      d.pricedItem(i['name'], _num(i['quantity']), _fixed(i['price']), _fixed(i['lineTotal']));
    } else {
      d.kitchenRow(_str(i, 'name'), _num(i['quantity']));
    }
    if (_str(i, 'note').isNotEmpty) d.note(i['note']);
  }
  d.rule();
  d.row('Total Qty', _num(items.fold<double>(0, (total, i) => total + _n(i['quantity']))));
  if (priced) {
    d.row('Sub Total', money(c['subtotal']));
    final vat = _n(c['vatAmount']), tax = _n(c['taxAmount']);
    if (vat > 0) {
      d.row(vatRowLabel(_str(c, 'taxLabel')), money(vat));
    } else if (c['gstRegistered'] == true && tax > 0) {
      d.row('CGST', money(tax / 2));
      d.row('SGST', money(tax / 2));
    }
    final roundOff = _n(c['roundOff']);
    if (roundOff.abs() >= 0.005) d.row('Round Off', '${roundOff > 0 ? '+' : ''}${_money(roundOff)}');
    d.rule(strong: true);
    d.row('Grand Total', 'Rs.${_num(c['grandTotalRounded'])}', size: _huge, weight: _bold);
  }
  d.rule(strong: true);
  d.center(c['orderCopyPayment'], weight: _bold);
  if (_str(c, 'customerNote').isNotEmpty) d.line('Customer Notes: ${c['customerNote']}', weight: _bold);
  d.rule();
  if (c['taxByPlatform'] == true) d.center('Tax to be paid under section 9(5) by ECO', size: _small);
  if (RegExp(r'^[A-Za-z0-9-]{4,30}$').hasMatch(id)) {
    d.space();
    d.barcode(id);
    d.center(id, size: _small);
  }
  d.center('Not a tax invoice', size: _small);
  d.center('Thanks', weight: _bold);
  _end(d);
  return d.done();
}

/// Blocks of a bill, estimate, paid receipt, due bill, white bill or kitchen ticket. [restaurant] is the
/// tenant's `printConfig`; [serverUrl] is where its pictures are served from.
List<Block> receiptBlocks(Map<String, dynamic> raw,
    {Map<String, dynamic> restaurant = const {}, String serverUrl = ''}) {
  final c = applyNicGstPrintSplit(raw);
  final type = _str(c, 'receiptType').isEmpty ? 'bill' : _str(c, 'receiptType');
  final isKot = type == 'kot' || type == 'latest-kot';
  final isWhite = c['whiteBill'] == true;
  if (isCompactKot(c)) return _compactKotBlocks(c, restaurant, serverUrl);
  if (type == 'order-copy') return _orderCopyBlocks(c, restaurant, serverUrl);
  if (!isKot && !isWhite && c['sectionBill'] is Map) return _sectionBlocks(c, restaurant, serverUrl);

  final isReprint = type == 'latest-kot';
  final isEstimate = type == 'estimate';
  final isDue = type == 'due';
  final isPaid = c['isPaid'] == true;
  final whiteRate = isWhite && c['whiteBillShowRate'] == true;
  final hideHsn = c['hideHsnOnBillEnabled'] == true || restaurant['hideHsnOnBillEnabled'] == true;
  final shortNames = c['kotShortNameEnabled'] == true || restaurant['kotShortNameEnabled'] == true;
  final items = isKot ? _maps(c['items']) : mergeBillLines(_maps(c['items']));
  final d = _Doc(serverUrl);

  if (isEstimate) d.center('** NOT FOR PAYMENT **', weight: _bold);

  // ── header ──
  final plain = isPlainBarBill(c, restaurant);
  if (plain) {
    d.center(plainBillTitle(c), size: _large, weight: _bold);
  } else {
    _header(d, restaurant);
  }
  if (_str(c, 'orderTypeLabel') == 'ROOM SERVICE') {
    d.rule();
    d.center('ROOM SERVICE', size: _roomService, weight: _bold);
    d.rule();
    if (_str(c, 'roomNumber').isNotEmpty) d.center('Room No: ${c['roomNumber']}', size: _small, weight: _bold);
  }
  // KOT / BOT: the bar's slip says so, and each carries its own ticket number (web order: heading,
  // number, station).
  if (isDue || isKot || isWhite) {
    d.center(isDue ? 'SETTLEMENT DUE' : isKot ? (_str(c, 'ticketKind') == 'BOT' ? 'BAR ORDER TICKET' : 'KITCHEN ORDER TICKET') : 'WHITE BILL', size: _small);
  }
  if (isKot && _str(c, 'ticketNo').isNotEmpty) d.center(_str(c, 'ticketNo'), size: _large, weight: _bold);
  if (isKot && _str(c, 'stationName').isNotEmpty) {
    d.center(_str(c, 'stationName').toUpperCase(), size: _huge, weight: _bold);
  }
  if (isReprint) d.center('*** REPRINT ***', size: _large, weight: _bold);
  if (_str(c, 'billCopyLabel').isNotEmpty) d.center('*** ${c['billCopyLabel']} ***', size: _large, weight: _bold);
  d.rule();

  _meta(d, c, kot: isKot, billNoOnTop: plain);
  d.rule();

  // ── items ──
  final priced = !isKot && !isWhite;
  final hasHsn = priced && !hideHsn && items.any((i) => _str(i, 'hsn').isNotEmpty);
  if (isKot || (isWhite && !whiteRate)) {
    d.kitchenRow('ITEM', 'QTY', header: true);
  } else {
    d.pricedHeader('TOTAL');
  }
  d.rule();
  for (final i in items) {
    final rateLabel = _str(i, 'rateLabel');
    if (isKot || isWhite) {
      final short = _str(i, 'shortName');
      final name = isKot && shortNames && short.isNotEmpty ? short : _str(i, 'name');
      if (whiteRate) {
        d.pricedItem(name, _qtyOf(i), _fixed(i['price']), '0.00');
      } else {
        d.kitchenRow(name, _qtyOf(i));
      }
      if (rateLabel.isNotEmpty) d.note(rateLabel);
    } else {
      final discounted = isDiscountLine(i);
      d.pricedItem(i['name'], _qtyOf(i), _fixed(i['price']), grossAmount(i).toStringAsFixed(2),
          hsn: hasHsn ? _str(i, 'hsn') : '', disc: discounted ? shownNote(i) : '');
      if (rateLabel.isNotEmpty) d.note(rateLabel);
      final offer = _happyHour(i);
      if (offer != null) d.note(offer);
      if (discounted) continue;
    }
    if (_str(i, 'note').isNotEmpty) d.note(i['note']);
  }

  // ── totals ──
  d.rule();
  if (priced) {
    final totals = billTotals(items, c['subtotal'], c['discountAmount']);
    d.row('Subtotal', 'Rs.${_money(totals.gross)}');
    final itemDisc = itemDiscountTotal(items);
    if (itemDisc > 0) d.row('Item Discount', '-Rs.${_money(itemDisc)}', size: _huge, weight: _bold);
    if (_n(c['discountAmount']) > 0) {
      final label = c['discountLabel'] == null ? 'Discount' : _str(c, 'discountLabel');
      d.row(label, '-Rs.${_money(c['discountAmount'])}', size: _huge, weight: _bold);
    }
    if (totals.discounted) d.row('Total', 'Rs.${_money(totals.total)}', size: _large, weight: _bold);
    if (_n(c['scPct']) > 0) d.row('Svc Chg(${_num(c['scPct'])}%)', 'Rs.${_money(c['serviceChargeAmt'])}');
    final vat = _n(c['vatAmount']), tax = _n(c['taxAmount']);
    if (vat > 0) d.row(vatRowLabel(_str(c, 'taxLabel')), 'Rs.${_money(vat)}');
    if (c['gstRegistered'] == true && !(vat > 0) && tax > 0) {
      final split = c['cgstAmount'] != null;
      final half = halfRateSuffix(_str(c, 'taxLabel'));
      d.row('CGST$half', 'Rs.${_money(split ? c['cgstAmount'] : tax / 2)}');
      d.row('SGST$half', 'Rs.${_money(split ? c['sgstAmount'] : tax / 2)}');
    }
    d.rule(strong: true);
    final roundOff = _n(c['roundOff']);
    final payable = c['finalAmountDecimals'] == true ? _money(c['grandTotalRounded']) : _num(c['grandTotalRounded']);
    if (roundOff.abs() >= 0.005) {
      d.row('GRAND TOTAL', 'Rs.${_money(c['grandTotal'])}', size: _huge, weight: _bold);
      d.row('Round Off', '${roundOff > 0 ? '+' : ''}${_money(roundOff)}', size: _small);
      d.rule(strong: true);
      d.row('Net Payable', 'Rs.$payable', size: _huge, weight: _bold);
    } else {
      d.row('GRAND TOTAL', 'Rs.$payable', size: _huge, weight: _bold);
    }
    final saved = raw['hideHappyHourSavings'] == true ? 0.0 : receiptHappyHourSavings(items);
    if (saved > 0) d.center('You saved Rs.${saved.toStringAsFixed(2)} (Happy Hour)', weight: _bold);
    d.rule();
  }

  // ── footer ──
  final payQr = !isPaid && !isKot && !isWhite && !isEstimate
      ? _paymentQr(restaurant, c['grandTotalRounded'])
      : '';
  if (isDue) {
    _due(d, payQr);
    if (!plain) _poweredBy(d);
  } else if (isPaid) {
    final method = _str(c, 'paymentMethod');
    d.center('PAYMENT: ${paymentModeLabel(method)}', weight: _bold);
    _splitLegs(d, c);
    String joined(List<String> parts) => parts.where((p) => p.isNotEmpty).join(' · ');
    String field(String map, String key, [String label = '']) {
      final v = _str(_map(c[map]), key);
      return v.isEmpty ? '' : '$label$v';
    }

    if (method == 'banktransfer' && field('bankTransferDetails', 'bankName').isNotEmpty) {
      d.center(joined([field('bankTransferDetails', 'bankName', 'Bank: '), field('bankTransferDetails', 'utrId', 'UTR: ')]),
          size: _small);
    }
    if (method == 'upi') d.center(joined([field('upiDetails', 'app'), field('upiDetails', 'transactionId', 'Txn: ')]), size: _small);
    if (method == 'card') {
      d.center(joined([field('cardDetails', 'cardNo', 'Card: '), field('cardDetails', 'utrId', 'UTR: ')]), size: _small);
    }
    d.stamp('PAID');
    d.space();
    d.center('Thank you for visiting!', size: _small);
    if (!plain) _reviewQrs(d, restaurant);
    if (!plain) _poweredBy(d);
  } else if (isWhite) {
    d.stamp('WHITE BILL');
    d.center('Prices not shown — for verification only', size: _small);
  } else if (isKot) {
    d.stamp(isReprint ? 'REPRINT' : '${_str(c, 'ticketKind').isEmpty ? 'KOT' : _str(c, 'ticketKind')} COPY');
  } else if (isEstimate) {
    d.stamp('ESTIMATE');
  } else {
    d.stamp('BILL COPY');
    _payQr(d, payQr);
  }
  _closing(d, plain ? const {} : restaurant, thanks: !isPaid && !isDue && !isKot && !isWhite);
  _end(d);
  return d.done();
}

/// Section-wise Bill (web sectionReceiptHtml.js): one block per Bill Section, then the Net Bill.
List<Block> _sectionBlocks(Map<String, dynamic> c, Map<String, dynamic> restaurant, String serverUrl) {
  final bill = _map(c['sectionBill']);
  final isPaid = c['isPaid'] == true;
  final isDue = c['receiptType'] == 'due';
  final isEstimate = c['receiptType'] == 'estimate';
  final hideHsn = c['hideHsnOnBillEnabled'] == true || restaurant['hideHsnOnBillEnabled'] == true;
  final d = _Doc(serverUrl);

  if (isEstimate) d.center('** NOT FOR PAYMENT **', weight: _bold);
  final plain = isPlainBarBill(c, restaurant);
  if (plain) {
    d.center(plainBillTitle(c), size: _large, weight: _bold);
  } else {
    _header(d, restaurant);
  }
  if (isDue) d.center('SETTLEMENT DUE', size: _small);
  if (_str(c, 'billCopyLabel').isNotEmpty) d.center('*** ${c['billCopyLabel']} ***', size: _large, weight: _bold);
  d.rule();
  _meta(d, c, kot: false, billNoOnTop: plain);
  d.rule();

  void signed(Object? v) {
    final n = _n(v);
    if (n.abs() >= 0.005) d.row('Round Off', '${n > 0 ? '+' : ''}${_money(n)}', size: _small);
  }

  for (final s in _maps(bill['sections'])) {
    final items = _maps(s['items']);
    final hasHsn = !hideHsn && items.any((i) => _str(i, 'hsn').isNotEmpty);
    d.center('# ${_str(s, 'name')} #', size: _large, weight: _bold);
    d.pricedHeader('AMT');
    d.rule();
    for (final i in items) {
      final discounted = isDiscountLine(i);
      d.pricedItem(i['name'], _qtyOf(i, zeroIsBlank: false), _money(i['price']), _money(grossAmount(i)),
          hsn: hasHsn ? _str(i, 'hsn') : '', disc: discounted ? shownNote(i) : '');
      if (_str(i, 'rateLabel').isNotEmpty) d.note(i['rateLabel']);
      final offer = _happyHour(i);
      if (offer != null) d.note(offer);
      if (!discounted && _str(i, 'note').isNotEmpty) d.note(i['note']);
    }
    d.rule();
    final itemDisc = itemDiscountTotal(items);
    d.row('Quantity: ${_num(s['quantity'])} Gross', _money(_n(s['gross']) + itemDisc));
    if (itemDisc > 0) d.row('Item Discount', _money(itemDisc), size: _huge, weight: _bold);
    if (_n(s['discount']) > 0) {
      d.row('Discount @ ${_fixed(s['discountPct'])}%', _money(s['discount']), size: _huge, weight: _bold);
    }
    d.row('Total', _money(s['taxable']), size: _large, weight: _bold);
    final taxes = _maps(s['taxes']);
    for (final t in taxes) {
      d.row('Add @ ${_fixed(t['rate'])}% ${_str(t, 'label')}', _money(t['amount']));
    }
    signed(s['roundOff']);
    d.row('${_str(s, 'name')} Bill', _money(s['total']), weight: _bold);
    d.rule();
  }

  if (_n(bill['serviceCharge']) > 0) {
    d.row(_n(bill['scPct']) > 0 ? 'Service Charge (${_num(bill['scPct'])}%)' : 'Service Charge',
        _money(bill['serviceCharge']));
  }
  signed(bill['roundOff']);
  d.rule(strong: true);
  d.row('NET BILL', 'Rs.${_money(bill['netBill'])}', size: _huge, weight: _bold);
  if (_str(bill, 'amountInWords').isNotEmpty) d.line('Rupees ${bill['amountInWords']} Only', size: _small);
  d.rule();

  // The payment QR is printed only when it asks for exactly the Net Bill.
  final matches = (_n(c['grandTotalRounded']) - _n(bill['netBill'])).abs() < 0.01;
  final payQr = matches && !isPaid && !isEstimate ? _paymentQr(restaurant, c['grandTotalRounded']) : '';
  if (isDue) {
    _due(d, payQr);
  } else if (isPaid) {
    d.center('PAYMENT: ${paymentModeLabel(_str(c, 'paymentMethod'))}', weight: _bold);
    _splitLegs(d, c);
    d.stamp('PAID');
    d.space();
    d.center('Thank you for visiting!', size: _small);
    if (!plain) _reviewQrs(d, restaurant);
  } else if (isEstimate) {
    d.stamp('ESTIMATE');
  } else {
    d.stamp('BILL COPY');
    _payQr(d, payQr);
  }
  if (!plain) _poweredBy(d);
  _closing(d, plain ? const {} : restaurant, thanks: !isPaid && !isDue);
  _end(d);
  return d.done();
}

/// A cancelled or transferred item slip (web `buildCancelledItemSlipHtml` / `buildTransferredItemSlipHtml`).
List<Block> slipBlocks(NoticeSlip slip, {String restaurantName = ''}) {
  final d = _Doc('');
  d.center(restaurantName.toUpperCase(), size: _large, weight: _bold);
  d.space();
  d.stamp(slip.stamp);
  d.rule();
  d.space();
  d.center(slip.itemName, size: _huge, weight: _bold);
  d.center('Qty: ${_num(slip.quantity)}', size: _large, weight: _bold);
  d.rule();
  final cancel = slip.stamp == 'ITEM CANCELLED';
  var reason = '';
  for (final (label, value) in slip.rows) {
    if (cancel && label == 'Reason') {
      reason = value;
      continue;
    }
    // The web always shows both tables of a transfer, and leaves out other empty lines.
    if (value.trim().isEmpty && label != 'From Table' && label != 'To Table') continue;
    d.row(label, value, weight: _bold);
  }
  if (cancel) {
    d.rule();
    d.line('Reason: $reason', size: _small);
    if (slip.footer.isNotEmpty) d.line(slip.footer, size: _small);
  } else if (slip.footer.isNotEmpty) {
    d.rule();
    d.line(slip.footer, size: _small);
  }
  return d.done();
}
