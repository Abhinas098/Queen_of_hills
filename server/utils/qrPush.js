// Phone notifications for the table-ordering page: a new order or a call rings the staff phones, and
// once one person has taken it the same notification is replaced on every other phone, quietly.
// Nothing here is awaited by a request and sendPush never throws.
const { sendPush } = require("./pushNotifier");
const { ESCALATE_MS, pushAudience } = require("./tableWaiters");

const deliver = (conn, tenant, doc, title, body, quiet, only) =>
  sendPush({
    conn,
    tenant,
    only,
    type: "qr-order",
    title,
    body,
    data: { requestId: String(doc._id) },
    // The Android tag: a later push with the same one replaces the earlier notification.
    notificationId: `qr-${doc._id}`,
    quiet,
  });

// Goes to the table's waiters (and every non-waiter). With `still` (a model name), everyone else is
// pushed too if the request is left unanswered. That timer lives in this process only: after a restart
// the open screens still show the request to all waiters.
const send = async (req, doc, title, body, quiet, still) => {
  const conn = req.tenantDB || null;
  const tenant = req.tenant || null;
  const only = await pushAudience(doc, conn).catch(() => null);
  deliver(conn, tenant, doc, title, body, quiet, only);
  if (!only || !still) return;
  setTimeout(async () => {
    try {
      const Model = conn ? conn.model(still) : require(`../models/${still.slice(0, -1)}`);
      if (await Model.exists({ _id: doc._id, status: "new" })) deliver(conn, tenant, doc, title, body, false, null);
    } catch (error) {
      console.error("[push] escalation:", error.message);
    }
  }, ESCALATE_MS).unref();
};

const table = (doc) => `Table ${doc.tableName || doc.tableCode || ""}`.trim();
const items = (doc) => (doc.items || []).map((i) => `${i.quantity} x ${i.name}`).join(", ").slice(0, 180);

const CALLS = { waiter: "is calling a waiter", bill: "is asking for the bill", message: "sent a note" };

const pushNewOrder = (req, doc, autoAccepted) =>
  send(req, doc, `${table(doc)}: new order ${doc.requestNo}${autoAccepted ? " (sent to kitchen)" : ""}`, items(doc), false, autoAccepted ? "" : "QrOrders");

const pushOrderHandled = (req, doc, what) => send(req, doc, `${table(doc)}: ${doc.requestNo} ${what}`, "Nothing to do on this one.", true);

const pushNewCall = (req, doc) => send(req, doc, `${table(doc)} ${CALLS[doc.type] || "needs you"}`, doc.message || "Open the app to answer.", false, "QrServiceRequests");

const pushCallTaken = (req, doc, by) => send(req, doc, `${table(doc)}: taken by ${by || "a team member"}`, "Nothing to do on this one.", true);

module.exports = { pushNewOrder, pushOrderHandled, pushNewCall, pushCallTaken };
