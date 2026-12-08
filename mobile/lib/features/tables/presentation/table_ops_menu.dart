import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/notice_slip.dart';
import '../../../core/print/print_service.dart';
import '../../../core/print/print_ui.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../orders/data/order_models.dart';
import '../cart_controller.dart';
import '../data/table_models.dart';
import '../floor_state.dart';
import '../kot_print.dart';
import '../table_actions.dart';
import 'payment_sheet.dart';
import 'split_bill_sheet.dart';
import '../../../shared/widgets/app_sheet.dart';

// ════════════════════════════════════════════════════════════════════════════════════════════════
// Table Operations (web: TableOperationsMenuDialog)
//   Kitchen & KOT Controls : Add KOT · Edit KOT · Print KOT · Cancel KOT
//   Table Re-Allocation    : Transfer KOT · Transfer Table
//   Settlement & Payment   : Split Bill · Merge Bill · Make Bill        [Close Actions]
// Rules copied from the web: once the Final Bill is printed everything except Make Bill is
// Super-Admin-only; waiters never see Settlement & Payment; Edit KOT needs `restaurant-edit-kot`.
// ════════════════════════════════════════════════════════════════════════════════════════════════

bool _isActive(RestaurantOrder o) =>
    o.items.isNotEmpty && o.status != 'cancelled' && o.status != 'completed';

void showTableOpsMenu(
  BuildContext context,
  WidgetRef ref, {
  required RestaurantTable table,
  required List<RestaurantOrder> orders,
  required VoidCallback onChanged,
}) {
  final user = ref.read(currentUserProvider);
  final isSuper = user?.superAdmin ?? false;
  // Web: the whole Settlement & Payment section exists only with 'restaurant-billing-settlement'
  // (TableOperationsMenuDialog canBillSettle) — any role, incl. custom designations, not just non-waiters.
  final canBillSettle = user == null || user.can(Permits.billingSettlement);
  final canEditKot = user == null ? true : user.can(Permits.editKot);
  final locked = table.billPrinted && !isSuper;
  // Floor-only login: Add, Print and Cancel KOT. Everything else is absent.
  final tableOnly = user?.tableOnly ?? false;
  final kots = orders.where(_isActive).toList();
  final bill = table.runningBill > 0
      ? table.runningBill
      : kots.fold<double>(0, (s, o) => s + o.effectiveSubtotal);

  void go(void Function() action) {
    Navigator.of(context, rootNavigator: true).pop();
    action();
  }

  showAppSheet(
    context: context,
    builder: (ctx) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.86,
      maxChildSize: 0.95,
      builder: (_, scroll) => SafeArea(
        child: ListView(
          controller: scroll,
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
          children: [
            Row(children: [
              Expanded(
                  child: Text('Table ${table.name.isEmpty ? table.code : table.name} Operations',
                      style: AppText.h2)),
              IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(ctx).pop()),
            ]),
            Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              StatusTag.table(table.status,
                  billPrinted: table.billPrinted,
                  hasSplitSession: table.hasSplitSession,
                  isSplitPrinted: table.isSplitPrinted),
              _infoTag(table.area.isEmpty ? 'Dining' : table.area),
              _infoTag(bill > 0 ? '${L.activeBill} ${inr0(bill)}' : L.noActiveBill),
              if (table.guestsCurrent > 0)
                _infoTag('${table.guestsCurrent} guest${table.guestsCurrent == 1 ? '' : 's'}'),
            ]),
            if (locked)
              Container(
                margin: const EdgeInsets.only(top: 10),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                    color: AppColors.warningSoft, borderRadius: BorderRadius.circular(10)),
                child: Text(
                    tableOnly
                        ? 'The Final Bill is printed — please ask the cashier.'
                        : 'The Final Bill is printed — only Settle Bill is available (other actions need a Super Admin).',
                    style: AppText.caption),
              ),
            if (!locked) ...[
              const SizedBox(height: 14),
              const Text(L.kitchenKotControls, style: AppText.label),
              const SizedBox(height: 8),
              _grid([
                _Op(Icons.add_circle_outline_rounded, AppColors.primary, L.addKot, null, true,
                    () => go(() => context.push('/floor/table/${table.id}'))),
                if (!tableOnly)
                  _Op(Icons.edit_note_rounded, AppColors.info, L.editKot, null, canEditKot && kots.isNotEmpty,
                      () => go(() => showEditKotSheet(context, ref, table, kots))),
                _Op(Icons.print_rounded, AppColors.slate, L.printKot, null, kots.isNotEmpty,
                    () => go(() => showPrintKotSheet(context, ref, table, kots))),
                _Op(Icons.cancel_outlined, AppColors.error, L.cancelKot, null, kots.isNotEmpty,
                    () => go(() => showCancelKotSheet(context, ref, table, kots, onChanged))),
              ]),
              if (!tableOnly) ...[
                const SizedBox(height: 14),
                const Text(L.tableReAllocation, style: AppText.label),
                const SizedBox(height: 8),
                _grid([
                  _Op(Icons.swap_horiz_rounded, AppColors.muted, L.transferKot, L.transferKotHint,
                      kots.isNotEmpty, () => go(() => showTransferKotSheet(context, ref, table, kots, onChanged))),
                  _Op(Icons.move_up_rounded, AppColors.muted, L.transferTable, L.transferTableHint,
                      kots.isNotEmpty, () => go(() => showTransferTableSheet(context, ref, table, orders, onChanged))),
                ]),
              ],
            ],
            if (canBillSettle) ...[
              const SizedBox(height: 14),
              const Text(L.settlementPayment, style: AppText.label),
              const SizedBox(height: 8),
              _grid([
                if (!locked)
                  _Op(Icons.call_split_rounded, AppColors.successDark, L.splitBill, L.splitBillHint,
                      kots.isNotEmpty,
                      () => go(() => showSplitBillSheet(context, ref,
                          table: table, orders: kots, onDone: onChanged))),
                if (!locked)
                  _Op(Icons.merge_rounded, AppColors.successDark, L.mergeBill, L.mergeBillHint, true,
                      () => go(() => showMergeBillSheet(context, ref, table, onChanged))),
                _Op(Icons.receipt_long_rounded, AppColors.successDark,
                    table.isBillPrinted ? L.settleBill : L.makeBill,
                    table.isBillPrinted ? L.settleBillHint : L.makeBillHint,
                    kots.isNotEmpty,
                    () => go(() => showPaymentSheet(context, ref,
                        table: table, orders: kots, onDone: onChanged))),
              ]),
            ],
            const SizedBox(height: 18),
            OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text(L.closeActions)),
          ],
        ),
      ),
    ),
  );
}

