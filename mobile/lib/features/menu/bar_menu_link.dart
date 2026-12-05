import '../../core/data/restaurant_repository.dart';
import '../../core/utils/format.dart';

/// "Bar Item" on the menu item form (web barInventory/useBarMenuLink.js + BarStockSection.jsx,
/// module `bar-inventory`). When on, the item's sizes come from bar lines (30 / 60 / 90 / 180 ml,
/// Full Bottle or Other) with their rates; on save the missing rate names are created, the bar item
/// is reused or created, and one menu link per rate tells the server what each sale takes from stock.
const barSizes = [
  ('30', '30 ml'),
  ('60', '60 ml'),
  ('90', '90 ml'),
  ('180', '180 ml'),
  ('full', 'Full Bottle'),
];
const barOther = 'other';
const barNewItem = '__new__';

/// "30 ML", "30ml" and "30 ml" are the same rate name.
bool barSameName(String a, String b) =>
    a.toLowerCase().replaceAll(RegExp(r'\s+'), '') == b.toLowerCase().replaceAll(RegExp(r'\s+'), '');

/// Web `guessTake`: what one sale takes, read from a rate / item name. "30 ml" = 30 ML, "Full Bottle"
/// = one bottle; a size equal to the bottle = one bottle. ('ml', '') when the name does not say.
({String use, String qty}) barGuessTake(String rateName, num bottleSize) {
  final ml = RegExp(r'(\d+(?:\.\d+)?)\s*ml\b', caseSensitive: false).firstMatch(rateName);
  if (ml != null) {
    return double.parse(ml.group(1)!) == bottleSize ? (use: 'bottle', qty: '1') : (use: 'ml', qty: ml.group(1)!);
  }
  if (RegExp(r'half|quarter|\d\s*/\s*\d', caseSensitive: false).hasMatch(rateName)) return (use: 'ml', qty: '');
  if (RegExp(r'bottle|btl', caseSensitive: false).hasMatch(rateName)) return (use: 'bottle', qty: '1');
  return (use: 'ml', qty: '');
}

class BarLine {
  String size; // a barSizes key or barOther
  String rateName; // Other only
  String use; // ml | bottle (Other only; presets are guessed)
  String qty;
  String price;
  BarLine({this.size = '30', this.rateName = '', this.use = 'ml', this.qty = '', this.price = ''});

  String get name => size == barOther ? rateName.trim() : barSizes.firstWhere((s) => s.$1 == size).$2;
  ({String use, String qty}) take(num bottle) => size == barOther ? (use: use, qty: qty) : barGuessTake(name, bottle);
}

class BarLinkDraft {
  bool on = false;
  String barItem = barNewItem;
  String? ownName; // null: the stock name follows the menu item name
  String bottleSize = '';
  List<BarLine> lines = [BarLine()];
  ({String use, String qty})? plain; // item without rates
  List<Map<String, dynamic>> existing = []; // links the item had when an edit started
  List<Map<String, dynamic>> barItems = [];
  bool ready = true; // false while an edit waits for its links

  Map<String, dynamic>? get chosen => barItems.where((i) => i['_id'].toString() == barItem).firstOrNull;
  num get bottle => chosen != null ? toDouble(chosen!['bottleSizeMl']) : (double.tryParse(bottleSize) ?? 0);
  String stockName(String menuName) => (ownName ?? menuName).trim();

  List<({String label, String use, String qty, String price})> takes({required bool withRates, required String menuName}) {
    if (!withRates) {
      final p = plain ?? barGuessTake(menuName, bottle);
      return [(label: '', use: p.use, qty: p.qty, price: '')];
    }
    return [
      for (final l in lines)
        (label: l.name, use: l.take(bottle).use, qty: l.take(bottle).qty, price: l.price)
    ];
  }

  /// Web `problem()`: '' when everything needed is filled in.
  String problem({required bool withRates, required String menuName}) {
    if (!on) return '';
    if (chosen == null && stockName(menuName).isEmpty) return 'Bar Item: enter the item name';
    if (chosen == null && !((double.tryParse(bottleSize) ?? 0) >= 1)) return 'Bar Item: enter the bottle size in ML';
    final t = takes(withRates: withRates, menuName: menuName);
    if (t.isEmpty) return 'Bar Item: add at least one line';
    for (final x in t) {
      if (withRates && x.label.isEmpty) return 'Bar Item: enter the rate name of every "Other" line';
      if (withRates && !((double.tryParse(x.price) ?? 0) > 0)) return 'Bar Item: enter the rate of ${x.label}';
      if (!((double.tryParse(x.qty) ?? 0) > 0)) return 'Bar Item: enter what one sale takes for ${x.label.isEmpty ? 'this item' : x.label}';
      if (x.use == 'bottle' && (double.tryParse(x.qty) ?? 0) % 1 != 0) return 'Bar Item: bottles must be a whole number';
    }
    final names = t.map((x) => x.label.toLowerCase().replaceAll(RegExp(r'\s+'), '')).toList();
    return names.toSet().length == names.length ? '' : 'Bar Item: the same size is listed twice';
  }

