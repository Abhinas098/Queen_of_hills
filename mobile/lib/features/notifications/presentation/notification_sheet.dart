import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/auth/permissions.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../tables/floor_state.dart';
import '../notification_state.dart';

void showNotificationSheet(BuildContext context) {
  // Fresh list every time the sheet opens (the background poll is once a minute).
  ProviderScope.containerOf(context, listen: false).read(notificationProvider.notifier).load();
  showAppSheet<void>(context: context, builder: (_) => const NotificationSheet());
}

/// Unread count as shown on screen: at most two digits.
String unreadLabel(int count) => count > 99 ? '99+' : '$count';

/// App-bar bell with the unread count. Shown on every home tab (Dashboard, Floor, Orders,
/// Kitchen) — waiters, cashiers and chefs have no Dashboard, and the bell was their only way in.
/// Watching it also starts the inbox poll for that session.
class NotificationBell extends ConsumerWidget {
  const NotificationBell({super.key});

  /// Same rule the dashboard used: the inbox is a restaurant-module feature.
  static bool shownFor(WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    return user == null || user.modules.isEmpty || user.modules.contains(Modules.restaurant);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(notificationProvider.select((s) => s.unread));
    return IconButton(
      tooltip: tr('Notifications'),
      icon: Badge(
        isLabelVisible: unread > 0,
        label: Text(unreadLabel(unread)),
        child: const Icon(Icons.notifications_outlined),
      ),
      onPressed: () => showNotificationSheet(context),
    );
  }
}

(IconData, Color) _meta(String type) => switch (type) {
      'item-reorder' => (Icons.warning_amber_rounded, AppColors.error),
      'kds' => (Icons.soup_kitchen_rounded, const Color(0xFF7C3AED)),
      'table-reservation' => (Icons.event_available_rounded, AppColors.info),
      _ => (Icons.shopping_bag_outlined, AppColors.success),
    };

String _timeAgo(DateTime created) {
  final diff = DateTime.now().difference(created);
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
  if (diff.inHours < 24) return '${diff.inHours} h ago';
  return '${diff.inDays} d ago';
}

Widget _opChip(IconData icon, String label, Color color) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [Icon(icon, size: 14, color: color), const SizedBox(width: 5), Text(label, style: AppText.caption)],
      ),
    );

/// The screen an alert is about (the same routes a tapped push uses, server utils/pushNotifier.js).
String? notificationRoute(String type) => switch (type) {
      'kds' => '/kitchen',
      'table-reservation' => '/floor',
      'item-reorder' => '/inventory',
      'online-order' => '/online-orders',
      _ => null,
    };

class NotificationSheet extends ConsumerStatefulWidget {
  const NotificationSheet({super.key});

  @override
  ConsumerState<NotificationSheet> createState() => _NotificationSheetState();
}

class _NotificationSheetState extends ConsumerState<NotificationSheet> {
  bool _showRead = false;

  /// Tapping an alert marks it read and opens its screen, if this person may open it.
  void _open(String id, String type, bool read) {
    if (!read) ref.read(notificationProvider.notifier).markRead(id);
    final route = notificationRoute(type);
    final user = ref.read(currentUserProvider);
    final gate = route == null ? null : gateForPath(route);
    if (route == null || (gate != null && (user == null || !user.allows(gate)))) {
      showAppSnack(context, 'You do not have access to the screen for this alert', error: true);
      return;
    }
    final router = GoRouter.of(context);
    Navigator.of(context).pop();
    const tabs = {'/dashboard', '/floor', '/orders', '/kitchen', '/more'};
    tabs.contains(route) ? router.go(route) : router.push(route);
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(notificationProvider);
    final shown = [for (final n in state.items) if (n.read == _showRead) n];
    // Floor counters only for staff who may open the floor (a chef's floor load would be refused
    // by the server and the chips would read 0).
    final user = ref.watch(currentUserProvider);
    final floorGate = gateForPath('/floor');
    final showFloor = user != null && (floorGate == null || user.allows(floorGate));
    final floor = showFloor ? ref.watch(floorProvider) : null;
    final pendingKots = floor?.orders.where((o) => o.status == 'pending').length ?? 0;
    final reserved = floor?.tables.where((t) => t.status.toLowerCase() == 'reserved').length ?? 0;

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.75,
      minChildSize: 0.4,
      maxChildSize: 0.92,
      builder: (_, controller) => SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
              child: Row(
                children: [
                  const Expanded(
                    child: Text('Notifications', style: AppText.h2),
                  ),
                  if (state.unread > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: AppColors.errorSoft,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text('${unreadLabel(state.unread)} new',
                          style: AppText.caption.copyWith(color: AppColors.errorDark)),
                    ),
                  IconButton(
                    tooltip: tr('Mark all as read'),
                    icon: const Icon(Icons.done_all_rounded),
                    onPressed: state.unread > 0
                        ? () => ref.read(notificationProvider.notifier).markAllRead()
                        : null,
                  ),
                ],
              ),
            ),
            if (state.error != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Text(state.error!, style: AppText.caption.copyWith(color: AppColors.errorDark)),
              ),
            // The three live counters that used to live in the dashboard's static alert sheet.
            if (floor != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  _opChip(Icons.pending_actions_rounded, '$pendingKots pending orders', AppColors.warningDark),
                  _opChip(Icons.event_available_rounded, '$reserved tables reserved', AppColors.info),
                  _opChip(Icons.table_restaurant_rounded,
                      '${floor.occupied}/${floor.tables.length} tables occupied', AppColors.primaryDeep),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: SegmentedButton<bool>(
                showSelectedIcon: false,
                segments: [
                  ButtonSegment(value: false, label: Text('Unread (${unreadLabel(state.unread)})')),
                  const ButtonSegment(value: true, label: Text('Read')),
                ],
                selected: {_showRead},
                onSelectionChanged: (value) => setState(() => _showRead = value.first),
              ),
            ),
            Expanded(
              child: state.loading && state.items.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : shown.isEmpty
                      ? EmptyState(
                          icon: Icons.notifications_none_rounded,
                          title: _showRead ? 'No read notifications' : 'No unread notifications',
                          subtitle: 'Alerts for your work will appear here.',
                        )
                      : ListView.separated(
                          controller: controller,
                          padding: const EdgeInsets.fromLTRB(12, 4, 12, 20),
                          itemCount: shown.length,
                          separatorBuilder: (_, _) => const Divider(height: 1, indent: 66),
                          itemBuilder: (_, index) {
                            final item = shown[index];
                            final (icon, color) = _meta(item.type);
                            return ListTile(
                              leading: CircleAvatar(
                                backgroundColor: color.withValues(alpha: 0.12),
                                child: Icon(icon, color: color, size: 20),
                              ),
                              title: Text(item.title,
                                  style: AppText.title.copyWith(
                                      fontWeight: item.read ? FontWeight.w500 : FontWeight.w800)),
                              subtitle: Text(
                                item.body.isEmpty ? _timeAgo(item.createdAt) : '${item.body} • ${_timeAgo(item.createdAt)}',
                                style: AppText.caption,
                              ),
                              trailing: item.read
                                  ? null
                                  : Container(
                                      width: 8,
                                      height: 8,
                                      decoration: const BoxDecoration(
                                          color: AppColors.primary, shape: BoxShape.circle),
                                    ),
                              onTap: () => _open(item.id, item.type, item.read),
                            );
                          },
                        ),
            ),
          ],
        ),
      ),
    );
  }
}
