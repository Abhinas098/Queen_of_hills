/// Section-wise Bill (Tenant.sectionBillEnabled, 2026-11-28 / round off per section 2026-11-30) — a
/// port of the web tables/sectionBill.js (attachSectionBill, sectionRounding, amountInWords) and of
/// the server's buildSectionEscposBuffer.js layout for the on-screen / PDF text.
///
/// The server works the sections out (POST /bill-sections/compute, the same per-item tax as
/// checkout). The bill keeps the normal layout whenever a section bill does not fit.
library;

import '../../features/tables/happy_hour.dart';
import 'merge_bill_lines.dart';
import 'receipt_template.dart';

const _sectionTypes = {'bill', 'paid', 'due', 'posted', 'estimate'};
final _objectId = RegExp(r'^[0-9a-fA-F]{24}$');

/// Web `skipReason` + the compute request of `attachSectionBill`: the POST /bill-sections/compute body
/// for a bill config, or null when this bill keeps the normal layout (switch off, KOT / White Bill /
/// room service, an item without a menu id, or items that do not add up to the subtotal).
Map<String, dynamic>? sectionComputeRequest(Map<String, dynamic> config, Map<String, dynamic> printConfig) {
  if (printConfig['sectionBillEnabled'] != true || config['sectionBill'] != null) return null;
  if (!_sectionTypes.contains((config['receiptType'] ?? 'bill').toString())) return null;
  if (config['whiteBill'] == true || config['ncBill'] == true || config['orderTypeLabel'] == 'ROOM SERVICE') return null;
  final items = [
    for (final i in (config['items'] as List? ?? const []))
      if (i is Map && i['status'] != 'cancelled') i
  ];
  if (items.isEmpty) return null;
  if (items.any((i) => !(i['isOpenItem'] == true || _objectId.hasMatch('${i['itemId'] ?? ''}')) || !(_n(i['quantity']) > 0))) {
    return null;
  }
  final gross = _r2(items.fold<double>(0, (s, i) => s + _n(i['lineTotal'])));
  if ((gross - _n(config['subtotal'])).abs() > 0.05) return null;
  return {
    'items': [
      for (final i in items)
        {
          'itemId': i['itemId'],
          'isOpenItem': i['isOpenItem'] == true,
          'category': (i['category'] ?? '').toString(),
          'quantity': _n(i['quantity']),
          'unitPrice': _n(i['lineTotal']) / _n(i['quantity']),
        }
    ],
    'discountAmount': _n(config['discountAmount']),
    if ((config['businessDate'] ?? '').toString().isNotEmpty) 'businessDate': config['businessDate'],
  };
}

double _r2(num v) => (v * 100).round() / 100;
double _n(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);

/// Web `sectionRounding`: two or more sections — each section and the service charge are rounded to
/// a whole rupee on their own and added. null for one section.
({List<double> rounded, double roundedCharge, double payable})? sectionRounding(
    List<Map<String, dynamic>>? sections, double serviceCharge) {
  if (sections == null || sections.length < 2) return null;
  final rounded = [for (final s in sections) _n(s['total']).roundToDouble()];
  final charge = serviceCharge.roundToDouble();
  return (rounded: rounded, roundedCharge: charge, payable: rounded.fold<double>(0, (a, b) => a + b) + charge);
}

const _ones = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
];
const _tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

String _two(int n) => n < 20 ? _ones[n] : '${_tens[n ~/ 10]}${n % 10 > 0 ? ' ${_ones[n % 10]}' : ''}';
String _three(int n) => n < 100 ? _two(n) : '${_ones[n ~/ 100]} Hundred${n % 100 > 0 ? ' ${_two(n % 100)}' : ''}';

String _whole(int num) {
  if (num == 0) return 'Zero';
  final crore = num ~/ 10000000;
  num %= 10000000;
  final lakh = num ~/ 100000;
  num %= 100000;
  final thousand = num ~/ 1000;
  num %= 1000;
  return [
    if (crore > 0) '${_three(crore)} Crore',
    if (lakh > 0) '${_three(lakh)} Lakh',
    if (thousand > 0) '${_three(thousand)} Thousand',
    if (num > 0) _three(num),
  ].join(' ');
}

