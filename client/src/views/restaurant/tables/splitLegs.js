// Split Payment inside one Split Bill: the bill is paid with two or more methods.
export const SPLIT_LEG_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'upi', label: 'UPI' },
  { value: 'banktransfer', label: 'Bank Transfer' },
  { value: 'hoadvance', label: 'HO Advance' }
];

export const defaultSplitLegs = () => [
  { method: 'cash', amount: '' },
  { method: 'card', amount: '' }
];

// The rows that actually carry money; an untouched extra row is ignored.
export const usedSplitLegs = (legs = []) => legs.filter((leg) => Number(leg.amount) > 0);

export const splitLegsRemaining = (legs, total) =>
  Math.round((total - usedSplitLegs(legs).reduce((sum, leg) => sum + Number(leg.amount), 0)) * 100) / 100;

// Why this bill cannot be paid yet; '' when it can. The server checks the same things.
export function splitLegsError(legs, total, detailsMandatory) {
  if (usedSplitLegs(legs).length < 2) return 'Split Payment needs at least 2 amounts.';
  const remaining = splitLegsRemaining(legs, total);
  if (Math.abs(remaining) >= 0.01) {
    return remaining > 0 ? `Rs ${remaining.toFixed(2)} is still not paid.` : `The amounts are Rs ${Math.abs(remaining).toFixed(2)} more than the bill.`;
  }
  if (detailsMandatory) {
    if (usedSplitLegs(legs).some((leg) => leg.method === 'card' && !leg.cardNo?.trim())) return 'Enter the Card No.';
    if (usedSplitLegs(legs).some((leg) => leg.method === 'upi' && !leg.upiTransactionId?.trim())) return 'Enter the UPI Transaction ID.';
  }
  return '';
}
