import 'package:intl/intl.dart';

final _inr = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2);
final _inr0 = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);

String inr(num? v) => _inr.format(v ?? 0);
String inr0(num? v) => _inr0.format(v ?? 0);

String numQty(num? v) {
  final n = (v ?? 0).toDouble();
  if (n == n.round()) return n.round().toString();
  return n.toStringAsFixed(2);
}

/// Local YYYY-MM-DD for API date filters.
String dayStr(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

String todayStr() => dayStr(DateTime.now());

String timeAgo(dynamic raw) {
  if (raw == null) return '';
  DateTime? d;
  if (raw is DateTime) {
    d = raw;
  } else {
    d = DateTime.tryParse(raw.toString());
  }
  if (d == null) return '';
  final mins = DateTime.now().difference(d.toLocal()).inMinutes;
  if (mins < 1) return 'just now';
  if (mins < 60) return '${mins}m ago';
  final h = mins ~/ 60;
  if (h < 24) return '${h}h ago';
  return '${h ~/ 24}d ago';
}

String elapsedSince(dynamic raw) {
  if (raw == null) return '';
  final d = raw is DateTime ? raw : DateTime.tryParse(raw.toString());
  if (d == null) return '';
  // Never negative (web formatElapsed): rows stamped before the UTC fix sit in the future.
  var mins = DateTime.now().difference(d.toLocal()).inMinutes;
  if (mins < 0) mins = 0;
  if (mins < 60) return '${mins}m';
  return '${mins ~/ 60}h ${mins % 60}m';
}

double toDouble(dynamic v, [double fallback = 0]) {
  if (v == null) return fallback;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString()) ?? fallback;
}

int toInt(dynamic v, [int fallback = 0]) {
  if (v == null) return fallback;
  if (v is int) return v;
  if (v is num) return v.toInt();
  return int.tryParse(v.toString()) ?? fallback;
}

/// "24 Nov 2026, 03:45 PM" in device-local time; '' when missing/unparseable.
/// Date-only strings (YYYY-MM-DD) render without a time.
String fmtDateTime(dynamic raw) {
  if (raw == null) return '';
  final str = raw.toString().trim();
  if (str.isEmpty) return '';
  final d = raw is DateTime ? raw : DateTime.tryParse(str);
  if (d == null) return str;
  final dateOnly = str.length <= 10;
  final l = dateOnly ? d : d.toLocal();
  return dateOnly
      ? DateFormat('dd MMM yyyy').format(l)
      : DateFormat('dd MMM yyyy, hh:mm a').format(l);
}

/// "03:45 PM" device-local; '' when missing.
String fmtClock(dynamic raw) {
  if (raw == null) return '';
  final d = raw is DateTime ? raw : DateTime.tryParse(raw.toString().trim());
  if (d == null) return '';
  return DateFormat('hh:mm a').format(d.toLocal());
}

/// Port of web `utils/quantity.js formatQty` — base units (GM/ML) roll up to kg / L past 1000.
String formatQty(num? qty, String? unit) {
  final n = (qty ?? 0).toDouble();
  final u = (unit ?? '').trim().toUpperCase();
  String trim(double v) {
    final r = (v * 100).round() / 100;
    return r == r.roundToDouble() ? r.round().toString() : r.toString();
  }

  if (u == 'GM' || u == 'G') {
    return n.abs() >= 1000 ? '${trim(n / 1000)} kg' : '${trim(n)} g';
  }
  if (u == 'ML') {
    return n.abs() >= 1000 ? '${trim(n / 1000)} L' : '${trim(n)} ml';
  }
  if (u == 'KG') return '${trim(n)} kg';
  if (u == 'L') return '${trim(n)} L';
  if (u == 'PCS') return '${trim(n)} pcs';
  return '${trim(n)} ${unit ?? ''}'.trim();
}

/// Bulk litres for an ML-unit quantity ("0.750 BL"), '—' for any other unit (web `formatBL`).
String formatBL(num? qty, String? unit) {
  if ((unit ?? '').trim().toUpperCase() != 'ML') return '—';
  final bl = (((qty ?? 0).toDouble() / 1000) * 100).round() / 100;
  return '${bl.toStringAsFixed(3)} BL';
}
