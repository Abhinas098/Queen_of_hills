import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../../shared/widgets/headed_list.dart';
import '../../../shared/widgets/keep_alive_page.dart';
import '../../../core/auth/permissions.dart';
import '../../auth/auth_state.dart';
import '../../inventory_transfer/presentation/transfer_requests.dart';

/// Bar Inventory (web views/restaurant/BarInventory.jsx + barInventory/*, Tenant.barInventoryEnabled
/// → module `bar-inventory`, permission `bar-inventory`). Bottle and peg (ML) stock per bar item:
///   Stock · Bar Items · Receipt Notes · Wastage (breakage / wastage / complimentary / return) ·
///   Physical Count · Report (+ Item History).
/// Sales are taken from KOTs by the server through the menu links set on the Menu Item form.
class BarInventoryScreen extends ConsumerStatefulWidget {
  const BarInventoryScreen({super.key});

  @override
  ConsumerState<BarInventoryScreen> createState() => _BarInventoryScreenState();
}

const _base = '/api/v1/bar-inventory';

/// Web barQty.js: "3 btl + 120 ml" from a total ML and the bottle size.
String barQty(num totalMl, num bottleMl) {
  if (bottleMl <= 0) return '${numQty(totalMl)} ml';
  final neg = totalMl < 0;
  final t = totalMl.abs();
  final b = (t / bottleMl).floor();
  final ml = (t - b * bottleMl).round();
  final s = [if (b > 0) '$b btl', if (ml > 0 || b == 0) '$ml ml'].join(' + ');
  return neg ? '−$s' : s;
}

const _entryTypes = [
  ('breakage', 'Breakage'),
  ('wastage', 'Wastage'),
  ('complimentary', 'Complimentary'),
  ('return', 'Supplier Return'),
];

class _BarInventoryScreenState extends ConsumerState<BarInventoryScreen> with SingleTickerProviderStateMixin {
  /// Inventory Transfer on: Bar stock comes from Main Inventory through Stock Requests.
  late final bool _transferOn = ref.read(currentUserProvider)?.modules.contains(Modules.inventoryTransfer) ?? false;
  late final TabController _tabs = TabController(length: _transferOn ? 7 : 6, vsync: this);
  int _reload = 0;

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  void _changed() => setState(() => _reload++);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: const Text('Bar Inventory'),
          bottom: TabBar(controller: _tabs, isScrollable: true, tabAlignment: TabAlignment.start, tabs: [
            const Tab(icon: Icon(Icons.liquor_rounded, size: 18), text: 'Stock'),
            if (_transferOn) const Tab(icon: Icon(Icons.move_to_inbox_rounded, size: 18), text: 'Stock Requests'),
            const Tab(icon: Icon(Icons.wine_bar_rounded, size: 18), text: 'Bar Items'),
            const Tab(icon: Icon(Icons.receipt_long_rounded, size: 18), text: 'Receipt Notes'),
            const Tab(icon: Icon(Icons.delete_sweep_rounded, size: 18), text: 'Wastage'),
            const Tab(icon: Icon(Icons.fact_check_rounded, size: 18), text: 'Physical Count'),
            const Tab(icon: Icon(Icons.assessment_rounded, size: 18), text: 'Report'),
          ]),
        ),
        body: TabBarView(controller: _tabs, children: [
          // Kept alive: going back to a tab does not fetch it again. A change (new key) does.
          KeepAlivePage(key: ValueKey('s$_reload'), child: const _StockTab()),
          if (_transferOn) const KeepAlivePage(child: TransferRequests(target: 'bar')),
          KeepAlivePage(key: ValueKey('i$_reload'), child: _ItemsTab(onChanged: _changed)),
          KeepAlivePage(key: ValueKey('r$_reload'), child: _ReceiptsTab(onChanged: _changed, closed: _transferOn)),
          KeepAlivePage(key: ValueKey('e$_reload'), child: _EntriesTab(onChanged: _changed)),
          KeepAlivePage(key: ValueKey('c$_reload'), child: _CountsTab(onChanged: _changed)),
          const KeepAlivePage(child: _ReportTab()),
        ]),
      );
}

List<Map<String, dynamic>> _maps(dynamic j) =>
    j is List ? [for (final e in j) if (e is Map) Map<String, dynamic>.from(e)] : const [];

/// One list tab: loads, refreshes, shows a skeleton / error / empty state.
mixin _ListLoad<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  List<Map<String, dynamic>> rows = [];
  bool loading = true;
  String? error;
  String get path;

  ApiClient get api => ref.read(restaurantRepoProvider).api;

  int _request = 0;

  Future<void> load() async {
    if (!mounted) return;
    final request = ++_request;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final r = await api.get('$_base/$path', decode: _maps);
      if (mounted && request == _request) setState(() => rows = r);
    } catch (e) {
      if (mounted && request == _request) setState(() => error = errorMessage(e));
    } finally {
      if (mounted && request == _request) setState(() => loading = false);
    }
  }

  Widget body(Widget Function() list, {required String empty}) => loading && rows.isEmpty
      ? const ListSkeleton()
      : error != null && rows.isEmpty
          ? ErrorState(message: error!, onRefresh: load)
          : rows.isEmpty
              ? EmptyState(icon: Icons.liquor_rounded, title: empty)
              : RefreshIndicator(onRefresh: load, child: list());
}

