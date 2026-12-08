// Food and Liquor Billing Registers (Tenant.separateBarBillEnabled). Both are views of the Billing
// Register: a bill with only one kind appears whole in one of them; an older combined bill appears in
// both, each with its own part. The two parts of a bill always add back to the bill.
const { batchMenuData, buildTaxedItems } = require("./restaurantBillItems");
const { partReader } = require("./barBill");

const MONEY = ["amount", "cash", "card", "upi", "wallet", "check", "hoAdvance", "bankTransfer", "btc", "settlementPending"];
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const sum = (list, key) => list.reduce((total, row) => total + (Number(row[key]) || 0), 0);

const asLines = (row) =>
  (row.orderItems || []).map((item) => ({
    itemId: item.itemId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    isOpenItem: item.isOpenItem,
    category: item.category,
  }));

async function rowsOfKind(req, rows, kind) {
  const pseudo = rows.map((row) => ({ items: asLines(row), subtotal: row.subtotal, businessDate: row.businessDate || row.date }));
  const [partOf, menuData] = await Promise.all([partReader(pseudo), batchMenuData(pseudo)]);

  return rows.flatMap((row, index) => {
    const lines = pseudo[index].items;
    // A row with no items (a part receipt collected later) cannot be divided; it stays with food.
    if (!lines.length) return kind === "food" ? [{ ...row, billKind: kind, shared: false, gstTax: round2(row.taxAmount), vatTax: 0 }] : [];

    const parts = lines.map(partOf);
    if (!parts.includes(kind)) return [];
    const shared = parts.some((part) => part !== parts[0]);
    const taxed = buildTaxedItems(pseudo[index], menuData, {
      gstRegistered: req.tenant?.gstRegistered && !row.taxPaidByPlatform,
      vatRegistered: req.tenant?.vatRegistered && !row.taxPaidByPlatform,
    });
    const food = taxed.filter((_, i) => parts[i] === "food");
    const bar = taxed.filter((_, i) => parts[i] === "bar");
    const part = (value, share) => (kind === "food" ? round2(value * share) : round2(value - round2(value * share)));

    const net = sum(taxed, "taxableValue");
    const netShare = net > 0 ? sum(food, "taxableValue") / net : food.length / taxed.length;
    const tax = sum(taxed, "taxAmount");
    const taxShare = tax > 0 ? sum(food, "taxAmount") / tax : netShare;
    const whole = row.subtotal + row.taxAmount + row.serviceCharge;
    const foodShare = whole > 0 ? ((row.subtotal + row.serviceCharge) * netShare + row.taxAmount * taxShare) / whole : netShare;

    const own = kind === "food" ? food : bar;
    const ownTax = sum(own, "taxAmount");
    const taxAmount = part(row.taxAmount, taxShare);
    const gstShare = ownTax > 0 ? own.filter((l) => l.taxType === "GST").reduce((s, l) => s + l.taxAmount, 0) / ownTax : kind === "food" ? 1 : 0;
    const orderItems = row.orderItems.filter((_, i) => parts[i] === kind);

    return [{
      ...row,
      ...Object.fromEntries(MONEY.map((key) => [key, part(row[key] || 0, foodShare)])),
      subtotal: part(row.subtotal, netShare),
      discountAmount: part(row.discountAmount, netShare),
      serviceCharge: part(row.serviceCharge, netShare),
      taxAmount,
      gstTax: round2(taxAmount * gstShare),
      vatTax: round2(taxAmount - round2(taxAmount * gstShare)),
      splitPayments: (row.splitPayments || []).map((leg) => ({ ...leg, amount: part(leg.amount, foodShare) })),
      orderItems,
      particulars: orderItems.map((item) => `${item.name} ×${item.quantity}`).join(", "),
      billKind: kind,
      shared,
      billAmount: row.amount,
    }];
  });
}

module.exports = { rowsOfKind };
