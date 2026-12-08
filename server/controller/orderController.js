const mongoose = require("mongoose");
const { happyHourFields } = require("../utils/happyHourLine");
const { applyHappyHour, rebalanceHappyHour, priceBill } = require("../utils/happyHourApply");
const { isTableHappyHourOff, isTableGraceOn, runningOffers, restoreHappyHour } = require("../utils/happyHourApply");
const { removeHappyHour, removeGrace } = require("../utils/happyHourSwitch");
const { graceMinutesOf } = require("../utils/happyHourRules");
const { rebalanceOrders } = require("../utils/happyHourBuyGet");
const Order = require("../models/Order");
const RestaurantTable = require("../models/RestaurantTable");
const StaffMember = require("../models/StaffMember");
const KitchenTicket = require("../models/KitchenTicket");
const BillSequence = require("../models/BillSequence");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { voidAutoConsumption } = require("../utils/autoPortionConsumption");
const { assertTableNotBillLocked } = require("../utils/finalBillLock");
const OrderTicket = require("../models/OrderTicket");
const { ticketsEnabled, syncOrderTicketsQuietly, transferTickets, cancelTickets } = require("../utils/ticketDocuments");

const { onDutyByTable } = require("../utils/tableWaiters");

const cleanDraftKey = (value) => (/^[A-Za-z0-9_-]{8,64}$/.test(String(value || "")) ? String(value) : "");

// A table's next, new occupancy must always start clean (RestaurantTable.js billDraft comment) —
// every site that resets billPrinted:false/reservedBillNo:"" must reset this alongside them.
// Bug fixed 2026-08-07, see posController.js's identical constant for the full root-cause writeup
// (brain.md §42) — a stale billDraft.billNo otherwise leaks into the next bill on this table via
// RestaurantTablesPOSModule.jsx's initialBillNo fallback chain, causing a permanent 409.
const EMPTY_BILL_DRAFT = {
  customerName: "", customerPhone: "", customerAddress: "",
  isCompany: false, companyName: "", gstin: "",
  billingState: "", billingStateCode: "", billingPincode: "",
  discountAmount: 0, discountLabel: "",
  discountType: "", discountValue: 0, discountReason: "",
  billNo: "", savedAt: null,
};

