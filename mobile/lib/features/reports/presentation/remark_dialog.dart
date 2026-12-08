import '../../../core/i18n/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';

/// Web Billing Register remark popups (2026-11-25): shown only when BOTH Super Admin switches are on
/// — Modified Bills Report and its "Bill Remark Popup" sub-switch. The remark lands in the bill's
/// edit log (Modified Bills Report).
bool billRemarkPopupOn(Map<String, dynamic> printConfig) =>
    printConfig['modifiedBillsReportEnabled'] == true && printConfig['billRemarkPopupEnabled'] == true;

/// Asks for a remark; null when cancelled. The remark is required (Save stays disabled while empty).
/// [settle] true = "Settlement Remark", else "What was changed?" (Edit Bill); [kot] = an edited KOT
/// (web KotRemarkDialog, needs modifiedKotReportEnabled + kotRemarkPopupEnabled).
Future<String?> askBillRemark(BuildContext context, {required String billNo, bool settle = false, bool kot = false}) {
  final c = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setD) => AlertDialog(
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(settle ? 'Settlement Remark' : 'What was changed?', style: AppText.h3),
          Text(kot ? 'KOT $billNo' : 'Bill $billNo', style: AppText.caption),
        ]),
        content: TextField(
          controller: c,
          autofocus: true,
          maxLines: 3,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) => setD(() {}),
          decoration: InputDecoration(
              hintText: tr(settle ? 'Write a remark for this settlement' : 'Why was this bill changed?')),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.primaryDeep),
            onPressed: c.text.trim().isEmpty ? null : () => Navigator.of(ctx).pop(c.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    ),
  );
}
