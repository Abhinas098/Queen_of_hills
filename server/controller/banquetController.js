const BanquetReservation = require("../models/BanquetReservation");
const BanquetServiceCategory = require("../models/banquet/BanquetServiceCategory");
const BanquetFunctionRoom = require("../models/banquet/BanquetFunctionRoom");
const BanquetProperty = require("../models/banquet/BanquetProperty");
const BanquetEventType = require("../models/banquet/BanquetEventType");
const StaffMember = require("../models/StaffMember");
const BillSequence = require("../models/BillSequence");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const { getCurrentBusinessDate } = require("../utils/businessDate");
const { istDayStart } = require("../utils/istDateRange");
const { buildFyLabel, joinDocNo, fyCounterId } = require("../utils/documentNumbering");
const { ROLES, normalizeRole } = require("../utils/roles");
const EinvoiceRecord = require("../models/EinvoiceRecord");
const { getProvider } = require("../utils/einvoiceProviders");
const { buildGenerateIrnPayload, EinvoiceValidationError, resolveSellerAddress } = require("../utils/einvoiceBuilder");
const { buildEinvoiceQrDataUri } = require("../utils/einvoiceQrImage");
const { buildEditSummary, buildCreateSummary } = require("../utils/editSummary");
const { assertActionAllowed } = require("../utils/finalBillLock");

// Edit Log (2026-09-11, agent.md) — same append-only pattern as Order.editLog/HotelBooking.editLog,
// reimplemented locally per this codebase's established per-file small-helper duplication
// convention.
function pushEditLog(reservation, req, source, summary) {
  reservation.editLog = reservation.editLog || [];
  reservation.editLog.push({ at: new Date(), by: req.user?.name || "", source, summary });
}

// Shared field list for both the customer-details edit diff and the reservation's own "Created"
// editLog dump (2026-11-02, user request) — same fields, so Edit Log's Version 1 and later
// Altered versions read consistently.
const RESERVATION_CUSTOMER_FIELDS = [
  { key: "guestName", label: "Guest Name" },
  { key: "mobileNumber", label: "Mobile Number" },
  { key: "gstinUin", label: "GSTIN" },
  { key: "companyName", label: "Company Name" },
  { key: "address", label: "Address" },
  { key: "state", label: "State" },
  { key: "stateCode", label: "State Code" },
  { key: "pincode", label: "Pincode" },
];

// Reservation-detail fields (event type/dates/guests/charges), same list the reservation-detail
// edit endpoint (updateReservation below) diffs — combined with RESERVATION_CUSTOMER_FIELDS for
// the "Created" editLog dump so Version 1 reads as a complete snapshot, not just contact details.
const RESERVATION_DETAIL_FIELDS = [
  { key: "eventType", label: "Event Type" },
  { key: "functionRoom", label: "Function Room" },
  { key: "fromDate", label: "From Date" },
  { key: "toDate", label: "To Date" },
  { key: "guaranteedGuests", label: "Guests" },
  { key: "hallCharges", label: "Hall Charges", type: "money" },
  { key: "ratePerPax", label: "Rate per Pax", type: "money" },
  { key: "advanceAmount", label: "Advance Amount", type: "money" },
];

// Post-Print Bill Lockdown (2026-09-11, agent.md) — patchBanquetBill receives the FULL bill
// payload on every save (including recalculated totals a resettle-only correction resends
// unchanged), so — unlike Hotel/Restaurant's narrow edit-info endpoints (server/utils/
// finalBillLock.js, presence-based) — content-vs-resettle here must be decided by comparing
// VALUES against what's already stored, not by which keys are present in the request body.
function banquetContentFieldChanged(reservation, body) {
  const numChanged = (key) => Math.abs((Number(reservation[key]) || 0) - (Number(body[key]) || 0)) > 0.5;
  if (numChanged("billDiscountAmount") || numChanged("billFinalAmount") || numChanged("billGrossAmount")
    || numChanged("billTaxableValue") || numChanged("billCgstAmount") || numChanged("billSgstAmount")
    || numChanged("billHallChargeAmount")) return true;
  if (String(reservation.billDiscountType || "") !== String(body.billDiscountType || "")) return true;
  if (body.billHotelBookingId !== undefined && String(reservation.billHotelBookingId || "") !== String(body.billHotelBookingId || "")) return true;
  if (String(reservation.billHotelRoomNumber || "") !== String(body.billHotelRoomNumber || "").trim()) return true;
  if (String(reservation.billHotelGuestName  || "") !== String(body.billHotelGuestName  || "").trim()) return true;
  if (body.guaranteedGuests !== undefined && Number(reservation.guaranteedGuests) !== Math.max(0, Number(body.guaranteedGuests) || 0)) return true;
  // Full Edit (Sinclairs point 14) inputs - compared at paise precision, unlike the 0.5 tolerance above.
  if (body.hallCharges !== undefined && Math.abs((Number(reservation.hallCharges) || 0) - (Number(body.hallCharges) || 0)) > 0.005) return true;
  if (body.ratePerPax !== undefined && Math.abs((Number(reservation.ratePerPax) || 0) - (Number(body.ratePerPax) || 0)) > 0.005) return true;
  if (body.serviceItems !== undefined) {
    const next = parseArray(body.serviceItems).map((s) => normalizeText(s)).filter(Boolean);
    if (JSON.stringify(reservation.serviceItems || []) !== JSON.stringify(next)) return true;
  }
  if (body.additionalCharges !== undefined) {
    const next = parseArray(body.additionalCharges).map((c) => ({ name: normalizeText(c.name), amount: parseCurrency(c.amount) })).filter((c) => c.name);
    if (JSON.stringify(reservation.additionalCharges || []) !== JSON.stringify(next)) return true;
  }
  return false;
}

function normalizeText(value, { uppercase = false } = {}) {
  const normalized = String(value || "").trim();
  return uppercase ? normalized.toUpperCase() : normalized;
}

function parseDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseCurrency(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseGuests(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseBoolean(value) {
  if (typeof value === "boolean") return value;
  return String(value).trim().toLowerCase() === "true";
}

function parseArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
}

function parseDurationMinutes(fromTime, toTime) {
  const [fromHour, fromMinute] = String(fromTime || "")
    .split(":")
    .map((entry) => Number(entry));
  const [toHour, toMinute] = String(toTime || "")
    .split(":")
    .map((entry) => Number(entry));

  if (![fromHour, fromMinute, toHour, toMinute].every(Number.isFinite)) return 0;
  const start = fromHour * 60 + fromMinute;
  const end = toHour * 60 + toMinute;
  return Math.max(0, end - start);
}

function buildReservationId(sequence) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `BQ-${stamp}-${String(sequence).padStart(4, "0")}`;
}

// Atomic counter (2026-07-31) — replaces the previous "find latest, +1" scan, which could
// double-assign the same sequence under concurrent reservation creation. FY-scoped (`bq_{fy}`),
// same $inc-on-BillSequence mechanism and doc-id convention as every other document counter in
// the app (posController's getNextBillNo `bill_{fy}`, hotelBillingController's nextHotelBillNo
// `htl_{fy}`, hotelMasterController's nextBookingNo `bkg_{fy}`) — this is also what lets Super
// Admin's "Set Next Number" action (superAdminController.js) target the same counter document.
// reservationId stays unique even though the sequence now resets every FY: today's date stamp
// (YYYYMMDD) is baked into every reservationId regardless of the sequence value.
// NOTE: pre-existing tenants already have reservationIds from the old scan-based sequence (e.g.
// up to BQ-...-0042) — this counter starts fresh at 0, so the very next reservation would be
// BQ-...-0001. Super Admin should use "Set Next Number" (banquet) once after this deploys to
// continue from where the old sequence left off.
async function getNextReservationId() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const docId = `bq_${String(fyStart).slice(-2)}`;

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return buildReservationId(doc.seq);
}

// Dedicated invoice-number counter (2026-09-09) — separate from getNextReservationId above on
// purpose. That counter ticks on every reservation CREATED (and even on every load of the
// New/Edit Reservation form via getBanquetMeta's preview), so deriving the printed invoice number
// from it produces gaps with no real cancelled document behind them — not GST-defensible. This
// counter only ever advances from inside patchBanquetBill's fresh-bill branch below, so every
// number it hands out corresponds to a bill that actually exists. Mirrors
// hotelBillingController.nextHotelBillNo exactly (same BillSequence/$inc/upsert mechanism, same
// {prefix}/{fyLabel}/{seq} shape).
async function nextBanquetBillNo(tenant) {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  const fyFormat = tenant?.numberingConfig?.fyFormat;
  const fyLabel = buildFyLabel(fyStart, fyFormat);
  const docId = fyCounterId("bqbill", fyStart, fyFormat);
  const prefix = String(tenant?.numberingConfig?.banquetPrefix || "").trim() || "BQT";

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return joinDocNo(prefix, fyLabel, String(doc.seq).padStart(4, "0"));
}

