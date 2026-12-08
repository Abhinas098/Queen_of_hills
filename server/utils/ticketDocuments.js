// KOT / BOT documents (Tenant.botEnabled). One reconcile does every case: what an order (or an
// unsaved cart) holds is compared with what its tickets already say. Anything extra on the order
// gets new tickets (food -> KOT, drinks -> BOT); anything missing is marked cancelled on the
// tickets. Additional rounds, edits, item cancels and order cancels are all the same comparison.
const mongoose = require("mongoose");
const Order = require("../models/Order");
const OrderTicket = require("../models/OrderTicket");
const TicketSetting = require("../models/TicketSetting");
const MenuItem = require("../models/MenuItem");
const BillSequence = require("../models/BillSequence");
const { withTenantTransaction } = require("./tenantTransaction");

const DEFAULT_BEVERAGE_CATEGORIES = ["bar", "beverage", "beverages", "drinks"];
const KINDS = ["KOT", "BOT"];

const ticketsEnabled = (req) => req.tenant?.botEnabled === true;

const lower = (value) => String(value || "").trim().toLowerCase();
const round3 = (value) => Math.round(value * 1000) / 1000;
const isId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value || ""));
const idText = (value) => String(value?._id || value || "");

async function beverageCategories(session = null) {
  const doc = await TicketSetting.findById("tickets").session(session).lean();
  return new Set((doc?.beverageCategories || DEFAULT_BEVERAGE_CATEGORIES).map(lower));
}

// Words that mark a category or sub category as the bar's ("Bar", "Bar Menu", "Beer", "Red Wine").
// Whole words only, so "Barbeque" or "Ginger" stay in the kitchen, and so does food listed under the
// bar ("Bar Snacks").
const BAR_WORDS = /(^|[^a-z])(bar|beers?|wines?|whisky|whiskey|rum|vodka|gin|brandy|scotch|tequila|liquors?|liqueurs?|breezers?|champagne|cocktails?|mocktails?|spirits)([^a-z]|$)/;
const FOOD_WORDS = /snack|food|munch|bite|starter|cake|dessert|ice ?cream/;

// Decided from the menu alone: liquor, the restaurant's drink categories and bar categories go to the
// BOT, everything else to the KOT.
function isDrink(menuItem, line, categories) {
  if (menuItem?.isLiquor) return true;
  const labels = [menuItem?.category || line?.category, menuItem?.subCategory].map(lower).filter(Boolean);
  return labels.some((label) => categories.has(label) || (BAR_WORDS.test(label) && !FOOD_WORDS.test(label)));
}

const menuIdOf = (line) => {
  if (line.isOpenItem) return "";
  const id = idText(line.menuItem) || String(line.itemId || "");
  return isId(id) ? id : "";
};

const MENU_FIELDS = "name shortName category subCategory isLiquor isCombo comboItems kotStation";

async function menuLookup(lines, session) {
  const ids = [...new Set(lines.map(menuIdOf).filter(Boolean))];
  const found = ids.length ? await MenuItem.find({ _id: { $in: ids } }).select(MENU_FIELDS).session(session).lean() : [];
  const byId = new Map(found.map((item) => [String(item._id), item]));
  const partIds = [...new Set(found.flatMap((item) => (item.isCombo ? item.comboItems || [] : []).map((part) => idText(part.menuItem))))]
    .filter((id) => !byId.has(id));
  if (partIds.length) {
    const parts = await MenuItem.find({ _id: { $in: partIds } }).select(MENU_FIELDS).session(session).lean();
    parts.forEach((item) => byId.set(String(item._id), item));
  }
  return byId;
}

const lineKeyOf = (line) => [line.itemId || line.name, line.rateLabel || "", line.selectedUom || ""].join("|");

