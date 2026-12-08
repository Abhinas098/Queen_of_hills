import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/fields.dart';
import '../data/notification_models.dart';
import '../notification_state.dart';
import 'notification_sheet.dart';

/// Per-tenant notification configuration. Mirrors web /notification-settings; the bell on the
/// dashboard opens the shared inbox via [showNotificationSheet].
class NotificationSettingsScreen extends ConsumerStatefulWidget {
  const NotificationSettingsScreen({super.key});

  @override
  ConsumerState<NotificationSettingsScreen> createState() => _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState extends ConsumerState<NotificationSettingsScreen> {
  NotificationPrefs _prefs = const NotificationPrefs();
  late final TextEditingController _lead;
  late final TextEditingController _days;
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _lead = TextEditingController(text: '${_prefs.reservationLeadMinutes}');
    _days = TextEditingController(text: '${_prefs.retentionDays}');
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _lead.dispose();
    _days.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      await ref.read(notificationProvider.notifier).loadConfig();
      if (!mounted) return;
      final prefs = ref.read(notificationProvider).prefs;
      setState(() {
        _prefs = prefs;
        _lead.text = '${prefs.reservationLeadMinutes}';
        _days.text = '${prefs.retentionDays}';
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() => _loading = false);
        showAppSnack(context, errorMessage(e), error: true);
      }
    }
  }

  Future<void> _save() async {
    final lead = int.tryParse(_lead.text.trim()) ?? 30;
    final days = (int.tryParse(_days.text.trim()) ?? 1).clamp(0, 30);
    final next = _prefs.copyWith(reservationLeadMinutes: lead.clamp(0, 1440), retentionDays: days);
    _days.text = '$days';
    setState(() => _saving = true);
    try {
      await ref.read(notificationProvider.notifier).saveConfig(next);
      if (!mounted) return;
      showAppSnack(context, 'Notification settings saved');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _toggle({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool value,
    required ValueChanged<bool> onChanged,
  }) {
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      secondary: CircleAvatar(
        backgroundColor: AppColors.primarySoft,
        child: Icon(icon, color: AppColors.primaryDeep, size: 20),
      ),
      title: Text(title, style: AppText.title),
      subtitle: Text(subtitle, style: AppText.caption),
      value: value,
      onChanged: onChanged,
    );
  }

  @override
  Widget build(BuildContext context) {
    final unread = ref.watch(notificationProvider.select((s) => s.unread));

    return Scaffold(
      appBar: AppBar(title: const Text('Notification settings')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
              children: [
                const Text('ALERTS', style: AppText.label),
                const SizedBox(height: 8),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: Column(
                      children: [
                        _toggle(
                          icon: Icons.warning_amber_rounded,
                          title: 'Item reorder (low stock)',
                          subtitle: 'Alert when an item reaches its reorder level',
                          value: _prefs.itemReorderEnabled,
                          onChanged: (v) => setState(() => _prefs = _prefs.copyWith(itemReorderEnabled: v)),
                        ),
                        const Divider(height: 1),
                        _toggle(
                          icon: Icons.soup_kitchen_rounded,
                          title: 'New order on KDS',
                          subtitle: 'Alert when a new KOT reaches the kitchen display',
                          value: _prefs.kdsEnabled,
                          onChanged: (v) => setState(() => _prefs = _prefs.copyWith(kdsEnabled: v)),
                        ),
                        const Divider(height: 1),
                        _toggle(
                          icon: Icons.event_available_rounded,
                          title: 'Table reservation',
                          subtitle: 'Remind staff before a table booking',
                          value: _prefs.tableReservationEnabled,
                          onChanged: (v) => setState(() => _prefs = _prefs.copyWith(tableReservationEnabled: v)),
                        ),
                        if (_prefs.tableReservationEnabled) ...[
                          const Divider(height: 1),
                          Padding(
                            padding: const EdgeInsets.fromLTRB(0, 12, 0, 16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('Remind before reservation (minutes) *', style: AppText.caption),
                                const SizedBox(height: 6),
                                TextField(
                                  controller: _lead,
                                  keyboardType: TextInputType.number,
                                  decoration: const InputDecoration(
                                    border: OutlineInputBorder(),
                                    isDense: true,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                const Text('0 = at the booking time. Maximum 1440 minutes.',
                                    style: AppText.caption),
                              ],
                            ),
                          ),
                        ],
                        const Divider(height: 1),
                        _toggle(
                          icon: Icons.shopping_bag_outlined,
                          title: 'New online order',
                          subtitle: 'Config only for now — alert will be added later',
                          value: _prefs.newOnlineOrderEnabled,
                          onChanged: (v) => setState(() => _prefs = _prefs.copyWith(newOnlineOrderEnabled: v)),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                const Text('Clear notifications after (days)', style: AppText.caption),
                const SizedBox(height: 6),
                TextField(
                  controller: _days,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(border: OutlineInputBorder(), isDense: true),
                ),
                const SizedBox(height: 6),
                const Text("0 keeps only today's. Default 1, maximum 30 days.", style: AppText.caption),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _saving ? null : _save,
                    child: _saving
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Save settings'),
                  ),
                ),
                const SizedBox(height: 24),
                const Text('INBOX', style: AppText.label),
                const SizedBox(height: 8),
                Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: AppColors.primarySoft,
                      child: Icon(Icons.notifications_none_rounded, color: AppColors.primaryDeep),
                    ),
                    title: const Text('View notifications', style: AppText.title),
                    subtitle: Text(stateUnreadLabel(unread), style: AppText.caption),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => showNotificationSheet(context),
                  ),
                ),
              ],
            ),
    );
  }

  String stateUnreadLabel(int count) => count > 0 ? '${unreadLabel(count)} unread alert(s)' : 'No unread alerts';
}
