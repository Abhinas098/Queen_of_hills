// Section-wise Bill (Tenant.sectionBillEnabled, 2026-11-28).
//
// attachSectionBill(config) takes a normal bill print config and, when the switch is on, returns a
// copy with `sectionBill` added: the items grouped into Bill Sections with each section's gross,
// discount, tax and total (worked out on the server with the same per-item tax as checkout). The
// thermal, browser and screen renderers print the section layout only when `sectionBill` is there.
//
// Whenever anything does not fit, it returns the config unchanged and the normal bill prints:
// the switch is off, the bill is a KOT / White Bill / NC / room-service bill, an item has no menu
// id, the server cannot be reached, or a saved bill's sections do not add up to its own total (to
// within Rs.1, which the round-off line covers). The normal bill format itself is never changed.
import mergeBillLines from './mergeBillLines';
import { computeSectionBill } from '../../../api/billSections';
import { getPrintConfig } from '../../../utils/printConfigStore';

const SECTION_RECEIPT_TYPES = new Set(['bill', 'paid', 'due', 'posted', 'estimate']);
// Printed before checkout saves the bill.
const UNSAVED_RECEIPT_TYPES = new Set(['bill', 'estimate']);
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const TOTAL_TOLERANCE = 1;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen'
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigits(n) {
  if (n < 100) return twoDigits(n);
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`;
}

function wholeToWords(value) {
  let num = Math.floor(Math.abs(Number(value) || 0));
  if (num === 0) return 'Zero';
  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;
  return [
    crore && `${threeDigits(crore)} Crore`,
    lakh && `${threeDigits(lakh)} Lakh`,
    thousand && `${threeDigits(thousand)} Thousand`,
    num && threeDigits(num)
  ]
    .filter(Boolean)
    .join(' ');
}

// "One Thousand One Hundred Sixty" or "... and Fifty Paise" — printed as "Rupees <words> Only".
export function amountInWords(amount) {
  const value = round2(amount);
  const rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  return paise ? `${wholeToWords(rupees)} and ${twoDigits(paise)} Paise` : wholeToWords(rupees);
}

// Two or more sections: each is rounded to a whole rupee on its own (so is the service charge) and
// those are added. null for one section. Same rule as sectionPayable() on the server.
export function sectionRounding(sections, serviceCharge) {
  if (!sections || sections.length < 2) return null;
  const rounded = sections.map((section) => Math.round(section.total));
  const roundedCharge = Math.round(Number(serviceCharge) || 0);
  return { rounded, roundedCharge, payable: rounded.reduce((sum, value) => sum + value, 0) + roundedCharge };
}

export function sectionBillEnabled() {
  return getPrintConfig()?.sectionBillEnabled === true;
}

// Why this bill keeps the normal format, or '' when it can be sectioned. A KOT / White Bill /
// room-service bill is expected to stay normal, so it gives no reason (nothing is logged).
function skipReason(config) {
  if (!config || config.sectionBill || !(config.sectionData || (config.sectionData === undefined && sectionBillEnabled()))) return null;
  if (!SECTION_RECEIPT_TYPES.has(config.receiptType || 'bill')) return null;
  if (config.whiteBill === true || config.orderTypeLabel === 'ROOM SERVICE') return null;
  const items = config.items || [];
  if (!items.length) return 'the bill has no items';
  const bad = items.find(
    (item) => !(item.isOpenItem === true || OBJECT_ID.test(String(item.itemId || ''))) || !(Number(item.quantity) > 0)
  );
  if (bad) return `item "${bad.name}" has no menu id or quantity`;
  return '';
}

export async function attachSectionBill(config) {
  const reason = skipReason(config);
  if (reason === null) return config;
  if (reason) {
    console.warn(`[Print] Section-wise Bill skipped: ${reason}`);
    return config;
  }
  try {
    const items = config.items.filter((item) => item.status !== 'cancelled');
    const gross = round2(items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0));
    if (Math.abs(gross - (Number(config.subtotal) || 0)) > 0.05) {
      console.warn('[Print] Section-wise Bill skipped: item amounts do not add up to the subtotal', { gross, subtotal: config.subtotal });
      return config;
    }

    const data = config.sectionData || await computeSectionBill({
      items: items.map((item) => ({
        itemId: item.itemId,
        isOpenItem: item.isOpenItem === true,
        category: item.category || '',
        quantity: Number(item.quantity),
        // Unit price from the printed line, so each line's amount on the section bill is the
        // same as on the normal bill.
        unitPrice: (Number(item.lineTotal) || 0) / Number(item.quantity)
      })),
      discountAmount: Number(config.discountAmount) || 0,
      ...(config.businessDate ? { businessDate: config.businessDate } : {})
    });
    if (!data?.sections?.length) {
      console.warn('[Print] Section-wise Bill skipped: the server returned no sections');
      return config;
    }

    const serviceCharge = round2(config.serviceChargeAmt);
    const exactTotal = round2(data.total + serviceCharge);
    const rounding = sectionRounding(data.sections, serviceCharge);
    let netBill;
    if (UNSAVED_RECEIPT_TYPES.has(config.receiptType || 'bill')) {
      // Not saved yet: checkout works the tax out with the same per-item calculation the server
      // just used, so the section total is the amount that will be billed.
      netBill = config.sectionRoundOff && rounding ? rounding.payable : Math.round(exactTotal);
    } else {
      // A saved bill prints the amount that was billed. If the sections do not add up to it, the
      // normal bill prints instead.
      const billTotal = Number(config.grandTotal);
      // A bill saved with each section rounded can be more than Rs.1 from the unrounded total.
      const savedBySection = rounding && Math.round(billTotal) === rounding.payable;
      if (!Number.isFinite(billTotal) || (!savedBySection && Math.abs(exactTotal - billTotal) > TOTAL_TOLERANCE)) {
        console.warn('[Print] Section-wise Bill skipped: sections do not add up to the bill total', { exactTotal, billTotal });
        return config;
      }
      const rounded = Number(config.grandTotalRounded);
      netBill = Number.isFinite(rounded) && rounded > 0 ? rounded : Math.round(billTotal);
    }

    // Each section shows its own round off only when that is how the Net Bill was made.
    const bySection = Boolean(rounding) && Math.abs(netBill - rounding.payable) < 0.01;
    console.info(`[Print] Section-wise Bill: ${data.sections.map((s) => s.name).join(', ')}`);
    return {
      ...config,
      sectionBill: {
        sections: data.sections.map((section, i) => ({
          ...section,
          ...(bySection ? { roundOff: round2(rounding.rounded[i] - section.total), total: rounding.rounded[i] } : {}),
          items: mergeBillLines(section.itemIndexes.map((index) => items[index])),
          discountPct: section.gross > 0 ? round2((section.discount / section.gross) * 100) : 0
        })),
        serviceCharge,
        scPct: Number(config.scPct) || 0,
        // By section, only the service charge is left to round at the bottom.
        roundOff: round2(bySection ? rounding.roundedCharge - serviceCharge : netBill - exactTotal),
        netBill,
        amountInWords: amountInWords(netBill)
      }
    };
  } catch (err) {
    console.warn('[Print] Section-wise Bill skipped:', err?.message || err);
    return config;
  }
}
