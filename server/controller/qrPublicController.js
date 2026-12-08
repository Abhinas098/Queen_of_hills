const QrOrder = require("../models/QrOrder");
const Order = require("../models/Order");
const TableLink = require("../models/TableLink");
const PosTransaction = require("../models/PosTransaction");
const BillSequence = require("../models/BillSequence");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { publish, keyOf } = require("../utils/liveEvents");
const { text, isId, loadQrSettings, publicMenu, priceCart, quoteCart, tableBill } = require("../utils/qrOrderCore");
const { acceptRequest, expireOld } = require("./qrOrderController");
const { createRequest, serviceView, DONE_TEXT } = require("./qrServiceController");
const { pushNewOrder, pushOrderHandled } = require("../utils/qrPush");
const { customerInvoices } = require("../utils/qrInvoice");
const { currentSitting, sittingFor, ordersOf, hostView, startHost, unlockHost } = require("../utils/qrSitting");
const QrGameRoom = require("../models/QrGameRoom");
const QrReview = require("../models/QrReview");
const { GAMES } = require("../utils/dineGameRules");

const MAX_WAITING_PER_PHONE = 3;
const MAX_WAITING_PER_TABLE = 15;

const deviceKeyOf = (req) => {
  const key = String(req.headers["x-device-key"] || "");
  return /^[A-Za-z0-9_-]{16,64}$/.test(key) ? key : "";
};
const requireDevice = (req) => {
  const key = deviceKeyOf(req);
  if (!key) throw new ErrorHandler("Please reload the page", 400);
  return key;
};

const ok = (res, data, status = 200, message) => res.status(status).json({ success: true, status, ...(message && { message }), data });

const upiOf = (req, settings) =>
  settings.upiEnabled && req.tenant.paymentQrEnabled && req.tenant.paymentUpiId
    ? { id: req.tenant.paymentUpiId, name: req.tenant.printConfig?.name || req.tenant.name }
    : null;

// The review link and picture the restaurant already prints on its bills (company settings). A guest
// can always rate the visit on the page itself, with or without them.
function reviewOf(req, mine) {
  const link = req.tenant.reviewQrLinkEnabled ? String(req.tenant.reviewQrLink || "").trim() : "";
  const image = req.tenant.reviewQrEnabled ? String(req.tenant.reviewQrImage || "").trim() : "";
  const safeLink = /^https?:\/\//i.test(link) ? link : "";
  return { link: safeLink, image, mine: mine ? { stars: mine.stars, comment: mine.comment } : null };
}

function assertCanOrder(req, settings) {
  if (!settings.acceptingOrders) throw new ErrorHandler("We are not taking orders from the table just now. Please ask our staff.", 409);
  if (req.table.billPrinted || req.table.splitBillSession) {
    throw new ErrorHandler("The bill for this table has been printed. Please ask our staff to add anything more.", 409);
  }
}

const getMenu = catchAsync(async (req, res) => {
  const settings = await loadQrSettings();
  const print = req.tenant.printConfig || {};
  await TableLink.updateOne({ _id: req.tableLink._id }, { $set: { lastOpenedAt: new Date() }, $inc: { openCount: 1 } }, { timestamps: false });
  ok(res, {
    restaurant: {
      name: print.name || req.tenant.branding?.businessName || req.tenant.name,
      tagline: print.tagline || "",
      address: [print.address, print.city, print.pin].filter(Boolean).join(", "),
      phone: print.tel || "",
      fssai: print.fssai || "",
      logo: req.tenant.branding?.logo || "",
      color: req.tenant.branding?.primaryColor || "",
    },
    table: { name: req.table.name, code: req.table.code, area: req.table.area },
    ordering: {
      open: settings.acceptingOrders && !req.table.billPrinted && !req.table.splitBillSession,
      closedReason: !settings.acceptingOrders ? "Ordering from the table is paused." : req.table.billPrinted || req.table.splitBillSession ? "The bill for this table has been printed." : "",
      autoAccept: settings.autoAccept,
      requireName: settings.requireName,
      welcomeMessage: settings.welcomeMessage || "",
      upi: upiOf(req, settings),
      taxed: !!(req.tenant.gstRegistered || req.tenant.vatRegistered),
    },
    menu: await publicMenu(req, settings),
  });
});