/// Web `amountInWords` (Indian lakh/crore, paise): printed as "Rupees … Only".
String amountInWords(num amount) {
  final v = _r2(amount.abs());
  final rupees = v.floor();
  final paise = ((v - rupees) * 100).round();
  return paise > 0 ? '${_whole(rupees)} and ${_two(paise)} Paise' : _whole(rupees);
}

/// Web `attachSectionBill`'s result for a bill config: `config['sectionBill']` built from the server
/// sections. [unsaved] = printed before checkout (estimate / Final Bill), where the section total is
/// the amount that will be billed; a saved bill prints only if its sections add up to its total.
/// Returns null when the normal bill must print instead.
Map<String, dynamic>? buildSectionBill(
  Map<String, dynamic> config,
  List<Map<String, dynamic>> sections, {
  required bool unsaved,
  required bool sectionRoundOff,
}) {
  if (sections.isEmpty) return null;
  final items = [
    for (final i in (config['items'] as List? ?? const []))
      if (i is Map && i['status'] != 'cancelled') Map<String, dynamic>.from(i)
  ];
  final serviceCharge = _r2(_n(config['serviceChargeAmt']));
  final total = sections.fold<double>(0, (s, x) => s + _n(x['total']));
  final exactTotal = _r2(total + serviceCharge);
  final rounding = sectionRounding(sections, serviceCharge);
  double netBill;
  if (unsaved) {
    netBill = sectionRoundOff && rounding != null ? rounding.payable : exactTotal.roundToDouble();
  } else {
    final billTotal = _n(config['grandTotal']);
    final savedBySection = rounding != null && billTotal.roundToDouble() == rounding.payable;
    if (!savedBySection && (exactTotal - billTotal).abs() > 1) return null;
    final rounded = _n(config['grandTotalRounded']);
    netBill = rounded > 0 ? rounded : billTotal.roundToDouble();
  }
  final bySection = rounding != null && (netBill - rounding.payable).abs() < 0.01;
  return {
    'sections': [
      for (var i = 0; i < sections.length; i++)
        {
          ...sections[i],
          if (bySection) 'roundOff': _r2(rounding.rounded[i] - _n(sections[i]['total'])),
          if (bySection) 'total': rounding.rounded[i],
          'items': mergeBillLines([
            for (final ix in (sections[i]['itemIndexes'] as List? ?? const []))
              if (ix is num && ix.toInt() >= 0 && ix.toInt() < items.length) items[ix.toInt()]
          ]),
          'discountPct': _n(sections[i]['gross']) > 0 ? _r2(_n(sections[i]['discount']) / _n(sections[i]['gross']) * 100) : 0,
        }
    ],
    'serviceCharge': serviceCharge,
    'scPct': _n(config['scPct']),
    'roundOff': _r2(bySection ? rounding.roundedCharge - serviceCharge : netBill - exactTotal),
    'netBill': netBill,
    'amountInWords': amountInWords(netBill),
  };
}

