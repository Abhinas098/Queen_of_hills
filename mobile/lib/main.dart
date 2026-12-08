import 'dart:async';
import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'core/i18n/material.dart';
import 'package:flutter/services.dart';
import 'app.dart';
import 'core/alerts/alert_settings.dart';
import 'core/auth/session_reset.dart';
import 'core/config/server_endpoint.dart';
import 'core/theme/app_colors.dart';

void main() {
  // Last line of defence: nothing thrown anywhere may surface as a raw Flutter exception.
  runZonedGuarded(() async {
    WidgetsFlutterBinding.ensureInitialized();
    // Auto-rotate is off for the app: the floor/billing screens are designed for portrait phones
    // (the Android manifest pins the activity to portrait as well).
    SystemChrome.setPreferredOrientations(const [DeviceOrientation.portraitUp]);

    // Framework (build/layout/paint) errors: log in debug, stay silent in release.
    FlutterError.onError = (details) {
      if (kDebugMode) FlutterError.dumpErrorToConsole(details);
    };
    // Uncaught async errors that escape every try/catch.
    PlatformDispatcher.instance.onError = (error, stack) {
      if (kDebugMode) debugPrint('[uncaught] $error\n$stack');
      return true;
    };
    // A widget that throws during build renders this small card instead of the red/grey box,
    // so one broken section never blanks or crashes the whole screen.
    ErrorWidget.builder = (details) => const _SectionError();

    // Which server to talk to (saved override or build default) — before any request is built.

    await ServerEndpoint.load();
    await AlertSettings.load();
    await I18n.load(); // saved language (English by default) before the first frame


    // SessionScope = a fresh ProviderScope per signed-in session: sign-out drops ALL in-memory
    // state so nothing of the previous user/tenant is shown to the next one (core/auth/session_reset.dart).
    runApp(const SessionScope(child: ServeOpsApp()));
  }, (error, stack) {
    if (kDebugMode) debugPrint('[zone] $error\n$stack');
  });
}

class _SectionError extends StatelessWidget {
  const _SectionError();

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: const [
              Icon(Icons.error_outline_rounded, color: AppColors.primary, size: 28),
              SizedBox(height: 8),
              Text('This section could not be displayed.\nGo back and try again.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: Colors.black54)),
            ],
          ),
        ),
      ),
    );
  }
}
