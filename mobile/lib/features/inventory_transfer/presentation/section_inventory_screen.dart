import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/memo.dart';
import '../../../shared/widgets/headed_list.dart';
import '../../../shared/widgets/keep_alive_page.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../transfer_logic.dart';
import 'transfer_list.dart';
import 'transfer_requests.dart';

/// Kitchen Inventory and Puff Inventory (web inventoryTransfer/SectionInventoryPage.jsx): stock
/// received from Main Inventory, and the requests for more. Switched on per company by the Super
/// Admin (modules `kitchen-inventory` / `puff-inventory`).
class SectionInventoryScreen extends StatelessWidget {
  final String target; // 'kitchen' | 'puff'
  const SectionInventoryScreen({super.key, required this.target});

  @override
  Widget build(BuildContext context) {
    final name = transferTargetLabel[target]!;
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text('$name Inventory'),
          bottom: TabBar(tabs: [Tab(text: tr('Stock')), Tab(text: tr('Requests'))]),
        ),
        body: TabBarView(children: [
          // Not kept alive: coming back to Stock reads it again, as on the web.
          _SectionStock(target: target),
          KeepAlivePage(child: TransferRequests(target: target)),
        ]),
      ),
    );
  }
}

class _SectionStock extends ConsumerStatefulWidget {
  final String target;
  const _SectionStock({required this.target});

  @override
  ConsumerState<_SectionStock> createState() => _SectionStockState();
}

class _SectionStockState extends ConsumerState<_SectionStock> with TransferListLoad {
  final _q = TextEditingController();
  final _shownMemo = Memo<List<Map<String, dynamic>>>();

  @override
  Future<List<Map<String, dynamic>>> fetch() =>
      api.get('$transferBase/section-stock', query: {'inventory': widget.target}, decode: transferMaps);

  @override
  void initState() {
    super.initState();
    Future.microtask(load);
  }

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final q = _q.text.trim().toLowerCase();
    final shown = _shownMemo(
        [rows, q], () => q.isEmpty ? rows : [for (final r in rows) if ('${r['item']}'.toLowerCase().contains(q)) r]);
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
        child: MobileSearchBar(controller: _q, hint: 'Search stock', onChanged: (_) => setState(() {})),
      ),
      Expanded(
        child: loadBody(
          () => HeadedList(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
            head: [
              if (shown.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(32),
                  child: Text('Nothing matches this search.', textAlign: TextAlign.center, style: AppText.bodySm),
                ),
            ],
            itemCount: shown.length,
            itemBuilder: (_, i) {
              final r = shown[i];
              final view = shownStock(r);
              return Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  title: Text('${r['item'] ?? ''}', style: AppText.title),
                  trailing: Text(
                    '${transferQty(view.qty)} ${view.unit}',
                    style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: transferNum(r['qty']) < 0 ? AppColors.error : AppColors.ink),
                  ),
                ),
              );
            },
          ),
          empty: 'No stock yet. Request some from Main Inventory.',
        ),
      ),
    ]);
  }
}
