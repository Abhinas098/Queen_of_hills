import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/utils/format.dart';
import 'cart_controller.dart';
import 'happy_hour.dart';
import 'happy_hour_state.dart';

/// Happy Hour on the lines not sent to the kitchen yet.
///
/// The web saves a table order on every tap, so the offer price and "Add 1 Free" show at once. The
/// phone keeps the KOT in the cart until Send KOT, so it asks the server what the new units cost
/// (`/orders/happy-hour/quote`, the web's Take Away quote). Display only: the cart and its payload
/// keep normal prices, and the server prices the KOT when it is saved.

/// The server's price for new units of one dish size.
typedef HhQuoted = ({double unitPrice, Map<String, dynamic> hh});

String hhVariantKey(String itemId, String selectedUom, String rateLabel) => '$itemId|$selectedUom|$rateLabel';

/// Units of a cart line that no offer has priced yet.
double hhNewUnits(CartLine l) =>
    l.happyHour.isNotEmpty || l.isOpenItem || l.status == 'cancelled' || l.qty <= l.minQty ? 0 : l.qty - l.minQty;

/// The quote request for the cart's new units of dishes an offer covers ([offered] = menu item ids
/// with a badge), or null when there is nothing to ask. Notes are left out so typing one asks nothing.
String? hhQuoteBody(CartState cart,
    {required String? channel,
    required Set<String> offered,
    required bool graceOn,
    required List<Map<String, dynamic>> offers}) {
  if (channel == null || channel.isEmpty || offered.isEmpty) return null;
  final items = [
    for (final l in cart.lines.values)
      if (offered.contains(l.item.id) && hhNewUnits(l) > 0)
        {
          'menuItem': l.item.id,
          'itemId': l.item.id,
          'name': l.item.name,
          'quantity': hhNewUnits(l),
          'unitPrice': l.unitPrice,
          if (l.selectedUom.isNotEmpty) 'selectedUom': l.selectedUom,
          if (l.rateLabel.isNotEmpty) 'rateLabel': l.rateLabel,
        }
  ];
  if (items.isEmpty) return null;
  return jsonEncode({
    'orderType': channel,
    'previousItems': const [],
    'items': items,
    if (graceOn) 'happyHourGrace': true,
    // Not read by the server: a changed offer list asks again.
    'offerIds': [for (final o in offers) '${o['_id']}'],
  });
}

/// Quoted paid lines by dish size.
Map<String, HhQuoted> hhQuotedFrom(Iterable<Map<String, dynamic>> lines) => {
      for (final j in lines)
        if (!hhIsFree(happyHourFieldsOf(j)))
          hhVariantKey('${j['itemId'] ?? ''}', '${j['selectedUom'] ?? ''}', '${j['rateLabel'] ?? ''}'): (
            unitPrice: toDouble(j['unitPrice']),
            hh: happyHourFieldsOf(j),
          )
    };

final happyHourQuoteProvider = FutureProvider.autoDispose.family<Map<String, HhQuoted>, String>((ref, body) async {
  final repo = ref.watch(restaurantRepoProvider);
  var dropped = false;
  ref.onDispose(() => dropped = true);
  // A few quick taps make one request.
  await Future<void>.delayed(const Duration(milliseconds: 250));
  if (dropped) return const {};
  return hhQuotedFrom(await repo.quoteHappyHourPrices(Map<String, dynamic>.from(jsonDecode(body) as Map)));
});

/// How one cart line is shown.
class HhShownLine {
  /// Amount of the whole line.
  final double total;
  /// Price of one unit: of the new units when they are priced differently from the sent ones.
  final double unitPrice;
  /// Offer fields to show on the line; empty for a normal line.
  final Map<String, dynamic> hh;
  /// New units priced differently from the units already sent (Edit KOT).
  final double splitNewUnits;
  /// Units of a free claim the paid units do not earn; the server charges them.
  final double chargedUnits;
  const HhShownLine(
      {required this.total,
      required this.unitPrice,
      this.hh = const {},
      this.splitNewUnits = 0,
      this.chargedUnits = 0});

  bool get free => hhIsFree(hh) && chargedUnits <= 0;

