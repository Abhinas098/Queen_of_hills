import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/session_reset.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';

/// Stands in for any session-scoped provider (kitchen tickets, floor, menu, per-table tags…).
final _leakyProvider = StateProvider<String>((_) => 'empty');
var _disposed = 0;
final _ownedResource = Provider<int>((ref) {
  ref.onDispose(() => _disposed++);
  return 1;
});

void main() {
  testWidgets('sign-out discards every provider: the next session starts empty', (tester) async {
    await tester.pumpWidget(SessionScope(
      child: MaterialApp(
        home: Consumer(builder: (_, ref, _) {
          ref.watch(_ownedResource);
          return Text(ref.watch(_leakyProvider), textDirection: TextDirection.ltr);
        }),
      ),
    ));
    final container = ProviderScope.containerOf(tester.element(find.byType(Text)));
    container.read(_leakyProvider.notifier).state = 'manager kitchen tickets';
    await tester.pump();
    expect(find.text('manager kitchen tickets'), findsOneWidget);

    SessionReset.end();
    await tester.pump();

    expect(find.text('manager kitchen tickets'), findsNothing);
    expect(find.text('empty'), findsOneWidget);
    expect(_disposed, 1, reason: 'old container (and its ApiClient) must be disposed');
    final next = ProviderScope.containerOf(tester.element(find.byType(Text)));
    expect(identical(next, container), isFalse);
    expect(next.read(sessionExpiredNoticeProvider), isFalse);
  });

  testWidgets('a 401 reset carries the "Session expired" notice into the new session',
      (tester) async {
    await tester.pumpWidget(SessionScope(
      child: MaterialApp(home: Consumer(builder: (_, ref, _) {
        return Text('${ref.watch(sessionExpiredNoticeProvider)}');
      })),
    ));
    expect(find.text('false'), findsOneWidget);
    SessionReset.end(expired: true);
    await tester.pump();
    expect(find.text('true'), findsOneWidget);
    // A later manual sign-out must not repeat the notice.
    SessionReset.end();
    await tester.pump();
    expect(find.text('false'), findsOneWidget);
  });
}