async function generateTableOrderNo(tableCode, tableId) {
  // Build a short prefix from the table code (e.g. "T5", "B3")
  const prefix = String(tableCode || '').trim().replace(/\s+/g, '') || 'ORD';

  if (!tableId) {
    // Fallback for walk-in / non-table orders
    return `${prefix}-${String(Date.now()).slice(-6)}`;
  }

  // Atomic per-table counter (same BillSequence/$inc/upsert mechanism as every other
  // document-number generator in this codebase, e.g. posController.getNextBillNo) — replaces the
  // old countDocuments() read-then-write, which let two concurrent createOrder calls for the same
  // table both read the same count and race for the same seq, producing a duplicate-key error
  // that fell back to an unreadable Date.now()-suffixed orderNo (agent.md, 2026-09-22 KOT
  // Register number-series fix).
  const seqId = `orderno_${tableId}`;

  // One-time lazy seed for a table that already has order history from BEFORE this counter
  // existed (every table, on deploy day) — without this, the counter would start at 0 and the
  // first new order would collide with an already-used "ORD-{prefix}/001". Cheap _id lookup first
  // so this scan only ever runs once per table, not on every order.
  const alreadySeeded = await BillSequence.exists({ _id: seqId });
  if (!alreadySeeded) {
    const regex = new RegExp(`^ORD-${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(\\d+)$`);
    const existingOrders = await Order.find({ table: tableId }).select('orderNo').lean();
    const maxSeq = existingOrders.reduce((max, o) => {
      const match = String(o.orderNo || '').match(regex);
      return match ? Math.max(max, Number(match[1]) || 0) : max;
    }, 0);
    // $setOnInsert only applies if this call is the one that actually inserts the doc — if two
    // concurrent first-orders both reach here, the loser's upsert matches the winner's
    // already-inserted doc instead and $setOnInsert is a no-op, so the seed value can't be
    // clobbered or double-applied.
    await BillSequence.findOneAndUpdate(
      { _id: seqId },
      { $setOnInsert: { seq: maxSeq } },
      { upsert: true }
    );
  }

  const doc = await BillSequence.findOneAndUpdate(
    { _id: seqId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  const seq = String(doc.seq).padStart(3, '0');
  return `ORD-${prefix}/${seq}`;
}

// Single Item Transfer numbering (2026-09-23, explicit user requirement — overrides the standard
// "fresh independent number, traceable via sourceOrderNo/sourceTableName" convention on purpose):
// a transferred item's new order takes the SOURCE order's own number with a "/N" suffix, e.g. the
// source "ORD-TE4/004" produces "ORD-TE4/004/1", then "/2" for a second item later transferred off
// the SAME source order, etc. Atomic per-source-order counter — same BillSequence/$inc/upsert
// mechanism as generateTableOrderNo above, keyed by the source order's own number so two items
// transferred off the same order in quick succession never collide on "/1".
async function generateTransferOrderNo(sourceOrderNo) {
  const base = String(sourceOrderNo || '').trim();
  if (!base) return null;
  const seqId = `transferno_${base}`;
  const doc = await BillSequence.findOneAndUpdate(
    { _id: seqId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `${base}/${doc.seq}`;
}

function buildItems(items = [], existingItems = []) {
  const existingItemMap = new Map(
    (existingItems || []).map((item) => {
      const key = String(item.itemId || item._id || "").trim();
      return [key, item];
    })
  );

  return items.map((item) => {
    const isUomItem = !!item.selectedUom;
    const rawQty = Number(item.quantity) || 0;
    const quantity = isUomItem ? Math.max(0.001, rawQty) : Math.max(1, rawQty || 1);
    const unitPrice = Math.max(0, Number(item.unitPrice ?? item.price) || 0);
    const itemKey = String(item.itemId || item._id || "").trim();
    const existingItem = existingItemMap.get(itemKey);
    const requestedSentQuantity = Number(item.sentQuantity);
    const sentQuantity = Number.isFinite(requestedSentQuantity)
      ? Math.max(0, Math.min(quantity, requestedSentQuantity))
      : Math.max(0, Math.min(quantity, Number(existingItem?.sentQuantity) || 0));

    const isOpenItem = !!item.isOpenItem;

    return {
      // Open Items never carry a real MenuItem ref — trusting item.menuItem for them would let
      // a tampered payload attach an arbitrary item's category/price via the ref. Only a
      // catalog-picked item (isOpenItem false) may set this.
      menuItem: isOpenItem ? null : (item.menuItem || null),
      itemId: item.itemId || "",
      name: String(item.name || "").trim(),
      shortName: String(item.shortName || '').trim(),
      quantity,
      unitPrice,
      ...(isUomItem ? { selectedUom: item.selectedUom, uomFactor: Number(item.uomFactor) || 1 } : {}),
      ...(item.rateLabel ? { rateLabel: String(item.rateLabel).trim() } : {}),
      ...happyHourFields(item),
      prepTimeLabel: String(item.prepTimeLabel || item.prepTime || "").trim(),
      notes: String(item.notes || "").trim(),
      sentQuantity,
      status: item.status || "pending",
      isOpenItem,
      // Only trust a client-sent category for Open Items (auto-set client-side from the
      // table's isBar flag) — catalog items keep deriving category live from the MenuItem
      // join everywhere it's read, never from a client-sent value.
      category: isOpenItem ? String(item.category || "").trim() : "",
      // Print Station override (2026-08-10) — same isOpenItem-only trust boundary as category
      // above. Catalog items always resolve their station live from MenuItem.kotStation; only an
      // Open Item (no MenuItem to derive it from) may set this directly.
      kotStation: isOpenItem && mongoose.Types.ObjectId.isValid(item.kotStation) ? item.kotStation : null,
    };
  });
}

function calculateTotals(items = []) {
  // A cancelled line (Single Item Cancel, 2026-08-10) was never collected — exclude it here so
  // every downstream total (order.totalAmount, table.runningBill via recalculateTableTotals
  // below, which sums o.totalAmount) is correct without needing its own separate filter.
  const subtotal = items
    .filter((item) => item.status !== "cancelled")
    .reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  return { subtotal, totalAmount: subtotal };
}

// Edit Log (added 2026-07-26) — same append-only pattern as HotelBooking.editLog /
// hotelMasterController.js's pushEditLog() (brain.md §15.17), reimplemented locally per this
// codebase's established per-file small-helper duplication convention.
function pushEditLog(order, req, source, summary) {
  order.editLog = order.editLog || [];
  order.editLog.push({ at: new Date(), by: req.user?.name || "", source, summary });
}

function orderItemKey(item) {
  return String(item.itemId || item.name || "").trim().toLowerCase();
}

// Field-level + item-level diff for a manual order edit — mirrors hotelMasterController.js's
// buildEditSummary() in spirit (before/after diff, one segment per change), but specialized for
// an order's items array (add/remove/quantity/notes) since that's the actual content of a KOT,
// plus a handful of order-level fields a manual edit can also touch.
function buildOrderEditSummary(before, after) {
  const changes = [];
  const beforeItems = before.items || [];
  const afterItems = after.items || [];
  const beforeMap = new Map(beforeItems.map((item) => [orderItemKey(item), item]));
  const afterKeys = new Set();

  afterItems.forEach((item) => {
    const key = orderItemKey(item);
    afterKeys.add(key);
    const prev = beforeMap.get(key);
    if (!prev) {
      changes.push(`Added ${item.name} ×${item.quantity}`);
    } else if (Number(prev.quantity) !== Number(item.quantity)) {
      changes.push(`${item.name}: Qty ${prev.quantity} → ${item.quantity}`);
    } else if (String(prev.notes || "") !== String(item.notes || "")) {
      changes.push(`${item.name}: Note changed`);
    }
  });
  beforeItems.forEach((item) => {
    const key = orderItemKey(item);
    if (!afterKeys.has(key)) changes.push(`Removed ${item.name} ×${item.quantity}`);
  });

  const FIELDS = [
    ["guests", "Guests"], ["notes", "Order Notes"], ["tableName", "Table"], ["waiterName", "Waiter"],
  ];
  FIELDS.forEach(([key, label]) => {
    const a = before[key];
    const b = after[key];
    if (String(a ?? "") !== String(b ?? "")) changes.push(`${label}: ${a || "—"} → ${b || "—"}`);
  });

  return changes.length ? changes.join("; ") : "Order edited (no changes detected)";
}

async function recalculateTableTotals(tableId) {
  if (!tableId) return;
  const activeOrders = await Order.find({
    table: tableId,
    status: { $nin: ["completed", "cancelled"] },
  }).sort({ startedAt: -1, createdAt: -1 });

  // Only orders that actually have items count as "Occupied".
  // An empty 'ordering' order (created when a table is first opened but
  // before any items are added) should not mark the table as Occupied.
  const ordersWithItems = activeOrders.filter(o => o.items && o.items.length > 0);

  if (!ordersWithItems.length) {
    await RestaurantTable.findByIdAndUpdate(tableId, {
      status: "Available",
      guestsCurrent: 0,
      runningBill: 0,
      startedAt: null,
      billPrinted: false,
      reservedBillNo: "",
      billDraft: EMPTY_BILL_DRAFT,
      splitBillSession: null,
    });
  } else {
    const latestActiveOrder = ordersWithItems[0];
    const totalRunningBill = ordersWithItems.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
    const totalGuests = ordersWithItems.reduce((max, o) => Math.max(max, Number(o.guests) || 1), 1);

    // billPrinted deliberately omitted here — it's a direct staff action (Print Final Bill,
    // see tableController.markTableBillPrinted), not something derived from order line items.
    // Leaving it out of this $set means it's untouched by every other order edit/KOT save on
    // this table; only the "table genuinely empty" branch above explicitly clears it.
    await RestaurantTable.findByIdAndUpdate(tableId, {
      status: "Occupied",
      guestsCurrent: totalGuests,
      runningBill: totalRunningBill,
      startedAt: latestActiveOrder.startedAt || null,
    });
  }
}

// When Buy X Get Y moved free units: send the stored order, and tell the screen to reload the
// table if another KOT changed too.
async function withRecount(order, recountedIds) {
  if (!recountedIds.length) return order;
  const fresh = await Order.findById(order._id).populate("table", "code name area status").populate("waiter", "name role phoneNumber status");
  return { ...fresh.toObject(), happyHourRefresh: recountedIds.some((id) => id !== String(order._id)) };
}

const createOrder = catchAsync(async (req, res, next) => {
  let items = buildItems(req.body.items || []);

  let table = null;
  if (req.body.table) {
    table = await RestaurantTable.findById(req.body.table);
  }

  // A new KOT round of a table with Happy Hour turned off stays off.
  const happyHourOff = req.tenant?.happyHourEnabled === true && (await isTableHappyHourOff(table?._id));

  // A new KOT round also keeps a grace time that was turned on for the table.
  const graceOn = req.tenant?.happyHourEnabled === true && (await isTableGraceOn(table?._id));

  // Lines copied from another order (a new KOT round, an item transfer) are earlier sales and
  // keep the price they came with.
  if (!req.body.carriedItems && !req.body.transferFromOrderNo) {
    items = await applyHappyHour(req, {
      items,
      order: { table: table?._id || null, orderType: req.body.orderType || "dine-in", isEvent: !!req.body.isEvent, happyHourOff, graceOn },
    });
  }
  const { subtotal, totalAmount } = calculateTotals(items);

  let waiter = null;
  if (req.body.waiter) {
    waiter = await StaffMember.findById(req.body.waiter);
  } else if (!req.body.waiterName && table?.assignedWaiters?.length) {
    // Nobody was picked and the table has exactly one waiter on duty: the order is theirs.
    const onDuty = (await onDutyByTable([table._id])).get(String(table._id));
    if (onDuty?.length === 1) waiter = onDuty[0];
  }

  // The web screen shows a new order before it is saved, under an id it made itself. An id already in
  // use is refused by the database, so this can never overwrite another order.
  const clientOrderId = /^[a-f0-9]{24}$/i.test(String(req.body.clientOrderId || "")) ? req.body.clientOrderId : null;

  const baseOrderData = {
    ...(clientOrderId && { _id: clientOrderId }),
    table: table?._id || null,
    tableCode: req.body.tableCode || table?.code || "",
    tableName: req.body.tableName || table?.name || "",
    guests: Number(req.body.guests) || 1,
    waiter: waiter?._id || null,
    waiterName: req.body.waiterName || waiter?.name || "",
    orderType: req.body.orderType || "dine-in",
    // Event switch chosen when the table was opened (was not saved here before 2026-11-25).
    isEvent: !!req.body.isEvent,
    ...(happyHourOff && { happyHourOff }),
    // Bar/Dine toggle for a Room Service order (2026-09-19, agent.md) — createOrder silently
    // dropped this even after the client started sending it, since baseOrderData never read it
    // off req.body at all. Without it, every room-service order was created with the schema
    // default ("dine") regardless of what staff picked, so a bar item ordered via Room Service
    // kept showing under Restaurant (Food) in the hotel Guest Account folio.
    roomServiceBillMode: req.body.roomServiceBillMode === "bar" ? "bar" : "dine",
    status: req.body.status || (items.length ? "pending" : "ordering"),
    items,
    notes: String(req.body.notes || "").trim(),
    kotPrinted: Boolean(req.body.kotPrinted),
    ...(cleanDraftKey(req.body.ticketDraftKey) && { ticketDraftKey: cleanDraftKey(req.body.ticketDraftKey) }),
    hotelRoomNumber: String(req.body.hotelRoomNumber || "").trim(),
    hotelGuestName:  String(req.body.hotelGuestName  || "").trim(),
    hotelBookingId:  req.body.hotelBookingId || null,
    subtotal,
    totalAmount,
    taxAmount: Number(req.body.taxAmount) || 0,
    discountAmount: Number(req.body.discountAmount) || 0,
    startedAt: req.body.startedAt || new Date(),
    // First Edit Log entry = who created the KOT/order (Sinclairs point 57 — KOT Register's Edit
    // Log should show the user who created the entry). Later edits/cancels append after this.
    editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: "KOT created" }],
  };

  // Generate orderNo and create — retry once on duplicate-key collision. generateTableOrderNo's
  // per-table counter is now atomic ($inc via BillSequence), so this can only still collide on a
  // client-supplied req.body.orderNo or a genuinely stale table id; retry pulls a fresh atomic
  // number from the SAME sequence instead of the old Date.now()-suffixed fallback, so the KOT
  // Register's order-number column stays in the clean sequential series even on retry.
  const tableCode = req.body.tableCode || table?.code || table?.name || '';
  // transferFromOrderNo (2026-09-23, Single Item Transfer's own numbering scheme — see
  // generateTransferOrderNo above) — set only by handleTransferOrderItem's createRestaurantOrder
  // call (RestaurantTablesPOSModule.jsx); every other caller omits it and gets the normal
  // per-table sequence untouched.
  const transferFromOrderNo = String(req.body.transferFromOrderNo || '').trim();
  let order;
  try {
    const orderNo = req.body.orderNo
      || (transferFromOrderNo && await generateTransferOrderNo(transferFromOrderNo))
      || await generateTableOrderNo(tableCode, table?._id || null);
    order = await Order.create({ ...baseOrderData, orderNo });
  } catch (firstErr) {
    if (firstErr.code !== 11000) throw firstErr;
    // The same order sent twice: a new number would not help.
    if (firstErr.keyPattern?._id) return next(new ErrorHandler("This order has already been saved. Please refresh.", 409));
    const fallbackNo = transferFromOrderNo
      ? await generateTransferOrderNo(transferFromOrderNo)
      : await generateTableOrderNo(tableCode, table?._id || null);
    order = await Order.create({ ...baseOrderData, orderNo: fallbackNo });
  }

  const recounted = await rebalanceHappyHour(req, { tableId: table?._id, orderId: order._id, totalsOf: calculateTotals });

  if (table) {
    await recalculateTableTotals(table._id);
  }

  if (transferFromOrderNo) {
    await transferTickets(req, transferFromOrderNo, order._id).catch((error) => console.error("[tickets] transfer failed:", error.message));
  } else if (order.kotPrinted) {
    // Room service saves its order as already sent to the kitchen.
    await syncOrderTicketsQuietly(req, order._id);
  }

  res.status(201).json({
    success: true,
    status: 201,
    message: "Order created successfully",
    data: await withRecount(order, recounted),
  });
});

const getOrders = catchAsync(async (req, res) => {
  const filter = {};
  if (req.query.status && req.query.status !== "all") filter.status = req.query.status;
  // active=true (2026-09-16, agent.md — table-click/floor-load taking 5-6s) — the restaurant
  // floor-view snapshot (client/src/api/restaurant.js fetchRestaurantSnapshot) only ever reads
  // non-completed/non-cancelled orders (useRestaurantFloor.js's tableOrders explicitly filters
  // both statuses out), so fetching every order ever placed for that call — unbounded, populated,
  // sorted — was pure waste that grew slower every day a tenant stayed in business. Opt-in flag so
  // every other caller of this same endpoint (reports, order history, etc.) is unaffected.
  else if (req.query.active === "true") filter.status = { $nin: ["completed", "cancelled"] };
  if (req.query.orderType) filter.orderType = req.query.orderType;
  if (req.query.table) filter.table = req.query.table;
  // recent=true: the open orders plus those of the last 24 hours, for a screen that shows one table's
  // sitting and its cancelled or copied KOTs without loading the table's whole history.
  if (req.query.recent === "true" && !filter.status) {
    filter.$or = [
      { status: { $nin: ["completed", "cancelled"] } },
      { startedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    ];
  }
  if (req.query.search) filter.$text = { $search: String(req.query.search).trim() };
  // An online order nobody has answered yet lives only in the ringing alert (Accept / Reject); it is
  // not an order of the restaurant until it is accepted.
  filter["online.status"] = { $ne: "new" };

  const orders = await Order.find(filter)
    .populate("table", "code name area status")
    .populate("waiter", "name role phoneNumber status")
    .sort({ startedAt: -1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Orders fetched successfully",
    count: orders.length,
    data: orders,
  });
});

const getOrderById = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id)
    .populate("table", "code name area status")
    .populate("waiter", "name role phoneNumber status");
  if (!order) return next(new ErrorHandler("Order not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Order fetched successfully",
    data: order,
  });
});

