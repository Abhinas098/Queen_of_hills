import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ota_update/ota_update.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:serveops_restaurant/core/update/app_update.dart';
import 'package:serveops_restaurant/core/update/update_installer.dart';
import 'package:serveops_restaurant/core/update/update_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// In-app update: the APK downloads inside the app; a required release cannot be dismissed.
void main() {
  late StreamController<OtaEvent> events;
  late List<AppRelease> started;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
        appName: 'a', packageName: 'p', version: '1.0.1', buildNumber: '2', buildSignature: '');
    events = StreamController<OtaEvent>.broadcast(sync: true);
    started = [];
    UpdateInstaller.instance = UpdateInstaller(
      download: (r) {
        started.add(r);
        return events.stream;
      },
      stop: () async {},
    );
    AppUpdate.requested.value = null;
  });

  UpdateCheck offer({int minBuild = 0, String sha256 = ''}) => UpdateCheck.fromJson({
        'release': {
          'version': '1.0.2',
          'build': 3,
          'minBuild': minBuild,
          'url': 'https://s.in/a.apk',
          'sha256': sha256,
          'notes': ['Fix'],
        },
      }, build: 2, version: '1.0.1');

  Future<void> show(WidgetTester tester, UpdateCheck check) async {
    await tester.pumpWidget(MaterialApp(
        home: UpdateWatcher(
            check: () async => const UpdateCheck.failed('offline'),
            child: const Scaffold(body: Text('home')))));
    AppUpdate.requested.value = check;
    await tester.pump();
  }

  // Disposes the watcher, so its timers do not outlive the test.
  Future<void> close(WidgetTester tester) => tester.pumpWidget(const SizedBox.shrink());

  test('only a well formed fingerprint is used', () {
    final good = 'A' * 64;
    expect(offer(sha256: good).release!.sha256, 'a' * 64);
    expect(offer(sha256: 'abc').release!.sha256, '');
  });

  testWidgets('Update now downloads inside the app and shows progress', (tester) async {
    await show(tester, offer());
    await tester.tap(find.text('Update now'));
    await tester.pump();
    expect(started.single.url, 'https://s.in/a.apk');

    events.add(OtaEvent(OtaStatus.DOWNLOADING, '40'));
    await tester.pump();
    expect(find.text('Downloading… 40%'), findsOneWidget);
    expect(find.text('Later'), findsNothing);

    events.add(OtaEvent(OtaStatus.INSTALLING, null));
    await tester.pump();
    expect(find.text('Downloaded. Tap Install on the Android screen.'), findsOneWidget);
    await close(tester);
  });

  testWidgets('a failed download offers Retry and the browser', (tester) async {
    await show(tester, offer());
    await tester.tap(find.text('Update now'));
    await tester.pump();
    events.add(OtaEvent(OtaStatus.DOWNLOAD_ERROR, 'x'));
    await tester.pump();
    expect(find.text('Use browser'), findsOneWidget);
    await tester.tap(find.text('Retry'));
    await tester.pump();
    expect(started.length, 2);
    await close(tester);
  });

  testWidgets('Later hides the card only until the app is brought back', (tester) async {
    await show(tester, offer());
    await tester.tap(find.text('Later'));
    await tester.pump();
    expect(find.text('Update now'), findsNothing);

    for (final s in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(s);
    }
    await tester.pump();
    expect(find.text('Update now'), findsOneWidget);
    await close(tester);
  });

  testWidgets('a required update blocks the app and has no Later', (tester) async {
    await show(tester, offer(minBuild: 3));
    expect(find.text('Please update ServeOps'), findsOneWidget);
    expect(find.text('Later'), findsNothing);
    expect(find.text('Download in browser instead'), findsNothing);
    await close(tester);
  });
}