  /// The purple text under the line, or ''.
  String get note {
    if (hh.isEmpty) return '';
    if (chargedUnits > 0) {
      final price = toDouble((hh['happyHourBuyGet'] as Map)['paidPrice']);
      return 'Free not earned yet: ${numQty(chargedUnits)} will be charged at ${inr(price)}';
    }
    final text = happyHourNote(hh, unitPrice);
    return splitNewUnits > 0 ? '+${numQty(splitNewUnits)} new at ${inr(unitPrice)} · $text' : text;
  }
}

class HhCartView {
  /// By cart line key.
  final Map<String, HhShownLine> lines;
  final double subtotal;
  /// Sent and unsent units, for the free-unit hints.
  final List<HhCountLine> counted;
  const HhCartView({required this.lines, required this.subtotal, required this.counted});
}

String _sale(Map terms, String itemId, String rateLabel) =>
    [terms['offerId'], terms['buyQty'], terms['getQty'], itemId, rateLabel].join('|');

Map? _terms(Map<String, dynamic> hh, String selectedUom) {
  final t = hh['happyHourBuyGet'];
  return t is Map && t['auto'] != true && t['scope'] != 'kot' && selectedUom.isEmpty ? t : null;
}

/// The cart as it is shown. [sent] are the table's saved lines outside the cart; [quoted] the
/// server's prices for the new units.
HhCartView happyHourCartView(CartState cart, Map<String, HhQuoted> quoted, List<HhCountLine> sent) {
  final shown = <String, HhShownLine>{};
  final counted = [...sent];
  for (final l in cart.lines.values) {
    HhCountLine count(double qty, Map<String, dynamic> hh) =>
        (itemId: l.item.id, rateLabel: l.rateLabel, selectedUom: l.selectedUom, qty: qty, cancelled: false, hh: hh);
    final units = hhNewUnits(l);
    final q = units > 0 ? quoted[hhVariantKey(l.item.id, l.selectedUom, l.rateLabel)] : null;
    if (q != null && q.hh.isNotEmpty) {
      shown[l.key] = HhShownLine(
          total: l.unitPrice * (l.qty - units) + q.unitPrice * units,
          unitPrice: q.unitPrice,
          hh: q.hh,
          splitNewUnits: l.qty > units ? units : 0);
      counted.add(count(units, q.hh));
    } else {
      shown[l.key] = HhShownLine(total: l.total, unitPrice: l.unitPrice, hh: l.happyHour);
      counted.add(count(l.qty, l.happyHour));
    }
  }

  // Free claims: every buyQty paid units earn getQty free ones (server happyHourBuyGet.js). The
  // claims already saved use up the earned units first; what a new claim lacks is charged.
  final paid = <String, int>{};
  final used = <String, int>{};
  for (final c in counted) {
    final t = _terms(c.hh, c.selectedUom);
    if (t == null || c.cancelled || t['free'] == true) continue;
    final key = _sale(t, c.itemId, c.rateLabel);
    paid[key] = (paid[key] ?? 0) + c.qty.floor();
  }
  for (final c in sent) {
    final t = _terms(c.hh, c.selectedUom);
    if (t == null || c.cancelled || t['free'] != true) continue;
    final key = _sale(t, c.itemId, c.rateLabel);
    used[key] = (used[key] ?? 0) + c.qty.floor();
  }
  for (final l in cart.lines.values) {
    final t = _terms(l.happyHour, l.selectedUom);
    if (t == null || t['free'] != true || l.status == 'cancelled') continue;
    final key = _sale(t, l.item.id, l.rateLabel);
    final buy = toDouble(t['buyQty']).floor();
    final earned = buy < 1 ? 0 : ((paid[key] ?? 0) ~/ buy) * toDouble(t['getQty']).floor();
    final left = earned - (used[key] ?? 0);
    final claimed = l.qty.floor();
    final granted = left < 0 ? 0 : (left < claimed ? left : claimed);
    used[key] = (used[key] ?? 0) + claimed;
    final charged = (claimed - granted).toDouble();
    if (charged > 0) {
      shown[l.key] = HhShownLine(
          total: charged * toDouble(t['paidPrice']), unitPrice: 0, hh: l.happyHour, chargedUnits: charged);
    }
  }

  return HhCartView(lines: shown, subtotal: shown.values.fold(0.0, (s, l) => s + l.total), counted: counted);
}
