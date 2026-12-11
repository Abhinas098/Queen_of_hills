import '../billing/restaurant_tax.dart';
import 'package:intl/intl.dart';
import '../../features/tables/happy_hour.dart';
import 'compact_kot.dart';
import 'merge_bill_lines.dart';
import 'receipt_template.dart';
import 'section_bill.dart';

/// Web/server `happyHourSavings` over printed item maps (unitPrice ?? price, cancelled lines skipped).
double receiptHappyHourSavings(List<Map<String, dynamic>> items) {
  double n(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
  return happyHourSavings([
    for (final i in items)
      (
        hh: happyHourFieldsOf(i),
        unitPrice: n(i['unitPrice'] ?? i['price']),
        qty: n(i['quantity']),
        cancelled: i['status'] == 'cancelled',
      )
  ]);
}

/// One printable line (web: `orderItems` in BillReceiptDialog / buildPrintItems).
class ReceiptItem {
  final String name;
  final double quantity;
  final double price; // unit rate
  final String note;
  final String shortName;
  final String hsn;
  final String stationId;
  final String stationName;
  final String stationPrinter;
  final String selectedUom;
  final String rateLabel;
  /// Set when the line total is not rate × qty (a per-item discount: rate stays, total is reduced).
  final double? total;
  /// The money and percentage of a discount on this item alone; 0 = none.
  final double itemDiscAmt;
  final double itemDiscPct;
  /// Happy Hour fields of an offer line (happyHourOffers, regularPrice, happyHourBuyGet) — the
  /// renderers print "Happy Hour (normal Rs.x)" under it and "You saved" in the totals. Empty = normal.
  final Map<String, dynamic> happyHour;
  /// Menu item id — the Section-wise Bill groups lines by their menu category (web buildPrintItems).
  final String itemId;
  final bool isOpenItem;
  final String category;
  const ReceiptItem({
    required this.name,
    required this.quantity,
    this.price = 0,
    this.note = '',
    this.shortName = '',
    this.hsn = '',
    this.stationId = '',
    this.stationName = '',
    this.stationPrinter = '',
    this.selectedUom = '',
    this.rateLabel = '',
    this.total,
    this.itemDiscAmt = 0,
    this.itemDiscPct = 0,
    this.happyHour = const {},
    this.itemId = '',
    this.isOpenItem = false,
    this.category = '',
  });

  double get lineTotal => total ?? price * quantity;

  bool get isHappyHourLine => isHappyHour(happyHour);

  Map<String, dynamic> toJson() => {
        'name': name,
        'quantity': quantity,
        'price': price,
        'lineTotal': lineTotal,
        if (itemDiscAmt > 0) ...{'itemDiscAmt': itemDiscAmt, 'itemDiscPct': itemDiscPct},
        if (itemId.isNotEmpty) 'itemId': itemId,
        if (isOpenItem) 'isOpenItem': true,
        if (isOpenItem && category.isNotEmpty) 'category': category,
        if (happyHour.isNotEmpty) ...{...happyHour, 'unitPrice': price},
        if (note.isNotEmpty) 'note': note,
        if (shortName.isNotEmpty) 'shortName': shortName,
        if (hsn.isNotEmpty) 'hsn': hsn,
        if (selectedUom.isNotEmpty) 'selectedUom': selectedUom,
        if (rateLabel.isNotEmpty) 'rateLabel': rateLabel,
        if (stationId.isNotEmpty)
          'kotStation': {'_id': stationId, 'name': stationName, 'printerName': stationPrinter},
      };
}

/// "#ORD-D1/001" style order label — web BillReceiptDialog `orderNoLabel`.
String orderNoLabel(String orderNo, {String tableCode = ''}) {
  final raw = orderNo.isEmpty ? '0001' : orderNo;
  if (raw.contains('/')) return '#$raw';
  final prefix = tableCode.replaceAll(RegExp(r'\s+'), '').isEmpty ? 'ORD' : tableCode.replaceAll(RegExp(r'\s+'), '');
  final digits = raw.replaceAll(RegExp(r'[^0-9]'), '');
  final suffix = digits.length >= 4 ? digits.substring(digits.length - 4) : (digits.isEmpty ? raw : digits);
  return '#ORD-$prefix/$suffix';
}

/// Time as the web prints it (`toLocaleTimeString('en-IN')`): "02:30 pm".
String printClock(DateTime t) => DateFormat('hh:mm a').format(t).toLowerCase();

String _orderTypeUpper(String t) {
  switch (t) {
    case 'dine-in':
      return 'DINE-IN';
    case 'bar':
      return 'BAR';
    case 'take-away':
      return 'TAKE AWAY';
    case 'room-service':
      return 'ROOM SERVICE';
  }
  return 'DELIVERY';
}

/// KOT ticket. `reprint` → receiptType `latest-kot` (a copy of items already sent), else `kot`.
Map<String, dynamic> kotReceipt({
  required String tableName,
  required String orderNo,
  required String orderType,
  required List<ReceiptItem> items,
  String tableCode = '',
  String waiterName = '',
  int pax = 0,
  String enteredByName = '',
  String roomNumber = '',
  bool reprint = false,
  List<String> mergedTableNames = const [],
  /// The same ticket with each combo part under its own station (web `stationItems`), used when a
  /// counter splits the KOT between kitchen printers. Null = [items].
  List<ReceiptItem>? stationItems,
  /// Compact KOT (Tenant.compactKotEnabled): its number, and whether the table already had a KOT.
  String? compactKotNo,
  bool kotRunning = false,
}) {
  final now = DateTime.now();
  return {
    if (mergedTableNames.isNotEmpty) 'mergedTableNames': mergedTableNames,
    if (stationItems != null) 'stationItems': [for (final i in stationItems) i.toJson()],
    if (compactKotNo != null) ...{'compactKot': true, 'compactKotNo': compactKotNo, 'kotRunning': kotRunning},
    'tableName': tableName,
    'orderNoLabel': orderNoLabel(orderNo, tableCode: tableCode),
    'orderTypeLabel': _orderTypeUpper(orderType),
    'dateStr': DateFormat('dd/MM/yyyy').format(now),
    'timeStr': printClock(now),
    'items': [for (final i in items) i.toJson()],
    'receiptType': reprint ? 'latest-kot' : 'kot',
    'waiterName': waiterName,
    'pax': pax,
    'enteredByName': enteredByName,
    if (roomNumber.isNotEmpty) 'roomNumber': roomNumber,
  };
}

/// Customer bill / estimate / paid receipt (web `buildPrintConfig` in ProcessPaymentDialog).
/// [receiptType]: `estimate` | `bill` | `paid`.
Map<String, dynamic> billReceipt({
  required String tableName,
  required String orderNo,
  required String orderType,
  required List<ReceiptItem> items,
  required double subtotal,
  required double grandTotal,
  required double grandTotalRounded,
  required double roundOff,
  String tableCode = '',
  String receiptLabel = '',
  String receiptType = 'bill',
  bool isPaid = false,
  double taxAmount = 0,
  String taxLabel = '',
  double vatAmount = 0,
  double cgstAmount = 0,
  double sgstAmount = 0,
  double discountAmount = 0,
  String discountLabel = 'Discount',
  double serviceChargeAmt = 0,
  double scPct = 0,
  String paymentMethod = '',
  List<Map<String, dynamic>> splitPayments = const [],
  Map<String, dynamic>? bankTransferDetails,
  Map<String, dynamic>? upiDetails,
  Map<String, dynamic>? cardDetails,
  String customerName = '',
  String customerPhone = '',
  Map<String, dynamic>? companyBillDetails,
  String waiterName = '',
  int pax = 0,
  String enteredByName = '',
  bool gstRegistered = false,
  bool whiteBill = false,
  bool whiteBillShowRate = false,
  List<String> mergedTableNames = const [],
  String roomNumber = '',
  /// Split Bill (web) prints the final whole-rupee amount as "315.00".
  bool finalAmountDecimals = false,
  /// 'ORIGINAL' / 'DUPLICATE' (Tenant.billCopyMarkEnabled), '' = no mark. See bill_copy.dart.
  String billCopyLabel = '',
}) {
  final now = DateTime.now();
  return {
    'tableName': tableName,
    'orderNoLabel': orderNoLabel(orderNo, tableCode: tableCode),
    'orderTypeLabel': _orderTypeUpper(orderType),
    'dateStr': DateFormat('dd/MM/yyyy').format(now),
    'timeStr': printClock(now),
    'items': [for (final i in items) i.toJson()],
    'subtotal': subtotal,
    'taxAmount': taxAmount,
    if (taxLabel.isNotEmpty) 'taxLabel': taxLabel,
    'gstRegistered': gstRegistered,
    if (vatAmount > 0) 'vatAmount': vatAmount,
    if (cgstAmount > 0) 'cgstAmount': cgstAmount,
    if (cgstAmount > 0) 'sgstAmount': sgstAmount,
    'discountAmount': discountAmount,
    'discountLabel': discountLabel,
    'serviceChargeAmt': serviceChargeAmt,
    'scPct': scPct,
    'grandTotal': grandTotal,
    'grandTotalRounded': grandTotalRounded,
    'roundOff': roundOff,
    'isPaid': isPaid,
    'receiptType': receiptType,
    'receiptLabel': receiptLabel,
    'paymentMethod': paymentMethod,
    if (splitPayments.isNotEmpty) 'splitPayments': splitPayments,
    if (bankTransferDetails != null) 'bankTransferDetails': bankTransferDetails,
    if (upiDetails != null) 'upiDetails': upiDetails,
    if (cardDetails != null) 'cardDetails': cardDetails,
    'customerName': customerName,
    'customerPhone': customerPhone,
    if (companyBillDetails != null) 'companyBillDetails': companyBillDetails,
    'waiterName': waiterName,
    'pax': pax,
    'enteredByName': enteredByName,
    if (whiteBill) 'whiteBill': true,
    if (whiteBill && whiteBillShowRate) 'whiteBillShowRate': true,
    if (mergedTableNames.isNotEmpty) 'mergedTableNames': mergedTableNames,
    if (roomNumber.isNotEmpty) 'roomNumber': roomNumber,
    if (finalAmountDecimals) 'finalAmountDecimals': true,
    if (billCopyLabel.isNotEmpty) 'billCopyLabel': billCopyLabel,
  };
}

/// Port of web `applyNicGstPrintSplit` (tables/utils.js): the printed CGST/SGST are rounded PER ITEM
/// as NIC e-invoice / Tally do, and Round Off absorbs the paisa. Net Payable never changes. Returns
/// the config untouched for anything but a plain 5% GST bill (VAT, service charge, non-GST, drift).
Map<String, dynamic> applyNicGstPrintSplit(Map<String, dynamic> c) {
  double n(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
  double r2(double v) => double.parse(v.toStringAsFixed(2));
  if (c['_nicGstSplit'] == true) return c;
  final taxAmount = n(c['taxAmount']);
  if (c['gstRegistered'] != true || n(c['vatAmount']) > 0 || n(c['serviceChargeAmt']) > 0 || !(taxAmount > 0)) {
    return c;
  }
  final lines = [for (final i in (c['items'] as List? ?? const [])) r2(n((i as Map)['lineTotal']))]
      .where((v) => v > 0)
      .toList();
  final rawTotal = lines.fold<double>(0, (s, v) => s + v);
  final netBasis = r2(n(c['grandTotal']) - taxAmount);
  if (!(rawTotal > 0) || !(netBasis > 0)) return c;
  final cgst = r2(lines.fold<double>(0, (s, line) => s + r2(r2(line / rawTotal * netBasis) * 0.025)));
  if ((cgst * 2 - taxAmount).abs() > 0.02 + lines.length * 0.01) return c;
  final rounded = n(c['grandTotalRounded']);
  final finalAmount = rounded != 0 ? rounded : n(c['grandTotal']).roundToDouble();
  final grandTotal = r2(netBasis + cgst * 2);
  return {
    ...c,
    'cgstAmount': cgst,
    'sgstAmount': cgst,
    'grandTotal': grandTotal,
    'grandTotalRounded': finalAmount,
    'roundOff': r2(finalAmount - grandTotal),
    '_nicGstSplit': true,
  };
}

/// Word-wraps [text] to [width] columns (hard-cuts a single over-long word) — same as the server's
/// `wrapText` in buildEscposBuffer.js.
List<String> _wrap(String text, int width) {
  final lines = <String>[];
  var cur = '';
  for (final word in text.split(' ')) {
    final w = word.length > width ? word.substring(0, width) : word;
    if (cur.isEmpty) {
      cur = w;
    } else if (cur.length + 1 + w.length <= width) {
      cur += ' $w';
    } else {
      lines.add(cur);
      cur = w;
    }
  }
  if (cur.isNotEmpty) lines.add(cur);
  return lines.isEmpty ? [''] : lines;
}

/// Hard-wraps any line longer than [width] (the section-bill block is laid out for 42 columns).
String _fitColumns(String text, int width) {
  if (width >= 42) return text;
  final out = <String>[];
  for (final line in text.split('\n')) {
    var l = line;
    while (l.length > width) {
      out.add(l.substring(0, width));
      l = l.substring(width);
    }
    out.add(l);
  }
  return out.join('\n');
}

/// "PAYMENT: …" label — web `paymentMethodPrintLabel` / server `buildEscposBuffer`.
String paymentModeLabel(String method, {String fallback = 'cash'}) {
  final m = method.isEmpty ? fallback : method;
  switch (m.toLowerCase()) {
    case 'banktransfer':
      return 'BANK TRANSFER';
    case 'hoadvance':
      return 'HO ADVANCE';
    case 'onaccount':
      return 'ON ACCOUNT';
  }
  return m.toUpperCase();
}

/// Plain-text rendering of a receipt: a line-for-line port of the server's `buildEscposBuffer.js`
/// (which is also what the web thermal HTML template mirrors), 42 columns = one 80 mm roll. The
/// on-screen preview, the Download PDF and the Print dialog all use this one text, so they match the
/// receipt the thermal printer produces. [restaurant] is the tenant's `printConfig` (header block,
/// tagline, hide-HSN flag).
String receiptToText(Map<String, dynamic> raw, {Map<String, dynamic> restaurant = const {}, int columns = 42}) {
  if (isCompactKot(raw)) return compactKotText(raw, restaurant: restaurant, columns: columns);
  final c = applyNicGstPrintSplit(raw);
  final w = columns; // 42 = 80 mm roll (the original layout), 32 = 58 mm roll
  final half = w ~/ 2;
  final nameW = w - 6;
  String center(String s) => s.length >= w ? s : ' ' * ((w - s.length) ~/ 2) + s;
  String col(String l, String r) => l + ' ' * (l.length + r.length >= w ? 1 : w - l.length - r.length) + r;
  String money(num v) => v.toStringAsFixed(2);
  String rs(num v) => 'Rs.${money(v)}';
  String str(String k) => (c[k] ?? '').toString();
  String rstr(String k) => (restaurant[k] ?? '').toString().trim();
  num numOf(Object? v) => v is num ? v : (num.tryParse('${v ?? ''}') ?? 0);
  String whole(num v) => v == v.roundToDouble() ? v.round().toString() : v.toString();
  final line = '-' * w;

  final type = str('receiptType').isEmpty ? 'bill' : str('receiptType');
  final isKot = type == 'kot' || type == 'latest-kot';
  final isKotReprint = type == 'latest-kot';
  final isEstimate = type == 'estimate';
  final isDue = type == 'due';
  final isPaid = c['isPaid'] == true;
  final isWhite = c['whiteBill'] == true;
  final isWhiteRate = isWhite && c['whiteBillShowRate'] == true;
  final hideHsn = c['hideHsnOnBillEnabled'] == true || restaurant['hideHsnOnBillEnabled'] == true;
  final shortNameOn = c['kotShortNameEnabled'] == true || restaurant['kotShortNameEnabled'] == true;
  final b = StringBuffer();

  // ── header ──
  final plain = isPlainBarBill(c, restaurant);
  if (plain && plainBillTitle(c).isNotEmpty) b.writeln(center(plainBillTitle(c)));
  if (!plain && rstr('name').isNotEmpty) b.writeln(center(rstr('name').toUpperCase()));
  for (final l in plain ? const <String>[] : headerLines(restaurant)) {
    for (final part in l.split('\n')) {
      for (final wrapped in _wrap(part.trim(), w)) {
        if (wrapped.isNotEmpty) b.writeln(center(wrapped));
      }
    }
  }

  if (str('orderTypeLabel') == 'ROOM SERVICE') {
    b.writeln(line);
    b.writeln(center('ROOM SERVICE'));
    if (str('roomNumber').isNotEmpty) b.writeln(center('Room No: ${str('roomNumber')}'));
  }
  // KOT / BOT: the bar's slip says so, and each carries its own ticket number.
  if (isDue || isKot || isWhite) {
    b.writeln(center(isDue ? 'SETTLEMENT DUE' : isKot ? (str('ticketKind') == 'BOT' ? 'BAR ORDER TICKET' : 'KITCHEN ORDER TICKET') : 'WHITE BILL'));
  }
  if (isKot && str('ticketNo').isNotEmpty) b.writeln(center(str('ticketNo')));
  if (isKotReprint) b.writeln(center('*** REPRINT ***'));
  // Original/Duplicate mark (Tenant.billCopyMarkEnabled) — decided by the caller, printed as sent.
  if (str('billCopyLabel').isNotEmpty) b.writeln(center('*** ${str('billCopyLabel')} ***'));
  if (isEstimate) {
    b.writeln();
    b.writeln(center('** NOT FOR PAYMENT **'));
  }

  // ── meta ── Time+Date · Table · Name+Phone · Company · GSTIN · Address · Bill No · Order No …
  b.writeln(line);
  final time = str('timeStr'), date = str('dateStr');
  if (time.isNotEmpty && date.isNotEmpty) {
    b.writeln('Time: $time'.padRight(half) + 'Date: $date'.padLeft(w - half));
  } else if (time.isNotEmpty) {
    b.writeln(col('Time', time));
  } else if (date.isNotEmpty) {
    b.writeln(col('Date', date));
  }
  final merged = [for (final t in (c['mergedTableNames'] as List? ?? const [])) '$t'];
  final tableText = merged.isEmpty ? str('tableName') : '${str('tableName')} + ${merged.join(', ')}';
  if (tableText.isNotEmpty) b.writeln(col('Table', tableText));
  final name = str('customerName'), phone = str('customerPhone');
  if (name.isNotEmpty && phone.isNotEmpty) {
    final n = name.length > half - 7 ? name.substring(0, half - 7) : name;
    b.writeln('Name: $n'.padRight(half) + 'Ph: $phone'.padLeft(w - half));
  } else if (name.isNotEmpty) {
    b.writeln(col('Name', name));
  } else if (phone.isNotEmpty) {
    b.writeln(col('Phone', phone));
  }
  final cbd = c['companyBillDetails'];
  if (cbd is Map && cbd['enabled'] == true) {
    String cb(String k) => (cbd[k] ?? '').toString();
    if (cb('companyName').isNotEmpty) b.writeln(col('Company', cb('companyName')));
    if (cb('gstin').isNotEmpty) b.writeln(col('GSTIN', cb('gstin')));
    if (cb('billingAddress').isNotEmpty) {
      final a = cb('billingAddress');
      b.writeln('Addr: ${a.length > nameW ? a.substring(0, nameW) : a}');
    }
    // Web preview / browser print also lists the company's State and PIN.
    if (cb('billingState').isNotEmpty) {
      final code = cb('billingStateCode');
      b.writeln(col('State', '${cb('billingState')}${code.isEmpty ? '' : ' ($code)'}'));
    }
    if (cb('billingPincode').isNotEmpty) b.writeln(col('PIN', cb('billingPincode')));
  }
  if (!plain && str('receiptLabel').isNotEmpty) b.writeln(col('Bill No', str('receiptLabel')));
  // Order No row commented out (2026-12-08, client requirement; web parity): only the
  // document's own number prints (Bill No / KOT-BOT ticket number).
  // if (str('orderNoLabel').isNotEmpty) b.writeln(col('Order No', str('orderNoLabel')));
  if (str('waiterName').isNotEmpty) b.writeln(col('Waiter', str('waiterName')));
  if (numOf(c['pax']) > 0) b.writeln(col('Pax', whole(numOf(c['pax']))));
  if (isKot && str('enteredByName').isNotEmpty) b.writeln(col('Entered By', str('enteredByName')));
  b.writeln(line);

  // ── items ──
  final saleLines = [
    for (final raw in (c['items'] as List? ?? const [])) Map<String, dynamic>.from(raw as Map)
  ];
  // A bill joins the same sale of several KOTs; a kitchen ticket never does.
  final items = isKot ? saleLines : mergeBillLines(saleLines);
  String qtyOf(Map<String, dynamic> i) {
    final q = numOf(i['quantity']);
    final s = q == 0 ? '1' : whole(q);
    final uom = (i['selectedUom'] ?? '').toString();
    return uom.isEmpty ? s : '$s$uom';
  }

  // Section-wise Bill: the sections and the NET BILL replace the item list and the totals.
  final sectionMode = !isKot && !isWhite && c['sectionBill'] is Map;
  if (sectionMode) {
    b.write(_fitColumns(sectionBlockText(Map<String, dynamic>.from(c['sectionBill'] as Map), hideHsn: hideHsn), w));
  } else if (isKot || (isWhite && !isWhiteRate)) {
    b.writeln('ITEM'.padRight(nameW) + 'QTY'.padLeft(6));
    b.writeln(line);
    for (final i in items) {
      final short = (i['shortName'] ?? '').toString();
      final nameLines = _wrap(isKot && shortNameOn && short.isNotEmpty ? short : '${i['name']}', nameW);
      for (var k = 0; k < nameLines.length - 1; k++) {
        b.writeln(nameLines[k]);
      }
      b.writeln(nameLines.last.padRight(nameW) + qtyOf(i).padLeft(6));
      if ((i['rateLabel'] ?? '').toString().isNotEmpty) b.writeln('  (${i['rateLabel']})');
      if ((i['note'] ?? '').toString().isNotEmpty) b.writeln('  >> ${i['note']}');
    }
  } else {
    final hasUom = items.any((i) => (i['selectedUom'] ?? '').toString().isNotEmpty);
    final narrow = w < 42;
    final nw = narrow ? (hasUom ? 10 : 12) : (hasUom ? 18 : 20);
    final qw = narrow ? (hasUom ? 6 : 4) : (hasUom ? 7 : 4);
    final rw = narrow ? 7 : (hasUom ? 7 : 8);
    final tw = narrow ? w - nw - qw - rw : 10;
    b.writeln('ITEM'.padRight(nw) + 'QTY'.padLeft(qw) + 'RATE'.padLeft(rw) + 'TOTAL'.padLeft(tw));
    b.writeln(line);
    for (final i in items) {
      final nameLines = _wrap('${i['name']}', nw);
      final total = isWhiteRate ? 0 : grossAmount(i);
      for (var k = 0; k < nameLines.length - 1; k++) {
        b.writeln(nameLines[k]);
      }
      b.writeln(nameLines.last.padRight(nw) +
          qtyOf(i).padLeft(qw) +
          money(numOf(i['price'])).padLeft(rw) +
          money(total).padLeft(tw));
      if ((i['hsn'] ?? '').toString().isNotEmpty && !hideHsn && !isWhite) b.writeln('  HSN: ${i['hsn']}');
      if ((i['rateLabel'] ?? '').toString().isNotEmpty) b.writeln('  (${i['rateLabel']})');
      final hh = happyHourFieldsOf(i);
      if (!isWhite && isHappyHour(hh)) b.writeln('  ${happyHourNote(hh, numOf(i['unitPrice'] ?? i['price']).toDouble())}');
      final note = isWhite ? (i['note'] ?? '').toString() : shownNote(i);
      if (note.isNotEmpty) b.writeln('  * $note');
    }
  }
  if (!sectionMode) b.writeln(line);

  // ── totals ──
  if (!isKot && !isWhite && !sectionMode) {
    final totals = billTotals(items, c['subtotal'], c['discountAmount']);
    b.writeln(col('Subtotal', rs(totals.gross)));
    final itemDisc = itemDiscountTotal(items);
    if (itemDisc > 0) b.writeln(col('Item Discount', '-${rs(itemDisc)}'));
    if (numOf(c['discountAmount']) > 0) {
      b.writeln(col(str('discountLabel').isEmpty ? 'Discount' : str('discountLabel'),
          '-${rs(numOf(c['discountAmount']))}'));
    }
    if (totals.discounted) b.writeln(col('Total', rs(totals.total)));
    if (numOf(c['scPct']) > 0) {
      b.writeln(col('Svc Chg(${whole(numOf(c['scPct']))}%)', rs(numOf(c['serviceChargeAmt']))));
    }
    if (numOf(c['vatAmount']) > 0) b.writeln(col(vatRowLabel(str('taxLabel')), rs(numOf(c['vatAmount']))));
    if (c['gstRegistered'] == true) {
      if (numOf(c['cgstAmount']) > 0) {
        final half = halfRateSuffix(str('taxLabel'));
        b.writeln(col('CGST$half', rs(numOf(c['cgstAmount']))));
        final sgst = numOf(c['sgstAmount']) > 0 ? numOf(c['sgstAmount']) : numOf(c['cgstAmount']);
        b.writeln(col('SGST$half', rs(sgst)));
      } else if (numOf(c['vatAmount']) == 0 && numOf(c['taxAmount']) > 0) {
        b.writeln(col(str('taxLabel').isEmpty ? 'GST (5%)' : str('taxLabel'), rs(numOf(c['taxAmount']))));
      }
    }
    b.writeln(line);
    final roundOff = numOf(c['roundOff']);
    final hasRound = roundOff.abs() >= 0.005;
    final rounded = numOf(c['grandTotalRounded']) != 0
        ? numOf(c['grandTotalRounded'])
        : numOf(c['grandTotal']).roundToDouble();
    final finalText = c['finalAmountDecimals'] == true ? money(rounded) : whole(rounded);
    b.writeln(col('GRAND TOTAL', hasRound ? rs(numOf(c['grandTotal'])) : 'Rs.$finalText'));
    if (hasRound) {
      b.writeln(col('Round Off', '${roundOff > 0 ? '+' : ''}${money(roundOff)}'));
      b.writeln(line);
      b.writeln(col('Net Payable', 'Rs.$finalText'));
    }
    final saved = c['hideHappyHourSavings'] == true ? 0.0 : receiptHappyHourSavings(items);
    if (saved > 0) b.writeln(col('You saved (Happy Hour)', rs(saved)));
    b.writeln(line);
  }

  // ── footer ──
  if (isKot) {
    b.writeln(center(isKotReprint ? '[ REPRINT ]' : '[ ${str('ticketKind').isEmpty ? 'KOT' : str('ticketKind')} COPY ]'));
  } else if (isDue) {
    b.writeln(center('PAYMENT: BTC - SETTLEMENT PENDING'));
    b.writeln();
    b.writeln(center('[ DUE ]'));
    // Web's due footer (utils.js buildThermalReceiptHtml / BillReceiptDialog).
    for (final l in _wrap('Please settle the amount at earliest convenience.', w)) {
      b.writeln(center(l));
    }
    if (!plain) b.writeln(center('POWERED BY SOFTYNEX'));
  } else if (isPaid) {
    final method = str('paymentMethod');
    b.writeln(center('PAYMENT: ${paymentModeLabel(method)}'));
    final legs = c['splitPayments'];
    if (method == 'split' && legs is List && legs.isNotEmpty) {
      for (final p in legs) {
        final m = (p is Map ? p['method'] : '') ?? '';
        b.writeln(col(paymentModeLabel(m.toString(), fallback: ''), rs(numOf(p is Map ? p['amount'] : 0))));
      }
    }
    String d(String key, String k) => ((c[key] is Map ? (c[key] as Map)[k] : '') ?? '').toString();
    if (method == 'banktransfer' && d('bankTransferDetails', 'bankName').isNotEmpty) {
      final utr = d('bankTransferDetails', 'utrId');
      b.writeln(center('Bank: ${d('bankTransferDetails', 'bankName')}${utr.isNotEmpty ? ' UTR: $utr' : ''}'));
    }
    if (method == 'upi' && (d('upiDetails', 'app').isNotEmpty || d('upiDetails', 'transactionId').isNotEmpty)) {
      final app = d('upiDetails', 'app'), txn = d('upiDetails', 'transactionId');
      b.writeln(center('$app${app.isNotEmpty && txn.isNotEmpty ? ' ' : ''}${txn.isNotEmpty ? 'Txn: $txn' : ''}'));
    }
    if (method == 'card' && (d('cardDetails', 'cardNo').isNotEmpty || d('cardDetails', 'utrId').isNotEmpty)) {
      final no = d('cardDetails', 'cardNo'), utr = d('cardDetails', 'utrId');
      b.writeln(center('${no.isNotEmpty ? 'Card: $no' : ''}${no.isNotEmpty && utr.isNotEmpty ? ' ' : ''}${utr.isNotEmpty ? 'UTR: $utr' : ''}'));
    }
    b.writeln();
    b.writeln(center('[ PAID ]'));
    b.writeln(center('Thank you for visiting!'));
    if (!plain) b.writeln(center('POWERED BY SOFTYNEX'));
  } else if (isWhite) {
    b.writeln(center('[ WHITE BILL ]'));
    b.writeln(center('Prices not shown - for verification only'));
  } else if (isEstimate) {
    b.writeln(center('[ ESTIMATE ]'));
    b.writeln();
    b.writeln(center('** NOT FOR PAYMENT **'));
  } else {
    b.writeln(center('[ BILL COPY ]'));
  }
  b.writeln();
  if (!isPaid && !isDue && !isKot && !isWhite) b.writeln(center('Thank You, Visit Again'));
  if (!plain && endLine(restaurant).isNotEmpty) b.writeln(center(endLine(restaurant)));
  b.writeln(center('-- end of receipt --'));
  return b.toString();
}
