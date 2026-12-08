// The admin "Verify" action (Tenant.billVerifyEnabled): permanently deletes one restaurant bill with
// its orders, kitchen tickets and KOT / BOT documents, and closes the number gaps it leaves (see
// closeNumberGaps.js) so no deleted bill is visible anywhere afterwards — no verification log is
// kept (client requirement, 2026-12-08, superseding the earlier keep-the-audit design). Records are
// found only through their stored references. A bill that other books depend on is refused, and an
// order shared with another bill is left alone.
const PosTransaction = require("../models/PosTransaction");
const Order = require("../models/Order");
const KitchenTicket = require("../models/KitchenTicket");
const OrderTicket = require("../models/OrderTicket");
const CustomerAccount = require("../models/CustomerAccount");
const EinvoiceRecord = require("../models/EinvoiceRecord");
const HotelTransaction = require("../models/hotel/HotelTransaction");
const QrOrder = require("../models/QrOrder");
const QrReview = require("../models/QrReview");
const { renumberBlockers, previewShift, closeBillGap, closeTicketGap } = require("./closeNumberGaps");
const { stripOrderNoFromAudit } = require("./auditText");

const idText = (value) => String(value?._id || value || "");
const CLOSED = ["completed", "cancelled"];

const billLabel = (tx) => String(tx.billNo || tx.invoiceNumber || "").trim();

async function accountingBlockers(tx, session) {
  const blockers = [];
  // Legacy bills can lack einvoiceStatus entirely: treat only an explicit generated/cancelled
  // value as a blocker, and let EinvoiceRecord decide for the rest.
  const einvoice =
    ["generated", "cancelled"].includes(tx.einvoiceStatus) ||
    (await EinvoiceRecord.exists({ module: "restaurant", sourceId: tx._id, status: { $in: ["generated", "cancelled"] } }).session(session));
  if (einvoice) blockers.push("A government e-invoice exists for this bill. Its record has to be kept.");

  const onRoom =
    tx.postToRoom ||
    tx.settledViaHotel ||
    tx.roomSettledAt ||
    (await HotelTransaction.exists({ $or: [{ restaurantBillIds: tx._id }, { pendingRestaurantBillIds: tx._id }] }).session(session));
  if (onRoom) blockers.push("This bill is on a hotel room account. The hotel folio depends on it.");

  // Part payments are this bill's own settlement record. They are deleted with it.

  if (tx.paymentMethod === "onaccount" || (await CustomerAccount.exists({ "transactions.posTransactionId": tx._id }).session(session))) {
    blockers.push("This bill moved a customer's account balance. The account ledger depends on it.");
  }

  if (tx.status !== "void" && (tx.isProvisional || tx.provisionalSplit)) {
    blockers.push("This bill is printed but not settled. Settle or cancel it first.");
  }
  return blockers;
}

async function buildPlan(billId, session = null) {
  const tx = await PosTransaction.findById(billId).session(session).lean();
  if (!tx) return null;

  const orderIds = [...new Set([tx.order, ...(tx.orders || [])].map(idText).filter(Boolean))];
  const orders = await Order.find({ _id: { $in: orderIds } }).session(session).lean();
  const otherBills = await PosTransaction.find({ _id: { $ne: tx._id }, $or: [{ order: { $in: orderIds } }, { orders: { $in: orderIds } }] })
    .select("billNo invoiceNumber order orders")
    .session(session)
    .lean();
  const shared = new Set(otherBills.flatMap((bill) => [bill.order, ...(bill.orders || [])].map(idText)));
  const open = orders.filter((order) => !CLOSED.includes(order.status));

  const blockers = await accountingBlockers(tx, session);
  blockers.push(...(await renumberBlockers(tx, session)));
  if (tx.status !== "void" && open.length) blockers.push("An order on this bill is still open. Close the table first.");

  // An open order is never removed: even under a cancelled bill it is still being served.
  const removable = orders.filter((order) => !shared.has(idText(order._id)) && CLOSED.includes(order.status));
  const kept = orders.filter((order) => !removable.includes(order));

  const removableIds = removable.map((order) => order._id);
  const removableSet = new Set(removableIds.map(idText));
  const draftKeys = removable.map((order) => order.ticketDraftKey).filter(Boolean);
  const tickets = removableIds.length
    ? await OrderTicket.find({ $or: [{ "items.order": { $in: removableIds } }, ...(draftKeys.length ? [{ draftKey: { $in: draftKeys } }] : [])] })
        .session(session)
    : [];
  const kitchenTickets = await KitchenTicket.countDocuments({ order: { $in: removableIds } }).session(session);

  const isGone = (line) => !line.order || removableSet.has(idText(line.order));
  const ticketsToDelete = tickets.filter((ticket) => ticket.items.every(isGone));
  const ticketsToTrim = tickets.filter((ticket) => !ticketsToDelete.includes(ticket) && ticket.items.some((line) => removableSet.has(idText(line.order))));

  const shift = await previewShift(tx, ticketsToDelete, session);

  return {
    tx,
    shift,
    blockers,
    removable,
    kept,
    removableIds,
    removableSet,
    ticketsToDelete,
    ticketsToTrim,
    kitchenTickets,
    sharedWith: otherBills.map(billLabel),
  };
}

