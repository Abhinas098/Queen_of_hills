import '../../core/utils/format.dart';
import '../menu/data/menu_models.dart';
import '../tables/cart_controller.dart' show rateOptionLabel;

/// Happy Hour offer form rules — a port of the web HappyHourOfferDialog / HappyHourOfferRules /
/// happyHourConstants.js. Pure, so they are unit-tested. The server checks the same rules.

const hhDayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hhAllDays = [0, 1, 2, 3, 4, 5, 6];

/// Order types that may not be rows in Channel Master (web BASE_CHANNELS).
const hhBaseChannels = [
  ('dine-in', 'Dine In'),
  ('bar', 'Bar'),
  ('take-away', 'Take Away'),
  ('delivery', 'Delivery'),
];

const hhOfferTypes = [('percent', '% Off'), ('special-price', 'Special Price'), ('buy-get', 'Buy X Get Y')];

const hhTimingHelp = {
  'kot': 'An item gets the offer only if it is added to a KOT within the offer time.',
  'open-table': 'If the table order starts before the offer ends, items added later also get the offer.',
  'bill-time': 'The offer applies only if the bill is made within the offer time, whenever the items were added.',
};

const hhTimingLabels = {'kot': 'By order time', 'open-table': 'Open table', 'bill-time': 'Bill time'};

/// Web `timingModesFor`: the Time Rules the Super Admin left on (all off = order time).
List<String> hhTimingModesFor(Map<String, dynamic> pc) {
  final allowed = [
    if (pc['happyHourRuleOrderTimeEnabled'] != false) 'kot',
    if (pc['happyHourRuleOpenTableEnabled'] != false) 'open-table',
    if (pc['happyHourRuleBillTimeEnabled'] != false) 'bill-time',
  ];
  return allowed.isEmpty ? const ['kot'] : allowed;
}

/// "id|rateLabel" — one size of an item ("id|" = the normal price).
String hhVariantKey(String id, [String rateLabel = '']) => '$id|$rateLabel';
String hhItemIdOf(String key) => key.split('|').first;

/// A % Off / Buy X Get Y item key: "id" = every size, "id|rateLabel" = one size (web sizeKeyOf).
String hhSizeKeyOf(Map e) => e['sizeOnly'] == true
    ? hhVariantKey((e['menuItem'] ?? '').toString(), (e['rateLabel'] ?? '').toString())
    : (e['menuItem'] ?? '').toString();

Map<String, dynamic> hhSizeEntryOf(String key) {
  final i = key.indexOf('|');
  if (i < 0) return {'menuItem': key};
  final rate = key.substring(i + 1);
  return {'menuItem': key.substring(0, i), 'sizeOnly': true, if (rate.isNotEmpty) 'rateLabel': rate};
}

typedef HhVariant = ({String key, String name, double price, String categoryLabel});

/// Web `variantsOf`: the normal price and each rate option of every item.
List<HhVariant> hhVariantsOf(List<MenuItem> items) => [
      for (final m in items) ...[
        (key: hhVariantKey(m.id), name: m.name, price: m.price, categoryLabel: m.categoryLabel),
        for (final r in m.rateOptions)
          if (rateOptionLabel(r).isNotEmpty)
            (
              key: hhVariantKey(m.id, rateOptionLabel(r)),
              name: '${m.name} — ${rateOptionLabel(r)}',
              price: toDouble(r['price']),
              categoryLabel: m.categoryLabel
            ),
      ]
    ];

/// Web `sizeChoicesOf`: one choice per size; an item without sizes is a single choice keyed by id.
List<HhVariant> hhSizeChoicesOf(List<MenuItem> items) => [
      for (final m in items)
        ...() {
          final v = hhVariantsOf([m]);
          if (v.length == 1) return [(key: m.id, name: v.first.name, price: v.first.price, categoryLabel: v.first.categoryLabel)];
          return [
            for (var i = 0; i < v.length; i++)
              i == 0 ? (key: v[i].key, name: '${v[i].name} — Regular', price: v[i].price, categoryLabel: v[i].categoryLabel) : v[i]
          ];
        }(),
    ];

/// One Buy X Get Y group of the form.
class HhBuyGroup {
  String buyQty;
  String getQty;
  List<String> categories;
  List<String> itemIds;
  HhBuyGroup({this.buyQty = '1', this.getQty = '1', List<String>? categories, List<String>? itemIds})
      : categories = categories ?? [],
        itemIds = itemIds ?? [];
}

