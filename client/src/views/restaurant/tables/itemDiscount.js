// How a bill shows a discount given on one item: the item keeps its full amount with "Disc 10%" under
// it, and the money comes off in the totals. Display only: `lineTotal` stays the discounted amount.
const round2 = (value) => Math.round(value * 100) / 100;
const discountOf = (item) => Number(item?.itemDiscAmt) || 0;

export const grossAmount = (item) => round2((Number(item?.lineTotal) || 0) + discountOf(item));
export const shownNote = (item) => (discountOf(item) > 0 ? `Disc ${+Number(item.itemDiscPct || 0).toFixed(2)}%` : item?.note);
export const itemDiscountTotal = (items = []) => round2(items.reduce((sum, item) => sum + discountOf(item), 0));

// The Subtotal (before any discount) and the Total (after all of them) of a normal bill. Most callers
// pass `subtotal` already less the bill discount; a Billing Register reprint passes it before.
export function billTotals(items, subtotal, discountAmount) {
  const sum = round2((items || []).reduce((total, item) => total + (Number(item.lineTotal) || 0), 0));
  const amount = Number(subtotal) || 0;
  const discount = Number(discountAmount) || 0;
  const itemDiscount = itemDiscountTotal(items);
  const before = discount > 0 && Math.abs(sum - amount) < 0.05;
  return {
    gross: round2(amount + itemDiscount + (before ? 0 : discount)),
    total: round2(amount - (before ? discount : 0)),
    discounted: itemDiscount > 0 || discount > 0
  };
}
