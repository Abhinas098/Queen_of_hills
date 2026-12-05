/// On Account rules (web ProcessPaymentDialog + server `posController`): "Amount Tendered Now" is
/// money paid today and added to the guest / company account, and the bill is then drawn from it.
/// So `balance + tendered` must cover the bill; tendering more than the balance is a top-up.
class OnAccountPreview {
  final bool sufficient;
  /// Balance after this bill (negative = shortfall).
  final double balanceAfter;
  final String message;
  const OnAccountPreview({required this.sufficient, required this.balanceAfter, required this.message});
}

OnAccountPreview onAccountPreview({required double balance, required double tendered, required double total}) {
  final after = double.parse((balance + tendered - total).toStringAsFixed(2));
  final delta = tendered - total;
  String money(double v) => '₹${v.toStringAsFixed(2)}';
  if (after < -0.01) {
    return OnAccountPreview(
        sufficient: false,
        balanceAfter: after,
        message: "Short by ${money(-after)} — increase amount tendered or the guest/company's balance is insufficient.");
  }
  final String message;
  if (delta > 0.01) {
    message = '${money(delta)} will be added to the account as new credit (new balance ${money(after)}).';
  } else if (delta < -0.01) {
    message = '${money(-delta)} will be drawn from the existing balance (new balance ${money(after)}).';
  } else {
    message = 'Bill fully settled from amount tendered — balance stays at ${money(after)}.';
  }
  return OnAccountPreview(sufficient: true, balanceAfter: after, message: message);
}
