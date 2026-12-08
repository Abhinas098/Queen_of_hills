// KOT / BOT detail for the Modified Orders Report (Tenant.botEnabled). Order.editLog names the item
// that changed; the numbered tickets say whether that item went to the kitchen or the bar.
const Order = require("../models/Order");
const OrderTicket = require("../models/OrderTicket");
const MenuItem = require("../models/MenuItem");
const { beverageCategories, isDrink } = require("./ticketDocuments");

const lower = (value) => String(value || "").trim().toLowerCase();
const KINDS = ["KOT", "BOT"];

// The item a single change is about; "" for order-level changes (guests, waiter, table, notes).
function itemOf(text) {
  const added = text.match(/^(?:Added|Removed|Item cancelled:)\s+(.+?)\s+×[\d.]+$/i);
  if (added) return added[1];
  const changed = text.match(/^(.+?):\s*(?:Qty\s+[\d.]+\s*→\s*[\d.]+|Note changed)$/i);
  return changed ? changed[1] : "";
}

const remember = (map, name, kind, ticketNo) => {
  const key = lower(name);
  if (!key) return;
  const found = map.get(key) || { kinds: new Set(), tickets: new Set() };
  found.kinds.add(kind);
  if (ticketNo) found.tickets.add(ticketNo);
  map.set(key, found);
};

// order id -> item name -> { kinds, tickets }. Drinks moved to a separate bar-bill order still
// belong to the order whose edit log mentions them.
async function ticketIndex(orderIds) {
  const children = await Order.find({ splitFrom: { $in: orderIds } }).select("splitFrom").lean();
  const rootOf = new Map(orderIds.map((id) => [id, id]));
  children.forEach((child) => rootOf.set(String(child._id), String(child.splitFrom)));
  const tickets = await OrderTicket.find({ "items.order": { $in: [...rootOf.keys()] } }).select("kind ticketNo items").lean();

  const index = new Map(orderIds.map((id) => [id, new Map()]));
  for (const ticket of tickets) {
    for (const line of ticket.items) {
      const map = index.get(rootOf.get(String(line.order)));
      if (!map) continue;
      remember(map, line.name, ticket.kind, ticket.ticketNo);
      // A combo is listed as its parts, "Part (Combo name)", while the edit log names the combo.
      const combo = String(line.name).match(/\(([^()]+)\)$/);
      if (combo) remember(map, combo[1], ticket.kind, ticket.ticketNo);
    }
  }
  return index;
}

// Items that never reached a ticket (an older order, or a change before the first print) are
// classified from the menu.
async function menuKinds(names) {
  const map = new Map();
  if (!names.length) return map;
  const [items, categories] = await Promise.all([
    MenuItem.find({ name: { $in: names } }).select("name category subCategory isLiquor").lean(),
    beverageCategories(),
  ]);
  items.forEach((item) => remember(map, item.name, isDrink(item, {}, categories) ? "BOT" : "KOT"));
  return map;
}

async function addTicketKinds(rows, orders) {
  if (!rows.length) return;
  const index = await ticketIndex([...new Set(rows.map((row) => row.orderId))]);
  const texts = (row) => (row.type === "cancel-kot" ? [row.whatChanged] : String(row.whatChanged).split(/;\s+/));
  const unknown = new Set();
  rows.forEach((row) =>
    texts(row).forEach((text) => {
      const name = itemOf(text.trim());
      if (name && !index.get(row.orderId)?.has(lower(name))) unknown.add(name);
    })
  );
  const orderLines = new Map(orders.map((order) => [String(order._id), order.items || []]));
  orderLines.forEach((lines, id) => {
    if (index.has(id) && !index.get(id).size) lines.forEach((line) => line.name && unknown.add(line.name));
  });
  const fromMenu = await menuKinds([...unknown]);

  for (const row of rows) {
    const own = index.get(row.orderId) || new Map();
    const whole = [...own.values()];
    // A cancelled order touches everything it held.
    const everything = whole.length ? whole : (orderLines.get(row.orderId) || []).map((line) => fromMenu.get(lower(line.name))).filter(Boolean);
    row.parts = texts(row).map((raw) => {
      const text = raw.trim();
      const name = itemOf(text);
      const found = row.type === "cancel-kot" ? everything : [own.get(lower(name)) || fromMenu.get(lower(name))].filter(Boolean);
      return {
        text,
        kinds: KINDS.filter((kind) => found.some((entry) => entry.kinds.has(kind))),
        tickets: [...new Set(found.flatMap((entry) => [...entry.tickets]))].sort(),
      };
    });
  }
}

