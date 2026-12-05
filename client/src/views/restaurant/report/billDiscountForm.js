// Discount editing for a Billing Register row. Mirrors server/utils/billDiscountEdit.js; the server
// decides the saved amounts.

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

// Why this row's discount cannot be changed, or ''. (Part payments are checked by the server only.)
export function discountLockReason(row) {
  if (!row) return '';
  if (row.isProvisional) return 'This bill is not paid yet. Change the discount on the payment screen.';
  if (row.postToRoom && row.settledViaHotel) return 'This bill has already been collected through the hotel.';
  if (row.paymentMethod === 'room' && !row.postToRoom) return 'This bill was settled with a room.';
  if ((row.splitPayments || []).some((leg) => leg.method === 'room')) return 'Part of this bill is posted to a room.';
  if (row.paymentMethod === 'onaccount') return 'This bill was paid from an On Account balance.';
  return '';
}

// The switch starts on for a bill that already has a discount. Turning it off removes the discount.
export const emptyDiscountForm = (row) => ({
  enabled: Number(row?.discountAmount) > 0,
  mode: 'flat',
  value: row?.discountAmount ? String(row.discountAmount) : '',
  discountType: row?.discountType || 'general',
  reason: ''
});

// What the form means for this row: the amounts, whether anything changed, and any input problem.
export function discountState(row, form) {
  const oldDiscount = Number(row?.discountAmount) || 0;
  const subtotal = Number(row?.subtotal) || 0;
  const gross = round2(subtotal + oldDiscount);
  const value = form.enabled ? Number(form.value) || 0 : 0;
  const amount = round2(form.mode === 'percent' ? (gross * value) / 100 : value);
  const changed = Boolean(row) && !discountLockReason(row) && Math.abs(amount - oldDiscount) > 0.005;
  const problem = value < 0 || amount > gross ? 'Discount cannot be more than the amount before discount' : '';

  // An estimate: tax in the same proportion as on the saved bill.
  const newSubtotal = Math.max(0, round2(gross - amount));
  const tax = subtotal > 0 ? ((Number(row?.taxAmount) || 0) * newSubtotal) / subtotal : null;
  const total = tax === null ? null : Math.round(newSubtotal + tax + (Number(row?.serviceCharge) || 0));

  return { gross, amount, changed, problem, newSubtotal, total };
}
