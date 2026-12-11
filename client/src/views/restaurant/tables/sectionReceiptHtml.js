// Section-wise Bill — browser (80mm HTML) layout, the printed section bill (printReceiptsInBrowser in
// utils.js). Only reached for a config that carries `sectionBill` (see sectionBill.js). Header, meta
// rows and footer follow buildThermalReceiptHtml in utils.js so both formats look alike; the item
// and total part prints one block per Bill Section, then the Net Bill. utils.js's normal bill
// layout is not changed by this file. SectionBillPreview.jsx is the on-screen twin.
import { endLine, headerLines, withoutCompany } from './receiptHeader';
import { logoHtml } from './receiptLogo';
import { grossAmount, itemDiscountTotal, shownNote } from './itemDiscount';
import { formatINRPlainDecimal } from '../../../utils/currency';
import { THERMAL_CSS, paymentMethodPrintLabel, isHappyHourLine, happyHourNote } from './utils';

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const money = (n) => formatINRPlainDecimal(Number(n) || 0);
const pct = (n) => `${(Number(n) || 0).toFixed(2)}%`;

const R2 = (lbl, val) =>
  `<div class="sum-row"><span class="lbl">${lbl}</span><span class="sep">:</span><span class="val b">${val}</span></div>`;
const half = (lbl, val) => `<div class="h"><span class="lbl">${lbl}</span><span class="sep">:</span><span class="val">${val}</span></div>`;
// Wider label column than the normal bill: section rows carry longer labels ("Add @ 2.50% CGST").
const S = (lbl, val, cls = '') =>
  `<div class="sum-row ${cls}"><span class="lbl" style="flex:1;width:auto">${lbl}</span><span class="val" style="flex:0 0 auto">${val}</span></div>`;

function sectionHtml(section, hideHsn) {
  const hasHsn = !hideHsn && section.items.some((item) => item.hsn);
  const rows = section.items
    .map((item) => {
      const qty = item.selectedUom ? `${esc(item.quantity)}&nbsp;${esc(item.selectedUom)}` : esc(item.quantity);
      const name = hasHsn
        ? `<span class="name" style="display:flex;justify-content:space-between;align-items:flex-start"><span style="flex:1;word-break:break-word;padding-right:3px">${esc(item.name)}</span><span style="font-size:7pt;color:#888;white-space:nowrap">${esc(item.hsn || '—')}</span></span>`
        : `<span class="name">${esc(item.name)}</span>`;
      const notes =
        (item.rateLabel ? `<div class="note" style="color:#0891B2">${esc(item.rateLabel)}</div>` : '') +
        (isHappyHourLine(item) ? `<div class="note">${esc(happyHourNote(item))}</div>` : '') +
        (shownNote(item) ? `<div class="note${Number(item.itemDiscAmt) > 0 ? ' b disc-note' : ''}">${esc(shownNote(item))}</div>` : '');
      return `<div class="row"${Number(item.itemDiscAmt) > 0 ? ` data-disc="${esc(shownNote(item))}"` : ''}>${name}<span class="qty">${qty}</span><span class="rate">${money(item.price)}</span><span class="amt b">${money(grossAmount(item))}</span></div>${notes}`;
    })
    .join('');

  const itemDisc = itemDiscountTotal(section.items);

  return `
    <div class="c b lg" style="margin:10px 0 4px"># ${esc(section.name)} #</div>
    <div class="row b"><span class="name">ITEM</span><span class="qty">QTY</span><span class="rate">RATE</span><span class="amt">AMT</span></div>
    <div class="dash"></div>
    ${rows}
    <div class="dash"></div>
    ${S(`Quantity: ${esc(section.quantity)} &nbsp; Gross`, money(section.gross + itemDisc))}
    ${itemDisc > 0 ? S('<b>Item Discount</b>', `<b>${money(itemDisc)}</b>`, 'xl') : ''}
    ${section.discount > 0 ? S(`<b>Discount @ ${pct(section.discountPct)}</b>`, `<b>${money(section.discount)}</b>`, 'xl') : ''}
    ${S('<b>Total</b>', `<b>${money(section.taxable)}</b>`, 'lg')}
    ${(section.taxes || []).map((row) => S(`Add @ ${pct(row.rate)} ${esc(row.label)}`, money(row.amount))).join('')}
    ${Math.abs(section.roundOff || 0) >= 0.005 ? S('Round Off', `${section.roundOff > 0 ? '+' : ''}${money(section.roundOff)}`, 'sm') : ''}
    ${S(`<b>${esc(section.name)} Bill</b>`, `<b>${money(section.total)}</b>`)}
    <div class="dash"></div>`;
}

