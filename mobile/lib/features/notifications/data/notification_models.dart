// In-app notification models — mirror server/controller/notificationController.js.

class AppNotification {
  final String id;
  final String type;
  final String title;
  final String body;
  final Map<String, dynamic> data;
  final DateTime createdAt;
  final bool read;

  const AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    this.data = const <String, dynamic>{},
    required this.createdAt,
    this.read = false,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) {
    final raw = json['createdAt'];
    return AppNotification(
      id: (json['id'] ?? json['_id'] ?? '').toString(),
      type: (json['type'] ?? '').toString(),
      title: (json['title'] ?? 'Notification').toString(),
      body: (json['body'] ?? '').toString(),
      data: json['data'] is Map
          ? Map<String, dynamic>.from(json['data'] as Map)
          : <String, dynamic>{},
      createdAt: raw == null
          ? DateTime.now()
          : (DateTime.tryParse(raw.toString()) ?? DateTime.now()),
      read: json['read'] == true,
    );
  }
}

/// Per-tenant notification preferences. `newOnlineOrderEnabled` is stored for later — no alert
/// is generated for online orders yet (the user asked for config only at this stage).
class NotificationPrefs {
  final bool itemReorderEnabled;
  final bool kdsEnabled;
  final bool tableReservationEnabled;
  final bool newOnlineOrderEnabled;
  final int reservationLeadMinutes;
  /// Days an alert stays in the list; 0 = only today's.
  final int retentionDays;

  const NotificationPrefs({
    this.itemReorderEnabled = false,
    this.kdsEnabled = false,
    this.tableReservationEnabled = false,
    this.newOnlineOrderEnabled = false,
    this.reservationLeadMinutes = 30,
    this.retentionDays = 1,
  });

  factory NotificationPrefs.fromJson(Map<String, dynamic> json) {
    final lead = int.tryParse((json['reservationLeadMinutes'] ?? 30).toString()) ?? 30;
    return NotificationPrefs(
      itemReorderEnabled: json['itemReorderEnabled'] == true,
      kdsEnabled: json['kdsEnabled'] == true,
      tableReservationEnabled: json['tableReservationEnabled'] == true,
      newOnlineOrderEnabled: json['newOnlineOrderEnabled'] == true,
      reservationLeadMinutes: lead.clamp(0, 1440),
      retentionDays: (int.tryParse('${json['retentionDays'] ?? 1}') ?? 1).clamp(0, 30),
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'itemReorderEnabled': itemReorderEnabled,
        'kdsEnabled': kdsEnabled,
        'tableReservationEnabled': tableReservationEnabled,
        'newOnlineOrderEnabled': newOnlineOrderEnabled,
        'reservationLeadMinutes': reservationLeadMinutes,
        'retentionDays': retentionDays,
      };

  NotificationPrefs copyWith({
    bool? itemReorderEnabled,
    bool? kdsEnabled,
    bool? tableReservationEnabled,
    bool? newOnlineOrderEnabled,
    int? reservationLeadMinutes,
    int? retentionDays,
  }) =>
      NotificationPrefs(
        itemReorderEnabled: itemReorderEnabled ?? this.itemReorderEnabled,
        kdsEnabled: kdsEnabled ?? this.kdsEnabled,
        tableReservationEnabled: tableReservationEnabled ?? this.tableReservationEnabled,
        newOnlineOrderEnabled: newOnlineOrderEnabled ?? this.newOnlineOrderEnabled,
        reservationLeadMinutes: reservationLeadMinutes ?? this.reservationLeadMinutes,
        retentionDays: retentionDays ?? this.retentionDays,
      );
}