class _Op {
  final IconData icon;
  final Color color;
  final String title;
  final String? hint;
  final bool enabled;
  final VoidCallback onTap;
  const _Op(this.icon, this.color, this.title, this.hint, this.enabled, this.onTap);
}

Widget _grid(List<_Op> ops) => LayoutBuilder(builder: (context, c) {
      final w = (c.maxWidth - 10) / 2;
      return Wrap(spacing: 10, runSpacing: 10, children: [
        for (final o in ops)
          SizedBox(
            width: w,
            child: Opacity(
              opacity: o.enabled ? 1 : 0.4,
              child: Material(
                color: Colors.white,
                borderRadius: BorderRadius.circular(14),
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: o.enabled ? o.onTap : null,
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    constraints: const BoxConstraints(minHeight: 64),
                    decoration: BoxDecoration(
                        border: Border.all(color: AppColors.line),
                        borderRadius: BorderRadius.circular(14)),
                    child: Row(children: [
                      Icon(o.icon, color: o.color, size: 22),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(o.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                          if (o.hint != null)
                            Text(o.hint!, style: AppText.caption, maxLines: 2, overflow: TextOverflow.ellipsis),
                        ]),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
          ),
      ]);
    });

// ── shared bits ────────────────────────────────────────────────────────────────────────────────

String _kotTitle(RestaurantOrder o) => o.orderNo.isEmpty ? 'KOT' : o.orderNo;

Widget _kotSummary(RestaurantOrder o) => Row(children: [
      Expanded(
          child: Text(
              '${o.itemCount} item${o.itemCount == 1 ? '' : 's'} · ${inr0(o.effectiveSubtotal)} · ${elapsedSince(o.startedAt ?? o.createdAt)}',
              style: AppText.caption)),
      StatusChip.order(o.status),
    ]);

Widget _sheetHeader(BuildContext ctx, String mode, String title, String subtitle) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: [
          Expanded(child: Text(mode, style: AppText.label)),
          IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(ctx).pop()),
        ]),
        Text(title, style: AppText.h2),
        Text(subtitle, style: AppText.caption),
        const SizedBox(height: 10),
      ],
    );

Future<void> _refresh(WidgetRef ref, VoidCallback onChanged) async {
  await ref.read(floorProvider.notifier).load();
  onChanged();
}

// ── Edit KOT ("EDIT MODE · Edit Dishes") ───────────────────────────────────────────────────────

