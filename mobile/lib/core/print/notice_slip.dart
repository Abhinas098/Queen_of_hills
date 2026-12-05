import 'dart:typed_data';

import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

/// Supplementary kitchen/runner slips printed next to the normal KOT flow (web
/// client/src/views/restaurant/tables/utils.js `buildCancelledItemSlipHtml` /
/// `buildTransferredItemSlipHtml`). With the Print Agent they go to the printer of the item's Print
/// Station (print_service.dart `printSlips`); otherwise to the phone's print screen (80 mm roll PDF).
class NoticeSlip {
  final String stamp; // "ITEM CANCELLED" / "ITEM TRANSFERRED"
  final String itemName;
  final num quantity;
  final List<(String, String)> rows;
  final String footer;
  /// The item's Print Station: the slip goes where its own kitchen ticket went. May be empty.
  final String stationId;
  const NoticeSlip({
    required this.stamp,
    required this.itemName,
    required this.quantity,
    this.rows = const [],
    this.footer = '',
    this.stationId = '',
  });
}

/// Web gate: printConfig.cancelKotPrintEnabled (default true) is the tenant master switch for
/// cancel notices — off means no cancel slip ever prints, whatever the per-cancel checkbox says.
bool cancelSlipEnabled(Map<String, dynamic> printConfig) =>
    (printConfig['cancelKotPrintEnabled'] ?? true) == true;

String _safe(String s) =>
    s.replaceAllMapped(RegExp(r'[^\x00-\xFF]'), (m) => m[0] == '₹' ? 'Rs.' : '?');

String _qty(num q) => q == q.roundToDouble() ? q.toInt().toString() : q.toString();

/// Date + time strings in the web's `en-IN` style.
(String, String) slipNow() {
  final n = DateTime.now();
  return (DateFormat('dd/MM/yyyy').format(n), DateFormat('hh:mm a').format(n));
}

Future<Uint8List> buildNoticeSlipPdf(List<NoticeSlip> slips, {String restaurantName = ''}) async {
  final doc = pw.Document(title: slips.isEmpty ? 'Notice' : slips.first.stamp);
  final mono = pw.Font.courier();
  final bold = pw.Font.courierBold();
  for (final s in slips) {
    doc.addPage(pw.Page(
      pageFormat: PdfPageFormat.roll80.copyWith(
          marginLeft: 3 * PdfPageFormat.mm,
          marginRight: 3 * PdfPageFormat.mm,
          marginTop: 6 * PdfPageFormat.mm,
          marginBottom: 6 * PdfPageFormat.mm),
      build: (_) => pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.stretch, children: [
        if (restaurantName.isNotEmpty)
          pw.Text(_safe(restaurantName.toUpperCase()),
              textAlign: pw.TextAlign.center, style: pw.TextStyle(font: bold, fontSize: 11)),
        pw.SizedBox(height: 6),
        pw.Center(
          child: pw.Container(
            padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 3),
            decoration: pw.BoxDecoration(border: pw.Border.all(width: 1.2)),
            child: pw.Text(s.stamp, style: pw.TextStyle(font: bold, fontSize: 11)),
          ),
        ),
        pw.Divider(borderStyle: pw.BorderStyle.dashed),
        pw.Text(_safe(s.itemName),
            textAlign: pw.TextAlign.center, style: pw.TextStyle(font: bold, fontSize: 14)),
        pw.Text('Qty: ${_qty(s.quantity)}',
            textAlign: pw.TextAlign.center, style: pw.TextStyle(font: bold, fontSize: 11)),
        pw.Divider(borderStyle: pw.BorderStyle.dashed),
        for (final r in s.rows)
          if (r.$2.trim().isNotEmpty)
            pw.Padding(
              padding: const pw.EdgeInsets.symmetric(vertical: 1),
              child: pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                pw.SizedBox(width: 62, child: pw.Text(r.$1, style: pw.TextStyle(font: mono, fontSize: 9))),
                pw.Text(': ', style: pw.TextStyle(font: mono, fontSize: 9)),
                pw.Expanded(child: pw.Text(_safe(r.$2), style: pw.TextStyle(font: bold, fontSize: 9))),
              ]),
            ),
        if (s.footer.isNotEmpty) ...[
          pw.Divider(borderStyle: pw.BorderStyle.dashed),
          pw.Text(_safe(s.footer), style: pw.TextStyle(font: mono, fontSize: 8.5)),
        ],
      ]),
    ));
  }
  return doc.save();
}

/// Opens the system print dialog with one page per slip. Never throws — a slip is supplementary,
/// it must not block the cancel/transfer that already succeeded.
Future<bool> printNoticeSlips(List<NoticeSlip> slips, {String restaurantName = ''}) async {
  if (slips.isEmpty) return false;
  try {
    final bytes = await buildNoticeSlipPdf(slips, restaurantName: restaurantName);
    await Printing.layoutPdf(name: '${slips.first.stamp.toLowerCase().replaceAll(' ', '-')}.pdf',
        onLayout: (_) async => bytes);
    return true;
  } catch (_) {
    return false;
  }
}

/// Web `printCancelledItemNotice` content.
NoticeSlip cancelledItemSlip({
  required String itemName,
  required num quantity,
  required String tableName,
  String orderNo = '',
  String reason = '',
  String cancelledBy = '',
  String stationId = '',
}) {
  final (d, t) = slipNow();
  return NoticeSlip(
    stamp: 'ITEM CANCELLED',
    itemName: itemName,
    quantity: quantity,
    rows: [
      ('Table', tableName),
      ('Order', orderNo),
      ('Time', '$d $t'),
      ('Reason', reason),
    ],
    footer: cancelledBy.isEmpty ? '' : 'Cancelled by: $cancelledBy',
    stationId: stationId,
  );
}

/// Web `printTransferredItemNotice` content.
NoticeSlip transferredItemSlip({
  required String itemName,
  required num quantity,
  required String fromTable,
  required String toTable,
  String orderNo = '',
  String transferredBy = '',
  String stationId = '',
}) {
  final (d, t) = slipNow();
  return NoticeSlip(
    stamp: 'ITEM TRANSFERRED',
    itemName: itemName,
    quantity: quantity,
    rows: [
      ('From Table', fromTable),
      ('To Table', toTable),
      ('New Order', orderNo),
      ('Time', '$d $t'),
    ],
    footer: transferredBy.isEmpty ? '' : 'Transferred by: $transferredBy',
    stationId: stationId,
  );
}
