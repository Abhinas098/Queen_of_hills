import '../../../core/utils/format.dart';
import '../../orders/data/order_models.dart';

class KotItem {
  final String id;
  final String name;
  final double quantity;
  final bool done;
  final bool cancelled;
  final String notes;
  final String itemId;
  final double price;
  final String prepTimeLabel;
  /// A drink, prepared against a BOT (Tenant.botEnabled): the kitchen screen leaves it out.
  final bool bot;
  const KotItem(
      {required this.id,
      required this.name,
      this.quantity = 1,
      this.done = false,
      this.cancelled = false,
      this.notes = '',
      this.itemId = '',
      this.price = 0,
      this.prepTimeLabel = '',
      this.bot = false});

  factory KotItem.fromJson(Map<String, dynamic> j) => KotItem(
        id: (j['_id'] ?? j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        quantity: toDouble(j['quantity'], 1),
        done: j['done'] == true,
        cancelled: j['cancelled'] == true,
        notes: (j['notes'] ?? '').toString(),
        itemId: (j['itemId'] ?? (j['menuItem'] is Map ? j['menuItem']['_id'] : j['menuItem']) ?? '').toString(),
        price: toDouble(j['price'] ?? j['unitPrice']),
        prepTimeLabel: (j['prepTimeLabel'] ?? '').toString(),
        bot: j['bot'] == true,
      );
}

class KitchenTicket {
  final String id;
  final String ticketNo;
  final String? orderId;
  final String tableCode;
  final String tableName;
  final String area;
  final String orderType;
  final String status;
  final List<KotItem> items;
  final String sentAt;
  final String sentByName;
  /// Table this ticket belongs to (GET /kitchen populates `table` as an object).
  final String tableId;
  /// When the ticket was served (KDS hides a served card 10 s after this).
  final String completedAt;

  const KitchenTicket({
    required this.id,
    this.ticketNo = '',
    this.orderId,
    this.tableCode = '',
    this.tableName = '',
    this.area = '',
    this.orderType = 'dine-in',
    this.status = 'cooking',
    this.items = const [],
    this.sentAt = '',
    this.sentByName = '',
    this.tableId = '',
    this.completedAt = '',
  });

  int get pendingCount => items.where((i) => !i.done && !i.cancelled).length;

  /// The same ticket showing only [only] (KDS leaves bar items out; the saved ticket stays whole).
  KitchenTicket withItems(List<KotItem> only) => KitchenTicket(
        id: id,
        ticketNo: ticketNo,
        orderId: orderId,
        tableCode: tableCode,
        tableName: tableName,
        area: area,
        orderType: orderType,
        status: status,
        items: only,
        sentAt: sentAt,
        sentByName: sentByName,
        tableId: tableId,
        completedAt: completedAt,
      );

