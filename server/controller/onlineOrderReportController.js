const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const Order = require("../models/Order");
const PosTransaction = require("../models/PosTransaction");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");

// Online Orders Report (2026-12-02): how the restaurant did on Zomato, Swiggy and its other online sources,
// for a date range (by the day the order arrived). Money comes from the bills (PosTransaction), so it matches
// the Billing Register; counts come from the orders themselves, so rejected and unanswered orders are in too.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const avg = (sum, count) => (count ? sum / count : 0);
const ROW_LIMIT = 2000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const istDayKey = (date) => new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

function outcomeOf(order) {
  const status = order.online?.status;
  if (status === "new") return "waiting";
  if (status === "rejected") return "rejected";
  if (status === "expired") return "expired";
  if (status === "cancelled") return "cancelled by platform";
  if (order.status === "completed") return "billed";
  if (order.status === "cancelled") return "cancelled after accept";
  return "in progress";
}

const getOnlineOrdersReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, source } = req.query;
  if (!DATE.test(String(dateFrom || "")) || !DATE.test(String(dateTo || ""))) throw new ErrorHandler("dateFrom and dateTo are required (YYYY-MM-DD)", 400);
  const from = istDayStart(dateFrom);
  const to = istDayEnd(dateTo);
  if (!(from <= to)) throw new ErrorHandler("The start date is after the end date", 400);
  if ((to - from) / 86400000 > 400) throw new ErrorHandler("Choose a range of at most 400 days", 400);

  const filter = { "online.isTest": { $ne: true }, "online.receivedAt": { $gte: from, $lte: to } };
  if (source && source !== "all") filter["online.source"] = String(source).slice(0, 40);

  const orders = await Order.find(filter)
    .select("orderNo status items totalAmount online createdAt")
    .sort({ "online.receivedAt": -1 })
    .limit(5000)
    .lean();

  const ids = orders.map((o) => o._id);
  const txs = ids.length
    ? await PosTransaction.find({ $or: [{ order: { $in: ids } }, { orders: { $in: ids } }], status: { $ne: "void" } })
        .select("order orders billNo subtotal taxAmount totalPaid paymentMethod taxPaidByPlatform")
        .lean()
    : [];
  const txByOrder = new Map();
  txs.forEach((tx) => [tx.order, ...(tx.orders || [])].filter(Boolean).forEach((id) => txByOrder.set(String(id), tx)));

  const sources = new Map();
  const bucket = (name) => {
    if (!sources.has(name)) {
      sources.set(name, {
        source: name, received: 0, accepted: 0, rejected: 0, expired: 0, cancelledByPlatform: 0, cancelledAfterAccept: 0, billed: 0, inProgress: 0,
        responseSeconds: 0, responded: 0, prepMinutes: 0, prepCount: 0, itemsValue: 0, taxCollected: 0, billedTotal: 0, taxPaidByPlatformBills: 0,
      });
    }
    return sources.get(name);
  };
  const payments = {};
  const rejectReasons = {};
  const items = new Map();
  const rows = [];
  const days = new Map();

  for (const order of orders) {
    const b = bucket(order.online.source || "Online");
    const outcome = outcomeOf(order);
    b.received += 1;
    if (order.online.status === "accepted") b.accepted += 1;
    if (order.online.status === "rejected") b.rejected += 1;
    if (order.online.status === "expired") b.expired += 1;
    if (order.online.status === "cancelled") b.cancelledByPlatform += 1;
    if (outcome === "cancelled after accept") b.cancelledAfterAccept += 1;
    if (outcome === "in progress") b.inProgress += 1;

    if (["accepted", "rejected"].includes(order.online.status) && order.online.respondedAt) {
      b.responseSeconds += Math.max(0, (new Date(order.online.respondedAt) - new Date(order.online.receivedAt)) / 1000);
      b.responded += 1;
    }
    if (order.online.status === "accepted" && order.online.prepMinutes) {
      b.prepMinutes += order.online.prepMinutes;
      b.prepCount += 1;
    }
    if (order.online.status === "rejected") {
      const reason = order.online.rejectReason || "Rejected by restaurant";
      rejectReasons[reason] = (rejectReasons[reason] || 0) + 1;
    }

    const tx = txByOrder.get(String(order._id));
    const day = days.get(istDayKey(order.online.receivedAt)) || { date: istDayKey(order.online.receivedAt), received: 0, accepted: 0, billed: 0, billedTotal: 0 };
    day.received += 1;
    if (order.online.status === "accepted") day.accepted += 1;
    if (tx) { day.billed += 1; day.billedTotal += Number(tx.totalPaid) || 0; }
    days.set(day.date, day);
    if (tx) {
      b.billed += 1;
      b.itemsValue += Number(tx.subtotal) || 0;
      b.taxCollected += Number(tx.taxAmount) || 0;
      b.billedTotal += Number(tx.totalPaid) || 0;
      if (tx.taxPaidByPlatform) b.taxPaidByPlatformBills += 1;
      payments[tx.paymentMethod] = round2((payments[tx.paymentMethod] || 0) + (Number(tx.totalPaid) || 0));
    }
    if (order.online.status === "accepted" && order.status !== "cancelled") {
      (order.items || []).filter((i) => i.status !== "cancelled").forEach((i) => {
        const entry = items.get(i.name) || { name: i.name, quantity: 0, value: 0 };
        entry.quantity += i.quantity;
        entry.value += i.quantity * i.unitPrice;
        items.set(i.name, entry);
      });
    }

    if (rows.length < ROW_LIMIT) {
      rows.push({
        id: String(order._id),
        receivedAt: order.online.receivedAt,
        orderNo: order.orderNo,
        source: order.online.source,
        externalId: order.online.externalId || "",
        outcome,
        customer: order.online.customerName || "",
        itemCount: (order.items || []).filter((i) => i.status !== "cancelled").reduce((s, i) => s + i.quantity, 0),
        total: round2(order.totalAmount),
        billNo: tx?.billNo || "",
        billTotal: tx ? round2(tx.totalPaid) : null,
        paymentMethod: tx?.paymentMethod || "",
        responseSeconds: order.online.respondedAt ? Math.round((new Date(order.online.respondedAt) - new Date(order.online.receivedAt)) / 1000) : null,
        reason: order.online.rejectReason || (order.status === "cancelled" ? order.cancelRemark || "" : ""),
      });
    }
  }

  const bySource = [...sources.values()]
    .map((b) => ({
      ...b,
      acceptanceRate: b.received ? Math.round((b.accepted / b.received) * 1000) / 10 : 0,
      avgResponseSeconds: Math.round(avg(b.responseSeconds, b.responded)),
      avgPrepMinutes: Math.round(avg(b.prepMinutes, b.prepCount)),
      itemsValue: round2(b.itemsValue),
      taxCollected: round2(b.taxCollected),
      billedTotal: round2(b.billedTotal),
    }))
    .sort((a, b) => b.received - a.received);
  const sum = (key) => bySource.reduce((s, b) => s + b[key], 0);
  const received = sum("received");
  const accepted = sum("accepted");
  const responded = [...sources.values()].reduce((s, b) => s + b.responded, 0);
  const respondedSeconds = [...sources.values()].reduce((s, b) => s + b.responseSeconds, 0);

  res.status(200).json({
    success: true,
    status: 200,
    data: {
      truncated: orders.length >= 5000,
      rowsTruncated: orders.length > ROW_LIMIT,
      byDay: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => ({ ...d, billedTotal: round2(d.billedTotal) })),
      summary: {
        received, accepted, rejected: sum("rejected"), expired: sum("expired"), cancelledByPlatform: sum("cancelledByPlatform"),
        cancelledAfterAccept: sum("cancelledAfterAccept"), billed: sum("billed"), inProgress: sum("inProgress"),
        acceptanceRate: received ? Math.round((accepted / received) * 1000) / 10 : 0,
        avgResponseSeconds: Math.round(avg(respondedSeconds, responded)),
        itemsValue: round2(sum("itemsValue")), taxCollected: round2(sum("taxCollected")), billedTotal: round2(sum("billedTotal")),
      },
      bySource,
      payments,
      rejectReasons: Object.entries(rejectReasons).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
      topItems: [...items.values()].map((i) => ({ ...i, value: round2(i.value) })).sort((a, b) => b.quantity - a.quantity).slice(0, 10),
      rows,
    },
  });
});

module.exports = { getOnlineOrdersReport };
