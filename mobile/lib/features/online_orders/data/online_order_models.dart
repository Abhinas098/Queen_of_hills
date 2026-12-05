/// One online order (Zomato / Swiggy), exactly as the server's `/api/v1/online-orders` presents it.
/// Mirrors the web page (client/src/views/restaurant/OnlineOrders.jsx) so both always agree.
class OnlineOrderLine {
  final String id;
  final String name;
  final double quantity;
  final double unitPrice;
  final String notes;
  /// A line the platform sent that is not matched to a menu item yet (no price until matched).
  final bool unmatched;
  /// The matched menu item ('' = none); its Print Station decides kitchen or bar.
  final String menuItem;
  const OnlineOrderLine({
    this.menuItem = '',
    required this.id,
    required this.name,
    required this.quantity,
    required this.unitPrice,
    this.notes = '',
    this.unmatched = false,
  });

  factory OnlineOrderLine.fromJson(Map<String, dynamic> j) => OnlineOrderLine(
        id: (j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        quantity: _num(j['quantity']),
        unitPrice: _num(j['unitPrice']),
        notes: (j['notes'] ?? '').toString(),
        unmatched: j['unmatched'] == true,
        menuItem: (j['menuItem'] ?? '').toString(),
      );
}

class OnlineOrder {
  final String id;
  final String orderNo;
  final String source;
  final String externalId;
  final String fulfilment;
  final String paymentMode;
  final String customerName;
  final String customerPhone;
  final String address;
  final String instructions;
  final DateTime? receivedAt;
  final int prepMinutes;
  final DateTime? dispatchedAt;
  final bool isTest;

  /// new | preparing | ready | dispatched | billed | cancelled | rejected | expired
  final String stage;
  final bool platformManaged;
  final String platformState;
  final String actionKind;
  final String actionState;
  final String actionError;
  final String attention;
  final int unmatchedItems;
  final bool taxByPlatform;
  final double total;
  final List<OnlineOrderLine> items;

  /// The restaurant ID it came for ('zomato:123'); '' for other sources.
  final String outletKey;

  /// Only in the answer to Accept: the amounts for the order copy.
  final OnlineBillPreview? copy;

  /// Only on the History tab, once billed.
  final String billNo;
  final double billTotal;
  final String paymentMethod;

  const OnlineOrder({
    required this.id,
    required this.orderNo,
    required this.source,
    this.externalId = '',
    this.fulfilment = 'delivery',
    this.paymentMode = 'unknown',
    this.customerName = '',
    this.customerPhone = '',
    this.address = '',
    this.instructions = '',
    this.receivedAt,
    this.prepMinutes = 0,
    this.dispatchedAt,
    this.isTest = false,
    this.stage = 'preparing',
    this.platformManaged = false,
    this.platformState = '',
    this.actionKind = '',
    this.actionState = '',
    this.actionError = '',
    this.attention = '',
    this.unmatchedItems = 0,
    this.taxByPlatform = false,
    this.total = 0,
    this.items = const [],
    this.outletKey = '',
    this.copy,
    this.billNo = '',
    this.billTotal = 0,
    this.paymentMethod = '',
  });

  bool get isSwiggy => source.toLowerCase() == 'swiggy';
  bool get isDelivery => fulfilment != 'take-away';
  bool get cashOnDelivery => paymentMode == 'cod';
  bool get actionInFlight => actionState == 'queued' || actionState == 'sent';

