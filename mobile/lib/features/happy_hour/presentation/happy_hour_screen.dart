import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../tables/presentation/happy_hour_widgets.dart';
import '../happy_hour_form_logic.dart';
import 'happy_hour_form.dart';

/// Happy Hour offers (web views/restaurant/HappyHour.jsx + HappyHourOfferCard.jsx): every offer with
/// its status (Running now / Upcoming / Expired / Off), types, dates, days, time slots and channels;
/// Add, Edit, On/Off and Delete. A running offer can be changed only by the admin; an expired one has
/// no switch (edit its dates to run it again). Gated by Tenant.happyHourEnabled + `happy-hour`.
class HappyHourScreen extends ConsumerStatefulWidget {
  const HappyHourScreen({super.key});

  @override
  ConsumerState<HappyHourScreen> createState() => _HappyHourScreenState();
}

class _HappyHourScreenState extends ConsumerState<HappyHourScreen> {
  List<Map<String, dynamic>> _offers = [];
  bool _loading = true;
  String? _error;
  String _busy = '';

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(restaurantRepoProvider).happyHourOffers();
      if (mounted) setState(() => _offers = list);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  bool get _isAdmin => ref.read(currentUserProvider)?.superAdmin ?? false;

  Future<void> _toggle(Map<String, dynamic> o) async {
    final id = (o['_id'] ?? '').toString();
    setState(() => _busy = id);
    try {
      await ref.read(restaurantRepoProvider).setHappyHourOfferActive(id, o['active'] != true);
      await _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _delete(Map<String, dynamic> o) async {
    final ok = await confirmDialog(context,
        title: 'Delete offer?',
        message: '"${o['name']}" will be deleted permanently.',
        confirmLabel: 'Delete',
        danger: true);
    if (!ok) return;
    final id = (o['_id'] ?? '').toString();
    setState(() => _busy = id);
    try {
      await ref.read(restaurantRepoProvider).deleteHappyHourOffer(id);
      await _load();
      if (mounted) showAppSnack(context, 'Offer deleted');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  Future<void> _open([Map<String, dynamic>? offer]) async {
    final saved = await showHappyHourOfferForm(context, ref, offer: offer);
    if (saved == true) {
      await _load();
      if (mounted) showAppSnack(context, offer == null ? 'Offer added' : 'Offer saved');
    }
  }

  @override
  Widget build(BuildContext context) {
    final canUse = ref.watch(currentUserProvider)?.can(Permits.happyHour) ?? false;
    return Scaffold(
      appBar: AppBar(title: const Text('Happy Hour')),
      floatingActionButton: canUse
          ? FloatingActionButton.extended(
              backgroundColor: HhColors.start,
              foregroundColor: Colors.white,
              onPressed: () => _open(),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add Offer'),
            )
          : null,
      body: _loading && _offers.isEmpty
          ? const ListSkeleton()
          : _error != null && _offers.isEmpty
              ? ErrorState(message: _error!, onRefresh: _load)
              : _offers.isEmpty
                  ? const EmptyState(
                      icon: Icons.schedule_rounded,
                      title: 'No offers yet',
                      subtitle: 'Use Add Offer to create your first Happy Hour offer.')
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: AdaptiveColumn(children: [
                        Expanded(
                          child: ListView(
                            padding: EdgeInsets.fromLTRB(16, 12, 16, dockClearance(context) + 72),
                            children: [for (final o in _offers) _card(o)],
                          ),
                        ),
                      ]),
                    ),
    );
  }

  static const _status = {
    'running': ('Running now', Color(0xFF15803D), Color(0xFFDCFCE7)),
    'upcoming': ('Upcoming', Color(0xFF1D4ED8), Color(0xFFDBEAFE)),
    'expired': ('Expired', Color(0xFF475569), Color(0xFFE2E8F0)),
    'off': ('Off', Color(0xFF92400E), Color(0xFFFEF3C7)),
  };

  Widget _card(Map<String, dynamic> o) {
    final status = (o['status'] ?? (o['active'] == true ? 'upcoming' : 'off')).toString();
    final st = _status[status] ?? _status['off']!;
    // Web: a running offer is locked for everyone but the admin.
    final locked = status == 'running' && !_isAdmin;
    final id = (o['_id'] ?? '').toString();
    final types = {
      for (final r in hhRulesOf(o))
        hhOfferTypes.firstWhere((t) => t.$1 == r['offerType'], orElse: () => ('', '')).$2
    }.where((t) => t.isNotEmpty);
    final days = [for (final d in (o['days'] as List? ?? const [])) toInt(d)];
    final slots = hhSlotsOf(o);
    final faded = status == 'expired' || status == 'off';
    return Opacity(
      opacity: faded ? 0.75 : 1,
      child: Card(
        margin: const EdgeInsets.only(bottom: 12),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text((o['name'] ?? 'Offer').toString(), style: AppText.h3)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: st.$3, borderRadius: BorderRadius.circular(999)),
                child: Text(st.$1, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: st.$2)),
              ),
            ]),
            const SizedBox(height: 6),
            Wrap(spacing: 6, runSpacing: 4, children: [
              for (final t in types)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(color: HhColors.soft, borderRadius: BorderRadius.circular(8)),
                  child: Text(t, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: HhColors.start)),
                ),
            ]),
            const SizedBox(height: 8),
            _detail(Icons.event_rounded, '${o['startDate'] ?? ''} → ${o['endDate'] ?? ''}'),
            _detail(Icons.calendar_view_week_rounded,
                days.length == 7 ? 'Every day' : [for (final d in days) if (d >= 0 && d < 7) hhDayLabels[d]].join(', ')),
            _detail(Icons.schedule_rounded, slots.map((s) => '${s.startTime}–${s.endTime}').join(', ')),
            _detail(Icons.storefront_rounded,
                [for (final c in (o['channels'] as List? ?? const [])) c.toString()].join(', ')),
            _detail(Icons.rule_rounded, hhTimingLabels[(o['timingMode'] ?? 'kot').toString()] ?? 'By order time'),
            const SizedBox(height: 6),
            if (locked)
              Text('Running now — only the admin can change it.', style: AppText.caption.copyWith(color: AppColors.muted)),
            if (status == 'expired')
              Text('Expired — edit the dates to run it again.', style: AppText.caption.copyWith(color: AppColors.muted)),
            Row(children: [
              if (status != 'expired')
                Switch(
                  value: o['active'] == true,
                  activeThumbColor: HhColors.start,
                  onChanged: locked || _busy == id ? null : (_) => _toggle(o),
                ),
              const Spacer(),
              TextButton.icon(
                onPressed: locked || _busy == id ? null : () => _open(o),
                icon: const Icon(Icons.edit_outlined, size: 18),
                label: const Text('Edit'),
              ),
              TextButton.icon(
                style: TextButton.styleFrom(foregroundColor: AppColors.error),
                onPressed: locked || _busy == id ? null : () => _delete(o),
                icon: const Icon(Icons.delete_outline_rounded, size: 18),
                label: const Text('Delete'),
              ),
            ]),
          ]),
        ),
      ),
    );
  }

  Widget _detail(IconData icon, String text) => Padding(
        padding: const EdgeInsets.only(bottom: 3),
        child: Row(children: [
          Icon(icon, size: 15, color: AppColors.muted),
          const SizedBox(width: 6),
          Expanded(child: Text(text.isEmpty ? '—' : text, style: AppText.bodySm)),
        ]),
      );
}
