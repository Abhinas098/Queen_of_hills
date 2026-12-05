import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';
import 'mobile_ui.dart';
import 'app_sheet.dart';

/// One filter section of the filter sheet ("Status", "Area", "Seats"…).
///
/// Pages keep their own state; a group only describes what to show and how to change it, so it is
/// rebuilt (through [SearchFilterBar.groupsBuilder]) every time something changes — that is what
/// keeps the live counts in the sheet honest.
class FilterGroup {
  final String id;
  final String title;
  final IconData? icon;

  /// First option is the "no filter" value (All / Any) unless [multi].
  final List<FilterPillItem<String>> options;

  /// Selected values. A single-choice group holds one value; a [multi] group any number
  /// (empty = no filter).
  final Set<String> selected;
  final bool multi;

  /// Tap on an option: single → select it; multi → toggle it.
  final ValueChanged<String> onSelect;

  /// Back to "no filter" (the little × on an active-filter chip).
  final VoidCallback onClear;

  /// Long-press on an option (e.g. managers delete an area). May be async; the sheet refreshes after.
  final Future<void> Function(String value)? onLongPress;

  /// Small helper line under the section title.
  final String? hint;

  const FilterGroup({
    required this.id,
    required this.title,
    required this.options,
    required this.selected,
    required this.onSelect,
    required this.onClear,
    this.icon,
    this.multi = false,
    this.onLongPress,
    this.hint,
  });

  String get _default => options.isEmpty ? '' : options.first.value;

  /// Values currently narrowing the list (the "All"/"Any" default doesn't count).
  List<String> get activeValues => multi
      ? [for (final o in options) if (selected.contains(o.value)) o.value]
      : [for (final v in selected) if (v != _default && v.isNotEmpty) v];

  int get activeCount => activeValues.length;

  String labelOf(String value) {
    for (final o in options) {
      if (o.value == value) return o.label;
    }
    return value;
  }

  FilterPillItem<String>? optionOf(String value) {
    for (final o in options) {
      if (o.value == value) return o;
    }
    return null;
  }
}

int activeFilterCount(List<FilterGroup> groups) =>
    groups.fold(0, (s, g) => s + g.activeCount);

