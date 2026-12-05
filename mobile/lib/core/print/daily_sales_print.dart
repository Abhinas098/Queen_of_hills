import 'dart:typed_data';
import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

/// Daily Sales Report thermal print — a line-for-line port of the web `buildDailySalesReportHtml`
/// (client/src/views/restaurant/tables/utils.js, "Print Receipt" on DailySalesReport.jsx):
/// restaurant header, DAILY SALES REPORT + date range, one block per day (its date only when the
/// report covers several days — a single day's date is already in the header), a TOTAL block for a
/// multi-day range, then MTD / APD for this month and the previous month. 42 columns = one 80 mm roll.

final _indian = NumberFormat.decimalPattern('en_IN');
String _rupee(Object? n) => 'Rs ${_indian.format(((n is num ? n : num.tryParse('${n ?? ''}')) ?? 0).round())}';

/// Web fmtDate: '2026-11-27' → '27 Nov 2026'.
String dailySalesDate(String ymd) {
  final d = DateTime.tryParse(ymd);
  return d == null ? (ymd.isEmpty ? '—' : ymd) : DateFormat('dd MMM yyyy').format(d);
}

String dailySalesReportText({
  required String dateFrom,
  required String dateTo,
  required List<Map<String, dynamic>> rows,
  required Map<String, dynamic> totals,
  double mtd = 0,
  double apd = 0,
  double mtdPrevMonth = 0,
  double apdPrevMonth = 0,
  Map<String, dynamic> restaurant = const {},
}) {
  const w = 42;
  final b = StringBuffer();
  final dash = '-' * w;
  void center(String s) => b.writeln(s.length >= w ? s : ' ' * ((w - s.length) ~/ 2) + s);
  // Web sum-row: "label : value" with the value right-aligned.
  void sum(String l, String v) {
    final left = '${l.padRight(18)}: ';
    b.writeln(left + ' ' * (w - left.length - v.length > 0 ? w - left.length - v.length : 1) + v);
  }

  String r(String k) => (restaurant[k] ?? '').toString().trim();
  center(r('name').toUpperCase());
  if (r('address').isNotEmpty) center(r('address'));
  if (r('city').isNotEmpty) center(r('city'));
  if (r('tel').isNotEmpty) center('Tel: ${r('tel')}');
  if (r('gstin').isNotEmpty) center('GSTIN: ${r('gstin')}');
  b.writeln();
  center('DAILY SALES REPORT');
  center('${dailySalesDate(dateFrom)} to ${dailySalesDate(dateTo)}');

  // Web dayBlock(row, isTotal, showLabel).
  void block(Map<String, dynamic> row, {String? label, bool total = false}) {
    b.writeln(dash);
    if (total) {
      center('TOTAL');
    } else if (label != null) {
      b.writeln(label);
    }
    sum('Food Sale', _rupee(row['foodSale']));
    sum('Beverage Sale', _rupee(row['beverageSale']));
    sum('Liquor Sale', _rupee(row['liquorSale']));
    sum('Net Sale', _rupee(row['netSale']));
    sum('Tax', _rupee(row['tax']));
    sum('Gross Sale', _rupee(row['grossSale']));
    sum('Cash', _rupee(row['cash']));
    sum('Card', _rupee(row['card']));
    sum('UPI', _rupee(row['upi']));
    sum('BTC', _rupee(row['btc']));
    sum('APC', _rupee(row['apc']));
    final pax = row['pax'];
    sum('Pax', '${pax is num ? pax.round() : (int.tryParse('${pax ?? ''}') ?? 0)}');
  }

  if (rows.isEmpty) {
    b.writeln(dash);
    center('No sales in this period');
  } else {
    for (final row in rows) {
      block(row, label: rows.length > 1 ? dailySalesDate((row['date'] ?? '').toString()) : null);
    }
    if (rows.length > 1) block(totals, total: true);
  }
  b.writeln(dash);
  sum('MTD (This Month)', _rupee(mtd));
  sum('APD (Avg / Day)', _rupee(apd));
  sum('MTD (Previous Month)', _rupee(mtdPrevMonth));
  sum('APD (Avg / Day)', _rupee(apdPrevMonth));
  b.writeln(dash);
  center('— end of report —');
  return b.toString();
}

/// Web `totals` (DailySalesReport.jsx): column sums over the rows + APC = Gross ÷ Pax.
Map<String, dynamic> dailySalesTotals(List<Map<String, dynamic>> rows) {
  double s(String k) => rows.fold(0.0, (a, r) => a + ((r[k] is num) ? (r[k] as num).toDouble() : (double.tryParse('${r[k] ?? ''}') ?? 0)));
  final pax = s('pax');
  final gross = s('grossSale');
  return {
    'foodSale': s('foodSale'),
    'beverageSale': s('beverageSale'),
    'liquorSale': s('liquorSale'),
    'netSale': s('netSale'),
    'tax': s('tax'),
    'grossSale': gross,
    'cash': s('cash'),
    'card': s('card'),
    'upi': s('upi'),
    'btc': s('btc'),
    'pax': pax,
    'apc': pax > 0 ? (gross / pax * 100).round() / 100 : 0.0,
  };
}

/// Web apdPrevMonth (2026-11-26): previous month's MTD ÷ the day-of-month of dateTo.
double dailySalesApdPrevMonth(double mtdPrevMonth, String dateTo) {
  final day = int.tryParse(dateTo.length >= 10 ? dateTo.substring(8, 10) : '') ?? 1;
  return day > 0 ? (mtdPrevMonth / day * 100).round() / 100 : 0;
}

/// 80 mm roll PDF of [text] (Latin-1 safe, like the bill PDF) for the system print dialog.
Future<Uint8List> buildDailySalesPdf(String text) {
  final safe = text.replaceAllMapped(RegExp(r'[^\x00-\xFF]'), (m) => m[0] == '₹' ? 'Rs.' : (m[0] == '—' ? '-' : '?'));
  final doc = pw.Document(title: 'Daily Sales Report');
  doc.addPage(pw.Page(
    pageFormat: PdfPageFormat.roll80.copyWith(
        marginLeft: 2 * PdfPageFormat.mm,
        marginRight: 2 * PdfPageFormat.mm,
        marginTop: 6 * PdfPageFormat.mm,
        marginBottom: 6 * PdfPageFormat.mm),
    build: (_) => pw.Text(safe, style: pw.TextStyle(font: pw.Font.courier(), fontSize: 8.4, lineSpacing: 1.5)),
  ));
  return doc.save();
}
