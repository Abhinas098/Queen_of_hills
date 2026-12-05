/// The compact KOT ("Error Compact KOT Format", Tenant.compactKotEnabled): a port of the web
/// tables/utils.js `buildCompactKotHtml` and printing/compactKotImage.js. A change there must be made
/// here too. The counter printer and the phone's PDF both get the same picture; the on-screen preview
/// gets the text form.
library;

import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' as ui;

bool isCompactKot(Map<String, dynamic> c) =>
    c['compactKot'] == true && (c['receiptType'] == 'kot' || c['receiptType'] == 'latest-kot');

typedef CompactKotRow = ({String item, String note, String qty});

class CompactKot {
  final bool running;
  final bool reprint;
  final String stamp;
  final String kotNo;
  final String orderType;
  final String station;
  final String place; // "Table No: T1" or "Room No: 101"
  final String copyLabel;
  final String enteredBy;
  final List<CompactKotRow> rows;
  const CompactKot({
    required this.running,
    required this.reprint,
    required this.stamp,
    required this.kotNo,
    required this.orderType,
    required this.station,
    required this.place,
    required this.copyLabel,
    required this.enteredBy,
    required this.rows,
  });

  String get footer => reprint ? 'REPRINT' : 'KOT COPY';
}

/// "DINE-IN" → "Dine In".
String _titleType(String label) => label
    .toLowerCase()
    .replaceAllMapped(RegExp(r'(^|[\s-])[a-z]'), (m) => m[0]!.toUpperCase())
    .replaceAll('-', ' ');

String _qty(Object? v) {
  final n = v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
  if (n == 0) return '';
  return n == n.roundToDouble() ? '${n.round()}' : '$n';
}

CompactKot compactKot(Map<String, dynamic> c, {Map<String, dynamic> restaurant = const {}, DateTime? now}) {
  String str(String k) => '${c[k] ?? ''}';
  String two(int n) => n.toString().padLeft(2, '0');
  final t = now ?? DateTime.now();
  final shortNames = c['kotShortNameEnabled'] == true || restaurant['kotShortNameEnabled'] == true;
  final merged = [for (final m in (c['mergedTableNames'] as List? ?? const [])) '$m'];
  final tables = merged.isEmpty ? str('tableName') : '${str('tableName')} + ${merged.join(', ')}';
  return CompactKot(
    running: c['kotRunning'] == true,
    reprint: str('receiptType') == 'latest-kot',
    stamp: '${two(t.day)}/${two(t.month)}/${two(t.year % 100)} ${two(t.hour)}:${two(t.minute)}',
    kotNo: str('compactKotNo').isEmpty ? str('orderNoLabel') : str('compactKotNo'),
    orderType: _titleType(str('orderTypeLabel')),
    station: str('stationName'),
    place: str('roomNumber').isNotEmpty ? 'Room No: ${str('roomNumber')}' : 'Table No: $tables',
    copyLabel: str('billCopyLabel'),
    enteredBy: str('enteredByName'),
    rows: [
      for (final raw in (c['items'] as List? ?? const []))
        if (raw is Map)
          () {
            final short = '${raw['shortName'] ?? ''}';
            final name = shortNames && short.isNotEmpty ? short : '${raw['name'] ?? ''}';
            final size = '${raw['rateLabel'] ?? ''}';
            final uom = '${raw['selectedUom'] ?? ''}';
            final qty = _qty(raw['quantity']);
            return (
              item: '${name.toUpperCase()}${size.isEmpty ? '' : ' ($size)'}',
              note: '${raw['note'] ?? raw['notes'] ?? ''}'.trim(),
              qty: uom.isEmpty ? qty : '$qty $uom',
            );
          }(),
    ],
  );
}

List<String> _wrap(String text, int width) {
  final lines = <String>[];
  var line = '';
  for (var word in text.split(RegExp(r'\s+')).where((w) => w.isNotEmpty)) {
    final next = line.isEmpty ? word : '$line $word';
    if (next.length <= width) {
      line = next;
      continue;
    }
    if (line.isNotEmpty) lines.add(line);
    while (word.length > width) {
      lines.add(word.substring(0, width));
      word = word.substring(width);
    }
    line = word;
  }
  if (line.isNotEmpty) lines.add(line);
  return lines;
}