function describe(plan) {
  const { tx } = plan;
  return {
    billId: idText(tx._id),
    billNo: billLabel(tx),
    amount: tx.totalPaid,
    businessDate: tx.businessDate,
    status: tx.status,
    blockers: plan.blockers,
    orders: plan.removable.map((order) => order.orderNo),
    keptOrders: plan.kept.map((order) => order.orderNo),
    sharedWith: plan.sharedWith,
    kitchenTickets: plan.kitchenTickets,
    // Numbers after the deleted ones move up by one, so the series has no hole.
    renumber: plan.shift,
    kots: plan.ticketsToDelete.filter((ticket) => ticket.kind === "KOT").map((ticket) => ticket.ticketNo),
    bots: plan.ticketsToDelete.filter((ticket) => ticket.kind === "BOT").map((ticket) => ticket.ticketNo),
  };
}

// Runs inside a transaction: either everything below happens or nothing does.
async function executePlan(plan, req, session) {
  const { tx } = plan;
  const summary = describe(plan);

  for (const ticket of plan.ticketsToTrim) {
    ticket.items = ticket.items.filter((line) => !plan.removableSet.has(idText(line.order)));
    if (plan.removableSet.has(idText(ticket.order))) ticket.order = ticket.items.find((line) => line.order)?.order || null;
    await ticket.save({ session });
  }
  if (plan.ticketsToDelete.length) {
    await OrderTicket.deleteMany({ _id: { $in: plan.ticketsToDelete.map((ticket) => ticket._id) } }, { session });
  }
  if (plan.removableIds.length) {
    await KitchenTicket.deleteMany({ order: { $in: plan.removableIds } }, { session });
    await Order.deleteMany({ _id: { $in: plan.removableIds } }, { session });
    // The customer's QR request for a deleted order, with the name and phone typed into it.
    await QrOrder.deleteMany({ order: { $in: plan.removableIds } }, { session });
  }
  const removed = await PosTransaction.deleteOne({ _id: tx._id }, { session });
  if (removed.deletedCount !== 1) throw new Error("The bill changed while it was being deleted");

  // No copy of the deleted bill's number is left behind. Its guest reviews and any e-invoice
  // attempt that never generated (generated/cancelled ones block the delete above) go with it.
  // The reviews must go before the renumber below, which moves a later bill onto this number.
  const deletedBillNo = billLabel(tx);
  if (deletedBillNo) await QrReview.deleteMany({ billNo: deletedBillNo }, { session });
  await EinvoiceRecord.deleteMany({ module: "restaurant", sourceId: tx._id }, { session });

  // Kept orders keep their audit history, minus order numbers that named the deleted bill's
  // orders (the separate-bar-bill move entries). Order numbers themselves are not renumbered:
  // they are operational IDs already on kitchen slips and keying the kotref/transfer counters.
  for (const order of plan.kept) {
    const entries = order.editLog || [];
    const mapped = entries.map((entry) => ({
      ...entry,
      summary: stripOrderNoFromAudit(entry.summary),
      remark: stripOrderNoFromAudit(entry.remark),
    }));
    if (mapped.some((entry, i) => entry.summary !== entries[i]?.summary || entry.remark !== entries[i]?.remark)) {
      await Order.updateOne({ _id: order._id }, { $set: { editLog: mapped } }, { session });
    }
  }

  // The bill, KOT and BOT numbers after the deleted ones move up; the counters give the numbers back.
  const movedBills = await closeBillGap(req.tenant, [tx.billNo].filter(Boolean), session);
  const movedTickets = await closeTicketGap(
    plan.ticketsToDelete.map((ticket) => ({ kind: ticket.kind, ticketNo: ticket.ticketNo })),
    session
  );
  summary.renumbered = { bills: movedBills.bills, kots: movedTickets.kots, bots: movedTickets.bots };

  // No verification log is written: nothing afterwards shows that this bill ever existed.
  return summary;
}

module.exports = { billLabel, buildPlan, describe, executePlan };
