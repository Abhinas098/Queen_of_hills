const mongoose = require("mongoose");
const QrOrder = require("../models/QrOrder");
const Order = require("../models/Order");
const KitchenTicket = require("../models/KitchenTicket");
const RestaurantTable = require("../models/RestaurantTable");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { applyHappyHour, rebalanceHappyHour, isTableHappyHourOff, isTableGraceOn } = require("../utils/happyHourApply");
const { recordAutoConsumption } = require("../utils/autoPortionConsumption");
const { syncOrderTicketsQuietly } = require("../utils/ticketDocuments");
const { publish, keyOf } = require("../utils/liveEvents");
const { buildItems, calculateTotals, generateTableOrderNo, recalculateTableTotals } = require("./orderController");
const { generateTicketNo, markDrinkLines } = require("./kitchenController");
const { text, isId, tableOrderType, loadQrSettings, priceCart, asOrderLines } = require("../utils/qrOrderCore");
const { pushOrderHandled } = require("../utils/qrPush");
const { requestsForUser } = require("../utils/tableWaiters");
const { ROLES, normalizeRole } = require("../utils/roles");

// A request nobody answered in this time is dropped, so an old one cannot be accepted onto a new guest's table.
const PENDING_HOURS = 6;

const expireOld = () =>
  QrOrder.updateMany({ status: "new", createdAt: { $lt: new Date(Date.now() - PENDING_HOURS * 3600000) } }, { $set: { status: "expired" } });

function assertTableOpen(table) {
  if (!table) throw new ErrorHandler("This table no longer exists", 409);
  if (table.billPrinted || table.splitBillSession) {
    throw new ErrorHandler(`The bill for table ${table.name} has been printed. Unlock the table before adding items.`, 409);
  }
}

/**
 * Turns a customer's request into a table order with its kitchen ticket, exactly once.
 * It is a new round on the table, so it is billed with everything else on that table.
 */
async function acceptRequest(req, id, by) {
  const request = await QrOrder.findById(id).lean();
  if (!request) throw new ErrorHandler("Order request not found", 404);
  if (request.status !== "new") throw new ErrorHandler("This order was already handled", 409);

  const table = await RestaurantTable.findById(request.table);
  assertTableOpen(table);

  // The menu may have changed since the customer ordered: an item that has run out cannot be accepted.
  const settings = await loadQrSettings();
  await priceCart(req, request.items.map((i) => ({ itemId: String(i.menuItem), rateLabel: i.rateLabel, quantity: i.quantity })), settings);

  const previous = await Order.findOne({ table: table._id, status: { $nin: ["completed", "cancelled"] } }).sort({ createdAt: -1 }).lean();
  const orderType = tableOrderType(table);
  const happyHourOn = req.tenant?.happyHourEnabled === true;
  const happyHourOff = happyHourOn && (await isTableHappyHourOff(table._id));
  const graceOn = happyHourOn && (await isTableGraceOn(table._id));

  let items = buildItems(asOrderLines(request.items));
  items = await applyHappyHour(req, {
    items,
    order: { table: table._id, orderType, isEvent: !!previous?.isEvent, happyHourOff, graceOn },
  });
  items = items.map((item) => ({ ...item, sentQuantity: item.quantity, status: "cooking" }));

  const kitchenLines = await markDrinkLines(
    req,
    items.map((item) => ({
      menuItem: item.menuItem,
      itemId: item.itemId,
      name: item.rateLabel ? `${item.name} (${item.rateLabel})` : item.name,
      prepTimeLabel: item.prepTimeLabel || "",
      quantity: item.quantity,
      done: false,
      price: item.unitPrice,
    }))
  );

  const tableCode = table.code || table.name;
  const orderNo = await generateTableOrderNo(tableCode, table._id);
  const customer = [request.customerName, request.customerPhone].filter(Boolean).join(", ");
  const notes = [`${request.requestNo}${customer ? ` - ${customer}` : ""}`, request.notes].filter(Boolean).join(". ");
  const kitchenNo = await generateTicketNo({ tableCode });

  const orderId = new mongoose.Types.ObjectId();
  await withTenantTransaction(req, async (session) => {
    const claimed = await QrOrder.findOneAndUpdate(
      { _id: request._id, status: "new" },
      { $set: { status: "accepted", order: orderId, orderNo, respondedAt: new Date(), respondedBy: by } },
      { new: true, session }
    );
    if (!claimed) throw new ErrorHandler("This order was already handled", 409);
    assertTableOpen(await RestaurantTable.findById(table._id).session(session));

    await Order.create(
      [{
        _id: orderId,
        orderNo,
        table: table._id,
        tableCode: table.code || "",
        tableName: table.name || "",
        guests: previous?.guests || 1,
        waiter: previous?.waiter || null,
        // A table nobody is serving yet goes to the waiter who took this order.
        waiterName: previous?.waiterName || (normalizeRole(req.user?.role) === ROLES.WAITER ? by : ""),
        orderType,
        isEvent: !!previous?.isEvent,
        ...(happyHourOff && { happyHourOff }),
        status: "cooking",
        items,
        notes,
        qrRequestNo: request.requestNo,
        // What the guest typed on the phone: Make Bill fills these in.
        ...(request.customerName && { qrCustomerName: request.customerName }),
        ...(request.customerPhone && { qrCustomerPhone: request.customerPhone }),
        kotPrinted: true,
        ...calculateTotals(items),
        startedAt: new Date(),
        editLog: [{ at: new Date(), by, source: "system", summary: `Ordered by the customer (${request.via.toUpperCase()}) ${request.requestNo}` }],
      }],
      { session }
    );
    await KitchenTicket.create(
      [{
        ticketNo: kitchenNo,
        order: orderId,
        table: table._id,
        tableCode: table.code || "",
        tableName: table.name || "",
        area: table.area || "",
        orderType,
        status: "cooking",
        items: kitchenLines,
        sentAt: new Date(),
        sentByName: by,
      }],
      { session }
    );
  });

  // The order exists now. Nothing below may report the acceptance as failed.
  try {
    await rebalanceHappyHour(req, { tableId: table._id, orderId, totalsOf: calculateTotals });
    await recalculateTableTotals(table._id);
    const order = await Order.findById(orderId);
    await recordAutoConsumption({ order, sentItems: order.items.map((item) => item.toObject()), req });
  } catch (error) {
    console.error("[qr] follow-up after accepting", request.requestNo, "failed:", error.message);
  }
  await syncOrderTicketsQuietly(req, orderId, { meta: { source: "qr" } });
  publish(keyOf(req));
  return { orderId: String(orderId), orderNo, requestNo: request.requestNo };
}

