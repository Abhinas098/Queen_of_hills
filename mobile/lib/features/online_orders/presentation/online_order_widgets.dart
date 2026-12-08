import 'dart:async';

import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../data/online_order_models.dart';
import '../data/online_orders_repository.dart';
import '../online_orders_state.dart';
import '../online_print.dart';

const prepChoices = [10, 15, 20, 30, 45];
const rejectReasons = ['Item not available', 'Kitchen is too busy', 'Restaurant is closing', 'Outside delivery area', 'Other'];

Color platformColor(String source) {
  switch (source.toLowerCase()) {
    case 'zomato':
      return const Color(0xFFCB202D);
    case 'swiggy':
      return const Color(0xFFE8710A);
    default:
      return AppColors.primary;
  }
}

/// "3 min ago" / "2 h ago" — the same wording as the web page.
String ageOf(DateTime? at) {
  if (at == null) return '';
  final minutes = DateTime.now().difference(at).inMinutes;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return '$minutes min ago';
  final hours = minutes ~/ 60;
  if (hours < 24) return '$hours h ago';
  return '${at.day.toString().padLeft(2, '0')}/${at.month.toString().padLeft(2, '0')}/${at.year}';
}

String paymentLabel(OnlineOrder o) {
  if (o.paymentMode == 'prepaid') return 'Paid on ${o.source}';
  if (o.paymentMode == 'cod') return 'Cash on delivery';
  return 'Payment not stated';
}

/// What happened to the last accept / ready / reject sent to the platform, in words that never claim more
/// than is known ("Dyno ran it" is not "the platform agreed").
({String text, Color color})? actionNote(OnlineOrder o) {
  if (!o.platformManaged || o.actionKind.isEmpty) return null;
  final name = switch (o.actionKind) { 'accept' => 'Accept', 'ready' => 'Ready', 'reject' => 'Reject', _ => o.actionKind };
  return switch (o.actionState) {
    'queued' => (text: '$name: waiting to be sent to ${o.source}', color: AppColors.info),
    'sent' => (text: '$name: sent to ${o.source}, no reply yet', color: AppColors.info),
    'reported' => (text: '$name: sent, ${o.source} has not confirmed yet', color: AppColors.warning),
    'confirmed' => (text: '$name: confirmed by ${o.source}', color: AppColors.success),
    'failed' => (text: '$name failed: ${o.actionError}', color: AppColors.error),
    _ => null,
  };
}

class SourcePill extends StatelessWidget {
  final String source;
  const SourcePill(this.source, {super.key});
  @override
  Widget build(BuildContext context) {
    final c = platformColor(source);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(color: c.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(99)),
      child: Text(source, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: c)),
    );
  }
}

/// Lines of an order, capped so a card stays short. Unmatched lines are marked.
class OrderLines extends StatelessWidget {
  final OnlineOrder order;
  final int max;
  const OrderLines(this.order, {super.key, this.max = 4});
  @override
  Widget build(BuildContext context) {
    final shown = order.items.take(max).toList();
    final more = order.items.length - shown.length;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      for (final i in shown)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 34, child: Text('${numQty(i.quantity)}×', style: AppText.title.copyWith(fontSize: 14, color: AppColors.primaryDeep))),
            Expanded(
              child: Text.rich(TextSpan(children: [
                TextSpan(text: i.name, style: AppText.body.copyWith(fontWeight: FontWeight.w600)),
                if (i.unmatched) TextSpan(text: tr('  not on your menu yet'), style: AppText.caption.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w700)),
                if (i.notes.isNotEmpty) TextSpan(text: tr('\n${i.notes}'), style: AppText.caption),
              ])),
            ),
          ]),
        ),
      if (more > 0) Padding(padding: const EdgeInsets.only(top: 2), child: Text('+ $more more item${more == 1 ? '' : 's'}', style: AppText.caption)),
    ]);
  }
}

/// Seconds since the order arrived, ticking; turns red after a minute (the platform expects a quick answer).
class _Waiting extends StatefulWidget {
  final DateTime? since;
  const _Waiting(this.since);
  @override
  State<_Waiting> createState() => _WaitingState();
}

class _WaitingState extends State<_Waiting> {
  Timer? _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.since == null ? 0 : DateTime.now().difference(widget.since!).inSeconds.clamp(0, 86400 * 7);
    final late = s >= 60;
    final text = s >= 3600 ? '${s ~/ 3600} h' : '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(Icons.timer_outlined, size: 15, color: late ? AppColors.error : AppColors.muted),
      const SizedBox(width: 3),
      Text('Waiting $text', style: AppText.caption.copyWith(color: late ? AppColors.error : AppColors.muted, fontWeight: FontWeight.w800)),
    ]);
  }
}

/// Accept / Reject for one waiting order. Used by the ringing alert and by the "New" tab, so both
/// behave identically. Everything happens in place (no pop-ups): reasons and the Swiggy
/// confirmation open inside the card, and errors show in the card.
class AnswerCard extends ConsumerStatefulWidget {
  final OnlineOrder order;
  final int defaultPrepMinutes;

  /// Called after the order was answered (accepted or rejected).
  final void Function(String message, {bool warning})? onAnswered;
  const AnswerCard({super.key, required this.order, required this.defaultPrepMinutes, this.onAnswered});

  @override
  ConsumerState<AnswerCard> createState() => _AnswerCardState();
}

