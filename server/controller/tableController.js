const RestaurantTable = require("../models/RestaurantTable");
const Order = require("../models/Order");
const KitchenTicket = require("../models/KitchenTicket");
const { cancelTickets } = require("../utils/ticketDocuments");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { assertTableNotBillLocked } = require("../utils/finalBillLock");
const { getCurrentBusinessDate } = require("../utils/businessDate");
const { activeWaiters, sanitizeWaiterIds, isSamePerson, isWaiterRole } = require("../utils/tableWaiters");

const ASSIGNED_WAITERS = { path: "assignedWaiters", select: "name status avatar", match: { active: true } };

// Legacy text-based classification — kept ONLY as a fallback for tables saved before the
// explicit `isBar` field existed (see RestaurantTable.js). Never used to classify a NEW table.
function legacyIsBarArea(area = "") {
  return String(area).trim().toUpperCase().includes("BAR");
}

// Every table's real bar/dining membership: trust the explicit field when present, otherwise
// fall back to the legacy text-match so existing tables don't silently flip sections.
function resolveIsBar(table = {}) {
  return table.isBar ?? legacyIsBarArea(table.area);
}

function extractTrailingNumber(value = "") {
  const match = String(value)
    .trim()
    .toUpperCase()
    .match(/(\d+)$/);

  return match ? Number(match[1]) : 0;
}

async function buildNextTableIdentity(area = "", isBar = false) {
  const prefix = isBar ? "B" : "T";
  const tables = await RestaurantTable.find({ isActive: true }).select("code name area isBar").lean();

  const nextNumber =
    tables.reduce((maxNumber, table) => {
      if (resolveIsBar(table) !== isBar) return maxNumber;

      const tableNumber = Math.max(extractTrailingNumber(table?.code), extractTrailingNumber(table?.name));
      return Math.max(maxNumber, tableNumber);
    }, 0) + 1;

  return {
    code: `${prefix}${nextNumber}`,
    name: `${prefix} ${nextNumber}`,
  };
}

function buildArchivedTableIdentity(table = {}) {
  const archiveSuffix = `DELETED-${Date.now()}`;
  const archivedCodeBase = String(table.code || "TABLE").trim().toUpperCase() || "TABLE";
  const archivedNameBase = String(table.name || "TABLE").trim().toUpperCase() || "TABLE";

  return {
    code: `${archivedCodeBase}-${archiveSuffix}`,
    name: `${archivedNameBase}-${archiveSuffix}`,
  };
}

const createTable = catchAsync(async (req, res, next) => {
  const area = String(req.body.area || "").trim();
  const seats = Number(req.body.seats);
  // Explicit from the client (which Dining/Bar section the table was created under) — NOT
  // re-derived from the area text, so an area like "Indoor" can be tagged Bar or Dining
  // depending on context. Falls back to the legacy text-match only if the client omits it
  // (e.g. an older client build), never silently guessing against a client-provided value.
  const isBar = "isBar" in req.body ? Boolean(req.body.isBar) : legacyIsBarArea(area);
  // Channel Master zone (2026-11-22) — the client doesn't send this yet (CreateTableDialog.jsx
  // still only offers the two built-in Dining/Bar sections), so it's derived from isBar for now;
  // once a zoneKey is sent explicitly for a custom channel's tables, that value wins.
  const zoneKey = String(req.body.zoneKey || (isBar ? "bar" : "dine-in")).trim();

  if (!area || !Number.isFinite(seats) || seats < 1) {
    return next(new ErrorHandler("area and valid seats are required", 400));
  }

  const nextIdentity = await buildNextTableIdentity(area, isBar);
  const code = String(req.body.code || nextIdentity.code).trim().toUpperCase();
  const name = String(req.body.name || nextIdentity.name).trim();

  let table;

  try {
    table = await RestaurantTable.create({
      code,
      name,
      area,
      isBar,
      zoneKey,
      seats,
      guestsCurrent: Number(req.body.guestsCurrent) || 0,
      status: req.body.status || "Available",
      notes: String(req.body.notes || "").trim(),
      assignedWaiters: isWaiterRole(req.user?.role) ? [] : await sanitizeWaiterIds(req.body.assignedWaiters),
    });
  } catch (error) {
    if (error?.code === 11000 && error?.keyPattern?.code) {
      return next(new ErrorHandler(`Table code ${code} already exists`, 400));
    }
    throw error;
  }

  res.status(201).json({
    success: true,
    status: 201,
    message: "Table created successfully",
    data: table,
  });
});

