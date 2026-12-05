import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

bool _isOnline(List<ConnectivityResult> r) =>
    r.isNotEmpty && r.any((e) => e != ConnectivityResult.none);

/// Live network reachability (link-level, not server health). Used only to show the
/// offline banner — failed requests still surface their own typed errors.
final onlineProvider = StreamProvider.autoDispose<bool>((ref) async* {
  final c = Connectivity();
  try {
    yield _isOnline(await c.checkConnectivity());
  } catch (_) {
    yield true; // unknown -> do not cry wolf
  }
  yield* c.onConnectivityChanged.map(_isOnline);
});
