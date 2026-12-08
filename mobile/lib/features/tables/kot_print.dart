import '../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/data/restaurant_repository.dart';
import '../../core/print/print_ui.dart';
import '../../core/print/receipt_builder.dart';
import '../../shared/widgets/fields.dart';
import '../auth/auth_state.dart';
import '../menu/menu_state.dart';
import 'floor_state.dart';
import '../orders/data/order_models.dart';
import 'data/table_models.dart';
import 'combo_kot.dart';

/// Receipt lines for an order, with the KOT print station resolved from the menu catalog
/// (web: BillReceiptDialog groups items by `kotStation` and targets that station's printer).
/// A combo's parts are listed once under it; [splitByStation] repeats the combo above the parts of
/// each station, for a counter that prints one ticket per station.
List<ReceiptItem> receiptItemsForOrder(WidgetRef ref, RestaurantOrder order,
    {bool includeCancelled = false, bool splitByStation = false}) {
  final menu = ref.read(menuProvider);
  final byId = {for (final m in menu.items) m.id: m};
  final stationById = {for (final s in menu.stations) s.id: s};
  final lines = [
    for (final it in order.items)
      if (includeCancelled || !it.cancelled)
        () {
          final m = byId[it.itemId];
          final st = stationById[m == null ? it.kotStation : (m.kotStationId ?? '')];
          return ReceiptItem(
            name: it.name,
            shortName: m?.shortName ?? '',
            selectedUom: it.selectedUom,
            rateLabel: it.rateLabel,
            quantity: it.quantity,
            price: it.unitPrice,
            note: it.notes,
            hsn: m?.hsn ?? '',
            itemId: it.itemId,
            stationId: st?.id ?? '',
            stationName: st?.name ?? '',
            stationPrinter: st?.printerName ?? '',
          );
        }(),
  ];
  // Web KOT (2026-11-26): Buy X Get Y paid + free units print as one line (mergeKotLines), and a
  // combo is followed by its parts at their own stations (expandCombosForKot).
  final merged = mergeKotLines(lines);
  final user = ref.read(currentUserProvider);
  if (user?.printConfig['comboEnabled'] != true) return merged;
  return expandCombosForKot(merged, byId, {for (final s in menu.stations) s.id: (name: s.name, printer: s.printerName)},
      splitByStation: splitByStation);
}

/// The Print Station of an ordered line: the menu's, else the one stored on the order.
String stationIdOfItem(WidgetRef ref, OrderItem item) {
  for (final m in ref.read(menuProvider).items) {
    if (m.id == item.itemId) return m.kotStationId ?? '';
  }
  return item.kotStation;
}

/// The ticket of one order. With the compact KOT its day-wise number is drawn from the server (a new
/// one for new items, the same one for a reprint); the kitchen is never held up if that fails.
Future<Map<String, dynamic>> _ticket(WidgetRef ref, RestaurantTable? table, RestaurantOrder order,
    List<ReceiptItem> items,
    {required bool reprint, List<ReceiptItem>? stationItems, List<RestaurantOrder>? tableOrders}) async {
  final user = ref.read(currentUserProvider);
  final config = user?.printConfig ?? const <String, dynamic>{};
  final tableCode = table?.code ?? order.tableCode;
  String? compactNo;
  var running = false;
  if (config['compactKotEnabled'] == true) {
    compactNo = '';
    if (config['compactKotDaySerialEnabled'] == true) {
      try {
        compactNo = await ref
            .read(restaurantRepoProvider)
            .kotNumber(order.orderNo.split(', ').where((k) => k.isNotEmpty).toList(), fresh: !reprint);
      } catch (_) {/* the order number is printed instead */}
    }
    if (compactNo!.isEmpty) compactNo = orderNoLabel(order.orderNo, tableCode: tableCode);
    if (tableOrders != null) running = isRunningKot(tableOrders, order);
  }
  return kotReceipt(
    tableName: table?.name ?? order.tableName,
    tableCode: tableCode,
    orderNo: order.orderNo,
    orderType: order.orderType,
    items: items,
    stationItems: stationItems,
    waiterName: order.waiterName,
    pax: order.guests,
    enteredByName: user?.name ?? '',
    roomNumber: order.hotelRoomNumber,
    reprint: reprint,
    // Web: a fresh KOT names the merged tables; a reprint does not.
    mergedTableNames: reprint ? const [] : (table?.mergedTableNames ?? const []),
    compactKotNo: compactNo,
    kotRunning: running,
  );
}

