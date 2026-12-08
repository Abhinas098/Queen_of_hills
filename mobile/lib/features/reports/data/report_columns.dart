import 'package:intl/intl.dart';

import '../../../core/utils/format.dart';
import 'billing_export.dart';

/// Columns + TOTAL row of a report's Export / Send file, mirroring the web report's
/// `EXPORT_COLUMNS` and `totalsRow`. Keep in step with web. Money and counts stay numbers so
/// the PDF / Excel cells are numeric, as web sends them.
class ReportExport {
  final List<String> headers;
  final List<({String align, int width})>? layout;
  final List<List<Object?>> rows;
  final List<Object?>? totals;
  const ReportExport(this.headers, this.rows, {this.totals, this.layout});

  /// CSV / on-device Excel lines: rows, then the TOTAL row; fractions with two decimals.
  List<List<Object?>> get csvRows => [
        for (final r in [...rows, if (totals != null) totals!])
          [for (final v in r) v is double ? v.toStringAsFixed(2) : v]
      ];
}

typedef _Col = ({String header, String align, int width, Object? Function(Map<String, dynamic> m, int i) value});

_Col _col(String header, String align, int width, Object? Function(Map<String, dynamic> m, int i) value) =>
    (header: header, align: align, width: width, value: value);

String _s(Map<String, dynamic> m, String k) => (m[k] ?? '').toString().trim();

/// Web `row.x || '—'`.
String _dash(Map<String, dynamic> m, String k) => _s(m, k).isEmpty ? '—' : _s(m, k);

/// Web `row.pax ?? 1`.
int _pax(Map<String, dynamic> m) => m['pax'] == null ? 1 : toInt(m['pax']);

/// Web `fmtDateTime` (en-IN "03 Nov 26, 02:30 pm").
String _dateTime(Object? v) {
  final d = DateTime.tryParse((v ?? '').toString());
  if (d == null) return '—';
  final l = d.toLocal();
  return '${DateFormat('dd MMM yy').format(l)}, ${DateFormat('hh:mm a').format(l).toLowerCase()}';
}

double _sum(List<Map<String, dynamic>> rows, num Function(Map<String, dynamic>) of) =>
    double.parse(rows.fold<double>(0, (s, m) => s + of(m)).toStringAsFixed(3));

num _whole(double v) => v == v.roundToDouble() ? v.round() : v;

ReportExport _build(List<_Col> cols, List<Map<String, dynamic>> rows, Map<String, Object?> totals) {
  return ReportExport(
    [for (final c in cols) c.header],
    [
      for (var i = 0; i < rows.length; i++) [for (final c in cols) c.value(rows[i], i)]
    ],
    layout: [for (final c in cols) (align: c.align, width: c.width)],
    totals: rows.isEmpty ? null : [for (final c in cols) totals[c.header] ?? ''],
  );
}

_Col get _sno => _col('S.No', 'center', 6, (_, i) => i + 1);