/// The whole offer form (web initialForm / initialRules).
class HhForm {
  String name;
  String startDate;
  String endDate;
  List<int> days;
  List<({String startTime, String endTime})> slots;
  String timingMode;
  String billTimeAt; // print | payment
  List<String> channels;
  List<String> offerTypes;
  String percent;
  List<String> percentCategories;
  List<String> percentItemIds;
  List<String> variantKeys;
  Map<String, String> specialPrices;
  List<HhBuyGroup> buyGroups;

  HhForm({
    this.name = '',
    required this.startDate,
    required this.endDate,
    List<int>? days,
    List<({String startTime, String endTime})>? slots,
    this.timingMode = 'kot',
    this.billTimeAt = 'print',
    List<String>? channels,
    List<String>? offerTypes,
    this.percent = '',
    List<String>? percentCategories,
    List<String>? percentItemIds,
    List<String>? variantKeys,
    Map<String, String>? specialPrices,
    List<HhBuyGroup>? buyGroups,
  })  : days = days ?? [...hhAllDays],
        slots = slots ?? [(startTime: '', endTime: '')],
        channels = channels ?? [],
        offerTypes = offerTypes ?? [],
        percentCategories = percentCategories ?? [],
        percentItemIds = percentItemIds ?? [],
        variantKeys = variantKeys ?? [],
        specialPrices = specialPrices ?? {},
        buyGroups = buyGroups ?? [HhBuyGroup()];

  /// An existing offer (or a new one when [offer] is null) — web initialForm.
  factory HhForm.of(Map<String, dynamic>? offer, {required String today, required List<String> timingModes}) {
    final rules = hhRulesOf(offer);
    Map? byType(String t) => rules.where((r) => r['offerType'] == t).firstOrNull;
    final percent = byType('percent');
    final special = byType('special-price');
    final buyGets = rules.where((r) => r['offerType'] == 'buy-get').toList();
    List<Map> items(Map? r) => [for (final i in (r?['items'] as List? ?? const [])) if (i is Map) i];
    final saved = (offer?['timingMode'] ?? 'kot').toString();
    final slots = hhSlotsOf(offer);
    return HhForm(
      name: (offer?['name'] ?? '').toString(),
      startDate: (offer?['startDate'] ?? today).toString(),
      endDate: (offer?['endDate'] ?? today).toString(),
      days: offer?['days'] is List ? [for (final d in offer!['days'] as List) toInt(d)] : [...hhAllDays],
      slots: slots.isEmpty ? [(startTime: '', endTime: '')] : slots,
      timingMode: timingModes.contains(saved) ? saved : timingModes.first,
      billTimeAt: (offer?['billTimeAt'] ?? 'print').toString(),
      channels: [for (final c in (offer?['channels'] as List? ?? const [])) c.toString()],
      offerTypes: {for (final r in rules) (r['offerType'] ?? '').toString()}.where((t) => t.isNotEmpty).toList(),
      percent: percent == null ? '' : numQty(toDouble(percent['percent'])),
      percentCategories: [for (final c in (percent?['categories'] as List? ?? const [])) c.toString()],
      percentItemIds: [for (final i in items(percent)) hhSizeKeyOf(i)],
      variantKeys: [
        for (final i in items(special)) hhVariantKey((i['menuItem'] ?? '').toString(), (i['rateLabel'] ?? '').toString())
      ],
      specialPrices: {
        for (final i in items(special))
          hhVariantKey((i['menuItem'] ?? '').toString(), (i['rateLabel'] ?? '').toString()):
              numQty(toDouble(i['specialPrice']))
      },
      buyGroups: buyGets.isEmpty
          ? [HhBuyGroup()]
          : [
              for (final r in buyGets)
                HhBuyGroup(
                  buyQty: numQty(toDouble(r['buyQty'] ?? 1)),
                  getQty: numQty(toDouble(r['getQty'] ?? 1)),
                  categories: [for (final c in (r['categories'] as List? ?? const [])) c.toString()],
                  itemIds: [for (final i in items(r)) hhSizeKeyOf(i)],
                )
            ],
    );
  }

  bool has(String type) => offerTypes.contains(type);
}