function normalizeLegacyReservation(table) {
  const { ObjectId } = require("mongoose").Types;
  if (!table) return table;
  // Backfill isBar for tables saved before the field existed — `.lean()` returns it as
  // `undefined` for them (not the schema default), so every read must fall back explicitly.
  if (table.isBar === undefined) table.isBar = legacyIsBarArea(table.area);
  if (!table.reservations) table.reservations = [];
  // Migrate old single `reservation` field into the array if array is empty.
  // Give it an explicit _id so cancel/complete endpoints can target it.
  if (table.reservation?.name && table.reservations.length === 0) {
    table.reservations = [{
      _id: new ObjectId(),
      name: table.reservation.name || "",
      time: table.reservation.time || "",
      phone: table.reservation.phone || "",
      guests: table.reservation.guests || 1,
      advance: table.reservation.advance || 0,
    }];
  }
  return table;
}

const getTables = catchAsync(async (req, res) => {
  const filter = { isActive: true };
  if (req.query.status && req.query.status !== "all") filter.status = req.query.status;
  if (req.query.area) filter.area = req.query.area;

  const tables = await RestaurantTable.find(filter)
    .populate("mergedWith", "code name status")
    .populate(ASSIGNED_WAITERS)
    .sort({ area: 1, name: 1 })
    .lean();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Tables fetched successfully",
    count: tables.length,
    data: tables.map(normalizeLegacyReservation),
  });
});

const getTableById = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id).populate("mergedWith", "code name status").populate(ASSIGNED_WAITERS).lean();
  if (!table) return next(new ErrorHandler("Table not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table fetched successfully",
    data: normalizeLegacyReservation(table),
  });
});

const updateTable = catchAsync(async (req, res, next) => {
  // Table Operations Lockdown (2026-09-13, agent.md) — Merge Bill (the only caller that writes
  // mergedWith through this generic endpoint) is Super-Admin-only once this table's Final Bill
  // has been printed. Scoped to just the mergedWith key so this generic, multi-purpose endpoint
  // isn't blocked for its many other unrelated callers.
  if ("mergedWith" in req.body) {
    const existingTable = await RestaurantTable.findById(req.params.id).select("billPrinted");
    assertTableNotBillLocked(existingTable, req, "merge bills for this table");
  }

  // The "table" permission lets a waiter reach this endpoint; who serves which table is not theirs to set.
  if ("assignedWaiters" in req.body && isWaiterRole(req.user?.role)) {
    return next(new ErrorHandler("A waiter cannot change who looks after a table", 403));
  }
  const updates = { ...req.body };
  if ("assignedWaiters" in updates) updates.assignedWaiters = await sanitizeWaiterIds(updates.assignedWaiters);

  const table = await RestaurantTable.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
    .populate("mergedWith", "code name status")
    .populate(ASSIGNED_WAITERS);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table updated successfully",
    data: table,
  });
});

// The waiters a table can be given to, and which of them the logged-in person is. Open to every
// floor role: the staff list itself needs the "staff" permission, which waiters do not hold.
const getTableWaiters = catchAsync(async (req, res) => {
  const waiters = await activeWaiters();
  const me = isWaiterRole(req.user?.role) ? waiters.find((waiter) => isSamePerson(waiter, req.user)) : null;
  res.status(200).json({
    success: true,
    status: 200,
    data: {
      waiters: waiters.map((waiter) => ({ id: String(waiter._id), name: waiter.name, status: waiter.status, avatar: waiter.avatar || "" })),
      me: me ? String(me._id) : null,
    },
  });
});

// Food waiting to be carried out at the logged-in waiter's own tables.
const getReadyForMe = catchAsync(async (req, res) => {
  let data = [];
  if (isWaiterRole(req.user?.role)) {
    const me = (await activeWaiters()).find((waiter) => isSamePerson(waiter, req.user));
    const tables = me ? await RestaurantTable.find({ isActive: true, assignedWaiters: me._id }).select("_id").lean() : [];
    if (tables.length) {
      const tickets = await KitchenTicket.find({ status: "ready", table: { $in: tables.map((table) => table._id) } })
        .select("tableName items sentAt")
        .sort({ sentAt: 1 })
        .limit(30)
        .lean();
      data = tickets.map((ticket) => ({
        id: String(ticket._id),
        tableName: ticket.tableName,
        items: ticket.items.filter((item) => !item.cancelled).map((item) => `${item.quantity} x ${item.name}`),
      }));
    }
  }
  res.status(200).json({ success: true, status: 200, data });
});

