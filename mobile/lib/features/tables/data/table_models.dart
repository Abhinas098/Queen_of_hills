import '../../../core/utils/format.dart';

class TableReservation {
  final String id;
  final String name;
  final String phone;
  final String time;
  final int guests;
  final double advance;
  final String notes;
  const TableReservation(
      {required this.id,
      required this.name,
      this.phone = '',
      this.time = '',
      this.guests = 0,
      this.advance = 0,
      this.notes = '',
      this.date = ''});

  /// YYYY-MM-DD ('' on older entries).
  final String date;

  factory TableReservation.fromJson(Map<String, dynamic> j) => TableReservation(
        id: (j['_id'] ?? j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        phone: (j['phone'] ?? '').toString(),
        time: (j['time'] ?? j['date'] ?? j['slot'] ?? '').toString(),
        guests: toInt(j['guests'] ?? j['pax']),
        advance: toDouble(j['advance'] ?? j['advanceAmount'] ?? j['advancePaid']),
        notes: (j['notes'] ?? j['specialRequest'] ?? '').toString(),
        date: (j['date'] ?? '').toString(),
      );
}

class RestaurantTable {
  final String id;
  final String code;
  final String name;
  final String area;
  final bool isBar;
  /// Channel Master zone (web resolveTableZoneKey: `zoneKey` || (isBar ? 'bar' : 'dine-in')).
  final String zoneKey;
  String get channelZone => zoneKey.isNotEmpty ? zoneKey : (isBar ? 'bar' : 'dine-in');
  final int seats;
  final int guestsCurrent;
  final String status;
  final double runningBill;
  final bool billPrinted;
  final Map<String, dynamic>? billDraft;
  final String? reservedBillNo;
  final List<String> mergedWith;
  final List<String> mergedTableNames;
  final List<TableReservation> reservations;
  final String notes;
  /// When the current occupancy started (drives "Dining Duration").
  final String? startedAt;
  /// A split-bill session is saved and not yet completed (web chip "Split Bill").
  final bool hasSplitSession;
  /// The saved Split Bill session (web: table.splitBillSession) — lets the dialog resume.
  final Map<String, dynamic>? splitSession;
  /// Make Bill discount kept when staff go back without paying (RestaurantTable.discountDraft,
  /// 2026-11-29): `{type, value, category, reason, specialOffer?, orderIds, savedAt}`.
  final Map<String, dynamic>? discountDraft;

  const RestaurantTable({
    required this.id,
    required this.name,
    this.code = '',
    this.area = '',
    this.isBar = false,
    this.zoneKey = '',
    this.seats = 0,
    this.guestsCurrent = 0,
    this.status = 'Available',
    this.runningBill = 0,
    this.billPrinted = false,
    this.billDraft,
    this.reservedBillNo,
    this.mergedWith = const [],
    this.mergedTableNames = const [],
    this.reservations = const [],
    this.notes = '',
    this.startedAt,
    this.hasSplitSession = false,
    this.splitSession,
    this.discountDraft,
  });

  bool get occupied => status.toLowerCase() == 'occupied';
  bool get free => status.toLowerCase() == 'available';

  /// Web `isSplitPrinted`: a saved split-bill session with at least one printed or paid split.
  bool get isSplitPrinted =>
      occupied &&
      hasSplitSession &&
      ((splitSession?['printedIndices'] is List && (splitSession!['printedIndices'] as List).isNotEmpty) ||
          (splitSession?['paidIndices'] is List && (splitSession!['paidIndices'] as List).isNotEmpty));

  /// Web `isBillPrinted`: final bill printed OR a split already printed/paid — the card then offers Quick Pay
  /// instead of Add KOT.
  bool get isBillPrinted => (billPrinted || isSplitPrinted) && occupied;

  factory RestaurantTable.fromJson(Map<String, dynamic> j) {
    var reservations = <TableReservation>[];
    if (j['reservations'] is List) {
      reservations = (j['reservations'] as List)
          .whereType<Map>()
          .map((e) => TableReservation.fromJson(
              Map<String, dynamic>.from(e)))
          .toList();
    } else if (j['reservation'] is Map &&
        (j['reservation']['name'] ?? '').toString().isNotEmpty) {
      reservations = [
        TableReservation.fromJson(
            Map<String, dynamic>.from(j['reservation']))
      ];
    }
    final merged = <String>[];
    final mergedNames = <String>[];
    if (j['mergedWith'] is List) {
      for (final e in (j['mergedWith'] as List)) {
        if (e is Map) {
          merged.add((e['_id'] ?? e['id'] ?? '').toString());
          final n = (e['name'] ?? '').toString();
          if (n.isNotEmpty) mergedNames.add(n);
        } else {
          merged.add(e.toString());
        }
      }
    }
    return RestaurantTable(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      name: (j['name'] ?? '').toString(),
      code: (j['code'] ?? '').toString(),
      area: (j['area'] ?? '').toString(),
      isBar: j['isBar'] == true ||
          (j['area']?.toString().toUpperCase().contains('BAR') ?? false),
      zoneKey: (j['zoneKey'] ?? '').toString(),
      seats: toInt(j['seats']),
      guestsCurrent: toInt(j['guestsCurrent'] ?? j['guests']),
      status: (j['status'] ?? 'Available').toString(),
      runningBill: toDouble(j['runningBill']),
      billPrinted: j['billPrinted'] == true,
      billDraft: j['billDraft'] is Map
          ? Map<String, dynamic>.from(j['billDraft'])
          : null,
      reservedBillNo: j['reservedBillNo']?.toString(),
      mergedWith: merged,
      mergedTableNames: mergedNames,
      reservations: reservations,
      notes: (j['notes'] ?? '').toString(),
      startedAt: j['startedAt']?.toString(),
      hasSplitSession: j['splitBillSession'] is Map,
      splitSession: j['splitBillSession'] is Map
          ? Map<String, dynamic>.from(j['splitBillSession'] as Map)
          : null,
      discountDraft: j['discountDraft'] is Map ? Map<String, dynamic>.from(j['discountDraft'] as Map) : null,
    );
  }
}