export function buildSectionReceiptHtml(rawConfig) {
  const config = withoutCompany(rawConfig, rawConfig.restaurant);
  const bill = config.sectionBill;
  const R = config.restaurant || {};
  const isPaid = config.isPaid === true;
  const isDue = config.receiptType === 'due';
  const isEstimate = config.receiptType === 'estimate';

  const header = `
    ${R.printLogoEnabled && R.logo ? logoHtml(R, esc(R.logo)) : ''}
    ${config.plainBill
      ? config.receiptLabel ? `<div class="c b lg mt4">Bill No: ${esc(config.receiptLabel)}</div>` : ''
      : `<div class="c b lg mt4">${esc(String(R.name || '').toUpperCase())}</div>`}
    ${headerLines(R).map((line) => `<div class="c sm">${esc(line)}</div>`).join('')}
    ${isDue ? '<div class="c sm mt4">SETTLEMENT DUE</div>' : ''}
    ${config.billCopyLabel ? `<div class="c b lg mt4" style="letter-spacing:2px;">*** ${esc(config.billCopyLabel)} ***</div>` : ''}`;

  const tableDisplay = (config.mergedTableNames || []).length
    ? `${config.tableName} + ${config.mergedTableNames.join(', ')}`
    : config.tableName;
  const cbd = config.companyBillDetails;
  const meta = [
    config.dateStr && config.timeStr
      ? `<div class="sum-pair">${half('Time', esc(config.timeStr))}${half('Date', esc(config.dateStr))}</div>`
      : config.timeStr
        ? R2('Time', esc(config.timeStr))
        : config.dateStr
          ? R2('Date', esc(config.dateStr))
          : null,
    tableDisplay && R2('Table', esc(tableDisplay)),
    config.roomNumber && R2('Room No', `<strong>${esc(config.roomNumber)}</strong>`),
    config.customerName && config.customerPhone
      ? `<div class="sum-pair">${half('Name', esc(config.customerName))}${half('Ph', esc(config.customerPhone))}</div>`
      : config.customerName
        ? R2('Name', esc(config.customerName))
        : config.customerPhone
          ? R2('Phone', esc(config.customerPhone))
          : null,
    cbd?.enabled && R2('Company', esc(cbd.companyName || '')),
    cbd?.gstin && R2('GSTIN', esc(cbd.gstin)),
    cbd?.billingAddress && R2('Address', esc(cbd.billingAddress)),
    cbd?.billingState && R2('State', esc(`${cbd.billingState}${cbd.billingStateCode ? ` (${cbd.billingStateCode})` : ''}`)),
    cbd?.billingPincode && R2('PIN', esc(cbd.billingPincode)),
    config.receiptLabel && !config.plainBill && R2('Bill No', `<strong style="letter-spacing:1px">${esc(config.receiptLabel)}</strong>`),
    // Order No row commented out (2026-12-08, client requirement): only the Bill No prints.
    // config.orderNoLabel && R2('Order No', esc(config.orderNoLabel)),
    config.waiterName && R2('Waiter', esc(config.waiterName)),
    Number(config.pax) > 0 && R2('Pax', esc(config.pax))
  ]
    .filter(Boolean)
    .join('');

  const sections = bill.sections.map((section) => sectionHtml(section, config.hideHsnOnBillEnabled === true)).join('');
  const totals = `
    ${bill.serviceCharge > 0 ? S(bill.scPct > 0 ? `Service Charge (${bill.scPct}%)` : 'Service Charge', money(bill.serviceCharge)) : ''}
    ${Math.abs(bill.roundOff || 0) >= 0.005 ? S('Round Off', `${bill.roundOff > 0 ? '+' : ''}${money(bill.roundOff)}`, 'sm') : ''}
    <div class="solid"></div>
    ${S('<b>NET BILL</b>', `<b>Rs.${money(bill.netBill)}</b>`, 'xl')}
    ${bill.amountInWords ? `<div class="sm mt4">Rupees ${esc(bill.amountInWords)} Only</div>` : ''}
    <div class="dash"></div>`;

  // The payment QR encodes the amount the caller worked out; show it only when that is the Net Bill.
  const qrMatches = Math.abs((Number(config.grandTotalRounded) || 0) - bill.netBill) < 0.01;
  const paymentQrHtml =
    config.paymentQrEnabled && config.paymentQrDataUri && qrMatches && !isPaid && !isEstimate
      ? `<div class="c mt4"><img src="${config.paymentQrDataUri}" data-qr="${esc(config.paymentQrData)}" style="width:120px;height:120px;" alt="Payment QR" /><div class="c sm mt4">Scan to Pay via UPI</div></div>`
      : '';
  const reviewQrHtml =
    config.reviewQrEnabled && config.reviewQrImage && isPaid
      ? `<div class="c mt4"><img src="${esc(config.reviewQrImage)}" style="width:100px;height:100px;" alt="Review QR" /><div class="c sm mt4">Scan to Leave a Review</div></div>`
      : '';
  const reviewQrLinkHtml =
    config.reviewQrLinkEnabled && config.reviewQrLinkDataUri && isPaid
      ? `<div class="c mt4"><img src="${config.reviewQrLinkDataUri}" data-qr="${esc(config.reviewQrLinkData)}" style="width:100px;height:100px;" alt="Review QR" /><div class="c sm mt4">Scan to Leave a Review</div></div>`
      : '';

  const footer = isDue
    ? `<div class="c b mt4">PAYMENT: BTC — SETTLEMENT PENDING</div>
       <div class="c mt4"><div class="paid-stamp" style="border-color:#F7931A;color:#F7931A;letter-spacing:5px">DUE</div></div>
       <div class="c sm mt8">Please settle the amount at earliest convenience.</div>
       ${paymentQrHtml}`
    : isPaid
      ? `<div class="c b mt4">PAYMENT: ${esc(paymentMethodPrintLabel(config.paymentMethod, 'CASH'))}</div>
         ${
           config.paymentMethod === 'split' && config.splitPayments?.length
             ? config.splitPayments.map((p) => S(esc(paymentMethodPrintLabel(p.method)), `Rs.${money(p.amount)}`, 'sm')).join('')
             : ''
         }
         <div class="c mt4"><div class="paid-stamp">PAID</div></div>
         <div class="c sm mt8">Thank you for visiting!</div>
         ${reviewQrHtml}${reviewQrLinkHtml}`
      : isEstimate
        ? '<div class="c mt4"><div class="stamp">ESTIMATE</div></div>'
        : `<div class="c mt4"><div class="stamp">BILL COPY</div></div>${paymentQrHtml}`;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <title>${isPaid ? 'Receipt' : isEstimate ? 'Estimate' : 'Bill'} — ${esc(config.tableName)}</title>
  <style>${THERMAL_CSS}</style>
</head>
<body>
  ${isEstimate ? '<div class="watermark">NOT FOR PAYMENT</div>' : ''}
  ${header}
  <div class="dash"></div>
  ${meta}
  <div class="dash"></div>
  ${sections}
  ${totals}
  ${footer}
  ${config.plainBill ? '' : '<div class="c sm mt4" style="opacity:0.45">POWERED BY SOFTYNEX</div>'}
  ${!isPaid && !isDue ? '<div class="c b mt4">Thank You, Visit Again</div>' : ''}
  ${endLine(R) ? `<div class="c b mt4" style="font-size:11pt">${esc(endLine(R))}</div>` : ''}
  <div class="c sm mt8" style="opacity:0.35">— end of receipt —</div>
  <script>
    window.onload = function () {
      window.focus();
      window.print();
      window.addEventListener('afterprint', function () { window.close(); });
    };
  <\/script>
</body>
</html>`;
}
