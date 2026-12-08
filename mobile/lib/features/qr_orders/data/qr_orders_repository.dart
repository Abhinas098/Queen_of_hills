import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import 'qr_order_models.dart';

/// Same endpoints as client/src/api/qrOrdering.js (`/api/v1/qr-ordering`).
class QrOrdersRepository {
  final ApiClient api;
  QrOrdersRepository(this.api);

  static const _base = '/api/v1/qr-ordering';

  Future<Map<String, dynamic>> _body(Future<Response> Function() send) async {
    try {
      final res = await send();
      final b = res.data;
      return b is Map ? Map<String, dynamic>.from(b) : <String, dynamic>{};
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  List<T> _list<T>(dynamic data, T Function(Map<String, dynamic>) read) => [
        for (final r in (data is List ? data : const []))
          if (r is Map) read(Map<String, dynamic>.from(r)),
      ];

  Future<List<QrOrderRequest>> pending() async => (await waiting()).orders;

  /// What waits for an answer, and what has just gone to the kitchen by itself (auto accept).
  /// A server without `autoAccepted` simply gives none of the latter.
  Future<({List<QrOrderRequest> orders, List<QrOrderRequest> autoAccepted})> waiting() async {
    final b = await _body(() => api.dio.get('$_base/orders/pending', queryParameters: {'auto': 1}));
    return (orders: _list(b['data'], QrOrderRequest.fromJson), autoAccepted: _list(b['autoAccepted'], QrOrderRequest.fromJson));
  }

  /// Everything of the last day, newest first.
  Future<List<QrOrderRequest>> recent() async =>
      _list((await _body(() => api.dio.get('$_base/orders', queryParameters: {'hours': 24})))['data'], QrOrderRequest.fromJson);

  /// A waiter is sent their own tables' calls; [all] asks for every table's (the QR Orders page).
  Future<List<QrCall>> calls({bool all = false}) async => _list(
      (await _body(() => api.dio.get('$_base/service/pending', queryParameters: all ? {'all': 1} : null)))['data'], QrCall.fromJson);

  Future<String> _send(String path, [Map<String, dynamic>? data]) async =>
      ((await _body(() => api.dio.post('$_base/$path', data: data)))['message'] ?? '').toString();

  Future<String> accept(String id) => _send('orders/$id/accept');

  Future<String> reject(String id, String reason) => _send('orders/$id/reject', {'reason': reason});

  Future<String> done(String id) => _send('service/$id/done');
}
