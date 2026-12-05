import '../../../core/utils/format.dart';

/// Pure helpers for the restaurant inventory screen — direct ports of the web
/// `client/src/views/restaurant/inventory/*.jsx` helpers so mobile computes the
/// exact same numbers. Kept free of Flutter imports so they can be unit-tested.
///
/// Server row shapes (restaurantInventoryLedgerController.js):
///  - GET /store  → {id, item, location, qty, unit, date, status, party, itemType,
///                   gstRate, rateExclGst, rateInclGst, rateVaries, isLiquor}
///    qty + rates are in the BASE unit (GM / ML / PCS).
///  - GET /report → {item, unit, opening, purchased, allotted, issuedTo,
///                   returnSpoilage, closing, party, itemType, gstRate,
///                   rateExclGst, rateInclGst}
///  - GET /allotments | /consumption | /return-spoilage → raw RestaurantStockMovement
///    docs {_id, itemName, unit, quantity, rate, gstRate, date, fromLocation,
///          toLocation, mealPeriod, chef, reason, type, auto}

/// Web GST_SLABS (ReceiptNoteDialog / AllotmentTab / StoreTab).
const kGstSlabs = <double>[0, 5, 12, 18, 28];

/// Web inventoryDummyData.MEAL_PERIODS (same order).
const kMealPeriods = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

/// Web inventoryDummyData.DUMMY_LOCATIONS — what ReceiptNoteDialog offers as the
/// Location list for a tenant WITHOUT Portion Control (no Location Master access).
const kReceiptFallbackLocations = [
  'Main Store',
  'Main Kitchen',
  'Cold Kitchen',
  'Grill Station',
  'Pastry',
  'Bar',
];

/// Web STOCK_STATUS labels; the server sends `status: null` when the item has no
/// reorder level configured — no chip is shown then (brain.md §138.6).
const kStockStatusLabel = {
  'adequate': 'Adequate',
  'low': 'Low',
  'critical': 'Critical',
};
const _statusPriority = {'critical': 3, 'low': 2, 'adequate': 1};

double round2(num? n) => ((n ?? 0) * 100).round() / 100;
double round6(num? n) => ((n ?? 0) * 1e6).round() / 1e6;

String normName(Object? s) => (s ?? '').toString().trim().toLowerCase();

const _unitFactor = <String, double>{
  'kg': 1000,
  'gm': 1,
  'g': 1,
  'l': 1000,
  'ltr': 1000,
  'ml': 1,
  'pcs': 1,
};

double unitFactor(String? u) => _unitFactor[(u ?? '').trim().toLowerCase()] ?? 1;

/// Rate priced "per 1 [fromUnit]" → the same price "per 1 [toUnit]" (web convertRateUnit).
/// Store rates are per BASE unit, so ₹0.01/GM becomes ₹10/KG.
double convertRateUnit(num rate, String? fromUnit, String? toUnit) =>
    round6(rate * (unitFactor(toUnit) / unitFactor(fromUnit)));

/// Value of a held quantity at a per-base-unit rate (web StoreTab totalValue).
/// `null` when the row has no purchase rate — rendered as "—", never as ₹0.
double? totalValue(Object? qty, Object? rate) =>
    rate == null ? null : round2(toDouble(qty) * toDouble(rate));

/// Store rows grouped by exact item name, preserving server order (web groupRowsByItem).
List<MapEntry<String, List<Map<String, dynamic>>>> groupRowsByItem(
    List<Map<String, dynamic>> rows) {
  final map = <String, List<Map<String, dynamic>>>{};
  for (final r in rows) {
    (map[(r['item'] ?? '').toString()] ??= []).add(r);
  }
  return map.entries.toList();
}

/// Distinct non-empty values of [key] across [rows], in first-seen order.
List<String> uniqueValues(List<Map<String, dynamic>> rows, String key) {
  final out = <String>[];
  for (final r in rows) {
    final v = r[key];
    if (v == null) continue;
    final s = v is num ? numQty(v.toDouble()) : v.toString();
    if (s.isEmpty || out.contains(s)) continue;
    out.add(s);
  }
  return out;
}

/// Worst stock status across a group (critical > low > adequate), or null.
String? worstStatus(List<Map<String, dynamic>> rows) {
  String? worst;
  for (final r in rows) {
    final s = r['status']?.toString();
    if (s == null || s.isEmpty) continue;
    if (worst == null || (_statusPriority[s] ?? 0) > (_statusPriority[worst] ?? 0)) worst = s;
  }
  return worst;
}

