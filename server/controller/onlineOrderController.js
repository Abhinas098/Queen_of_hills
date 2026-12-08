const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const Order = require("../models/Order");
const MenuItem = require("../models/MenuItem");
const KitchenTicket = require("../models/KitchenTicket");
const { syncOrderTicketsQuietly } = require("../utils/ticketDocuments");
const PosTransaction = require("../models/PosTransaction");
const OnlineOrderSetting = require("../models/OnlineOrderSetting");
const AggregatorOrder = require("../models/AggregatorOrder");
const AggregatorItemMap = require("../models/AggregatorItemMap");
const { generateTicketNo, buildUnsyncedItems, markDrinkLines } = require("./kitchenController");
const { checkoutOrder, drawBillNo } = require("./posController");
const { recordAutoConsumption } = require("../utils/autoPortionConsumption");
const { batchMenuData, buildTaxedItems } = require("../utils/restaurantBillItems");
const { getCurrentBusinessDate } = require("../utils/businessDate");
const { queueAction } = require("../integrations/dyno/dynoService");
const { clamp, cleanText, escapeRegex, round2, nameKeyOf, SETTING_DEFAULTS, loadSettings, createOnlineOrder } = require("../utils/onlineOrderCore");
const { istDayStart, istDayEnd } = require("../utils/istDateRange");

// ---------------------------------------------------------------------------------------------
// Online orders (2026-12-02). An order that arrives from Zomato / Swiggy through Dyno is an Order with an `online` block.
//
//   new ──accept──▶ preparing ──kitchen / "Mark ready"──▶ ready ──platform rider picks up──▶ dispatched
//     │                                                      └──────────── Create bill ───────────┘──▶ billed
//     └──reject / cancelled on the platform──▶ cancelled
//
// Only "new" (online.status) and "dispatched" (online.dispatchedAt) are stored for the stages; the rest
// follow the order's own status, so the Kitchen Display and checkout stay the one truth. A "new" order is
// kept as status "ordering" (no KOT yet), so it never appears in the KOT Register until accepted.
//
// For a Zomato / Swiggy order (online.aggregatorOrder set) Accept, Reject and Ready are also queued for
// Dyno (integrations/dyno/dynoService.js), which carries them to the platform.
// ---------------------------------------------------------------------------------------------

const COD_METHODS = ["cash", "upi", "card"];

// A tenant whose plan has no Kitchen module has no Kitchen Display to send a ticket to.
const kitchenAvailable = (req) => !req.tenant || (req.tenant.modules || []).includes("kitchen");

function stageOf(order) {
  if (order.status === "completed") return "billed";
  if (order.status === "cancelled") return "cancelled";
  if (order.online?.dispatchedAt) return "dispatched";
  if (order.status === "ready" || order.status === "served") return "ready";
  return "preparing";
}

async function aggregatorsFor(rows) {
  const ids = rows.map((o) => o.online?.aggregatorOrder).filter(Boolean);
  if (!ids.length) return new Map();
  // The platform payload (customer details) is never loaded here.
  const docs = await AggregatorOrder.find({ _id: { $in: ids } }).select("-payload").lean();
  return new Map(docs.map((d) => [String(d._id), d]));
}

function present(order, agg = null, extra = {}) {
  const o = order.toObject ? order.toObject() : order;
  const live = (o.items || []).filter((i) => i.status !== "cancelled");
  return {
    id: String(o._id),
    orderNo: o.orderNo,
    source: o.online?.source || "Online",
    externalId: o.online?.externalId || "",
    fulfilment: o.online?.fulfilment || "delivery",
    paymentMode: o.online?.paymentMode || "unknown",
    customerName: o.online?.customerName || "",
    customerPhone: o.online?.customerPhone || "",
    address: o.online?.address || "",
    instructions: o.online?.instructions || "",
    receivedAt: o.online?.receivedAt || o.createdAt,
    acceptedAt: o.online?.respondedAt || null,
    prepMinutes: o.online?.prepMinutes || 0,
    dispatchedAt: o.online?.dispatchedAt || null,
    isTest: o.online?.isTest === true,
    // Which restaurant ID it came for, so the app can use that ID's printer choices.
    outletKey: agg ? `${agg.vendor}:${agg.resId}` : "",
    stage: o.online?.status === "accepted" ? stageOf(o) : o.online?.status,
    // Zomato / Swiggy through Dyno: the platform's own state and what happened to the last action sent
    platformManaged: Boolean(agg),
    platform: agg
      ? {
          vendor: agg.vendor,
          state: agg.state,
          action: agg.action ? { kind: agg.action.kind, state: agg.action.state, error: agg.action.error || "" } : null,
          attention: agg.attention || "",
        }
      : null,
    // Lines the platform sent that are not matched to a menu item yet (no price; must be matched before billing)
    unmatchedItems: agg ? live.filter((i) => i.isOpenItem).length : 0,
    taxByPlatform: o.online?.taxByPlatform === true,
    total: o.totalAmount || 0,
    // menuItem: the app resolves each line's Print Station (kitchen / bar) from it.
    items: live.map((i) => ({ id: String(i._id), menuItem: i.menuItem ? String(i.menuItem._id || i.menuItem) : "", name: i.name, quantity: i.quantity, unitPrice: i.unitPrice, notes: i.notes || "", unmatched: Boolean(agg) && i.isOpenItem === true })),
    ...extra,
  };
}

