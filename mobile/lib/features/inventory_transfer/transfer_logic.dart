/// Inventory Transfer rules (web views/restaurant/inventoryTransfer/*): Bar, Kitchen and Puff ask
/// Main Inventory for stock, and stock moves only when Main confirms. A change there must be made
/// here too.
library;

/// Main counts stock in base units (GM, ML, PCS). A request may be typed in a bigger unit.
const _unitOptions = <String, List<(String, int)>>{
  'GM': [('KG', 1000), ('GM', 1)],
  'ML': [('L', 1000), ('ML', 1)],
};

/// Units a request line may use for an item whose Main stock is in [baseUnit]. The first is the default.
List<String> unitChoices(String baseUnit) => [for (final u in _unitOptions[baseUnit] ?? [(baseUnit, 1)]) u.$1];

/// How many base units one [unit] holds (KG → 1000 for a GM item).
int unitFactor(String baseUnit, String unit) {
  for (final u in _unitOptions[baseUnit] ?? const <(String, int)>[]) {
    if (u.$1 == unit) return u.$2;
  }
  return 1;
}

const transferTargetLabel = {'bar': 'Bar', 'kitchen': 'Kitchen', 'puff': 'Puff'};

double transferNum(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}'.trim()) ?? 0);

/// Up to [places] decimals without trailing zeros (JS `String(Math.round(n * 10^p) / 10^p)`).
String transferQty(Object? v, [int places = 2]) {
  var s = transferNum(v).toStringAsFixed(places);
  if (s.contains('.')) s = s.replaceFirst(RegExp(r'\.?0+$'), '');
  return s == '-0' ? '0' : s;
}

/// A Main stock row in the bigger unit: 2500 GM → (2.5, KG).
({double qty, String unit}) shownStock(Map row) {
  final base = '${row['unit'] ?? ''}';
  final unit = unitChoices(base).first;
  return (qty: transferNum(row['qty']) / unitFactor(base, unit), unit: unit);
}

String transferStatusLabel(String status) => switch (status) {
      'pending' => 'Pending',
      'confirmed' => 'Confirmed',
      'rejected' => 'Rejected',
      'cancelled' => 'Cancelled',
      _ => status,
    };

bool isClosedRequest(Map r) => r['status'] == 'rejected' || r['status'] == 'cancelled';

bool transferFilterMatches(String filter, Map r) => switch (filter) {
      'all' => true,
      'closed' => isClosedRequest(r),
      _ => r['status'] == filter,
    };

List<Map> requestItems(Map r) => [
      for (final i in (r['items'] is List ? r['items'] as List : const []))
        if (i is Map) i
    ];

/// Web matchesSearch over voucher number, person and item names.
bool requestMatchesSearch(Map r, String search) {
  final q = search.trim().toLowerCase();
  if (q.isEmpty) return true;
  return [
    r['voucherNo'] ?? '',
    r['requestedBy'] ?? '',
    for (final i in requestItems(r)) i['itemName'] ?? '',
  ].join(' ').toLowerCase().contains(q);
}

/// DD/MM/YYYY of a stored date, read in UTC.
String transferDate(Object? value) {
  final d = DateTime.tryParse('${value ?? ''}')?.toUtc();
  if (d == null) return '';
  return '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
}

/// One line of a request: what was asked, and what was sent once confirmed.
String requestLineText(Map request, Map line) {
  final unit = '${line['unit'] ?? ''}';
  final b = StringBuffer('${line['itemName'] ?? ''} — asked ${transferQty(line['requestedQty'], 4)} $unit');
  if (request['status'] == 'confirmed') b.write(', sent ${transferQty(line['approvedQty'], 4)} $unit');
  if (transferNum(line['bottleSizeMl']) > 0) b.write(' (${transferQty(line['bottleSizeMl'])} ML bottles)');
  return b.toString();
}

/// Who did what, for the audit trail.
String requestAuditText(Map r) {
  String by(String key) {
    final v = '${r[key] ?? ''}';
    return v.isEmpty ? '—' : v;
  }

  return switch (r['status']) {
    'confirmed' => 'Confirmed by ${by('confirmedBy')}',
    'rejected' => 'Rejected by ${by('rejectedBy')}',
    'cancelled' => 'Cancelled by ${by('cancelledBy')}',
    _ => '',
  };
}

/// The Main stock an item can be requested from. A Bar request is in sealed bottles, which Main
/// counts in PCS.
List<Map<String, dynamic>> requestableStock(List<Map<String, dynamic>> mainStock, {required bool isBar}) =>
    isBar ? [for (final r in mainStock) if ('${r['unit']}'.toLowerCase() == 'pcs') r] : mainStock;

/// "Main has only …" when a line asks for more than Main holds, else null.
String? overStockWarning(Map? stock, String qty, String unit) {
  if (stock == null) return null;
  final base = '${stock['unit'] ?? ''}';
  final held = transferNum(stock['qty']);
  if (!(transferNum(qty) * unitFactor(base, unit) > held)) return null;
  return 'Main has only ${transferQty(held / unitFactor(base, unit))} ${unit.isEmpty ? base : unit}. Main may send less.';
}

typedef RequestLine = ({String itemName, String unit, String qty, String barItem});

Map<String, dynamic> transferRequestBody({
  required String target,
  required String date,
  required String note,
  required List<RequestLine> lines,
  required Map<String, Map<String, dynamic>> stockByName,
}) =>
    {
      'toInventory': target,
      'date': date,
      'note': note,
      'items': [
        for (final l in lines)
          {
            'itemName': l.itemName,
            'unit': l.unit.isNotEmpty ? l.unit : '${stockByName[l.itemName]?['unit'] ?? ''}',
            'requestedQty': transferNum(l.qty),
            if (target == 'bar') 'barItem': l.barItem,
          }
      ],
    };

/// Store rows that hold stock, by item name (not case sensitive).
Map<String, List<Map<String, dynamic>>> storeRowsByItem(List<Map<String, dynamic>> rows) {
  final out = <String, List<Map<String, dynamic>>>{};
  for (final r in rows) {
    if (transferNum(r['qty']) > 0) (out['${r['item']}'.trim().toLowerCase()] ??= []).add(r);
  }
  return out;
}

/// "Rack A (2.5 KG)": a Store row in the unit of the request line.
String storeOptionLabel(Map row, String unit) =>
    '${row['location']} (${transferQty(transferNum(row['qty']) / unitFactor('${row['unit'] ?? ''}', unit))} $unit)';