/// Group quantity summed per unit, SI-formatted ("2.5 kg, 3 pcs") — web summarizeQty.
String summarizeQty(List<Map<String, dynamic>> rows) {
  final byUnit = <String, double>{};
  for (final r in rows) {
    final u = (r['unit'] ?? '').toString();
    byUnit[u] = (byUnit[u] ?? 0) + toDouble(r['qty']);
  }
  return byUnit.entries.map((e) => formatQty(e.value, e.key)).join(', ');
}

/// Sum of a group's per-location values; null when no row has that rate.
double? groupValue(List<Map<String, dynamic>> rows, String rateKey) {
  double sum = 0;
  var any = false;
  for (final r in rows) {
    final v = totalValue(r['qty'], r[rateKey]);
    if (v == null) continue;
    any = true;
    sum += v;
  }
  return any ? round2(sum) : null;
}

/// Store row matched by item + location (case/space-insensitive) — the source the web
/// Allotment / Return-Spoilage dialogs auto-fill Amount and GST from.
Map<String, dynamic>? storeMatch(
    List<Map<String, dynamic>> store, String item, String location) {
  final it = normName(item);
  final loc = normName(location);
  if (it.isEmpty || loc.isEmpty) return null;
  for (final s in store) {
    if (normName(s['item']) == it && normName(s['location']) == loc) return s;
  }
  return null;
}

/// Auto-filled TOTAL amount (excl. GST) for [qty] of [unit], from a store row's
/// per-base-unit rate — web RealAllotDialog / RealReturnSpoilageDialog effect.
/// Returns null when there is nothing to price.
double? autoAmount(Map<String, dynamic>? match, String unit, num qty) {
  if (match == null || match['rateExclGst'] == null || qty <= 0) return null;
  final perUnit = convertRateUnit(
      toDouble(match['rateExclGst']), (match['unit'] ?? '').toString(), unit);
  return round2(perUnit * qty);
}

/// Per-unit rate the ledger stores, derived from the TOTAL amount the user typed
/// (web: round6(amount / qty)); 0 when no amount.
double rateFromAmount(String amountText, num qty) {
  final a = double.tryParse(amountText.trim());
  if (a == null || qty <= 0) return 0;
  return round6(a / qty);
}

/// Splits Reports' comma-joined `issuedTo` into distinct section names.
List<String> splitIssuedTo(Object? issuedTo) {
  final out = <String>[];
  for (final p in (issuedTo ?? '').toString().split(',')) {
    final t = p.trim();
    if (t.isNotEmpty && !out.contains(t)) out.add(t);
  }
  return out;
}

/// Web ReportsTab rangeToDates: Today / This Week (Monday start) / This Month / Custom.
/// Uses LOCAL calendar days (the web uses toISOString, which is a UTC day).
({String from, String to}) reportRange(
    String range, DateTime now, String customFrom, String customTo) {
  final today = DateTime(now.year, now.month, now.day);
  switch (range) {
    case 'Today':
      return (from: dayStr(today), to: dayStr(today));
    case 'This Week':
      final monday = today.subtract(Duration(days: today.weekday - 1));
      return (from: dayStr(monday), to: dayStr(today));
    case 'This Month':
      return (from: dayStr(DateTime(now.year, now.month, 1)), to: dayStr(today));
    default:
      return (from: customFrom, to: customTo);
  }
}

/// `YYYY-MM-DD` slice of a movement / receipt date ('' when absent).
String rowDay(Object? v) {
  final s = (v ?? '').toString();
  return s.length >= 10 ? s.substring(0, 10) : s;
}

/// Receipt-note line totals, same math as the server's buildComputedItemsAndTotals.
({double amount, double cgst, double sgst, double igst, double total}) receiptLine(
    num qty, num rate, num discount, num gstRate, bool interstate) {
  final amount = round2(qty * rate - discount).clamp(0, double.infinity).toDouble();
  final gst = round2(amount * gstRate / 100);
  final cgst = interstate ? 0.0 : round2(gst / 2);
  final sgst = interstate ? 0.0 : round2(gst / 2);
  final igst = interstate ? gst : 0.0;
  return (
    amount: amount,
    cgst: cgst,
    sgst: sgst,
    igst: igst,
    total: round2(amount + cgst + sgst + igst),
  );
}
