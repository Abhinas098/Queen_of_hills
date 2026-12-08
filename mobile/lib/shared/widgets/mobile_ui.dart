import '../../core/i18n/material.dart';
import 'package:flutter/services.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';

/// Shared mobile-grade UI kit — one language for Floor / Kitchen / Orders /
/// Takeaway / Menu so every tab feels like the Dashboard: warm paper,
/// generous whitespace, tabular numbers, small clean gradients, quiet motion.
///
/// Nothing here talks to Riverpod — pure presentation, safe to reuse anywhere.
class MobileHero extends StatelessWidget {
  final String title;
  final String subtitle;
  final bool live;
  final List<MobileHeroStat> stats;
  final Widget? trailing;
  const MobileHero({
    super.key,
    required this.title,
    required this.subtitle,
    this.live = true,
    this.stats = const [],
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 0),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF2C1F16), Color(0xFF45291A)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(AppSpacing.radiusXl),
        boxShadow: [
          BoxShadow(
            color: AppColors.char.withValues(alpha: 0.26),
            blurRadius: 20,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(children: [
        // Soft ember glow in the corner — the "small clean gradient" accent.
        Positioned(
          right: -34,
          top: -48,
          child: Container(
            width: 150,
            height: 150,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(colors: [
                AppColors.primary.withValues(alpha: 0.38),
                AppColors.primary.withValues(alpha: 0.0),
              ]),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              if (live) ...[
                Container(
                  width: 7,
                  height: 7,
                  decoration: const BoxDecoration(
                      color: AppColors.success, shape: BoxShape.circle),
                ),
                const SizedBox(width: 6),
              ],
              Expanded(
                child: Text(
                  subtitle.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.eyebrow
                      .copyWith(color: AppColors.peach, letterSpacing: 1.2),
                ),
              ),
              trailing ?? const SizedBox.shrink(),
            ]),
            const SizedBox(height: 5),
            Text(title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.h1.copyWith(
                    color: Colors.white, fontSize: 21, letterSpacing: -0.4)),
            if (stats.isNotEmpty) ...[
              const SizedBox(height: 12),
              Row(children: [
                for (var i = 0; i < stats.length; i++) ...[
                  Expanded(child: _HeroStat(stat: stats[i])),
                  if (i != stats.length - 1)
                    Container(
                        width: 1,
                        height: 28,
                        margin: const EdgeInsets.symmetric(horizontal: 10),
                        color: Colors.white.withValues(alpha: 0.14)),
                ],
              ]),
            ],
          ]),
        ),
      ]),
    );
  }
}

class MobileHeroStat {
  final String value;
  final String label;
  const MobileHeroStat(this.value, this.label);
}

class _HeroStat extends StatelessWidget {
  final MobileHeroStat stat;
  const _HeroStat({required this.stat});
  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(stat.value,
                maxLines: 1,
                style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 17,
                    fontFeatures: [FontFeature.tabularFigures()])),
          ),
          const SizedBox(height: 2),
          Text(stat.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppText.caption.copyWith(color: Colors.white60)),
        ],
      );
}

/// Rounded search field used on every list screen — 48px tall, white,
/// hairline border, clear button, no harsh outline.
class MobileSearchBar extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String>? onChanged;
  const MobileSearchBar(
      {super.key,
      required this.controller,
      required this.hint,
      this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 48,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
        border: Border.all(color: AppColors.lineSoft),
        boxShadow: [
          BoxShadow(
              color: AppColors.shadow.withValues(alpha: 0.04),
              blurRadius: 10,
              offset: const Offset(0, 3)),
        ],
      ),
      child: TextField(
        controller: controller,
        onChanged: onChanged,
        textInputAction: TextInputAction.search,
        style: AppText.body.copyWith(fontSize: 14),
        decoration: InputDecoration(
          hintText: tr(hint),
          filled: false,
          border: InputBorder.none,
          enabledBorder: InputBorder.none,
          focusedBorder: InputBorder.none,
          prefixIcon:
              const Icon(Icons.search_rounded, color: AppColors.muted, size: 20),
          suffixIcon: controller.text.isNotEmpty
              ? IconButton(
                  icon: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(
                        color: AppColors.canvasDeep,
                        shape: BoxShape.circle),
                    child: const Icon(Icons.close_rounded,
                        size: 13, color: AppColors.slate),
                  ),
                  onPressed: () {
                    controller.clear();
                    onChanged?.call('');
                  },
                )
              : null,
          contentPadding: const EdgeInsets.symmetric(vertical: 13),
        ),
      ),
    );
  }
}

