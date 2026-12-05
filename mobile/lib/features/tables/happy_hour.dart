import '../../core/utils/format.dart';

/// Happy Hour on an order / bill line — a port of the web helpers in
/// client/src/views/restaurant/tables/utils.js (isHappyHourLine, happyHourFields, normalUnitPrice,
/// happyHourNote, happyHourSavings, orderLineKey).
///
/// A line that an offer priced carries `happyHourOffers` + `regularPrice` (the normal price); its
/// `unitPrice` is the offer price. Such a line keeps its own price, never merges with a normal line,
/// and is copied as a whole. A normal line carries none of these fields (absent, not zeroed —
/// agent.md §8), so tenants without Happy Hour send exactly what they sent before.
const happyHourKeys = ['happyHourOffers', 'regularPrice', 'happyHourBuyGet', 'happyHourBill'];

/// The Happy Hour fields of a raw server line, or `{}` for a normal line (server happyHourLine.js:
/// an offer list AND a positive regular price are both required).
Map<String, dynamic> happyHourFieldsOf(Map j) {
  final offers = j['happyHourOffers'];
  final regular = toDouble(j['regularPrice']);
  if (offers is! List || offers.whereType<Map>().isEmpty || regular <= 0) return const {};
  return {
    'happyHourOffers': [for (final o in offers.whereType<Map>()) Map<String, dynamic>.from(o)],
    'regularPrice': regular,
    if (j['happyHourBuyGet'] is Map) 'happyHourBuyGet': Map<String, dynamic>.from(j['happyHourBuyGet'] as Map),
    if (j['happyHourBill'] is Map) 'happyHourBill': Map<String, dynamic>.from(j['happyHourBill'] as Map),
  };
}

bool isHappyHour(Map<String, dynamic> hh) => hh.isNotEmpty;

double hhRegularPrice(Map<String, dynamic> hh) => toDouble(hh['regularPrice']);

bool hhIsFree(Map<String, dynamic> hh) =>
    hh['happyHourBuyGet'] is Map && (hh['happyHourBuyGet'] as Map)['free'] == true;

List<Map> hhOffers(Map<String, dynamic> hh) =>
    hh['happyHourOffers'] is List ? (hh['happyHourOffers'] as List).whereType<Map>().toList() : const [];

/// Offer names, for the "Happy Hour" chip on an order line.
String hhOfferNames(Map<String, dynamic> hh) =>
    hhOffers(hh).map((o) => (o['name'] ?? '').toString()).where((n) => n.isNotEmpty).toSet().join(', ');

/// Web `happyHourNote`: the bill text under an offer line; '' for a normal line.
String happyHourNote(Map<String, dynamic> hh, double unitPrice) {
  if (!isHappyHour(hh)) return '';
  final normal = hhRegularPrice(hh);
  if (hhIsFree(hh)) return 'Happy Hour FREE (normal Rs.${normal.toStringAsFixed(2)})';
  // A paid Buy X Get Y unit with no other offer is at its normal price.
  return unitPrice < normal ? 'Happy Hour (normal Rs.${normal.toStringAsFixed(2)})' : 'Happy Hour';
}

/// Web `happyHourSavings`: what the offer lines saved against their normal price (0 when none).
double happyHourSavings(Iterable<({Map<String, dynamic> hh, double unitPrice, double qty, bool cancelled})> lines) {
  var saved = 0.0;
  for (final l in lines) {
    if (l.cancelled || !isHappyHour(l.hh)) continue;
    final perUnit = hhRegularPrice(l.hh) - l.unitPrice;
    if (perUnit > 0) saved += perUnit * l.qty;
  }
  return (saved * 100).round() / 100;
}

/// Web `orderLineKey` suffix: an offer line is its own line per offer set and price.
String happyHourKeySuffix(Map<String, dynamic> hh, double unitPrice) {
  if (!isHappyHour(hh)) return '';
  final offers = hhOffers(hh).map((o) => '${o['offerId']}${o['grace'] == true ? 'g' : ''}').join('-');
  final free = hhIsFree(hh) ? 'free' : '';
  return '_hh_${offers}_${_num(unitPrice)}$free';
}

String _num(double v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();
