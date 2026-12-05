import 'restaurant_tax.dart';

/// The same row amount on a server that takes food GST from the Stock Group (web taxLines +
/// computeRestaurantTax, tax rounded to a rupee).
({double tax, double total}) roomServiceItemAmount({
  required double subtotal,
  required List<TaxLine> lines,
  required bool gstRegistered,
  required bool vatRegistered,
}) {
  final tax = computeRestaurantTax(lines,
          netAmount: subtotal, gstRegistered: gstRegistered, vatRegistered: vatRegistered)
      .tax
      .roundToDouble();
  return (tax: tax, total: subtotal + tax);
}

/// Web RoomServicePendingPanel row amount: the pending order's value INCLUDING tax — bar share at
/// VAT 10%, dining share at GST 5% (only what the tenant is registered for), tax rounded to a rupee.
/// No discount or service charge: none has been chosen for a still-pending order.
({double tax, double total}) roomServiceAmount({
  required double subtotal,
  required double barSubtotal,
  required bool gstRegistered,
  required bool vatRegistered,
}) {
  final barFraction = subtotal > 0 ? barSubtotal / subtotal : 0.0;
  final vat = vatRegistered && !gstRegistered
      ? subtotal * 0.1
      : (gstRegistered && vatRegistered ? subtotal * barFraction * 0.1 : 0.0);
  final gst = gstRegistered ? subtotal * (1 - barFraction) * 0.05 : 0.0;
  final tax = (vat + gst).roundToDouble();
  return (tax: tax, total: subtotal + tax);
}
