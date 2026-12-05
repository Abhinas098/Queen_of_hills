import '../../../core/utils/format.dart';
import '../../kitchen/data/ops_models.dart';

/// Web `BillingRegister.jsx` EXPORT_COLUMNS — the columns Export and WhatsApp/Email send use on
/// Billing Register and its BTC / Event / On Account variants. Keep in step with web.
const _columns = <({String header, String align, int width})>[
  (header: 'S.No', align: 'center', width: 6),
  (header: 'Bill No', align: 'left', width: 18),
  (header: 'Date', align: 'center', width: 12),
  (header: 'Table', align: 'left', width: 10),
  (header: 'Room', align: 'left', width: 10),
  (header: 'Arrival', align: 'center', width: 10),
  (header: 'Departure', align: 'center', width: 10),
  (header: 'Pax', align: 'center', width: 6),
  (header: 'Particulars', align: 'left', width: 18),
  (header: 'Phone', align: 'left', width: 14),
  (header: 'Company', align: 'left', width: 16),
  (header: 'Amount', align: 'right', width: 11),
  (header: 'Subtotal', align: 'right', width: 11),
  (header: 'Tax', align: 'right', width: 9),
  (header: 'Discount', align: 'right', width: 10),
  (header: 'Service Charge', align: 'right', width: 13),
  (header: 'Cash', align: 'right', width: 9),
  (header: 'Card', align: 'right', width: 9),
  (header: 'UPI', align: 'right', width: 9),
  (header: 'HO Advance', align: 'right', width: 12),
  (header: 'Settlement Pending', align: 'right', width: 16),
  (header: 'Payment Method', align: 'left', width: 14),
  (header: 'Payment Details', align: 'left', width: 24),
  (header: 'Received By', align: 'left', width: 14),
];

List<String> get billingExportHeaders => [for (final c in _columns) c.header];

List<({String align, int width})> get billingExportLayout =>
    [for (final c in _columns) (align: c.align, width: c.width)];

String _two(int n) => n.toString().padLeft(2, '0');

/// Web `fmt` (en-IN dd/mm/yyyy).
String billingDate(Object? v) {
  final d = DateTime.tryParse((v ?? '').toString());
  if (d == null) return '—';
  final l = d.toLocal();
  return '${_two(l.day)}/${_two(l.month)}/${l.year}';
}

/// Web `fmtTime` (en-IN hh:mm am/pm).
String billingTime(Object? v) {
  final d = DateTime.tryParse((v ?? '').toString());
  if (d == null) return '—';
  final l = d.toLocal();
  final h = l.hour % 12 == 0 ? 12 : l.hour % 12;
  return '${_two(h)}:${_two(l.minute)} ${l.hour < 12 ? 'am' : 'pm'}';
}

String _legText(String method, Map details) {
  String v(String k) => (details[k] ?? '').toString().trim();
  String both(String a, String b) => [a, b].where((x) => x.isNotEmpty).join(' · ');
  String tagged(String tag, String k) => v(k).isEmpty ? '' : '$tag: ${v(k)}';
  switch (method) {
    case 'card':
      return both(tagged('Card', 'cardNo'), tagged('UTR', 'utrId'));
    case 'upi':
      return both(v('app'), tagged('Txn', 'transactionId'));
    case 'banktransfer':
      return both(v('bankName'), tagged('UTR', 'utrId'));
  }
  return '';
}

/// Web `paymentDetailText`.
String _paymentDetails(PosTransaction tx) {
  if (tx.paymentMethod == 'split') {
    return tx.splitPayments
        .map((sp) {
          final m = (sp['method'] ?? '').toString();
          return _legText(
              m,
              m == 'card'
                  ? {'cardNo': sp['cardNo'], 'utrId': sp['cardUtrId']}
                  : m == 'upi'
                      ? {'transactionId': sp['upiTransactionId'], 'app': sp['upiApp']}
                      : {'bankName': sp['bankName'], 'utrId': sp['utrId']});
        })
        .where((t) => t.isNotEmpty)
        .join(' | ');
  }
  final d = tx.raw[switch (tx.paymentMethod) {
    'card' => 'cardDetails',
    'upi' => 'upiDetails',
    'banktransfer' => 'bankTransferDetails',
    _ => '',
  }];
  return d is Map ? _legText(tx.paymentMethod, d) : '';
}

/// Web `buildExportRows` + `buildExportTotals`.
({List<List<Object?>> rows, List<Object?> totals}) billingExport(List<PosTransaction> bills) {
  String text(PosTransaction t, String k) => (t.raw[k] ?? '').toString();
  double num_(PosTransaction t, String k) => toDouble(t.raw[k]);
  final rows = <List<Object?>>[
    for (var i = 0; i < bills.length; i++)
      () {
        final t = bills[i];
        return <Object?>[
          i + 1,
          t.billNo,
          billingDate(t.businessDate.isNotEmpty ? '${t.businessDate}T00:00:00' : t.createdAt),
          t.tableName.isNotEmpty ? t.tableName : t.tableCode,
          t.hotelRoomNumber.isEmpty ? '' : 'Room ${t.hotelRoomNumber}',
          billingTime(t.raw['arrivalTime']),
          billingTime(t.raw['departureTime']),
          text(t, 'pax'),
          t.customerName,
          t.customerPhone,
          t.companyName,
          t.total.round(),
          t.subtotal.toStringAsFixed(2),
          t.taxAmount.toStringAsFixed(2),
          t.discountAmount.toStringAsFixed(2),
          t.serviceCharge.toStringAsFixed(2),
          num_(t, 'cash').round(),
          num_(t, 'card').round(),
          num_(t, 'upi').round(),
          num_(t, 'hoAdvance').round(),
          (t.settlementPending ?? 0).round(),
          t.isProvisional ? 'PENDING' : t.paymentMethod.toUpperCase(),
          _paymentDetails(t),
          text(t, 'receivedBy'),
        ];
      }()
  ];
  double sum(double Function(PosTransaction) f) => bills.fold<double>(0, (a, t) => a + f(t));
  final totals = <Object?>[
    '', '', '', '', '', '', '', '', '', '',
    'TOTAL',
    sum((t) => t.total).round(),
    sum((t) => t.subtotal).toStringAsFixed(2),
    sum((t) => t.taxAmount).toStringAsFixed(2),
    sum((t) => t.discountAmount).toStringAsFixed(2),
    sum((t) => t.serviceCharge).toStringAsFixed(2),
    sum((t) => num_(t, 'cash')).round(),
    sum((t) => num_(t, 'card')).round(),
    sum((t) => num_(t, 'upi')).round(),
    sum((t) => num_(t, 'hoAdvance')).round(),
    sum((t) => t.settlementPending ?? 0).round(),
    '', '', '',
  ];
  return (rows: rows, totals: totals);
}
