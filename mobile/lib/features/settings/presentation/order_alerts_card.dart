import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/alerts/alert_device.dart';
import '../../../core/alerts/alert_settings.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';

/// Settings -> Order alerts: how this phone tells its holder that a table or online order waits.
/// Shown only to logins that may answer those orders.
class OrderAlertsCard extends ConsumerStatefulWidget {
  const OrderAlertsCard({super.key});

  @override
  ConsumerState<OrderAlertsCard> createState() => _OrderAlertsCardState();
}

class _OrderAlertsCardState extends ConsumerState<OrderAlertsCard> {
  bool _allowed = true;
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    // The permission may have been changed in the phone's own settings meanwhile.
    _lifecycle = AppLifecycleListener(onResume: _check);
    _check();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  Future<void> _check() async {
    final allowed = await AlertDevice.instance.notificationsAllowed();
    if (mounted) setState(() => _allowed = allowed);
  }

  Future<void> _test(AlertSettings s) async {
    final device = AlertDevice.instance;
    await device.show(
        tag: 'serveops-test', title: 'Table 5: new order', body: 'This is a test alert.', route: '', sound: s.sound);
    await device.vibrate(s.vibration);
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(alertSettingsProvider);
    void set(AlertSettings next) => ref.read(alertSettingsProvider.notifier).set(next);
    final vibrates = s.vibration != VibrationStrength.off;

    return Card(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (!_allowed)
          ListTile(
            leading: const Icon(Icons.notifications_off_rounded, color: AppColors.warning),
            title: const Text('Notifications are off'),
            subtitle: const Text('Turn them on to see orders while another app is open.', style: AppText.caption),
            trailing: TextButton(onPressed: AlertDevice.instance.openNotificationSettings, child: const Text('Turn on')),
          ),
        SwitchListTile(
          value: s.background,
          onChanged: (v) => set(s.copyWith(background: v)),
          title: const Text('Alert me in the background'),
          subtitle: const Text(
              'Keeps watching for new orders while another app is open or the screen is off. A small notice stays in the status bar.',
              style: AppText.caption),
        ),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, 8),
          child: Text('Vibration'),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: SegmentedButton<VibrationStrength>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: VibrationStrength.off, label: Text('Off')),
              ButtonSegment(value: VibrationStrength.normal, label: Text('Normal')),
              ButtonSegment(value: VibrationStrength.strong, label: Text('Strong')),
            ],
            selected: {s.vibration},
            onSelectionChanged: (v) {
              set(s.copyWith(vibration: v.first));
              AlertDevice.instance.vibrate(v.first); // feel what was chosen
            },
          ),
        ),
        SwitchListTile(
          value: s.sound,
          onChanged: (v) => set(s.copyWith(sound: v)),
          title: const Text('Sound'),
        ),
        // Repeating needs both a vibration and the background watch.
        if (vibrates && s.background)
          SwitchListTile(
            value: s.repeat,
            onChanged: (v) => set(s.copyWith(repeat: v)),
            title: const Text('Keep vibrating until answered'),
            subtitle: const Text('Every 15 seconds while the order waits.', style: AppText.caption),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
          child: OutlinedButton.icon(
            onPressed: () => _test(s),
            icon: const Icon(Icons.vibration_rounded),
            label: const Text('Test alert'),
          ),
        ),
      ]),
    );
  }
}