/// Number bubble used inside chips and tabs. Grows with its digits and keeps a
/// fixed 20px height with the text centred, so a count is NEVER clipped — not
/// at 1 digit, not at 4, not under a larger system font.
class CountBadge extends StatelessWidget {
  final int count;
  final bool selected;

  /// Tint for the unselected state (defaults to a neutral toasted grey).
  final Color? tint;
  const CountBadge(
      {super.key, required this.count, this.selected = false, this.tint});

  @override
  Widget build(BuildContext context) {
    final base = tint ?? AppColors.slate;
    return AnimatedContainer(
      duration: AppSpacing.fast,
      // Fixed height: `alignment` alone would stretch the badge to its parent's full height.
      height: 20,
      constraints: const BoxConstraints(minWidth: 20),
      padding: const EdgeInsets.symmetric(horizontal: 6),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: selected
            ? Colors.white.withValues(alpha: 0.26)
            : (tint == null
                ? AppColors.canvasDeep
                : base.withValues(alpha: 0.13)),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Text('$count',
          maxLines: 1,
          textHeightBehavior: const TextHeightBehavior(
              applyHeightToFirstAscent: false, applyHeightToLastDescent: false),
          style: TextStyle(
              fontSize: 11.5,
              height: 1.0,
              fontWeight: FontWeight.w800,
              color: selected ? Colors.white : base,
              fontFeatures: const [FontFeature.tabularFigures()])),
    );
  }
}

/// Horizontal filter pills with optional counts / status dots.
/// [tone] picks the selected language per page so filters don't all look
/// alike: ember (default gradient fill), ink (black gradient fill) or
/// light (white pill, ember border + text — calm, barely any colour).
/// Fixed 36px pill inside a 48px rail so nothing (text, count, shadow) clips.
class FilterPills<T> extends StatelessWidget {
  final List<FilterPillItem<T>> items;

  /// Single selection — or pass [selectedSet] when several pills can be on at once
  /// (e.g. a diet filter AND a category).
  final T? selected;
  final Set<T>? selectedSet;
  final ValueChanged<T> onSelect;
  final ValueChanged<T>? onLongPress;
  final PillTone tone;
  const FilterPills(
      {super.key,
      required this.items,
      this.selected,
      this.selectedSet,
      required this.onSelect,
      this.onLongPress,
      this.tone = PillTone.ember})
      : assert(selected != null || selectedSet != null);