const updateOrder = catchAsync(async (req, res, next) => {
  const existing = await Order.findById(req.params.id);
  if (!existing) return next(new ErrorHandler("Order not found", 404));

  // Table Operations Lockdown (2026-09-13, agent.md) — Edit KOT is Super-Admin-only once this
  // table's Final Bill has been printed.
  if (existing.table) {
    const existingTable = await RestaurantTable.findById(existing.table).select("billPrinted");
    assertTableNotBillLocked(existingTable, req, "edit this KOT");
  }

  // Snapshot BEFORE mutating — only orders that already had a KOT sent (kotPrinted) get an Edit
  // Log entry, so building the initial cart (still "ordering", no KOT yet) never spams the log.
  const before = existing.toObject();
  const wasKotSent = existing.kotPrinted === true;

  const updates = { ...req.body };
  // Only the switch endpoint, which checks the role, may change these.
  delete updates.happyHourOff;
  delete updates.happyHourSnapshot;
  delete updates.happyHourGraceUntil;
  delete updates.ticketRev;
  delete updates.ticketDraftKey;
  if (updates.items) {
    const happyHourOff = Boolean(existing.happyHourOff) || (await isTableHappyHourOff(existing.table));
    const graceOn = existing.happyHourGraceUntil > new Date() || (await isTableGraceOn(existing.table));
    updates.items = await applyHappyHour(req, {
      existingItems: existing.items || [],
      items: buildItems(updates.items, existing.items || []),
      order: {
        table: existing.table,
        orderType: updates.orderType || existing.orderType,
        isEvent: updates.isEvent ?? existing.isEvent,
        startedAt: existing.startedAt,
        happyHourOff,
        graceOn,
      },
    });
    const totals = calculateTotals(updates.items);
    updates.subtotal = totals.subtotal;
    updates.totalAmount = totals.totalAmount;
  }

  const order = await Order.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
    .populate("table", "code name area status")
    .populate("waiter", "name role phoneNumber status");

  if (wasKotSent) {
    const summary = buildOrderEditSummary(before, order.toObject());
    await Order.findByIdAndUpdate(order._id, {
      // Optional here on purpose: normal order updates use this same route without a remark.
      $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "manual", summary, remark: String(req.body.editRemark || "").trim() } },
    });
  }

  if (existing.table && String(existing.table) !== String(order.table?._id)) {
    await recalculateTableTotals(existing.table);
    // Table transfer / merge: the order's tickets follow it to the new table.
    if (ticketsEnabled(req)) {
      await OrderTicket.updateMany({ order: order._id }, { table: order.table?._id || null, tableName: order.tableName || "" });
    }
  }
  // Quantities taken off an order are cancelled on its tickets. New quantities wait for Send KOT.
  if (updates.items) {
    await syncOrderTicketsQuietly(req, order._id, { mode: "adjust", reason: String(req.body.editRemark || "").trim() || "Order edited" });
  }

  const recounted = updates.items
    ? await rebalanceHappyHour(req, { tableId: order.table?._id, orderId: order._id, totalsOf: calculateTotals })
    : [];

  if (order.table) {
    await recalculateTableTotals(order.table._id);
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Order updated successfully",
    data: await withRecount(order, recounted),
  });
});