const present = (doc) => ({
  id: String(doc._id),
  requestNo: doc.requestNo,
  status: doc.status,
  via: doc.via,
  table: String(doc.table),
  tableCode: doc.tableCode,
  tableName: doc.tableName,
  customerName: doc.customerName,
  customerPhone: doc.customerPhone,
  notes: doc.notes,
  items: doc.items.map((i) => ({ menuItem: String(i.menuItem), name: i.name, rateLabel: i.rateLabel, quantity: i.quantity, unitPrice: i.unitPrice, notes: i.notes })),
  estimate: doc.estimate,
  payment: doc.payment,
  order: doc.order ? String(doc.order) : null,
  orderNo: doc.orderNo || "",
  rejectReason: doc.rejectReason,
  respondedBy: doc.respondedBy,
  respondedAt: doc.respondedAt,
  createdAt: doc.createdAt,
});

const listPending = catchAsync(async (req, res) => {
  await expireOld();
  const rows = await QrOrder.find({ status: "new" }).sort({ createdAt: 1 }).limit(50).lean();
  // A waiter is alerted about their own tables (utils/tableWaiters.js).
  const body = { success: true, status: 200, data: (await requestsForUser(req, rows)).map(present) };
  // The phone app also rings for orders that went to the kitchen by themselves (auto accept), which
  // are never "new". Asked for with ?auto=1, so the web's answer is unchanged.
  if (req.query.auto === "1") {
    const recent = await QrOrder.find({ status: "accepted", respondedBy: "QR auto-accept", createdAt: { $gt: new Date(Date.now() - 10 * 60000) } })
      .sort({ createdAt: 1 })
      .limit(50)
      .lean();
    body.autoAccepted = (await requestsForUser(req, recent)).map(present);
  }
  res.status(200).json(body);
});

const listRequests = catchAsync(async (req, res) => {
  await expireOld();
  const hours = Math.min(24 * 31, Math.max(1, Number(req.query.hours) || 24));
  const filter = { createdAt: { $gte: new Date(Date.now() - hours * 3600000) } };
  if (["new", "accepted", "rejected", "cancelled", "expired"].includes(req.query.status)) filter.status = req.query.status;
  const rows = await QrOrder.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  // Requests accepted before the order number was kept on them.
  const unnumbered = rows.filter((row) => row.order && !row.orderNo);
  if (unnumbered.length) {
    const orders = await Order.find({ _id: { $in: unnumbered.map((row) => row.order) } }).select("orderNo").lean();
    const numbers = new Map(orders.map((order) => [String(order._id), order.orderNo]));
    unnumbered.forEach((row) => { row.orderNo = numbers.get(String(row.order)) || ""; });
  }
  res.status(200).json({ success: true, status: 200, data: rows.map(present) });
});

const accept = catchAsync(async (req, res) => {
  if (!isId(req.params.id)) throw new ErrorHandler("Invalid order request", 400);
  const data = await acceptRequest(req, req.params.id, req.user?.name || "");
  const taken = await QrOrder.findById(req.params.id).lean();
  if (taken) pushOrderHandled(req, taken, `taken by ${req.user?.name || "a team member"}`);
  res.status(200).json({ success: true, status: 200, message: `${data.requestNo} sent to the kitchen`, data });
});

const reject = catchAsync(async (req, res) => {
  if (!isId(req.params.id)) throw new ErrorHandler("Invalid order request", 400);
  const reason = text(req.body?.reason, 200);
  if (!reason) throw new ErrorHandler("Give the customer a reason", 400);
  const doc = await QrOrder.findOneAndUpdate(
    { _id: req.params.id, status: "new" },
    { $set: { status: "rejected", rejectReason: reason, respondedAt: new Date(), respondedBy: req.user?.name || "" } },
    { new: true }
  ).lean();
  if (!doc) throw new ErrorHandler("This order was already handled", 409);
  publish(keyOf(req));
  pushOrderHandled(req, doc, `rejected by ${req.user?.name || "a team member"}`);
  res.status(200).json({ success: true, status: 200, message: `${doc.requestNo} rejected`, data: present(doc) });
});

module.exports = { acceptRequest, expireOld, present, listPending, listRequests, accept, reject };