  @override
  Widget build(BuildContext context) {
    return TextScaleCap(child: SizedBox(
      height: 48,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        // Let the selected pill's soft shadow breathe outside the rail.
        clipBehavior: Clip.none,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        itemCount: items.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final it = items[i];
          final sel = selectedSet?.contains(it.value) ?? it.value == selected;
          final fill = switch (tone) {
            PillTone.ember => AppColors.emberGradient,
            PillTone.ink => AppColors.inkGradient,
            PillTone.light => null,
          };
          final labelColor = switch (tone) {
            PillTone.light => sel ? AppColors.primaryDeep : AppColors.slate,
            _ => sel ? Colors.white : AppColors.slate,
          };
          final borderColor = switch (tone) {
            PillTone.light =>
              sel ? AppColors.primary.withValues(alpha: 0.55) : AppColors.line,
            _ => sel ? Colors.transparent : AppColors.line,
          };
          final glowColor = switch (tone) {
            PillTone.ember => AppColors.primary,
            PillTone.ink => AppColors.ink,
            PillTone.light => Colors.transparent,
          };
          return GestureDetector(
            onTap: () {
              HapticFeedback.selectionClick();
              onSelect(it.value);
            },
            onLongPress:
                onLongPress == null ? null : () => onLongPress!(it.value),
            child: AnimatedContainer(
              duration: AppSpacing.fast,
              curve: AppSpacing.easeOut,
              height: 36,
              padding: EdgeInsets.fromLTRB(
                  it.icon != null || it.dot != null ? 11 : 14,
                  0,
                  it.count != null ? 7 : 14,
                  0),
              decoration: BoxDecoration(
                gradient: sel ? fill : null,
                color: sel ? null : Colors.white,
                borderRadius: BorderRadius.circular(AppSpacing.radiusFull),
                border: Border.all(color: borderColor, width: 1),
                boxShadow: sel && tone != PillTone.light
                    ? [
                        BoxShadow(
                            color: glowColor.withValues(alpha: 0.30),
                            blurRadius: 10,
                            offset: const Offset(0, 3))
                      ]
                    : null,
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                if (it.dot != null) ...[
                  Container(
                    width: 8,
                    height: 8,
                    decoration: BoxDecoration(
                        color: sel && tone != PillTone.light
                            ? Colors.white
                            : it.dot,
                        shape: BoxShape.circle),
                  ),
                  const SizedBox(width: 7),
                ] else if (it.icon != null) ...[
                  Icon(it.icon,
                      size: 16, color: sel && tone == PillTone.ember ? Colors.white : (sel ? labelColor : AppColors.slate)),
                  const SizedBox(width: 6),
                ],
                Text(it.label,
                    maxLines: 1,
                    style: TextStyle(
                        fontSize: 13,
                        height: 1.2,
                        fontWeight: sel ? FontWeight.w800 : FontWeight.w600,
                        color: labelColor)),
                if (it.count != null) ...[
                  const SizedBox(width: 7),
                  CountBadge(
                      count: it.count!,
                      selected: sel && tone != PillTone.light),
                ],
              ]),
            ),
          );
        },
      ),
    ));
  }
}

class FilterPillItem<T> {
  final T value;
  final String label;
  final int? count;
  final IconData? icon;

  /// Status colour dot shown before the label (replaces [icon]).
  final Color? dot;
  const FilterPillItem(
      {required this.value,
      required this.label,
      this.count,
      this.icon,
      this.dot});
}

/// Selected-state language for [FilterPills].
enum PillTone {
  /// Ember gradient fill, white text (default).
  ember,

  /// Black gradient fill, white text.
  ink,

  /// White pill; selection reads through an ember border + ember text.
  /// Barely any colour — for rails that sit under an already-strong filter.
  light,
}

/// Full-width segmented control (Dining | Bar, All | Cooking | Ready | Served).
/// Recessed toasted track, the selected segment is a raised ember-gradient
/// thumb. Labels scale down instead of clipping on a 320dp phone.
class SegmentTabs<T> extends StatelessWidget {
  final List<SegmentTabItem<T>> items;
  final T selected;
  final ValueChanged<T> onSelect;
  final EdgeInsetsGeometry margin;

  /// Active thumb fill — ember by default; pass [AppColors.inkGradient]
  /// for a black thumb (Floor room tabs) so pages don't all look alike.
  final LinearGradient activeGradient;
  final Color activeGlow;

  const SegmentTabs({
    super.key,
    required this.items,
    required this.selected,
    required this.onSelect,
    this.margin = const EdgeInsets.fromLTRB(16, 6, 16, 6),
    this.activeGradient = AppColors.emberGradient,
    this.activeGlow = AppColors.primary,
  });

  @override
  Widget build(BuildContext context) {
    return TextScaleCap(child: Container(
      height: 48,
      margin: margin,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: AppColors.canvasDeep,
        borderRadius: BorderRadius.circular(AppSpacing.radiusMd + 2),
      ),
      child: Row(children: [
        for (final it in items)
          Expanded(
            // Width follows the content, so a long label ("Completed") keeps the same type size
            // as a short one ("All") instead of being scaled down to an equal-width slot.
            flex: it.label.length + (it.count != null ? 6 : 0) + (it.icon != null ? 3 : 0),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                HapticFeedback.selectionClick();
                onSelect(it.value);
              },
              child: AnimatedContainer(
                duration: AppSpacing.normal,
                curve: AppSpacing.easeOut,
                alignment: Alignment.center,
                padding: const EdgeInsets.symmetric(horizontal: 4),
                decoration: BoxDecoration(
                  gradient: it.value == selected ? activeGradient : null,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusMd - 2),
                  boxShadow: it.value == selected
                      ? [
                          BoxShadow(
                              color: activeGlow.withValues(alpha: 0.30),
                              blurRadius: 10,
                              offset: const Offset(0, 3))
                        ]
                      : null,
                ),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    if (it.icon != null) ...[
                      Icon(it.icon,
                          size: 16,
                          color: it.value == selected
                              ? Colors.white
                              : AppColors.slate),
                      const SizedBox(width: 6),
                    ],
                    Text(it.label,
                        maxLines: 1,
                        style: TextStyle(
                            fontSize: 13,
                            height: 1.2,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.1,
                            color: it.value == selected
                                ? Colors.white
                                : AppColors.slate)),
                    if (it.count != null) ...[
                      const SizedBox(width: 6),
                      CountBadge(
                          count: it.count!,
                          selected: it.value == selected,
                          // Neutral badges need a tint here: the track is the same toasted
                          // colour as the default badge, which would vanish into it.
                          tint: it.tint ?? AppColors.slate),
                    ],
                  ]),
                ),
              ),
            ),
          ),
      ]),
    ));
  }
}

