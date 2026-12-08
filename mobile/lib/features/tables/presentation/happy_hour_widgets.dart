import '../../../core/i18n/material.dart';
import '../../../core/utils/format.dart';

/// Happy Hour colours — the web's royal purple (#6D28D9 → #4C1D95), used on every Happy Hour surface.
abstract final class HhColors {
  static const start = Color(0xFF6D28D9);
  static const end = Color(0xFF4C1D95);
  static const soft = Color(0xFFF3EEFF);
  static const gradient = LinearGradient(colors: [start, end], begin: Alignment.topLeft, end: Alignment.bottomRight);
}

/// The small purple text under an offer line ("Happy Hour (normal Rs.200.00)" / "Happy Hour FREE …").
class HappyHourLineNote extends StatelessWidget {
  final String text;
  const HappyHourLineNote({super.key, required this.text});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 1),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.schedule_rounded, size: 12, color: HhColors.start),
          const SizedBox(width: 3),
          Flexible(
            child: Text(text,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: HhColors.start)),
          ),
        ]),
      );
}

/// Order header bar (web HappyHourBar): shown while an offer runs on this order's channel, or while
/// Happy Hour is off for this order. [onSwitch] is null for staff without `happy-hour-switch` — they
/// only see the state. In grace time the switch turns the grace on/off.
class HappyHourBarView extends StatelessWidget {
  final bool running;
  final DateTime? endsAt;
  final bool grace;
  final int graceSeconds;
  final bool off;
  final bool busy;
  final ValueChanged<bool>? onSwitch;
  const HappyHourBarView({
    super.key,
    required this.running,
    required this.endsAt,
    required this.grace,
    required this.graceSeconds,
    required this.off,
    this.busy = false,
    this.onSwitch,
  });

  static String _clock(DateTime t) {
    final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
    return '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'am' : 'pm'}';
  }

  @override
  Widget build(BuildContext context) {
    if (!running && !off) return const SizedBox.shrink();
    final title = grace ? 'Happy Hour ended' : 'Happy Hour Running';
    final showOff = off && !grace;
    final graceHint = off ? 'Turn on to apply the offer' : 'Grace time on';
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: off ? const Color(0xFFF8FAFC) : const Color(0xFFF5F3FF),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: off ? const Color(0xFFCBD5E1) : const Color(0xFFC4B5FD), width: 1.5),
      ),
      child: Row(children: [
        if (grace && endsAt != null) ...[
          _GraceCountdown(endsAt: endsAt!, totalSeconds: graceSeconds),
          const SizedBox(width: 8),
        ],
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(showOff ? 'Happy Hour is off for this order' : title,
                style: TextStyle(
                    fontSize: 13, fontWeight: FontWeight.w900, color: off ? const Color(0xFF64748B) : const Color(0xFF5B21B6))),
            if (!showOff && endsAt != null)
              Text('${grace ? '$graceHint · ' : ''}Till ${_clock(endsAt!)}',
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: HhColors.end)),
          ]),
        ),
        if (onSwitch != null)
          Switch(
            value: !off,
            activeThumbColor: HhColors.start,
            activeTrackColor: HhColors.start.withValues(alpha: 0.45),
            onChanged: busy ? null : onSwitch,
          ),
      ]),
    );
  }
}

/// Seconds left of the grace time, ticking (web GraceCountdown ring).
class _GraceCountdown extends StatelessWidget {
  final DateTime endsAt;
  final int totalSeconds;
  const _GraceCountdown({required this.endsAt, required this.totalSeconds});

  @override
  Widget build(BuildContext context) => StreamBuilder<int>(
        stream: Stream.periodic(const Duration(seconds: 1), (i) => i),
        builder: (_, _) {
          final left = endsAt.difference(DateTime.now()).inSeconds.clamp(0, 1 << 30);
          final frac = totalSeconds > 0 ? (left / totalSeconds).clamp(0.0, 1.0) : 0.0;
          return SizedBox(
            width: 34,
            height: 34,
            child: Stack(alignment: Alignment.center, children: [
              CircularProgressIndicator(
                  value: frac.toDouble(),
                  strokeWidth: 3,
                  color: HhColors.start,
                  backgroundColor: const Color(0xFFE9D5FF)),
              Text(left >= 60 ? '${(left / 60).ceil()}m' : '${left}s',
                  style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: HhColors.end)),
            ]),
          );
        },
      );
}

/// Purple offer badge on a menu item (web MenuItemCard Happy Hour badge).
class HappyHourBadge extends StatelessWidget {
  final String text;
  const HappyHourBadge({super.key, required this.text});

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(top: 3),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
        decoration: BoxDecoration(color: HhColors.soft, borderRadius: BorderRadius.circular(6)),
        child: Text(text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: HhColors.start)),
      );
}

/// The price side of one rate choice: the actual price, and what a running Happy Hour makes of it
/// (web RatePrice).
class HappyHourRatePrice extends StatelessWidget {
  final double price;
  final ({double offerPrice, String buyGetText, bool atBill})? offer;
  const HappyHourRatePrice({super.key, required this.price, this.offer});

  @override
  Widget build(BuildContext context) {
    final o = offer;
    if (o == null) return Text(inr(price));
    final reduced = o.offerPrice < price;
    final note = [o.buyGetText, if (o.atBill) 'at billing'].where((s) => s.isNotEmpty).join(' · ');
    return Column(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Row(mainAxisSize: MainAxisSize.min, children: [
          Text(inr(price),
              style: reduced ? const TextStyle(fontSize: 12, color: Colors.grey, decoration: TextDecoration.lineThrough) : null),
          if (reduced) ...[
            const SizedBox(width: 8),
            Text(inr(o.offerPrice), style: const TextStyle(fontWeight: FontWeight.w800, color: HhColors.end)),
          ],
        ]),
        if (note.isNotEmpty)
          Text(note, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: HhColors.end)),
      ],
    );
  }
}

/// "Add N Free" hint for a Buy X Get Y item (web FreeUnitHint).
class FreeUnitHintTile extends StatelessWidget {
  final String name;
  final int free;
  final VoidCallback onAdd;
  const FreeUnitHintTile({super.key, required this.name, required this.free, required this.onAdd});

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.fromLTRB(12, 6, 6, 6),
        decoration: BoxDecoration(
          color: HhColors.soft,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFC4B5FD)),
        ),
        child: Row(children: [
          const Icon(Icons.card_giftcard_rounded, size: 18, color: HhColors.start),
          const SizedBox(width: 8),
          Expanded(
            child: Text('$name: $free free ${free == 1 ? 'unit' : 'units'} available',
                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: HhColors.end)),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
                backgroundColor: HhColors.start, minimumSize: const Size(64, 34), padding: const EdgeInsets.symmetric(horizontal: 12)),
            onPressed: onAdd,
            child: const Text('Add 1 Free'),
          ),
        ]),
      );
}

/// "Happy Hour" / "FREE" chip on an order-panel line (web OrderPanel chip).
class HappyHourChip extends StatelessWidget {
  final bool free;
  const HappyHourChip({super.key, this.free = false});

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(left: 6),
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
        decoration: BoxDecoration(gradient: HhColors.gradient, borderRadius: BorderRadius.circular(6)),
        child: Text(free ? 'FREE' : 'Happy Hour',
            style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w800, color: Colors.white)),
      );
}