function buildPayload(body = {}, userId) {
  const expectedGuests = parseGuests(body.expectedGuests);
  const guaranteedGuests = parseGuests(body.guaranteedGuests);
  const hallCharges = parseCurrency(body.hallCharges);
  const ratePerPax = parseCurrency(body.ratePerPax);
  const advanceAmount = parseCurrency(body.advanceAmount);
  // Advance payment reference (2026-07-19) — only relevant when an advance was actually taken.
  // Same required/optional convention as every other payment-detail capture in this app.
  const advancePaymentMethod = String(body.advancePaymentMethod || "").toLowerCase().trim();
  if (advanceAmount > 0 && advancePaymentMethod === "banktransfer") {
    const bd = body.advanceBankTransferDetails || {};
    if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for a Bank Transfer advance", 400);
    if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for a Bank Transfer advance", 400);
  }
  if (advanceAmount > 0 && advancePaymentMethod === "cheque") {
    const cd = body.advanceChequeDetails || {};
    if (!String(cd.chequeNo || "").trim())   throw new ErrorHandler("Cheque No. is required for a Cheque advance", 400);
    if (!String(cd.bankName || "").trim())   throw new ErrorHandler("Bank Name is required for a Cheque advance", 400);
  }
  const estimatedRevenue = hallCharges + guaranteedGuests * ratePerPax;
  const durationMinutes = parseDurationMinutes(body.fromTime, body.toTime);
  const additionalCharges = parseArray(body.additionalCharges)
    .map((c) => ({ name: String(c.name || "").trim(), amount: parseCurrency(c.amount) }))
    .filter((c) => c.name);

  return {
    reservationId: normalizeText(body.reservationId, { uppercase: true }),
    guestName: normalizeText(body.guestName),
    email: normalizeText(body.email).toLowerCase(),
    mobileNumber: normalizeText(body.mobileNumber),
    handledBy: normalizeText(body.handledBy),
    property: normalizeText(body.property, { uppercase: true }),
    eventType: normalizeText(body.eventType),
    serviceManager: normalizeText(body.serviceManager),
    fromDate: parseDate(body.fromDate),
    toDate: parseDate(body.toDate),
    fromTime: normalizeText(body.fromTime),
    toTime: normalizeText(body.toTime),
    expectedGuests,
    guaranteedGuests,
    serviceItems: parseArray(body.serviceItems).map((entry) => normalizeText(entry)).filter(Boolean),
    status: ["pending", "arrived", "cancelled"].includes(String(body.status || "").toLowerCase())
      ? String(body.status).toLowerCase()
      : "pending",
    // NOT uppercased (fixed 2026-07-05) — functionRoom must match the BanquetFunctionRoom
    // master's `name` exactly as the admin typed it (any case), since the reservation form's
    // Autocomplete does an exact string match between the stored value and the master's option
    // list. Forcing uppercase here would silently break that match on edit for any master entry
    // not itself typed in all caps.
    functionRoom: normalizeText(body.functionRoom),
    hallCharges,
    ratePerPax,
    additionalService: parseBoolean(body.additionalService),
    additionalCharges,
    companyName: normalizeText(body.companyName),
    gstinUin: normalizeText(body.gstinUin, { uppercase: true }),
    address: normalizeText(body.address),
    state: normalizeText(body.state),
    stateCode: normalizeText(body.stateCode),
    pincode: normalizeText(body.pincode),
    companyEmail: normalizeText(body.companyEmail).toLowerCase(),
    companyMobile: normalizeText(body.companyMobile),
    advanceAmount,
    advancePaymentMethod: advanceAmount > 0 ? advancePaymentMethod : '',
    ...(advancePaymentMethod === 'banktransfer' && { advanceBankTransferDetails: { bankName: String(body.advanceBankTransferDetails?.bankName || '').trim(), utrId: String(body.advanceBankTransferDetails?.utrId || '').trim() } }),
    ...(advancePaymentMethod === 'upi'  && body.advanceUpiDetails  && { advanceUpiDetails:  { transactionId: String(body.advanceUpiDetails.transactionId || '').trim(), app: String(body.advanceUpiDetails.app || '').trim() } }),
    ...(advancePaymentMethod === 'card' && body.advanceCardDetails && { advanceCardDetails: { cardNo: String(body.advanceCardDetails.cardNo || '').trim(), utrId: String(body.advanceCardDetails.utrId || '').trim() } }),
    ...(advancePaymentMethod === 'cheque' && { advanceChequeDetails: { chequeNo: String(body.advanceChequeDetails?.chequeNo || '').trim(), chequeDate: String(body.advanceChequeDetails?.chequeDate || '').trim(), bankName: String(body.advanceChequeDetails?.bankName || '').trim() } }),
    estimatedRevenue,
    balanceAmount: Math.max(0, estimatedRevenue - advanceAmount),
    durationMinutes,
    updatedBy: userId || null,
  };
}

function serializeReservation(item) {
  const raw = typeof item.toObject === "function" ? item.toObject() : item;
  return {
    ...raw,
    id: raw._id,
  };
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Now async (was sync) — capacity is looked up from the BanquetFunctionRoom master instead of
// the old hardcoded FUNCTION_ROOMS array, 2026-07-05.
async function validateReservationPayload(payload) {
  if (!payload.guestName || !payload.mobileNumber) {
    throw new ErrorHandler("Guest name and mobile number are required", 400);
  }

  if (!payload.fromDate || !payload.toDate) {
    throw new ErrorHandler("From date and to date are required", 400);
  }

  if (!payload.fromTime || !payload.toTime) {
    throw new ErrorHandler("From time and to time are required", 400);
  }

  if (payload.ratePerPax > 0 && (!payload.expectedGuests || !payload.guaranteedGuests)) {
    throw new ErrorHandler("Expected guests and guaranteed guests are required when rate per pax is set", 400);
  }

  // Case-insensitive — buildPayload() uppercases payload.functionRoom, but the master's `name`
  // is stored exactly as the admin typed it (any case), so an exact match would never hit.
  const selectedRoom = payload.functionRoom
    ? await BanquetFunctionRoom.findOne({ name: new RegExp(`^${escapeRegex(payload.functionRoom)}$`, "i"), active: true }).lean()
    : null;
  if (selectedRoom && payload.expectedGuests > selectedRoom.capacity) {
    throw new ErrorHandler(`Expected guests exceed ${selectedRoom.name} capacity of ${selectedRoom.capacity}`, 400);
  }
}

const getBanquetMeta = catchAsync(async (req, res) => {
  const [staffMembers, serviceCategories, reservationId, companyOptions, functionRoomDocs, propertyDocs, eventTypeDocs] = await Promise.all([
    StaffMember.find({ active: true }).select("name role department status").sort({ name: 1 }).lean(),
    BanquetServiceCategory.find({ active: true }).sort({ name: 1 }).lean(),
    getNextReservationId(),
    BanquetReservation.find({ isActive: true, companyName: { $nin: [null, ""] } })
      .select("companyName gstinUin address state stateCode pincode companyEmail companyMobile")
      .sort({ companyName: 1 })
      .lean(),
    BanquetFunctionRoom.find({ active: true }).sort({ floor: 1, name: 1 }).lean(),
    // Property & Event Type masters (2026-09-10, agent.md) — replaced the hardcoded PROPERTIES/
    // EVENT_TYPES const arrays entirely. No fallback to those old hardcoded lists — same
    // no-fake-default convention as Unit Master (agent.md §9/§138.10-12): an empty master means
    // an empty dropdown, never a fabricated stand-in list. User explicitly confirmed this
    // (2026-09-10) after seeing the fallback silently keep showing the old hardcoded values.
    BanquetProperty.find({ active: true }).sort({ name: 1 }).lean(),
    BanquetEventType.find({ active: true }).sort({ name: 1 }).lean(),
  ]);

  const propertyNames = propertyDocs.map((p) => p.name);
  const eventTypeNames = eventTypeDocs.map((e) => e.name);

  // "label" kept as the key name (not "name") for backward compat with the reservation form's
  // existing Autocomplete, which already reads room.label/room.capacity — floor is new.
  const functionRooms = functionRoomDocs.map((room) => ({
    _id: room._id,
    label: room.name,
    floor: room.floor,
    capacity: room.capacity,
  }));

  const handledByOptions = staffMembers
    .filter((member) => ["manager", "sales", "front office", "reservations"].includes(String(member.department || "").trim().toLowerCase()) || member.role)
    .map((member) => member.name);

  const serviceManagerOptions = staffMembers
    .filter((member) => String(member.status || "").toLowerCase() !== "off-duty")
    .map((member) => member.name);

  const uniqueCompanies = Array.from(
    new Map(companyOptions.map((company) => [String(company.companyName || "").toLowerCase(), company])).values()
  );

  // Flat list for backward compat + grouped list for the reservation form
  const serviceItemOptions = Array.from(new Set(serviceCategories.flatMap((cat) => cat.items)));

  res.status(200).json({
    success: true,
    status: 200,
    message: "Banquet metadata fetched successfully",
    data: {
      reservationId,
      eventTypes: eventTypeNames,
      properties: propertyNames,
      functionRooms,
      statuses: ["pending", "arrived", "cancelled"],
      handledByOptions: Array.from(new Set(handledByOptions)),
      serviceManagerOptions: Array.from(new Set(serviceManagerOptions)),
      serviceItemOptions,
      serviceCategories: serviceCategories.map((cat) => ({ _id: cat._id, name: cat.name, items: cat.items })),
      companyOptions: uniqueCompanies,
    },
  });
});

// ── Service Category CRUD ─────────────────────────────────────────────────────

const getServiceCategories = catchAsync(async (req, res) => {
  const categories = await BanquetServiceCategory.find({ active: true }).sort({ name: 1 }).lean();
  res.status(200).json({ success: true, data: categories.map((c) => ({ ...c, id: c._id })) });
});

const createServiceCategory = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Category name is required", 400));

  const items = Array.isArray(req.body.items)
    ? req.body.items.map((i) => String(i).trim()).filter(Boolean)
    : [];

  const existing = await BanquetServiceCategory.findOne({ name: new RegExp(`^${name}$`, "i"), active: true });
  if (existing) return next(new ErrorHandler("A category with this name already exists", 400));

  const category = await BanquetServiceCategory.create({ name, items });
  res.status(201).json({ success: true, data: { ...category.toObject(), id: category._id } });
});

