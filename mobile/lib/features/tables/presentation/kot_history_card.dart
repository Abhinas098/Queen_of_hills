import '../../../core/i18n/material.dart';
import '../../../core/print/receipt_builder.dart' show printClock;
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';

/// One KOT of a table bill.
typedef KotHistoryGroup = ({String kotNo, String at, List<({String name, double qty, double amount})> items});

/// Web ProcessPaymentDialog "KOT History": closed at first; each KOT shows its item count, time and
/// amount, and opens to its items.
class KotHistoryCard extends StatelessWidget {
  final List<KotHistoryGroup> groups;
  const KotHistoryCard({super.key, required this.groups});

  static String _time(String iso) {
    final t = DateTime.tryParse(iso)?.toLocal();
    return t == null ? '' : printClock(t);
  }

  @override
  Widget build(BuildContext context) => Card(
        clipBehavior: Clip.antiAlias,
        child: ExpansionTile(
          shape: const Border(),
          leading: const Icon(Icons.history_rounded, size: 20),
          title: const Text('KOT History', style: AppText.title),
          subtitle: Text('${groups.length} KOT${groups.length == 1 ? '' : 's'}', style: AppText.caption),
          children: [
            for (final g in groups)
              ExpansionTile(
                dense: true,
                shape: const Border(),
                title: Text(g.kotNo, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                subtitle: Text(
                    [
                      '${g.items.length} item${g.items.length == 1 ? '' : 's'}',
                      _time(g.at),
                      inr(g.items.fold<double>(0, (s, i) => s + i.amount)),
                    ].where((p) => p.isNotEmpty).join(' · '),
                    style: AppText.caption),
                childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                children: [
                  for (final i in g.items)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 2),
                      child: Row(children: [
                        Expanded(child: Text(i.name, style: AppText.caption)),
                        Text('×${numQty(i.qty)}', style: AppText.caption),
                        const SizedBox(width: 12),
                        Text(inr(i.amount), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                      ]),
                    ),
                ],
              ),
          ],
        ),
      );
}
