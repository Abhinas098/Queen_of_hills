import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';

/// Restaurant GST report is absent for a company without GST registration; Day End is not.
void main() {
  const base = {Permits.restaurantReport};
  const plain = AppUser(id: 'u', name: 'M', role: 'manager', permissions: base);
  const registered = AppUser(id: 'u', name: 'M', role: 'manager', permissions: base, printConfig: {'gstRegistered': true});

  test('GST report gate follows GST registration', () {
    expect(plain.allows(gateForPath('/reports/gst')!), isFalse);
    expect(registered.allows(gateForPath('/reports/gst')!), isTrue);
    expect(plain.allows(gateForPath('/reports/day-end')!), isTrue);
  });
}
