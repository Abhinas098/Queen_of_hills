import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../menu/data/menu_models.dart';
import '../../tables/presentation/happy_hour_widgets.dart';
import '../happy_hour_form_logic.dart';

/// Add / Edit Happy Hour offer (web HappyHourOfferDialog + HappyHourOfferRules + HappyHourTimeSlots +
/// HappyHourSpecialPrices + HappyHourBuyGroups). Returns true when saved.
Future<bool?> showHappyHourOfferForm(BuildContext context, WidgetRef ref, {Map<String, dynamic>? offer}) =>
    showAppSheet<bool>(
      context: context,
      builder: (ctx) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
        child: DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.96,
          maxChildSize: 0.99,
          builder: (_, scroll) => _OfferForm(scroll: scroll, offer: offer),
        ),
      ),
    );

class _OfferForm extends ConsumerStatefulWidget {
  final ScrollController scroll;
  final Map<String, dynamic>? offer;
  const _OfferForm({required this.scroll, this.offer});

  @override
  ConsumerState<_OfferForm> createState() => _OfferFormState();
}

class _OfferFormState extends ConsumerState<_OfferForm> {
  late final List<String> _timingModes =
      hhTimingModesFor(ref.read(currentUserProvider)?.printConfig ?? const {});
  late final HhForm _f = HhForm.of(widget.offer, today: dayStr(DateTime.now()), timingModes: _timingModes);
  late final _name = TextEditingController(text: _f.name);
  late final _percent = TextEditingController(text: _f.percent);
  final Map<String, TextEditingController> _priceCtl = {};
  List<MenuItem> _menu = [];
  List<(String, String)> _channels = [...hhBaseChannels];
  bool _loading = true;
  String? _loadError;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadOptions);
  }

  Future<void> _loadOptions() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    final repo = ref.read(restaurantRepoProvider);
    try {
      final results = await Future.wait([repo.menuItems(), repo.channelMasters()]);
      final menu = results[0] as List<MenuItem>;
      final masters = results[1] as List<Map<String, dynamic>>;
      if (!mounted) return;
      setState(() {
        _menu = menu;
        // A hidden channel has no pill to sell on, so it is not offered (web 2026-11-29).
        _channels = [
          ...hhBaseChannels,
          for (final c in masters)
            if (c['active'] != false && !hhBaseChannels.any((b) => b.$1 == c['key']) && (c['key'] ?? '').toString().isNotEmpty)
              ((c['key'] ?? '').toString(), (c['name'] ?? c['key']).toString()),
        ];
      });
    } catch (e) {
      if (mounted) setState(() => _loadError = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _percent.dispose();
    for (final c in _priceCtl.values) {
      c.dispose();
    }
    super.dispose();
  }

  List<(String, String)> get _categories {
    final bySlug = <String, String>{for (final m in _menu) m.category: m.categoryLabel.isEmpty ? m.category : m.categoryLabel};
    return bySlug.entries.map((e) => (e.key, e.value)).toList()..sort((a, b) => a.$2.compareTo(b.$2));
  }

  TextEditingController _priceFor(String key) =>
      _priceCtl.putIfAbsent(key, () => TextEditingController(text: _f.specialPrices[key] ?? ''));

  Future<void> _save() async {
    _f.name = _name.text;
    _f.percent = _percent.text;
    final problem = hhFormProblem(_f, _menu);
    if (problem.isNotEmpty || _loading || _loadError != null) return;
    setState(() => _saving = true);
    try {
      await ref.read(restaurantRepoProvider).saveHappyHourOffer(
          id: widget.offer == null ? null : (widget.offer!['_id'] ?? '').toString(), body: hhPayload(_f));
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  // ── pickers ────────────────────────────────────────────────────────────────────────────────

  Future<void> _pickDate(bool start) async {
    final cur = DateTime.tryParse(start ? _f.startDate : _f.endDate) ?? DateTime.now();
    final d = await showDatePicker(
        context: context, initialDate: cur, firstDate: DateTime(2024), lastDate: DateTime(DateTime.now().year + 3));
    if (d == null) return;
    setState(() => start ? _f.startDate = dayStr(d) : _f.endDate = dayStr(d));
  }

  Future<void> _pickTime(int i, bool start) async {
    final s = _f.slots[i];
    final cur = start ? s.startTime : s.endTime;
    final p = cur.split(':');
    final t = await showTimePicker(
        context: context,
        initialTime: TimeOfDay(hour: int.tryParse(p.first) ?? 18, minute: p.length > 1 ? int.tryParse(p[1]) ?? 0 : 0));
    if (t == null) return;
    final v = '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
    setState(() => _f.slots[i] = start ? (startTime: v, endTime: s.endTime) : (startTime: s.startTime, endTime: v));
  }

  /// Searchable multi-select of items (or sizes) for one part of the offer. Items another part
  /// already holds are not offered (web isSizeTaken / takenByOthers).
  Future<void> _pickItems({
    required String slotKey,
    required List<HhVariant> choices,
    required List<String> selected,
    required ValueChanged<List<String>> onDone,
  }) async {
    final picked = {...selected};
    final q = TextEditingController();
    final byId = {for (final m in _menu) m.id: m};
    bool taken(String key) {
      final item = byId[hhItemIdOf(key)];
      return item != null && hhIsItemSizeTaken(_f, slotKey, item, key);
    }

    await showAppSheet<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        final text = q.text.trim().toLowerCase();
        final list = [
          for (final c in choices)
            if ((picked.contains(c.key) || !taken(c.key)) &&
                (text.isEmpty || c.name.toLowerCase().contains(text) || c.categoryLabel.toLowerCase().contains(text)))
              c
        ];
        return SafeArea(
          child: SizedBox(
            height: MediaQuery.sizeOf(ctx).height * 0.8,
            child: Column(children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                child: TextField(
                  controller: q,
                  autofocus: true,
                  onChanged: (_) => setS(() {}),
                  decoration: InputDecoration(hintText: tr('Search items'), prefixIcon: Icon(Icons.search_rounded)),
                ),
              ),
              Expanded(
                child: ListView.builder(
                  itemCount: list.length,
                  itemBuilder: (_, i) {
                    final c = list[i];
                    return CheckboxListTile(
                      dense: true,
                      value: picked.contains(c.key),
                      title: Text(c.name),
                      subtitle: Text('${c.categoryLabel} · ${inr(c.price)}', style: AppText.caption),
                      onChanged: (v) => setS(() => v == true ? picked.add(c.key) : picked.remove(c.key)),
                    );
                  },
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(12),
                child: FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: HhColors.start),
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: Text('Done (${picked.length})'),
                ),
              ),
            ]),
          ),
        );
      }),
    );
    onDone([...picked]);
  }

  // ── sections ───────────────────────────────────────────────────────────────────────────────

  Widget _section(String title, List<Widget> children, {String? hint}) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.lineSoft),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: AppText.title.copyWith(color: HhColors.end)),
          if (hint != null) Text(hint, style: AppText.caption),
          const SizedBox(height: 8),
          ...children,
        ]),
      );

  Widget _chips<T>(List<(T, String)> options, Set<T> selected, ValueChanged<T> onTap, {VoidCallback? onAll, bool? allOn}) =>
      Wrap(spacing: 6, runSpacing: 6, children: [
        if (onAll != null)
          FilterChip(
            label: const Text('All'),
            selected: allOn ?? false,
            selectedColor: HhColors.soft,
            onSelected: (_) => onAll(),
          ),
        for (final o in options)
          FilterChip(
            label: Text(o.$2),
            selected: selected.contains(o.$1),
            selectedColor: HhColors.soft,
            onSelected: (_) => onTap(o.$1),
          ),
      ]);

  void _toggle<T>(List<T> list, T v) => setState(() => list.contains(v) ? list.remove(v) : list.add(v));

  String _itemsSummary(List<String> keys) {
    if (keys.isEmpty) return 'No items picked';
    final names = {for (final v in hhSizeChoicesOf(_menu)) v.key: v.name};
    final variants = {for (final v in hhVariantsOf(_menu)) v.key: v.name};
    return keys.map((k) => names[k] ?? variants[k] ?? 'Item no longer on the menu').join(', ');
  }

  Widget _categoryPicker(List<String> selected) {
    final cats = _categories;
    return _chips<String>(cats, selected.toSet(), (c) => _toggle(selected, c),
        onAll: () => setState(() {
              final all = selected.length == cats.length;
              selected.clear();
              if (!all) selected.addAll(cats.map((c) => c.$1));
            }),
        allOn: cats.isNotEmpty && selected.length == cats.length);
  }

  List<Widget> _percentSection() => [
        TextField(
          controller: _percent,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          onChanged: (_) => setState(() => _f.percent = _percent.text),
          decoration: InputDecoration(labelText: tr('Discount %'), suffixText: '%'),
        ),
        const SizedBox(height: 10),
        const Text('Categories', style: AppText.label),
        const SizedBox(height: 4),
        _categoryPicker(_f.percentCategories),
        const SizedBox(height: 10),
        _itemsButton('percent', _f.percentItemIds, hhSizeChoicesOf(_menu)),
      ];

  Widget _itemsButton(String slotKey, List<String> keys, List<HhVariant> choices) =>
      Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        OutlinedButton.icon(
          icon: const Icon(Icons.playlist_add_check_rounded),
          label: Text('Individual items (${keys.length})'),
          onPressed: () => _pickItems(
              slotKey: slotKey,
              choices: choices,
              selected: keys,
              onDone: (v) => setState(() => keys
                ..clear()
                ..addAll(v))),
        ),
        const SizedBox(height: 4),
        Text(_itemsSummary(keys), style: AppText.caption, maxLines: 3, overflow: TextOverflow.ellipsis),
      ]);

  List<Widget> _specialSection() {
    final variants = {for (final v in hhVariantsOf(_menu)) v.key: v};
    return [
      _itemsButton('special-price', _f.variantKeys, hhVariantsOf(_menu)),
      const SizedBox(height: 8),
      for (final k in _f.variantKeys)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(children: [
            Expanded(
              flex: 3,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(variants[k]?.name ?? 'Item or size no longer on the menu', style: AppText.bodySm),
                Text('Actual ${inr(variants[k]?.price ?? 0)}', style: AppText.caption),
              ]),
            ),
            const SizedBox(width: 8),
            Expanded(
              flex: 2,
              child: TextField(
                controller: _priceFor(k),
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                onChanged: (v) => setState(() => _f.specialPrices[k] = v),
                decoration: InputDecoration(labelText: tr('Special ₹'), isDense: true),
              ),
            ),
            IconButton(
              tooltip: tr('Remove'),
              icon: const Icon(Icons.close_rounded, size: 18),
              onPressed: () => setState(() {
                _f.variantKeys.remove(k);
                _f.specialPrices.remove(k);
              }),
            ),
          ]),
        ),
    ];
  }

  List<Widget> _buyGetSection() => [
        for (var i = 0; i < _f.buyGroups.length; i++)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: HhColors.soft, borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                Text(_f.buyGroups.length > 1 ? 'Group ${i + 1}' : 'Buy X Get Y', style: AppText.title),
                const Spacer(),
                if (_f.buyGroups.length > 1)
                  IconButton(
                    tooltip: tr('Remove group'),
                    icon: const Icon(Icons.close_rounded, size: 18),
                    onPressed: () => setState(() => _f.buyGroups.removeAt(i)),
                  ),
              ]),
              Row(children: [
                Expanded(child: _qty('Buy', _f.buyGroups[i].buyQty, (v) => _f.buyGroups[i].buyQty = v)),
                const SizedBox(width: 10),
                Expanded(child: _qty('Get free', _f.buyGroups[i].getQty, (v) => _f.buyGroups[i].getQty = v)),
              ]),
              const SizedBox(height: 8),
              const Text('Categories', style: AppText.label),
              const SizedBox(height: 4),
              _categoryPicker(_f.buyGroups[i].categories),
              const SizedBox(height: 8),
              _itemsButton('group-$i', _f.buyGroups[i].itemIds, hhSizeChoicesOf(_menu)),
            ]),
          ),
        TextButton.icon(
          onPressed: () => setState(() => _f.buyGroups.add(HhBuyGroup())),
          icon: const Icon(Icons.add_rounded),
          label: const Text('Add group'),
        ),
      ];

  Widget _qty(String label, String value, ValueChanged<String> set) => Row(children: [
        Text(label, style: AppText.bodySm),
        const Spacer(),
        IconButton(
          visualDensity: VisualDensity.compact,
          onPressed: (int.tryParse(value) ?? 1) <= 1 ? null : () => setState(() => set('${(int.tryParse(value) ?? 1) - 1}')),
          icon: const Icon(Icons.remove_circle_outline_rounded),
        ),
        Text(value, style: const TextStyle(fontWeight: FontWeight.w800)),
        IconButton(
          visualDensity: VisualDensity.compact,
          onPressed: () => setState(() => set('${(int.tryParse(value) ?? 1) + 1}')),
          icon: const Icon(Icons.add_circle_outline_rounded),
        ),
      ]);

  /// One choice of a single-choice group (web choice cards).
  Widget _choice(bool on, String title, String subtitle, VoidCallback onTap) => ListTile(
        dense: true,
        contentPadding: EdgeInsets.zero,
        onTap: onTap,
        leading: Icon(on ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
            color: on ? HhColors.start : AppColors.muted),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text(subtitle, style: AppText.caption),
      );

  @override
  Widget build(BuildContext context) {
    _f.name = _name.text;
    _f.percent = _percent.text;
    final problem = _loading ? '' : hhFormProblem(_f, _menu);
    final allDays = _f.days.length == 7;
    final allChannels = _channels.isNotEmpty && _channels.every((c) => _f.channels.contains(c.$1));
    final savedRuleOff = widget.offer != null &&
        !_timingModes.contains((widget.offer!['timingMode'] ?? 'kot').toString());
    return SafeArea(
      child: Column(children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 14, 8, 14),
          decoration: const BoxDecoration(gradient: HhColors.gradient),
          child: Row(children: [
            const Icon(Icons.schedule_rounded, color: Colors.white),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(widget.offer == null ? 'Add Offer' : 'Edit Offer',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white)),
                const Text('Happy Hour', style: TextStyle(fontSize: 12, color: Colors.white70)),
              ]),
            ),
            IconButton(
              icon: const Icon(Icons.close_rounded, color: Colors.white),
              onPressed: () => Navigator.of(context).pop(false),
            ),
          ]),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _loadError != null
                  ? Center(
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        Text(_loadError!, textAlign: TextAlign.center),
                        TextButton(onPressed: _loadOptions, child: const Text('Retry')),
                      ]),
                    )
                  : ListView(
                      controller: widget.scroll,
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                      children: [
                        _section('Offer', [
                          TextField(
                            controller: _name,
                            onChanged: (_) => setState(() {}),
                            decoration: InputDecoration(labelText: tr('Offer name *')),
                          ),
                          const SizedBox(height: 10),
                          Row(children: [
                            Expanded(
                                child: OutlinedButton(
                                    onPressed: () => _pickDate(true), child: Text('From ${_f.startDate}'))),
                            const SizedBox(width: 8),
                            Expanded(
                                child: OutlinedButton(onPressed: () => _pickDate(false), child: Text('To ${_f.endDate}'))),
                          ]),
                        ]),
                        _section('Days', [
                          _chips<int>([for (var d = 0; d < 7; d++) (d, hhDayLabels[d])], _f.days.toSet(),
                              (d) => setState(() {
                                    _f.days.contains(d) ? _f.days.remove(d) : _f.days.add(d);
                                    _f.days.sort();
                                  }),
                              onAll: () => setState(() => _f.days = allDays ? [] : [...hhAllDays]), allOn: allDays),
                        ]),
                        _section('Time', [
                          for (var i = 0; i < _f.slots.length; i++)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: Row(children: [
                                Expanded(
                                  child: OutlinedButton(
                                    onPressed: () => _pickTime(i, true),
                                    child: Text(_f.slots[i].startTime.isEmpty ? 'Start' : _f.slots[i].startTime),
                                  ),
                                ),
                                const Padding(padding: EdgeInsets.symmetric(horizontal: 6), child: Text('to')),
                                Expanded(
                                  child: OutlinedButton(
                                    onPressed: () => _pickTime(i, false),
                                    child: Text(_f.slots[i].endTime.isEmpty ? 'End' : _f.slots[i].endTime),
                                  ),
                                ),
                                IconButton(
                                  tooltip: tr('Remove slot'),
                                  onPressed: _f.slots.length <= 1 ? null : () => setState(() => _f.slots.removeAt(i)),
                                  icon: const Icon(Icons.close_rounded, size: 18),
                                ),
                              ]),
                            ),
                          TextButton.icon(
                            onPressed: () => setState(() => _f.slots.add((startTime: '', endTime: ''))),
                            icon: const Icon(Icons.add_rounded),
                            label: const Text('Add time slot'),
                          ),
                          const Text('A slot may run past midnight (e.g. 22:00 to 01:00).', style: AppText.caption),
                        ]),
                        _section('Where it applies', [
                          _chips<String>(_channels, _f.channels.toSet(), (c) => _toggle(_f.channels, c),
                              onAll: () => setState(() {
                                    _f.channels.clear();
                                    if (!allChannels) _f.channels.addAll(_channels.map((c) => c.$1));
                                  }),
                              allOn: allChannels),
                        ]),
                        _section('Offer type', [
                          _chips<String>(hhOfferTypes, _f.offerTypes.toSet(), (t) => _toggle(_f.offerTypes, t)),
                          if (hhOverlappingItems(_f, _menu).isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Text('An item is in two types — it gets every discount.',
                                  style: AppText.caption.copyWith(color: AppColors.warningDark)),
                            ),
                        ], hint: 'Each type has its own items; one offer can run all three.'),
                        if (_f.has('percent')) _section('% Off', _percentSection()),
                        if (_f.has('special-price'))
                          _section('Special Price', _specialSection(),
                              hint: 'A price per item or size, below its actual price.'),
                        if (_f.has('buy-get'))
                          _section('Buy X Get Y', _buyGetSection(),
                              hint: 'Same item only. Staff add each earned free unit with "Add Free".'),
                        _section('Time rule', [
                          if (savedRuleOff)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: Text('The rule this offer was saved with is switched off. Pick another.',
                                  style: AppText.caption.copyWith(color: AppColors.warningDark)),
                            ),
                          for (final m in _timingModes)
                            _choice(m == _f.timingMode, hhTimingLabels[m]!, hhTimingHelp[m]!,
                                () => setState(() => _f.timingMode = m)),
                          if (_f.timingMode == 'bill-time') ...[
                            const Divider(),
                            const Text('Bill time is', style: AppText.label),
                            _choice(_f.billTimeAt == 'print', 'First bill print',
                                'The price then stays, even if payment is later.',
                                () => setState(() => _f.billTimeAt = 'print')),
                            _choice(_f.billTimeAt == 'payment', 'Payment time',
                                'The offer must still be running when the bill is paid.',
                                () => setState(() => _f.billTimeAt = 'payment')),
                          ],
                        ]),
                      ],
                    ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: AppColors.line))),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (problem.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Text(problem, style: AppText.caption.copyWith(color: AppColors.warningDark)),
              ),
            Row(children: [
              TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Cancel')),
              const Spacer(),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: HhColors.start, minimumSize: const Size(120, 46)),
                onPressed: problem.isNotEmpty || _saving || _loading ? null : _save,
                child: Text(_saving ? 'Saving…' : 'Save'),
              ),
            ]),
          ]),
        ),
      ]),
    );
  }
}