// ── Stock ──────────────────────────────────────────────────────────────────────────────────────

class _StockTab extends ConsumerStatefulWidget {
  const _StockTab();
  @override
  ConsumerState<_StockTab> createState() => _StockTabState();
}

class _StockTabState extends ConsumerState<_StockTab> with _ListLoad {
  @override
  String get path => 'stock';
  final _q = TextEditingController();
  String _filter = '';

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

  @override
  Widget build(BuildContext context) {
    final q = _q.text.trim().toLowerCase();
    final list = [
      for (final r in rows)
        if (r['active'] != false &&
            (q.isEmpty || '${r['name']} ${r['category']}'.toLowerCase().contains(q)) &&
            (_filter.isEmpty ||
                (_filter == 'low' && r['low'] == true) ||
                (_filter == 'open' && toDouble(r['openMl']) > 0) ||
                (_filter == 'out' && toDouble(r['totalMl']) <= 0)))
          r
    ];
    final active = rows.where((r) => r['active'] != false).toList();
    return Column(children: [
      Container(
        margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        decoration: BoxDecoration(color: AppColors.char, borderRadius: BorderRadius.circular(16)),
        child: StatStrip(items: [
          StatItem('${active.length}', 'items'),
          StatItem('${active.fold<double>(0, (s, r) => s + toDouble(r['sealedBottles'])).round()}', 'sealed btl'),
          StatItem('${active.where((r) => toDouble(r['openMl']) > 0).length}', 'open'),
          StatItem('${active.where((r) => r['low'] == true).length}', 'low stock', color: const Color(0xFFFCA5A5)),
        ]),
      ),
      FilterPills<String>(
        items: const [
          FilterPillItem(value: '', label: 'All'),
          FilterPillItem(value: 'low', label: 'Low stock'),
          FilterPillItem(value: 'open', label: 'Open bottle'),
          FilterPillItem(value: 'out', label: 'Out of stock'),
        ],
        selected: _filter,
        onSelect: (v) => setState(() => _filter = v),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
        child: MobileSearchBar(controller: _q, hint: 'Search bar items', onChanged: (_) => setState(() {})),
      ),
      Expanded(
        child: body(
          () => HeadedList(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), itemCount: list.length, itemBuilder: (_, i) {
final r = list[i];
return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      Expanded(child: Text((r['name'] ?? '').toString(), style: AppText.title)),
                      if (r['low'] == true)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(color: AppColors.errorSoft, borderRadius: BorderRadius.circular(6)),
                          child: const Text('LOW', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: AppColors.errorDark)),
                        ),
                    ]),
                    Text('${r['category'] ?? ''} · ${numQty(toDouble(r['bottleSizeMl']))} ml bottle', style: AppText.caption),
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(child: _fig('${toInt(r['sealedBottles'])}', 'sealed bottles')),
                      Expanded(child: _fig('${numQty(toDouble(r['openMl']))} ml', 'open bottle')),
                      Expanded(child: _fig(barQty(toDouble(r['totalMl']), toDouble(r['bottleSizeMl'])), 'total')),
                    ]),
                    const SizedBox(height: 6),
                    // Open bottle bar (web Stock card).
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: LinearProgressIndicator(
                        minHeight: 5,
                        value: toDouble(r['bottleSizeMl']) > 0
                            ? (toDouble(r['openMl']) / toDouble(r['bottleSizeMl'])).clamp(0.0, 1.0)
                            : 0,
                        backgroundColor: AppColors.lineSoft,
                        color: AppColors.primary,
                      ),
                    ),
                  ]),
                ),
              );
}),
          empty: 'No bar items yet — add them in Bar Items.',
        ),
      ),
    ]);
  }

  Widget _fig(String v, String l) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(v, style: const TextStyle(fontWeight: FontWeight.w800)),
        Text(l, style: AppText.caption),
      ]);
}

// ── Bar Items ──────────────────────────────────────────────────────────────────────────────────

class _ItemsTab extends ConsumerStatefulWidget {
  final VoidCallback onChanged;
  const _ItemsTab({required this.onChanged});
  @override
  ConsumerState<_ItemsTab> createState() => _ItemsTabState();
}

