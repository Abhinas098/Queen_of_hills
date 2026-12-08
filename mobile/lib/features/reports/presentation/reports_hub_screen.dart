import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../auth/auth_state.dart';

/// Reports hub — every web report reachable with native drill-down:
/// billing, KOT, sales, category, daily, waiter, cashier, guests, NC,
// void, deleted.
class ReportsHubScreen extends ConsumerWidget {
  const ReportsHubScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final allGroups = <Map<String, dynamic>>[
      {
        'title': 'REGISTERS',
        'items': [
          _R('Billing Register', 'All settled & pending bills',
              Icons.receipt_long_rounded, '/reports/billing'),
          _R('BOT Register', 'Bar order tickets', Icons.local_bar_rounded, '/reports/bot-register'),
          _R('Food Billing Register', 'Food bills only', Icons.restaurant_rounded, '/reports/food-billing'),
          _R('Liquor Billing Register', 'Liquor bills only', Icons.wine_bar_rounded, '/reports/liquor-billing'),
          _R('Online Orders Report', 'Zomato / Swiggy', Icons.delivery_dining_rounded, '/reports/online-orders-report'),
          _R('KOT Register', 'Kitchen tickets fired',
              Icons.soup_kitchen_rounded, '/reports/kot'),
          _R('Cancel KOT Report', 'Full + item cancellations',
              Icons.cancel_outlined, 'cancelled-kot'),
          _R('KOT vs Billing', 'Open KOTs: value vs bill',
              Icons.compare_arrows_rounded, 'kot-vs-billing'),
          _R('BTC Report', 'Bills to company',
              Icons.currency_bitcoin_rounded, 'btc-report'),
          _R('Event Report', 'Event bills',
              Icons.celebration_rounded, 'event-report'),
          _R('On Account Report', 'Guest / company wallet',
              Icons.account_balance_wallet_rounded, 'on-account-report'),
          _R('Receipt Register', 'Every collected payment leg',
              Icons.receipt_long_rounded, 'receipt-register'),
        ],
      },
      {
        'title': 'SALES',
        'items': [
          _R('Restaurant Day End', 'Sales, taxes and collections',
              Icons.nightlight_round, '/reports/day-end'),
          _R('GST Report', 'Restaurant GST summary',
              Icons.percent_rounded, '/reports/gst'),
          _R('Sale Dashboard', 'Channels & categories',
              Icons.dashboard_rounded, 'sale-dashboard'),
          _R('Daily Sales Report', 'Day-wise MTD/APD trend',
              Icons.calendar_month_rounded, 'daily-sales'),
          _R('All Item Sales', 'Every item sold', Icons.list_alt_rounded, 'all-item-sale'),
          _R('Food Sale', 'Food category', Icons.lunch_dining_rounded,
              'food-sale'),
          _R('Beverage Sale', 'Beverages', Icons.local_cafe_rounded,
              'beverage-sale'),
          _R('Bar Sale', 'Bar category', Icons.local_bar_rounded,
              'bar-sale'),
          _R('Bakery Sale', 'Bakery', Icons.cake_rounded,
              'bakery-sale'),
          _R('Open Item Report', 'Open-item sale',
              Icons.edit_note_rounded, 'open-item-sale'),
          _R('Bar Stock Report', 'Opening / received / sold / closing',
              Icons.local_bar_rounded, 'bar-stock-report'),
          _R('Excise Report', 'FL-3 stock register in Bulk Litres',
              Icons.gavel_rounded, 'excise-report'),
        ],
      },
      {
        'title': 'PEOPLE',
        'items': [
          _R('Waiter Report', 'Server-wise sales',
              Icons.room_service_rounded, 'waiter-report'),
          _R('Cashier Report', 'Cashier + cash record',
              Icons.point_of_sale_rounded, 'cashier-report'),
          _R('Repeated Customer Report', 'Repeat customers',
              Icons.repeat_rounded, 'repeat-customer-report'),
          _R('Gst Wise Guest', 'GST invoices', Icons.badge_rounded,
              'gst-wise'),
        ],
      },
      {
        'title': 'CONTROL',
        'items': [
          _R('NC Report', 'NC / complimentary',
              Icons.card_giftcard_rounded, 'nc-report'),
          _R('Cancel Bill Report', 'Voided bills', Icons.delete_outline_rounded,
              'void-bill-report'),
          _R('Cancelled Bills Report', 'Audit trail',
              Icons.history_rounded, 'deleted-bills-report'),
          // Nov 2026 web reports — each comes with its own Super Admin switch (web tenantFlag).
          _R('Happy Hour Report', 'Offer lines, normal vs charged, saved',
              Icons.schedule_rounded, '/reports/happy-hour'),
          _R('Special Offer Report', 'Birthday / anniversary offer bills',
              Icons.cake_rounded, '/reports/special-offer'),
          _R('Discount Report', 'Every discounted bill, who and why',
              Icons.percent_rounded, '/reports/discount'),
          _R('Modified Bills Report', 'Bill edits with before → after',
              Icons.edit_document, '/reports/modified-bills'),
          _R('Modified KOT Report', 'KOT edits and cancellations',
              Icons.edit_note_rounded, '/reports/modified-kot'),
        ],
      },
    ];

    // Each entry follows its web menu gate (permission + module) — absent, not disabled (§8).
    final user = ref.watch(currentUserProvider);
    bool open(_R r) {
      final g = gateForPath(r.route.startsWith('/') ? r.route : '/reports/${r.route}');
      return user == null || g == null || user.allows(g);
    }

    final groups = [
      for (final g in allGroups)
        {'title': g['title'], 'items': (g['items'] as List<_R>).where(open).toList()}
    ].where((g) => (g['items'] as List).isNotEmpty).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('Reports')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          for (final g in groups) ...[
            Text(g['title'] as String, style: AppText.label),
            const SizedBox(height: 8),
            Card(
              child: Column(children: [
                for (var i = 0;
                    i < (g['items'] as List<_R>).length;
                    i++)
                  Builder(builder: (_) {
                    final r = (g['items'] as List<_R>)[i];
                    return Column(children: [
                      ListTile(
                        leading: Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                              color: AppColors.primarySoft,
                              borderRadius:
                                  BorderRadius.circular(12)),
                          child: Icon(r.icon,
                              color: AppColors.primaryDeep),
                        ),
                        title: Text(r.title,
                            style: const TextStyle(
                                fontWeight: FontWeight.w600)),
                        subtitle: Text(r.subtitle,
                            style: AppText.caption),
                        trailing: const Icon(
                            Icons.chevron_right_rounded,
                            color: AppColors.muted),
                        onTap: () {
                          if (r.route.startsWith('/')) {
                            context.push(r.route);
                          } else {
                            context.push('/reports/${r.route}');
                          }
                        },
                      ),
                      if (i < (g['items'] as List<_R>).length - 1)
                        const Divider(height: 1, indent: 68),
                    ]);
                  }),
              ]),
            ),
            const SizedBox(height: 16),
          ],
        ],
      ),
    );
  }
}

class _R {
  final String title;
  final String subtitle;
  final IconData icon;
  final String route;
  _R(this.title, this.subtitle, this.icon, this.route);
}