/// The ticket as plain text lines, [columns] wide (the on-screen preview).
String compactKotText(Map<String, dynamic> c, {Map<String, dynamic> restaurant = const {}, int columns = 42}) {
  final k = compactKot(c, restaurant: restaurant);
  final w = columns;
  final qtyW = w < 42 ? 4 : 5;
  final noteW = w < 42 ? 10 : 14;
  final itemW = w - qtyW - noteW - 2;
  final b = StringBuffer();
  void center(String s) {
    for (final l in _wrap(s, w)) {
      b.writeln(' ' * ((w - l.length) ~/ 2) + l);
    }
  }

  final line = '-' * w;
  if (k.running) center('Running Table');
  center(k.stamp);
  center('KOT - ${k.kotNo}');
  center(k.orderType);
  if (k.station.isNotEmpty) center(k.station);
  center(k.place);
  if (k.copyLabel.isNotEmpty) center('*** ${k.copyLabel} ***');
  b.writeln(line);
  for (final l in _wrap('Entry By: ${k.enteredBy}', w)) {
    b.writeln(l);
  }
  b.writeln(line);
  b.writeln('${'Item'.padRight(itemW)} ${'Special Note'.substring(0, min(12, noteW)).padRight(noteW)} ${'Qty.'.padLeft(qtyW)}');
  for (final r in k.rows) {
    final item = _wrap(r.item, itemW);
    final note = r.note.isEmpty ? const <String>[] : ['[Note]', ..._wrap(r.note, noteW)];
    final qty = _wrap(r.qty, qtyW);
    final height = [item.length, note.length, qty.length, 1].reduce(max);
    for (var i = 0; i < height; i++) {
      String at(List<String> l) => i < l.length ? l[i] : '';
      b.writeln('${at(item).padRight(itemW)} ${at(note).padRight(noteW)} ${at(qty).padLeft(qtyW)}'.trimRight());
    }
  }
  b.writeln(line);
  b.writeln();
  center('[ ${k.footer} ]');
  return b.toString();
}

const _width = 576.0; // dots across 80 mm paper
const _pad = 8.0;
const _size = 25.0;
const _line = 34.0;
/// The server refuses a longer picture address (utils/printAgent.js MAX_URL).
const _maxUrl = 190000;

ui.Paragraph _paragraph(String text, double width,
    {bool bold = false, bool italic = false, double size = _size, ui.TextAlign align = ui.TextAlign.left}) {
  final builder = ui.ParagraphBuilder(ui.ParagraphStyle(textAlign: align, height: _line / size))
    ..pushStyle(ui.TextStyle(
      color: const ui.Color(0xFF000000),
      fontFamily: 'monospace',
      fontSize: size,
      fontWeight: bold ? ui.FontWeight.w700 : ui.FontWeight.w400,
      fontStyle: italic ? ui.FontStyle.italic : ui.FontStyle.normal,
    ))
    ..addText(text);
  return builder.build()..layout(ui.ParagraphConstraints(width: width));
}

typedef _Step = ({double height, void Function(ui.Canvas canvas, double y) draw});

