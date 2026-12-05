import '../../core/data/restaurant_repository.dart';
import '../orders/data/order_models.dart';
import 'data/table_models.dart';

/// Table operations ported 1:1 from the web (client/src/views/restaurant/tables/useRestaurantFloor.js):
/// transferSelectedTableTo, mergeSelectedTableWith, cancelKotWithRemark, mark available.
/// An ORDER is a "KOT" on the web — each Add KOT round creates its own order.
///
/// Pure data logic (no widgets) so the rules are in one place; callers refresh the floor afterwards.
class TableActions {
  final RestaurantRepository repo;
  TableActions(this.repo);

  static final _clean = {
    'status': 'Available',
    'guestsCurrent': 0,
    'runningBill': 0,
    'startedAt': null,
  };

  /// "Mark as Cleaned" / "Mark Available" — web `markTableAvailable` calls PATCH /tables/:id/clear,
  /// which resets the whole occupancy (bill draft, printed flag, reserved bill no, split session)
  /// and returns the table to Reserved when a reservation is still pending, else Available.
  /// A plain status PATCH would leave a stale billDraft/billNo that blocks the next bill (409).
  Future<RestaurantTable> markAvailable(String tableId) => repo.clearTable(tableId);

  /// Transfer Table (all orders) or Transfer KOT (one [orderId]) to [target].
  Future<void> transfer({
    required RestaurantTable source,
    required RestaurantTable target,
    required List<RestaurantOrder> sourceOrders,
    String? orderId,
  }) async {
    final withItems = sourceOrders.where((o) => o.items.isNotEmpty).toList();
    final toMove = orderId != null
        ? sourceOrders.where((o) => o.id == orderId).toList()
        : withItems;
    final remaining = orderId != null
        ? withItems.where((o) => o.id != orderId).toList()
        : <RestaurantOrder>[];

    await Future.wait([
      for (final o in toMove)
        repo.updateOrder(o.id, {
          'table': target.id,
          'tableCode': target.code.isEmpty ? target.name : target.code,
          'tableName': target.name,
        }),
    ]);

    final cleanup = <Future<dynamic>>[];
    if (remaining.isEmpty) {
      // Empty placeholders left on the source: a sent KOT is cancelled (audit trail), a draft is deleted.
      for (final empty in sourceOrders.where((o) => o.items.isEmpty)) {
        cleanup.add(empty.kotPrinted
            ? repo.cancelOrder(empty.id, {'remark': 'Emptied out during table transfer'})
            : repo.deleteOrder(empty.id));
      }
      cleanup.add(repo.tableStatus(source.id, {..._clean}));
    }
    if (target.status != 'Occupied') {
      final startedAt = source.startedAt ??
          (toMove.isNotEmpty ? toMove.first.startedAt : null) ??
          DateTime.now().toUtc().toIso8601String();
      cleanup.add(repo.tableStatus(target.id, {
        'status': 'Occupied',
        'guestsCurrent': source.guestsCurrent > 0
            ? source.guestsCurrent
            : (source.seats > 0 ? source.seats : 1),
        'startedAt': startedAt,
      }));
    }
    if (cleanup.isNotEmpty) await Future.wait(cleanup);
  }

  /// Merge Bill — pull every other table's orders onto [src]; merged-away tables go to Cleaning.
  Future<void> merge({
    required RestaurantTable src,
    required List<RestaurantTable> targets,
    required Map<String, List<RestaurantOrder>> ordersByTable,
  }) async {
    var guests = src.guestsCurrent > 0 ? src.guestsCurrent : 1;
    final mergedIds = <String>[...src.mergedWith];
    var any = false;
    for (final t in targets) {
      if (t.id == src.id) continue;
      final theirs = ordersByTable[t.id] ?? const <RestaurantOrder>[];
      if (theirs.isEmpty) continue;
      guests += t.guestsCurrent;
      for (final o in theirs) {
        await repo.updateOrder(o.id, {
          'table': src.id,
          'tableCode': src.code.isEmpty ? src.name : src.code,
          'tableName': src.name,
          'mergedFromTableId': t.id,
          'mergedFromTableName': t.name,
          'mergedIntoTableId': src.id,
          'mergedIntoTableName': src.name,
        });
      }
      // The merged-away table really served guests, so it goes to Cleaning (not Available).
      await repo.tableStatus(t.id, {
        'status': 'Cleaning',
        'guestsCurrent': 0,
        'runningBill': 0,
        'startedAt': null,
        'mergedWith': <String>[],
      });
      mergedIds.add(t.id);
      any = true;
    }
    if (!any) return;
    await repo.tableStatus(src.id, {
      'status': 'Occupied',
      'guestsCurrent': guests,
      'startedAt': src.startedAt ?? DateTime.now().toUtc().toIso8601String(),
      'mergedWith': mergedIds.toSet().toList(),
    });
  }

