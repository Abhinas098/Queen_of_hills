import 'package:flutter/material.dart';
import '../../core/naming.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import 'premium.dart';

/// Pill status chip. Pick the constructor that matches WHAT is being shown — the web labels and
/// colours the same word differently per screen (e.g. an order that is `served` reads "Completed"):
///  * [StatusChip.table]  — floor/table status (Available / Occupied / Reserved / Cleaning / Bill Printed…)
///  * [StatusChip.order]  — Order Management status (Draft / Pending / Cooking / Ready / Completed)
///  * [StatusChip.kot]    — Kitchen Display ticket status (Cooking / Ready / Served)
///  * [StatusChip.new]    — everything else (payment method, bill state, availability) — generic styling
class StatusChip extends StatelessWidget {
  final String label;
  final Color bg;
  final Color fg;
  final Color border;
  final double fontSize;

  const StatusChip._(this.label, this.bg, this.fg, this.border, this.fontSize,
      {super.key});

  /// Generic chip (bill state, payment method, availability).
  factory StatusChip(String status, {Key? key, double fontSize = 11.5}) {
    final c = AppColors.statusColor(status);
    return StatusChip._(
        _pretty(status), AppColors.statusSoft(status), c, c.withValues(alpha: 0.22), fontSize,
        key: key);
  }

  factory StatusChip.table(String status,
      {Key? key,
      bool billPrinted = false,
      bool hasSplitSession = false,
      bool isSplitPrinted = false,
      double fontSize = 11.5}) {
    final r = tableStatusStyle(status,
        billPrinted: billPrinted,
        hasSplitSession: hasSplitSession,
        isSplitPrinted: isSplitPrinted);
    return StatusChip._(r.label, r.style.bg, r.style.fg, r.style.fg.withValues(alpha: 0.20), fontSize,
        key: key);
  }

  factory StatusChip.order(String status, {Key? key, double fontSize = 11.5}) {
    final s = orderStatusStyle(status);
    return StatusChip._(orderStatusLabel(status), s.bg, s.fg,
        s.border == Colors.transparent ? s.fg.withValues(alpha: 0.20) : s.border, fontSize,
        key: key);
  }

  factory StatusChip.kot(String status, {Key? key, double fontSize = 11.5}) {
    final s = orderStatusStyle(status);
    return StatusChip._(kotStatusLabel(status), s.bg, s.fg,
        s.border == Colors.transparent ? s.fg.withValues(alpha: 0.20) : s.border, fontSize,
        key: key);
  }

  static String _pretty(String s) {
    if (s == 'bill-printed') return 'Bill printed';
    if (s.isEmpty) return '—';
    return paymentMethodLabel(s) == s ? s[0].toUpperCase() + s.substring(1) : paymentMethodLabel(s);
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppSpacing.radiusFull),
        border: Border.all(color: border, width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 5,
            height: 5,
            decoration: BoxDecoration(color: fg, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                  fontSize: fontSize,
                  height: 1.25,
                  fontWeight: FontWeight.w700,
                  color: fg,
                  letterSpacing: 0.1),
            ),
          ),
        ],
      ),
    );
  }
}

/// Small square-cornered status TAG for the top of a card — tinted fill, coloured text, no dot,
/// no border. Quieter than the [StatusChip] pill, so a screen full of cards stays calm and the
/// status still reads at a glance. Same labels / colours as the matching [StatusChip] factory.
class StatusTag extends StatelessWidget {
  final String label;
  final Color bg;
  final Color fg;
  const StatusTag._(this.label, this.bg, this.fg, {super.key});

  factory StatusTag.table(String status,
      {Key? key, bool billPrinted = false, bool hasSplitSession = false, bool isSplitPrinted = false}) {
    final r = tableStatusStyle(status,
        billPrinted: billPrinted, hasSplitSession: hasSplitSession, isSplitPrinted: isSplitPrinted);
    return StatusTag._(r.label, r.style.bg, r.style.fg, key: key);
  }

  factory StatusTag.order(String status, {Key? key}) {
    final s = orderStatusStyle(status);
    return StatusTag._(orderStatusLabel(status), s.bg, s.fg, key: key);
  }

  factory StatusTag.kot(String status, {Key? key}) {
    final s = orderStatusStyle(status);
    return StatusTag._(kotStatusLabel(status), s.bg, s.fg, key: key);
  }

  @override
  Widget build(BuildContext context) {
    // Sized by its own padding (no `alignment`, which would stretch the tag to the full width
    // it is offered): 11 dp text + 2 × 5.5 dp = 22 dp tall, as wide as its label.
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5.5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
      // Scales down rather than clipping a long label ("Split Bill Printed").
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Text(label,
            maxLines: 1,
            style: TextStyle(
                fontSize: 11, height: 1.0, fontWeight: FontWeight.w800, letterSpacing: 0.2, color: fg)),
      ),
    );
  }
}

/// Veg / non-veg marker matching Indian restaurant convention.
class DietMark extends StatelessWidget {
  final String type;
  const DietMark(this.type, {super.key});

  @override
  Widget build(BuildContext context) {
    final veg = type.toLowerCase() != 'non-veg';
    final c = veg ? AppColors.veg : AppColors.nonVeg;
    return Container(
      width: 16,
      height: 16,
      decoration: BoxDecoration(
        border: Border.all(color: c, width: 1.6),
        borderRadius: BorderRadius.circular(5),
        color: c.withValues(alpha: 0.08),
      ),
      child: Center(
        child: Container(
          width: 6,
          height: 6,
          decoration: BoxDecoration(
            color: c,
            shape: veg ? BoxShape.circle : BoxShape.rectangle,
            borderRadius: veg ? null : BorderRadius.circular(1),
          ),
        ),
      ),
    );
  }
}

class SectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;
  final int? count;
  const SectionHeader(this.title,
      {super.key, this.actionLabel, this.onAction, this.count});

  @override
  Widget build(BuildContext context) {
    return EyebrowHeader(title,
        actionLabel: actionLabel, onAction: onAction, count: count);
  }
}
