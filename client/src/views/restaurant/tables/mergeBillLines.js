// A customer bill shows one line for the same sale ordered in several KOTs. Display only: saved
// bills, totals and kitchen tickets are not changed.
const round = (value) => Math.round(value * 1000) / 1000;

// Lines join only when everything the bill shows about them is the same, the price included.
const lineKey = (item) => {
  const quantity = Number(item.quantity) || 0;
  return JSON.stringify([
    item.itemId || '',
    item.name,
    item.shortName || '',
    item.rateLabel || '',
    item.selectedUom || '',
    item.hsn || '',
    item.status === 'cancelled',
    Number(item.price ?? item.unitPrice) || 0,
    quantity ? (Number(item.lineTotal) / quantity).toFixed(2) : '',
    item.happyHourOffers || null,
    item.regularPrice ?? null,
    item.happyHourBuyGet || null,
    item.happyHourBill || null,
    item.comboItems || null,
    item.itemDiscPct || 0
  ]);
};

export default function mergeBillLines(items = []) {
  const lines = new Map();
  items.forEach((item) => {
    const key = lineKey(item);
    const earlier = lines.get(key);
    if (!earlier) {
      lines.set(key, { ...item });
      return;
    }
    if (earlier.itemDiscAmt) earlier.itemDiscAmt = round(earlier.itemDiscAmt + (Number(item.itemDiscAmt) || 0));
    earlier.quantity = round((Number(earlier.quantity) || 0) + (Number(item.quantity) || 0));
    if (earlier.lineTotal !== undefined) earlier.lineTotal = round((Number(earlier.lineTotal) || 0) + (Number(item.lineTotal) || 0));
  });
  return [...lines.values()];
}
