import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_exception.dart';
import '../../features/menu/data/menu_models.dart';
import '../../features/tables/data/table_models.dart';
import '../../features/orders/data/order_models.dart';
import '../../features/kitchen/data/ops_models.dart';
import '../../features/auth/auth_state.dart';
import '../print/section_bill.dart';

/// Every notifier (floor, kitchen, menu) watches this provider, so keying it on the signed-in
/// user id makes ALL cached server data rebuild from scratch when the user (and therefore the
/// tenant) changes — logout/login can never show the previous tenant's tables, menu or orders.
/// `.select` keeps the same-user profile refresh from rebuilding everything.
final restaurantRepoProvider = Provider<RestaurantRepository>((ref) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return RestaurantRepository(ref.watch(apiClientProvider));
});

List<Map<String, dynamic>> _list(dynamic json) {
  if (json is List) {
    return json.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }
  return const [];
}

/// Single repository for the whole Restaurant module.
/// Mirrors client/src/api/restaurant.js 1:1 — same endpoints, same params.
class RestaurantRepository {
  final ApiClient api;
  RestaurantRepository(this.api);

  // ── Snapshot (dashboard + floor bootstrap) ──────────────────────────
  Future<Snapshot> snapshot() async {
    final results = await Future.wait([
      api.dio.get('/api/v1/menu'),
      api.dio.get('/api/v1/tables'),
      api.dio.get('/api/v1/staff'),
      api.dio.get('/api/v1/orders', queryParameters: {'active': 'true'}),
      api.dio.get('/api/v1/kitchen'),
      api.dio.get('/api/v1/pos/summary'),
      api.dio.get('/api/v1/menu/stations'),
      api.dio.get('/api/v1/menu/rate-categories'),
    ], eagerError: false);
    dynamic data(int i) {
      try {
        final body = results[i].data;
        if (body is Map && body['data'] != null) return body['data'];
        return body;
      } catch (_) {
        return null;
      }
    }

    Map<String, dynamic> summary() {
      final d = data(5);
      if (d is Map) return Map<String, dynamic>.from(d);
      return {'totalSales': 0, 'transactions': 0, 'avgBillValue': 0};
    }

    return Snapshot(
      menu: _list(data(0)).map(MenuItem.fromJson).toList(),
      tables: _list(data(1)).map(RestaurantTable.fromJson).toList(),
      staff: _list(data(2)).map(StaffMember.fromJson).toList(),
      orders: _list(data(3)).map(RestaurantOrder.fromJson).toList(),
      kitchen: _list(data(4)).map(KitchenTicket.fromJson).toList(),
      posSummary: summary(),
      stations: _list(data(6)).map(PrintStation.fromJson).toList(),
      rateCategories: _list(data(7)).map(RateCategory.fromJson).toList(),
    );
  }

  Future<List<RestaurantTable>> tables() => api.get('/api/v1/tables',
      decode: (j) => _list(j).map(RestaurantTable.fromJson).toList());

  /// GET /tables/:id — one table, fresh (web `fetchTableById` / `fetchTableWithOrders`). Used before
  /// deciding resume-vs-fresh Split Bill: the floor list can still predate the session save.
  Future<RestaurantTable> table(String id) => api.get('/api/v1/tables/$id',
      decode: (j) => RestaurantTable.fromJson(j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{}));

  Future<List<RestaurantOrder>> tableOrders(String tableId) => api.get(
      '/api/v1/orders',
      // Open orders plus the last 24 hours: not the table's whole history.
      query: {'table': tableId, 'recent': 'true'},
      decode: (j) => _list(j).map(RestaurantOrder.fromJson).toList());

  Future<List<RestaurantOrder>> activeOrders() => api.get('/api/v1/orders',
      query: {'active': 'true'},
      decode: (j) => _list(j).map(RestaurantOrder.fromJson).toList());

  /// The numbered KOT / BOT documents of a saved order (Tenant.botEnabled; web api/tickets.js).
  /// [reprint] = all of them again, else those not printed yet.
  Future<List<Map<String, dynamic>>> printTickets(String orderId, {required bool reprint}) => api.post(
      '/api/v1/tickets/print',
      body: {'orderId': orderId, 'mode': reprint ? 'reprint' : 'new'},
      decode: (j) => _list(j is Map ? j['tickets'] : null).map((t) => Map<String, dynamic>.from(t as Map)).toList());

  Future<List<KitchenTicket>> kitchenTickets({String? status}) => api.get(
      '/api/v1/kitchen',
      query: status == null ? null : {'status': status},
      decode: (j) => _list(j).map(KitchenTicket.fromJson).toList());

  /// The waiters a table can be given to, and which of them is signed in here (web useTableWaiters).
  Future<({List<TableWaiter> waiters, String me})> tableWaiters() => api.get('/api/v1/tables/waiters', decode: (j) {
        final data = j is Map ? j : const {};
        return (
          waiters: [for (final w in _list(data['waiters'])) TableWaiter.fromJson(w)],
          me: (data['me'] ?? '').toString(),
        );
      });

  /// Food the kitchen has finished for the signed-in waiter's own tables.
  Future<List<({String id, String tableName, String items})>> readyForMe() => api.get('/api/v1/tables/ready',
      decode: (j) => [
            for (final t in _list(j))
              (
                id: (t['id'] ?? '').toString(),
                tableName: (t['tableName'] ?? '').toString(),
                items: (t['items'] is List ? (t['items'] as List).join(', ') : ''),
              )
          ]);

  // ── Menu ────────────────────────────────────────────────────────────
  Future<List<MenuItem>> menuItems({String? search, String? category, String? diet}) =>
      api.get('/api/v1/menu',
          query: {
            if (search != null && search.isNotEmpty) 'search': search,
            if (category != null && category.isNotEmpty) 'category': category,
            if (diet != null && diet.isNotEmpty) 'dietaryType': diet,
          },
          decode: (j) => _list(j).map(MenuItem.fromJson).toList());

  Future<MenuItem> createMenuItem(Map<String, dynamic> payload) => api.post(
      '/api/v1/menu',
      body: payload,
      decode: (j) => MenuItem.fromJson(
          j is List && j.isNotEmpty ? Map<String, dynamic>.from(j.first) : Map<String, dynamic>.from(j as Map)));

