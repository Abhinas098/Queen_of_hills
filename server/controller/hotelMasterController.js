const mongoose = require("mongoose");
const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");

const HotelFloor        = require("../models/hotel/HotelFloor");
const HotelRoomCategory = require("../models/hotel/HotelRoomCategory");
const HotelBedType      = require("../models/hotel/HotelBedType");
const HotelBookingType  = require("../models/hotel/HotelBookingType");
const HotelFoodPlan     = require("../models/hotel/HotelFoodPlan");
const HotelServiceType          = require("../models/hotel/HotelServiceType");
const HotelBillingInstruction   = require("../models/hotel/HotelBillingInstruction");
const HotelBookedVia            = require("../models/hotel/HotelBookedVia");
const HotelCompany              = require("../models/hotel/HotelCompany");
const HotelInventoryItem        = require("../models/hotel/HotelInventoryItem");
const HotelInventoryCategory    = require("../models/hotel/HotelInventoryCategory");
const HotelRoom             = require("../models/hotel/HotelRoom");
const HotelRoomCancellation = require("../models/hotel/HotelRoomCancellation");
const HotelBooking      = require("../models/hotel/HotelBooking");
const HotelTransaction  = require("../models/hotel/HotelTransaction");
const BillSequence     = require("../models/BillSequence");
const { buildFyLabel, joinDocNo, fyCounterId } = require("../utils/documentNumbering");
const { withTenantTransaction } = require("../utils/tenantTransaction");
const { ROLES, normalizeRole } = require("../utils/roles");

const ok = (res, data, statusCode = 200) =>
  res.status(statusCode).json({ success: true, ...data });

// Post-Print Bill Lockdown (2026-09-11, agent.md) — the Room Operations panel (RoomOpsDialog,
// HotelDashboard.jsx) already hides Edit Room/Change Guest Info/Cancel Room/Merge-Split
// Bill/Transfer Room/Other Services/Early Checkout/Add-Link Room for a non-Company-Admin once
// HotelRoom.billPrinted is true for this stay ("Final Bill" was printed) — this is the matching
// server-side enforcement, since a UI hide alone isn't a real security boundary. Checks every room
// on the booking (primary + linked) since "Final Bill" prints set billPrinted on all of them
// together (hotelBillingController.markHotelBillPrinted).
async function assertRoomOpsAllowed(booking, req, actionLabel) {
  const role = normalizeRole(req.user?.role);
  if (role === ROLES.SUPER_ADMIN) return;
  // A checked-out booking's room has moved on (reset to "dirty", billPrinted:false at settlement,
  // then possibly reused by a LATER, unrelated booking) — this check only applies to the CURRENT
  // stay the Room Operations panel is actually open for. A checked-out booking's own post-
  // settlement edit (Full Edit Access) has its own separate finalBillPrinted gate on the settled
  // HotelTransaction itself (hotelBillingController.js), but that gate never covered THIS path
  // (Booking Register's Edit Booking → updateBooking), so a Manager could still change a printed
  // bill's dates/rate plan via the booking record. For a checked-out booking, look at the settled
  // bill's own finalBillPrinted instead of the (already reset) room flag.
  if (booking.status === "checkedOut") {
    const printedTx = await HotelTransaction.findOne({
      status: { $ne: "void" },
      finalBillPrinted: true,
      $or: [{ booking: booking._id }, { mergedBookings: booking._id }],
    }).select("_id").lean();
    if (printedTx) {
      throw new ErrorHandler(`This booking's Final Bill has already been printed — only a Company Admin can ${actionLabel} now.`, 403);
    }
    return;
  }
  const roomIds = [booking.room, ...(booking.linkedRooms || [])].filter(Boolean);
  if (!roomIds.length) return;
  const printedRoom = await HotelRoom.findOne({ _id: { $in: roomIds }, billPrinted: true }).select("_id").lean();
  if (printedRoom) {
    throw new ErrorHandler(`Final Bill has already been printed for this room — only a Company Admin can ${actionLabel} now.`, 403);
  }
}

// Edit Log (2026-07-15, Booking Register) — appends one audit entry to a booking distinguishing
// a "manual" correction (staff opened Edit Booking and changed fields directly, updateBooking()
// below) from a "system" one (a routine lifecycle action — check-in, no-show, cancellation, room
// transfer, early checkout, linked-room add/cancel — whose field mutations are the app's own
// deterministic business logic, not a free-form edit, even though a staff member triggered it by
// clicking a specific button). Caller must still booking.save() — this only mutates in memory.
function pushEditLog(booking, req, source, summary) {
  booking.editLog = booking.editLog || [];
  booking.editLog.push({ at: new Date(), by: req.user?.name || "", source, summary });
}

// Field-level diff for the Edit Log (2026-07-16) — updateBooking() used to log the same fixed
// "Booking details edited" string for every manual save, so the log couldn't say WHICH field
// changed. buildEditSummary() diffs a before/after snapshot (both plain objects from
// booking.toObject()) and renders one "Label: old → new" segment per changed field, so Admin can
// see exactly what was corrected. Date-typed keys are formatted dd-Mon-yyyy; ObjectId ref fields
// (foodPlan, bookingType, room/linkedRooms) and array fields (ratePeriods, specialRequests,
// additionalGuests, documents) don't have readable names/values available on this unpopulated
// document, so they're reported as "<Label> changed"/"<Label> updated" rather than showing raw
// ObjectIds — still tells Admin which field moved, just not the resolved before/after value.
const EDIT_LOG_DATE_FIELDS = new Set([
  'arrivalDate', 'departureDate', 'dob', 'indiaArrivalDate',
  'passportIssueDate', 'visaIssueDate', 'visaExpiry',
]);
const EDIT_LOG_FIELDS = [
  ['guestName', 'Guest Name'], ['phone', 'Phone'], ['email', 'Email'],
  ['dob', 'DOB'], ['gender', 'Gender'], ['country', 'Country'], ['isForeigner', 'Foreigner'],
  ['arrivedFrom', 'Arrived From'], ['purposeOfVisit', 'Purpose of Visit'], ['address', 'Address'],
  ['idType', 'ID Type'], ['idNumber', 'ID Number'],
  ['arrivalDate', 'Arrival Date'], ['departureDate', 'Departure Date'],
  ['arrivalTime', 'Arrival Time'], ['departureTime', 'Departure Time'],
  ['nights', 'Nights'], ['pax', 'Pax'], ['roomCount', 'Room Count'],
  ['companyName', 'Company Name'], ['gstin', 'GSTIN'], ['companyAddress', 'Company Address'],
  ['companyBookingId', 'Company Booking ID'],
  ['billingInstructions', 'Billing Instructions'], ['advanceAmount', 'Advance Amount'],
  ['advancePaymentMethod', 'Advance Payment Method'],
  ['mktSegment', 'Market Segment'], ['bookedVia', 'Booked Via'],
  ['specialInstructions', 'Special Instructions'],
  ['isComplimentary', 'Complimentary'], ['complimentaryRemark', 'Complimentary Remark'],
  ['nationality', 'Nationality'], ['stayDuration', 'Stay Duration'],
  ['passportNo', 'Passport No.'], ['passportIssuedAt', 'Passport Issued At'],
  ['visaNo', 'Visa No.'], ['visaIssuedAt', 'Visa Issued At'],
];
const EDIT_LOG_REF_FIELDS   = [['foodPlan', 'Food Plan'], ['bookingType', 'Booking Type']];
const EDIT_LOG_ARRAY_FIELDS = [
  ['ratePeriods', 'Rate Plan'], ['specialRequests', 'Special Requests'],
  ['additionalGuests', 'Additional Guests'], ['documents', 'Documents'],
];

function fmtEditVal(key, v) {
  if (v === undefined || v === null || v === '') return '—';
  if (EDIT_LOG_DATE_FIELDS.has(key)) {
    const d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

// Full field dump for the booking's "Created" editLog entry (2026-11-02, user request — Tally's
// own Edit Log shows every field's value on the Created version, not just a bare one-line
// message). Reuses EDIT_LOG_FIELDS so Created and later Altered entries read consistently. Ref/
// array fields (foodPlan, bookingType, ratePeriods, etc.) are skipped — same reasoning as
// buildEditSummary above, no readable value available on an unpopulated document.
function buildCreateSummary(data, fallback) {
  const parts = EDIT_LOG_FIELDS
    .map(([key, label]) => {
      const formatted = fmtEditVal(key, data[key]);
      return formatted === '—' ? null : `${label}: ${formatted}`;
    })
    .filter(Boolean);
  return parts.length ? parts.join('; ') : fallback;
}

function buildEditSummary(before, after) {
  const changes = [];

  EDIT_LOG_FIELDS.forEach(([key, label]) => {
    const a = before[key];
    const b = after[key];
    const changed = EDIT_LOG_DATE_FIELDS.has(key)
      ? new Date(a || 0).getTime() !== new Date(b || 0).getTime()
      : JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
    if (changed) changes.push(`${label}: ${fmtEditVal(key, a)} → ${fmtEditVal(key, b)}`);
  });

  EDIT_LOG_REF_FIELDS.forEach(([key, label]) => {
    if (String(before[key] || '') !== String(after[key] || '')) changes.push(`${label} changed`);
  });

  EDIT_LOG_ARRAY_FIELDS.forEach(([key, label]) => {
    if (JSON.stringify(before[key] || []) !== JSON.stringify(after[key] || [])) changes.push(`${label} updated`);
  });

  const roomChanged = String(before.room || '') !== String(after.room || '') ||
    JSON.stringify((before.linkedRooms || []).map(String)) !== JSON.stringify((after.linkedRooms || []).map(String));
  if (roomChanged) changes.push('Room assignment changed');

  return changes.length ? changes.join('; ') : 'Booking details edited (no field changes detected)';
}

// Internal booking number (2026-07-15, Booking Register "Order No.") — same atomic-counter
// mechanism and FY-scoped format as getNextHotelBillNo (hotelBillingController.js), just its own
// counter document (`bkg_<fy>` vs `htl_<fy>`) so booking numbers and bill numbers never share a
// sequence. findOneAndUpdate with $inc is atomic — safe under concurrent booking creation.
// Prefix is per-tenant (numberingConfig.bookingPrefix, brain.md §28) — defaults to "BK", the
// hardcoded value every tenant had before this was configurable.
async function nextBookingNo(tenant) {
  const now     = new Date();
  const month   = now.getMonth() + 1;
  const year    = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  // fyFormat (brain.md §28.6) — "full" ("26-27"), "short" ("26") or "none" (no year segment).
  const fyFormat = tenant?.numberingConfig?.fyFormat;
  const fyLabel = buildFyLabel(fyStart, fyFormat);
  const docId   = fyCounterId("bkg", fyStart, fyFormat);
  const prefix  = String(tenant?.numberingConfig?.bookingPrefix || "").trim() || "BK";

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return joinDocNo(prefix, fyLabel, String(doc.seq).padStart(3, "0"));
}

// ─── FLOORS ──────────────────────────────────────────────────────────────────

exports.getFloors = catchAsync(async (req, res) => {
  const floors = await HotelFloor.find({ active: true }).sort({ floorNo: 1 });
  ok(res, { floors });
});

exports.createFloor = catchAsync(async (req, res) => {
  const { floorNo, floorName, description } = req.body;
  if (!floorNo || !floorName)
    throw new ErrorHandler("Floor number and name are required", 400);
  const floor = await HotelFloor.create({ floorNo, floorName, description });
  ok(res, { floor }, 201);
});

exports.updateFloor = catchAsync(async (req, res) => {
  const { floorNo, floorName, description } = req.body;
  const floor = await HotelFloor.findByIdAndUpdate(
    req.params.id,
    { floorNo, floorName, description },
    { new: true, runValidators: true }
  );
  if (!floor) throw new ErrorHandler("Floor not found", 404);
  ok(res, { floor });
});

exports.deleteFloor = catchAsync(async (req, res) => {
  const floor = await HotelFloor.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!floor) throw new ErrorHandler("Floor not found", 404);
  ok(res, { message: "Floor deleted" });
});

// ─── ROOM CATEGORIES ─────────────────────────────────────────────────────────

exports.getRoomCategories = catchAsync(async (req, res) => {
  const roomCategories = await HotelRoomCategory.find({ active: true }).sort({ name: 1 });
  ok(res, { roomCategories });
});

exports.createRoomCategory = catchAsync(async (req, res) => {
  const { name, description, baseRate, maxOccupancy } = req.body;
  if (!name) throw new ErrorHandler("Category name is required", 400);
  const roomCategory = await HotelRoomCategory.create({ name, description, baseRate, maxOccupancy });
  ok(res, { roomCategory }, 201);
});

exports.updateRoomCategory = catchAsync(async (req, res) => {
  const { name, description, baseRate, maxOccupancy } = req.body;
  const roomCategory = await HotelRoomCategory.findByIdAndUpdate(
    req.params.id,
    { name, description, baseRate, maxOccupancy },
    { new: true, runValidators: true }
  );
  if (!roomCategory) throw new ErrorHandler("Room category not found", 404);
  ok(res, { roomCategory });
});

exports.deleteRoomCategory = catchAsync(async (req, res) => {
  const roomCategory = await HotelRoomCategory.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!roomCategory) throw new ErrorHandler("Room category not found", 404);
  ok(res, { message: "Room category deleted" });
});