class SegmentTabItem<T> {
  final T value;
  final String label;
  final int? count;
  final IconData? icon;
  final Color? tint;
  const SegmentTabItem(
      {required this.value,
      required this.label,
      this.count,
      this.icon,
      this.tint});
}

/// Colour family for [GradientButton] / [CardActions].
enum ActionTone { ember, ink, success, info, danger }

extension ActionToneStyle on ActionTone {
  LinearGradient get gradient => switch (this) {
        ActionTone.ember => AppColors.emberGradient,
        ActionTone.ink => AppColors.inkGradient,
        ActionTone.success => AppColors.successGradient,
        ActionTone.info => AppColors.infoGradient,
        ActionTone.danger => AppColors.dangerGradient,
      };

  Color get glow => switch (this) {
        ActionTone.ember => AppColors.primary,
        ActionTone.ink => AppColors.ink,
        ActionTone.success => AppColors.success,
        ActionTone.info => AppColors.info,
        ActionTone.danger => AppColors.error,
      };
}

/// The one button of the mobile app: soft two-stop gradient, a tinted shadow,
/// white label that scales down instead of clipping, haptic on tap.
class GradientButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final ActionTone tone;
  final double height;
  final double radius;
  final double fontSize;

  /// Fill the parent's width (default) or hug the content.
  final bool expand;
  const GradientButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.tone = ActionTone.ember,
    this.height = 46,
    this.radius = 14,
    this.fontSize = 14,
    this.expand = true,
  });

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null;
    final r = BorderRadius.circular(radius);
    final content = FittedBox(
      fit: BoxFit.scaleDown,
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[
          Icon(icon, size: fontSize + 4, color: Colors.white),
          const SizedBox(width: 7),
        ],
        Text(label,
            maxLines: 1,
            style: TextStyle(
                fontSize: fontSize,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.1,
                color: enabled ? Colors.white : const Color(0xFFA89E90))),
      ]),
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: enabled ? tone.gradient : null,
        color: enabled ? null : const Color(0xFFE3DACA),
        borderRadius: r,
        boxShadow: enabled
            ? [
                BoxShadow(
                    color: tone.glow.withValues(alpha: 0.26),
                    blurRadius: 10,
                    offset: const Offset(0, 4)),
              ]
            : null,
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          borderRadius: r,
          onTap: enabled
              ? () {
                  HapticFeedback.mediumImpact();
                  onPressed!();
                }
              : null,
          child: Container(
            height: height,
            width: expand ? double.infinity : null,
            padding: EdgeInsets.symmetric(horizontal: expand ? 10 : 16),
            alignment: Alignment.center,
            child: content,
          ),
        ),
      ),
    );
  }
}

/// Quiet square icon button that sits beside a [GradientButton] in a card.
class SquareIconButton extends StatelessWidget {
  final IconData icon;
  final String? tooltip;
  final VoidCallback onTap;
  final double size;
  final Color color;

  /// Soft tinted background instead of white (e.g. primaryFaint for ember icons).
  final Color? fill;
  const SquareIconButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.tooltip,
    this.size = 46,
    this.color = AppColors.primaryDeep,
    this.fill,
  });

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tr(tooltip ?? ''),
      child: Material(
        color: fill ?? Colors.white,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () {
            HapticFeedback.selectionClick();
            onTap();
          },
          child: Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              border: Border.all(
                  color: fill == null
                      ? AppColors.line
                      : color.withValues(alpha: 0.18),
                  width: 1),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(icon, color: color, size: 20),
          ),
        ),
      ),
    );
  }
}

