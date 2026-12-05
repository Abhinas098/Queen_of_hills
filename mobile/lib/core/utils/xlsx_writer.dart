import 'dart:convert';
import 'dart:typed_data';

/// Minimal dependency-free `.xlsx` writer (one sheet, bold header, optional bold totals row).
///
/// An .xlsx is a ZIP of XML parts; the parts are written uncompressed ("stored"), which every
/// spreadsheet app reads. Text goes in as inline strings, so phone numbers / GSTINs / bill numbers
/// stay exactly as typed (web `exportReportToExcel` does the same — a raw CSV made Excel show
/// "9.09E+09"). Money / counts are written as real numbers so Excel can sum them.
Uint8List buildXlsx(
  List<String> headers,
  List<List<Object?>> rows, {
  List<Object?>? totals,
  String sheetName = 'Report',
}) {
  final textHeader = RegExp(r'phone|mobile|contact|gstin|pin|bill ?no|order ?no|kot ?no|invoice|receipt|reference|utr|room|table|date|time|\bid\b',
      caseSensitive: false);

  String colName(int i) {
    var n = i;
    var s = '';
    do {
      s = String.fromCharCode(65 + n % 26) + s;
      n = n ~/ 26 - 1;
    } while (n >= 0);
    return s;
  }

  String esc(String v) => v
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll(RegExp(r'[\x00-\x08\x0B\x0C\x0E-\x1F]'), '');

  String cell(int r, int c, Object? v, {bool bold = false, String? header}) {
    final ref = '${colName(c)}$r';
    final style = bold ? ' s="1"' : '';
    if (v == null || (v is String && v.isEmpty)) return '<c r="$ref"$style/>';
    final asText = v.toString();
    final looksNumeric = RegExp(r'^-?\d+(\.\d+)?$').hasMatch(asText.trim());
    final isNum = v is num ||
        (looksNumeric &&
            !bold &&
            !(header != null && textHeader.hasMatch(header)) &&
            // 9+ digit integers are identifiers (phone numbers), not quantities.
            !(RegExp(r'^\d{9,}$').hasMatch(asText.trim())) &&
            !(asText.trim().length > 1 && asText.trim().startsWith('0') && !asText.trim().startsWith('0.')));
    if (isNum) return '<c r="$ref"$style><v>${asText.trim()}</v></c>';
    return '<c r="$ref"$style t="inlineStr"><is><t xml:space="preserve">${esc(asText)}</t></is></c>';
  }

  final sheet = StringBuffer(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      '<cols>');
  for (var i = 0; i < headers.length; i++) {
    var w = headers[i].length + 4;
    for (final r in rows.take(200)) {
      if (i < r.length) {
        final l = (r[i] ?? '').toString().length + 2;
        if (l > w) w = l;
      }
    }
    sheet.write('<col min="${i + 1}" max="${i + 1}" width="${w.clamp(8, 48)}" customWidth="1"/>');
  }
  sheet.write('</cols><sheetData>');
  sheet.write('<row r="1">');
  for (var c = 0; c < headers.length; c++) {
    sheet.write(cell(1, c, headers[c], bold: true));
  }
  sheet.write('</row>');
  var rowNo = 2;
  for (final r in rows) {
    sheet.write('<row r="$rowNo">');
    for (var c = 0; c < headers.length; c++) {
      sheet.write(cell(rowNo, c, c < r.length ? r[c] : null, header: headers[c]));
    }
    sheet.write('</row>');
    rowNo++;
  }
  if (totals != null) {
    sheet.write('<row r="$rowNo">');
    for (var c = 0; c < headers.length; c++) {
      sheet.write(cell(rowNo, c, c < totals.length ? totals[c] : null, bold: true));
    }
    sheet.write('</row>');
  }
  sheet.write('</sheetData></worksheet>');

  final safeSheet = esc(sheetName.replaceAll(RegExp(r'[\\/?*\[\]:]'), ' ')).trim();
  final files = <String, String>{
    '[Content_Types].xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            '</Types>',
    '_rels/.rels':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>',
    'xl/workbook.xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="${safeSheet.isEmpty ? 'Report' : (safeSheet.length > 31 ? safeSheet.substring(0, 31) : safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            '</Relationships>',
    'xl/styles.xml':
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
            '</styleSheet>',
    'xl/worksheets/sheet1.xml': sheet.toString(),
  };
  return _zipStored({for (final e in files.entries) e.key: utf8.encode(e.value)});
}

// ── ZIP (stored, no compression) ─────────────────────────────────────────────────────────────

final List<int> _crcTable = () {
  final t = List<int>.filled(256, 0);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) {
      c = (c & 1) != 0 ? (0xEDB88320 ^ (c >> 1)) : (c >> 1);
    }
    t[n] = c;
  }
  return t;
}();

int _crc32(List<int> data) {
  var c = 0xFFFFFFFF;
  for (final b in data) {
    c = _crcTable[(c ^ b) & 0xFF] ^ (c >> 8);
  }
  return (c ^ 0xFFFFFFFF) & 0xFFFFFFFF;
}

Uint8List _zipStored(Map<String, List<int>> files) {
  final out = BytesBuilder();
  final central = BytesBuilder();
  var offset = 0;

  void u16(BytesBuilder b, int v) => b.add([v & 0xFF, (v >> 8) & 0xFF]);
  void u32(BytesBuilder b, int v) => b.add([v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >> 24) & 0xFF]);

  // Fixed DOS date/time (2026-01-01 00:00) — content, not timestamps, is what matters here.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (final e in files.entries) {
    final name = utf8.encode(e.key);
    final data = e.value;
    final crc = _crc32(data);

    u32(out, 0x04034b50);
    u16(out, 20); // version needed
    u16(out, 0x0800); // UTF-8 names
    u16(out, 0); // stored
    u16(out, dosTime);
    u16(out, dosDate);
    u32(out, crc);
    u32(out, data.length);
    u32(out, data.length);
    u16(out, name.length);
    u16(out, 0);
    out.add(name);
    out.add(data);

    u32(central, 0x02014b50);
    u16(central, 20);
    u16(central, 20);
    u16(central, 0x0800);
    u16(central, 0);
    u16(central, dosTime);
    u16(central, dosDate);
    u32(central, crc);
    u32(central, data.length);
    u32(central, data.length);
    u16(central, name.length);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u16(central, 0);
    u32(central, 0);
    u32(central, offset);
    central.add(name);

    offset += 30 + name.length + data.length;
  }

  final cd = central.toBytes();
  out.add(cd);
  u32(out, 0x06054b50);
  u16(out, 0);
  u16(out, 0);
  u16(out, files.length);
  u16(out, files.length);
  u32(out, cd.length);
  u32(out, offset);
  u16(out, 0);
  return out.toBytes();
}