class _ItemsTabState extends ConsumerState<_ItemsTab> with _ListLoad {
  @override
  String get path => 'items';

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  Future<void> _edit([Map<String, dynamic>? item]) async {
    final name = TextEditingController(text: (item?['name'] ?? '').toString());
    final category = TextEditingController(text: (item?['category'] ?? '').toString());
    final size = TextEditingController(text: item == null ? '750' : numQty(toDouble(item['bottleSizeMl'])));
    final reorder = TextEditingController(text: item == null ? '0' : numQty(toDouble(item['reorderBottles'])));
    var active = item?['active'] != false;
    String? err;
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.viewInsetsOf(ctx).bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(item == null ? 'Add Bar Item' : 'Edit Bar Item', style: AppText.h2),
              const SizedBox(height: 12),
              TextField(controller: name, decoration: const InputDecoration(labelText: 'Item name *')),
              const SizedBox(height: 10),
              TextField(controller: category, decoration: const InputDecoration(labelText: 'Category (Whisky, Rum…)')),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                    child: TextField(
                        controller: size,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Bottle size ML *'))),
                const SizedBox(width: 10),
                Expanded(
                    child: TextField(
                        controller: reorder,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Low stock alert (bottles)'))),
              ]),
              const SizedBox(height: 4),
              const Text('Stock before the first receipt note goes in with Physical Count.', style: AppText.caption),
              if (item != null)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: active,
                  onChanged: (v) => setS(() => active = v),
                  title: const Text('Active'),
                ),
              if (err != null) Text(err!, style: const TextStyle(color: AppColors.error)),
              const SizedBox(height: 10),
              FilledButton(
                onPressed: () async {
                  try {
                    final body = {
                      'name': name.text.trim(),
                      'category': category.text.trim(),
                      'bottleSizeMl': int.tryParse(size.text) ?? 0,
                      'reorderBottles': int.tryParse(reorder.text) ?? 0,
                      // Opening figures are not edited here (web: sent back unchanged).
                      'openingBottles': toInt(item?['openingBottles']),
                      'openingMl': toDouble(item?['openingMl']),
                      if (item != null) 'active': active,
                    };
                    if (item == null) {
                      await api.postVoid('$_base/items', body: body);
                    } else {
                      await api.putVoid('$_base/items/${item['_id']}', body: body);
                    }
                    if (ctx.mounted) Navigator.of(ctx).pop(true);
                  } catch (e) {
                    setS(() => err = errorMessage(e));
                  }
                },
                child: const Text('Save'),
              ),
            ]),
          ),
        ),
      ),
    );
    if (saved == true) {
      widget.onChanged();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        floatingActionButton: FloatingActionButton.extended(
            onPressed: () => _edit(), icon: const Icon(Icons.add_rounded), label: const Text('Add Item')),
        body: body(
          () => HeadedList(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), itemCount: rows.length, itemBuilder: (_, i) {
final r = rows[i];
return Opacity(
                opacity: r['active'] == false ? 0.55 : 1,
                child: Card(
                  child: ListTile(
                    title: Text((r['name'] ?? '').toString(), style: AppText.title),
                    subtitle: Text(
                        '${r['category'] ?? ''} · ${numQty(toDouble(r['bottleSizeMl']))} ml · alert at ${toInt(r['reorderBottles'])} btl${r['active'] == false ? ' · inactive' : ''}',
                        style: AppText.caption),
                    trailing: IconButton(icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(r)),
                  ),
                ),
              );
}),
          empty: 'No bar items yet. Use Add Item, or turn on "Bar Item" on a menu item.',
        ),
      );
}

// ── Receipt Notes ──────────────────────────────────────────────────────────────────────────────

class _ReceiptsTab extends ConsumerStatefulWidget {
  final VoidCallback onChanged;

  /// With Inventory Transfer on, old receipt notes stay as history only.
  final bool closed;
  const _ReceiptsTab({required this.onChanged, this.closed = false});
  @override
  ConsumerState<_ReceiptsTab> createState() => _ReceiptsTabState();
}

