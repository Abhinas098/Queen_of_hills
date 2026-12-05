import '../../../core/utils/format.dart';
import '../../tables/happy_hour.dart';

class OrderItem {
  final String id;
  final String itemId;
  final String name;
  final double quantity;
  final double unitPrice;
  final String notes;
  final bool isOpenItem;
  final String selectedUom;
  final String rateLabel;
  final double uomFactor;
  /// Open Item print station id (catalog items resolve theirs from the menu).
  final String kotStation;
  /// Raw line status — sent back on edit so saving a KOT doesn't reset it.
  final String status;
  final double sentQuantity;
  final bool cancelled;
  /// Why the item was cancelled (Cancel Item dialog) — shown on the struck-through line.
  final String cancelReason;
  /// Menu category (lower-case slug, e.g. "bar") — drives the bar/VAT split in the bill.
  final String category;
  /// Happy Hour fields (happyHourOffers, regularPrice, happyHourBuyGet, happyHourBill) exactly as
  /// the server stored them; empty for a normal line. See happy_hour.dart.
  final Map<String, dynamic> happyHour;

  const OrderItem({
    required this.id,
    required this.itemId,
    required this.name,
    this.quantity = 1,
    this.unitPrice = 0,
    this.notes = '',
    this.isOpenItem = false,
    this.selectedUom = '',
    this.rateLabel = '',
    this.uomFactor = 1,
    this.kotStation = '',
    this.status = '',
    this.sentQuantity = 0,
    this.cancelled = false,
    this.cancelReason = '',
    this.category = '',
    this.happyHour = const {},
  });

  double get total => quantity * unitPrice;

  /// Web `isHappyHourLine`.
  bool get isHappyHourLine => isHappyHour(happyHour);

  /// Web `normalUnitPrice`: the price without any offer — used when a line is copied as a NEW sale.
  double get normalUnitPrice => isHappyHourLine ? hhRegularPrice(happyHour) : unitPrice;

  /// A free Buy X Get Y line (no + button; the server grants its units only while they are earned).
  bool get isFreeUnit => hhIsFree(happyHour);

  /// Web `happyHourNote` for this line ('' for a normal line).
  String get happyHourText => happyHourNote(happyHour, unitPrice);

  /// The same line at another unit price (a plain dish bills at today's menu price).
  OrderItem withUnitPrice(double price) => price == unitPrice
      ? this
      : OrderItem(
          id: id,
          itemId: itemId,
          name: name,
          quantity: quantity,
          unitPrice: price,
          notes: notes,
          isOpenItem: isOpenItem,
          selectedUom: selectedUom,
          rateLabel: rateLabel,
          uomFactor: uomFactor,
          kotStation: kotStation,
          status: status,
          sentQuantity: sentQuantity,
          cancelled: cancelled,
          cancelReason: cancelReason,
          category: category,
          happyHour: happyHour,
        );

  factory OrderItem.fromJson(Map<String, dynamic> j) {
    dynamic mi = j['menuItem'];
    return OrderItem(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      itemId: (j['itemId'] ??
              (mi is Map ? mi['_id'] : mi) ??
              j['menuItem'] ??
              j['_id'] ??
              '')
          .toString(),
      name: (j['name'] ?? j['shortName'] ?? '').toString(),
      quantity: toDouble(j['quantity'], 1),
      unitPrice: toDouble(j['unitPrice'] ?? j['price']),
      notes: (j['notes'] ?? '').toString(),
      isOpenItem: j['isOpenItem'] == true,
      selectedUom: (j['selectedUom'] ?? '').toString(),
      rateLabel: (j['rateLabel'] ?? '').toString(),
      uomFactor: toDouble(j['uomFactor'], 1),
      kotStation: (j['kotStation'] is Map ? (j['kotStation']['_id'] ?? '') : (j['kotStation'] ?? '')).toString(),
      status: (j['status'] ?? '').toString(),
      sentQuantity: toDouble(j['sentQuantity']),
      // The ORDER item schema marks a cancelled line with status:'cancelled' (Order.js,
      // orderController, posController.orderItemsRawTotal) — the boolean `cancelled` only exists
      // on KITCHEN-ticket items. Reading just the boolean counted cancelled lines in every total
      // and re-sent them as live items when an order was edited.
      cancelled: j['cancelled'] == true || j['status']?.toString() == 'cancelled',
      cancelReason: (j['cancelReason'] ?? '').toString(),
      category: (j['category'] ?? '').toString(),
      happyHour: happyHourFieldsOf(j),
    );
  }

  Map<String, dynamic> toPayload() => {
        'menuItem': itemId.isEmpty ? null : itemId,
        'itemId': itemId,
        'name': name,
        'quantity': quantity,
        'unitPrice': unitPrice,
        'notes': notes,
        'isOpenItem': isOpenItem,
        if (selectedUom.isNotEmpty) 'selectedUom': selectedUom,
        if (rateLabel.isNotEmpty) 'rateLabel': rateLabel,
        // The server rebuilds each line from this — anything left out is lost on edit / transfer.
        if (uomFactor != 1) 'uomFactor': uomFactor,
        if (status.isNotEmpty) 'status': status,
        if (isOpenItem && category.isNotEmpty) 'category': category,
        if (isOpenItem && kotStation.isNotEmpty) 'kotStation': kotStation,
        // The same sale rebuilt (edit, transfer, split): the offer travels with the line.
        ...happyHour,
      };
}

