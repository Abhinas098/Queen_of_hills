/// Builds the Cancel KOT report rows exactly like the web thunk `fetchCancelKotReportData`
/// (client/src/store/slices/restaurant.js): it needs TWO register calls —
///  * the default call, whose active orders carry partial item cancellations in `editLog`, and
///  * a `status: cancelled` call for whole-order cancellations (the default filter drops those).
/// A whole-order cancel becomes one "Full KOT" row; each "Item cancelled — Name ×Qty — Reason"
/// edit-log entry on a still-active order becomes an "Item Cancel" row. Newest first.
List<Map<String, dynamic>> cancelKotEntries(
    List<Map<String, dynamic>> activeKots, List<Map<String, dynamic>> cancelledKots) {
  final seen = <String>{};
  final all = <Map<String, dynamic>>[];
  for (final k in [...activeKots, ...cancelledKots]) {
    final key = (k['orderId'] ?? k['id'] ?? '').toString();
    if (key.isNotEmpty && !seen.add(key)) continue; // same order matched twice
    all.add(k);
  }

  final entries = <Map<String, dynamic>>[];
  final itemRe = RegExp(r'Item cancelled — (.*?) ×(\d+) — (.*)', caseSensitive: false);

  for (final kot in all) {
    final whole = (kot['status'] ?? '').toString() == 'cancelled';
    final log = kot['editLog'];
    final itemLogs = log is List
        ? log
            .whereType<Map>()
            .where((l) => (l['summary'] ?? '').toString().toLowerCase().contains('item cancelled'))
            .toList()
        : <Map>[];

    if (whole) {
      entries.add({
        ...kot,
        // kot.date is when the order STARTED; departureTime is the cancellation instant.
        'date': kot['departureTime'] ?? kot['date'],
        'cancelType': 'Full KOT',
        'status': 'Cancelled',
      });
    } else if (itemLogs.isNotEmpty) {
      for (var i = 0; i < itemLogs.length; i++) {
        final l = itemLogs[i];
        final summary = (l['summary'] ?? '').toString();
        final m = itemRe.firstMatch(summary);
        entries.add({
          ...kot,
          'id': '${kot['orderId'] ?? kot['kotNo'] ?? 'kot'}-item-$i',
          'date': l['at'] ?? kot['date'],
          'particulars': '${m?.group(1) ?? 'Cancelled Item'} ×${m?.group(2) ?? 1}',
          'status': 'Item Cancelled',
          'remark': m?.group(3) ?? (summary.isEmpty ? 'Item cancelled' : summary),
          'cancelType': 'Item Cancel',
          'editLog': [l],
        });
      }
    }
  }

  entries.sort((a, b) {
    final da = DateTime.tryParse((a['date'] ?? '').toString()) ?? DateTime.fromMillisecondsSinceEpoch(0);
    final db = DateTime.tryParse((b['date'] ?? '').toString()) ?? DateTime.fromMillisecondsSinceEpoch(0);
    return db.compareTo(da);
  });
  return entries;
}