// A take-away, delivery or room-service cart printed and then thrown away has no order, so only the
// ticket records it.
async function discardedCartRows(range) {
  const cancelledAt = range && Object.keys(range).length ? range : { $ne: null };
  const tickets = await OrderTicket.find({ order: null, items: { $elemMatch: { order: null, cancelledAt } } }).lean();
  return tickets.flatMap((ticket) =>
    ticket.items
      .filter((line) => !line.order && line.cancelledAt && line.cancelledQuantity > 0)
      .filter((line) => !range?.$gte || line.cancelledAt >= range.$gte)
      .filter((line) => !range?.$lte || line.cancelledAt <= range.$lte)
      .map((line) => {
        const text = `Item cancelled: ${line.name} ×${line.cancelledQuantity}`;
        return {
          id: `${ticket._id}-${line._id}`,
          editedAt: line.cancelledAt,
          type: "cancel-item",
          orderNo: ticket.orderNo || "Unsaved order",
          orderType: ticket.orderType || "dine-in",
          channel: ticket.orderType || "dine-in",
          table: ticket.tableName || "",
          billNo: "",
          arrivalTime: ticket.sentAt || null,
          departureTime: null,
          editedBy: line.cancelledBy || "",
          whatChanged: text,
          remarks: line.cancelReason || "",
          parts: [{ text, kinds: [ticket.kind], tickets: [ticket.ticketNo] }],
        };
      })
  );
}

// For the Cancel Order Report: each register row learns which of its items went to the kitchen or bar.
async function addItemKinds(rows, orders) {
  if (!rows.length) return;
  const index = await ticketIndex(rows.map((row) => row.orderId));
  const lines = new Map(orders.map((order) => [String(order._id), order.items || []]));
  const unknown = new Set();
  rows.forEach((row) =>
    (lines.get(row.orderId) || []).forEach((line) => {
      if (line.name && !index.get(row.orderId)?.has(lower(line.name))) unknown.add(line.name);
    })
  );
  const fromMenu = await menuKinds([...unknown]);

  for (const row of rows) {
    const own = new Map(index.get(row.orderId));
    (lines.get(row.orderId) || []).forEach((line) => {
      const key = lower(line.name);
      if (!own.has(key) && fromMenu.has(key)) own.set(key, fromMenu.get(key));
    });
    row.itemKinds = Object.fromEntries([...own].map(([name, found]) => [name, { kinds: [...found.kinds], tickets: [...found.tickets] }]));
  }
}

// Printed carts thrown away before they became an order, shaped as Cancel Order Report rows.
async function discardedRegisterRows(range) {
  return (await discardedCartRows(range)).map((row) => {
    const part = row.parts[0];
    const particulars = part.text.replace(/^Item cancelled:\s*/, "");
    return {
      id: row.id,
      discarded: true,
      date: row.editedAt,
      kotNo: row.orderNo,
      tableName: row.table || "—",
      area: "",
      arrivalTime: row.arrivalTime,
      departureTime: row.editedAt,
      particulars,
      pax: 0,
      amount: 0,
      remark: row.remarks,
      itemKinds: {},
      kinds: part.kinds,
      tickets: part.tickets,
      editLog: [{ at: row.editedAt, by: row.editedBy, summary: part.text }],
    };
  });
}

module.exports = { itemOf, addTicketKinds, discardedCartRows, addItemKinds, discardedRegisterRows };
