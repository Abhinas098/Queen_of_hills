import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/app_config.dart';
import '../config/server_endpoint.dart';
import '../storage/session_store.dart';
import 'api_exception.dart';

final appConfigProvider = Provider<AppConfig>((_) => AppConfig.fromEnv);

final sessionStoreProvider = Provider<SessionStore>((_) => SessionStore());

final apiClientProvider = Provider<ApiClient>((ref) {
  final config = ref.watch(appConfigProvider);
  final session = ref.watch(sessionStoreProvider);
  final client = ApiClient(config, session, onUnauthorized: () {
    ref.read(authExpiredProvider.notifier).state = true;
  });
  // Sign-out disposes the whole container (SessionReset): abort the old session's in-flight
  // requests so none of them completes into, or 401-bounces, the next session.
  ref.onDispose(() => client.dio.close(force: true));
  return client;
});

/// Global flag flipped on 401 so the router can bounce to login.
final authExpiredProvider = StateProvider<bool>((_) => false);

/// Central Dio client: Bearer auth, timeouts, one retry on
/// idempotent GETs, typed errors. UI never touches Dio directly.
class ApiClient {
  final Dio dio;
  final SessionStore _session;
  final void Function()? onUnauthorized;

  ApiClient(AppConfig config, this._session, {this.onUnauthorized})
      : dio = Dio(BaseOptions(
          baseUrl: ServerEndpoint.current,
          connectTimeout: config.connectTimeout,
          receiveTimeout: config.receiveTimeout,
          headers: {'Content-Type': 'application/json'},
        )) {
    dio.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) async {
        // The server can change at runtime (hidden Server Settings / release manifest): always
        // send to the current one, and keep dio.options in sync for code that reads it.
        final base = ServerEndpoint.current;
        if (dio.options.baseUrl != base) dio.options.baseUrl = base;
        if (!options.path.startsWith('http')) options.baseUrl = base;
        final token = await _session.token;
        if (token != null && token.isNotEmpty) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        // No X-Tenant-ID: tenant comes from the JWT (server-side). Sending it would override the
        // token's tenant, so a wrong value silently reads/writes another tenant's data.
        handler.next(options);
      },
      onError: (e, handler) async {
        // Single retry for safe GETs on transient network failures.
        final req = e.requestOptions;
        final retried = req.extra['retried'] == true;
        final isGet = req.method == 'GET';
        final transient = e.type == DioExceptionType.connectionError ||
            e.type == DioExceptionType.connectionTimeout ||
            e.type == DioExceptionType.receiveTimeout;
        if (isGet && transient && !retried) {
          req.extra['retried'] = true;
          try {
            final res = await dio.fetch(req);
            return handler.resolve(res);
          } catch (_) {
            // fall through to typed error
          }
        }
        if (e.response?.statusCode == 401 && endsSession(req.path)) onUnauthorized?.call();
        handler.reject(e);
      },
    ));
  }

  /// Whether a 401 from [path] means the session is over. The server also answers 401 for a wrong
  /// password: at sign-in, and for the e-invoice User ID / Password.
  static bool endsSession(String path) => !path.contains('/auth/login') && !path.contains('/einvoice');

  Future<T> get<T>(String path,
      {Map<String, dynamic>? query,
      required T Function(dynamic json) decode}) async {
    try {
      final res = await dio.get(path, queryParameters: query);
      return decode(_data(res));
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<T> post<T>(String path,
      {Object? body,
      Options? options,
      required T Function(dynamic json) decode}) async {
    try {
      final res = await dio.post(path, data: body, options: options);
      return decode(_data(res));
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<T> put<T>(String path,
      {Object? body, required T Function(dynamic json) decode}) async {
    try {
      final res = await dio.put(path, data: body);
      return decode(_data(res));
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<T> patch<T>(String path,
      {Object? body, required T Function(dynamic json) decode}) async {
    try {
      final res = await dio.patch(path, data: body);
      return decode(_data(res));
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<void> delete(String path) async {
    try {
      await dio.delete(path);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<void> postVoid(String path, {Object? body}) async {
    try {
      await dio.post(path, data: body);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<void> putVoid(String path, {Object? body}) async {
    try {
      await dio.put(path, data: body);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<void> patchVoid(String path, {Object? body}) async {
    try {
      await dio.patch(path, data: body);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<T> deleteWithBody<T>(String path,
      {required T Function(dynamic json) decode}) async {
    try {
      final res = await dio.delete(path);
      return decode(_data(res));
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  /// Raw server envelope `{success, data, ...}` — data holds the payload.
  static dynamic _data(Response res) {
    final body = res.data;
    if (body is Map && body.containsKey('data')) return body['data'];
    return body;
  }
}
