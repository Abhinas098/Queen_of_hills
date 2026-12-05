// Create/Edit Table rules ported from the web (RestaurantTablesPOSModule.jsx).
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/floor_screen.dart';

RestaurantTable t(String id, String code, String name, String area, {bool bar = false}) =>
    RestaurantTable(id: id, code: code, name: name, area: area, isBar: bar);

void main() {
  final tables = [
    t('1', 'OD1', 'OD 1', 'Outdoor'),
    t('2', 'OD5', 'OD 5', 'Outdoor'),
    t('3', 'D2', 'D 2', 'Indoor'),
    t('4', 'B1', 'Bar 1', 'Indoor', bar: true),
  ];

  group('nextTableIdentity (per area + per section)', () {
    test('continues the highest number with the area prefix', () {
      final n = nextTableIdentity(tables, 'Outdoor', false);
      expect(n.code, 'OD6');
      expect(n.name, 'OD 6');
    });
    test('same area name in the Bar section numbers separately', () {
      expect(nextTableIdentity(tables, 'Indoor', true).code, 'B2');
      expect(nextTableIdentity(tables, 'Indoor', false).code, 'D3');
    });
    test('brand-new area derives a prefix from its name', () {
      expect(nextTableIdentity(tables, 'Garden', false).code, 'GA1');
      expect(nextTableIdentity(tables, 'VIP Garden', false).code, 'VG1');
      expect(nextTableIdentity(tables, '', true).code, 'B1');
    });
  });

  group('tableConflict', () {
    test('duplicate code / name are rejected, case-insensitively', () {
      expect(tableConflict(tables, 'od1', 'New'), 'Table code OD1 already exists');
      expect(tableConflict(tables, 'ZZ9', 'od 5'), 'Display name od 5 already exists');
      expect(tableConflict(tables, 'ZZ9', 'ZZ 9'), isNull);
    });
    test('editing a table does not conflict with itself', () {
      expect(tableConflict(tables, 'OD1', 'OD 1', selfId: '1'), isNull);
      expect(tableConflict(tables, 'OD5', 'OD 1', selfId: '1'), 'Table code OD5 already exists');
    });
  });
}
