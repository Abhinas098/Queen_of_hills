import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/agent/agent_blocks.dart';
import 'package:serveops_restaurant/core/print/agent/print_plan.dart';
import 'package:serveops_restaurant/core/print/notice_slip.dart';

/// test/fixtures/print_agent_blocks.json was produced by the WEBSITE's own print code
/// (buildThermalReceiptHtml / buildSectionReceiptHtml → htmlToBlocks, printPlan.js), so these tests
/// fail when the phone's receipt or printer routing stops matching it.
void main() {
  final f = jsonDecode(File('test/fixtures/print_agent_blocks.json').readAsStringSync()) as Map<String, dynamic>;
  Map<String, dynamic> map(Object? v) => Map<String, dynamic>.from(v as Map);
  List<Map<String, dynamic>> list(String k) => [for (final e in f[k] as List) map(e)];
  // Compared line by line, so a failure names the line that differs.
  List<String> lines(List<Object?> blocks) => [
        for (final b in blocks)
          // The compact KOT carries the time it was printed.
          jsonEncode({for (final k in (map(b).keys.toList()..sort())) k: map(b)[k]})
              .replaceAll(RegExp(r'\d\d/\d\d/\d\d \d\d:\d\d'), '<now>')
      ];

  // The lock: the website's print code cannot change without the reference being made again.
  test('the reference was made from the website print code as it is now', () {
    String fingerprint(File file) {
      var hash = 0x811c9dc5;
      for (final byte in utf8.encode(file.readAsStringSync().replaceAll('\r\n', '\n'))) {
        hash = ((hash ^ byte) * 0x01000193) & 0xffffffff;
      }
      return hash.toRadixString(16).padLeft(8, '0');
    }

    final sources = map(f['webSources']);
    expect(sources, isNotEmpty);
    if (!Directory('../client/src').existsSync()) return; // a checkout without the website
    final changed = [
      for (final e in sources.entries)
        if (!File('../${e.key}').existsSync() || fingerprint(File('../${e.key}')) != e.value) e.key
    ];
    expect(changed, isEmpty,
        reason: 'The website print code changed. Run "node tool/print_agent_fixtures.js --write", then this test; '
            'make lib/core/print match what differs. See .claude/rules/print-agent.md.');
  });

  group('the phone prints the same receipt as the website', () {
    for (final c in list('receipts')) {
      test('${c['name']}', () {
        final blocks = receiptBlocks(map(c['config']), restaurant: map(c['restaurant']), serverUrl: '${f['server']}');
        expect(lines(blocks), lines(c['blocks'] as List));
      });
    }
  });

  group('cancel and transfer slips match the website', () {
    var n = 0;
    for (final s in list('slips')) {
      test('${s['kind']} slip ${++n}', () {
        final made = s['kind'] == 'cancel'
            ? cancelledItemSlip(
                itemName: '${s['itemName']}',
                quantity: s['quantity'] as num,
                tableName: '${s['tableName']}',
                orderNo: '${s['orderNoLabel']}',
                reason: '${s['reason']}',
                cancelledBy: '${s['cancelledBy']}')
            : transferredItemSlip(
                itemName: '${s['itemName']}',
                quantity: s['quantity'] as num,
                fromTable: '${s['fromTable']}',
                toTable: '${s['toTable']}',
                orderNo: '${s['orderNoLabel']}',
                transferredBy: '${s['transferredBy']}');
        final slip = NoticeSlip(
            stamp: made.stamp,
            itemName: made.itemName,
            quantity: made.quantity,
            footer: made.footer,
            rows: [for (final (label, value) in made.rows) (label, label == 'Time' ? '${s['time']}' : value)]);
        expect(lines(slipBlocks(slip, restaurantName: '${s['restaurantName']}')), lines(s['blocks'] as List));
      });
    }
  });

  group('the same printer gets the same part as on the website', () {
    for (final c in list('plans')) {
      test('${c['name']}', () {
        final counter = PrintCounter.fromJson({...map(c['counter']), 'printers': map(c['counter'])['printers']});
        final stations = {for (final s in c['stations'] as List) '${map(s)['id']}': '${map(s)['name']}'};
        final plan = planReceipt(map(c['config']), counter, stations);
        List<Object?> names(Map<String, dynamic> config) => [for (final i in config['items'] as List) map(i)['name']];
        expect([
          for (final j in plan.jobs)
            {
              'use': j.use,
              'printerId': j.printerId,
              'title': j.title,
              'stationName': '${j.config['stationName'] ?? ''}',
              'items': names(j.config),
            }
        ], c['jobs']);
        expect([for (final l in plan.leftover) names(l)], c['leftover']);
        expect(plan.skipped, c['skipped']);
      });
    }
  });
}
