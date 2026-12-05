// The "Cloud Webhook" endpoints Dyno APIs 2.0.20 calls. Paths, bodies and replies follow the
// webhook documentation built into Dyno and its sample server (github.com/dynoapis/dams).
const catchAsync = require("../middlewares/catchAyncError");
const AggregatorConnection = require("../models/AggregatorConnection");
const { ingestOrders, actionsForPoll, recordActionResult, historyForPoll, applyHistory } = require("../integrations/dyno/dynoService");
const { dynoLog } = require("../integrations/dyno/dynoLog");

const cleanResId = (value) => (/^[A-Za-z0-9_-]{1,40}$/.test(value || "") ? value : null);

// POST /orders — 2xx tells Dyno the batch is stored; anything else makes it send the batch again.
const receiveOrders = catchAsync(async (req, res) => {
  const orders = req.body?.orders;
  // A refused batch is retried forever, so the limit is far above anything one outlet group sends.
  if (!Array.isArray(orders) || orders.length > 1000) {
    return res.status(400).json({ status: 400, message: "Body must contain an orders list" });
  }
  res.status(200).json(await ingestOrders(req.dynoConnection, orders));
});

// GET /:resId/orders/status — what Dyno should do next for this outlet.
const pollActions = catchAsync(async (req, res) => {
  const resId = cleanResId(req.params.resId);
  if (!resId) return res.status(400).json({ status: 400, message: "Invalid restaurant id" });

  const connection = req.dynoConnection;
  await AggregatorConnection.updateOne({ _id: connection._id, "outlets.resId": resId }, { $set: { "outlets.$.lastPollAt": new Date() } });
  const orders = await actionsForPoll(connection, resId);
  const orderHistory = await historyForPoll(connection, resId);
  res.status(200).json({ orderHistory, orders });
});

// POST /orders/:orderId/status — Dyno insists the reply echoes its statusCode.
const receiveActionResult = catchAsync(async (req, res) => {
  const statusCode = Number(req.body?.statusCode);
  if (!Number.isInteger(statusCode)) return res.status(400).json({ status: 400, message: "statusCode is required" });
  const matched = await recordActionResult(req.dynoConnection, String(req.params.orderId), statusCode, req.body.statusResponse);
  res.status(200).json({ status: statusCode, message: matched ? "Recorded" : "No matching action" });
});

// POST /:resId/orders/history
const receiveHistory = catchAsync(async (req, res) => {
  const resId = cleanResId(req.params.resId);
  if (!resId) return res.status(400).json({ status: 400, message: "Invalid restaurant id" });
  await applyHistory(req.dynoConnection, resId, req.body?.statusResponse);
  res.status(200).json({ status: 200, message: "Order History Status Updated Successfully" });
});

// GET /:resId/items — stock sync is not part of this integration, so there is never anything to do.
const itemActions = (req, res) => {
  res.status(200).json({ getAllItems: false, restaurantId: String(req.params.resId), categories: [], items: [] });
};

// POST /errors — Dyno's sample server accepts an access token here. It is dropped unread.
const receiveError = catchAsync(async (req, res) => {
  const message = String(req.body?.errorMessage || "Unknown error")
    .replace(/[A-Za-z0-9_\-.=+/]{24,}/g, "[removed]")
    .slice(0, 200);
  await AggregatorConnection.updateOne({ _id: req.dynoConnection._id }, { $set: { lastError: message, lastErrorAt: new Date() } });
  dynoLog("warn", "dyno-error-reported", { outlet: cleanResId(req.body?.resId) });
  res.status(200).json({ status: true, message: "Inserted Successfully!" });
});

module.exports = { receiveOrders, pollActions, receiveActionResult, receiveHistory, itemActions, receiveError };
