import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../shared/widgets/fields.dart';
import 'xlsx_writer.dart';
import '../../shared/widgets/app_sheet.dart';

/// Mobile equivalent of the web's Excel export (utils/reportExport.js).
///
/// The web downloads a formatted .xlsx; on mobile the production-ready
/// equivalent is a CSV file shared through the platform sheet (Files,
/// WhatsApp, Email, …). Same inputs everywhere: file name, column headers,
/// row maps and an optional totals row.
String _cell(Object? v) {
  final s = (v ?? '').toString().replaceAll('\n', ' ').trim();
  if (s.contains(',') || s.contains('"')) {
    return '"${s.replaceAll('"', '""')}"';
  }
  return s;
}

String buildCsv(List<String> headers, List<List<Object?>> rows,
    {List<Object?>? totals}) {
  final b = StringBuffer();
  b.writeln(headers.map(_cell).join(','));
  for (final r in rows) {
    b.writeln(r.map(_cell).join(','));
  }
  if (totals != null) b.writeln(totals.map(_cell).join(','));
  return b.toString();
}

/// Parses CSV produced by [buildCsv] (quotes, doubled quotes, embedded commas) back into rows.
List<List<String>> parseCsv(String csv) {
  final rows = <List<String>>[];
  var row = <String>[];
  final cur = StringBuffer();
  var inQuotes = false;
  for (var i = 0; i < csv.length; i++) {
    final ch = csv[i];
    if (inQuotes) {
      if (ch == '"') {
        if (i + 1 < csv.length && csv[i + 1] == '"') {
          cur.write('"');
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur.write(ch);
      }
    } else if (ch == '"') {
      inQuotes = true;
    } else if (ch == ',') {
      row.add(cur.toString());
      cur.clear();
    } else if (ch == '\n') {
      row.add(cur.toString());
      cur.clear();
      rows.add(row);
      row = <String>[];
    } else if (ch != '\r') {
      cur.write(ch);
    }
  }
  if (cur.isNotEmpty || row.isNotEmpty) {
    row.add(cur.toString());
    rows.add(row);
  }
  return rows;
}

/// Export entry point used by every report: asks **Excel (.xlsx)** or **CSV** (web exports a
/// formatted .xlsx; CSV stays available), then opens the platform share sheet with the file.
/// Callers pass the CSV they already build; an .xlsx is made from the same rows on the device.
Future<void> shareCsv(BuildContext context, String fileName, String csv) async {
  if (csv.trim().isEmpty) {
    showAppSnack(context, 'Nothing to export.', error: true);
    return;
  }
  final choice = await showAppSheet<String>(
    scrollable: true,
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
          child: Align(
              alignment: Alignment.centerLeft,
              child: Text('Export as', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800))),
        ),
        ListTile(
          leading: const Icon(Icons.table_chart_rounded),
          title: const Text('Excel (.xlsx)'),
          subtitle: const Text('Formatted sheet — opens in Excel / Sheets'),
          onTap: () => Navigator.of(ctx).pop('xlsx'),
        ),
        ListTile(
          leading: const Icon(Icons.description_outlined),
          title: const Text('CSV (.csv)'),
          subtitle: const Text('Plain text, any spreadsheet'),
          onTap: () => Navigator.of(ctx).pop('csv'),
        ),
        const SizedBox(height: 8),
      ]),
    ),
  );
  if (choice == null || !context.mounted) return;
  try {
    showAppSnack(context, 'Preparing file…');
    final dir = await getTemporaryDirectory();
    final base = fileName.replaceAll(RegExp(r'\.csv$', caseSensitive: false), '');
    final safeBase = base.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    if (choice == 'xlsx') {
      final table = parseCsv(csv);
      final headers = table.first;
      final rows = <List<Object?>>[for (final r in table.skip(1)) r];
      final bytes = buildXlsx(headers, rows, sheetName: safeBase.replaceAll('_', ' '));
      final file = File('${dir.path}/$safeBase.xlsx');
      await file.writeAsBytes(bytes);
      await Share.shareXFiles([
        XFile(file.path,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      ], text: '$safeBase.xlsx');
    } else {
      final file = File('${dir.path}/$safeBase.csv');
      await file.writeAsString(csv);
      await Share.shareXFiles([XFile(file.path, mimeType: 'text/csv')], text: '$safeBase.csv');
    }
  } catch (e) {
    if (context.mounted) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text('Export failed: $e')));
    }
  }
}
