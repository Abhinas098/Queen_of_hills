import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/core/network/api_exception.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';

AppUser user({
  String role = 'cashier',
  Set<String> permits = const {},
  List<String> modules = const ['restaurant', 'pos', 'staff', 'reports', 'kitchen'],
  String tenantId = 'acme',
}) =>
    AppUser(
        id: 'u1',
        name: 'T',
        role: role,
        permissions: permits,
        modules: modules,
        tenantId: tenantId);

void main() {
  group('route gates mirror the web menu', () {
    test('longest prefix wins; unknown routes are ungated', () {
      expect(gateForPath('/reports/billing'), same(routeGates['/reports']));
      expect(gateForPath('/floor/table/abc'), same(routeGates['/floor']));
      // Dashboard is super admin / manager only (web access-control); it used to be ungated, which
      // landed waiters and cashiers on a "Forbidden" Home screen.
      expect(gateForPath('/dashboard')?.permits, ['dashboard']);
      expect(gateForPath('/settings'), isNull);
      // '/menu' must not swallow a hypothetical '/menus' sibling.
      expect(gateForPath('/menus'), isNull);
    });

    test('permission AND module are both required', () {
      final u = user(permits: {Permits.kitchen}, modules: ['restaurant']);
      // has the permission but the tenant has no `kitchen` module -> hidden (web parity)
      expect(u.allows(routeGates['/kitchen']!), isFalse);
      final ok = user(permits: {Permits.kitchen}, modules: ['restaurant', 'kitchen']);
      expect(ok.allows(routeGates['/kitchen']!), isTrue);
      final noPerm = user(permits: {}, modules: ['restaurant', 'kitchen']);
      expect(noPerm.allows(routeGates['/kitchen']!), isFalse);
    });

    test('super admin bypasses permissions but NOT the tenant plan', () {
      final sa = user(role: 'super-admin', modules: ['restaurant']);
      expect(sa.allows(routeGates['/floor']!), isTrue);
      expect(sa.allows(routeGates['/staff']!), isFalse); // tenant has no staff module
      expect(sa.allows(routeGates['/inventory']!), isFalse); // no restaurant-inventory
    });

    test('empty module list (older server) hides nothing', () {
      final u = user(permits: {Permits.staff}, modules: const []);
      expect(u.allows(routeGates['/staff']!), isTrue);
    });

    test('waiter gets neither Orders nor Kitchen (web: /order = order, /kitchen = kitchen)', () {
      // Server default: waiter has `table` only; GET /kitchen (the Orders/Kitchen ticket feed)
      // is refused without `kitchen`, so these tabs could only ever show another session's data.
      final waiter = user(role: 'waiter', permits: {Permits.table});
      expect(waiter.allows(routeGates['/floor']!), isTrue);
      expect(waiter.allows(gateForPath('/orders')!), isFalse);
      expect(waiter.allows(gateForPath('/kitchen')!), isFalse);
      final cashier = user(permits: {Permits.order, Permits.table, Permits.pos});
      expect(cashier.allows(gateForPath('/orders')!), isTrue);
    });

    test('menu is available with either restaurant or takeaway', () {
      final take = user(permits: {Permits.menuManagement}, modules: ['takeaway']);
      expect(take.allows(routeGates['/menu']!), isTrue);
    });
  });

  group('tenant context', () {
    test('tenantId survives encode/decode (session restore) and is never invented', () {
      final restored = AppUser.decode(user(tenantId: 'acme').encode())!;
      expect(restored.tenantId, 'acme');
      expect(AppUser.fromJson({'_id': '1', 'name': 'x'}).tenantId, '');
    });
  });

  group('errorMessage never leaks raw Dart errors', () {
    test('API errors keep the server message', () {
      expect(errorMessage(const ApiException('Table already occupied')),
          'Table already occupied');
    });

    test('dio errors are mapped', () {
      final e = DioException(
          requestOptions: RequestOptions(path: '/x'),
          type: DioExceptionType.connectionError);
      expect(errorMessage(e), contains('internet'));
    });

    test('parse / null / state errors become a friendly line', () {
      for (final bad in <Object>[
        TypeError(),
        const FormatException('bad json'),
        StateError('x'),
        RangeError('r'),
      ]) {
        final m = errorMessage(bad);
        expect(m, contains('Unexpected response'));
        expect(m, isNot(contains('Instance of')));
        expect(m, isNot(contains('type \'')));
      }
    });

    test('timeouts and plain exceptions are readable', () {
      expect(errorMessage(TimeoutException('t')), contains('timed out'));
      expect(errorMessage(Exception('Invalid sign-in response.')),
          'Invalid sign-in response.');
      expect(errorMessage(Object()), 'Something went wrong. Please try again.');
    });
  });
}
