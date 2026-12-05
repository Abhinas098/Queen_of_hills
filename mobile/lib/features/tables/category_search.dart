import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Category search on the order screen (web tables/categorySearchSetting.js, 2026-11-27): while on,
/// the menu search also matches category names, the category pills narrow to the matches, and typing
/// selects "All". It stays on until switched off, kept per device (web: per browser, localStorage
/// `serveops.pos.categorySearch`; on the web it is switched with Ctrl+K then L).
final categorySearchProvider = StateNotifierProvider<CategorySearchNotifier, bool>((ref) => CategorySearchNotifier());

class CategorySearchNotifier extends StateNotifier<bool> {
  static const _key = 'serveops.pos.categorySearch';
  CategorySearchNotifier() : super(false) {
    SharedPreferences.getInstance().then((p) {
      if (mounted) state = p.getBool(_key) ?? false;
    }).catchError((Object _) {});
  }

  void toggle() {
    state = !state;
    final v = state;
    SharedPreferences.getInstance().then((p) => p.setBool(_key, v)).catchError((Object _) => false);
  }
}
