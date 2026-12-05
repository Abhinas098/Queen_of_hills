import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/network/api_exception.dart';
import '../../shared/widgets/fields.dart';
import '../auth/auth_state.dart';
import '../orders/data/order_models.dart';
import 'data/table_models.dart';
import 'floor_state.dart';

/// Web `runAfterBillPricing` (RestaurantTablesPOSModule.jsx): Happy Hour bill-time offers are priced
/// on the server just before a TABLE's bill is opened (payment, split) or printed. With the tenant
/// switch off this does nothing and hands the orders straight back.
///
/// Returns the orders to bill — re-read from the server when a price changed — or null when the
/// prices could not be checked: the bill then stays closed, because opening it with unchecked prices
/// could charge the wrong amount (same rule as the web).
Future<List<RestaurantOrder>?> priceTableBill(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable table,
  required List<RestaurantOrder> orders,
  String stage = 'open',
}) async {
  final user = ref.read(currentUserProvider);
  if (user?.printConfig['happyHourEnabled'] != true || table.id.isEmpty) return orders;
  final repo = ref.read(restaurantRepoProvider);
  try {
    final changed = await repo.applyHappyHourBillPrices(table.id, stage);
    if (!changed) return orders;
    final fresh = {for (final o in await repo.tableOrders(table.id)) o.id: o};
    for (final o in fresh.values) {
      ref.read(floorProvider.notifier).upsertOrder(o);
    }
    return [for (final o in orders) fresh[o.id] ?? o];
  } catch (e) {
    if (context.mounted) {
      showAppSnack(context, e is ApiException ? e.message : 'Could not check Happy Hour prices. Please try again.',
          error: true);
    }
    return null;
  }
}
