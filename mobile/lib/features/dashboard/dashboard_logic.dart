import '../orders/data/order_models.dart';
import '../tables/data/table_models.dart';

/// Web Dashboard `liveRevenue`: the value of today's still-running orders, added to the settled
/// takings while the "Today" range is on. An order on a table counts only while that table is
/// still Occupied; completed / cancelled / settled orders are already (or never) in the takings.
double liveRunningAmount(
  List<RestaurantOrder> orders,
  List<RestaurantTable> tables,
  Map<String, double> priceById, {
  DateTime? now,
}) {
  final today = now ?? DateTime.now();
  bool isToday(String? iso) {
    final d = DateTime.tryParse(iso ?? '')?.toLocal();
    return d == null || (d.year == today.year && d.month == today.month && d.day == today.day);
  }

  final byId = {for (final t in tables) t.id: t};
  var sum = 0.0;
  for (final o in orders) {
    if (const ['completed', 'cancelled', 'settled'].contains(o.status)) continue;
    if (!isToday(o.createdAt.isNotEmpty ? o.createdAt : o.startedAt)) continue;
    final table = byId[o.tableId];
    if (table != null && !table.occupied) continue;
    for (final i in o.items) {
      if (i.cancelled) continue;
      // Web: current menu price, else the price saved on the line.
      final price = priceById[i.itemId] ?? i.unitPrice;
      sum += price * i.quantity;
    }
  }
  return sum;
}