  /// Cancel KOT — a real KOT is soft-cancelled with a mandatory remark so it stays in the
  /// Cancel KOT Report. When the table has no other order left it becomes Available.
  Future<void> cancelKot({
    required RestaurantOrder order,
    required String remark,
    required String tableId,
    required List<RestaurantOrder> tableOrders,
  }) async {
    await repo.cancelOrder(order.id, {'remark': remark});
    final remaining = tableOrders.where((o) => o.id != order.id).toList();
    if (remaining.isEmpty && tableId.isNotEmpty) {
      await repo.tableStatus(tableId, {..._clean});
    }
  }

  /// Item Void — cancel specific lines of one KOT with a reason.
  Future<RestaurantOrder> cancelItems({
    required RestaurantOrder order,
    required List<String> itemIds,
    required String reason,
  }) async {
    var latest = order;
    for (final id in itemIds) {
      latest = await repo.cancelOrderItem(order.id, id, reason);
    }
    return latest;
  }

  /// Transfer ONE item to another table — web `handleTransferOrderItem`:
  ///  1. a NEW draft order on the destination (numbered `<source order no>/N`, source waiter kept),
  ///  2. its kitchen ticket created with the item pre-marked done (already prepared elsewhere),
  ///  3. the item removed from the source order (last item → order cancelled/deleted, table freed).
  /// Returns the new order's number (the web prints it on the transfer slip).
  Future<String> transferItem({
    required RestaurantOrder order,
    required OrderItem item,
    required RestaurantTable source,
    required RestaurantTable target,
    required List<RestaurantOrder> sourceTableOrders,
  }) async {
    final targetType = target.channelZone; // web resolveTableZoneKey
    final payload = item.toPayload();
    final created = await repo.createOrder({
      'table': target.id,
      'tableCode': target.code.isEmpty ? target.name : target.code,
      'tableName': target.name,
      'guests': 1,
      'orderType': targetType,
      'status': 'ordering',
      if (order.waiter.isNotEmpty) 'waiter': order.waiter,
      if (order.waiterName.isNotEmpty) 'waiterName': order.waiterName,
      if (order.orderNo.isNotEmpty) 'transferFromOrderNo': order.orderNo,
      // A moved line is the same sale: the server must not price it again (Happy Hour).
      'carriedItems': true,
      'items': [payload],
    });
    await repo.createTicket({
      'order': created.id,
      'tableCode': target.code,
      'tableName': target.name,
      'area': target.area.trim().isEmpty ? 'General' : target.area,
      'orderType': targetType,
      'status': 'cooking',
      'items': [
        {...payload, 'done': true}
      ],
    });
    if (target.status != 'Occupied') {
      await repo.tableStatus(target.id, {
        'status': 'Occupied',
        'guestsCurrent': 1,
        'startedAt': source.startedAt ?? DateTime.now().toUtc().toIso8601String(),
      });
    }
    final remaining = order.items.where((i) => i.id != item.id && !i.cancelled).toList();
    if (remaining.isEmpty) {
      if (order.kotPrinted) {
        await repo.cancelOrder(order.id, {'remark': 'Last item transferred to another table'});
      } else {
        await repo.deleteOrder(order.id);
      }
      final others = sourceTableOrders.where((o) => o.id != order.id && o.items.isNotEmpty);
      if (others.isEmpty) await repo.tableStatus(source.id, {..._clean});
      return created.orderNo;
    }
    await repo.updateOrder(order.id, {
      'items': [for (final i in remaining) i.toPayload()],
    });
    return created.orderNo;
  }
}