/// Web EditKotDialog: "Select KOT to Edit — <table>" with All KOTs / Kitchen Pending / Served tabs; each
/// KOT card shows its number, time, status (Kitchen Pending / In Prep / Served) and every item with
/// its price. Tapping a card opens the order screen in Edit KOT mode for that KOT.
void showEditKotSheet(BuildContext context, WidgetRef ref, RestaurantTable table, List<RestaurantOrder> kots) {
  var filter = 'all'; // all | pending | served
  bool isPending(RestaurantOrder o) => const ['cooking', 'ordering', 'pending'].contains(o.status);
  bool isServed(RestaurantOrder o) => const ['served', 'completed'].contains(o.status);

  showAppSheet(
    context: context,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
      final pending = kots.where(isPending).length;
      final served = kots.where(isServed).length;
      final shown = kots.where((o) => filter == 'pending' ? isPending(o) : (filter == 'served' ? isServed(o) : true)).toList();

      Widget pill(String id, String label) {
        final sel = filter == id;
        return GestureDetector(
          onTap: () => setS(() => filter = id),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
            decoration: BoxDecoration(
              color: sel ? AppColors.primary : Colors.transparent,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: sel ? AppColors.primary : AppColors.line),
            ),
            child: Text(label,
                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: sel ? Colors.white : AppColors.slate)),
          ),
        );
      }

      return SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.88),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                      color: AppColors.primaryFaint,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.primarySoft)),
                  child: const Icon(Icons.edit_note_rounded, color: AppColors.primaryDeep),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Flexible(
                          child: Text('Select KOT to Edit — ${table.name}',
                              style: AppText.title, maxLines: 2, overflow: TextOverflow.ellipsis)),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(color: AppColors.primaryFaint, borderRadius: BorderRadius.circular(6)),
                        child: const Text('EDIT MODE',
                            style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: AppColors.primaryDeep)),
                      ),
                    ]),
                    const Text('Tap a KOT to modify dishes, quantities and cooking instructions', style: AppText.caption),
                  ]),
                ),
                IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(ctx).pop()),
              ]),
              const SizedBox(height: 12),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(children: [
                  pill('all', 'All KOTs (${kots.length})'),
                  const SizedBox(width: 8),
                  pill('pending', 'Kitchen Pending${pending > 0 ? ' ($pending)' : ''}'),
                  const SizedBox(width: 8),
                  pill('served', 'Served${served > 0 ? ' ($served)' : ''}'),
                ]),
              ),
              const SizedBox(height: 10),
              Flexible(
                child: shown.isEmpty
                    ? const Padding(
                        padding: EdgeInsets.symmetric(vertical: 36),
                        child: Center(child: Text('No active KOTs found for this table.', style: AppText.bodySm)),
                      )
                    : ListView(shrinkWrap: true, children: [
                        for (final o in shown)
                          () {
                            final servedKot = isServed(o);
                            final inPrep = o.status == 'cooking';
                            final label = servedKot ? 'Served' : (inPrep ? 'In Prep' : 'Kitchen Pending');
                            final color = servedKot ? AppColors.success : (inPrep ? AppColors.successDark : AppColors.warning);
                            final when = DateTime.tryParse(o.startedAt ?? o.createdAt)?.toLocal();
                            return Card(
                              margin: const EdgeInsets.only(bottom: 10),
                              child: InkWell(
                                borderRadius: BorderRadius.circular(16),
                                onTap: () {
                                  Navigator.of(ctx).pop();
                                  context.push('/floor/table/${table.id}?edit=${o.id}');
                                },
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Row(children: [
                                      Expanded(
                                        child: Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                                          Text(_kotTitle(o), style: AppText.title),
                                          if (when != null)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                              decoration: BoxDecoration(
                                                  color: AppColors.lineSoft, borderRadius: BorderRadius.circular(10)),
                                              child: Row(mainAxisSize: MainAxisSize.min, children: [
                                                const Icon(Icons.access_time_rounded, size: 12, color: AppColors.muted),
                                                const SizedBox(width: 3),
                                                Text(DateFormat('h:mm a').format(when),
                                                    style: const TextStyle(
                                                        fontSize: 11, fontWeight: FontWeight.w700, color: AppColors.slate)),
                                              ]),
                                            ),
                                        ]),
                                      ),
                                      const SizedBox(width: 8),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                                        decoration: BoxDecoration(
                                            color: color.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(999)),
                                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                                          Container(width: 6, height: 6, decoration: BoxDecoration(shape: BoxShape.circle, color: color)),
                                          const SizedBox(width: 5),
                                          Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: color)),
                                        ]),
                                      ),
                                    ]),
                                    const SizedBox(height: 6),
                                    Row(children: const [
                                      Icon(Icons.edit_note_rounded, size: 15, color: AppColors.primaryDeep),
                                      SizedBox(width: 4),
                                      Text('Edit Dishes',
                                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.primaryDeep)),
                                    ]),
                                    const Divider(height: 18),
                                    for (final it in o.items)
                                      Padding(
                                        padding: const EdgeInsets.symmetric(vertical: 2),
                                        child: Row(children: [
                                          Expanded(
                                            child: Text('${numQty(it.quantity)}x ${it.name}',
                                                style: AppText.body.copyWith(
                                                    fontWeight: FontWeight.w700,
                                                    decoration: it.cancelled ? TextDecoration.lineThrough : null,
                                                    color: it.cancelled ? AppColors.muted : AppColors.ink)),
                                          ),
                                          Text(inr(it.total),
                                              style: AppText.bodySm.copyWith(
                                                  fontWeight: FontWeight.w800,
                                                  decoration: it.cancelled ? TextDecoration.lineThrough : null)),
                                        ]),
                                      ),
                                  ]),
                                ),
                              ),
                            );
                          }(),
                      ]),
              ),
              const SizedBox(height: 8),
              Row(children: [
                const Expanded(
                    child: Text('Select any KOT above to edit',
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.primaryDeep))),
                FilledButton(
                    style: FilledButton.styleFrom(minimumSize: const Size(96, 48)),
                    onPressed: () => Navigator.of(ctx).pop(),
                    child: const Text(L.done)),
              ]),
            ]),
          ),
        ),
      );
    }),
  );
}

// ── Print KOT ("PRINT MODE") ───────────────────────────────────────────────────────────────────

void showPrintKotSheet(BuildContext context, WidgetRef ref, RestaurantTable table, List<RestaurantOrder> kots) {
  // Web PrintKotDialog: tick KOTs, see their total, print just those.
  final selected = <String>{};
  double kotTotal(RestaurantOrder o) =>
      o.items.where((i) => !i.cancelled).fold<double>(0, (s, i) => s + i.unitPrice * i.quantity);
  Future<void> printThese(List<RestaurantOrder> list) => list.length == 1
      ? printKotForOrder(context, ref, table: table, order: list.first, reprint: true)
      : printKotsForOrders(context, ref, table: table, orders: list);

  showAppSheet(
    scrollable: true,
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) {
        final picked = kots.where((o) => selected.contains(o.id)).toList();
        final pickedTotal = picked.fold<double>(0, (s, o) => s + kotTotal(o));
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _sheetHeader(ctx, 'PRINT MODE', L.printKot,
                  'Select specific KOTs to print or print the entire table orders'),
              if (kots.isEmpty)
                const Text('No active KOTs found for this table.', style: AppText.bodySm)
              else
                for (final o in kots)
                  Card(
                    child: ListTile(
                      leading: Checkbox(
                        value: selected.contains(o.id),
                        onChanged: (v) => setS(() => v == true ? selected.add(o.id) : selected.remove(o.id)),
                      ),
                      onTap: () => setS(
                          () => selected.contains(o.id) ? selected.remove(o.id) : selected.add(o.id)),
                      title: Text(_kotTitle(o), style: AppText.title),
                      subtitle: _kotSummary(o),
                      trailing: IconButton(
                        tooltip: tr('Print this KOT'),
                        icon: const Icon(Icons.print_rounded),
                        onPressed: () => printThese([o]),
                      ),
                    ),
                  ),
              if (kots.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                      '${picked.length} of ${kots.length} Selected'
                      '${picked.isEmpty ? '' : ' · Selected: ${inr(pickedTotal)}'}',
                      style: AppText.caption),
                ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                icon: const Icon(Icons.print_outlined),
                label: Text('Print Selected (${picked.length})'),
                onPressed: picked.isEmpty ? null : () => printThese(picked),
              ),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(
                  child: OutlinedButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.done)),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton.icon(
                    icon: const Icon(Icons.print_rounded),
                    label: const Text('Print All KOTs'),
                    onPressed: kots.isEmpty ? null : () => printThese(kots),
                  ),
                ),
              ]),
            ]),
          ),
        );
      },
    ),
  );
}

