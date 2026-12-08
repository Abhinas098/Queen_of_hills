import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serveops_restaurant/core/config/app_config.dart';
import 'package:serveops_restaurant/core/config/server_endpoint.dart';
import 'package:serveops_restaurant/core/legal/legal_config.dart';
import 'package:serveops_restaurant/core/legal/legal_texts.dart';
import 'package:serveops_restaurant/core/update/app_update.dart';
import 'package:serveops_restaurant/features/legal/presentation/legal_doc_screen.dart';

/// Go-live 2026-12-01: runtime server endpoint, in-app updates, bundled legal documents.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('ServerEndpoint', () {
    test('build default is used until an override is saved; override survives a reload', () async {
      await ServerEndpoint.load();
      final def = ServerEndpoint.current;
      expect(ServerEndpoint.isOverridden, isFalse);

      await ServerEndpoint.set('https://new.example.com/');
      expect(ServerEndpoint.current, 'https://new.example.com');
      expect(ServerEndpoint.isOverridden, isTrue);

      await ServerEndpoint.load(); // app restart
      expect(ServerEndpoint.current, 'https://new.example.com');

      await ServerEndpoint.set(null); // "Use the default server"
      expect(ServerEndpoint.current, def);
      expect(ServerEndpoint.isOverridden, isFalse);
    });

    test('a broken saved value falls back to the build default', () async {
      SharedPreferences.setMockInitialValues({'serveops.serverUrl': 'not a url'});
      await ServerEndpoint.load();
      expect(ServerEndpoint.isOverridden, isFalse);
    });

    test('production accepts https only; dev also accepts a LAN http server', () {
      expect(ServerEndpoint.validate('https://restrohub.tallyaddons.in', flavor: AppFlavor.prod), isNull);
      expect(ServerEndpoint.validate('http://192.168.1.5:5000', flavor: AppFlavor.prod), isNotNull);
      expect(ServerEndpoint.validate('http://192.168.1.5:5000', flavor: AppFlavor.dev), isNull);
      expect(ServerEndpoint.validate('restrohub.tallyaddons.in', flavor: AppFlavor.prod), isNotNull);
      expect(ServerEndpoint.validate('https://x.in/?a=1', flavor: AppFlavor.prod), isNotNull);
      expect(ServerEndpoint.validate('ftp://x.in', flavor: AppFlavor.dev), isNotNull);
    });
  });

  group('UpdateCheck', () {
    Map<String, dynamic> manifest({int build = 3, int minBuild = 0, String url = 'https://s.in/a.apk'}) => {
          'release': {'version': '1.0.2', 'build': build, 'minBuild': minBuild, 'url': url, 'notes': ['Fix']},
          'serverUrl': null,
        };

    test('newer build is offered; same or older is not', () {
      expect(UpdateCheck.fromJson(manifest(), build: 2, version: '1.0.1').updateAvailable, isTrue);
      expect(UpdateCheck.fromJson(manifest(), build: 3, version: '1.0.2').updateAvailable, isFalse);
      expect(UpdateCheck.fromJson(manifest(), build: 4, version: '1.0.3').updateAvailable, isFalse);
    });

    test('below minBuild the update is mandatory; at minBuild it is optional', () {
      expect(UpdateCheck.fromJson(manifest(minBuild: 3), build: 2, version: '').mandatory, isTrue);
      expect(UpdateCheck.fromJson(manifest(minBuild: 2), build: 2, version: '').mandatory, isFalse);
      expect(UpdateCheck.fromJson(manifest(minBuild: 0), build: 1, version: '').mandatory, isFalse);
    });

    test('no release / bad url / failed check never offers an update', () {
      expect(UpdateCheck.fromJson({'release': null}, build: 1, version: '').updateAvailable, isFalse);
      expect(UpdateCheck.fromJson(manifest(url: 'javascript:alert(1)'), build: 1, version: '').updateAvailable,
          isFalse);
      expect(UpdateCheck.fromJson(manifest(build: 0), build: 1, version: '').updateAvailable, isFalse);
      expect(const UpdateCheck.failed('offline').updateAvailable, isFalse);
      expect(const UpdateCheck.failed('offline').mandatory, isFalse);
    });

    test('a critical update is remembered (blocks offline) and forgotten once installed', () async {
      PackageInfo.setMockInitialValues(
          appName: 'a', packageName: 'p', version: '1.0.2', buildNumber: '3', buildSignature: '');
      final crit = UpdateCheck.fromJson(manifest(build: 4, minBuild: 4), build: 3, version: '1.0.2');
      expect(crit.mandatory, isTrue);
      await AppUpdate.rememberRequired(crit);
      final again = await AppUpdate.rememberedRequired(); // e.g. app restarted with no internet
      expect(again?.mandatory, isTrue);
      expect(again?.release?.build, 4);

      await AppUpdate.clearRequired(); // server lifted it
      expect(await AppUpdate.rememberedRequired(), isNull);

      // Installed build already at/above minBuild → the remembered block is dropped.
      await AppUpdate.rememberRequired(UpdateCheck.fromJson(manifest(build: 3, minBuild: 3), build: 2, version: ''));
      expect(await AppUpdate.rememberedRequired(), isNull);
    });

    test('direct-install builds self-update by default', () {
      expect(AppUpdate.distribution, 'direct');
      expect(AppUpdate.selfUpdateEnabled, isTrue);
    });
  });

  group('Legal documents', () {
    test('company details match softynex.in and the contact email has a default', () {
      expect(LegalTexts.company, 'Softynex (OPC) Private Limited');
      expect(LegalTexts.address, contains('Siliguri'));
      expect(LegalConfig.contactEmail, LegalTexts.supportEmail);
      for (final d in [LegalTexts.terms, LegalTexts.privacy]) {
        expect(d.sections, isNotEmpty);
        expect(d.sections.every((s) => s.paragraphs.isNotEmpty), isTrue);
      }
      final terms = LegalTexts.terms.sections.map((s) => s.paragraphs.join(' ')).join(' ');
      expect(terms, contains('Siliguri'));
      final privacy = LegalTexts.privacy.sections.map((s) => s.heading).join(' ');
      expect(privacy, contains('Grievance Officer'));
    });

    testWidgets('a document renders every section heading', (t) async {
      await t.pumpWidget(const MaterialApp(home: LegalDocScreen(doc: LegalTexts.privacy)));
      expect(find.text('Privacy Policy'), findsOneWidget);
      expect(find.text(LegalTexts.privacy.sections.first.heading), findsOneWidget);
      await t.scrollUntilVisible(find.text(LegalTexts.privacy.sections.last.heading), 300,
          scrollable: find.byType(Scrollable).first);
      expect(find.text(LegalTexts.privacy.sections.last.heading), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  });
}