const updateServiceCategory = catchAsync(async (req, res, next) => {
  const category = await BanquetServiceCategory.findById(req.params.id);
  if (!category || !category.active) return next(new ErrorHandler("Service category not found", 404));

  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Category name is required", 400));

  const items = Array.isArray(req.body.items)
    ? req.body.items.map((i) => String(i).trim()).filter(Boolean)
    : category.items;

  const updated = await BanquetServiceCategory.findByIdAndUpdate(
    req.params.id,
    { name, items },
    { new: true, runValidators: true }
  );
  res.status(200).json({ success: true, data: { ...updated.toObject(), id: updated._id } });
});

const deleteServiceCategory = catchAsync(async (req, res, next) => {
  const category = await BanquetServiceCategory.findById(req.params.id);
  if (!category || !category.active) return next(new ErrorHandler("Service category not found", 404));

  await BanquetServiceCategory.findByIdAndUpdate(req.params.id, { active: false });
  res.status(200).json({ success: true, message: "Service category deleted" });
});

// ── Function Room CRUD (added 2026-07-05 — replaces the old hardcoded FUNCTION_ROOMS array) ──

const getFunctionRooms = catchAsync(async (req, res) => {
  const rooms = await BanquetFunctionRoom.find({ active: true }).sort({ floor: 1, name: 1 }).lean();
  res.status(200).json({ success: true, data: rooms.map((r) => ({ ...r, id: r._id })) });
});

const createFunctionRoom = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  const floor = String(req.body.floor || "").trim();
  const capacity = Number(req.body.capacity);

  if (!name) return next(new ErrorHandler("Function room name is required", 400));
  if (!floor) return next(new ErrorHandler("Floor is required", 400));
  if (!Number.isFinite(capacity) || capacity < 1) return next(new ErrorHandler("A valid capacity is required", 400));

  const existing = await BanquetFunctionRoom.findOne({ name: new RegExp(`^${name}$`, "i"), active: true });
  if (existing) return next(new ErrorHandler("A function room with this name already exists", 400));

  const room = await BanquetFunctionRoom.create({ name, floor, capacity });
  res.status(201).json({ success: true, data: { ...room.toObject(), id: room._id } });
});

const updateFunctionRoom = catchAsync(async (req, res, next) => {
  const room = await BanquetFunctionRoom.findById(req.params.id);
  if (!room || !room.active) return next(new ErrorHandler("Function room not found", 404));

  const name = String(req.body.name || "").trim();
  const floor = String(req.body.floor || "").trim();
  const capacity = Number(req.body.capacity);

  if (!name) return next(new ErrorHandler("Function room name is required", 400));
  if (!floor) return next(new ErrorHandler("Floor is required", 400));
  if (!Number.isFinite(capacity) || capacity < 1) return next(new ErrorHandler("A valid capacity is required", 400));

  const updated = await BanquetFunctionRoom.findByIdAndUpdate(
    req.params.id,
    { name, floor, capacity },
    { new: true, runValidators: true }
  );
  res.status(200).json({ success: true, data: { ...updated.toObject(), id: updated._id } });
});

const deleteFunctionRoom = catchAsync(async (req, res, next) => {
  const room = await BanquetFunctionRoom.findById(req.params.id);
  if (!room || !room.active) return next(new ErrorHandler("Function room not found", 404));

  await BanquetFunctionRoom.findByIdAndUpdate(req.params.id, { active: false });
  res.status(200).json({ success: true, message: "Function room deleted" });
});

// ─── PROPERTY MASTER (2026-09-10, agent.md) ────────────────────────────────────
const getProperties = catchAsync(async (req, res) => {
  const properties = await BanquetProperty.find({ active: true }).sort({ name: 1 }).lean();
  res.status(200).json({ success: true, data: properties.map((p) => ({ ...p, id: p._id })) });
});

const createProperty = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Property name is required", 400));

  const existing = await BanquetProperty.findOne({ name: new RegExp(`^${name}$`, "i"), active: true });
  if (existing) return next(new ErrorHandler("A property with this name already exists", 400));

  const property = await BanquetProperty.create({ name });
  res.status(201).json({ success: true, data: { ...property.toObject(), id: property._id } });
});

const updateProperty = catchAsync(async (req, res, next) => {
  const property = await BanquetProperty.findById(req.params.id);
  if (!property || !property.active) return next(new ErrorHandler("Property not found", 404));

  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Property name is required", 400));

  const updated = await BanquetProperty.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  res.status(200).json({ success: true, data: { ...updated.toObject(), id: updated._id } });
});

const deleteProperty = catchAsync(async (req, res, next) => {
  const property = await BanquetProperty.findById(req.params.id);
  if (!property || !property.active) return next(new ErrorHandler("Property not found", 404));

  await BanquetProperty.findByIdAndUpdate(req.params.id, { active: false });
  res.status(200).json({ success: true, message: "Property deleted" });
});

// ─── EVENT TYPE MASTER (2026-09-10, agent.md) ──────────────────────────────────
const getEventTypes = catchAsync(async (req, res) => {
  const eventTypes = await BanquetEventType.find({ active: true }).sort({ name: 1 }).lean();
  res.status(200).json({ success: true, data: eventTypes.map((e) => ({ ...e, id: e._id })) });
});

const createEventType = catchAsync(async (req, res, next) => {
  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Event type name is required", 400));

  const existing = await BanquetEventType.findOne({ name: new RegExp(`^${name}$`, "i"), active: true });
  if (existing) return next(new ErrorHandler("An event type with this name already exists", 400));

  const eventType = await BanquetEventType.create({ name });
  res.status(201).json({ success: true, data: { ...eventType.toObject(), id: eventType._id } });
});

const updateEventType = catchAsync(async (req, res, next) => {
  const eventType = await BanquetEventType.findById(req.params.id);
  if (!eventType || !eventType.active) return next(new ErrorHandler("Event type not found", 404));

  const name = String(req.body.name || "").trim();
  if (!name) return next(new ErrorHandler("Event type name is required", 400));

  const updated = await BanquetEventType.findByIdAndUpdate(req.params.id, { name }, { new: true, runValidators: true });
  res.status(200).json({ success: true, data: { ...updated.toObject(), id: updated._id } });
});

const deleteEventType = catchAsync(async (req, res, next) => {
  const eventType = await BanquetEventType.findById(req.params.id);
  if (!eventType || !eventType.active) return next(new ErrorHandler("Event type not found", 404));

  await BanquetEventType.findByIdAndUpdate(req.params.id, { active: false });
  res.status(200).json({ success: true, message: "Event type deleted" });
});

const createBanquetReservation = catchAsync(async (req, res) => {
  const payload = buildPayload(req.body, req.user?._id);
  if (!payload.reservationId) {
    payload.reservationId = await getNextReservationId();
  }
  payload.createdBy = req.user?._id || null;

  await validateReservationPayload(payload);

  const createdReservation = await BanquetReservation.create(payload);
  // Edit Log (2026-11-02, user request) — full lifecycle trail starting at creation, not just
  // later corrections. First entry so the log reads as a complete history from "who opened this
  // reservation" onward, not a blank history until the first edit.
  pushEditLog(createdReservation, req, "system", buildCreateSummary(
    createdReservation.toObject(),
    [...RESERVATION_CUSTOMER_FIELDS, ...RESERVATION_DETAIL_FIELDS],
    { fallback: `Reservation created for ${createdReservation.guestName || "guest"}` },
  ));
  await createdReservation.save({ validateBeforeSave: false });

  res.status(201).json({
    success: true,
    status: 201,
    message: "Banquet reservation created successfully",
    data: serializeReservation(createdReservation),
  });
});

const getBanquetReservations = catchAsync(async (req, res) => {
  const filter = { isActive: true };
  if (req.query.status && req.query.status !== "all") {
    filter.status = String(req.query.status).toLowerCase();
  }
  if (req.query.search) {
    filter.$text = { $search: String(req.query.search).trim() };
  }

  const reservations = await BanquetReservation.find(filter).sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Banquet reservations fetched successfully",
    count: reservations.length,
    data: reservations.map(serializeReservation),
  });
});

const getBanquetReservationById = catchAsync(async (req, res, next) => {
  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }

  res.status(200).json({
    success: true,
    status: 200,
    message: "Banquet reservation fetched successfully",
    data: serializeReservation(reservation),
  });
});

