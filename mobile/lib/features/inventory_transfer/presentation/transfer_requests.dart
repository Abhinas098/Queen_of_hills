import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/memo.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/headed_list.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../transfer_logic.dart';
import 'transfer_forms.dart';
import 'transfer_list.dart';

/// Stock requests. With a [target] (bar / kitchen / puff): what that inventory asked for, with the
/// button to ask for more (web TransferRequestsPanel). Without one: Main Inventory's Allocation tab,
/// where a request is confirmed, rejected or cancelled (web AllocationTab).
class TransferRequests extends ConsumerStatefulWidget {
  final String? target;

  /// Main Inventory stock moved.
  final VoidCallback? onStockMoved;
  const TransferRequests({super.key, this.target, this.onStockMoved});

  @override
  ConsumerState<TransferRequests> createState() => _TransferRequestsState();
}

class _TransferRequestsState extends ConsumerState<TransferRequests> with TransferListLoad {
  final _q = TextEditingController();
  late String _filter = _isMain ? 'pending' : 'all';
  final _open = <String>{};
  String _busyId = '';
  final _shownMemo = Memo<List<Map<String, dynamic>>>();
  final _countsMemo = Memo<Map<String, int>>();

  bool get _isMain => widget.target == null;

  static const _filterNames = {
    'all': 'All',
    'pending': 'Pending',
    'confirmed': 'Confirmed',
    'closed': 'Rejected / Cancelled',
  };

  @override
  Future<List<Map<String, dynamic>>> fetch() => api.get(transferBase,
      query: _isMain ? null : {'inventory': widget.target}, decode: transferMaps);

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  Future<void> _new() async {
    final message = await showAppSheet<String>(context: context, builder: (_) => RequestStockForm(target: widget.target!));
    if (message == null || !mounted) return;
    showAppSnack(context, message);
    await load();
  }

  Future<void> _confirm(Map<String, dynamic> r) async {
    final message = await showAppSheet<String>(context: context, builder: (_) => ConfirmTransferForm(request: r));
    if (message == null || !mounted) return;
    showAppSnack(context, message);
    widget.onStockMoved?.call();
    await load();
  }

  Future<void> _close(Map<String, dynamic> r, {required bool reject}) async {
    final voucher = '${r['voucherNo'] ?? ''}';
    final movesBack = !reject && r['status'] == 'confirmed';
    final ok = await confirmDialog(context,
        title: reject ? 'Reject request?' : 'Cancel request?',
        message: reject
            ? 'Reject request $voucher? No stock moves.'
            : _isMain
                ? 'Cancel request $voucher? The stock goes back to the Store location it left.'
                : 'Cancel request $voucher? Main Inventory will no longer see it.',
        confirmLabel: reject ? 'Reject Request' : 'Cancel Request',
        danger: true);
    if (!ok || !mounted || _busyId.isNotEmpty) return;
    setState(() => _busyId = '${r['_id']}');
    try {
      await api.patchVoid('$transferBase/${r['_id']}/${reject ? 'reject' : 'cancel'}');
      if (movesBack) widget.onStockMoved?.call();
      if (mounted) {
        showAppSnack(
            context,
            reject
                ? 'Request rejected'
                : _isMain
                    ? 'Request cancelled. Stock is back in Main.'
                    : 'Request cancelled');
      }
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) {
        setState(() => _busyId = '');
        await load();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = _isMain
        ? const ['pending', 'confirmed', 'closed', 'all']
        : const ['all', 'pending', 'confirmed', 'closed'];
    final counts = _countsMemo([rows], () => {for (final f in order) f: rows.where((r) => transferFilterMatches(f, r)).length});
    final search = _isMain ? '' : _q.text;
    final shown = _shownMemo([rows, _filter, search],
        () => [for (final r in rows) if (transferFilterMatches(_filter, r) && requestMatchesSearch(r, search)) r]);
    return Scaffold(
      floatingActionButton: _isMain
          ? null
          : FloatingActionButton.extended(
              heroTag: 'transfer-request',
              onPressed: _new,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Request Stock')),
      body: Column(children: [
        const SizedBox(height: 6),
        FilterPills<String>(
          items: [for (final f in order) FilterPillItem(value: f, label: _filterNames[f]!, count: counts[f])],
          selected: _filter,
          onSelect: (v) => setState(() => _filter = v),
        ),
        if (!_isMain)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
            child: MobileSearchBar(controller: _q, hint: 'Search voucher, person or item', onChanged: (_) => setState(() {})),
          ),
        Expanded(
          child: loadBody(
            () => HeadedList(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 90),
              head: [
                if (shown.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(32),
                    child: Text(_isMain ? 'Nothing in this view.' : 'Nothing matches this search or filter.',
                        textAlign: TextAlign.center, style: AppText.bodySm),
                  ),
              ],
              itemCount: shown.length,
              itemBuilder: (_, i) => _card(shown[i]),
            ),
            empty: 'No requests yet.',
          ),
        ),
      ]),
    );
  }

