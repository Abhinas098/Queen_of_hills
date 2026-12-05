import 'package:firebase_core/firebase_core.dart';

/// Firebase settings for push notifications, given at build time so no key lives in the source:
///
///   flutter build apk --dart-define-from-file=firebase.local.json ...
///
/// (`firebase.example.json` shows the four values; `firebase.local.json` is git-ignored.)
/// Without them push stays off and the rest of the app works exactly as before.
/// To move to ServeOps' own Firebase project later, only this file's values change; no code does.
abstract final class FirebaseConfig {
  static const projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
  static const senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const appId = String.fromEnvironment('FIREBASE_APP_ID');
  static const apiKey = String.fromEnvironment('FIREBASE_API_KEY');

  static bool get isSet => projectId.isNotEmpty && senderId.isNotEmpty && appId.isNotEmpty && apiKey.isNotEmpty;

  static FirebaseOptions get options => const FirebaseOptions(
        apiKey: apiKey,
        appId: appId,
        messagingSenderId: senderId,
        projectId: projectId,
      );
}
