import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/theme/app_spacing.dart';
import 'package:serveops_restaurant/features/more/presentation/more_screen.dart';
import 'package:serveops_restaurant/shared/widgets/adaptive_layout.dart';

/// The app shell draws its floating dock OVER the page (`extendBody`). Every scrolling page inside the
/// shell must leave `dockClearance` at its bottom so the last item can be scrolled fully above the dock.
void main() {
  testWidgets('dockClearance is always larger than the space the dock occupies', (tester) async {
    for (final size in const [Size(390, 844), Size(360, 640), Size(844, 390)]) {
      for (final inset in const [0.0, 24.0, 34.0]) {
        late double clearance;
        late bool compact;
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        await tester.pumpWidget(MediaQuery(
          data: MediaQueryData(size: size, viewPadding: EdgeInsets.only(bottom: inset), padding: EdgeInsets.only(bottom: inset)),
          child: Builder(builder: (c) {
            clearance = dockClearance(c);
            compact = isShortScreen(c);
            return const SizedBox();
          }),
        ));
        // app_shell.dart: dock height + bottom margin (12, or 6 when short) + 40 % of the safe-area inset
        final occupied = (compact ? 46.0 : AppSpacing.dockHeight) + (compact ? 6.0 : 12.0) + inset * 0.4;
        expect(clearance, greaterThan(occupied), reason: '$size inset=$inset');
      }
    }
    addTearDown(tester.view.reset);
  });

  testWidgets('More: the last tile scrolls fully clear of the floating dock', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const inset = 24.0;
    await tester.pumpWidget(ProviderScope(
      child: MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(viewPadding: const EdgeInsets.only(bottom: inset), padding: const EdgeInsets.only(bottom: inset)),
          child: child!,
        ),
        home: Scaffold(
          extendBody: true,
          body: const MoreScreen(),
          bottomNavigationBar: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12 + inset * 0.4),
            child: Container(height: AppSpacing.dockHeight, color: Colors.black),
          ),
        ),
      ),
    ));
    await tester.drag(find.byType(ListView).first, const Offset(0, -3000));
    await tester.pumpAndSettle();
    final dockTop = 844 - (AppSpacing.dockHeight + 12 + inset * 0.4);
    // The More tiles are inline InkWells inside the page's ListView (not HubCards any more).
    final lastTile = tester.getRect(find.descendant(of: find.byType(ListView).first, matching: find.byType(InkWell)).last);
    expect(lastTile.bottom, lessThanOrEqualTo(dockTop), reason: 'the last tile must not sit behind the dock');
  });
}