const updateOrderStatus = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) return next(new ErrorHandler("Order not found", 404));

  const previousStatus = order.status;
  order.status = req.body.status || order.status;
  if (["completed", "cancelled"].includes(order.status)) {
    order.closedAt = new Date();
  }
  if (order.kotPrinted && previousStatus !== order.status) {
    pushEditLog(order, req, "system", `Status changed: ${previousStatus} → ${order.status}`);
  }
  await order.save();

  if (order.table) {
    await recalculateTableTotals(order.table);
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Order status updated successfully",
    data: order,
  });
});

// Soft-cancel: keeps the order in the DB (status: cancelled) with a mandatory remark, so it
// shows up in the Cancel KOT Report — unlike deleteOrder below, which permanently removes the
// record and is only used for discarding never-sent draft orders.
const cancelOrder = catchAsync(async (req, res, next) => {
  const remark = String(req.body.remark || "").trim();
  if (!remark) return next(new ErrorHandler("Cancellation remark is required", 400));

  const order = await Order.findById(req.params.id);
  if (!order) return next(new ErrorHandler("Order not found", 404));

  // Table Operations Lockdown (2026-09-13, agent.md) — Cancel KOT is Super-Admin-only once this
  // table's Final Bill has been printed.
  if (order.table) {
    const orderTable = await RestaurantTable.findById(order.table).select("billPrinted");
    assertTableNotBillLocked(orderTable, req, "cancel this KOT");
  }

  order.status = "cancelled";
  order.cancelRemark = remark;
  order.cancelledAt = new Date();
  order.cancelledBy = String(req.body.cancelledBy || "").trim();
  order.closedAt = new Date();
  pushEditLog(order, req, "system", `Order cancelled — ${remark}`);
  await order.save();

  // KitchenTickets are a live-queue construct only (the Kitchen Display board renders every
  // ticket it finds and only knows about cooking/ready/served) — never a report source of
  // truth, so delete it here exactly like clearTable() does, instead of leaving a "cancelled"
  // ticket the KDS board doesn't know how to render.
  await KitchenTicket.deleteMany({ order: order._id });
  // KOT / BOT documents stay in their registers, marked cancelled.
  await syncOrderTicketsQuietly(req, order._id, { mode: "adjust", reason: remark });

  // Portion Control auto-consumption (brain.md §142) — a cancelled order's already-sent items
  // never actually get served, so void every auto-consumption row this order produced.
  await voidAutoConsumption(order._id);

  if (order.table) {
    await rebalanceHappyHour(req, { tableId: order.table, orderId: order._id, totalsOf: calculateTotals });
    await recalculateTableTotals(order.table);
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Order cancelled successfully",
    data: order,
  });
});

