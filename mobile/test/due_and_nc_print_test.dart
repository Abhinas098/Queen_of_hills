import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/core/print/receipt_pdf.dart';

void main() {
  test('BTC due slip asks the guest to settle, like the web', () {
    final text = receiptToText({'receiptType': 'due', 'items': const []});
    final footer = text.substring(text.indexOf('[ DUE ]')).replaceAll(RegExp(r'\s+'), ' ');
    expect(footer, contains('Please settle the amount at earliest convenience.'));
    expect(text.split('\n').every((l) => l.length <= 42), isTrue);
  });

  test('NC print is titled Non-Chargeable Bill; a white bill keeps its own title', () {
    expect(receiptTitle({'whiteBill': true, 'ncBill': true}), 'Non-Chargeable Bill');
    expect(receiptTitle({'whiteBill': true}), 'White Bill');
  });
}
