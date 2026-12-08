import '../../../core/i18n/material.dart';

import '../../../core/theme/app_text.dart';

/// Web Billing Register header checkbox: select all / none (dash when only some are ticked).
/// Export, Send and bulk E-Invoice act on the ticked bills.
class SelectAllBar extends StatelessWidget {
  final int total;
  final int selected;
  final ValueChanged<bool> onChanged; // true = select all, false = clear
  const SelectAllBar({
    super.key,
    required this.total,
    required this.selected,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final all = total > 0 && selected == total;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: InkWell(
        onTap: () => onChanged(!all),
        child: Row(children: [
          Checkbox(
            tristate: true,
            value: all ? true : (selected == 0 ? false : null),
            onChanged: (_) => onChanged(!all),
          ),
          Expanded(
            child: Text(selected == 0 ? 'Select all ($total)' : '$selected of $total selected',
                style: AppText.label, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
        ]),
      ),
    );
  }
}