// What should be on tickets: lineKey -> { kind, quantity, ...line fields }. A combo is listed as its
// parts, so a combo's drink reaches the BOT and its food the KOT.
async function expandLines(items, session = null) {
  const lines = (items || [])
    .map((item) => (typeof item.toObject === "function" ? item.toObject() : item))
    .filter((item) => item.status !== "cancelled" && Number(item.quantity) > 0 && String(item.name || "").trim());
  const menu = await menuLookup(lines, session);
  const categories = await beverageCategories(session);
  const wanted = new Map();
  const add = (entry) => {
    const found = wanted.get(entry.lineKey);
    if (found) found.quantity = round3(found.quantity + entry.quantity);
    else wanted.set(entry.lineKey, entry);
  };

  for (const line of lines) {
    const menuId = menuIdOf(line);
    const menuItem = menu.get(menuId);
    const base = {
      itemId: String(line.itemId || ""),
      menuItem: menuId || null,
      rateLabel: String(line.rateLabel || ""),
      selectedUom: String(line.selectedUom || ""),
      notes: String(line.notes || "").slice(0, 200),
    };
    const quantity = Number(line.quantity);
    const station = (value) => (isId(idText(value)) ? idText(value) : null);

    if (menuItem?.isCombo) {
      for (const part of menuItem.comboItems || []) {
        const item = menu.get(idText(part.menuItem));
        const size = part.rateLabel ? ` (${part.rateLabel})` : "";
        add({
          ...base,
          lineKey: `${lineKeyOf(line)}|${idText(part.menuItem)}|${part.rateLabel || ""}`,
          menuItem: idText(part.menuItem),
          name: `${item?.name || "Combo item"}${size} (${line.name})`,
          shortName: item?.shortName || "",
          kotStation: station(item?.kotStation || menuItem.kotStation),
          quantity: round3((Number(part.quantity) || 1) * quantity),
          kind: isDrink(item, {}, categories) ? "BOT" : "KOT",
        });
      }
      continue;
    }

    add({
      ...base,
      lineKey: lineKeyOf(line),
      name: String(line.name).trim(),
      shortName: String(line.shortName || menuItem?.shortName || ""),
      kotStation: station(line.isOpenItem ? line.kotStation : menuItem?.kotStation),
      quantity,
      kind: isDrink(menuItem, line, categories) ? "BOT" : "KOT",
    });
  }
  return wanted;
}

/** How a cart would divide into a KOT and a BOT. Draws no number and saves nothing. */
async function previewSplit(items) {
  const split = { KOT: [], BOT: [] };
  for (const { kind, ...line } of (await expandLines(items)).values()) split[kind].push(line);
  return split;
}

// KOT/BOT numbers are formatted like order numbers (ORD-{table}/{seq}, orderController): the
// table code rides inside the number — KOT-T1/001, BOT-T1/001 — off a per-table, per-kind atomic
// counter, so the same table can never draw a duplicate and other tables run their own series.
// No table (takeaway/delivery cart) falls back to the ORD segment, the same fallback order
// numbers use for walk-ins. Tickets drawn before this format keep their old FY-series numbers;
// Bill Verify's renumbering still derives each old number's counter from the number itself.
const ticketSegment = (meta = {}) =>
  String(meta.tableCode || meta.roomNumber || "").trim().replace(/\s+/g, "") || "ORD";

const counterIdFor = (kind, segment) => `${kind.toLowerCase()}doc_${segment}`;