// ---- Staff: the on-screen alert polls this -----------------------------------------------------
const listPendingOnlineOrders = catchAsync(async (req, res) => {
  const settings = await loadSettings();

  const rows = await Order.find({ "online.status": "new" }).sort({ "online.receivedAt": 1 }).limit(20);
  const aggs = await aggregatorsFor(rows);
  res.status(200).json({
    success: true,
    status: 200,
    data: rows.map((row) => present(row, aggs.get(String(row.online?.aggregatorOrder)))),
    serverTime: new Date().toISOString(),
    settings: { defaultPrepMinutes: settings.defaultPrepMinutes },
  });
});

// Atomic step, so two staff pressing the same button at the same moment cannot both win.
async function claim(id, from, set) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new ErrorHandler("Invalid order id", 400);
  const order = await Order.findOneAndUpdate({ _id: id, ...from }, { $set: set }, { new: true });
  if (!order) throw new ErrorHandler("This online order was already handled by someone else", 409);
  return order;
}

// Runs a Dyno action for a platform order. A refusal that only means "the platform already did it / it is
// already running" (409) is returned as a note for staff; anything else is a real error.
async function platformAction(order, kind, options) {
  const aggId = order.online?.aggregatorOrder;
  if (!aggId) return "";
  try {
    await queueAction(aggId, kind, options);
    return "";
  } catch (err) {
    if (err instanceof ErrorHandler && err.statusCode === 409) return err.message;
    throw err;
  }
}

const acceptOnlineOrder = catchAsync(async (req, res) => {
  const settings = await loadSettings();
  const prep = clamp(req.body?.prepMinutes, 0, 240, settings.defaultPrepMinutes);
  const order = await claim(req.params.id, { "online.status": "new" }, {
    "online.status": "accepted",
    "online.respondedAt": new Date(),
    "online.respondedBy": req.user?.name || "",
    "online.prepMinutes": prep,
  });

  if (order.online?.isTest) {
    await Order.deleteOne({ _id: order._id });
    return res.status(200).json({ success: true, status: 200, message: "Test order accepted (and removed)", data: { test: true } });
  }

  let kitchenWarning = "";
  order.status = "pending";
  if (kitchenAvailable(req)) {
    try {
      const { unsyncedItems, nextOrderItems } = buildUnsyncedItems(order, order.items);
      if (unsyncedItems.length) {
        const ticket = await KitchenTicket.create({
          ticketNo: await generateTicketNo(order),
          order: order._id,
          table: null,
          tableCode: order.tableCode || "ONL",
          tableName: order.tableName || order.orderNo,
          area: "Online",
          orderType: order.orderType,
          status: "cooking",
          items: await markDrinkLines(req, unsyncedItems),
          sentAt: new Date(),
          sentByName: req.user?.name || "",
        });
        order.status = ticket.status;
        order.kotPrinted = true;
        order.items = nextOrderItems;
        await order.save();
        await recordAutoConsumption({ order, sentItems: unsyncedItems, req });
        await syncOrderTicketsQuietly(req, order._id);
      }
    } catch (err) {
      kitchenWarning = "Order accepted, but the kitchen ticket could not be created. Send the KOT from the order.";
      console.error("[onlineOrders] kitchen ticket failed:", err.message);
    }
  }
  order.editLog.push({ at: new Date(), by: req.user?.name || "", source: "manual", summary: `Online order accepted (ready in ${prep} min)` });
  await order.save();

  // Tell the platform. Dyno carries the accept to Zomato / Swiggy on its next poll.
  let platformWarning = "";
  if (order.online.aggregatorOrder) {
    platformWarning = await platformAction(order, "accept", { prepTime: Math.min(120, Math.max(5, prep || 30)), by: req.user?.name || "" });
    await AggregatorOrder.updateOne({ _id: order.online.aggregatorOrder, stage: "new" }, { $set: { stage: "accepted" } });
  }
  const aggs = await aggregatorsFor([order]);
  // The amounts for the order copy that can print at accept. Never a reason to fail the accept.
  let copy = null;
  try {
    copy = await previewBill(req, order);
  } catch (err) {
    console.error("[onlineOrders] order copy amounts failed:", err.message);
  }
  res.status(200).json({ success: true, status: 200, message: "Order accepted", data: present(order, aggs.get(String(order.online.aggregatorOrder)), { copy }), kitchenWarning, platformWarning });
});