const updateTableStatus = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  table.status = req.body.status || table.status;
  if ("guestsCurrent" in req.body) table.guestsCurrent = Number(req.body.guestsCurrent) || 0;
  if ("runningBill" in req.body) table.runningBill = Number(req.body.runningBill) || 0;
  if ("startedAt" in req.body) table.startedAt = req.body.startedAt || null;
  if ("mergedWith" in req.body) table.mergedWith = req.body.mergedWith || [];
  if ("reservations" in req.body) table.reservations = req.body.reservations || [];
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table status updated successfully",
    data: table,
  });
});

// Fires when staff prints the Final Bill from ProcessPaymentDialog's Customer Details step
// (before checkout/Payment). Table-level (not order-level) because a table can carry multiple
// active orders/KOT batches billed together — see brain.md §26. Just a flag + resume-snapshot; no
// order/status change here — but as of the Table Operations Lockdown (2026-09-13, agent.md), this
// flag now also gates Edit/Cancel KOT and Merge Bill to Super Admin only (see
// server/utils/finalBillLock.js's assertTableNotBillLocked) until the real checkout in
// posController.js clears billPrinted back to false on settlement.
const markTableBillPrinted = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));
  if (table.status !== "Occupied") {
    return next(new ErrorHandler("Table has no active order to bill", 400));
  }

  // Bill Generated Date (2026-10-29, user request) — fixed on the FIRST print only, read back off
  // the table's own already-saved billDraft (server-side source of truth) so a later reprint can
  // never silently shift it — mirrors hotelBillingController.markHotelBillPrinted.
  const billPart = ["food", "bar"].includes(req.body.billPart) ? req.body.billPart : "";
  const billGeneratedDate = (billPart && table.billDraft?.parts?.[billPart]?.billGeneratedDate) || table.billDraft?.billGeneratedDate || await getCurrentBusinessDate(req.tenant.tenantId);

  table.billPrinted = true;
  const snapshot = {
    customerName: String(req.body.customerName || "").trim(),
    customerPhone: String(req.body.customerPhone || "").trim(),
    customerAddress: String(req.body.customerAddress || "").trim(),
    isCompany: Boolean(req.body.isCompany),
    companyName: String(req.body.companyName || "").trim(),
    gstin: String(req.body.gstin || "").trim(),
    billingState: String(req.body.billingState || "").trim(),
    billingStateCode: String(req.body.billingStateCode || "").trim(),
    billingPincode: String(req.body.billingPincode || "").trim(),
    discountAmount: Number(req.body.discountAmount) || 0,
    discountLabel: String(req.body.discountLabel || "").trim(),
    // Raw type/value (2026-08-10) — needed to losslessly restore ProcessPaymentDialog.jsx's
    // appliedOverallDisc on resume; discountAmount/discountLabel alone are a computed ₹ figure +
    // display text, not enough to rebuild the {type,value} the discount UI/checkout total need.
    discountType: ["percent", "flat"].includes(req.body.discountType) ? req.body.discountType : "",
    discountValue: Number(req.body.discountValue) || 0,
    discountReason: String(req.body.discountReason || "").trim(),
    ...(req.body.specialOffer?.customerId && {
      specialOffer: {
        customerId: String(req.body.specialOffer.customerId),
        occasion: String(req.body.specialOffer.occasion || ""),
        label: String(req.body.specialOffer.label || "").slice(0, 60),
      },
    }),
    billNo: String(req.body.billNo || "").trim(),
    billPart,
    billGeneratedDate,
    savedAt: new Date(),
  };
  // Food and bar bills are printed one after the other: keep the one printed before.
  const parts = { ...(table.billDraft?.parts || {}) };
  if (billPart) parts[billPart] = snapshot;
  table.billDraft = { ...snapshot, ...(billPart && { parts }) };
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table marked as bill printed",
    data: table,
  });
});

// Undo an accidental "Print Final Bill" click (2026-09-04, agent.md) — Super Admin only (see
// tableRoutes.js), since this is a manual override of a staff action, not a normal POS operation.
// Deliberately narrow: flips ONLY billPrinted back to false so the floor tile returns to its
// plain Occupied color. billDraft/reservedBillNo are left untouched on purpose — those hold the
// already-reserved bill number and customer-details draft, which stay valid and should NOT be
// re-drawn (that's the whole point of reservedBillNo, see its own comment) when staff genuinely
// prints the bill again for real. This is NOT the same operation as clearTable() below, which is a
// full checkout/cancel reset — this only undoes the display flag, nothing else.
const clearTableBillPrinted = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  table.billPrinted = false;
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Bill Printed status cleared",
    data: table,
  });
});

