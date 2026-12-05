import '../utils/format.dart';
import 'restaurant_tax.dart';

/// Tenant billing switches, read from the `printConfig` the server returns on login/me
/// (same source the web ProcessPaymentDialog uses: useAuth().printConfig).
class BillConfig {
  final bool gstRegistered;
  final bool vatRegistered;
  final bool serviceChargeEnabled;
  final double serviceChargePercent;
  final bool discountReasonMandatory;
  /// The server takes food GST from the Stock Group only (see [serverTaxesFoodByStockGroup]).
  final bool stockGroupTax;

  const BillConfig({
    this.gstRegistered = false,
    this.vatRegistered = false,
    this.serviceChargeEnabled = true,
    this.serviceChargePercent = 0,
    this.discountReasonMandatory = false,
    this.stockGroupTax = false,
  });

  factory BillConfig.fromPrintConfig(Map<String, dynamic> pc) => BillConfig(
        gstRegistered: pc['gstRegistered'] == true,
        vatRegistered: pc['vatRegistered'] == true,
        // Defaults to ON server-side (tenantModel.serviceChargeEnabled) — only an explicit false
        // turns it off; web: `printConfig?.serviceChargeEnabled ?? true`.
        serviceChargeEnabled: pc['serviceChargeEnabled'] != false,
        serviceChargePercent: toDouble(pc['serviceChargePercent']),
        discountReasonMandatory: pc['discountReasonMandatory'] == true,
        stockGroupTax: serverTaxesFoodByStockGroup(pc),
      );

  /// Same config with service charge removed (split-checkout endpoint has no service charge).
  BillConfig get withoutServiceCharge => withServiceCharge(enabled: false, percent: 0);

  BillConfig withServiceCharge({required bool enabled, required double percent}) => BillConfig(
        gstRegistered: gstRegistered,
        vatRegistered: vatRegistered,
        serviceChargeEnabled: enabled,
        serviceChargePercent: percent,
        discountReasonMandatory: discountReasonMandatory,
        stockGroupTax: stockGroupTax,
      );
}

/// One billable line. [isBar] mirrors the web `isBarItem`: category contains "bar".
class BillLine {
  final double amount;
  final bool isBar;
  /// The item's Stock Group rate in force now, when it has one.
  final TaxRate? group;
  const BillLine(this.amount, {this.isBar = false, this.group});
}

bool isBarCategory(String category) => category.toLowerCase().contains('bar');

double _r2(double v) => (v * 100).round() / 100;

/// A line amount after its per-item % discount — web `adjustedRows[].adjustedAmount`
/// (ProcessPaymentDialog.jsx: `round2(lineTotal * min(pct,100) / 100)` is taken off).
double itemDiscountedAmount(double amount, double pct) {
  final p = pct.clamp(0, 100).toDouble();
  final off = p > 0 ? _r2(amount * p / 100) : 0.0;
  return amount - off;
}

/// The Overall discount in ₹ — web `overallDiscAmt`. [type] is `percent` or `flat`; [subtotalAdj] is the
/// sum of the (already item-discounted) lines.
double overallDiscountAmount(double subtotalAdj, String type, double value) {
  if (type == 'percent') return _r2(subtotalAdj * value.clamp(0, 100) / 100);
  return value.clamp(0, subtotalAdj).toDouble();
}

/// Result of [computeBill]. Every figure mirrors a variable of the same meaning in
/// client/src/views/restaurant/tables/components/ProcessPaymentDialog.jsx (lines ~417-471).
class BillTotals {
  final double subtotal; // sum of lines before the overall discount
  final double discount;
  final double postDiscSubtotal; // what the checkout API calls `subtotal`
  final double serviceCharge;
  final double vat;
  final double cgst;
  final double sgst;
  final double gst;
  final double grandExact;
  final double grandRounded;
  final double roundOff;
  /// Goes on the receipt as 'taxLabel'.
  final String taxLabel;
  final String vatLabel;
  /// After "CGST" / "SGST", e.g. " (2.5%)"; '' when the bill has no single GST rate.
  final String halfRateLabel;