// ── Cancel KOT ("CANCEL MODE" + "ITEM VOID") ───────────────────────────────────────────────────

void showCancelKotSheet(BuildContext context, WidgetRef ref, RestaurantTable table,
    List<RestaurantOrder> kots, VoidCallback onChanged) {
  final selected = <String>{};
  final reason = TextEditingController();
  var busy = false;
  showAppSheet(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              _sheetHeader(ctx, 'CANCEL MODE', L.cancelKot,
                  'Select one or more KOTs to void with kitchen cancellation audit'),
              if (kots.isEmpty)
                const Text('No active KOTs found for this table.', style: AppText.bodySm),
              for (final o in kots)
                Card(
                  child: Column(children: [
                    CheckboxListTile(
                      value: selected.contains(o.id),
                      onChanged: (v) => setS(() => v == true ? selected.add(o.id) : selected.remove(o.id)),
                      title: Text(_kotTitle(o), style: AppText.title),
                      subtitle: _kotSummary(o),
                    ),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          showItemVoidSheet(context, ref, table, o, kots, onChanged);
                        },
                        child: const Text('Select & Cancel Items from this KOT'),
                      ),
                    ),
                  ]),
                ),
              const SizedBox(height: 8),
              TextField(
                controller: reason,
                onChanged: (_) => setS(() {}),
                decoration: InputDecoration(
                    labelText: tr('Reason for Cancellation *'),
                    hintText: tr('e.g. Customer changed mind, wrong table entry…')),
              ),
              const SizedBox(height: 14),
              Row(children: [
                Expanded(
                    child: OutlinedButton(
                        onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.back))),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: AppColors.error),
                    onPressed: busy || selected.isEmpty || reason.text.trim().isEmpty
                        ? null
                        : () async {
                            setS(() => busy = true);
                            try {
                              final actions = TableActions(ref.read(restaurantRepoProvider));
                              var remaining = [...kots];
                              final cancelledKots = kots.where((k) => selected.contains(k.id)).toList();
                              for (final o in cancelledKots) {
                                await actions.cancelKot(
                                    order: o,
                                    remark: reason.text.trim(),
                                    tableId: table.id,
                                    tableOrders: remaining);
                                remaining = remaining.where((x) => x.id != o.id).toList();
                                ref.read(floorProvider.notifier).removeOrder(o.id);
                              }
                              await _refresh(ref, onChanged);
                              if (ctx.mounted) Navigator.of(ctx).pop();
                              if (context.mounted) showAppSnack(context, 'KOT cancelled');
                              // Web: one cancel notice per still-active item of each voided KOT.
                              _printCancelSlips(context, ref, table, [
                                for (final o in cancelledKots)
                                  for (final it in o.items.where((i) => !i.cancelled)) (o, it)
                              ], reason.text.trim());
                            } catch (e) {
                              if (ctx.mounted) {
                                setS(() => busy = false);
                                showAppSnack(ctx, errorMessage(e), error: true);
                              }
                            }
                          },
                    child: Text(busy ? 'Cancelling…' : 'Confirm Cancel KOT'),
                  ),
                ),
              ]),
            ]),
          ),
        ),
      ),
    ),
  );
}

/// Web cancel-KOT paths print a kitchen "ITEM CANCELLED" notice per item when
/// printConfig.cancelKotPrintEnabled (default true) is on (RestaurantTablesPOSModule.jsx).
void _printCancelSlips(BuildContext context, WidgetRef ref, RestaurantTable table,
    List<(RestaurantOrder, OrderItem)> lines, String reason) {
  final user = ref.read(currentUserProvider);
  final pc = user?.printConfig ?? const <String, dynamic>{};
  if (lines.isEmpty || !cancelSlipEnabled(pc)) return;
  printSlips(context, ref.read(printServiceProvider), [
    for (final (o, it) in lines)
      cancelledItemSlip(
          itemName: it.name,
          quantity: it.quantity,
          tableName: table.name,
          orderNo: o.orderNo,
          reason: reason,
          cancelledBy: user?.name ?? '',
          stationId: stationIdOfItem(ref, it)),
  ], restaurantName: (pc['name'] ?? '').toString());
}