/// KOT / BOT (Tenant.botEnabled): the server splits the order into its food ticket and its bar ticket
/// and numbers them; each is printed as its own slip, food first (web tables/ticketPrint.js). Null =
/// the switch is off or the tickets could not be had: the plain KOT is printed, so the kitchen is never
/// held up. [only] limits a copy to those lines.
Future<List<Map<String, dynamic>>?> _ticketSlips(
    WidgetRef ref, RestaurantOrder order, Map<String, dynamic> base,
    {required bool reprint, List<ReceiptItem>? only}) async {
  if (ref.read(currentUserProvider)?.printConfig['botEnabled'] != true || order.id.isEmpty) return null;
  try {
    final tickets = await ref.read(restaurantRepoProvider).printTickets(order.id, reprint: reprint);
    tickets.sort((a, b) => (b['kind'] == 'KOT' ? 1 : 0) - (a['kind'] == 'KOT' ? 1 : 0));
    final byId = {for (final i in receiptItemsForOrder(ref, order)) i.itemId: i};
    final wanted = reprint && only != null ? {for (final i in only) i.itemId} : null;
    final slips = <Map<String, dynamic>>[];
    for (final ticket in tickets) {
      final lines = <ReceiptItem>[];
      for (final raw in (ticket['items'] as List? ?? const [])) {
        final line = Map<String, dynamic>.from(raw as Map);
        final quantity = (line['liveQuantity'] as num?) ?? 0;
        final id = (line['itemId'] ?? '').toString();
        if (quantity <= 0 || (wanted != null && !wanted.contains(id))) continue;
        final known = byId[id];
        lines.add(ReceiptItem(
          name: (line['name'] ?? '').toString(),
          shortName: (line['shortName'] ?? '').toString(),
          selectedUom: (line['selectedUom'] ?? '').toString(),
          rateLabel: (line['rateLabel'] ?? '').toString(),
          quantity: quantity.toDouble(),
          price: 0,
          note: (line['notes'] ?? '').toString(),
          itemId: id,
          stationId: known?.stationId ?? '',
          stationName: known?.stationName ?? '',
          stationPrinter: known?.stationPrinter ?? '',
        ));
      }
      if (lines.isEmpty) continue;
      final prints = ticket['prints'] as List? ?? const [];
      final again = prints.isNotEmpty && (prints.last as Map)['kind'] == 'reprint';
      slips.add({
        ...base,
        'items': [for (final i in lines) i.toJson()],
        'ticketKind': (ticket['kind'] ?? 'KOT').toString(),
        'ticketNo': (ticket['ticketNo'] ?? '').toString(),
        'receiptType': again ? 'latest-kot' : 'kot',
      }..remove('stationItems'));
    }
    return slips.isEmpty ? null : slips;
  } catch (_) {
    return null;
  }
}

/// Web `resolveKotRound`: true from the second KOT of a table's sitting on.
bool isRunningKot(List<RestaurantOrder> tableOrders, RestaurantOrder order) {
  final rounds = [
    for (final o in tableOrders)
      if (o.items.isNotEmpty && o.status != 'cancelled' && o.status != 'completed') o
  ]..sort((a, b) => a.createdAt.compareTo(b.createdAt));
  final at = rounds.indexWhere((o) => o.id == order.id);
  return at >= 0 ? at > 0 : rounds.isNotEmpty;
}

/// The table's orders, asked fresh for the compact KOT's "Running Table" line only.
Future<List<RestaurantOrder>?> _roundsFor(WidgetRef ref, RestaurantTable? table, RestaurantOrder order) async {
  if (ref.read(currentUserProvider)?.printConfig['compactKotEnabled'] != true) return null;
  if (table == null || table.id.isEmpty || const {'take-away', 'delivery', 'room-service'}.contains(order.orderType)) {
    return null;
  }
  try {
    return await ref.read(restaurantRepoProvider).tableOrders(table.id).timeout(const Duration(seconds: 4));
  } catch (_) {
    return ref.read(floorProvider).ordersFor(table.id);
  }
}

/// Print one KOT (an order). [reprint] marks it as a copy of items already sent (`latest-kot`). The
/// counter splits it by kitchen station. Never throws; opens the on-screen KOT sheet (Download / Print /
/// Retry printer) for whatever the counter did not take.
Future<void> printKotForOrder(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable? table,
  required RestaurantOrder order,
  List<ReceiptItem>? onlyItems,
  List<ReceiptItem>? onlyStationItems,
  bool reprint = false,
}) async {
  final items = onlyItems ?? receiptItemsForOrder(ref, order);
  if (items.isEmpty) {
    showAppSnack(context, 'Nothing to print on this KOT.', error: true);
    return;
  }
  final combos = ref.read(currentUserProvider)?.printConfig['comboEnabled'] == true;
  final ticket = await _ticket(ref, table, order, items,
      reprint: reprint,
      stationItems: onlyItems != null
          ? onlyStationItems
          : (combos ? receiptItemsForOrder(ref, order, splitByStation: true) : null),
      tableOrders: await _roundsFor(ref, table, order));
  final slips = await _ticketSlips(ref, order, ticket, reprint: reprint, only: onlyItems);
  if (!context.mounted) return;
  if (slips != null) {
    await printReceiptsWithFeedback(context, ref, slips,
        okMessage: slips.map((s) => s['ticketKind']).toSet().join(' and ') + (reprint ? ' re-printed' : ' sent to printer'));
    return;
  }
  await printReceiptWithFeedback(context, ref, ticket, okMessage: reprint ? 'KOT re-printed' : 'KOT sent to printer');
}

/// Reprint several KOTs. Those the counter did not take open in ONE preview, so all stay visible.
Future<void> printKotsForOrders(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable? table,
  required List<RestaurantOrder> orders,
}) async {
  final combos = ref.read(currentUserProvider)?.printConfig['comboEnabled'] == true;
  final rounds = orders.isEmpty ? null : await _roundsFor(ref, table, orders.first);
  final tickets = <Map<String, dynamic>>[];
  for (final order in orders) {
    final items = receiptItemsForOrder(ref, order);
    if (items.isEmpty) continue;
    final ticket = await _ticket(ref, table, order, items,
        reprint: true,
        stationItems: combos ? receiptItemsForOrder(ref, order, splitByStation: true) : null,
        tableOrders: rounds);
    tickets.addAll(await _ticketSlips(ref, order, ticket, reprint: true) ?? [ticket]);
  }
  if (!context.mounted) return;
  if (tickets.isEmpty) {
    showAppSnack(context, 'Nothing to print on these KOTs.', error: true);
    return;
  }
  await printReceiptsWithFeedback(context, ref, tickets,
      okMessage: '${tickets.length} KOT${tickets.length == 1 ? '' : 's'} re-printed');
}