/// The square filter button that sits to the right of the search field. Shows a count bubble when
/// filters are on (and turns ember), like the Zomato filter button.
class FilterButton extends StatelessWidget {
  final int activeCount;
  final VoidCallback onTap;
  const FilterButton({super.key, required this.activeCount, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final on = activeCount > 0;
    return Semantics(
      button: true,
      label: on ? 'Filters, $activeCount active' : 'Filters',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: SizedBox(
          width: 48,
          height: 48,
          child: Stack(clipBehavior: Clip.none, children: [
            // Same white card as the search field beside it; filters being on only tints the edge and
            // the icon and adds the count — it never turns into a heavy orange block.
            AnimatedContainer(
              duration: AppSpacing.fast,
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                border: Border.all(color: on ? AppColors.primary.withValues(alpha: 0.5) : AppColors.lineSoft),
                boxShadow: [
                  BoxShadow(
                      color: (on ? AppColors.primary : AppColors.shadow).withValues(alpha: on ? 0.10 : 0.04),
                      blurRadius: 10,
                      offset: const Offset(0, 3)),
                ],
              ),
              child: Icon(Icons.tune_rounded, size: 22, color: on ? AppColors.primary : AppColors.ink),
            ),
            if (on)
              Positioned(
                top: -6,
                right: -6,
                child: Container(
                  constraints: const BoxConstraints(minWidth: 20),
                  height: 20,
                  padding: const EdgeInsets.symmetric(horizontal: 5),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    gradient: AppColors.emberGradient,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.canvas, width: 2),
                  ),
                  child: Text('$activeCount',
                      style: const TextStyle(
                          fontSize: 10.5,
                          height: 1,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                          fontFeatures: [FontFeature.tabularFigures()])),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}

/// Search field + filter button in one row, with the active filters listed under it as removable
/// chips — the single header every list screen uses.
class SearchFilterBar extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String>? onChanged;

  /// Must read the page's CURRENT state each time it is called (it is re-run while the sheet is
  /// open so the counts follow the selection).
  final List<FilterGroup> Function() groupsBuilder;

  /// Text of the sheet's confirm button, e.g. "Show 12 tables".
  final String Function() resultLabel;
  final String sheetTitle;
  final EdgeInsetsGeometry padding;

  /// Extra "clear everything" work beyond resetting each group (rarely needed).
  final VoidCallback? onClearAll;

  /// One more button between the search field and the filter button.
  final Widget? trailing;
  const SearchFilterBar({
    super.key,
    required this.controller,
    required this.hint,
    required this.groupsBuilder,
    required this.resultLabel,
    this.onChanged,
    this.sheetTitle = 'Filters',
    this.padding = const EdgeInsets.fromLTRB(16, 4, 16, 2),
    this.onClearAll,
    this.trailing,
  });

  void _clearAll(List<FilterGroup> groups) {
    for (final g in groups) {
      if (g.activeCount > 0) g.onClear();
    }
    onClearAll?.call();
  }

  @override
  Widget build(BuildContext context) {
    final groups = groupsBuilder();
    final active = activeFilterCount(groups);
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Padding(
        padding: padding,
        child: Row(children: [
          Expanded(child: MobileSearchBar(controller: controller, hint: hint, onChanged: onChanged)),
          if (trailing != null) ...[const SizedBox(width: 8), trailing!],
          const SizedBox(width: 10),
          FilterButton(
            activeCount: active,
            onTap: () => showFilterSheet(context,
                title: sheetTitle,
                groupsBuilder: groupsBuilder,
                resultLabel: resultLabel,
                onClearAll: onClearAll),
          ),
        ]),
      ),
      AnimatedSize(
        duration: AppSpacing.normal,
        curve: AppSpacing.easeOut,
        alignment: Alignment.topCenter,
        child: active == 0
            ? const SizedBox(width: double.infinity)
            : ActiveFilterStrip(groups: groups, onClearAll: () => _clearAll(groups)),
      ),
    ]);
  }
}

/// Removable chips for every filter that is on, plus "Clear all".
class ActiveFilterStrip extends StatelessWidget {
  final List<FilterGroup> groups;
  final VoidCallback onClearAll;
  const ActiveFilterStrip({super.key, required this.groups, required this.onClearAll});

  @override
  Widget build(BuildContext context) {
    final chips = <Widget>[];
    for (final g in groups) {
      for (final v in g.activeValues) {
        final o = g.optionOf(v);
        chips.add(_ActiveChip(
          label: g.labelOf(v),
          dot: o?.dot,
          onRemove: () {
            HapticFeedback.selectionClick();
            g.multi ? g.onSelect(v) : g.onClear();
          },
        ));
      }
    }
    return TextScaleCap(
      child: SizedBox(
        height: 42,
        child: ListView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 4),
          children: [
            for (final c in chips) Padding(padding: const EdgeInsets.only(right: 8), child: c),
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                HapticFeedback.selectionClick();
                onClearAll();
              },
              child: const Padding(
                padding: EdgeInsets.symmetric(horizontal: 6),
                child: Center(
                  child: Text('Clear all',
                      style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.primaryDeep)),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ActiveChip extends StatelessWidget {
  final String label;
  final Color? dot;
  final VoidCallback onRemove;
  const _ActiveChip({required this.label, required this.onRemove, this.dot});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onRemove,
      child: Container(
        height: 30,
        padding: const EdgeInsets.fromLTRB(11, 0, 7, 0),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(AppSpacing.radiusFull),
          border: Border.all(color: AppColors.line),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (dot != null) ...[
            Container(width: 7, height: 7, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
            const SizedBox(width: 6),
          ],
          Text(label,
              maxLines: 1,
              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: AppColors.ink)),
          const SizedBox(width: 4),
          const Icon(Icons.close_rounded, size: 15, color: AppColors.muted),
        ]),
      ),
    );
  }
}

/// Bottom sheet with every filter group — chips carry live counts, "Clear all" resets, and the
/// confirm button tells how many results are showing.
Future<void> showFilterSheet(
  BuildContext context, {
  required String title,
  required List<FilterGroup> Function() groupsBuilder,
  required String Function() resultLabel,
  VoidCallback? onClearAll,
}) {
  return showAppSheet<void>(
    context: context,
    showDragHandle: true,
    backgroundColor: AppColors.cream,
    builder: (_) => _FilterSheet(
      title: title,
      groupsBuilder: groupsBuilder,
      resultLabel: resultLabel,
      onClearAll: onClearAll,
    ),
  );
}

class _FilterSheet extends StatefulWidget {
  final String title;
  final List<FilterGroup> Function() groupsBuilder;
  final String Function() resultLabel;
  final VoidCallback? onClearAll;
  const _FilterSheet(
      {required this.title, required this.groupsBuilder, required this.resultLabel, this.onClearAll});

  @override
  State<_FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<_FilterSheet> {
  @override
  Widget build(BuildContext context) {
    // Re-read the page state on every rebuild: a tap changes the page, then setState here.
    final groups = widget.groupsBuilder();
    final active = activeFilterCount(groups);
    final maxH = MediaQuery.sizeOf(context).height * 0.86;
    return TextScaleCap(
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: maxH),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 12, 4),
            child: Row(children: [
              Expanded(child: Text(widget.title, style: AppText.h2)),
              TextButton(
                onPressed: active == 0
                    ? null
                    : () {
                        HapticFeedback.selectionClick();
                        for (final g in groups) {
                          if (g.activeCount > 0) g.onClear();
                        }
                        widget.onClearAll?.call();
                        setState(() {});
                      },
                child: const Text('Clear all'),
              ),
            ]),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                for (var i = 0; i < groups.length; i++) ...[
                  if (i > 0) const Divider(height: 28, color: AppColors.lineSoft),
                  _GroupSection(group: groups[i], onChanged: () => setState(() {})),
                ],
              ]),
            ),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 14),
            decoration: const BoxDecoration(
              color: Colors.white,
              border: Border(top: BorderSide(color: AppColors.line)),
            ),
            child: SafeArea(
              top: false,
              child: GradientButton(
                label: widget.resultLabel(),
                tone: ActionTone.ink,
                onPressed: () => Navigator.of(context).pop(),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}

class _GroupSection extends StatelessWidget {
  final FilterGroup group;
  final VoidCallback onChanged;
  const _GroupSection({required this.group, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        if (group.icon != null) ...[
          Icon(group.icon, size: 16, color: AppColors.muted),
          const SizedBox(width: 6),
        ],
        Text(group.title.toUpperCase(),
            style: const TextStyle(
                fontSize: 11.5, fontWeight: FontWeight.w800, letterSpacing: 1.0, color: AppColors.slate)),
        if (group.multi) ...[
          const SizedBox(width: 6),
          const Text('· pick any', style: AppText.caption),
        ],
      ]),
      if (group.hint != null) ...[
        const SizedBox(height: 4),
        Text(group.hint!, style: AppText.caption),
      ],
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final o in group.options)
          _OptionChip(
            item: o,
            selected: group.multi
                ? group.selected.contains(o.value)
                : (group.selected.isEmpty ? o.value == group.options.first.value : group.selected.contains(o.value)),
            onLongPress: group.onLongPress == null
                ? null
                : () async {
                    HapticFeedback.mediumImpact();
                    await group.onLongPress!(o.value);
                    onChanged();
                  },
            onTap: () {
              HapticFeedback.selectionClick();
              group.onSelect(o.value);
              onChanged();
            },
          ),
      ]),
    ]);
  }
}

