import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/utils/format.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/split_bill_sheet.dart';

const _naan = OrderItem(id: 'a', itemId: 'm1', name: 'Butter Naan', quantity: 1, unitPrice: 240);
const _dal = OrderItem(id: 'b', itemId: 'm2', name: 'Dal Makhani', quantity: 1, unitPrice: 250);
const _gone = OrderItem(id: 'c', itemId: 'm3', name: 'Mojito', quantity: 1, unitPrice: 150, cancelled: true);

void main() {
  test('a table split covers every open KOT, not just one', () {
    final kots = splitOrders(const [
      RestaurantOrder(id: 'o2', orderNo: 'ORD-IN6/012', items: [_naan]),
      RestaurantOrder(id: 'o1', orderNo: 'ORD-IN6/011', items: [_dal, _gone]),
      RestaurantOrder(id: 'o0', orderNo: 'ORD-IN6/010', status: 'completed', items: [_dal]),
    ]);
    final items = splitItems(kots);
    expect(items.map((i) => i.name), ['Butter Naan', 'Dal Makhani']);
    expect(items.fold<double>(0, (s, i) => s + i.total), 490);
    // Web activeBillingOrderNo / getSplitItemKey — the shared saved session depends on both.
    expect(splitOrderKey(kots), 'ORD-IN6/012, ORD-IN6/011');
    expect(splitItemKey(items[1], 1), 'm2-1');
  });

  test('elapsed time is never negative', () {
    final future = DateTime.now().add(const Duration(minutes: 629)).toIso8601String();
    expect(elapsedSince(future), '0m');
  });

  test('a UTC stamp reads back as just now', () {
    expect(elapsedSince(DateTime.now().toUtc().toIso8601String()), '0m');
  });
}
