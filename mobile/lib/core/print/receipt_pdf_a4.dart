import '../billing/restaurant_tax.dart';
import 'dart:convert';
import 'dart:typed_data';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'receipt_pdf.dart';
import 'receipt_builder.dart';
import 'receipt_template.dart';
import 'merge_bill_lines.dart';
import '../../features/tables/happy_hour.dart';

// A4 tax invoice — port of web `buildA4PageHtml` (tables/utils.js): header, TAX INVOICE bar, BILL
// DETAILS grid, CHARGES table (HSN column only when an item has one and it is not hidden), totals,
// status badge, payment detail line, e-invoice block, signature boxes. Same config map as the
// thermal receipt, so one reprint config feeds both. Rows that do not apply are absent, not zeroed.

String _latin(String s) => s.replaceAllMapped(RegExp(r'[^\x00-\xFF]'), (m) => m[0] == '₹' ? 'Rs.' : '?');

String _payLabel(String m) {
  switch (m.toLowerCase()) {
    case 'banktransfer':
      return 'BANK TRANSFER';
    case 'check':
      return 'CHEQUE';
    case 'hoadvance':
      return 'HO ADVANCE';
    case 'onaccount':
      return 'ON ACCOUNT';
  }
  return m.isEmpty ? 'CASH' : m.toUpperCase();
}

String _qty(Object? v) {
  final n = v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
  return n == n.roundToDouble() ? n.round().toString() : n.toString();
}