// ─── BED TYPES ───────────────────────────────────────────────────────────────

exports.getBedTypes = catchAsync(async (req, res) => {
  const bedTypes = await HotelBedType.find({ active: true }).sort({ name: 1 });
  ok(res, { bedTypes });
});

exports.createBedType = catchAsync(async (req, res) => {
  const { name, description } = req.body;
  if (!name) throw new ErrorHandler("Bed type name is required", 400);
  const bedType = await HotelBedType.create({ name, description });
  ok(res, { bedType }, 201);
});

exports.updateBedType = catchAsync(async (req, res) => {
  const { name, description } = req.body;
  const bedType = await HotelBedType.findByIdAndUpdate(
    req.params.id,
    { name, description },
    { new: true, runValidators: true }
  );
  if (!bedType) throw new ErrorHandler("Bed type not found", 404);
  ok(res, { bedType });
});

exports.deleteBedType = catchAsync(async (req, res) => {
  const bedType = await HotelBedType.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!bedType) throw new ErrorHandler("Bed type not found", 404);
  ok(res, { message: "Bed type deleted" });
});

// ─── BOOKING TYPES ───────────────────────────────────────────────────────────

exports.getBookingTypes = catchAsync(async (req, res) => {
  const bookingTypes = await HotelBookingType.find({ active: true })
    .populate("defaultBillingInstruction", "name _id")
    .sort({ name: 1 });
  ok(res, { bookingTypes });
});

exports.createBookingType = catchAsync(async (req, res) => {
  const { name, description, defaultBillingInstruction } = req.body;
  if (!name) throw new ErrorHandler("Name is required", 400);
  const bookingType = await HotelBookingType.create({
    name,
    description,
    defaultBillingInstruction: defaultBillingInstruction || null,
  });
  ok(res, { bookingType }, 201);
});

exports.updateBookingType = catchAsync(async (req, res) => {
  const { name, description, defaultBillingInstruction } = req.body;
  const bookingType = await HotelBookingType.findByIdAndUpdate(
    req.params.id,
    { name, description, defaultBillingInstruction: defaultBillingInstruction || null },
    { new: true, runValidators: true }
  ).populate("defaultBillingInstruction", "name _id");
  if (!bookingType) throw new ErrorHandler("Booking type not found", 404);
  ok(res, { bookingType });
});

exports.deleteBookingType = catchAsync(async (req, res) => {
  const bookingType = await HotelBookingType.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!bookingType) throw new ErrorHandler("Booking type not found", 404);
  ok(res, { message: "Booking type deleted" });
});

// ─── FOOD PLANS ──────────────────────────────────────────────────────────────

exports.getFoodPlans = catchAsync(async (req, res) => {
  const foodPlans = await HotelFoodPlan.find({ active: true }).sort({ code: 1 });
  ok(res, { foodPlans });
});

exports.createFoodPlan = catchAsync(async (req, res) => {
  const { code, name, description, breakfast, lunch, dinner, extraCharge } = req.body;
  if (!code || !name) throw new ErrorHandler("Code and name are required", 400);
  const foodPlan = await HotelFoodPlan.create({ code, name, description, breakfast, lunch, dinner, extraCharge });
  ok(res, { foodPlan }, 201);
});

exports.updateFoodPlan = catchAsync(async (req, res) => {
  const { code, name, description, breakfast, lunch, dinner, extraCharge } = req.body;
  const foodPlan = await HotelFoodPlan.findByIdAndUpdate(
    req.params.id,
    { code, name, description, breakfast, lunch, dinner, extraCharge },
    { new: true, runValidators: true }
  );
  if (!foodPlan) throw new ErrorHandler("Food plan not found", 404);
  ok(res, { foodPlan });
});

exports.deleteFoodPlan = catchAsync(async (req, res) => {
  const foodPlan = await HotelFoodPlan.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!foodPlan) throw new ErrorHandler("Food plan not found", 404);
  ok(res, { message: "Food plan deleted" });
});

// ─── SERVICE TYPES ────────────────────────────────────────────────────────────

exports.getServiceTypes = catchAsync(async (req, res) => {
  const serviceTypes = await HotelServiceType.find({ active: true }).sort({ name: 1 });
  ok(res, { serviceTypes });
});

exports.createServiceType = catchAsync(async (req, res) => {
  const { name, gstRate, sacCode } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Name is required", 400);
  if (!sacCode?.trim()) throw new ErrorHandler("SAC/HSN Code is required", 400);
  const serviceType = await HotelServiceType.create({
    name: name.trim(),
    gstRate: [0, 5, 18].includes(Number(gstRate)) ? Number(gstRate) : 18,
    sacCode: sacCode.trim(),
  });
  ok(res, { serviceType }, 201);
});

exports.updateServiceType = catchAsync(async (req, res) => {
  const { name, gstRate, sacCode } = req.body;
  if (!sacCode?.trim()) throw new ErrorHandler("SAC/HSN Code is required", 400);
  const update = { name: name?.trim(), sacCode: sacCode.trim() };
  if ([0, 5, 18].includes(Number(gstRate))) update.gstRate = Number(gstRate);
  const serviceType = await HotelServiceType.findByIdAndUpdate(
    req.params.id,
    update,
    { new: true, runValidators: true }
  );
  if (!serviceType) throw new ErrorHandler("Service type not found", 404);
  ok(res, { serviceType });
});

exports.deleteServiceType = catchAsync(async (req, res) => {
  const serviceType = await HotelServiceType.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!serviceType) throw new ErrorHandler("Service type not found", 404);
  ok(res, { message: "Service type deleted" });
});

// ─── BILLING INSTRUCTIONS ────────────────────────────────────────────────────

exports.getBillingInstructions = catchAsync(async (req, res) => {
  const billingInstructions = await HotelBillingInstruction.find({ active: true }).sort({ name: 1 });
  ok(res, { billingInstructions });
});

exports.createBillingInstruction = catchAsync(async (req, res) => {
  const { code, name, description } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Billing instruction name is required", 400);
  const billingInstruction = await HotelBillingInstruction.create({
    code: code?.trim().toUpperCase() || "",
    name: name.trim(),
    description,
  });
  ok(res, { billingInstruction }, 201);
});

exports.updateBillingInstruction = catchAsync(async (req, res) => {
  const { code, name, description } = req.body;
  const billingInstruction = await HotelBillingInstruction.findByIdAndUpdate(
    req.params.id,
    { code: code?.trim().toUpperCase() || "", name, description },
    { new: true, runValidators: true }
  );
  if (!billingInstruction) throw new ErrorHandler("Billing instruction not found", 404);
  ok(res, { billingInstruction });
});

exports.deleteBillingInstruction = catchAsync(async (req, res) => {
  const billingInstruction = await HotelBillingInstruction.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!billingInstruction) throw new ErrorHandler("Billing instruction not found", 404);
  ok(res, { message: "Billing instruction deleted" });
});

// ─── INVENTORY CATEGORIES ─────────────────────────────────────────────────────

exports.getInventoryCategories = catchAsync(async (req, res) => {
  const inventoryCategories = await HotelInventoryCategory.find({ active: true }).sort({ name: 1 });
  ok(res, { inventoryCategories });
});

exports.createInventoryCategory = catchAsync(async (req, res) => {
  const { code, name, description } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Category name is required", 400);
  const inventoryCategory = await HotelInventoryCategory.create({
    code: code?.trim().toUpperCase() || "",
    name: name.trim(),
    description,
  });
  ok(res, { inventoryCategory }, 201);
});

exports.updateInventoryCategory = catchAsync(async (req, res) => {
  const { code, name, description } = req.body;
  const inventoryCategory = await HotelInventoryCategory.findByIdAndUpdate(
    req.params.id,
    { code: code?.trim().toUpperCase() || "", name, description },
    { new: true, runValidators: true }
  );
  if (!inventoryCategory) throw new ErrorHandler("Inventory category not found", 404);
  ok(res, { inventoryCategory });
});

exports.deleteInventoryCategory = catchAsync(async (req, res) => {
  const inventoryCategory = await HotelInventoryCategory.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!inventoryCategory) throw new ErrorHandler("Inventory category not found", 404);
  ok(res, { message: "Inventory category deleted" });
});

// ─── BOOKED VIA (THIRD PARTY) ─────────────────────────────────────────────────

exports.getBookedVias = catchAsync(async (req, res) => {
  const bookedVias = await HotelBookedVia.find({ active: true }).sort({ name: 1 });
  ok(res, { bookedVias });
});

exports.createBookedVia = catchAsync(async (req, res) => {
  const { code, name, description, defaultCharge, gstin, isOta } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Booked via name is required", 400);
  const bookedVia = await HotelBookedVia.create({
    code: code?.trim().toUpperCase() || "",
    name: name.trim(),
    description,
    defaultCharge: Math.max(0, Number(defaultCharge) || 0),
    gstin: gstin?.trim().toUpperCase() || "",
    isOta: isOta === true,
  });
  ok(res, { bookedVia }, 201);
});

exports.updateBookedVia = catchAsync(async (req, res) => {
  const { code, name, description, defaultCharge, gstin, isOta } = req.body;
  const bookedVia = await HotelBookedVia.findByIdAndUpdate(
    req.params.id,
    { code: code?.trim().toUpperCase() || "", name, description, defaultCharge: Math.max(0, Number(defaultCharge) || 0), gstin: gstin?.trim().toUpperCase() || "", isOta: isOta === true },
    { new: true, runValidators: true }
  );
  if (!bookedVia) throw new ErrorHandler("Booked via not found", 404);
  ok(res, { bookedVia });
});

// Resolves the Is OTA flag for a given Booked Via name at the moment a booking is created/edited
// (HotelBooking.isOta is a snapshot, not a live lookup — see model comment). Case-insensitive
// since the Booked Via name is free text wherever it's picked from. Returns false when blank or
// not found in the master, never throws — a missing/renamed master entry must not block a booking.
async function resolveIsOta(bookedViaName) {
  const name = String(bookedViaName || "").trim();
  if (!name) return false;
  const match = await HotelBookedVia.findOne({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }).select("isOta").lean();
  return !!match?.isOta;
}

exports.deleteBookedVia = catchAsync(async (req, res) => {
  const bookedVia = await HotelBookedVia.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!bookedVia) throw new ErrorHandler("Booked via not found", 404);
  ok(res, { message: "Booked via deleted" });
});

// ─── COMPANY MASTER ────────────────────────────────────────────────────────────
// (2026-08-15, agent.md) — reusable corporate/company client directory. Field names deliberately
// match HotelBooking's own companyName/gstin/companyAddress/companyState/companyStateCode/
// companyPincode so a selected company's fields can be spread directly into a booking form.

exports.getCompanies = catchAsync(async (req, res) => {
  const companies = await HotelCompany.find({ active: true }).sort({ name: 1 });
  ok(res, { companies });
});

exports.createCompany = catchAsync(async (req, res) => {
  const { name, gstin, address, state, stateCode, pincode, contactPerson, phone, email } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Company name is required", 400);
  const company = await HotelCompany.create({
    name: name.trim(),
    gstin: gstin?.trim().toUpperCase() || "",
    address: address?.trim() || "",
    state: state?.trim() || "",
    stateCode: stateCode?.trim() || "",
    pincode: pincode?.trim() || "",
    contactPerson: contactPerson?.trim() || "",
    phone: phone?.trim() || "",
    email: email?.trim() || "",
  });
  ok(res, { company }, 201);
});