const patchBanquetCustomer = catchAsync(async (req, res, next) => {
  const { guestName, mobileNumber, gstinUin, companyName, address, state, stateCode, pincode } = req.body;
  if (!guestName || !String(guestName).trim()) {
    return next(new ErrorHandler("Guest name is required", 400));
  }
  if (!mobileNumber || !String(mobileNumber).trim()) {
    return next(new ErrorHandler("Mobile number is required", 400));
  }
  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }
  // Security Access point 5 (agent.md, 2026-08-28) — this endpoint edits the exact company/GSTIN/
  // address/state/pincode fields the e-invoice was filed with (see the 2026-08-23 comment below);
  // once filed, they can no longer drift. Same guard as patchBanquetBill above.
  if (reservation.einvoiceStatus === "generated") {
    return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Delete Bill instead.", 400));
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — this endpoint has no "resettle" fields at
  // all (guest identity only), so once printed it's Company-Admin-only outright.
  if (reservation.finalBillPrinted && normalizeRole(req.user?.role) !== ROLES.SUPER_ADMIN) {
    return next(new ErrorHandler("This bill's Final Bill has already been printed — only a Company Admin can edit its details now.", 403));
  }
  // Edit Log (2026-09-11, agent.md) — snapshot before any field below mutates in place.
  const beforeSnapshot = reservation.toObject();
  reservation.guestName = String(guestName).trim();
  reservation.mobileNumber = String(mobileNumber).trim();
  reservation.gstinUin = String(gstinUin || "").trim().toUpperCase();
  // Company Name/address/state/stateCode/pincode (2026-08-23, agent.md) — required for GST
  // e-invoice generation on a B2B bill; these were only ever captured at reservation-creation
  // time (BanquetReservation.jsx), with no way to add/correct them afterward for a reservation
  // that was created without a company on file.
  if (companyName !== undefined) reservation.companyName = String(companyName || "").trim();
  if (address     !== undefined) reservation.address     = String(address     || "").trim();
  if (state       !== undefined) reservation.state       = String(state       || "").trim();
  if (stateCode   !== undefined) reservation.stateCode   = String(stateCode   || "").trim();
  if (pincode     !== undefined) reservation.pincode     = String(pincode     || "").trim();
  reservation.updatedBy = req.user?._id || null;

  pushEditLog(reservation, req, "manual", buildEditSummary(beforeSnapshot, reservation.toObject(), RESERVATION_CUSTOMER_FIELDS));

  await reservation.save({ validateBeforeSave: false });
  res.status(200).json({
    success: true,
    status: 200,
    message: "Customer details updated successfully",
    data: serializeReservation(reservation),
  });
});

// GET /banquet/next-bill-no (2026-09-09) — mirrors hotelBillingController.getNextHotelBillNo
// exactly: bare draw-and-return, no persistence here. BanquetMakeBillDialog's "Print Final Bill"
// button calls this once (memoized client-side, same ensureBillNo() convention as Hotel) and
// hands the drawn number to markBanquetBillPrinted below, which is the actual persistence step.
const getNextBanquetBillNo = catchAsync(async (req, res) => {
  const billNo = await nextBanquetBillNo(req.tenant);
  res.status(200).json({ success: true, status: 200, data: { billNo } });
});

// Fires when staff clicks "Print Final Bill" in BanquetMakeBillDialog, before Confirm & Print /
// BTC — Settle Later actually commits the bill (see brain.md §27). Only touches billStatus
// indirectly via billNumber below (2026-09-09) — everything else is still just a display flag +
// resume snapshot of function-time edits and the draft payment method selection.
const markBanquetBillPrinted = catchAsync(async (req, res, next) => {
  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }

  // Bill Generated Date (2026-10-29, user request) — fixed on the FIRST print only, read back off
  // this reservation's own already-saved billDraft (server-side source of truth) so a later
  // reprint can never silently shift it — mirrors hotelBillingController.markHotelBillPrinted.
  const billGeneratedDate = reservation.billDraft?.billGeneratedDate || await getCurrentBusinessDate(req.tenant.tenantId);

  reservation.billPrinted = true;
  reservation.billDraft = {
    discType: String(req.body.discType || "percent").trim(),
    discValue: Number(req.body.discValue) || 0,
    method: String(req.body.method || "cash").trim(),
    billGuests: Math.max(0, Number(req.body.billGuests) || 0),
    billServiceItems: parseArray(req.body.billServiceItems)
      .map((s) => ({ name: normalizeText(s.name), amount: s.amount })),
    billExtraCharges: parseArray(req.body.billExtraCharges)
      .map((c) => ({ name: normalizeText(c.name), amount: c.amount })),
    billGeneratedDate,
    savedAt: new Date(),
  };
  // "Print Final Bill" now commits the real invoice number immediately (2026-09-09, explicit
  // request — mirrors Hotel's ensureBillNo()/markHotelBillPrinted: draw once, persist, reuse).
  // Same once-only guard patchBanquetBill's own assignment uses, so whichever fires first (this,
  // or an eventual Confirm & Print with no prior print) wins and the other reuses it — never two
  // different numbers for the same bill.
  const billNo = String(req.body.billNo || "").trim();
  if (billNo && !reservation.billNumber) {
    reservation.billNumber = billNo;
  }
  await reservation.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Reservation marked as bill printed",
    data: serializeReservation(reservation),
  });
});

