import '../../../core/i18n/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';

/// Web restaurant Dashboard "PEAK HEATMAP (MONTHLY AVERAGE)" (Dashboard.jsx): average number of
/// orders / KOTs per weekday × hour over the last 30 days. Light (<25) / Busy (25–75) / Peak (>75)
/// legend; "11 AM–10 PM" by default, "View full (24H)" toggles all 24 hours.
const kHeatmapDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const kHeatmapSlots = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

/// `rows` = timestamps (ISO strings) of every order and kitchen ticket. Returns
/// `matrix[weekdayIndex(Sun=0)][hour 0..23]` of rounded per-day averages.
List<List<int>> buildHeatmap(Iterable<String> timestamps, {DateTime? now}) {
  final end = now ?? DateTime.now();
  final start = end.subtract(const Duration(days: 30));
  final counts = List.generate(7, (_) => List.filled(24, 0));
  final occurrences = List.filled(7, 0);
  // Number of each weekday inside the window — the divisor for a true per-day average.
  for (var d = start; !d.isAfter(end); d = d.add(const Duration(days: 1))) {
    occurrences[d.weekday % 7] += 1; // DateTime.sunday == 7 → 0
  }
  for (final raw in timestamps) {
    final t = DateTime.tryParse(raw)?.toLocal();
    if (t == null || t.isBefore(start) || t.isAfter(end)) continue;
    counts[t.weekday % 7][t.hour] += 1;
  }
  return [
    for (var day = 0; day < 7; day++)
      [
        for (var h = 0; h < 24; h++)
          (counts[day][h] / (occurrences[day] < 1 ? 1 : occurrences[day])).round()
      ]
  ];
}

({Color bg, Color fg}) heatmapColor(int v) {
  if (v == 0) return (bg: const Color(0xFFF8FAFC), fg: const Color(0xFF94A3B8));
  if (v < 25) return (bg: const Color(0xFFFED7AA), fg: const Color(0xFF7C2D12));
  if (v < 50) return (bg: const Color(0xFFFDBA74), fg: const Color(0xFF7C2D12));
  if (v < 75) return (bg: const Color(0xFFFB923C), fg: Colors.white);
  if (v < 90) return (bg: const Color(0xFFEA580C), fg: Colors.white);
  return (bg: const Color(0xFF7C2D12), fg: Colors.white);
}

String _hourLabel(int h) {
  final x = h % 12 == 0 ? 12 : h % 12;
  return '$x${h < 12 ? 'a' : 'p'}';
}

class PeakHeatmap extends StatefulWidget {
  final List<List<int>> matrix;
  const PeakHeatmap({super.key, required this.matrix});

  @override
  State<PeakHeatmap> createState() => _PeakHeatmapState();
}

class _PeakHeatmapState extends State<PeakHeatmap> {
  bool _full = false;

  @override
  Widget build(BuildContext context) {
    final hours = _full ? List.generate(24, (i) => i) : kHeatmapSlots;
    final total = widget.matrix.expand((r) => r).fold<int>(0, (a, b) => a + b);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppColors.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Expanded(child: Text('Monthly average · orders per hour', style: AppText.caption)),
          TextButton(
              onPressed: () => setState(() => _full = !_full),
              child: Text(_full ? 'VIEW 11AM–10PM' : 'VIEW FULL (24H)')),
        ]),
        if (total == 0)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 16),
            child: Text('No order activity in the last 30 days.', style: AppText.bodySm),
          )
        else
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Column(children: [
              Row(children: [
                const SizedBox(width: 38),
                for (final h in hours)
                  SizedBox(
                      width: 34,
                      child: Text(_hourLabel(h),
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                              fontSize: 10.5, fontWeight: FontWeight.w800, color: AppColors.slate))),
              ]),
              for (var d = 0; d < 7; d++)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Row(children: [
                    SizedBox(
                        width: 38,
                        child: Text(kHeatmapDays[d],
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800))),
                    for (final h in hours)
                      Builder(builder: (_) {
                        final v = widget.matrix[d][h];
                        final c = heatmapColor(v);
                        return Container(
                          width: 30,
                          height: 26,
                          margin: const EdgeInsets.only(right: 4),
                          alignment: Alignment.center,
                          decoration: BoxDecoration(color: c.bg, borderRadius: BorderRadius.circular(6)),
                          child: Text('$v',
                              style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: c.fg)),
                        );
                      }),
                  ]),
                ),
            ]),
          ),
        const SizedBox(height: 10),
        Wrap(spacing: 14, runSpacing: 4, alignment: WrapAlignment.end, children: [
          for (final (c, label) in [
            (const Color(0xFFFED7AA), 'Light (<25%)'),
            (const Color(0xFFFB923C), 'Busy (25-75%)'),
            (const Color(0xFF7C2D12), 'Peak (>75%)'),
          ])
            Row(mainAxisSize: MainAxisSize.min, children: [
              Container(
                  width: 12, height: 8, decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(2))),
              const SizedBox(width: 5),
              Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: AppColors.slate)),
            ]),
        ]),
      ]),
    );
  }
}
