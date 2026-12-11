// One saved bill (a Billing Register row) as a receipt print config. Also used for the customer's own
// copy of the bill on the QR ordering page, so keep this file free of page components.
import { withAbsoluteLogo, discountTitle } from '../tables/utils';

export function fmtTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

// Bill Date display (2026-08-13, agent.md) — the register's "Date" column, CSV export, and
// reprint must all show the editable businessDate (falls back to paidAt-derived row.date for
// bills predating the field), so a Bill Date correction is actually visible where staff look for
// it — not just stored invisibly. businessDate is a YYYY-MM-DD string (no time-of-day), so this
// is only ever used for the DATE portion; time-of-day fields (fmtTime) still read the real
// timestamp and are untouched by this.
export function billDateOf(row) {
  return row.businessDate ? `${row.businessDate}T00:00:00` : row.date;
}

export function tableDisplayName(row) {
  const primary = row.tableName || row.tableCode || '—';
  if (!row.mergedTableNames || !row.mergedTableNames.length) return primary;
  return [primary, ...row.mergedTableNames].filter(Boolean).join('+');
}

// Exported (2026-08-20) so the Consolidated Billing Report (Hotel MIS) can reuse the exact same
// receipt-shape mapping for restaurant rows instead of re-deriving it a second time.
// printConfig (2026-09-22 fix) — buildThermalReceiptHtml/buildA4PageHtml (tables/utils.js) read
// reviewQrEnabled/reviewQrImage/hideHsnOnBillEnabled/kotShortNameEnabled as TOP-LEVEL config keys,
// not nested under `restaurant` — every call site here used to only pass `restaurant:
// withAbsoluteLogo(printConfig)`, so these toggles silently never took effect on any reprint/
// settle/preview print from Billing Register (the live print path, BillReceiptDialog.jsx, already
// read them correctly — this was a reprint-only gap). Grepped every buildReceiptConfig call site
// (BillingRegister.jsx ×2, ConsolidatedBillingReport.jsx ×1) — all three now pass printConfig.
export function buildReceiptConfig(row, gstRegistered = false, vatRegistered = false, printConfig = null) {
  // The platform pays the GST on a Zomato / Swiggy sale: no tax rows at all on its receipt.
  if (row.taxPaidByPlatform) {
    gstRegistered = false;
    vatRegistered = false;
  }
  const now = new Date(billDateOf(row) || Date.now());
  const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = fmtTime(row.departureTime || row.date);

  const items = row.orderItems && row.orderItems.length > 0
    ? row.orderItems
    : (() => {
        const rawParticulars = row.particulars && row.particulars !== '—' ? row.particulars : '';
        return rawParticulars
          ? rawParticulars.split(',').map((name) => ({ name: name.trim(), quantity: 1, price: 0, lineTotal: 0 }))
          : [];
      })();

  // Sum of raw item lineTotals (unitPrice × qty, pre-any-discount)
  const itemsTotal = items.reduce((s, i) => s + (Number(i.lineTotal) || 0), 0);
  // storedSubtotal = postDiscSubtotal on new bills; equals raw on old bills
  const storedSubtotal = row.subtotal || 0;
  const hasItemData    = itemsTotal > 0;
  const displaySubtotal = hasItemData ? itemsTotal : storedSubtotal;
  // Implied discount from the gap between raw items and stored subtotal
  const impliedDiscount = hasItemData ? Math.max(0, +(itemsTotal - storedSubtotal).toFixed(2)) : 0;
  // Fall back to row.discountAmount for old bills where storedSubtotal was raw (gap = 0)
  const displayDiscount = Math.max(impliedDiscount, row.discountAmount || 0);

  const scPct = row.serviceCharge > 0 && storedSubtotal > 0
    ? Math.round(row.serviceCharge / storedSubtotal * 1000) / 10  // 1-decimal %
    : 0;

  const grandTotalRounded = Math.round(row.amount || 0);
  const roundOff = +(grandTotalRounded - (row.amount || 0)).toFixed(2);
  // billingState/billingStateCode/billingPincode (2026-09-01, agent.md) — row already carries
  // these (getBillingRegister in reportController.js), but this reprint path dropped them and
  // hardcoded billingAddress to '', so a reprinted bill lost company details a first print had.
  const companyBillDetails = row.companyName && row.companyName !== '—'
    ? {
        enabled: true,
        companyName: row.companyName,
        gstin: row.gstin || '',
        billingAddress: row.billingAddress || '',
        billingState: row.billingState || '',
        billingStateCode: row.billingStateCode || '',
        billingPincode: row.billingPincode || '',
      }
    : null;

  // Room-service Bar item (agent.md 2026-09-10) — orderType stays "room-service", never "bar"
  // (single-value enum); roomServiceBillMode carries the staff's actual Dine/Bar pick.
  const isBarPrint = row.orderType === 'bar' || (row.orderType === 'room-service' && row.roomServiceBillMode === 'bar');

  return {
    ...(row.billPart ? { billPart: row.billPart } : {}),
    tableName:         tableDisplayName(row),
    orderNoLabel:      row.orderNo || '',
    receiptLabel:      row.billNo || '',
    dateStr,
    timeStr,
    items,
    subtotal:          displaySubtotal,
    taxAmount:         row.taxAmount       || 0,
    taxLabel:          isBarPrint ? 'VAT' : 'GST',
    ...(gstRegistered && !isBarPrint && { cgstAmount: (row.taxAmount || 0) / 2, sgstAmount: (row.taxAmount || 0) / 2 }),
    ...(vatRegistered && !gstRegistered && { vatAmount: row.taxAmount || 0 }),
    gstRegistered,
    discountAmount:    displayDiscount,
    discountLabel:     discountTitle({ occasion: row.specialOfferOccasion, discountType: row.discountType }),
    serviceChargeAmt:  row.serviceCharge   || 0,
    scPct,
    grandTotal:        row.amount          || 0,
    grandTotalRounded,
    roundOff,
    // White Bill rows (2026-10-01) — reprint with the same White Bill layout the original print
    // used (WHITE BILL title/stamp, item rates against 0.00, no totals), not a "PAYMENT RECEIPT /
    // PAID" bill. Only isWhiteBill rows; NC/normal rows keep the existing values.
    ...(row.isWhiteBill ? { whiteBill: true, whiteBillShowRate: true } : {}),
    isPaid:            row.isWhiteBill ? false : row.settlementPending === 0,
    receiptType:       row.isWhiteBill ? 'bill' : (row.settlementPending > 0 ? 'due' : 'paid'),
    paymentMethod:     row.paymentMethod   || 'Cash',
    splitPayments:     row.splitPayments   || [],
    bankTransferDetails: row.bankTransferDetails || null,
    upiDetails:        row.upiDetails      || null,
    cardDetails:        row.cardDetails     || null,
    customerName:      row.custName        || '',
    customerPhone:     row.customerPhone   || '',
    companyBillDetails,
    mergedTableNames:  row.mergedTableNames || [],
    waiterName:        row.waiterName || '',
    pax:               row.pax || 0,
    // GST E-Invoice (2026-08-23) — only rendered on the A4 print template (buildA4PageHtml);
    // null/absent for a bill with no e-invoice or a cancelled one, per agent.md §8.
    einvoice: row.einvoiceStatus === 'generated'
      ? { irn: row.irn, ackNo: row.einvoiceAckNo, ackDate: row.einvoiceAckDate, qrImage: row.einvoiceQrImage }
      : null,
    hideHsnOnBillEnabled: !!(printConfig?.hideHsnOnBillEnabled),
    kotShortNameEnabled: !!(printConfig?.kotShortNameEnabled),
    reviewQrEnabled: !!(printConfig?.reviewQrEnabled),
    reviewQrImage: withAbsoluteLogo(printConfig)?.reviewQrImage || '',
    // Original/Duplicate Bill Watermark (2026-11-29, Tenant.billCopyMarkEnabled) — never on a White
    // Bill reprint (row.isWhiteBill has no PosTransaction/billCopyPrinted at all, agent.md §8).
    ...(printConfig?.billCopyMarkEnabled && !row.isWhiteBill
      ? { billCopyLabel: row.billCopyPrinted ? 'DUPLICATE' : 'ORIGINAL' }
      : {}),
  };
}
