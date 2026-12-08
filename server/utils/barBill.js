// Separate food and bar bills (Tenant.separateBarBillEnabled). A table is billed one part at a time:
// an order that holds both is first divided into two orders, so every bill covers whole orders and
// the rest of checkout (tax, snapshot, kitchen screen, table) works as it always has.
const mongoose = require("mongoose");
const Order = require("../models/Order");
const MenuItem = require("../models/MenuItem");
const OrderTicket = require("../models/OrderTicket");
const KitchenTicket = require("../models/KitchenTicket");
require("../models/StockGroup");
const { withTenantTransaction } = require("./tenantTransaction");

const PARTS = ["food", "bar"];
const isId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ""));
const menuIdOf = (line) => (line.isOpenItem ? "" : String(line.menuItem?._id || line.menuItem || line.itemId || ""));
const barCategory = (category) => String(category || "").toLowerCase().includes("bar");
const live = (line) => line.status !== "cancelled" && Number(line.quantity) > 0;
const openOrders = (tableId) => ({ table: tableId, status: { $nin: ["completed", "cancelled"] } });
// The same "same thing" key the KOT / BOT documents use (ticketDocuments.js).
const lineKeyOf = (line) => [line.itemId || line.name, line.rateLabel || "", line.selectedUom || ""].join("|");
const separates = (req) => req.tenant?.separateBarBillEnabled === true;

// Returns a function saying which bill a line belongs to: liquor (VAT) or a bar category is "bar".
async function partReader(orders, session = null) {
  const ids = [...new Set(orders.flatMap((o) => o.items || []).map(menuIdOf).filter(isId))];
  const found = ids.length
    ? await MenuItem.find({ _id: { $in: ids } }).select("category isLiquor stockGroup").populate({ path: "stockGroup", select: "taxType active" }).session(session).lean()
    : [];
  const menu = new Map(found.map((item) => [String(item._id), item]));
  return (line) => {
    const item = menu.get(menuIdOf(line));
    const vat = item?.stockGroup && item.stockGroup.active !== false && item.stockGroup.taxType === "VAT";
    return item?.isLiquor || vat || barCategory(item?.category || line.category) ? "bar" : "food";
  };
}

// An order with only cancelled lines goes with the food bill.
const partsOf = (order, partOf) => {
  const found = new Set((order.items || []).filter(live).map(partOf));
  return found.size ? [...found] : ["food"];
};

async function hasBothParts(orders) {
  const partOf = await partReader(orders);
  return new Set(orders.flatMap((o) => partsOf(o, partOf))).size > 1;
}

const totals = (items) => {
  const subtotal = items.filter(live).reduce((sum, i) => sum + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 0), 0);
  return { subtotal: +subtotal.toFixed(2), totalAmount: +subtotal.toFixed(2) };
};

async function freeOrderNo(base, session) {
  for (let n = 1; n < 50; n += 1) {
    const orderNo = `${base}-BAR${n > 1 ? n : ""}`;
    if (!(await Order.exists({ orderNo }).session(session))) return orderNo;
  }
  return `${base}-BAR-${Date.now()}`;
}