const quote = catchAsync(async (req, res) => {
  const settings = await loadQrSettings();
  const { items, totals } = await quoteCart(req, req.table, await priceCart(req, req.body?.items, settings));
  ok(res, {
    items: items.map((i) => ({ itemId: String(i.menuItem), name: i.name, rateLabel: i.rateLabel || "", quantity: i.quantity, unitPrice: i.unitPrice, regularPrice: i.regularPrice ?? i.unitPrice })),
    totals,
  });
});

const newVisit = (req) => currentSitting(req.table._id, requireDevice(req));

async function nextRequestNo() {
  const doc = await BillSequence.findOneAndUpdate({ _id: "qrorderno" }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return `QR/${String(doc.seq).padStart(4, "0")}`;
}

// What one phone may see of its own request, including how far the kitchen is.
function ownView(doc, order) {
  let stage = doc.status;
  if (doc.status === "accepted") {
    if (!order || order.status === "cancelled") stage = order ? "cancelled" : "closed";
    else if (order.status === "completed") stage = "billed";
    else if (["ready", "served"].includes(order.status)) stage = order.status;
    else stage = "preparing";
  }
  const items = doc.status === "accepted" && order ? order.items : doc.items;
  return {
    id: String(doc._id),
    requestNo: doc.requestNo,
    orderNo: doc.orderNo || order?.orderNo || "",
    stage,
    createdAt: doc.createdAt,
    rejectReason: doc.rejectReason,
    items: items.map((i) => ({ name: i.name, rateLabel: i.rateLabel || "", quantity: i.quantity, unitPrice: i.unitPrice, cancelled: i.status === "cancelled" })),
    estimate: doc.estimate,
    payment: { method: doc.payment?.method || "counter", upiRef: doc.payment?.upiRef || "" },
  };
}

const submit = catchAsync(async (req, res) => {
  const deviceKey = requireDevice(req);
  const body = req.body || {};
  const clientRef = String(body.clientRef || "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientRef)) throw new ErrorHandler("Please reload the page", 400);

  const repeat = await QrOrder.findOne({ deviceKey, clientRef }).lean();
  if (repeat) return ok(res, { id: String(repeat._id), requestNo: repeat.requestNo, status: repeat.status }, 200, "Order already received");

  const settings = await loadQrSettings();
  assertCanOrder(req, settings);
  const customerName = text(body.customerName, 60);
  const customerPhone = text(body.customerPhone, 20);
  if (settings.requireName && !customerName) throw new ErrorHandler("Please tell us your name", 400);
  if (customerPhone && !/^[0-9+ ()-]{6,20}$/.test(customerPhone)) throw new ErrorHandler("Check the phone number", 400);
  const method = body.paymentMethod === "upi" && upiOf(req, settings) ? "upi" : "counter";

  await expireOld();
  if ((await QrOrder.countDocuments({ deviceKey, status: "new" })) >= MAX_WAITING_PER_PHONE) {
    throw new ErrorHandler("Please wait for your earlier orders to be accepted", 429);
  }
  if ((await QrOrder.countDocuments({ table: req.table._id, status: "new" })) >= MAX_WAITING_PER_TABLE) {
    throw new ErrorHandler("Many orders from this table are waiting. Please ask our staff.", 429);
  }

  const lines = await priceCart(req, body.items, settings);
  const { totals } = await quoteCart(req, req.table, lines);
  const sitting = await newVisit(req);

  let doc;
  try {
    doc = await QrOrder.create({
      requestNo: await nextRequestNo(),
      table: req.table._id,
      tableCode: req.table.code,
      tableName: req.table.name,
      link: req.tableLink._id,
      via: req.tableLink.kind,
      sitting: sitting._id,
      deviceKey,
      clientRef,
      customerName,
      customerPhone,
      notes: text(body.notes, 300),
      items: lines,
      estimate: { subtotal: totals.subtotal, discount: totals.discount, tax: totals.tax, total: totals.total },
      payment: { method },
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const winner = await QrOrder.findOne({ deviceKey, clientRef }).lean();
    if (!winner) throw error;
    return ok(res, { id: String(winner._id), requestNo: winner.requestNo, status: winner.status }, 200, "Order already received");
  }

  let status = "new";
  if (settings.autoAccept) {
    try {
      // A copy of the request signed with who accepted, for the records the acceptance writes.
      const system = Object.create(req, { user: { value: { name: "QR auto-accept" } } });
      await acceptRequest(system, doc._id, "QR auto-accept");
      status = "accepted";
    } catch (error) {
      // It stays waiting, and staff see it like any other.
      console.error("[qr] auto-accept failed for", doc.requestNo, error.message);
    }
  }
  publish(keyOf(req));
  pushNewOrder(req, doc, status === "accepted");
  ok(res, { id: String(doc._id), requestNo: doc.requestNo, status }, 201, "Order received");
});

// A phone's own number is shown to it in full; the others at the table see only the last digits.
const masked = (phone) => (phone ? phone.replace(/\d(?=\d{4})/g, "X") : "");

// Host mode: nothing with a price in it leaves the server for a phone that has not given the PIN.
const unpriced = (items) => items.map(({ unitPrice, ...item }) => item);

// Games waiting for players that someone at this table started.
async function tableGames(req, deviceKey) {
  const rooms = await QrGameRoom.find({ status: "waiting", createdAt: { $gte: new Date(Date.now() - 20 * 60000) } }).sort({ createdAt: -1 }).limit(30).lean();
  return rooms
    .filter((room) => room.players[0]?.tableName === req.table.name && !room.players.some((p) => p.deviceKey === deviceKey))
    .filter((room) => room.players.length < GAMES[room.game].max)
    .map((room) => ({ id: String(room._id), game: room.game, by: room.players[0].name, players: room.players.length, max: GAMES[room.game].max }));
}

// What the whole table has ordered during this visit, its bill, and this phone's own requests.
const getStatus = catchAsync(async (req, res) => {
  const deviceKey = requireDevice(req);
  await expireOld();
  const { sitting, ended } = await sittingFor(req.table._id, deviceKey, req.query.visit);
  const { orderIds } = await ordersOf(sitting);
  const docs = await QrOrder.find({ $or: [{ sitting: sitting._id }, { order: { $in: orderIds } }] })
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();
  const ids = [...orderIds, ...docs.map((d) => d.order).filter(Boolean)];
  const orders = await Order.find({ $or: [{ _id: { $in: ids } }, { splitFrom: { $in: ids } }] }).lean();
  const byId = new Map(orders.filter((o) => !o.splitFrom).map((o) => [String(o._id), o]));
  orders.filter((o) => o.splitFrom).forEach((part) => {
    const whole = byId.get(String(part.splitFrom));
    if (!whole) return;
    const open = [whole, part].find((o) => !["completed", "cancelled"].includes(o.status));
    byId.set(String(whole._id), { ...whole, status: open ? open.status : whole.status, items: [...whole.items, ...part.items] });
  });
  const mine = (doc) => doc.deviceKey === deviceKey;
  // Someone else's order that never reached the table is their own business.
  const shown = docs
    .filter((doc) => mine(doc) || ["new", "accepted"].includes(doc.status))
    .map((doc) => ({ ...ownView(doc, byId.get(String(doc.order))), own: mine(doc), by: mine(doc) ? "" : doc.customerName || "" }));

  const host = hostView(sitting, deviceKey);
  const invoices = host.hidden ? [] : await customerInvoices(req, orders.map((o) => o._id));
  if (!docs.some(mine)) invoices.forEach((invoice) => (invoice.row.customerPhone = masked(invoice.row.customerPhone)));
  let bill = ended ? null : await tableBill(req, req.table._id);
  if (bill && host.hidden) bill = { items: unpriced(bill.items), totals: null };

  // Offered once a bill of this visit has been made (printed or settled). A phone with prices hidden
  // sees no bill, but may still rate the visit.
  const billMade = invoices.length > 0 || shown.some((m) => m.stage === "billed") || orders.some((o) => o.status === "completed");
  const mineReview = billMade ? await QrReview.findOne({ sitting: sitting._id, deviceKey }).select("stars comment").lean() : null;

  ok(res, {
    visit: { id: String(sitting._id), ended },
    host,
    orders: host.hidden ? shown.map(({ estimate, ...order }) => ({ ...order, items: unpriced(order.items) })) : shown,
    bill,
    service: ended ? { waiter: false, bill: false, billPayBy: "", mine: [] } : await serviceView(req, deviceKey, sitting.createdAt),
    // Bills made (printed or settled) for the orders of this visit.
    invoices,
    games: ended ? [] : await tableGames(req, deviceKey),
    review: billMade ? reviewOf(req, mineReview) : null,
  });
});

// A guest's rating of the visit they are on, or have just finished.
const giveReview = catchAsync(async (req, res) => {
  const deviceKey = requireDevice(req);
  const stars = Number(req.body?.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new ErrorHandler("Please choose 1 to 5 stars", 400);
  const { sitting } = await sittingFor(req.table._id, deviceKey, req.body?.visit);
  const { orderIds } = await ordersOf(sitting);
  const bill = orderIds.length
    ? await PosTransaction.findOne({ $or: [{ order: { $in: orderIds } }, { orders: { $in: orderIds } }], status: { $ne: "void" } })
        .sort({ createdAt: -1 })
        .select("billNo invoiceNumber")
        .lean()
    : null;
  if (!bill) throw new ErrorHandler("You can rate your visit once the bill is made", 409);
  await QrReview.updateOne(
    { sitting: sitting._id, deviceKey },
    {
      $set: { stars, comment: text(req.body?.comment, 500), name: text(req.body?.name, 60) },
      $setOnInsert: { table: req.table._id, tableName: req.table.name, billNo: bill.billNo || bill.invoiceNumber || "" },
    },
    { upsert: true },
  );
  publish(keyOf(req));
  ok(res, null, 200, "Thank you for your review");
});

const hostAnswer = async (req, res, action, message) => {
  const deviceKey = requireDevice(req);
  const sitting = await currentSitting(req.table._id, deviceKey);
  await action(sitting, deviceKey, req.body?.pin);
  publish(keyOf(req));
  ok(res, null, 200, message);
};
const hostStart = catchAsync((req, res) => hostAnswer(req, res, startHost, "Host mode is on for the whole table"));
const hostUnlock = catchAsync((req, res) => hostAnswer(req, res, unlockHost, "Prices are showing"));

const askService = catchAsync(async (req, res) => {
  const { doc, repeat } = await createRequest(req, requireDevice(req));
  ok(res, { id: String(doc._id), type: doc.type }, repeat ? 200 : 201, DONE_TEXT[doc.type]);
});

const findOwn = async (req) => {
  const deviceKey = requireDevice(req);
  const doc = isId(req.params.id) ? await QrOrder.findOne({ _id: req.params.id, deviceKey, table: req.table._id }) : null;
  if (!doc) throw new ErrorHandler("Order not found", 404);
  return doc;
};

const cancelOwn = catchAsync(async (req, res) => {
  const doc = await findOwn(req);
  const done = await QrOrder.updateOne({ _id: doc._id, status: "new" }, { $set: { status: "cancelled", respondedAt: new Date(), respondedBy: "Customer" } });
  if (!done.modifiedCount) throw new ErrorHandler("This order is already with the restaurant. Please ask our staff to change it.", 409);
  publish(keyOf(req));
  pushOrderHandled(req, doc, "was cancelled by the guest");
  ok(res, null, 200, "Order cancelled");
});

// The customer says they paid by UPI, for any order of their table's visit. It records the reference
// only; staff check the money and settle the bill.
const claimUpi = catchAsync(async (req, res) => {
  if (!upiOf(req, await loadQrSettings())) throw new ErrorHandler("UPI payment is not offered here", 409);
  const sitting = await currentSitting(req.table._id, requireDevice(req));
  const doc = isId(req.params.id) ? await QrOrder.findOne({ _id: req.params.id, table: req.table._id, sitting: sitting._id }) : null;
  if (!doc) throw new ErrorHandler("Order not found", 404);
  if (!["new", "accepted"].includes(doc.status)) throw new ErrorHandler("This order is closed", 409);
  const upiRef = text(req.body?.upiRef, 40);
  if (!/^[A-Za-z0-9]{6,40}$/.test(upiRef)) throw new ErrorHandler("Enter the UPI reference number from your payment app", 400);
  await QrOrder.updateOne({ _id: doc._id }, { $set: { "payment.method": "upi", "payment.upiRef": upiRef, "payment.claimedAt": new Date() } });
  publish(keyOf(req));
  ok(res, null, 200, "Thank you. Our staff will confirm your payment.");
});

module.exports = { getMenu, quote, submit, getStatus, cancelOwn, claimUpi, askService, hostStart, hostUnlock, giveReview };
