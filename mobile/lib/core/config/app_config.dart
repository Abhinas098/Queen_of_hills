// ServeOps environment configuration.
// Dev points at the local Express server; prod at the hosted API.
// Never hardcode secrets here — tokens live in secure storage.
enum AppFlavor { dev, prod }

class AppConfig {
  final AppFlavor flavor;
  const AppConfig(this.flavor);

  static AppConfig get fromEnv {
    const raw = String.fromEnvironment('FLAVOR', defaultValue: 'dev');
    return AppConfig(raw == 'prod' ? AppFlavor.prod : AppFlavor.dev);
  }

  String get baseUrl {
    switch (flavor) {
      case AppFlavor.dev:
        return const String.fromEnvironment(
          'API_URL',
          defaultValue: 'http://10.0.2.2:5000',
        );
      case AppFlavor.prod:
        return prodBaseUrl(const String.fromEnvironment('API_URL'));
    }
  }

  /// Live server for production builds. A phone can be moved to another server without a new
  /// build: hidden Server Settings, or `serverUrl` in the release manifest (core/config/server_endpoint.dart).
  static const prodDefaultUrl = 'https://restrohub.tallyaddons.in';

  /// Production builds talk to the API over HTTPS only: an `API_URL` override that is not
  /// `https://` is ignored (auth tokens and business data must never cross the internet in
  /// clear text). Dev / local-LAN builds (FLAVOR=dev) keep plain-HTTP support.
  static String prodBaseUrl(String override) {
    final o = override.trim();
    return o.toLowerCase().startsWith('https://') ? o : prodDefaultUrl;
  }

  Duration get connectTimeout => const Duration(seconds: 15);
  Duration get receiveTimeout => const Duration(seconds: 30);
}
