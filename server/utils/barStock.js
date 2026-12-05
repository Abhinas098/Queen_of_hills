// Bar Inventory calculations. Balances are worked out from the entries on each read, never stored.

// Manual stock entry types (BarStockEntries.type).
const BAR_ENTRY_TYPES = ["breakage", "wastage", "complimentary", "return"];

function round2(n) {
  const value = Number(n) || 0;
  return Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;
}

// Amounts of one receipt line, worked out on the server from bottles, rate, discount and tax %.
function computeReceiptLine(line) {
  const [bottles, rate, discount, taxRate] = [line.bottles, line.rate, line.discount, line.taxRate].map((n) => Number(n) || 0);
  const amount = round2(round2(bottles * rate) - discount);
  const taxAmount = round2((amount * taxRate) / 100);
  return { amount, taxAmount, totalAmount: round2(amount + taxAmount) };
}

function sumReceiptTotals(lines) {
  const sum = (key) => round2(lines.reduce((total, line) => total + line[key], 0));
  return { subTotal: sum("amount"), totalDiscount: sum("discount"), totalTax: sum("taxAmount"), grandTotal: sum("totalAmount") };
}

// Sealed bottles and loose ML of each item. `receipts` must hold active receipt notes only, and
// `sales` comes from utils/barSales.js. Pegs use the open ML first; a new bottle is opened when that
// is not enough. Sealed bottles go below zero when more was sold than was entered. `entries` must
// hold active manual entries only (breakage and the like). After a physical count, the balance starts
// at the counted figures and takes only the changes made since. `counts` must hold active counts.
function computeBarStock(items, receipts, sales = new Map(), entries = [], counts = []) {
  const lastCount = new Map();
  for (const count of counts) {
    const key = String(count.barItem);
    const last = lastCount.get(key);
    if (!last || new Date(count.createdAt) > new Date(last.createdAt)) lastCount.set(key, count);
  }

  const removed = new Map();
  for (const entry of entries) {
    const key = String(entry.barItem);
    const total = removed.get(key) || { bottles: 0, ml: 0 };
    total.bottles += Number(entry.bottles) || 0;
    total.ml += Number(entry.ml) || 0;
    removed.set(key, total);
  }

  const received = new Map();
  for (const note of receipts) {
    for (const line of note.items || []) {
      const key = String(line.barItem);
      received.set(key, (received.get(key) || 0) + (Number(line.bottles) || 0));
    }
  }

  return items.map((item) => {
    const receivedBottles = received.get(String(item._id)) || 0;
    const { pegMl = 0, bottlesSold = 0 } = sales.get(String(item._id)) || {};
    const lost = removed.get(String(item._id)) || { bottles: 0, ml: 0 };
    const startMl = round2(item.openingMl);
    const count = lastCount.get(String(item._id));
    const base = count?.baseline || {};
    const since = (total, key) => total - (Number(base[key]) || 0);
    const fromBottles = count ? Number(count.countedBottles) || 0 : Number(item.openingBottles) || 0;
    const fromMl = count ? Number(count.countedMl) || 0 : startMl;
    const usedMl = round2(since(pegMl, "pegMl") + since(lost.ml, "removedMl"));
    const shortMl = round2(usedMl - fromMl);
    const opened = shortMl > 0 ? Math.ceil(shortMl / item.bottleSizeMl) : 0;
    const looseSealed =
      fromBottles +
      since(receivedBottles, "receivedBottles") -
      since(bottlesSold, "bottlesSold") -
      since(lost.bottles, "removedBottles") -
      opened;
    const looseMl = round2(fromMl + opened * item.bottleSizeMl - usedMl);
    // More open ML than one bottle (an opening figure, or a sale cancelled after a count) is shown as
    // whole bottles plus the rest, the same as before a count.
    const extra = looseMl > item.bottleSizeMl ? Math.ceil(looseMl / item.bottleSizeMl) - 1 : 0;
    const sealedBottles = looseSealed + extra;
    const openMl = round2(looseMl - extra * item.bottleSizeMl);
    const reorder = Number(item.reorderBottles) || 0;
    return {
      _id: item._id,
      name: item.name,
      category: item.category || "",
      bottleSizeMl: item.bottleSizeMl,
      active: item.active !== false,
      openingBottles: Number(item.openingBottles) || 0,
      openingMl: startMl,
      receivedBottles,
      bottlesSold,
      pegMl: round2(pegMl),
      removedBottles: lost.bottles,
      removedMl: round2(lost.ml),
      sealedBottles,
      openMl,
      totalMl: round2(sealedBottles * item.bottleSizeMl + openMl),
      low: reorder > 0 && sealedBottles <= reorder,
    };
  });
}

module.exports = { BAR_ENTRY_TYPES, round2, computeReceiptLine, sumReceiptTotals, computeBarStock };