exports.updateCompany = catchAsync(async (req, res) => {
  const { name, gstin, address, state, stateCode, pincode, contactPerson, phone, email } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Company name is required", 400);
  const company = await HotelCompany.findByIdAndUpdate(
    req.params.id,
    {
      name: name.trim(),
      gstin: gstin?.trim().toUpperCase() || "",
      address: address?.trim() || "",
      state: state?.trim() || "",
      stateCode: stateCode?.trim() || "",
      pincode: pincode?.trim() || "",
      contactPerson: contactPerson?.trim() || "",
      phone: phone?.trim() || "",
      email: email?.trim() || "",
    },
    { new: true, runValidators: true }
  );
  if (!company) throw new ErrorHandler("Company not found", 404);
  ok(res, { company });
});

exports.deleteCompany = catchAsync(async (req, res) => {
  const company = await HotelCompany.findByIdAndUpdate(
    req.params.id,
    { active: false, deletedAt: new Date() },
    { new: true }
  );
  if (!company) throw new ErrorHandler("Company not found", 404);
  ok(res, { message: "Company deleted" });
});

// ─── INVENTORY ITEMS ─────────────────────────────────────────────────────────

exports.getInventoryItems = catchAsync(async (req, res) => {
  const inventoryItems = await HotelInventoryItem.find({ active: true }).sort({ category: 1, name: 1 });
  ok(res, { inventoryItems });
});

exports.createInventoryItem = catchAsync(async (req, res) => {
  const { name, category, unit, defaultQtyPerRoom, price, gstRate, description } = req.body;
  if (!name?.trim()) throw new ErrorHandler("Item name is required", 400);
  if (!unit?.trim()) throw new ErrorHandler("Unit is required", 400);
  const inventoryItem = await HotelInventoryItem.create({
    name: name.trim(), category, unit: unit.trim(), defaultQtyPerRoom,
    price: Number(price) || 0, gstRate: Number(gstRate) || 18, description,
  });
  ok(res, { inventoryItem }, 201);
});

exports.updateInventoryItem = catchAsync(async (req, res) => {
  const { name, category, unit, defaultQtyPerRoom, price, gstRate, description } = req.body;
  const inventoryItem = await HotelInventoryItem.findByIdAndUpdate(
    req.params.id,
    { name: name?.trim(), category, unit: unit?.trim(), defaultQtyPerRoom, price: Number(price) || 0, gstRate: Number(gstRate) || 18, description },
    { new: true, runValidators: true }
  );
  if (!inventoryItem) throw new ErrorHandler("Inventory item not found", 404);
  ok(res, { inventoryItem });
});

exports.deleteInventoryItem = catchAsync(async (req, res) => {
  const inventoryItem = await HotelInventoryItem.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!inventoryItem) throw new ErrorHandler("Inventory item not found", 404);
  ok(res, { message: "Inventory item deleted" });
});

// ─── ROOMS ───────────────────────────────────────────────────────────────────

// Lazy expiry (2026-07-09) — this app has no background job scheduler, so there's no cron
// ticking down maintenance windows in the background. Instead, every time rooms are listed
// (Room Dashboard load, booking room-pickers, etc. — getRooms is the single high-traffic read
// path for room data), any room whose maintenanceEndDate has passed is flipped to "dirty" first
// (not "vacant" — 2026-08-15, agent.md: an unblocked room needs a housekeeping inspection before
// it's marketed as clean/bookable again, same as the manual "Unblock Room" action in
// HotelDashboard.jsx now does; it becomes vacant through the normal dirty-room inspection flow).
// Self-healing: the moment anyone next loads the room list after the end date, the room already
// shows correctly — no missed/late cron run possible, at the cost of a small write on read.
// Rooms with no maintenanceEndDate (open-ended maintenance) are never touched here — only manual
// "Unblock Room" ends those, unchanged from before this feature existed.
async function autoRevertExpiredMaintenance() {
  await HotelRoom.updateMany(
    { status: "maintenance", maintenanceEndDate: { $ne: null, $lte: new Date() } },
    { $set: {
        status: "dirty",
        maintenanceRemark: "",
        maintenanceCategory: "Maintenance",
        maintenanceAt: null,
        maintenanceBy: "",
        maintenanceStartDate: null,
        maintenanceEndDate: null,
      } }
  );
}

exports.getRooms = catchAsync(async (req, res) => {
  await autoRevertExpiredMaintenance();
  const filter = { active: true };
  if (req.query.status) filter.status = req.query.status;
  const rooms = await HotelRoom.find(filter)
    .populate("floor", "floorNo floorName")
    .populate("roomCategory", "name baseRate")
    .populate("bedType", "name")
    .sort({ roomNumber: 1 });
  ok(res, { rooms });
});

exports.createRoom = catchAsync(async (req, res) => {
  const { roomNumber, roomName, floor, roomCategory, bedType, capacity, rate, description } = req.body;
  if (!roomNumber || !floor || !roomCategory || !bedType)
    throw new ErrorHandler("Room number, floor, category, and bed type are required", 400);
  const duplicate = await HotelRoom.findOne({ roomNumber: String(roomNumber).trim(), active: true });
  if (duplicate) throw new ErrorHandler(`Room ${roomNumber} already exists`, 409);
  const room = await HotelRoom.create({ roomNumber, roomName, floor, roomCategory, bedType, capacity, rate, description });
  const populated = await room.populate([
    { path: "floor", select: "floorNo floorName" },
    { path: "roomCategory", select: "name baseRate" },
    { path: "bedType", select: "name" },
  ]);
  ok(res, { room: populated }, 201);
});

exports.updateRoom = catchAsync(async (req, res) => {
  const { roomNumber, roomName, floor, roomCategory, bedType, capacity, rate, description } = req.body;
  if (roomNumber) {
    const duplicate = await HotelRoom.findOne({ roomNumber: String(roomNumber).trim(), active: true, _id: { $ne: req.params.id } });
    if (duplicate) throw new ErrorHandler(`Room ${roomNumber} already exists`, 409);
  }
  const room = await HotelRoom.findByIdAndUpdate(
    req.params.id,
    { roomNumber, roomName, floor, roomCategory, bedType, capacity, rate, description },
    { new: true, runValidators: true }
  )
    .populate("floor", "floorNo floorName")
    .populate("roomCategory", "name baseRate")
    .populate("bedType", "name");
  if (!room) throw new ErrorHandler("Room not found", 404);
  ok(res, { room });
});

exports.deleteRoom = catchAsync(async (req, res) => {
  const room = await HotelRoom.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true }
  );
  if (!room) throw new ErrorHandler("Room not found", 404);
  ok(res, { message: "Room deleted" });
});

const MAINTENANCE_CATEGORIES = ["Maintenance", "Renovation", "VIP Hold", "Inspection", "Security", "Other"];

exports.updateRoomStatus = catchAsync(async (req, res) => {
  const VALID = ["vacant", "occupied", "reserved", "dirty", "checkout", "maintenance"];
  const { status } = req.body;
  if (!status || !VALID.includes(status))
    throw new ErrorHandler("Invalid status value", 400);

  // Guard (2026-09-15, real incident — Sinclairs Room 313 set to "vacant" via this endpoint
  // while booking FBSLG/26/1786 was still `checkedIn` on it) — this endpoint used to accept ANY
  // status from ANY current state with no check against the room's actual booking, so a manual
  // status change (Block Room / housekeeping "Mark Vacant") could silently vacate a guest's room.
  // Neither legitimate caller needs this to succeed on an occupied room: Block Room can only be
  // toggled ON from a room with no guest (HotelDashboard.jsx's own comment, line ~168), and Mark
  // Vacant only ever runs on a room already "dirty" (line ~1599) — so blocking here whenever an
  // active checked-in booking still holds the room cannot break either flow, only a mistaken one.
  if (status !== "occupied") {
    const activeBooking = await HotelBooking.findOne({
      status: "checkedIn",
      $or: [{ room: req.params.id }, { linkedRooms: req.params.id }],
    }).select("_id bookingNo guestName").lean();
    if (activeBooking) {
      throw new ErrorHandler(
        `Room cannot be changed — guest "${activeBooking.guestName}" (booking ${activeBooking.bookingNo || activeBooking._id}) is still checked in. Check out the booking first.`,
        400
      );
    }
  }

  // Manual override — an out-of-band status change shouldn't carry forward a stale
  // "bill printed, awaiting payment" flag from whatever the room was doing before.
  const updates = { status, billPrinted: false };
  if (status === "maintenance") {
    const remark = String(req.body.remark || "").trim();
    if (!remark) throw new ErrorHandler("A reason is required to block a room", 400);
    // Block Room reason category (2026-07-09) — "maintenance" the DB status covers ANY block
    // reason now, not just literal maintenance; this is what actually distinguishes why.
    const category = MAINTENANCE_CATEGORIES.includes(req.body.category) ? req.body.category : "Maintenance";
    updates.maintenanceRemark = remark;
    updates.maintenanceCategory = category;
    updates.maintenanceAt = new Date();
    updates.maintenanceBy = req.user?.name || "";
    // Start/End date are both optional (2026-07-09) — leaving End Date blank means an open-ended
    // block that only ever ends when staff manually unblocks it. Start defaults to now (the
    // moment it's actually being marked) when omitted.
    const startDate = req.body.startDate ? new Date(req.body.startDate) : new Date();
    const endDate = req.body.endDate ? new Date(req.body.endDate) : null;
    if (endDate && endDate < startDate)
      throw new ErrorHandler("End Date cannot be before the Start Date", 400);
    updates.maintenanceStartDate = startDate;
    updates.maintenanceEndDate = endDate;
  } else {
    // Leaving a block (for any other status) clears the on-file reason, category, and window.
    updates.maintenanceRemark = "";
    updates.maintenanceCategory = "Maintenance";
    updates.maintenanceAt = null;
    updates.maintenanceBy = "";
    updates.maintenanceStartDate = null;
    updates.maintenanceEndDate = null;
  }

  const room = await HotelRoom.findByIdAndUpdate(
    req.params.id,
    updates,
    { new: true, runValidators: true }
  )
    .populate("floor", "floorNo floorName")
    .populate("roomCategory", "name baseRate")
    .populate("bedType", "name");
  if (!room) throw new ErrorHandler("Room not found", 404);
  ok(res, { room });
});

// ─── BOOKINGS ─────────────────────────────────────────────────────────────────

exports.getGuestProfile = catchAsync(async (req, res) => {
  const { phone } = req.query;
  if (!phone) return ok(res, { found: false });

  const booking = await HotelBooking.findOne({ phone: String(phone).trim(), active: true })
    .sort({ bookingDate: -1 })
    .select("guestName phone email country address idType idNumber gender dob isForeigner arrivedFrom nationality passportNo passportIssueDate passportIssuedAt visaNo visaIssueDate visaIssuedAt visaExpiry stayDuration indiaArrivalDate documents");

  if (!booking) return ok(res, { found: false });

  ok(res, {
    found:              true,
    guestName:          booking.guestName,
    email:              booking.email,
    country:            booking.country,
    address:            booking.address,
    idType:             booking.idType,
    idNumber:           booking.idNumber,
    gender:             booking.gender,
    dob:                booking.dob,
    isForeigner:        booking.isForeigner,
    arrivedFrom:        booking.arrivedFrom,
    nationality:        booking.nationality,
    passportNo:         booking.passportNo,
    passportIssueDate:  booking.passportIssueDate,
    passportIssuedAt:   booking.passportIssuedAt,
    visaNo:             booking.visaNo,
    visaIssueDate:      booking.visaIssueDate,
    visaIssuedAt:       booking.visaIssuedAt,
    visaExpiry:         booking.visaExpiry,
    stayDuration:       booking.stayDuration,
    indiaArrivalDate:   booking.indiaArrivalDate,
    documents:          booking.documents || [],
  });
});