// Single Item Cancel (2026-08-10) — cancels ONE item on an already-confirmed order without
// touching the rest of the order/KOT (contrast with cancelOrder above, which cancels everything
// and hard-deletes the whole KitchenTicket). Mirrors cancelOrder's mandatory-reason + audit-field
// pattern, one level down.
const cancelOrderItem = catchAsync(async (req, res, next) => {
  const reason = String(req.body.reason || "").trim();
  if (!reason) return next(new ErrorHandler("Cancellation reason is required", 400));

  const order = await Order.findById(req.params.id);
  if (!order) return next(new ErrorHandler("Order not found", 404));

  // Table Operations Lockdown (2026-09-13, agent.md) — Cancel KOT is Super-Admin-only once this
  // table's Final Bill has been printed.
  if (order.table) {
    const orderTable = await RestaurantTable.findById(order.table).select("billPrinted");
    assertTableNotBillLocked(orderTable, req, "cancel this KOT");
  }

  const item = order.items.id(req.params.itemId);
  if (!item) return next(new ErrorHandler("Item not found on this order", 404));
  if (item.status === "cancelled") return next(new ErrorHandler("This item is already cancelled", 400));

  item.status = "cancelled";
  item.cancelReason = reason;
  item.cancelledAt = new Date();
  item.cancelledBy = req.user?.name || "";

  const { subtotal, totalAmount } = calculateTotals(order.items);
  order.subtotal = subtotal;
  order.totalAmount = totalAmount;
  pushEditLog(order, req, "system", `Item cancelled — ${item.name} ×${item.quantity} — ${reason}`);
  await order.save();

  // Portion Control auto-consumption (brain.md §142) — void just this item's own auto rows,
  // leaving every other still-live item's ingredient consumption on this order untouched.
  await voidAutoConsumption(order._id, item.itemId);

  // Mirror the cancellation onto any still-live KitchenTicket for this order so the Kitchen
  // Display (Kitchen.jsx) actually shows it — matched by itemId (the same business key
  // buildItems/serializeOrderItems already key on), first not-yet-done/not-already-cancelled
  // match only (a repeated item across multiple KOT batches would otherwise all flip together).
  const tickets = await KitchenTicket.find({ order: order._id });
  for (const ticket of tickets) {
    const ticketItem = ticket.items.find((ti) => ti.itemId === item.itemId && !ti.done && !ti.cancelled);
    if (ticketItem) {
      ticketItem.cancelled = true;
      await ticket.save();
      break;
    }
  }

  const recounted = await rebalanceHappyHour(req, { tableId: order.table, orderId: order._id, totalsOf: calculateTotals });

  if (order.table) {
    await recalculateTableTotals(order.table);
  }
  await syncOrderTicketsQuietly(req, order._id, { mode: "adjust", reason });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Item cancelled successfully",
    data: await withRecount(order, recounted),
  });
});

