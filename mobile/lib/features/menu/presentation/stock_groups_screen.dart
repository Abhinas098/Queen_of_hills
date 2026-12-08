import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../menu_state.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Web Menu → **Stock Groups** dialog (Menu.jsx): HSN + GST/VAT % groups shared by every menu item
/// assigned to them. Effective-dated rates — a new rate is APPENDED to `rateHistory` (the server
/// replaces the array on update, so the full history must always be sent back; old bills keep the
/// rate in force on their own date). Actions: add group, edit name/HSN/tax type (+ optional new
/// rate), "New Rate", rate history, delete, and "Load from existing menu categories".
class StockGroupsScreen extends ConsumerStatefulWidget {
  const StockGroupsScreen({super.key});

  @override
  ConsumerState<StockGroupsScreen> createState() => _StockGroupsScreenState();
}

class _StockGroupsScreenState extends ConsumerState<StockGroupsScreen> {
  List<Map<String, dynamic>> _groups = [];
  bool _loading = true;
  String? _error;
  String? _expanded;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final g = await ref.read(restaurantRepoProvider).stockGroups();
      if (mounted) setState(() => _groups = g);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _id(Map<String, dynamic> g) => (g['_id'] ?? g['id'] ?? '').toString();

  List<Map<String, dynamic>> _history(Map<String, dynamic> g) => [
        for (final r in (g['rateHistory'] as List? ?? const []))
          if (r is Map) Map<String, dynamic>.from(r)
      ];

  /// Rate in force today (latest entry whose effectiveFrom is not in the future).
  Map<String, dynamic>? _current(Map<String, dynamic> g) {
    final now = DateTime.now();
    Map<String, dynamic>? best;
    DateTime? bestAt;
    for (final r in _history(g)) {
      final at = DateTime.tryParse((r['effectiveFrom'] ?? '').toString());
      if (at == null || at.isAfter(now)) continue;
      if (bestAt == null || at.isAfter(bestAt)) {
        best = r;
        bestAt = at;
      }
    }
    return best;
  }

  String _day(dynamic v) {
    final s = (v ?? '').toString();
    final d = DateTime.tryParse(s);
    return d == null ? s : fmtDateTime(dayStr(d.toLocal()));
  }

  /// Sends the FULL history back (server replaces it) — existing entries keep their original
  /// fields; only `rate` + `effectiveFrom` of the new one are added.
  List<Map<String, dynamic>> _appended(Map<String, dynamic> g, double rate, String from) => [
        for (final r in _history(g)) {'rate': r['rate'], 'effectiveFrom': r['effectiveFrom']},
        {'rate': rate, 'effectiveFrom': from},
      ];

