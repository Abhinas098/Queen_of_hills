import 'dart:typed_data';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'compact_kot.dart';
import 'receipt_builder.dart';
import 'receipt_template.dart';

/// Web thermal header: the company logo is drawn when Print Logo is on (printConfig.printLogoEnabled),
/// on every receipt type including KOT. '' = no logo.
String thermalLogoUrl(Map<String, dynamic> restaurant) =>
    restaurant['printLogoEnabled'] == true ? (restaurant['logo'] ?? '').toString().trim() : '';

/// The logo as a PDF image, or null — a missing, unreachable or unsupported image never stops a print.
Future<pw.ImageProvider?> _logoImage(
    Map<String, dynamic> restaurant, Future<Uint8List?> Function(String url)? loadImage) async {
  final url = thermalLogoUrl(restaurant);
  if (url.isEmpty || loadImage == null) return null;
  try {
    final bytes = await loadImage(url);
    if (bytes == null || bytes.isEmpty) return null;
    // An unsupported format only fails when the document is drawn, so draw it once here.
    final probe = pw.Document()..addPage(pw.Page(build: (_) => pw.Image(pw.MemoryImage(bytes))));
    await probe.save();
    return pw.MemoryImage(bytes);
  } catch (_) {
    return null;
  }
}

/// The built-in PDF fonts only cover Latin-1; anything else (₹, •, —, Indic item names) would
/// render as a missing glyph, so it is replaced before drawing.
String _latin1Safe(String s) => s.replaceAllMapped(
    RegExp(r'[^\x00-\xFF]'), (m) => m[0] == '₹' ? 'Rs.' : '?');

/// The receipt as styled lines, laid out like the website's thermal print (client .../tables/utils.js
/// THERMAL_CSS): 80 mm paper, 2 mm padding, bold Courier, a centered 12 pt shop name, small 8 pt header
/// lines, 9 pt body. The 42 text columns are fitted to the printable width, so the body is never cut or
/// wrapped. Lines the text builder centers with spaces are centered for real, so they stay centered on
/// any viewer or printer.
List<pw.Widget> receiptPdfLines(String text, Map<String, dynamic> restaurant, {pw.Font? font}) {
  const columns = 42;
  // Printable width = 80 mm - 2 x 2 mm padding. A Courier character is 0.6 em wide.
  final contentWidth = 76 * PdfPageFormat.mm;
  final base = contentWidth / (columns * 0.6) - 0.05; // 8.5 pt: the web's 9 pt scaled to fit 42 columns
  final bold = font ?? pw.Font.courierBold();
  final name = (restaurant['name'] ?? '').toString().trim().toUpperCase();

  pw.TextStyle style(double size, {double spacing = 0}) =>
      pw.TextStyle(font: bold, fontSize: size, height: 1.42, letterSpacing: spacing, color: PdfColors.black);

  bool isCentered(String line) {
    final t = line.trim();
    if (t.isEmpty || line.length > columns || line.endsWith(' ') || t.contains('  ')) return false;
    return line.length - line.trimLeft().length == (columns - t.length) ~/ 2 && t.length < columns;
  }

  final out = <pw.Widget>[];
  var header = true;
  for (final raw in text.split('\n')) {
    final line = raw.replaceAll('\r', '');
    if (line.trim().isEmpty) {
      out.add(pw.SizedBox(height: base * 0.9));
      continue;
    }
    if (header && line.startsWith('---')) header = false;
    final t = line.trim();
    if (isCentered(line)) {
      double size = base;
      double spacing = 0;
      if (header) {
        if (name.isNotEmpty && t == name) {
          size = base * 1.36; // web: shop name 12 pt
        } else if (t.startsWith('***')) {
          size = base * 1.36; // REPRINT / DUPLICATE marks
          spacing = 1.2;
        } else if (t == 'ROOM SERVICE') {
          size = base * 1.45;
          spacing = 1;
        } else {
          size = base * 0.89; // web: address, GSTIN, title lines 8 pt
        }
      }
      out.add(pw.SizedBox(
          width: double.infinity,
          child: pw.Text(t, textAlign: pw.TextAlign.center, style: style(size, spacing: spacing))));
    } else {
      out.add(pw.Text(line, style: style(base), softWrap: false));
    }
  }
  return out;
}

