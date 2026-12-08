// "Food is ready" on the phones of the table's waiters. A table with none falls back to the waiter on
// the order; with neither, nobody is pushed. Never throws: callers do not wait for it.
const Order = require("../models/Order");
const { sendPush } = require("./pushNotifier");
const { activeWaiters, onDutyByTable, isSamePerson } = require("./tableWaiters");

async function pushFoodReady(req, ticket) {
  try {
    const tableId = ticket.table?._id || ticket.table;
    if (!tableId) return;
    let waiters = (await onDutyByTable([tableId])).get(String(tableId));
    if (!waiters) {
      const order = await Order.findById(ticket.order?._id || ticket.order).select("waiter").lean();
      waiters = order?.waiter ? (await activeWaiters()).filter((waiter) => String(waiter._id) === String(order.waiter)) : [];
    }
    if (!waiters.length) return;
    const items = (ticket.items || []).filter((item) => !item.cancelled).map((item) => `${item.quantity} x ${item.name}`);
    await sendPush({
      conn: req.tenantDB || null,
      tenant: req.tenant || null,
      type: "food-ready",
      title: `${ticket.tableName}: food is ready`,
      body: items.join(", ").slice(0, 180),
      notificationId: `ready-${ticket._id}`,
      only: (user) => waiters.some((waiter) => isSamePerson(waiter, user)),
    });
  } catch (error) {
    console.error("[push] food ready:", error.message);
  }
}

module.exports = { pushFoodReady };
