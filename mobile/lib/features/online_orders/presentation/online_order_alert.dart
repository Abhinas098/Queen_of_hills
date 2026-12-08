import 'dart:async';

import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../online_orders_state.dart';
import 'online_order_widgets.dart';

/// The ringing "New online order" alert. Sits above every screen (mounted once in `app.dart`),
/// so a Zomato / Swiggy order is answered wherever staff are in the app. It never covers the whole
/// screen: the card can be minimised to a slim banner, and the sound can be muted.
class OnlineOrderAlert extends ConsumerStatefulWidget {
  final Widget child;
  const OnlineOrderAlert({super.key, required this.child});

  @override
  ConsumerState<OnlineOrderAlert> createState() => _OnlineOrderAlertState();
}

class _OnlineOrderAlertState extends ConsumerState<OnlineOrderAlert> {
  bool _minimised = false;
  int _index = 0;
  String? _notice;
  bool _noticeWarn = false;
  Timer? _noticeTimer;

  @override
  void dispose() {
    _noticeTimer?.cancel();
    super.dispose();
  }

  void _say(String text, {bool warning = false}) {
    if (!mounted) return;
    _noticeTimer?.cancel();
    setState(() {
      _notice = text;
      _noticeWarn = warning;
    });
    _noticeTimer = Timer(Duration(seconds: warning ? 9 : 4), () {
      if (mounted) setState(() => _notice = null);
    });
  }

  @override
  Widget build(BuildContext context) {
    final alert = ref.watch(onlineAlertProvider);
    final orders = alert.orders;
    // A new order always brings the full card back, even if the last one was minimised.
    ref.listen<int>(onlineAlertProvider.select((s) => s.orders.length), (prev, next) {
      if (next > (prev ?? 0)) setState(() => _minimised = false);
    });
    if (_index >= orders.length) _index = orders.isEmpty ? 0 : orders.length - 1;

    final media = MediaQuery.of(context);
    final children = <Widget>[widget.child];

    if (_notice != null && orders.isEmpty) {
      children.add(Positioned(
        left: 16,
        right: 16,
        top: media.padding.top + 8,
        child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 520), child: _NoticeBar(text: _notice!, warning: _noticeWarn))),
      ));
    }

    if (orders.isNotEmpty) {
      if (_minimised) {
        children.add(Positioned(
          left: 12,
          right: 12,
          top: media.padding.top + 8,
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: _MiniBar(count: orders.length, muted: alert.muted, onOpen: () => setState(() => _minimised = false)),
            ),
          ),
        ));
      } else {
        final order = orders[_index];
        children.add(Positioned.fill(child: Container(color: AppColors.scrim)));
        children.add(Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 560, maxHeight: media.size.height * 0.88),
              child: Material(
                color: Colors.white,
                elevation: 12,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                clipBehavior: Clip.antiAlias,
                child: SafeArea(
                  top: false,
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Container(
                      padding: const EdgeInsets.fromLTRB(16, 12, 6, 12),
                      decoration: const BoxDecoration(gradient: AppColors.dangerGradient),
                      child: Row(children: [
                        const Icon(Icons.notifications_active_rounded, color: Colors.white),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('New online order', style: AppText.title.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
                            if (orders.length > 1) Text('${_index + 1} of ${orders.length} waiting', style: AppText.caption.copyWith(color: Colors.white70)),
                          ]),
                        ),
                        IconButton(
                          onPressed: () => ref.read(onlineAlertProvider.notifier).toggleMute(),
                          icon: Icon(alert.muted ? Icons.volume_off_rounded : Icons.volume_up_rounded, color: Colors.white),
                        ),
                        IconButton(
                          onPressed: () => setState(() => _minimised = true),
                          icon: const Icon(Icons.keyboard_arrow_down_rounded, color: Colors.white, size: 28),
                        ),
                      ]),
                    ),
                    if (orders.length > 1)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(8, 4, 8, 0),
                        child: Row(children: [
                          IconButton(onPressed: _index > 0 ? () => setState(() => _index -= 1) : null, icon: const Icon(Icons.chevron_left_rounded)),
                          Expanded(child: Center(child: Text('Swipe through with the arrows', style: AppText.caption))),
                          IconButton(onPressed: _index < orders.length - 1 ? () => setState(() => _index += 1) : null, icon: const Icon(Icons.chevron_right_rounded)),
                        ]),
                      ),
                    Flexible(
                      child: SingleChildScrollView(
                        padding: EdgeInsets.fromLTRB(16, 14, 16, 14 + media.viewInsets.bottom),
                        child: AnswerCard(
                          key: ValueKey(order.id),
                          order: order,
                          defaultPrepMinutes: alert.defaultPrepMinutes,
                          onAnswered: _say,
                        ),
                      ),
                    ),
                  ]),
                ),
              ),
            ),
          ),
        ));
      }
    }
    return Stack(children: children);
  }
}

class _MiniBar extends StatelessWidget {
  final int count;
  final bool muted;
  final VoidCallback onOpen;
  const _MiniBar({required this.count, required this.muted, required this.onOpen});
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(16),
          onTap: onOpen,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              gradient: AppColors.dangerGradient,
              borderRadius: BorderRadius.circular(16),
              boxShadow: [BoxShadow(color: AppColors.shadow.withValues(alpha: 0.3), blurRadius: 18, offset: const Offset(0, 6))],
            ),
            child: Row(children: [
              const Icon(Icons.notifications_active_rounded, color: Colors.white),
              const SizedBox(width: 10),
              Expanded(child: Text('$count new online order${count == 1 ? '' : 's'} waiting. Tap to answer', style: AppText.body.copyWith(color: Colors.white, fontWeight: FontWeight.w800))),
              if (muted) const Icon(Icons.volume_off_rounded, color: Colors.white70, size: 18),
              const Icon(Icons.keyboard_arrow_up_rounded, color: Colors.white),
            ]),
          ),
        ),
      );
}

class _NoticeBar extends StatelessWidget {
  final String text;
  final bool warning;
  const _NoticeBar({required this.text, required this.warning});
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.transparent,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: warning ? AppColors.warning : AppColors.successDark,
            borderRadius: BorderRadius.circular(14),
            boxShadow: [BoxShadow(color: AppColors.shadow.withValues(alpha: 0.25), blurRadius: 16, offset: const Offset(0, 6))],
          ),
          child: Row(children: [
            Icon(warning ? Icons.info_outline_rounded : Icons.check_circle_rounded, color: Colors.white),
            const SizedBox(width: 10),
            Expanded(child: Text(text, style: AppText.body.copyWith(color: Colors.white, fontWeight: FontWeight.w700))),
          ]),
        ),
      );
}
