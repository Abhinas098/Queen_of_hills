/// Split Bill arithmetic — a port of the web's rules (RestaurantTablesPOSModule.jsx
/// `getOrderTaxConfig`, `activePeopleSplitBills`, `updateSplitBill`, `handleSplitBillCountChange`).
library;

double round2(double v) => (v * 100).round() / 100;

/// One tax rate for the whole split, by order type. rate 0 = tenant not registered (no tax rows).
({double rate, String label, bool splitGst}) splitTaxConfig(String orderType,
    {required bool gstRegistered, required bool vatRegistered}) {
  if (orderType == 'bar') {
    return vatRegistered
        ? (rate: 0.1, label: 'VAT (10%)', splitGst: false)
        : (rate: 0.0, label: '', splitGst: false);
  }
  return gstRegistered
      ? (rate: 0.05, label: 'GST (5%)', splitGst: true)
      : (rate: 0.0, label: '', splitGst: false);
}

class SplitAmounts {
  final double subtotal;
  final double discount;
  final double tax;
  const SplitAmounts(this.subtotal, this.discount, this.tax);
  double get grandTotal => subtotal - discount + tax;
}

SplitAmounts splitAmounts(
    {required double subtotal, required double discountPercent, required bool includeTax, required double rate}) {
  final sub = subtotal < 0 ? 0.0 : subtotal;
  final disc = discountPercent > 0 ? round2(sub * discountPercent.clamp(0, 100) / 100) : 0.0;
  final tax = includeTax ? round2((sub - disc) * rate) : 0.0;
  return SplitAmounts(sub, disc, tax);
}

/// Changing the number of bills gives every bill the same share.
double equalShare(double total, int count) => count > 0 ? round2(total / count) : 0;

/// Equal shares that add up to [total] exactly: the last bill takes the paise left over by rounding.
List<double> splitShares(double total, int count) {
  if (count <= 0) return const [];
  final share = equalShare(total, count);
  return [for (var i = 0; i < count - 1; i++) share, round2(total - share * (count - 1))];
}

/// After an amount is typed, one other bill takes what remains: the last bill, or — when the last
/// bill itself was typed — the one before it (web leaves that case unallocated). [locked] bills
/// (printed / paid) never change.
List<double?> rebalanceLast(List<double?> amounts, int edited, double total, {Set<int> locked = const {}}) {
  var target = amounts.length - 1;
  while (target >= 0 && (target == edited || locked.contains(target))) {
    target--;
  }
  if (target < 0) return amounts;
  var others = 0.0;
  for (var i = 0; i < amounts.length; i++) {
    final a = amounts[i] ?? 0;
    if (i != target && a > 0) others += a;
  }
  final rest = round2(total - others);
  return [...amounts]..[target] = rest > 0 ? rest : 0.0;
}
