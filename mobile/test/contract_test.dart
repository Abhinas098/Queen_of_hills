// Contract tests: the app's models parse REAL server responses.
//
// Fixtures in test/fixtures/*.json were captured from the live backend (local multi-tenant
// instance, tenant "local-demo"). They exist because compile checks cannot see key mismatches —
// e.g. the Billing Register returns `txId`/`amount` while the model once read `_id`/`total`, so
// every bill showed ₹0 with an empty id. Re-capture with tool/capture_fixtures.js
// when an endpoint's shape changes on purpose.
import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/core/billing/bill_calc.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/dashboard/presentation/dashboard_screen.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';

dynamic fx(String name) =>
    jsonDecode(File('test/fixtures/$name.json').readAsStringSync());

List<Map<String, dynamic>> rows(dynamic d) =>
    (d as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();

/// Report fixtures saved as the whole envelope ({success,data,…}).
List<Map<String, dynamic>> envelopeRows(String name) => rows(fx(name)['data']);

void main() {
  group('auth payloads', () {
    test('login payload: identity, tenant and modules survive', () {
      final raw = Map<String, dynamic>.from(fx('login_user') as Map);
      final u = AppUser.fromJson(raw);
      expect(u.id, isNotEmpty);
      expect(u.name, raw['name']);
      expect(u.tenantId, 'local-demo');
      expect(u.superAdmin, isTrue); // raw role is "super-admin"
      expect(u.modules, containsAll(['restaurant', 'kitchen', 'reports']));
    });

    test('WHY login must be followed by /auth/me: the login payload alone is not enough', () {
      final login = Map<String, dynamic>.from(fx('login_cashier') as Map);
      expect(login.containsKey('accessControl'), isFalse); // no permissions
      expect((login['printConfig'] as Map).containsKey('gstRegistered'), isFalse); // no tax flags
      final me = Map<String, dynamic>.from(fx('me_cashier') as Map);
      expect(me.containsKey('accessControl'), isTrue);
      expect((me['printConfig'] as Map).containsKey('gstRegistered'), isTrue);
    });

    test('/auth/me carries the tenant switches the billing code needs', () {
      final u = AppUser.fromJson(Map<String, dynamic>.from(fx('auth_me') as Map));
      expect(u.printConfig.containsKey('gstRegistered'), isTrue);
      expect(u.printConfig.containsKey('serviceChargeEnabled'), isTrue);
      expect(u.printConfig.containsKey('rateOptionsEnabled'), isTrue);
    });

    test('cashier permissions are exactly the server allowedKeys, not the whole catalog', () {
      final raw = Map<String, dynamic>.from(fx('me_cashier') as Map);
      final u = AppUser.fromJson(raw);
      expect(u.superAdmin, isFalse);
      expect(u.permissions, {'pos', 'table', 'order'});
      expect(u.can('staff'), isFalse);
      expect(u.can('menu-management'), isFalse);
      expect(u.can('restaurant-report'), isFalse);
    });

    test('cashier sees floor / orders / takeaway but not staff, menu, reports or kitchen', () {
      final u = AppUser.fromJson(Map<String, dynamic>.from(fx('me_cashier') as Map));
      for (final ok in ['/floor', '/orders', '/takeaway']) {
        expect(u.allows(gateForPath(ok)!), isTrue, reason: ok);
      }
      for (final no in ['/staff', '/menu', '/reports/billing', '/kitchen', '/inventory']) {
        expect(u.allows(gateForPath(no)!), isFalse, reason: no);
      }
    });

    test('fallback: with no allowedKeys, only catalog entries allowed for the role count', () {
      final raw = Map<String, dynamic>.from(fx('me_cashier') as Map);
      (raw['accessControl'] as Map).remove('allowedKeys');
      final u = AppUser.fromJson(raw);
      expect(u.permissions, {'pos', 'table', 'order'});
    });

    test('/auth/me parses to the same identity as login', () {
      final login = AppUser.fromJson(Map<String, dynamic>.from(fx('login_user') as Map));
      final me = AppUser.fromJson(Map<String, dynamic>.from(fx('auth_me') as Map));
      expect(me.id, login.id);
      expect(me.tenantId, login.tenantId);
    });

    test('billing config is derived from the real printConfig', () {
      final u = AppUser.fromJson(Map<String, dynamic>.from(fx('login_user') as Map));
      final cfg = BillConfig.fromPrintConfig(u.printConfig);
      expect(cfg.gstRegistered, isFalse);
      expect(cfg.serviceChargeEnabled, isTrue); // defaults ON; percent 0 => no charge
      expect(cfg.serviceChargePercent, 0);
    });
  });

  group('menu / tables / staff', () {
    test('every menu item keeps id, name, price, category and availability', () {
      for (final raw in rows(fx('menu'))) {
        final m = MenuItem.fromJson(raw);
        expect(m.id, raw['_id']);
        expect(m.name, raw['name']);
        expect(m.price, (raw['price'] as num).toDouble());
        expect(m.category, isNotEmpty);
        expect(m.available, raw['status'] != 'out-of-stock');
      }
    });

    test('tables keep id, code, area, seats and status', () {
      for (final raw in rows(fx('tables'))) {
        final t = RestaurantTable.fromJson(raw);
        expect(t.id, raw['_id']);
        expect(t.code, raw['code']);
        expect(t.area, raw['area']);
        expect(t.seats, raw['seats']);
        expect(t.status, raw['status']);
      }
    });

    test('staff keeps phone (phoneNumber) and employee code', () {
      for (final raw in rows(fx('staff'))) {
        final s = StaffMember.fromJson(raw);
        expect(s.id, raw['_id']);
        expect(s.phone, raw['phoneNumber']);
        expect(s.role, raw['role']);
        expect(s.empId, (raw['empId'] ?? raw['employeeCode'] ?? '').toString());
      }
    });
  });

  group('orders and kitchen', () {
    test('order + items parse with ids, quantities, prices and the table link', () {
      for (final raw in rows(fx('orders_all'))) {
        final o = RestaurantOrder.fromJson(raw);
        expect(o.id, raw['_id']);
        expect(o.orderNo, raw['orderNo']);
        expect(o.tableId, raw['table'] is Map ? raw['table']['_id'] : raw['table']);
        expect(o.items.length, (raw['items'] as List).length);
        for (final it in o.items) {
          expect(it.id, isNotEmpty);
          final rawItem = (raw['items'] as List)
              .cast<Map>()
              .firstWhere((e) => e['_id'] == it.id);
          expect(it.itemId, (rawItem['itemId'] ?? rawItem['menuItem'] ?? '').toString());
          expect(it.total, it.quantity * it.unitPrice);
          expect(it.cancelled, rawItem['status'] == 'cancelled');
        }
      }
    });

    test('a cancelled order line (status:cancelled) is recognised and excluded from totals', () {
      final o = RestaurantOrder.fromJson({
        '_id': 'o1',
        'items': [
          {'_id': 'a', 'itemId': 'x', 'name': 'Tea', 'quantity': 2, 'unitPrice': 40, 'status': 'cooking'},
          {'_id': 'b', 'itemId': 'y', 'name': 'Cake', 'quantity': 1, 'unitPrice': 300, 'status': 'cancelled'},
        ],
      });
      expect(o.items[1].cancelled, isTrue);
      expect(o.computedSubtotal, 80);
      expect(o.itemCount, 2);
    });

    test('kitchen ticket links back to its order and keeps item quantities', () {
      for (final raw in rows(fx('kitchen'))) {
        final k = KitchenTicket.fromJson(raw);
        expect(k.id, raw['_id']);
        expect(k.ticketNo, isNotEmpty);
        // GET /kitchen populates `order` as an object; the app must extract its _id.
        expect(k.orderId, raw['order'] is Map ? raw['order']['_id'] : raw['order']);
        expect(k.orderId, isNotEmpty);
        expect(k.status, raw['status']);
        expect(k.items, isNotEmpty);
        for (final i in k.items) {
          expect(i.quantity, greaterThan(0));
        }
      }
    });
  });

  group('billing', () {
    test('billing-register rows: txId is the id, amount is the total (not 0)', () {
      for (final raw in rows(fx('billing_register'))) {
        final t = PosTransaction.fromJson(raw);
        expect(t.id, raw['txId']);
        expect(t.id, isNotEmpty);
        expect(t.total, (raw['amount'] as num).toDouble());
        expect(t.total, greaterThan(0));
        expect(t.billNo, raw['billNo']);
        expect(t.createdAt, isNotEmpty);
        expect(t.pending, (raw['settlementPending'] as num) > 0);
      }
    });

    test('raw /pos/transactions documents also parse (_id / totalPaid)', () {
      for (final raw in rows(fx('pos_transactions'))) {
        final t = PosTransaction.fromJson(raw);
        expect(t.id, raw['_id']);
        expect(t.total, (raw['totalPaid'] as num).toDouble());
        expect(t.settlementPending, isNull);
      }
    });

    test('a pay-later row with settlementPending > 0 is pending, a settled one is not', () {
      expect(PosTransaction.fromJson({'txId': 'a', 'amount': 500, 'paymentMethod': 'btc', 'settlementPending': 500}).pending, isTrue);
      expect(PosTransaction.fromJson({'txId': 'b', 'amount': 500, 'paymentMethod': 'cash', 'settlementPending': 0}).pending, isFalse);
      // room-posted bill: not BTC, but still owed
      expect(PosTransaction.fromJson({'txId': 'c', 'amount': 900, 'paymentMethod': 'room', 'settlementPending': 900}).pending, isTrue);
    });
  });

  group('dashboard', () {
    test('KPIs come from total / register rows, not from keys the server never sends', () {
      final summary = Map<String, dynamic>.from(fx('dashboard_summary') as Map);
      final register = rows(fx('billing_register'));
      final n = normalizeDashboardSummary(summary, register);

      expect(summary.containsKey('netSale'), isFalse); // the shape the old code assumed
      expect(n['netSale'], (summary['total']['amount'] as num).toDouble());
      expect(n['settledBills'], summary['total']['count']);
      expect(n['netSale'], greaterThan(0));

      final pax = register.fold<int>(0, (s, r) => s + (r['pax'] as num).toInt());
      expect(n['covers'], pax);

      final owed = register.fold<double>(
          0, (s, r) => s + (r['settlementPending'] as num).toDouble());
      expect(n['pendingAmount'], owed);

      final top = n['topItems'] as List;
      expect(top, isNotEmpty);
      final names = {
        for (final r in register)
          for (final i in (r['orderItems'] as List)) i['name']
      };
      expect(names, contains(top.first['name']));
    });
  });
}
