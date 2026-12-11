/// Small pieces of the website's thermal bill, ported so the phone prints the same lines: client
/// .../tables/receiptHeader.js, itemDiscount.js, itemDiscountDraft.js and receiptLogo.js. A change
/// there must be made here too.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'dart:ui' as ui;

import 'package:flutter/services.dart';

double _n(Object? v) => v is num ? v.toDouble() : (double.tryParse('${v ?? ''}') ?? 0);
double _r2(double v) => (v * 100).round() / 100;
String _s(Map m, String k) => '${m[k] ?? ''}';
String _labelled(String label, String value) => value.isEmpty ? '' : '$label: $value';

/// Company header lines of the restaurant bill. With Tenant.compactBillHeaderEnabled: address, city,
/// PIN and state in one paragraph, phone with email, then GSTIN; FSSAI goes to the end of the bill.
List<String> headerLines(Map<String, dynamic> r) {
  final List<String> lines;
  if (r['compactBillHeaderEnabled'] == true) {
    String clean(String k) => _s(r, k).trim().replaceAll(RegExp(r',+$'), '');
    final parts = [
      clean('address'),
      clean('city'),
      clean('pin'),
      clean('stateName'),
    ].where((p) => p.isNotEmpty).toList();
    // A city or state already written in the address is not repeated.
    final address = [
      for (var i = 0; i < parts.length; i++)
        if (!parts.take(i).any((e) => e.toLowerCase().contains(parts[i].toLowerCase()))) parts[i],
    ].join(', ');
    lines = [
      address,
      [_labelled('Tel', clean('tel')), clean('email')].where((p) => p.isNotEmpty).join(' | '),
      _labelled('GSTIN', clean('gstin')),
    ];
  } else {
    lines = [
      _s(r, 'address'),
      _s(r, 'city'),
      _labelled('PIN', _s(r, 'pin')),
      _labelled('State', _s(r, 'stateName')),
      _labelled('Tel', _s(r, 'tel')),
      _labelled('Email', _s(r, 'email')),
      _labelled('GSTIN', _s(r, 'gstin')),
      _labelled('FSSAI', _s(r, 'fssai')),
    ];
  }
  return lines.where((l) => l.trim().isNotEmpty).toList();
}

/// The last line of a compact-header bill.
/// Web receiptHeader.js isPlainBarBill (Tenant.plainBarBillEnabled): a bar-only bill prints its Bill No
/// in place of the company heading, with no "Powered by" line.
bool isPlainBarBill(Map<String, dynamic> c, Map<String, dynamic> restaurant) =>
    restaurant['plainBarBillEnabled'] == true &&
    c['billPart'] == 'bar' &&
    !const {'kot', 'latest-kot', 'order-copy'}.contains(c['receiptType']);

/// The line a plain bar bill prints in the heading's place ('' = no number yet).
String plainBillTitle(Map<String, dynamic> c) {
  final no = '${c['receiptLabel'] ?? ''}';
  return no.isEmpty ? '' : 'Bill No: $no';
}

String endLine(Map<String, dynamic> r) => r['compactBillHeaderEnabled'] == true
    ? _labelled('FSSAI', _s(r, 'fssai').trim().replaceAll(RegExp(r',+$'), ''))
    : '';

// ── item discount: the item keeps its full amount with "Disc 10%", the money comes off in the totals ──

double _discountOf(Map i) => _n(i['itemDiscAmt']);
bool isDiscountLine(Map i) => _discountOf(i) > 0;
double grossAmount(Map i) => _r2(_n(i['lineTotal']) + _discountOf(i));
String shownNote(Map i) => isDiscountLine(i)
    ? 'Disc ${_n(i['itemDiscPct']).toStringAsFixed(2).replaceAll(RegExp(r'\.?0+$'), '')}%'
    : _s(i, 'note');
double itemDiscountTotal(Iterable<Map> items) => _r2(items.fold<double>(0, (s, i) => s + _discountOf(i)));

