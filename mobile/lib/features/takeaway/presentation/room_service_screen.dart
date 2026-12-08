import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/permissions.dart';
import '../../../core/billing/bill_calc.dart';
import '../../../core/billing/restaurant_tax.dart';
import '../../../core/billing/room_service_amount.dart';
import '../../menu/menu_state.dart';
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
import 'takeaway_screen.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Room Service (web RestaurantTablesPOSModule room-service order type + RoomServicePendingPanel):
/// take a KOT for a checked-in hotel guest, then bill it later — Post to Room (charged at hotel
/// checkout) or paid now. Hotel tenants only (needs the 'hotel' module).
class RoomServiceScreen extends ConsumerStatefulWidget {
  const RoomServiceScreen({super.key});

  @override
  ConsumerState<RoomServiceScreen> createState() => _RoomServiceScreenState();
}

class _RoomServiceScreenState extends ConsumerState<RoomServiceScreen> {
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
      final list = await ref.read(restaurantRepoProvider).roomServicePending();
      if (mounted) setState(() => _orders = list);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  RestaurantTable _roomTable(RestaurantOrder o) =>
      RestaurantTable(id: '', name: 'Room ${o.hotelRoomNumber}');

  Map<String, dynamic> _booking(RestaurantOrder o) => {
        'bookingId': o.hotelBookingId,
        '_id': o.hotelBookingId,
        'guestName': o.hotelGuestName,
        'room': {'roomNumber': o.hotelRoomNumber},
      };

  /// New order: pick a checked-in room (web room picker), then take the KOT.
  Future<void> _newOrder() async {
    List<Map<String, dynamic>> rooms = [];
    try {
      rooms = await ref.read(restaurantRepoProvider).checkedInBookings();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
      return;
    }
    if (!mounted) return;
    final search = TextEditingController();
    final picked = await showAppSheet<Map<String, dynamic>>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        final q = search.text.trim().toLowerCase();
        String roomNo(Map b) =>
            ((b['room'] is Map ? b['room']['roomNumber'] : null) ?? b['roomNumber'] ?? '').toString();
        final list = rooms
            .where((b) =>
                q.isEmpty ||
                roomNo(b).toLowerCase().contains(q) ||
                (b['guestName'] ?? '').toString().toLowerCase().contains(q))
            .toList();
        return Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Select room', style: AppText.h3),
            const SizedBox(height: 8),
            TextField(
              controller: search,
              onChanged: (_) => setS(() {}),
              decoration: InputDecoration(
                  prefixIcon: Icon(Icons.search_rounded), hintText: tr('Search by room no. or guest name…')),
            ),
            const SizedBox(height: 8),
            if (list.isEmpty)
              const Padding(
                padding: EdgeInsets.all(16),
                child: Text('No checked-in rooms found.', textAlign: TextAlign.center),
              )
            else
              ConstrainedBox(
                constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.55),
                child: ListView(shrinkWrap: true, children: [
                  for (final b in list)
                    ListTile(
                      leading: const Icon(Icons.hotel_rounded),
                      title: Text('Room ${roomNo(b)}'),
                      subtitle: Text((b['guestName'] ?? '').toString()),
                      onTap: () => Navigator.of(ctx).pop(b),
                    ),
                ]),
              ),
          ]),
        );
      }),
    );
    if (picked == null || !mounted) return;
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => SystemBarSafe(child: TakeawayScreen(roomBooking: picked))));
    _load();
  }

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
                labelText: tr('Reason for Cancellation *'), hintText: tr('e.g. Guest changed mind…'))),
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
                tableName: 'Room ${o.hotelRoomNumber}',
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

  /// Web "Edit KOT" in the pending panel: change quantities / remove lines of a sent order.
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
            Text('Edit KOT · Room ${o.hotelRoomNumber}', style: AppText.h3),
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
      await printKotForOrder(context, ref, table: _roomTable(updated), order: updated, reprint: true);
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
        table: _roomTable(o),
        orders: [o],
        orderType: 'room-service',
        initialRoom: o.hotelBookingId.isEmpty ? null : _booking(o),
        onDone: _load);
  }

  /// Web row amount (subtotal + tax) for a still-pending order.
  ({double tax, double total}) _amountOf(RestaurantOrder o) {
    final pc = ref.watch(currentUserProvider)?.printConfig ?? const {};
    final categories = ref.watch(menuCategoryByIdProvider);
    final groups = ref.watch(menuStockTaxByIdProvider);
    bool isBar(OrderItem i) => isBarCategory(lineCategory(i.category, i.itemId, categories));
    if (serverTaxesFoodByStockGroup(Map<String, dynamic>.from(pc))) {
      return roomServiceItemAmount(
          subtotal: o.effectiveSubtotal,
          lines: [
            for (final i in o.items)
              if (!i.cancelled) (amount: i.unitPrice * i.quantity, isBar: isBar(i), group: groups[i.itemId]?.rateAt())
          ],
          gstRegistered: pc['gstRegistered'] == true,
          vatRegistered: pc['vatRegistered'] == true);
    }
    final bar = o.items.where((i) => !i.cancelled && isBar(i)).fold<double>(0, (s, i) => s + i.unitPrice * i.quantity);
    return roomServiceAmount(
        subtotal: o.effectiveSubtotal,
        barSubtotal: bar,
        gstRegistered: pc['gstRegistered'] == true,
        vatRegistered: pc['vatRegistered'] == true);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: const Text('Room Service'),
        actions: [IconButton(tooltip: tr('Refresh'), icon: const Icon(Icons.refresh_rounded), onPressed: _load)],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _newOrder,
        icon: const Icon(Icons.add_rounded),
        label: const Text('New room order'),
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
                          Center(child: Text('No pending room-service orders.', style: AppText.bodySm)),
                        ])
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
                          // One extra row: the web table's TOTALS line.
                          itemCount: _orders.length + 1,
                          separatorBuilder: (_, _) => const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            if (i == _orders.length) {
                              final total = _orders.fold<double>(0, (s, o) => s + _amountOf(o).total);
                              return Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 6),
                                child: Row(children: [
                                  Text('TOTALS (${_orders.length})', style: AppText.label),
                                  const Spacer(),
                                  Text(inr(total),
                                      style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                                ]),
                              );
                            }
                            final o = _orders[i];
                            final live = o.items.where((x) => !x.cancelled).toList();
                            return Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                  Row(children: [
                                    Expanded(
                                      child: Text('Room ${o.hotelRoomNumber}', style: AppText.h3),
                                    ),
                                    if (o.roomServiceBillMode == 'bar')
                                      const Chip(label: Text('Bar'), visualDensity: VisualDensity.compact),
                                    Text(inr(_amountOf(o).total),
                                        style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                                  ]),
                                  Text(
                                      [
                                        'Bill Pending',
                                        if (o.createdAt.isNotEmpty) fmtDateTime(o.createdAt),
                                        if (_amountOf(o).tax > 0) 'incl. tax ${inr(_amountOf(o).tax)}',
                                      ].join(' · '),
                                      style: AppText.caption.copyWith(
                                          color: AppColors.warningDark, fontWeight: FontWeight.w700)),
                                  Text(
                                      [o.hotelGuestName, o.orderNo, if (o.waiterName.isNotEmpty) o.waiterName]
                                          .where((x) => x.trim().isNotEmpty)
                                          .join(' · '),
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
                                            table: _roomTable(o), order: o, reprint: true)),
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
