import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../data/qr_order_models.dart';
import '../qr_orders_state.dart';

const qrRejectReasons = ['Item not available', 'Kitchen is too busy', 'Restaurant is closing'];

String qrAge(DateTime? at) {
  if (at == null) return '';
  final minutes = DateTime.now().difference(at).inMinutes;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return '$minutes min ago';
  return '${minutes ~/ 60} h ago';
}

/// Called with the sentence to show after an answer; [warning] when it was not taken by this person.
typedef QrAnswered = void Function(String message, {bool warning});

BoxDecoration _card() => BoxDecoration(
      color: AppColors.card,
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: AppColors.line),
    );

Widget _head(String table, String title, DateTime? at, Color colour, IconData icon) => Row(children: [
      Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(color: colour.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
        child: Icon(icon, color: colour, size: 22),
      ),
      const SizedBox(width: 10),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(table.isEmpty ? 'Table' : 'Table $table', style: AppText.title.copyWith(fontWeight: FontWeight.w800)),
          Text(title, style: AppText.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
        ]),
      ),
      Text(qrAge(at), style: AppText.caption),
    ]);

/// One waiting order from a guest's phone: Accept sends it to the kitchen, Reject asks for a reason.
class QrOrderCardView extends ConsumerStatefulWidget {
  final QrOrderRequest order;
  final QrAnswered onAnswered;
  const QrOrderCardView({super.key, required this.order, required this.onAnswered});

  @override
  ConsumerState<QrOrderCardView> createState() => _QrOrderCardViewState();
}

class _QrOrderCardViewState extends ConsumerState<QrOrderCardView> {
  bool _busy = false;
  bool _rejecting = false;

  Future<void> _run(Future<String> Function() send) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      widget.onAnswered(await send());
    } catch (e) {
      widget.onAnswered(errorMessage(e), warning: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = widget.order;
    final notifier = ref.read(qrAlertProvider.notifier);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: _card(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _head(order.tableName, [order.requestNo, order.customerName].where((s) => s.isNotEmpty).join(' · '), order.createdAt,
            AppColors.primary, Icons.qr_code_2_rounded),
        const SizedBox(height: 8),
        for (final line in order.items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 2),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(width: 34, child: Text('${line.quantity}×', style: AppText.body.copyWith(fontWeight: FontWeight.w800))),
              Expanded(
                child: Text(
                    [line.rateLabel.isEmpty ? line.name : '${line.name} (${line.rateLabel})', line.notes].where((s) => s.isNotEmpty).join(' · '),
                    style: AppText.body),
              ),
            ]),
          ),
        if (order.notes.isNotEmpty)
          Padding(padding: const EdgeInsets.only(top: 4), child: Text('Note: ${order.notes}', style: AppText.caption)),
        const SizedBox(height: 6),
        Text(inr(order.total), style: AppText.title.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        if (_rejecting) ...[
          Text('Why can it not be taken?', style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final reason in qrRejectReasons)
              ActionChip(label: Text(reason), onPressed: _busy ? null : () => _run(() => notifier.reject(order, reason))),
            ActionChip(label: const Text('Back'), onPressed: () => setState(() => _rejecting = false)),
          ]),
        ] else
          Row(children: [
            Expanded(
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46), foregroundColor: AppColors.errorDark),
                onPressed: _busy ? null : () => setState(() => _rejecting = true),
                child: const Text('Reject'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              flex: 2,
              child: FilledButton(
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46), backgroundColor: AppColors.success),
                onPressed: _busy ? null : () => _run(() => notifier.accept(order)),
                child: Text(_busy ? 'Please wait…' : 'Accept order'),
              ),
            ),
          ]),
      ]),
    );
  }
}

/// A table calling. "I'm going" claims it: it leaves every other phone and the guest sees who is coming.
class QrCallCardView extends ConsumerStatefulWidget {
  final QrCall call;
  final QrAnswered onAnswered;
  const QrCallCardView({super.key, required this.call, required this.onAnswered});

  @override
  ConsumerState<QrCallCardView> createState() => _QrCallCardViewState();
}

class _QrCallCardViewState extends ConsumerState<QrCallCardView> {
  bool _busy = false;

  Future<void> _attend() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await ref.read(qrAlertProvider.notifier).attend(widget.call);
      widget.onAnswered('Table ${widget.call.tableName} is yours');
    } catch (e) {
      widget.onAnswered(errorMessage(e), warning: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final call = widget.call;
    final detail = [call.message, if (call.payBy.isNotEmpty) 'Paying by ${call.payBy.toUpperCase()}'].where((s) => s.isNotEmpty).join(' · ');
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: _card(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _head(call.tableName, call.title, call.createdAt, AppColors.info,
            call.type == 'bill' ? Icons.receipt_long_rounded : Icons.room_service_rounded),
        if (detail.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(detail, style: AppText.body)),
        const SizedBox(height: 8),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46), backgroundColor: AppColors.info),
          onPressed: _busy ? null : _attend,
          child: Text(_busy ? 'Please wait…' : "I'm going"),
        ),
      ]),
    );
  }
}
