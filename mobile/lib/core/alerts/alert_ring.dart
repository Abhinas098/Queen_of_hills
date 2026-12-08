import 'package:flutter/services.dart';

import 'alert_device.dart';
import 'alert_settings.dart';

/// One ring while the app is on screen and an order card is waiting (repeated by the caller until
/// it is answered or muted).
void ringOnce() {
  final s = AlertSettings.current;
  if (s.sound) SystemSound.play(SystemSoundType.alert);
  if (s.vibration == VibrationStrength.off) return;
  // The haptic tick is all iOS offers; on Android "strong" adds a full-power pulse.
  HapticFeedback.heavyImpact();
  if (s.vibration == VibrationStrength.strong) AlertDevice.instance.vibrate(s.vibration, short: true);
}