List<_Step> _layout(CompactKot k) {
  final steps = <_Step>[];
  const full = _width - 2 * _pad;
  void text(String value, {bool bold = false, bool center = false}) {
    final p = _paragraph(value, full, bold: bold, align: center ? ui.TextAlign.center : ui.TextAlign.left);
    steps.add((height: p.height, draw: (c, y) => c.drawParagraph(p, ui.Offset(_pad, y))));
  }

  void dashes(ui.Canvas c, double y, double from, double to, double width) {
    final paint = ui.Paint()
      ..color = const ui.Color(0xFF000000)
      ..strokeWidth = width;
    for (var x = from; x < to; x += 13) {
      c.drawLine(ui.Offset(x, y), ui.Offset(min(x + 8, to), y), paint);
    }
  }

  void rule() => steps.add((height: 20, draw: (c, y) => dashes(c, y + 10, _pad, _width - _pad, 2)));

  void row(String item, String note, String qty, {bool header = false}) {
    final cells = [
      _paragraph(item, 306),
      _paragraph(note, header ? 166 : 166, italic: !header, size: header ? _size : 21),
      _paragraph(qty, _width - _pad - 492, align: ui.TextAlign.right),
    ];
    steps.add((
      height: cells.map((p) => p.height).reduce(max) + 6,
      draw: (c, y) {
        c.drawParagraph(cells[0], ui.Offset(_pad, y));
        c.drawParagraph(cells[1], ui.Offset(322, y));
        c.drawParagraph(cells[2], ui.Offset(492, y));
      },
    ));
  }

  if (k.running) text('Running Table', center: true);
  text(k.stamp, center: true);
  text('KOT - ${k.kotNo}', center: true);
  text(k.orderType, bold: true, center: true);
  if (k.station.isNotEmpty) text(k.station, bold: true, center: true);
  text(k.place, bold: true, center: true);
  if (k.copyLabel.isNotEmpty) text('*** ${k.copyLabel} ***', bold: true, center: true);
  rule();
  text('Entry By: ${k.enteredBy}');
  rule();
  row('Item', 'Special Note', 'Qty.', header: true);
  for (final r in k.rows) {
    row(r.item, r.note.isEmpty ? '' : '[Note]\n${r.note}', r.qty);
  }
  rule();
  final label = _paragraph(k.footer.split('').join(' '), full, bold: true, size: 30, align: ui.TextAlign.center);
  steps.add((
    height: 76,
    draw: (c, y) {
      final w = min(label.longestLine + 40, full);
      final left = (_width - w) / 2;
      c.drawParagraph(label, ui.Offset(_pad, y + 36 - label.height / 2));
      for (final top in [y + 10, y + 62]) {
        dashes(c, top, left, left + w, 3);
      }
      final side = ui.Paint()
        ..color = const ui.Color(0xFF000000)
        ..strokeWidth = 3;
      for (final x in [left, left + w]) {
        c.drawLine(ui.Offset(x, y + 10), ui.Offset(x, y + 62), side);
      }
    },
  ));
  return steps;
}

/// The ticket drawn as a PNG, or null when this phone cannot draw it (the text form is used then).
Future<({Uint8List png, int width, int height})?> compactKotPng(Map<String, dynamic> c,
    {Map<String, dynamic> restaurant = const {}}) async {
  try {
    final steps = _layout(compactKot(c, restaurant: restaurant));
    final height = steps.fold<double>(2 * _pad, (s, step) => s + step.height).ceil();
    final recorder = ui.PictureRecorder();
    final canvas = ui.Canvas(recorder);
    canvas.drawRect(ui.Rect.fromLTWH(0, 0, _width, height.toDouble()), ui.Paint()..color = const ui.Color(0xFFFFFFFF));
    var y = _pad;
    for (final step in steps) {
      step.draw(canvas, y);
      y += step.height;
    }
    final image = await recorder.endRecording().toImage(_width.toInt(), height);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    if (data == null) return null;
    return (png: data.buffer.asUint8List(), width: _width.toInt(), height: height);
  } catch (_) {
    return null;
  }
}

/// The Print Agent block for a compact KOT, or null when it cannot be drawn or is too long to send.
Future<List<Map<String, dynamic>>?> compactKotPictureBlocks(Map<String, dynamic> c,
    {Map<String, dynamic> restaurant = const {}}) async {
  final picture = await compactKotPng(c, restaurant: restaurant);
  if (picture == null) return null;
  final url = 'data:image/png;base64,${base64Encode(picture.png)}';
  if (url.length > _maxUrl) return null;
  return [
    {'type': 'logo', 'url': url, 'fallback': 'KOT could not be drawn. Print it again.'}
  ];
}
