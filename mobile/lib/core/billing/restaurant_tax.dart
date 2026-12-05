/// Restaurant tax per item: a port of the web tables/restaurantTax.js (server
/// utils/restaurantBillItems.js). An item takes its Stock Group's rate; without one a bar item is
/// VAT 10% and food has no GST. A change there must be made here too.
library;

/// A server that has not been updated yet still bills food without a Stock Group at GST 5%. The
/// `compactKotEnabled` key reached the login / me answer in the same release as the new rule, so its
/// presence says which rule the server saving the bill follows.
bool serverTaxesFoodByStockGroup(Map<String, dynamic> printConfig) => printConfig.containsKey('compactKotEnabled');

const barVatRate = 10.0;

typedef TaxRate = ({double rate, bool vat}); // rate in percent

/// A menu item's Stock Group tax, as the menu endpoint sends it (populated `stockGroup`).
class StockTax {
  final bool vat;
  final List<({DateTime from, double rate})> history;
  const StockTax({required this.vat, required this.history});

  /// Null when there is no group, it is switched off, or it has no dated rate.
  static StockTax? fromJson(Object? json) {
    if (json is! Map || json['active'] == false) return null;
    final rows = json['rateHistory'];
    if (rows is! List) return null;
    final history = <({DateTime from, double rate})>[];
    for (final r in rows) {
      if (r is! Map) continue;
      final from = DateTime.tryParse('${r['effectiveFrom'] ?? ''}');
      if (from == null) continue;
      final rate = r['rate'];
      history.add((from: from, rate: rate is num ? rate.toDouble() : double.tryParse('$rate') ?? 0));
    }
    if (history.isEmpty) return null;
    return StockTax(vat: json['taxType'] == 'VAT', history: history);
  }

  /// The rate in force at [at] (now), or null when every rate starts later.
  TaxRate? rateAt([DateTime? at]) {
    final now = at ?? DateTime.now();
    ({DateTime from, double rate})? best;
    for (final r in history) {
      if (!r.from.isAfter(now) && (best == null || r.from.isAfter(best.from))) best = r;
    }
    return best == null ? null : (rate: best.rate, vat: vat);
  }
}

typedef TaxLine = ({double amount, bool isBar, TaxRate? group});

class RestaurantTax {
  final double cgst;
  final double vat;
  final double gst;
  /// 'GST (12%)', 'VAT (10%)', 'Tax', or the bare name when the bill has no single rate.
  final String label;
  final bool splitGst;
  /// " (6%)" for the CGST / SGST rows, '' without a single GST rate.
  final String halfRateLabel;
  const RestaurantTax(
      {required this.cgst,
      required this.vat,
      required this.gst,
      required this.label,
      required this.splitGst,
      required this.halfRateLabel});
  double get tax => _r2(gst + vat);
}

double _r2(double v) => (v * 100).round() / 100;

/// 12.0 → "12", 2.5 → "2.5" (JS `+n.toFixed(2)`).
String taxPct(double n) {
  final v = _r2(n);
  return v == v.roundToDouble() ? '${v.round()}' : '$v';
}

/// [netAmount] is what is taxed (after discount); it is shared between the lines by their amounts.
/// [foodDefaultGst] is the GST of food without a Stock Group: 0, or 5 on a server not yet updated.
RestaurantTax computeRestaurantTax(List<TaxLine> lines,
    {double? netAmount, required bool gstRegistered, required bool vatRegistered, double foodDefaultGst = 0}) {
  final raw = lines.fold<double>(0, (s, l) => s + l.amount);
  final net = netAmount ?? raw;
  var cgst = 0.0;
  var vat = 0.0;
  final gstRates = <double>{};
  final vatRates = <double>{};
  for (final line in lines) {
    final t = line.group ??
        (line.isBar ? (rate: barVatRate, vat: true) : (rate: foodDefaultGst, vat: false));
    final rate = (t.vat ? vatRegistered : gstRegistered) ? t.rate : 0.0;
    if (!(rate > 0) || !(raw > 0)) continue;
    final share = _r2(line.amount / raw * net);
    if (t.vat) {
      vat += _r2(share * rate / 100);
      vatRates.add(rate);
    } else {
      cgst += _r2(share * rate / 200);
      gstRates.add(rate);
    }
  }
  cgst = _r2(cgst);
  vat = _r2(vat);
  final gst = _r2(cgst * 2);
  final gstRate = gstRates.length == 1 ? gstRates.first : null;
  final vatRate = vatRates.length == 1 ? vatRates.first : null;
  String named(String name, double? rate) => rate == null ? name : '$name (${taxPct(rate)}%)';
  var label = gstRegistered ? 'GST' : 'VAT';
  if (gst > 0 && vat > 0) {
    label = 'Tax';
  } else if (gst > 0) {
    label = named('GST', gstRate);
  } else if (vat > 0) {
    label = named('VAT', vatRate);
  }
  return RestaurantTax(
    cgst: cgst,
    vat: vat,
    gst: gst,
    label: label,
    splitGst: gst > 0 && vat == 0,
    halfRateLabel: gstRate == null ? '' : ' (${taxPct(gstRate / 2)}%)',
  );
}

/// For CGST / SGST rows: " (6%)" from "GST (12%)", nothing when the bill has no single GST rate.
String halfRateSuffix(String taxLabel) {
  final m = RegExp(r'^GST \(([\d.]+)%\)').firstMatch(taxLabel);
  final n = m == null ? null : double.tryParse(m[1]!);
  return n == null ? '' : ' (${taxPct(n / 2)}%)';
}

String vatRowLabel(String taxLabel) => taxLabel.startsWith('VAT') ? taxLabel : 'VAT';