class _ReceiptsTabState extends ConsumerState<_ReceiptsTab> with _ListLoad {
  @override
  String get path => 'receipt-notes';

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  Future<void> _cancel(Map r) async {
    final ok = await confirmDialog(context,
        title: 'Cancel receipt note?',
        message: 'Its bottles are taken out of stock again.',
        confirmLabel: 'Cancel note',
        danger: true);
    if (!ok) return;
    try {
      await api.patchVoid('$_base/receipt-notes/${r['_id']}/cancel');
      widget.onChanged();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _new() async {
    final items = [for (final i in await api.get('$_base/items', decode: _maps)) if (i['active'] != false) i];
    if (!mounted) return;
    if (items.isEmpty) {
      showAppSnack(context, 'Add a bar item first.', error: true);
      return;
    }
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (_) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: _ReceiptForm(items: items),
      ),
    );
    if (saved == true) widget.onChanged();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        floatingActionButton: widget.closed
            ? null
            : FloatingActionButton.extended(
                onPressed: _new, icon: const Icon(Icons.add_rounded), label: const Text('Receipt Note')),
        body: body(
          () => HeadedList(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), itemCount: rows.length, itemBuilder: (_, i) {
final r = rows[i];
return Opacity(
                opacity: r['status'] == 'cancelled' ? 0.55 : 1,
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(
                            child: Text('${r['voucherNumber'] ?? ''} · ${r['supplierName'] ?? ''}', style: AppText.title)),
                        Text(inr(toDouble(r['grandTotal'] ?? r['totalAmount'])), style: const TextStyle(fontWeight: FontWeight.w800)),
                      ]),
                      Text(
                          'Invoice ${r['supplierInvoiceNumber'] ?? '—'} · ${(r['invoiceDate'] ?? '').toString().split('T').first}${r['status'] == 'cancelled' ? ' · CANCELLED' : ''}',
                          style: AppText.caption),
                      const SizedBox(height: 4),
                      for (final l in (r['items'] as List? ?? const []))
                        if (l is Map)
                          Text('${toInt(l['bottles'])} × ${l['itemName']} @ ${inr(toDouble(l['rate']))}', style: AppText.bodySm),
                      if (r['status'] != 'cancelled')
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                              style: TextButton.styleFrom(foregroundColor: AppColors.error),
                              onPressed: () => _cancel(r),
                              child: const Text('Cancel')),
                        ),
                    ]),
                  ),
                ),
              );
}),
          empty: 'No receipt notes yet.',
        ),
      );
}

class _ReceiptForm extends ConsumerStatefulWidget {
  final List<Map<String, dynamic>> items;
  const _ReceiptForm({required this.items});
  @override
  ConsumerState<_ReceiptForm> createState() => _ReceiptFormState();
}

class _ReceiptFormState extends ConsumerState<_ReceiptForm> {
  final _supplier = TextEditingController();
  final _invoice = TextEditingController();
  String _date = dayStr(DateTime.now());
  final _lines = <({String? item, TextEditingController bottles, TextEditingController rate, TextEditingController disc, TextEditingController tax})>[];
  String? _err;
  bool _busy = false;

  /// One list for every line: rebuilding hundreds of entries per line on each keystroke lags.
  late final _itemChoices = [
    for (final it in widget.items)
      DropdownMenuItem(
          value: (it['_id'] ?? '').toString(),
          child: Text('${it['name']} (${numQty(toDouble(it['bottleSizeMl']))} ml)')),
  ];

  @override
  void initState() {
    super.initState();
    _addLine();
  }

  void _addLine() => _lines.add((
        item: null,
        bottles: TextEditingController(),
        rate: TextEditingController(),
        disc: TextEditingController(),
        tax: TextEditingController(),
      ));

  static double _r2(double v) => (v * 100).round() / 100;

  /// Server computeReceiptLine: amount = bottles × rate − discount; tax on that.
  double _lineTotal(int i) {
    final l = _lines[i];
    final amount = _r2(_r2((double.tryParse(l.bottles.text) ?? 0) * (double.tryParse(l.rate.text) ?? 0)) -
        (double.tryParse(l.disc.text) ?? 0));
    return _r2(amount + _r2(amount * (double.tryParse(l.tax.text) ?? 0) / 100));
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      await ref.read(restaurantRepoProvider).api.postVoid('$_base/receipt-notes', body: {
        'supplierName': _supplier.text.trim(),
        'supplierInvoiceNumber': _invoice.text.trim(),
        'invoiceDate': _date,
        'items': [
          for (final l in _lines)
            {
              'barItem': l.item,
              'bottles': int.tryParse(l.bottles.text) ?? 0,
              'rate': double.tryParse(l.rate.text) ?? 0,
              'discount': double.tryParse(l.disc.text) ?? 0,
              'taxRate': double.tryParse(l.tax.text) ?? 0,
            }
        ],
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _err = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = [for (var i = 0; i < _lines.length; i++) _lineTotal(i)].fold<double>(0, (s, v) => s + v);
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.88,
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
          const Text('New Receipt Note', style: AppText.h2),
          const SizedBox(height: 12),
          TextField(controller: _supplier, decoration: const InputDecoration(labelText: 'Supplier *')),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: TextField(controller: _invoice, decoration: const InputDecoration(labelText: 'Invoice No.'))),
            const SizedBox(width: 10),
            Expanded(
              child: OutlinedButton(
                onPressed: () async {
                  final d = await showDatePicker(
                      context: context,
                      initialDate: DateTime.tryParse(_date) ?? DateTime.now(),
                      firstDate: DateTime(2023),
                      // Invoice date cannot be after today (server).
                      lastDate: DateTime.now());
                  if (d != null) setState(() => _date = dayStr(d));
                },
                child: Text('Date $_date'),
              ),
            ),
          ]),
          const SizedBox(height: 12),
          for (var i = 0; i < _lines.length; i++)
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: AppColors.lineSoft)),
              child: Column(children: [
                Row(children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      isExpanded: true,
                      initialValue: _lines[i].item,
                      decoration: const InputDecoration(labelText: 'Item', isDense: true),
                      items: _itemChoices,
                      onChanged: (v) => setState(() {
                        final l = _lines[i];
                        _lines[i] = (item: v, bottles: l.bottles, rate: l.rate, disc: l.disc, tax: l.tax);
                      }),
                    ),
                  ),
                  if (_lines.length > 1)
                    IconButton(onPressed: () => setState(() => _lines.removeAt(i)), icon: const Icon(Icons.close_rounded, size: 18)),
                ]),
                Row(children: [
                  Expanded(child: _num(_lines[i].bottles, 'Bottles')),
                  const SizedBox(width: 6),
                  Expanded(child: _num(_lines[i].rate, 'Rate ₹')),
                  const SizedBox(width: 6),
                  Expanded(child: _num(_lines[i].disc, 'Disc ₹')),
                  const SizedBox(width: 6),
                  Expanded(child: _num(_lines[i].tax, 'VAT %')),
                ]),
                Align(alignment: Alignment.centerRight, child: Text(inr(_lineTotal(i)), style: AppText.bodySm)),
              ]),
            ),
          TextButton.icon(onPressed: () => setState(_addLine), icon: const Icon(Icons.add_rounded), label: const Text('Add line')),
          Row(children: [
            const Text('Total', style: AppText.title),
            const Spacer(),
            Text(inr(total), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          ]),
          if (_err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_err!, style: const TextStyle(color: AppColors.error))),
          const SizedBox(height: 12),
          FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving…' : 'Save Receipt Note')),
        ]),
      ),
    );
  }

  Widget _num(TextEditingController c, String label) => TextField(
        controller: c,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: label, isDense: true),
      );
}

