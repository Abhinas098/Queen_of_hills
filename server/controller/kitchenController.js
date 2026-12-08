const KitchenTicket = require("../models/KitchenTicket");
const BillSequence = require("../models/BillSequence");
const OrderTicket = require("../models/OrderTicket");
const { ticketsEnabled, expandLines, syncOrderTicketsQuietly } = require("../utils/ticketDocuments");
const Order = require("../models/Order");
const catchAsync = require("../middlewares/catchAyncError");
const { ROLES, normalizeRole } = require("../middlewares/rbac");
const ErrorHandler = require("../middlewares/errorHandler");
const { recordAutoConsumption } = require("../utils/autoPortionConsumption");
const { hasHappyHourLines, buildUnsyncedLines } = require("../utils/happyHourKot");
const { pushFoodReady } = require("../utils/foodReadyPush");

// A waiter only serves. Sending a KOT stays open (it is always "cooking"); marking a dish ready
// belongs to the kitchen.
const isWaiter = (req) => normalizeRole(req.user?.role) === ROLES.WAITER;
const WAITER_MESSAGE = "A waiter can only serve a dish after the kitchen marks it ready.";
const isChefServing = (req, status) => status === "served" && normalizeRole(req.user?.role) === ROLES.CHEF;
const CHEF_MESSAGE = "A chef cannot serve a dish. The waiter serves it.";

function padTicketSequence(value) {
  return String(value).padStart(4, "0");
}

function sanitizeTableCode(value = "") {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "") || "POS";
}