  factory KitchenTicket.fromJson(Map<String, dynamic> j) {
    dynamic o = j['order'];
    return KitchenTicket(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      ticketNo: (j['ticketNo'] ?? '').toString(),
      orderId: o is Map
          ? ((o['_id'] ?? o['id'])?.toString())
          : o?.toString(),
      tableCode: (j['tableCode'] ?? '').toString(),
      tableName: (j['tableName'] ?? '').toString(),
      area: (j['area'] ?? '').toString(),
      orderType: (j['orderType'] ?? 'dine-in').toString(),
      status: (j['status'] ?? 'cooking').toString(),
      items: j['items'] is List
          ? (j['items'] as List)
              .whereType<Map>()
              .map((e) => KotItem.fromJson(Map<String, dynamic>.from(e)))
              .toList()
          : const [],
      sentAt: (j['sentAt'] ?? j['createdAt'] ?? '').toString(),
      sentByName: (j['sentByName'] ?? '').toString(),
      tableId: j['table'] is Map
          ? (j['table']['_id'] ?? j['table']['id'] ?? '').toString()
          : (j['table'] ?? '').toString(),
      completedAt: (j['completedAt'] ?? '').toString(),
    );
  }
}

/// Web BillingRegister `mergeBillEditLog`: bill editLog + bookingEditLog, sorted by `at`.
List<Map<String, dynamic>> mergeEditLog(Map<String, dynamic> j) {
  final out = <Map<String, dynamic>>[
    for (final k in const ['editLog', 'bookingEditLog'])
      for (final e in (j[k] as List? ?? const []))
        if (e is Map) Map<String, dynamic>.from(e)
  ];
  out.sort((a, b) => (a['at'] ?? '').toString().compareTo((b['at'] ?? '').toString()));
  return out;
}

class PosTransaction {
  final String id;
  final String billNo;
  final double subtotal;
  final double taxAmount;
  final double discountAmount;
  final double total;
  final String paymentMethod;
  final String status;
  final String orderType;
  final String customerName;
  final String customerPhone;
  final String companyName;
  final String gstin;
  final String cashier;
  final String createdAt;
  final bool finalBillPrinted;
  /// Amount still owed (Billing Register rows only — covers BTC AND room-posted bills).
  /// null for raw /pos/transactions documents, which don't carry it.
  final double? settlementPending;
  /// Virtual "white bill" register row (txId `wb_<orderId>`) — not a real PosTransaction,
  /// so settle/void/edit must not be offered for it.
  final bool isWhiteBill;
  /// GST e-invoice: 'none' | 'generated' (billing register rows only).
  final String einvoiceStatus;
  final String irn;
  final String tableName;
  final String tableCode;
  final String waiterName;
  final int pax;
  final String billingAddress;
  final String billingState;
  final String billingStateCode;
  final String billingPincode;
  final String businessDate;
  final String hotelRoomNumber;
  /// Web BillingRegister extras (2026-11-24 parity): provisional (printed, not yet settled)
  /// tag, merged-table names, service charge, On Account balance after this bill, e-invoice ack,
  /// and the merged edit log (bill editLog + linked hotel bookingEditLog, oldest first).
  final bool isProvisional;
  final List<String> mergedTableNames;
  final double serviceCharge;
  final double? onAccountBalance;
  final String einvoiceAckNo;
  final String einvoiceAckDate;
  final List<Map<String, dynamic>> editLog;

  /// The full server row — the bill detail drawer reads every web Billing Register field from it
  /// (payment breakdown/refs, order no, arrival/departure, settlement stamps, hotel link…).
  final Map<String, dynamic> raw;

  /// Order-item lines (billing-register rows) for the bill detail view.
  final List<Map<String, dynamic>> orderItems;

  /// Split legs [{method, amount}] when paymentMethod == 'split'.
  final List<Map<String, dynamic>> splitPayments;

  /// Pending = web definition (reportController settlementPending > 0), falling back to the
  /// BTC tag for raw documents.
  bool get pending =>
      settlementPending != null ? settlementPending! > 0 : paymentMethod == 'btc';

  const PosTransaction({
    required this.id,
    this.billNo = '',
    this.subtotal = 0,
    this.taxAmount = 0,
    this.discountAmount = 0,
    this.total = 0,
    this.paymentMethod = 'cash',
    this.status = '',
    this.orderType = '',
    this.customerName = '',
    this.customerPhone = '',
    this.companyName = '',
    this.gstin = '',
    this.cashier = '',
    this.createdAt = '',
    this.finalBillPrinted = false,
    this.settlementPending,
    this.isWhiteBill = false,
    this.einvoiceStatus = 'none',
    this.irn = '',
    this.tableName = '',
    this.tableCode = '',
    this.waiterName = '',
    this.pax = 0,
    this.billingAddress = '',
    this.billingState = '',
    this.billingStateCode = '',
    this.billingPincode = '',
    this.businessDate = '',
    this.hotelRoomNumber = '',
    this.isProvisional = false,
    this.mergedTableNames = const [],
    this.serviceCharge = 0,
    this.onAccountBalance,
    this.einvoiceAckNo = '',
    this.einvoiceAckDate = '',
    this.editLog = const [],
    this.raw = const {},
    this.orderItems = const [],
    this.splitPayments = const [],
  });