const rejectOnlineOrder = catchAsync(async (req, res) => {
  const reason = cleanText(req.body?.reason, 120) || "Rejected by restaurant";
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) throw new ErrorHandler("Invalid order id", 400);
  const existing = await Order.findOne({ _id: req.params.id, "online.status": "new" });
  if (!existing) throw new ErrorHandler("This online order was already handled by someone else", 409);

  // Dyno can reject a Zomato order but not a Swiggy one. A Swiggy order has to be rejected in the Swiggy
  // partner app; staff confirm they did that, and it is then closed here.
  const aggId = existing.online.aggregatorOrder;
  if (aggId) {
    const agg = await AggregatorOrder.findById(aggId).select("vendor").lean();
    if (agg?.vendor === "swiggy") {
      if (req.body?.confirmPartnerApp !== true) {
        throw new ErrorHandler("Swiggy orders cannot be rejected from here. Reject it in the Swiggy partner app first, then confirm.", 400);
      }
      await AggregatorOrder.updateOne({ _id: aggId, stage: "new" }, { $set: { stage: "rejected" } });
    } else {
      await queueAction(aggId, "reject", { by: req.user?.name || "" });
    }
  }

  const order = await claim(req.params.id, { "online.status": "new" }, {
    "online.status": "rejected",
    "online.respondedAt": new Date(),
    "online.respondedBy": req.user?.name || "",
    "online.rejectReason": reason,
    status: "cancelled",
    cancelRemark: `Online order rejected: ${reason}`,
    cancelledAt: new Date(),
    cancelledBy: req.user?.name || "",
  });
  if (order.online?.isTest) await Order.deleteOne({ _id: order._id });
  res.status(200).json({ success: true, status: 200, message: "Order rejected" });
});

// ---- Accepted orders: the Online Orders page ---------------------------------------------------
const OPEN_ACCEPTED = { "online.status": "accepted", status: { $nin: ["completed", "cancelled"] } };

// Filters (all optional): q (order no, platform order id, customer, phone, item), source, stage (active tab:
// preparing | ready | dispatched), outcome + dateFrom / dateTo (history tab: billed | cancelled, by the day it
// closed), limit (default 60, at most 200). Also answers with the counts per stage and the sources seen, so the
// page can draw its filter chips without a second request.
const STAGE_QUERY = {
  preparing: { status: { $in: ["pending", "cooking"] }, "online.dispatchedAt": null },
  ready: { status: { $in: ["ready", "served"] }, "online.dispatchedAt": null },
  dispatched: { "online.dispatchedAt": { $ne: null } },
};

