export const money = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const pickKey = (picks) => (picks || []).map((p) => `${p.group}:${p.option}`).sort().join('+');

export const cartLineKey = (line) => [line.itemId, line.rateLabel || '', [...(line.addOns || [])].sort().join('+'), pickKey(line.modifiers), line.notes || ''].join('|');

export const unitPriceOf = (item, rateLabel) => (rateLabel ? item.choices.find((c) => c.label === rateLabel)?.price || 0 : item.price);

/** A cart line priced from the menu on screen. Null when the menu no longer offers it. */
export function describeLine(line, itemsById) {
  const item = itemsById.get(line.itemId);
  if (!item || !item.available) return null;
  if (line.rateLabel ? !item.choices.some((c) => c.label === line.rateLabel) : item.price <= 0) return null;
  const addOnList = (line.addOns || []).map((id) => item.addOns.find((a) => a.id === id)).filter(Boolean);
  const each = unitPriceOf(item, line.rateLabel) + addOnList.reduce((sum, a) => sum + a.price, 0);
  // A choice the menu no longer offers is dropped.
  const modifiers = (line.modifiers || []).filter((p) => item.modifiers?.some((g) => g.name === p.group && g.options.includes(p.option)));
  return { ...line, modifiers, addOns: addOnList.map((a) => a.id), item, addOnList, total: each * line.quantity };
}

// How a guest says they will pay when asking for the bill.
export const PAY_LABEL = { cash: 'Cash', card: 'Card', upi: 'UPI' };

export const STAGES = {
  new: { label: 'Waiting for the restaurant', color: 'warning', step: 0 },
  preparing: { label: 'Being prepared', color: 'info', step: 1 },
  ready: { label: 'Ready', color: 'success', step: 2 },
  served: { label: 'Served', color: 'success', step: 3 },
  billed: { label: 'Billed', color: 'default' },
  closed: { label: 'Closed', color: 'default' },
  rejected: { label: 'Not accepted', color: 'error' },
  cancelled: { label: 'Cancelled', color: 'default' },
  expired: { label: 'Not answered in time', color: 'default' }
};
