import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/chips.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';

/// Take Away (web: TakeAwayDashboard.jsx) — today's takings at a glance: hero with the date,
/// Today's Revenue / Orders Today / Avg Order Value / Peak Hour, Payment Breakdown, Orders by Hour,
/// Top Selling Items Today, Recent Orders and the Full Billing Report link.
/// Data: GET /reports/billing-register for today (all of today's bills, like the web).
class TakeawayBillsScreen extends ConsumerStatefulWidget {
  const TakeawayBillsScreen({super.key});

  @override
  ConsumerState<TakeawayBillsScreen> createState() => _TakeawayBillsScreenState();
}

class _TakeawayBillsScreenState extends ConsumerState<TakeawayBillsScreen> {
  List<Map<String, dynamic>> _bills = [];
  bool _loading = true;
  String? _error;

  static const _hourStart = 9; // web: hours 9 AM → 9 PM
  static const _payFields = {
    'upi': 'UPI',
    'cash': 'Cash',
    'card': 'Card',
    'btc': 'BTC',
    'hoAdvance': 'HO Advance',
    'bankTransfer': 'Bank Transfer',
    'wallet': 'Wallet',
    'check': 'Cheque',
  };

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final today = todayStr();
      final rows = await ref
          .read(restaurantRepoProvider)
          .billingRegisterRows({'dateFrom': today, 'dateTo': today});
      if (!mounted) return;
      setState(() {
        _bills = rows;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = errorMessage(e);
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(L.takeAway),
        actions: [
          IconButton(
              tooltip: tr('Refresh'),
              icon: const Icon(Icons.refresh_rounded),
              onPressed: _loading ? null : _load),
        ],
      ),
      body: _loading
          ? const ListSkeleton(count: 5)
          : _error != null
              ? ErrorState(message: _error!, onRefresh: _load)
              : RefreshIndicator(onRefresh: _load, child: _content()),
    );
  }

  Widget _content() {
    final user = ref.watch(currentUserProvider);
    final now = DateTime.now();
    const wd = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const mo = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    final dateLabel = '${wd[now.weekday - 1]}, ${now.day} ${mo[now.month - 1]}';
    final hour = now.hour;
    final greet = hour < 12 ? 'Good morning' : (hour < 17 ? 'Good afternoon' : 'Good evening');
    final shop = (user?.printConfig['name'] ?? '').toString();

    if (_bills.isEmpty) {
      return ListView(padding: const EdgeInsets.all(16), children: [
        _hero(greet, shop, dateLabel, 0, 0, 0, '—'),
        const SizedBox(height: 40),
        const EmptyState(
            icon: Icons.takeout_dining_rounded,
            title: 'No orders billed today yet.',
            subtitle: 'Orders will appear here as they come in.'),
        _reportLink(),
      ]);
    }

    final revenue = _bills.fold<double>(0, (s, b) => s + toDouble(b['amount']));
    final avg = revenue / _bills.length;

    // hourly distribution (9 AM → 9 PM)
    final slots = List.generate(13, (i) => 0);
    DateTime? first, last;
    var highest = 0.0;
    var itemsSold = 0.0;
    for (final b in _bills) {
      final d = DateTime.tryParse((b['date'] ?? '').toString())?.toLocal();
      if (d != null) {
        final idx = d.hour - _hourStart;
        if (idx >= 0 && idx < slots.length) slots[idx]++;
        if (first == null || d.isBefore(first)) first = d;
        if (last == null || d.isAfter(last)) last = d;
      }
      final a = toDouble(b['amount']);
      if (a > highest) highest = a;
      for (final it in (b['orderItems'] as List? ?? const []).whereType<Map>()) {
        itemsSold += toDouble(it['quantity']);
      }
    }
    final maxSlot = slots.fold<int>(1, (m, v) => v > m ? v : m);
    var peakIdx = 0;
    for (var i = 0; i < slots.length; i++) {
      if (slots[i] > slots[peakIdx]) peakIdx = i;
    }
    String h12(int h) => '${h % 12 == 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}';
    final peakLabel = slots[peakIdx] == 0 ? '—' : h12(_hourStart + peakIdx);

    final pay = <String, double>{};
    for (final b in _bills) {
      for (final e in _payFields.entries) {
        final v = toDouble(b[e.key]);
        if (v > 0) pay[e.value] = (pay[e.value] ?? 0) + v;
      }
    }
    final payList = pay.entries.toList()..sort((a, b) => b.value.compareTo(a.value));

    final items = <String, ({double qty, double revenue})>{};
    for (final b in _bills) {
      for (final it in (b['orderItems'] as List? ?? const []).whereType<Map>()) {
        final n = (it['name'] ?? '').toString();
        if (n.isEmpty) continue;
        final cur = items[n] ?? (qty: 0.0, revenue: 0.0);
        items[n] = (qty: cur.qty + toDouble(it['quantity']), revenue: cur.revenue + toDouble(it['lineTotal']));
      }
    }
    final top = items.entries.toList()..sort((a, b) => b.value.qty.compareTo(a.value.qty));

    final recent = [..._bills]
      ..sort((a, b) => (b['date'] ?? '').toString().compareTo((a['date'] ?? '').toString()));

    String t(DateTime? d) => d == null ? '—' : '${d.hour % 12 == 0 ? 12 : d.hour % 12}:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        _hero(greet, shop, dateLabel, revenue, _bills.length, avg, peakLabel),
        const SizedBox(height: 14),
        Row(children: [
          _mini('First order', t(first)),
          const SizedBox(width: 8),
          _mini('Last order', t(last)),
          const SizedBox(width: 8),
          _mini('Highest bill', inr0(highest)),
          const SizedBox(width: 8),
          _mini('Total items sold', numQty(itemsSold)),
        ]),
        if (payList.isNotEmpty) ...[
          const SizedBox(height: 18),
          const SectionHeader('Payment Breakdown'),
          const SizedBox(height: 8),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(children: [
                for (final p in payList)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 5),
                    child: Column(children: [
                      Row(children: [
                        Expanded(child: Text(p.key, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13))),
                        Text(inr0(p.value), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                        const SizedBox(width: 8),
                        SizedBox(
                            width: 38,
                            child: Text('${revenue > 0 ? (p.value / revenue * 100).round() : 0}%',
                                textAlign: TextAlign.right, style: AppText.caption)),
                      ]),
                      const SizedBox(height: 4),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(99),
                        child: LinearProgressIndicator(
                          value: revenue > 0 ? (p.value / revenue).clamp(0, 1) : 0,
                          minHeight: 5,
                          backgroundColor: AppColors.line,
                          color: AppColors.primary,
                        ),
                      ),
                    ]),
                  ),
              ]),
            ),
          ),
        ],
        const SizedBox(height: 18),
        const SectionHeader('Orders by Hour'),
        const SizedBox(height: 8),
        Card(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
            child: SizedBox(
              height: 120,
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                for (var i = 0; i < slots.length; i++)
                  Expanded(
                    child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                      if (slots[i] > 0) Text('${slots[i]}', style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700)),
                      Container(
                        margin: const EdgeInsets.symmetric(horizontal: 2),
                        height: slots[i] == 0 ? 3 : 70 * slots[i] / maxSlot,
                        decoration: BoxDecoration(
                            color: i == peakIdx && slots[i] > 0 ? AppColors.primary : AppColors.peach,
                            borderRadius: BorderRadius.circular(3)),
                      ),
                      const SizedBox(height: 4),
                      Text(h12(_hourStart + i).replaceAll(' ', ''), style: const TextStyle(fontSize: 7, color: AppColors.muted)),
                    ]),
                  ),
              ]),
            ),
          ),
        ),
        if (top.isNotEmpty) ...[
          const SizedBox(height: 18),
          const SectionHeader('Top Selling Items Today'),
          const SizedBox(height: 8),
          Card(
            child: Column(children: [
              for (var i = 0; i < top.length && i < 8; i++)
                ListTile(
                  dense: true,
                  leading: Text('${i + 1}', style: TextStyle(fontWeight: FontWeight.w800, color: i == 0 ? AppColors.primaryDeep : AppColors.muted)),
                  title: Text(top[i].key, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                  trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text(inr0(top[i].value.revenue), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                    Text('${numQty(top[i].value.qty)} sold', style: AppText.caption),
                  ]),
                ),
            ]),
          ),
        ],
        const SizedBox(height: 18),
        const SectionHeader('Recent Orders'),
        const SizedBox(height: 8),
        for (final b in recent.take(10))
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: ListTile(
              title: Text((b['billNo'] ?? '—').toString(), style: AppText.title),
              subtitle: Text(
                  [
                    orderTypeLabel((b['orderType'] ?? '').toString()),
                    (b['tableName'] ?? '').toString(),
                    (b['custName'] ?? '').toString(),
                    timeAgo(b['date']),
                  ].where((p) => p.isNotEmpty && p != '—').join(' • '),
                  style: AppText.caption),
              trailing: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(inr(toDouble(b['amount'])), style: const TextStyle(fontWeight: FontWeight.w800)),
                  StatusChip(toDouble(b['settlementPending']) > 0 ? 'pending' : (b['paymentMethod'] ?? '').toString()),
                ],
              ),
            ),
          ),
        _reportLink(),
      ],
    );
  }

  Widget _reportLink() => Card(
        margin: const EdgeInsets.only(top: 8),
        child: ListTile(
          leading: const Icon(Icons.receipt_long_rounded, color: AppColors.primaryDeep),
          title: const Text('Full Billing Report', style: AppText.title),
          subtitle: const Text('View all transactions, download, filter by date', style: AppText.caption),
          trailing: const Icon(Icons.chevron_right_rounded),
          onTap: () => context.push('/reports/billing'),
        ),
      );

  Widget _hero(String greet, String shop, String dateLabel, double revenue, int orders, double avg, String peak) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(colors: [Color(0xFF0F172A), Color(0xFF1E293B)], begin: Alignment.topLeft, end: Alignment.bottomRight),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('TAKE AWAY', style: AppText.label.copyWith(color: Colors.white54)),
        const SizedBox(height: 6),
        Text('$greet${shop.isEmpty ? '' : ', $shop'}',
            style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w900)),
        Text('$dateLabel — here\'s how your day is going', style: const TextStyle(color: Colors.white54, fontSize: 12)),
        const SizedBox(height: 14),
        Row(children: [
          _heroStat("Today's Revenue", inr0(revenue)),
          _heroStat('Orders Today', '$orders'),
          _heroStat('Avg Order Value', inr0(avg)),
          _heroStat('Peak Hour', peak),
        ]),
      ]),
    );
  }

  Widget _heroStat(String label, String value) => Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(value, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15), maxLines: 1, overflow: TextOverflow.ellipsis),
          Text(label, style: const TextStyle(color: Colors.white54, fontSize: 9), maxLines: 2),
        ]),
      );

  Widget _mini(String label, String value) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: Colors.white, border: Border.all(color: AppColors.line), borderRadius: BorderRadius.circular(12)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(value, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13), maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(label, style: const TextStyle(fontSize: 9, color: AppColors.muted), maxLines: 2),
          ]),
        ),
      );
}