const listOnlineOrders = catchAsync(async (req, res) => {
  const done = req.query.scope === "done";
  const limit = clamp(req.query.limit, 1, 200, 60);
  const base = done ? { "online.status": "accepted", status: { $in: ["completed", "cancelled"] } } : { ...OPEN_ACCEPTED };

  const source = cleanText(req.query.source, 40);
  if (source && source !== "all") base["online.source"] = source;
  const q = cleanText(req.query.q, 60);
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    base.$or = [{ orderNo: rx }, { "online.externalId": rx }, { "online.customerName": rx }, { "online.customerPhone": rx }, { "items.name": rx }];
  }
  if (done) {
    if (req.query.outcome === "billed") base.status = "completed";
    if (req.query.outcome === "cancelled") base.status = "cancelled";
    const DATE = /^\d{4}-\d{2}-\d{2}$/;
    const range = {};
    if (DATE.test(String(req.query.dateFrom || ""))) range.$gte = istDayStart(req.query.dateFrom);
    if (DATE.test(String(req.query.dateTo || ""))) range.$lte = istDayEnd(req.query.dateTo);
    if (Object.keys(range).length) base.closedAt = range;
  }

  // Counts per stage and the sources, before the stage filter is applied (so choosing a stage does not empty the others).
  let counts = null;
  let sources = [];
  if (!done) {
    const open = await Order.find({ ...base }).select("status online.dispatchedAt online.source").lean();
    counts = { preparing: 0, ready: 0, dispatched: 0 };
    open.forEach((o) => {
      if (o.online?.dispatchedAt) counts.dispatched += 1;
      else if (["ready", "served"].includes(o.status)) counts.ready += 1;
      else counts.preparing += 1;
    });
    sources = (await Order.distinct("online.source", { ...OPEN_ACCEPTED })).filter(Boolean).sort();
  } else {
    sources = (await Order.distinct("online.source", { "online.status": "accepted", "online.isTest": { $ne: true } })).filter(Boolean).sort();
  }

  const filter = { ...base };
  if (!done && STAGE_QUERY[req.query.stage]) Object.assign(filter, STAGE_QUERY[req.query.stage]);

  const rows = await Order.find(filter)
    .sort(done ? { closedAt: -1, updatedAt: -1 } : { "online.receivedAt": 1 })
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();

  const billByOrder = new Map();
  if (done && rows.length) {
    const ids = rows.map((o) => o._id);
    const txs = await PosTransaction.find({ $or: [{ order: { $in: ids } }, { orders: { $in: ids } }], status: { $ne: "void" } })
      .select("order orders billNo totalPaid paymentMethod")
      .lean();
    txs.forEach((tx) => {
      [tx.order, ...(tx.orders || [])].filter(Boolean).forEach((id) =>
        billByOrder.set(String(id), { billNo: tx.billNo, billTotal: tx.totalPaid, paymentMethod: tx.paymentMethod, transactionId: String(tx._id) })
      );
    });
  }
  const aggs = await aggregatorsFor(rows);
  const pendingNew = done ? 0 : await Order.countDocuments({ "online.status": "new" });
  res.status(200).json({
    success: true,
    status: 200,
    data: rows.map((row) => present(row, aggs.get(String(row.online?.aggregatorOrder)), billByOrder.get(String(row._id)) || {})),
    waitingForAnswer: pendingNew,
    counts,
    sources,
    hasMore,
  });
});

async function loadOpenOrder(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new ErrorHandler("Invalid order id", 400);
  const order = await Order.findOne({ _id: id, ...OPEN_ACCEPTED });
  if (!order) throw new ErrorHandler("This order is no longer open", 409);
  return order;
}

const markOnlineOrderReady = catchAsync(async (req, res) => {
  const order = await loadOpenOrder(req.params.id);
  const wasReady = ["ready", "served"].includes(order.status);
  await KitchenTicket.updateMany({ order: order._id, status: "cooking" }, { $set: { status: "ready" } });
  order.status = "ready";
  await order.save();
  let platformWarning = "";
  if (!wasReady) {
    if (order.online.aggregatorOrder) platformWarning = await platformAction(order, "ready", { by: req.user?.name || "" });
  }
  const aggs = await aggregatorsFor([order]);
  res.status(200).json({ success: true, status: 200, message: "Marked ready", data: present(order, aggs.get(String(order.online.aggregatorOrder))), platformWarning });
});