/// Primary mobile action row inside cards — one full-width gradient button
/// + an optional square icon button. 46px tall, 14 radius.
class CardActions extends StatelessWidget {
  final String primaryLabel;
  final IconData primaryIcon;
  final VoidCallback onPrimary;

  /// Back-compat shortcut for `primaryTone: ActionTone.ember`.
  final bool primaryEmber;
  final ActionTone? primaryTone;

  /// Long-press / screen-reader hint for the primary button (e.g. "Quick pay" on Collect).
  final String? primaryTooltip;
  final IconData? secondaryIcon;
  final String? secondaryTooltip;
  final VoidCallback? onSecondary;
  const CardActions({
    super.key,
    required this.primaryLabel,
    required this.primaryIcon,
    required this.onPrimary,
    this.primaryEmber = false,
    this.primaryTone,
    this.primaryTooltip,
    this.secondaryIcon,
    this.secondaryTooltip,
    this.onSecondary,
  });

  @override
  Widget build(BuildContext context) {
    final tone =
        primaryTone ?? (primaryEmber ? ActionTone.ember : ActionTone.ink);
    final primary = GradientButton(
      label: primaryLabel,
      icon: primaryIcon,
      tone: tone,
      height: 44,
      fontSize: 13.5,
      onPressed: onPrimary,
    );
    return Row(children: [
      Expanded(
        child: primaryTooltip == null
            ? primary
            : Tooltip(message: tr(primaryTooltip!), child: primary),
      ),
      if (secondaryIcon != null && onSecondary != null) ...[
        const SizedBox(width: 8),
        SquareIconButton(
          icon: secondaryIcon!,
          tooltip: tr(secondaryTooltip),
          size: 44,
          onTap: onSecondary!,
          color: tone == ActionTone.ember
              ? AppColors.primaryDeep
              : AppColors.ink,
        ),
      ],
    ]);
  }
}

/// Staggered entrance wrapper for grid/list items.
class Entrance extends StatefulWidget {
  final int index;
  final Widget child;
  const Entrance({super.key, required this.index, required this.child});
  @override
  State<Entrance> createState() => _EntranceState();
}

class _EntranceState extends State<Entrance>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;
  @override
  void initState() {
    super.initState();
    _c = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 320));
    _fade = CurvedAnimation(parent: _c, curve: Curves.easeOut);
    _slide = Tween(begin: const Offset(0, 0.10), end: Offset.zero)
        .animate(CurvedAnimation(parent: _c, curve: Curves.easeOutCubic));
    // Only the first screenful animates in. Rows reached by scrolling appear at once — fading each
    // one in as it is built reads as lag on a long list.
    if (widget.index >= 8) {
      _c.value = 1;
      return;
    }
    Future.delayed(Duration(milliseconds: 30 + widget.index * 50), () {
      if (mounted) _c.forward();
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
      opacity: _fade, child: SlideTransition(position: _slide, child: widget.child));
}

/// Caps the system text scale for a dense block (cards, tab bars, chip rails) so a phone set to
/// "Largest" font does not push counts / labels out of their fixed-height boxes. Everything stays
/// larger than normal text — just not unbounded. Long-form reading text should NOT use this.
class TextScaleCap extends StatelessWidget {
  final double max;
  final Widget child;
  const TextScaleCap({super.key, this.max = 1.15, required this.child});

  @override
  Widget build(BuildContext context) =>
      MediaQuery.withClampedTextScaling(maxScaleFactor: max, child: child);
}

// ── Summary stat strip (adaptive) ────────────────────────────────────────────

/// One figure in a [StatStrip].
class StatItem {
  final String value;
  final String label;
  final Color? color;
  const StatItem(this.value, this.label, {this.color});
}

