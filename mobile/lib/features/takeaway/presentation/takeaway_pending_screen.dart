import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/notice_slip.dart';
import '../../../core/print/print_service.dart';
import '../../../core/print/print_ui.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../orders/data/order_models.dart';
import '../../tables/data/table_models.dart';
import '../../tables/kot_print.dart';
import '../../tables/presentation/payment_sheet.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Take-away / delivery / custom-channel orders whose **KOT has been sent to the kitchen** but are
/// not billed yet (web: take-away "KOT Print" then "Process Payment" later). Same job as the Room
/// Service pending panel, for counter orders: Reprint KOT, Edit KOT, Cancel KOT (mandatory remark),
/// Process Payment on the SAVED order (`POST /pos/checkout {orderId}`, so the kitchen ticket and the
/// bill stay one order).
class TakeawayPendingScreen extends ConsumerStatefulWidget {
  const TakeawayPendingScreen({super.key});

  @override
  ConsumerState<TakeawayPendingScreen> createState() => _TakeawayPendingScreenState();
}

/// An order that belongs on this screen: a counter order (no table, not dine-in, not room service)
/// whose KOT is out and which is still open.
bool isPendingCounterOrder(RestaurantOrder o) =>
    o.kotPrinted &&
    (o.tableId == null || o.tableId!.isEmpty) &&
    o.orderType != 'dine-in' &&
    o.orderType != 'room-service' &&
    o.status != 'completed' &&
    o.status != 'cancelled' &&
    o.status != 'ordering';

class _TakeawayPendingScreenState extends ConsumerState<TakeawayPendingScreen> {
  List<RestaurantOrder> _orders = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(restaurantRepoProvider).activeOrders();
      if (mounted) setState(() => _orders = list.where(isPendingCounterOrder).toList());
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _counter(RestaurantOrder o) {
    if (o.tableName.trim().isNotEmpty) return o.tableName;
    switch (o.orderType) {
      case 'take-away':
        return 'Take Away';
      case 'bar':
        return 'Bar Counter';
      case 'delivery':
        return 'Delivery';
    }
    return o.orderType;
  }

  RestaurantTable _table(RestaurantOrder o) => RestaurantTable(id: '', name: _counter(o));

