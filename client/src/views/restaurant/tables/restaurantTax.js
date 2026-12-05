// Restaurant tax per item, same rules as server/utils/restaurantBillItems.js:
// the item's Stock Group rate when it has one; otherwise a bar item is VAT 10% and food has no GST.
const BAR_VAT_RATE = 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pct = (n) => +Number(n).toFixed(2);

function groupRate(stockGroup) {
  if (!stockGroup || stockGroup.active === false || !stockGroup.rateHistory?.length) return null;
  const now = Date.now();
  const applicable = stockGroup.rateHistory
    .filter((r) => new Date(r.effectiveFrom).getTime() <= now)
    .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))[0];
  return applicable ? { rate: Number(applicable.rate) || 0, type: stockGroup.taxType === 'VAT' ? 'VAT' : 'GST' } : null;
}

function itemTax(item, menuItem, gstRegistered, vatRegistered) {
  const group = groupRate(menuItem?.stockGroup);
  const isBar = String(item.category || menuItem?.category || '')
    .toLowerCase()
    .includes('bar');
  const { rate, type } = group || (isBar ? { rate: BAR_VAT_RATE, type: 'VAT' } : { rate: 0, type: 'GST' });
  return (type === 'VAT' ? vatRegistered : gstRegistered) ? { rate, type } : { rate: 0, type };
}

// lines: [{ itemId, category, amount }]. netAmount is what is taxed (after discount); it is shared
// between the lines by their amounts.
export function computeRestaurantTax(lines, netAmount, menuItems, gstRegistered, vatRegistered) {
  const menuById = new Map((menuItems || []).map((m) => [String(m.id || m._id), m]));
  const rawTotal = lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const net = netAmount ?? rawTotal;
  let cgst = 0;
  let vat = 0;
  const gstRates = new Set();
  const vatRates = new Set();
  lines.forEach((line) => {
    const { rate, type } = itemTax(line, menuById.get(String(line.itemId || '')), gstRegistered, vatRegistered);
    if (!(rate > 0) || !(rawTotal > 0)) return;
    const share = round2(((Number(line.amount) || 0) / rawTotal) * net);
    if (type === 'VAT') {
      vat += round2((share * rate) / 100);
      vatRates.add(rate);
    } else {
      cgst += round2((share * rate) / 200);
      gstRates.add(rate);
    }
  });
  cgst = round2(cgst);
  vat = round2(vat);
  const gst = round2(cgst * 2);
  const gstRate = gstRates.size === 1 ? [...gstRates][0] : null;
  const vatRate = vatRates.size === 1 ? [...vatRates][0] : null;
  const named = (name, rate) => (rate === null ? name : `${name} (${pct(rate)}%)`);
  let label = gstRegistered ? 'GST' : 'VAT';
  if (gst > 0 && vat > 0) label = 'Tax';
  else if (gst > 0) label = named('GST', gstRate);
  else if (vat > 0) label = named('VAT', vatRate);
  return {
    cgst,
    sgst: cgst,
    gst,
    vat,
    tax: round2(gst + vat),
    label,
    splitGst: gst > 0 && vat === 0,
    halfRateLabel: gstRate === null ? '' : ` (${pct(gstRate / 2)}%)`
  };
}

// For CGST / SGST rows: " (6%)" from "GST (12%)", nothing when the bill has no single GST rate.
export function halfRateSuffix(taxLabel) {
  const match = /^GST \(([\d.]+)%\)/.exec(taxLabel || '');
  return match ? ` (${pct(Number(match[1]) / 2)}%)` : '';
}

export function vatRowLabel(taxLabel) {
  return /^VAT/.test(taxLabel || '') ? taxLabel : 'VAT';
}