exports.getBookings = catchAsync(async (req, res) => {
  const filter = { active: true };
  // id (2026-08-23, agent.md) — reprint needs the ORIGINAL booking's linkedRooms/ratePeriods to
  // rebuild a per-room bill breakdown, even long after checkout. getBookingByRoom below can't be
  // reused for this — it deliberately filters to CURRENT bookings only (reservation/checkedIn),
  // so a checked-out booking (still active:true, just status:"checkedOut") returns null there.
  if (req.query.id) filter._id = req.query.id;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.earlyCheckout) filter.earlyCheckoutAt = { $ne: null };
  if (req.query.anyRoom) {
    filter.$or = [{ room: req.query.anyRoom }, { linkedRooms: req.query.anyRoom }];
  } else if (req.query.room) {
    filter.room = req.query.room;
  }
  const bookings = await HotelBooking.find(filter)
    .populate({
      path: "room",
      select: "roomNumber floor roomCategory bedType rate status",
      populate: [
        { path: "floor",        select: "floorNo floorName" },
        { path: "roomCategory", select: "name" },
        { path: "bedType",      select: "name" },
      ],
    })
    .populate({
      path: "linkedRooms",
      select: "roomNumber floor roomCategory status rate",
      populate: [
        { path: "floor",        select: "floorName" },
        { path: "roomCategory", select: "name" },
      ],
    })
    .populate("roomCategory", "name")
    .populate("bedType",     "name")
    .populate("foodPlan",    "code name extraCharge")
    .populate({ path: "linkedRoomFoodPlans.foodPlan", select: "code name extraCharge" })
    .populate({ path: "ratePeriods.foodPlan",         select: "code name extraCharge" })
    .populate({ path: "ratePeriods.room",             select: "roomNumber" })
    .populate("bookingType", "code name")
    .populate({ path: "categorySelections.roomCategory", select: "name" })
    .sort({ bookingDate: -1 })
    // Performance (2026-09-28, agent.md — softynex demo tenant, 1000+ bookings, slow dashboard
    // load) — this is a pure read (the whole function ends at `ok(res, { bookings })`, nothing
    // downstream mutates/saves these docs), so skipping Mongoose document hydration (change
    // tracking, virtuals, getters) for every one of 8+ populated sub-objects on every returned
    // booking is a safe, zero-behavior-change win. Same convention getBillingRegister already
    // uses (reportController.js).
    .lean();
  ok(res, { bookings });
});

exports.getBookingByRoom = catchAsync(async (req, res) => {
  const { roomId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(roomId)) return ok(res, { booking: null });

  const id = new mongoose.Types.ObjectId(roomId);

  const POPULATE = [
    {
      path: "room",
      select: "roomNumber floor roomCategory bedType rate status",
      populate: [
        { path: "floor",        select: "floorNo floorName" },
        { path: "roomCategory", select: "name" },
        { path: "bedType",      select: "name" },
      ],
    },
    {
      path: "linkedRooms",
      select: "roomNumber floor roomCategory status rate",
      populate: [
        { path: "floor",        select: "floorName" },
        { path: "roomCategory", select: "name" },
      ],
    },
  ];

  const TRANSFER_POPULATE = [
    { path: "roomTransferHistory.fromRoom", select: "roomNumber rate" },
    { path: "roomTransferHistory.toRoom",   select: "roomNumber rate" },
  ];

  // Only match CURRENT bookings — checkedOut bookings stay active:true in the DB
  // but their rooms are no longer occupied, so we must exclude them here.
  const CURRENT = { active: true, status: { $in: ["reservation", "checkedIn"] } };

  // Step 1: room is the PRIMARY room for this booking
  let booking = await HotelBooking.findOne({ room: id, ...CURRENT })
    .populate(POPULATE[0]).populate(POPULATE[1])
    .populate("bedType",  "name")
    .populate("foodPlan", "code name extraCharge")
    .populate({ path: "linkedRoomFoodPlans.foodPlan", select: "code name extraCharge" })
    .populate({ path: "ratePeriods.foodPlan",         select: "code name extraCharge" })
    .populate({ path: "ratePeriods.room",             select: "roomNumber" })
    .populate("bookingType", "code name")
    .populate(TRANSFER_POPULATE[0]).populate(TRANSFER_POPULATE[1]);

  // Step 2: room is a LINKED room on another booking
  if (!booking) {
    booking = await HotelBooking.findOne({ linkedRooms: id, ...CURRENT })
      .populate(POPULATE[0]).populate(POPULATE[1])
      .populate("bedType",  "name")
      .populate("foodPlan", "code name extraCharge")
      .populate({ path: "linkedRoomFoodPlans.foodPlan", select: "code name extraCharge" })
      .populate({ path: "ratePeriods.foodPlan",         select: "code name extraCharge" })
      .populate({ path: "ratePeriods.room",             select: "roomNumber" })
      .populate("bookingType", "code name")
      .populate(TRANSFER_POPULATE[0]).populate(TRANSFER_POPULATE[1]);
  }

  ok(res, { booking: booking || null });
});

// ─── TRANSFER ROOM ────────────────────────────────────────────────────────────

exports.transferRoom = catchAsync(async (req, res) => {
  const { id } = req.params;
  const { newRoomId, fromRoomId, type, remark, shiftDate, shiftDepartureDate } = req.body;

  if (!newRoomId) throw new ErrorHandler("newRoomId is required", 400);

  const booking = await HotelBooking.findById(id);
  if (!booking || !booking.active) throw new ErrorHandler("Booking not found", 404);
  await assertRoomOpsAllowed(booking, req, "transfer this room");

  const newRoom = await HotelRoom.findById(new mongoose.Types.ObjectId(newRoomId));
  if (!newRoom) throw new ErrorHandler("Room not found", 404);
  if (newRoom.status !== "vacant") throw new ErrorHandler("Selected room is not vacant", 400);

  // Determine if this is a linked-room transfer or primary-room transfer
  const isLinkedRoomTransfer =
    fromRoomId && String(fromRoomId) !== String(booking.room) &&
    booking.linkedRooms.some((lr) => String(lr) === String(fromRoomId));

  const effectiveOldRoomId = isLinkedRoomTransfer
    ? fromRoomId
    : booking.room;

  const oldRoom = await HotelRoom.findById(effectiveOldRoomId);

  const isShift = type === "shift";
  const historyEntry = {
    fromRoom:     effectiveOldRoomId,
    toRoom:       new mongoose.Types.ObjectId(newRoomId),
    type:         isShift ? "shift" : "transfer",
    remark:       remark || "",
    date:         shiftDate ? new Date(shiftDate) : new Date(),
    prevRoomRate: Number(oldRoom?.rate) || 0,
  };
  if (isShift && shiftDepartureDate) {
    historyEntry.shiftDepartureDate = new Date(shiftDepartureDate);
  }

  booking.roomTransferHistory = booking.roomTransferHistory || [];
  booking.roomTransferHistory.push(historyEntry);

  if (isLinkedRoomTransfer) {
    // Swap the linked room: remove old, add new
    booking.linkedRooms = booking.linkedRooms.filter(
      (lr) => String(lr) !== String(fromRoomId)
    );
    booking.linkedRooms.push(new mongoose.Types.ObjectId(newRoomId));
  } else {
    // Primary room transfer
    booking.room = new mongoose.Types.ObjectId(newRoomId);
    if (isShift && shiftDepartureDate) {
      booking.departureDate = new Date(shiftDepartureDate);
      const arrMs = new Date(booking.arrivalDate).getTime();
      const depMs = new Date(shiftDepartureDate).getTime();
      booking.nights = Math.max(1, Math.round((depMs - arrMs) / 86400000));
    }
  }

  pushEditLog(booking, req, "system",
    `${isShift ? "Room shifted" : "Room transferred"}: ${oldRoom?.roomNumber || "?"} → ${newRoom.roomNumber}`);

  // Old room → dirty, new room → occupied. billPrinted reset on both — a bill printed before a
  // mid-stay room transfer doesn't carry over; staff reprints on the new room if still needed.
  // Same write, same transaction as the booking save (agent.md §12, withTenantTransaction) — a
  // transfer/shift that updates the booking but not both rooms would leave the OLD room stuck
  // "occupied" (blocking it from ever being cleaned/re-let) while the NEW room stays "vacant"
  // (bookable by someone else while this booking's records claim it), the same class of desync
  // confirmed for Check-In.
  await withTenantTransaction(req, async (session) => {
    await booking.save({ session });
    await HotelRoom.findByIdAndUpdate(effectiveOldRoomId, { status: "dirty", billPrinted: false }, { session });
    await HotelRoom.findByIdAndUpdate(new mongoose.Types.ObjectId(newRoomId), { status: "occupied", billPrinted: false }, { session });
  });

  ok(res, { message: "Room transferred successfully" });
});

// Shared by createBooking (single) and bulkCreateBookings — builds and saves one booking from
// a plain data object (req.body for the single endpoint, one array element for bulk).
// Auto-create Company Master entry from a GST-verified booking (2026-10-22, agent.md) — when a
// GSTIN lookup auto-fills Company Name/Address/State/etc. (GstinField's onAutoFill, every booking
// dialog), that data bypasses CompanyAutocompleteField's restrictToMaster gate entirely (it's a
// direct setForm call, not a dropdown pick — see brain.md §183's identical caveat for Restaurant).
// So with Enforce Company Master ON, a GST-fetched company could be booked successfully yet never
// actually land in the master, leaving staff unable to find it next time without looking the GSTIN
// up again, and no guarantee the next person types the same spelling. This closes that gap: any
// time a booking is saved with BOTH a company name and a GSTIN, and no existing Company Master
// record matches either (by GSTIN or by case-insensitive name), a new one is created automatically.
// Deliberately gated on gstin being present (not every free-typed companyName) — a plain typed name
// with no GSTIN is exactly the case Enforce Company Master exists to stop becoming a permanent
// fixture; a GST-backed name is already verified against government records, safe to persist as a
// real master entry. Best-effort: a failure here must never block the booking itself.
async function ensureCompanyMasterEntry({ companyName, gstin, companyAddress, companyState, companyStateCode, companyPincode }) {
  const name = String(companyName || "").trim();
  const gst  = String(gstin || "").trim().toUpperCase();
  if (!name || !gst) return;
  try {
    const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existing = await HotelCompany.findOne({
      $or: [{ gstin: gst }, { name: new RegExp(`^${escapedName}$`, "i") }],
    }).select("_id").lean();
    if (existing) return;
    await HotelCompany.create({
      name, gstin: gst,
      address: String(companyAddress || "").trim(),
      state: String(companyState || "").trim(),
      stateCode: String(companyStateCode || "").trim(),
      pincode: String(companyPincode || "").trim(),
    });
  } catch (err) {
    console.error("ensureCompanyMasterEntry failed:", err.message);
  }
}

