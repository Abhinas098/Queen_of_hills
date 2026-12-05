import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_visibility.dart';

// Mirrors RestaurantTablesPOSModule.jsx displayMenuItems / displayMenuCategories.
void main() {
  const dish = MenuItem(id: '1', name: 'Dal', category: 'main-course', categoryLabel: 'Main Course');
  const beer = MenuItem(id: '2', name: 'Beer', category: 'bar-beer', categoryLabel: 'Bar Beer');

  group('dine-in table', () {
    test('default tenant: dining items only', () {
      expect(menuItemVisible(dish, 'dine-in', const {}), isTrue);
      expect(menuItemVisible(beer, 'dine-in', const {}), isFalse);
      expect(menuCategoryVisible('Bar Beer', 'dine-in', const {}), isFalse);
      expect(menuCategoryVisible('Main Course', 'dine-in', const {}), isTrue);
    });
    test('dineInBarMenuEnabled shows bar items too', () {
      const pc = {'dineInBarMenuEnabled': true};
      expect(menuItemVisible(beer, 'dine-in', pc), isTrue);
      expect(menuCategoryVisible('Bar Beer', 'dine-in', pc), isTrue);
    });
  });

  group('bar table', () {
    test('default tenant (barDineInMenuEnabled defaults ON): everything', () {
      expect(menuItemVisible(dish, 'bar', const {}), isTrue);
      expect(menuItemVisible(beer, 'bar', const {}), isTrue);
    });
    test('barDineInMenuEnabled off: bar items only', () {
      const pc = {'barDineInMenuEnabled': false};
      expect(menuItemVisible(dish, 'bar', pc), isFalse);
      expect(menuItemVisible(beer, 'bar', pc), isTrue);
      expect(menuCategoryVisible('Main Course', 'bar', pc), isFalse);
    });
    test('dineInBarMenuEnabled does not affect bar tables', () {
      const pc = {'barDineInMenuEnabled': false, 'dineInBarMenuEnabled': true};
      expect(menuItemVisible(dish, 'bar', pc), isFalse);
    });
  });

  test('take-away / delivery never offer bar items, even with dineInBarMenuEnabled', () {
    const pc = {'dineInBarMenuEnabled': true};
    for (final t in ['take-away', 'delivery']) {
      expect(menuItemVisible(beer, t, pc), isFalse, reason: t);
      expect(menuItemVisible(dish, t, pc), isTrue, reason: t);
    }
  });

  test('room service sees everything', () {
    expect(menuItemVisible(beer, 'room-service', const {}), isTrue);
  });
}