/// The web column list for [kind], or null when this report has no web-mirrored list here.
ReportExport? webReportExport(String kind, List<Map<String, dynamic>> rows) {
  // Shared by KOT Register and Cancel KOT.
  List<_Col> kotCols() => [
        _sno,
        _col('Date', 'center', 12, (m, _) => billingDate(m['date'] ?? m['sentAt'])),
        _col('KOT No', 'left', 14, (m, _) => _s(m, 'kotNo').isEmpty ? _dash(m, 'ticketNo') : _s(m, 'kotNo')),
        _col('Table', 'left', 12, (m, _) => _dash(m, 'tableName')),
        _col('Area', 'left', 12, (m, _) => _dash(m, 'area')),
        _col('Arrival', 'center', 10, (m, _) => billingTime(m['arrivalTime'])),
        _col('Departure', 'center', 10, (m, _) => billingTime(m['departureTime'])),
        _col('Particulars', 'left', 24, (m, _) => _dash(m, 'particulars')),
        _col('Pax', 'center', 6, (m, _) => _pax(m)),
        _col('Amount', 'right', 12, (m, _) => toDouble(m['amount'])),
      ];
  Map<String, Object?> kotTotals() => {
        'Particulars': 'Total',
        'Pax': _whole(_sum(rows, (m) => toDouble(m['pax']))),
        'Amount': _sum(rows, (m) => toDouble(m['amount'])),
      };

  switch (kind) {
    case 'kot-register':
      return _build([
        ...kotCols(),
        _col('Advance', 'right', 12, (m, _) => toDouble(m['hoAdvance']) > 0 ? toDouble(m['hoAdvance']) : ''),
      ], rows, kotTotals());

    case 'cancelled-kot':
      return _build([
        ...kotCols(),
        _col('Status', 'center', 12, (_, _) => 'Cancelled'),
        _col('Remark', 'left', 22, (m, _) => _dash(m, 'remark')),
      ], rows, kotTotals());

    case 'nc-report':
      return _build([
        _sno,
        _col('Date', 'center', 12, (m, _) => billingDate(m['date'])),
        _col('Time', 'center', 10, (m, _) => billingTime(m['date'])),
        // Order No column commented out (2026-12-08, client requirement): only the Bill No shows.
        // _col('Order No', 'left', 14, (m, _) => _dash(m, 'orderNo')),
        _col('Bill No', 'left', 16, (m, _) => _dash(m, 'billNo')),
        _col('Type', 'left', 12, (m, _) => _s(m, 'type') == 'white-bill' ? 'White Bill' : 'NC'),
        _col('Table', 'left', 12, (m, _) => _dash(m, 'tableName')),
        _col('Waiter', 'left', 14, (m, _) => _dash(m, 'waiterName')),
        // Who made the NC / White Bill (Order.billGeneratedBy, 2026-11-29); older bills show a dash.
        _col('Billed By', 'left', 16, (m, _) => _dash(m, 'generatedBy')),
        _col('Particulars', 'left', 24, (m, _) => _dash(m, 'particulars')),
        _col('Reason', 'left', 18, (m, _) => _dash(m, 'ncReason')),
        _col('Pax', 'center', 6, (m, _) => _pax(m)),
        _col('Value (Rs.)', 'right', 13, (m, _) => toDouble(m['amount'])),
      ], rows, {
        'Particulars': 'Total',
        'Pax': _whole(_sum(rows, (m) => toDouble(m['pax']))),
        'Value (Rs.)': _sum(rows, (m) => toDouble(m['amount'])),
      });

    case 'all-item-sale':
    case 'food-sale':
    case 'beverage-sale':
    case 'bar-sale':
    case 'bakery-sale':
    case 'open-item-sale':
      return _build([
        _sno,
        _col('Date', 'center', 12,
            (m, _) => billingDate(_s(m, 'businessDate').isEmpty ? m['date'] : '${m['businessDate']}T00:00:00')),
        _col('Bill No', 'left', 16, (m, _) => _dash(m, 'billNo')),
        _col('Table', 'left', 12, (m, _) => _s(m, 'tableName').isEmpty ? _dash(m, 'tableCode') : _s(m, 'tableName')),
        _col('Particular', 'left', 24, (m, _) => _dash(m, 'particular')),
        _col('Company', 'left', 16, (m, _) => _dash(m, 'companyName')),
        _col('Rate (Rs.)', 'right', 12, (m, _) => toDouble(m['rate'])),
        _col('Qty', 'center', 8, (m, _) => _whole(toDouble(m['quantity'], 1))),
        _col('Amount (Rs.)', 'right', 14, (m, _) => toDouble(m['lineTotal'])),
        _col('Payment', 'center', 14,
            (m, _) => (_s(m, 'paymentMethod').isEmpty ? 'cash' : _s(m, 'paymentMethod')).toUpperCase()),
      ], rows, {
        'Particular': 'Total',
        'Qty': _whole(_sum(rows, (m) => toDouble(m['quantity']))),
        'Amount (Rs.)': _sum(rows, (m) => toDouble(m['lineTotal'])),
      });

    case 'gst-wise':
      // Web GstWiseGuest: taxable = subtotal − discount; the date is the bill's business date.
      double tax(Map<String, dynamic> m) => toDouble(m['taxAmount'] ?? m['tax']);
      double taxable(Map<String, dynamic> m) {
        final v = m['subtotal'] != null
            ? toDouble(m['subtotal']) - toDouble(m['discountAmount'])
            : toDouble(m['amount']) - tax(m);
        return v > 0 ? double.parse(v.toStringAsFixed(2)) : 0.0;
      }
      return _build([
        _sno,
        _col('Date', 'center', 12,
            (m, _) => billingDate(_s(m, 'businessDate').isEmpty ? m['date'] : '${m['businessDate']}T00:00:00')),
        _col('Guest Name', 'left', 20, (m, _) => _dash(m, 'custName')),
        _col('Company Name', 'left', 20, (m, _) => _dash(m, 'companyName')),
        _col('Vch No.', 'left', 16, (m, _) => _s(m, 'billNo').isEmpty ? _dash(m, 'orderNo') : _s(m, 'billNo')),
        _col('Taxable Value', 'right', 14, (m, _) => taxable(m)),
        _col('Tax Value', 'right', 12, (m, _) => tax(m)),
        _col('Invoice Value', 'right', 13, (m, _) => toDouble(m['amount'])),
        _col('Party GSTIN No.', 'left', 18, (m, _) => _dash(m, 'gstin')),
      ], rows, {
        'Guest Name': 'Total',
        'Taxable Value': _sum(rows, taxable),
        'Tax Value': _sum(rows, tax),
        'Invoice Value': _sum(rows, (m) => toDouble(m['amount'])),
      });

    case 'void-bill-report':
      return _build([
        _sno,
        _col('Bill Date', 'center', 12, (m, _) => billingDate(m['date'])),
        _col('Cancelled At', 'center', 18, (m, _) => _dateTime(m['voidedAt'])),
        _col('Bill No', 'left', 16, (m, _) => _dash(m, 'billNo')),
        // Order No column commented out (2026-12-08, client requirement): only the Bill No shows.
        // _col('Order No', 'left', 14, (m, _) => _dash(m, 'orderNo')),
        _col('Table / Room', 'left', 14, (m, _) => _dash(m, 'tableName')),
        _col('Guest Name', 'left', 18, (m, _) => _dash(m, 'custName')),
        _col('Particulars', 'left', 24, (m, _) => _dash(m, 'particulars')),
        _col('Void Reason', 'left', 22, (m, _) => _dash(m, 'voidReason')),
        _col('Cancelled By', 'left', 16, (m, _) => _dash(m, 'voidedByName')),
        _col('Amount (Rs.)', 'right', 14, (m, _) => toDouble(m['amount'])),
      ], rows, {
        'Particulars': 'Total',
        'Amount (Rs.)': _sum(rows, (m) => toDouble(m['amount'])),
      });

    case 'deleted-bills-report':
      return _build([
        _sno,
        _col('Module', 'left', 14, (m, _) => _dash(m, 'module')),
        _col('Bill No', 'left', 16, (m, _) => _dash(m, 'billNo')),
        _col('Reference', 'left', 14, (m, _) => _dash(m, 'reference')),
        _col('Guest Name', 'left', 18, (m, _) => _dash(m, 'guestName')),
        _col('Bill Date', 'center', 12, (m, _) => billingDate(m['billDate'])),
        _col('Void Reason', 'left', 22, (m, _) => _dash(m, 'reason')),
        _col('Cancelled By', 'left', 16, (m, _) => _dash(m, 'deletedBy')),
        _col('Cancelled At', 'center', 18, (m, _) => _dateTime(m['deletedAt'])),
        _col('Amount (Rs.)', 'right', 14, (m, _) => toDouble(m['amount'])),
      ], rows, {
        'Void Reason': 'Total',
        'Amount (Rs.)': _sum(rows, (m) => toDouble(m['amount'])),
      });

    // Web DailySalesReport EXPORT_COLUMNS + Excel totalsRow (date 'Total', APC = Gross ÷ Pax).
    case 'daily-sales':
      final pax = _sum(rows, (m) => toDouble(m['pax']));
      final gross = _sum(rows, (m) => toDouble(m['grossSale']));
      num money(Map<String, dynamic> m, String k) => toDouble(m[k]);
      return _build([
        _col('Date', 'left', 14, (m, _) => _webDate(m['date'])),
        _col('Food Sale', 'right', 14, (m, _) => money(m, 'foodSale')),
        _col('Beverage Sale', 'right', 14, (m, _) => money(m, 'beverageSale')),
        // Liquor Sale (2026-11-29): menu items with "Liquor Item" on, apart from Food / Beverage.
        _col('Liquor Sale', 'right', 14, (m, _) => money(m, 'liquorSale')),
        _col('Net Sale', 'right', 14, (m, _) => money(m, 'netSale')),
        _col('Tax', 'right', 12, (m, _) => money(m, 'tax')),
        _col('Gross Sale', 'right', 14, (m, _) => money(m, 'grossSale')),
        _col('Cash', 'right', 12, (m, _) => money(m, 'cash')),
        _col('Card', 'right', 12, (m, _) => money(m, 'card')),
        _col('UPI', 'right', 12, (m, _) => money(m, 'upi')),
        _col('BTC', 'right', 12, (m, _) => money(m, 'btc')),
        _col('APC', 'right', 12, (m, _) => money(m, 'apc')),
        _col('Pax', 'center', 8, (m, _) => m['pax'] ?? ''),
      ], rows, {
        'Date': 'Total',
        'Food Sale': _sum(rows, (m) => toDouble(m['foodSale'])),
        'Beverage Sale': _sum(rows, (m) => toDouble(m['beverageSale'])),
        'Liquor Sale': _sum(rows, (m) => toDouble(m['liquorSale'])),
        'Net Sale': _sum(rows, (m) => toDouble(m['netSale'])),
        'Tax': _sum(rows, (m) => toDouble(m['tax'])),
        'Gross Sale': gross,
        'Cash': _sum(rows, (m) => toDouble(m['cash'])),
        'Card': _sum(rows, (m) => toDouble(m['card'])),
        'UPI': _sum(rows, (m) => toDouble(m['upi'])),
        'BTC': _sum(rows, (m) => toDouble(m['btc'])),
        'APC': pax > 0 ? (gross / pax * 100).round() / 100 : 0,
        'Pax': _whole(pax),
      });

    // Web WaiterReport EXPORT_COLUMNS + totalsRow { waiterName: 'Total', ...sums }.
    case 'waiter-report':
      final waiterCols = [
        ('waiterName', 'Waiter Name', 'left', 16, false),
        ('totalKot', 'Total KOT', 'center', 10, false),
        ('totalItems', 'Total Items', 'center', 10, false),
        ('totalBills', 'Total Bills', 'center', 10, false),
        ('cancelledKot', 'Cancelled KOT', 'center', 10, false),
        ('cancelledBills', 'Cancelled Bills', 'center', 10, false),
        ('discountGiven', 'Discount Given', 'right', 12, true),
        ('complimentaryBills', 'Complimentary Bills', 'center', 12, false),
        ('grossSale', 'Gross Sale', 'right', 12, true),
        ('gst', 'GST', 'right', 10, true),
        ('netSale', 'Total Sales (Net)', 'right', 12, true),
        ('cash', 'Cash', 'right', 10, true),
        ('card', 'Card', 'right', 10, true),
        ('upi', 'UPI', 'right', 10, true),
        ('bankTransfer', 'Bank Transfer', 'right', 10, true),
        ('btc', 'BTC', 'right', 10, true),
        ('hoAdvance', 'HO Advance', 'right', 10, true),
        ('other', 'Other', 'right', 10, true),
      ];
      return _build([
        for (final c in waiterCols)
          _col(c.$2, c.$3, c.$4, (m, _) => c.$1 == 'waiterName' ? _s(m, c.$1) : (c.$5 ? toDouble(m[c.$1]) : toInt(m[c.$1]))),
      ], rows, {
        for (final c in waiterCols)
          c.$2: c.$1 == 'waiterName'
              ? 'Total'
              : (c.$5 ? _sum(rows, (m) => toDouble(m[c.$1])) : _whole(_sum(rows, (m) => toDouble(m[c.$1])))),
      });

    // Web CashierReport EXPORT_COLUMNS + totalsRow { cashierName: 'Total', ...sums, actualCash: '',
    // cashShortExcess: '' } (a count per cashier cannot be added up).
    case 'cashier-report':
      final cashierCols = [
        ('cashierName', 'Cashier', 'left', 16, false),
        ('totalBills', 'Total Bills', 'center', 10, false),
        ('cancelledBills', 'Cancelled Bills', 'center', 10, false),
        ('discountGiven', 'Discount Given', 'right', 12, true),
        ('complimentaryBills', 'Complimentary Bills', 'center', 12, false),
        ('grossSale', 'Gross Sale', 'right', 12, true),
        ('gst', 'GST', 'right', 10, true),
        ('netSale', 'Net Sale', 'right', 12, true),
        ('cash', 'Cash', 'right', 10, true),
        ('card', 'Card', 'right', 10, true),
        ('upi', 'UPI', 'right', 10, true),
        ('bankTransfer', 'Bank Transfer', 'right', 10, true),
        ('btc', 'BTC', 'right', 10, true),
        ('hoAdvance', 'HO Advance', 'right', 10, true),
        ('other', 'Other', 'right', 10, true),
        ('refund', 'Refund', 'right', 10, true),
        ('openingCash', 'Opening Cash', 'right', 10, true),
        ('cashPaidOut', 'Cash Paid Out', 'right', 10, true),
        ('expectedCash', 'Expected Cash', 'right', 12, true),
        ('actualCash', 'Actual Cash', 'right', 12, true),
        ('cashShortExcess', 'Cash Short/Excess', 'right', 12, true),
      ];
      return _build([
        for (final c in cashierCols)
          _col(c.$2, c.$3, c.$4, (m, _) {
            if (c.$1 == 'cashierName') return _s(m, c.$1);
            // Not counted yet → blank, like the web (null renders empty).
            if ((c.$1 == 'actualCash' || c.$1 == 'cashShortExcess') && m[c.$1] == null) return '';
            return c.$5 ? toDouble(m[c.$1]) : toInt(m[c.$1]);
          }),
      ], rows, {
        for (final c in cashierCols)
          c.$2: switch (c.$1) {
            'cashierName' => 'Total',
            'actualCash' || 'cashShortExcess' => '',
            _ => c.$5 ? _sum(rows, (m) => toDouble(m[c.$1])) : _whole(_sum(rows, (m) => toDouble(m[c.$1]))),
          },
      });

    // Web BarStockReport: quantities with their unit, no TOTAL row.
    case 'bar-stock-report':
      String qty(Map<String, dynamic> m, String k) => formatQty(toDouble(m[k]), _s(m, 'unit'));
      return ReportExport(
        const ['Item', 'Opening', 'Received', 'Sold', 'Closing'],
        [
          for (final m in rows)
            [_s(m, 'item'), qty(m, 'opening'), qty(m, 'allottedIn'), qty(m, 'consumedOut'), qty(m, 'closing')]
        ],
        layout: const [
          (align: 'left', width: 24), (align: 'left', width: 14), (align: 'left', width: 14),
          (align: 'left', width: 14), (align: 'left', width: 14),
        ],
      );

    // Web ExciseReport (FL-3): receipts and closing also in Bulk Litres, only for ML items.
    case 'excise-report':
      String qty(Map<String, dynamic> m, String k) => formatQty(toDouble(m[k]), _s(m, 'unit'));
      double bl(Map<String, dynamic> m, String k) =>
          _s(m, 'unit').toUpperCase() == 'ML' ? toDouble(m[k]) / 1000 : 0;
      String blText(Map<String, dynamic> m, String k) =>
          _s(m, 'unit').toUpperCase() == 'ML' ? '${bl(m, k).toStringAsFixed(3)} BL' : '—';
      return ReportExport(
        const [
          'Brand / Label', 'Supplier/Party', 'Opening Balance', 'Receipts (Purchase)', 'Receipts (BL)',
          'Issues', 'Closing Balance', 'Closing Balance (BL)'
        ],
        [
          for (final m in rows)
            [
              _s(m, 'item'), _dash(m, 'party'), qty(m, 'opening'), qty(m, 'purchased'), blText(m, 'purchased'),
              qty(m, 'allotted'), qty(m, 'closing'), blText(m, 'closing')
            ]
        ],
        totals: rows.isEmpty
            ? null
            : [
                '', '', '', '', '', '', 'Total Closing (BL)',
                '${_sum(rows, (m) => bl(m, 'closing')).toStringAsFixed(3)} BL'
              ],
        layout: const [
          (align: 'left', width: 24), (align: 'left', width: 18), (align: 'left', width: 14),
          (align: 'left', width: 16), (align: 'right', width: 14), (align: 'left', width: 14),
          (align: 'left', width: 14), (align: 'right', width: 16),
        ],
      );

    // Web RepeatCustomerReport EXPORT_COLUMNS (no TOTAL row on web).
    case 'repeat-customer-report':
      return ReportExport(
        const [
          'Customer Name', 'Mobile No.', 'No. of Visits', 'First Visit', 'Last Visit',
          'Total Bills', 'Total Sales', 'Total Discount', 'Average Bill Value'
        ],
        [
          for (final m in rows)
            [
              _s(m, 'name'),
              _s(m, 'mobile'),
              toInt(m['visitCount']),
              _webDate(m['firstVisit']),
              _webDate(m['lastVisit']),
              toInt(m['totalBills']),
              toDouble(m['totalSales']),
              toDouble(m['totalDiscount']),
              toDouble(m['avgBillValue']),
            ]
        ],
        layout: const [
          (align: 'left', width: 18), (align: 'left', width: 14), (align: 'center', width: 10),
          (align: 'left', width: 14), (align: 'left', width: 14), (align: 'center', width: 10),
          (align: 'right', width: 12), (align: 'right', width: 12), (align: 'right', width: 14),
        ],
      );
  }
  return null;
}

/// Web report fmtDate: '2026-11-27' → '27 Nov 2026' ('—' when empty).
String _webDate(Object? v) {
  final s = (v ?? '').toString();
  if (s.isEmpty) return '—';
  final d = DateTime.tryParse(s.length >= 10 ? s.substring(0, 10) : s);
  return d == null ? s : DateFormat('dd MMM yyyy').format(d);
}

/// TOTAL row for a report whose rows are already built as text: every column named in [sum] is
/// added up (whole numbers stay whole), "Total" goes in the first column, the rest stay blank.
List<Object?>? totalsOf(List<String> headers, List<List<Object?>> rows, Set<String> sum) {
  if (rows.isEmpty) return null;
  return [
    for (var c = 0; c < headers.length; c++)
      if (c == 0)
        'Total'
      else if (!sum.contains(headers[c]))
        ''
      else
        () {
          final cells = [for (final r in rows) c < r.length ? (r[c] ?? '').toString() : ''];
          final total = cells.fold<double>(0, (s, v) => s + (double.tryParse(v) ?? 0));
          return cells.any((v) => v.contains('.')) ? total.toStringAsFixed(2) : total.round().toString();
        }()
  ];
}
