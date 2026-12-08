/// Which counter printer gets what — a port of the web views/restaurant/printing/printPlan.js. Pure.
///
/// KOT: items are split by their Print Station (station → printer), one ticket per station.
/// Everything else goes whole to the counter's receipt printer. Whatever has no printer is left to
/// the phone's print screen.
library;

class AgentPrinter {
  final String id;
  final String name;
  final String connection;
  final String target;
  const AgentPrinter({required this.id, this.name = '', this.connection = '', this.target = ''});

  String get label => name.isNotEmpty ? name : (target.isNotEmpty ? target : 'Printer');
}

class PrintCounter {
  final String id;
  final String name;
  final bool paired;
  final bool online;
  final List<AgentPrinter> printers;
  final String receipt;
  final String kot;
  /// The bar's printer for a BOT (Tenant.botEnabled); empty follows [kot].
  final String bot;
  final Map<String, String> stations;
  const PrintCounter({
    required this.id,
    required this.name,
    this.paired = true,
    this.online = true,
    this.printers = const [],
    this.receipt = '',
    this.kot = '',
    this.bot = '',
    this.stations = const {},
  });

  AgentPrinter? printer(String id) {
    for (final p in printers) {
      if (p.id == id) return p;
    }
    return null;
  }

  factory PrintCounter.fromJson(Map<String, dynamic> j) {
    final a = j['assignments'] is Map ? j['assignments'] as Map : const {};
    return PrintCounter(
      id: '${j['id'] ?? ''}',
      name: '${j['name'] ?? ''}',
      paired: j['paired'] == true,
      online: j['online'] == true,
      printers: [
        for (final p in (j['printers'] as List? ?? const []))
          if (p is Map)
            AgentPrinter(
              id: '${p['printerId'] ?? ''}',
              name: '${p['name'] ?? ''}',
              connection: '${p['connection'] ?? ''}',
              target: '${p['target'] ?? ''}',
            ),
      ],
      receipt: '${a['receipt'] ?? ''}',
      kot: '${a['kot'] ?? ''}',
      bot: '${a['bot'] ?? ''}',
      stations: {
        if (a['stations'] is Map)
          for (final e in (a['stations'] as Map).entries) '${e.key}': '${e.value ?? ''}',
      },
    );
  }
}

/// How the online orders of one restaurant ID print (web: Print Stations → Online order printing).
class OnlineRule {
  final String counter; // '' = this phone's counter
  final String kot; // '' = by Print Station, a printer id, or 'off'
  final String bill; // '' = the counter's bill printer, a printer id, or 'off'
  final bool autoKot;
  final bool autoBill;
  final int billCopies;
  const OnlineRule(
      {this.counter = '', this.kot = '', this.bill = '', this.autoKot = false, this.autoBill = false, this.billCopies = 1});

  /// The Print buttons go straight to the counter instead of opening a preview.
  bool get directKot => autoKot || kot.isNotEmpty || counter.isNotEmpty;
  bool get directBill => autoBill || bill.isNotEmpty || counter.isNotEmpty;

  factory OnlineRule.fromJson(Map j) => OnlineRule(
        counter: '${j['counter'] ?? ''}',
        kot: '${j['kot'] ?? ''}',
        bill: '${j['bill'] ?? ''}',
        autoKot: j['autoKot'] == true,
        autoBill: j['autoBill'] == true,
        billCopies: j['billCopies'] == 2 ? 2 : 1,
      );
}

class PrintOverview {
  final List<PrintCounter> counters;
  /// Print Station id → name.
  final Map<String, String> stations;
  /// Online orders: restaurant ID key ('zomato:123', 'other') → choices, and → the outlet's name.
  final Map<String, OnlineRule> onlineRules;
  final Map<String, String> onlineOutlets;
  const PrintOverview(
      {this.counters = const [], this.stations = const {}, this.onlineRules = const {}, this.onlineOutlets = const {}});

  List<PrintCounter> get paired => [for (final c in counters) if (c.paired) c];

  /// This phone's counter: the only connected one, or the one chosen on this phone.
  PrintCounter? counterFor(String chosenId) {
    final list = paired;
    if (list.length == 1) return list.first;
    for (final c in list) {
      if (c.id == chosenId) return c;
    }
    return null;
  }

  factory PrintOverview.fromJson(Object? j) {
    final m = j is Map ? j : const {};
    final online = m['online'] is Map ? m['online'] as Map : const {};
    return PrintOverview(
      onlineRules: {
        if (online['rules'] is Map)
          for (final e in (online['rules'] as Map).entries)
            if (e.value is Map) '${e.key}': OnlineRule.fromJson(e.value as Map),
      },
      onlineOutlets: {
        for (final o in (online['outlets'] as List? ?? const []))
          if (o is Map) '${o['key'] ?? ''}': '${o['label'] ?? ''}',
      },
      counters: [
        for (final c in (m['counters'] as List? ?? const []))
          if (c is Map) PrintCounter.fromJson(Map<String, dynamic>.from(c)),
      ],
      stations: {
        for (final s in (m['stations'] as List? ?? const []))
          if (s is Map) '${s['id'] ?? ''}': '${s['name'] ?? ''}',
      },
    );
  }
}

/// Where a kitchen ticket or slip goes: a [printer], nowhere ([off], "Do not print"), or (neither) the
/// phone's print screen.
typedef KitchenTarget = ({AgentPrinter? printer, bool off});