async function createBookingRecord(data, tenant, createdByName = "", collectedByUserId = null) {
  const {
    room: roomId, roomCategory: roomCategoryId, linkedRoomIds,
    categorySelections: rawCategorySelections,
    mode, guestName, phone,
    arrivalDate, departureDate, nights, arrivalTime, departureTime, pax, roomCount,
    bedType, foodPlan, bookingType,
    companyName, gstin, companyAddress, companyState, companyStateCode, companyPincode, companyBookingId, billingInstructions, advanceAmount, mktSegment, bookedVia,
    advancePaymentMethod, advanceBankTransferDetails, advanceUpiDetails, advanceCardDetails,
    specialInstructions, specialRequests, additionalGuests, ratePeriods, categoryRateQuote,
    dob, gender, email, country, isForeigner, arrivedFrom, purposeOfVisit, address, idType, idNumber,
    indiaArrivalDate, stayDuration, nationality,
    passportNo, passportIssueDate, passportIssuedAt,
    visaNo, visaIssueDate, visaIssuedAt, visaExpiry,
    resId, isComplimentary, complimentaryRemark,
  } = data;

  if (!mode || !guestName || !phone || !arrivalDate || !departureDate)
    throw new ErrorHandler("Mode, guest name, phone, arrival and departure date are required", 400);

  // Complimentary Room (2026-07-13) — same gate/validation as updateBooking.
  const complimentary = isComplimentary === true;
  if (complimentary) {
    if (!tenant?.whiteBillEnabled) throw new ErrorHandler("Complimentary Room is not enabled for this property", 403);
    if (!String(complimentaryRemark || "").trim())
      throw new ErrorHandler("A remark is required to mark this booking Complimentary", 400);
  }

  const categorySelections = (rawCategorySelections || [])
    .filter(s => s.categoryId)
    .map(s => ({ roomCategory: s.categoryId, count: Number(s.count) || 1 }));

  if (!roomId && !roomCategoryId && !categorySelections.length)
    throw new ErrorHandler("Either a specific room or a room category is required", 400);

  // Advance payment reference (2026-07-19) — only relevant when an advance was actually taken.
  // Same required/optional convention as every other payment-detail capture in this app.
  const advPm = String(advancePaymentMethod || "").toLowerCase().trim();
  if ((Number(advanceAmount) || 0) > 0 && advPm === "banktransfer") {
    const bd = advanceBankTransferDetails || {};
    if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for a Bank Transfer advance", 400);
    if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for a Bank Transfer advance", 400);
  }

  // Primary category for backward compat — first explicit ID or first from selections
  const primaryCategoryId = roomCategoryId || categorySelections[0]?.roomCategory || null;
  const totalRoomCount = categorySelections.length > 0
    ? categorySelections.reduce((sum, s) => sum + s.count, 0)
    : Number(roomCount) || 1;

  const roomStatus    = mode === "direct" ? "occupied" : "reserved";
  const bookingStatus = mode === "direct" ? "checkedIn" : "reservation";

  // Extra linked rooms selected during quick reservation
  const extraLinked = Array.isArray(linkedRoomIds) ? linkedRoomIds : [];

  const trimmedResId = String(resId || '').trim();
  if (trimmedResId) {
    const dup = await HotelBooking.findOne({ resId: trimmedResId }).select("_id").lean();
    if (dup) throw new ErrorHandler(`resId "${trimmedResId}" already exists`, 409);
  }

  const bookingNo = await nextBookingNo(tenant);

  const booking = await HotelBooking.create({
    bookingNo,
    ...(roomId            && { room: roomId }),
    ...(primaryCategoryId && { roomCategory: primaryCategoryId }),
    ...(categorySelections.length > 0 && { categorySelections }),
    linkedRooms: extraLinked,
    mode, status: bookingStatus,
    guestName, phone, arrivalDate, departureDate,
    nights: Number(nights) || 1,
    arrivalTime, departureTime: departureTime || '',
    pax: Number(pax) || 1, roomCount: totalRoomCount,
    ratePeriods: Array.isArray(ratePeriods) ? ratePeriods : [],
    // Category-only rate quote (2026-08-22) — only when there's genuinely no room yet AND a
    // rate was actually typed in (agent.md §8, absent not zeroed); a booking created with a
    // specific room already has its rate captured properly in ratePeriods above, so this stays
    // unset for it.
    ...(!roomId && (Number(categoryRateQuote?.roomRate) || 0) > 0 && {
      categoryRateQuote: {
        roomRate: Number(categoryRateQuote.roomRate) || 0,
        planCharge: Number(categoryRateQuote.planCharge) || 0,
        rateInputMode: categoryRateQuote.rateInputMode === "inclusive" ? "inclusive" : "exclusive",
        rateInclusiveAmount: Number(categoryRateQuote.rateInclusiveAmount) || 0,
        // Extra Bed (2026-09-19, agent.md — real bug: this object never carried these fields, so
        // an Extra Bed toggled on a category-only reservation was silently discarded at check-in).
        extraBedEnabled: !!categoryRateQuote.extraBedEnabled,
        extraBedQty: Number(categoryRateQuote.extraBedQty) || 0,
        extraBedRate: Number(categoryRateQuote.extraBedRate) || 0,
        extraBedDiscount: Number(categoryRateQuote.extraBedDiscount) || 0,
        extraBedAmount: Number(categoryRateQuote.extraBedAmount) || 0,
      },
    }),
    ...(bedType     && { bedType }),
    ...(foodPlan    && { foodPlan }),
    ...(bookingType && { bookingType }),
    companyName, gstin, companyAddress: companyAddress || '',
    companyState: companyState || '', companyStateCode: companyStateCode || '', companyPincode: companyPincode || '',
    companyBookingId, billingInstructions,
    advanceAmount: Number(advanceAmount) || 0,
    advancePaymentMethod: (Number(advanceAmount) || 0) > 0 ? advPm : '',
    ...((Number(advanceAmount) || 0) > 0 && { advancePaidAt: new Date() }),
    ...(advPm === 'banktransfer' && { advanceBankTransferDetails: { bankName: String(advanceBankTransferDetails?.bankName || '').trim(), utrId: String(advanceBankTransferDetails?.utrId || '').trim() } }),
    ...(advPm === 'upi'  && advanceUpiDetails  && { advanceUpiDetails:  { transactionId: String(advanceUpiDetails.transactionId || '').trim(), app: String(advanceUpiDetails.app || '').trim() } }),
    ...(advPm === 'card' && advanceCardDetails && { advanceCardDetails: { cardNo: String(advanceCardDetails.cardNo || '').trim(), utrId: String(advanceCardDetails.utrId || '').trim() } }),
    // Receipt Summary (2026-10-31, agent.md) — the booking's very first advance, logged as the
    // opening entry in receiptEntries so Guest Account's Receipt Summary has a complete history
    // from the start, not just later top-ups (see updateBooking below for those).
    ...((Number(advanceAmount) || 0) > 0 && { receiptEntries: [{
      amount: Number(advanceAmount) || 0,
      method: advPm,
      date: new Date(),
      ...(advPm === 'banktransfer' && { bankTransferDetails: { bankName: String(advanceBankTransferDetails?.bankName || '').trim(), utrId: String(advanceBankTransferDetails?.utrId || '').trim() } }),
      ...(advPm === 'upi'  && advanceUpiDetails  && { upiDetails:  { transactionId: String(advanceUpiDetails.transactionId || '').trim(), app: String(advanceUpiDetails.app || '').trim() } }),
      ...(advPm === 'card' && advanceCardDetails && { cardDetails: { cardNo: String(advanceCardDetails.cardNo || '').trim(), utrId: String(advanceCardDetails.utrId || '').trim() } }),
      collectedBy: collectedByUserId,
    }] }),
    mktSegment, bookedVia: bookedVia || '', isOta: await resolveIsOta(bookedVia), specialInstructions,
    specialRequests: Array.isArray(specialRequests) ? specialRequests : [],
    additionalGuests: additionalGuests || [],
    documents: Array.isArray(data.documents) ? data.documents : [],
    dob, gender, email, country, isForeigner, arrivedFrom, purposeOfVisit, address, idType, idNumber,
    indiaArrivalDate, stayDuration, nationality,
    passportNo, passportIssueDate, passportIssuedAt,
    visaNo, visaIssueDate, visaIssuedAt, visaExpiry,
    ...(trimmedResId && { resId: trimmedResId }),
    isComplimentary: complimentary,
    complimentaryRemark: complimentary ? String(complimentaryRemark).trim() : "",
  });

  // Edit Log (2026-11-02, user request) — full lifecycle trail starting at creation, with every
  // field's value (not just a bare "created" message) so the Edit Log's Version 1 reads like
  // Tally's own Created version. Every later lifecycle event (check-in, no-show, cancel, linked
  // rooms, manual edits) already appends to this same array (pushEditLog, below); this was the
  // one missing opening entry. A second save (not folded into .create() above) because the
  // summary is built off the saved document's own defaults/coercions, not the raw request body.
  booking.editLog = [{
    at: new Date(), by: createdByName, source: "system",
    summary: buildCreateSummary(booking.toObject(), `Reservation created for ${String(data.guestName || "").trim() || "guest"}`),
  }];
  await booking.save({ validateBeforeSave: false });

  if (roomId)              await HotelRoom.findByIdAndUpdate(roomId, { status: roomStatus, billPrinted: false });
  if (extraLinked.length)  await HotelRoom.updateMany({ _id: { $in: extraLinked } }, { status: roomStatus, billPrinted: false });

  await ensureCompanyMasterEntry({ companyName, gstin, companyAddress, companyState, companyStateCode, companyPincode });

  return booking;
}

exports.createBooking = catchAsync(async (req, res) => {
  const booking = await createBookingRecord(req.body, req.tenant, req.user?.name || "", req.user?._id || null);
  ok(res, { booking }, 201);
});

// Bulk import (2026-07-10) — accepts { bookings: [...] }, creates each via the same
// createBookingRecord path as the single endpoint above (identical validation/mapping), but
// never aborts the whole batch on one bad row. Records whose resId already exists are skipped
// (not re-created, not overwritten) so the same file can be re-sent after a partial failure
// without duplicating earlier successes. Returns a per-row report so failed rows can be fixed
// and re-sent as a smaller follow-up batch.
exports.bulkCreateBookings = catchAsync(async (req, res) => {
  const { bookings } = req.body;
  if (!Array.isArray(bookings) || !bookings.length)
    throw new ErrorHandler("bookings must be a non-empty array", 400);

  const results = [];
  let successCount = 0, failCount = 0, skippedCount = 0;

  for (let i = 0; i < bookings.length; i++) {
    const record = bookings[i];
    const resId = String(record?.resId || '').trim();
    const rowLabel = { index: i, resId: resId || null, guestName: record?.guestName || null };

    try {
      if (!record || typeof record !== "object" || Array.isArray(record))
        throw new ErrorHandler("Row is not a valid booking object", 400);
      const booking = await createBookingRecord(record, req.tenant, req.user?.name || "", req.user?._id || null);
      successCount++;
      results.push({ ...rowLabel, ok: true, id: booking._id });
    } catch (err) {
      if (err instanceof ErrorHandler && err.statusCode === 409) {
        skippedCount++;
        results.push({ ...rowLabel, ok: false, skipped: true, reason: err.message });
      } else {
        failCount++;
        results.push({ ...rowLabel, ok: false, error: err.message || String(err) });
      }
    }
  }

  ok(res, { total: bookings.length, successCount, failCount, skippedCount, results }, 201);
});

exports.updateOtherServices = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  await assertRoomOpsAllowed(booking, req, "add/change Other Services for this room");
  const { services, append } = req.body;
  const mapped = Array.isArray(services)
    ? services.map((s) => ({
        serviceName:  s.serviceName  || '',
        description:  s.description  || '',
        amount:       Number(s.amount) || 0,
        serviceDate:  s.serviceDate || s.date || null,
        roomNumber:   s.roomNumber   || '',
        gstRate:      s.gstRate      || 18,
      }))
    : [];
  if (append) {
    booking.otherServices.push(...mapped);
  } else {
    booking.otherServices = mapped;
  }
  await booking.save({ validateBeforeSave: false });
  ok(res, { booking });
});

