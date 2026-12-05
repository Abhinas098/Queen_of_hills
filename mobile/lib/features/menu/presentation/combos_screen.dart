import 'package:flutter/material.dart';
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
import '../../tables/cart_controller.dart' show rateOptionLabel;
import '../data/menu_models.dart';
import '../menu_state.dart';
import '../../../shared/widgets/headed_list.dart';

/// Combos (web MenuCombosDialog + MenuComboForm + MenuComboItems, Tenant.comboEnabled): a menu item
/// with one price made of other menu items. Taxed as one line, so it may not hold bar / liquor items
/// or another combo (the server checks again). Veg only when every part is veg (set by the server).
class CombosScreen extends ConsumerStatefulWidget {
  const CombosScreen({super.key});

  @override
  ConsumerState<CombosScreen> createState() => _CombosScreenState();
}

String _slug(String s) => s.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-|-$'), '');

class _CombosScreenState extends ConsumerState<CombosScreen> {
  final _q = TextEditingController();

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  Future<void> _delete(MenuItem c) async {
    final ok = await confirmDialog(context,
        title: 'Delete combo?', message: '"${c.name}" will be removed from the menu.', confirmLabel: 'Delete', danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteMenuItem(c.id);
      await ref.read(menuProvider.notifier).load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _edit([MenuItem? combo]) async {
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (_) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: _ComboForm(combo: combo),
      ),
    );
    if (saved == true) await ref.read(menuProvider.notifier).load();
  }

  @override
  Widget build(BuildContext context) {
    final menu = ref.watch(menuProvider);
    final byId = {for (final m in menu.items) m.id: m};
    final q = _q.text.trim().toLowerCase();
    final combos = [for (final m in menu.items) if (m.isCombo && (q.isEmpty || m.name.toLowerCase().contains(q))) m];
    return Scaffold(
      appBar: AppBar(title: const Text('Combos')),
      floatingActionButton:
          FloatingActionButton.extended(onPressed: () => _edit(), icon: const Icon(Icons.add_rounded), label: const Text('New Combo')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
          child: MobileSearchBar(controller: _q, hint: 'Search combos', onChanged: (_) => setState(() {})),
        ),
        Expanded(
          child: combos.isEmpty
              ? const EmptyState(icon: Icons.layers_rounded, title: 'No combos yet', subtitle: 'Use New Combo to make one.')
              : HeadedList(padding: const EdgeInsets.fromLTRB(16, 0, 16, 90), itemCount: combos.length, itemBuilder: (_, i) {
final c = combos[i];
return Card(
                      margin: const EdgeInsets.only(bottom: 10),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            Expanded(child: Text(c.name, style: AppText.title)),
                            Text(inr(c.price), style: const TextStyle(fontWeight: FontWeight.w800)),
                          ]),
                          Text('${c.categoryLabel} · ${c.veg ? 'Veg' : 'Non-veg'}${c.available ? '' : ' · Out of stock'}',
                              style: AppText.caption),
                          const SizedBox(height: 4),
                          Text(
                              c.comboItems
                                  .map((p) =>
                                      '${numQty(toDouble(p['quantity'], 1))}× ${byId[p['menuItem']]?.name ?? 'Item no longer on the menu'}${(p['rateLabel'] ?? '').toString().isEmpty ? '' : ' (${p['rateLabel']})'}')
                                  .join(', '),
                              style: AppText.bodySm),
                          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                            TextButton.icon(onPressed: () => _edit(c), icon: const Icon(Icons.edit_outlined, size: 18), label: const Text('Edit')),
                            TextButton.icon(
                                style: TextButton.styleFrom(foregroundColor: AppColors.error),
                                onPressed: () => _delete(c),
                                icon: const Icon(Icons.delete_outline_rounded, size: 18),
                                label: const Text('Delete')),
                          ]),
                        ]),
                      ),
                    );
}),
        ),
      ]),
    );
  }
}

class _ComboForm extends ConsumerStatefulWidget {
  final MenuItem? combo;
  const _ComboForm({this.combo});

  @override
  ConsumerState<_ComboForm> createState() => _ComboFormState();
}

class _ComboFormState extends ConsumerState<_ComboForm> {
  late final _name = TextEditingController(text: widget.combo?.name ?? '');
  late final _price = TextEditingController(text: widget.combo == null ? '' : numQty(widget.combo!.price));
  late final _prep = TextEditingController(text: widget.combo?.prepTimeLabel ?? '15 mins');
  late final _cat = TextEditingController(text: widget.combo?.categoryLabel ?? 'Combo');
  late final _sub = TextEditingController(text: widget.combo?.subCategory.isNotEmpty == true ? widget.combo!.subCategory : 'Combo');
  late final _hsn = TextEditingController(text: widget.combo?.hsn ?? '');
  late final _desc = TextEditingController(text: widget.combo?.description ?? '');
  late String? _station = widget.combo?.kotStationId;
  late final List<({String menuItem, String rateLabel, int qty})> _parts = [
    for (final p in widget.combo?.comboItems ?? const <Map<String, dynamic>>[])
      (menuItem: (p['menuItem'] ?? '').toString(), rateLabel: (p['rateLabel'] ?? '').toString(), qty: toDouble(p['quantity'], 1).round())
  ];
  String _filter = 'all'; // all | veg | non-veg (web foodFilter, not saved)
  bool _busy = false;
  String? _err;