// ── Wastage (breakage / wastage / complimentary / supplier return) ─────────────────────────────

class _EntriesTab extends ConsumerStatefulWidget {
  final VoidCallback onChanged;
  const _EntriesTab({required this.onChanged});
  @override
  ConsumerState<_EntriesTab> createState() => _EntriesTabState();
}

class _EntriesTabState extends ConsumerState<_EntriesTab> with _ListLoad {
  @override
  String get path => 'entries';
  String _type = '';

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  Future<void> _new() async {
    final items = [for (final i in await api.get('$_base/items', decode: _maps)) if (i['active'] != false) i];
    if (!mounted) return;
    String? item;
    var type = 'wastage';
    final bottles = TextEditingController();
    final ml = TextEditingController();
    final reason = TextEditingController();
    var date = dayStr(DateTime.now());
    String? err;
    final itemChoices = [
      for (final it in items)
        DropdownMenuItem(value: (it['_id'] ?? '').toString(), child: Text((it['name'] ?? '').toString())),
    ];
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.viewInsetsOf(ctx).bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('New entry', style: AppText.h2),
              const SizedBox(height: 10),
              Wrap(spacing: 6, children: [
                for (final t in _entryTypes)
                  ChoiceChip(label: Text(t.$2), selected: type == t.$1, onSelected: (_) => setS(() => type = t.$1)),
              ]),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                isExpanded: true,
                initialValue: item,
                decoration: const InputDecoration(labelText: 'Bar item *'),
                items: itemChoices,
                onChanged: (v) => setS(() => item = v),
              ),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                    child: TextField(
                        controller: bottles,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Sealed bottles'))),
                const SizedBox(width: 10),
                // Only sealed bottles can go back to the supplier (server).
                if (type != 'return')
                  Expanded(
                      child: TextField(
                          controller: ml,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'ML'))),
              ]),
              const SizedBox(height: 10),
              TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason *')),
              const SizedBox(height: 10),
              OutlinedButton(
                onPressed: () async {
                  final d = await showDatePicker(
                      context: ctx, initialDate: DateTime.tryParse(date) ?? DateTime.now(), firstDate: DateTime(2023), lastDate: DateTime.now());
                  if (d != null) setS(() => date = dayStr(d));
                },
                child: Text('Date $date'),
              ),
              if (err != null) Text(err!, style: const TextStyle(color: AppColors.error)),
              const SizedBox(height: 10),
              FilledButton(
                onPressed: () async {
                  try {
                    await api.postVoid('$_base/entries', body: {
                      'barItem': item,
                      'type': type,
                      'bottles': int.tryParse(bottles.text) ?? 0,
                      'ml': type == 'return' ? 0 : (double.tryParse(ml.text) ?? 0),
                      'reason': reason.text.trim(),
                      'date': date,
                    });
                    if (ctx.mounted) Navigator.of(ctx).pop(true);
                  } catch (e) {
                    setS(() => err = errorMessage(e));
                  }
                },
                child: const Text('Save'),
              ),
            ]),
          ),
        ),
      ),
    );
    if (saved == true) widget.onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final list = [for (final r in rows) if (_type.isEmpty || r['type'] == _type) r];
    return Scaffold(
      floatingActionButton:
          FloatingActionButton.extended(onPressed: _new, icon: const Icon(Icons.add_rounded), label: const Text('New Entry')),
      body: Column(children: [
        FilterPills<String>(
          items: [const FilterPillItem(value: '', label: 'All'), for (final t in _entryTypes) FilterPillItem(value: t.$1, label: t.$2)],
          selected: _type,
          onSelect: (v) => setState(() => _type = v),
        ),
        Expanded(
          child: body(
            () => HeadedList(padding: const EdgeInsets.fromLTRB(16, 4, 16, 90), itemCount: list.length, itemBuilder: (_, i) {
final r = list[i];
return Opacity(
                  opacity: r['status'] == 'cancelled' ? 0.55 : 1,
                  child: Card(
                    child: ListTile(
                      title: Text('${r['itemName'] ?? ''}', style: AppText.title),
                      subtitle: Text(
                          '${_entryTypes.firstWhere((t) => t.$1 == r['type'], orElse: () => ('', r['type'].toString())).$2} · '
                          '${toInt(r['bottles'])} btl + ${numQty(toDouble(r['ml']))} ml · ${(r['date'] ?? '').toString().split('T').first}\n${r['reason'] ?? ''}'
                          '${r['status'] == 'cancelled' ? ' · CANCELLED' : ''}',
                          style: AppText.caption),
                      trailing: r['status'] == 'cancelled'
                          ? null
                          : IconButton(
                              tooltip: 'Cancel entry',
                              icon: const Icon(Icons.undo_rounded, color: AppColors.error),
                              onPressed: () async {
                                final ok = await confirmDialog(context,
                                    title: 'Cancel entry?', message: 'Its quantity goes back into stock.', confirmLabel: 'Cancel entry', danger: true);
                                if (!ok) return;
                                try {
                                  await api.patchVoid('$_base/entries/${r['_id']}/cancel');
                                  widget.onChanged();
                                } catch (e) {
                                  if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
                                }
                              }),
                    ),
                  ),
                );
}),
            empty: 'No breakage, wastage, complimentary or returns yet.',
          ),
        ),
      ]),
    );
  }
}

