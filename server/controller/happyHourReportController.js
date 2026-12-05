// Happy Hour report: every offer line on finalised restaurant bills of a business-date range.
// Read-only. A line's offer name, normal price and charged price are the values stored on the bill,
// so editing or deleting an offer later does not change the report.
const PosTransaction = require("../models/PosTransaction");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

const money = (value) => Math.round(value * 100) / 100;

// The bill's own item snapshot, or else the items of its orders. Bills without a snapshot can share
// orders (each leg of a "by people" split), so an order's lines are counted only once.
function billLines(tx, countedOrders) {
  if (tx.items?.length) return tx.items;

  const orders = (tx.orders?.length ? tx.orders : [tx.order]).filter(Boolean);
  return orders.flatMap((order) => {
    const id = String(order._id);
    if (countedOrders.has(id)) return [];
    countedOrders.add(id);
    return (order.items || []).map((item) => ({ ...item, _orderType: order.orderType }));
  });
}

function buildHappyHourReport(transactions) {
  const countedOrders = new Set();
  const rows = [];

  for (const tx of transactions) {
    for (const line of billLines(tx, countedOrders)) {
      if (line.status === "cancelled" || !line.happyHourOffers?.length) continue;

      const quantity = Number(line.quantity) || 0;
      const normalRate = Number(line.regularPrice) || 0;
      const rate = Number(line.unitPrice) || 0;

      rows.push({
        id: `${tx._id}-${rows.length}`,
        businessDate: tx.businessDate || "",
        billNo: tx.billNo || tx.invoiceNumber || "",
        orderType: line._orderType || tx.order?.orderType || "",
        item: line.rateLabel ? `${line.name} (${line.rateLabel})` : line.name,
        // "(Grace)": the offer applied after its time had ended, within the grace time.
        offer: line.happyHourOffers.map((o) => (o.grace ? `${o.name} (Grace)` : o.name)).join(" + "),
        quantity,
        normalRate,
        rate,
        normalAmount: money(normalRate * quantity),
        amount: money(rate * quantity),
        saved: money(Math.max(0, normalRate - rate) * quantity),
      });
    }
  }

  const sumInto = (target, row) => {
    target.quantity = money(target.quantity + row.quantity);
    target.normalAmount = money(target.normalAmount + row.normalAmount);
    target.amount = money(target.amount + row.amount);
    target.saved = money(target.saved + row.saved);
    return target;
  };
  const empty = () => ({ quantity: 0, normalAmount: 0, amount: 0, saved: 0 });

  // Two offers on one line cannot be split apart, so they are summarised together.
  const byOffer = new Map();
  const totals = empty();
  for (const row of rows) {
    if (!byOffer.has(row.offer)) byOffer.set(row.offer, { offer: row.offer, ...empty() });
    sumInto(byOffer.get(row.offer), row);
    sumInto(totals, row);
  }

  return { rows, offers: [...byOffer.values()].sort((a, b) => b.saved - a.saved), totals };
}

const getHappyHourReport = catchAsync(async (req, res, next) => {
  const { dateFrom, dateTo } = req.query;
  const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
  if (!isDate(dateFrom) || !isDate(dateTo)) return next(new ErrorHandler("Select a from and to date", 400));

  const transactions = await PosTransaction.find({
    status: { $ne: "void" },
    // Printed-but-unpaid placeholders are not sales yet.
    isProvisional: { $ne: true },
    provisionalSplit: { $ne: true },
    businessDate: { $gte: dateFrom, $lte: dateTo },
  })
    .populate("order", "orderType items")
    .populate("orders", "orderType items")
    .sort({ businessDate: -1, createdAt: -1 })
    .lean();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Happy Hour report fetched successfully",
    data: buildHappyHourReport(transactions),
  });
});

module.exports = { getHappyHourReport, buildHappyHourReport };
