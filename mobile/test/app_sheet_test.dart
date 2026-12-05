import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/shared/widgets/adaptive_layout.dart';
import 'package:serveops_restaurant/shared/widgets/app_sheet.dart';

/// The bug: a sheet opened from a tab page was drawn UNDER the shell's floating dock (and under the
/// phone's system bar), so its last options could be neither seen nor tapped.
void main() {
  const inset = 48.0; // Android three-button navigation bar
  const options = 20;

  /// Same shape as the app: root navigator → shell Scaffold (`extendBody` + dock) → tab navigator.
  Widget shell(void Function(BuildContext tabContext) open) => MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
              padding: const EdgeInsets.only(bottom: inset), viewPadding: const EdgeInsets.only(bottom: inset)),
          child: child!,
        ),
        home: Scaffold(
          extendBody: true,
          body: Navigator(
            onGenerateRoute: (_) => MaterialPageRoute<void>(
              builder: (context) => Center(child: TextButton(onPressed: () => open(context), child: const Text('open'))),
            ),
          ),
          bottomNavigationBar: Container(key: const Key('dock'), height: 100, color: Colors.black),
        ),
      );

  for (final size in const [Size(360, 640), Size(390, 844), Size(844, 390)]) {
    testWidgets('the last option of a long sheet can be scrolled to and tapped ($size)', (tester) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);

      var tapped = false;
      await tester.pumpWidget(shell((context) => showAppSheet<void>(
            context: context,
            scrollable: true,
            builder: (_) => Column(mainAxisSize: MainAxisSize.min, children: [
              for (var i = 1; i <= options; i++)
                ListTile(title: Text('option $i'), onTap: i == options ? () => tapped = true : null),
            ]),
          )));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.drag(find.byType(SingleChildScrollView), const Offset(0, -3000));
      await tester.pumpAndSettle();

      expect(tester.getRect(find.text('option $options')).bottom, lessThanOrEqualTo(size.height - inset));
      await tester.tap(find.text('option $options')); // fails the test if the dock is on top of it
      expect(tapped, isTrue);
    });
  }

  testWidgets('a short sheet sits above the system bar', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    var tapped = false;
    await tester.pumpWidget(shell((context) => showAppSheet<void>(
          context: context,
          builder: (_) => Column(mainAxisSize: MainAxisSize.min, children: [
            ListTile(title: const Text('only option'), onTap: () => tapped = true),
          ]),
        )));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    expect(tester.getRect(find.byType(ListTile)).bottom, 844 - inset);
    await tester.tap(find.text('only option'));
    expect(tapped, isTrue);
  });

  testWidgets('SystemBarSafe keeps a full-screen list with its own padding above the system bar', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(MaterialApp(
      home: MediaQuery(
        data: const MediaQueryData(padding: EdgeInsets.only(bottom: inset), viewPadding: EdgeInsets.only(bottom: inset)),
        child: SystemBarSafe(
          child: Scaffold(
            body: ListView(padding: const EdgeInsets.only(bottom: 24), children: [
              for (var i = 1; i <= 30; i++) ListTile(title: Text('row $i')),
            ]),
          ),
        ),
      ),
    ));
    await tester.drag(find.byType(ListView), const Offset(0, -3000));
    await tester.pumpAndSettle();
    expect(tester.getRect(find.text('row 30')).bottom, lessThanOrEqualTo(844 - inset));
  });

  testWidgets('a popup menu opened just above the dock is not drawn under it', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    var tapped = false;
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        extendBody: true,
        body: Navigator(
          onGenerateRoute: (_) => MaterialPageRoute<void>(
            builder: (context) => Scaffold(
              body: Align(
                alignment: const Alignment(0, 0.7), // a card near the bottom of a tab page
                child: PopupMenuButton<int>(
                  onSelected: (_) => tapped = true,
                  itemBuilder: (_) => [for (var i = 1; i <= 5; i++) PopupMenuItem(value: i, child: Text('action $i'))],
                ),
              ),
            ),
          ),
        ),
        bottomNavigationBar: Container(key: const Key('dock'), height: 100, color: Colors.black),
      ),
    ));
    await tester.tap(find.byType(PopupMenuButton<int>));
    await tester.pumpAndSettle();

    expect(tester.getRect(find.text('action 5')).bottom, lessThanOrEqualTo(844 - 100));
    await tester.tap(find.text('action 5'));
    await tester.pumpAndSettle();
    expect(tapped, isTrue);
  });

  test('every bottom sheet goes through showAppSheet', () {
    final offenders = [
      for (final f in Directory('lib').listSync(recursive: true).whereType<File>())
        if (f.path.endsWith('.dart') && !f.path.endsWith('app_sheet.dart'))
          if (RegExp(r'\b(showModalBottomSheet|showBottomSheet)\b').hasMatch(f.readAsStringSync())) f.path,
    ];
    expect(offenders, isEmpty, reason: 'use showAppSheet (shared/widgets/app_sheet.dart)');
  });
}