/// The section-wise items + totals block of the 42-column text receipt (server
/// buildSectionEscposBuffer printSection + NET BILL, with the web's per-section round off row).
String sectionBlockText(Map<String, dynamic> bill, {bool hideHsn = false}) {
  const w = 42;
  String col(String l, String r) => l + ' ' * (l.length + r.length >= w ? 1 : w - l.length - r.length) + r;
  String money(num v) => v.toStringAsFixed(2);
  String pct(num v) => '${v.toStringAsFixed(2)}%';
  String center(String s) => s.length >= w ? s : ' ' * ((w - s.length) ~/ 2) + s;
  String whole(num v) => v == v.roundToDouble() ? v.round().toString() : v.toString();
  List<String> wrap(String text, int width) {
    final out = <String>[];
    var cur = '';
    for (final word in text.split(' ')) {
      final x = word.length > width ? word.substring(0, width) : word;
      if (cur.isEmpty) {
        cur = x;
      } else if (cur.length + 1 + x.length <= width) {
        cur += ' $x';
      } else {
        out.add(cur);
        cur = x;
      }
    }
    if (cur.isNotEmpty) out.add(cur);
    return out.isEmpty ? [''] : out;
  }

  final line = '-' * w;
  final b = StringBuffer();
  for (final s in (bill['sections'] as List? ?? const []).whereType<Map>()) {
    b.writeln();
    b.writeln(center('# ${s['name']} #'));
    b.writeln('ITEM'.padRight(20) + 'QTY'.padLeft(6) + 'RATE'.padLeft(8) + 'AMT'.padLeft(8));
    b.writeln(line);
    for (final it in (s['items'] as List? ?? const []).whereType<Map>()) {
      final names = wrap('${it['name']}', 20);
      final q = _n(it['quantity']);
      final qty = '${q == 0 ? '1' : whole(q)}${(it['selectedUom'] ?? '').toString()}';
      for (var k = 0; k < names.length - 1; k++) {
        b.writeln(names[k]);
      }
      b.writeln(names.last.padRight(20) + qty.padLeft(6) + money(_n(it['price'])).padLeft(8) + money(grossAmount(it)).padLeft(8));
      if ((it['hsn'] ?? '').toString().isNotEmpty && !hideHsn) b.writeln('  HSN: ${it['hsn']}');
      if ((it['rateLabel'] ?? '').toString().isNotEmpty) b.writeln('  (${it['rateLabel']})');
      final hh = happyHourFieldsOf(it);
      if (isHappyHour(hh)) b.writeln('  ${happyHourNote(hh, _n(it['unitPrice'] ?? it['price']))}');
      if (shownNote(it).isNotEmpty) b.writeln('  * ${shownNote(it)}');
    }
    b.writeln(line);
    final itemDisc = itemDiscountTotal((s['items'] as List? ?? const []).whereType<Map>());
    b.writeln(col('Quantity: ${whole(_n(s['quantity']))}', 'Gross  ${money(_n(s['gross']) + itemDisc)}'));
    if (itemDisc > 0) b.writeln(col('Item Discount', money(itemDisc)));
    if (_n(s['discount']) > 0) b.writeln(col('Discount @ ${pct(_n(s['discountPct']))}', money(_n(s['discount']))));
    b.writeln(col('Total', money(_n(s['taxable']))));
    for (final t in (s['taxes'] as List? ?? const []).whereType<Map>()) {
      b.writeln(col('Add @ ${pct(_n(t['rate']))} ${t['label'] ?? ''}', money(_n(t['amount']))));
    }
    if (_n(s['roundOff']).abs() >= 0.005) {
      b.writeln(col('Round Off', '${_n(s['roundOff']) > 0 ? '+' : ''}${money(_n(s['roundOff']))}'));
    }
    b.writeln(col('${s['name']} Bill', money(_n(s['total']))));
    b.writeln(line);
  }
  if (_n(bill['serviceCharge']) > 0) {
    b.writeln(col(_n(bill['scPct']) > 0 ? 'Service Charge (${whole(_n(bill['scPct']))}%)' : 'Service Charge',
        money(_n(bill['serviceCharge']))));
  }
  if (_n(bill['roundOff']).abs() >= 0.005) {
    b.writeln(col('Round Off', '${_n(bill['roundOff']) > 0 ? '+' : ''}${money(_n(bill['roundOff']))}'));
  }
  b.writeln(col('NET BILL', 'Rs.${money(_n(bill['netBill']))}'));
  if ((bill['amountInWords'] ?? '').toString().isNotEmpty) {
    for (final l in wrap('Rupees ${bill['amountInWords']} Only', w)) {
      b.writeln(l);
    }
  }
  b.writeln(line);
  return b.toString();
}
