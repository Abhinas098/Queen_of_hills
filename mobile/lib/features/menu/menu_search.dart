import 'data/menu_models.dart';

/// The POS menu search and category chips, the same rules as the web (useRestaurantFloor
/// `filteredMenuItems` and tables/components/MenuList.jsx). [term] is the trimmed, lower-case text.
///
/// Name contains it, the Item Code is exactly it ("1" must not list 10, 11, 196…), or — while
/// category search is on — the category text contains it.
bool menuSearchMatches(MenuItem m, String term, {required bool categorySearch}) =>
    term.isEmpty ||
    m.name.toLowerCase().contains(term) ||
    m.itemCode.toLowerCase() == term ||
    (categorySearch && '${m.categoryLabel} ${m.category}'.toLowerCase().contains(term));

/// While category search is on, the category chips narrow to the ones matching what is typed.
List<String> matchingCategories(List<String> categories, Iterable<MenuItem> items, String term,
    {required bool categorySearch}) {
  if (!categorySearch || term.isEmpty) return categories;
  final hits = <String>{
    for (final m in items)
      if ('${m.categoryLabel} ${m.category}'.toLowerCase().contains(term)) m.categoryLabel
  };
  return [for (final c in categories) if (hits.contains(c)) c];
}

String subCategoryKey(MenuItem m) => m.subCategory.trim().toLowerCase();

final _barWord = RegExp(r'\bbar\b', caseSensitive: false);

/// The second chip row under a Bar category: the Subcategory typed on each of its items. Only for
/// tenants with Bar Sub Category on (printConfig.barSubCategoryEnabled). [shown] is the list after
/// category and search, so a search can empty the row.
List<({String key, String label})> barSubCategories(List<MenuItem> shown, String category, {required bool enabled}) {
  if (!enabled || category.isEmpty) return const [];
  final names = <String, String>{};
  var isBar = _barWord.hasMatch(category);
  for (final m in shown) {
    if (!isBar && _barWord.hasMatch(m.category)) isBar = true;
    final key = subCategoryKey(m);
    if (key.isNotEmpty) names[key] = m.subCategory.trim();
  }
  if (!isBar) return const [];
  return [for (final e in names.entries) (key: e.key, label: e.value)]
    ..sort((a, b) => a.label.toLowerCase().compareTo(b.label.toLowerCase()));
}