/// The Subtotal (before any discount) and the Total (after all of them) of a normal bill.
({double gross, double total, bool discounted}) billTotals(
  Iterable<Map> items,
  Object? subtotal,
  Object? discountAmount,
) {
  final sum = _r2(items.fold<double>(0, (s, i) => s + _n(i['lineTotal'])));
  final amount = _n(subtotal), discount = _n(discountAmount), itemDiscount = itemDiscountTotal(items);
  final before = discount > 0 && (sum - amount).abs() < 0.05;
  return (
    gross: _r2(amount + itemDiscount + (before ? 0 : discount)),
    total: _r2(amount - (before ? discount : 0)),
    discounted: itemDiscount > 0 || discount > 0,
  );
}

/// Saved item discounts are kept by line, as the website keeps them: KOT, item, name, size and price;
/// identical lines are told apart by their order.
List<String> itemDiscountKeys(
  Iterable<({String orderNo, String itemId, String name, String rateLabel, String uom, double price})> lines,
) {
  final seen = <String, int>{};
  return [
    for (final l in lines)
      () {
        final line = jsonEncode([
          l.orderNo,
          l.itemId,
          l.name,
          l.rateLabel,
          l.uom,
          l.price == l.price.roundToDouble() ? l.price.toInt() : l.price,
        ]);
        final nth = seen[line] ?? 0;
        seen[line] = nth + 1;
        return '$line#$nth';
      }(),
  ];
}

// ── logo size (printConfig.logoSize) ──

/// 'small' or 'large'; '' = the usual medium size.
String logoSizeMark(Map<String, dynamic> r) =>
    const {'small', 'large'}.contains(r['logoSize']) ? '${r['logoSize']}' : '';

const _paper = 576.0; // dots across 80 mm paper
const _boxes = {'small': (160.0, 80.0), 'large': (420.0, 220.0)};
const _maxUrl = 190000; // the server refuses a longer picture address

Future<String> _resized(String url, (double, double) box) async {
  final data = await NetworkAssetBundle(Uri.parse(url)).load(url).timeout(const Duration(seconds: 4));
  final codec = await ui.instantiateImageCodec(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes));
  final image = (await codec.getNextFrame()).image;
  final scale = min(box.$1 / image.width, box.$2 / image.height);
  final width = (image.width * scale).roundToDouble(), height = (image.height * scale).roundToDouble();
  final recorder = ui.PictureRecorder();
  final canvas = ui.Canvas(recorder);
  canvas.drawRect(ui.Rect.fromLTWH(0, 0, _paper, height), ui.Paint()..color = const ui.Color(0xFFFFFFFF));
  canvas.drawImageRect(
    image,
    ui.Rect.fromLTWH(0, 0, image.width.toDouble(), image.height.toDouble()),
    ui.Rect.fromLTWH((_paper - width) / 2, 0, width, height),
    ui.Paint()..filterQuality = ui.FilterQuality.high,
  );
  final drawn = await recorder.endRecording().toImage(_paper.toInt(), height.toInt());
  final png = await drawn.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  drawn.dispose();
  if (png == null) return url;
  final picture = 'data:image/png;base64,${base64Encode(png.buffer.asUint8List())}';
  return picture.length > _maxUrl ? url : picture;
}

/// Web printing/logoImage.js: the Print Agent has no logo size, so a Small or Large logo is redrawn on
/// a picture as wide as the paper. Whatever goes wrong, the logo is sent as it was.
Future<List<Map<String, dynamic>>> fitLogos(List<Map<String, dynamic>> blocks) async {
  final out = <Map<String, dynamic>>[];
  for (final block in blocks) {
    final box = _boxes[block['logoSize']];
    final plain = {...block}..remove('logoSize');
    if (box != null) {
      try {
        plain['url'] = await _resized('${plain['url']}', box);
      } catch (_) {}
    }
    out.add(plain);
  }
  return out;
}