exports.checkIn = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  if (!["reservation", "noShow"].includes(booking.status))
    throw new ErrorHandler("Only reservations can be checked in", 400);

  // A reservation cannot be checked in before its scheduled arrival date — early check-in must
  // go through editing the booking's arrival date instead. No-show reassignment is exempt: a
  // no-show's arrival date is always already in the past (see markNoShow gating in
  // FutureBookingReport.jsx), so this check never blocks it.
  if (booking.status === "reservation") {
    const todayMs   = new Date().setHours(0, 0, 0, 0);
    const arrivalMs = new Date(booking.arrivalDate).setHours(0, 0, 0, 0);
    if (!Number.isNaN(arrivalMs) && arrivalMs > todayMs)
      throw new ErrorHandler(
        `This reservation's arrival date is ${booking.arrivalDate.toISOString().slice(0, 10)} — it cannot be checked in before then`,
        400
      );
  }

  const { roomId, linkedRoomIds } = req.body;
  const wasNoShow = booking.status === "noShow";
  let checkedInRoomNumber = null;

  // Case B: category-only reservation, OR a No Show being reassigned — a room must be (re)picked now.
  // A No Show's original room may no longer be free (it was released back to vacant when marked),
  // so a fresh room is always chosen rather than trusting the stale booking.room reference.
  if (!booking.room || (wasNoShow && roomId)) {
    if (!roomId) throw new ErrorHandler("A room must be selected to check in", 400);
    const room = await HotelRoom.findById(roomId);
    if (!room) throw new ErrorHandler("Room not found", 404);
    if (room.status !== "vacant")
      throw new ErrorHandler(`Room ${room.roomNumber} is not vacant`, 400);
    booking.room = roomId;
    checkedInRoomNumber = room.roomNumber;
    if (wasNoShow) booking.linkedRooms = [];
  }

  // Attach any extra linked rooms (multi-room check-in for Case B)
  const newLinked = Array.isArray(linkedRoomIds) ? linkedRoomIds : [];
  if (newLinked.length) {
    const existingIds = new Set(booking.linkedRooms.map((r) => r.toString()));
    for (const lid of newLinked) {
      if (!existingIds.has(lid.toString())) booking.linkedRooms.push(lid);
    }
  }

  const allRoomIds = [booking.room, ...booking.linkedRooms].filter(Boolean);

  // Reconcile a category-only reservation's quoted rate (2026-08-22) — Quick Reservation lets
  // staff quote a rate before any specific room exists (categoryRateQuote, HotelBooking.js), so
  // ratePeriods is still empty at this point for that booking. Now that real room(s) are being
  // assigned, apply the quote to each of them (same "flat rate applied to every selected room"
  // semantics Quick Reservation itself used) instead of leaving ratePeriods empty — which would
  // otherwise make every downstream reader (billing, Booking Register, Day End/Manager Report)
  // silently fall back to that room's own flat master rate, ignoring what was actually quoted.
  // Guarded on ratePeriods still being empty so a booking that already has real periods (created
  // with a specific room from the start) is never touched.
  const quote = booking.categoryRateQuote;
  const quotedRate = Number(quote?.roomRate) || 0;
  if (booking.ratePeriods.length === 0 && quotedRate > 0 && allRoomIds.length) {
    const quotedPlanCharge = Number(quote.planCharge) || 0;
    // Extra Bed (2026-09-19, agent.md — real bug: this rebuild never carried these 4 fields, so
    // an Extra Bed toggled on a category-only reservation was silently discarded here, the moment
    // a real room got assigned at check-in). Applied to every assigned room using the same flat
    // "quote applies to each selected room" convention already used for roomRate/planCharge above.
    const quotedExtraBedEnabled = !!quote.extraBedEnabled;
    const quotedExtraBedQty = Number(quote.extraBedQty) || 0;
    const quotedExtraBedRate = Number(quote.extraBedRate) || 0;
    // Extra Bed Discount (2026-09-27, agent.md) — same field carried through as the rest of the
    // quote; applies only to the bed charge, never to roomRate/planCharge above.
    const quotedExtraBedDiscount = Number(quote.extraBedDiscount) || 0;
    const quotedExtraBedAmount = quotedExtraBedEnabled
      ? Math.round(quotedExtraBedQty * quotedExtraBedRate * booking.nights * (1 - quotedExtraBedDiscount / 100) * 100) / 100
      : 0;
    booking.ratePeriods = allRoomIds.map((rid) => ({
      ...(allRoomIds.length > 1 ? { room: rid } : {}),
      fromDate: booking.arrivalDate, toDate: booking.departureDate,
      roomRate: quotedRate, planCharge: quotedPlanCharge, discount: 0,
      pax: booking.pax, foodPlan: booking.foodPlan || undefined, nights: booking.nights,
      amount: Math.round((quotedRate + quotedPlanCharge) * booking.nights * 100) / 100 + quotedExtraBedAmount,
      rateInputMode: quote.rateInputMode, rateInclusiveAmount: quote.rateInclusiveAmount,
      extraBedEnabled: quotedExtraBedEnabled, extraBedQty: quotedExtraBedQty,
      extraBedRate: quotedExtraBedRate, extraBedDiscount: quotedExtraBedDiscount, extraBedAmount: quotedExtraBedAmount,
    }));
    pushEditLog(booking, req, "system", `Applied quoted category rate (₹${quotedRate}/night) to ${allRoomIds.length > 1 ? `${allRoomIds.length} rooms` : "the assigned room"}`);
  }

  booking.status = "checkedIn";
  pushEditLog(booking, req, "system", `Checked in${checkedInRoomNumber ? ` — Room ${checkedInRoomNumber}` : ""}`);
  await withTenantTransaction(req, async (session) => {
    await booking.save({ validateBeforeSave: false, session });
    if (allRoomIds.length)
      await HotelRoom.updateMany({ _id: { $in: allRoomIds } }, { status: "occupied", billPrinted: false }, { session });
  });

  ok(res, { booking });
});

exports.markNoShow = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  if (booking.status !== "reservation")
    throw new ErrorHandler("Only pending reservations can be marked No Show", 400);

  const remark = (req.body.remark || "").trim();
  if (!remark) throw new ErrorHandler("A remark is required to mark No Show", 400);

  booking.status = "noShow";
  booking.noShowAt = new Date();
  booking.noShowBy = req.user?.name || "";
  booking.noShowRemark = remark;
  // 2026-07-09: no longer gated on advanceAmount > 0 — staff can record a no-show charge even
  // when no advance was collected (it's then owed separately, not retained from a payment).
  booking.noShowCharges = Math.max(0, Number(req.body.charges) || 0);
  // Third-party charge (2026-07-12) — a separate amount from the room charge above, owed to/by
  // the booking's channel (Booked Via), not retained from the guest's advance.
  booking.noShowThirdPartyCharges = Math.max(0, Number(req.body.thirdPartyCharges) || 0);
  // Booked Via (third-party source) — individual to this booking; only overwritten when the
  // client explicitly sends it (e.g. staff filling in a channel that was left blank at booking time).
  if (typeof req.body.bookedVia === "string") {
    booking.bookedVia = req.body.bookedVia.trim();
    booking.isOta = await resolveIsOta(booking.bookedVia);
  }
  pushEditLog(booking, req, "system", `Marked No Show — ${remark}`);

  // Release any held room(s) back to vacant — a no-show reservation must not keep blocking
  // inventory. Same write, same transaction as the booking save (agent.md §12, withTenantTransaction).
  const heldRoomIds = [booking.room, ...booking.linkedRooms].filter(Boolean);
  await withTenantTransaction(req, async (session) => {
    await booking.save({ validateBeforeSave: false, session });
    if (heldRoomIds.length)
      await HotelRoom.updateMany({ _id: { $in: heldRoomIds }, status: "reserved" }, { status: "vacant" }, { session });
  });

  ok(res, { booking });
});

// ─── CANCEL RESERVATION ───────────────────────────────────────────────────────
// Cancels a pending (not-yet-arrived) reservation from Future Booking Report. Distinct from
// markNoShow (guest never showed up on/after arrival date) and from cancelBookingRooms (cancels
// specific already-assigned rooms and soft-deletes via `active`, used elsewhere for room-level
// corrections) — this cancels the whole reservation while a booking date is still in the
// future/pending, and deliberately keeps `active: true` so the row stays visible (greyed out,
// "Cancelled" chip) in Future Booking Report instead of vanishing.
exports.cancelReservation = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  if (booking.status !== "reservation")
    throw new ErrorHandler("Only pending reservations can be cancelled", 400);

  const remark = (req.body.remark || "").trim();
  if (!remark) throw new ErrorHandler("A remark is required to cancel this reservation", 400);

  booking.status = "cancelled";
  booking.cancelledAt = new Date();
  booking.cancelledBy = req.user?.name || "";
  booking.cancelRemark = remark;
  pushEditLog(booking, req, "system", `Reservation cancelled — ${remark}`);

  // Release any held room(s) back to vacant — a cancelled reservation must not keep blocking
  // inventory. Same write, same transaction as the booking save (agent.md §12, withTenantTransaction).
  const heldRoomIds = [booking.room, ...booking.linkedRooms].filter(Boolean);
  await withTenantTransaction(req, async (session) => {
    await booking.save({ validateBeforeSave: false, session });
    if (heldRoomIds.length)
      await HotelRoom.updateMany({ _id: { $in: heldRoomIds }, status: "reserved" }, { status: "vacant" }, { session });
  });

  ok(res, { booking });
});

// ─── EARLY CHECKOUT ───────────────────────────────────────────────────────────
// Shortens a checked-in booking's stay to an actual departure date earlier than the one
// originally booked. Does NOT settle the bill or touch room/status — staff still uses the
// normal Make Bill flow afterwards, which already computes nights from arrivalDate/departureDate
// dynamically, so shortening departureDate here is sufficient for correct billing.
// Ref: docs/FUTURE-PLAN-early-checkout.md

// Truncates ratePeriods to the new (earlier) departure date. Without this, billing would still
// use the stale full-length periods (HotelBillingDialog prefers ratePeriods.amount over a plain
// nights × rate calc whenever ratePeriods is present), silently ignoring the shortened stay.
function trimRatePeriodsToDate(periods, cutoff) {
  if (!Array.isArray(periods) || !periods.length) return periods;
  const cutoffMs = new Date(cutoff).setHours(0, 0, 0, 0);
  const out = [];
  for (const p of periods) {
    const fromMs = new Date(p.fromDate).setHours(0, 0, 0, 0);
    const toMs   = new Date(p.toDate).setHours(0, 0, 0, 0);
    if (Number.isNaN(fromMs) || Number.isNaN(toMs)) { out.push(p); continue; } // malformed dates — leave untouched
    if (fromMs >= cutoffMs) continue;             // starts on/after the new departure — drop entirely
    if (toMs <= cutoffMs) { out.push(p); continue; } // ends on/before the new departure — keep as-is

    // Spans across the cutoff — truncate to it and recompute nights/amount
    const nights = Math.max(0, Math.round((cutoffMs - fromMs) / 86400000));
    const factor = 1 - (Number(p.discount) || 0) / 100;
    // Plan Discount % (2026-09-27, agent.md) — separate from the room's own `discount`/`factor`
    // above; re-applied against the recomputed (shorter) night count for planCharge only.
    const planDiscount = Number(p.planDiscount) || 0;
    const planFactor = 1 - planDiscount / 100;
    // Extra Bed (2026-09-19, agent.md — real bug: this rebuild never carried these 4 fields, so
    // an Early Checkout on a stay with Extra Bed silently dropped the charge/flag from the
    // truncated period). extraBedAmount is per-night (qty × rate × nights), so it's recomputed
    // for the new, shorter night count rather than carried over as a stale total.
    const extraBedEnabled = !!p.extraBedEnabled;
    const extraBedQty = Number(p.extraBedQty) || 0;
    const extraBedRate = Number(p.extraBedRate) || 0;
    // Extra Bed Discount (2026-09-27, agent.md) — carried through and re-applied against the
    // recomputed (shorter) night count, same as the room-level `factor` above.
    const extraBedDiscount = Number(p.extraBedDiscount) || 0;
    const extraBedFactor = 1 - extraBedDiscount / 100;
    const extraBedAmount = extraBedEnabled ? extraBedQty * extraBedRate * nights * extraBedFactor : 0;
    out.push({
      room: p.room, fromDate: p.fromDate, toDate: new Date(cutoff),
      roomRate: p.roomRate, planCharge: p.planCharge, discount: p.discount, planDiscount,
      pax: p.pax, foodPlan: p.foodPlan, nights,
      amount: Number(p.roomRate) * nights * factor + Number(p.planCharge) * nights * planFactor + extraBedAmount,
      extraBedEnabled, extraBedQty, extraBedRate, extraBedDiscount, extraBedAmount,
    });
  }
  return out;
}

exports.markEarlyCheckout = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  if (booking.status !== "checkedIn")
    throw new ErrorHandler("Only checked-in bookings can be marked Early Checkout", 400);
  await assertRoomOpsAllowed(booking, req, "mark this room Early Checkout");

  const remark = (req.body.remark || "").trim();
  if (!remark) throw new ErrorHandler("A remark is required to mark Early Checkout", 400);

  const { newDepartureDate } = req.body;
  if (!newDepartureDate) throw new ErrorHandler("New departure date is required", 400);

  const newDep = new Date(newDepartureDate);
  const arr    = new Date(booking.arrivalDate);
  const oldDep = new Date(booking.departureDate);
  if (Number.isNaN(newDep.getTime())) throw new ErrorHandler("Invalid new departure date", 400);
  if (newDep <= arr)
    throw new ErrorHandler("New departure date must be after the arrival date", 400);
  if (newDep >= oldDep)
    throw new ErrorHandler("New departure date must be earlier than the currently booked departure date", 400);

  // Preserve the original booked date only once — a booking can't be "early-checked-out" twice.
  booking.originalDepartureDate = booking.originalDepartureDate || booking.departureDate;
  booking.ratePeriods = trimRatePeriodsToDate(booking.ratePeriods, newDep);
  booking.departureDate = newDep;
  booking.nights = Math.max(1, Math.round((newDep.getTime() - arr.getTime()) / 86400000));

  booking.earlyCheckoutAt = new Date();
  booking.earlyCheckoutBy = req.user?.name || "";
  booking.earlyCheckoutRemark = remark;
  booking.earlyCheckoutCharges = Math.max(0, Number(req.body.charges) || 0);

  pushEditLog(booking, req, "system",
    `Early Checkout — departure moved to ${newDep.toISOString().slice(0, 10)} — ${remark}`);
  await booking.save({ validateBeforeSave: false });

  ok(res, { booking });
});

