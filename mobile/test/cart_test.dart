import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';

MenuItem dish(String id, double price, {String name = 'Dish'}) => MenuItem(
    id: id,
    name: name,
    category: 'food',
    categoryLabel: 'Food',
    subCategory: 'Main',
    price: price);

void main() {
  group('CartNotifier', () {
    test('add increments qty, dec removes at zero', () {
      final c = CartNotifier();
      c.add(dish('a', 100));
      c.add(dish('a', 100));
      expect(c.state.lines['a']!.qty, 2);
      expect(c.state.subtotal, 200);
      expect(c.state.count, 2);
      c.dec('a');
      expect(c.state.lines['a']!.qty, 1);
      c.dec('a');
      expect(c.state.isEmpty, true);
    });

    test('open item uses custom price', () {
      final c = CartNotifier();
      c.addOpenItem('Extra roti basket', 60);
      expect(c.state.subtotal, 60);
      final payload = c.state.toPayload();
      expect(payload.first['isOpenItem'], true);
      expect(payload.first['unitPrice'], 60);
    });

    test('payload carries menu linkage for KOT', () {
      final c = CartNotifier();
      c.add(dish('m1', 250, name: 'Paneer'));
      final p = c.state.toPayload().first;
      expect(p['menuItem'], 'm1');
      expect(p['quantity'], 1);
      expect(p['unitPrice'], 250);
    });

    test('start resets scope (table switch)', () {
      final c = CartNotifier();
      c.start(tableId: 't1', tableName: 'T1');
      c.add(dish('a', 100));
      c.start(tableId: 't2', tableName: 'T2');
      expect(c.state.isEmpty, true);
      expect(c.state.tableId, 't2');
    });

    test('meta updates guests/orderType', () {
      final c = CartNotifier();
      c.meta(guests: 4, orderType: 'bar');
      expect(c.state.guests, 4);
      expect(c.state.orderType, 'bar');
    });
  });
}
