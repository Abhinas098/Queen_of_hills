const Order = require("../models/Order");

// A bill printed from the POS (Print Final Bill / Split Bill Print All) whose order is still open.
// It must be paid from the POS: collecting it elsewhere leaves the order open and the table occupied.
// Once the order is closed or cancelled, the bill can be settled from the register again.

const isPrintedUnpaid = (tx) => !!(tx.isProvisional || tx.provisionalSplit) && tx.paymentMethod === "btc";

const orderIdsOf = (tx) =>
  (tx.orders?.length ? tx.orders : [tx.order])
    .map((order) => String(order?._id || order || ""))
    .filter(Boolean);

// Returns the ids (as strings) of the given transactions that are still held by the POS.
// `OrderModel` is for jobs that run outside a request and open the tenant connection themselves.
async function findPosHeldBillIds(transactions, OrderModel = Order) {
  const pending = transactions.filter(isPrintedUnpaid);
  if (!pending.length) return new Set();
  const openIds = await OrderModel.find({
    _id: { $in: [...new Set(pending.flatMap(orderIdsOf))] },
    status: { $nin: ["completed", "cancelled"] },
  }).distinct("_id");
  const open = new Set(openIds.map(String));
  return new Set(pending.filter((tx) => orderIdsOf(tx).some((id) => open.has(id))).map((tx) => String(tx._id)));
}

const isPosHeldBill = async (tx) => (await findPosHeldBillIds([tx])).size > 0;

const POS_HELD_MESSAGE = "This bill is still open on the POS. Collect the payment from the table so it gets cleared.";

// Sales reports leave out a bill that is printed but still unpaid on the POS: nothing is sold yet.
async function withoutPosHeldBills(transactions, OrderModel) {
  const held = await findPosHeldBillIds(transactions, OrderModel);
  return held.size ? transactions.filter((tx) => !held.has(String(tx._id))) : transactions;
}

module.exports = { withoutPosHeldBills, findPosHeldBillIds, isPosHeldBill, POS_HELD_MESSAGE };
