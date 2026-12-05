import 'dart:convert';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/receipt_pdf.dart';
import 'package:serveops_restaurant/core/print/receipt_pdf_a4.dart';
import 'package:serveops_restaurant/core/utils/format.dart';
import 'package:serveops_restaurant/core/utils/report_export.dart';
import 'package:serveops_restaurant/core/utils/xlsx_writer.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/reports/data/register_receipt.dart';

/// 2026-11-24 mobile parity pass: .xlsx writer, CSV round-trip, quantity formatting,
/// register reprint config and the A4 / thermal PDFs.
void main() {
  group('xlsx writer', () {
    test('produces a valid ZIP with every OOXML part and correct cell types', () {
      final bytes = buildXlsx(
        ['Bill No', 'Phone', 'Amount', 'Refund', 'Note & <b>'],
        [
          ['SO/26/001', '9090909090', '1250.50', '0.00', 'a & b'],
          ['SO/26/002', '', 300, '12', 'x'],
        ],
        totals: ['TOTAL', '', '1550.50', '12', ''],
        sheetName: 'Billing Register',
      );
      final zip = ZipDecoder().decodeBytes(bytes, verify: true); // verify = CRC32 check
      final names = zip.files.map((f) => f.name).toSet();
      expect(names, containsAll([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
      ]));
      final sheet = utf8.decode(zip.files.firstWhere((f) => f.name == 'xl/worksheets/sheet1.xml').content as List<int>);
      // phone + bill no stay TEXT (web: "9.09E+09" bug), money is a real number
      expect(sheet, contains('<c r="B2" t="inlineStr"><is><t xml:space="preserve">9090909090</t></is></c>'));
      expect(sheet, contains('<c r="C2"><v>1250.50</v></c>'));
      expect(sheet, contains('<c r="D2"><v>0.00</v></c>')); // "Refund" must not be mistaken for a "ref" text column
      expect(sheet, contains('a &amp; b'));
      expect(sheet, contains('Note &amp; &lt;b&gt;'));
      // header row is bold (style 1), totals row present
      expect(sheet, contains('<c r="A1" s="1" t="inlineStr">'));
      expect(sheet, contains('TOTAL'));
      final wb = utf8.decode(zip.files.firstWhere((f) => f.name == 'xl/workbook.xml').content as List<int>);
      expect(wb, contains('name="Billing Register"'));
    });

    test('column letters beyond Z are valid (AA, AB…)', () {
      final headers = [for (var i = 0; i < 30; i++) 'H$i'];
      final zip = ZipDecoder().decodeBytes(buildXlsx(headers, [List<Object?>.filled(30, 'x')]));
      final sheet = utf8.decode(zip.files.firstWhere((f) => f.name == 'xl/worksheets/sheet1.xml').content as List<int>);
      expect(sheet, contains('r="AA1"'));
      expect(sheet, contains('r="AD2"'));
    });
  });

  group('csv → rows', () {
    test('parseCsv round-trips buildCsv (quotes, commas, doubled quotes)', () {
      final rows = [
        ['Name', 'Note', 'Amt'],
        ['A, B', 'say "hi"', '10.00'],
        ['C', '', '0'],
      ];
      final csv = buildCsv(rows.first.cast<String>(), rows.skip(1).toList());
      expect(parseCsv(csv), rows);
    });
  });

  group('quantity formatting (web utils/quantity.js)', () {
    test('rolls ML/GM up to L/kg past 1000', () {
      expect(formatQty(750, 'ML'), '750 ml');
      expect(formatQty(2500, 'ML'), '2.5 L');
      expect(formatQty(500, 'GM'), '500 g');
      expect(formatQty(21001, 'GM'), '21 kg');
      expect(formatQty(3, 'PCS'), '3 pcs');
      expect(formatQty(1000, 'ML'), '1 L');
    });
    test('bulk litres only for ML', () {
      expect(formatBL(750, 'ML'), '0.750 BL');
      expect(formatBL(750, 'PCS'), '—');
    });
    test('fmtDateTime handles date-only, timestamps and junk', () {
      expect(fmtDateTime('2026-11-24'), '24 Nov 2026');
      expect(fmtDateTime(null), '');
      expect(fmtDateTime(''), '');
      expect(fmtDateTime('2026-11-24T10:30:00.000Z'), contains('24 Nov 2026'));
      expect(fmtClock('nonsense'), '');
    });
  });

  group('register reprint config (web buildReceiptConfig)', () {
    PosTransaction tx(Map<String, dynamic> extra) => PosTransaction.fromJson({
          'txId': 't1',
          'billNo': 'SO/26/009',
          'orderNo': '#ORD-T1/0004',
          'date': '2026-11-24T08:00:00.000Z',
          'businessDate': '2026-11-24',
          'tableName': 'T1',
          'amount': 1049.6,
          'subtotal': 1000,
          'taxAmount': 49.6,
          'discountAmount': 0,
          'serviceCharge': 0,
          'paymentMethod': 'cash',
          'settlementPending': 0,
          'waiterName': 'Ravi',
          'pax': 2,
          'orderItems': [
            {'name': 'Paneer', 'quantity': 2, 'price': 500, 'lineTotal': 1000, 'hsn': '9963'},
          ],
          ...extra,
        });

    test('paid bill: rounds total, splits CGST/SGST only when GST registered', () {
      final c = registerReceiptConfig(tx({}), {'gstRegistered': true});
      expect(c['receiptType'], 'paid');
      expect(c['isPaid'], true);
      expect(c['grandTotalRounded'], 1050);
      expect(c['roundOff'], 0.4);
      expect(c['cgstAmount'], closeTo(24.8, 1e-9));
      expect(c['sgstAmount'], closeTo(24.8, 1e-9));
      expect(c['receiptLabel'], 'SO/26/009');
      expect((c['items'] as List).length, 1);
    });

    test('non-GST tenant: no CGST/SGST keys at all (absent, not zeroed)', () {
      final c = registerReceiptConfig(tx({}), {'gstRegistered': false});
      expect(c.containsKey('cgstAmount'), false);
      expect(c.containsKey('sgstAmount'), false);
    });

    test('pending BTC bill reprints as a due bill; white bill keeps its layout', () {
      final due = registerReceiptConfig(tx({'paymentMethod': 'btc', 'settlementPending': 1050}), {});
      expect(due['receiptType'], 'due');
      expect(due['isPaid'], false);
      final white = registerReceiptConfig(tx({'isWhiteBill': true}), {});
      expect(white['whiteBill'], true);
      expect(white['isPaid'], false);
    });
  });

  group('PDF builders', () {
    final base = <String, dynamic>{
      'tableName': 'T1',
      'orderNoLabel': '#ORD-T1/0004',
      'receiptLabel': 'SO/26/009',
      'dateStr': '24/11/2026',
      'timeStr': '13:30',
      'items': [
        {'name': 'Paneer Tikka', 'quantity': 2, 'price': 250.0, 'lineTotal': 500.0, 'hsn': '9963'},
        {'name': 'Naan ₹ special', 'quantity': 1, 'price': 50.0, 'lineTotal': 50.0},
      ],
      'subtotal': 550.0,
      'taxAmount': 27.5,
      'gstRegistered': true,
      'cgstAmount': 13.75,
      'sgstAmount': 13.75,
      'discountAmount': 20.0,
      'grandTotal': 557.5,
      'grandTotalRounded': 558.0,
      'roundOff': 0.5,
      'isPaid': true,
      'receiptType': 'paid',
      'paymentMethod': 'split',
      'splitPayments': [
        {'method': 'cash', 'amount': 300},
        {'method': 'upi', 'amount': 258},
      ],
      'companyBillDetails': {
        'enabled': true,
        'companyName': 'ACME Pvt Ltd',
        'gstin': '22AAAAA0000A1Z5',
        'billingAddress': 'MG Road',
      },
    };
    const restaurant = {'name': 'Test Resto', 'address': '1 Main St', 'gstin': '22AAAAA0000A1Z5'};

    test('A4 invoice renders to a real multi-byte PDF (and 2 copies = 2 pages)', () async {
      final one = await buildA4ReceiptPdf(base, restaurant: restaurant);
      final two = await buildA4ReceiptPdf(base, restaurant: restaurant, copies: 2);
      expect(String.fromCharCodes(one.sublist(0, 5)), '%PDF-');
      expect(one.length, greaterThan(1500));
      // two copies = two pages = a clearly larger document
      expect(two.length, greaterThan(one.length));
    });

    test('A4 variants do not throw: KOT, estimate, white bill, due, no items, stay details', () async {
      for (final extra in <Map<String, dynamic>>[
        {'receiptType': 'kot', 'isPaid': false},
        {'receiptType': 'latest-kot', 'isPaid': false},
        {'receiptType': 'estimate', 'isPaid': false},
        {'whiteBill': true, 'whiteBillShowRate': true, 'isPaid': false, 'receiptType': 'bill'},
        {'whiteBill': true, 'isPaid': false, 'receiptType': 'bill'},
        {'receiptType': 'due', 'isPaid': false},
        {'items': <Map<String, dynamic>>[]},
        {'stayDetails': {'phone': '99', 'arrivalDate': '2026-11-20', 'departureDate': '2026-11-24', 'nights': 4}, 'roomNumber': '101'},
        {'vatAmount': 55.0, 'gstRegistered': false},
        {'einvoice': {'irn': 'abc', 'ackNo': '1', 'ackDate': '2026-11-24', 'qrImage': 'data:image/png;base64,AAAA'}},
      ]) {
        final b = await buildA4ReceiptPdf({...base, ...extra}, restaurant: restaurant);
        expect(String.fromCharCodes(b.sublist(0, 5)), '%PDF-', reason: 'variant $extra');
      }
    });

    test('thermal PDF still builds, and 2 copies adds a page', () async {
      final one = await buildReceiptPdf(base, restaurant: restaurant);
      final two = await buildReceiptPdf(base, restaurant: restaurant, copies: 2);
      expect(String.fromCharCodes(one.sublist(0, 5)), '%PDF-');
      expect(two.length, greaterThan(one.length));
    });
  });
}