  factory PosTransaction.fromJson(Map<String, dynamic> j) {
    // Billing Register rows (server/controller/reportController.js) use txId / amount / date /
    // receivedBy; raw /pos/transactions documents use _id / total / createdAt. Accept both —
    // reading only the document keys made every register bill show ₹0 with an empty id.
    final total =
        toDouble(j['amount'] ?? j['totalPaid'] ?? j['total'] ?? j['netPayable'] ?? j['grandTotal']);
    return PosTransaction(
      id: (j['txId'] ?? j['_id'] ?? j['id'] ?? '').toString(),
      billNo: (j['billNo'] ?? '').toString(),
      subtotal: toDouble(j['subtotal']),
      taxAmount: toDouble(j['taxAmount']),
      discountAmount: toDouble(j['discountAmount']),
      total: total,
      paymentMethod: (j['paymentMethod'] ?? 'cash').toString(),
      status: (j['status'] ?? '').toString(),
      orderType: (j['orderType'] ?? '').toString(),
      customerName:
          (j['custName'] ?? j['customerName'] ?? '').toString(),
      customerPhone:
          (j['customerPhone'] ?? j['custPhone'] ?? '').toString(),
      companyName: (j['companyName'] ?? '').toString(),
      gstin: (j['gstin'] ?? '').toString(),
      cashier: j['cashier'] is Map
          ? (j['cashier']['name'] ?? '').toString()
          : (j['cashier'] ?? j['cashierName'] ?? j['receivedBy'] ?? '').toString(),
      createdAt:
          (j['date'] ?? j['createdAt'] ?? j['businessDate'] ?? '').toString(),
      finalBillPrinted: j['finalBillPrinted'] == true,
      settlementPending: j.containsKey('settlementPending')
          ? toDouble(j['settlementPending'])
          : null,
      isWhiteBill: j['isWhiteBill'] == true,
      einvoiceStatus: (j['einvoiceStatus'] ?? 'none').toString(),
      irn: (j['irn'] ?? '').toString(),
      tableName: (j['tableName'] ?? '').toString(),
      tableCode: (j['tableCode'] ?? '').toString(),
      waiterName: (j['waiterName'] ?? j['waiter'] ?? '').toString(),
      pax: toInt(j['pax'] ?? j['guests']),
      billingAddress:
          (j['billingAddress'] ?? j['address'] ?? '').toString(),
      billingState:
          (j['billingState'] ?? j['state'] ?? '').toString(),
      billingStateCode:
          (j['billingStateCode'] ?? j['stateCode'] ?? '').toString(),
      billingPincode:
          (j['billingPincode'] ?? j['pincode'] ?? '').toString(),
      businessDate: (j['businessDate'] ?? '').toString(),
      hotelRoomNumber: (j['hotelRoomNumber'] ?? j['roomNumber'] ?? '').toString(),
      isProvisional: j['isProvisional'] == true,
      mergedTableNames: [
        for (final n in (j['mergedTableNames'] as List? ?? const []))
          if ((n ?? '').toString().trim().isNotEmpty) n.toString()
      ],
      serviceCharge: toDouble(j['serviceCharge']),
      onAccountBalance: j['onAccountBalance'] == null ? null : toDouble(j['onAccountBalance']),
      einvoiceAckNo: (j['einvoiceAckNo'] ?? '').toString(),
      einvoiceAckDate: (j['einvoiceAckDate'] ?? '').toString(),
      editLog: mergeEditLog(j),
      raw: j,
      orderItems: (j['orderItems'] as List? ?? j['items'] as List? ?? const [])
          .whereType<Map>()
          .map(Map<String, dynamic>.from)
          .toList(),
      splitPayments: (j['splitPayments'] as List? ?? const [])
          .whereType<Map>()
          .map(Map<String, dynamic>.from)
          .toList(),
    );
  }
}

class StaffMember {
  final String id;
  final String name;
  final String role;
  final String phone;
  final String email;
  final String empId;
  final String status;
  final String department;
  const StaffMember(
      {required this.id,
      required this.name,
      required this.role,
      this.phone = '',
      this.email = '',
      this.empId = '',
      this.status = 'available',
      this.department = ''});

  factory StaffMember.fromJson(Map<String, dynamic> j) => StaffMember(
        id: (j['_id'] ?? j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        role: (j['role'] ?? '').toString(),
        phone: (j['phoneNumber'] ?? j['phone'] ?? '').toString(),
        email: (j['email'] ?? '').toString(),
        empId: (j['empId'] ?? j['employeeCode'] ?? '').toString(),
        status: (j['status'] ?? 'available').toString(),
        department: (j['department'] ?? '').toString(),
      );
}

extension OrderMapping on RestaurantOrder {}
