import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/table_order.dart';

/// Web floor order (RestaurantTablesPOSModule.jsx `visibleTables` / `getFloorZone`).
RestaurantTable _t(String code, String area, {bool bar = false, String? name}) =>
    RestaurantTable(id: code, code: code, name: name ?? code, area: area, isBar: bar);

List<String> _codes(Iterable<RestaurantTable> l) => [for (final t in l) t.code];

void main() {
  test('tables are grouped by area, then ordered by their NUMBER (T2 before T10)', () {
    final sorted = sortFloorTables([
      _t('OU2', 'Outdoor'), _t('IN10', 'Indoor'), _t('OU1', 'Outdoor'), _t('IN2', 'Indoor'), _t('IN1', 'Indoor'),
    ]);
    expect(_codes(sorted), ['IN1', 'IN2', 'IN10', 'OU1', 'OU2']);
  });

  test('alternating areas never interleave (the 2026-07-08 web fix)', () {
    final sorted = sortFloorTables([_t('T1', 'Indoor'), _t('OU1', 'Outdoor'), _t('T2', 'Indoor'), _t('OU2', 'Outdoor')]);
    expect(_codes(sorted), ['T1', 'T2', 'OU1', 'OU2']);
  });

  test('area compare ignores case and surrounding spaces; dining comes before bar', () {
    final sorted = sortFloorTables([
      _t('B1', 'Counter', bar: true), _t('b2', ' indoor '), _t('A1', 'INDOOR'), _t('Z1', 'Outdoor'),
    ]);
    expect(_codes(sorted), ['A1', 'b2', 'Z1', 'B1']); // same area (INDOOR) → by number; Outdoor next; bar last
  });

  test('number comes from the code first, then the name; none → 0 (first)', () {
    expect(tableNumber(_t('OD12', 'x')), 12);
    expect(tableNumber(_t('Window', 'x', name: 'Seat 7')), 7);
    expect(tableNumber(_t('Window', 'x')), 0);
    final sorted = sortFloorTables([_t('A3', 'Indoor'), _t('Window', 'Indoor'), _t('A1', 'Indoor')]);
    expect(_codes(sorted), ['Window', 'A1', 'A3']);
  });

  test('area chips keep first-appearance order (not alphabetical); Patio shows as Garden; blank = Dining', () {
    final zones = floorZones([_t('O1', 'Outdoor'), _t('I1', 'Indoor'), _t('P1', 'Patio'), _t('O2', 'Outdoor'), _t('X1', '')]);
    expect(zones, ['Outdoor', 'Indoor', 'Garden', 'Dining']);
    expect(floorZone('Patio'), 'Garden');
  });
}
