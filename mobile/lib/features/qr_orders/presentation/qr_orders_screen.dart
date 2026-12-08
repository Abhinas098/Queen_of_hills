import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/fields.dart';
import '../data/qr_order_models.dart';
import '../data/qr_orders_repository.dart';
import '../qr_orders_state.dart';
import 'qr_alert.dart';
import 'qr_widgets.dart';

/// What the guests have sent from their tables: waiting first, then the last 24 hours.
class QrOrdersScreen extends ConsumerStatefulWidget {
  const QrOrdersScreen({super.key});

  @override
  ConsumerState<QrOrdersScreen> createState() => _QrOrdersScreenState();
}

class _QrOrdersScreenState extends ConsumerState<QrOrdersScreen> {
  List<QrOrderRequest> _recent = const [];
  List<QrCall> _allCalls = const [];
  String? _error;
  bool _loading = true;
  StateController<bool>? _page;

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (!mounted) return;
      final page = ref.read(qrPageOpenProvider.notifier);
      page.state = true;
      _page = page;
      _load();
    });
  }

  @override
  void dispose() {
    final page = _page;
    Future.microtask(() {
      if (page != null && page.mounted) page.state = false;
    });
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final repo = QrOrdersRepository(ref.read(apiClientProvider));
      final rows = await repo.recent();
      final calls = await repo.calls(all: true);
      if (!mounted) return;
      setState(() {
        _allCalls = calls;
        _recent = rows.where((r) => r.status != 'new').toList();
        _error = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = errorMessage(e);
        _loading = false;
      });
    }
  }

  void _say(String text, {bool warning = false}) {
    if (mounted && text.isNotEmpty) showAppSnack(context, text, error: warning);
  }

  @override
  Widget build(BuildContext context) {
    final alert = ref.watch(qrAlertProvider);
    ref.listen<int>(qrAlertProvider.select((s) => s.version), (_, __) => _load());
    // Calls from tables another waiter looks after: not ringing here, but this page lists everything.
    final mine = {for (final c in alert.calls) c.id};
    final others = [for (final c in _allCalls) if (!mine.contains(c.id)) c];
    return Scaffold(
      appBar: AppBar(title: const Text('QR Table Orders')),
      body: RefreshIndicator(
        onRefresh: () async {
          await ref.read(qrAlertProvider.notifier).refresh();
          await _load();
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(14),
          children: [
            Text('Waiting (${alert.waiting + others.length})', style: AppText.h3),
            const SizedBox(height: 8),
            if (alert.waiting + others.length == 0) const Text('Nothing is waiting.', style: AppText.caption),
            for (final order in alert.orders)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: QrOrderCardView(key: ValueKey(order.id), order: order, onAnswered: _say),
              ),
            for (final call in [...alert.calls, ...others])
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: QrCallCardView(key: ValueKey(call.id), call: call, onAnswered: _say),
              ),
            const SizedBox(height: 14),
            const Text('Last 24 hours', style: AppText.h3),
            const SizedBox(height: 8),
            if (_loading) const Center(child: Padding(padding: EdgeInsets.all(20), child: CircularProgressIndicator())),
            if (_error != null) Text(_error!, style: AppText.caption.copyWith(color: AppColors.errorDark)),
            if (!_loading && _error == null && _recent.isEmpty) const Text('No table orders yet.', style: AppText.caption),
            for (final r in _recent)
              Card(
                child: ListTile(
                  title: Text('Table ${r.tableName} · ${r.requestNo}', style: AppText.body.copyWith(fontWeight: FontWeight.w700)),
                  subtitle: Text(
                    [
                      r.items.map((i) => '${i.quantity}× ${i.name}').join(', '),
                      [r.status, if (r.respondedBy.isNotEmpty) 'by ${r.respondedBy}', qrAge(r.createdAt)].join(' · '),
                      if (r.rejectReason.isNotEmpty) r.rejectReason,
                    ].join('\n'),
                    style: AppText.caption,
                  ),
                  trailing: Text(inr(r.total), style: AppText.body.copyWith(fontWeight: FontWeight.w800)),
                ),
              ),
            const SizedBox(height: 80),
          ],
        ),
      ),
    );
  }
}
