import '../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/data/restaurant_repository.dart';
import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/format.dart';
import '../../shared/widgets/app_sheet.dart';
import '../../shared/widgets/fields.dart';
import '../orders/data/order_models.dart';
import 'data/table_models.dart';
import 'floor_state.dart';

/// Separate food and bar bills (Tenant.separateBarBillEnabled), web RestaurantTablesPOSModule's
/// bill gate. Before a dine-in table is billed the server divides its mixed orders; when both food
/// and drinks wait, the person picks which bill to take.
typedef BillChoice = ({RestaurantTable table, List<RestaurantOrder> orders, String part});

/// The table as one of its two bills sees it: only what was printed or numbered for [part].
RestaurantTable tableForPart(RestaurantTable table, String part) {
  final parts = table.billDraft?['parts'];
  final draft = parts is Map && parts[part] is Map ? Map<String, dynamic>.from(parts[part] as Map) : null;
  String of(Object? v) => (v ?? '').toString();
  final printedNo = of(draft?['billNo']);
  // A number drawn for the food bill is never reused on the bar bill, or the reverse.
  var number = printedNo.isNotEmpty ? printedNo : of(draft?['reservedNo']);
  if (number.isEmpty && table.reservedBillPart == part) number = of(table.reservedBillNo);
  if (number.isEmpty && of(table.billDraft?['billPart']) == part) number = of(table.billDraft?['billNo']);
  return table.withBill(
    billPrinted: printedNo.isNotEmpty,
    billDraft: printedNo.isNotEmpty ? draft : null,
    reservedBillNo: number,
  );
}

/// Which bill to take, with that bill's orders. Null when the person closed the question or the
/// bill could not be prepared (a message has been shown then).
Future<BillChoice?> chooseBillPart(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable table,
  required List<RestaurantOrder> orders,
}) async {
  final repo = ref.read(restaurantRepoProvider);
  try {
    final answer = await repo.separateTableBills(table.id);
    List<String> idsOf(String part) {
      final p = answer[part];
      return [for (final id in (p is Map && p['orderIds'] is List ? p['orderIds'] as List : const [])) '$id'];
    }

    final food = idsOf('food');
    final bar = idsOf('bar');
    final both = food.isNotEmpty && bar.isNotEmpty;
    final parts = table.billDraft?['parts'];
    bool printed(String part) => parts is Map && parts[part] is Map && '${(parts[part] as Map)['billNo'] ?? ''}'.isNotEmpty;

    if (!both) {
      // One part is left: if its bill was already printed, it carries on under that bill's number.
      // A lone BAR part always keeps part='bar' even when never printed — dropping to the whole
      // bill would draw it off the restaurant series instead of the bar series (dining table's
      // drinks after the food bill is paid). A lone food part needs no part: the whole-bill flow
      // already numbers it from the restaurant series.
      final lone = food.isNotEmpty ? 'food' : (bar.isNotEmpty ? 'bar' : '');
      if (lone.isEmpty) return (table: table, orders: orders, part: '');
      if (lone == 'bar') return (table: tableForPart(table, lone), orders: orders, part: lone);
      if (!printed(lone)) return (table: table, orders: orders, part: '');
      return (table: tableForPart(table, lone), orders: orders, part: lone);
    }

    // Dividing may have made a new order: read the table's orders again.
    final fresh = await repo.tableOrders(table.id);
    ref.read(floorProvider.notifier).load();
    if (!context.mounted) return null;
    final part = await showAppSheet<String>(
      context: context,
      builder: (ctx) => _TwoBills(
        table: table,
        answer: answer,
        printed: {for (final p in const ['food', 'bar']) p: printed(p)},
      ),
    );
    if (part == null) return null;
    final wanted = idsOf(part).toSet();
    return (table: tableForPart(table, part), orders: [for (final o in fresh) if (wanted.contains(o.id)) o], part: part);
  } catch (e) {
    if (context.mounted) {
      showAppSnack(context, e is ApiException ? e.message : 'Could not prepare the bill. Please try again.', error: true);
    }
    return null;
  }
}

class _TwoBills extends StatelessWidget {
  final RestaurantTable table;
  final Map<String, dynamic> answer;
  final Map<String, bool> printed;
  const _TwoBills({required this.table, required this.answer, required this.printed});

  Widget _choice(BuildContext context, String part, String title, IconData icon) {
    final p = answer[part] is Map ? answer[part] as Map : const {};
    final items = (p['items'] as num?)?.toInt() ?? 0;
    return Card(
      child: ListTile(
        leading: Icon(icon, color: AppColors.primaryDeep),
        title: Text(printed[part] == true ? '$title (printed)' : title,
            style: const TextStyle(fontWeight: FontWeight.w800)),
        subtitle: Text('$items item${items == 1 ? '' : 's'}', style: AppText.caption),
        trailing: Text(inr((p['amount'] as num?)?.toDouble() ?? 0),
            style: const TextStyle(fontWeight: FontWeight.w800)),
        onTap: () => Navigator.of(context).pop(part),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Two bills for this table', style: AppText.h2),
            Text('Table ${table.name}', style: AppText.caption),
            const SizedBox(height: 12),
            _choice(context, 'food', 'Food bill', Icons.restaurant_rounded),
            _choice(context, 'bar', 'Bar bill', Icons.local_bar_rounded),
            const SizedBox(height: 8),
            const Text('The table stays open until both bills are paid. Amounts are before tax and discount.',
                style: AppText.caption),
          ]),
        ),
      );
}