const setTableDiscountDraft = catchAsync(async (req, res, next) => {
  const body = req.body.draft || {};
  const text = (value) => String(value || "").trim().slice(0, 200);
  const draft = {
    type: body.type === "percent" ? "percent" : "flat",
    value: Math.max(0, Number(body.value) || 0),
    category: ["general", "staff", "promotional"].includes(body.category) ? body.category : "general",
    reason: text(body.reason),
    orderIds: (Array.isArray(body.orderIds) ? body.orderIds : []).map(String).slice(0, 100),
    // Discounts given on single lines: the screen's key of the line and its percentage.
    itemDiscounts: (Array.isArray(body.itemDiscounts) ? body.itemDiscounts : [])
      .map((line) => ({ key: String(line?.key || "").slice(0, 500), value: Math.min(100, Math.max(0, Number(line?.value) || 0)) }))
      .filter((line) => line.key && line.value > 0)
      .slice(0, 300),
    savedAt: Number(body.savedAt) || Date.now(),
    ...(body.specialOffer?.customerId && {
      specialOffer: {
        customerId: text(body.specialOffer.customerId),
        occasion: text(body.specialOffer.occasion),
        label: text(body.specialOffer.label).slice(0, 60),
      },
    }),
  };
  const table = await RestaurantTable.findByIdAndUpdate(req.params.id, { $set: { discountDraft: draft } }, { new: true });
  if (!table) return next(new ErrorHandler("Table not found", 404));
  res.status(200).json({ success: true, status: 200, message: "Discount saved", data: table });
});

// Persists the bill number drawn off the shared sequence (posController.getNextBillNo) for this
// table's CURRENT occupancy the moment it's first fetched by ProcessPaymentDialog — independent
// of billPrinted/billDraft, so reopening the dialog (even before Print Final Bill has ever been
// clicked) reuses this number instead of drawing a fresh one off the sequence every time. Cleared
// back to "" at every site that already resets billPrinted to false (table genuinely empty / real
// checkout / manual clear — see brain.md §26.2/§26.7 for the full list) so a table's next, new
// occupancy always starts clean.
const setTableReservedBillNo = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  table.reservedBillNo = String(req.body.billNo || "").trim();
  table.reservedBillPart = ["food", "bar"].includes(req.body.billPart) ? req.body.billPart : "";
  if (table.reservedBillPart) {
    // Each part remembers its own number, so switching between the food and bar bill draws nothing new.
    const parts = { ...(table.billDraft?.parts || {}) };
    parts[table.reservedBillPart] = { ...(parts[table.reservedBillPart] || {}), reservedNo: table.reservedBillNo };
    table.set("billDraft.parts", parts);
    table.markModified("billDraft.parts");
  }
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table bill number reserved",
    data: table,
  });
});

// Split Bill session snapshot (2026-08-12, brain.md §65 follow-up) — persists SplitBillDialog's
// entire in-progress multi-bill session (mode, per-bill config, drawn bill numbers, printed/paid
// status) so closing the dialog before finishing every split bill no longer loses already-printed
// bill numbers, mirroring markTableBillPrinted/setTableReservedBillNo's "just a flag/snapshot, no
// order/status change" shape above. Pass session: null to clear (done once the whole split
// actually completes, or when a stale session tied to a different order is detected on reopen).
const saveSplitBillSession = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  table.splitBillSession = req.body.session || null;
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Split bill session saved",
    data: table,
  });
});

const reserveTable = catchAsync(async (req, res, next) => {
  const { ObjectId } = require("mongoose").Types;

  // Use lean() to get raw doc including any legacy `reservation` field not in current schema
  const rawDoc = await RestaurantTable.findById(req.params.id).lean();
  if (!rawDoc) return next(new ErrorHandler("Table not found", 404));

  // Each entry MUST have an explicit _id — collection.updateOne bypasses Mongoose
  // schema which normally auto-generates _id for subdocument arrays.
  const newEntry = {
    _id: new ObjectId(),
    name: String(req.body.name || "").trim(),
    time: String(req.body.time || "").trim(),
    phone: String(req.body.phone || "").trim(),
    guests: Number(req.body.guests) || 1,
    advance: Number(req.body.advance) || 0,
  };

  // Migrate legacy single `reservation` field into the array on first push
  const toPush = [];
  const legacyRes = rawDoc.reservation;
  const arrayIsEmpty = !rawDoc.reservations || rawDoc.reservations.length === 0;
  if (legacyRes?.name && arrayIsEmpty) {
    toPush.push({
      _id: new ObjectId(),
      name: String(legacyRes.name || "").trim(),
      time: String(legacyRes.time || "").trim(),
      phone: String(legacyRes.phone || "").trim(),
      guests: Number(legacyRes.guests) || 1,
      advance: Number(legacyRes.advance) || 0,
    });
  }
  toPush.push(newEntry);

  const updateOps = {
    $push: { reservations: { $each: toPush } },
    $set: { status: "Reserved" },
  };
  if (legacyRes?.name && arrayIsEmpty) updateOps.$unset = { reservation: "" };

  // Bypass runValidators — it causes Mongoose 9 to mishandle subdoc array $push
  await RestaurantTable.collection.updateOne(
    { _id: rawDoc._id },
    updateOps
  );

  const table = await RestaurantTable.findById(req.params.id).lean();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table reserved successfully",
    data: table,
  });
});