/// 80 mm thermal-roll PDF of a receipt (bill / estimate / paid / KOT) — what "Download" saves and
/// what the system print dialog prints when no thermal printer path is reachable. Uses the exact
/// same text as the on-screen preview ([receiptToText]) so the three can never disagree.
Future<Uint8List> buildReceiptPdf(Map<String, dynamic> config,
        {Map<String, dynamic> restaurant = const {},
        int copies = 1,
        Future<Uint8List?> Function(String url)? loadImage}) =>
    buildReceiptsPdf([config], restaurant: restaurant, copies: copies, loadImage: loadImage);

/// Several receipts (split bills, a set of KOTs) in one document, each on its own roll page.
Future<Uint8List> buildReceiptsPdf(List<Map<String, dynamic>> configs,
    {Map<String, dynamic> restaurant = const {},
    int copies = 1,
    Future<Uint8List?> Function(String url)? loadImage}) async {
  final logo = await _logoImage(restaurant, loadImage);
  final boldFont = pw.Font.courierBold();
  final doc = pw.Document(title: configs.length == 1 ? receiptTitle(configs.first) : 'Receipts');
  // The compact KOT is drawn as the same picture the counter printer gets; it has no logo header.
  final pictures = <Map<String, dynamic>, pw.MemoryImage>{};
  for (final config in configs) {
    if (!isCompactKot(config)) continue;
    final picture = await compactKotPng(config, restaurant: restaurant);
    if (picture != null) pictures[config] = pw.MemoryImage(picture.png);
  }
  for (var copy = 0; copy < copies; copy++) {
    for (final config in configs) {
      final picture = pictures[config];
      final lines = picture != null
          ? <pw.Widget>[pw.SizedBox(width: 76 * PdfPageFormat.mm, child: pw.Image(picture, fit: pw.BoxFit.fitWidth))]
          : receiptPdfLines(_latin1Safe(receiptToText(config, restaurant: restaurant)), restaurant, font: boldFont);
      doc.addPage(pw.Page(
        // Same paper as the website: 80 mm wide, 2 mm padding all round.
        pageFormat: PdfPageFormat.roll80.copyWith(
            marginLeft: 2 * PdfPageFormat.mm,
            marginRight: 2 * PdfPageFormat.mm,
            marginTop: 2 * PdfPageFormat.mm,
            marginBottom: 2 * PdfPageFormat.mm),
        build: (_) => pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, mainAxisSize: pw.MainAxisSize.min, children: [
          // Web receiptLogo.js: small 96 x 32 px, medium 140 x 48 px, large 72 px high and paper wide.
          if (logo != null && !isCompactKot(config) && !isPlainBarBill(config, restaurant)) ...[
            pw.Center(child: pw.SizedBox(
                width: const {'small': 72.0, 'large': 76 * PdfPageFormat.mm}[logoSizeMark(restaurant)] ?? 105,
                height: const {'small': 24.0, 'large': 54.0}[logoSizeMark(restaurant)] ?? 36,
                child: pw.Image(logo, fit: pw.BoxFit.contain))),
            pw.SizedBox(height: 3),
          ],
          ...lines,
          pw.SizedBox(height: 8),
        ]),
      ));
    }
  }
  return doc.save();
}

/// "Bill", "KOT", "Estimate Bill"… — used as the sheet/PDF title.
String receiptTitle(Map<String, dynamic> c) {
  switch ((c['receiptType'] ?? 'bill').toString()) {
    case 'kot':
      return 'KOT';
    case 'latest-kot':
      return 'KOT (Reprint)';
    case 'estimate':
      return 'Estimate Bill';
    case 'due':
      return 'BTC Due Bill';
    case 'paid':
      return 'Payment Receipt';
  }
  // Web BillReceiptDialog titles an NC print "Non-Chargeable Bill" although it shares the white layout.
  if (c['ncBill'] == true) return 'Non-Chargeable Bill';
  return c['whiteBill'] == true ? 'White Bill' : 'Bill';
}

/// File name for a downloaded receipt: `Bill_IN1_2026-10-02.pdf`.
String receiptFileName(Map<String, dynamic> c) {
  String clean(String s) => s.replaceAll(RegExp(r'[^A-Za-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '');
  final parts = [
    clean(receiptTitle(c)),
    clean((c['tableName'] ?? '').toString()),
    clean((c['orderNoLabel'] ?? '').toString()),
    clean((c['dateStr'] ?? '').toString()),
  ].where((p) => p.isNotEmpty).join('_');
  return '${parts.isEmpty ? 'receipt' : parts}.pdf';
}
