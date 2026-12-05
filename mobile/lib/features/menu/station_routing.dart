import 'data/menu_models.dart';

/// The menu's categories as slug → label (web categorySummary).
Map<String, String> menuCategoryLabels(List<MenuItem> items) {
  final out = <String, String>{};
  for (final i in items) {
    if (i.category.isNotEmpty) out.putIfAbsent(i.category, () => i.categoryLabel);
  }
  return out;
}

/// Category slug → name of the other station holding it. A category belongs to one station only.
Map<String, String> categoryOwners(List<PrintStation> stations, String stationId) => {
      for (final s in stations)
        if (s.id != stationId)
          for (final c in s.categories) c: s.name
    };

/// What saving a station's categories does to the items (web StationCategoryPicker): items of newly
/// picked categories move here, items of removed ones that are here are left without a station.
({int moving, int leaving}) stationCategoryChange(
    List<MenuItem> items, Set<String> selected, List<String> saved, String stationId) {
  final added = selected.difference(saved.toSet());
  final removed = saved.toSet().difference(selected);
  var moving = 0;
  var leaving = 0;
  for (final i in items) {
    final here = stationId.isNotEmpty && i.kotStationId == stationId;
    if (added.contains(i.category) && !here) moving++;
    if (removed.contains(i.category) && here) leaving++;
  }
  return (moving: moving, leaving: leaving);
}

/// Web Menu.jsx "Stock Groups routed here": a Stock Group routes to at most one print station, and
/// `StockGroup.kotStation` is the source of truth (the server also stamps it on the group's items).
String groupId(Map<String, dynamic> g) => (g['_id'] ?? g['id'] ?? '').toString();

String groupStationId(Map<String, dynamic> g) {
  final s = g['kotStation'];
  if (s is Map) return (s['_id'] ?? s['id'] ?? '').toString();
  return (s ?? '').toString();
}

/// Groups offered for a station: unassigned ones, plus those already routed to it. A group routed
/// elsewhere is absent. `stationId` is empty for a station being created.
List<Map<String, dynamic>> groupsAvailableFor(List<Map<String, dynamic>> groups, String stationId) => [
      for (final g in groups)
        if (groupStationId(g).isEmpty || (stationId.isNotEmpty && groupStationId(g) == stationId)) g
    ];

Set<String> groupsRoutedTo(List<Map<String, dynamic>> groups, String stationId) => {
      for (final g in groups)
        if (stationId.isNotEmpty && groupStationId(g) == stationId) groupId(g)
    };

/// What saving has to change: newly ticked groups are assigned, unticked ones are cleared.
({List<String> assign, List<String> clear}) stationGroupDiff(Set<String> original, Set<String> selected) =>
    (assign: selected.difference(original).toList(), clear: original.difference(selected).toList());
