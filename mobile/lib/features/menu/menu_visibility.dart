import '../../core/billing/bill_calc.dart';
import 'data/menu_models.dart';

/// Which menu entries an order may add — the web's `displayMenuItems` / `displayMenuCategories`
/// (RestaurantTablesPOSModule.jsx). Bar vs dining is decided by the category text containing "bar".
///
///  * Bar table / bar order → everything, unless the tenant turned `barDineInMenuEnabled` OFF
///    (default ON), in which case bar items only.
///  * Room service          → everything.
///  * Dine-in               → dining items only, unless the tenant turned `dineInBarMenuEnabled` ON
///    (default OFF) — then bar items too.
///  * Take-away / delivery  → dining items only, unless `takeawayBarMenuEnabled` is ON.
///
/// [printConfig] is the signed-in user's tenant switches (`user.printConfig`).
bool _visible(bool isBarEntry, String orderType, Map<String, dynamic> printConfig) {
  if (orderType == 'bar') {
    final barSeesDining = (printConfig['barDineInMenuEnabled'] ?? true) == true;
    return barSeesDining || isBarEntry;
  }
  if (orderType == 'room-service') return true;
  if (orderType == 'dine-in' && printConfig['dineInBarMenuEnabled'] == true) return true;
  // Web RestaurantTablesPOSModule displayMenuItems: `takeawayBarMenuEnabled` (Super Admin switch)
  // shows bar items in every non-bar context (take-away / delivery / channel orders).
  if (printConfig['takeawayBarMenuEnabled'] == true) return true;
  return !isBarEntry;
}

bool menuItemVisible(MenuItem item, String orderType, Map<String, dynamic> printConfig) =>
    _visible(isBarCategory(item.category), orderType, printConfig);

/// [label] is the category chip text (`MenuItem.categoryLabel`).
bool menuCategoryVisible(String label, String orderType, Map<String, dynamic> printConfig) =>
    _visible(isBarCategory(label), orderType, printConfig);
