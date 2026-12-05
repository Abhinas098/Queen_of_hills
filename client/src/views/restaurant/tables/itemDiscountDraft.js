// Item discounts of Make Bill are kept by line, not by row number, so they come back on the right
// item after the dialog is reopened or another KOT is added.

// A line is known by its KOT, item, size and price; identical lines are told apart by their order.
export function itemDiscountKeys(items = []) {
  const seen = new Map();
  return items.map((item) => {
    const line = JSON.stringify([
      item.sourceOrderNo || '',
      item.itemId || '',
      item.name || '',
      item.rateLabel || '',
      item.selectedUom || '',
      Number(item.price) || 0
    ]);
    const nth = seen.get(line) || 0;
    seen.set(line, nth + 1);
    return `${line}#${nth}`;
  });
}

// The screen's { key: { type, value } } as the list that is saved, and back.
export const savedItemDiscounts = (discounts) =>
  Object.entries(discounts)
    .filter(([, discount]) => Number(discount?.value) > 0)
    .map(([key, discount]) => ({ key, value: Number(discount.value) }));

export const restoredItemDiscounts = (list) =>
  Object.fromEntries((list || []).map(({ key, value }) => [key, { type: 'percent', value: Number(value) }]));

// The open lines of a table with the discount kept for this bill taken off: each line's amount after
// its item discount, and `net`, what is left after the whole-bill discount too (before tax).
export function discountedBill(table, orders) {
  const open = (orders || []).filter((order) => !['completed', 'cancelled'].includes(order.status));
  const ids = open.map((order) => String(order.id || order._id));
  const lines = open.flatMap((order) =>
    (order.items || [])
      .filter((item) => item.status !== 'cancelled')
      .map((item) => ({ ...item, sourceOrderNo: order.orderNo || '', price: Number(item.unitPrice ?? item.price) || 0 }))
  );
  const draft = table?.discountDraft;
  const kept = !!draft?.orderIds?.some((id) => ids.includes(String(id)));
  // A saved line key without its price, which the menu may show differently from the order.
  const withoutPrice = (key) => {
    const [line, nth] = [key.slice(0, key.lastIndexOf('#')), key.slice(key.lastIndexOf('#') + 1)];
    try {
      return `${JSON.stringify(JSON.parse(line).slice(0, 5))}#${nth}`;
    } catch {
      return key;
    }
  };
  const keys = itemDiscountKeys(lines).map(withoutPrice);
  const percents = new Map(((kept && draft.itemDiscounts) || []).map((entry) => [withoutPrice(entry.key), Number(entry.value) || 0]));
  const amounts = lines.map((line, index) => ({
    itemId: line.itemId,
    category: line.category,
    amount: line.price * (Number(line.quantity) || 0) * (1 - (percents.get(keys[index]) || 0) / 100)
  }));
  const total = amounts.length ? amounts.reduce((sum, line) => sum + line.amount, 0) : Number(table?.runningBill) || 0;
  let overall = 0;
  if (kept) {
    const value = Number(draft.value) || 0;
    overall = draft.type === 'percent' ? (total * Math.min(value, 100)) / 100 : value;
  } else if (table?.billPrinted) {
    // A printed bill from before drafts were kept.
    overall = Number(table.billDraft?.discountAmount) || 0;
  }
  return { lines: amounts, net: Math.max(0, total - Math.min(overall, total)) };
}
