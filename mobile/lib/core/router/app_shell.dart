import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/permissions.dart';
import '../../features/auth/auth_state.dart';
import '../../features/kitchen/kitchen_state.dart';
import '../../features/tables/floor_state.dart';
import '../../shared/widgets/adaptive_layout.dart';
import '../../shared/widgets/offline_banner.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_spacing.dart';

/// ServeOps dock — a warm floating bar with a sliding ember pill.
/// Tabs hide automatically when the signed-in role lacks the permission —
/// the server still enforces every action; this is UX only.
class AppShell extends ConsumerWidget {
  final StatefulNavigationShell shell;
  const AppShell({super.key, required this.shell});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    // Deny by default: with no signed-in user no gated tab is shown (it used to show ALL tabs).
    bool open(String route) {
      final g = gateForPath(route);
      return user != null && (g == null || user.allows(g));
    }

    final tabs = <_Tab>[
      _Tab('/dashboard', Icons.home_rounded, 'Home', open('/dashboard')),
      _Tab('/floor', Icons.table_restaurant_rounded, 'Tables', open('/floor')),
      // Orders tab hidden for now (2026-12-08): Kitchen is enough. It stays in the list because a tab
      // is opened by its position here. To bring it back, replace `false` with `open('/orders')`.
      _Tab('/orders', Icons.receipt_long_rounded, 'Orders', false),
      _Tab('/kitchen', Icons.soup_kitchen_rounded, 'Kitchen', open('/kitchen')),
      _Tab('/more', Icons.grid_view_rounded, 'More', true),
    ];
    final visible = tabs.where((t) => t.visible).toList();
    final loc = GoRouterState.of(context).uri.toString();
    var visibleIndex = visible.indexWhere((t) => loc.startsWith(t.path));
    if (visibleIndex < 0) visibleIndex = 0;

    final bottom = MediaQuery.of(context).padding.bottom;
    // Landscape / short window: a slimmer, label-less dock so it takes ~half the height.
    final compact = isShortScreen(context);

    return Scaffold(
      body: Column(children: [
        const OfflineBanner(),
        Expanded(child: shell),
      ]),
      extendBody: true,
      bottomNavigationBar: SafeArea(
        top: false,
        bottom: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, (compact ? 6 : 12) + bottom * 0.4),
          child: Container(
            height: compact ? 46 : AppSpacing.dockHeight,
            decoration: BoxDecoration(
              color: AppColors.inkDark,
              borderRadius:
                  BorderRadius.circular(AppSpacing.radiusXxl),
              border: Border.all(
                  color: Colors.white.withValues(alpha: 0.08)),
              boxShadow: [
                BoxShadow(
                  color: AppColors.shadow.withValues(alpha: 0.28),
                  blurRadius: 28,
                  offset: const Offset(0, 12),
                ),
              ],
            ),
            child: Row(
              children: List.generate(
                visible.length,
                (i) => Expanded(
                  child: _DockItem(
                    tab: visible[i],
                    compact: compact,
                    selected: i == visibleIndex,
                    onTap: () {
                      shell.goBranch(tabs.indexOf(visible[i]));
                      // The boards are kept alive between tabs, so they showed whatever was loaded last —
                      // refresh the one being opened (Kitchen / Orders share the ticket feed).
                      final p = visible[i].path;
                      if (p == '/kitchen' || p == '/orders') ref.read(kitchenProvider.notifier).load();
                      if (p == '/floor') ref.read(floorProvider.notifier).load();
                    },
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DockItem extends StatelessWidget {
  final _Tab tab;
  final bool selected;
  final VoidCallback onTap;
  final bool compact;
  const _DockItem(
      {required this.tab, required this.selected, required this.onTap, this.compact = false});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: AnimatedContainer(
        duration: AppSpacing.fast,
        curve: AppSpacing.easeOut,
        margin: EdgeInsets.symmetric(horizontal: 3, vertical: compact ? 4 : 7),
        decoration: BoxDecoration(
          color: selected
              ? AppColors.primary
              : Colors.transparent,
          borderRadius:
              BorderRadius.circular(AppSpacing.radiusXl),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedSwitcher(
              duration: AppSpacing.fast,
              child: Icon(
                tab.icon,
                key: ValueKey(selected),
                size: 21,
                color: selected
                    ? Colors.white
                    : Colors.white.withValues(alpha: 0.55),
              ),
            ),
            if (!compact) ...[
              const SizedBox(height: 3),
              Text(
                tab.label,
                maxLines: 1,
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight:
                      selected ? FontWeight.w800 : FontWeight.w600,
                  letterSpacing: 0.2,
                  color: selected
                      ? Colors.white
                      : Colors.white.withValues(alpha: 0.55),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Tab {
  final String path;
  final IconData icon;
  final String label;
  final bool visible;
  _Tab(this.path, this.icon, this.label, this.visible);
}
