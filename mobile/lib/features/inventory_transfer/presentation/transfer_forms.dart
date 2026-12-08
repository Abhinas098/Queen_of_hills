import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../transfer_logic.dart';
import 'transfer_list.dart';

typedef PickOption = ({String value, String title, String subtitle});

/// A searchable list in a sheet. The rows are built as they scroll into view, so a store with
/// thousands of items opens at once.
Future<String?> pickFromList(BuildContext context, {required String title, required List<PickOption> options}) =>
    showAppSheet<String>(context: context, builder: (_) => _PickSheet(title: title, options: options));

class _PickSheet extends StatefulWidget {
  final String title;
  final List<PickOption> options;
  const _PickSheet({required this.title, required this.options});

  @override
  State<_PickSheet> createState() => _PickSheetState();
}

class _PickSheetState extends State<_PickSheet> {
  final _q = TextEditingController();
  late List<PickOption> _shown = widget.options;

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  void _search(String text) {
    final q = text.trim().toLowerCase();
    setState(() => _shown = q.isEmpty
        ? widget.options
        : [for (final o in widget.options) if (o.title.toLowerCase().contains(q)) o]);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.75,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
              child: Text(widget.title, style: AppText.h2),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: MobileSearchBar(controller: _q, hint: 'Search', onChanged: _search),
            ),
            Expanded(
              child: _shown.isEmpty
                  ? const Center(child: Text('Nothing found', style: AppText.bodySm))
                  : ListView.builder(
                      itemCount: _shown.length,
                      itemBuilder: (_, i) {
                        final o = _shown[i];
                        return ListTile(
                          title: Text(o.title, style: AppText.title),
                          subtitle: o.subtitle.isEmpty ? null : Text(o.subtitle, style: AppText.caption),
                          onTap: () => Navigator.of(context).pop(o.value),
                        );
                      },
                    ),
            ),
          ]),
        ),
      );
}

class _PickField extends StatelessWidget {
  final String text;
  final String hint;
  final VoidCallback? onTap;
  const _PickField({required this.text, required this.hint, required this.onTap});

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: InputDecorator(
          decoration: const InputDecoration(isDense: true, suffixIcon: Icon(Icons.arrow_drop_down_rounded)),
          child: Text(text.isEmpty ? hint : text,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: text.isEmpty ? AppText.bodySm : AppText.body),
        ),
      );
}

class _SheetFrame extends StatelessWidget {
  final String title;
  final String subtitle;
  final List<Widget> children;
  final String saveLabel;
  final bool saving;
  final String? error;
  final VoidCallback? onSave;
  const _SheetFrame(
      {required this.title,
      required this.subtitle,
      required this.children,
      required this.saveLabel,
      required this.saving,
      required this.error,
      required this.onSave});

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.9,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 4),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: AppText.h2),
                Text(subtitle, style: AppText.caption),
              ]),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
              ),
            ),
            if (error != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                child: Text(error!, style: const TextStyle(color: AppColors.error)),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
              child: FilledButton(
                onPressed: saving ? null : onSave,
                child: saving
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4))
                    : Text(saveLabel),
              ),
            ),
          ]),
        ),
      );
}

// ── Request Stock ──────────────────────────────────────────────────────────────────────────────

class _Line {
  String item = '';
  String unit = '';
  String barItem = '';
  final qty = TextEditingController();
}

/// The form an inventory (Bar / Kitchen / Puff) fills to ask Main Inventory for stock. Pops the
/// success message.
class RequestStockForm extends ConsumerStatefulWidget {
  final String target;
  const RequestStockForm({super.key, required this.target});

  @override
  ConsumerState<RequestStockForm> createState() => _RequestStockFormState();
}

class _RequestStockFormState extends ConsumerState<RequestStockForm> {
  List<Map<String, dynamic>>? _stock;
  Map<String, Map<String, dynamic>> _byName = const {};
  List<PickOption> _itemOptions = const [];
  List<PickOption> _barOptions = const [];
  Map<String, String> _barNames = const {};
  String? _loadError;
  String? _error;
  bool _saving = false;
  String _date = dayStr(DateTime.now());
  final _note = TextEditingController();
  final _lines = [_Line()];