  Future<void> _cancel(RestaurantOrder o) async {
    final c = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel KOT'),
        content: TextField(
            controller: c,
            autofocus: true,
            decoration: InputDecoration(
                labelText: tr('Reason for Cancellation *'), hintText: tr('e.g. Customer changed mind…'))),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Back')),
          FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.error),
              onPressed: () => Navigator.of(ctx).pop(c.text.trim().isEmpty ? null : c.text.trim()),
              child: const Text('Cancel KOT')),
        ],
      ),
    );
    if (reason == null) return;
    try {
      await ref.read(restaurantRepoProvider).cancelOrder(o.id, {'remark': reason});
      if (mounted) showAppSnack(context, 'KOT cancelled');
      final user = ref.read(currentUserProvider);
      final pc = user?.printConfig ?? const <String, dynamic>{};
      if (cancelSlipEnabled(pc)) {
        printSlips(context, ref.read(printServiceProvider), [
          for (final it in o.items.where((i) => !i.cancelled))
            cancelledItemSlip(
                itemName: it.name,
                quantity: it.quantity,
                tableName: _counter(o),
                orderNo: o.orderNo,
                reason: reason,
                cancelledBy: user?.name ?? '',
                stationId: stationIdOfItem(ref, it)),
        ], restaurantName: (pc['name'] ?? '').toString());
      }
      _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  /// Change quantities / remove lines of a sent order, then reprint the KOT as a copy.
  Future<void> _edit(RestaurantOrder o) async {
    final qty = <String, double>{
      for (final it in o.items.where((i) => !i.cancelled)) it.id: it.quantity,
    };
    final saved = await showAppSheet<bool>(
      scrollable: true,
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Edit KOT · ${_counter(o)}', style: AppText.h3),
            const SizedBox(height: 8),
            for (final it in o.items.where((i) => !i.cancelled))
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(it.name),
                subtitle: Text(inr(it.unitPrice)),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(
                      icon: const Icon(Icons.remove_circle_outline_rounded),
                      onPressed: () => setS(() {
                            final v = (qty[it.id] ?? 0) - 1;
                            qty[it.id] = v < 0 ? 0 : v;
                          })),
                  Text(numQty(qty[it.id] ?? 0), style: AppText.title),
                  IconButton(
                      icon: const Icon(Icons.add_circle_outline_rounded),
                      onPressed: () => setS(() => qty[it.id] = (qty[it.id] ?? 0) + 1)),
                ]),
              ),
            const SizedBox(height: 8),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Save KOT')),
          ]),
        ),
      ),
    );
    if (saved != true) return;
    final items = [
      for (final it in o.items.where((i) => !i.cancelled))
        if ((qty[it.id] ?? 0) > 0)
          {
            if (!it.isOpenItem && it.itemId.isNotEmpty) 'menuItem': it.itemId,
            'itemId': it.itemId,
            'name': it.name,
            'quantity': qty[it.id],
            'unitPrice': it.unitPrice,
            'notes': it.notes,
            'isOpenItem': it.isOpenItem,
            if (it.selectedUom.isNotEmpty) 'selectedUom': it.selectedUom,
            if (it.rateLabel.isNotEmpty) 'rateLabel': it.rateLabel,
            if (it.category.isNotEmpty) 'category': it.category,
          }
    ];
    if (items.isEmpty) {
      showAppSnack(context, 'Every item was removed — use Cancel KOT instead.', error: true);
      return;
    }
    try {
      final updated = await ref.read(restaurantRepoProvider).updateOrder(o.id, {'items': items});
      if (!mounted) return;
      showAppSnack(context, 'KOT updated');
      await printKotForOrder(context, ref, table: _table(updated), order: updated, reprint: true);
      _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  void _pay(RestaurantOrder o) {
    final u = ref.read(currentUserProvider);
    if (u != null && !u.can(Permits.billingSettlement)) {
      showAppSnack(context, 'You do not have permission to generate/settle bills.', error: true);
      return;
    }
    showPaymentSheet(context, ref,
        table: _table(o), orders: [o], orderType: o.orderType, onDone: _load);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: const Text('Pending Take Away'),
        actions: [IconButton(tooltip: tr('Refresh'), icon: const Icon(Icons.refresh_rounded), onPressed: _load)],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRefresh: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _orders.isEmpty
                      ? ListView(children: const [
                          SizedBox(height: 120),
                          Center(
                              child: Text('No pending take-away orders.\nSent KOTs waiting for payment appear here.',
                                  textAlign: TextAlign.center, style: AppText.bodySm)),
                        ])
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                          itemCount: _orders.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            final o = _orders[i];
                            final live = o.items.where((x) => !x.cancelled).toList();
                            return Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                  Row(children: [
                                    Expanded(child: Text(_counter(o), style: AppText.h3)),
                                    Text(inr(o.effectiveSubtotal),
                                        style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                                  ]),
                                  Text(
                                      [
                                        o.orderNo,
                                        if (o.channelType.isNotEmpty) o.channelType,
                                        if (o.waiterName.isNotEmpty) o.waiterName,
                                        if (o.startedAt != null) timeAgo(o.startedAt),
                                      ].where((x) => x.trim().isNotEmpty).join(' · '),
                                      style: AppText.caption),
                                  const SizedBox(height: 6),
                                  for (final it in live)
                                    Text('${numQty(it.quantity)} × ${it.name}', style: AppText.bodySm),
                                  CardActionBar(actions: [
                                    CardAction(
                                        label: 'Process Payment',
                                        icon: Icons.payments_rounded,
                                        tone: CardActionTone.solid,
                                        onPressed: () => _pay(o)),
                                    CardAction(
                                        label: 'Reprint KOT',
                                        icon: Icons.print_rounded,
                                        tone: CardActionTone.primary,
                                        onPressed: () => printKotForOrder(context, ref,
                                            table: _table(o), order: o, reprint: true)),
                                    CardAction(
                                        label: 'Edit KOT',
                                        icon: Icons.edit_note_rounded,
                                        onPressed: () => _edit(o)),
                                  ], trailing: CardAction(
                                      label: 'Cancel KOT',
                                      icon: Icons.cancel_outlined,
                                      tone: CardActionTone.danger,
                                      onPressed: () => _cancel(o))),
                                ]),
                              ),
                            );
                          },
                        ),
                ),
    );
  }
}