const patchBanquetBill = catchAsync(async (req, res, next) => {
  const VALID_BILL_STATUSES = ["paid", "settlement_pending"];
  const VALID_METHODS = ["cash", "upi", "cheque", "card", "btc", "room", "banktransfer", "hoadvance", "split"];
  // Split Payment (2026-08-11) — built from scratch for Banquet, modeled on
  // posController.splitCheckout / hotelBillingController's per-leg validation conventions.
  const SPLIT_LEG_PM = ["cash", "card", "upi", "cheque", "banktransfer", "btc", "hoadvance"];

  const {
    billStatus, billPaymentMethod, billDiscountType, billDiscountAmount, billFinalAmount,
    billChequeNo, billChequeDate, billBankName, billCardNo, billBtcCompanyName, billBtcPhone,
    billBankTransferBankName, billBankTransferUtr,
    billCardUtr, billUpiTransactionId, billUpiApp,
    billHotelBookingId, billHotelRoomNumber, billHotelGuestName,
    billGrossAmount, billTaxableValue, billCgstAmount, billSgstAmount, billHallChargeAmount,
    billSplitPayments, billDate, billDateChangeReason,
    // Payment Date (2026-10-22, agent.md) — staff-confirmed date money was actually collected.
    // Client omits this for btc/room (nothing collected now).
    paymentDate,
  } = req.body;

  if (!VALID_BILL_STATUSES.includes(String(billStatus || ""))) {
    return next(new ErrorHandler("Invalid bill status", 400));
  }

  // Bill Date correction (2026-08-12) — this route's own guard is only checkAccess([],
  // {permissionKey:"banquet"}), looser than Restaurant/Hotel's explicit SUPER_ADMIN+MANAGER tier
  // for the equivalent field (posController.updateTransactionInfo / hotelBillingController's
  // guest-info endpoints) — enforced here specifically for this field, not the whole endpoint,
  // since every other role still needs this route for normal billing.
  let billDateOverride = null;
  if (billDate != null) {
    const role = normalizeRole(req.user?.role);
    if (role !== ROLES.SUPER_ADMIN && role !== ROLES.MANAGER) {
      return next(new ErrorHandler("Only a Manager or Super Admin can change the Bill Date", 403));
    }
    billDateOverride = String(billDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(billDateOverride)) {
      return next(new ErrorHandler("billDate must be in YYYY-MM-DD format", 400));
    }
  }
  if (!VALID_METHODS.includes(String(billPaymentMethod || ""))) {
    return next(new ErrorHandler("Invalid payment method", 400));
  }
  const isPostToRoom = billPaymentMethod === "room";
  if (isPostToRoom && !billHotelBookingId) {
    return next(new ErrorHandler("A hotel room must be selected to post this bill to a room", 400));
  }

  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }
  // Security Access point 5 (agent.md, 2026-08-28) — once a GST e-invoice has been filed for this
  // bill, it can no longer be edited/corrected. Delete Bill remains the only path forward. Can
  // only ever trigger on a correction (a fresh, never-billed reservation can't have
  // einvoiceStatus "generated" yet), so this doesn't affect first-time billing.
  if (reservation.einvoiceStatus === "generated") {
    return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Delete Bill instead.", 400));
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — once this bill's Final Bill has been
  // printed, only a Company Admin may change what was actually billed; payment-method corrections
  // (checked by value, not by key presence — see banquetContentFieldChanged's own comment) stay
  // open to whoever this route's guard already allows.
  if (reservation.finalBillPrinted && normalizeRole(req.user?.role) !== ROLES.SUPER_ADMIN
    && banquetContentFieldChanged(reservation, req.body)) {
    return next(new ErrorHandler("This bill's Final Bill has already been printed — only a Company Admin can edit its details now. Payment method corrections are still allowed.", 403));
  }
  // Bill Generated Date (2026-10-29, user request) — captured before billDraft is nulled out
  // below (the "Bill is now formally committed" step), since that's this field's only home before
  // commit. Carried onto reservation.billGeneratedDate (set once, below) only if not already set.
  const draftBillGeneratedDate = reservation.billDraft?.billGeneratedDate || "";
  // Captured before any mutation below — this is a correction of an already-settled bill, not a
  // fresh settlement, whenever the reservation was already "paid" coming in.
  const wasAlreadyPaid = reservation.billStatus === "paid";
  // Tally sync (2026-08-18) — was this reservation genuinely deferred (BTC/HO-Advance) before this
  // save, distinct from wasAlreadyPaid above. Used below to stamp billSettledFromPendingAt only on
  // the real settlement_pending → paid transition, not the original bill or a later correction.
  const wasSettlementPending = reservation.billStatus === "settlement_pending";
  // Full Edit / re-settle audit (Sinclairs point 14) - snapshot before any mutation below; an
  // Edit Log entry is written for every correction of an already-billed reservation.
  const isCorrection = wasAlreadyPaid || wasSettlementPending;
  const beforeSnapshot = reservation.toObject();
  // Whole-bill (non-split) BTC as a correction of an already-paid bill (2026-08-13, agent.md,
  // explicit request) — means "this was never actually collected," so it must flip billStatus
  // back to settlement_pending, same as a fresh BTC bill. The invariant enforced here is general
  // (not just for corrections): whole-bill "btc" can never coexist with billStatus "paid" — the
  // client's isDeferred flag (BanquetMakeBillDialog.jsx) always pairs billPaymentMethod:"btc"
  // with billStatus:"settlement_pending" for exactly this reason. HO Advance stays excluded from
  // this rule — a whole-bill HO Advance correction represents money already held/advanced, not a
  // future promise, so it stays 'paid' (client sends billStatus accordingly; see
  // BanquetMakeBillDialog.jsx's isDeferred). A BTC/HO-Advance SPLIT LEG is allowed either way —
  // see the split-leg validation block below for that separate, more permissive rule.
  if (billPaymentMethod === "btc" && billStatus !== "settlement_pending") {
    return next(new ErrorHandler("BTC must leave the bill as Settlement Pending — use a Split Payment BTC leg instead if only part of the amount is being deferred.", 400));
  }
  // Business Date (2026-08-11) — only stamped on a genuinely FRESH bill (billStatus was
  // "unbilled" coming in), never on a later correction of an already-paid bill (wasAlreadyPaid)
  // NOR on the settlement_pending → paid transition (wasSettlementPending) — fixed 2026-08-21.
  // This used to only guard wasAlreadyPaid, so a BTC bill first made on day X (correctly stamped
  // billBusinessDate=X right then) got silently RE-stamped to today's date the moment it was
  // later settled — moving an already-recognized sale to a different day in Tally's Sales Voucher
  // and in Billing Register/Day End/Manager Report's date bucketing alike. Mirrors the identical
  // fix in hotelBillingController.settleHotelTransaction (see that function's own comment) —
  // billSettledFromPendingAt below is the correct, separate field for "when was this actually
  // collected".
  const businessDate = (wasAlreadyPaid || wasSettlementPending) ? null : await getCurrentBusinessDate(req.tenant.tenantId);
  // billPaidAt (2026-10-22, agent.md) — same "only on a genuinely fresh direct-pay bill, never a
  // later correction" rule as businessDate above. Also absent for btc/room (nothing collected now
  // — Tally's paymentDate for those comes from billSettledFromPendingAt/a later folio lookup
  // instead, see tallyBanquetController.mapBanquetSale).
  const isDeferredBillMethod = ["btc", "room"].includes(billPaymentMethod);
  const billPaidAtOverride = (!wasAlreadyPaid && !wasSettlementPending && !isDeferredBillMethod && paymentDate)
    ? istDayStart(String(paymentDate))
    : null;

  let normalizedSplitLegs = [];
  if (billPaymentMethod === "split") {
    normalizedSplitLegs = (Array.isArray(billSplitPayments) ? billSplitPayments : []).map((p) => ({
      method: String(p.method || "").toLowerCase(),
      amount: Number(p.amount) || 0,
      bankName: String(p.bankName || "").trim(),
      utrId: String(p.utrId || "").trim(),
      upiTransactionId: String(p.upiTransactionId || "").trim(),
      upiApp: String(p.upiApp || "").trim(),
      cardNo: String(p.cardNo || "").trim(),
      cardUtrId: String(p.cardUtrId || "").trim(),
      chequeNo: String(p.chequeNo || "").trim(),
      chequeDate: String(p.chequeDate || "").trim(),
      chequeBankName: String(p.chequeBankName || "").trim(),
    }));
    if (normalizedSplitLegs.length < 2) {
      return next(new ErrorHandler("Split payment needs at least 2 legs", 400));
    }
    if (normalizedSplitLegs.some((p) => !SPLIT_LEG_PM.includes(p.method) || p.amount <= 0)) {
      return next(new ErrorHandler("Invalid split payment leg", 400));
    }
    // Points 6/7/8 (2026-08-12) — a BTC/HO-Advance SPLIT LEG is now explicitly allowed during a
    // re-settlement (wasAlreadyPaid) correction, unlike Hotel/Restaurant's stricter rule for their
    // own equivalent corrections. Removed the previous unconditional block here — a split leg is a
    // legitimate partial correction ("X was actually collected in cash, the remaining Y is still
    // owed via BTC / already covered by an HO advance"), not a self-contradictory full-bill defer.
    // The whole-bill (non-split) case below is where that stricter "no BTC" rule still applies.
    if (normalizedSplitLegs.some((p) => p.method === "banktransfer" && (!p.bankName || !p.utrId))) {
      return next(new ErrorHandler("Bank Name and UTR ID are required for a Bank Transfer split leg", 400));
    }
    if (normalizedSplitLegs.some((p) => p.method === "cheque" && (!p.chequeNo || !p.chequeDate || !p.chequeBankName))) {
      return next(new ErrorHandler("Cheque No., Date, and Bank Name are required for a Cheque split leg", 400));
    }
    if (normalizedSplitLegs.some((p) => p.method === "btc") && !String(billBtcCompanyName || "").trim() && !String(billBtcPhone || "").trim()) {
      return next(new ErrorHandler("Company name or phone is required for the BTC split leg", 400));
    }
    const legTotal = normalizedSplitLegs.reduce((s, p) => s + p.amount, 0);
    const billTotal = Math.max(0, Number(billFinalAmount) || 0);
    if (Math.abs(legTotal - billTotal) > 1) {
      return next(new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the bill total (₹${billTotal.toFixed(2)})`, 400));
    }
  }

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — deliberately NOT carried over from the
  // transient billPrinted flag here. That flag is set by the routine "Print" step most staff click
  // in BanquetMakeBillDialog before every bill (before Confirm, so the guest can review it) —
  // carrying it over made virtually every bill lock down the instant it was committed, hiding
  // e-invoice/cancel for Manager far more broadly than intended. finalBillPrinted now starts false
  // on every committed bill and only ever becomes true via the separate "first reprint from the
  // Invoice register" trigger (markBanquetFinalPrinted) — a deliberate, rarer, post-commit action.

  // Bill is now formally committed (paid or deferred to BTC) — the print-before-settle flag and
  // its resume snapshot no longer apply.
  reservation.billPrinted = false;
  reservation.billDraft = null;
  reservation.billStatus = billStatus;
  // Bill Number (2026-09-09) — assigned once, ever, the very first time this reservation is
  // actually billed; never regenerated on a later correction/re-settlement (billNumber already
  // non-empty by then). See the schema comment on BanquetReservation.billNumber for why this
  // replaced deriving the number from reservationId.
  if (!reservation.billNumber) {
    reservation.billNumber = await nextBanquetBillNo(req.tenant);
  }
  // Tally sync (2026-08-18) — genuine settlement_pending → paid transition only; never re-stamped
  // by a later correction (mirrors HotelTransaction.settledFromPendingAt, brain.md §87.2).
  if (wasSettlementPending && billStatus === "paid") {
    reservation.billSettledFromPendingAt = new Date();
  }
  // An explicit manual billDate (SUPER_ADMIN/MANAGER correction, validated above) always wins
  // over the automatic transition-into-paid stamp — it's a deliberate override of whatever the
  // business date was at settlement time, not something the auto-stamp logic should second-guess.
  // Reason mandatory (2026-08-13) whenever it actually changes an existing value — same pattern
  // as posController.updateTransactionInfo/hotelBillingController's guest-info endpoints. Not
  // required on the very first bill (reservation.billBusinessDate is still "" at that point, so
  // billDateOverride there is a same-day stamp, not a correction of a prior value).
  if (billDateOverride) {
    if (billDateOverride !== (reservation.billBusinessDate || "")) {
      const reason = String(billDateChangeReason || "").trim();
      if (!reason) return next(new ErrorHandler("A reason is required when changing the Bill Date", 400));
      reservation.billDateChangeReason = reason;
      reservation.billDateChangedBy = req.user?._id || null;
      reservation.billDateChangedAt = new Date();
    }
    reservation.billBusinessDate = billDateOverride;
  }
  else if (businessDate) reservation.billBusinessDate = businessDate;
  // Bill Generated Date (2026-10-29, user request) — set once, ever, on first commit only; never
  // re-stamped on a later correction (reservation.billGeneratedDate already non-empty by then).
  // Falls back to this bill's own billBusinessDate when no prior "Print" click happened.
  if (!reservation.billGeneratedDate) {
    reservation.billGeneratedDate = draftBillGeneratedDate || reservation.billBusinessDate || "";
  }
  if (billPaidAtOverride) reservation.billPaidAt = billPaidAtOverride;
  reservation.billPaymentMethod = billPaymentMethod;
  reservation.billSplitPayments = billPaymentMethod === "split" ? normalizedSplitLegs : [];
  reservation.billDiscountType = billDiscountType || "flat";
  reservation.billDiscountAmount = Math.max(0, Number(billDiscountAmount) || 0);
  reservation.billFinalAmount = Math.max(0, Number(billFinalAmount) || 0);
  // GST/hall-charge breakdown (2026-08-10) — see BanquetReservation.js for why these are saved.
  reservation.billGrossAmount = Math.max(0, Number(billGrossAmount) || 0);
  reservation.billTaxableValue = Math.max(0, Number(billTaxableValue) || 0);
  reservation.billCgstAmount = Math.max(0, Number(billCgstAmount) || 0);
  reservation.billSgstAmount = Math.max(0, Number(billSgstAmount) || 0);
  reservation.billHallChargeAmount = Math.max(0, Number(billHallChargeAmount) || 0);
  reservation.billChequeNo = String(billChequeNo || "").trim();
  reservation.billChequeDate = billChequeDate ? new Date(billChequeDate) : null;
  reservation.billBankName = String(billBankName || "").trim();
  reservation.billCardNo = String(billCardNo || "").trim();
  reservation.billBtcCompanyName = String(billBtcCompanyName || "").trim();
  reservation.billBtcPhone = String(billBtcPhone || "").trim();
  reservation.billBankTransferBankName = String(billBankTransferBankName || "").trim();
  reservation.billBankTransferUtr = String(billBankTransferUtr || "").trim();
  // UPI / Card detail capture (2026-07-16) — optional, unlike Cheque/Bank Transfer above.
  reservation.billCardUtr = String(billCardUtr || "").trim();
  reservation.billUpiTransactionId = String(billUpiTransactionId || "").trim();
  reservation.billUpiApp = String(billUpiApp || "").trim();
  // Post to Room — set only when this is the chosen method; cleared otherwise so a bill later
  // re-billed with a different method doesn't keep a stale room association (agent.md §8).
  reservation.billPostToRoom = isPostToRoom;
  reservation.billHotelBookingId = isPostToRoom ? billHotelBookingId : null;
  reservation.billHotelRoomNumber = isPostToRoom ? String(billHotelRoomNumber || "").trim() : "";
  reservation.billHotelGuestName = isPostToRoom ? String(billHotelGuestName || "").trim() : "";
  reservation.billSettledViaHotel = isPostToRoom ? false : reservation.billSettledViaHotel;
  reservation.updatedBy = req.user?._id || null;

  // Full Edit (Sinclairs point 14) — an already-billed reservation's own money inputs. Only ever
  // applied on a correction (never on a first bill), and the caller (BanquetMakeBillDialog
  // fullEditMode) sends the bill figures computed from these SAME values, so what is saved here and
  // what the bill snapshot says can never disagree.
  if (isCorrection && req.body.hallCharges !== undefined) {
    reservation.hallCharges = Math.max(0, parseCurrency(req.body.hallCharges));
  }
  if (isCorrection && req.body.ratePerPax !== undefined) {
    reservation.ratePerPax = Math.max(0, parseCurrency(req.body.ratePerPax));
  }

  // Function-time updates — applied when guests/items/charges are adjusted at billing
  if (req.body.guaranteedGuests !== undefined) {
    reservation.guaranteedGuests = Math.max(0, Number(req.body.guaranteedGuests) || 0);
  }
  if (req.body.serviceItems !== undefined) {
    reservation.serviceItems = parseArray(req.body.serviceItems)
      .map((s) => normalizeText(s)).filter(Boolean);
  }
  if (req.body.additionalCharges !== undefined) {
    reservation.additionalCharges = parseArray(req.body.additionalCharges)
      .map((c) => ({ name: normalizeText(c.name), amount: parseCurrency(c.amount) }))
      .filter((c) => c.name);
  }
  // Recalculate derived fields after any function-time update
  reservation.estimatedRevenue =
    parseCurrency(reservation.hallCharges) +
    reservation.guaranteedGuests * parseCurrency(reservation.ratePerPax);
  reservation.balanceAmount = Math.max(
    0, reservation.estimatedRevenue - parseCurrency(reservation.advanceAmount)
  );

  if (billStatus === "paid") {
    reservation.status = "confirmed";
  }

  if (isCorrection) {
    pushEditLog(reservation, req, "manual", buildEditSummary(beforeSnapshot, reservation.toObject(), [
      { key: "hallCharges", label: "Hall Charges", type: "money" },
      { key: "ratePerPax", label: "Rate per Pax", type: "money" },
      { key: "guaranteedGuests", label: "Guests" },
      { key: "additionalCharges", label: "Additional Charges", type: "array" },
      { key: "serviceItems", label: "Service Items", type: "array" },
      { key: "billDiscountAmount", label: "Discount", type: "money" },
      { key: "billGrossAmount", label: "Gross Total", type: "money" },
      { key: "billTaxableValue", label: "Taxable Value", type: "money" },
      { key: "billCgstAmount", label: "CGST", type: "money" },
      { key: "billSgstAmount", label: "SGST", type: "money" },
      { key: "billFinalAmount", label: "Bill Amount", type: "money" },
      { key: "billPaymentMethod", label: "Payment Method" },
      { key: "billStatus", label: "Bill Status" },
      { key: "billBusinessDate", label: "Bill Date" },
    ], { fallback: "Bill re-saved (no field changes detected)" }));
  } else {
    // First-ever bill on this reservation (2026-11-02, user request) — completes the lifecycle
    // trail; previously only corrections (the isCorrection branch above) were logged, so the log
    // jumped straight from "created"/status changes to a correction with no record of the
    // original bill itself.
    pushEditLog(reservation, req, "system",
      `Bill generated — ₹${(Number(reservation.billFinalAmount) || 0).toFixed(2)} via ${String(reservation.billPaymentMethod || "").toUpperCase()}`);
  }

  await reservation.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Bill updated successfully",
    data: serializeReservation(reservation),
  });
});

// Post-Print Bill Lockdown (2026-09-11, agent.md) — covers the case where a bill was committed
// without "Print" ever being clicked in BanquetMakeBillDialog (finalBillPrinted still false), and
// is now being printed for the first time from the Invoice register. A one-way latch: never clears
// finalBillPrinted back to false. No stricter permission than viewing the register itself is
// needed here — printing isn't the restricted action, editing is.
const markBanquetFinalPrinted = catchAsync(async (req, res, next) => {
  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) return next(new ErrorHandler("Banquet reservation not found", 404));
  if (!reservation.finalBillPrinted) {
    reservation.finalBillPrinted = true;
    reservation.finalBillPrintedAt = new Date();
    // Edit Log (2026-11-02, user request) — last lifecycle milestone (created → status → bill →
    // print), logged once (the one-way latch above means this only ever fires the first time).
    pushEditLog(reservation, req, "system", "Final Bill printed");
    await reservation.save({ validateBeforeSave: false });
  }
  res.status(200).json({ success: true, status: 200, data: serializeReservation(reservation) });
});

const patchBanquetStatus = catchAsync(async (req, res, next) => {
  const VALID_STATUSES = ["pending", "arrived", "cancelled"];
  const status = String(req.body.status || "").toLowerCase();
  if (!VALID_STATUSES.includes(status)) {
    return next(new ErrorHandler(`Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}`, 400));
  }
  // Cancelling requires a remark (added 2026-07-05) — enforced server-side too, not just as a
  // client-side disabled-button check, since this endpoint could be hit directly.
  const cancelRemark = String(req.body.cancelRemark || "").trim();
  if (status === "cancelled" && !cancelRemark) {
    return next(new ErrorHandler("A remark is required to cancel a reservation", 400));
  }
  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }
  const prevStatus = reservation.status;
  reservation.status = status;
  if (status === "cancelled") {
    reservation.cancelRemark = cancelRemark;
    reservation.billPrinted = false;
    // Reverse a billed reservation's revenue on cancel (fixed 2026-08-21) — this used to leave
    // billStatus untouched, so a reservation billed as "paid"/"settlement_pending" and then
    // cancelled kept counting forever in Day End Report (DayEndReport.jsx validBanquet),
    // Tally/GST exports (tallyBanquetController.js), and the hotel checkout's pending-collection
    // list (hotelBillingController.js) — none of which ever look at `status`, only `billStatus`.
    // Reset to "unbilled" (not left zeroed-and-hidden, agent.md §8) removes it from all of those
    // in one place, matching the decision that a cancelled event's payment is treated as refunded.
    // billFinalAmount/billTaxableValue/etc. are left as historical record of what was billed —
    // every consumer above filters on billStatus, not on those amount fields being present.
    if (reservation.billStatus === "paid" || reservation.billStatus === "settlement_pending") {
      reservation.billStatus = "unbilled";
    }
  }
  reservation.updatedBy = req.user?._id || null;
  // Edit Log (2026-11-02, user request) — part of the lifecycle trail (created → status →
  // bill → print/edits). Cancel carries its own remark, included so the log explains why.
  if (prevStatus !== status) {
    pushEditLog(reservation, req, "manual",
      status === "cancelled" ? `Status: ${prevStatus} → cancelled; Remark: ${cancelRemark}` : `Status: ${prevStatus} → ${status}`);
  }
  await reservation.save({ validateBeforeSave: false });
  res.status(200).json({
    success: true,
    status: 200,
    message: "Reservation status updated successfully",
    data: serializeReservation(reservation),
  });
});

// Delete Bill (2026-08-22, agent.md) — Banquet has no separate bill document to void the way
// Restaurant/Hotel do (billing fields live directly on the reservation), so this hides the whole
// reservation via the pre-existing isActive flag (already the universal existence-guard across
// this controller and tallyBanquetController.js). Only reachable on an already-billed reservation —
// an unbilled one has no bill to delete and should go through the existing "Cancel Booking" flow
// (patchBanquetStatus above) instead, which is a distinct concept (reservation didn't happen, vs.
// a real bill being hidden from the books).
const deleteBanquetBill = catchAsync(async (req, res, next) => {
  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }
  if (!["paid", "settlement_pending"].includes(reservation.billStatus)) {
    return next(new ErrorHandler("This reservation has no bill to cancel", 400));
  }
  // Security Access point 5 (agent.md, 2026-08-28) — see hotelBillingController.voidHotelTransaction
  // for the same rule: a bill with a filed GST e-invoice (IRN) cannot be cancelled here while it's
  // still cancellable via the IRN itself (same 24h NIC window cancelEinvoice below enforces, via
  // EinvoiceRecord.generatedAt — a real Date we set ourselves, not reservation.einvoiceAckDate,
  // NIC's raw ack-date STRING in an unparseable format). Past that window, cancelEinvoice itself
  // refuses and Cancel Bill is deliberately still the fallback, so it's allowed through.
  if (reservation.einvoiceStatus === "generated" && reservation.irn) {
    const record = await EinvoiceRecord.findOne({ module: "banquet", sourceId: reservation._id, irn: reservation.irn, status: "generated" });
    if (record && Date.now() - new Date(record.generatedAt).getTime() <= EINVOICE_CANCEL_WINDOW_MS) {
      return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be cancelled here. Cancel the e-invoice first.", 400));
    }
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — cancelling a printed bill is Company-Admin-
  // only, regardless of what the "bill-cancel-access" catalog grants another role.
  assertActionAllowed(reservation, req, "cancel this bill");

  const reason = String(req.body.reason || "").trim();
  if (!reason) return next(new ErrorHandler("A reason is required to cancel this bill", 400));

  reservation.isActive = false;
  reservation.billDeleteReason = reason;
  reservation.billDeletedBy = req.user?._id || null;
  reservation.billDeletedAt = new Date();
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as
  // hotelBillingController.voidHotelTransaction: mutated the bill with zero editLog trail.
  pushEditLog(reservation, req, "system", `Bill deleted — ${reason}`);
  await reservation.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Bill deleted successfully",
    data: serializeReservation(reservation),
  });
});

// Two fully independent credential sets live on cfg.sandbox/cfg.production (2026-09-07) — only
// whichever one cfg.environment currently selects is ever used, so switching environments never
// needs re-entering the other set's Client ID/Secret/GSTIN.
// ipAddress (2026-09-08) — same live-capture fix as hotelBillingController.js's identical helper:
// req.ip (whoever is actually clicking Generate/Cancel right now), not the static Super Admin
// field, which is kept only as a last-resort fallback.
function credentialsFromEinvoiceConfig(cfg, req) {
  const active = cfg[cfg.environment] || {};
  return {
    environment: cfg.environment, clientId: active.clientId, clientSecret: active.clientSecret,
    username: active.username, password: active.password, gstin: active.gstin, email: active.email,
    ipAddress: req.ip || req.connection?.remoteAddress || active.ipAddress || "",
  };
}

// GST e-invoice (IRN) generation (2026-08-23, agent.md) — same manual, per-bill trigger convention
// as posController/hotelBillingController. Only ever applies to a B2B bill (buyer GSTIN captured).
// Banquet is the simplest of the three modules to e-invoice: one flat taxable-value line (hall +
// food/pax + additional charges all combined into billTaxableValue), always 18% GST (the same
// fixed rate BanquetMakeBillDialog.jsx/hotelGst.js's splitBanquetAdvance already use everywhere
// else in this module) — but Banquet has never had ANY SAC code field, unlike Restaurant
// (MenuItem.hsn) or Hotel (fixed 996311 + HotelServiceType.sacCode). Rather than guess one for a
// compliance-critical government filing, this requires Tenant.einvoiceConfig.banquetSacCode to be
// set first (Super Admin) and refuses with a clear message otherwise.
const generateEinvoice = catchAsync(async (req, res, next) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    return next(new ErrorHandler("E-invoice is not enabled for this company — turn it on in Super Admin first", 400));
  }

  // Credential re-entry gate (2026-09-07) — see posController.generateEinvoice's identical
  // comment for the full reasoning.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    return next(new ErrorHandler("Incorrect e-invoice User ID or Password", 401));
  }

  const sacCode = String(cfg.banquetSacCode || "").trim();
  if (!sacCode) {
    return next(new ErrorHandler(
      "Banquet SAC code is not configured yet — set it in Super Admin → GST E-Invoice before generating a Banquet e-invoice.",
      400
    ));
  }

  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation || !reservation.isActive) return next(new ErrorHandler("Banquet reservation not found", 404));
  if (!["paid", "settlement_pending"].includes(reservation.billStatus)) {
    return next(new ErrorHandler("This reservation has no billed amount to e-invoice", 400));
  }
  if (reservation.einvoiceStatus === "generated") {
    return next(new ErrorHandler("An e-invoice has already been generated for this bill", 400));
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — generating an e-invoice for an already-
  // printed bill is Company-Admin-only, tightening past this route's default SUPER_ADMIN+MANAGER.
  assertActionAllowed(reservation, req, "generate an e-invoice for this bill");

  const buyerGstin = String(reservation.gstinUin || "").trim();
  if (!buyerGstin) {
    return next(new ErrorHandler("This reservation has no customer GSTIN — e-invoice only applies to a B2B (GSTIN) bill", 400));
  }
  if (!reservation.companyName?.trim()) return next(new ErrorHandler("This reservation has no company name set", 400));
  if (!reservation.state || !reservation.stateCode || !reservation.pincode) {
    return next(new ErrorHandler("This reservation is missing the company's state/PIN — use GSTIN lookup first", 400));
  }

  const taxableValue = Number(reservation.billTaxableValue) || 0;
  const cgstAmount = Number(reservation.billCgstAmount) || 0;
  const sgstAmount = Number(reservation.billSgstAmount) || 0;
  if (taxableValue <= 0) return next(new ErrorHandler("This bill has no GST-taxable amount to e-invoice", 400));

  const print = req.tenant.printConfig || {};
  if (!print.gstin || !print.stateCode || !print.pin || !print.address || !print.city) {
    return next(new ErrorHandler("This company's GST details are incomplete in Super Admin → Receipt Header", 400));
  }

  const credentials = credentialsFromEinvoiceConfig(cfg, req);

  // Best-effort buyer city (2026-08-23) — same convention as posController/hotelBillingController.
  let buyerCity = (String(reservation.address).split(",").map((s) => s.trim()).filter(Boolean).pop()) || reservation.state || "";
  try {
    const lookup = await getProvider(cfg.provider).lookupGstn(buyerGstin, credentials);
    if (lookup.city) buyerCity = lookup.city;
  } catch {
    // Provider down/GSTIN not found — staff can still generate with the guessed city.
  }

  // SellerDtls.Gstin MUST be the exact GSTIN this Whitebooks account is registered for
  // (credentials.gstin — the active environment's own value, same one sent in every auth header),
  // NOT the tenant's real business GSTIN on printConfig — those only coincide once real production
  // credentials for THIS business are configured. In sandbox, Whitebooks only recognizes its own
  // provisioned test GSTIN; sending printConfig.gstin gets rejected as "invalid" (confirmed
  // 2026-08-23 on a live Hotel test bill, same fix applied here). Stcd is derived from
  // credentials.gstin's own prefix so the two can never drift apart.
  if (!credentials.gstin) {
    return next(new ErrorHandler("E-invoice GSTIN is not configured in Super Admin → GST E-Invoice", 400));
  }
  const sellerGstin = String(credentials.gstin).trim().toUpperCase();
  const sellerStateCode = sellerGstin.slice(0, 2);
  const sellerAddr = resolveSellerAddress(cfg.environment, print);

  let payload;
  try {
    payload = buildGenerateIrnPayload({
      seller: {
        gstin: sellerGstin, legalName: print.legalName || print.name, tradeName: print.name,
        address: sellerAddr.address, city: sellerAddr.city, pincode: sellerAddr.pincode, stateCode: sellerStateCode,
        phone: print.tel, email: print.email,
      },
      buyer: {
        gstin: buyerGstin, legalName: reservation.companyName,
        address: reservation.address || reservation.companyName,
        city: buyerCity, pincode: reservation.pincode, stateCode: reservation.stateCode,
      },
      // Bill Number (2026-09-09) — must match what's actually printed on the invoice
      // (buildBanquetInvoiceNo, client-side), not the raw reservationId used here before this
      // field existed. Falls back to reservationId only for a bill raised before this shipped
      // (no billNumber yet) — same fallback buildBanquetInvoiceNo itself uses, so old and new stay
      // consistent with whatever's actually printed either way.
      docNo: reservation.billNumber || reservation.reservationId,
      docDate: reservation.billBusinessDate ? new Date(reservation.billBusinessDate) : reservation.updatedAt,
      items: [{
        description: "Banquet / Event Services", hsnCode: sacCode, isService: true,
        qty: 1, unit: "OTH", unitPrice: taxableValue, totalAmount: taxableValue, discount: 0,
        taxableValue, gstRate: 18, cgstAmount, sgstAmount, igstAmount: 0,
        totalItemValue: +(taxableValue + cgstAmount + sgstAmount).toFixed(2),
      }],
      totals: {
        taxableValue, cgstValue: cgstAmount, sgstValue: sgstAmount, igstValue: 0,
        totalInvoiceValue: +(taxableValue + cgstAmount + sgstAmount).toFixed(2),
      },
    });
  } catch (err) {
    if (err instanceof EinvoiceValidationError) return next(new ErrorHandler(err.message, 400));
    throw err;
  }

  let result;
  try {
    result = await getProvider(cfg.provider).generateIRN(payload, credentials);
  } catch (err) {
    await EinvoiceRecord.create({
      module: "banquet", sourceId: reservation._id, billNo: reservation.billNumber || reservation.reservationId,
      status: "failed", environment: cfg.environment, errorMessage: err.message,
      generatedBy: req.user?._id || null,
    });
    return next(new ErrorHandler(`E-invoice generation failed: ${err.message}`, 502));
  }

  const record = await EinvoiceRecord.create({
    module: "banquet", sourceId: reservation._id, billNo: reservation.billNumber || reservation.reservationId,
    status: "generated", environment: cfg.environment,
    irn: result.irn, ackNo: result.ackNo, ackDate: result.ackDate,
    signedInvoice: result.signedInvoice, signedQrCode: result.signedQrCode,
    generatedBy: req.user?._id || null, generatedAt: new Date(),
  });

  reservation.einvoiceStatus = "generated";
  reservation.irn = result.irn;
  reservation.einvoiceAckNo = result.ackNo;
  reservation.einvoiceAckDate = result.ackDate;
  reservation.einvoiceQrImage = await buildEinvoiceQrDataUri(result.signedQrCode);
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as
  // hotelBillingController.generateEinvoice: mutated the bill with zero editLog trail.
  pushEditLog(reservation, req, "system", `E-invoice generated (IRN: ${result.irn})`);
  await reservation.save({ validateBeforeSave: false });

  res.status(200).json({ success: true, status: 200, message: "E-invoice generated", data: record });
});

// NIC/GSP only allows IRN cancellation within 24 hours of generation — mirrors posController/
// hotelBillingController.cancelEinvoice exactly. Past that window, the reservation's bill can
// still be deleted via the existing Delete Bill flow, but the GST-side correction must be a
// Credit Note filed on the portal directly.
const EINVOICE_CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

const cancelEinvoice = catchAsync(async (req, res, next) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    return next(new ErrorHandler("E-invoice is not enabled for this company", 400));
  }

  // Credential re-entry gate (2026-09-07) — same as generateEinvoice above; extended to Cancel
  // too since reversing a filed GST record is just as consequential as filing one.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    return next(new ErrorHandler("Incorrect e-invoice User ID or Password", 401));
  }

  const reservation = await BanquetReservation.findById(req.params.id);
  if (!reservation) return next(new ErrorHandler("Banquet reservation not found", 404));
  if (reservation.einvoiceStatus !== "generated" || !reservation.irn) {
    return next(new ErrorHandler("This bill has no active e-invoice to cancel", 400));
  }

  const record = await EinvoiceRecord.findOne({ module: "banquet", sourceId: reservation._id, irn: reservation.irn, status: "generated" });
  if (!record) return next(new ErrorHandler("E-invoice record not found", 404));

  if (Date.now() - new Date(record.generatedAt).getTime() > EINVOICE_CANCEL_WINDOW_MS) {
    return next(new ErrorHandler(
      "This e-invoice is more than 24 hours old — NIC no longer allows cancelling it here. File a Credit Note on the GST portal instead.",
      400
    ));
  }

  const reason = String(req.body.reason || "").trim();
  if (!reason) return next(new ErrorHandler("A reason is required to cancel an e-invoice", 400));

  const credentials = credentialsFromEinvoiceConfig(cfg, req);

  try {
    await getProvider(cfg.provider).cancelIRN(reservation.irn, "1", reason, credentials);
  } catch (err) {
    return next(new ErrorHandler(`E-invoice cancellation failed: ${err.message}`, 502));
  }

  record.status = "cancelled";
  record.cancelReason = reason;
  record.cancelledAt = new Date();
  record.cancelledBy = req.user?._id || null;
  await record.save();

  reservation.einvoiceStatus = "cancelled";
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as
  // hotelBillingController.cancelEinvoice: mutated the bill with zero editLog trail.
  pushEditLog(reservation, req, "system", `E-invoice cancelled — ${reason}`);
  await reservation.save({ validateBeforeSave: false });

  res.status(200).json({ success: true, status: 200, message: "E-invoice cancelled", data: record });
});

const updateBanquetReservation = catchAsync(async (req, res, next) => {
  const existing = await BanquetReservation.findById(req.params.id);
  if (!existing || !existing.isActive) {
    return next(new ErrorHandler("Banquet reservation not found", 404));
  }

  const payload = buildPayload({ ...existing.toObject(), ...req.body, reservationId: existing.reservationId }, req.user?._id);
  payload.createdBy = existing.createdBy || null;
  payload.reservationId = existing.reservationId;

  // Billed reservations (Sinclairs point 14) — this page used to change amounts on a reservation that
  // already has a saved bill WITHOUT refreshing that bill (gross/taxable/CGST/SGST/final), and
  // without any e-invoice or print lock. Now: nothing at all once an e-invoice exists; after the
  // Final Bill is printed only a Company Admin; and the money inputs can only be changed through
  // "Edit Bill" (BanquetMakeBillDialog fullEditMode), which recalculates the bill in the same save.
  if (["paid", "settlement_pending"].includes(existing.billStatus)) {
    if (existing.einvoiceStatus === "generated") {
      return next(new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Cancel the e-invoice first.", 400));
    }
    if (existing.finalBillPrinted && normalizeRole(req.user?.role) !== ROLES.SUPER_ADMIN) {
      return next(new ErrorHandler("This bill's Final Bill has already been printed — only a Company Admin can edit it now.", 403));
    }
    const norm = (list) => JSON.stringify((list || []).map((c) => ({ name: normalizeText(c.name), amount: parseCurrency(c.amount) })));
    const moneyChanged =
      Math.abs(parseCurrency(existing.hallCharges) - parseCurrency(payload.hallCharges)) > 0.005
      || Math.abs(parseCurrency(existing.ratePerPax) - parseCurrency(payload.ratePerPax)) > 0.005
      || parseGuests(existing.guaranteedGuests) !== parseGuests(payload.guaranteedGuests)
      || norm(existing.additionalCharges) !== norm(payload.additionalCharges)
      || JSON.stringify((existing.serviceItems || []).map((x) => normalizeText(x))) !== JSON.stringify((payload.serviceItems || []).map((x) => normalizeText(x)));
    if (moneyChanged) {
      return next(new ErrorHandler("This reservation is already billed — change its amounts with \"Edit Bill\" in the Invoice list so the bill is recalculated together.", 400));
    }
  }

  await validateReservationPayload(payload);

  const updated = await BanquetReservation.findByIdAndUpdate(req.params.id, payload, {
    new: true,
    runValidators: true,
  });
  // Edit Log (2026-11-02, user request) — this is the endpoint behind Reservations List's own
  // "Edit" button (full pre-bill reservation form), previously the one gap in the lifecycle: guest
  // info (patchBanquetCustomer) and bill corrections (patchBanquetBill) were already logged, but a
  // plain reservation-detail edit from here wrote nothing. existing (fetched above, pre-mutation)
  // is the correct before-snapshot.
  pushEditLog(updated, req, "manual", buildEditSummary(existing.toObject(), updated.toObject(), [
    { key: "guestName", label: "Guest Name" },
    { key: "mobileNumber", label: "Mobile Number" },
    { key: "eventType", label: "Event Type" },
    { key: "functionRoom", label: "Function Room" },
    { key: "fromDate", label: "From Date" },
    { key: "toDate", label: "To Date" },
    { key: "guaranteedGuests", label: "Guests" },
    { key: "hallCharges", label: "Hall Charges", type: "money" },
    { key: "ratePerPax", label: "Rate per Pax", type: "money" },
    { key: "advanceAmount", label: "Advance Amount", type: "money" },
  ], { fallback: "Reservation details updated" }));
  await updated.save({ validateBeforeSave: false });

  res.status(200).json({
    success: true,
    status: 200,
    message: "Banquet reservation updated successfully",
    data: serializeReservation(updated),
  });
});

module.exports = {
  createBanquetReservation,
  getBanquetMeta,
  getBanquetReservationById,
  getBanquetReservations,
  getNextBanquetBillNo,
  markBanquetBillPrinted,
  markBanquetFinalPrinted,
  patchBanquetBill,
  patchBanquetCustomer,
  patchBanquetStatus,
  deleteBanquetBill,
  generateEinvoice,
  cancelEinvoice,
  updateBanquetReservation,
  getServiceCategories,
  createServiceCategory,
  updateServiceCategory,
  deleteServiceCategory,
  getFunctionRooms,
  createFunctionRoom,
  updateFunctionRoom,
  deleteFunctionRoom,
  getProperties,
  createProperty,
  updateProperty,
  deleteProperty,
  getEventTypes,
  createEventType,
  updateEventType,
  deleteEventType,
};