  bool get _isBar => widget.target == 'bar';

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadMasters);
  }

  @override
  void dispose() {
    _note.dispose();
    for (final l in _lines) {
      l.qty.dispose();
    }
    super.dispose();
  }

  Future<void> _loadMasters() async {
    if (!mounted) return;
    setState(() => _loadError = null);
    try {
      final api = ref.read(restaurantRepoProvider).api;
      final results = await Future.wait([
        api.get('$transferBase/main-stock', decode: transferMaps),
        _isBar
            ? api.get('/api/v1/bar-inventory/items', decode: transferMaps)
            : Future.value(<Map<String, dynamic>>[]),
      ]);
      if (!mounted) return;
      final stock = results[0];
      final bar = [for (final i in results[1]) if (i['active'] == true) i];
      setState(() {
        _stock = stock;
        _byName = {for (final r in stock) '${r['item']}': r};
        _itemOptions = [
          for (final r in requestableStock(stock, isBar: _isBar))
            (
              value: '${r['item']}',
              title: '${r['item']}',
              subtitle: '${transferQty(shownStock(r).qty)} ${shownStock(r).unit} in stock',
            )
        ];
        _barOptions = [
          for (final i in bar) (value: '${i['_id']}', title: '${i['name']} ${transferQty(i['bottleSizeMl'])} ML', subtitle: '')
        ];
        _barNames = {for (final o in _barOptions) o.value: o.title};
      });
    } catch (e) {
      if (mounted) setState(() => _loadError = errorMessage(e));
    }
  }

  Future<void> _pickItem(_Line line) async {
    final name = await pickFromList(context, title: 'Item from Main', options: _itemOptions);
    if (name == null || !mounted) return;
    setState(() {
      line.item = name;
      // The biggest unit Main offers: KG for a weight item, L for a volume item.
      line.unit = unitChoices('${_byName[name]?['unit'] ?? ''}').first;
    });
  }

  Future<void> _pickBarItem(_Line line) async {
    final id = await pickFromList(context, title: 'Bar Item', options: _barOptions);
    if (id != null && mounted) setState(() => line.barItem = id);
  }

  Future<void> _pickDate() async {
    final d = await showDatePicker(
        context: context,
        initialDate: DateTime.tryParse(_date) ?? DateTime.now(),
        firstDate: DateTime(2023),
        lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d != null && mounted) setState(() => _date = dayStr(d));
  }

  void _remove(_Line line) {
    setState(() => _lines.remove(line));
    // After the frame: the field using the controller is still on screen until then.
    WidgetsBinding.instance.addPostFrameCallback((_) => line.qty.dispose());
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final voucher = await ref.read(restaurantRepoProvider).api.post(
            transferBase,
            body: transferRequestBody(
              target: widget.target,
              date: _date,
              note: _note.text,
              lines: [for (final l in _lines) (itemName: l.item, unit: l.unit, qty: l.qty.text, barItem: l.barItem)],
              stockByName: _byName,
            ),
            decode: (j) => j is Map ? '${j['voucherNo'] ?? ''}' : '',
          );
      if (mounted) Navigator.of(context).pop('Request $voucher sent to Main Inventory');
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = errorMessage(e);
          _saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final to = '${transferTargetLabel[widget.target]} Inventory';
    return _SheetFrame(
      title: 'Request Stock',
      subtitle: '${transferTargetLabel[widget.target]} asks Main Inventory',
      saveLabel: 'Send Request',
      saving: _saving,
      error: _error,
      onSave: _stock == null ? null : _save,
      children: _loadError != null
          ? [ErrorState(message: _loadError!, onRefresh: _loadMasters)]
          : _stock == null
              ? const [Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()))]
              : [
                  const SizedBox(height: 4),
                  Text('From Main Inventory  →  $to', style: AppText.bodySm),
                  const FieldLabel('Date', required: true),
                  _PickField(text: transferDate('${_date}T00:00:00Z'), hint: 'Pick a date', onTap: _pickDate),
                  const FieldLabel('Note'),
                  TextField(controller: _note, decoration: const InputDecoration(isDense: true)),
                  const SizedBox(height: 8),
                  for (final line in _lines) _lineCard(line),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                        onPressed: () => setState(() => _lines.add(_Line())),
                        icon: const Icon(Icons.add_rounded),
                        label: const Text('Add Item')),
                  ),
                ],
    );
  }

  Widget _lineCard(_Line line) {
    final stock = _byName[line.item];
    final units = unitChoices('${stock?['unit'] ?? ''}');
    final warning = overStockWarning(stock, line.qty.text, line.unit);
    return Card(
      key: ObjectKey(line),
      margin: const EdgeInsets.only(top: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Expanded(child: FieldLabel('Item from Main', required: true)),
            IconButton(
                tooltip: tr('Remove line'),
                onPressed: _lines.length == 1 ? null : () => _remove(line),
                icon: const Icon(Icons.delete_outline_rounded)),
          ]),
          _PickField(text: line.item, hint: 'Select item', onTap: () => _pickItem(line)),
          if (_isBar) ...[
            const FieldLabel('Bar Item', required: true),
            _PickField(text: _barNames[line.barItem] ?? '', hint: 'Select bar item', onTap: () => _pickBarItem(line)),
          ],
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                FieldLabel(_isBar ? 'Bottles' : 'Quantity', required: true),
                TextField(
                    controller: line.qty,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(isDense: true),
                    onChanged: (_) => setState(() {})),
              ]),
            ),
            if (!_isBar) ...[
              const SizedBox(width: 10),
              SizedBox(
                width: 110,
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  const FieldLabel('Unit', required: true),
                  DropdownButtonFormField<String>(
                    key: ValueKey('${line.item}|${line.unit}'),
                    isExpanded: true,
                    initialValue: units.contains(line.unit) && line.unit.isNotEmpty ? line.unit : null,
                    decoration: const InputDecoration(isDense: true),
                    items: [
                      for (final u in units)
                        if (u.isNotEmpty) DropdownMenuItem(value: u, child: Text(u))
                    ],
                    onChanged: (v) => setState(() => line.unit = v ?? ''),
                  ),
                ]),
              ),
            ],
          ]),
          if (warning != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(warning, style: AppText.caption.copyWith(color: AppColors.warning)),
            ),
        ]),
      ),
    );
  }
}