void showItemVoidSheet(BuildContext context, WidgetRef ref, RestaurantTable table,
    RestaurantOrder order, List<RestaurantOrder> kots, VoidCallback onChanged) {
  final selected = <String>{};
  final reason = TextEditingController();
  var busy = false;
  final items = order.items.where((i) => !i.cancelled).toList();
  showAppSheet(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              _sheetHeader(ctx, 'ITEM VOID', _kotTitle(order),
                  'Select items from this KOT to cancel and void from kitchen orders'),
              Row(children: [
                Expanded(child: Text('${items.length} Total Item(s) in this KOT', style: AppText.caption)),
                TextButton(
                  onPressed: busy
                      ? null
                      : () => setS(() {
                            if (selected.length == items.length) {
                              selected.clear();
                            } else {
                              selected.addAll(items.map((i) => i.id));
                            }
                          }),
                  child: Text(items.isNotEmpty && selected.length == items.length
                      ? 'Deselect All'
                      : 'Select All Items'),
                ),
              ]),
              for (final it in items)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: selected.contains(it.id),
                  onChanged: (v) => setS(() => v == true ? selected.add(it.id) : selected.remove(it.id)),
                  title: Text('${numQty(it.quantity)} × ${it.name}'),
                  secondary: Text(inr(it.total)),
                ),
              const SizedBox(height: 8),
              TextField(
                controller: reason,
                onChanged: (_) => setS(() {}),
                decoration: InputDecoration(
                    labelText: tr('Reason for Cancellation *'),
                    hintText: tr('e.g. Guest canceled item, duplicate entry…')),
              ),
              const SizedBox(height: 14),
              Row(children: [
                Expanded(
                    child: OutlinedButton(
                        onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.back))),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: AppColors.error),
                    onPressed: busy || selected.isEmpty || reason.text.trim().isEmpty
                        ? null
                        : () async {
                            setS(() => busy = true);
                            try {
                              await TableActions(ref.read(restaurantRepoProvider)).cancelItems(
                                  order: order, itemIds: selected.toList(), reason: reason.text.trim());
                              await _refresh(ref, onChanged);
                              if (ctx.mounted) Navigator.of(ctx).pop();
                              if (context.mounted) showAppSnack(context, 'Items cancelled');
                              _printCancelSlips(context, ref, table, [
                                for (final it in items.where((i) => selected.contains(i.id))) (order, it)
                              ], reason.text.trim());
                            } catch (e) {
                              if (ctx.mounted) {
                                setS(() => busy = false);
                                showAppSnack(ctx, errorMessage(e), error: true);
                              }
                            }
                          },
                    child: Text(busy ? 'Cancelling…' : 'Confirm Cancel Selected Items'),
                  ),
                ),
              ]),
            ]),
          ),
        ),
      ),
    ),
  );
}

// ── Transfer KOT / Transfer Table ──────────────────────────────────────────────────────────────

/// Web `mergeableTables` / `transferableTables`: a table whose bill number is already drawn (Final
/// Bill printed, or a saved Split Bill session) can never receive another table's orders — they
/// would land on an already-numbered bill. Web `sameKindTransferTargets`: unless the tenant allows
/// bar items on dining tables (`dineInBarMenuEnabled`), a Bar table only moves to a Bar table and
/// a Dining table only to a Dining table (each kind bills a different tax).
List<RestaurantTable> moveTargets(RestaurantTable from, Iterable<RestaurantTable> tables,
    {required Map<String, dynamic> printConfig}) {
  final anyKind = printConfig['dineInBarMenuEnabled'] == true;
  return [
    for (final t in tables)
      if (t.id != from.id && !t.billPrinted && !t.hasSplitSession && (anyKind || t.isBar == from.isBar)) t
  ];
}

/// Destination picker. Web parity (TransferTableDialog / TransferKotDialog): Available and Reserved
/// tables, plus an "Occupied Tables" group — both dialogs list occupied tables, and a whole-table
/// transfer onto one just moves the orders there (the target keeps its status / start time). A
/// table being cleaned is never offered; split / bill-printed / other-kind tables: see [moveTargets].
Future<RestaurantTable?> _pickTable(BuildContext context, WidgetRef ref, RestaurantTable from,
    {required String mode,
    required String subtitle,
    required bool includeOccupied,
    ValueNotifier<bool>? printSlip}) {
  final all = moveTargets(from, ref.read(floorProvider).tables,
      printConfig: ref.read(currentUserProvider)?.printConfig ?? const {});
  final others = [
    for (final t in all)
      if (t.free || t.status.toLowerCase() == 'reserved') t
  ];
  final occupied = includeOccupied ? [for (final t in all) if (t.occupied) t] : <RestaurantTable>[];
  Widget tile(BuildContext ctx, RestaurantTable t) => Card(
        child: ListTile(
          title: Text(t.name, style: AppText.title),
          subtitle: Text('${t.area} · ${t.seats}s', style: AppText.caption),
          trailing: StatusChip.table(t.status),
          onTap: () => Navigator.of(ctx).pop(t),
        ),
      );
  return showAppSheet<RestaurantTable>(
    context: context,
    builder: (ctx) => SafeArea(
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        builder: (_, scroll) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _sheetHeader(ctx, mode, 'AVAILABLE TABLES', subtitle),
            // Web TransferItemDialog: "Print transfer slip", ticked by default.
            if (printSlip != null)
              ValueListenableBuilder<bool>(
                valueListenable: printSlip,
                builder: (_, on, _) => CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: on,
                  onChanged: (v) => printSlip.value = v ?? false,
                  title: const Text('Print transfer slip'),
                ),
              ),
            Expanded(
              child: others.isEmpty && occupied.isEmpty
                  ? const Text('No other tables available to transfer to.', style: AppText.bodySm)
                  : ListView(controller: scroll, children: [
                      for (final t in others) tile(ctx, t),
                      if (occupied.isNotEmpty) ...[
                        const Padding(
                          padding: EdgeInsets.fromLTRB(2, 12, 0, 6),
                          child: Text('OCCUPIED TABLES — add to the running order', style: AppText.label),
                        ),
                        for (final t in occupied) tile(ctx, t),
                      ],
                    ]),
            ),
          ]),
        ),
      ),
    ),
  );
}

