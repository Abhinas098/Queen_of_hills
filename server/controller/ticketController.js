// KOT and BOT registers, printing and settings (Tenant.botEnabled).
const mongoose = require("mongoose");
const OrderTicket = require("../models/OrderTicket");
const TicketSetting = require("../models/TicketSetting");
const KitchenTicket = require("../models/KitchenTicket");
const Order = require("../models/Order");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");
const { printTickets, previewSplit, cancelDraft, presentTicket, DEFAULT_BEVERAGE_CATEGORIES } = require("../utils/ticketDocuments");
const { ticketRows } = require("../utils/ticketRegister");

const ok = (res, message, data) => res.status(200).json({ success: true, status: 200, message, data });
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cleanKey = (value) => (/^[A-Za-z0-9_-]{8,64}$/.test(String(value || "")) ? String(value) : "");
const kindOf = (value) => (["KOT", "BOT"].includes(String(value || "").toUpperCase()) ? String(value).toUpperCase() : "");

// Body: { orderId } for a saved order, or { draftKey, items, orderType, tableName, roomNumber,
// waiterName } for a cart that is not saved yet; mode "new" | "reprint".
const printForOrder = catchAsync(async (req, res, next) => {
  const mode = req.body.mode === "reprint" ? "reprint" : "new";
  const draftKey = cleanKey(req.body.draftKey);
  const notes = req.body.notes && typeof req.body.notes === "object" ? req.body.notes : {};
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 200) : null;
  let input;
  if (draftKey && items) {
    const text = (value) => String(value || "").slice(0, 80);
    input = {
      draftKey,
      items,
      mode,
      notes,
      meta: {
        orderType: text(req.body.orderType) || "take-away",
        tableName: text(req.body.tableName),
        roomNumber: text(req.body.roomNumber),
        waiterName: text(req.body.waiterName),
        orderNo: text(req.body.orderNo),
      },
    };
  } else {
    if (!mongoose.Types.ObjectId.isValid(req.body.orderId)) return next(new ErrorHandler("An order is required", 400));
    // ticketIds: print just these documents of the order (the Print KOT list).
    const ticketIds = (Array.isArray(req.body.ticketIds) ? req.body.ticketIds : []).filter((id) => mongoose.Types.ObjectId.isValid(id)).slice(0, 50);
    input = { orderId: req.body.orderId, mode, notes, ticketIds };
  }
  const result = await printTickets(req, input);
  if (!result) return next(new ErrorHandler("Order not found", 404));
  return ok(res, "Tickets ready to print", result);
});

// What a cart would print as: the food lines (KOT) and the bar lines (BOT).
const previewTickets = catchAsync(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 200) : [];
  return ok(res, "Ticket preview", await previewSplit(items));
});

const cancelDraftTickets = catchAsync(async (req, res, next) => {
  const draftKey = cleanKey(req.body.draftKey);
  if (!draftKey) return next(new ErrorHandler("A cart reference is required", 400));
  const count = await cancelDraft(req, draftKey, "Cart cleared before payment");
  return ok(res, "Cart tickets cancelled", { count });
});

// Reprint one ticket from a register.
const reprintTicket = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorHandler("Ticket not found", 404));
  const ticket = await OrderTicket.findByIdAndUpdate(
    req.params.id,
    { $push: { prints: { at: new Date(), by: req.user?.name || "", kind: "reprint" } } },
    { new: true }
  ).lean();
  if (!ticket) return next(new ErrorHandler("Ticket not found", 404));
  return ok(res, "Reprint recorded", presentTicket(ticket));
});

const listTickets = catchAsync(async (req, res, next) => {
  const kind = kindOf(req.query.kind);
  if (!kind) return next(new ErrorHandler("kind must be KOT or BOT", 400));
  const filter = { kind };
  const { dateFrom, dateTo, status, search } = req.query;
  if (dateFrom || dateTo) {
    filter.sentAt = {};
    if (dateFrom) filter.sentAt.$gte = istDayStart(String(dateFrom));
    if (dateTo) filter.sentAt.$lte = istDayEnd(String(dateTo));
  }
  if (status === "open") filter.status = { $in: ["pending", "ready"] };
  else if (["pending", "ready", "served", "cancelled"].includes(status)) filter.status = status;
  const term = String(search || "").trim().slice(0, 60);
  if (term) {
    const pattern = { $regex: escapeRegex(term), $options: "i" };
    filter.$or = [{ ticketNo: pattern }, { tableName: pattern }, { orderNo: pattern }, { "items.name": pattern }];
  }
  const rows = await OrderTicket.find(filter).sort({ sentAt: -1, serial: -1 }).limit(2000).lean();
  return ok(res, `${kind} register fetched`, rows.map((row) => presentTicket(row)));
});