const deleteOrder = catchAsync(async (req, res, next) => {
  const order = await Order.findById(req.params.id);
  if (!order) return next(new ErrorHandler("Order not found", 404));

  // "Deleted" -> "Cancelled" (2026-09-02, client requirements batch — brain.md §145). This
  // endpoint's own long-standing comment already documented it as "only used for discarding
  // never-sent draft orders" — a real order (a KOT was actually sent to the kitchen) must never
  // silently disappear with no audit trail. That intent was never enforced here; the client UI
  // (Order.jsx) has separately been fixed to route a real order through cancelOrder instead, but
  // this guard is the actual close of the gap — it holds even if some other future caller (a
  // script, a different screen) tries to hard-delete a real order directly.
  if (order.kotPrinted) {
    return next(new ErrorHandler("This order already has a KOT sent to the kitchen and cannot be deleted — use Cancel Order instead so it stays on record.", 400));
  }

  await KitchenTicket.deleteMany({ order: order._id });
  // Portion Control auto-consumption (brain.md §142) — this path is documented as "never-sent
  // draft orders only", but voiding is a cheap no-op when nothing was ever recorded, so it's a
  // safety net rather than an assumption that a sent order can never reach here.
  await voidAutoConsumption(order._id);
  await cancelTickets([order._id], "Order discarded", req.user?.name || "");
  await Order.findByIdAndDelete(order._id);

  if (order.table) {
    await rebalanceHappyHour(req, { tableId: order.table, orderId: order._id, totalsOf: calculateTotals });
  }

  if (order.table) {
    await recalculateTableTotals(order.table);
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Order deleted successfully",
  });
});