  Future<MenuItem> updateMenuItem(String id, Map<String, dynamic> payload) =>
      api.put('/api/v1/menu/$id',
          body: payload,
          decode: (j) => MenuItem.fromJson(Map<String, dynamic>.from(j as Map)));

  Future<void> deleteMenuItem(String id) => api.delete('/api/v1/menu/$id');

  Future<MenuItem> toggleMenuStock(String id) => api.patch(
      '/api/v1/menu/$id/toggle-stock',
      decode: (j) => MenuItem.fromJson(Map<String, dynamic>.from(j as Map)));

  Future<List<PrintStation>> stations() => api.get('/api/v1/menu/stations',
      decode: (j) => _list(j).map(PrintStation.fromJson).toList());

  /// Returns the saved station's id (needed to route Stock Groups to a station just created).
  Future<String> saveStation({String? id, required Map<String, dynamic> body}) async {
    if (id != null) {
      await api.putVoid('/api/v1/menu/stations/$id', body: body);
      return id;
    }
    return api.post('/api/v1/menu/stations', body: body, decode: (j) {
      final m = j is Map ? (j['data'] is Map ? j['data'] as Map : j) : const {};
      return (m['_id'] ?? m['id'] ?? '').toString();
    });
  }
  Future<void> deleteStation(String id) =>
      api.delete('/api/v1/menu/stations/$id');