  factory OnlineOrder.fromJson(Map<String, dynamic> j) {
    final platform = j['platform'] is Map ? Map<String, dynamic>.from(j['platform'] as Map) : const <String, dynamic>{};
    final action = platform['action'] is Map ? Map<String, dynamic>.from(platform['action'] as Map) : const <String, dynamic>{};
    return OnlineOrder(
      id: (j['id'] ?? '').toString(),
      orderNo: (j['orderNo'] ?? '').toString(),
      source: (j['source'] ?? 'Online').toString(),
      externalId: (j['externalId'] ?? '').toString(),
      fulfilment: (j['fulfilment'] ?? 'delivery').toString(),
      paymentMode: (j['paymentMode'] ?? 'unknown').toString(),
      customerName: (j['customerName'] ?? '').toString(),
      customerPhone: (j['customerPhone'] ?? '').toString(),
      address: (j['address'] ?? '').toString(),
      instructions: (j['instructions'] ?? '').toString(),
      receivedAt: DateTime.tryParse((j['receivedAt'] ?? '').toString())?.toLocal(),
      prepMinutes: _num(j['prepMinutes']).round(),
      dispatchedAt: DateTime.tryParse((j['dispatchedAt'] ?? '').toString())?.toLocal(),
      isTest: j['isTest'] == true,
      stage: (j['stage'] ?? 'preparing').toString(),
      platformManaged: j['platformManaged'] == true,
      platformState: (platform['state'] ?? '').toString(),
      actionKind: (action['kind'] ?? '').toString(),
      actionState: (action['state'] ?? '').toString(),
      actionError: (action['error'] ?? '').toString(),
      attention: (platform['attention'] ?? '').toString(),
      unmatchedItems: _num(j['unmatchedItems']).round(),
      taxByPlatform: j['taxByPlatform'] == true,
      total: _num(j['total']),
      items: [
        for (final i in (j['items'] is List ? j['items'] as List : const []))
          if (i is Map) OnlineOrderLine.fromJson(Map<String, dynamic>.from(i)),
      ],
      outletKey: (j['outletKey'] ?? '').toString(),
      copy: j['copy'] is Map ? OnlineBillPreview.fromJson(Map<String, dynamic>.from(j['copy'] as Map)) : null,
      billNo: (j['billNo'] ?? '').toString(),
      billTotal: _num(j['billTotal']),
      paymentMethod: (j['paymentMethod'] ?? '').toString(),
    );
  }
}

/// A page of the Online Orders list plus what the filter chips need.
class OnlineOrdersPage {
  final List<OnlineOrder> orders;
  final int preparing;
  final int ready;
  final int dispatched;
  final List<String> sources;
  final bool hasMore;
  const OnlineOrdersPage({
    this.orders = const [],
    this.preparing = 0,
    this.ready = 0,
    this.dispatched = 0,
    this.sources = const [],
    this.hasMore = false,
  });
}

/// Accept / ready answers carry a note when the kitchen ticket or the platform could not be told.
class ActionResult {
  final String message;
  final String warning;
  /// The order as accepted; null for a test order and for other actions.
  final OnlineOrder? order;
  const ActionResult({this.message = '', this.warning = '', this.order});
}

/// What the bill will come to (`GET /:id/bill-preview`).
class OnlineBillPreview {
  final double subtotal;
  final double tax;
  final double roundOff;
  final double total;
  final bool showTax;
  final bool taxByPlatform;
  final String paymentMode;
  final String source;
  final int unmatchedItems;
  const OnlineBillPreview({
    this.subtotal = 0,
    this.tax = 0,
    this.roundOff = 0,
    this.total = 0,
    this.showTax = false,
    this.taxByPlatform = false,
    this.paymentMode = 'unknown',
    this.source = '',
    this.unmatchedItems = 0,
  });

  factory OnlineBillPreview.fromJson(Map<String, dynamic> j) => OnlineBillPreview(
        subtotal: _num(j['subtotal']),
        tax: _num(j['tax']),
        roundOff: _num(j['roundOff']),
        total: _num(j['total']),
        showTax: j['showTax'] == true,
        taxByPlatform: j['taxByPlatform'] == true,
        paymentMode: (j['paymentMode'] ?? 'unknown').toString(),
        source: (j['source'] ?? '').toString(),
        unmatchedItems: _num(j['unmatchedItems']).round(),
      );
}

double _num(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
