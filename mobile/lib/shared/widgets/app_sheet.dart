import '../../core/i18n/material.dart';

/// The ONLY way to open a bottom sheet in this app (`test/app_sheet_test.dart` enforces it), because
/// a plain `showModalBottomSheet` hides its last option three different ways:
///
///  * `useRootNavigator` — a tab page lives inside the shell, which draws the floating dock OVER the
///    page (`extendBody`). A sheet opened on the tab's navigator ends up underneath that dock.
///  * bottom [SafeArea] — Flutter's `useSafeArea` does not pad the bottom, so the phone's
///    navigation / gesture bar covers the last row.
///  * `isScrollControlled` — without it a sheet is capped at 9/16 of the screen and clips the rest.
///
/// The sheet sizes to its content: use `mainAxisSize: MainAxisSize.min`, and put anything that can
/// grow (a list of KOTs, tables, fields…) inside a scroll view so it can be reached on a small phone —
/// either your own, or [scrollable] for a plain `Column` (never with `Expanded` / `Flexible` inside).
/// Do not add your own bottom system inset; the keyboard inset (`viewInsets`) is still yours.
Future<T?> showAppSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool? showDragHandle,
  Color? backgroundColor,
  ShapeBorder? shape,
  bool scrollable = false,
}) =>
    showModalBottomSheet<T>(
      context: context,
      useRootNavigator: true,
      useSafeArea: true,
      isScrollControlled: true,
      showDragHandle: showDragHandle,
      backgroundColor: backgroundColor,
      shape: shape,
      builder: (ctx) {
        final content = Builder(builder: builder);
        return SafeArea(top: false, child: scrollable ? SingleChildScrollView(child: content) : content);
      },
    );
