import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/utils/format.dart';
import '../auth/auth_state.dart';
import '../menu/data/menu_models.dart';

/// Offers running now (GET /orders/happy-hour/running) — web `useHappyHourOnScreen`. Refreshed every
/// 30 s while an order screen watches it. Only labels, badges and hints depend on this: every price
/// is decided by the server. A failed refresh keeps the offers whose slot has not ended.
final runningHappyHourProvider =
    StateNotifierProvider.autoDispose<RunningHappyHourNotifier, List<Map<String, dynamic>>>((ref) {
  final on = ref.watch(currentUserProvider.select((u) => u?.printConfig['happyHourEnabled'] == true));
  return RunningHappyHourNotifier(ref.watch(restaurantRepoProvider), enabled: on);
});

class RunningHappyHourNotifier extends StateNotifier<List<Map<String, dynamic>>> {
  final RestaurantRepository _repo;
  Timer? _timer;
  RunningHappyHourNotifier(this._repo, {required bool enabled}) : super(const []) {
    if (!enabled) return;
    load();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) => load());
  }

  Future<void> load() async {
    try {
      final list = await _repo.runningHappyHour();
      if (mounted) state = list;
    } catch (_) {
      if (mounted) state = state.where((o) => _endsAt(o).isAfter(DateTime.now())).toList();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}

DateTime _endsAt(Map o) => DateTime.tryParse((o['endsAt'] ?? '').toString())?.toLocal() ?? DateTime(0);

/// What the order screen shows for the offers running now on one channel (web hook's return value).
class HappyHourScreen {
  /// An offer is running on this channel (bar shown).
  final bool running;
  /// Latest end among running offers (the "Till" time; the end of grace in grace time).
  final DateTime? endsAt;
  /// Every running offer is past its own end: grace time.
  final bool grace;
  final int graceSeconds;
  /// Offers that apply to items added now (none while the order is off; grace ones only with grace on).
  final List<Map<String, dynamic>> offers;
  /// menu item id → badge text ("20% OFF", "Buy 2 Get 1", "30 ML ₹150").
  final Map<String, String> labels;
  const HappyHourScreen({
    this.running = false,
    this.endsAt,
    this.grace = false,
    this.graceSeconds = 0,
    this.offers = const [],
    this.labels = const {},
  });
  static const none = HappyHourScreen();
}

/// Short badge text for one offer on one menu item, or '' — mirrors web `badgeText`
/// (server happyHourPricing.js targetsLine()).
String hhBadgeText(Map offer, MenuItem item) {
  final listed = [
    for (final e in (offer['items'] as List? ?? const []))
      if (e is Map && (e['menuItem'] ?? '').toString() == item.id) e
  ];
  final type = (offer['offerType'] ?? '').toString();
  if (type == 'special-price') {
    return listed
        .map((e) => '${(e['rateLabel'] ?? '').toString().isNotEmpty ? '${e['rateLabel']} ' : ''}₹${numQty(toDouble(e['specialPrice']))}')
        .join(', ');
  }
  final cats = [for (final c in (offer['categories'] as List? ?? const [])) c.toString()];
  final inCategory = cats.contains(item.category.toLowerCase());
  if (listed.isEmpty && !inCategory) return '';
  final text = type == 'percent'
      ? '${numQty(toDouble(offer['percent']))}% OFF'
      : 'Buy ${numQty(toDouble(offer['buyQty']))} Get ${numQty(toDouble(offer['getQty']))}';
  if (inCategory || listed.any((e) => e['sizeOnly'] != true)) return text;
  return '${listed.map((e) => (e['rateLabel'] ?? '').toString().isEmpty ? 'Regular' : e['rateLabel']).join(', ')} $text';
}

/// What a running Happy Hour gives one size of an item, for showing before it is added — web
/// happyHourPreview.js. The server decides the real price: the lowest special price first, then each
/// % off. Null when no offer covers it.
({double offerPrice, String buyGetText, bool atBill})? happyHourPreview(List<Map<String, dynamic>> offers,
    {required MenuItem item, String rateLabel = '', required double price}) {
  final category = item.category.toLowerCase();
  List<Map> entriesOf(Map o) => [
        for (final e in (o['items'] as List? ?? const []))
          if (e is Map && '${e['menuItem']}' == item.id) e
      ];
  bool coversItem(Map o) =>
      entriesOf(o).any((e) => e['sizeOnly'] != true || '${e['rateLabel'] ?? ''}' == rateLabel) ||
      (o['categories'] as List? ?? const []).contains(category);

  final specials = <({Map offer, double value})>[];
  for (final o in offers.where((o) => o['offerType'] == 'special-price')) {
    final entry = entriesOf(o).where((e) => '${e['rateLabel'] ?? ''}' == rateLabel).firstOrNull;
    final value = toDouble(entry?['specialPrice']);
    if (value > 0 && value < price) specials.add((offer: o, value: value));
  }
  specials.sort((a, b) => a.value.compareTo(b.value));

  final percents = [
    for (final o in offers)
      if (o['offerType'] == 'percent' && toDouble(o['percent']) > 0 && coversItem(o)) o
  ];
  final buyGets = [for (final o in offers) if (o['offerType'] == 'buy-get' && coversItem(o)) o];
  final applied = [if (specials.isNotEmpty) specials.first.offer, ...percents, ...buyGets];
  if (applied.isEmpty) return null;

  var offerPrice = specials.isEmpty ? price : specials.first.value;
  for (final o in percents) {
    final percent = toDouble(o['percent']);
    offerPrice *= 1 - (percent > 100 ? 100 : percent) / 100;
  }
  // Of several buy-get offers the server uses the one that gives the largest share free.
  double share(Map o) => toDouble(o['getQty']) / (toDouble(o['buyQty']) + toDouble(o['getQty']));
  buyGets.sort((a, b) => share(b).compareTo(share(a)));
  final best = buyGets.firstOrNull;

  return (
    offerPrice: ((offerPrice + 2.220446049250313e-16) * 100).round() / 100,
    buyGetText: best == null ? '' : 'Buy ${numQty(toDouble(best['buyQty']))} Get ${numQty(toDouble(best['getQty']))}',
    // A bill-time offer is priced when the bill is made, not when the item is added.
    atBill: applied.any((o) => o['timingMode'] == 'bill-time'),
  );
}

HappyHourScreen happyHourScreenFor({
  required List<Map<String, dynamic>> offers,
  required String? channel,
  required List<MenuItem> menu,
  required bool off,
  required bool graceOn,
  DateTime? now,
}) {
  if (channel == null || channel.isEmpty || offers.isEmpty) return HappyHourScreen.none;
  final t = now ?? DateTime.now();
  final running = [
    for (final o in offers)
      if ((o['channels'] as List? ?? const []).map((c) => c.toString()).contains(channel) && _endsAt(o).isAfter(t)) o
  ];
  if (running.isEmpty) return HappyHourScreen.none;
  final applying = off ? <Map<String, dynamic>>[] : running.where((o) => o['grace'] != true || graceOn).toList();
  final labels = _labelsFor(applying, menu);
  final endsAt = running.map(_endsAt).reduce((a, b) => a.isAfter(b) ? a : b);
  final grace = running.every((o) => o['grace'] == true);
  return HappyHourScreen(
    running: true,
    endsAt: endsAt,
    grace: grace,
    graceSeconds: grace ? (toDouble(running.first['graceMinutes']) * 60).round() : 0,
    offers: applying,
    labels: labels,
  );
}

List<Map<String, dynamic>> _labelOffers = const [];
List<MenuItem>? _labelMenu;
Map<String, String> _labels = const {};

/// Badge text for the whole menu. An order screen asks several times a frame, so the last answer is
/// kept while the menu and the applying offers are the same objects.
Map<String, String> _labelsFor(List<Map<String, dynamic>> applying, List<MenuItem> menu) {
  if (applying.isEmpty) return const {};
  if (identical(menu, _labelMenu) && applying.length == _labelOffers.length) {
    var same = true;
    for (var i = 0; same && i < applying.length; i++) {
      same = identical(applying[i], _labelOffers[i]);
    }
    if (same) return _labels;
  }
  final labels = <String, String>{};
  for (final item in menu) {
    final texts = [for (final o in applying) hhBadgeText(o, item)].where((s) => s.isNotEmpty).toList();
    if (texts.isNotEmpty) labels[item.id] = texts.join(' + ');
  }
  _labelMenu = menu;
  _labelOffers = applying;
  return _labels = labels;
}

/// One order line as the free-unit count needs it.
typedef HhCountLine = ({String itemId, String rateLabel, String selectedUom, double qty, bool cancelled, Map<String, dynamic> hh});

String _saleKey(Map terms, String itemId, String rateLabel) =>
    [terms['offerId'], terms['buyQty'], terms['getQty'], itemId, rateLabel].join('|');

bool _isCounted(HhCountLine l) {
  final t = l.hh['happyHourBuyGet'];
  return t is Map && t['auto'] != true && t['scope'] != 'kot' && !l.cancelled && l.selectedUom.isEmpty;
}

/// Web `freeUnitHints`: Buy X Get Y free units that are earned but not on the order yet, keyed by
/// item id + rate label. A free unit is never added by itself — staff add each one ("Add Free") and
/// the server checks each claim. Only offers that apply right now can give a new unit free.
Map<String, ({int free, Map<String, dynamic> paidHh, String itemId, String rateLabel})> freeUnitHints(
    Iterable<HhCountLine> lines, List<Map<String, dynamic>> applying) {
  final running = {
    for (final o in applying)
      if (o['offerType'] == 'buy-get') (o['_id'] ?? '').toString()
  };
  final sales = <String, ({Map terms, int paid, int added, HhCountLine? paidLine})>{};
  for (final l in lines) {
    if (!_isCounted(l)) continue;
    final terms = l.hh['happyHourBuyGet'] as Map;
    if (!running.contains((terms['offerId'] ?? '').toString())) continue;
    final key = _saleKey(terms, l.itemId, l.rateLabel);
    final s = sales[key] ?? (terms: terms, paid: 0, added: 0, paidLine: null);
    final units = l.qty.floor();
    sales[key] = terms['free'] == true
        ? (terms: s.terms, paid: s.paid, added: s.added + units, paidLine: s.paidLine)
        : (terms: s.terms, paid: s.paid + units, added: s.added, paidLine: l);
  }
  final hints = <String, ({int free, Map<String, dynamic> paidHh, String itemId, String rateLabel})>{};
  for (final s in sales.values) {
    final buy = toDouble(s.terms['buyQty']).floor();
    final get = toDouble(s.terms['getQty']).floor();
    final paid = s.paidLine;
    if (paid == null || buy < 1 || get < 1) continue;
    final free = (s.paid ~/ buy) * get - s.added;
    if (free > 0) {
      hints['${paid.itemId}|${paid.rateLabel}'] =
          (free: free, paidHh: paid.hh, itemId: paid.itemId, rateLabel: paid.rateLabel);
    }
  }
  return hints;
}

/// The Happy Hour fields of a free claim made from a paid Buy X Get Y line (web `addFreeUnit`).
Map<String, dynamic> freeClaimOf(Map<String, dynamic> paidHh) => {
      ...paidHh,
      'happyHourBuyGet': {...(paidHh['happyHourBuyGet'] as Map), 'free': true},
    };

/// The channel offers are checked against for a table (web happyHourChannel): an event order is
/// 'event', else the order's type, else the table's Channel Master zone.
String? happyHourChannelFor({required bool isEvent, String? orderType, required String tableZone}) =>
    isEvent ? 'event' : ((orderType ?? '').isNotEmpty ? orderType : tableZone);

/// Is this screen's bar in "off" state (web HappyHourBar `off` prop).
bool hhBarOff(HappyHourScreen s, {required bool orderOff, required bool graceOn}) =>
    s.grace ? (orderOff || !graceOn) : orderOff;

