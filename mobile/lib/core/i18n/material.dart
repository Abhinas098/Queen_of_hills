/// Use this instead of `package:flutter/material.dart` on screens: the same library, but `Text`
/// is the app's translating Text (tr_text.dart) and `tr()` is available for String labels.
library;

export 'package:flutter/material.dart' hide Text;
export 'i18n.dart' show tr, I18n, AppLanguage;
export 'tr_text.dart';
