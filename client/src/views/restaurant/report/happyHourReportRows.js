// One report row for each item of a bill and offer. A bill keeps the paid and free units of Buy X
// Get Y as separate lines, which on their own read as "no discount" and "all discount".
const money = (n) => Math.round(n * 100) / 100;
const count = (n) => Math.round(n * 1000) / 1000;

export default function groupBillRows(rows) {
  const groups = new Map();
  for (const row of rows) {
    // row.id starts with the bill's own id, so bills never mix.
    const bill = row.id.slice(0, row.id.lastIndexOf('-'));
    const key = [bill, row.item, row.offer, row.normalRate].join('|');
    const found = groups.get(key);
    const free = row.rate === 0 && row.normalRate > 0 ? row.quantity : 0;
    if (!found) {
      groups.set(key, { ...row, freeQuantity: free, rates: [row.rate] });
      continue;
    }
    found.quantity = count(found.quantity + row.quantity);
    found.freeQuantity = count(found.freeQuantity + free);
    found.normalAmount = money(found.normalAmount + row.normalAmount);
    found.amount = money(found.amount + row.amount);
    found.saved = money(found.saved + row.saved);
    if (!found.rates.includes(row.rate)) found.rates.push(row.rate);
  }
  return [...groups.values()];
}
