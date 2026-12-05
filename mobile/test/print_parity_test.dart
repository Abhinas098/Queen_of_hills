import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';

void main() {
  // The fixture's expected values were produced by running the WEB `applyNicGstPrintSplit`.
  test('printed CGST / SGST / Round Off match the web on 400 bills', () {
    final cases = jsonDecode(File('test/fixtures/nic_gst_split_web.json').readAsStringSync()) as List;
    for (final c in cases) {
      final input = Map<String, dynamic>.from(c['in'] as Map);
      final want = c['out'] as Map;
      final got = applyNicGstPrintSplit(input);
      expect(got['_nicGstSplit'] == true, want['applied'], reason: jsonEncode(input));
      expect(got['grandTotal'], want['grandTotal'], reason: jsonEncode(input));
      expect(got['roundOff'], want['roundOff'], reason: jsonEncode(input));
      expect(got['grandTotalRounded'], want['rounded'], reason: jsonEncode(input));
      expect(got['cgstAmount'], want['cgst'], reason: jsonEncode(input));
    }
  });

  test('a room-service ticket names the room', () {
    final kot = kotReceipt(
        tableName: 'Room 204',
        orderNo: 'K1',
        orderType: 'room-service',
        roomNumber: '204',
        items: const [ReceiptItem(name: 'Tea', quantity: 1)]);
    expect(receiptToText(kot), contains('Room No: 204'));
  });
}