  Future<void> _run(Future<void> Function() action, String ok) async {
    try {
      await action();
      if (mounted) showAppSnack(context, ok);
      await _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  // ── add / edit ─────────────────────────────────────────────────────────────

  Future<void> _editor({Map<String, dynamic>? group}) async {
    final editing = group != null;
    final name = TextEditingController(text: (group?['name'] ?? '').toString());
    final hsn = TextEditingController(text: (group?['hsn'] ?? '').toString());
    final rate = TextEditingController();
    final from = TextEditingController(text: dayStr(DateTime.now()));
    var taxType = (group?['taxType'] ?? 'GST').toString().toUpperCase() == 'VAT' ? 'VAT' : 'GST';
    String? error;
    final cur = group == null ? null : _current(group);

    final saved = await showAppSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(editing ? 'Edit stock group' : 'Add stock group', style: AppText.h2, textAlign: TextAlign.center),
              const Text('HSN + GST/VAT % shared by every item assigned to the group',
                  style: AppText.caption, textAlign: TextAlign.center),
              const SizedBox(height: 14),
              TextField(
                  controller: name,
                  textCapitalization: TextCapitalization.words,
                  decoration: InputDecoration(labelText: tr('Group name * (e.g. Beverage)'))),
              const SizedBox(height: 10),
              Row(children: [
                Expanded(
                  flex: 3,
                  child: TextField(controller: hsn, decoration: InputDecoration(labelText: tr('HSN (e.g. 2202)'))),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 2,
                  child: DropdownButtonFormField<String>(
                    initialValue: taxType,
                    decoration: InputDecoration(labelText: tr('Tax')),
                    items: const [
                      DropdownMenuItem(value: 'GST', child: Text('GST')),
                      DropdownMenuItem(value: 'VAT', child: Text('VAT')),
                    ],
                    onChanged: (v) => setS(() => taxType = v ?? 'GST'),
                  ),
                ),
              ]),
              const SizedBox(height: 10),
              if (editing)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                      '${cur != null ? 'Current rate: ${cur['rate']}%. ' : 'No rate set yet. '}'
                      'Leave the rate blank to only change name / HSN / type, or type a new rate to add one.',
                      style: AppText.caption),
                ),
              Row(children: [
                Expanded(
                  child: TextField(
                    controller: rate,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: InputDecoration(labelText: tr(editing ? 'New Rate %' : 'Rate % *')),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: from,
                    readOnly: true,
                    decoration: InputDecoration(labelText: tr('Effective from'), suffixIcon: Icon(Icons.calendar_month_rounded)),
                    onTap: () async {
                      final d = await showDatePicker(
                          context: ctx,
                          initialDate: DateTime.tryParse(from.text) ?? DateTime.now(),
                          firstDate: DateTime(2017),
                          lastDate: DateTime.now().add(const Duration(days: 730)));
                      if (d != null) setS(() => from.text = dayStr(d));
                    },
                  ),
                ),
              ]),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Text(error!, style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
                ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () {
                  final r = double.tryParse(rate.text.trim());
                  final rateTyped = rate.text.trim().isNotEmpty;
                  if (name.text.trim().isEmpty) return setS(() => error = 'Group name is required.');
                  if (rateTyped && (r == null || r < 0 || r > 100)) {
                    return setS(() => error = 'Rate must be between 0 and 100.');
                  }
                  if (!editing && !rateTyped) return setS(() => error = 'Rate % is required.');
                  if (rateTyped && from.text.trim().isEmpty) return setS(() => error = 'Pick the effective-from date.');
                  Navigator.of(ctx).pop(true);
                },
                child: Text(editing ? 'Save' : 'Add group'),
              ),
            ]),
          ),
        ),
      ),
    );
    if (saved != true) return;
    final r = double.tryParse(rate.text.trim());
    final repo = ref.read(restaurantRepoProvider);
    if (!editing) {
      await _run(
          () => repo.saveStockGroup(body: {
                'name': name.text.trim(),
                'hsn': hsn.text.trim(),
                'taxType': taxType,
                'rateHistory': [
                  {'rate': r, 'effectiveFrom': from.text.trim()}
                ],
              }),
          '"${name.text.trim()}" stock group added');
    } else {
      await _run(
          () => repo.saveStockGroup(id: _id(group), body: {
                'name': name.text.trim(),
                'hsn': hsn.text.trim(),
                'taxType': taxType,
                if (r != null) 'rateHistory': _appended(group, r, from.text.trim()),
              }),
          r != null ? 'Stock group updated, new rate $r% effective ${from.text.trim()}' : 'Stock group updated');
    }
  }

  Future<void> _newRate(Map<String, dynamic> group) async {
    final rate = TextEditingController();
    final from = TextEditingController(text: dayStr(DateTime.now()));
    String? error;
    final ok = await showAppSheet<bool>(
      scrollable: true,
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('New rate — ${group['name']}', style: AppText.h2, textAlign: TextAlign.center),
            const Text('Old bills keep their own date\'s rate', style: AppText.caption, textAlign: TextAlign.center),
            const SizedBox(height: 14),
            Row(children: [
              Expanded(
                child: TextField(
                  controller: rate,
                  autofocus: true,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(labelText: tr('Rate % *')),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: from,
                  readOnly: true,
                  decoration: InputDecoration(labelText: tr('Effective from'), suffixIcon: Icon(Icons.calendar_month_rounded)),
                  onTap: () async {
                    final d = await showDatePicker(
                        context: ctx,
                        initialDate: DateTime.tryParse(from.text) ?? DateTime.now(),
                        firstDate: DateTime(2017),
                        lastDate: DateTime.now().add(const Duration(days: 730)));
                    if (d != null) setS(() => from.text = dayStr(d));
                  },
                ),
              ),
            ]),
            if (error != null)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Text(error!, style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
              ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () {
                final r = double.tryParse(rate.text.trim());
                if (r == null || r < 0 || r > 100) return setS(() => error = 'Rate must be between 0 and 100.');
                Navigator.of(ctx).pop(true);
              },
              child: const Text('Save rate'),
            ),
          ]),
        ),
      ),
    );
    if (ok != true) return;
    final r = double.parse(rate.text.trim());
    await _run(
        () => ref
            .read(restaurantRepoProvider)
            .saveStockGroup(id: _id(group), body: {'rateHistory': _appended(group, r, from.text.trim())}),
        'New rate added, effective ${from.text.trim()}');
  }

  Future<void> _delete(Map<String, dynamic> g) async {
    final ok = await confirmDialog(context,
        title: 'Delete "${g['name']}"?',
        message: 'Items assigned to this group fall back to their manual HSN.',
        confirmLabel: 'Delete',
        danger: true);
    if (!ok) return;
    await _run(() => ref.read(restaurantRepoProvider).deleteStockGroup(_id(g)), '"${g['name']}" stock group removed');
  }

  // ── load from menu categories ────────────────────────────────────────────

  Future<void> _loadFromCategories() async {
    final items = ref.read(menuProvider).items;
    final existing = {for (final g in _groups) (g['name'] ?? '').toString().trim().toLowerCase()};
    final seen = <String, String>{};
    for (final m in items) {
      final label = m.categoryLabel.trim();
      if (label.isEmpty) continue;
      final key = label.toLowerCase();
      if (existing.contains(key)) continue;
      seen.putIfAbsent(key, () => label);
    }
    final labels = seen.values.toList()..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    if (labels.isEmpty) {
      showAppSnack(context, 'Every menu category already has a stock group.');
      return;
    }
    final picked = <String>{};
    final go = await showAppSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => SizedBox(
          height: MediaQuery.of(ctx).size.height * 0.7,
          child: Column(children: [
            const Text('Load from menu categories', style: AppText.h2),
            const Padding(
              padding: EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: Text('Creates one group per category — add HSN / rate to each afterwards.',
                  style: AppText.caption, textAlign: TextAlign.center),
            ),
            Expanded(
              child: ListView(children: [
                for (final l in labels)
                  CheckboxListTile(
                    value: picked.contains(l),
                    title: Text(l),
                    onChanged: (v) => setS(() => v == true ? picked.add(l) : picked.remove(l)),
                  ),
              ]),
            ),
            SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                child: SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: picked.isEmpty ? null : () => Navigator.of(ctx).pop(true),
                    child: Text('Create ${picked.length} group${picked.length == 1 ? '' : 's'}'),
                  ),
                ),
              ),
            ),
          ]),
        ),
      ),
    );
    if (go != true) return;
    final repo = ref.read(restaurantRepoProvider);
    await _run(() async {
      for (final l in picked) {
        await repo.saveStockGroup(body: {'name': l, 'hsn': '', 'taxType': 'GST', 'rateHistory': const []});
      }
    }, '${picked.length} stock group(s) created — add HSN/rate to each');
  }

  // ── UI ─────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final canEdit = user == null ? true : user.can(Permits.menuManagement);
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: const Text('Stock Groups'),
        actions: [
          if (canEdit)
            IconButton(
                tooltip: tr('Load from menu categories'),
                icon: const Icon(Icons.playlist_add_rounded),
                onPressed: _loadFromCategories),
        ],
      ),
      floatingActionButton:
          canEdit ? FloatingActionButton.extended(onPressed: () => _editor(), icon: const Icon(Icons.add_rounded), label: const Text('Add group')) : null,
      body: _loading
          ? const ListSkeleton()
          : _error != null
              ? ErrorState(message: _error!, onRefresh: _load)
              : _groups.isEmpty
                  ? const EmptyState(
                      icon: Icons.local_offer_rounded,
                      title: 'No stock groups yet',
                      subtitle: 'Add one (e.g. "Beverage", "Bar") or load from your menu categories.')
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                        itemCount: _groups.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (_, i) => _card(_groups[i], canEdit),
                      ),
                    ),
    );
  }

  Widget _card(Map<String, dynamic> g, bool canEdit) {
    final cur = _current(g);
    final hist = _history(g)..sort((a, b) => (b['effectiveFrom'] ?? '').toString().compareTo((a['effectiveFrom'] ?? '').toString()));
    final id = _id(g);
    final open = _expanded == id;
    final curAt = cur?['effectiveFrom']?.toString();
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.lineSoft),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text((g['name'] ?? '').toString(), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
              const SizedBox(height: 2),
              Text(
                  'HSN ${(g['hsn'] ?? '').toString().isEmpty ? '—' : g['hsn']} · ${(g['taxType'] ?? 'GST')}'
                  '${cur != null ? ' · ${cur['rate']}% (current)' : ' · no rate yet'}',
                  style: AppText.caption),
            ]),
          ),
          if (canEdit) ...[
            IconButton(tooltip: tr('Edit'), icon: const Icon(Icons.edit_outlined, size: 20), onPressed: () => _editor(group: g)),
            IconButton(
                tooltip: tr('Delete'),
                icon: const Icon(Icons.delete_outline_rounded, size: 20, color: AppColors.error),
                onPressed: () => _delete(g)),
          ],
        ]),
        Wrap(spacing: 4, children: [
          if (hist.isNotEmpty)
            TextButton.icon(
              onPressed: () => setState(() => _expanded = open ? null : id),
              icon: const Icon(Icons.history_rounded, size: 16),
              label: Text('Rate history (${hist.length})'),
            ),
          if (canEdit) TextButton.icon(onPressed: () => _newRate(g), icon: const Icon(Icons.add_rounded, size: 16), label: const Text('New rate')),
        ]),
        if (open) ...[
          const Divider(height: 14),
          for (final e in hist)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(children: [
                Text('${e['rate']}%',
                    style: TextStyle(fontWeight: e['effectiveFrom']?.toString() == curAt ? FontWeight.w800 : FontWeight.w500)),
                const Spacer(),
                Flexible(
                  child: Text(
                      'from ${_day(e['effectiveFrom'])}${e['effectiveFrom']?.toString() == curAt ? ' (current)' : ''}'
                      '${e['changedBy'] is Map && (e['changedBy']['name'] ?? '').toString().isNotEmpty ? ' · by ${e['changedBy']['name']}' : ''}',
                      style: AppText.caption,
                      textAlign: TextAlign.right),
                ),
              ]),
            ),
        ],
      ]),
    );
  }
}