void showTransferKotSheet(BuildContext context, WidgetRef ref, RestaurantTable table,
    List<RestaurantOrder> kots, VoidCallback onChanged) {
  showAppSheet(
    context: context,
    builder: (ctx) => SafeArea(
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.75,
        builder: (_, scroll) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _sheetHeader(ctx, 'TRANSFER KOT', L.transferKot,
                'Choose which KOT from ${table.name} to transfer — or move a single item'),
            Expanded(
              child: ListView(controller: scroll, children: [
                if (kots.isEmpty) const Text('No active KOTs found on this table.', style: AppText.bodySm),
                for (final o in kots)
                  Card(
                    child: ExpansionTile(
                      title: Text(_kotTitle(o), style: AppText.title),
                      subtitle: _kotSummary(o),
                      childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                      children: [
                        for (final it in o.items.where((i) => !i.cancelled))
                          Row(children: [
                            Expanded(child: Text('${numQty(it.quantity)} × ${it.name}')),
                            IconButton(
                              tooltip: tr(L.transferThisItem),
                              icon: const Icon(Icons.drive_file_move_outline),
                              onPressed: () async {
                                Navigator.of(ctx).pop();
                                final printSlip = ValueNotifier<bool>(true);
                                final target = await _pickTable(context, ref, table,
                                    mode: 'TRANSFER ITEM',
                                    subtitle: 'Move ${it.name} to another table',
                                    includeOccupied: true,
                                    printSlip: printSlip);
                                if (target == null) return;
                                try {
                                  final newOrderNo =
                                      await TableActions(ref.read(restaurantRepoProvider)).transferItem(
                                      order: o,
                                      item: it,
                                      source: table,
                                      target: target,
                                      sourceTableOrders: kots);
                                  await _refresh(ref, onChanged);
                                  if (context.mounted) {
                                    showAppSnack(context, '${it.name} moved to ${target.name}');
                                  }
                                  if (printSlip.value) {
                                    final user = ref.read(currentUserProvider);
                                    await printSlips(context, ref.read(printServiceProvider), [
                                      transferredItemSlip(
                                          itemName: it.name,
                                          quantity: it.quantity,
                                          fromTable: table.name,
                                          toTable: target.name,
                                          orderNo: newOrderNo,
                                          transferredBy: user?.name ?? '',
                                          stationId: stationIdOfItem(ref, it)),
                                    ], restaurantName: (user?.printConfig['name'] ?? '').toString());
                                  }
                                } catch (e) {
                                  if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
                                }
                              },
                            ),
                          ]),
                        const SizedBox(height: 6),
                        FilledButton.icon(
                          icon: const Icon(Icons.arrow_forward_rounded),
                          label: const Text('Next: Select Table'),
                          onPressed: () async {
                            Navigator.of(ctx).pop();
                            final target = await _pickTable(context, ref, table,
                                mode: 'TRANSFER KOT', subtitle: 'Select where to send ${_kotTitle(o)}', includeOccupied: true);
                            if (target == null) return;
                            try {
                              await TableActions(ref.read(restaurantRepoProvider)).transfer(
                                  source: table, target: target, sourceOrders: kots, orderId: o.id);
                              await _refresh(ref, onChanged);
                              if (context.mounted) showAppSnack(context, 'KOT moved to ${target.name}');
                            } catch (e) {
                              if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
                            }
                          },
                        ),
                      ],
                    ),
                  ),
              ]),
            ),
          ]),
        ),
      ),
    ),
  );
}

Future<void> showTransferTableSheet(BuildContext context, WidgetRef ref, RestaurantTable table,
    List<RestaurantOrder> orders, VoidCallback onChanged) async {
  final target = await _pickTable(context, ref, table,
      mode: 'TABLE TRANSFER',
      subtitle: 'Transfer all orders and running bill from ${table.name} to another destination table',
      includeOccupied: true);
  if (target == null) return;
  try {
    await TableActions(ref.read(restaurantRepoProvider))
        .transfer(source: table, target: target, sourceOrders: orders);
    await _refresh(ref, onChanged);
    if (context.mounted) showAppSnack(context, 'Table moved to ${target.name}');
  } catch (e) {
    if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
  }
}

// ── Merge Bill ("MERGE BILL / TABLES") ─────────────────────────────────────────────────────────

void showMergeBillSheet(BuildContext context, WidgetRef ref, RestaurantTable table, VoidCallback onChanged) {
  final floor = ref.read(floorProvider);
  // Web mergeableTables: never a table whose bill number is already drawn (printed / split session).
  final others = floor.tables
      .where((t) =>
          t.id != table.id &&
          !t.billPrinted &&
          !t.hasSplitSession &&
          (t.occupied || floor.ordersFor(t.id).isNotEmpty))
      .toList();
  final picked = <String>{};
  showAppSheet(
    scrollable: true,
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            _sheetHeader(ctx, 'MERGE BILL / TABLES', L.mergeBill,
                'Combine other tables\' orders into ${table.name}'),
            const Text('OTHER TABLES', style: AppText.label),
            if (others.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text('No other occupied tables available to merge right now.', style: AppText.bodySm),
              ),
            for (final t in others)
              CheckboxListTile(
                value: picked.contains(t.id),
                onChanged: (v) => setS(() => v == true ? picked.add(t.id) : picked.remove(t.id)),
                title: Text(t.name),
                subtitle: Text('${t.area} · ${inr0(t.runningBill)}'),
                secondary: StatusChip.table(t.status),
              ),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(
                  child: OutlinedButton(
                      onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel))),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  onPressed: picked.isEmpty
                      ? null
                      : () async {
                          try {
                            final byTable = {
                              for (final id in picked) id: floor.ordersFor(id).where(_isActive).toList()
                            };
                            await TableActions(ref.read(restaurantRepoProvider)).merge(
                                src: table,
                                targets: [for (final t in others) if (picked.contains(t.id)) t],
                                ordersByTable: byTable);
                            await _refresh(ref, onChanged);
                            if (ctx.mounted) Navigator.of(ctx).pop();
                            if (context.mounted) showAppSnack(context, 'Tables merged into ${table.name}');
                          } catch (e) {
                            if (ctx.mounted) showAppSnack(ctx, errorMessage(e), error: true);
                          }
                        },
                  child: Text('Merge ${picked.length}'),
                ),
              ),
            ]),
          ]),
        ),
      ),
    ),
  );
}