// ── Physical Count ─────────────────────────────────────────────────────────────────────────────

class _CountsTab extends ConsumerStatefulWidget {
  final VoidCallback onChanged;
  const _CountsTab({required this.onChanged});
  @override
  ConsumerState<_CountsTab> createState() => _CountsTabState();
}

class _CountsTabState extends ConsumerState<_CountsTab> with _ListLoad {
  @override
  String get path => 'counts';

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  /// Web BarCountDialog: the system figure for each item and the counted one; items left blank keep
  /// their stock as it is. The difference shows More / Less.
  Future<void> _new() async {
    final stock = [for (final s in await api.get('$_base/stock', decode: _maps)) if (s['active'] != false) s];
    if (!mounted) return;
    final b = {for (final s in stock) s['_id'].toString(): TextEditingController()};
    final m = {for (final s in stock) s['_id'].toString(): TextEditingController()};
    final note = TextEditingController();
    String? err;
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
          child: SafeArea(
            child: SizedBox(
              height: MediaQuery.sizeOf(ctx).height * 0.88,
              child: HeadedList(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), head: [
const Text('Physical Count', style: AppText.h2),
const Text('Enter what is on the shelf. Items left blank keep their stock.', style: AppText.caption),
const SizedBox(height: 10),
], itemCount: stock.length, itemBuilder: (_, i) {
final s = stock[i];
return () {
                    final id = s['_id'].toString();
                    final size = toDouble(s['bottleSizeMl']);
                    final entered = b[id]!.text.isNotEmpty || m[id]!.text.isNotEmpty;
                    final diff = entered
                        ? (int.tryParse(b[id]!.text) ?? 0) * size + (double.tryParse(m[id]!.text) ?? 0) - toDouble(s['totalMl'])
                        : 0.0;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${s['name']}', style: AppText.title),
                        Text('System: ${toInt(s['sealedBottles'])} sealed + ${numQty(toDouble(s['openMl']))} ml', style: AppText.caption),
                        Row(children: [
                          Expanded(
                              child: TextField(
                                  controller: b[id],
                                  keyboardType: TextInputType.number,
                                  onChanged: (_) => setS(() {}),
                                  decoration: const InputDecoration(labelText: 'Sealed', isDense: true))),
                          const SizedBox(width: 8),
                          Expanded(
                              child: TextField(
                                  controller: m[id],
                                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                  onChanged: (_) => setS(() {}),
                                  decoration: const InputDecoration(labelText: 'Open ML', isDense: true))),
                          const SizedBox(width: 8),
                          SizedBox(
                            width: 90,
                            child: Text(
                                !entered || diff.abs() < 0.01 ? (entered ? 'Matches' : '') : '${diff > 0 ? 'More' : 'Less'} ${barQty(diff.abs(), size)}',
                                style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    color: diff < 0 ? AppColors.errorDark : AppColors.successDark)),
                          ),
                        ]),
                      ]),
                    );
                  }();
}, tail: [
TextField(controller: note, decoration: const InputDecoration(labelText: 'Note')),
if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: AppColors.error))),
const SizedBox(height: 12),
FilledButton(
                  onPressed: () async {
                    final lines = [
                      for (final s in stock)
                        if (b[s['_id'].toString()]!.text.isNotEmpty || m[s['_id'].toString()]!.text.isNotEmpty)
                          {
                            'barItem': s['_id'],
                            'bottles': int.tryParse(b[s['_id'].toString()]!.text) ?? 0,
                            'ml': double.tryParse(m[s['_id'].toString()]!.text) ?? 0,
                          }
                    ];
                    try {
                      await api.postVoid('$_base/counts', body: {'lines': lines, 'note': note.text.trim()});
                      if (ctx.mounted) Navigator.of(ctx).pop(true);
                    } catch (e) {
                      setS(() => err = errorMessage(e));
                    }
                  },
                  child: const Text('Save Count'),
                ),
]),
            ),
          ),
        ),
      ),
    );
    if (saved == true) widget.onChanged();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        floatingActionButton:
            FloatingActionButton.extended(onPressed: _new, icon: const Icon(Icons.add_rounded), label: const Text('New Count')),
        body: body(
          () => HeadedList(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), itemCount: rows.length, itemBuilder: (_, i) {
final r = rows[i];
return Opacity(
                opacity: r['status'] == 'cancelled' ? 0.55 : 1,
                child: Card(
                  child: ListTile(
                    title: Text('${r['itemName'] ?? ''}', style: AppText.title),
                    subtitle: Text(
                        'System ${toInt(r['systemBottles'])} + ${numQty(toDouble(r['systemMl']))} ml → counted ${toInt(r['countedBottles'])} + ${numQty(toDouble(r['countedMl']))} ml · '
                        '${toDouble(r['diffMl']) == 0 ? 'Matches' : '${toDouble(r['diffMl']) > 0 ? 'More' : 'Less'} ${barQty(toDouble(r['diffMl']).abs(), toDouble(r['bottleSizeMl']))}'}'
                        '\n${fmtDateTime(r['createdAt'])}${(r['note'] ?? '').toString().isEmpty ? '' : ' · ${r['note']}'}${r['status'] == 'cancelled' ? ' · CANCELLED' : ''}',
                        style: AppText.caption),
                    trailing: r['status'] == 'cancelled'
                        ? null
                        : IconButton(
                            tooltip: 'Cancel count',
                            icon: const Icon(Icons.undo_rounded, color: AppColors.error),
                            onPressed: () async {
                              final ok = await confirmDialog(context,
                                  title: 'Cancel count?', message: 'Stock goes back to the figure before it.', confirmLabel: 'Cancel count', danger: true);
                              if (!ok) return;
                              try {
                                await api.patchVoid('$_base/counts/${r['_id']}/cancel');
                                widget.onChanged();
                              } catch (e) {
                                if (context.mounted) showAppSnack(context, errorMessage(e), error: true);
                              }
                            }),
                  ),
                ),
              );
}),
          empty: 'No physical counts yet.',
        ),
      );
}