// What the bill will come to, worked out with the same tax code the real checkout uses
// (buildTaxedItems), so the amount shown to the rider / counter is the amount that gets billed. A
// Zomato / Swiggy order the platform pays the GST on carries no tax at all.
async function previewBill(req, order) {
  const taxByPlatform = order.online?.taxByPlatform === true;
  const isGst = !taxByPlatform && !!req.tenant?.gstRegistered;
  const isVat = !taxByPlatform && !!req.tenant?.vatRegistered;
  const subtotal = round2((order.items || []).filter((i) => i.status !== "cancelled").reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0));
  let tax = 0;
  if (isGst || isVat) {
    const businessDate = await getCurrentBusinessDate(req.tenant?.tenantId);
    const pseudo = { orders: [order], subtotal, businessDate };
    const taxed = buildTaxedItems(pseudo, await batchMenuData([pseudo]), {
      gstRegistered: isGst,
      vatRegistered: isVat,
      openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode,
    });
    tax = round2(taxed.reduce((s, it) => s + (Number(it.taxAmount) || 0), 0));
  }
  const raw = round2(subtotal + tax);
  const total = Math.round(raw);
  return { subtotal, tax, roundOff: round2(total - raw), total, showTax: isGst || isVat, taxByPlatform };
}

const getOnlineBillPreview = catchAsync(async (req, res) => {
  const order = await loadOpenOrder(req.params.id);
  const bill = await previewBill(req, order);
  res.status(200).json({
    success: true,
    status: 200,
    data: { ...bill, paymentMode: order.online.paymentMode, source: order.online.source, unmatchedItems: order.online.aggregatorOrder ? order.items.filter((i) => i.isOpenItem && i.status !== "cancelled").length : 0 },
  });
});

// Bills the order through the normal checkout (posController.checkoutOrder), so tax, bill number,
// business date, Billing Register, Tally, GST and e-invoice treat it exactly like any other bill.
const settleOnlineOrder = catchAsync(async (req, res, next) => {
  const order = await loadOpenOrder(req.params.id);
  const online = order.online;
  if (online.aggregatorOrder && order.items.some((i) => i.isOpenItem && i.status !== "cancelled")) {
    return next(new ErrorHandler("Match every item to your menu before billing: some items have no price yet.", 409));
  }

  // Paid on the platform: nothing is collected here, the money comes in the platform's payout, so it
  // is recorded as a bank transfer from the platform. Otherwise the rider / counter collects.
  const prepaid = online.paymentMode === "prepaid";
  const asked = String(req.body?.paymentMethod || "cash").toLowerCase();
  const paymentMethod = prepaid ? "banktransfer" : COD_METHODS.includes(asked) ? asked : "cash";

  const billNo = await drawBillNo(req, false);
  req.body = {
    orderId: String(order._id),
    billNo,
    paymentMethod,
    serviceCharge: 0,
    custName: online.customerName,
    customerPhone: online.customerPhone,
    billingAddress: online.address,
    channelType: online.source,
    notes: `${online.source} order${online.externalId ? ` ${online.externalId}` : ""}`,
    ...(prepaid ? { bankTransferDetails: { bankName: online.source, utrId: online.externalId || order.orderNo } } : {}),
  };

  // checkoutOrder answers through res.status().json(); capture that instead of sending it, so the
  // reply below can carry the online-order fields too.
  let captured = null;
  let failure = null;
  await new Promise((resolve) => {
    const capture = {
      status() { return capture; },
      json(body) { captured = body; resolve(); return capture; },
    };
    checkoutOrder(req, capture, (err) => { failure = err || new ErrorHandler("Could not bill this order", 500); resolve(); });
  });
  if (failure) return next(failure);

  const tx = captured?.data || {};
  res.status(200).json({
    success: true,
    status: 200,
    message: "Bill created",
    data: { billNo: tx.billNo || billNo, total: tx.totalPaid, paymentMethod, transactionId: String(tx._id || ""), taxByPlatform: online.taxByPlatform === true },
  });
});