// ── Reservation (web ReservationDrawer: "New Reservation" + "Upcoming Reservations") ───────────

void showReserveTable(BuildContext context, WidgetRef ref, RestaurantTable table,
    {required VoidCallback onChanged}) {
  final name = TextEditingController();
  final phone = TextEditingController();
  final guests = TextEditingController(text: '2');
  final advance = TextEditingController();
  final notes = TextEditingController();
  var date = DateTime.now();
  TimeOfDay? time;
  var busy = false;
  var current = table;

  showAppSheet(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) {
        final conflict = time == null
            ? null
            : reservationConflict(current.reservations, time!, DateFormat('yyyy-MM-dd').format(date));
        return SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Expanded(child: Text('${L.reserveTable} — ${table.name}', style: AppText.h2)),
                IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => Navigator.of(ctx).pop()),
              ]),
              if (current.reservations.isNotEmpty) ...[
                const Text('Upcoming Reservations', style: AppText.label),
                for (final r in current.reservations)
                  Card(
                    child: ListTile(
                      title: Text(r.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text(
                          '${r.date.isEmpty ? '' : '${r.date} · '}${r.time}${r.phone.isNotEmpty ? ' · ${r.phone}' : ''}${r.guests > 0 ? ' · ${r.guests} pax' : ''}',
                          style: AppText.caption),
                      trailing: PopupMenuButton<String>(
                        onSelected: (v) async {
                          // Web "Open Order" (seatReservedTable): starts the order with the reservation's
                          // guest count and leaves the reservation in place — staff press Done afterwards.
                          if (v == 'open') {
                            ref.read(cartProvider.notifier).start(
                                tableId: table.id,
                                tableName: table.name,
                                orderType: table.isBar ? 'bar' : 'dine-in',
                                guests: r.guests > 0 ? r.guests : 2);
                            Navigator.of(ctx).pop();
                            context.push('/floor/table/${table.id}');
                            return;
                          }
                          try {
                            final repo = ref.read(restaurantRepoProvider);
                            final t = await repo.removeReservation(table.id, r.id,
                                action: v == 'remove' ? 'cancel' : 'complete');
                            ref.read(floorProvider.notifier).patchTable(t);
                            onChanged();
                            setS(() => current = t);
                          } catch (e) {
                            if (ctx.mounted) showAppSnack(ctx, errorMessage(e), error: true);
                          }
                        },
                        itemBuilder: (_) => const [
                          PopupMenuItem(value: 'open', child: Text('Open Order')),
                          PopupMenuItem(value: 'complete', child: Text(L.done)),
                          PopupMenuItem(value: 'remove', child: Text('Cancel Reservation')),
                        ],
                      ),
                    ),
                  ),
                const Divider(height: 24),
              ],
              const Text('New Reservation', style: AppText.label),
              const SizedBox(height: 8),
              TextField(
                  controller: name,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(labelText: tr('Customer Name *'), hintText: tr('e.g. Rahul Sharma'))),
              const SizedBox(height: 10),
              TextField(
                  controller: phone,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(labelText: tr('Phone Number *'), hintText: '+91 98765 43210')),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                  child: TextField(
                      controller: guests,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(labelText: tr('Number of Guests'))),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(minimumSize: const Size(64, 56)),
                    icon: const Icon(Icons.event_rounded),
                    label: Text(DateFormat('dd MMM').format(date)),
                    onPressed: () async {
                      final d = await showDatePicker(
                          context: ctx,
                          initialDate: date,
                          firstDate: DateTime.now().subtract(const Duration(days: 1)),
                          lastDate: DateTime.now().add(const Duration(days: 365)));
                      if (d != null) setS(() => date = d);
                    },
                  ),
                ),
              ]),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                icon: const Icon(Icons.schedule_rounded),
                label: Text(time == null ? 'Reservation Time *' : time!.format(ctx)),
                onPressed: () async {
                  final t = await showTimePicker(context: ctx, initialTime: time ?? TimeOfDay.now());
                  if (t != null) setS(() => time = t);
                },
              ),
              if (conflict != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(conflict.message,
                      style: TextStyle(
                          fontWeight: FontWeight.w600,
                          color: conflict.error ? AppColors.error : AppColors.warning)),
                ),
              const SizedBox(height: 6),
              const Text('Advance Payment', style: AppText.label),
              const SizedBox(height: 6),
              TextField(
                  controller: advance,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => setS(() {}),
                  decoration: InputDecoration(labelText: tr('Advance Amount *'), hintText: tr('e.g. 500 (enter 0 for none)'))),
              const SizedBox(height: 10),
              TextField(
                  controller: notes,
                  maxLines: 2,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                      labelText: tr('Notes / special request'),
                      hintText: tr('e.g. Window seat, wheelchair, anniversary…'))),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: busy || (conflict?.error ?? false)
                    ? null
                    : () async {
                        if (name.text.trim().isEmpty || phone.text.trim().isEmpty || time == null) {
                          showAppSnack(ctx, 'Customer Name, Phone Number and Reservation Time are required',
                              error: true);
                          return;
                        }
                        if (advance.text.trim().isEmpty || double.tryParse(advance.text.trim()) == null) {
                          showAppSnack(ctx, 'Advance Amount is required (enter 0 for none)', error: true);
                          return;
                        }
                        setS(() => busy = true);
                        try {
                          final t = await ref.read(restaurantRepoProvider).reserveTable(table.id, {
                            'name': name.text.trim(),
                            'phone': phone.text.trim(),
                            'date': DateFormat('yyyy-MM-dd').format(date),
                            'time': _webTime(time!),
                            'guests': int.tryParse(guests.text) ?? 1,
                            'advance': double.tryParse(advance.text.trim()) ?? 0,
                            if (notes.text.trim().isNotEmpty)
                              'notes': notes.text.trim(),
                          });
                          ref.read(floorProvider.notifier).patchTable(t);
                          onChanged();
                          if (ctx.mounted) Navigator.of(ctx).pop();
                          if (context.mounted) showAppSnack(context, 'Reservation confirmed for ${name.text.trim()}');
                        } catch (e) {
                          if (ctx.mounted) {
                            setS(() => busy = false);
                            showAppSnack(ctx, errorMessage(e), error: true);
                          }
                        }
                      },
                child: Text(busy ? 'Saving…' : 'Confirm Reservation'),
              ),
            ]),
          ),
        ),
      );
      },
    ),
  );
}