/// Web `rulesOf`: an offer's rules; a single-type offer saved earlier is its own one rule.
List<Map> hhRulesOf(Map? offer) {
  final rules = offer?['rules'];
  if (rules is List && rules.isNotEmpty) return [for (final r in rules) if (r is Map) r];
  return offer != null && (offer['offerType'] ?? '').toString().isNotEmpty ? [offer] : const [];
}

/// Web `slotsOf`: time slots (offers saved before slots have only startTime / endTime).
List<({String startTime, String endTime})> hhSlotsOf(Map? offer) {
  final s = offer?['timeSlots'];
  if (s is List && s.isNotEmpty) {
    return [
      for (final x in s)
        if (x is Map) (startTime: (x['startTime'] ?? '').toString(), endTime: (x['endTime'] ?? '').toString())
    ];
  }
  final a = (offer?['startTime'] ?? '').toString(), b = (offer?['endTime'] ?? '').toString();
  return a.isNotEmpty && b.isNotEmpty ? [(startTime: a, endTime: b)] : const [];
}

int _min(String t) {
  final p = t.split(':');
  return (int.tryParse(p.first) ?? 0) * 60 + (p.length > 1 ? int.tryParse(p[1]) ?? 0 : 0);
}

List<(int, int)> _dayRanges(({String startTime, String endTime}) s) {
  final a = _min(s.startTime), b = _min(s.endTime);
  return a < b ? [(a, b)] : [(a, 24 * 60), (0, b)];
}

/// Web `findSlotProblem`.
String hhSlotProblem(List<({String startTime, String endTime})> slots) {
  if (slots.any((s) => s.startTime.isEmpty || s.endTime.isEmpty)) return 'Select a start and end time for every slot';
  if (slots.any((s) => s.startTime == s.endTime)) return 'Start time and end time cannot be the same';
  for (var i = 0; i < slots.length; i++) {
    for (var j = i + 1; j < slots.length; j++) {
      final overlap = _dayRanges(slots[i]).any((x) => _dayRanges(slots[j]).any((y) => x.$1 < y.$2 && y.$1 < x.$2));
      if (overlap) return 'Time slots cannot overlap';
    }
  }
  return '';
}

/// One part of the form that picks items: % Off, Special Price, or one Buy X Get Y group.
typedef HhSlot = ({String key, String type, HhBuyGroup? group});

List<HhSlot> hhSlotsIn(HhForm f) => [
      for (final t in f.offerTypes)
        if (t == 'buy-get')
          for (var i = 0; i < f.buyGroups.length; i++) (key: 'group-$i', type: t, group: f.buyGroups[i])
        else
          (key: t, type: t, group: null)
    ];

List<String> _categoriesOf(HhForm f, HhSlot s) =>
    s.type == 'special-price' ? const [] : (s.type == 'percent' ? f.percentCategories : s.group!.categories);

List<String> _idsOf(HhForm f, HhSlot s) => s.type == 'percent' ? f.percentItemIds : s.group!.itemIds;

/// What one slot holds of one item: null = every size, else the "id|rate" keys it picked.
List<String>? hhSizesHeld(HhForm f, HhSlot s, MenuItem item) {
  if (s.type == 'special-price') return f.variantKeys.where((k) => hhItemIdOf(k) == item.id).toList();
  final ids = _idsOf(f, s);
  if (ids.contains(item.id) || _categoriesOf(f, s).contains(item.category)) return null;
  return ids.where((k) => hhItemIdOf(k) == item.id).toList();
}

/// Web `isSizeTaken`: a slot other than [slotKey] already holds this size (hidden from its picker).
bool hhIsSizeTaken(HhForm f, String slotKey, List<MenuItem> menu, String sizeKey) {
  final item = menu.where((m) => m.id == hhItemIdOf(sizeKey)).firstOrNull;
  return item != null && hhIsItemSizeTaken(f, slotKey, item, sizeKey);
}

/// [hhIsSizeTaken] when the item is already known (a picker asks this for every row).
bool hhIsItemSizeTaken(HhForm f, String slotKey, MenuItem item, String sizeKey) {
  for (final s in hhSlotsIn(f)) {
    if (s.key == slotKey) continue;
    final held = hhSizesHeld(f, s, item);
    if (held == null) return true;
    if (sizeKey.contains('|') ? held.contains(sizeKey) : held.isNotEmpty) return true;
  }
  return false;
}