// ── Report (+ Item History) ────────────────────────────────────────────────────────────────────

class _ReportTab extends ConsumerStatefulWidget {
  const _ReportTab();
  @override
  ConsumerState<_ReportTab> createState() => _ReportTabState();
}

class _ReportTabState extends ConsumerState<_ReportTab> {
  late DateTimeRange _range = DateTimeRange(start: _today, end: _today);
  static DateTime get _today {
    final n = DateTime.now();
    return DateTime(n.year, n.month, n.day);
  }

  String _preset = 'today';
  List<Map<String, dynamic>> _rows = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  ApiClient get _api => ref.read(restaurantRepoProvider).api;

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final r = await _api.get('$_base/report',
          query: {'from': dayStr(_range.start), 'to': dayStr(_range.end)},
          decode: (j) => _maps(j is Map ? (j['rows'] ?? j['items']) : j));
      if (mounted) setState(() => _rows = r);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pick(String p) async {
    final t = _today;
    DateTimeRange? r = switch (p) {
      'today' => DateTimeRange(start: t, end: t),
      '7' => DateTimeRange(start: t.subtract(const Duration(days: 6)), end: t),
      'month' => DateTimeRange(start: DateTime(t.year, t.month), end: t),
      _ => null,
    };
    if (p == 'custom') {
      r = await showDateRangePicker(context: context, firstDate: DateTime(2023), lastDate: t, initialDateRange: _range);
    }
    if (r == null) return;
    setState(() {
      _range = r!;
      _preset = p;
    });
    _load();
  }