class _OptionChip extends StatelessWidget {
  final FilterPillItem<String> item;
  final bool selected;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;
  const _OptionChip({required this.item, required this.selected, required this.onTap, this.onLongPress});

  @override
  Widget build(BuildContext context) {
    // Nothing would match — keep it tappable (so a stuck filter can be changed) but quiet.
    final empty = !selected && item.count == 0;
    return GestureDetector(
      onTap: onTap,
      onLongPress: onLongPress,
      child: AnimatedOpacity(
        duration: AppSpacing.fast,
        opacity: empty ? 0.45 : 1,
        child: AnimatedContainer(
          duration: AppSpacing.fast,
          curve: AppSpacing.easeOut,
          height: 40,
          padding: EdgeInsets.fromLTRB(item.dot != null || item.icon != null || selected ? 12 : 14, 0,
              item.count != null ? 8 : 14, 0),
          decoration: BoxDecoration(
            color: selected ? AppColors.primaryFaint : Colors.white,
            borderRadius: BorderRadius.circular(AppSpacing.radiusFull),
            border: Border.all(
                color: selected ? AppColors.primary : AppColors.line, width: selected ? 1.4 : 1),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (item.dot != null) ...[
              Container(width: 9, height: 9, decoration: BoxDecoration(color: item.dot, shape: BoxShape.circle)),
              const SizedBox(width: 8),
            ] else if (item.icon != null) ...[
              Icon(item.icon, size: 16, color: selected ? AppColors.primaryDeep : AppColors.slate),
              const SizedBox(width: 6),
            ] else if (selected) ...[
              const Icon(Icons.check_rounded, size: 16, color: AppColors.primaryDeep),
              const SizedBox(width: 5),
            ],
            Text(item.label,
                maxLines: 1,
                style: TextStyle(
                    fontSize: 13.5,
                    height: 1.2,
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                    color: selected ? AppColors.primaryDeep : AppColors.ink)),
            if (item.count != null) ...[
              const SizedBox(width: 8),
              CountBadge(count: item.count!, selected: false, tint: selected ? AppColors.primaryDeep : null),
            ],
          ]),
        ),
      ),
    );
  }
}