  Future<List<RateCategory>> rateCategories() =>
      api.get('/api/v1/menu/rate-categories',
          decode: (j) => _list(j).map(RateCategory.fromJson).toList());
  Future<void> saveRateCategory({String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.postVoid('/api/v1/menu/rate-categories', body: body)
          : api.putVoid('/api/v1/menu/rate-categories/$id', body: body);
  Future<void> deleteRateCategory(String id) =>
      api.delete('/api/v1/menu/rate-categories/$id');

  // ── Stock groups (2026-11-04 / 2026-11-24) ─────────────────────────
  /// Effective-dated HSN/GST-VAT groups. The server recomputes bill tax from
  /// the group rate effective on the bill's businessDate — the client value is
  /// never trusted. `kotStation` is the bulk-assign source for item stations.
  Future<List<Map<String, dynamic>>> stockGroups() => api.get(
      '/api/v1/menu/stock-groups',
      decode: (j) => _list(j is Map ? j['data'] ?? j['stockGroups'] : j));

  Future<void> saveStockGroup({String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.postVoid('/api/v1/menu/stock-groups', body: body)
          : api.putVoid('/api/v1/menu/stock-groups/$id', body: body);

  Future<void> deleteStockGroup(String id) =>
      api.delete('/api/v1/menu/stock-groups/$id');

  /// `kotStation: null` clears the group's routing.
  Future<void> assignPrintStationToStockGroup(String id, String? kotStation) =>
      api.patchVoid('/api/v1/menu/stock-groups/$id/assign-print-station',
          body: {'kotStation': kotStation});

  Future<List<Map<String, dynamic>>> ingredientRates() => api.get(
      '/api/v1/menu/ingredient-rates',
      decode: (j) => _list(j));

  /// Cheque photo → `POST /pos/upload-cheque` (multipart field `cheque`); returns the stored URL
  /// that goes into `chequeDetails.chequeImageUrl` (web `uploadChequeImage`).
  Future<String> uploadChequeImage(String filePath) async {
    final fileName = filePath.split(RegExp(r'[\\/]')).last;
    final form = FormData.fromMap({
      'cheque': await MultipartFile.fromFile(filePath, filename: fileName),
    });
    final res = await api.dio.post('/api/v1/pos/upload-cheque', data: form);
    final d = res.data;
    return d is Map ? (d['url'] ?? '').toString() : '';
  }

  /// Uploads a menu photo to the shared image library (same endpoint the web
  /// app uses) and returns `{id, url}` for the `imageAssetIds` payload field.
  Future<Map<String, String>> uploadMenuImage(String filePath) async {
    final fileName = filePath.split(RegExp(r'[\\/]')).last;
    final form = FormData.fromMap({
      'images': await MultipartFile.fromFile(filePath, filename: fileName),
      'folder': 'menu',
      'category': 'menu',
      'isPublic': 'true',
      'name': fileName,
    });
    try {
      final res = await api.dio.post('/api/v1/images/upload', data: form);
      dynamic data = res.data;
      if (data is Map && data['data'] != null) data = data['data'];
      Map<String, dynamic>? asset;
      if (data is List && data.isNotEmpty && data.first is Map) {
        asset = Map<String, dynamic>.from(data.first as Map);
      } else if (data is Map) {
        asset = Map<String, dynamic>.from(data);
      }
      final id = (asset?['_id'] ?? asset?['id'] ?? '').toString();
      Map? source = asset?['source'] is Map ? asset!['source'] as Map : null;
      final url = (source?['secureUrl'] ?? source?['url'] ?? '').toString();
      return {'id': id, 'url': url};
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  // ── Tables ──────────────────────────────────────────────────────────
  Future<RestaurantTable> createTable(Map<String, dynamic> body) => api.post(
      '/api/v1/tables',
      body: body,
      decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantTable> updateTable(String id, Map<String, dynamic> body) =>
      api.put('/api/v1/tables/$id',
          body: body,
          decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<void> deleteTable(String id) => api.delete('/api/v1/tables/$id');
  Future<RestaurantTable> tableStatus(String id, Map<String, dynamic> body) =>
      api.patch('/api/v1/tables/$id/status',
          body: body,
          decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantTable> clearTable(String id) => api.patch(
      '/api/v1/tables/$id/clear',
      decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantTable> markBillPrinted(String id, Map<String, dynamic> body) =>
      api.patch('/api/v1/tables/$id/bill-printed',
          body: body,
          decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantTable> clearBillPrinted(String id) => api.patch(
      '/api/v1/tables/$id/clear-bill-printed',
      decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<void> reserveBillNo(String id, String billNo, {String billPart = ''}) => api.patchVoid(
      '/api/v1/tables/$id/reserved-bill-no',
      body: {'billNo': billNo, if (billPart.isNotEmpty) 'billPart': billPart});

  /// Separate food and bar bills: divides the table's mixed orders and says what each bill holds,
  /// `{food: {orderIds, items, amount}, bar: {...}}`.
  Future<Map<String, dynamic>> separateTableBills(String tableId) => api.post(
      '/api/v1/pos/tables/$tableId/separate-bills',
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});
  // ── Section-wise Bill (Tenant.sectionBillEnabled, web api/billSections.js) ─────────────────
  /// `{sections: [{name, itemIndexes, quantity, gross, discount, taxable, taxes, tax, total}], …}`
  /// worked out on the server with the same per-item tax as checkout.
  Future<Map<String, dynamic>> computeSectionBill(Map<String, dynamic> body) => api.post(
      '/api/v1/bill-sections/compute',
      body: body,
      options: Options(receiveTimeout: const Duration(seconds: 5), sendTimeout: const Duration(seconds: 5)),
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<List<Map<String, dynamic>>> billSections() =>
      api.get('/api/v1/bill-sections', decode: (j) => _list(j is Map ? j['data'] : j));

  Future<void> saveBillSection({String? id, required Map<String, dynamic> body}) => id == null
      ? api.postVoid('/api/v1/bill-sections', body: body)
      : api.putVoid('/api/v1/bill-sections/$id', body: body);

  Future<void> deleteBillSection(String id) => api.delete('/api/v1/bill-sections/$id');

  /// Make Bill discount kept on the table until it is printed or paid (web saveTableDiscountDraft).
  Future<void> saveTableDiscountDraft(String id, Map<String, dynamic> draft) =>
      api.patchVoid('/api/v1/tables/$id/discount-draft', body: {'draft': draft});

  /// Birthday / anniversary offer for a phone (web lookupSpecialOffer): null when the number is not
  /// a special customer, else `{customerId, name, offers, occasions}`.
  Future<Map<String, dynamic>?> lookupSpecialOffer(String phone) => api.get('/api/v1/special-customers/lookup',
      query: {'phone': phone}, decode: (j) => j is Map ? Map<String, dynamic>.from(j) : null);

  Future<void> saveSplitSession(String id, Map<String, dynamic>? session) =>
      api.patchVoid('/api/v1/tables/$id/split-bill-session',
          body: {'session': session});
  Future<RestaurantTable> reserveTable(String id, Map<String, dynamic> body) =>
      api.patch('/api/v1/tables/$id/reserve',
          body: body,
          decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantTable> removeReservation(String tableId, String resId,
          {String? action}) =>
      api.deleteWithBody(
          '/api/v1/tables/$tableId/reservations/$resId${action != null ? '?action=$action' : ''}',
          decode: (j) => RestaurantTable.fromJson(Map<String, dynamic>.from(j as Map)));

  // ── Orders ──────────────────────────────────────────────────────────
  Future<RestaurantOrder> createOrder(Map<String, dynamic> body) => api.post(
      '/api/v1/orders',
      body: body,
      decode: (j) => RestaurantOrder.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantOrder> updateOrder(String id, Map<String, dynamic> body) =>
      api.put('/api/v1/orders/$id',
          body: body,
          decode: (j) => RestaurantOrder.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantOrder> orderStatus(String id, String status) => api.patch(
      '/api/v1/orders/$id/status',
      body: {'status': status},
      decode: (j) => RestaurantOrder.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantOrder> cancelOrder(String id, Map<String, dynamic> body) =>
      api.patch('/api/v1/orders/$id/cancel',
          body: body,
          decode: (j) => RestaurantOrder.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<RestaurantOrder> cancelOrderItem(
          String orderId, String itemId, String reason) =>
      api.patch('/api/v1/orders/$orderId/items/$itemId/cancel',
          body: {'reason': reason},
          decode: (j) => RestaurantOrder.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<void> deleteOrder(String id) => api.delete('/api/v1/orders/$id');
  Future<List<RestaurantOrder>> roomServicePending() => api.get(
      '/api/v1/orders/room-service-pending',
      decode: (j) => _list(j).map(RestaurantOrder.fromJson).toList());

  // ── Happy Hour (web api/happyHour.js, 2026-11-25) ───────────────────
  /// Bill-time offers are priced just before a table's bill is printed / paid / split
  /// (web runAfterBillPricing). [stage] 'print' | 'open'. Returns true when lines changed.
  Future<bool> applyHappyHourBillPrices(String tableId, String stage) => api.post(
      '/api/v1/orders/happy-hour/bill',
      body: {'tableId': tableId, 'stage': stage},
      decode: (j) => j is Map && (j['data'] is Map ? j['data']['changed'] == true : j['changed'] == true));

  /// Prices a take-away / delivery cart held on the device (no order on the server yet).
  Future<List<Map<String, dynamic>>> quoteHappyHourPrices(Map<String, dynamic> body) => api.post(
      '/api/v1/orders/happy-hour/quote',
      body: body,
      decode: (j) => _list(j is Map ? j['data'] : j));

  /// Offers running now (with grace / end time), for the order screen bar.
  Future<List<Map<String, dynamic>>> runningHappyHour() =>
      api.get('/api/v1/orders/happy-hour/running', decode: (j) => _list(j is Map ? j['data'] : j));

  /// Per-order switch: `{tableId, off}` while an offer runs, `{tableId, grace}` after it ended.
  /// Needs the `happy-hour-switch` permission. Returns `{replaceOrders: [...]}` like the web.
  Future<Map<String, dynamic>> setTableHappyHour(Map<String, dynamic> body) => api.post(
      '/api/v1/orders/happy-hour/switch',
      body: body,
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<List<Map<String, dynamic>>> happyHourOffers() =>
      api.get('/api/v1/happy-hour/offers', decode: (j) => _list(j is Map ? j['data'] : j));

  Future<void> saveHappyHourOffer({String? id, required Map<String, dynamic> body}) => id == null
      ? api.postVoid('/api/v1/happy-hour/offers', body: body)
      : api.putVoid('/api/v1/happy-hour/offers/$id', body: body);

  Future<void> setHappyHourOfferActive(String id, bool active) =>
      api.patchVoid('/api/v1/happy-hour/offers/$id/active', body: {'active': active});

  Future<void> deleteHappyHourOffer(String id) => api.delete('/api/v1/happy-hour/offers/$id');

  Future<Map<String, dynamic>> happyHourReport(Map<String, String?> p) => api.get(
      '/api/v1/reports/happy-hour-report',
      query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  // ── Kitchen ─────────────────────────────────────────────────────────
  /// The kitchen ticket knows only these types (server KitchenTicket.orderType). An order of a custom
  /// Channel Master zone is a table order, so its ticket is 'dine-in' (as the web sends it).
  static const ticketOrderTypes = {'dine-in', 'bar', 'take-away', 'delivery', 'room-service'};
  static Map<String, dynamic> ticketBody(Map<String, dynamic> body) =>
      body['orderType'] == null || ticketOrderTypes.contains(body['orderType'])
          ? body
          : {...body, 'orderType': 'dine-in'};

  Future<KitchenTicket> createTicket(Map<String, dynamic> body) => api.post(
      '/api/v1/kitchen',
      body: ticketBody(body),
      decode: (j) => KitchenTicket.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<KitchenTicket> updateTicket(String id, Map<String, dynamic> body) =>
      api.put('/api/v1/kitchen/$id',
          body: body,
          decode: (j) => KitchenTicket.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<KitchenTicket> ticketStatus(String id, Map<String, dynamic> body) =>
      api.patch('/api/v1/kitchen/$id/status',
          body: body,
          decode: (j) => KitchenTicket.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<void> deleteTicket(String id) => api.delete('/api/v1/kitchen/$id');

  // ── POS ─────────────────────────────────────────────────────────────
  Future<Map<String, dynamic>> posSummary() => api.get('/api/v1/pos/summary',
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<String> nextBillNo({bool isBar = false}) => api.get(
      '/api/v1/pos/next-bill-no',
      query: isBar ? {'isBar': true} : null,
      decode: (j) {
        if (j is Map) return (j['billNo'] ?? '').toString();
        return j.toString();
      }).catchError((_) => '');

  Future<Map<String, dynamic>> checkout(
          String orderId, Map<String, dynamic> body) =>
      api.post('/api/v1/pos/checkout',
          body: {'orderId': orderId, ...body},
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  /// Table bill — web sends `tableId` so ONE bill settles every open order (KOT) on the table
  /// (checkoutOrder finds orders by table). Also used for White Bill / NC / provisional bills.
  Future<Map<String, dynamic>> checkoutTable(
          String tableId, Map<String, dynamic> body) =>
      api.post('/api/v1/pos/checkout',
          body: {'tableId': tableId, ...body},
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  /// On Account (guest/company wallet) running balance, shown live while the
  /// cashier types the phone / company name in the payment sheet.
  Future<Map<String, dynamic>> customerAccountBalance(
          {String? phone, String? companyName}) =>
      api.get('/api/v1/pos/customer-account-lookup',
          query: {
            if (phone != null && phone.isNotEmpty) 'phone': phone,
            if (companyName != null && companyName.isNotEmpty)
              'companyName': companyName,
          },
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  /// Manual send-on-print for a Final Bill (2026-11-16).
  Future<Map<String, dynamic>> sendBillWhatsapp(String txId) =>
      api.post('/api/v1/pos/transactions/$txId/send-whatsapp',
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> sendBillEmail(String txId, String email) =>
      api.post('/api/v1/pos/transactions/$txId/send-email',
          body: {'email': email},
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  /// Hotel guests currently checked in (Post to Room picker). Needs the hotel module.
  Future<List<Map<String, dynamic>>> checkedInBookings() =>
      api.get('/api/v1/hotel/bookings/checked-in',
          decode: (j) => j is Map ? _list(j['bookings']) : _list(j));

  /// E-invoice (NIC) — only offered when the tenant has e-invoicing enabled.
  Future<Map<String, dynamic>> generateEinvoice(
          String txId, String userId, String password) =>
      api.post('/api/v1/pos/transactions/$txId/einvoice',
          body: {'einvoiceUserId': userId, 'einvoicePassword': password},
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<void> cancelEinvoice(
          String txId, String reason, String userId, String password) =>
      api.patchVoid('/api/v1/pos/transactions/$txId/einvoice/cancel',
          body: {
            'reason': reason,
            'einvoiceUserId': userId,
            'einvoicePassword': password
          });

  Future<void> retagRoom(String txId, Map<String, dynamic> body) => api.patchVoid(
      '/api/v1/pos/transactions/$txId/retag-room',
      body: body);

  /// `provisional: true` = "Print All Split Bills" — saves pending rows while
  /// the order and table stay open (web parity, 2026-10-02).
  Future<List<dynamic>> splitCheckout(
          String orderId, List<Map<String, dynamic>> bills,
          {bool provisional = false}) =>
      api.post('/api/v1/pos/split-checkout',
          body: {
            'orderId': orderId,
            'bills': bills,
            if (provisional) 'provisional': true,
          },
          decode: (j) => j is List ? List<dynamic>.from(j) : [j]);

  /// The table's effective tax rate (tax / item total) — Split Bill prints and saves with this one
  /// server rate (GET /pos/split-tax-rate, 2026-11-30). 0 for an unregistered tenant.
  Future<double> splitTaxRate(String orderId) => api.get('/api/v1/pos/split-tax-rate',
      query: {'orderId': orderId},
      decode: (j) => j is Map ? (double.tryParse('${j['rate'] ?? 0}') ?? 0) : 0);

  Future<Map<String, dynamic>> standaloneCheckout(Map<String, dynamic> body) =>
      api.post('/api/v1/pos/standalone-checkout',
          body: body,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<List<PosTransaction>> transactions(
          {String? status,
          String? paymentMethod,
          String? dateFrom,
          String? dateTo,
          String? search}) =>
      api.get('/api/v1/pos/transactions',
          query: {
            if (status != null) 'status': status,
            if (paymentMethod != null) 'paymentMethod': paymentMethod,
            if (dateFrom != null) 'dateFrom': dateFrom,
            if (dateTo != null) 'dateTo': dateTo,
            if (search != null && search.isNotEmpty) 'search': search,
          },
          decode: (j) => _list(j).map(PosTransaction.fromJson).toList());

  Future<Map<String, dynamic>> settle(String txId, Map<String, dynamic> body) =>
      api.patch('/api/v1/pos/transactions/$txId/settle',
          body: body,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> editBill(String txId, Map<String, dynamic> body) =>
      api.patch('/api/v1/pos/transactions/$txId/edit-info',
          body: body,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<void> markFinalPrinted(String txId) => api.patchVoid(
      '/api/v1/pos/transactions/$txId/mark-final-printed');

  /// Original/Duplicate mark (Tenant.billCopyMarkEnabled, 2026-11-29): the bill of these orders was
  /// really printed once, so the next print is DUPLICATE. One-way latch; never locks the table.
  Future<void> markOrdersBillCopyPrinted(List<String> orderIds) => api.patchVoid(
      '/api/v1/pos/orders/mark-bill-copy-printed',
      body: {'orderIds': orderIds});

  /// Same latch on a saved bill (paid receipt / Billing Register reprint).
  Future<void> markTransactionBillCopyPrinted(String txId) => api.patchVoid(
      '/api/v1/pos/transactions/$txId/mark-bill-copy-printed');

  // ── Reports ─────────────────────────────────────────────────────────
  Future<Map<String, dynamic>> dashboardSummary(
          {String? dateFrom, String? dateTo}) =>
      api.get('/api/v1/reports/dashboard-summary',
          query: {
            if (dateFrom != null) 'dateFrom': dateFrom,
            if (dateTo != null) 'dateTo': dateTo,
          },
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> dailySales({String? dateFrom, String? dateTo}) async {
    try {
      final res = await api.dio.get('/api/v1/reports/daily-sales',
          queryParameters: {
            if (dateFrom != null) 'dateFrom': dateFrom,
            if (dateTo != null) 'dateTo': dateTo,
          });
      final body = res.data;
      if (body is Map) {
        final inner = body['data'];
        return {
          'rows': _list(inner is Map ? inner['rows'] ?? inner['data'] : inner),
          'mtd': body['mtd'] ?? (inner is Map ? inner['mtd'] : 0) ?? 0,
          'mtdPrevMonth': body['mtdPrevMonth'] ??
              (inner is Map ? inner['mtdPrevMonth'] : 0) ??
              0,
          'apd': body['apd'] ?? (inner is Map ? inner['apd'] : 0) ?? 0,
        };
      }
      return {'rows': _list(body), 'mtd': 0, 'mtdPrevMonth': 0, 'apd': 0};
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<List<Map<String, dynamic>>> kotRegister(Map<String, String?> p) =>
      api.get('/api/v1/reports/kot-register',
          query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
          decode: (j) => _list(j));

  /// Raw register rows (txId, amount, pax, orderItems, settlementPending, …) — the dashboard
  /// derives pending bills, covers and top dishes from these exactly like the web Dashboard.jsx.
  Future<List<Map<String, dynamic>>> billingRegisterRows(Map<String, String?> p) =>
      api.get('/api/v1/reports/billing-register',
          query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
          decode: (j) => _list(j));

  Future<List<PosTransaction>> billingRegister(Map<String, String?> p) =>
      api.get('/api/v1/reports/billing-register',
          query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
          decode: (j) => _list(j).map(PosTransaction.fromJson).toList());

  Future<List<Map<String, dynamic>>> categorySale(Map<String, String?> p) =>
      api.get('/api/v1/reports/category-sale',
          query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
          decode: (j) => _list(j));

  Future<List<Map<String, dynamic>>> ncReport({
    String? f,
    String? t,
    bool includeWhiteBill = false,
  }) =>
      api.get('/api/v1/reports/nc-report',
          query: {
            if (f != null) 'dateFrom': f,
            if (t != null) 'dateTo': t,
            if (includeWhiteBill) 'includeWhiteBill': 'true',
          },
          decode: (j) => _list(j));

  Future<List<Map<String, dynamic>>> voidBills({String? f, String? t, String? s}) =>
      api.get('/api/v1/reports/void-bill-report',
          query: {
            if (f != null) 'dateFrom': f,
            if (t != null) 'dateTo': t,
            if (s != null && s.isNotEmpty) 'search': s,
          },
          decode: (j) => _list(j));

  Future<List<Map<String, dynamic>>> deletedBills({String? f, String? t, String? m}) =>
      api.get('/api/v1/reports/deleted-bills-report',
          query: {
            if (f != null) 'dateFrom': f,
            if (t != null) 'dateTo': t,
            if (m != null && m.isNotEmpty && m.toLowerCase() != 'all') 'module': m.toLowerCase(),
          },
          decode: (j) => _list(j));

  Future<List<Map<String, dynamic>>> waiterReport(Map<String, String?> p) =>
      api.get('/api/v1/reports/waiter-report',
          query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
          decode: (j) => _list(j));

  Future<List<Map<String, dynamic>>> cashierReport(Map<String, String?> p) =>
      api.get('/api/v1/reports/cashier-report',
          query: {for (final e in p.entries) if (e.value != null && e.value!.isNotEmpty) e.key: e.value!},
          decode: (j) => _list(j));

  Future<Map<String, dynamic>?> cashRecord({required String cashier, required String date}) =>
      api.get('/api/v1/reports/cashier-cash-record',
          query: {'cashier': cashier, 'businessDate': date},
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : null);

  Future<void> saveCashRecord(Map<String, dynamic> body) => api.patchVoid(
      '/api/v1/reports/cashier-cash-record',
      body: body);

  Future<void> addCashierPaidOut(Map<String, dynamic> body) => api.postVoid(
      '/api/v1/reports/cashier-cash-record/paid-out',
      body: body);

  Future<Map<String, dynamic>> repeatCustomers({String? f, String? t, String? s}) async {
    try {
      final res = await api.dio.get('/api/v1/reports/repeat-customer-report',
          queryParameters: {
            if (f != null) 'dateFrom': f,
            if (t != null) 'dateTo': t,
            if (s != null && s.isNotEmpty) 'search': s,
          });
      final body = res.data;
      if (body is Map) {
        return {
          'rows': _list(body['data']),
          'summary': body['summary'] is Map
              ? Map<String, dynamic>.from(body['summary'])
              : <String, dynamic>{},
        };
      }
      return {'rows': _list(body), 'summary': <String, dynamic>{}};
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  /// Cross-module receipt register (one row per collected payment leg).
  Future<List<Map<String, dynamic>>> receiptRegister({String? f, String? t}) =>
      api.get('/api/v1/reports/receipt-register',
          query: {if (f != null) 'dateFrom': f, if (t != null) 'dateTo': t},
          decode: (j) => _list(j is Map ? j['data'] ?? j['rows'] : j));

  /// Per-section stock ledger (Bar Stock Report) — Opening / Received /
  /// Sold / Closing quantities for the "Bar" kitchen section.
  Future<List<Map<String, dynamic>>> inventorySectionReport({
    required String section,
    String? from,
    String? to,
  }) =>
      api.get('/api/v1/restaurant-inventory-ledger/section-report',
          query: {
            'section': section,
            if (from != null) 'from': from,
            if (to != null) 'to': to,
          },
          decode: (j) => _list(j is Map ? j['data'] ?? j['rows'] : j));

  // ── Communication / report send (2026-11-16) ────────────────────────
  Future<List<Map<String, dynamic>>> whatsappRecipients() => api.get(
      '/api/v1/whatsapp/recipients',
      decode: (j) => _list(j is Map ? j['data'] : j));

  Future<void> addWhatsappRecipient({
    required String name,
    required String phone,
    String email = '',
  }) =>
      api.postVoid('/api/v1/whatsapp/recipients',
          body: {'name': name, 'phone': phone, 'email': email});

  Future<void> toggleWhatsappRecipient(String id, bool active) =>
      api.patchVoid('/api/v1/whatsapp/recipients/$id', body: {'active': active});

  Future<void> deleteWhatsappRecipient(String id) =>
      api.delete('/api/v1/whatsapp/recipients/$id');

  Future<Map<String, dynamic>> whatsappAutoConfig() => api.get(
      '/api/v1/whatsapp/auto-config',
      decode: (j) =>
          j is Map ? Map<String, dynamic>.from(j['data'] ?? j) : <String, dynamic>{});

  Future<void> updateWhatsappAutoConfig(Map<String, dynamic> body) =>
      api.patchVoid('/api/v1/whatsapp/auto-config', body: body);

  Future<Map<String, dynamic>> sendReportWhatsapp(Map<String, dynamic> payload) =>
      api.post('/api/v1/whatsapp/send-report',
          body: payload,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> sendReportEmail(Map<String, dynamic> payload) =>
      api.post('/api/v1/whatsapp/send-report-email',
          body: payload,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> sendDailySalesWhatsapp(
          Map<String, dynamic> payload) =>
      api.post('/api/v1/whatsapp/send-daily-sales',
          body: payload,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> sendDailySalesEmail(
          Map<String, dynamic> payload) =>
      api.post('/api/v1/whatsapp/send-daily-sales-email',
          body: payload,
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  // ── Staff ───────────────────────────────────────────────────────────
  Future<List<StaffMember>> staff({String? search, String? role}) => api.get(
      '/api/v1/staff',
      query: {
        if (search != null && search.isNotEmpty) 'search': search,
        if (role != null && role.isNotEmpty) 'role': role,
      },
      decode: (j) => _list(j).map(StaffMember.fromJson).toList());

  Future<String> nextEmpId() => api.get('/api/v1/staff/next-emp-id',
      decode: (j) => j is Map ? (j['empId'] ?? 'EMP001').toString() : 'EMP001');

  Future<StaffMember> createStaff(Map<String, dynamic> body) => api.post(
      '/api/v1/staff',
      body: body,
      decode: (j) => StaffMember.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<StaffMember> updateStaff(String id, Map<String, dynamic> body) =>
      api.put('/api/v1/staff/$id',
          body: body,
          decode: (j) => StaffMember.fromJson(Map<String, dynamic>.from(j as Map)));
  Future<void> deleteStaff(String id) => api.delete('/api/v1/staff/$id');

  /// Staff designations (2026-11-04) — replaces the old hard-coded list.
  Future<List<Map<String, dynamic>>> designations() => api.get(
      '/api/v1/staff/designations',
      decode: (j) => _list(j is Map ? j['data'] : j));
  Future<void> saveDesignation({String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.postVoid('/api/v1/staff/designations', body: body)
          : api.putVoid('/api/v1/staff/designations/$id', body: body);
  Future<void> deleteDesignation(String id) =>
      api.delete('/api/v1/staff/designations/$id');

  // ── Channel & Sale Type masters (2026-11-21 / 23) ───────────────────
  Future<List<Map<String, dynamic>>> channelMasters() => api.get(
      '/api/v1/restaurant-channel-masters/channels',
      decode: (j) => _list(j is Map ? j['data'] : j));
  Future<void> saveChannelMaster(
          {String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.postVoid('/api/v1/restaurant-channel-masters/channels', body: body)
          : api.putVoid('/api/v1/restaurant-channel-masters/channels/$id', body: body);
  Future<void> deleteChannelMaster(String id) =>
      api.delete('/api/v1/restaurant-channel-masters/channels/$id');

  /// Sale types feed the unified picker in the order/payment sheet and write
  /// `channelType` on the order + bill (the old Event switch is gone).
  Future<List<Map<String, dynamic>>> saleTypeMasters() => api.get(
      '/api/v1/restaurant-channel-masters/sale-types',
      decode: (j) => _list(j is Map ? j['data'] : j));
  Future<void> saveSaleTypeMaster(
          {String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.postVoid('/api/v1/restaurant-channel-masters/sale-types', body: body)
          : api.putVoid('/api/v1/restaurant-channel-masters/sale-types/$id', body: body);
  Future<void> deleteSaleTypeMaster(String id) =>
      api.delete('/api/v1/restaurant-channel-masters/sale-types/$id');

  // ── Inventory: receipt notes + masters + ledger ─────────────────────
  Future<List<Map<String, dynamic>>> receiptNotes(
          {String? f, String? t, String? s}) =>
      api.get('/api/v1/receipt-notes',
          query: {
            if (f != null) 'dateFrom': f,
            if (t != null) 'dateTo': t,
            if (s != null && s.isNotEmpty) 'search': s,
          },
          decode: (j) => _list(j));

  Future<Map<String, dynamic>> saveReceiptNote(
          {String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.post('/api/v1/receipt-notes',
              body: body,
              decode: (j) => Map<String, dynamic>.from(j as Map))
          : api.put('/api/v1/receipt-notes/$id',
              body: body,
              decode: (j) => Map<String, dynamic>.from(j as Map));

  Future<Map<String, dynamic>> receiptNoteById(String id) => api.get(
      '/api/v1/receipt-notes/$id',
      decode: (j) => Map<String, dynamic>.from(j is Map ? j['data'] ?? j : {}));
  Future<void> cancelReceiptNote(String id) =>
      api.patchVoid('/api/v1/receipt-notes/$id/cancel');

  /// Distinct suppliers from receipt-note history (receiptNoteController.getReceiptNoteParties):
  /// `{partyName, gstNumber, address, state, stateCode, pincode, contactNumber, interstate}` —
  /// the full record, so picking one auto-fills the whole supplier block like web.
  Future<List<Map<String, dynamic>>> receiptParties() => api.get(
      '/api/v1/receipt-notes/parties',
      decode: (j) => _list(j));

  Future<List<Map<String, dynamic>>> masters(String group) => api.get(
      '/api/v1/restaurant-masters/$group',
      decode: (j) => _list(j));
  Future<void> saveMaster(String group,
          {String? id, required Map<String, dynamic> body}) =>
      id == null
          ? api.postVoid('/api/v1/restaurant-masters/$group', body: body)
          : api.putVoid('/api/v1/restaurant-masters/$group/$id',
              body: body);
  Future<void> deleteMaster(String group, String id) =>
      api.delete('/api/v1/restaurant-masters/$group/$id');

  /// One entry point for every master group, so the UI doesn't need to know
  /// which controller/route owns each master (2026-11 additions included).
  Future<List<Map<String, dynamic>>> masterEntries(String group) async {
    switch (group) {
      case 'stock-groups':
        return stockGroups();
      case 'designations':
        return designations();
      case 'channels':
        return channelMasters();
      case 'sale-types':
        return saleTypeMasters();
      default:
        return masters(group);
    }
  }

  Future<void> saveMasterEntry(String group,
          {String? id, required Map<String, dynamic> body}) async {
    switch (group) {
      case 'stock-groups':
        return saveStockGroup(id: id, body: body);
      case 'designations':
        return saveDesignation(id: id, body: body);
      case 'channels':
        return saveChannelMaster(id: id, body: body);
      case 'sale-types':
        return saveSaleTypeMaster(id: id, body: body);
      default:
        return saveMaster(group, id: id, body: body);
    }
  }

  Future<void> deleteMasterEntry(String group, String id) async {
    switch (group) {
      case 'stock-groups':
        return deleteStockGroup(id);
      case 'designations':
        return deleteDesignation(id);
      case 'channels':
        return deleteChannelMaster(id);
      case 'sale-types':
        return deleteSaleTypeMaster(id);
      default:
        return deleteMaster(group, id);
    }
  }

  Future<List<Map<String, dynamic>>> storeStock() => api.get(
      '/api/v1/restaurant-inventory-ledger/store',
      decode: (j) => _list(j));
  Future<void> storeTransfer(Map<String, dynamic> body) => api.postVoid(
      '/api/v1/restaurant-inventory-ledger/store/transfer',
      body: body);
  Future<List<Map<String, dynamic>>> allotments({String? f, String? t}) =>
      api.get('/api/v1/restaurant-inventory-ledger/allotments',
          query: {if (f != null) 'dateFrom': f, if (t != null) 'dateTo': t},
          decode: (j) => _list(j));
  Future<void> createAllotment(Map<String, dynamic> body) => api.postVoid(
      '/api/v1/restaurant-inventory-ledger/allotments',
      body: body);
  /// Web parity: PATCH /allotments/:id (client/src/api/restaurant.js). Server requires item,
  /// store location, section and a positive quantity; rate / gstRate / unit / date are optional.
  Future<void> updateAllotment(String id, Map<String, dynamic> body) =>
      api.patchVoid('/api/v1/restaurant-inventory-ledger/allotments/$id',
          body: body);
  Future<List<Map<String, dynamic>>> consumption({String? f, String? t}) =>
      api.get('/api/v1/restaurant-inventory-ledger/consumption',
          query: {if (f != null) 'dateFrom': f, if (t != null) 'dateTo': t},
          decode: (j) => _list(j));
  Future<void> createConsumption(Map<String, dynamic> body) => api.postVoid(
      '/api/v1/restaurant-inventory-ledger/consumption',
      body: body);
  Future<List<Map<String, dynamic>>> returnSpoilage({String? f, String? t}) =>
      api.get('/api/v1/restaurant-inventory-ledger/return-spoilage',
          query: {if (f != null) 'dateFrom': f, if (t != null) 'dateTo': t},
          decode: (j) => _list(j));
  Future<void> createReturnSpoilage(Map<String, dynamic> body) => api.postVoid(
      '/api/v1/restaurant-inventory-ledger/return-spoilage',
      body: body);
  Future<List<Map<String, dynamic>>> ledgerReport(
          {String? f, String? t}) =>
      api.get('/api/v1/restaurant-inventory-ledger/report',
          query: {if (f != null) 'from': f, if (t != null) 'to': t},
          decode: (j) => _list(j));

  // ── Platform ────────────────────────────────────────────────────────
  Future<Map<String, dynamic>> businessDate() => api.get(
      '/api/v1/business-date',
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});
  Future<void> setBusinessDate(String date) => api.patchVoid(
      '/api/v1/business-date',
      body: {'date': date});

  /// Day-wise KOT number of the compact KOT (Tenant.compactKotDaySerialEnabled, web api/kotNumber.js).
  /// [fresh] = new items go to the kitchen: a new number. Otherwise (reprint) the one already given.
  Future<String> kotNumber(List<String> keys, {bool fresh = false}) => api.post('/api/v1/kitchen/kot-number',
      body: {'keys': keys, 'fresh': fresh, 'peek': false},
      options: Options(sendTimeout: const Duration(seconds: 5), receiveTimeout: const Duration(seconds: 5)),
      decode: (j) => (j is Map ? '${j['no'] ?? ''}' : ''));

  // ── Notifications (2026-12-01) ────────────────────────────────────────
  /// Per-tenant alert preferences: item reorder, KDS, table reservation (+ lead minutes) and the
  /// online-order switch that is config-only for now.
  Future<Map<String, dynamic>> notificationConfig() => api.get(
      '/api/v1/notifications/config',
      decode: (j) => j is Map
          ? Map<String, dynamic>.from(j['data'] ?? j)
          : <String, dynamic>{});
  Future<void> saveNotificationConfig(Map<String, dynamic> body) => api.putVoid(
      '/api/v1/notifications/config',
      body: body);
  /// [status] 'unread' or 'read' (the two tabs); null for both together.
  Future<List<Map<String, dynamic>>> notifications({int limit = 50, String? status}) => api.get(
      '/api/v1/notifications',
      query: {'limit': limit, 'status': ?status},
      decode: (j) => _list(j is Map ? j['data'] : j));
  Future<int> notificationUnreadCount() => api.get(
      '/api/v1/notifications/unread-count',
      decode: (j) {
        if (j is Map) {
          final d = j['data'];
          if (d is Map) return int.tryParse('${d['count'] ?? 0}') ?? 0;
          return int.tryParse('${d ?? 0}') ?? 0;
        }
        return 0;
      });
  Future<void> markNotificationRead(String id) => api.patchVoid(
      '/api/v1/notifications/$id/read');
  Future<void> markAllNotificationsRead() => api.patchVoid(
      '/api/v1/notifications/read-all');

  Future<List<Map<String, dynamic>>> accessControl() => api.get(
      '/api/v1/access-control',
      decode: (j) => _list(j is Map ? j['permissions'] : j));

  // ── Pine Labs card terminal (web api/pinlabsPayment.js) ───────────
  /// `{configured, terminals: [{terminalId, name}]}`.
  Future<Map<String, dynamic>> pinelabsConfig() => api.get('/api/v1/pinelabs/config',
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  /// Starts a sale on the terminal → `{transactionNumber, ptrid, ...}`.
  Future<Map<String, dynamic>> pinelabsInitiate({
    required double amountRupees,
    required String mode, // 'UPI' | 'DEBIT CARD'
    required Map<String, dynamic> payment,
    String? terminalId,
  }) =>
      api.post('/api/v1/pinelabs/initiate',
          body: {
            'amountRupees': amountRupees,
            'mode': mode,
            'payment': payment,
            if (terminalId != null && terminalId.isNotEmpty) 'terminalId': terminalId,
          },
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  /// `{status: PENDING|APPROVED|DECLINED, approvalCode, cardNumberMasked, cardType, reason}`.
  Future<Map<String, dynamic>> pinelabsStatus(String transactionNumber) =>
      api.get('/api/v1/pinelabs/status/$transactionNumber',
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<void> pinelabsCancel(String transactionNumber) =>
      api.postVoid('/api/v1/pinelabs/cancel/$transactionNumber');

  /// Company Master (web ProcessPaymentDialog `fetchCompanies` → GET /hotel/companies) — the
  /// Company Name picker / enforceCompanyMaster list. Throws for tenants without access; callers
  /// treat that as "no master".
  Future<List<Map<String, dynamic>>> companyMaster() => api.get('/api/v1/hotel/companies',
      decode: (j) => _list(j is Map ? (j['companies'] ?? j['data'] ?? j['rows']) : j));

  /// Full matrix (web store/slices/accessControl.js): `roles` (built-ins + custom designations)
  /// and `permissions`.
  Future<({List<String> roles, List<Map<String, dynamic>> permissions})> accessControlMatrix() =>
      api.get('/api/v1/access-control', decode: (j) {
        final roles = j is Map && j['roles'] is List
            ? [
                for (final r in j['roles'] as List)
                  (r is Map ? (r['key'] ?? r['name'] ?? r['label'] ?? '') : r).toString()
              ].where((r) => r.trim().isNotEmpty).toList()
            : <String>[];
        return (roles: roles, permissions: _list(j is Map ? j['permissions'] : j));
      });
  Future<Map<String, dynamic>> gstLookup(String gstin) => api.get(
      '/api/v1/gst/lookup/$gstin',
      decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<Map<String, dynamic>> companyLookup({String? gstin, String? phone}) =>
      api.get('/api/v1/pos/company-lookup',
          query: {
            if (gstin != null && gstin.isNotEmpty) 'gstin': gstin,
            if (phone != null && phone.isNotEmpty) 'phone': phone,
          },
          decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});

  Future<void> saveAccessControl(List<Map<String, dynamic>> permissions) =>
      api.putVoid('/api/v1/access-control', body: {'permissions': permissions});
}

/// Web attachSectionBill: the bill config with `sectionBill` added, or unchanged when it does not
/// fit (or the server cannot be reached — the normal bill then prints).
Future<Map<String, dynamic>> attachSectionBill(
  RestaurantRepository repo, Map<String, dynamic> config, Map<String, dynamic> printConfig,
    {required bool unsaved, bool sectionRoundOff = false}) async {
  final req = sectionComputeRequest(config, printConfig);
  if (req == null) return config;
  try {
    final data = await repo.computeSectionBill(req);
    final sections = _list(data['sections']);
    final bill = buildSectionBill(config, sections, unsaved: unsaved, sectionRoundOff: sectionRoundOff);
    return bill == null ? config : {...config, 'sectionBill': bill};
  } catch (_) {
    return config;
  }
}


class Snapshot {
  final List<MenuItem> menu;
  final List<RestaurantTable> tables;
  final List<StaffMember> staff;
  final List<RestaurantOrder> orders;
  final List<KitchenTicket> kitchen;
  final Map<String, dynamic> posSummary;
  final List<PrintStation> stations;
  final List<RateCategory> rateCategories;
  const Snapshot(
      {required this.menu,
      required this.tables,
      required this.staff,
      required this.orders,
      required this.kitchen,
      required this.posSummary,
      required this.stations,
      required this.rateCategories});
}