double _n(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
String _money(double v) => 'Rs.${v.toStringAsFixed(2)}';

/// Web `printA4ReceiptsInBrowser` (Split Bill → Print All / Reprint as A4): every bill in ONE PDF /
/// one print job, each starting on its own page.
Future<Uint8List> buildA4ReceiptsPdf(List<Map<String, dynamic>> configs,
    {Map<String, dynamic> restaurant = const {},
    Future<Uint8List?> Function(String url)? loadImage}) async {
  final doc = pw.Document(title: configs.length == 1 ? receiptTitle(configs.first) : 'Split Bills');
  for (final c in configs) {
    await buildA4ReceiptPdf(c, restaurant: restaurant, loadImage: loadImage, into: doc);
  }
  return doc.save();
}

/// [into]: add this bill's pages to an existing document (see [buildA4ReceiptsPdf]) — the bytes
/// returned are then empty; the caller saves the shared document.
Future<Uint8List> buildA4ReceiptPdf(Map<String, dynamic> raw,
    {Map<String, dynamic> restaurant = const {},
    int copies = 1,
    Future<Uint8List?> Function(String url)? loadImage,
    pw.Document? into}) async {
  final c = applyNicGstPrintSplit(raw);
  String str(String k) => (c[k] ?? '').toString().trim();
  String rstr(String k) => (restaurant[k] ?? '').toString().trim();
  Map<String, dynamic>? mapOf(String k) => c[k] is Map ? Map<String, dynamic>.from(c[k] as Map) : null;

  final type = str('receiptType').isEmpty ? 'bill' : str('receiptType');
  final isKot = type == 'kot' || type == 'latest-kot';
  final isKotReprint = type == 'latest-kot';
  final isEstimate = type == 'estimate';
  final isDue = type == 'due';
  final isWhite = c['whiteBill'] == true;
  final whiteRate = isWhite && c['whiteBillShowRate'] == true;
  final isPaid = c['isPaid'] == true;
  final gstRegistered = c['gstRegistered'] == true;
  final hideHsn = c['hideHsnOnBillEnabled'] == true || restaurant['hideHsnOnBillEnabled'] == true;
  final saleLines = [
    for (final i in (c['items'] as List? ?? const []))
      if (i is Map) Map<String, dynamic>.from(i)
  ];
  final items = isKot ? saleLines : mergeBillLines(saleLines);
  final simple = isKot || (isWhite && !whiteRate);
  final hasHsn = !isWhite && !isKot && !hideHsn && items.any((i) => (i['hsn'] ?? '').toString().isNotEmpty);
  final pm = str('paymentMethod');
  final company = mapOf('companyBillDetails');
  final stay = mapOf('stayDetails');

  final badgeText = isDue
      ? 'BTC - SETTLEMENT PENDING'
      : isWhite
          ? 'WHITE BILL - NO CHARGE'
          : isEstimate
              ? 'ESTIMATE - NOT A FINAL BILL'
              : isPaid
                  ? 'PAID - ${_payLabel(pm)}'
                  : isKot
                      ? (isKotReprint ? 'REPRINT' : 'KOT COPY')
                      : 'BILL';

  final merged = [for (final m in (c['mergedTableNames'] as List? ?? const [])) m.toString()];
  // Callers may already have joined the merged names into tableName ("IN 1+IN 2") — never list one twice.
  final named = str('tableName').split('+').map((s) => s.trim()).toSet();
  final extra = merged.where((m) => !named.contains(m.trim())).toList();
  final tableDisplay = extra.isEmpty ? str('tableName') : '${str('tableName')} + ${extra.join(', ')}';
  final dateTime = '${str('dateStr')}${str('timeStr').isEmpty ? '' : ' ${str('timeStr')}'}';
  const wide = {'Company', 'Company GSTIN', 'Billing Address', 'State', 'PIN Code', 'Guest Address'};

  final detail = <MapEntry<String, String>>[
    if (stay == null) ...[
      if (!isPlainBarBill(c, restaurant)) MapEntry('Bill No.', str('receiptLabel').isEmpty ? '-' : str('receiptLabel')),
      MapEntry('Date', dateTime),
      if (tableDisplay.isNotEmpty) MapEntry('Table', tableDisplay),
    ] else ...[
      MapEntry('Guest Name', str('customerName').isEmpty ? '-' : str('customerName')),
      if (!isPlainBarBill(c, restaurant)) MapEntry('Bill No.', str('receiptLabel').isEmpty ? '-' : str('receiptLabel')),
      MapEntry('Phone', (stay['phone'] ?? str('customerPhone')).toString()),
      MapEntry('Bill Date', dateTime),
      if ((stay['address'] ?? '').toString().isNotEmpty) MapEntry('Guest Address', stay['address'].toString()),
      if ((stay['arrivalDate'] ?? '').toString().isNotEmpty)
        MapEntry('Check-in', '${stay['arrivalDate']} ${stay['arrivalTime'] ?? ''}'.trim()),
      if ((stay['departureDate'] ?? '').toString().isNotEmpty)
        MapEntry('Check-out', '${stay['departureDate']} ${stay['departureTime'] ?? ''}'.trim()),
      if ((stay['nights'] ?? '').toString().isNotEmpty) MapEntry('Nights', stay['nights'].toString()),
    ],
    if (str('roomNumber').isNotEmpty) MapEntry('Room No.', str('roomNumber')),
    // Order No. commented out (2026-12-08, client requirement): only the Bill No. prints.
    // if (str('orderNoLabel').isNotEmpty) MapEntry('Order No.', str('orderNoLabel')),
    if (str('waiterName').isNotEmpty) MapEntry('Waiter', str('waiterName')),
    if (_n(c['pax']) > 0) MapEntry('Pax', _n(c['pax']).round().toString()),
    if (stay == null && str('customerName').isNotEmpty) MapEntry('Guest Name', str('customerName')),
    if (stay == null && str('customerPhone').isNotEmpty) MapEntry('Phone', str('customerPhone')),
    if (company != null && company['enabled'] == true) MapEntry('Company', (company['companyName'] ?? '').toString()),
    if ((company?['gstin'] ?? '').toString().isNotEmpty) MapEntry('Company GSTIN', company!['gstin'].toString()),
    if ((company?['billingAddress'] ?? '').toString().isNotEmpty)
      MapEntry('Billing Address', company!['billingAddress'].toString()),
    if ((company?['billingState'] ?? '').toString().isNotEmpty)
      MapEntry('State',
          '${company!['billingState']}${(company['billingStateCode'] ?? '').toString().isNotEmpty ? ' (${company['billingStateCode']})' : ''}'),
    if ((company?['billingPincode'] ?? '').toString().isNotEmpty)
      MapEntry('PIN Code', company!['billingPincode'].toString()),
  ];

  final subtotal = _n(c['subtotal']);
  final discount = _n(c['discountAmount']);
  final scPct = _n(c['scPct']);
  final vat = _n(c['vatAmount']);
  final tax = _n(c['taxAmount']);
  final roundOff = _n(c['roundOff']);
  final grand = _n(c['grandTotalRounded']) > 0 ? _n(c['grandTotalRounded']) : _n(c['grandTotal']);
  // Web buildA4PageHtml a4HhSaved: what the Happy Hour lines saved against their normal price.
  final hhSaved = c['hideHappyHourSavings'] == true ? 0.0 : receiptHappyHourSavings(items);
  final grandExact = _n(c['grandTotal']) > 0 ? _n(c['grandTotal']) : grand - roundOff;
  final hasRound = roundOff.abs() >= 0.005;
  final totals = <MapEntry<String, String>>[
    MapEntry('Subtotal', _money(subtotal)),
    if (discount > 0)
      MapEntry(str('discountLabel').isEmpty ? 'Discount' : str('discountLabel'), '-${_money(discount)}'),
    if (scPct > 0) MapEntry('Service Charge ($scPct%)', _money(_n(c['serviceChargeAmt']))),
    if (vat > 0) MapEntry(vatRowLabel(str('taxLabel')), _money(vat)),
    if (gstRegistered && vat <= 0 && tax > 0) ...[
      MapEntry('CGST${halfRateSuffix(str('taxLabel'))}', _money(c['cgstAmount'] != null ? _n(c['cgstAmount']) : tax / 2)),
      MapEntry('SGST${halfRateSuffix(str('taxLabel'))}', _money(c['sgstAmount'] != null ? _n(c['sgstAmount']) : tax / 2)),
    ],
  ];

  String? payLine;
  final legs = (c['splitPayments'] as List? ?? const []).whereType<Map>().toList();
  if (isPaid && pm == 'split' && legs.isNotEmpty) {
    payLine = legs.map((p) => '${_payLabel((p['method'] ?? '').toString())}: ${_money(_n(p['amount']))}').join(' | ');
  } else if (isPaid && pm == 'banktransfer' && mapOf('bankTransferDetails') != null) {
    final d = mapOf('bankTransferDetails')!;
    if ((d['bankName'] ?? '').toString().isNotEmpty) {
      payLine = 'Bank: ${d['bankName']}${(d['utrId'] ?? '').toString().isNotEmpty ? ' | UTR: ${d['utrId']}' : ''}';
    }
  } else if (isPaid && pm == 'upi' && mapOf('upiDetails') != null) {
    final d = mapOf('upiDetails')!;
    final t = [
      if ((d['app'] ?? '').toString().isNotEmpty) d['app'].toString(),
      if ((d['transactionId'] ?? '').toString().isNotEmpty) 'Txn: ${d['transactionId']}',
    ].join(' | ');
    if (t.isNotEmpty) payLine = t;
  } else if (isPaid && pm == 'card' && mapOf('cardDetails') != null) {
    final d = mapOf('cardDetails')!;
    final t = [
      if ((d['cardNo'] ?? '').toString().isNotEmpty) 'Card: ${d['cardNo']}',
      if ((d['utrId'] ?? '').toString().isNotEmpty) 'UTR: ${d['utrId']}',
    ].join(' | ');
    if (t.isNotEmpty) payLine = t;
  }

  final einv = mapOf('einvoice');
  pw.MemoryImage? einvQr;
  final qr = (einv?['qrImage'] ?? '').toString();
  if (qr.startsWith('data:image') && qr.contains('base64,')) {
    try {
      einvQr = pw.MemoryImage(base64Decode(qr.split('base64,').last));
    } catch (_) {}
  }

  // An image that cannot be fetched or decoded is left out — the bill still prints.
  Future<pw.MemoryImage?> image(String url) async {
    if (url.isEmpty || loadImage == null) return null;
    try {
      final bytes = await loadImage(url);
      if (bytes == null || bytes.isEmpty) return null;
      // A damaged file is only decoded when the PDF is saved, which would lose the whole bill:
      // try it on a throwaway page first.
      final probe = pw.Document()..addPage(pw.Page(build: (_) => pw.Image(pw.MemoryImage(bytes))));
      await probe.save();
      return pw.MemoryImage(bytes);
    } catch (_) {
      return null;
    }
  }

  bool on(String k) => restaurant[k] == true || c[k] == true;
  // A plain bar bill shows nothing about the company.
  final plain = isPlainBarBill(c, restaurant);
  String hdr(String k) => plain ? '' : rstr(k);
  final logo = !plain && on('a4LogoEnabled') ? await image(rstr('logo')) : null;
  final logoPos = rstr('a4LogoPosition');
  // Same rules as the web: pay QR only while money is owed, review QRs only once paid.
  final upiId = rstr('paymentUpiId');
  final payQr = on('paymentQrEnabled') && upiId.isNotEmpty && !isPaid && !isWhite && !isEstimate && !isKot
      ? 'upi://pay?pa=${Uri.encodeComponent(upiId)}'
          '&pn=${Uri.encodeComponent(rstr('name').isEmpty ? 'Restaurant' : rstr('name'))}'
          '&am=${(_n(c['grandTotalRounded']) > 0 ? _n(c['grandTotalRounded']) : _n(c['grandTotal'])).toStringAsFixed(2)}&cu=INR'
      : '';
  final reviewImage = !plain && on('reviewQrEnabled') && isPaid ? await image(rstr('reviewQrImage')) : null;
  final reviewLink = !plain && on('reviewQrLinkEnabled') && isPaid ? rstr('reviewQrLink') : '';

  pw.Widget qrBlock(pw.Widget code, String caption) => pw.Padding(
        padding: const pw.EdgeInsets.only(top: 8),
        child: pw.Center(
          child: pw.Column(children: [
            code,
            pw.SizedBox(height: 3),
            pw.Text(caption, style: const pw.TextStyle(fontSize: 8.5, color: PdfColor.fromInt(0xFF555555))),
          ]),
        ),
      );

  const ink = PdfColor.fromInt(0xFF111827);
  const lineC = PdfColor.fromInt(0xFFD1D5DB);
  const faint = PdfColor.fromInt(0xFF6B7280);
  const band = PdfColor.fromInt(0xFFF3F4F6);
  pw.TextStyle ts(double size, {bool bold = false, PdfColor color = ink}) => pw.TextStyle(
      fontSize: size, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal, color: color);

  pw.Widget cell(String text, {bool right = false, bool center = false, bool bold = false}) => pw.Padding(
        padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        child: pw.Text(_latin(text),
            textAlign: right ? pw.TextAlign.right : (center ? pw.TextAlign.center : pw.TextAlign.left),
            style: ts(9.5, bold: bold)),
      );

  final head = <String>['Item', if (!simple && hasHsn) 'HSN', 'Qty', if (!simple) ...['Rate', 'Amount']];
  final rows = <pw.TableRow>[
    pw.TableRow(
      decoration: const pw.BoxDecoration(color: band),
      children: [for (final h in head) cell(h, bold: true, right: h == 'Rate' || h == 'Amount', center: h == 'Qty' || h == 'HSN')],
    ),
    for (final it in items)
      pw.TableRow(children: [
        cell([
          (it['name'] ?? '').toString(),
          if ((it['rateLabel'] ?? '').toString().isNotEmpty) '(${it['rateLabel']})',
          if (!isWhite && isHappyHour(happyHourFieldsOf(it)))
            '- ${happyHourNote(happyHourFieldsOf(it), _n(it['unitPrice'] ?? it['price']))}',
          if ((it['note'] ?? '').toString().isNotEmpty) '- ${it['note']}',
        ].join(' ')),
        if (!simple && hasHsn) cell((it['hsn'] ?? '-').toString(), center: true),
        cell(
            (it['selectedUom'] ?? '').toString().isNotEmpty
                ? '${_qty(it['quantity'])} ${it['selectedUom']}'
                : _qty(it['quantity']),
            center: true),
        if (!simple) cell(_money(_n(it['price'])), right: true),
        if (!simple) cell(isWhite ? _money(0) : _money(_n(it['lineTotal'])), right: true),
      ]),
  ];

  final doc = into ?? pw.Document(title: receiptTitle(c));
  // "Print 2 copies" on A4 = one PDF / one print job holding both copies (web, 2026-09-10).
  for (var copy = 0; copy < copies; copy++) {
  doc.addPage(pw.MultiPage(
    pageFormat: PdfPageFormat.a4,
    margin: const pw.EdgeInsets.fromLTRB(32, 28, 32, 28),
    build: (_) => [
      pw.Stack(children: [
      if (logo != null && logoPos != 'center')
        pw.Positioned(
          left: logoPos == 'right' ? null : 0,
          right: logoPos == 'right' ? 0 : null,
          top: 0,
          child: pw.SizedBox(
              width: 110,
              height: 60,
              child: pw.Image(logo,
                  fit: pw.BoxFit.contain,
                  alignment: logoPos == 'right' ? pw.Alignment.topRight : pw.Alignment.topLeft)),
        ),
      // A left / right logo is positioned over this block, so the block must be at least as tall as
      // the logo — a short header (name only) used to cut it down to a sliver.
      pw.ConstrainedBox(
        constraints: pw.BoxConstraints(minHeight: logo != null && logoPos != 'center' ? 60 : 0),
        child: pw.Center(
        child: pw.Column(children: [
          if (logo != null && logoPos == 'center')
            pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 5),
                child: pw.SizedBox(width: 165, height: 60, child: pw.Image(logo, fit: pw.BoxFit.contain))),
          pw.Text(_latin(plain ? plainBillTitle(c) : (rstr('name').isEmpty ? 'RESTAURANT' : rstr('name')).toUpperCase()), style: ts(18, bold: true)),
          if ([hdr('address'), hdr('city'), hdr('pin')].any((e) => e.isNotEmpty))
            pw.Text(_latin([hdr('address'), hdr('city'), hdr('pin')].where((e) => e.isNotEmpty).join(', ')),
                style: ts(9, color: faint), textAlign: pw.TextAlign.center),
          if (hdr('stateName').isNotEmpty) pw.Text(_latin('State: ${hdr('stateName')}'), style: ts(9, color: faint)),
          if (hdr('tel').isNotEmpty) pw.Text(_latin('Tel: ${hdr('tel')}'), style: ts(9, color: faint)),
          if (hdr('email').isNotEmpty) pw.Text(_latin('Email: ${hdr('email')}'), style: ts(9, color: faint)),
          if (hdr('gstin').isNotEmpty) pw.Text(_latin('GSTIN: ${hdr('gstin')}'), style: ts(10, bold: true)),
          if (hdr('fssai').isNotEmpty) pw.Text(_latin('FSSAI: ${hdr('fssai')}'), style: ts(9, color: faint)),
        ]),
      ),
      ),
      ]),
      pw.SizedBox(height: 8),
      pw.Container(
        width: double.infinity,
        padding: const pw.EdgeInsets.symmetric(vertical: 5),
        decoration: const pw.BoxDecoration(
            color: band, border: pw.Border.symmetric(horizontal: pw.BorderSide(color: lineC))),
        child: pw.Center(
          child: pw.Text(
              isEstimate
                  ? 'ESTIMATED BILL (DRAFT)'
                  : isWhite
                      ? 'WHITE BILL'
                      : isKot
                          ? (isKotReprint ? 'KOT REPRINT' : 'KOT')
                          : 'TAX INVOICE',
              style: ts(12, bold: true)),
        ),
      ),
      if ((c['billCopyLabel'] ?? '').toString().isNotEmpty)
        pw.Padding(
          padding: const pw.EdgeInsets.only(top: 4),
          child: pw.Center(child: pw.Text('*** ${c['billCopyLabel']} ***', style: ts(10, bold: true))),
        ),
      pw.SizedBox(height: 8),
      pw.Text(stay != null ? 'GUEST / STAY DETAILS' : 'BILL DETAILS', style: ts(9.5, bold: true, color: faint)),
      pw.SizedBox(height: 4),
      pw.Wrap(spacing: 12, runSpacing: 4, children: [
        for (final e in detail)
          pw.SizedBox(
            width: wide.contains(e.key) ? 531 : 259,
            child: pw.RichText(
              text: pw.TextSpan(children: [
                pw.TextSpan(text: _latin('${e.key} : '), style: ts(9.5, bold: true, color: faint)),
                pw.TextSpan(text: _latin(e.value), style: ts(9.5)),
              ]),
            ),
          ),
      ]),
      pw.SizedBox(height: 10),
      pw.Text(isWhite || isKot ? 'ITEMS' : 'CHARGES', style: ts(9.5, bold: true, color: faint)),
      pw.SizedBox(height: 4),
      pw.Table(
        border: const pw.TableBorder(
            horizontalInside: pw.BorderSide(color: lineC, width: 0.5),
            top: pw.BorderSide(color: lineC),
            bottom: pw.BorderSide(color: lineC)),
        columnWidths: {
          0: const pw.FlexColumnWidth(4),
          for (var i = 1; i < head.length; i++) i: const pw.FlexColumnWidth(1.2),
        },
        children: rows,
      ),
      if (!(isWhite || isKot)) ...[
        pw.SizedBox(height: 8),
        pw.Align(
          alignment: pw.Alignment.centerRight,
          child: pw.SizedBox(
            width: 230,
            child: pw.Column(children: [
              for (final e in totals)
                pw.Padding(
                  padding: const pw.EdgeInsets.symmetric(vertical: 2),
                  child: pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
                    pw.Text(_latin(e.key), style: ts(9.5)),
                    pw.Text(_latin(e.value), style: ts(9.5)),
                  ]),
                ),
              pw.Divider(color: lineC, height: 8),
              pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
                pw.Text('Grand Total', style: ts(11, bold: true)),
                // Exact total; Round Off below takes it to the Net Payable (thermal bill order).
                pw.Text(_money(hasRound ? grandExact : grand), style: ts(11, bold: true)),
              ]),
              if (hasRound)
                pw.Padding(
                  padding: const pw.EdgeInsets.only(top: 2),
                  child: pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
                    pw.Text('Round Off', style: ts(9.5)),
                    pw.Text('${roundOff > 0 ? '+' : ''}${roundOff.toStringAsFixed(2)}', style: ts(9.5)),
                  ]),
                ),
            ]),
          ),
        ),
        pw.SizedBox(height: 6),
        pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          decoration: const pw.BoxDecoration(color: band),
          child: pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
            pw.Text('Net Payable', style: ts(11, bold: true)),
            pw.Text(_money(grand), style: ts(11, bold: true)),
          ]),
        ),
        if (hhSaved > 0)
          pw.Padding(
            padding: const pw.EdgeInsets.only(top: 6),
            child: pw.Center(child: pw.Text('You saved ${_money(hhSaved)} (Happy Hour)', style: ts(9.5, bold: true))),
          ),
      ],
      pw.SizedBox(height: 10),
      pw.Center(
        child: pw.Container(
          padding: const pw.EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          decoration: pw.BoxDecoration(border: pw.Border.all(color: ink), borderRadius: pw.BorderRadius.circular(12)),
          child: pw.Text(badgeText, style: ts(9.5, bold: true)),
        ),
      ),
      if (payLine != null)
        pw.Padding(
          padding: const pw.EdgeInsets.only(top: 4),
          child: pw.Center(child: pw.Text(_latin(payLine), style: ts(9, color: faint))),
        ),
      if (payQr.isNotEmpty)
        qrBlock(pw.BarcodeWidget(barcode: pw.Barcode.qrCode(), data: payQr, width: 82, height: 82), 'Scan to Pay via UPI'),
      if (reviewImage != null)
        qrBlock(pw.Image(reviewImage, width: 68, height: 68), 'Scan to Leave a Review'),
      if (reviewLink.isNotEmpty)
        qrBlock(pw.BarcodeWidget(barcode: pw.Barcode.qrCode(), data: reviewLink, width: 68, height: 68),
            'Scan to Leave a Review'),
      if (einv != null)
        pw.Padding(
          padding: const pw.EdgeInsets.only(top: 12),
          child: pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
            if (einvQr != null) pw.Image(einvQr, width: 80, height: 80),
            pw.SizedBox(width: 10),
            pw.Expanded(
              child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                pw.Text(_latin('IRN: ${einv['irn'] ?? ''}'), style: ts(8.5)),
                pw.Text(_latin('Ack No: ${einv['ackNo'] ?? ''}    Ack Date: ${einv['ackDate'] ?? ''}'), style: ts(8.5)),
              ]),
            ),
          ]),
        ),
      pw.SizedBox(height: 36),
      pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
        for (final label in ['Cashier Signature', 'Guest Signature'])
          pw.Container(
            width: 170,
            padding: const pw.EdgeInsets.only(top: 4),
            decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: ink))),
            child: pw.Center(child: pw.Text(label, style: ts(9, color: faint))),
          ),
      ]),
    ],
  ));
  }
  if (into != null) return Uint8List(0);
  return doc.save();
}

/// "Bill_IN1_2026-10-02_A4.pdf"
String receiptFileNameA4(Map<String, dynamic> c) =>
    receiptFileName(c).replaceFirst(RegExp(r'\.pdf$'), '_A4.pdf');
