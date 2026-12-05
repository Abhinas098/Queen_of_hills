import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/network/api_exception.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/auth/data/auth_repository.dart';
import 'package:serveops_restaurant/features/auth/presentation/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Refuses implements AuthRepository {
  @override
  Future<AppUser> login({required String contact, required String password}) async =>
      throw const ApiException('Invalid email/phone or password', statusCode: 401);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});
  });

  testWidgets('a wrong password keeps the sign-in screen and says what to check', (tester) async {
    tester.view.physicalSize = const Size(400, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final container = ProviderContainer(overrides: [authRepositoryProvider.overrideWithValue(_Refuses())]);
    addTearDown(container.dispose);
    final loading = <bool>[];

    await tester.pumpWidget(UncontrolledProviderScope(container: container, child: const MaterialApp(home: LoginScreen())));
    await tester.pumpAndSettle();
    container.listen(authStateProvider, (_, s) => loading.add(s.isLoading), fireImmediately: false);

    await tester.enterText(find.byType(TextFormField).first, 'staff@hotel.in');
    await tester.enterText(find.byType(TextFormField).last, 'wrong-password');
    await tester.ensureVisible(find.text('Open my floor'));
    await tester.tap(find.text('Open my floor'));
    await tester.pumpAndSettle();

    expect(find.text('Invalid email/phone or password'), findsOneWidget);
    expect(find.text(loginHelpText), findsOneWidget);
    // Loading would send the router to the splash screen and lose the message.
    expect(loading, isNot(contains(true)));
  });
}