exports.addLinkedRoom = catchAsync(async (req, res) => {
  const { roomId, foodPlanId } = req.body;
  if (!roomId) throw new ErrorHandler("Room ID is required", 400);

  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  await assertRoomOpsAllowed(booking, req, "link another room to this stay");

  const room = await HotelRoom.findById(roomId);
  if (!room) throw new ErrorHandler("Room not found", 404);
  if (room.status !== "vacant") throw new ErrorHandler("Selected room is not vacant", 400);

  const alreadyLinked = booking.linkedRooms.some((r) => r.toString() === roomId);
  if (alreadyLinked) throw new ErrorHandler("Room is already linked to this booking", 400);

  booking.linkedRooms.push(roomId);

  if (foodPlanId && String(foodPlanId).trim()) {
    if (!booking.linkedRoomFoodPlans) booking.linkedRoomFoodPlans = [];
    booking.linkedRoomFoodPlans.push({ room: roomId, foodPlan: foodPlanId });
  }

  pushEditLog(booking, req, "system", `Linked room added: Room ${room.roomNumber}`);
  await booking.save({ validateBeforeSave: false });

  await HotelRoom.findByIdAndUpdate(roomId, { status: "occupied", billPrinted: false });

  ok(res, { booking });
});

exports.cancelBookingRooms = catchAsync(async (req, res) => {
  const { roomIds, reason } = req.body;
  if (!Array.isArray(roomIds) || roomIds.length === 0)
    throw new ErrorHandler("Room IDs are required", 400);
  // Cancellation Reason mandatory (2026-09-19, agent.md, explicit request: client feedback item
  // #31) — previously optional/nonexistent; server-enforced here, not just a disabled button, so
  // no other caller of this endpoint can skip it either.
  const cancelReason = String(reason || "").trim();
  if (!cancelReason) throw new ErrorHandler("A reason is required to cancel a room", 400);

  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  await assertRoomOpsAllowed(booking, req, "cancel this room");

  const primaryId = booking.room.toString();
  const cancelsPrimary = roomIds.some((id) => id.toString() === primaryId);
  // Cancelling the PRIMARY room no longer cancels the whole booking by itself (Sinclairs point 48):
  // the entire booking is cancelled only when every room on it is selected. Otherwise the primary is
  // released and the first remaining linked room is promoted to primary (below).
  const toCancelStr = roomIds.map((id) => id.toString());
  const cancelsEveryRoom = [booking.room, ...booking.linkedRooms].every((r) => toCancelStr.includes(r.toString()));

  // Rooms that were actively occupied need housekeeping; future reservations go straight to vacant.
  const releaseStatus = booking.status === "checkedIn" ? "dirty" : "vacant";

  // Room Cancellation Register (2026-09-19, agent.md) — one record per cancelled room, resolving
  // roomNumber here (before the room's own status/tag potentially changes again later) so the
  // register keeps showing what was actually true at cancellation time, same denormalization
  // convention as EinvoiceRecord.billNo.
  async function recordCancellations(roomIdList, wasEntireBooking, session = null) {
    const rooms = await HotelRoom.find({ _id: { $in: roomIdList } }).select("roomNumber").lean();
    const roomNumberById = new Map(rooms.map((r) => [r._id.toString(), r.roomNumber]));
    await HotelRoomCancellation.insertMany(roomIdList.map((rid) => ({
      booking: booking._id,
      room: rid,
      roomNumber: roomNumberById.get(rid.toString()) || "",
      guestName: booking.guestName || "",
      phone: booking.phone || "",
      arrivalDate: booking.arrivalDate,
      departureDate: booking.departureDate,
      wasEntireBooking,
      reason: cancelReason,
      cancelledBy: req.user?._id || null,
      cancelledByName: req.user?.name || "",
      cancelledAt: new Date(),
    })), session ? { session } : {});
  }

  if (cancelsPrimary && cancelsEveryRoom) {
    // Cancel entire booking — free primary + all linked rooms
    const allRooms = [booking.room, ...booking.linkedRooms];
    await HotelRoom.updateMany({ _id: { $in: allRooms } }, { status: releaseStatus, billPrinted: false, splitBillPending: false });
    await recordCancellations(allRooms, true);
    booking.active = false;
    booking.status = "cancelled";
    booking.cancelledAt = new Date();
    booking.cancelledBy = req.user?.name || "";
    booking.cancelRemark = cancelReason;
    pushEditLog(booking, req, "system", `Booking cancelled (all rooms released) — ${cancelReason}`);
    await booking.save({ validateBeforeSave: false });
    return ok(res, { message: "Booking cancelled", cancelledAll: true });
  }

  if (cancelsPrimary) {
    // Primary cancelled, at least one linked room stays: release the cancelled rooms and promote the
    // first remaining linked room to primary. Everything that reads "the primary room" (booking.room,
    // booking.foodPlan for its plan, untagged ratePeriods, roomCategory/bedType) is moved to the new
    // primary in ONE transaction, so folio/billing/registers never see a half-promoted booking.
    const cancelledLinked = booking.linkedRooms.filter((lr) => toCancelStr.includes(lr.toString()));
    const remainingLinked = booking.linkedRooms.filter((lr) => !toCancelStr.includes(lr.toString()));
    const cancelledIds = [booking.room, ...cancelledLinked];
    const cancelledStr = cancelledIds.map((r) => r.toString());
    const newPrimaryId = remainingLinked[0];
    const newPrimaryRoom = await HotelRoom.findById(newPrimaryId).select("roomNumber roomCategory bedType").lean();
    const oldPrimaryRoom = await HotelRoom.findById(booking.room).select("roomNumber").lean();

    // The new primary's own food plan lives in linkedRoomFoodPlans while it is a linked room; as
    // primary it is read from booking.foodPlan. A room with no saved plan gets none (the old
    // primary's plan must not carry over to a different room).
    const newPrimaryPlan = (booking.linkedRoomFoodPlans || []).find((lp) => lp.room && lp.room.toString() === newPrimaryId.toString());
    booking.room = newPrimaryId;
    booking.linkedRooms = remainingLinked.slice(1);
    booking.foodPlan = newPrimaryPlan?.foodPlan || undefined;
    if (newPrimaryRoom?.roomCategory) booking.roomCategory = newPrimaryRoom.roomCategory;
    if (newPrimaryRoom?.bedType) booking.bedType = newPrimaryRoom.bedType;
    // Untagged ratePeriods belonged to the OLD primary; periods tagged to a cancelled room go too.
    // Periods tagged to a surviving room (including the promoted one) stay exactly as they were.
    if (Array.isArray(booking.ratePeriods))
      booking.ratePeriods = booking.ratePeriods.filter((p) => p.room && !cancelledStr.includes(p.room.toString()));
    if (Array.isArray(booking.linkedRoomFoodPlans))
      booking.linkedRoomFoodPlans = booking.linkedRoomFoodPlans.filter(
        (lp) => lp.room && !cancelledStr.includes(lp.room.toString()) && lp.room.toString() !== newPrimaryId.toString()
      );
    // A bill / split / merge in progress was built for the old room set.
    booking.billDraft = null;
    booking.splitBillSession = null;
    booking.mergeBillSession = null;

    pushEditLog(booking, req, "system",
      `Room ${oldPrimaryRoom?.roomNumber || "?"} (primary) cancelled${cancelledLinked.length ? ` with ${cancelledLinked.length} linked room(s)` : ""}; ` +
      `Room ${newPrimaryRoom?.roomNumber || "?"} is now the primary — ${cancelReason}`);

    await withTenantTransaction(req, async (session) => {
      await HotelRoom.updateMany({ _id: { $in: cancelledIds } }, { status: releaseStatus, billPrinted: false, splitBillPending: false }, { session });
      // Surviving rooms: the printed bill (if any) no longer matches the booking.
      await HotelRoom.updateMany({ _id: { $in: [newPrimaryId, ...booking.linkedRooms] } }, { billPrinted: false, splitBillPending: false }, { session });
      await recordCancellations(cancelledIds, false, session);
      await booking.save({ validateBeforeSave: false, session });
    });
    return ok(res, {
      message: `${cancelledIds.length} room(s) cancelled — Room ${newPrimaryRoom?.roomNumber || ""} is now the primary`,
      cancelledAll: false,
      newPrimaryRoomId: newPrimaryId,
    });
  }

  // Partial cancel — only selected linked rooms
  const toCancel     = roomIds.map((id) => id.toString());
  const validLinked  = booking.linkedRooms.filter((lr) => toCancel.includes(lr.toString()));
  if (validLinked.length === 0)
    throw new ErrorHandler("Selected rooms are not linked to this booking", 400);

  await HotelRoom.updateMany({ _id: { $in: validLinked } }, { status: releaseStatus, billPrinted: false });
  await recordCancellations(validLinked, false);
  booking.linkedRooms = booking.linkedRooms.filter(
    (lr) => !toCancel.includes(lr.toString())
  );
  // Strip the cancelled room(s) out of ratePeriods/linkedRoomFoodPlans too — otherwise their
  // stale, room-tagged entries keep projecting phantom revenue in Booking Register/Day End
  // Report (which read ratePeriods directly, uncross-checked against linkedRooms) for every day
  // the booking stays checkedIn, even though the room was already released back to housekeeping
  // (agent.md rule 8 — an entity that no longer applies must be absent, not left dangling).
  if (Array.isArray(booking.ratePeriods))
    booking.ratePeriods = booking.ratePeriods.filter(
      (p) => !p.room || !toCancel.includes(p.room.toString())
    );
  if (Array.isArray(booking.linkedRoomFoodPlans))
    booking.linkedRoomFoodPlans = booking.linkedRoomFoodPlans.filter(
      (lp) => !lp.room || !toCancel.includes(lp.room.toString())
    );
  pushEditLog(booking, req, "system", `${validLinked.length} linked room(s) cancelled — ${cancelReason}`);
  await booking.save({ validateBeforeSave: false });

  ok(res, { message: `${validLinked.length} room(s) cancelled`, cancelledAll: false });
});

// GET /hotel/room-cancellations — Room Cancellation Register (2026-09-19, agent.md, explicit
// request, client feedback item #31). Standalone historical collection (see
// HotelRoomCancellation.js's own comment for why) — not derived from HotelBooking at read time.
exports.getRoomCancellations = catchAsync(async (req, res) => {
  const { from, to } = req.query;
  const filter = {};
  if (from || to) {
    filter.cancelledAt = {};
    if (from) filter.cancelledAt.$gte = new Date(`${from}T00:00:00`);
    if (to)   filter.cancelledAt.$lte = new Date(`${to}T23:59:59`);
  }
  // No populate needed — roomNumber/guestName/phone/dates are already denormalized onto the
  // cancellation record itself (see HotelRoomCancellation.js's own comment on why).
  const cancellations = await HotelRoomCancellation.find(filter)
    .sort({ cancelledAt: -1 })
    .limit(1000)
    .lean();
  ok(res, { cancellations });
});