// Counter documents are made before any transaction, so two first-ever sends cannot both insert one.
async function ensureCounters(ids) {
  for (const _id of ids) {
    try {
      await BillSequence.updateOne({ _id }, { $setOnInsert: { seq: 0 } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
}

// Drawn inside the transaction: an aborted send gives its number back, so there are no gaps.
// Upserted because a table's counter may not exist yet (prepare() pre-creates it where the table
// is known beforehand); two first-ever draws racing on the same new counter are settled by the
// transaction retry in withTenantTransaction.
async function drawNumber(kind, segment, session) {
  const counter = await BillSequence.findOneAndUpdate(
    { _id: counterIdFor(kind, segment) },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );
  return { serial: counter.seq, ticketNo: `${kind}-${segment}/${String(counter.seq).padStart(3, "0")}` };
}

const liveQty = (line) => round3(line.quantity - (line.cancelledQuantity || 0));

function refreshStatus(ticket) {
  const live = ticket.items.reduce((sum, line) => sum + liveQty(line), 0);
  if (live <= 0) ticket.status = "cancelled";
  else if (ticket.status === "cancelled") ticket.status = "pending";
}

const scopeQuery = ({ orderId, draftKey }) => ({
  $or: [...(orderId ? [{ "items.order": orderId }] : []), ...(draftKey ? [{ draftKey }] : [])],
});

const owns = (scope, ticket, line) =>
  (scope.orderId && String(line.order || "") === String(scope.orderId)) ||
  Boolean(scope.draftKey && ticket.draftKey === scope.draftKey && (!line.order || String(line.order) === String(scope.orderId || "")));

/**
 * Must run inside a transaction that already locked the scope.
 * mode "send": add new tickets and cancel what is gone. mode "adjust": only cancel what is gone.
 */
async function reconcile(req, { scope, items, meta, mode, reason = "", session }) {
  const wanted = await expandLines(items, session);
  const tickets = await OrderTicket.find(scopeQuery(scope)).sort({ sentAt: 1, serial: 1 }).session(session);

  const written = new Map();
  for (const ticket of tickets) {
    for (const line of ticket.items) {
      if (!owns(scope, ticket, line)) continue;
      if (scope.orderId && !line.order) line.order = scope.orderId;
      written.set(line.lineKey, round3((written.get(line.lineKey) || 0) + liveQty(line)));
    }
    if (scope.orderId && scope.draftKey && ticket.draftKey === scope.draftKey) {
      ticket.order = ticket.order || scope.orderId;
      ticket.orderNo = meta.orderNo || ticket.orderNo;
    }
  }

  // Gone from the order: cancel it on the newest tickets first.
  for (const [key, quantity] of written) {
    let excess = round3(quantity - (wanted.get(key)?.quantity || 0));
    for (let t = tickets.length - 1; t >= 0 && excess > 0; t -= 1) {
      for (const line of tickets[t].items) {
        if (excess <= 0 || line.lineKey !== key || !owns(scope, tickets[t], line)) continue;
        const take = Math.min(liveQty(line), excess);
        if (take <= 0) continue;
        line.cancelledQuantity = round3((line.cancelledQuantity || 0) + take);
        line.cancelReason = reason || "Removed from the order";
        line.cancelledAt = new Date();
        line.cancelledBy = req.user?.name || "";
        excess = round3(excess - take);
      }
    }
  }

  for (const ticket of tickets) {
    refreshStatus(ticket);
    if (ticket.isModified()) await ticket.save({ session });
  }

  if (mode !== "send") return [];

  const fresh = { KOT: [], BOT: [] };
  for (const [key, entry] of wanted) {
    const extra = round3(entry.quantity - (written.get(key) || 0));
    if (extra <= 0) continue;
    const { kind, ...line } = entry;
    fresh[kind].push({ ...line, quantity: extra, order: scope.orderId || null });
  }

  const created = [];
  const segment = ticketSegment(meta);
  for (const kind of KINDS) {
    if (!fresh[kind].length) continue;
    const number = await drawNumber(kind, segment, session);
    const [ticket] = await OrderTicket.create(
      [{ ...meta, ...number, kind, order: scope.orderId || null, draftKey: scope.draftKey || "", items: fresh[kind], sentByName: req.user?.name || "" }],
      { session }
    );
    created.push(ticket);
  }
  return created;
}

const orderMeta = (order) => ({
  orderNo: order.orderNo,
  table: order.table || null,
  tableCode: order.tableCode || "",
  tableName: order.tableName || order.tableCode || (order.hotelRoomNumber ? `Room ${order.hotelRoomNumber}` : order.orderNo),
  orderType: order.orderType || "dine-in",
  roomNumber: order.hotelRoomNumber || "",
  waiterName: order.waiterName || "",
  source: order.online ? "online" : "pos",
});

// Writing to the order first makes two sends for the same order conflict, and the database retries
// the loser, which then sees the winner's tickets.
async function lockOrder(orderId, session) {
  return Order.findByIdAndUpdate(orderId, { $inc: { ticketRev: 1 } }, { new: true, session }).lean();
}

const draftLockId = (draftKey) => `ticketlock_${draftKey}`;

async function prepare(req, extra = []) {
  await ensureCounters(extra);
}

// The KOT/BOT counters for one table segment, pre-created outside the draw transaction so two
// first-ever sends for the same table cannot both insert the counter document.
const segmentCounters = (segment) => KINDS.map((kind) => counterIdFor(kind, segment));

/** Brings an order's tickets in step with the order. `meta` overrides fields such as `source`. */
async function syncOrderTickets(req, orderId, { mode = "send", reason = "", meta = {} } = {}) {
  if (!ticketsEnabled(req) || !orderId) return [];
  const pre = await Order.findById(orderId).select("tableCode hotelRoomNumber").lean().catch(() => null);
  await prepare(req, segmentCounters(ticketSegment({ tableCode: pre?.tableCode || "", roomNumber: pre?.hotelRoomNumber || "" })));
  return withTenantTransaction(req, async (session) => {
    const order = await lockOrder(orderId, session);
    if (!order) return [];
    const scope = { orderId: order._id, draftKey: order.ticketDraftKey || "" };
    const items = order.status === "cancelled" ? [] : order.items;
    return reconcile(req, { scope, items, meta: { ...orderMeta(order), ...meta }, mode, reason, session });
  });
}

// Ticket bookkeeping after a change that has already been saved must not turn that change into an
// error. A missed ticket is put right by the next send or print, which compares again.
async function syncOrderTicketsQuietly(req, orderId, options) {
  try {
    return await syncOrderTickets(req, orderId, options);
  } catch (error) {
    console.error("[tickets] sync failed for order", String(orderId), error.message);
    return [];
  }
}

/** One item moved to a new order on another table: its ticket line moves with it, nothing is re-sent. */
async function transferTickets(req, sourceOrderNo, targetOrderId) {
  if (!ticketsEnabled(req)) return;
  await withTenantTransaction(req, async (session) => {
    const source = await Order.findOne({ orderNo: sourceOrderNo }).select("_id").session(session).lean();
    if (!source) return;
    await lockOrder(source._id, session);
    const target = await lockOrder(targetOrderId, session);
    if (!target) return;
    const wanted = await expandLines(target.items, session);
    const tickets = await OrderTicket.find({ "items.order": source._id }).sort({ sentAt: -1 }).session(session);
    for (const [key, entry] of wanted) {
      let left = entry.quantity;
      for (const ticket of tickets) {
        for (const line of [...ticket.items]) {
          if (left <= 0 || line.lineKey !== key || String(line.order) !== String(source._id)) continue;
          const take = Math.min(liveQty(line), left);
          if (take <= 0) continue;
          line.quantity = round3(line.quantity - take);
          const { _id, ...copy } = line.toObject();
          ticket.items.push({ ...copy, order: target._id, quantity: take, cancelledQuantity: 0, cancelReason: "", cancelledAt: null, cancelledBy: "" });
          if (line.quantity <= 0) line.deleteOne();
          left = round3(left - take);
        }
      }
    }
    for (const ticket of tickets) if (ticket.isModified()) await ticket.save({ session });
  });
}

// Orders that are cancelled as a whole outside the order screens (clearing a table, a delivery
// platform cancelling). Does nothing when there are no tickets.
async function cancelTickets(orderIds, reason, by = "") {
  try {
    const wanted = new Set(orderIds.map(String));
    const tickets = await OrderTicket.find({ "items.order": { $in: orderIds } });
    for (const ticket of tickets) {
      for (const line of ticket.items) {
        if (!wanted.has(String(line.order)) || liveQty(line) <= 0) continue;
        line.cancelledQuantity = line.quantity;
        line.cancelReason = reason;
        line.cancelledAt = new Date();
        line.cancelledBy = by;
      }
      refreshStatus(ticket);
      if (ticket.isModified()) await ticket.save();
    }
  } catch (error) {
    console.error("[tickets] cancel failed:", error.message);
  }
}

/** A cart that was printed and then thrown away without becoming an order. */
async function cancelDraft(req, draftKey, reason) {
  await prepare(req, [draftLockId(draftKey)]);
  return withTenantTransaction(req, async (session) => {
    await BillSequence.updateOne({ _id: draftLockId(draftKey) }, { $inc: { seq: 1 } }, { session });
    // A saved cart keeps its tickets: they belong to the order now.
    if (await Order.exists({ ticketDraftKey: draftKey }).session(session)) return 0;
    const tickets = await OrderTicket.find({ draftKey, order: null }).session(session);
    if (!tickets.length) return 0;
    await reconcile(req, { scope: { orderId: null, draftKey }, items: [], meta: {}, mode: "adjust", reason, session });
    return tickets.length;
  });
}

/**
 * Called when a KOT/BOT is about to be printed. Saved orders are given by orderId; a cart that is not
 * saved yet by draftKey + items. mode "new" sends what is new and returns the tickets never printed;
 * when there are none, or mode "reprint", every live ticket comes back as a reprint.
 */
async function printTickets(req, { orderId, draftKey, items, meta = {}, mode = "new", notes = {}, ticketIds = [] }) {
  const isDraft = Array.isArray(items) && Boolean(draftKey);
  const preOrder = isDraft
    ? await Order.findOne({ ticketDraftKey: draftKey }).select("tableCode hotelRoomNumber").lean().catch(() => null)
    : await Order.findById(orderId).select("tableCode hotelRoomNumber").lean().catch(() => null);
  const segment = ticketSegment({
    tableCode: preOrder?.tableCode || meta.tableCode || "",
    roomNumber: preOrder?.hotelRoomNumber || meta.roomNumber || "",
  });
  await prepare(req, [...(isDraft ? [draftLockId(draftKey)] : []), ...segmentCounters(segment)]);
  return withTenantTransaction(req, async (session) => {
    let scope;
    let order = null;
    let source;
    let baseMeta = meta;

    if (isDraft) {
      await BillSequence.updateOne({ _id: draftLockId(draftKey) }, { $inc: { seq: 1 } }, { session });
      order = await Order.findOne({ ticketDraftKey: draftKey }).session(session).lean();
      scope = { orderId: order?._id || null, draftKey };
      source = items;
      baseMeta = order ? { ...meta, ...orderMeta(order) } : meta;
    } else {
      order = await lockOrder(orderId, session);
      if (!order) return null;
      scope = { orderId: order._id, draftKey: order.ticketDraftKey || "" };
      source = order.status === "cancelled" ? [] : order.items;
      baseMeta = orderMeta(order);
    }

    if (mode === "new") await reconcile(req, { scope, items: source, meta: baseMeta, mode: "send", session });

    const all = await OrderTicket.find({ ...scopeQuery(scope), status: { $ne: "cancelled" } }).sort({ sentAt: 1, serial: 1 }).session(session);
    const unprinted = all.filter((ticket) => !ticket.prints.length);
    const isReprint = mode === "reprint" || !unprinted.length;
    let chosen = isReprint ? all : unprinted;
    if (ticketIds.length) chosen = all.filter((ticket) => ticketIds.includes(String(ticket._id)));
    for (const ticket of chosen) {
      // Kitchen notes typed at send time that are not saved on the order are kept on the ticket.
      if (!ticket.prints.length) {
        ticket.items.forEach((line) => {
          if (!line.notes && notes[line.itemId]) line.notes = String(notes[line.itemId]).slice(0, 200);
        });
      }
      ticket.prints.push({ at: new Date(), by: req.user?.name || "", kind: ticket.prints.length ? "reprint" : "print" });
      await ticket.save({ session });
    }
    return { isReprint, tickets: chosen.map((ticket) => presentTicket(ticket, scope)) };
  });
}

// The lines of one ticket that are still live (and, within a scope, belong to it).
function presentTicket(ticket, scope = null) {
  const plain = typeof ticket.toObject === "function" ? ticket.toObject() : ticket;
  const items = plain.items
    .filter((line) => !scope || owns(scope, plain, line))
    .map((line) => ({ ...line, liveQuantity: liveQty(line) }));
  return { ...plain, items };
}

module.exports = {
  lineKeyOf,
  DEFAULT_BEVERAGE_CATEGORIES,
  ticketsEnabled,
  beverageCategories,
  isDrink,
  expandLines,
  previewSplit,
  syncOrderTickets,
  syncOrderTicketsQuietly,
  transferTickets,
  cancelTickets,
  printTickets,
  cancelDraft,
  presentTicket,
  refreshStatus,
};