  Widget _card(Map<String, dynamic> r) {
    final id = '${r['_id']}';
    final status = '${r['status'] ?? ''}';
    final open = _open.contains(id);
    final busy = _busyId.isNotEmpty;
    final items = requestItems(r);
    final audit = requestAuditText(r);
    final colour = switch (status) {
      'pending' => AppColors.warning,
      'confirmed' => AppColors.success,
      'cancelled' => AppColors.error,
      _ => AppColors.slate,
    };
    return Opacity(
      key: ValueKey(id),
      opacity: isClosedRequest(r) ? 0.6 : 1,
      child: Card(
        margin: const EdgeInsets.only(bottom: 10),
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: () => setState(() => open ? _open.remove(id) : _open.add(id)),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text('${r['voucherNo'] ?? ''}', style: AppText.title)),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: colour.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(99)),
                  child: Text(transferStatusLabel(status),
                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: colour)),
                ),
              ]),
              const SizedBox(height: 2),
              Text(
                  [
                    transferDate(r['date']),
                    if (_isMain) 'From ${transferTargetLabel[r['toInventory']] ?? r['toInventory']}',
                    '${items.length} ${items.length == 1 ? 'item' : 'items'}',
                  ].join(' · '),
                  style: AppText.caption),
              Text('Asked by ${(r['requestedBy'] ?? '').toString().isEmpty ? '—' : r['requestedBy']}', style: AppText.bodySm),
              if (audit.isNotEmpty) Text(audit, style: AppText.caption),
              if (open) ...[
                const Divider(height: 16),
                for (final line in items) Text(requestLineText(r, line), style: AppText.bodySm),
                if ((r['note'] ?? '').toString().isNotEmpty) Text('Note: ${r['note']}', style: AppText.caption),
              ],
              const SizedBox(height: 4),
              Wrap(alignment: WrapAlignment.end, spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                TextButton.icon(
                    onPressed: () => setState(() => open ? _open.remove(id) : _open.add(id)),
                    icon: Icon(open ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 18),
                    label: Text(open ? 'Hide items' : 'View items')),
                if (_busyId == id)
                  const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4)),
                if (_isMain && status == 'pending') ...[
                  TextButton(
                      style: TextButton.styleFrom(foregroundColor: AppColors.error),
                      onPressed: busy ? null : () => _close(r, reject: true),
                      child: const Text('Reject')),
                  FilledButton(onPressed: busy ? null : () => _confirm(r), child: const Text('Confirm')),
                ],
                if ((_isMain && status == 'confirmed') || (!_isMain && status == 'pending'))
                  TextButton(
                      style: TextButton.styleFrom(foregroundColor: AppColors.error),
                      onPressed: busy ? null : () => _close(r, reject: false),
                      child: const Text('Cancel request')),
              ]),
            ]),
          ),
        ),
      ),
    );
  }
}
