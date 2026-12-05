// One row per item (and category) from the report's bill lines, the biggest sale first.
export function summariseItemSales(rows) {
  const items = new Map();
  rows.forEach((row) => {
    const category = row.categoryLabel && row.categoryLabel !== 'all' ? row.categoryLabel : '';
    const key = JSON.stringify([String(row.particular || '').trim().toLowerCase(), category.toLowerCase()]);
    const item = items.get(key) || { key, particular: row.particular || '—', category: category || '—', quantity: 0, amount: 0, billIds: new Set() };
    item.quantity += Number(row.quantity) || 0;
    item.amount += Number(row.lineTotal) || 0;
    item.billIds.add(row.txId);
    items.set(key, item);
  });
  const total = [...items.values()].reduce((sum, item) => sum + item.amount, 0);
  return [...items.values()]
    .map(({ billIds, quantity, amount, ...item }) => ({
      ...item,
      // Weighed items add up with rounding noise.
      quantity: Math.round(quantity * 1000) / 1000,
      amount: Math.round(amount * 100) / 100,
      bills: billIds.size,
      avgRate: quantity > 0 ? Math.round((amount / quantity) * 100) / 100 : 0,
      share: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.amount - a.amount || a.particular.localeCompare(b.particular));
}
