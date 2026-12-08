import '../../../shared/widgets/adaptive_layout.dart';
import '../../../core/i18n/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../auth/auth_state.dart';
import '../../online_orders/online_orders_state.dart';
import '../../qr_orders/qr_orders_state.dart';

/// More hub — native grouped lists (Settings-style), not a web dashboard
/// grid. Profile hero on top, then one white card per section with
/// icon-tile rows and chevrons. Visibility honors the permission model.
class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final waiting = ref.watch(onlineAlertProvider.select((s) => s.orders.length));
    final fromTables = ref.watch(qrAlertProvider.select((s) => s.waiting));
    bool open(String route) {
      final g = gateForPath(route);
      return user == null || g == null || user.allows(g);
    }

    final groups = <Map<String, dynamic>>[
      {
        'title': 'Serve',
        'items': [
          if (open('/pos'))
            _M('POS Counter', 'Fast billing terminal',
                Icons.point_of_sale_rounded, '/pos'),
          if (open('/qr-orders'))
            _M('QR Table Orders', fromTables > 0 ? '$fromTables waiting' : 'Orders and calls from guests',
                Icons.qr_code_2_rounded, '/qr-orders'),
          if (open('/online-orders'))
            _M('Online Orders', waiting > 0 ? '$waiting new order${waiting == 1 ? '' : 's'} waiting' : 'Zomato & Swiggy orders',
                Icons.delivery_dining_rounded, '/online-orders'),
          if (open('/takeaway'))
            _M('Takeaway', 'Counter & delivery orders',
                Icons.takeout_dining_rounded, '/takeaway'),
          if (open('/takeaway-pending'))
            _M('Pending Take Away', 'Sent KOTs waiting for payment',
                Icons.pending_actions_rounded, '/takeaway-pending'),
          if (open('/room-service'))
            _M('Room Service', 'KOTs charged to the room',
                Icons.room_service_rounded, '/room-service'),
        ],
      },
      {
        'title': 'Manage',
        'items': [
          if (open('/menu'))
            _M('Menu', 'Dishes, prices & photos',
                Icons.restaurant_menu_rounded, '/menu'),
          if (open('/staff'))
            _M('Staff', 'Roles & team',
                Icons.people_rounded, '/staff'),
          if (open('/inventory'))
            _M('Inventory', 'Stock & levels',
                Icons.inventory_2_rounded, '/inventory'),
          // Web menu order: Bar Inventory and Happy Hour below Inventory, Special Customers after.
          if (open('/bar-inventory'))
            _M('Bar Inventory', 'Bottles, pegs, receipts & counts',
                Icons.liquor_rounded, '/bar-inventory'),
          if (open('/kitchen-inventory'))
            _M('Kitchen Inventory', 'Kitchen stock received from Main Inventory',
                Icons.soup_kitchen_rounded, '/kitchen-inventory'),
          if (open('/puff-inventory'))
            _M('Puff Inventory', 'Puff stock received from Main Inventory',
                Icons.bakery_dining_rounded, '/puff-inventory'),
          if (open('/happy-hour'))
            _M('Happy Hour', 'Offers by time, day and channel',
                Icons.schedule_rounded, '/happy-hour'),
          if (open('/special-customers'))
            _M('Special Customers', 'Birthday & anniversary offers',
                Icons.cake_rounded, '/special-customers'),
          if (open('/masters'))
            _M('Masters', 'Categories & setup',
                Icons.category_rounded, '/masters'),
        ],
      },
      {
        'title': 'Insights',
        'items': [
          if (open('/reports'))
            _M('Reports', 'Sales, registers & audits',
                Icons.bar_chart_rounded, '/reports'),
          if (open('/reports'))
            _M('Billing register', 'Settled & pending bills',
                Icons.receipt_long_rounded, '/reports/billing'),
          if (open('/reports'))
            _M('KOT register', 'Kitchen tickets fired',
                Icons.soup_kitchen_rounded, '/reports/kot'),
        ],
      },
      {
        'title': 'System',
        'items': [
          _M('Settings', 'Printers, taxes & billing',
              Icons.settings_rounded, '/settings'),
          if (open('/notification-settings'))
            _M('Notifications', 'Alerts & notification settings',
                Icons.notifications_none_rounded, '/notification-settings'),
          _M('Profile', 'Account & sign out', Icons.person_rounded,
              '/profile'),
          _M('About & legal', 'Version, updates, terms & privacy',
              Icons.privacy_tip_rounded, '/legal'),
        ],
      },
    ];

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(title: const Text('More')),
      body: ListView(
        padding: EdgeInsets.fromLTRB(16, 8, 16, dockClearance(context)),
        children: [
          _profileCard(context, ref),
          const SizedBox(height: 20),
          for (final g in groups)
            if ((g['items'] as List).isNotEmpty) ...[
              Padding(
                padding:
                    const EdgeInsets.only(left: 4, bottom: 8),
                child: Text((g['title'] as String),
                    style: AppText.eyebrow
                        .copyWith(color: AppColors.slate)),
              ),
              Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: AppColors.lineSoft),
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.shadow
                          .withValues(alpha: 0.05),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: Column(children: [
                  for (var i = 0;
                      i < (g['items'] as List<_M>).length;
                      i++)
                    Builder(builder: (_) {
                      final m =
                          (g['items'] as List<_M>)[i];
                      final last = i ==
                          (g['items'] as List<_M>).length - 1;
                      return Column(children: [
                        Material(
                          color: Colors.transparent,
                          borderRadius: BorderRadius.circular(
                              last ? 18 : 0),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(
                                last ? 18 : 0),
                            onTap: () {
                              HapticFeedback.selectionClick();
                              context.push(m.route);
                            },
                            child: Padding(
                              padding:
                                  const EdgeInsets.fromLTRB(
                                      14, 12, 10, 12),
                              child: Row(children: [
                                Container(
                                  width: 40,
                                  height: 40,
                                  decoration: BoxDecoration(
                                      color:
                                          AppColors.primarySoft,
                                      borderRadius:
                                          BorderRadius.circular(
                                              12)),
                                  child: Icon(m.icon,
                                      color:
                                          AppColors.primaryDeep,
                                      size: 21),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(m.label,
                                          maxLines: 1,
                                          overflow: TextOverflow
                                              .ellipsis,
                                          style: const TextStyle(
                                              fontSize: 14.5,
                                              fontWeight:
                                                  FontWeight.w700,
                                              letterSpacing:
                                                  -0.1)),
                                      const SizedBox(height: 1),
                                      Text(m.caption,
                                          maxLines: 1,
                                          overflow: TextOverflow
                                              .ellipsis,
                                          style:
                                              AppText.caption),
                                    ],
                                  ),
                                ),
                                const Icon(
                                    Icons.chevron_right_rounded,
                                    size: 21,
                                    color: AppColors.faint),
                              ]),
                            ),
                          ),
                        ),
                        if (!last)
                          const Divider(
                              height: 1,
                              indent: 66,
                              color: AppColors.lineSoft),
                      ]);
                    }),
                ]),
              ),
              const SizedBox(height: 20),
            ],
        ],
      ),
    );
  }

  Widget _profileCard(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.char, Color(0xFF3A2415)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
        boxShadow: [
          BoxShadow(
            color: AppColors.char.withValues(alpha: 0.28),
            blurRadius: 22,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Row(children: [
        Container(
          padding: const EdgeInsets.all(2.5),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(
                color: Colors.white.withValues(alpha: 0.25), width: 1.5),
          ),
          child: CircleAvatar(
            radius: 24,
            backgroundColor: AppColors.primary,
            child: Text(
                (user?.name.isNotEmpty == true
                        ? user!.name[0]
                        : '?')
                    .toUpperCase(),
                style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontSize: 20)),
          ),
        ),
        const SizedBox(width: 13),
        Expanded(
            child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
              Text(user?.name ?? 'Staff',
                  style: AppText.title.copyWith(
                      color: Colors.white,
                      fontWeight: FontWeight.w800,
                      fontSize: 16)),
              const SizedBox(height: 2),
              Text(
                  '${user?.role ?? ''}${user?.empId != null && (user?.empId ?? '').isNotEmpty ? ' • ${user!.empId}' : ''}',
                  style:
                      AppText.caption.copyWith(color: Colors.white60)),
            ])),
        Container(
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(12),
          ),
          child: IconButton(
            icon: const Icon(Icons.logout_rounded,
                color: Colors.white, size: 19),
            tooltip: tr('Sign out'),
            onPressed: () async {
              await ref.read(authStateProvider.notifier).logout();
            },
          ),
        ),
      ]),
    );
  }
}

class _M {
  final String label;
  final String caption;
  final IconData icon;
  final String route;
  _M(this.label, this.caption, this.icon, this.route);
}
