import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/auth_state.dart';
import '../../orders/data/order_models.dart';
import 'online_order_models.dart';

/// Keyed on the signed-in user, like every other repository, so a new login never shows the
/// previous company's orders.
final onlineOrdersRepoProvider = Provider<OnlineOrdersRepository>((ref) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return OnlineOrdersRepository(ref.watch(apiClientProvider));
});

/// Same endpoints as client/src/api/onlineOrders.js (`/api/v1/online-orders`).
class OnlineOrdersRepository {
  final ApiClient api;
  OnlineOrdersRepository(this.api);

  static const _base = '/api/v1/online-orders';

  Future<Map<String, dynamic>> _body(Future<Response> Function() send) async {
    try {
      final res = await send();
      final b = res.data;
      return b is Map ? Map<String, dynamic>.from(b) : <String, dynamic>{};
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  List<OnlineOrder> _orders(dynamic data) => [
        for (final r in (data is List ? data : const []))
          if (r is Map) OnlineOrder.fromJson(Map<String, dynamic>.from(r)),
      ];

  /// New orders waiting for Accept / Reject, plus the restaurant's usual ready-in time.
  Future<({List<OnlineOrder> orders, int defaultPrepMinutes})> pending() async {
    final b = await _body(() => api.dio.get('$_base/pending'));
    final s = b['settings'] is Map ? Map<String, dynamic>.from(b['settings'] as Map) : const <String, dynamic>{};
    final prep = (s['defaultPrepMinutes'] is num) ? (s['defaultPrepMinutes'] as num).round() : 20;
    return (orders: _orders(b['data']), defaultPrepMinutes: prep);
  }

  /// scope: `active` (in the kitchen / ready / out) or `done` (billed or cancelled).
  Future<OnlineOrdersPage> orders({
    String scope = 'active',
    String q = '',
    String source = 'all',
    String outcome = 'all',
    int limit = 60,
  }) async {
    final b = await _body(() => api.dio.get('$_base/orders', queryParameters: {
          'scope': scope,
          'limit': limit,
          if (q.trim().isNotEmpty) 'q': q.trim(),
          if (source != 'all') 'source': source,
          if (scope == 'done' && outcome != 'all') 'outcome': outcome,
        }));
    final c = b['counts'] is Map ? Map<String, dynamic>.from(b['counts'] as Map) : const <String, dynamic>{};
    int n(String k) => c[k] is num ? (c[k] as num).round() : 0;
    return OnlineOrdersPage(
      orders: _orders(b['data']),
      preparing: n('preparing'),
      ready: n('ready'),
      dispatched: n('dispatched'),
      sources: [for (final s in (b['sources'] is List ? b['sources'] as List : const [])) s.toString()],
      hasMore: b['hasMore'] == true,
    );
  }

  Future<ActionResult> accept(String id, int prepMinutes) async {
    final b = await _body(() => api.dio.patch('$_base/$id/accept', data: {'prepMinutes': prepMinutes}));
    final data = b['data'];
    return ActionResult(
      order: data is Map && data['id'] != null ? OnlineOrder.fromJson(Map<String, dynamic>.from(data)) : null,
      message: (b['message'] ?? '').toString(),
      warning: [(b['kitchenWarning'] ?? '').toString(), (b['platformWarning'] ?? '').toString()].where((w) => w.isNotEmpty).join(' '),
    );
  }

  Future<void> reject(String id, String reason, {bool confirmPartnerApp = false}) =>
      _body(() => api.dio.patch('$_base/$id/reject', data: {'reason': reason, if (confirmPartnerApp) 'confirmPartnerApp': true}));

  Future<ActionResult> markReady(String id) async {
    final b = await _body(() => api.dio.patch('$_base/$id/ready'));
    return ActionResult(message: (b['message'] ?? '').toString(), warning: (b['platformWarning'] ?? '').toString());
  }

  Future<OnlineBillPreview> billPreview(String id) async {
    final b = await _body(() => api.dio.get('$_base/$id/bill-preview'));
    return OnlineBillPreview.fromJson(b['data'] is Map ? Map<String, dynamic>.from(b['data'] as Map) : const {});
  }

  /// Creates the bill through the normal checkout. Returns the bill number and amount.
  Future<({String billNo, double total})> settle(String id, String paymentMethod) async {
    final b = await _body(() => api.dio.post('$_base/$id/settle', data: {'paymentMethod': paymentMethod}));
    final d = b['data'] is Map ? Map<String, dynamic>.from(b['data'] as Map) : const <String, dynamic>{};
    return (billNo: (d['billNo'] ?? '').toString(), total: d['total'] is num ? (d['total'] as num).toDouble() : 0.0);
  }

  /// [lines] = `[{lineId, menuItem}]`; the line takes the menu item's name and price.
  Future<void> matchItems(String id, List<Map<String, String>> lines) =>
      _body(() => api.dio.patch('$_base/$id/items', data: {'lines': lines}));

  /// Cancel an accepted order (same call the web page makes).
  Future<void> cancel(String id, String remark, String by) =>
      _body(() => api.dio.patch('/api/v1/orders/$id/cancel', data: {'remark': remark, 'cancelledBy': by}));

  /// The full order, for reprinting its kitchen ticket.
  Future<RestaurantOrder> fullOrder(String id) async {
    final b = await _body(() => api.dio.get('/api/v1/orders/$id'));
    return RestaurantOrder.fromJson(Map<String, dynamic>.from(b['data'] as Map));
  }
}
