import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/states.dart';
import '../menu_state.dart';

/// Bill Sections (web BillSectionsDialog, Tenant.sectionBillEnabled): the sections of the
/// Section-wise Bill (Drinks, Food, …), each with its order and the menu categories it holds. Tax is
/// not set here — it comes from each item's real tax. Reprints use the current setup.
class BillSectionsScreen extends ConsumerStatefulWidget {
  const BillSectionsScreen({super.key});

  @override
  ConsumerState<BillSectionsScreen> createState() => _BillSectionsScreenState();
}

class _BillSectionsScreenState extends ConsumerState<BillSectionsScreen> {
  List<Map<String, dynamic>> _rows = [];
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
      final r = await ref.read(restaurantRepoProvider).billSections();
      r.sort((a, b) => toDouble(a['sortOrder']).compareTo(toDouble(b['sortOrder'])));
      if (mounted) setState(() => _rows = r);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  /// Menu categories (slug → label) — a category belongs to one section only.
  Map<String, String> get _categories {
    final out = <String, String>{};
    for (final m in ref.read(menuProvider).items) {
      if (m.category.isNotEmpty) out[m.category] = m.categoryLabel.isEmpty ? m.category : m.categoryLabel;
    }
    return out;
  }

  Future<void> _edit([Map<String, dynamic>? s]) async {
    final name = TextEditingController(text: (s?['name'] ?? '').toString());
    final order = TextEditingController(text: s == null ? '${_rows.length + 1}' : numQty(toDouble(s['sortOrder'])));
    final picked = <String>{for (final c in (s?['categories'] as List? ?? const [])) c.toString()};
    final takenElsewhere = <String>{
      for (final r in _rows)
        if (r['_id'] != s?['_id'])
          for (final c in (r['categories'] as List? ?? const [])) c.toString()
    };
    final cats = _categories;
    String? err;
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.viewInsetsOf(ctx).bottom + 20),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(s == null ? 'Add Bill Section' : 'Edit Bill Section', style: AppText.h2),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(
                    flex: 3,
                    child: TextField(controller: name, decoration: const InputDecoration(labelText: 'Section name * (e.g. Drinks)'))),
                const SizedBox(width: 10),
                Expanded(
                    child: TextField(
                        controller: order, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Order'))),
              ]),
              const SizedBox(height: 12),
              const Text('Categories in this section', style: AppText.label),
              const SizedBox(height: 6),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final e in cats.entries)
                  FilterChip(
                    label: Text(e.value + (takenElsewhere.contains(e.key) ? ' (in another section)' : '')),
                    selected: picked.contains(e.key),
                    onSelected: takenElsewhere.contains(e.key) && !picked.contains(e.key)
                        ? null
                        : (v) => setS(() => v ? picked.add(e.key) : picked.remove(e.key)),
                  ),
              ]),
              if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(err!, style: const TextStyle(color: AppColors.error))),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () async {
                  if (name.text.trim().isEmpty) {
                    setS(() => err = 'Enter a section name');
                    return;
                  }
                  try {
                    await ref.read(restaurantRepoProvider).saveBillSection(
                        id: s?['_id']?.toString(),
                        body: {'name': name.text.trim(), 'sortOrder': int.tryParse(order.text) ?? 0, 'categories': picked.toList()});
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
    if (saved == true) _load();
  }

  Future<void> _delete(Map<String, dynamic> s) async {
    final ok = await confirmDialog(context,
        title: 'Delete section?', message: '"${s['name']}" will be removed. Its categories print with the others.', confirmLabel: 'Delete', danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteBillSection(s['_id'].toString());
      _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cats = _categories;
    return Scaffold(
      appBar: AppBar(title: const Text('Bill Sections')),
      floatingActionButton:
          FloatingActionButton.extended(onPressed: () => _edit(), icon: const Icon(Icons.add_rounded), label: const Text('Add Section')),
      body: _loading && _rows.isEmpty
          ? const ListSkeleton()
          : _error != null && _rows.isEmpty
              ? ErrorState(message: _error!, onRefresh: _load)
              : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 90), children: [
                  const Text(
                      'The Section-wise Bill groups the items into these sections, each with its own gross, discount, tax and total. '
                      'With two or more sections, each section is rounded on its own.',
                      style: AppText.caption),
                  const SizedBox(height: 10),
                  if (_rows.isEmpty) const EmptyState(icon: Icons.view_agenda_outlined, title: 'No sections yet'),
                  for (final s in _rows)
                    Card(
                      child: ListTile(
                        title: Text('${numQty(toDouble(s['sortOrder']))}. ${s['name']}', style: AppText.title),
                        subtitle: Text(
                            [for (final c in (s['categories'] as List? ?? const [])) cats[c.toString()] ?? c.toString()].join(', ').isEmpty
                                ? 'No categories'
                                : [for (final c in (s['categories'] as List? ?? const [])) cats[c.toString()] ?? c.toString()].join(', '),
                            style: AppText.caption),
                        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                          IconButton(icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(s)),
                          IconButton(icon: const Icon(Icons.delete_outline_rounded, color: AppColors.error), onPressed: () => _delete(s)),
                        ]),
                      ),
                    ),
                ]),
    );
  }
}
