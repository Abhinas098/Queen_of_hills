import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/auth_state.dart';
import '../../features/online_orders/online_orders_state.dart';
import '../../features/qr_orders/qr_orders_state.dart';
import '../../features/tables/waiters_state.dart';
import '../network/api_client.dart';
import '../router/app_router.dart';
import 'push_service.dart';

/// Starts push notifications whenever a person is signed in (also when the app opens with a saved
/// session) and sends a tapped notification to its screen. Watched once from `app.dart`.
final pushBootProvider = Provider<void>((ref) {
  ref.listen<String?>(
    currentUserProvider.select((u) => u?.id),
    (previous, id) {
      if (id == null) return;
      PushService.instance.start(
        api: ref.read(apiClientProvider),
        onArrived: (route) {
          if (route == '/qr-orders') ref.read(qrAlertProvider.notifier).refresh();
          if (route == '/online-orders') ref.read(onlineAlertProvider.notifier).refresh();
          if (route == '/floor' && ref.exists(readyFoodProvider)) ref.read(readyFoodProvider.notifier).refresh();
        },
        openRoute: (route) {
          // A tapped notification brings up the waiting card with its sound, not only the page.
          if (route == '/qr-orders') ref.read(qrAlertProvider.notifier).bringForward();
          if (route == '/online-orders') ref.read(onlineAlertProvider.notifier).refresh();
          final router = ref.read(routerProvider);
          const tabs = {'/dashboard', '/floor', '/orders', '/kitchen', '/more'};
          tabs.contains(route) ? router.go(route) : router.push(route);
        },
      );
    },
    fireImmediately: true,
  );
});
