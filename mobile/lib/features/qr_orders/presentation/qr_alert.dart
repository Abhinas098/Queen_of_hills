import 'dart:async';

import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../qr_orders_state.dart';
import 'qr_widgets.dart';

/// True while the QR Orders page is open: it already shows everything waiting, so the card stays away.
final qrPageOpenProvider = StateProvider<bool>((_) => false);

/// The ringing card for table orders and calls, above every screen (mounted once in `app.dart`).
class QrAlert extends ConsumerStatefulWidget {
  final Widget child;
  const QrAlert({super.key, required this.child});

  @override
  ConsumerState<QrAlert> createState() => _QrAlertState();
}

class _QrAlertState extends ConsumerState<QrAlert> {
  bool _minimised = false;
  String? _notice;
  bool _warn = false;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _say(String text, {bool warning = false}) {
    if (!mounted || text.isEmpty) return;
    _timer?.cancel();
    setState(() {
      _notice = text;
      _warn = warning;
    });
    _timer = Timer(Duration(seconds: warning ? 7 : 3), () {
      if (mounted) setState(() => _notice = null);
    });
  }

  @override
  Widget build(BuildContext context) {
    final alert = ref.watch(qrAlertProvider);
    final onPage = ref.watch(qrPageOpenProvider);
    ref.listen<int>(qrAlertProvider.select((s) => s.attention), (_, __) => setState(() => _minimised = false));
    final media = MediaQuery.of(context);
    final show = alert.waiting > 0 && !onPage;

    return Stack(children: [
      widget.child,
      if (show && _minimised)
        Positioned(
          left: 12,
          right: 12,
          top: media.padding.top + 8,
          child: Material(
            color: AppColors.primaryDeep,
            borderRadius: BorderRadius.circular(16),
            child: InkWell(
              borderRadius: BorderRadius.circular(16),
              onTap: () => setState(() => _minimised = false),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                child: Row(children: [
                  const Icon(Icons.notifications_active_rounded, color: Colors.white),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text('${alert.waiting} waiting from the tables. Tap to answer',
                        style: AppText.body.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
                  ),
                  const Icon(Icons.keyboard_arrow_up_rounded, color: Colors.white),
                ]),
              ),
            ),
          ),
        ),
      if (show && !_minimised) ...[
        Positioned.fill(child: Container(color: AppColors.scrim)),
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 560, maxHeight: media.size.height * 0.82),
              child: Material(
                color: AppColors.canvas,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                clipBehavior: Clip.antiAlias,
                child: SafeArea(
                  top: false,
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Container(
                      padding: const EdgeInsets.fromLTRB(16, 10, 6, 10),
                      decoration: const BoxDecoration(gradient: AppColors.emberGradient),
                      child: Row(children: [
                        const Icon(Icons.notifications_active_rounded, color: Colors.white),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text('From the tables (${alert.waiting})',
                              style: AppText.title.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
                        ),
                        IconButton(
                          onPressed: () => ref.read(qrAlertProvider.notifier).toggleMute(),
                          icon: Icon(alert.muted ? Icons.volume_off_rounded : Icons.volume_up_rounded, color: Colors.white),
                        ),
                        IconButton(
                          onPressed: () => setState(() => _minimised = true),
                          icon: const Icon(Icons.keyboard_arrow_down_rounded, color: Colors.white, size: 28),
                        ),
                      ]),
                    ),
                    Flexible(
                      child: ListView(
                        shrinkWrap: true,
                        padding: const EdgeInsets.all(12),
                        children: [
                          for (final order in alert.orders)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: QrOrderCardView(key: ValueKey(order.id), order: order, onAnswered: _say),
                            ),
                          for (final call in alert.calls)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: QrCallCardView(key: ValueKey(call.id), call: call, onAnswered: _say),
                            ),
                        ],
                      ),
                    ),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ],
      if (_notice != null && !onPage)
        Positioned(
          left: 16,
          right: 16,
          top: media.padding.top + 8,
          child: Material(
            color: _warn ? AppColors.warning : AppColors.successDark,
            borderRadius: BorderRadius.circular(14),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Text(_notice!, style: AppText.body.copyWith(color: Colors.white, fontWeight: FontWeight.w700)),
            ),
          ),
        ),
    ]);
  }
}