  const BillTotals({
    required this.subtotal,
    required this.discount,
    required this.postDiscSubtotal,
    required this.serviceCharge,
    required this.vat,
    required this.cgst,
    required this.sgst,
    required this.gst,
    required this.grandExact,
    required this.grandRounded,
    required this.roundOff,
    this.taxLabel = 'GST (5%)',
    this.vatLabel = 'VAT (10%)',
    this.halfRateLabel = ' (2.5%)',
  });

  double get tax => vat + gst;

  /// The same bill collected at [payable] (section-wise rounding).
  BillTotals payableAt(double payable) => BillTotals(
        subtotal: subtotal,
        discount: discount,
        postDiscSubtotal: postDiscSubtotal,
        serviceCharge: serviceCharge,
        vat: vat,
        cgst: cgst,
        sgst: sgst,
        gst: gst,
        grandExact: grandExact,
        grandRounded: payable,
        roundOff: _r2(payable - grandExact),
        taxLabel: taxLabel,
        vatLabel: vatLabel,
        halfRateLabel: halfRateLabel,
      );
}

/// [discount] is the already-resolved overall discount in ₹ (convert % before calling).
BillTotals computeBill(List<BillLine> lines,
    {required double discount, required BillConfig cfg}) {
  final subtotal = lines.fold<double>(0, (s, l) => s + l.amount);
  final disc = discount.clamp(0, subtotal).toDouble();
  final post = (subtotal - disc).clamp(0, double.infinity).toDouble();

  final scPct = cfg.serviceChargeEnabled
      ? (cfg.serviceChargePercent > 0 ? cfg.serviceChargePercent : 0.0)
      : 0.0;
  final sc = _r2(post * scPct / 100);
  final taxBase = post + sc;

  final barSub =
      lines.where((l) => l.isBar).fold<double>(0, (s, l) => s + l.amount);
  final barFraction = subtotal > 0 ? barSub / subtotal : 0.0;

  // Non-registered tenants carry NO tax at all (agent.md §8) — not computed, not zeroed-and-hidden.
  final double vat, gst, cgst, sgst;
  var taxLabel = '';
  var vatLabel = 'VAT (10%)';
  var halfRateLabel = ' (2.5%)';
  if (cfg.stockGroupTax || lines.any((l) => l.group != null)) {
    final t = computeRestaurantTax(
      [for (final l in lines) (amount: l.amount, isBar: l.isBar, group: l.group)],
      netAmount: taxBase,
      gstRegistered: cfg.gstRegistered,
      vatRegistered: cfg.vatRegistered,
      foodDefaultGst: cfg.stockGroupTax ? 0 : 5,
    );
    vat = t.vat;
    gst = t.gst;
    cgst = t.cgst;
    sgst = t.cgst;
    taxLabel = t.label;
    vatLabel = vatRowLabel(t.label);
    halfRateLabel = t.halfRateLabel;
  } else {
    vat = cfg.vatRegistered && !cfg.gstRegistered
        ? _r2(taxBase * 0.1)
        : (cfg.gstRegistered && cfg.vatRegistered
            ? _r2(taxBase * barFraction * 0.1)
            : 0.0);
    gst = cfg.gstRegistered ? _r2(taxBase * (1 - barFraction) * 0.05) : 0.0;
    cgst = _r2(gst / 2);
    sgst = _r2(gst - cgst);
    taxLabel = vat > 0 && gst == 0 ? 'VAT (10%)' : 'GST (5%)';
  }

  final grandExact = post + sc + vat + gst;
  final rounded = grandExact.roundToDouble();
  return BillTotals(
    subtotal: subtotal,
    discount: disc,
    postDiscSubtotal: post,
    serviceCharge: sc,
    vat: vat,
    cgst: cgst,
    sgst: sgst,
    gst: gst,
    grandExact: grandExact,
    grandRounded: rounded,
    roundOff: _r2(rounded - grandExact),
    taxLabel: taxLabel,
    vatLabel: vatLabel,
    halfRateLabel: halfRateLabel,
  );
}
