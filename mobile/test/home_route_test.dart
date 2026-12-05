import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/router/app_router.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';

AppUser _user(String role, Set<String> permissions, {List<String> modules = const []}) =>
    AppUser(id: '1', name: 'T', role: role, permissions: permissions, modules: modules);

void main() {
  test('super admin and manager land on the dashboard', () {
    expect(homeRouteFor(_user('super-admin', const {})), '/dashboard');
    expect(homeRouteFor(_user('manager', const {'dashboard', 'table'})), '/dashboard');
  });

  test('a waiter has no dashboard permission and lands on Tables', () {
    final waiter = _user('waiter', const {'table', 'order'});
    expect(homeRouteFor(waiter), '/floor');
  });

  test('a chef (kitchen only) lands on the Kitchen board', () {
    expect(homeRouteFor(_user('chef', const {'kitchen'}, modules: const ['kitchen'])), '/kitchen');
  });

  test('a user with no tab permission at all falls back to More', () {
    expect(homeRouteFor(_user('staff', const {})), '/more');
  });
}
