// Bar Inventory history of one item: every change between two days, oldest first, with the balance in
// total ML after each. The opening figure comes from the period report, so the last balance equals the
// report's closing figure.
const { round2 } = require("./barStock");
const { computeBarSales, soldUnits } = require("./barSales");
const { computeBarReport, istDay } = require("./barReport");

// `time` is left empty when the entry was saved on another day than the one it is dated.
const moment = (date, savedAt) => {
  const day = istDay(date);
  return { day, time: savedAt && istDay(savedAt) === day ? new Date(savedAt) : null };
};

// Pass only active receipts, entries and counts. `from` and `to` are "YYYY-MM-DD", both included.
function computeBarHistory({ item, receipts, orders, links, combos, entries, counts, from, to }) {
  const id = String(item._id);
  const mine = (doc) => String(doc.barItem) === id;
  const [summary] = computeBarReport({ items: [item], receipts, orders, links, combos, entries, counts, from, to });
  const events = [];
  const add = (type, when, change, details) => {
    if (when.day >= from && when.day <= to && change.ml !== undefined) events.push({ type, ...when, ml: round2(change.ml), ...details });
  };

  for (const note of receipts) {
    for (const line of (note.items || []).filter(mine)) {
      add("purchase", moment(note.invoiceDate, note.createdAt), { ml: line.bottles * item.bottleSizeMl }, {
        reference: note.voucherNumber,
        detail: `${note.supplierName} — ${line.bottles} bottles`,
      });
    }
  }

  for (const order of orders) {
    for (const line of order.items || []) {
      // One line at a time, so each sale keeps its own row.
      const sold = computeBarSales([{ ...order, items: [line] }], links, combos).get(id);
      if (!sold) continue;
      add("sale", moment(order.createdAt, order.createdAt), { ml: -(sold.pegMl + sold.bottlesSold * item.bottleSizeMl) }, {
        orderId: String(order._id),
        reference: order.orderNo || "",
        detail: [order.tableName, `${line.name}${line.rateLabel ? ` ${line.rateLabel}` : ""} × ${soldUnits(order, line)}`]
          .filter(Boolean)
          .join(" — "),
      });
    }
  }

  for (const entry of entries.filter(mine)) {
    add(entry.type, moment(entry.date, entry.createdAt), { ml: -(entry.bottles * item.bottleSizeMl + entry.ml) }, {
      reference: "",
      detail: entry.reason,
    });
  }

  for (const count of counts.filter(mine)) {
    add("count", moment(count.createdAt, count.createdAt), { ml: count.diffMl }, { reference: "", detail: count.note || "" });
  }

  // By day; within a day the entries without a time come first.
  events.sort((a, b) => a.day.localeCompare(b.day) || (a.time?.getTime() || 0) - (b.time?.getTime() || 0));

  let balance = summary.opening;
  const rows = events.map((event) => {
    balance = round2(balance + event.ml);
    return { ...event, balance };
  });

  return { item: { _id: item._id, name: item.name, bottleSizeMl: item.bottleSizeMl }, summary, rows };
}

module.exports = { computeBarHistory };