// ── Confirm (Main Inventory) ───────────────────────────────────────────────────────────────────

/// Main Inventory approves a request: the quantity to send (can be less) and the Store location it
/// leaves from. Pops the success message.
class ConfirmTransferForm extends ConsumerStatefulWidget {
  final Map<String, dynamic> request;
  const ConfirmTransferForm({super.key, required this.request});

  @override
  ConsumerState<ConfirmTransferForm> createState() => _ConfirmTransferFormState();
}

class _ConfirmTransferFormState extends ConsumerState<ConfirmTransferForm> {
  late final List<Map> _items = requestItems(widget.request);
  late final _qty = [for (final i in _items) TextEditingController(text: transferQty(i['requestedQty'], 4))];
  late final _from = List<String>.filled(_items.length, '');
  Map<String, List<Map<String, dynamic>>>? _store;
  String? _loadError;
  String? _error;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadStore);
  }

  @override
  void dispose() {
    for (final c in _qty) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _loadStore() async {
    if (!mounted) return;
    setState(() => _loadError = null);
    try {
      final rows = await ref.read(restaurantRepoProvider).storeStock();
      if (mounted) setState(() => _store = storeRowsByItem(rows));
    } catch (e) {
      if (mounted) setState(() => _loadError = errorMessage(e));
    }
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    final to = transferTargetLabel[widget.request['toInventory']];
    try {
      await ref.read(restaurantRepoProvider).api.patchVoid('$transferBase/${widget.request['_id']}/confirm', body: {
        'items': [
          for (var i = 0; i < _items.length; i++)
            {'_id': _items[i]['_id'], 'approvedQty': transferNum(_qty[i].text), 'fromLocation': _from[i]}
        ],
      });
      if (mounted) {
        Navigator.of(context).pop('Request ${widget.request['voucherNo']} confirmed. Stock sent to $to.');
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = errorMessage(e);
          _saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => _SheetFrame(
        title: 'Confirm ${widget.request['voucherNo'] ?? ''}',
        subtitle: 'Send stock to ${transferTargetLabel[widget.request['toInventory']]} Inventory',
        saveLabel: 'Confirm & Send',
        saving: _saving,
        error: _error,
        onSave: _store == null ? null : _save,
        children: _loadError != null
            ? [ErrorState(message: _loadError!, onRefresh: _loadStore)]
            : _store == null
                ? const [Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator()))]
                : [
                    const SizedBox(height: 4),
                    const Text(
                        'Set the quantity to send (0 leaves an item out) and where it leaves from. Stock moves only when you confirm.',
                        style: AppText.bodySm),
                    for (var i = 0; i < _items.length; i++) _itemCard(i),
                  ],
      );

  Widget _itemCard(int i) {
    final item = _items[i];
    final unit = '${item['unit'] ?? ''}';
    final options = _store!['${item['itemName']}'.trim().toLowerCase()] ?? const <Map<String, dynamic>>[];
    final locations = <String, String>{for (final r in options) '${r['location']}': storeOptionLabel(r, unit)};
    return Card(
      margin: const EdgeInsets.only(top: 10),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('${item['itemName'] ?? ''}', style: AppText.title),
          Text('asked ${transferQty(item['requestedQty'])} $unit', style: AppText.caption),
          const FieldLabel('Store location', required: true),
          if (locations.isEmpty)
            Text('No stock of this item in any Store location', style: AppText.caption.copyWith(color: AppColors.error))
          else
            DropdownButtonFormField<String>(
              isExpanded: true,
              initialValue: _from[i].isEmpty ? null : _from[i],
              decoration: const InputDecoration(isDense: true),
              items: [
                for (final e in locations.entries)
                  DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))
              ],
              onChanged: (v) => _from[i] = v ?? '',
            ),
          FieldLabel('Quantity to send ($unit)'),
          TextField(
              controller: _qty[i],
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(isDense: true)),
        ]),
      ),
    );
  }
}
