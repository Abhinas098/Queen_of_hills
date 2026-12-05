import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Sign-out = throw away EVERY bit of in-memory state (security, 2026-11-27).
///
/// Riverpod providers outlive the screens that use them. Logout used to clear only the token and
/// set the auth state to null, so the previous user's kitchen tickets, floor/orders, menu (with
/// that tenant's item ids/prices), per-table tags and UI filters stayed in memory and were shown
/// to whoever signed in next — a waiter saw the manager's kitchen board; a user of another tenant
/// could even see (and order against) the previous tenant's menu.
///
/// The web gets this for free (a full page reload drops the Redux store). Here, [SessionScope]
/// owns the root `ProviderScope` and recreates it under a new key on every sign-out, so the new
/// session starts from a brand-new container: nothing can leak, including providers added later.
/// Never "fix" this by invalidating a hand-picked list of providers — that list always goes stale.
abstract final class SessionReset {
  static final ValueNotifier<int> _epoch = ValueNotifier<int>(0);
  static bool _endedByExpiry = false;

  /// Bumped on every sign-out; [SessionScope] rebuilds the container when it changes.
  static ValueListenable<int> get epoch => _epoch;

  /// Whether the LAST session ended because the server rejected it (401). Read by the next
  /// container's `sessionExpiredNoticeProvider` so the login screen can explain why.
  static bool get endedByExpiry => _endedByExpiry;

  /// Call AFTER the stored token/profile are cleared. The current container (and every provider,
  /// notifier, timer-owning screen and in-flight request in it) is disposed on the next frame.
  static void end({bool expired = false}) {
    _endedByExpiry = expired;
    _epoch.value++;
  }
}

/// Root of the app: one `ProviderScope` per signed-in session (see [SessionReset]).
class SessionScope extends StatelessWidget {
  final Widget child;
  final List<Override> overrides;
  const SessionScope({super.key, required this.child, this.overrides = const []});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: SessionReset.epoch,
      builder: (_, epoch, _) => ProviderScope(
        key: ValueKey<int>(epoch),
        overrides: overrides,
        child: child,
      ),
    );
  }
}
