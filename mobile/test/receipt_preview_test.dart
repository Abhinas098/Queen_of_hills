import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/print_ui.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/core/print/receipt_pdf.dart';

Map<String, dynamic> _bill() => billReceipt(
      tableName: 'IN 1',
      tableCode: 'IN1',
      orderNo: 'IN1/0001',
      orderType: 'dine-in',
      items: const [
        ReceiptItem(name: 'Paneer Butter Masala', quantity: 2, price: 250),
        ReceiptItem(name: 'Butter Naan ₹', quantity: 4, price: 40, note: 'extra butter'),
      ],
      subtotal: 660,
      grandTotal: 660,
      grandTotalRounded: 660,
      roundOff: 0,
      receiptType: 'estimate',
    );

void main() {
  test('receipt PDF is a real PDF and the file name is clean', () async {
    final bytes = await buildReceiptPdf(_bill(), restaurant: const {'name': 'Demo Cafe'});
    expect(String.fromCharCodes(bytes.take(4)), '%PDF');
    expect(receiptFileName(_bill()), matches(RegExp(r'^Estimate-Bill_IN-1_.*\.pdf$')));
  });

  test('paid split receipt prints the payment mode and every leg (web thermal template)', () {
    final c = billReceipt(
      tableName: 'Take Away',
      orderNo: 'ORD/0001',
      orderType: 'take-away',
      items: const [ReceiptItem(name: 'Chicken Biryani', quantity: 1, price: 320)],
      subtotal: 731.4,
      grandTotal: 767.97,
      grandTotalRounded: 768,
      roundOff: 0.03,
      receiptType: 'paid',
      isPaid: true,
      paymentMethod: 'split',
      splitPayments: const [
        {'method': 'cash', 'amount': 200.0},
        {'method': 'upi', 'amount': 568.0},
      ],
      gstRegistered: true,
      taxAmount: 36.57,
      cgstAmount: 18.29,
      sgstAmount: 18.28,
    );
    final t = receiptToText(c, restaurant: const {'name': 'Softynex', 'gstin': '19ABC', 'city': 'Siliguri'});
    final lines = t.split('\n');
    expect(lines.every((l) => l.length <= 42), isTrue, reason: '42 columns = one 80 mm roll');
    expect(t, contains('SOFTYNEX'));
    expect(t, contains('GSTIN: 19ABC'));
    expect(t, isNot(contains('PAYMENT RECEIPT')));
    expect(t, contains('PAYMENT: SPLIT'));
    expect(t, contains(RegExp(r'CASH\s+Rs\.200\.00')));
    expect(t, contains(RegExp(r'UPI\s+Rs\.568\.00')));
    expect(t, contains('[ PAID ]'));
    expect(t, contains(RegExp(r'Net Payable\s+Rs\.768')));
  });

  test('paid single-method receipt shows the mode and its reference', () {
    String text(String m, Map<String, dynamic> extra) => receiptToText(billReceipt(
          tableName: 'T1',
          orderNo: '1',
          orderType: 'dine-in',
          items: const [ReceiptItem(name: 'Tea', quantity: 1, price: 10)],
          subtotal: 10,
          grandTotal: 10,
          grandTotalRounded: 10,
          roundOff: 0,
          receiptType: 'paid',
          isPaid: true,
          paymentMethod: m,
          bankTransferDetails: extra['bank'] as Map<String, dynamic>?,
          upiDetails: extra['upi'] as Map<String, dynamic>?,
        ));
    expect(text('cash', {}), contains('PAYMENT: CASH'));
    expect(text('banktransfer', {'bank': {'bankName': 'SBI', 'utrId': 'U1'}}),
        allOf(contains('PAYMENT: BANK TRANSFER'), contains('Bank: SBI UTR: U1')));
    expect(text('upi', {'upi': {'app': 'GPay', 'transactionId': '99'}}), contains('GPay Txn: 99'));
  });


  test('KOT titles', () {
    final k = kotReceipt(
        tableName: 'IN 1',
        orderNo: '1',
        orderType: 'dine-in',
        items: const [ReceiptItem(name: 'Tea', quantity: 1)],
        reprint: true);
    expect(receiptTitle(k), 'KOT (Reprint)');
  });

  for (final width in [320.0, 390.0]) {
    testWidgets('fallback sheet shows banner + Print + Download at ${width.toInt()} px', (tester) async {
      // Height 1000: the flutter_test "Ahem" font is 1em wide per glyph, so the banner wraps far taller than on a
      // real device; this test guards NARROW-WIDTH overflow, not total height.
      tester.view.physicalSize = Size(width, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      var retried = 0;
      await tester.pumpWidget(MaterialApp(
        home: Builder(
          builder: (ctx) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () => showReceiptPreview(ctx, _bill(),
                    restaurant: const {'name': 'Demo Cafe'},
                    failureMessage: 'No Print Agent address set.',
                    sendToPrinter: () async {
                      retried++;
                      return null;
                    }),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();

      expect(find.text('Estimate Bill'), findsOneWidget);
      expect(find.textContaining('Printing did not finish'), findsOneWidget);
      expect(find.text('Print'), findsOneWidget);
      expect(find.text('Download'), findsOneWidget);
      expect(find.textContaining('PANEER'), findsNothing); // text keeps its own case
      expect(find.textContaining('Paneer Butter Masala'), findsOneWidget);

      await tester.tap(find.text('Retry printer'));
      await tester.pumpAndSettle();
      expect(retried, 1);
      expect(find.text('Sent to the printer.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