/// The station's own printer, else the one for other items. A BOT (drinks) with no station of its own
/// goes to the bar printer, then to the KOT one.
KitchenTarget kitchenTarget(PrintCounter counter, String stationId, [String kind = '']) {
  final own = stationId.isEmpty ? '' : counter.stations[stationId] ?? '';
  if (own == 'off') return (printer: null, off: true);
  final mine = own.isEmpty ? null : counter.printer(own);
  if (mine != null) return (printer: mine, off: false);
  final fallback = kind == 'BOT' && counter.bot.isNotEmpty ? counter.bot : counter.kot;
  if (fallback == 'off') return (printer: null, off: true);
  return (printer: fallback.isEmpty ? null : counter.printer(fallback), off: false);
}

class PlannedJob {
  final String use; // receipt | kot | slip
  final String printerId;
  final String title;
  final Map<String, dynamic> config;
  const PlannedJob({required this.use, required this.printerId, required this.title, required this.config});
}

class PrintPlan {
  final jobs = <PlannedJob>[];
  /// What no counter printer takes: print it from the phone.
  final leftover = <Map<String, dynamic>>[];
  /// Station names set to "Do not print".
  final skipped = <String>[];
  /// What went to [leftover] because the counter has no printer for it ("bills", "KOT (Bar)").
  final unrouted = <String>[];
}

bool isKotConfig(Map<String, dynamic> c) => c['receiptType'] == 'kot' || c['receiptType'] == 'latest-kot';

String stationIdOf(Object? item) {
  final s = item is Map ? item['kotStation'] : null;
  return s is Map ? '${s['_id'] ?? s['id'] ?? ''}' : '${s ?? ''}';
}

String _title(List<Object?> parts) => parts.map((p) => '${p ?? ''}').where((p) => p.isNotEmpty).join(' · ');

void _planKot(Map<String, dynamic> config, PrintCounter counter, Map<String, String> stations, PrintPlan plan) {
  // stationItems: the same ticket with each combo part under its own station (combo_kot.dart).
  final items = [for (final i in ((config['stationItems'] ?? config['items']) as List? ?? const [])) if (i is Map) i];
  final whole = {...config}..remove('stationItems');
  final groups = <String, List<Map>>{};
  for (final item in items) {
    (groups[stationIdOf(item)] ??= []).add(item);
  }
  String nameOf(String id) {
    if (id.isEmpty) return '';
    final known = stations[id] ?? '';
    if (known.isNotEmpty) return known;
    final s = groups[id]!.first['kotStation'];
    return s is Map ? '${s['name'] ?? ''}' : '';
  }

  final toPhone = <String>{};
  var jobs = 0, skipped = 0;
  for (final e in groups.entries) {
    final target = kitchenTarget(counter, e.key, '${config['ticketKind'] ?? ''}');
    final name = nameOf(e.key);
    if (target.off) {
      plan.skipped.add(name.isEmpty ? 'Other items' : name);
      skipped++;
    } else if (target.printer == null) {
      toPhone.add(e.key);
      plan.unrouted.add(name.isNotEmpty ? 'KOT ($name)' : (groups.length > 1 ? 'KOT (other items)' : 'KOT'));
    } else {
      final label = name.isNotEmpty ? name : (groups.length > 1 ? 'Other items' : '');
      plan.jobs.add(PlannedJob(
        use: 'kot',
        printerId: target.printer!.id,
        title: _title(['${config['ticketKind'] ?? 'KOT'}', label, config['tableName']]),
        config: {...whole, 'items': e.value, 'stationName': label},
      ));
      jobs++;
    }
  }
  if (toPhone.isEmpty) return;
  // Nothing goes to the counter: the ticket prints as it is.
  if (jobs == 0 && skipped == 0) {
    plan.leftover.add(config);
  } else {
    plan.leftover.add({...whole, 'items': [for (final i in items) if (toPhone.contains(stationIdOf(i))) i]});
  }
}

PrintPlan planReceipt(Map<String, dynamic> config, PrintCounter counter, [Map<String, String> stations = const {}]) {
  final plan = PrintPlan();
  if (isKotConfig(config)) {
    _planKot(config, counter, stations, plan);
    return plan;
  }
  final printer = counter.receipt.isEmpty ? null : counter.printer(counter.receipt);
  if (printer == null) {
    plan.leftover.add(config);
    plan.unrouted.add('bills');
  } else {
    plan.jobs.add(PlannedJob(
      use: 'receipt',
      printerId: printer.id,
      title: _title([
        config['isPaid'] == true
            ? 'Receipt'
            : switch (config['receiptType']) { 'estimate' => 'Estimate', 'order-copy' => 'Order copy', _ => 'Bill' },
        config['receiptLabel'],
        config['tableName'],
      ]),
      config: config,
    ));
  }
  return plan;
}

/// An online order's ticket or bill, with the printers chosen for its restaurant ID applied.
PrintPlan planOnline(Map<String, dynamic> config, PrintCounter counter, OnlineRule rule, [Map<String, String> stations = const {}]) {
  final kot = isKotConfig(config);
  final chosen = kot ? rule.kot : rule.bill;
  if (chosen == 'off') return PrintPlan();
  final own = chosen.isEmpty ? null : counter.printer(chosen);
  final PrintPlan plan;
  if (own == null) {
    plan = planReceipt(config, counter, stations);
  } else {
    plan = PrintPlan()
      ..jobs.add(PlannedJob(
        use: kot ? 'kot' : 'receipt',
        printerId: own.id,
        title: _title([kot ? 'KOT' : (config['receiptType'] == 'order-copy' ? 'Order copy' : 'Bill'), config['receiptLabel'], config['tableName']]),
        config: {...config}..remove('stationItems'),
      ));
  }
  if (!kot && rule.billCopies == 2) plan.jobs.addAll([...plan.jobs]);
  return plan;
}
