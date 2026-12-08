import '../../core/i18n/material.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_text.dart';

/// The card used on hub screens (More tab, Masters): white card with a soft border, one soft
/// peach icon tile with a deep-orange icon, centred label — a single tone, no per-item colours.
/// Put it in a fixed-height [SizedBox] / use [height]; lay several out with `Wrap` (not a shrink-wrapped
/// GridView, which keeps an empty row of space under a partly filled last row).
class HubCard extends StatelessWidget {
  final IconData icon;
  final String label;

  /// Small muted line under the label (e.g. "12 entries").
  final String? caption;
  final VoidCallback onTap;

  /// Bigger card for screens with only a few of them (two per row): larger tile, icon and text.
  /// The look is identical, just scaled — same colours, same single tone.
  final bool large;
  final double? height;

  const HubCard({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.caption,
    this.large = false,
    this.height,
  });

  @override
  Widget build(BuildContext context) {
    final radius = large ? 20.0 : 16.0;
    return SizedBox(
      height: height ?? (large ? 156 : 98),
      child: Semantics(
        button: true,
        label: caption == null ? label : '$label, $caption',
        child: Material(
          color: Colors.white,
          borderRadius: BorderRadius.circular(radius),
          elevation: 0,
          child: InkWell(
            borderRadius: BorderRadius.circular(radius),
            onTap: onTap,
            child: Container(
              decoration: BoxDecoration(
                  border: Border.all(color: AppColors.lineSoft),
                  borderRadius: BorderRadius.circular(radius),
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.shadow.withValues(alpha: 0.05),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ]),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(
                    width: large ? 60 : 42,
                    height: large ? 60 : 42,
                    decoration: BoxDecoration(
                        color: AppColors.primarySoft,
                        borderRadius: BorderRadius.circular(large ? 18 : 13)),
                    child: Icon(icon, color: AppColors.primaryDeep, size: large ? 30 : 24),
                  ),
                  SizedBox(height: large ? 12 : 7),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: Text(label,
                        textAlign: TextAlign.center,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                            fontSize: large ? 14.5 : 12, fontWeight: FontWeight.w700, height: 1.15)),
                  ),
                  if (caption != null) ...[
                    SizedBox(height: large ? 4 : 2),
                    Text(caption!, style: AppText.caption.copyWith(fontSize: large ? 12 : 10.5)),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
