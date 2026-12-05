import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/reports/presentation/report_send_sheet.dart';

/// Contract with server/routes/whatsappRoutes.js `/send-report(-email)`:
/// `{title, subtitle, columns:[{key, header, align?}], rows:[{<key>: value}], totalsRow?, format}`
/// and server/utils/whatsappService.js, which renders `columns.map(c => row[c.key])`.
void main() {
  const table = ReportTable(
    title: 'Waiter Report',
    subtitle: '2026-11-01 to 2026-11-24',
    headers: ['Waiter', 'Bills', 'Net sale'],
    rows: [
      ['Ravi', '12', '4500.00'],
      ['Asha', '', '120.50'],
    ],
    totals: ['Total', '12', '4620.50'],
  );

  test('payload carries the report export columns, not a generic 3-column table', () {
    final p = table.toPayload('excel');
    expect(p['title'], 'Waiter Report');
    expect(p['subtitle'], '2026-11-01 to 2026-11-24');
    expect(p['format'], 'excel');
    final cols = (p['columns'] as List).cast<Map>();
    expect(cols.map((c) => c['header']), ['Waiter', 'Bills', 'Net sale']);
    expect(cols.map((c) => c['key']), ['c0', 'c1', 'c2']);
  });

  test('every row is keyed by column key so the server can render it', () {
    final p = table.toPayload('pdf');
    final cols = (p['columns'] as List).cast<Map>();
    final rows = (p['rows'] as List).cast<Map>();
    expect(rows.length, 2);
    expect(cols.map((c) => rows.first[c['key']]), ['Ravi', '12', '4500.00']);
    expect(rows[1]['c1'], '');
    expect((p['totalsRow'] as Map)['c2'], '4620.50');
  });

  test('numeric columns are right-aligned, text columns are not', () {
    final cols = (table.toPayload('pdf')['columns'] as List).cast<Map>();
    expect(cols[0].containsKey('align'), isFalse);
    expect(cols[1]['align'], 'right'); // blank cells ignored
    expect(cols[2]['align'], 'right');
  });

  test('no totalsRow key when the report has no totals', () {
    const t = ReportTable(title: 'T', subtitle: '', headers: ['A'], rows: [['x']]);
    expect(t.toPayload('pdf').containsKey('totalsRow'), isFalse);
  });

  test('report send is absent unless a tenant switch is on (agent.md §8)', () {
    expect(reportSendEnabled(const {}), isFalse);
    expect(reportSendEnabled(const {'whatsappReportEnabled': false}), isFalse);
    expect(reportSendEnabled(const {'whatsappReportEnabled': true}), isTrue);
    expect(reportSendEnabled(const {'emailReportEnabled': true}), isTrue);
  });
}