// Returns all room-service orders with KOT printed but not yet settled
const getRoomServicePending = catchAsync(async (req, res) => {
  const orders = await Order.find({
    orderType: 'room-service',
    kotPrinted: true,
    status: { $nin: ['completed', 'cancelled'] },
  })
    .populate('waiter', 'name')
    .sort({ startedAt: -1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: 'Room service pending orders fetched successfully',
    count: orders.length,
    data: orders,
  });
});

// Take Away / Delivery carts live in the browser until payment, so the screen asks for Happy Hour
// prices as items are added. Same rules as a saved order; nothing is written.
const quoteHappyHour = catchAsync(async (req, res) => {
  const asList = (value) => (Array.isArray(value) ? value : []);
  const graceOn = req.body.happyHourGrace === true;
  // removeGrace is sent when grace time is turned off for a cart.
  const without = (list) => (req.body.removeGrace === true && req.tenant?.happyHourEnabled === true ? removeGrace(list) : list);
  const priced = await applyHappyHour(req, {
    existingItems: without(asList(req.body.previousItems)),
    items: without(asList(req.body.items)),
    order: {
      table: null,
      orderType: String(req.body.orderType || "take-away"),
      isEvent: false,
      happyHourOff: req.body.happyHourOff === true,
      graceOn,
    },
  });
  let items = priced;
  if (req.tenant?.happyHourEnabled === true && req.body.happyHourOff !== true) {
    items = rebalanceOrders([{ key: "cart", items: priced }])[0].items;
    // billStage is sent when the cart's bill is about to be made.
    if (["open", "print"].includes(req.body.billStage)) {
      const cart = { key: "cart", items, orderType: String(req.body.orderType || "take-away") };
      const options = { stage: req.body.billStage, printed: false, graceMinutes: graceOn ? graceMinutesOf(req.tenant) : 0 };
      items = (await priceBill([cart], options))[0].items;
    }
  }

  res.status(200).json({ success: true, status: 200, message: "Happy Hour prices", data: items });
});

// Called before a table's bill is printed, paid or split, so bill-time offers show on that bill.
const applyTableBillHappyHour = catchAsync(async (req, res, next) => {
  const done = (changed) => res.status(200).json({ success: true, status: 200, message: "Happy Hour bill prices", data: { changed } });
  if (req.tenant?.happyHourEnabled !== true) return done(false);

  const { tableId } = req.body;
  if (!mongoose.Types.ObjectId.isValid(tableId)) return next(new ErrorHandler("A table is required", 400));

  const table = await RestaurantTable.findById(tableId).select("billPrinted splitBillSession");
  if (!table) return next(new ErrorHandler("Table not found", 404));
  // A split in progress has already shared the bill out, so its prices must not move.
  if (table.splitBillSession) return done(false);
  if (await isTableHappyHourOff(tableId)) return done(false);

  const orders = await Order.find({ table: tableId, status: { $nin: ["completed", "cancelled"] } }).sort({ createdAt: 1 }).lean();
  const priced = await priceBill(
    orders.map((o) => ({ key: String(o._id), items: o.items, orderType: o.orderType, isEvent: o.isEvent })),
    {
      stage: req.body.stage === "print" ? "print" : "open",
      printed: Boolean(table.billPrinted),
      graceMinutes: (await isTableGraceOn(tableId)) ? graceMinutesOf(req.tenant) : 0,
    }
  );
  const changed = priced.filter((o) => o.changed);

  for (const { key, items } of changed) {
    await Order.updateOne({ _id: key }, { items, ...calculateTotals(items) });
  }
  if (changed.length) await recalculateTableTotals(tableId);

  return done(changed.length > 0);
});

// What the order screen shows while Happy Hour is running.
const getRunningHappyHour = catchAsync(async (req, res) => {
  const data = req.tenant?.happyHourEnabled === true ? await runningOffers(new Date(), graceMinutesOf(req.tenant)) : [];
  res.status(200).json({ success: true, status: 200, message: "Running Happy Hour offers", data });
});

