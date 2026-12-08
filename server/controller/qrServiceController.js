// "Call waiter", "ask for the bill" and short messages from a table's ordering page.
const QrServiceRequest = require("../models/QrServiceRequest");
const QrOrder = require("../models/QrOrder");
const QrReview = require("../models/QrReview");
const RestaurantTable = require("../models/RestaurantTable");
const Order = require("../models/Order");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { publish, keyOf } = require("../utils/liveEvents");
const { text, isId } = require("../utils/qrOrderCore");
const { pushNewCall, pushCallTaken } = require("../utils/qrPush");
const { requestsForUser } = require("../utils/tableWaiters");

const OPEN_HOURS = 6;
const MAX_MESSAGES_WAITING = 3;
const PAY_BY = ["cash", "card", "upi"];
const DONE_TEXT = { waiter: "A team member is on the way", bill: "Your bill is being arranged", message: "Message sent to our team" };

const present = (doc) => ({
  id: String(doc._id),
  type: doc.type,
  status: doc.status,
  table: String(doc.table),
  tableName: doc.tableName,
  message: doc.message,
  customerName: doc.customerName,
  payBy: doc.payBy || "",
  createdAt: doc.createdAt,
  respondedBy: doc.respondedBy,
});

const closed = (status, by) => ({ $set: { status, respondedAt: new Date(), respondedBy: by }, $unset: { openKey: 1 } });

const openOrdersAt = (tableId) => Order.exists({ table: tableId, status: { $nin: ["completed", "cancelled"] } });

// Old calls lapse, and a bill call is finished with once the table has nothing left to pay.
async function tidy() {
  await QrServiceRequest.updateMany({ status: "new", createdAt: { $lt: new Date(Date.now() - OPEN_HOURS * 3600000) } }, closed("expired", ""));
  const bills = await QrServiceRequest.find({ status: "new", type: "bill" }).select("table").lean();
  for (const bill of bills) {
    if (!(await openOrdersAt(bill.table))) await QrServiceRequest.updateOne({ _id: bill._id, status: "new" }, closed("done", "Bill settled"));
  }
}

// ── Customer ─────────────────────────────────────────────────────────────────

async function createRequest(req, deviceKey) {
  const type = String(req.body?.type || "");
  if (!DONE_TEXT[type]) throw new ErrorHandler("Please reload the page", 400);
  const message = text(req.body?.message, 300);
  if (type === "message" && message.length < 2) throw new ErrorHandler("Please type your message", 400);

  await tidy();
  if (type === "bill" && !(await openOrdersAt(req.table._id))) {
    throw new ErrorHandler("There is nothing to bill at this table yet", 409);
  }
  const openKey = type === "message" ? undefined : `${req.table._id}:${type}`;
  const payBy = type === "bill" && PAY_BY.includes(req.body?.payBy) ? req.body.payBy : "";
  if (openKey) {
    const existing = await QrServiceRequest.findOne({ openKey }).lean();
    if (existing) {
      if (!payBy || existing.payBy === payBy) return { doc: existing, repeat: true };
      // The guest changed how they want to pay.
      await QrServiceRequest.updateOne({ _id: existing._id }, { $set: { payBy } });
      publish(keyOf(req));
      return { doc: { ...existing, payBy }, repeat: true };
    }
  } else if ((await QrServiceRequest.countDocuments({ table: req.table._id, deviceKey, type, status: "new" })) >= MAX_MESSAGES_WAITING) {
    throw new ErrorHandler("Our team has your earlier messages. Please give us a moment.", 429);
  }
  try {
    const doc = await QrServiceRequest.create({
      table: req.table._id,
      tableName: req.table.name,
      type,
      message,
      payBy,
      customerName: text(req.body?.customerName, 60),
      deviceKey,
      ...(openKey && { openKey }),
    });
    publish(keyOf(req));
    pushNewCall(req, doc);
    return { doc, repeat: false };
  } catch (error) {
    if (error.code !== 11000) throw error;
    return { doc: await QrServiceRequest.findOne({ openKey }).lean(), repeat: true };
  }
}

