import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

enum VibrationStrength { off, normal, strong }

/// How this phone tells whoever holds it that a new order or a table call is waiting
/// (Settings -> Order alerts). These belong to the device, like the server address, so they
/// survive sign-out.
class AlertSettings {
  final VibrationStrength vibration;

  /// Sound while the app is running (an alert for a closed app uses the phone's channel sound).
  final bool sound;

  /// Keep watching for new orders while another app is in front.
  final bool background;

  /// While the app is in the background, vibrate again until somebody answers.
  final bool repeat;

  const AlertSettings({
    this.vibration = VibrationStrength.strong,
    this.sound = true,
    this.background = true,
    this.repeat = true,
  });

  AlertSettings copyWith({VibrationStrength? vibration, bool? sound, bool? background, bool? repeat}) => AlertSettings(
        vibration: vibration ?? this.vibration,
        sound: sound ?? this.sound,
        background: background ?? this.background,
        repeat: repeat ?? this.repeat,
      );

  /// The Android channel a push for a new order uses while the app is closed (sent to the server
  /// when this phone registers for push).
  String get pushChannel => switch (vibration) {
        VibrationStrength.strong => 'orders_urgent',
        VibrationStrength.normal => 'online_orders',
        VibrationStrength.off => 'orders_no_vibrate',
      };

  static const _kVibration = 'serveops.alerts.vibration';
  static const _kSound = 'serveops.alerts.sound';
  static const _kBackground = 'serveops.alerts.background';
  static const _kRepeat = 'serveops.alerts.repeat';

  /// What is in force now. Read by the ringing code, which has no provider at hand.
  static AlertSettings current = const AlertSettings();

  static Future<void> load() async {
    try {
      final p = await SharedPreferences.getInstance();
      current = AlertSettings(
        vibration: VibrationStrength.values.asNameMap()[p.getString(_kVibration)] ?? VibrationStrength.strong,
        sound: p.getBool(_kSound) ?? true,
        background: p.getBool(_kBackground) ?? true,
        repeat: p.getBool(_kRepeat) ?? true,
      );
    } catch (_) {
      current = const AlertSettings(); // storage unavailable: the defaults
    }
  }

  static Future<void> save(AlertSettings next) async {
    current = next;
    try {
      final p = await SharedPreferences.getInstance();
      await p.setString(_kVibration, next.vibration.name);
      await p.setBool(_kSound, next.sound);
      await p.setBool(_kBackground, next.background);
      await p.setBool(_kRepeat, next.repeat);
    } catch (_) {}
  }
}

class AlertSettingsNotifier extends StateNotifier<AlertSettings> {
  AlertSettingsNotifier() : super(AlertSettings.current);

  Future<void> set(AlertSettings next) async {
    final saved = AlertSettings.save(next);
    state = next;
    await saved;
  }
}

final alertSettingsProvider =
    StateNotifierProvider<AlertSettingsNotifier, AlertSettings>((ref) => AlertSettingsNotifier());