// The BOT Register report: the KOT Register's columns, one row per numbered bar ticket.
const getBotRegister = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, search } = req.query;
  const filter = { kind: "BOT" };
  if (dateFrom || dateTo) {
    filter.sentAt = {};
    if (dateFrom) filter.sentAt.$gte = istDayStart(String(dateFrom));
    if (dateTo) filter.sentAt.$lte = istDayEnd(String(dateTo));
  }
  const term = String(search || "").trim().slice(0, 60);
  if (term) {
    const pattern = { $regex: escapeRegex(term), $options: "i" };
    filter.$or = [{ ticketNo: pattern }, { tableName: pattern }, { orderNo: pattern }, { "items.name": pattern }];
  }
  const tickets = await OrderTicket.find(filter).sort({ sentAt: -1, serial: -1 }).limit(2000).lean();
  const rows = (await ticketRows(tickets)).map(({ number, ...row }) => ({ ...row, botNo: number }));
  return res.status(200).json({ success: true, status: 200, message: "BOT Register fetched", count: rows.length, data: rows });
});

// The numbered tickets of some orders, with each ticket's value: what the payment screen lists.
const getTicketsForOrders = catchAsync(async (req, res) => {
  const ids = String(req.query.orderIds || "").split(",").filter((id) => mongoose.Types.ObjectId.isValid(id)).slice(0, 100);
  const tickets = ids.length ? await OrderTicket.find({ "items.order": { $in: ids }, status: { $ne: "cancelled" } }).sort({ sentAt: 1, kind: -1, serial: 1 }).lean() : [];
  const rows = (await ticketRows(tickets, { onlyOrders: ids }))
    .filter((row) => row.lines.length)
    .map((row) => ({ id: String(row.ticket._id), kind: row.kind, ticketNo: row.number, sentAt: row.date, amount: row.amount, status: row.status, orderId: row.orderId || row.lines[0]?.order || "", orderNo: row.orderNo, lines: row.lines }));
  return ok(res, "Tickets fetched", rows);
});

// Bar display / pass: pending -> ready -> served.
const setTicketStatus = catchAsync(async (req, res, next) => {
  const status = String(req.body.status || "");
  if (!["pending", "ready", "served"].includes(status)) return next(new ErrorHandler("Unknown status", 400));
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorHandler("Ticket not found", 404));
  const ticket = await OrderTicket.findOneAndUpdate(
    { _id: req.params.id, status: { $ne: "cancelled" } },
    { $set: { status } },
    { new: true }
  ).lean();
  if (!ticket) return next(new ErrorHandler("This ticket is cancelled or no longer exists", 409));
  if (ticket.kind === "BOT") await followOnKitchenScreen(ticket, status);
  return ok(res, "Status updated", presentTicket(ticket));
});

// The live kitchen ticket still lists drinks (hidden on the kitchen screen), and order and table
// status are read from it. So the bar's progress is written onto those lines.
async function followOnKitchenScreen(ticket, status) {
  const orderIds = [...new Set(ticket.items.map((line) => String(line.order || "")).filter(Boolean))];
  for (const orderId of orderIds) {
    const itemIds = new Set(ticket.items.filter((line) => String(line.order) === orderId).map((line) => line.itemId));
    const kitchenTickets = await KitchenTicket.find({ order: orderId });
    for (const kitchenTicket of kitchenTickets) {
      const drinks = kitchenTicket.items.filter((item) => item.bot && itemIds.has(item.itemId));
      if (!drinks.length) continue;
      drinks.forEach((item) => { item.done = status !== "pending"; });
      const drinksOnly = kitchenTicket.items.every((item) => item.bot);
      if (drinksOnly) {
        kitchenTicket.status = status === "pending" ? "cooking" : status;
        if (status === "served") kitchenTicket.completedAt = new Date();
      }
      await kitchenTicket.save();
      if (drinksOnly) {
        await Order.updateOne({ _id: orderId, status: { $nin: ["completed", "cancelled"] } }, { status: kitchenTicket.status });
      }
    }
  }
}

const getSettings = catchAsync(async (req, res) => {
  const doc = await TicketSetting.findById("tickets").lean();
  return ok(res, "Ticket settings", { beverageCategories: doc?.beverageCategories || DEFAULT_BEVERAGE_CATEGORIES });
});

const saveSettings = catchAsync(async (req, res, next) => {
  if (!Array.isArray(req.body.beverageCategories)) return next(new ErrorHandler("beverageCategories must be a list", 400));
  const list = [...new Set(req.body.beverageCategories.map((value) => String(value || "").trim().toLowerCase()).filter(Boolean))].slice(0, 100);
  await TicketSetting.updateOne({ _id: "tickets" }, { $set: { beverageCategories: list } }, { upsert: true });
  return ok(res, "Saved", { beverageCategories: list });
});

module.exports = { previewTickets, printForOrder, cancelDraftTickets, reprintTicket, listTickets, getBotRegister, getTicketsForOrders, setTicketStatus, getSettings, saveSettings };