  /// Turning on: rate options already typed become lines ([rateNames] = rate category id → name).
  void turnOn(List<({String category, String price})> typed, Map<String, String> rateNames) {
    on = true;
    final fromRates = [
      for (final r in typed)
        if (r.category.isNotEmpty)
          () {
            final name = rateNames[r.category] ?? '';
            final preset = barSizes.where((s) => barSameName(s.$2, name)).firstOrNull;
            final g = barGuessTake(name, bottle);
            return BarLine(
                size: preset?.$1 ?? barOther, rateName: preset == null ? name : '', use: g.use, qty: g.qty, price: r.price);
          }(),
    ];
    if (fromRates.isNotEmpty) lines = fromRates;
  }

  /// Editing: the switch starts on when the item has links; its rates and links become lines.
  void load(List<({String name, String price})> rates, List<Map<String, dynamic>> links) {
    existing = links;
    ready = true;
    if (links.isEmpty) return;
    on = true;
    final first = links.first['barItem'];
    barItem = first is Map ? first['_id'].toString() : first.toString();
    final size = first is Map ? toDouble(first['bottleSizeMl']) : 0;
    Map<String, dynamic>? linkOf(String name) => links.where((l) => barSameName((l['rateLabel'] ?? '').toString(), name)).firstOrNull;
    final ls = [
      for (final r in rates)
        () {
          final link = linkOf(r.name);
          final take = link != null ? (use: (link['use'] ?? 'ml').toString(), qty: numQty(toDouble(link['qty']))) : barGuessTake(r.name, size);
          final preset = barSizes.where((s) => barSameName(s.$2, r.name)).firstOrNull;
          final g = preset == null ? null : barGuessTake(preset.$2, size);
          final fits = g != null && g.use == take.use && double.tryParse(g.qty) == double.tryParse(take.qty);
          return BarLine(
              size: fits ? preset!.$1 : barOther, rateName: fits ? '' : r.name, use: take.use, qty: take.qty, price: r.price);
        }(),
    ];
    if (ls.isNotEmpty) lines = ls;
    final p = linkOf('');
    if (p != null) plain = (use: (p['use'] ?? 'ml').toString(), qty: numQty(toDouble(p['qty'])));
  }

  /// Before the menu item is saved: a rate name that exists is reused, a new one is created. Returns
  /// the takes with their rate category ids.
  Future<List<({String label, String category, String use, String qty, String price})>> prepare(
      RestaurantRepository repo, {required bool withRates, required String menuName}) async {
    final t = takes(withRates: withRates, menuName: menuName);
    if (!withRates) return [for (final x in t) (label: '', category: '', use: x.use, qty: x.qty, price: x.price)];
    var cats = await repo.rateCategories();
    final out = <({String label, String category, String use, String qty, String price})>[];
    for (final x in t) {
      var c = cats.where((c) => barSameName(c.name, x.label)).firstOrNull;
      if (c == null) {
        await repo.saveRateCategory(body: {'name': x.label});
        cats = await repo.rateCategories();
        c = cats.where((c) => barSameName(c.name, x.label)).firstOrNull;
      }
      if (c == null) throw StateError('Could not create the rate "${x.label}"');
      out.add((label: c.name, category: c.id, use: x.use, qty: x.qty, price: x.price));
    }
    return out;
  }

  /// After the menu item is saved: links of rates no longer listed (or all of them when the switch
  /// was turned off) are removed; the bar item is reused or created; one link per rate is saved.
  Future<void> save(RestaurantRepository repo, String menuItemId, List<({String label, String category, String use, String qty, String price})> prepared,
      {required String menuName}) async {
    const base = '/api/v1/bar-inventory';
    final kept = on ? prepared.map((p) => p.label).toList() : const <String>[];
    for (final link in existing) {
      if (!kept.any((k) => barSameName(k, (link['rateLabel'] ?? '').toString()))) {
        await repo.api.delete('$base/links/${link['_id']}');
      }
    }
    if (!on) return;
    var id = chosen?['_id']?.toString();
    if (id == null) {
      final name = stockName(menuName);
      final same = barItems
          .where((i) => (i['name'] ?? '').toString().toLowerCase() == name.toLowerCase() && toDouble(i['bottleSizeMl']) == bottle)
          .firstOrNull;
      id = same?['_id']?.toString() ??
          await repo.api.post('$base/items',
              body: {'name': name, 'category': '', 'bottleSizeMl': double.tryParse(bottleSize) ?? 0},
              decode: (j) => (j is Map ? j['_id'] : '').toString());
    }
    for (final p in prepared) {
      await repo.api.postVoid('$base/links',
          body: {'menuItem': menuItemId, 'rateLabel': p.label, 'barItem': id, 'use': p.use, 'qty': double.tryParse(p.qty) ?? 0});
    }
  }
}
