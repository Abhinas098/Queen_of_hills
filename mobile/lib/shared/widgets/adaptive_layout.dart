import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';

/// Below this window height (a phone held in landscape, or a split-screen window) fixed headers
/// leave almost no room for the list under them, so they scroll away with it instead.
/// Portrait phones (≥ 640 dp tall) and tablets stay on the fixed layout.
const double kShortScreenHeight = 500;

/// Uses the full window height (not the area left after the keyboard), so opening the keyboard in
/// portrait never flips a screen into the scrolling-header layout mid-typing.
bool isShortScreen(BuildContext context) => MediaQuery.sizeOf(context).height < kShortScreenHeight;

/// Bottom padding a scrolling page inside the app shell needs so its LAST item can scroll clear of the
/// floating dock (the shell uses `extendBody`, so the dock is drawn OVER the page). Mirrors the dock's own
/// size in `app_shell.dart` (height + bottom margin + the safe-area share) plus breathing room. Pages
/// outside the shell (Menu, Reports, Staff …) have no dock and do not need it.
double dockClearance(BuildContext context) {
  final compact = isShortScreen(context);
  final inset = MediaQuery.viewPaddingOf(context).bottom;
  return (compact ? 46.0 : AppSpacing.dockHeight) + (compact ? 6.0 : 12.0) + inset * 0.4 + 24;
}

/// Wraps a full-screen page that is NOT inside the app shell, so nothing on it sits under the phone's
/// navigation / gesture bar. Needed because a list with its own `padding` ignores the system inset.
/// Every route outside the shell (and every `Navigator.push`ed page) goes through this.
class SystemBarSafe extends StatelessWidget {
  final Widget child;
  const SystemBarSafe({super.key, required this.child});

  @override
  Widget build(BuildContext context) => ColoredBox(
        color: AppColors.canvas,
        child: SafeArea(top: false, child: child),
      );
}

/// Drop-in replacement for the `Column(children: [ …header widgets…, Expanded(list), …footer ])`
/// used by every list screen.
///
///  * Normal height → exactly a [Column]: the header stays fixed, the list scrolls underneath.
///  * Short height (landscape) → the widgets BEFORE the last [Expanded] become the scrolling
///    header of a [NestedScrollView]: they scroll away together with the list, so the list gets the
///    whole screen. Widgets AFTER the [Expanded] (a cart bar, a total strip…) stay pinned at the
///    bottom in both layouts.
///
/// The [Expanded]'s child must be (or contain) the vertical scroll view — a ListView, GridView, a
/// RefreshIndicator around one, or a non-scrolling state widget (loading / empty / error), all of
/// which the existing screens already use.
class AdaptiveColumn extends StatelessWidget {
  final List<Widget> children;
  const AdaptiveColumn({super.key, required this.children});

  @override
  Widget build(BuildContext context) {
    if (!isShortScreen(context)) return Column(children: children);

    final i = children.lastIndexWhere((w) => w is Expanded);
    if (i < 0) return Column(children: children);

    final header = children.sublist(0, i);
    final body = (children[i] as Expanded).child;
    final footer = children.sublist(i + 1);

    final scroller = NestedScrollView(
      headerSliverBuilder: (_, _) => [
        if (header.isNotEmpty) SliverToBoxAdapter(child: Column(children: header)),
      ],
      body: body,
    );
    if (footer.isEmpty) return scroller;
    return Column(children: [Expanded(child: scroller), ...footer]);
  }
}
