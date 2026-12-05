import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/reports/presentation/settle_sheet.dart';

Future<void> _open(
  WidgetTester t, {
  String billNo = 'SO/1',
  double amount = 277.20,
}) {
  return t.pumpWidget(MaterialApp(
    home: Scaffold(
      body: SettleSheet(
        billNo: billNo,
        amount: amount,
      ),
    ),
  ));
}

// Amount boxes only — Card / UPI legs also carry their own reference fields.
List<String> _amountTexts(WidgetTester t) => t
    .widgetList<TextField>(find.byType(TextField))
    .where((f) => f.decoration?.prefixText == '₹ ')
    .map((f) => f.controller!.text)
    .toList();

void main() {
  testWidgets('settle offers HO Advance but no BTC', (t) async {
    await _open(t);
    expect(find.text('HO Advance'), findsOneWidget);
    expect(find.textContaining('BTC'), findsNothing);
  });

  testWidgets('split divides the bill across both legs', (t) async {
    await _open(t);
    await t.tap(find.text('Split Payment'));
    await t.pump();
    expect(_amountTexts(t), ['138.60', '138.60']);
  });

  testWidgets('split keeps already-typed amounts', (t) async {
    await _open(t);
    await t.tap(find.text('Split Payment'));
    await t.pump();
    await t.enterText(find.byType(TextField).first, '200');
    await t.pump();
    // Toggling split off and on must not wipe the typed split.
    await t.tap(find.text('Split Payment'));
    await t.pump();
    await t.tap(find.text('Split Payment'));
    await t.pump();
    expect(_amountTexts(t).first, '200');
  });

  testWidgets('split: typing the first amount auto-fills the remaining balance in the second', (t) async {
    await _open(t);
    await t.tap(find.text('Split Payment'));
    await t.pump();
    await t.enterText(find.byType(TextField).first, '100');
    await t.pump();
    expect(_amountTexts(t), ['100', '177.20']);
    // Editing again re-calculates instead of leaving a stale second leg.
    await t.enterText(find.byType(TextField).first, '77.20');
    await t.pump();
    expect(_amountTexts(t), ['77.20', '200.00']);
    expect(find.textContaining('Remaining ₹0'), findsOneWidget);
  });
}
