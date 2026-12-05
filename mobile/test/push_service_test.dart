import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/config/app_config.dart';
import 'package:serveops_restaurant/core/network/api_client.dart';
import 'package:serveops_restaurant/core/push/firebase_config.dart';
import 'package:serveops_restaurant/core/push/push_service.dart';
import 'package:serveops_restaurant/core/storage/session_store.dart';

void main() {
  test('without Firebase settings push stays off and never touches the network', () async {
    expect(FirebaseConfig.isSet, isFalse); // tests run without --dart-define-from-file
    final api = ApiClient(AppConfig.fromEnv, SessionStore());
    var opened = 0;
    await PushService.instance.start(api: api, openRoute: (_) => opened++);
    expect(PushService.instance.token, isNull);
    expect(opened, 0);
    // Signing out with push never started is harmless.
    await PushService.instance.stop();
  });
}
