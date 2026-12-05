import 'data/table_models.dart';

/// Floor ordering — a port of the web floor (RestaurantTablesPOSModule.jsx `visibleTables`,
/// `extractTableNumber`, `getFloorZone`), so the same tenant sees the same grid on both.

/// Web `getFloorZone`: the area chip a table belongs to ("Patio" is shown as "Garden").
String floorZone(String area) {
  final a = area.trim().isEmpty ? 'Dining' : area;
  return a == 'Patio' ? 'Garden' : a;
}

/// Web `extractTableIdentity(...).number`: the trailing digits of the table code, else of its name,
/// else 0 ("OU 12" → 12, "T-3" → 3, "Window" → 0).
int tableNumber(RestaurantTable t) => _trailingNumber(t.code) ?? _trailingNumber(t.name) ?? 0;

int? _trailingNumber(String value) {
  final m = RegExp(r'^(.*?)(\d+)$').firstMatch(value.trim().toUpperCase());
  return m == null ? null : int.parse(m.group(2)!);
}

/// Web grid order: Dining before Bar, then tables grouped by area (trimmed, upper-cased), then by the
/// table's trailing number. Dart's `List.sort` is not stable, so ties keep their original (server)
/// order explicitly, like JavaScript's stable sort does on the web.
List<RestaurantTable> sortFloorTables(Iterable<RestaurantTable> tables) {
  final indexed = [for (var i = 0; i < tables.length; i++) (i: i, t: tables.elementAt(i))];
  indexed.sort((a, b) {
    if (a.t.isBar != b.t.isBar) return a.t.isBar ? 1 : -1;
    final byArea = a.t.area.trim().toUpperCase().compareTo(b.t.area.trim().toUpperCase());
    if (byArea != 0) return byArea;
    final byNumber = tableNumber(a.t).compareTo(tableNumber(b.t));
    return byNumber != 0 ? byNumber : a.i.compareTo(b.i);
  });
  return [for (final e in indexed) e.t];
}

/// Web `floorZones`: area chips in the order each area FIRST APPEARS in the table list (not
/// alphabetical), "Patio" shown as "Garden".
List<String> floorZones(Iterable<RestaurantTable> tables) {
  final zones = <String>[];
  for (final t in tables) {
    final z = floorZone(t.area);
    if (!zones.contains(z)) zones.add(z);
  }
  return zones;
}
