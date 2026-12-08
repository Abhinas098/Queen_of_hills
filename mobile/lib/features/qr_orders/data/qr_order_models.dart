/// What the server sends for the table-ordering page (same shapes as the web's api/qrOrdering.js).
library;

double _num(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
String _str(dynamic v) => (v ?? '').toString();
DateTime? _date(dynamic v) => DateTime.tryParse(_str(v))?.toLocal();

class QrOrderLine {
  final String name;
  final String rateLabel;
  final String notes;
  final num quantity;
  const QrOrderLine({required this.name, required this.quantity, this.rateLabel = '', this.notes = ''});

  factory QrOrderLine.fromJson(Map<String, dynamic> j) => QrOrderLine(
        name: _str(j['name']),
        rateLabel: _str(j['rateLabel']),
        notes: _str(j['notes']),
        quantity: _num(j['quantity']) % 1 == 0 ? _num(j['quantity']).toInt() : _num(j['quantity']),
      );
}

class QrOrderRequest {
  final String id;
  final String requestNo;
  final String status;
  final String tableName;
  final String customerName;
  final String customerPhone;
  final String notes;
  final String rejectReason;
  final String respondedBy;
  final List<QrOrderLine> items;
  final double total;
  final DateTime? createdAt;
  const QrOrderRequest({
    required this.id,
    required this.requestNo,
    this.status = 'new',
    this.tableName = '',
    this.customerName = '',
    this.customerPhone = '',
    this.notes = '',
    this.rejectReason = '',
    this.respondedBy = '',
    this.items = const [],
    this.total = 0,
    this.createdAt,
  });

  factory QrOrderRequest.fromJson(Map<String, dynamic> j) => QrOrderRequest(
        id: _str(j['id']),
        requestNo: _str(j['requestNo']),
        status: _str(j['status']),
        tableName: _str(j['tableName']).isNotEmpty ? _str(j['tableName']) : _str(j['tableCode']),
        customerName: _str(j['customerName']),
        customerPhone: _str(j['customerPhone']),
        notes: _str(j['notes']),
        rejectReason: _str(j['rejectReason']),
        respondedBy: _str(j['respondedBy']),
        items: [
          for (final i in (j['items'] is List ? j['items'] as List : const []))
            if (i is Map) QrOrderLine.fromJson(Map<String, dynamic>.from(i)),
        ],
        total: _num(j['estimate'] is Map ? (j['estimate'] as Map)['total'] : 0),
        createdAt: _date(j['createdAt']),
      );
}

/// "Call waiter", "ask for the bill" or a short note from a table.
class QrCall {
  final String id;
  final String type; // waiter | bill | message
  final String tableName;
  final String message;
  final String customerName;
  final String payBy;
  final bool billPrinted;
  final DateTime? createdAt;
  const QrCall({
    required this.id,
    required this.type,
    this.tableName = '',
    this.message = '',
    this.customerName = '',
    this.payBy = '',
    this.billPrinted = false,
    this.createdAt,
  });

  String get title => switch (type) {
        'bill' => billPrinted ? 'Collect the payment' : 'Wants the bill',
        'message' => 'Note from the table',
        _ => 'Calling a waiter',
      };

  factory QrCall.fromJson(Map<String, dynamic> j) => QrCall(
        id: _str(j['id']),
        type: _str(j['type']),
        tableName: _str(j['tableName']),
        message: _str(j['message']),
        customerName: _str(j['customerName']),
        payBy: _str(j['payBy']),
        billPrinted: j['billPrinted'] == true,
        createdAt: _date(j['createdAt']),
      );
}
