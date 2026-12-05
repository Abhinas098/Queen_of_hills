import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';

void main() {
  group('MenuItem.fromJson', () {
    test('maps server shape incl. nested image + prep minutes', () {
      final m = MenuItem.fromJson({
        '_id': 'abc',
        'name': 'Dal Fry',
        'category': 'food',
        'categoryLabel': 'Food',
        'subCategory': 'Main',
        'dietaryType': 'veg',
        'price': 180,
        'prepTimeMinutes': 15,
        'images': [
          {'url': 'http://x/img.jpg', 'isPrimary': true}
        ],
      });
      expect(m.id, 'abc');
      expect(m.veg, true);
      expect(m.image, 'http://x/img.jpg');
      expect(m.prepTimeLabel, '15 min');
      expect(m.available, true);
    });

    test('out-of-stock status flips availability', () {
      final m = MenuItem.fromJson({
        '_id': 'x',
        'name': 'Naan',
        'price': 40,
        'status': 'out-of-stock',
      });
      expect(m.available, false);
    });
  });

  group('RestaurantTable.fromJson', () {
    test('bar detection + reservations + merged', () {
      final t = RestaurantTable.fromJson({
        '_id': 't1',
        'name': 'B2',
        'area': 'BAR LOUNGE',
        'seats': 4,
        'status': 'Occupied',
        'guestsCurrent': 3,
        'mergedWith': [
          {'_id': 't9', 'name': 'B3'}
        ],
        'reservations': [
          {'_id': 'r1', 'name': 'Asha'}
        ],
      });
      expect(t.isBar, true);
      expect(t.occupied, true);
      expect(t.mergedTableNames, ['B3']);
      expect(t.reservations.first.name, 'Asha');
    });

    test('legacy single reservation fallback', () {
      final t = RestaurantTable.fromJson({
        '_id': 't2',
        'name': 'T5',
        'reservation': {'name': 'Ravi'}
      });
      expect(t.reservations.length, 1);
      expect(t.free, true);
    });
  });

  group('RestaurantOrder.fromJson', () {
    test('populated table/waiter + computed subtotal', () {
      final o = RestaurantOrder.fromJson({
        '_id': 'o1',
        'orderNo': '12',
        'table': {'_id': 't1', 'name': 'T1'},
        'waiter': {'_id': 'w1', 'name': 'Raju'},
        'status': 'preparing',
        'items': [
          {'_id': 'i1', 'name': 'Rice', 'quantity': 2, 'unitPrice': 120},
          {
            '_id': 'i2',
            'name': 'Cancelled curry',
            'quantity': 1,
            'unitPrice': 200,
            'cancelled': true
          },
        ],
      });
      expect(o.tableId, 't1');
      expect(o.waiterName, 'Raju');
      expect(o.computedSubtotal, 240);
      expect(o.itemCount, 2);
    });
  });

  group('KitchenTicket.fromJson', () {
    test('pending count ignores done/cancelled', () {
      final k = KitchenTicket.fromJson({
        '_id': 'k1',
        'ticketNo': 'T1/001',
        'status': 'cooking',
        'items': [
          {'_id': 'a', 'name': 'Soup', 'quantity': 1},
          {'_id': 'b', 'name': 'Done', 'quantity': 1, 'done': true},
        ],
      });
      expect(k.pendingCount, 1);
    });
  });

  group('role normalization (mirrors server roles.js)', () {
    test('hyphen/underscore/case variants all grant super admin', () {
      for (final r in [
        'super admin',
        'super-admin',
        'super_admin',
        'Super-Admin',
        'ADMIN',
        'admin'
      ]) {
        expect(isSuperAdmin(r), true, reason: r);
      }
    });

    test('staff roles are not super admin + aliases normalize', () {
      expect(isSuperAdmin('manager'), false);
      expect(isSuperAdmin('cashier'), false);
      expect(normalizeRole('biller'), 'cashier');
      expect(normalizeRole('chief'), 'chef');
      expect(normalizeRole('manager'), 'manager');
    });

    test('hyphenated super-admin bypasses every permission gate', () {
      const u = AppUser(id: '9', name: 'Seed', role: 'super-admin');
      expect(u.superAdmin, true);
      expect(u.can('table'), true);
      expect(u.can('bill-cancel-access'), true);
      expect(u.canAny(['pos', 'kitchen']), true);
    });
  });

  group('AppUser permissions', () {
    test('super admin bypasses everything', () {
      const u = AppUser(id: '1', name: 'Boss', role: 'super admin');
      expect(u.can('bill-cancel-access'), true);
      expect(u.superAdmin, true);
    });

    test('role user only has granted keys', () {
      const u = AppUser(
          id: '2',
          name: 'Raju',
          role: 'waiter',
          permissions: {'table', 'order', 'kitchen'});
      expect(u.can('table'), true);
      expect(u.can('staff'), false);
      expect(u.canAny(['staff', 'kitchen']), true);
    });

    test('encode/decode round-trips', () {
      const u = AppUser(
          id: '3',
          name: 'Mina',
          role: 'cashier',
          permissions: {'pos'});
      final back = AppUser.decode(u.encode());
      expect(back?.name, 'Mina');
      expect(back?.can('pos'), true);
    });
  });
}