/** What one phone shows: the table's open calls, and this phone's own recent requests. */
async function serviceView(req, deviceKey, since) {
  await tidy();
  const [open, mine] = await Promise.all([
    QrServiceRequest.find({ table: req.table._id, status: "new", type: { $in: ["waiter", "bill"] } }).select("type payBy").lean(),
    QrServiceRequest.find({ table: req.table._id, deviceKey, createdAt: { $gte: since || new Date(Date.now() - OPEN_HOURS * 3600000) } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);
  return {
    waiter: open.some((r) => r.type === "waiter"),
    bill: open.some((r) => r.type === "bill"),
    billPayBy: open.find((r) => r.type === "bill")?.payBy || "",
    mine: mine.map((r) => ({
      id: String(r._id),
      type: r.type,
      message: r.message,
      status: r.status,
      createdAt: r.createdAt,
      // Who is coming: the first name only.
      ...(r.status === "done" && r.respondedBy && r.respondedBy !== "Bill settled" && { by: String(r.respondedBy).split(" ")[0] }),
    })),
  };
}

// ── Staff ────────────────────────────────────────────────────────────────────

const listPending = catchAsync(async (req, res) => {
  await tidy();
  const open = await QrServiceRequest.find({ status: "new" }).sort({ createdAt: 1 }).limit(100).lean();
  const rows = await requestsForUser(req, open);
  // A bill call for a table whose final bill is printed is a call to collect the money.
  const billTables = rows.filter((r) => r.type === "bill").map((r) => r.table);
  const printed = new Set(
    billTables.length ? (await RestaurantTable.find({ _id: { $in: billTables }, billPrinted: true }).select("_id").lean()).map((t) => String(t._id)) : [],
  );
  res.status(200).json({ success: true, status: 200, data: rows.map((r) => ({ ...present(r), billPrinted: r.type === "bill" && printed.has(String(r.table)) })) });
});

const markDone = catchAsync(async (req, res) => {
  if (!isId(req.params.id)) throw new ErrorHandler("Request not found", 404);
  const doc = await QrServiceRequest.findOneAndUpdate({ _id: req.params.id, status: "new" }, closed("done", req.user?.name || ""), { new: true }).lean();
  if (!doc) throw new ErrorHandler("This request was already handled", 409);
  publish(keyOf(req));
  pushCallTaken(req, doc, req.user?.name || "");
  res.status(200).json({ success: true, status: 200, message: `Table ${doc.tableName} done`, data: present(doc) });
});

// What the guests of these orders have said about paying: their choice on the bill call, and any UPI
// reference they sent. For the payment screen; it settles nothing.
const paymentNote = catchAsync(async (req, res) => {
  const ids = String(req.query.orderIds || "").split(",").filter(isId).slice(0, 50);
  const orders = ids.length ? await Order.find({ _id: { $in: ids }, status: { $nin: ["completed", "cancelled"] } }).select("table createdAt splitFrom").lean() : [];
  if (!orders.length) return res.status(200).json({ success: true, status: 200, data: null });

  // Only what was said since this sitting began.
  const since = new Date(Math.min(...orders.map((o) => new Date(o.createdAt).getTime())));
  const orderIds = orders.flatMap((o) => [o._id, o.splitFrom]).filter(Boolean);
  const [call, claims] = await Promise.all([
    QrServiceRequest.findOne({ table: { $in: orders.map((o) => o.table).filter(Boolean) }, type: "bill", payBy: { $in: PAY_BY }, createdAt: { $gte: since } })
      .sort({ createdAt: -1 })
      .lean(),
    QrOrder.find({ order: { $in: orderIds }, "payment.upiRef": { $nin: ["", null] } })
      .select("requestNo customerName payment")
      .sort({ "payment.claimedAt": -1 })
      .lean(),
  ]);
  res.status(200).json({
    success: true,
    status: 200,
    data: {
      payBy: call?.payBy || "",
      tableName: call?.tableName || "",
      upiClaims: claims.map((c) => ({ requestNo: c.requestNo, customerName: c.customerName, upiRef: c.payment.upiRef, claimedAt: c.payment.claimedAt })),
    },
  });
});

// What guests said about their visits, newest first, with the average of all of them.
const listReviews = catchAsync(async (req, res) => {
  const [rows, totals] = await Promise.all([
    QrReview.find().sort({ createdAt: -1 }).limit(100).select("-deviceKey -sitting -__v").lean(),
    QrReview.aggregate([{ $group: { _id: null, count: { $sum: 1 }, average: { $avg: "$stars" } } }]),
  ]);
  res.status(200).json({
    success: true,
    status: 200,
    data: {
      count: totals[0]?.count || 0,
      average: Math.round((totals[0]?.average || 0) * 10) / 10,
      reviews: rows.map((r) => ({ id: String(r._id), tableName: r.tableName, billNo: r.billNo, name: r.name, stars: r.stars, comment: r.comment, createdAt: r.createdAt })),
    },
  });
});

module.exports = { createRequest, serviceView, DONE_TEXT, listPending, markDone, paymentNote, listReviews };
