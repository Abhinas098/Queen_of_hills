import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/shared/widgets/adaptive_layout.dart';

Widget _screen() => MaterialApp(
      home: Scaffold(
        body: AdaptiveColumn(children: [
          const SizedBox(height: 120, child: Center(child: Text('HEADER'))),
          Expanded(
            child: ListView.builder(
              itemCount: 60,
              itemBuilder: (_, i) => SizedBox(height: 56, child: Text('row $i')),
            ),
          ),
          const SizedBox(height: 40, child: Text('FOOTER')),
        ]),
      ),
    );

Future<void> _size(WidgetTester t, double w, double h) async {
  t.view.physicalSize = Size(w, h);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

void main() {
  testWidgets('tall screen: header stays fixed while the list scrolls', (t) async {
    await _size(t, 400, 800);
    await t.pumpWidget(_screen());
    expect(t.getTopLeft(find.text('HEADER')).dy, greaterThanOrEqualTo(0));
    await t.drag(find.byType(ListView), const Offset(0, -400));
    await t.pumpAndSettle();
    expect(t.getTopLeft(find.text('HEADER')).dy, greaterThanOrEqualTo(0)); // still pinned
    expect(find.text('FOOTER'), findsOneWidget);
    expect(find.byType(NestedScrollView), findsNothing);
  });

  testWidgets('short screen (landscape): header scrolls away with the list, footer stays pinned',
      (t) async {
    await _size(t, 800, 360);
    await t.pumpWidget(_screen());
    expect(find.byType(NestedScrollView), findsOneWidget);
    expect(t.getTopLeft(find.text('HEADER')).dy, greaterThanOrEqualTo(0)); // visible at first
    await t.drag(find.byType(ListView), const Offset(0, -300));
    await t.pumpAndSettle();
    // header has been scrolled off the top, rows are visible, footer never moved
    expect(find.text('HEADER').hitTestable(), findsNothing);
    expect(find.text('row 5'), findsOneWidget);
    expect(find.text('FOOTER'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('rotating portrait <-> landscape rebuilds without errors', (t) async {
    await _size(t, 400, 800);
    await t.pumpWidget(_screen());
    t.view.physicalSize = const Size(800, 360);
    await t.pumpAndSettle();
    expect(find.byType(NestedScrollView), findsOneWidget);
    t.view.physicalSize = const Size(400, 800);
    await t.pumpAndSettle();
    expect(find.byType(NestedScrollView), findsNothing);
    expect(find.text('HEADER'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  test('breakpoint', () {
    expect(kShortScreenHeight, 500);
  });
}