class RestaurantOrder {
  final String id;
  final String orderNo;
  /// Event order (web floor "Event" pill / payment Event switch) and Sale Type (channelType).
  final bool isEvent;
  final String channelType;
  /// Room Service order (orderType 'room-service') — hotel room / guest / booking, bill mode.
  final String hotelRoomNumber;
  final String hotelGuestName;
  final String hotelBookingId;
  final String roomServiceBillMode;
  final String? tableId;
  final String tableCode;
  final String tableName;
  final String orderType;
  final String status;
  final int guests;
  final String waiter;
  final String waiterName;
  final List<OrderItem> items;
  final String notes;
  final double subtotal;
  final double taxAmount;
  final double discountAmount;
  final String createdAt;
  final String? startedAt;
  /// True once a kitchen ticket (KOT) exists for this order — an order IS a KOT on the web.
  final bool kotPrinted;
  final bool isNonChargeable;
  final String ncReason;
  /// Happy Hour turned off for this order (web HappyHourBar switch, Order.happyHourOff).
  final bool happyHourOff;
  /// Grace time turned on for this order until this ISO time (Order.happyHourGraceUntil).
  final String happyHourGraceUntil;
  /// The bill of this order was already printed once (Order.billCopyPrinted, Original/Duplicate mark).
  final bool billCopyPrinted;

  const RestaurantOrder({
    required this.id,
    this.orderNo = '',
    this.isEvent = false,
    this.channelType = '',
    this.hotelRoomNumber = '',
    this.hotelGuestName = '',
    this.hotelBookingId = '',
    this.roomServiceBillMode = '',
    this.tableId,
    this.tableCode = '',
    this.tableName = '',
    this.orderType = 'dine-in',
    this.status = 'ordering',
    this.guests = 0,
    this.waiter = '',
    this.waiterName = '',
    this.items = const [],
    this.notes = '',
    this.subtotal = 0,
    this.taxAmount = 0,
    this.discountAmount = 0,
    this.createdAt = '',
    this.startedAt,
    this.kotPrinted = false,
    this.isNonChargeable = false,
    this.ncReason = '',
    this.happyHourOff = false,
    this.happyHourGraceUntil = '',
    this.billCopyPrinted = false,
  });

  /// Grace time is on for this order right now.
  bool get happyHourGraceOn {
    final t = DateTime.tryParse(happyHourGraceUntil);
    return t != null && t.isAfter(DateTime.now());
  }

  double get computedSubtotal =>
      items.where((i) => !i.cancelled).fold(0, (s, i) => s + i.total);
  double get effectiveSubtotal => subtotal > 0 ? subtotal : computedSubtotal;
  int get itemCount =>
      items.where((i) => !i.cancelled).fold(0, (s, i) => s + i.quantity.toInt());

  factory RestaurantOrder.fromJson(Map<String, dynamic> j) {
    dynamic t = j['table'];
    return RestaurantOrder(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      orderNo: (j['orderNo'] ?? '').toString(),
      isEvent: j['isEvent'] == true,
      channelType: (j['channelType'] ?? '').toString(),
      hotelRoomNumber: (j['hotelRoomNumber'] ?? '').toString(),
      hotelGuestName: (j['hotelGuestName'] ?? '').toString(),
      hotelBookingId: (j['hotelBookingId'] is Map
              ? (j['hotelBookingId']['_id'] ?? '')
              : (j['hotelBookingId'] ?? ''))
          .toString(),
      roomServiceBillMode: (j['roomServiceBillMode'] ?? '').toString(),
      tableId: t is Map
          ? (t['_id'] ?? t['id'])?.toString()
          : t?.toString(),
      tableCode: t is Map
          ? (t['code'] ?? '').toString()
          : (j['tableCode'] ?? '').toString(),
      tableName: t is Map
          ? (t['name'] ?? '').toString()
          : (j['tableName'] ?? '').toString(),
      orderType: (j['orderType'] ?? 'dine-in').toString(),
      status: (j['status'] ?? 'ordering').toString(),
      guests: toInt(j['guests']),
      waiter: j['waiter'] is Map
          ? ((j['waiter']['_id'] ?? j['waiter']['id'])?.toString() ?? '')
          : (j['waiter'] ?? '').toString(),
      waiterName: j['waiter'] is Map
          ? (j['waiter']['name'] ?? '').toString()
          : (j['waiterName'] ?? '').toString(),
      items: j['items'] is List
          ? (j['items'] as List)
              .whereType<Map>()
              .map((e) =>
                  OrderItem.fromJson(Map<String, dynamic>.from(e)))
              .toList()
          : const [],
      notes: (j['notes'] ?? '').toString(),
      subtotal: toDouble(j['subtotal']),
      taxAmount: toDouble(j['taxAmount']),
      discountAmount: toDouble(j['discountAmount']),
      createdAt:
          (j['createdAt'] ?? j['startedAt'] ?? '').toString(),
      startedAt: j['startedAt']?.toString(),
      kotPrinted: j['kotPrinted'] == true,
      isNonChargeable: j['isNonChargeable'] == true,
      ncReason: (j['ncReason'] ?? '').toString(),
      happyHourOff: j['happyHourOff'] == true,
      happyHourGraceUntil: (j['happyHourGraceUntil'] ?? '').toString(),
      billCopyPrinted: j['billCopyPrinted'] == true,
    );
  }
}
