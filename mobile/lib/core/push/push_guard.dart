import 'package:shared_preferences/shared_preferences.dart';

/// Keeps a push that the phone is handed late, or a second time after a restart, from ringing again.
/// The server sends `sentAt` (epoch ms) and `notificationId` with every push (utils/pushNotifier.js).
abstract final class PushGuard {
  static const staleAfter = Duration(minutes: 30);
  static const shownKey = 'push.shown';
  static const _keep = 150;

  static bool isStale(String? sentAt, {DateTime? now}) {
    final sent = int.tryParse(sentAt ?? '');
    if (sent == null) return false; // unknown age: better shown than lost
    return (now ?? DateTime.now()).millisecondsSinceEpoch - sent > staleAfter.inMilliseconds;
  }

  /// True the first time [id] is seen on this phone. A push with no id is always new.
  static Future<bool> firstTime(String id) async {
    if (id.isEmpty) return true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final shown = prefs.getStringList(shownKey) ?? const <String>[];
      if (shown.contains(id)) return false;
      final next = [...shown, id];
      await prefs.setStringList(shownKey, next.length > _keep ? next.sublist(next.length - _keep) : next);
    } catch (_) {/* storage unavailable: show it */}
    return true;
  }
}
