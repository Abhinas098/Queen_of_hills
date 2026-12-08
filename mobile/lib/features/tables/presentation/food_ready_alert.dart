import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/router/app_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../waiters_state.dart';

/// "Food is ready" cards for a waiter, above every screen (mounted once in `app.dart`).
class FoodReadyAlert extends ConsumerWidget {
  final Widget child;
  const FoodReadyAlert({super.key, required this.child});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ready = ref.watch(readyFoodProvider);
    final top = MediaQuery.of(context).padding.top;

    return Stack(children: [
      child,
      if (ready.isNotEmpty)
        Positioned(
          left: 12,
          right: 12,
          top: top + 8,
          child: Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: 460, maxHeight: MediaQuery.of(context).size.height * 0.45),
              child: ListView.separated(
                shrinkWrap: true,
                padding: EdgeInsets.zero,
                itemCount: ready.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final food = ready[i];
                  return Material(
                    color: AppColors.successDark,
                    elevation: 6,
                    borderRadius: BorderRadius.circular(16),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(16),
                      onTap: () => ref.read(routerProvider).go('/floor'),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(14, 8, 4, 8),
                        child: Row(children: [
                          const Icon(Icons.room_service_rounded, color: Colors.white),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                              Text('${food.tableName}: food is ready',
                                  style: AppText.body.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
                              if (food.items.isNotEmpty)
                                Text(food.items,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppText.caption.copyWith(color: Colors.white)),
                            ]),
                          ),
                          // No tooltip: this sits above the navigator, where a tooltip has no overlay.
                          IconButton(
                            icon: const Icon(Icons.close_rounded, color: Colors.white),
                            onPressed: () => ref.read(readyFoodProvider.notifier).close(food.id),
                          ),
                        ]),
                      ),
                    ),
                  );
                },
              ),
            ),
          ),
        ),
    ]);
  }
}