// Turns Happy Hour off, or on again, for a table's current order. Who may do it is checked by the
// route ("happy-hour-switch" permission).
const setTableHappyHour = catchAsync(async (req, res, next) => {
  if (req.tenant?.happyHourEnabled !== true) return next(new ErrorHandler("This feature is not enabled for this property", 403));

  // Either { tableId, off } while an offer is running, or { tableId, grace } after it has ended.
  const { tableId, off, grace } = req.body;
  const isGraceSwitch = typeof grace === "boolean";
  if (!mongoose.Types.ObjectId.isValid(tableId) || (!isGraceSwitch && typeof off !== "boolean")) {
    return next(new ErrorHandler("Could not change Happy Hour. Please refresh the page and try again.", 400));
  }

  let graceUntil = null;
  if (grace === true) {
    const ending = (await runningOffers(new Date(), graceMinutesOf(req.tenant))).filter((offer) => offer.grace);
    if (!ending.length) return next(new ErrorHandler("The grace time is over", 400));
    graceUntil = new Date(Math.max(...ending.map((offer) => offer.endsAt.getTime())));
  }

  const table = await RestaurantTable.findById(tableId).select("billPrinted splitBillSession");
  if (!table) return next(new ErrorHandler("Table not found", 404));
  assertTableNotBillLocked(table, req, "change Happy Hour");
  if (table.splitBillSession) return next(new ErrorHandler("Happy Hour cannot be changed while the bill is being split", 400));

  const orders = await Order.find({ table: tableId, status: { $nin: ["completed", "cancelled"] } }).sort({ createdAt: 1 }).lean();
  if (!orders.length) return next(new ErrorHandler("This table has no open order", 400));

  const summary = isGraceSwitch
    ? `Happy Hour grace time turned ${grace ? "on" : "off"} for this order`
    : off
      ? "Happy Hour turned off for this order"
      : "Happy Hour turned on for this order";
  const logFor = (order) => (order.kotPrinted ? { editLog: { at: new Date(), by: req.user?.name || "", source: "system", summary } } : null);

  for (const order of orders) {
    const log = logFor(order);
    let change;

    if (grace === true) {
      // An order that was off gets its earlier offers back too. Items already on it are not repriced.
      const items = order.happyHourOff
        ? await restoreHappyHour({ snapshot: order.happyHourSnapshot || [], items: order.items, order })
        : null;
      change = {
        $set: { happyHourGraceUntil: graceUntil, ...(items && { items, ...calculateTotals(items) }) },
        ...(items && { $unset: { happyHourOff: 1, happyHourSnapshot: 1 } }),
      };
    } else if (grace === false) {
      const items = removeGrace(order.items);
      change = { $set: { items, ...calculateTotals(items) }, $unset: { happyHourGraceUntil: 1 } };
    } else if (off) {
      // An order that is already off keeps its first snapshot.
      if (order.happyHourOff) continue;
      const items = removeHappyHour(order.items);
      change = { $set: { items, ...calculateTotals(items), happyHourOff: true, happyHourSnapshot: order.items } };
    } else {
      if (!order.happyHourOff) continue;
      const items = await restoreHappyHour({ snapshot: order.happyHourSnapshot || [], items: order.items, order });
      change = { $set: { items, ...calculateTotals(items) }, $unset: { happyHourOff: 1, happyHourSnapshot: 1 } };
    }

    await Order.updateOne({ _id: order._id }, { ...change, ...(log && { $push: log }) });
  }

  await rebalanceHappyHour(req, { tableId, totalsOf: calculateTotals });
  await recalculateTableTotals(tableId);

  // The screen replaces just these orders instead of reloading everything.
  const updated = await Order.find({ table: tableId, status: { $nin: ["completed", "cancelled"] } })
    .populate("table", "code name area status")
    .populate("waiter", "name role phoneNumber status")
    .lean();

  res.status(200).json({ success: true, status: 200, message: summary, data: { off, orders: updated } });
});

// Kitchen notes typed against items before the KOT is sent, kept on the order so a reprint shows them
// (used by the compact KOT). Only the note field of the matching lines is written, in one update, so
// nothing else on the order (quantities, sentQuantity) can be overwritten.
// Body: { notes: { [itemId]: "text" } }
const updateItemNotes = catchAsync(async (req, res, next) => {
  const entries = Object.entries(req.body.notes && typeof req.body.notes === "object" ? req.body.notes : {})
    .filter(([itemId, note]) => itemId && typeof note === "string")
    .slice(0, 100);
  if (!entries.length) return next(new ErrorHandler("No item notes to save", 400));

  const set = {};
  const arrayFilters = [];
  entries.forEach(([itemId, note], index) => {
    set[`items.$[line${index}].notes`] = note.trim().slice(0, 200);
    arrayFilters.push({ [`line${index}.itemId`]: itemId });
  });
  const result = await Order.updateOne({ _id: req.params.id }, { $set: set }, { arrayFilters });
  if (!result.matchedCount) return next(new ErrorHandler("Order not found", 404));
  res.status(200).json({ success: true, status: 200, message: "Item notes saved" });
});

module.exports = {
  // Shared with qrOrderController.js, which creates a table order from a customer's QR order.
  buildItems,
  calculateTotals,
  generateTableOrderNo,
  recalculateTableTotals,
  updateItemNotes,
  getRunningHappyHour,
  setTableHappyHour,
  applyTableBillHappyHour,
  quoteHappyHour,
  createOrder,
  getOrders,
  getOrderById,
  updateOrder,
  updateOrderStatus,
  cancelOrder,
  cancelOrderItem,
  deleteOrder,
  getRoomServicePending,
};