const removeReservation = catchAsync(async (req, res, next) => {
  const { ObjectId } = require("mongoose").Types;
  const tableId = req.params.id;
  const resId = req.params.reservationId;

  const rawDoc = await RestaurantTable.findById(tableId).lean();
  if (!rawDoc) return next(new ErrorHandler("Table not found", 404));

  const exists = (rawDoc.reservations || []).some(
    (r) => String(r._id) === resId
  );
  if (!exists) return next(new ErrorHandler("Reservation not found", 404));

  const remaining = (rawDoc.reservations || []).filter(
    (r) => String(r._id) !== resId
  );

  const updateOps = {
    $pull: { reservations: { _id: new ObjectId(resId) } },
  };
  if (remaining.length === 0 && rawDoc.status === "Reserved") {
    updateOps.$set = {
      status: req.query.action === "complete" ? "Cleaning" : "Available",
    };
  }

  await RestaurantTable.collection.updateOne({ _id: rawDoc._id }, updateOps);

  const table = await RestaurantTable.findById(tableId).lean();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Reservation removed successfully",
    data: normalizeLegacyReservation(table),
  });
});

const clearTable = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  const activeOrders = await Order.find({
    table: table._id,
    status: { $nin: ["completed", "cancelled"] },
  });

  if (activeOrders.length) {
    const activeOrderIds = activeOrders.map((order) => order._id);

    await Order.updateMany(
      { _id: { $in: activeOrderIds } },
      {
        $set: {
          status: "cancelled",
          closedAt: new Date(),
        },
      }
    );

    await KitchenTicket.deleteMany({ order: { $in: activeOrderIds } });
    await cancelTickets(activeOrderIds, "Table cleared", req.user?.name || "");
  }

  const hasUpcomingReservation = table.reservations.length > 0;
  table.status = hasUpcomingReservation ? "Reserved" : "Available";
  table.guestsCurrent = 0;
  table.runningBill = 0;
  table.startedAt = null;
  table.mergedWith = [];
  table.billPrinted = false;
  table.reservedBillNo = "";
  // A table's next, new occupancy must always start clean (RestaurantTable.js billDraft comment,
  // brain.md §42) — otherwise a stale billDraft.billNo from the last time this table was billed
  // leaks into the next bill via RestaurantTablesPOSModule.jsx's initialBillNo fallback chain,
  // causing a permanent 409 "bill already generated".
  table.billDraft = {
    customerName: "", customerPhone: "", customerAddress: "",
    isCompany: false, companyName: "", gstin: "",
    billingState: "", billingStateCode: "", billingPincode: "",
    discountAmount: 0, discountLabel: "",
    discountType: "", discountValue: 0, discountReason: "",
    billNo: "", savedAt: null,
  };
  table.splitBillSession = null;
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table cleared successfully",
    data: table,
  });
});

const deleteTable = catchAsync(async (req, res, next) => {
  const table = await RestaurantTable.findById(req.params.id);
  if (!table) return next(new ErrorHandler("Table not found", 404));

  const archivedIdentity = buildArchivedTableIdentity(table);

  table.code = archivedIdentity.code;
  table.name = archivedIdentity.name;
  table.isActive = false;
  table.mergedWith = [];
  await table.save();

  res.status(200).json({
    success: true,
    status: 200,
    message: "Table removed successfully",
  });
});

module.exports = {
  getTableWaiters,
  getReadyForMe,
  createTable,
  getTables,
  getTableById,
  updateTable,
  updateTableStatus,
  markTableBillPrinted,
  clearTableBillPrinted,
  setTableReservedBillNo,
  setTableDiscountDraft,
  saveSplitBillSession,
  reserveTable,
  removeReservation,
  clearTable,
  deleteTable,
};
