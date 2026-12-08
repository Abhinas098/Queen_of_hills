import '../../../core/i18n/material.dart';

import '../../../core/theme/app_text.dart';

/// Pick several by tapping (waiters for a table, tables for a waiter).
class AssignChips extends StatelessWidget {
  final List<({String id, String label})> options;
  final Set<String> selected;
  final ValueChanged<Set<String>> onChanged;
  final String empty;

  const AssignChips({super.key, required this.options, required this.selected, required this.onChanged, required this.empty});

  @override
  Widget build(BuildContext context) {
    if (options.isEmpty) return Text(empty, style: AppText.caption);
    return Wrap(spacing: 8, runSpacing: 4, children: [
      for (final o in options)
        FilterChip(
          label: Text(o.label),
          selected: selected.contains(o.id),
          onSelected: (on) => onChanged(on ? {...selected, o.id} : selected.difference({o.id})),
        ),
    ]);
  }
}
