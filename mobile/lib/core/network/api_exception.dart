import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:dio/dio.dart';

/// Typed API failure surfaced to UI + repositories.
class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final bool unauthorized;
  final bool network;
  const ApiException(
    this.message, {
    this.statusCode,
    this.unauthorized = false,
    this.network = false,
  });

  @override
  String toString() => message;

  factory ApiException.fromDio(DioException e) {
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout ||
        e.type == DioExceptionType.receiveTimeout) {
      return const ApiException(
          'Request timed out. Please check your connection and retry.');
    }
    if (e.type == DioExceptionType.connectionError ||
        e.type == DioExceptionType.unknown) {
      final status = e.response?.statusCode;
      if (status == 401 || status == 403) {
        return ApiException(_msg(e, 'Session expired. Please sign in again.'),
            statusCode: status, unauthorized: status == 401);
      }
      final hasResponse = e.response != null;
      if (!hasResponse) {
        return const ApiException(
            'No internet connection. Please check your network.',
            network: true);
      }
    }
    final status = e.response?.statusCode;
    return ApiException(
      _msg(e, 'Something went wrong. Please try again.'),
      statusCode: status,
      unauthorized: status == 401,
    );
  }

  static String _msg(DioException e, String fallback) {
    final data = e.response?.data;
    if (data is Map) {
      final m = data['message'] ?? data['error'];
      if (m is String && m.isNotEmpty) return m;
    } else if (data is String) {
      // A short plain-text reply is readable; a proxy's HTML error page is not.
      final text = data.trim();
      if (text.isNotEmpty && text.length < 200 && !text.startsWith('<')) return text;
    }
    // Dio's own message is technical, so it is never shown.
    if ((e.response?.statusCode ?? 0) >= 500) {
      return 'The server is not responding right now. Please try again in a minute.';
    }
    return fallback;
  }
}

/// The ONLY way UI code should turn a caught error into text. Typed API failures keep the
/// server's message; anything else (parse errors, null checks, state errors) becomes a
/// friendly generic line instead of leaking a raw Dart exception to the user.
String errorMessage(Object? e) {
  if (e is ApiException) return e.message;
  if (e is DioException) return ApiException.fromDio(e).message;
  if (e is TimeoutException) return 'Request timed out. Please retry.';
  if (kDebugMode) debugPrint('[error] ${e.runtimeType}: $e');
  if (e is FormatException ||
      e is TypeError ||
      e is NoSuchMethodError ||
      e is RangeError ||
      e is StateError) {
    return 'Unexpected response from the server. Pull to refresh or try again.';
  }
  if (e is Exception) {
    final m = e.toString().replaceFirst('Exception: ', '').trim();
    if (m.isNotEmpty && m.length < 140) return m;
  }
  return 'Something went wrong. Please try again.';
}
