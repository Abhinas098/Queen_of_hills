// The bridge between a Dyno (Swiggy / Zomato) order and the online order system.
//
//   Dyno pushes an order  ──▶ linkOnlineOrder()   creates the online Order that rings in the alert
//   the platform cancels  ──▶ cancelPosOrder()    cancels that Order
//   the platform rider took it ──▶ completePosOrder()  marks it out for delivery (billing stays with staff)
//
// Accept / reject / ready go the other way, from controller/onlineOrderController.js through
// dynoService.queueAction. Prices are never taken from the platform: lines are priced from the POS menu.
const Order = require("../../models/Order");
const KitchenTicket = require("../../models/KitchenTicket");
const { cancelTickets } = require("../../utils/ticketDocuments");
const PosTransaction = require("../../models/PosTransaction");
const AggregatorOrder = require("../../models/AggregatorOrder");
const AggregatorConnection = require("../../models/AggregatorConnection");
const { voidAutoConsumption } = require("../../utils/autoPortionConsumption");
const { createOnlineOrder } = require("../../utils/onlineOrderCore");
const { dynoLog } = require("./dynoLog");

const PLATFORM = {
  zomato: { label: "Zomato", prefix: "ZOM", code: "ZOMATO" },
  swiggy: { label: "Swiggy", prefix: "SWG", code: "SWIGGY" },
};

// Creates the online order for a new platform order. Safe to call again: the order is found by
// (platform, order id) and linked, never created twice.
async function linkOnlineOrder(aggOrder) {
  if (aggOrder.erpOrder) return aggOrder;
  const platform = PLATFORM[aggOrder.vendor];
  const items = (aggOrder.itemsPreview || []).map((i) => ({ name: i.name, quantity: i.quantity }));
  // Nothing readable in the payload: still ring, with a single line staff must replace.
  if (!items.length) items.push({ name: `${platform.label} order #${aggOrder.externalId} (items not read)`, quantity: 1 });

  const outlet = await outletLabel(aggOrder);
  const { order } = await createOnlineOrder(
    {
      source: platform.label,
      externalId: aggOrder.externalId,
      fulfilment: "delivery",
      // Zomato and Swiggy collect the money (even cash on delivery) and pay it out to the restaurant.
      paymentMode: "prepaid",
      instructions: outlet ? `Outlet: ${outlet}` : "",
      items,
    },
    { aggregatorOrderId: aggOrder._id, vendor: aggOrder.vendor }
  );
  aggOrder.erpOrder = order._id;
  await AggregatorOrder.updateOne({ _id: aggOrder._id }, { $set: { erpOrder: order._id } });
  dynoLog("info", "online-order-created", { vendor: aggOrder.vendor, order: aggOrder.externalId, no: order.orderNo });
  return aggOrder;
}

async function outletLabel(aggOrder) {
  const connection = await AggregatorConnection.findById(aggOrder.connection).select("outlets").lean();
  return connection?.outlets?.find((o) => o.vendor === aggOrder.vendor && o.resId === aggOrder.resId)?.label || "";
}

const isBilled = (orderId) => PosTransaction.exists({ $or: [{ order: orderId }, { orders: orderId }], status: { $ne: "void" } });

// The platform cancelled or rejected the order. Same effect as "Cancel KOT" for an order in the kitchen;
// an order still waiting in the alert just stops ringing. A billed or closed order is left alone and
// flagged for staff. Returns a message for staff, or "".
async function cancelPosOrder(aggOrder, reason) {
  if (!aggOrder.erpOrder) return "";
  const order = await Order.findById(aggOrder.erpOrder);
  if (!order || order.status === "cancelled") return "";
  if (order.status === "completed" || (await isBilled(order._id))) {
    return `${reason} after the POS order was closed. Review order ${order.orderNo}.`;
  }

  const by = PLATFORM[aggOrder.vendor].label;
  const wasWaiting = order.online?.status === "new";
  order.status = "cancelled";
  order.cancelRemark = reason;
  order.cancelledAt = new Date();
  order.cancelledBy = by;
  order.closedAt = new Date();
  if (order.online) {
    if (wasWaiting) {
      order.online.status = "cancelled";
      order.online.respondedAt = new Date();
      order.online.respondedBy = by;
    }
  }
  order.editLog.push({ at: new Date(), by, source: "system", summary: `Order cancelled — ${reason}` });
  await order.save();
  await KitchenTicket.deleteMany({ order: order._id });
  await cancelTickets([order._id], reason, by);
  await voidAutoConsumption(order._id);
  return wasWaiting ? "" : `${reason}. Tell the kitchen to stop ${order.orderNo}.`;
}

// The platform's rider has the food. The order is NOT closed here: it still has to be billed, so it only
// moves to "out for delivery". An order still waiting in the alert is left ringing, because staff have
// not seen it yet.
async function completePosOrder(aggOrder) {
  if (!aggOrder.erpOrder) return;
  const order = await Order.findById(aggOrder.erpOrder);
  if (!order || order.online?.status !== "accepted" || ["completed", "cancelled"].includes(order.status)) return;
  if (order.online.dispatchedAt) return;
  order.online.dispatchedAt = new Date();
  if (!["ready", "served"].includes(order.status)) order.status = "ready";
  await KitchenTicket.updateMany({ order: order._id, status: "cooking" }, { $set: { status: "ready" } });
  order.editLog.push({ at: new Date(), by: PLATFORM[aggOrder.vendor].label, source: "system", summary: "Picked up by the platform's delivery partner" });
  await order.save();
}

module.exports = { PLATFORM, linkOnlineOrder, cancelPosOrder, completePosOrder };
