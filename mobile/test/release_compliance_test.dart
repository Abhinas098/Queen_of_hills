import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/config/app_config.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/legal/presentation/legal_screen.dart';

/// Play-release requirements (2026-11-25): production API is HTTPS-only; the in-app Privacy
/// Policy + account-deletion entry points exist for every signed-in user.
void main() {
  group('AppConfig.prodBaseUrl (HTTPS-only production API)', () {
    test('no override → live HTTPS server', () {
      expect(AppConfig.prodBaseUrl(''), AppConfig.prodDefaultUrl);
      expect(AppConfig.prodDefaultUrl, 'https://restrohub.tallyaddons.in');
      expect(AppConfig.prodDefaultUrl.startsWith('https://'), isTrue);
    });
    test('https override is honoured', () {
      expect(AppConfig.prodBaseUrl('https://api.example.com'), 'https://api.example.com');
    });
    test('plain-http override is ignored in prod', () {
      expect(AppConfig.prodBaseUrl('http://192.168.1.5:5000'), AppConfig.prodDefaultUrl);
      expect(AppConfig.prodBaseUrl('HTTP://evil.example.com'), AppConfig.prodDefaultUrl);
    });
    test('the build default flavor in tests is dev (prod needs FLAVOR=prod)', () {
      expect(AppConfig.fromEnv.flavor, AppFlavor.dev);
    });
  });

  group('Privacy & legal screen', () {
    const staff = AppUser(id: 'u9', name: 'Ravi', role: 'Waiter', phone: '9800000000', tenantId: 't1');

    Widget host(AppUser? user) => ProviderScope(
          overrides: [currentUserProvider.overrideWithValue(user)],
          child: const MaterialApp(home: LegalScreen()),
        );

    testWidgets('shows Privacy Policy and Delete my account for any signed-in role', (t) async {
      await t.pumpWidget(host(staff));
      expect(find.text('Privacy Policy'), findsOneWidget);
      expect(find.text('Delete my account'), findsOneWidget);
      // Terms & Privacy are bundled in the app: always offered, no build-time URL needed.
      expect(find.text('Terms & Conditions'), findsOneWidget);
      expect(find.text('About & legal'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('Delete my account asks for confirmation first', (t) async {
      await t.pumpWidget(host(staff));
      await t.tap(find.text('Delete my account'));
      await t.pumpAndSettle();
      expect(find.text('Delete my account?'), findsOneWidget);
      expect(find.text('Send request'), findsOneWidget);
      await t.tap(find.text('Cancel'));
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
    });

    testWidgets('signed-out visitor sees Terms & Privacy but no account deletion', (t) async {
      await t.pumpWidget(host(null));
      expect(find.text('Privacy Policy'), findsOneWidget);
      expect(find.text('Terms & Conditions'), findsOneWidget);
      expect(find.text('Delete my account'), findsNothing);
      expect(t.takeException(), isNull);
    });
  });
}
