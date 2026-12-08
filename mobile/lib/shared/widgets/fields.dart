import '../../core/i18n/material.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';
import '../../core/theme/app_text.dart';

/// Static heading above a form field. A trailing `*` in [text] (or [required]) renders exactly ONE
/// red star — never type the star into a plain string heading, it would render grey.
class FieldLabel extends StatelessWidget {
  final String text;
  final bool required;
  final EdgeInsetsGeometry padding;
  const FieldLabel(this.text,
      {super.key,
      this.required = false,
      this.padding = const EdgeInsets.only(bottom: 4, top: 12)});

  @override
  Widget build(BuildContext context) {
    final starred = required || text.trimRight().endsWith('*');
    final clean = text.replaceAll('*', '').trim();
    return Padding(
      padding: padding,
      child: Text.rich(TextSpan(
        text: clean,
        style: AppText.caption.copyWith(fontWeight: FontWeight.w700),
        children: starred
            ? const [
                TextSpan(
                    text: ' *',
                    style: TextStyle(color: AppColors.error, fontWeight: FontWeight.w800))
              ]
            : null,
      )),
    );
  }
}

/// Debounced search field used across list screens.
class SearchField extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onFilter;
  final bool showFilter;
  const SearchField(
      {super.key,
      required this.controller,
      this.hint = 'Search…',
      this.onChanged,
      this.onFilter,
      this.showFilter = false});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: TextField(
            controller: controller,
            onChanged: onChanged,
            textInputAction: TextInputAction.search,
            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500),
            decoration: InputDecoration(
              hintText: tr(hint),
              prefixIcon:
                  const Icon(Icons.search_rounded, color: AppColors.muted, size: 20),
              suffixIcon: controller.text.isNotEmpty
                  ? IconButton(
                      icon: Container(
                        padding: const EdgeInsets.all(4),
                        decoration: const BoxDecoration(
                          color: AppColors.lineSoft,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(Icons.close_rounded,
                            size: 13, color: AppColors.slate),
                      ),
                      onPressed: () {
                        controller.clear();
                        onChanged?.call('');
                      },
                    )
                  : null,
              contentPadding:
                  const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            ),
          ),
        ),
        if (showFilter) ...[
          const SizedBox(width: AppSpacing.sm),
          GestureDetector(
            onTap: onFilter,
            child: Container(
              width: AppSpacing.touchTarget,
              height: AppSpacing.touchTarget,
              decoration: BoxDecoration(
                color: AppColors.ink,
                borderRadius:
                    BorderRadius.circular(AppSpacing.radiusMd),
              ),
              child: const Icon(Icons.tune_rounded,
                  color: Colors.white, size: 20),
            ),
          ),
        ],
      ],
    );
  }
}

Future<bool> confirmDialog(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Confirm',
  bool danger = false,
}) async {
  final res = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title,
          style: AppText.h2.copyWith(fontSize: 17)),
      content: Text(message,
          style: AppText.bodySm.copyWith(height: 1.55)),
      actions: [
        TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text('Cancel',
                style: TextStyle(
                    color: AppColors.slate,
                    fontWeight: FontWeight.w700))),
        GestureDetector(
          onTap: () => Navigator.of(ctx).pop(true),
          child: Container(
            padding: const EdgeInsets.symmetric(
                horizontal: 20, vertical: 12),
            decoration: BoxDecoration(
              color: danger ? AppColors.error : AppColors.ink,
              borderRadius:
                  BorderRadius.circular(AppSpacing.radiusFull),
            ),
            child: Text(
              confirmLabel,
              style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                  fontSize: 13.5),
            ),
          ),
        ),
      ],
    ),
  );
  return res == true;
}

OverlayEntry? _toast;

/// App-wide message toast. Drawn in the ROOT overlay (not a Scaffold SnackBar): a SnackBar belongs to
/// the nearest page Scaffold, so a validation / error message raised inside a modal bottom sheet or
/// dialog opened from a pushed screen (Menu, Staff, Masters, Reports…) was painted BEHIND the sheet
/// and the user saw nothing happen. The overlay entry always sits above every route.
void showAppSnack(BuildContext context, String message,
    {bool error = false, String? actionLabel, VoidCallback? onAction}) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  _toast?.remove();
  late final OverlayEntry entry;
  entry = OverlayEntry(
    builder: (_) => _Toast(
      message: message,
      error: error,
      actionLabel: actionLabel,
      onAction: onAction,
      duration: actionLabel != null ? const Duration(seconds: 10) : const Duration(seconds: 4),
      onDone: () {
        if (identical(_toast, entry)) _toast = null;
        entry.remove();
      },
    ),
  );
  _toast = entry;
  overlay.insert(entry);
}

class _Toast extends StatefulWidget {
  const _Toast({
    required this.message,
    required this.error,
    required this.duration,
    required this.onDone,
    this.actionLabel,
    this.onAction,
  });
  final String message;
  final bool error;
  final Duration duration;
  final VoidCallback onDone;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  State<_Toast> createState() => _ToastState();
}

class _ToastState extends State<_Toast> with SingleTickerProviderStateMixin {
  late final AnimationController _c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 220))..forward();
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    Future.delayed(widget.duration, _close);
  }

  Future<void> _close() async {
    if (_closing || !mounted) return;
    _closing = true;
    await _c.reverse();
    widget.onDone();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    final bottom = mq.viewInsets.bottom > 0 ? mq.viewInsets.bottom + 12 : mq.padding.bottom + 96;
    return Positioned(
      left: 16,
      right: 16,
      bottom: bottom,
      child: FadeTransition(
        opacity: _c,
        child: SlideTransition(
          position: Tween(begin: const Offset(0, 0.4), end: Offset.zero)
              .animate(CurvedAnimation(parent: _c, curve: Curves.easeOutCubic)),
          child: Material(
            color: AppColors.inkDark,
            elevation: 6,
            borderRadius: BorderRadius.circular(14),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
              child: Row(children: [
                Container(
                  width: 28,
                  height: 28,
                  decoration: BoxDecoration(
                    color: (widget.error ? AppColors.error : AppColors.primary).withValues(alpha: 0.25),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(widget.error ? Icons.error_outline_rounded : Icons.check_rounded,
                      size: 16, color: Colors.white),
                ),
                const SizedBox(width: 10),
                Expanded(
                    child: Text(widget.message,
                        style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.3))),
                if (widget.actionLabel != null && widget.onAction != null)
                  TextButton(
                      onPressed: () {
                        widget.onAction!();
                        _close();
                      },
                      child: Text(widget.actionLabel!,
                          style: const TextStyle(color: AppColors.peach, fontWeight: FontWeight.w700)))
                else
                  IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: tr('Dismiss'),
                      onPressed: _close,
                      icon: const Icon(Icons.close_rounded, size: 18, color: Colors.white54)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
