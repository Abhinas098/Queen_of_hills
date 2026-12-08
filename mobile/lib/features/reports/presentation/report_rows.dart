import '../../../core/i18n/material.dart';

import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/report_export.dart';

/// One column of a website report table, shown on a phone as a labelled value.
class ReportCol {
  final String key;
  final String header;
  final bool money;
  /// Added up in the totals line (money columns always are).
  final bool count;
  const ReportCol(this.key, this.header, {this.money = false, this.count = false});

  String text(Map row) {
    final v = row[key];
    if (money) return v == null ? '' : inr(toDouble(v));
    return '${v ?? ''}';
  }

  String export(Map row) {
    final v = row[key];
    if (money) return v == null ? '' : toDouble(v).toStringAsFixed(2);
    return '${v ?? ''}';
  }
}

/// Totals over every row, as the website's total line.
Map<String, dynamic> reportTotals(List<Map<String, dynamic>> rows, List<ReportCol> cols) => {
      for (final c in cols)
        if (c.money || c.count)
          c.key: () {
            final sum = rows.fold<double>(0, (s, r) => s + toDouble(r[c.key]));
            if (c.money) return (sum * 100).round() / 100;
            return sum.round();
          }(),
    };

String reportCsv(List<Map<String, dynamic>> rows, List<ReportCol> cols, [Map<String, dynamic>? totals]) => buildCsv(
      [for (final c in cols) c.header],
      [
        for (final r in rows) [for (final c in cols) c.export(r)],
      ],
      totals: totals == null ? null : [for (var i = 0; i < cols.length; i++) totals.containsKey(cols[i].key) ? cols[i].export(totals) : (i == 0 ? 'TOTAL' : '')],
    );

/// A row: the first column as its title, every other column under it.
class ReportRowCard extends StatelessWidget {
  final List<ReportCol> cols;
  final Map<String, dynamic> row;
  final String? title;
  final VoidCallback? onTap;
  final bool strong;
  const ReportRowCard({super.key, required this.cols, required this.row, this.title, this.onTap, this.strong = false});

  @override
  Widget build(BuildContext context) {
    final rest = title == null ? cols.skip(1) : cols;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(child: Text(title ?? cols.first.text(row), style: AppText.body.copyWith(fontWeight: FontWeight.w800))),
              if (onTap != null) const Icon(Icons.chevron_right_rounded, size: 18),
            ]),
            const SizedBox(height: 4),
            for (final c in rest)
              if (c.text(row).isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 1),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(c.header, style: AppText.caption),
                    const SizedBox(width: 12),
                    Expanded(
                        child: Text(c.text(row),
                            textAlign: TextAlign.right,
                            style: AppText.body.copyWith(fontWeight: strong ? FontWeight.w800 : FontWeight.w600))),
                  ]),
                ),
          ]),
        ),
      ),
    );
  }
}
