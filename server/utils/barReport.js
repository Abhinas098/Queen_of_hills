// Bar Inventory period report, in total ML. For each item:
// closing = opening + purchase - sale - wastage and other + count difference.
const { round2 } = require("./barStock");
const { computeBarSales } = require("./barSales");

// The IST calendar day of a moment, "YYYY-MM-DD". A date saved without a time keeps its own day.
const istDay = (value) => new Date(new Date(value).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

// `from` and `to` are "YYYY-MM-DD", both included. Pass only active receipts, entries and counts.
function computeBarReport({ items, receipts, orders, links, combos, entries, counts, from, to }) {
  const rows = new Map(
    items.map((item) => [
      String(item._id),
      {
        _id: item._id,
        name: item.name,
        bottleSizeMl: item.bottleSizeMl,
        opening: (Number(item.openingBottles) || 0) * item.bottleSizeMl + (Number(item.openingMl) || 0),
        purchase: 0,
        sale: 0,
        wastage: 0,
        countDiff: 0,
      },
    ])
  );

  // A change before the period moves the opening figure; one inside it fills its own column.
  const add = (barItem, day, column, ml, sign) => {
    const row = rows.get(String(barItem));
    if (!row || day > to) return;
    if (day < from) row.opening += sign * ml;
    else row[column] += ml;
  };

  for (const note of receipts) {
    const day = istDay(note.invoiceDate);
    for (const line of note.items || []) {
      const row = rows.get(String(line.barItem));
      if (row) add(line.barItem, day, "purchase", line.bottles * row.bottleSizeMl, 1);
    }
  }

  // Sales are read day by day, by the day the order was opened.
  const ordersByDay = new Map();
  for (const order of orders) {
    const day = istDay(order.createdAt);
    if (!ordersByDay.has(day)) ordersByDay.set(day, []);
    ordersByDay.get(day).push(order);
  }
  for (const [day, dayOrders] of ordersByDay) {
    for (const [barItem, sold] of computeBarSales(dayOrders, links, combos)) {
      const row = rows.get(barItem);
      if (row) add(barItem, day, "sale", sold.pegMl + sold.bottlesSold * row.bottleSizeMl, -1);
    }
  }

  for (const entry of entries) {
    const row = rows.get(String(entry.barItem));
    if (row) add(entry.barItem, istDay(entry.date), "wastage", entry.bottles * row.bottleSizeMl + entry.ml, -1);
  }
  for (const count of counts) add(count.barItem, istDay(count.createdAt), "countDiff", count.diffMl, 1);

  return [...rows.values()].map((row) => ({
    ...row,
    opening: round2(row.opening),
    purchase: round2(row.purchase),
    sale: round2(row.sale),
    wastage: round2(row.wastage),
    countDiff: round2(row.countDiff),
    closing: round2(row.opening + row.purchase - row.sale - row.wastage + row.countDiff),
  }));
}

module.exports = { istDay, computeBarReport };