// Atomic per-table counter, so two sends at the same moment cannot draw the same number and a number
// is not used again after its ticket is deleted at checkout. Seeded once from the tickets already there.
async function generateTicketNo(order) {
  const tableCode = sanitizeTableCode(order?.tableCode || order?.tableName || order?.orderType || "POS");
  const _id = `kdsno_${tableCode}`;

  if (!(await BillSequence.exists({ _id }))) {
    const regex = new RegExp(`^${tableCode}/(\\d+)$`);
    const existing = await KitchenTicket.find({ ticketNo: regex }).select("ticketNo").lean();
    const highest = existing.reduce((max, ticket) => Math.max(max, Number(ticket.ticketNo.match(regex)?.[1]) || 0), 0);
    try {
      await BillSequence.updateOne({ _id }, { $setOnInsert: { seq: highest } }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  const counter = await BillSequence.findOneAndUpdate({ _id }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return `${tableCode}/${padTicketSequence(counter.seq)}`;
}

// With BOT on, marks which kitchen-screen lines are drinks.
async function markDrinkLines(req, items) {
  if (!ticketsEnabled(req) || !items.length) return items;
  const marked = [];
  for (const item of items) {
    const lines = [...(await expandLines([item])).values()];
    // A combo with any food in it stays on the kitchen screen.
    marked.push(lines.length && lines.every((line) => line.kind === "BOT") ? { ...item, bot: true } : item);
  }
  return marked;
}

function normalizeItems(items = []) {
  return items.map((item) => ({
    menuItem: item.menuItem || null,
    itemId: item.itemId || "",
    name: String(item.name || "").trim(),
    prepTimeLabel: String(item.prepTimeLabel || item.prepTime || "").trim(),
    quantity: Math.max(1, Number(item.quantity) || 1),
    done: Boolean(item.done),
    price: Math.max(0, Number(item.price) || 0),
    // Carried through for recordAutoConsumption below (Bar Module, 2026-11-23) to match the
    // specific rate-option tier sold (e.g. "330 ML") against its stock-deduction link — NOT
    // persisted on KitchenTicket itself (no matching schema field there), only read in-memory.
    rateLabel: String(item.rateLabel || "").trim(),
    selectedUom: String(item.selectedUom || "").trim(),
  }));
}

function buildUnsyncedItems(order, requestedItems = []) {
  if (hasHappyHourLines(order)) return buildUnsyncedLines(order);

  const normalizedRequestedItems = normalizeItems(requestedItems);
  const orderItemMap = new Map(
    (order?.items || []).map((item) => [String(item.itemId || item._id || "").trim(), item])
  );

  const unsyncedItems = normalizedRequestedItems
    .map((item) => {
      const orderItem = orderItemMap.get(String(item.itemId || "").trim());
      const orderedQuantity = Math.max(0, Number(orderItem?.quantity) || Number(item.quantity) || 0);
      const alreadySentQuantity = Math.max(0, Number(orderItem?.sentQuantity) || 0);
      const nextQuantity = Math.max(0, orderedQuantity - alreadySentQuantity);

      if (!nextQuantity) return null;

      return {
        ...item,
        quantity: nextQuantity,
      };
    })
    .filter(Boolean);

  const nextOrderItems = (order?.items || []).map((item) => {
    const matchingRequestedItem = normalizedRequestedItems.find(
      (entry) => String(entry.itemId || "").trim() === String(item.itemId || "").trim()
    );
    if (!matchingRequestedItem) return item;

    const baseItem = typeof item?.toObject === "function" ? item.toObject() : item;

    return {
      ...baseItem,
      sentQuantity: Math.max(Number(item.quantity) || 0, Number(item.sentQuantity) || 0),
      status: item.status === "pending" ? "cooking" : item.status,
    };
  });

  return { unsyncedItems, nextOrderItems };
}

// The kitchen marking a ticket ready / served carries over to the order's KOT (not its BOT).
async function followOnFoodTickets(req, orderId, status) {
  if (!ticketsEnabled(req) || !orderId || !["ready", "served"].includes(status)) return;
  await OrderTicket.updateMany(
    { kind: "KOT", "items.order": orderId, status: { $in: status === "served" ? ["pending", "ready"] : ["pending"] } },
    { $set: { status } }
  );
}

const createKitchenTicket = catchAsync(async (req, res, next) => {
  if (isChefServing(req, req.body.status)) return next(new ErrorHandler(CHEF_MESSAGE, 403));
  const order = await Order.findById(req.body.order);
  if (!order) return next(new ErrorHandler("Order not found", 404));
  const { unsyncedItems, nextOrderItems } = buildUnsyncedItems(order, req.body.items?.length ? req.body.items : order.items);
  if (!unsyncedItems.length) {
    return next(new ErrorHandler("No new items available for kitchen ticket", 400));
  }

  const ticket = await KitchenTicket.create({
    ticketNo: req.body.ticketNo || (await generateTicketNo(order)),
    order: order._id,
    table: order.table || null,
    tableCode: req.body.tableCode || order.tableCode || "",
    tableName: req.body.tableName || order.tableName || order.tableCode || "Walk-in",
    area: req.body.area || "General",
    orderType: req.body.orderType || order.orderType,
    status: isWaiter(req) ? "cooking" : req.body.status || "cooking",
    items: await markDrinkLines(req, unsyncedItems),
    sentAt: req.body.sentAt || new Date(),
    sentByName: req.user?.name || "",
  });

  order.status = ticket.status;
  order.kotPrinted = true;
  order.items = nextOrderItems;
  await order.save();

  // Portion Control auto-consumption (brain.md §142) — unsyncedItems' quantity is already the
  // delta newly sent to the kitchen this call, exactly what should be drawn from stock.
  await recordAutoConsumption({ order, sentItems: unsyncedItems, req });
  await syncOrderTicketsQuietly(req, order._id);

  res.status(201).json({
    success: true,
    status: 201,
    message: "Kitchen ticket created successfully",
    data: ticket,
  });
});

const getKitchenTickets = catchAsync(async (req, res) => {
  const filter = {};
  if (req.query.status && req.query.status !== "all") filter.status = req.query.status;

  const tickets = await KitchenTicket.find(filter)
    .populate("order", "orderNo status guests")
    .populate("table", "code name area status")
    .sort({ sentAt: -1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Kitchen tickets fetched successfully",
    count: tickets.length,
    data: tickets,
  });
});

const getKitchenTicketById = catchAsync(async (req, res, next) => {
  const ticket = await KitchenTicket.findById(req.params.id)
    .populate("order", "orderNo status guests")
    .populate("table", "code name area status");
  if (!ticket) return next(new ErrorHandler("Kitchen ticket not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Kitchen ticket fetched successfully",
    data: ticket,
  });
});

const updateKitchenTicket = catchAsync(async (req, res, next) => {
  const updates = { ...req.body };
  if (isChefServing(req, updates.status)) return next(new ErrorHandler(CHEF_MESSAGE, 403));
  if (updates.items) updates.items = await markDrinkLines(req, normalizeItems(updates.items));
  if (updates.status === "served") updates.completedAt = new Date();
  if (isWaiter(req) && updates.status && updates.status !== "cooking") {
    const current = await KitchenTicket.findById(req.params.id).select("status").lean();
    if (current && current.status !== updates.status) return next(new ErrorHandler(WAITER_MESSAGE, 403));
  }

  const becomesReady = updates.status === "ready" && Boolean(await KitchenTicket.exists({ _id: req.params.id, status: { $ne: "ready" } }));

  const ticket = await KitchenTicket.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
    .populate("order", "orderNo status guests")
    .populate("table", "code name area status");
  if (!ticket) return next(new ErrorHandler("Kitchen ticket not found", 404));

  await Order.findByIdAndUpdate(ticket.order?._id || ticket.order, { status: ticket.status });
  // Sending an edited KOT arrives here: whatever is new on the order gets its KOT / BOT.
  if (req.body.items && ticket.status === "cooking") await syncOrderTicketsQuietly(req, ticket.order?._id || ticket.order);
  else await followOnFoodTickets(req, ticket.order?._id || ticket.order, req.body.status);
  if (becomesReady) pushFoodReady(req, ticket);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Kitchen ticket updated successfully",
    data: ticket,
  });
});

const updateKitchenTicketStatus = catchAsync(async (req, res, next) => {
  const ticket = await KitchenTicket.findById(req.params.id);
  if (!ticket) return next(new ErrorHandler("Kitchen ticket not found", 404));
  const nextStatus = req.body.status || ticket.status;
  if (nextStatus !== ticket.status && isChefServing(req, nextStatus)) return next(new ErrorHandler(CHEF_MESSAGE, 403));
  if (isWaiter(req) && nextStatus !== ticket.status && !(ticket.status === "ready" && nextStatus === "served")) {
    return next(new ErrorHandler(WAITER_MESSAGE, 403));
  }

  const becomesReady = nextStatus === "ready" && ticket.status !== "ready";
  ticket.status = nextStatus;
  if (ticket.status === "served") ticket.completedAt = new Date();
  await ticket.save();
  if (becomesReady) pushFoodReady(req, ticket);
  await Order.findByIdAndUpdate(ticket.order, { status: ticket.status });
  await followOnFoodTickets(req, ticket.order, ticket.status);

  res.status(200).json({
    success: true,
    status: 200,
    message: "Kitchen ticket status updated successfully",
    data: ticket,
  });
});

const deleteKitchenTicket = catchAsync(async (req, res, next) => {
  const ticket = await KitchenTicket.findByIdAndDelete(req.params.id);
  if (!ticket) return next(new ErrorHandler("Kitchen ticket not found", 404));

  const latestTicket = await KitchenTicket.findOne({ order: ticket.order }).sort({ sentAt: -1, createdAt: -1 });
  await Order.findByIdAndUpdate(ticket.order, {
    status: latestTicket?.status || "pending",
  });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Kitchen ticket removed successfully",
  });
});

module.exports = {
  // Shared with onlineOrderController.js (accepting an online order sends its KOT server-side).
  generateTicketNo,
  markDrinkLines,
  buildUnsyncedItems,
  createKitchenTicket,
  getKitchenTickets,
  getKitchenTicketById,
  updateKitchenTicket,
  updateKitchenTicketStatus,
  deleteKitchenTicket,
};