exports.updateBooking = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  await assertRoomOpsAllowed(booking, req, "edit this room/guest's details");

  const before = booking.toObject();
  const b = req.body;

  // Helper — only assign an ObjectId ref field when the value is a non-empty string
  const ref = (v) => (v && String(v).trim() ? v : undefined);
  // Helper — only assign a date field when the value is non-empty
  const dt  = (v) => (v && String(v).trim() ? v : undefined);

  booking.guestName           = b.guestName           ?? booking.guestName;
  booking.phone               = b.phone               ?? booking.phone;
  booking.dob                 = dt(b.dob)             ?? booking.dob;
  booking.gender              = b.gender              ?? booking.gender;
  booking.email               = b.email              !== undefined ? b.email  : booking.email;
  booking.country             = b.country            !== undefined ? b.country : booking.country;
  booking.isForeigner         = b.isForeigner        !== undefined ? b.isForeigner : booking.isForeigner;
  booking.arrivedFrom         = b.arrivedFrom        !== undefined ? b.arrivedFrom : booking.arrivedFrom;
  booking.purposeOfVisit      = b.purposeOfVisit     !== undefined ? b.purposeOfVisit : booking.purposeOfVisit;
  booking.address             = b.address            !== undefined ? b.address : booking.address;
  booking.idType              = b.idType             !== undefined ? b.idType  : booking.idType;
  booking.idNumber            = b.idNumber           !== undefined ? b.idNumber : booking.idNumber;
  booking.arrivalDate         = b.arrivalDate         ?? booking.arrivalDate;
  booking.departureDate       = b.departureDate       ?? booking.departureDate;
  booking.nights              = Number(b.nights)      || booking.nights || 1;
  booking.arrivalTime         = b.arrivalTime        !== undefined ? b.arrivalTime : booking.arrivalTime;
  booking.departureTime       = b.departureTime      !== undefined ? b.departureTime : booking.departureTime;
  if (Array.isArray(b.ratePeriods)) booking.ratePeriods = b.ratePeriods;
  booking.pax                 = Number(b.pax)         || booking.pax || 1;
  booking.roomCount           = Number(b.roomCount)   || booking.roomCount || 1;
  booking.foodPlan            = ref(b.foodPlan)       ?? booking.foodPlan;
  booking.bookingType         = ref(b.bookingType)    ?? booking.bookingType;
  booking.companyName         = b.companyName        !== undefined ? b.companyName : booking.companyName;
  booking.gstin               = b.gstin              !== undefined ? b.gstin       : booking.gstin;
  booking.companyAddress      = b.companyAddress     !== undefined ? b.companyAddress : booking.companyAddress;
  booking.companyState        = b.companyState       !== undefined ? b.companyState     : booking.companyState;
  booking.companyStateCode    = b.companyStateCode   !== undefined ? b.companyStateCode : booking.companyStateCode;
  booking.companyPincode      = b.companyPincode     !== undefined ? b.companyPincode   : booking.companyPincode;
  booking.companyBookingId    = b.companyBookingId   !== undefined ? b.companyBookingId : booking.companyBookingId;
  booking.billingInstructions = b.billingInstructions !== undefined ? b.billingInstructions : booking.billingInstructions;
  const prevAdvance = Number(booking.advanceAmount) || 0;
  booking.advanceAmount       = Number(b.advanceAmount) >= 0 ? Number(b.advanceAmount) : booking.advanceAmount;
  // Set advancePaidAt when advance is first added (was 0, now > 0) or updated to a new amount.
  if ((Number(booking.advanceAmount) || 0) > 0 && (prevAdvance === 0 || Number(b.advanceAmount) !== prevAdvance)) {
    booking.advancePaidAt = new Date();
  }
  // Advance payment reference (2026-07-19) — only validated/updated when the caller actually
  // sends a method (i.e. the booking dialog's advance section was touched), same optional-patch
  // convention as every other field above. Bank Transfer's pair is required when that method is
  // sent, mirroring createBookingRecord's validation.
  if (b.advancePaymentMethod !== undefined) {
    const advPm = String(b.advancePaymentMethod || "").toLowerCase().trim();
    if (advPm === "banktransfer") {
      const bd = b.advanceBankTransferDetails || {};
      if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for a Bank Transfer advance", 400);
      if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for a Bank Transfer advance", 400);
      booking.advanceBankTransferDetails = { bankName: String(bd.bankName).trim(), utrId: String(bd.utrId).trim() };
    } else if (advPm === "upi" && b.advanceUpiDetails) {
      booking.advanceUpiDetails = { transactionId: String(b.advanceUpiDetails.transactionId || "").trim(), app: String(b.advanceUpiDetails.app || "").trim() };
    } else if (advPm === "card" && b.advanceCardDetails) {
      booking.advanceCardDetails = { cardNo: String(b.advanceCardDetails.cardNo || "").trim(), utrId: String(b.advanceCardDetails.utrId || "").trim() };
    }
    booking.advancePaymentMethod = advPm;
  }
  // Receipt Summary (2026-10-31, agent.md) — log a ledger entry only for an actual INCREASE
  // (a new top-up genuinely collected); a decrease is a correction, not a new receipt, so it logs
  // nothing. Pushed after the method/details block above so this entry carries the resolved
  // payment method/reference, not the pre-update one.
  const advanceDelta = (Number(booking.advanceAmount) || 0) - prevAdvance;
  if (advanceDelta > 0) {
    booking.receiptEntries.push({
      amount: advanceDelta,
      method: booking.advancePaymentMethod || "",
      date: new Date(),
      ...(booking.advancePaymentMethod === "banktransfer" && { bankTransferDetails: booking.advanceBankTransferDetails }),
      ...(booking.advancePaymentMethod === "upi"  && { upiDetails:  booking.advanceUpiDetails }),
      ...(booking.advancePaymentMethod === "card" && { cardDetails: booking.advanceCardDetails }),
      collectedBy: req.user?._id || null,
    });
  }
  booking.mktSegment          = b.mktSegment         !== undefined ? b.mktSegment         : booking.mktSegment;
  booking.bookedVia           = b.bookedVia          !== undefined ? b.bookedVia           : booking.bookedVia;
  if (b.bookedVia !== undefined) booking.isOta = await resolveIsOta(booking.bookedVia);
  booking.specialInstructions = b.specialInstructions !== undefined ? b.specialInstructions : booking.specialInstructions;
  booking.specialRequests     = Array.isArray(b.specialRequests) ? b.specialRequests : booking.specialRequests;
  booking.additionalGuests    = Array.isArray(b.additionalGuests) ? b.additionalGuests : booking.additionalGuests;
  booking.documents           = Array.isArray(b.documents)        ? b.documents        : booking.documents;

  // Complimentary Room (2026-07-13) — same gate/validation as booking creation below.
  if (b.isComplimentary !== undefined) {
    const complimentary = b.isComplimentary === true;
    if (complimentary) {
      if (!req.tenant?.whiteBillEnabled) throw new ErrorHandler("Complimentary Room is not enabled for this property", 403);
      if (!String(b.complimentaryRemark || "").trim())
        throw new ErrorHandler("A remark is required to mark this booking Complimentary", 400);
    }
    booking.isComplimentary = complimentary;
    booking.complimentaryRemark = complimentary ? String(b.complimentaryRemark).trim() : "";
  }

  // Foreigner fields
  booking.indiaArrivalDate  = dt(b.indiaArrivalDate)  ?? booking.indiaArrivalDate;
  booking.stayDuration      = b.stayDuration          !== undefined ? b.stayDuration      : booking.stayDuration;
  booking.nationality       = b.nationality           !== undefined ? b.nationality        : booking.nationality;
  booking.passportNo        = b.passportNo            !== undefined ? b.passportNo         : booking.passportNo;
  booking.passportIssueDate = dt(b.passportIssueDate) ?? booking.passportIssueDate;
  booking.passportIssuedAt  = b.passportIssuedAt      !== undefined ? b.passportIssuedAt  : booking.passportIssuedAt;
  booking.visaNo            = b.visaNo               !== undefined ? b.visaNo             : booking.visaNo;
  booking.visaIssueDate     = dt(b.visaIssueDate)     ?? booking.visaIssueDate;
  booking.visaIssuedAt      = b.visaIssuedAt         !== undefined ? b.visaIssuedAt       : booking.visaIssuedAt;
  booking.visaExpiry        = dt(b.visaExpiry)        ?? booking.visaExpiry;

  // Room reassignment — only executed when the client sends a room or linkedRoomIds key
  if ('room' in b || 'linkedRoomIds' in b || 'categorySelections' in b) {
    const newRoomId    = b.room    || null;
    const newLinkedIds = Array.isArray(b.linkedRoomIds) ? b.linkedRoomIds : [];

    // Release old room(s) back to vacant (reservations only — don't touch checked-in rooms)
    if (booking.status === 'reservation') {
      const oldRoomIds = [booking.room, ...(booking.linkedRooms || [])].filter(Boolean);
      if (oldRoomIds.length) {
        await HotelRoom.updateMany({ _id: { $in: oldRoomIds } }, { status: 'vacant' });
      }
    }

    booking.room        = newRoomId;
    booking.linkedRooms = newLinkedIds;
    if (b.roomCategory !== undefined) booking.roomCategory = b.roomCategory || null;

    if (Array.isArray(b.categorySelections)) {
      booking.categorySelections = b.categorySelections
        .filter((s) => s.categoryId)
        .map((s) => ({ roomCategory: s.categoryId, count: Number(s.count) || 1 }));
    }

    // Mark new room(s) as reserved
    if (booking.status === 'reservation') {
      if (newRoomId)           await HotelRoom.findByIdAndUpdate(newRoomId, { status: 'reserved' });
      if (newLinkedIds.length) await HotelRoom.updateMany({ _id: { $in: newLinkedIds } }, { status: 'reserved' });
    }
  }

  // Manual correction — staff opened Edit Booking and changed field(s) directly, as opposed to
  // every other endpoint above which logs "system" (a routine lifecycle transition). Summary is a
  // field-level diff (buildEditSummary, above), not a fixed string, so the Edit Log shows exactly
  // what was changed.
  pushEditLog(booking, req, "manual", buildEditSummary(before, booking.toObject()));
  await booking.save({ validateBeforeSave: false });

  await ensureCompanyMasterEntry({
    companyName: booking.companyName, gstin: booking.gstin,
    companyAddress: booking.companyAddress, companyState: booking.companyState,
    companyStateCode: booking.companyStateCode, companyPincode: booking.companyPincode,
  });

  ok(res, { booking });
});

// ─── CHECKED-IN BOOKINGS (for restaurant "Post to Room" room search) ──────────

exports.getCheckedInBookings = catchAsync(async (req, res) => {
  const bookings = await HotelBooking.find({ active: true, status: "checkedIn" })
    .populate("room",        "roomNumber roomCategory")
    .populate("linkedRooms", "roomNumber roomCategory")
    // gstin/companyAddress/companyState/companyStateCode/companyPincode (2026-09-01, agent.md) —
    // previously only companyName was selected, so a restaurant bill Posted to Room for a
    // company/GST-registered booking had no way to carry the booking's GST details onto its own
    // printed bill the way the hotel Final Bill already does (that reads straight off the
    // booking). See ProcessPaymentDialog.jsx, which now auto-fills its company/GST fields from
    // these once a room is selected.
    // address/arrivalDate/arrivalTime/departureDate/departureTime/pax (2026-09-03, agent.md — "res
    // bill posted to hotel room should print with the hotel's own Guest/Stay Details header") —
    // same reasoning as the GST fields above: a restaurant bill Posted to Room had no way to show
    // the guest's stay dates/pax the way the hotel's own bill does, since this endpoint never
    // selected them. Selected here (one extra field list, zero extra query) rather than a second
    // fetchBookingById round-trip once a room is picked.
    .select("guestName phone room linkedRooms specialInstructions companyName gstin companyAddress companyState companyStateCode companyPincode address arrivalDate arrivalTime departureDate departureTime pax _id")
    .sort({ createdAt: -1 })
    .lean();

  // Expand linked rooms into independent selectable entries so restaurant staff
  // can post an order to the exact room (304) rather than only the primary (301).
  // Each linked-room entry carries bookingId (real MongoDB ID) alongside a
  // synthetic _id string so the UI selection stays unique.
  const expanded = [];
  for (const b of bookings) {
    expanded.push(b);
    for (const lr of (b.linkedRooms || [])) {
      expanded.push({
        _id:               `${b._id}_linked_${lr._id}`,
        bookingId:         String(b._id),
        guestName:         b.guestName,
        phone:             b.phone,
        companyName:       b.companyName,
        gstin:             b.gstin,
        companyAddress:    b.companyAddress,
        companyState:      b.companyState,
        companyStateCode:  b.companyStateCode,
        companyPincode:    b.companyPincode,
        specialInstructions: b.specialInstructions,
        address:           b.address,
        arrivalDate:       b.arrivalDate,
        arrivalTime:       b.arrivalTime,
        departureDate:     b.departureDate,
        departureTime:     b.departureTime,
        pax:               b.pax,
        room:              lr,
        isLinkedRoom:      true,
        primaryRoomNumber: b.room?.roomNumber || '',
      });
    }
  }

  ok(res, { bookings: expanded });
});