/// Evenly spaced summary figures (e.g. Cash / Card / UPI / BTC / HO Adv on a dark hero card).
///
/// Every value stays on ONE line. While all values fit, the strip is a single row exactly like
/// before; only when a value is too wide for its share (large amounts, big system font) does it
/// re-flow into fewer columns — the cells that don't fit move to a centred second row — instead of
/// breaking a number like "₹1,19,956" across lines. A last-resort scale-down guards extreme widths.
class StatStrip extends StatelessWidget {
  final List<StatItem> items;
  final Color valueColor;
  final Color labelColor;
  final double valueSize;
  const StatStrip({
    super.key,
    required this.items,
    this.valueColor = Colors.white,
    this.labelColor = Colors.white60,
    this.valueSize = 15,
  });

  static const _gap = 6.0;

  @override
  Widget build(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    final valueStyle = AppText.title.copyWith(fontSize: valueSize, color: valueColor);
    final labelStyle = AppText.caption.copyWith(color: labelColor);
    return LayoutBuilder(builder: (context, c) {
      final width = c.maxWidth;
      double textWidth(String s, TextStyle st) {
        final p = TextPainter(
          text: TextSpan(text: s, style: st),
          textDirection: TextDirection.ltr,
          textScaler: scaler,
          maxLines: 1,
        )..layout();
        return p.width;
      }

      final needed = items
          .map((i) => [textWidth(i.value, valueStyle), textWidth(i.label, labelStyle)]
              .reduce((a, b) => a > b ? a : b))
          .fold<double>(0, (m, w) => w > m ? w : m);
      // Widest column count (n, then 3, then 2) whose cells fit the widest value.
      final n = items.length;
      final candidates = <int>{n, if (n > 3) 3, if (n > 2) 2}.toList()..sort((a, b) => b - a);
      var cols = candidates.last;
      for (final k in candidates) {
        if (width / k - _gap >= needed) {
          cols = k;
          break;
        }
      }
      final cell = width / cols;
      return Wrap(
        alignment: WrapAlignment.center,
        runSpacing: 10,
        children: [
          for (final i in items)
            SizedBox(
              width: cell,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: _gap / 2),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(i.value,
                        maxLines: 1,
                        softWrap: false,
                        style: i.color == null ? valueStyle : valueStyle.copyWith(color: i.color)),
                  ),
                  Text(i.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: labelStyle),
                ]),
              ),
            ),
        ],
      );
    });
  }
}

// ── Card footer actions ─────────────────────────────────────────────────────

enum CardActionTone { neutral, primary, danger, solid }

/// Compact pill button for a list card's footer: fixed 36 px height, icon + label, never
/// stretches (the app theme gives Filled/Outlined buttons an infinite min width and 50+ px
/// height, and TextButtons a 48 px tap row each — stacked, those made cards very tall).
class CardAction extends StatelessWidget {
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final CardActionTone tone;
  const CardAction({
    super.key,
    required this.label,
    required this.icon,
    required this.onPressed,
    this.tone = CardActionTone.neutral,
  });

  @override
  Widget build(BuildContext context) {
    final (Color fg, Color bg, Color border) = switch (tone) {
      CardActionTone.solid => (Colors.white, AppColors.ink, AppColors.ink),
      CardActionTone.primary => (AppColors.primaryDeep, AppColors.primarySoft, AppColors.primarySoft),
      CardActionTone.danger => (AppColors.error, Colors.white, AppColors.error.withValues(alpha: 0.35)),
      CardActionTone.neutral => (AppColors.slate, Colors.white, AppColors.line),
    };
    return Material(
      color: bg,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(color: border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onPressed,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 36),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, size: 16, color: fg),
              const SizedBox(width: 6),
              Flexible(
                child: Text(label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: fg)),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Thin divider + one wrapping row of [CardAction]s — every footer action of a card in a single,
/// tight block. [trailing] (e.g. a destructive Void) is pushed to the end of the last line.
class CardActionBar extends StatelessWidget {
  final List<Widget> actions;
  final Widget? trailing;
  const CardActionBar({super.key, required this.actions, this.trailing});

  @override
  Widget build(BuildContext context) {
    if (actions.isEmpty && trailing == null) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      const SizedBox(height: 10),
      const Divider(height: 1, color: AppColors.lineSoft),
      const SizedBox(height: 10),
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(child: Wrap(spacing: 8, runSpacing: 8, children: actions)),
        if (trailing != null) ...[const SizedBox(width: 8), trailing!],
      ]),
    ]);
  }
}
