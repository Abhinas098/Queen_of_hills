import 'package:flutter/widgets.dart' as w;

import 'i18n.dart';

/// The app's `Text`: Flutter's Text, shown in the chosen language.
///
/// Screens import `core/i18n/material.dart` (or `widgets.dart`) instead of Flutter's, which gives
/// them this class under the name `Text`, so `Text('Save')` and `const Text('Save')` translate with
/// no other change. Text that is not in the dictionary (names, numbers, menu items) stays as it is.
/// `Text.rich` spans are shown as written.
///
/// For text that must stay English on screen, use [Text.untranslated].
class Text extends w.Text {
  final bool _translate;

  const Text(
    super.data, {
    super.key,
    super.style,
    super.strutStyle,
    super.textAlign,
    super.textDirection,
    super.locale,
    super.softWrap,
    super.overflow,
    super.textScaler,
    super.maxLines,
    super.semanticsLabel,
    super.semanticsIdentifier,
    super.textWidthBasis,
    super.textHeightBehavior,
    super.selectionColor,
  }) : _translate = true;

  const Text.untranslated(
    super.data, {
    super.key,
    super.style,
    super.strutStyle,
    super.textAlign,
    super.textDirection,
    super.locale,
    super.softWrap,
    super.overflow,
    super.textScaler,
    super.maxLines,
    super.semanticsLabel,
    super.semanticsIdentifier,
    super.textWidthBasis,
    super.textHeightBehavior,
    super.selectionColor,
  }) : _translate = false;

  const Text.rich(
    super.textSpan, {
    super.key,
    super.style,
    super.strutStyle,
    super.textAlign,
    super.textDirection,
    super.locale,
    super.softWrap,
    super.overflow,
    super.textScaler,
    super.maxLines,
    super.semanticsLabel,
    super.semanticsIdentifier,
    super.textWidthBasis,
    super.textHeightBehavior,
    super.selectionColor,
  })  : _translate = true,
        super.rich();

  // Flutter's Text.build reads these getters, so overriding them is all the translation needs.
  @override
  String? get data => _translate ? tr(super.data) : super.data;

  @override
  String? get semanticsLabel => _translate ? tr(super.semanticsLabel) : super.semanticsLabel;
}
