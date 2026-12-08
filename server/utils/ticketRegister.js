// Value of numbered KOT / BOT documents (Tenant.botEnabled), shared by the KOT Register, the BOT
// Register and the payment screen, so one drink or dish is priced the same way everywhere. An amount
// is the live quantity at the order's own price, before tax and bill discount.
const { billAmount } = require("./billAmount");
const Order = require("../models/Order");
const MenuItem = require("../models/MenuItem");
const PosTransaction = require("../models/PosTransaction");
require("../models/RateCategory");
const { lineKeyOf, presentTicket } = require("./ticketDocuments");
const { sanitizeEditLog } = require("./auditText");

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const idText = (value) => String(value?._id || value || "");
const isId = (value) => /^[0-9a-fA-F]{24}$/.test(value);
const menuIdOf = (line) => (line.isOpenItem ? "" : idText(line.menuItem) || String(line.itemId || ""));

// The same thing may sit on an order twice at different prices: its tickets take the average, so
// together they add up to the order.
function averagePrice(items) {
  const live = items.filter((item) => item.status !== "cancelled");
  const pool = live.length ? live : items;
  const quantity = pool.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  if (!(quantity > 0)) return Number(pool[0]?.unitPrice) || 0;
  return pool.reduce((sum, item) => sum + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0), 0) / quantity;
}

// A combo has one price but its parts can go to both KOT and BOT: it is shared among them by what
// the parts cost on the menu.
function comboPartPrice(combo, parts, suffix, menu) {
  const list = combo?.comboItems || [];
  const part = list.find((entry) => `${idText(entry.menuItem)}|${entry.rateLabel || ""}` === suffix);
  if (!part) return 0;
  const priceOf = (entry) => {
    const item = menu.get(idText(entry.menuItem));
    const rate = entry.rateLabel ? item?.rateOptions?.find((option) => option.category?.name === entry.rateLabel) : null;
    return Number(rate?.price ?? item?.price) || 0;
  };
  const weight = (entry) => priceOf(entry) * (Number(entry.quantity) || 1);
  const total = list.reduce((sum, entry) => sum + weight(entry), 0);
  const units = list.reduce((sum, entry) => sum + (Number(entry.quantity) || 1), 0);
  const quantity = Number(part.quantity) || 1;
  const share = total > 0 ? weight(part) / total : quantity / units;
  return (averagePrice(parts) * share) / quantity;
}

const parentsOf = (order, line) => (order?.items || []).filter((item) => line.lineKey.startsWith(`${lineKeyOf(item)}|`));

async function comboMenu(lines, orderById) {
  const ids = new Set();
  for (const line of lines) {
    const order = orderById.get(idText(line.order));
    if ((order?.items || []).some((item) => lineKeyOf(item) === line.lineKey)) continue;
    parentsOf(order, line).map(menuIdOf).filter(isId).forEach((id) => ids.add(id));
  }
  if (!ids.size) return new Map();
  const combos = await MenuItem.find({ _id: { $in: [...ids] } }).select("comboItems").lean();
  const partIds = combos.flatMap((combo) => (combo.comboItems || []).map((part) => idText(part.menuItem)));
  const parts = await MenuItem.find({ _id: { $in: partIds } }).select("price rateOptions").populate("rateOptions.category", "name").lean();
  return new Map([...parts, ...combos].map((item) => [String(item._id), { ...item }]));
}

// HO Advance is the bill's; each order on it takes the same share of its value.
async function advanceShares(orderIds) {
  const bills = await PosTransaction.find({ $or: [{ order: { $in: orderIds } }, { orders: { $in: orderIds } }], status: { $ne: "void" } })
    .select("order orders totalPaid roundOff paymentMethod splitPayments")
    .lean();
  const shares = new Map();
  for (const bill of bills) {
    const total = billAmount(bill);
    const method = String(bill.paymentMethod || "").toLowerCase();
    const advance = method === "hoadvance"
      ? total
      : method === "split"
        ? (bill.splitPayments || []).filter((p) => String(p.method || "").toLowerCase() === "hoadvance").reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : 0;
    if (!(advance > 0) || !(total > 0)) continue;
    (bill.orders?.length ? bill.orders : [bill.order]).filter(Boolean).forEach((id) => shares.set(String(id), Math.min(1, advance / total)));
  }
  return shares;
}

/**
 * One row per ticket, in the order given. With `onlyOrders`, a ticket counts just the lines of
 * those orders.
 */
async function ticketRows(tickets, { onlyOrders = null } = {}) {
  const wanted = onlyOrders ? new Set(onlyOrders.map(String)) : null;
  const views = tickets.map((ticket) => {
    const view = presentTicket(ticket);
    return wanted ? { ...view, items: view.items.filter((line) => wanted.has(idText(line.order))) } : view;
  });
  const orderIds = [...new Set(views.flatMap((t) => [t.order, ...t.items.map((l) => l.order)]).filter(Boolean).map(String))];
  const [orders, shares] = await Promise.all([
    Order.find({ _id: { $in: orderIds } }).populate("table", "code name area").lean(),
    advanceShares(orderIds),
  ]);
  const orderById = new Map(orders.map((o) => [String(o._id), o]));
  const menu = await comboMenu(views.flatMap((view) => view.items), orderById);

  return views.map((view, index) => {
    const live = view.items.filter((line) => line.liveQuantity > 0);
    let amount = 0;
    let advance = 0;
    const lines = live.map((line) => {
      const order = orderById.get(idText(line.order));
      const matches = (order?.items || []).filter((item) => lineKeyOf(item) === line.lineKey);
      let price = 0;
      if (matches.length) price = averagePrice(matches);
      else {
        const parents = parentsOf(order, line);
        if (parents.length) {
          const suffix = line.lineKey.slice(lineKeyOf(parents[0]).length + 1);
          price = comboPartPrice(menu.get(menuIdOf(parents[0])), parents, suffix, menu);
        }
      }
      const value = price * line.liveQuantity;
      amount += value;
      advance += value * (shares.get(idText(line.order)) || 0);
      return { order: idText(line.order), lineKey: line.lineKey, itemId: line.itemId || "", name: line.name, rateLabel: line.rateLabel || "", quantity: line.liveQuantity, amount: round2(value) };
    });
    const order = orderById.get(idText(view.order)) || orderById.get(idText(live[0]?.order));
    return {
      sl: index + 1,
      date: view.sentAt,
      number: view.ticketNo,
      kind: view.kind,
      tableName: view.roomNumber ? `Room ${view.roomNumber}` : view.tableName || order?.tableName || "—",
      tableCode: order?.tableCode || order?.table?.code || "—",
      area: order?.table?.area || "",
      arrivalTime: view.sentAt,
      departureTime: order?.closedAt || null,
      particulars: live.map((line) => `${line.name}${line.rateLabel ? ` (${line.rateLabel})` : ""} ×${line.liveQuantity}`).join(", "),
      pax: Number(order?.guests) || 1,
      amount: round2(amount),
      hoAdvance: round2(advance),
      status: view.status,
      orderType: order?.orderType || view.orderType || "dine-in",
      orderId: order ? String(order._id) : "",
      orderNo: order?.orderNo || view.orderNo || "",
      editLog: sanitizeEditLog(order?.editLog || []),
      lines,
      ticket: view,
    };
  });
}

module.exports = { ticketRows };