  void _export() {
    String q(Map r, String k) => barQty(toDouble(r[k]), toDouble(r['bottleSizeMl']));
    final csv = buildCsv(['Item', 'Opening', 'Purchase', 'Sale', 'Wastage & other', 'Count difference', 'Closing'], [
      for (final r in _rows) [r['name'], q(r, 'opening'), q(r, 'purchase'), q(r, 'sale'), q(r, 'wastage'), q(r, 'countDiff'), q(r, 'closing')]
    ]);
    shareCsv(context, 'Bar_Stock_Report_${dayStr(_range.start)}_to_${dayStr(_range.end)}', csv);
  }

  Future<void> _history(Map r) async {
    try {
      final h = await _api.get('$_base/history',
          query: {'item': r['_id'] ?? r['barItem'], 'from': dayStr(_range.start), 'to': dayStr(_range.end)},
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});
      if (!mounted) return;
      final size = toDouble(r['bottleSizeMl']);
      final rows = _maps(h['rows']);
      showAppSheet<void>(
        context: context,
        builder: (ctx) => SafeArea(
          child: SizedBox(
            height: MediaQuery.sizeOf(ctx).height * 0.85,
            child: HeadedList(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), head: [
Text('Item History — ${r['name']}', style: AppText.h3),
Text('${dayStr(_range.start)} to ${dayStr(_range.end)}', style: AppText.caption),
const SizedBox(height: 10),
if (rows.isEmpty) const Text('No movement in this period.', style: AppText.bodySm),
], itemCount: rows.length, itemBuilder: (_, i) {
final e = rows[i];
return ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                      '${(e['type'] ?? '').toString()[0].toUpperCase()}${(e['type'] ?? '').toString().substring(1)} · ${barQty(toDouble(e['ml']).abs(), size)}${toDouble(e['ml']) < 0 ? ' out' : ' in'}',
                      style: AppText.bodySm),
                  subtitle: Text(
                      '${e['day'] ?? ''}${(e['billNo'] ?? '').toString().isEmpty ? '' : ' · bill ${e['billNo']}'}${(e['reference'] ?? '').toString().isEmpty ? '' : ' · ${e['reference']}'}${(e['detail'] ?? '').toString().isEmpty ? '' : ' · ${e['detail']}'}',
                      style: AppText.caption),
                  trailing: Text(barQty(toDouble(e['balance']), size), style: const TextStyle(fontWeight: FontWeight.w700)),
                );
}),
          ),
        ),
      );
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        Row(children: [
          Expanded(
            child: FilterPills<String>(
              items: const [
                FilterPillItem(value: 'today', label: 'Today'),
                FilterPillItem(value: '7', label: 'Last 7 days'),
                FilterPillItem(value: 'month', label: 'This month'),
                FilterPillItem(value: 'custom', label: 'Custom…'),
              ],
              selected: _preset,
              onSelect: _pick,
            ),
          ),
          IconButton(tooltip: 'Export', icon: const Icon(Icons.file_download_outlined), onPressed: _export),
        ]),
        Expanded(
          child: _loading
              ? const ListSkeleton()
              : _error != null
                  ? ErrorState(message: _error!, onRefresh: _load)
                  : _rows.isEmpty
                      ? const EmptyState(icon: Icons.assessment_rounded, title: 'No bar items in this report')
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: HeadedList(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), head: [
const Text('Tap an item for its history.', style: AppText.caption),
], itemCount: _rows.length, itemBuilder: (_, i) {
final r = _rows[i];
return Card(
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(16),
                                  onTap: () => _history(r),
                                  child: Padding(
                                    padding: const EdgeInsets.all(12),
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                      Text('${r['name'] ?? ''}', style: AppText.title),
                                      const SizedBox(height: 6),
                                      Wrap(spacing: 14, runSpacing: 4, children: [
                                        for (final k in const [
                                          ('opening', 'Opening'),
                                          ('purchase', 'Purchase'),
                                          ('sale', 'Sale'),
                                          ('wastage', 'Wastage & other'),
                                          ('countDiff', 'Count diff'),
                                          ('closing', 'Closing'),
                                        ])
                                          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                            Text(barQty(toDouble(r[k.$1]), toDouble(r['bottleSizeMl'])),
                                                style: TextStyle(
                                                    fontWeight: FontWeight.w800,
                                                    color: k.$1 == 'closing' ? AppColors.primaryDeep : AppColors.ink)),
                                            Text(k.$2, style: AppText.caption),
                                          ]),
                                      ]),
                                    ]),
                                  ),
                                ),
                              );
}),
                        ),
        ),
      ]);
}