// The numbered KOT / BOT lines and the kitchen screen ticket follow the drinks to their new order.
async function moveTickets(fromId, to, movedLines, session) {
  const keys = new Set(movedLines.map(lineKeyOf));
  const documents = await OrderTicket.find({ "items.order": fromId }).session(session);
  for (const ticket of documents) {
    for (const line of ticket.items) {
      if (String(line.order) === String(fromId) && keys.has(line.lineKey)) line.order = to._id;
    }
    if (ticket.items.every((line) => String(line.order) === String(to._id))) {
      ticket.order = to._id;
      ticket.orderNo = to.orderNo;
    }
    if (ticket.isModified()) await ticket.save({ session });
  }

  const names = new Set(movedLines.map((line) => `${line.itemId || ""}|${line.name}`));
  const screens = await KitchenTicket.find({ order: fromId }).session(session);
  for (const screen of screens) {
    const items = screen.items.map((item) => item.toObject());
    const moved = items.filter((item) => names.has(`${item.itemId || ""}|${item.name}`));
    if (!moved.length) continue;
    if (moved.length === items.length) {
      screen.order = to._id;
      await screen.save({ session });
      continue;
    }
    const { _id, createdAt, updatedAt, ...rest } = screen.toObject();
    await KitchenTicket.create([{ ...rest, ticketNo: `${screen.ticketNo}-BAR`, order: to._id, items: moved }], { session });
    screen.items = items.filter((item) => !names.has(`${item.itemId || ""}|${item.name}`));
    await screen.save({ session });
  }

  // The table screen bills only orders that have a kitchen ticket, so neither half may be left without one.
  for (const order of screens.length ? [to, await Order.findById(fromId).session(session)] : []) {
    if (await KitchenTicket.exists({ order: order._id }).session(session)) continue;
    const { _id, createdAt, updatedAt, ...rest } = screens[0].toObject();
    const items = order.items.filter(live).map((line) => ({
      menuItem: line.menuItem, itemId: line.itemId, name: line.name, price: line.unitPrice, quantity: Math.max(1, line.quantity),
    }));
    await KitchenTicket.create([{ ...rest, ticketNo: `${screens[0].ticketNo}-${String(order._id).slice(-5)}`, order: order._id, items }], { session });
  }
}

// Divides every open order of the table that holds both food and drinks. Nothing is divided unless
// the table as a whole holds both. Returns the table's orders by bill.
async function separateTableOrders(req, tableId) {
  const before = await Order.find(openOrders(tableId)).lean();
  if (await hasBothParts(before)) {
    await withTenantTransaction(req, async (session) => {
      const orders = await Order.find(openOrders(tableId)).sort({ createdAt: 1 }).session(session);
      const partOf = await partReader(orders, session);
      for (const order of orders) {
        if (partsOf(order, partOf).length < 2) continue;
        const all = order.items.map((item) => item.toObject());
        const drinks = all.filter((item) => live(item) && partOf(item) === "bar");
        const drinkIds = new Set(drinks.map((item) => String(item._id)));
        const rest = all.filter((item) => !drinkIds.has(String(item._id)));
        const source = order.toObject();
        const _id = new mongoose.Types.ObjectId();
        const orderNo = await freeOrderNo(order.orderNo, session);
        const { ticketRev, ticketDraftKey, online, updatedAt, ...copy } = source;
        // The original time is kept, so stock and register figures stay on the day it was ordered.
        const [bar] = await Order.create(
          [{
            ...copy,
            _id,
            orderNo,
            items: drinks,
            ...totals(drinks),
            taxAmount: 0,
            discountAmount: 0,
            splitFrom: order._id,
            updatedAt: new Date(),
            // No order number in the audit text (2026-12-08, client requirement): the separate
            // bar bill is identified by its own KOT/BOT and bill numbers, never by order number.
            editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: "Drinks billed separately" }],
          }],
          { session, timestamps: false }
        );
        order.items = rest;
        Object.assign(order, totals(rest), { taxAmount: 0 });
        order.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: "Drinks moved to a separate bar bill" });
        await order.save({ session });
        await moveTickets(order._id, bar, drinks, session);
      }
    });
  }
  const orders = await Order.find(openOrders(tableId)).sort({ createdAt: 1 }).lean();
  const partOf = await partReader(orders);
  const result = { food: { orderIds: [], amount: 0, items: 0 }, bar: { orderIds: [], amount: 0, items: 0 } };
  for (const order of orders) {
    const [part] = partsOf(order, partOf);
    const lines = (order.items || []).filter(live);
    result[part].orderIds.push(String(order._id));
    result[part].items += lines.length;
    result[part].amount = +(result[part].amount + totals(lines).subtotal).toFixed(2);
  }
  return result;
}

// The orders one part's bill covers.
async function ordersOfPart(orders, part) {
  const partOf = await partReader(orders);
  return orders.filter((order) => partsOf(order, partOf)[0] === part && partsOf(order, partOf).length === 1);
}

module.exports = { barCategory, PARTS, separates, partReader, hasBothParts, separateTableOrders, ordersOfPart };