// Matches platform lines to menu items: the line takes the menu name and price, and the match is remembered
// so the same platform item name is matched automatically next time.
const matchOnlineOrderItems = catchAsync(async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next(new ErrorHandler("Invalid order id", 400));
  const order = await Order.findOne({ _id: req.params.id, "online.status": { $in: ["new", "accepted"] }, status: { $nin: ["completed", "cancelled"] } });
  if (!order) return next(new ErrorHandler("This order is no longer open", 409));
  const lines = Array.isArray(req.body?.lines) ? req.body.lines.slice(0, 100) : [];
  if (!lines.length) return next(new ErrorHandler("Choose at least one menu item", 400));

  const vendor = order.online.aggregatorOrder ? String(order.online.source || "").toLowerCase() : "";
  const newlyMatched = [];
  for (const entry of lines) {
    const line = mongoose.Types.ObjectId.isValid(entry?.lineId) ? order.items.id(entry.lineId) : null;
    if (!line) return next(new ErrorHandler("An item on this order was not found", 400));
    if (!mongoose.Types.ObjectId.isValid(entry?.menuItem)) return next(new ErrorHandler("Choose a menu item for every line", 400));
    const menu = await MenuItem.findOne({ _id: entry.menuItem, isActive: { $ne: false } }).lean();
    if (!menu) return next(new ErrorHandler("A chosen menu item no longer exists", 400));

    const oldName = line.name;
    const wasOpen = line.isOpenItem === true;
    const clash = order.items.some((l) => l !== line && l.menuItem && String(l.menuItem) === String(menu._id));
    line.menuItem = menu._id;
    line.itemId = `${menu._id}${clash ? `-${String(line._id).slice(-4)}` : ""}`;
    line.name = menu.name;
    line.shortName = menu.shortName || "";
    line.unitPrice = Number(menu.price) || 0;
    line.prepTimeLabel = menu.prepTimeLabel || "";
    line.isOpenItem = false;
    if (wasOpen) newlyMatched.push({ menuItem: menu._id, itemId: line.itemId, name: line.name, prepTimeLabel: line.prepTimeLabel, quantity: line.quantity, price: line.unitPrice });
    if (vendor && wasOpen && ["zomato", "swiggy"].includes(vendor)) {
      await AggregatorItemMap.updateOne({ vendor, nameKey: nameKeyOf(oldName) }, { $set: { menuItem: menu._id } }, { upsert: true });
    }
  }
  const live = order.items.filter((i) => i.status !== "cancelled");
  order.subtotal = round2(live.reduce((s, i) => s + i.quantity * i.unitPrice, 0));
  order.totalAmount = order.subtotal;
  order.editLog.push({ at: new Date(), by: req.user?.name || "", source: "manual", summary: `Matched ${lines.length} item${lines.length === 1 ? "" : "s"} to the menu` });
  await order.save();
  // Stock for lines that were not on the menu when the kitchen ticket went out.
  if (order.kotPrinted && newlyMatched.length) await recordAutoConsumption({ order, sentItems: newlyMatched, req });

  const aggs = await aggregatorsFor([order]);
  res.status(200).json({ success: true, status: 200, message: "Items matched", data: present(order, aggs.get(String(order.online.aggregatorOrder))) });
});

// ---- Settings (manager / super admin) ------------------------------------------------------
const getOnlineOrderSettings = catchAsync(async (req, res) => {
  res.status(200).json({ success: true, status: 200, data: await loadSettings() });
});

const updateOnlineOrderSettings = catchAsync(async (req, res) => {
  const set = { defaultPrepMinutes: clamp(req.body?.defaultPrepMinutes, 5, 180, SETTING_DEFAULTS.defaultPrepMinutes) };
  if (req.body?.aggregatorGstMode !== undefined) set.aggregatorGstMode = req.body.aggregatorGstMode === "restaurant" ? "restaurant" : "platform";
  await OnlineOrderSetting.findOneAndUpdate({}, { $set: set }, { upsert: true, new: true, runValidators: true });
  res.status(200).json({ success: true, status: 200, data: await loadSettings() });
});

const sendTestOnlineOrder = catchAsync(async (req, res) => {
  const sample = await MenuItem.find({ isActive: { $ne: false } }).select("name price").limit(2).lean();
  const items = sample.length
    ? sample.map((m, i) => ({ name: m.name, quantity: i + 1, price: Number(m.price) || 100 }))
    : [{ name: "Test item", quantity: 1, price: 100 }];
  const { order } = await createOnlineOrder(
    {
      source: "Zomato",
      externalId: "",
      fulfilment: "delivery",
      paymentMode: "prepaid",
      customer: { name: "Test Customer", phone: "9999999999", address: "12 Sample Street" },
      instructions: "This is a test order — it disappears when you accept or reject it.",
      items,
    },
    { isTest: true }
  );
  res.status(201).json({ success: true, status: 201, data: present(order) });
});

module.exports = {
  listPendingOnlineOrders,
  acceptOnlineOrder,
  rejectOnlineOrder,
  listOnlineOrders,
  markOnlineOrderReady,
  getOnlineBillPreview,
  settleOnlineOrder,
  matchOnlineOrderItems,
  getOnlineOrderSettings,
  updateOnlineOrderSettings,
  sendTestOnlineOrder,
};