/// Web `overlappingItems`: names of items with the same size in more than one slot.
List<String> hhOverlappingItems(HhForm f, List<MenuItem> menu) => [
      for (final item in menu)
        if (() {
          final holders = [
            for (final s in hhSlotsIn(f))
              if (hhSizesHeld(f, s, item) case final h when h == null || h.isNotEmpty) h
          ];
          if (holders.length < 2) return false;
          if (holders.contains(null)) return true;
          final keys = [for (final h in holders) ...h!];
          return keys.toSet().length != keys.length;
        }())
          item.name
    ];

/// Web `findProblem`: the first thing stopping a save, or ''.
String hhFormProblem(HhForm f, List<MenuItem> menu) {
  if (f.name.trim().isEmpty) return 'Enter an offer name';
  if (f.startDate.isEmpty || f.endDate.isEmpty) return 'Select both dates';
  if (f.endDate.compareTo(f.startDate) < 0) return 'End date cannot be before start date';
  if (f.days.isEmpty) return 'Select at least one day';
  final slot = hhSlotProblem(f.slots);
  if (slot.isNotEmpty) return slot;
  if (f.channels.isEmpty) return 'Select where the offer applies';
  if (f.offerTypes.isEmpty) return 'Select an offer type';
  final repeated = hhOverlappingItems(f, menu);
  if (repeated.isNotEmpty) return 'The same size is selected twice: ${repeated.take(3).join(', ')}';
  if (f.has('percent')) {
    final p = double.tryParse(f.percent) ?? 0;
    if (!(p > 0 && p <= 100)) return '% Off: enter a discount from 1 to 100%';
    if (f.percentCategories.isEmpty && f.percentItemIds.isEmpty) return '% Off: select a category or an item';
  }
  if (f.has('special-price')) {
    if (f.variantKeys.isEmpty) return 'Special Price: select at least one item';
    final variants = {for (final v in hhVariantsOf(menu)) v.key: v};
    for (final k in f.variantKeys) {
      final price = double.tryParse(f.specialPrices[k] ?? '') ?? 0;
      if (!(price > 0)) return 'Special Price: enter a price for every item';
      final v = variants[k];
      if (v != null && price >= v.price) return 'Special price for ${v.name} must be below ₹${numQty(v.price)}';
    }
  }
  if (f.has('buy-get')) {
    bool isCount(String v) {
      final n = num.tryParse(v);
      return n != null && n == n.roundToDouble() && n >= 1;
    }

    for (var i = 0; i < f.buyGroups.length; i++) {
      final g = f.buyGroups[i];
      final name = f.buyGroups.length > 1 ? 'Buy X Get Y group ${i + 1}' : 'Buy X Get Y';
      if (!isCount(g.buyQty) || !isCount(g.getQty)) return '$name: quantities must be whole numbers, 1 or more';
      if (g.categories.isEmpty && g.itemIds.isEmpty) return '$name: select a category or an item';
    }
  }
  return '';
}

/// Web `buildPayload`: only the chosen offer types are sent.
Map<String, dynamic> hhPayload(HhForm f) => {
      'name': f.name.trim(),
      'startDate': f.startDate,
      'endDate': f.endDate,
      'days': [...f.days]..sort(),
      'timeSlots': [for (final s in f.slots) {'startTime': s.startTime, 'endTime': s.endTime}],
      'timingMode': f.timingMode,
      'billTimeAt': f.billTimeAt,
      'channels': f.channels,
      'rules': [
        for (final t in f.offerTypes)
          if (t == 'percent')
            {
              'offerType': t,
              'percent': double.tryParse(f.percent) ?? 0,
              'categories': f.percentCategories,
              'items': [for (final k in f.percentItemIds) hhSizeEntryOf(k)],
            }
          else if (t == 'special-price')
            {
              'offerType': t,
              'categories': const <String>[],
              'items': [
                for (final k in f.variantKeys)
                  {
                    'menuItem': hhItemIdOf(k),
                    if (k.substring(k.indexOf('|') + 1).isNotEmpty) 'rateLabel': k.substring(k.indexOf('|') + 1),
                    'specialPrice': double.tryParse(f.specialPrices[k] ?? '') ?? 0,
                  }
              ],
            }
          else
            for (final g in f.buyGroups)
              {
                'offerType': 'buy-get',
                'buyQty': int.tryParse(g.buyQty) ?? 1,
                'getQty': int.tryParse(g.getQty) ?? 1,
                'categories': g.categories,
                'items': [for (final k in g.itemIds) hhSizeEntryOf(k)],
              },
      ],
    };
