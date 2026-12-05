import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_order_screen.dart';

/// Edit KOT rules (web OrderPanel): a line whose quantity has ALREADY been sent to the kitchen has no
/// quantity stepper — it shows "N sent" plus per-item Transfer / Cancel. Only NEW units get a stepper.
CartLine _line({double qty = 1, double minQty = 0}) => CartLine(
    item: const MenuItem(id: 'm1', name: 'Butter Naan', category: 'breads', categoryLabel: 'Breads', price: 60),
    qty: qty,
    minQty: minQty);

Future<void> _pump(WidgetTester tester, CartLine line, {VoidCallback? onCancel, VoidCallback? onTransfer}) async {
  tester.view.physicalSize = const Size(900, 1600);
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
      home: Scaffold(
        body: CartLineTile(line: line, onCancelItem: onCancel, onTransferItem: onTransfer),
      ),
    ),
  ));
}

void main() {
  testWidgets('a fully sent line shows "N sent", Transfer and Cancel — and NO stepper', (tester) async {
    var cancelled = 0, transferred = 0;
    await _pump(tester, _line(qty: 2, minQty: 2), onCancel: () => cancelled++, onTransfer: () => transferred++);
    expect(find.text('2 sent'), findsOneWidget);
    expect(find.byIcon(Icons.add_circle_outline_rounded), findsNothing);
    expect(find.byIcon(Icons.remove_circle_outline_rounded), findsNothing);
    expect(find.byIcon(Icons.delete_outline_rounded), findsNothing);
    await tester.tap(find.byTooltip('Cancel this item'));
    await tester.tap(find.byTooltip('Transfer this item to another table'));
    expect(cancelled, 1);
    expect(transferred, 1);
  });

  testWidgets('new units on a sent line get the stepper again, with the split shown', (tester) async {
    await _pump(tester, _line(qty: 3, minQty: 2));
    expect(find.byIcon(Icons.add_circle_outline_rounded), findsOneWidget);
    expect(find.byIcon(Icons.remove_circle_outline_rounded), findsOneWidget);
    expect(find.textContaining('2 sent · +1 new'), findsOneWidget);
    expect(find.text('2 sent'), findsNothing);
  });

  testWidgets('a brand-new line: stepper, and a delete icon at quantity 1', (tester) async {
    await _pump(tester, _line(qty: 1, minQty: 0));
    expect(find.byIcon(Icons.add_circle_outline_rounded), findsOneWidget);
    expect(find.byIcon(Icons.delete_outline_rounded), findsOneWidget);
    expect(find.textContaining('sent'), findsNothing);
  });

  testWidgets('the note is hidden on a sent line until the note icon is tapped', (tester) async {
    await _pump(tester, _line(qty: 1, minQty: 1));
    expect(find.text('Special Instruction'), findsNothing);
    await tester.tap(find.byTooltip('Add note for kitchen'));
    await tester.pump();
    expect(find.text('Special Instruction'), findsOneWidget);
  });

  testWidgets('a cancelled line is struck through with its reason', (tester) async {
    tester.view.physicalSize = const Size(900, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const MaterialApp(
      home: Scaffold(
        body: CancelledLineTile(
            item: OrderItem(id: 'i1', itemId: 'm1', name: 'Mojito', quantity: 2, cancelled: true, cancelReason: 'Guest changed mind')),
      ),
    ));
    expect(find.textContaining('Reason: Guest changed mind'), findsOneWidget);
    expect(find.text('Cancelled'), findsOneWidget);
    final text = tester.widget<Text>(find.text('2 × Mojito'));
    expect(text.style?.decoration, TextDecoration.lineThrough);
  });
}
