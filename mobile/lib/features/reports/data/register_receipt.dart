import 'package:intl/intl.dart';

import '../../../core/billing/restaurant_tax.dart';
import '../../../core/utils/format.dart';
import '../../kitchen/data/ops_models.dart';

/// Port of web `buildReceiptConfig(row, gstRegistered, vatRegistered, printConfig)`
/// (BillingRegister.jsx) — the receipt config a Billing Register row reprints with, in the same
/// shape `receiptToText` / the A4 PDF builder read. Everything comes from the register row
/// (`tx.raw` carries the full server row), nothing is recomputed from the live order.
Map<String, dynamic> registerReceiptConfig(PosTransaction tx, Map<String, dynamic> printConfig) {
  final r = tx.raw;
  String rs(String k) => (r[k] ?? '').toString().trim();
  Map<String, dynamic>? rm(String k) =>
      r[k] is Map ? Map<String, dynamic>.from(r[k] as Map) : null;

  final gstRegistered = printConfig['gstRegistered'] == true;
  final vatRegistered = printConfig['vatRegistered'] == true;

  // billDateOf(): the operating-day label wins over the raw timestamp.
  final bd = tx.businessDate;
  final when = bd.isNotEmpty
      ? DateTime.tryParse('${bd}T00:00:00')
      : DateTime.tryParse(rs('date'))?.toLocal();
  final clockSrc = rs('departureTime').isNotEmpty ? rs('departureTime') : rs('date');

  List<Map<String, dynamic>> items = [
    for (final it in tx.orderItems) Map<String, dynamic>.from(it)
  ];
  if (items.isEmpty) {
    final p = rs('particulars');
    if (p.isNotEmpty && p != '—') {
      items = [
        for (final n in p.split(','))
          {'name': n.trim(), 'quantity': 1, 'price': 0, 'lineTotal': 0}
      ];
    }
  }

  final itemsTotal = items.fold<double>(0, (s, i) => s + toDouble(i['lineTotal']));
  final storedSubtotal = tx.subtotal;
  final hasItemData = itemsTotal > 0;
  final displaySubtotal = hasItemData ? itemsTotal : storedSubtotal;
  final impliedDiscount =
      hasItemData ? (itemsTotal - storedSubtotal).clamp(0, double.infinity).toDouble() : 0.0;
  final displayDiscount =
      impliedDiscount > tx.discountAmount ? impliedDiscount : tx.discountAmount;
  final scPct = tx.serviceCharge > 0 && storedSubtotal > 0
      ? (tx.serviceCharge / storedSubtotal * 1000).round() / 10
      : 0.0;

  final grandTotalRounded = tx.total.roundToDouble();
  final roundOff = double.parse((grandTotalRounded - tx.total).toStringAsFixed(2));

  final company = tx.companyName.isNotEmpty && tx.companyName != '—'
      ? {
          'enabled': true,
          'companyName': tx.companyName,
          'gstin': tx.gstin,
          'billingAddress': tx.billingAddress,
          'billingState': tx.billingState,
          'billingStateCode': tx.billingStateCode,
          'billingPincode': tx.billingPincode,
        }
      : null;

  final isBarPrint = tx.orderType == 'bar' ||
      (tx.orderType == 'room-service' && rs('roomServiceBillMode') == 'bar');
  final primaryTable = tx.tableName.isNotEmpty ? tx.tableName : tx.tableCode;
  final table = tx.mergedTableNames.isEmpty
      ? (primaryTable.isEmpty ? '—' : primaryTable)
      : [primaryTable, ...tx.mergedTableNames].where((e) => e.isNotEmpty).join('+');
  final pending = (tx.settlementPending ?? 0) > 0;

  return {
    'tableName': table,
    'orderNoLabel': rs('orderNo') == '—' ? '' : rs('orderNo'),
    'receiptLabel': tx.billNo,
    'dateStr': DateFormat('dd/MM/yyyy').format(when ?? DateTime.now()),
    'timeStr': clockSrc.isEmpty ? '' : fmtClock(clockSrc).toLowerCase(),
    'items': items,
    'subtotal': displaySubtotal,
    'taxAmount': tx.taxAmount,
    // A saved bill can mix rates, so the new server's register prints the bare tax name (web).
    'taxLabel': serverTaxesFoodByStockGroup(printConfig)
        ? (isBarPrint ? 'VAT' : 'GST')
        : (isBarPrint ? 'VAT (10%)' : 'GST (5%)'),
    if (gstRegistered && !isBarPrint && tx.taxAmount > 0) 'cgstAmount': tx.taxAmount / 2,
    if (gstRegistered && !isBarPrint && tx.taxAmount > 0) 'sgstAmount': tx.taxAmount / 2,
    if (vatRegistered && !gstRegistered) 'vatAmount': tx.taxAmount,
    'gstRegistered': gstRegistered,
    'discountAmount': displayDiscount,
    // Web discountTitle: why the customer got it (Birthday / Anniversary Offer, Staff Discount).
    'discountLabel': discountTitle(occasion: rs('specialOfferOccasion'), discountType: rs('discountType')),
    'serviceChargeAmt': tx.serviceCharge,
    'scPct': scPct,
    'grandTotal': tx.total,
    'grandTotalRounded': grandTotalRounded,
    'roundOff': roundOff,
    if (tx.isWhiteBill) 'whiteBill': true,
    if (tx.isWhiteBill) 'whiteBillShowRate': true,
    'isPaid': tx.isWhiteBill ? false : !pending,
    'receiptType': tx.isWhiteBill ? 'bill' : (pending ? 'due' : 'paid'),
    'paymentMethod': tx.paymentMethod.isEmpty ? 'Cash' : tx.paymentMethod,
    'splitPayments': tx.splitPayments,
    'bankTransferDetails': rm('bankTransferDetails'),
    'upiDetails': rm('upiDetails'),
    'cardDetails': rm('cardDetails'),
    'customerName': tx.customerName,
    'customerPhone': tx.customerPhone,
    if (company != null) 'companyBillDetails': company,
    'mergedTableNames': tx.mergedTableNames,
    'waiterName': tx.waiterName,
    'pax': tx.pax,
    if (tx.hotelRoomNumber.isNotEmpty) 'roomNumber': tx.hotelRoomNumber,
    if (rs('billPart').isNotEmpty) 'billPart': rs('billPart'),
    if (tx.einvoiceStatus == 'generated')
      'einvoice': {
        'irn': tx.irn,
        'ackNo': tx.einvoiceAckNo,
        'ackDate': tx.einvoiceAckDate,
        'qrImage': rs('einvoiceQrImage'),
      },
    'hideHsnOnBillEnabled': printConfig['hideHsnOnBillEnabled'] == true,
    'kotShortNameEnabled': printConfig['kotShortNameEnabled'] == true,
    'reviewQrEnabled': printConfig['reviewQrEnabled'] == true,
    // Original/Duplicate mark (Tenant.billCopyMarkEnabled) — never on a White Bill reprint.
    if (printConfig['billCopyMarkEnabled'] == true && !tx.isWhiteBill)
      'billCopyLabel': r['billCopyPrinted'] == true ? 'DUPLICATE' : 'ORIGINAL',
  };
}

/// Web/server `discountTitle`: the name of the bill's discount line. A typed reason is an internal
/// note and is never printed.
String discountTitle({String occasion = '', String discountType = ''}) {
  if (occasion == 'birthday') return 'Birthday Offer';
  if (occasion == 'anniversary') return 'Anniversary Offer';
  return discountType == 'staff' ? 'Staff Discount' : 'Discount';
}

/// Web `heldByPos`: a provisional bill whose order is still open on the POS — it must be paid from
/// the table (Billing Register shows "Complete in POS" instead of Settle).
bool heldByPos(PosTransaction tx) => tx.raw['heldByPos'] == true;