  /// Web MenuComboItems: items that may be in a combo — not a combo, not bar / liquor.
  List<MenuItem> get _choices => [
        for (final m in ref.read(menuProvider).items)
          if (!m.isCombo && !m.isLiquor && !m.category.toLowerCase().contains('bar') && m.id != widget.combo?.id) m
      ];

  double _priceOf(MenuItem m, String rate) {
    if (rate.isEmpty) return m.price;
    for (final r in m.rateOptions) {
      if (rateOptionLabel(r) == rate) return toDouble(r['price']);
    }
    return m.price;
  }

  /// Web findProblem.
  String get _problem {
    if (_name.text.trim().isEmpty) return 'Enter a combo name';
    if (_parts.fold<int>(0, (s, p) => s + p.qty) < 2) return 'Add at least 2 units';
    if (!((double.tryParse(_price.text) ?? 0) > 0)) return 'Enter the combo price';
    if (_prep.text.trim().isEmpty) return 'Enter a prep time';
    if (_cat.text.trim().isEmpty || _sub.text.trim().isEmpty) return 'Enter a category and sub category';
    if (_cat.text.toLowerCase().contains('bar')) return 'A combo cannot be in a bar category';
    return '';
  }

  Future<void> _addPart() async {
    final q = TextEditingController();
    await showAppSheet<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        final text = q.text.trim().toLowerCase();
        final list = [
          for (final m in _choices)
            if ((text.isEmpty || m.name.toLowerCase().contains(text)) &&
                (_filter == 'all' || (_filter == 'veg' ? m.veg : !m.veg)))
              m
        ];
        return SafeArea(
          child: SizedBox(
            height: MediaQuery.sizeOf(ctx).height * 0.75,
            child: Column(children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: TextField(
                    controller: q,
                    autofocus: true,
                    onChanged: (_) => setS(() {}),
                    decoration: const InputDecoration(hintText: 'Search items', prefixIcon: Icon(Icons.search_rounded))),
              ),
              Expanded(
                child: Builder(builder: (_) {
                  final choices = [
                    for (final m in list)
                      for (final rate in ['', for (final r in m.rateOptions) if (rateOptionLabel(r).isNotEmpty) rateOptionLabel(r)])
                        (item: m, rate: rate)
                  ];
                  return ListView.builder(
                    itemCount: choices.length,
                    itemBuilder: (_, i) {
                      final (item: m, :rate) = choices[i];
                      return ListTile(
                        dense: true,
                        title: Text(rate.isEmpty ? m.name : '${m.name} ($rate)'),
                        subtitle: Text('${m.categoryLabel} · ${m.veg ? 'Veg' : 'Non-veg'}', style: AppText.caption),
                        trailing: Text(inr(_priceOf(m, rate))),
                        onTap: () {
                          setState(() {
                            final i = _parts.indexWhere((p) => p.menuItem == m.id && p.rateLabel == rate);
                            if (i >= 0) {
                              _parts[i] = (menuItem: m.id, rateLabel: rate, qty: _parts[i].qty + 1);
                            } else {
                              _parts.add((menuItem: m.id, rateLabel: rate, qty: 1));
                            }
                          });
                          Navigator.of(ctx).pop();
                        },
                      );
                    },
                  );
                }),
              ),
            ]),
          ),
        );
      }),
    );
  }

  Future<void> _save() async {
    final problem = _problem;
    if (problem.isNotEmpty) {
      setState(() => _err = problem);
      return;
    }
    setState(() {
      _busy = true;
      _err = null;
    });
    final cat = _cat.text.trim();
    final body = {
      'name': _name.text.trim(),
      'price': double.tryParse(_price.text) ?? 0,
      'prepTime': _prep.text.trim(),
      'category': _slug(cat),
      'categoryLabel': cat,
      'subCategory': _sub.text.trim(),
      'hsn': _hsn.text.trim(),
      'description': _desc.text.trim(),
      'kotStation': _station,
      'isCombo': true,
      'comboItems': [for (final p in _parts) {'menuItem': p.menuItem, 'rateLabel': p.rateLabel, 'quantity': p.qty}],
      if (widget.combo == null) 'status': 'available',
    };
    final repo = ref.read(restaurantRepoProvider);
    try {
      if (widget.combo == null) {
        final created = await repo.createMenuItem(body);
        if (!created.isCombo) throw ApiException('The combo was not saved. The name or item code may already be in use.');
      } else {
        await repo.updateMenuItem(widget.combo!.id, body);
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _err = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final menu = ref.watch(menuProvider);
    final byId = {for (final m in menu.items) m.id: m};
    final separate = _parts.fold<double>(0, (s, p) {
      final m = byId[p.menuItem];
      return s + (m == null ? 0 : _priceOf(m, p.rateLabel) * p.qty);
    });
    final price = double.tryParse(_price.text) ?? 0;
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.9,
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
          Text(widget.combo == null ? 'New Combo' : 'Edit Combo', style: AppText.h2),
          const SizedBox(height: 12),
          TextField(controller: _name, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'Combo name *')),
          const SizedBox(height: 12),
          Row(children: [
            const Expanded(child: Text('ITEMS IN THE COMBO', style: AppText.label)),
            SegmentedButton<String>(
              showSelectedIcon: false,
              style: const ButtonStyle(visualDensity: VisualDensity.compact),
              segments: const [
                ButtonSegment(value: 'all', label: Text('All')),
                ButtonSegment(value: 'veg', label: Text('Veg')),
                ButtonSegment(value: 'non-veg', label: Text('Non-Veg')),
              ],
              selected: {_filter},
              onSelectionChanged: (s) => setState(() => _filter = s.first),
            ),
          ]),
          for (var i = 0; i < _parts.length; i++)
            Row(children: [
              Expanded(
                child: Text(
                    '${byId[_parts[i].menuItem]?.name ?? 'Item no longer on the menu'}${_parts[i].rateLabel.isEmpty ? '' : ' (${_parts[i].rateLabel})'}',
                    style: AppText.bodySm),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                onPressed: () => setState(() {
                  if (_parts[i].qty <= 1) {
                    _parts.removeAt(i);
                  } else {
                    _parts[i] = (menuItem: _parts[i].menuItem, rateLabel: _parts[i].rateLabel, qty: _parts[i].qty - 1);
                  }
                }),
                icon: const Icon(Icons.remove_circle_outline_rounded),
              ),
              Text('${_parts[i].qty}', style: const TextStyle(fontWeight: FontWeight.w800)),
              IconButton(
                visualDensity: VisualDensity.compact,
                onPressed: () => setState(() =>
                    _parts[i] = (menuItem: _parts[i].menuItem, rateLabel: _parts[i].rateLabel, qty: _parts[i].qty + 1)),
                icon: const Icon(Icons.add_circle_outline_rounded),
              ),
            ]),
          TextButton.icon(onPressed: _addPart, icon: const Icon(Icons.add_rounded), label: const Text('Add item')),
          if (_parts.isNotEmpty)
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: AppColors.canvas, borderRadius: BorderRadius.circular(12)),
              child: Row(children: [
                Expanded(child: Text('Separately ${inr(separate)}', style: AppText.bodySm)),
                if (price > 0 && separate > price)
                  Text('Saves ${inr(separate - price)}', style: const TextStyle(color: AppColors.successDark, fontWeight: FontWeight.w800)),
              ]),
            ),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(
                child: TextField(
                    controller: _price,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(labelText: 'Combo price ₹ *'))),
            const SizedBox(width: 10),
            Expanded(child: TextField(controller: _prep, decoration: const InputDecoration(labelText: 'Prep time *'))),
          ]),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: TextField(controller: _cat, decoration: const InputDecoration(labelText: 'Category *'))),
            const SizedBox(width: 10),
            Expanded(child: TextField(controller: _sub, decoration: const InputDecoration(labelText: 'Sub category *'))),
          ]),
          const SizedBox(height: 10),
          TextField(controller: _hsn, decoration: const InputDecoration(labelText: 'HSN')),
          if (menu.stations.isNotEmpty) ...[
            const SizedBox(height: 10),
            DropdownButtonFormField<String?>(
              initialValue: menu.stations.any((s) => s.id == _station) ? _station : null,
              decoration: const InputDecoration(labelText: 'KOT station (parts print at their own station)'),
              items: [
                const DropdownMenuItem<String?>(value: null, child: Text('Default printer')),
                for (final s in menu.stations) DropdownMenuItem<String?>(value: s.id, child: Text(s.name)),
              ],
              onChanged: (v) => setState(() => _station = v),
            ),
          ],
          const SizedBox(height: 10),
          TextField(controller: _desc, maxLines: 2, decoration: const InputDecoration(labelText: 'Description')),
          if (_err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_err!, style: const TextStyle(color: AppColors.error))),
          const SizedBox(height: 12),
          FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving…' : 'Save Combo')),
        ]),
      ),
    );
  }
}
