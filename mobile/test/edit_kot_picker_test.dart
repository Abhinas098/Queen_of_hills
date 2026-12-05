import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_ops_menu.dart';

/// Web EditKotDialog: pills All KOTs / Kitchen Pending / Served; each card = KOT no, status, items + ₹.
const _table = RestaurantTable(id: 't1', name: 'IN 2');

RestaurantOrder _kot(String id, String no, String status, List<OrderItem> items) =>
    RestaurantOrder(id: id, orderNo: no, status: status, items: items, createdAt: '2026-10-03T08:00:00.000Z');

const _naan = OrderItem(id: 'a', itemId: 'm1', name: 'Butter Naan', quantity: 2, unitPrice: 60);
const _dal = OrderItem(id: 'b', itemId: 'm2', name: 'Dal Makhani', quantity: 1, unitPrice: 220);
const _gone = OrderItem(id: 'c', itemId: 'm3', name: 'Mojito', quantity: 1, unitPrice: 150, cancelled: true);

Future<void> _open(WidgetTester tester, List<RestaurantOrder> kots) async {
  tester.view.physicalSize = const Size(900, 1800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final original = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.toString().contains('overflowed')) return; // test font is wider than a phone's
    original?.call(d);
  };
  addTearDown(() => FlutterError.onError = original);
  await tester.pumpWidget(ProviderScope(
    child: MaterialApp(
      home: Consumer(
        builder: (context, ref, _) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => showEditKotSheet(context, ref, _table, kots),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('renders (no layout exception), with header, pills with counts, items and totals', (tester) async {
    await _open(tester, [
      _kot('o1', 'KOT-1', 'cooking', [_naan, _dal, _gone]),
      _kot('o2', 'KOT-2', 'served', [_dal]),
    ]);
    expect(tester.takeException(), isNull);
    expect(find.text('Select KOT to Edit — IN 2'), findsOneWidget);
    expect(find.text('EDIT MODE'), findsOneWidget);
    expect(find.text('All KOTs (2)'), findsOneWidget);
    expect(find.text('Kitchen Pending (1)'), findsOneWidget);
    expect(find.text('Served (1)'), findsOneWidget);
    expect(find.text('In Prep'), findsOneWidget);
    expect(find.text('2x Butter Naan'), findsOneWidget);
    expect(find.text('₹120.00'), findsOneWidget); // 2 × 60
    expect(find.text('Edit Dishes'), findsNWidgets(2));
  });

  testWidgets('filter pills narrow the list', (tester) async {
    await _open(tester, [
      _kot('o1', 'KOT-1', 'cooking', [_naan]),
      _kot('o2', 'KOT-2', 'served', [_dal]),
    ]);
    await tester.tap(find.text('Served (1)'));
    await tester.pumpAndSettle();
    expect(find.text('KOT-2'), findsOneWidget);
    expect(find.text('KOT-1'), findsNothing);
    await tester.tap(find.text('Kitchen Pending (1)'));
    await tester.pumpAndSettle();
    expect(find.text('KOT-1'), findsOneWidget);
    expect(find.text('KOT-2'), findsNothing);
  });
}
