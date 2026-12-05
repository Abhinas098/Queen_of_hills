import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/theme/app_theme.dart';
import 'core/router/app_router.dart';
import 'core/network/api_client.dart';
import 'core/update/update_ui.dart';
import 'core/push/push_boot.dart';
import 'features/auth/auth_state.dart';
import 'features/online_orders/presentation/online_order_alert.dart';

class ServeOpsApp extends ConsumerWidget {
  const ServeOpsApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    ref.watch(pushBootProvider); // push notifications while a person is signed in

    // Global 401 bounce — local session cleared and the whole provider container reset;
    // the login screen explains why (notice carried by SessionReset.endedByExpiry).
    ref.listen<bool>(authExpiredProvider, (_, expired) async {
      if (expired) {
        await ref.read(authStateProvider.notifier).sessionExpired();
      }
    });

    return MaterialApp.router(
      title: 'ServeOps Restaurant',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      routerConfig: router,
      // In-app update prompt (direct-install builds only) above every screen, signed in or not.
      // The online-order alert sits above every screen once signed in (it does nothing unless the company has Online Orders on).
      builder: (context, child) => UpdateWatcher(child: OnlineOrderAlert(child: child ?? const SizedBox.shrink())),
    );
  }
}