class _AnswerCardState extends ConsumerState<AnswerCard> {
  late int _prep = widget.defaultPrepMinutes;
  bool _busy = false;
  bool _rejecting = false;
  String? _swiggyReason; // set once a reason was picked for a Swiggy order, waiting for the confirmation
  String? _error;

  List<int> get _choices => {...prepChoices, widget.defaultPrepMinutes}.toList()..sort();

  Future<void> _accept() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final o = widget.order;
    // Taken now: accepting removes this card, and printing carries on after it has gone.
    final printer = ref.read(onlinePrinterProvider);
    final say = widget.onAnswered;
    try {
      final r = await ref.read(onlineOrdersRepoProvider).accept(o.id, _prep);
      printer.afterAccept(r.order ?? o).then((problem) {
        if (problem.isNotEmpty) say?.call(problem, warning: true);
      });
      if (!mounted) return;
      ref.read(onlineAlertProvider.notifier).drop(o.id);
      say?.call(r.warning.isNotEmpty ? r.warning : '${o.orderNo} accepted, ready in $_prep min', warning: r.warning.isNotEmpty);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = errorMessage(e));
      // Someone else may have answered it already: look again.
      ref.read(onlineAlertProvider.notifier).refresh();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reject(String reason, {bool confirmed = false}) async {
    if (_busy) return;
    if (widget.order.isSwiggy && !confirmed) {
      setState(() => _swiggyReason = reason);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final o = widget.order;
    try {
      await ref.read(onlineOrdersRepoProvider).reject(o.id, reason, confirmPartnerApp: o.isSwiggy);
      if (!mounted) return;
      ref.read(onlineAlertProvider.notifier).drop(o.id);
      widget.onAnswered?.call('${o.orderNo} rejected');
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = errorMessage(e));
      ref.read(onlineAlertProvider.notifier).refresh();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final o = widget.order;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Row(children: [
        SourcePill(o.source),
        const SizedBox(width: 8),
        Expanded(child: Text(o.orderNo, style: AppText.title, overflow: TextOverflow.ellipsis)),
        _Waiting(o.receivedAt),
      ]),
      if (o.externalId.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text('${o.source} order ${o.externalId}', style: AppText.caption)),
      const SizedBox(height: 10),
      OrderLines(o, max: 5),
      if (o.instructions.isNotEmpty && !o.instructions.startsWith('Outlet:')) ...[
        const SizedBox(height: 6),
        Text('Note: ${o.instructions}', style: AppText.caption.copyWith(fontStyle: FontStyle.italic)),
      ],
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: Text(paymentLabel(o), style: AppText.caption.copyWith(fontWeight: FontWeight.w700))),
        o.unmatchedItems > 0 ? Text('Price after matching', style: AppText.caption.copyWith(fontWeight: FontWeight.w800, color: AppColors.warningDark)) : Text(inr(o.total), style: AppText.title.copyWith(fontSize: 16)),
      ]),
      const Divider(height: 22),
      if (_swiggyReason != null) ..._swiggyConfirm() else if (_rejecting) ..._reasons() else ..._answer(),
      if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: AppText.caption.copyWith(color: AppColors.error, fontWeight: FontWeight.w700))),
    ]);
  }

  List<Widget> _answer() => [
        Text('Ready in', style: AppText.caption.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final m in _choices)
            ChoiceChip(
              label: Text('$m min'),
              selected: _prep == m,
              onSelected: _busy ? null : (_) => setState(() => _prep = m),
              selectedColor: AppColors.primarySoft,
              labelStyle: TextStyle(fontWeight: FontWeight.w800, color: _prep == m ? AppColors.primaryDeep : AppColors.slate),
            ),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            flex: 2,
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48), foregroundColor: AppColors.errorDark, side: const BorderSide(color: AppColors.error)),
              onPressed: _busy ? null : () => setState(() => _rejecting = true),
              child: const Text('Reject'),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            flex: 3,
            child: GradientButton(label: _busy ? 'Please wait…' : 'Accept', icon: Icons.check_rounded, tone: ActionTone.success, height: 48, onPressed: _busy ? null : _accept),
          ),
        ]),
      ];

  List<Widget> _reasons() => [
        Row(children: [
          Expanded(child: Text('Why are you rejecting it?', style: AppText.caption.copyWith(fontWeight: FontWeight.w800))),
          TextButton(onPressed: _busy ? null : () => setState(() => _rejecting = false), child: const Text('Back')),
        ]),
        for (final r in rejectReasons)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: Text(r, style: AppText.body.copyWith(fontWeight: FontWeight.w600)),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: _busy ? null : () => _reject(r),
          ),
      ];

  List<Widget> _swiggyConfirm() => [
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: BorderRadius.circular(12)),
          child: Text(
            'Swiggy orders cannot be rejected from here. Reject it in the Swiggy partner app first, then confirm.',
            style: AppText.body.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w600),
          ),
        ),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: OutlinedButton(onPressed: _busy ? null : () => setState(() => _swiggyReason = null), child: const Text('Back'))),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: GradientButton(
                label: _busy ? 'Please wait…' : 'Yes, I rejected it',
                tone: ActionTone.danger,
                height: 46,
                onPressed: _busy ? null : () => _reject(_swiggyReason!, confirmed: true)),
          ),
        ]),
      ];
}