/// Web reservation time format: "07:30 PM" (hh:mm AM/PM) — also what the web's conflict check parses.
String _webTime(TimeOfDay t) {
  final h12 = t.hourOfPeriod == 0 ? 12 : t.hourOfPeriod;
  return '${h12.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')} ${t.period == DayPeriod.am ? 'AM' : 'PM'}';
}

/// Minutes since midnight from "07:30 PM" (web) or "19:30" (older mobile entries); null if unparseable.
int? _timeToMinutes(String v) {
  final m = RegExp(r'(\d{1,2}):(\d{2})\s*(AM|PM)?', caseSensitive: false).firstMatch(v);
  if (m == null) return null;
  var h = int.parse(m.group(1)!);
  final min = int.parse(m.group(2)!);
  final p = m.group(3)?.toUpperCase();
  if (p == 'PM' && h != 12) h += 12;
  if (p == 'AM' && h == 12) h = 0;
  return h * 60 + min;
}

/// Web ReservationDrawer `timeConflict`: against reservations on the SAME date, < 2h blocks and
/// < 3h warns. An older entry without a date is still compared.
({bool error, String message})? reservationConflict(List<TableReservation> existing, TimeOfDay t, String date) {
  final mine = t.hour * 60 + t.minute;
  int? gap;
  for (final r in existing) {
    if (r.date.isNotEmpty && r.date != date) continue;
    final m = _timeToMinutes(r.time);
    if (m == null) continue;
    final d = (mine - m).abs();
    if (gap == null || d < gap) gap = d;
  }
  if (gap == null) return null;
  final h = (gap / 60).toStringAsFixed(1);
  if (gap < 120) {
    return (error: true, message: 'Too close — only ${h}h gap. Minimum 2h required between reservations on the same date.');
  }
  if (gap < 180) return (error: false, message: '${h}h gap — consider a larger buffer between reservations.');
  return null;
}

// ── Live Summary (web: occupied-card popover) ─────────────────────────────────────────────────

void showTableLiveSummary(BuildContext context, RestaurantTable table, List<RestaurantOrder> orders) {
  final bill = table.runningBill > 0
      ? table.runningBill
      : orders.fold<double>(0, (s, o) => s + o.effectiveSubtotal);
  final items = orders.fold<int>(0, (s, o) => s + o.itemCount);
  final steward = orders.map((o) => o.waiterName).firstWhere((n) => n.isNotEmpty, orElse: () => '—');
  Widget row(String l, String v) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(children: [
          Text(l, style: AppText.bodySm),
          const Spacer(),
          Text(v, style: const TextStyle(fontWeight: FontWeight.w700)),
        ]),
      );
  showAppSheet(
    scrollable: true,
    context: context,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${L.liveSummary} — ${table.name}', style: AppText.h3),
          const SizedBox(height: 8),
          row('${L.estimatedBill}:', inr(bill)),
          row('${L.activeKots}:', '${orders.length}'),
          row('${L.activeItems}:', '$items'),
          row('${L.seatedGuests}:', table.guestsCurrent > 0 ? '${table.guestsCurrent}' : '—'),
          row('${L.diningDuration}:', table.startedAt == null ? '--' : elapsedSince(table.startedAt)),
          row('${L.assignedSteward}:', steward),
        ]),
      ),
    ),
  );
}

/// Neutral small tag for the sheet header (area / bill / guests) — same size and corner as
/// [StatusTag], so the whole row lines up.
Widget _infoTag(String text) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5.5),
      decoration: BoxDecoration(color: AppColors.canvasDeep, borderRadius: BorderRadius.circular(6)),
      child: Text(text,
          maxLines: 1,
          style: const TextStyle(fontSize: 11, height: 1.0, fontWeight: FontWeight.w700, color: AppColors.slate)),
    );
