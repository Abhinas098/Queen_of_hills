const mongoose      = require("mongoose");
const path          = require("path");
const catchAsync    = require("../middlewares/catchAyncError");
const ErrorHandler  = require("../middlewares/errorHandler");

const HotelBooking            = require("../models/hotel/HotelBooking");
const HotelRoom               = require("../models/hotel/HotelRoom");
const HotelTransaction        = require("../models/hotel/HotelTransaction");
const HotelWalkInTransaction  = require("../models/hotel/HotelWalkInTransaction");
const HotelServiceType        = require("../models/hotel/HotelServiceType");
const BillSequence            = require("../models/BillSequence");
const PosTransaction          = require("../models/PosTransaction");
const Order                   = require("../models/Order");
const BanquetReservation      = require("../models/BanquetReservation");
const { buildFyLabel, joinDocNo, fyCounterId } = require("../utils/documentNumbering");
const { getCurrentBusinessDate, assertBusinessDateEditAllowed, isBusinessDateLocked } = require("../utils/businessDate");
const { istDayStart } = require("../utils/istDateRange");
const { withTenantTransaction }  = require("../utils/tenantTransaction");
const EinvoiceRecord = require("../models/EinvoiceRecord");
const { getProvider } = require("../utils/einvoiceProviders");
const { buildGenerateIrnPayload, EinvoiceValidationError, resolveSellerAddress } = require("../utils/einvoiceBuilder");
const { buildEinvoiceQrDataUri } = require("../utils/einvoiceQrImage");
const { buildEditSummary, buildCreateSummary } = require("../utils/editSummary");
const { assertContentEditAllowed, assertActionAllowed } = require("../utils/finalBillLock");
// Split-payment bundled-bill allocation (2026-10-29, All Billing Register Cash/Card gap fix) —
// same FIFO allocation already proven correct for Tally's Receipt Voucher. Used in
// getHotelTransactions below to attach each split+bundled checkout's own authoritative room-only
// cash/card/etc split (roomSplitAllocation), computed server-side from the FULL bundle regardless
// of whatever date range/filter the caller happens to be using — a client-side "subtract what's
// currently visible" approach was tried first and found to undercount whenever the bundled
// restaurant bills' own fetch was date-filtered narrower than the full bundle (confirmed live,
// SLGFOM/26/2237 — Cash+Card summed to MORE than the bill's own Total Amount).
const { allocateFifo, buildBundledBills, buildPaymentLegs } = require("../utils/paymentAllocation");

// Post-Print Bill Lockdown (2026-09-11, agent.md) — fields that remain editable by any role even
// once a bill's finalBillPrinted is true; anything else in the request body counts as a content
// edit, Company-Admin-only past that point. Shared by every Hotel edit endpoint below.
const HOTEL_RESETTLE_FIELDS = new Set([
  "paymentMethod", "splitPayments", "chequeDetails", "bankTransferDetails", "upiDetails", "cardDetails", "btcDetails",
  "businessDate", "businessDateChangeReason",
]);

// Edit Log (2026-09-11, agent.md; extended to HotelWalkInTransaction 2026-11-02) — same
// append-only pattern as Order.editLog/HotelBooking.editLog, reimplemented locally per this
// codebase's established per-file small-helper duplication convention. Used for
// HotelTransaction/BanquetReservation/HotelWalkInTransaction edits made from this controller
// (guest-info corrections in updateTransactionGuestInfo/updateWalkInGuestInfo and the Full Edit
// feature in updateTransactionFullBill/updateWalkInFullBill).
function pushEditLog(tx, req, source, summary) {
  tx.editLog = tx.editLog || [];
  tx.editLog.push({ at: new Date(), by: req.user?.name || "", source, summary });
}

// Shared field list for both HotelTransaction's and HotelWalkInTransaction's guest-info edits AND
// their own "Created" editLog dump (2026-11-02, user request) — same fields, so Edit Log's
// Version 1 and later Altered versions read consistently.
const HOTEL_GUEST_EDIT_FIELDS = [
  { key: "guestName", label: "Guest Name" },
  { key: "phone", label: "Phone" },
  { key: "companyName", label: "Company Name" },
  { key: "gstin", label: "GSTIN" },
  { key: "billingAddress", label: "Billing Address" },
  { key: "billingState", label: "Billing State" },
  { key: "billingStateCode", label: "Billing State Code" },
  { key: "billingPincode", label: "Billing Pincode" },
  { key: "businessDate", label: "Business Date" },
  { key: "paymentMethod", label: "Payment Method" },
];

function generateInvoiceNumber() {
  return `HTLINV-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
}

// Shared by getNextHotelBillNo, mergeBills, and splitSettle below — previously the same
// FY/sequence/prefix logic was hand-duplicated in all 3 places (brain.md §28). Prefix is
// per-tenant (numberingConfig.hotelBillPrefix, brain.md §28) — defaults to "HTL", the hardcoded
// value every tenant had before this was configurable.
async function nextHotelBillNo(tenant) {
  const now     = new Date();
  const month   = now.getMonth() + 1;
  const year    = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  // fyFormat (brain.md §28.6) — "full" ("26-27"), "short" ("26") or "none" (no year segment).
  const fyFormat = tenant?.numberingConfig?.fyFormat;
  const fyLabel = buildFyLabel(fyStart, fyFormat);
  const docId   = fyCounterId("htl", fyStart, fyFormat);
  const prefix  = String(tenant?.numberingConfig?.hotelBillPrefix || "").trim() || "HTL";

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return joinDocNo(prefix, fyLabel, String(doc.seq).padStart(3, "0"));
}

const ok = (res, data, statusCode = 200) =>
  res.status(statusCode).json({ success: true, ...data });

// POST /hotel/upload/guest-doc
exports.uploadGuestDoc = catchAsync(async (req, res) => {
  if (!req.file) throw new ErrorHandler("No file uploaded", 400);
  const url = `/uploads/hotel-docs/${req.file.filename}`;
  ok(res, { url, originalName: req.file.originalname });
});

// GET /hotel/billing/next-bill-no
exports.getNextHotelBillNo = catchAsync(async (req, res) => {
  const billNo = await nextHotelBillNo(req.tenant);
  ok(res, { billNo });
});

// POST /hotel/billing/bill-printed — fires when staff prints the Final Bill from
// HotelBillingDialog's Final Bill step, before the Payment step/actual settle (see brain.md §27).
// Sets the room-tile flag on the primary room + every linked room, and stores a resume snapshot
// on the booking so re-opening the dialog can skip straight to Payment instead of restarting the
// whole wizard (and, critically, without re-running the non-idempotent Item Check step).
exports.markHotelBillPrinted = catchAsync(async (req, res) => {
  const { bookingId } = req.body;
  if (!bookingId) throw new ErrorHandler("bookingId is required", 400);

  const booking = await HotelBooking.findById(bookingId);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  if (booking.status !== "checkedIn") throw new ErrorHandler("Booking is not checked in", 400);

  // Bill Generated Date (2026-10-29, user request) — fixed on the FIRST print only, read back off
  // the booking's own already-saved billDraft (server-side source of truth, never trusting
  // whatever the client happens to send) so a later reprint — even days later, even from a
  // different device/session — can never silently shift it. Same immutability principle billNo
  // already has just below.
  const billGeneratedDate = booking.billDraft?.billGeneratedDate || await getCurrentBusinessDate(req.tenant.tenantId);

  booking.billDraft = {
    billNo: String(req.body.billNo || "").trim(),
    billGeneratedDate,
    itemCheckSubmitted: Boolean(req.body.itemCheckSubmitted),
    discType: String(req.body.discType || "percent").trim(),
    discValue: Number(req.body.discValue) || 0,
    method: String(req.body.method || "cash").trim(),
    notes: String(req.body.notes || "").trim(),
    includeFood: Boolean(req.body.includeFood),
    includeBar: Boolean(req.body.includeBar),
    includeBanquet: Boolean(req.body.includeBanquet),
    includeOtherServices: req.body.includeOtherServices !== false,
    planSeparate: Boolean(req.body.planSeparate),
    savedAt: new Date(),
  };
  await booking.save({ validateBeforeSave: false });

  await HotelRoom.findByIdAndUpdate(booking.room, { billPrinted: true });
  if (booking.linkedRooms?.length) {
    await HotelRoom.updateMany({ _id: { $in: booking.linkedRooms } }, { $set: { billPrinted: true } });
  }

  ok(res, { booking });
});

// POST /hotel/billing/merge-bill-printed (Sinclairs point 35) — Merge Bill's own "Final Bill" print
// never set the room-tile `billPrinted` flag (only HotelBillingDialog's print did, via
// markHotelBillPrinted above), so after printing a merged bill the rooms still looked un-printed.
// Room-tile flag ONLY, on every room of every booking involved in the merge — deliberately does
// NOT write booking.billDraft (that is the single-room dialog's resume snapshot; writing it for a
// merge would make the single-bill dialog resume at Payment with a merge bill number). No money
// field is read or written. The flag is reset by mergeBills at settle, same as every other path.
exports.markHotelMergeBillPrinted = catchAsync(async (req, res) => {
  const bookingIds = Array.isArray(req.body.bookingIds) ? req.body.bookingIds.filter(Boolean) : [];
  if (!bookingIds.length) throw new ErrorHandler("bookingIds are required", 400);

  const bookings = await HotelBooking.find({ _id: { $in: bookingIds }, status: "checkedIn" }).select("room linkedRooms");
  const roomIds = bookings.flatMap((b) => [b.room, ...(b.linkedRooms || [])]).filter(Boolean);
  if (roomIds.length) await HotelRoom.updateMany({ _id: { $in: roomIds } }, { $set: { billPrinted: true } });

  ok(res, { marked: roomIds.length });
});

// PATCH /hotel/billing/bill-printed/clear — undo an accidental "Print Final Bill" click (2026-09-04,
// agent.md). Super Admin only (hotelMasterRoutes.js) since this is a manual override of a staff
// action, not a normal billing operation. Mirrors markHotelBillPrinted's own room + linkedRooms
// shape so a multi-room booking clears consistently on every room tile, not just the one clicked.
// Deliberately narrow: only the room-tile display flag is touched — booking.billDraft (the
// reserved bill number / resume snapshot) is left exactly as-is, same reasoning as
// clearTableBillPrinted's own comment on the restaurant side — it stays valid for when staff
// genuinely prints the bill for real, and must not be re-drawn.
exports.clearHotelBillPrinted = catchAsync(async (req, res) => {
  const { bookingId } = req.body;
  if (!bookingId) throw new ErrorHandler("bookingId is required", 400);

  const booking = await HotelBooking.findById(bookingId);
  if (!booking) throw new ErrorHandler("Booking not found", 404);

  await HotelRoom.findByIdAndUpdate(booking.room, { billPrinted: false });
  if (booking.linkedRooms?.length) {
    await HotelRoom.updateMany({ _id: { $in: booking.linkedRooms } }, { $set: { billPrinted: false } });
  }

  ok(res, { booking });
});

// Post-Print Bill Lockdown (2026-09-11, agent.md) — covers the case where a bill was settled
// without "Final Bill" ever being printed during checkout (finalBillPrinted still false), and is
// now being printed for the first time from the Billing Register. A one-way latch: never clears
// finalBillPrinted back to false. No stricter permission than viewing the register itself is
// needed here — printing isn't the restricted action, editing is.
exports.markFinalBillPrinted = catchAsync(async (req, res) => {
  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (!tx.finalBillPrinted) {
    tx.finalBillPrinted = true;
    tx.finalBillPrintedAt = new Date();
    // Edit Log (2026-11-02, user request) — last lifecycle milestone, logged once (the guard
    // above means this only ever fires the first time).
    tx.editLog = tx.editLog || [];
    tx.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: "Final Bill printed" });
    await tx.save();
  }
  ok(res, { transaction: tx });
});

exports.markWalkInFinalBillPrinted = catchAsync(async (req, res) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (!tx.finalBillPrinted) {
    tx.finalBillPrinted = true;
    tx.finalBillPrintedAt = new Date();
    tx.editLog = tx.editLog || [];
    tx.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: "Final Bill printed" });
    await tx.save();
  }
  ok(res, { transaction: tx });
});

// POST /hotel/billing/item-check-submitted (2026-08-12, brain.md §65 follow-up) — Item Check
// (HotelBillingDialog's step 1) performs a real, non-idempotent server mutation the moment staff
// click Next (inventory deduction + Other Services append, recordInventoryCheckoutUsageEntry/
// appendOtherServicesEntry) — but until now that fact was only saved to booking.billDraft once
// staff LATER clicked "Print Final Bill" (markHotelBillPrinted above). Closing/refreshing in
// between those two points reset itemCheckSubmitted back to false client-side, so reopening could
// silently re-run Item Check and double-deduct/double-append. This endpoint saves ONLY
// itemCheckSubmitted, deliberately leaving billDraft.savedAt untouched (still null until a real
// bill number is drawn) so HotelDashboard's resume logic can tell "item check done, bill not yet
// printed" (resume at step 2) apart from "bill fully printed" (resume at step 3) instead of
// conflating the two.
exports.markItemCheckSubmitted = catchAsync(async (req, res) => {
  const { bookingId } = req.body;
  if (!bookingId) throw new ErrorHandler("bookingId is required", 400);

  const booking = await HotelBooking.findById(bookingId);
  if (!booking) throw new ErrorHandler("Booking not found", 404);
  if (booking.status !== "checkedIn") throw new ErrorHandler("Booking is not checked in", 400);

  booking.billDraft = { ...(booking.billDraft?.toObject ? booking.billDraft.toObject() : booking.billDraft || {}), itemCheckSubmitted: true };
  await booking.save({ validateBeforeSave: false });

  ok(res, { booking });
});

// PATCH /hotel/billing/bookings/:id/split-bill-session (2026-08-12, brain.md §65 follow-up) —
// persists HotelSplitDialog's "Split Billing Within Room" in-progress session (payers config,
// drawn bill numbers, printed/paid status) onto the booking as it happens. Pass session: null to
// clear (done once the whole split settles, or when a stale session is detected on reopen).
exports.saveHotelSplitBillSession = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);

  booking.splitBillSession = req.body.session || null;
  await booking.save({ validateBeforeSave: false });

  // Keeps HotelRoom.splitBillPending (2026-08-13, agent.md) in sync with whichever direction this
  // save went — true for a real saved session, false for an explicit clear (stale-session reset
  // on reopen; the other clearing path, actual settlement, is handled at each checkout-completion
  // site below instead, same as billPrinted's own reset-site convention).
  const roomIds = [booking.room, ...(booking.linkedRooms || [])].filter(Boolean);
  if (roomIds.length) {
    await HotelRoom.updateMany({ _id: { $in: roomIds } }, { $set: { splitBillPending: !!req.body.session } });
  }

  ok(res, { booking });
});

// PATCH /hotel/billing/bookings/:id/merge-bill-session (2026-08-12, brain.md §65 follow-up) —
// same idea as saveHotelSplitBillSession above, for HotelMergeBillDialog (selected rooms/
// bookings, payment config, drawn bill number). Pass session: null to clear.
exports.saveHotelMergeBillSession = catchAsync(async (req, res) => {
  const booking = await HotelBooking.findById(req.params.id);
  if (!booking) throw new ErrorHandler("Booking not found", 404);

  booking.mergeBillSession = req.body.session || null;
  await booking.save({ validateBeforeSave: false });

  ok(res, { booking });
});

// POST /hotel/billing/settle
exports.settleHotelBill = catchAsync(async (req, res) => {
  const {
    bookingId, roomId, billNo,
    guestName, phone, companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode,
    roomNumber, roomCategory,
    arrivalDate, departureDate, nights,
    roomRate, roomCharges, foodPlanChargesTotal, extraCharges,
    subtotal, discountAmount, taxableValue, cgstAmount, sgstAmount, taxAmount,
    accom5Total, accom18Total, accomCgst5, accomCgst18,
    otherServicesTotal, servicesCgst, servicesSgst, svc5Total, svc18Total, svcCgst5, svcCgst18,
    totalAmount, roundOff, advancePaid, balanceDue, totalPaid,
    paymentMethod, splitPayments, chequeDetails, btcDetails, bankTransferDetails, upiDetails, cardDetails,
    advancePaymentMethod, advanceBankTransferDetails, advanceUpiDetails, advanceCardDetails,
    notes, isWhiteBill, whiteBillRemark,
    otherServicesPendingAmount,
    // Payment Date (2026-10-22, agent.md) — staff-confirmed date money was actually collected,
    // separate from "now" (when this request happens to be processed). Client omits it entirely
    // for BTC (see HotelBillingDialog.jsx) since nothing is collected yet.
    paymentDate,
  } = req.body;

  if (!bookingId || !roomId)
    throw new ErrorHandler("bookingId and roomId are required", 400);

  const booking = await HotelBooking.findById(bookingId).populate("foodPlan", "code");
  if (!booking) throw new ErrorHandler("Booking not found", 404);

  // Extra Bed / Food Plan name snapshot (2026-09-11, agent.md — real bug: reprinting a checked-out
  // bill showed no Extra Bed/Food Plan line at all, even though the original at-checkout print did).
  // Root cause: settleHotelBill never captured these onto the settled HotelTransaction — only the
  // separate, manually-triggered "Full Edit" (patchTransactionFullBillEntry below) ever computed
  // and saved them, so every bill checked out normally (the overwhelming majority) permanently lost
  // this breakdown from the moment of settlement, in the database, not just on screen. This model
  // has always been a flat, whole-stay snapshot, never per-period (HotelTransaction.js schema
  // comment) — same "primary period" single-bucket convention Full Edit's own
  // computeFinancialsFromBooking (client, HotelBilling.jsx) already established, so a later Full
  // Edit run recomputes to the same figure rather than silently disagreeing with what checkout saved.
  const ratePeriodsList = Array.isArray(booking.ratePeriods) ? booking.ratePeriods : [];
  const primaryExtraBedPeriod = ratePeriodsList.find((p) => p.extraBedEnabled) || ratePeriodsList[0] || {};
  const snapFoodPlanName = booking.foodPlan?.code || "";

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — deliberately NOT carried over from the
  // room's transient billPrinted flag. That flag is set by the routine "Final Bill" print step
  // most staff click before every checkout (before payment, so the guest can review the bill) —
  // using it here made virtually every bill lock down the moment it was settled, hiding e-invoice/
  // cancel for Manager far more broadly than intended. finalBillPrinted now starts false on every
  // settled bill and only ever becomes true via the separate "first reprint from the Billing
  // Register" trigger (markFinalBillPrinted) — a genuinely deliberate, rarer, post-settlement action.

  // Complimentary / White Bill — no payment collected. Gated by the same tenant toggle as
  // restaurant White Bill, and a reason is mandatory (server-enforced, not just a disabled
  // button). Every money field is forced to 0 below regardless of what the client computed,
  // so ManagerReport/DayEndReport/etc. that sum HotelTransaction amounts stay correct with no
  // per-report changes needed — mirrors the exact same reasoning used for the restaurant's
  // ₹0 White Bill rows in Billing Register.
  const whiteBill = isWhiteBill === true;
  if (whiteBill) {
    if (!req.tenant?.whiteBillEnabled) throw new ErrorHandler("White Bill is not enabled for this property", 403);
    if (!String(whiteBillRemark || "").trim()) throw new ErrorHandler("A reason is required for White Bill", 400);
  }

  const isGstRegistered = !!(req.tenant?.gstRegistered);
  const finalCgst = whiteBill ? 0 : (isGstRegistered ? (Number(cgstAmount) || 0) : 0);
  const finalSgst = whiteBill ? 0 : (isGstRegistered ? (Number(sgstAmount) || 0) : 0);
  const finalTax  = finalCgst + finalSgst;

  const VALID_PM = ["cash", "card", "upi", "wallet", "cheque", "btc", "banktransfer", "split", "hoadvance"];
  const pm = VALID_PM.includes(paymentMethod) ? paymentMethod : "cash";
  // HO Advance (2026-08-11) treated identically to BTC below — a deferred tag, nothing actually
  // collected yet, same "settlement_pending" / "don't mark linked bills settled" consequences.
  const isBtc = !whiteBill && (pm === "btc" || pm === "hoadvance");
  const businessDate = await getCurrentBusinessDate(req.tenant.tenantId);
  // Bill Generated Date (2026-10-29, user request) — carried over from booking.billDraft (set once,
  // immutably, by markHotelBillPrinted's first print) onto the settled record. Falls back to this
  // same businessDate only when the bill was settled without ever printing Final Bill first (no
  // billDraft.billGeneratedDate to carry over) — businessDate itself is completely unchanged by this.
  const billGeneratedDate = booking.billDraft?.billGeneratedDate || businessDate;

  // Payment Date override (2026-10-22, agent.md) — when provided (never sent for BTC/white-bill,
  // where nothing's actually collected yet), this is the staff-confirmed ACTUAL collection date,
  // which should be what Tally's Sales Voucher paymentDate reports (tallyHotelController.js's
  // mapHotelSale reads this straight off paidAt for every non-settlement_pending bill). Left
  // undefined otherwise so the schema's own Date.now() default applies unchanged — `undefined`
  // (not omitting the key) is still treated as "no value" by Mongoose, defaults still apply.
  const paidAtOverride = (!isBtc && !whiteBill && paymentDate) ? istDayStart(String(paymentDate)) : undefined;

  // Read once, used both to store as "pending" below (BTC/HO-Advance) and to mark settled
  // immediately further down (everything else) — see the pendingRestaurantBillIds/etc. schema
  // comment (HotelTransaction.js) for why storing these was necessary at all.
  const restaurantBillIds   = Array.isArray(req.body.restaurantBillIds)   ? req.body.restaurantBillIds   : [];
  const banquetBillIds      = Array.isArray(req.body.banquetBillIds)      ? req.body.banquetBillIds      : [];
  const otherServiceBillIds = Array.isArray(req.body.otherServiceBillIds) ? req.body.otherServiceBillIds : [];

  // Never save a bill without a number (2026-10-23) — the client's bill-number fetch can fail on a
  // network drop and it used to settle anyway with an empty billNo (confirmed live: Sinclairs Room
  // 309, 15 Oct, saved with no number, Tally got the internal HTLINV id instead). Same fallback
  // mergeBills already has: draw from the same sequence here when the client sent none.
  const finalBillNo = String(billNo || "").trim() || await nextHotelBillNo(req.tenant);

  const transaction = await HotelTransaction.create({
    booking: bookingId, room: roomId,
    invoiceNumber: generateInvoiceNumber(),
    billNo: finalBillNo,
    businessDate,
    billGeneratedDate,
    paidAt: paidAtOverride,
    guestName: String(guestName || "").trim(),
    phone: String(phone || "").trim(),
    companyName: String(companyName || "").trim(),
    gstin: String(gstin || "").trim(),
    // State/Address/Pincode (2026-09-19, agent.md, explicit request: "these details are not
    // appearing when the corresponding bill is edited from the Billing Register") — this create
    // call never read these off req.body at all, and the client never sent them either, so the
    // field stayed blank on every settled bill regardless of what was entered at Room Booking.
    // Falls back to the booking's own companyAddress/State/StateCode/Pincode (populated from
    // GSTIN lookup or manual entry at booking time) — same fallback the e-invoice generation code
    // already uses at read-time (updateTransactionGuestInfo above), now captured at the source
    // instead of patched around downstream. Client-sent value (if ever provided) still wins.
    billingAddress:   String(billingAddress   || booking.companyAddress   || "").trim(),
    billingState:     String(billingState     || booking.companyState     || "").trim(),
    billingStateCode: String(billingStateCode || booking.companyStateCode || "").trim(),
    billingPincode:   String(billingPincode   || booking.companyPincode   || "").trim(),
    roomNumber: String(roomNumber || "").trim(),
    roomCategory: String(roomCategory || "").trim(),
    arrivalDate, departureDate,
    nights: Number(nights) || 1,
    roomRate: whiteBill ? 0 : (Number(roomRate) || 0),
    roomCharges: whiteBill ? 0 : (Number(roomCharges) || 0),
    planCharges: whiteBill ? 0 : (Number(foodPlanChargesTotal) || 0),
    foodPlanName: whiteBill ? "" : snapFoodPlanName,
    extraBedEnabled:  whiteBill ? false : !!primaryExtraBedPeriod.extraBedEnabled,
    extraBedQty:      whiteBill ? 0     : (Number(primaryExtraBedPeriod.extraBedQty)      || 0),
    extraBedRate:     whiteBill ? 0     : (Number(primaryExtraBedPeriod.extraBedRate)     || 0),
    extraBedDiscount: whiteBill ? 0     : (Number(primaryExtraBedPeriod.extraBedDiscount) || 0),
    extraBedAmount:   whiteBill ? 0     : ratePeriodsList.filter((p) => p.extraBedEnabled).reduce((s, p) => s + (Number(p.extraBedAmount) || 0), 0),
    // serviceName preserved alongside description (2026-08-17) — dueOtherServiceBills-derived
    // entries (HotelBillingDialog.jsx) only ever set serviceName, never description; dropping it
    // here (as this used to) meant a settled bill's later REPRINT showed a bare 'Service' fallback
    // even though the live Make Bill preview showed the real name correctly.
    extraCharges: whiteBill ? [] : (Array.isArray(extraCharges) ? extraCharges.map((e) => ({ serviceName: String(e.serviceName || ""), description: String(e.description || ""), amount: Number(e.amount) || 0, serviceDate: e.serviceDate || null })) : []),
    subtotal: whiteBill ? 0 : (Number(subtotal) || 0),
    discountAmount: whiteBill ? 0 : (Number(discountAmount) || 0),
    taxableValue: whiteBill ? 0 : (Number(taxableValue) || 0),
    cgstAmount: finalCgst,
    sgstAmount: finalSgst,
    taxAmount: finalTax,
    accom5Total:  whiteBill ? 0 : (Number(accom5Total)  || 0),
    accom18Total: whiteBill ? 0 : (Number(accom18Total) || 0),
    accomCgst5:   whiteBill ? 0 : (isGstRegistered ? (Number(accomCgst5)  || 0) : 0),
    accomCgst18:  whiteBill ? 0 : (isGstRegistered ? (Number(accomCgst18) || 0) : 0),
    otherServicesTotal: whiteBill ? 0 : (Number(otherServicesTotal) || 0),
    servicesCgst: whiteBill ? 0 : (isGstRegistered ? (Number(servicesCgst) || 0) : 0),
    servicesSgst: whiteBill ? 0 : (isGstRegistered ? (Number(servicesSgst) || 0) : 0),
    svc5Total:    whiteBill ? 0 : (Number(svc5Total)  || 0),
    svc18Total:   whiteBill ? 0 : (Number(svc18Total) || 0),
    svcCgst5:     whiteBill ? 0 : (isGstRegistered ? (Number(svcCgst5)  || 0) : 0),
    svcCgst18:    whiteBill ? 0 : (isGstRegistered ? (Number(svcCgst18) || 0) : 0),
    totalAmount: whiteBill ? 0 : (Number(totalAmount) || 0),
    roundOff: whiteBill ? 0 : (Number(roundOff) || 0),
    advancePaid: whiteBill ? 0 : (Number(advancePaid) || 0),
    advancePaymentMethod: whiteBill ? '' : String(advancePaymentMethod || ''),
    advanceBankTransferDetails: whiteBill ? {} : (advanceBankTransferDetails || {}),
    advanceUpiDetails:  whiteBill ? {} : (advanceUpiDetails  || {}),
    advanceCardDetails: whiteBill ? {} : (advanceCardDetails || {}),
    balanceDue: whiteBill ? 0 : (Number(balanceDue) || 0),
    totalPaid: whiteBill ? 0 : (Number(totalPaid) || 0),
    paymentMethod: pm,
    splitPayments: whiteBill ? [] : (Array.isArray(splitPayments) ? splitPayments : []),
    chequeDetails: chequeDetails || {},
    btcDetails: btcDetails || {},
    bankTransferDetails: whiteBill ? {} : (bankTransferDetails || {}),
    upiDetails:  whiteBill ? {} : (upiDetails  || {}),
    cardDetails: whiteBill ? {} : (cardDetails || {}),
    status: isBtc ? "settlement_pending" : "paid",
    settledBy: req.user?._id || null,
    notes: String(notes || "").trim(),
    isWhiteBill: whiteBill,
    whiteBillRemark: whiteBill ? String(whiteBillRemark).trim() : "",
    // Other Services excluded at checkout — not for White Bill, same reasoning as everything
    // else forced to 0 there (nothing was actually charged, so nothing is "pending" either).
    otherServicesPendingAmount: whiteBill ? 0 : Math.max(0, Number(otherServicesPendingAmount) || 0),
    otherServicesSettled: whiteBill ? true : !(Number(otherServicesPendingAmount) > 0),
    // Recorded ONLY when deferred (isBtc) — these are the bills settleHotelTransaction (BTC → paid)
    // must go back and mark settled once this bill is actually collected. Not recorded otherwise:
    // the immediate mark-settled block right below already handles the non-deferred case, and an
    // already-settled bill has nothing left "pending" to remember.
    pendingRestaurantBillIds:   isBtc ? restaurantBillIds   : [],
    pendingBanquetBillIds:      isBtc ? banquetBillIds      : [],
    pendingOtherServiceBillIds: isBtc ? otherServiceBillIds : [],
    // Permanent record regardless of isBtc/whiteBill — see HotelTransaction.js schema comment.
    restaurantBillIds,
    banquetBillIds,
    otherServiceBillIds,
    // Edit Log (2026-11-02, user request) — full lifecycle trail starting at checkout/creation,
    // not just later corrections. Same "first entry = who created it" convention as
    // Order.editLog/PosTransaction.editLog.
    editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: buildCreateSummary({
      guestName: String(guestName || "").trim(),
      phone: String(phone || "").trim(),
      companyName: String(companyName || "").trim(),
      gstin: String(gstin || "").trim(),
      billingAddress:   String(billingAddress   || booking.companyAddress   || "").trim(),
      billingState:     String(billingState     || booking.companyState     || "").trim(),
      billingStateCode: String(billingStateCode || booking.companyStateCode || "").trim(),
      billingPincode:   String(billingPincode   || booking.companyPincode   || "").trim(),
      businessDate,
      paymentMethod: pm,
    }, HOTEL_GUEST_EDIT_FIELDS) }],
  });

  // After payment: booking → checkedOut, primary room + all linked rooms → dirty.
  // Always use booking.room (the primary) so settling via a linked roomId still
  // marks the primary dirty rather than leaving it "occupied" after checkout.
  // Atomic (2026-08-14, agent.md §12) — a live incident the same session left a linked room
  // stuck "occupied" after its booking had already completed checkedOut, because this
  // linked-room updateMany ran as a separate, unprotected write after the primary room's own
  // update and never landed. withTenantTransaction guarantees the booking and every room move
  // together or not at all.
  await withTenantTransaction(req, async (session) => {
    await HotelBooking.findByIdAndUpdate(bookingId, { status: "checkedOut", billDraft: null, splitBillSession: null, mergeBillSession: null }, { session });
    await HotelRoom.findByIdAndUpdate(booking.room, { status: "dirty", billPrinted: false, splitBillPending: false }, { session });
    if (booking.linkedRooms?.length) {
      await HotelRoom.updateMany({ _id: { $in: booking.linkedRooms } }, { $set: { status: "dirty", billPrinted: false, splitBillPending: false } }, { session });
    }
  });

  // If restaurant bills were included in this hotel bill, mark them settled — not for White
  // Bill, same as BTC: nothing was actually paid, so those bills stay unsettled/collectable
  // (BTC's own copy is instead stored above as pendingRestaurantBillIds, for
  // settleHotelTransaction to mark settled later once this bill is actually paid).
  if (restaurantBillIds.length && !isBtc && !whiteBill) {
    await PosTransaction.updateMany(
      { _id: { $in: restaurantBillIds }, hotelBookingId: bookingId },
      { $set: { settledViaHotel: true, roomSettledAt: paidAtOverride || new Date() }, $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "system", summary: "Settled via Hotel Checkout" } } }
    );
  }

  // Same convention for banquet functions posted to this room (agent.md — mirrors the
  // restaurant post-to-room pattern above).
  if (banquetBillIds.length && !isBtc && !whiteBill) {
    await BanquetReservation.updateMany(
      { _id: { $in: banquetBillIds }, billHotelBookingId: bookingId },
      { $set: { billSettledViaHotel: true } }
    );
  }

  // Individually-billed Other Services (2026-07-10) switched ON at checkout — mark those specific
  // due bills settled, same convention as restaurant/banquet above. Excluded ones are left alone
  // (postToRoom/settled untouched), still collectable later from Master/Billing's Other Services tab.
  // paymentMethod: "btc" match added 2026-08-12 (brain.md §68) — a room-tied Other Services bill
  // left as BTC must settle at checkout the same way a postToRoom one does; without this the
  // client-sent id would be silently rejected by this filter and the bill would stay unsettled
  // even though checkout had just completed.
  if (otherServiceBillIds.length && !isBtc && !whiteBill) {
    await HotelWalkInTransaction.updateMany(
      { _id: { $in: otherServiceBillIds }, hotelBookingId: bookingId, $or: [{ postToRoom: true }, { paymentMethod: "btc" }], settled: false },
      // Aggregation-pipeline update (updatePipeline: true, Mongoose 9 requirement for an array
      // update — same pattern as backfillBusinessDate.js) — needed so totalPaid: "$totalAmount"
      // can reference each document's own field. Found via Tally sync testing (2026-08-18) against
      // live softynex-demo data: this sweep set settled:true/settledMethod/settledAt but NEVER
      // totalPaid, unlike the single-bill settleOtherServiceBill endpoint which correctly does
      // `tx.totalPaid = tx.totalAmount`. A bill settled this way showed settled:true with
      // totalPaid stuck at its creation-time 0 forever — invisible in any report/API reading
      // totalPaid (including this session's own Tally hotel/other-services endpoint).
      [{ $set: { settled: true, settledMethod: pm, settledAt: new Date(), totalPaid: "$totalAmount",
        // Split Payment leg breakdown (fix, 2026-08-17) — pm alone told the register THAT a swept-in
        // bill was paid as part of a split checkout, but never copied the actual legs, so Billing
        // Register's Cash/Card/UPI + Payment Details columns showed blank for these bills even
        // though the parent checkout's split was fully captured. Same combined-checkout legs on
        // every swept bill (not proportioned) — there's no per-bill split to itemize, only the one
        // the whole checkout was paid with.
        ...(pm === "split" && { splitPayments: Array.isArray(splitPayments) ? splitPayments : [] }) } }],
      { updatePipeline: true }
    );
  }

  ok(res, { transaction }, 201);
});

// PATCH /hotel/billing/transactions/:id/settle  — convert BTC to a real payment
exports.settleHotelTransaction = catchAsync(async (req, res) => {
  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (tx.status !== "settlement_pending")
    throw new ErrorHandler("Transaction is not in settlement-pending state", 400);

  const VALID = ["cash", "card", "upi", "cheque", "banktransfer", "split"];
  const pm = String(req.body.paymentMethod || "").toLowerCase();
  if (!VALID.includes(pm)) throw new ErrorHandler("Invalid payment method for settlement", 400);

  // Payment reference capture (2026-07-17) — same required/optional convention as every other
  // settle/checkout flow: Bank Transfer's pair is required, UPI/Card are optional.
  if (pm === "banktransfer") {
    const bd = req.body.bankTransferDetails || {};
    if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for bank transfer payment", 400);
    if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for bank transfer payment", 400);
    tx.bankTransferDetails = { bankName: String(bd.bankName).trim(), utrId: String(bd.utrId).trim() };
  }
  if (pm === "upi" && req.body.upiDetails) {
    tx.upiDetails = { transactionId: String(req.body.upiDetails.transactionId || "").trim(), app: String(req.body.upiDetails.app || "").trim() };
  }
  if (pm === "card" && req.body.cardDetails) {
    tx.cardDetails = { cardNo: String(req.body.cardDetails.cardNo || "").trim(), utrId: String(req.body.cardDetails.utrId || "").trim() };
  }

  // Split Payment as a re-settlement option (2026-08-08). BTC/HO Advance added as legs
  // 2026-08-13, agent.md — this bill is already btc/hoadvance-tagged from the original checkout
  // (that's why it reached settlement_pending at all), so "part of it is still owed via BTC /
  // still an HO advance draw" is a legitimate partial settlement, not a contradiction. No extra
  // contact-info validation needed for a BTC leg here — tx.btcDetails was already captured at
  // checkout (settleHotelBill/mergeBills/splitSettle), unlike the whole-bill Re-Settle correction
  // flow (updateTransactionGuestInfo) which can hit a bill that was never BTC-tagged before.
  if (pm === "split") {
    const SETTLE_LEG_PM = ["cash", "card", "upi", "banktransfer", "btc", "hoadvance"];
    const legs = (Array.isArray(req.body.splitPayments) ? req.body.splitPayments : []).map((p) => ({
      method: String(p.method || "").toLowerCase(),
      amount: Number(p.amount) || 0,
      bankName: String(p.bankName || "").trim(),
      utrId:    String(p.utrId || "").trim(),
      upiTransactionId: String(p.upiTransactionId || "").trim(),
      upiApp:           String(p.upiApp || "").trim(),
      cardNo:           String(p.cardNo || "").trim(),
      cardUtrId:        String(p.cardUtrId || "").trim(),
    }));
    if (legs.length < 2) throw new ErrorHandler("Split settlement needs at least 2 payment methods", 400);
    if (legs.some((p) => !SETTLE_LEG_PM.includes(p.method) || p.amount <= 0)) {
      throw new ErrorHandler("Invalid split payment leg", 400);
    }
    // Same requirement as the single-method path above (bankName+utrId mandatory) — a banktransfer
    // leg previously slipped through with no reference captured at all. UPI/Card legs stay
    // optional, matching the single-method convention.
    if (legs.some((p) => p.method === "banktransfer" && (!p.bankName || !p.utrId))) {
      throw new ErrorHandler("Bank Name and UTR ID are required for a Bank Transfer split leg", 400);
    }
    const legTotal = legs.reduce((s, p) => s + p.amount, 0);
    const pendingAmount = Number(tx.totalPaid) || 0;
    if (Math.abs(legTotal - pendingAmount) > 1) {
      throw new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the pending amount (₹${pendingAmount.toFixed(2)})`, 400);
    }
    tx.splitPayments = legs;
  }

  // Payment Date (2026-10-22, agent.md) — staff-confirmed date this BTC bill was ACTUALLY
  // collected, same reasoning as every other paymentDate addition this session: the settle
  // request's own timestamp isn't reliable (staff may be settling a day or more after the guest
  // actually paid). Falls back to "now" when not provided (old callers).
  const settledNow = req.body.paymentDate ? istDayStart(String(req.body.paymentDate)) : new Date();
  tx.paymentMethod = pm;
  tx.status        = "paid";
  // balanceDue (2026-10-22, agent.md bug fix) — was never cleared here. balanceDue is stamped at
  // original BTC checkout (settleHotelBill/mergeBills, "btc/hoadvance ? balanceDue : 0") to the
  // FULL amount still owed, but this endpoint — the one place that amount actually gets collected
  // — never reset it back to 0 afterward. Every report/register that reads the stored balanceDue
  // field directly (not re-derived from status) kept showing the bill as still owing its original
  // due amount forever, even after Settle BTC Payment marked it status:"paid"/CASH. Confirmed live:
  // SLGFOM/26/2124 — status paid, CASH, yet balanceDue still showed ₹3,150. This endpoint only
  // ever does a FULL settlement of whatever was pending (no partial-amount input in the dialog),
  // so 0 is always correct here, same as settleHotelBill's own `isBtc ? ... : 0` convention.
  tx.balanceDue    = 0;
  // paidAt/businessDate are the BILL date — deliberately left untouched (fixed 2026-08-21). This
  // used to re-stamp both to "now" here, silently moving an already-recognized BTC sale from the
  // day it was actually billed to whatever day it happened to get collected — wrong for Tally's
  // Sales Voucher date and for Billing Register/Day End/Manager Report's date bucketing alike (the
  // sale would vanish from its real date and reappear under the settlement date instead). Mirrors
  // posController.settleTransaction (restaurant), which never touches paidAt/businessDate for
  // exactly this reason — see that function's own comment. settledFromPendingAt below is the
  // correct, separate field for "when was this actually collected" (Tally's Receipt Voucher, and
  // any future "recently settled" view, should read that instead of paidAt).
  tx.settledFromPendingAt = settledNow;
  // Every call here is a genuine payment-collection event (BTC settled later) — overwrite
  // settledBy so Hotel Billing's "Received By" reflects whoever actually collected the money,
  // not whoever originally rang up the bill as BTC (mirrors posController.settleTransaction).
  tx.settledBy     = req.user?._id || null;

  // Deferred restaurant/banquet/other-service bills, finally collectable now (2026-08-14) — the
  // original checkout (settleHotelBill/mergeBills/splitSettle) deliberately left these bills
  // unsettled while this hotel bill itself was still BTC/HO-Advance-pending, and recorded WHICH
  // ones here for exactly this moment. Confirmed production gap this was fixing: a restaurant
  // Post-to-Room bill stayed permanently "Due" even after its parent BTC hotel bill was fully
  // collected, because nothing before this ever came back to mark it. Captured before clearing
  // tx's own copies so the actual updates below use the pre-clear values.
  const pendingRestaurantBillIds   = tx.pendingRestaurantBillIds   || [];
  const pendingBanquetBillIds      = tx.pendingBanquetBillIds      || [];
  const pendingOtherServiceBillIds = tx.pendingOtherServiceBillIds || [];
  tx.pendingRestaurantBillIds   = [];
  tx.pendingBanquetBillIds      = [];
  tx.pendingOtherServiceBillIds = [];

  // Edit Log (2026-11-02, user request) — a pending (BTC) bill actually being collected is a
  // lifecycle event, not a correction.
  tx.editLog = tx.editLog || [];
  tx.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: `Settled via ${pm.toUpperCase()}` });

  await tx.save();

  if (pendingRestaurantBillIds.length) {
    await PosTransaction.updateMany(
      { _id: { $in: pendingRestaurantBillIds }, hotelBookingId: tx.booking },
      { $set: { settledViaHotel: true, roomSettledAt: settledNow }, $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "system", summary: "Settled via Hotel Checkout" } } }
    );
  }
  if (pendingBanquetBillIds.length) {
    await BanquetReservation.updateMany(
      { _id: { $in: pendingBanquetBillIds }, billHotelBookingId: tx.booking },
      { $set: { billSettledViaHotel: true } }
    );
  }
  if (pendingOtherServiceBillIds.length) {
    await HotelWalkInTransaction.updateMany(
      { _id: { $in: pendingOtherServiceBillIds }, hotelBookingId: tx.booking, $or: [{ postToRoom: true }, { paymentMethod: "btc" }], settled: false },
      // Split Payment leg breakdown (fix, 2026-08-17) — same gap as settleHotelBill's identical
      // sweep above: tx.splitPayments was already captured on this settlement itself (line ~396),
      // just never copied onto the deferred bills it also closes out. totalPaid: "$totalAmount"
      // (2026-08-18, same fix as settleHotelBill/mergeBills' identical sweeps, found via Tally
      // sync testing) — aggregation-pipeline update, needs updatePipeline: true (Mongoose 9).
      [{ $set: { settled: true, settledMethod: pm, settledAt: new Date(), totalPaid: "$totalAmount",
        ...(pm === "split" && { splitPayments: tx.splitPayments || [] }) } }],
      { updatePipeline: true }
    );
  }
  // Populated so the print-after-settle flow (HotelBilling.jsx) can show Floor/Bed Type — see
  // getHotelTransactions for the same populate and its rationale.
  await tx.populate({ path: 'room', select: 'floor bedType', populate: [
    { path: 'floor', select: 'floorName' },
    { path: 'bedType', select: 'name' },
  ] });
  ok(res, { transaction: tx });
});

// Delete Bill (2026-08-22, agent.md) — mirrors posController.voidTransaction's convention exactly
// (mandatory reason, voidedBy/voidedAt audit trail). Unlike Restaurant, Hotel's actual
// visibility-gate is the pre-existing `active` boolean (already filtered by getHotelTransactions
// and every tallyHotelController export below) — status:"void" is set alongside it purely as
// defense-in-depth for any query that filters by status instead of active. Deliberately does NOT
// touch the underlying HotelBooking/Room — same "financial cancellation only" scope as Restaurant's
// void. Does NOT clear/adjust restaurantBillIds/banquetBillIds/otherServiceBillIds on other bundled
// records if this was a merged/split bill — the client-side confirmation dialog is responsible for
// warning the Super Admin before this is called on a bill with any of those non-empty.
exports.voidHotelTransaction = catchAsync(async (req, res) => {
  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx || !tx.active) throw new ErrorHandler("Transaction not found", 404);
  // Security Access point 5 (agent.md, 2026-08-28) — a bill with a filed GST e-invoice (IRN)
  // cannot be deleted while it's still cancellable (same 24h NIC window cancelEinvoice enforces,
  // checked the same way — EinvoiceRecord.generatedAt, a real Date we set ourselves; NOT
  // tx.einvoiceAckDate, which is NIC's raw ack-date STRING in an unparseable dd/MM/yyyy-style
  // format, not safe to feed into `new Date()`). Cancel the IRN first. Once that window has
  // passed, cancelEinvoice itself refuses (NIC no longer allows it) and Delete Bill is
  // deliberately still the fallback (pre-existing design — see EINVOICE_CANCEL_WINDOW_MS's own
  // comment below), so it's allowed through past 24h.
  if (tx.einvoiceStatus === "generated" && tx.irn) {
    const record = await EinvoiceRecord.findOne({ module: "hotel", sourceId: tx._id, irn: tx.irn, status: "generated" });
    if (record && Date.now() - new Date(record.generatedAt).getTime() <= EINVOICE_CANCEL_WINDOW_MS) {
      throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be cancelled here. Cancel the e-invoice first.", 400);
    }
  }

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — cancelling a printed bill is Company-Admin-
  // only, regardless of what the "bill-cancel-access" catalog grants another role.
  assertActionAllowed(tx, req, "cancel this bill");

  const reason = String(req.body.reason || "").trim();
  if (!reason) throw new ErrorHandler("A reason is required to cancel this bill", 400);

  tx.active = false;
  tx.status = "void";
  tx.voidReason = reason;
  tx.voidedBy = req.user?._id || null;
  tx.voidedAt = new Date();
  // Edit Log (2026-11-03, user request — "whos settled this bill... understand all history need
  // in edit log") — voiding was a real gap: it mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `Bill voided — ${reason}`);
  await tx.save();

  const populated = await HotelTransaction.findById(tx._id).populate("voidedBy", "name email phone");
  ok(res, { transaction: populated });
});

// Two fully independent credential sets live on cfg.sandbox/cfg.production (2026-09-07) — only
// whichever one cfg.environment currently selects is ever used, so switching environments never
// needs re-entering the other set's Client ID/Secret/GSTIN.
// ipAddress (2026-09-08) — captured LIVE from whichever PC/browser is actually clicking Generate/
// Cancel right now, not the static Super Admin field (kept on the schema only as a last-resort
// fallback if req.ip is somehow empty). Every front-desk PC has its own IP, and Whitebooks/NIC's
// ip_address header is meant to reflect the real caller, not one fixed value typed in once.
// req.ip already resolves correctly through one reverse-proxy hop — app.js sets `trust proxy: 1`.
function credentialsFromEinvoiceConfig(cfg, req) {
  const active = cfg[cfg.environment] || {};
  return {
    environment: cfg.environment, clientId: active.clientId, clientSecret: active.clientSecret,
    username: active.username, password: active.password, gstin: active.gstin, email: active.email,
    ipAddress: req.ip || req.connection?.remoteAddress || active.ipAddress || "",
  };
}

// GST e-invoice (IRN) generation (2026-08-23, agent.md) — same manual, per-bill trigger convention
// as posController.generateEinvoice (Restaurant). Only ever applies to a B2B bill (buyer GSTIN
// captured). This invoices ONLY the accommodation portion (fixed SAC 996311, slab-bucketed
// accom5Total/accom18Total) — deliberately, not a limitation. Other Services bundled into the same
// checkout is its own separate bill with its own bill number (HotelWalkInTransaction, e.g.
// "SLGMIS/26/001") exactly like a room-posted Restaurant bill is — each already gets e-invoiced
// independently under its own number via its own endpoint (generateWalkInEinvoice below /
// posController.generateEinvoice), same as how they're already separate Sales Vouchers in Tally
// (brain.md §112/§113). Previously this refused to e-invoice the room portion AT ALL whenever any
// Other Services amount existed on the same combined printed bill — even though the room's own
// items/totals never referenced Other Services either way — user confirmed 2026-08-23 (brain.md
// §118) that each bill type keeping its own independent invoice, not merging into one multi-SAC
// document, is the intended design; the old block was simply removed, not replaced with anything.
exports.generateEinvoice = catchAsync(async (req, res) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    throw new ErrorHandler("E-invoice is not enabled for this company — turn it on in Super Admin first", 400);
  }

  // Credential re-entry gate (2026-09-07) — see posController.generateEinvoice's identical
  // comment for the full reasoning. Verified server-side against the active environment's own
  // stored Username/Password; never trust a client-side-only check for this.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    throw new ErrorHandler("Incorrect e-invoice User ID or Password", 401);
  }

  const tx = await HotelTransaction.findById(req.params.id)
    .populate("booking", "companyAddress companyState companyStateCode companyPincode");
  if (!tx || !tx.active) throw new ErrorHandler("Transaction not found", 404);
  if (tx.status === "void") throw new ErrorHandler("Cannot generate an e-invoice for a voided bill", 400);
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill", 400);
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — generating an e-invoice for an already-
  // printed bill is Company-Admin-only, tightening past this route's default SUPER_ADMIN+MANAGER.
  assertActionAllowed(tx, req, "generate an e-invoice for this bill");

  const buyerGstin = String(tx.gstin || "").trim();
  if (!buyerGstin) {
    throw new ErrorHandler("This bill has no customer GSTIN — e-invoice only applies to a B2B (GSTIN) bill", 400);
  }
  if (!tx.companyName?.trim()) throw new ErrorHandler("This bill has no company name set", 400);

  // tx's own billingState/etc (2026-08-23, agent.md) take priority — editable directly from
  // HotelBilling.jsx's Edit dialog even on an already-checked-out bill, unlike the booking's own
  // companyState/etc, which are only reachable pre-checkout. Falls back to the booking's fields
  // for a bill settled before this fix existed, whose booking was already correctly configured.
  const booking = tx.booking && typeof tx.booking === "object" ? tx.booking : null;
  const billingAddress   = tx.billingAddress   || booking?.companyAddress   || "";
  const billingState     = tx.billingState     || booking?.companyState     || "";
  const billingStateCode = tx.billingStateCode || booking?.companyStateCode || "";
  const billingPincode   = tx.billingPincode   || booking?.companyPincode   || "";
  if (!billingState || !billingStateCode || !billingPincode) {
    throw new ErrorHandler("This bill is missing the company's State/State Code/PIN — add them via Edit first", 400);
  }

  const print = req.tenant.printConfig || {};
  if (!print.gstin || !print.stateCode || !print.pin || !print.address || !print.city) {
    throw new ErrorHandler("This company's GST details are incomplete in Super Admin → Receipt Header", 400);
  }

  // Fixed accommodation SAC (HotelServiceType.js's own comment: "the room's generic accommodation
  // SAC (996311)") — one line per non-zero GST slab, built from the aggregate slab totals already
  // persisted on HotelTransaction (no per-night item-level detail exists to break this down
  // further, and none is needed — NIC accepts an aggregate line same as any other line item).
  const ACCOMMODATION_SAC = "996311";
  const items = [];
  const accom5 = Number(tx.accom5Total) || 0;
  const accom18 = Number(tx.accom18Total) || 0;
  const cgst5 = Number(tx.accomCgst5) || 0;
  const cgst18 = Number(tx.accomCgst18) || 0;
  if (accom5 > 0) {
    items.push({
      description: "Room Accommodation", hsnCode: ACCOMMODATION_SAC, isService: true,
      qty: 1, unit: "OTH", unitPrice: accom5, totalAmount: accom5, discount: 0,
      taxableValue: accom5, gstRate: 5, cgstAmount: cgst5, sgstAmount: cgst5, igstAmount: 0,
      totalItemValue: +(accom5 + cgst5 * 2).toFixed(2),
    });
  }
  if (accom18 > 0) {
    items.push({
      description: "Room Accommodation", hsnCode: ACCOMMODATION_SAC, isService: true,
      qty: 1, unit: "OTH", unitPrice: accom18, totalAmount: accom18, discount: 0,
      taxableValue: accom18, gstRate: 18, cgstAmount: cgst18, sgstAmount: cgst18, igstAmount: 0,
      totalItemValue: +(accom18 + cgst18 * 2).toFixed(2),
    });
  }
  if (!items.length) throw new ErrorHandler("This bill has no GST-taxable accommodation charge to e-invoice", 400);

  const credentials = credentialsFromEinvoiceConfig(cfg, req);

  // Best-effort buyer city (2026-08-23) — same convention as posController.generateEinvoice: no
  // dedicated "buyer city" field exists anywhere in this app, so try the same Whitebooks account's
  // GSTN lookup first and fall back to a guess from the free-typed address on any failure.
  let buyerCity = (String(billingAddress).split(",").map((s) => s.trim()).filter(Boolean).pop()) || billingState || "";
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
  // 2026-08-23 on a live test bill). Stcd is derived from credentials.gstin's own prefix rather
  // than printConfig.stateCode so the two can never drift apart.
  if (!credentials.gstin) {
    throw new ErrorHandler("E-invoice GSTIN is not configured in Super Admin → GST E-Invoice", 400);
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
        gstin: buyerGstin, legalName: tx.companyName, address: billingAddress || tx.companyName,
        city: buyerCity, pincode: billingPincode, stateCode: billingStateCode,
      },
      docNo: tx.billNo || tx.invoiceNumber,
      docDate: tx.paidAt,
      items,
      totals: (() => {
        const taxableValue = +(accom5 + accom18).toFixed(2);
        const cgstValue = +(cgst5 + cgst18).toFixed(2);
        const sgstValue = +(cgst5 + cgst18).toFixed(2);
        // Round-off to NIC (2026-09-15, fixed) — this e-invoice covers ONLY the accommodation
        // portion (see the big comment above this function), so the round-off must come from the
        // accommodation figures alone. tx.totalPaid is the WHOLE bill's paid total and can include
        // Other Services bundled into the same checkout payment (otherServicesTotal/svc5Total/
        // svc18Total) — using it here folded that entire services amount into "round-off" instead
        // of a paisa-level rounding delta, blowing past Whitebooks/NIC's ±99.99 RndOffAmt limit
        // and rejecting IRN generation (surfaced on Sinclairs bill SLGFOM/26/1754, 2026-09-15).
        const rawAccomTotal = taxableValue + cgstValue + sgstValue;
        const trueInvoiceTotal = Math.round(rawAccomTotal);
        const roundOff = +(trueInvoiceTotal - taxableValue - cgstValue - sgstValue).toFixed(2);
        return { taxableValue, cgstValue, sgstValue, igstValue: 0, roundOff, totalInvoiceValue: trueInvoiceTotal };
      })(),
    });
  } catch (err) {
    if (err instanceof EinvoiceValidationError) throw new ErrorHandler(err.message, 400);
    throw err;
  }

  let result;
  try {
    result = await getProvider(cfg.provider).generateIRN(payload, credentials);
  } catch (err) {
    await EinvoiceRecord.create({
      module: "hotel", sourceId: tx._id, billNo: tx.billNo || tx.invoiceNumber,
      status: "failed", environment: cfg.environment, errorMessage: err.message,
      generatedBy: req.user?._id || null,
    });
    throw new ErrorHandler(`E-invoice generation failed: ${err.message}`, 502);
  }

  const record = await EinvoiceRecord.create({
    module: "hotel", sourceId: tx._id, billNo: tx.billNo || tx.invoiceNumber,
    status: "generated", environment: cfg.environment,
    irn: result.irn, ackNo: result.ackNo, ackDate: result.ackDate,
    signedInvoice: result.signedInvoice, signedQrCode: result.signedQrCode,
    generatedBy: req.user?._id || null, generatedAt: new Date(),
  });

  tx.einvoiceStatus = "generated";
  tx.irn = result.irn;
  tx.einvoiceAckNo = result.ackNo;
  tx.einvoiceAckDate = result.ackDate;
  tx.einvoiceQrImage = await buildEinvoiceQrDataUri(result.signedQrCode);
  // Edit Log (2026-11-03, user request — full lifecycle trail) — another real gap: e-invoice
  // generation mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `E-invoice generated (IRN: ${result.irn})`);
  await tx.save();

  ok(res, { message: "E-invoice generated", transaction: record });
});

// NIC/GSP only allows IRN cancellation within 24 hours of generation — mirrors
// posController.cancelEinvoice exactly. Past that window, the internal bill can still be voided
// via Delete Bill (voidHotelTransaction above), but the GST-side correction must be a Credit Note
// filed on the portal directly.
const EINVOICE_CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

exports.cancelEinvoice = catchAsync(async (req, res) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    throw new ErrorHandler("E-invoice is not enabled for this company", 400);
  }

  // Credential re-entry gate (2026-09-07) — same as generateEinvoice above; extended to Cancel
  // too since reversing a filed GST record is just as consequential as filing one.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    throw new ErrorHandler("Incorrect e-invoice User ID or Password", 401);
  }

  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (tx.einvoiceStatus !== "generated" || !tx.irn) {
    throw new ErrorHandler("This bill has no active e-invoice to cancel", 400);
  }

  const record = await EinvoiceRecord.findOne({ module: "hotel", sourceId: tx._id, irn: tx.irn, status: "generated" });
  if (!record) throw new ErrorHandler("E-invoice record not found", 404);

  if (Date.now() - new Date(record.generatedAt).getTime() > EINVOICE_CANCEL_WINDOW_MS) {
    throw new ErrorHandler(
      "This e-invoice is more than 24 hours old — NIC no longer allows cancelling it here. File a Credit Note on the GST portal instead.",
      400
    );
  }

  const reason = String(req.body.reason || "").trim();
  if (!reason) throw new ErrorHandler("A reason is required to cancel an e-invoice", 400);

  const credentials = credentialsFromEinvoiceConfig(cfg, req);

  try {
    await getProvider(cfg.provider).cancelIRN(tx.irn, "1", reason, credentials);
  } catch (err) {
    throw new ErrorHandler(`E-invoice cancellation failed: ${err.message}`, 502);
  }

  record.status = "cancelled";
  record.cancelReason = reason;
  record.cancelledAt = new Date();
  record.cancelledBy = req.user?._id || null;
  await record.save();

  tx.einvoiceStatus = "cancelled";
  // Edit Log (2026-11-03, user request — full lifecycle trail) — another real gap: e-invoice
  // cancellation mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `E-invoice cancelled — ${reason}`);
  await tx.save();

  ok(res, { message: "E-invoice cancelled", transaction: record });
});

// POST /hotel/billing/walk-in/:id/einvoice (2026-08-23, agent.md) — Other Services e-invoice.
// Unlike accommodation's generateEinvoice above (which is blocked from covering Other Services
// entirely because HotelTransaction.extraCharges[] has no persisted SAC code), a standalone
// HotelWalkInTransaction's services[] already carries its own sacCode + gstRate per line
// (Service Type master, 2026-07-29) — so this builds one ItemList line PER SERVICE rather than
// bucketing by GST slab the way accommodation does, which is both more accurate (different
// services can share a GST rate but have different SAC codes) and avoids inventing anything.
exports.generateWalkInEinvoice = catchAsync(async (req, res) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    throw new ErrorHandler("E-invoice is not enabled for this company — turn it on in Super Admin first", 400);
  }

  // Credential re-entry gate (2026-09-07) — see posController.generateEinvoice's identical
  // comment for the full reasoning.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    throw new ErrorHandler("Incorrect e-invoice User ID or Password", 401);
  }

  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx || !tx.active) throw new ErrorHandler("Transaction not found", 404);
  if (tx.status === "void") throw new ErrorHandler("Cannot generate an e-invoice for a voided bill", 400);
  assertActionAllowed(tx, req, "generate an e-invoice for this bill");
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill", 400);
  }

  const buyerGstin = String(tx.gstin || "").trim();
  if (!buyerGstin) {
    throw new ErrorHandler("This bill has no customer GSTIN — e-invoice only applies to a B2B (GSTIN) bill", 400);
  }
  if (!tx.companyName?.trim()) throw new ErrorHandler("This bill has no company name set", 400);

  const billingAddress   = tx.billingAddress   || "";
  const billingState     = tx.billingState     || "";
  const billingStateCode = tx.billingStateCode || "";
  const billingPincode   = tx.billingPincode   || "";
  if (!billingState || !billingStateCode || !billingPincode) {
    throw new ErrorHandler("This bill is missing the company's State/State Code/PIN — add them via Edit first", 400);
  }

  const print = req.tenant.printConfig || {};
  if (!print.gstin || !print.stateCode || !print.pin || !print.address || !print.city) {
    throw new ErrorHandler("This company's GST details are incomplete in Super Admin → Receipt Header", 400);
  }

  // Backstop mirrors settleWalkInBill's own isGstRegistered gate at creation time — a
  // non-GST-registered tenant's services[] can still carry a nonzero gstRate (from the Service
  // Type master), but no tax was ever actually charged, so no tax may be invoiced here either.
  const gstRegistered = !!req.tenant?.gstRegistered;
  const billableServices = (tx.services || []).filter((s) => Number(s.amount) > 0);
  if (!billableServices.length) throw new ErrorHandler("This bill has no services to e-invoice", 400);

  // Live SAC/HSN re-resolution against the CURRENT Service Type master (2026-09-07, user request,
  // softynex-demo) — services[].sacCode is deliberately a denormalized snapshot taken at
  // bill-creation time (schema's own comment: "a later edit to the master must not silently
  // change an already-billed invoice"), so the PRINTED bill/Billing Register stays historically
  // accurate. But e-invoice generation is a separate, LATER, manually-triggered compliance step —
  // filing a KNOWN-STALE SAC code with the government after the master has since been corrected
  // serves nobody. Confirmed live: softynex-demo had several "Extra Bed" walk-in bills stuck with
  // a snapshotted "993661" (a code Whitebooks rejects outright: "[2176] HSN code(s)-993661 is
  // invalid") after the master's own "Extra Bed" entry had already been corrected to "996311". So
  // here, and ONLY here, the CURRENT master's sacCode overrides the stale snapshot when an active
  // match exists by serviceName; falls back to the bill's own snapshot otherwise (a custom-typed
  // service name with no master entry, or a since-deleted/deactivated Service Type).
  // gstRate/amounts are deliberately NOT re-resolved the same way — those drive the actual tax
  // figures already collected from the guest at billing time; silently swapping to a different
  // CURRENT rate could misstate the e-invoice's tax against what was genuinely charged.
  const serviceTypes = await HotelServiceType.find({ active: true }).select("name sacCode").lean();
  const currentSacByName = new Map(serviceTypes.map((st) => [st.name, st.sacCode]));
  const resolveSac = (s) => currentSacByName.get(s.serviceName) || s.sacCode;

  const missingSac = billableServices.find((s) => !String(resolveSac(s) || "").trim());
  if (missingSac) {
    throw new ErrorHandler(
      `"${missingSac.serviceName || "A service"}" on this bill has no SAC/HSN code set — this can happen on a bill predating the Service Type master's SAC field (2026-07-29). Re-add the service via the Service Type master before generating an e-invoice.`,
      400
    );
  }

  // Discount is a whole-bill figure, prorated across services by their share of subtotal — same
  // taxableRatio convention buildReceiptHtml already uses to reprint a correct per-service tax
  // breakdown from this same services[] + discountAmount pair.
  const subtotal = Number(tx.subtotal) || 0;
  const taxableRatio = subtotal > 0 ? Math.max(0, subtotal - (Number(tx.discountAmount) || 0)) / subtotal : 1;

  const items = billableServices.map((s) => {
    const gross = Number(s.amount) || 0;
    const taxable = +(gross * taxableRatio).toFixed(2);
    const gstRate = Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : 18;
    const cgst = gstRegistered ? +(taxable * (gstRate / 2 / 100)).toFixed(2) : 0;
    return {
      description: s.serviceName || s.description || "Service", hsnCode: resolveSac(s), isService: true,
      qty: 1, unit: "OTH", unitPrice: gross, totalAmount: gross, discount: +(gross - taxable).toFixed(2),
      taxableValue: taxable, gstRate: gstRegistered ? gstRate : 0, cgstAmount: cgst, sgstAmount: cgst, igstAmount: 0,
      totalItemValue: +(taxable + cgst * 2).toFixed(2),
    };
  });

  const totalTaxable = +items.reduce((s, i) => s + i.taxableValue, 0).toFixed(2);
  const totalCgst    = +items.reduce((s, i) => s + i.cgstAmount, 0).toFixed(2);

  const credentials = credentialsFromEinvoiceConfig(cfg, req);

  let buyerCity = (String(billingAddress).split(",").map((s) => s.trim()).filter(Boolean).pop()) || billingState || "";
  try {
    const lookup = await getProvider(cfg.provider).lookupGstn(buyerGstin, credentials);
    if (lookup.city) buyerCity = lookup.city;
  } catch {
    // Provider down/GSTIN not found — staff can still generate with the guessed city.
  }

  // SellerDtls.Gstin — same active-environment rule as generateEinvoice above (credentials.gstin,
  // not the tenant's printConfig GSTIN).
  if (!credentials.gstin) {
    throw new ErrorHandler("E-invoice GSTIN is not configured in Super Admin → GST E-Invoice", 400);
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
        gstin: buyerGstin, legalName: tx.companyName, address: billingAddress || tx.companyName,
        city: buyerCity, pincode: billingPincode, stateCode: billingStateCode,
      },
      docNo: tx.billNo || tx.invoiceNumber,
      docDate: tx.paidAt,
      items,
      totals: (() => {
        // Round-off to NIC (2026-09-16, corrected again) — a BTC (Bill To Company) walk-in bill
        // is `settled: false` with `totalPaid: 0` until collected later (the whole point of BTC:
        // invoice now, collect later) — but a GST e-invoice reports the invoice's value at the
        // time it's raised, regardless of collection status (NIC/GST law: tax liability attaches
        // to the invoice, not to payment). Using tx.totalPaid here made every BTC bill's round-off
        // come out as the ENTIRE negative invoice amount (e.g. -7080 on a ₹7080 bill), blowing past
        // Whitebooks/NIC's ±99.99 RndOffAmt limit and rejecting IRN generation outright — confirmed
        // live, Sinclairs bill SLGMIS/26/431 (`[5002] The field Rounding off amount must be between
        // -99.99 and 99.99`), failed 6 times over. `tx.totalAmount` is correct for both cases: for
        // an already-settled bill it's identical to tx.totalPaid (set as `totalPaid = totalAmount`
        // at settle time, schema comment at HotelWalkInTransaction.js:62-63), and for a still-due
        // BTC bill it's the real invoice value instead of the not-yet-collected 0.
        const trueInvoiceTotal = Math.round(Number(tx.totalAmount) || 0);
        const roundOff = +(trueInvoiceTotal - totalTaxable - totalCgst - totalCgst).toFixed(2);
        return { taxableValue: totalTaxable, cgstValue: totalCgst, sgstValue: totalCgst, igstValue: 0, roundOff, totalInvoiceValue: trueInvoiceTotal };
      })(),
    });
  } catch (err) {
    if (err instanceof EinvoiceValidationError) throw new ErrorHandler(err.message, 400);
    throw err;
  }

  let result;
  try {
    result = await getProvider(cfg.provider).generateIRN(payload, credentials);
  } catch (err) {
    await EinvoiceRecord.create({
      module: "hotelOtherServices", sourceId: tx._id, billNo: tx.billNo || tx.invoiceNumber,
      status: "failed", environment: cfg.environment, errorMessage: err.message,
      generatedBy: req.user?._id || null,
    });
    throw new ErrorHandler(`E-invoice generation failed: ${err.message}`, 502);
  }

  const record = await EinvoiceRecord.create({
    module: "hotelOtherServices", sourceId: tx._id, billNo: tx.billNo || tx.invoiceNumber,
    status: "generated", environment: cfg.environment,
    irn: result.irn, ackNo: result.ackNo, ackDate: result.ackDate,
    signedInvoice: result.signedInvoice, signedQrCode: result.signedQrCode,
    generatedBy: req.user?._id || null, generatedAt: new Date(),
  });

  tx.einvoiceStatus = "generated";
  tx.irn = result.irn;
  tx.einvoiceAckNo = result.ackNo;
  tx.einvoiceAckDate = result.ackDate;
  tx.einvoiceQrImage = await buildEinvoiceQrDataUri(result.signedQrCode);
  // Edit Log (2026-11-03, user request — full lifecycle trail) — another real gap: e-invoice
  // generation mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `E-invoice generated (IRN: ${result.irn})`);
  await tx.save();

  ok(res, { message: "E-invoice generated", transaction: record });
});

exports.cancelWalkInEinvoice = catchAsync(async (req, res) => {
  const cfg = req.tenant?.einvoiceConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    throw new ErrorHandler("E-invoice is not enabled for this company", 400);
  }

  // Credential re-entry gate (2026-09-07) — same as generateEinvoice above; extended to Cancel
  // too since reversing a filed GST record is just as consequential as filing one.
  const gateCreds = cfg[cfg.environment] || {};
  const enteredUserId = String(req.body.einvoiceUserId || "").trim();
  const enteredPassword = String(req.body.einvoicePassword || "").trim();
  if (!enteredUserId || !enteredPassword || enteredUserId !== gateCreds.username || enteredPassword !== gateCreds.password) {
    throw new ErrorHandler("Incorrect e-invoice User ID or Password", 401);
  }

  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (tx.einvoiceStatus !== "generated" || !tx.irn) {
    throw new ErrorHandler("This bill has no active e-invoice to cancel", 400);
  }

  const record = await EinvoiceRecord.findOne({ module: "hotelOtherServices", sourceId: tx._id, irn: tx.irn, status: "generated" });
  if (!record) throw new ErrorHandler("E-invoice record not found", 404);

  if (Date.now() - new Date(record.generatedAt).getTime() > EINVOICE_CANCEL_WINDOW_MS) {
    throw new ErrorHandler(
      "This e-invoice is more than 24 hours old — NIC no longer allows cancelling it here. File a Credit Note on the GST portal instead.",
      400
    );
  }

  const reason = String(req.body.reason || "").trim();
  if (!reason) throw new ErrorHandler("A reason is required to cancel an e-invoice", 400);

  const credentials = credentialsFromEinvoiceConfig(cfg, req);

  try {
    await getProvider(cfg.provider).cancelIRN(tx.irn, "1", reason, credentials);
  } catch (err) {
    throw new ErrorHandler(`E-invoice cancellation failed: ${err.message}`, 502);
  }

  record.status = "cancelled";
  record.cancelReason = reason;
  record.cancelledAt = new Date();
  record.cancelledBy = req.user?._id || null;
  await record.save();

  tx.einvoiceStatus = "cancelled";
  // Edit Log (2026-11-03, user request — full lifecycle trail) — another real gap: e-invoice
  // cancellation mutated the bill with zero editLog trail.
  pushEditLog(tx, req, "system", `E-invoice cancelled — ${reason}`);
  await tx.save();

  ok(res, { message: "E-invoice cancelled", transaction: record });
});

// PATCH /hotel/billing/transactions/:id/settle-other-services — separate from settleHotelTransaction
// above: that one converts a BTC (whole-bill pay-later) transaction to paid. This settles just
// the Other Services portion of a bill that was otherwise already paid/settled normally — the
// two are orthogonal (a bill can be fully paid via cash with only its Other Services excluded).
exports.settleOtherServices = catchAsync(async (req, res) => {
  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (!(tx.otherServicesPendingAmount > 0) || tx.otherServicesSettled)
    throw new ErrorHandler("No pending Other Services amount to settle on this bill", 400);

  const VALID = ["cash", "card", "upi", "cheque", "banktransfer"];
  const pm = String(req.body.paymentMethod || "").toLowerCase();
  if (!VALID.includes(pm)) throw new ErrorHandler("Invalid payment method for settlement", 400);

  // Payment reference capture (2026-07-17) — stored on dedicated otherServicesSettled* fields,
  // deliberately separate from the whole-bill bankTransferDetails/upiDetails/cardDetails (this
  // settlement can use a different method/reference than the room bill itself).
  if (pm === "banktransfer") {
    const bd = req.body.bankTransferDetails || {};
    if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for bank transfer payment", 400);
    if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for bank transfer payment", 400);
    tx.otherServicesSettledBankTransferDetails = { bankName: String(bd.bankName).trim(), utrId: String(bd.utrId).trim() };
  }
  if (pm === "upi" && req.body.upiDetails) {
    tx.otherServicesSettledUpiDetails = { transactionId: String(req.body.upiDetails.transactionId || "").trim(), app: String(req.body.upiDetails.app || "").trim() };
  }
  if (pm === "card" && req.body.cardDetails) {
    tx.otherServicesSettledCardDetails = { cardNo: String(req.body.cardDetails.cardNo || "").trim(), utrId: String(req.body.cardDetails.utrId || "").trim() };
  }

  tx.otherServicesSettled       = true;
  tx.otherServicesSettledMethod = pm;
  // Payment Date (2026-10-22, agent.md) — same reasoning as every other settle endpoint's
  // identical addition. Falls back to "now" when not provided.
  tx.otherServicesSettledAt     = req.body.paymentDate ? istDayStart(String(req.body.paymentDate)) : new Date();
  // Edit Log (2026-11-03, user request — full lifecycle trail) — another real gap: settling the
  // pending Other Services amount on this room bill mutated it with zero editLog trail.
  pushEditLog(tx, req, "system", `Other Services settled via ${pm.toUpperCase()}`);
  await tx.save();
  ok(res, { transaction: tx });
});

// GET /hotel/billing/transactions
exports.getHotelTransactions = catchAsync(async (req, res) => {
  const filter = { active: true };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.isWhiteBill === 'true') filter.isWhiteBill = true;
  const transactions = await HotelTransaction.find(filter)
    .sort({ paidAt: -1 })
    // Every caller of this endpoint (HotelBilling.jsx's own list, plus Day End Report, Booking
    // Register, Manager Report, Consolidated Billing Report, GST Report, Settlement Pending) needs
    // the FULL transaction history to compute correct historical totals — none of them are a
    // "recent N" preview. The old 200 cap (fixed 2026-08-25) silently dropped a tenant's oldest
    // transactions once it crossed 200 total, corrupting every report's figures for any date older
    // than whatever the 200th-most-recent bill happened to be — caught live on Sinclairs (213
    // transactions) via a Day End Report Room Sales mismatch for 04/08/2026. One shared, generous
    // limit for every case now (was previously only 5000 for isWhiteBill, unbounded intent).
    .limit(10000)
    // Floor/Bed Type were never denormalized onto HotelTransaction itself (unlike roomCategory,
    // stored as a plain string) — populated here so Master/Billing's reprint can show them
    // instead of always "—" (2026-07-10). A room's floor/bed type essentially never changes, so
    // the room's current values are a safe stand-in for what was true at checkout time.
    .populate({ path: 'room', select: 'floor bedType', populate: [
      { path: 'floor', select: 'floorName' },
      { path: 'bedType', select: 'name' },
    ] })
    // "Received By" column (2026-07-30, mirrors Restaurant's Billing Register) — whoever last
    // touched settledBy: the original checkout staff, or whoever later collected a BTC bill via
    // settleHotelTransaction above.
    .populate('settledBy', 'name')
    // Restaurant Total / Bar Total register columns (2026-08-23, agent.md) — restaurantBillIds
    // only ever stored raw PosTransaction refs; populated here (amount + order.orderType, same
    // food/bar classifier generateHotelBillHTML's isBarBillPrint already uses) so the register
    // can show a per-bill Restaurant/Bar split without a slow per-row live fetch.
    .populate({ path: 'restaurantBillIds', select: 'billNo roomPostAmount totalPaid order',
      populate: { path: 'order', select: 'orderType roomServiceBillMode' } })
    .lean();

  // Booking-level history merged into the bill's own Edit Log (2026-11-03, user request — "I
  // edit [the booking], add special instruction, also this is edit, this should show") — a
  // guest-info/content correction made on the BOOKING (HotelRoomBookingDialog's Edit) has always
  // been logged to HotelBooking.editLog, but was invisible from the Billing Register's own Edit
  // Log viewer, which only ever read the bill's own array. Deliberately a SEPARATE manual lookup
  // (not `.populate('booking', ...)` in place) for two reasons: (1) populating `booking` in place
  // would change its shape from a raw id string to an object everywhere this list's `booking`
  // field is read elsewhere, same risk getWalkInTransactions' own comment already flags for
  // hotelBookingId; (2) populate casts every document's `booking` ref through Mongoose's own
  // validation, and a single legacy bad/non-ObjectId value there 400'd this entire endpoint
  // (confirmed live) — the explicit isValid() filter below can't reproduce that.
  const validBookingIds = [...new Set(
    transactions.map((t) => String(t.booking || "")).filter((id) => mongoose.Types.ObjectId.isValid(id))
  )];
  const bookingEditLogs = await HotelBooking.find({ _id: { $in: validBookingIds } }).select("editLog").lean();
  const bookingEditLogById = new Map(bookingEditLogs.map((b) => [String(b._id), b.editLog || []]));
  transactions.forEach((t) => {
    t.bookingEditLog = bookingEditLogById.get(String(t.booking || "")) || [];
  });

  // Restaurant Food/Bar split (2026-08-23) — same roomAmtPrint/isBarBillPrint logic
  // generateHotelBillHTML uses for the printed bill's own RESTAURANT (FOOD)/(BAR) sections,
  // mirrored here so the register's numbers always agree with what prints.
  // A room-service order's orderType is always 'room-service', never 'bar' (single-value enum,
  // agent.md 2026-09-10) — a Bar item ordered via Room Service must also check
  // roomServiceBillMode (the staff's Dine/Bar pick for that order) or it silently falls into Food.
  transactions.forEach((t) => {
    const bills = Array.isArray(t.restaurantBillIds) ? t.restaurantBillIds : [];
    let foodTotal = 0, barTotal = 0;
    bills.forEach((b) => {
      const amt = Number(b.roomPostAmount) || Number(b.totalPaid) || 0;
      const isBar = b.order?.orderType === 'bar' || (b.order?.orderType === 'room-service' && b.order?.roomServiceBillMode === 'bar');
      if (isBar) barTotal += amt; else foodTotal += amt;
    });
    t.restaurantFoodTotal = foodTotal;
    t.restaurantBarTotal  = barTotal;
  });

  // Room-only split allocation (2026-10-29, All Billing Register Cash/Card gap fix) — ONLY for a
  // SPLIT-paid checkout that also bundled restaurant/banquet/other-service bills. Single-method
  // bills need nothing extra (their whole roomOnlyTotal already goes under that one method,
  // unchanged). buildBundledBills expects raw bundled-bill ids, not the populated restaurantBillIds
  // subdocuments this query already fetched above (for the Food/Bar split) — pass a shallow clone
  // with just the ids back, rather than a second DB round trip.
  for (const t of transactions) {
    if (t.paymentMethod !== 'split') continue;
    const hasBundled = (t.restaurantBillIds?.length || t.banquetBillIds?.length || t.otherServiceBillIds?.length);
    if (!hasBundled) continue;
    // eslint-disable-next-line no-await-in-loop
    const bundledBills = await buildBundledBills({
      ...t,
      restaurantBillIds: (t.restaurantBillIds || []).map((b) => b._id || b),
    });
    const legs = buildPaymentLegs(t, null);
    const allocation = allocateFifo(bundledBills, legs);
    const roomPieces = allocation.get(`room:${t._id}`) || [];
    const perMethod = {};
    roomPieces.forEach((piece) => { perMethod[piece.method] = (perMethod[piece.method] || 0) + piece.amount; });
    t.roomSplitAllocation = perMethod;
  }

  // Booking Type column (2026-08-15, agent.md) — HotelTransaction never stored the source
  // booking's Booking Type (Direct/OTA/Corporate/etc., HotelBookingType master), so it's looked
  // up live via `booking` rather than denormalized at checkout — same "safe stand-in" reasoning
  // Floor/Bed Type above already uses (a booking's Booking Type essentially never changes after
  // checkout), and this way every existing bill in the register shows it immediately, no backfill
  // script needed. Deliberately a manual lookup map, NOT `.populate('booking', ...)` — `booking`
  // is used elsewhere as a raw booking id (HotelBilling.jsx's printRoomCheckoutBill builds
  // bookingIds from `tx.booking` directly), so replacing it with a populated object would break
  // that call.
  const bookingIds = [...new Set(transactions.map((t) => String(t.booking)).filter(Boolean))];
  const bookingMetas = await HotelBooking.find({ _id: { $in: bookingIds } })
    .select('bookingType pax').populate('bookingType', 'name').lean();
  const bookingTypeById = new Map(bookingMetas.map((b) => [String(b._id), b.bookingType?.name || '']));
  // pax (2026-08-20, Consolidated Billing Report) — same live-lookup, safe-stand-in reasoning as
  // bookingTypeName above (HotelTransaction never stored the booking's pax count either).
  const paxById = new Map(bookingMetas.map((b) => [String(b._id), b.pax || '']));
  transactions.forEach((t) => {
    t.bookingTypeName = bookingTypeById.get(String(t.booking)) || '';
    t.pax = paxById.get(String(t.booking)) || '';
  });

  ok(res, { transactions });
});

// POST /hotel/billing/walk-in
// Also used for room-tied "Other Services" bills (2026-07-09) — pass hotelBookingId/
// hotelRoomNumber/postToRoom to attach the bill to a room booking instead of a true walk-in.
exports.settleWalkInBill = catchAsync(async (req, res) => {
  const {
    guestName, phone,
    isCompanyGuest, companyName, gstin, billingAddress,
    billingState, billingStateCode, billingPincode,
    services,
    subtotal, discountAmount, roundOff, cgstAmount, sgstAmount, taxAmount, totalAmount, totalPaid,
    paymentMethod, splitPayments, bankTransferDetails, upiDetails, cardDetails,
    notes,
    hotelBookingId, hotelRoomNumber, postToRoom,
  } = req.body;

  if (!Array.isArray(services) || services.length === 0)
    throw new ErrorHandler("At least one service is required", 400);

  const now     = new Date();
  const month   = now.getMonth() + 1;
  const year    = now.getFullYear();
  const fyStart = month >= 4 ? year : year - 1;
  // fyFormat (brain.md §28.6) — "full" ("26-27"), "short" ("26") or "none" (no year segment).
  const fyFormat = req.tenant?.numberingConfig?.fyFormat;
  const fyLabel = buildFyLabel(fyStart, fyFormat);
  const docId   = fyCounterId("htlsvc", fyStart, fyFormat);

  const doc = await BillSequence.findOneAndUpdate(
    { _id: docId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  // Per-tenant prefix (brain.md §28) — defaults to "SVC", the hardcoded value every tenant had
  // before this was configurable.
  const svcPrefix = String(req.tenant?.numberingConfig?.otherServicesPrefix || "").trim() || "SVC";
  const invoiceNumber = joinDocNo(svcPrefix, fyLabel, String(doc.seq).padStart(3, "0"));

  // Defensive backstop (mirrors settleHotelBill above) — a stale client that still computes GST
  // for a non-GST-registered tenant must not have it persisted here regardless.
  const isGstRegistered = !!(req.tenant?.gstRegistered);
  const finalCgst = isGstRegistered ? (Number(cgstAmount) || 0) : 0;
  const finalSgst = isGstRegistered ? (Number(sgstAmount) || 0) : 0;
  const finalTax  = finalCgst + finalSgst;

  const isPostToRoom = !!postToRoom;
  // "btc" (2026-08-12, brain.md §68) — was missing from this whitelist even though the client has
  // offered a "Save as BTC" option all along (HotelWalkInServicesDialog.jsx PAYMENT_METHODS), so
  // every BTC submission silently fell through to "cash" below — a guest's bill got recorded (and
  // shown as fully collected) under the wrong payment method entirely.
  // "hoadvance" (2026-09-10, agent.md) — same gap: the client now offers a "Save as HO Advance"
  // option here too, but this whitelist didn't include it, so it would have silently fallen
  // through to "cash" exactly like BTC did before the 2026-08-12 fix.
  const VALID_PM = ["cash", "card", "upi", "split", "room", "banktransfer", "btc", "hoadvance"];
  const pm = isPostToRoom ? "room" : (VALID_PM.includes(paymentMethod) ? paymentMethod : "cash");
  // BTC/HO Advance are deferred/pending-collection tags, same as Post to Room — "settled" must be
  // false and nothing counted as collected yet (mirrors Restaurant's own btc/hoadvance isDeferred
  // handling, posController.js). Previously BTC fell through the isPostToRoom-only check below and
  // was recorded as settled:true/totalPaid:<full amount> — i.e. treated as already paid.
  const isDeferred = isPostToRoom || pm === "btc" || pm === "hoadvance";
  // Payment Date (2026-10-22, agent.md) — same reasoning as settleHotelBill's identical addition.
  const paidAtOverride = (!isDeferred && req.body.paymentDate)
    ? istDayStart(String(req.body.paymentDate))
    : undefined;

  // Other Services settles in one atomic step (no separate print-first draft) — Bill Generated
  // Date is simply this same businessDate, kept as its own field for Tally API consistency with
  // the other three modules (see HotelWalkInTransaction.js schema comment).
  const osBusinessDate = await getCurrentBusinessDate(req.tenant.tenantId);

  const transaction = await HotelWalkInTransaction.create({
    invoiceNumber,
    billNo: invoiceNumber,
    businessDate: osBusinessDate,
    billGeneratedDate: osBusinessDate,
    paidAt: paidAtOverride,
    hotelBookingId:  hotelBookingId  || null,
    hotelRoomNumber: String(hotelRoomNumber || "").trim(),
    postToRoom: isPostToRoom,
    settled:    !isDeferred,
    guestName:      String(guestName      || "").trim(),
    phone:          String(phone          || "").trim(),
    isCompanyGuest: !!(isCompanyGuest),
    companyName:    String(companyName    || "").trim(),
    gstin:          String(gstin          || "").trim(),
    billingAddress: String(billingAddress || "").trim(),
    billingState:     String(billingState     || "").trim(),
    billingStateCode: String(billingStateCode || "").trim(),
    billingPincode:   String(billingPincode   || "").trim(),
    services: services.map((s) => ({
      serviceName: String(s.serviceName || "").trim(),
      description: String(s.description || "").trim(),
      amount:      Number(s.amount) || 0,
      date:        s.date || null,
      // 0% is a valid, explicit rate (agent.md, 2026-08-15 Service Type 0% GST feature) — must
      // NOT fall back to 18 here; `Number(s.gstRate) || 18` (the old code) silently turned an
      // explicit 0 into 18 since 0 is falsy in JS. Number.isFinite distinguishes "genuinely unset"
      // from "explicitly zero".
      gstRate:     Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : 18,
      sacCode:     String(s.sacCode || "").trim(),
    })),
    subtotal:       Number(subtotal)    || 0,
    // Post to Room bills DO carry a discount now (2026-08-11) — the client prorates a whole-bill
    // discount across rows before dispatching each row's own bill (HotelWalkInServicesDialog),
    // so discountAmount is trusted as sent. Round-off stays 0 for Post to Room — each row is its
    // own bill posted at its exact (post-discount) amount, no rounding across rows.
    discountAmount: Number(discountAmount) || 0,
    roundOff:       isPostToRoom ? 0 : (Number(roundOff) || 0),
    cgstAmount:  finalCgst,
    sgstAmount:  finalSgst,
    taxAmount:   finalTax,
    totalAmount: Number(totalAmount) || 0,
    totalPaid:   isDeferred ? 0 : (Number(totalPaid) || 0),
    paymentMethod: pm,
    splitPayments: Array.isArray(splitPayments) ? splitPayments : [],
    bankTransferDetails: isDeferred ? {} : (bankTransferDetails || {}),
    upiDetails:  isDeferred ? {} : (upiDetails  || {}),
    cardDetails: isDeferred ? {} : (cardDetails || {}),
    notes: String(notes || "").trim(),
    settledBy: req.user?._id || null,
    // Edit Log (2026-11-02, user request) — see settleHotelBill's identical addition above.
    editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: buildCreateSummary({
      guestName: String(guestName || "").trim(),
      phone: String(phone || "").trim(),
      companyName: String(companyName || "").trim(),
      gstin: String(gstin || "").trim(),
      billingAddress: String(billingAddress || "").trim(),
      billingState: String(billingState || "").trim(),
      billingStateCode: String(billingStateCode || "").trim(),
      billingPincode: String(billingPincode || "").trim(),
      businessDate: osBusinessDate,
      paymentMethod: pm,
    }, HOTEL_GUEST_EDIT_FIELDS) }],
  });

  ok(res, { transaction }, 201);
});

// Delete Bill for a Walk-in / Other Services transaction (2026-08-22, agent.md) — same pattern as
// voidHotelTransaction above.
exports.voidWalkInTransaction = catchAsync(async (req, res) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx || !tx.active) throw new ErrorHandler("Transaction not found", 404);
  // Security Access point 5 (agent.md, 2026-08-28) — see voidHotelTransaction above (same 24h
  // cancel-window carve-out, checked via EinvoiceRecord.generatedAt, not the unparseable
  // einvoiceAckDate string).
  if (tx.einvoiceStatus === "generated" && tx.irn) {
    const record = await EinvoiceRecord.findOne({ module: "hotelOtherServices", sourceId: tx._id, irn: tx.irn, status: "generated" });
    if (record && Date.now() - new Date(record.generatedAt).getTime() <= EINVOICE_CANCEL_WINDOW_MS) {
      throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be cancelled here. Cancel the e-invoice first.", 400);
    }
  }

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — see voidHotelTransaction above.
  assertActionAllowed(tx, req, "cancel this bill");

  const reason = String(req.body.reason || "").trim();
  if (!reason) throw new ErrorHandler("A reason is required to cancel this bill", 400);

  tx.active = false;
  tx.status = "void";
  tx.voidReason = reason;
  tx.voidedBy = req.user?._id || null;
  tx.voidedAt = new Date();
  // Edit Log (2026-11-03, user request — full lifecycle trail) — same gap as voidHotelTransaction.
  pushEditLog(tx, req, "system", `Bill voided — ${reason}`);
  await tx.save();

  const populated = await HotelWalkInTransaction.findById(tx._id).populate("voidedBy", "name email phone");
  ok(res, { transaction: populated });
});

// GET /hotel/billing/walk-in
exports.getWalkInTransactions = catchAsync(async (req, res) => {
  const filter = { active: true };
  if (req.query.status) filter.status = req.query.status;
  const transactions = await HotelWalkInTransaction.find(filter)
    .sort({ paidAt: -1 })
    // Same fix as getHotelTransactions above (agent.md, 2026-08-25) — this endpoint feeds the same
    // full-history reports (Day End Report, Manager Report, Consolidated Billing Report) via
    // fetchWalkInTransactions, so a low cap silently corrupts their historical totals the same way.
    .limit(10000)
    .populate('settledBy', 'name')
    .lean();

  // Booking Type column (2026-08-15, agent.md) — only room-tied Other Services bills
  // (hotelBookingId set) have a Booking Type at all; a true walk-in has no booking to look one up
  // from, so it correctly stays absent (agent.md §8), not zeroed/faked. Same live-lookup approach
  // as getHotelTransactions above, and for the same reason `hotelBookingId` is left untouched here
  // rather than populated in place — HotelBilling.jsx's "Change Room" save logic compares it as a
  // raw id (`editRow.hotelBookingId`), so overwriting its shape would break that comparison.
  const bookingIds = [...new Set(transactions.map((t) => String(t.hotelBookingId || '')).filter(Boolean))];
  const bookingMetas = await HotelBooking.find({ _id: { $in: bookingIds } })
    .select('bookingType pax editLog').populate('bookingType', 'name').lean();
  const bookingTypeById = new Map(bookingMetas.map((b) => [String(b._id), b.bookingType?.name || '']));
  // pax (2026-08-20, Consolidated Billing Report) — only room-tied bills have a pax to look up; a
  // true walk-in stays absent, same reasoning as bookingTypeName above.
  const paxById = new Map(bookingMetas.map((b) => [String(b._id), b.pax || '']));
  // Booking-level history merged into the bill's own Edit Log (2026-11-03, user request) — same
  // reasoning as getHotelTransactions above.
  const bookingEditLogById = new Map(bookingMetas.map((b) => [String(b._id), b.editLog || []]));
  transactions.forEach((t) => {
    t.bookingTypeName = t.hotelBookingId ? (bookingTypeById.get(String(t.hotelBookingId)) || '') : '';
    t.pax = t.hotelBookingId ? (paxById.get(String(t.hotelBookingId)) || '') : '';
    t.bookingEditLog = t.hotelBookingId ? (bookingEditLogById.get(String(t.hotelBookingId)) || []) : [];
  });

  ok(res, { transactions });
});

// GET /hotel/billing/other-services/by-booking/:bookingId
// Every individually-billed Other Services entry for a room booking (paid and due alike) —
// used by the guest folio and the room's Other Services dialog to show issued bills + status.
exports.getOtherServiceBillsByBooking = catchAsync(async (req, res) => {
  const transactions = await HotelWalkInTransaction.find({
    hotelBookingId: req.params.bookingId,
    active: true,
  }).sort({ createdAt: -1 });
  ok(res, { transactions });
});

// PATCH /hotel/billing/walk-in/:id/settle
// Collects a postToRoom OR btc-tagged Other Services bill that was left Due when added.
// Independent of hotel checkout — mirrors settleOtherServices below, but per individual bill
// instead of a lump sum. btc eligibility added 2026-08-12 (brain.md §68) alongside the
// paymentMethod fix — without this, a bill correctly re-tagged "btc" had no way to ever be
// collected: this was the only endpoint that actually finalizes settled/totalPaid, and it
// previously rejected anything that wasn't postToRoom.
exports.settleOtherServiceBill = catchAsync(async (req, res) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);

  // Guest Account gate (2026-10-31, agent.md) — mirrors posController.settleTransaction's
  // identical guard. A bill still actively tagged to a live room (hotelBookingId present) must
  // be resolved from Guest Account first (Untag, or Settle-from-Guest-Account, which passes
  // keepRoomTag: true instead of untagging first — see below). Only blocks a direct call on a
  // still-live-tagged bill; once hotelBookingId is cleared, or keepRoomTag is set, this endpoint
  // settles normally as before.
  const keepRoomTag = req.body.keepRoomTag === true;
  if (tx.postToRoom && !tx.settled && tx.hotelBookingId && !keepRoomTag) {
    throw new ErrorHandler("This bill is still tagged to a room. Untag it from Guest Account (or settle it there) before collecting payment here.", 400);
  }

  // "hoadvance" added to the eligibility check (2026-09-04, agent.md) alongside "btc" — both are
  // still-uncollected classifications a bill can rest in (see isDeferredChoice below), so a bill
  // already redirected to one of them must stay re-settleable through this same endpoint later,
  // exactly like a plain postToRoom or btc bill already was.
  if (!(tx.postToRoom || tx.paymentMethod === "btc" || tx.paymentMethod === "hoadvance") || tx.settled)
    throw new ErrorHandler("This bill has nothing pending to settle", 400);

  // BTC / HO Advance (2026-09-04, agent.md) — a postToRoom (or already-BTC) Other Services bill
  // can be redirected to a company account or an HO advance instead of an actual payment being
  // collected right now, same convention as posController.js's settleTransaction (restaurant side)
  // resolving a postToRoom/BTC bill into "hoadvance". Previously this whitelist only had real,
  // money-in-hand methods.
  // "split" added 2026-09-05, agent.md — brings this endpoint to parity with settleHotelTransaction
  // (the room-checkout BTC settle dialog), which has offered Split Payment since 2026-08-08.
  const VALID = ["cash", "card", "upi", "cheque", "banktransfer", "btc", "hoadvance", "split"];
  const pm = String(req.body.paymentMethod || "").trim();
  if (!VALID.includes(pm)) throw new ErrorHandler("Invalid payment method for settlement", 400);

  // Payment reference capture (2026-08-12) — this endpoint never asked for these, unlike its two
  // sibling settle flows (settleHotelBill's own bankTransferDetails/upiDetails/cardDetails at
  // create time, and settleOtherServices' identical pattern just above) — a bill actually
  // collected via bank transfer/UPI/card had nowhere to record the reference, and the field
  // already exists on this schema (populated at create time for a direct-paid bill, cleared for
  // postToRoom/btc ones) sitting unused for the one flow that finally fills it in for real.
  if (pm === "banktransfer") {
    const bd = req.body.bankTransferDetails || {};
    if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for bank transfer payment", 400);
    if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for bank transfer payment", 400);
    tx.bankTransferDetails = { bankName: String(bd.bankName).trim(), utrId: String(bd.utrId).trim() };
  }
  if (pm === "upi" && req.body.upiDetails) {
    tx.upiDetails = { transactionId: String(req.body.upiDetails.transactionId || "").trim(), app: String(req.body.upiDetails.app || "").trim() };
  }
  if (pm === "card" && req.body.cardDetails) {
    tx.cardDetails = { cardNo: String(req.body.cardDetails.cardNo || "").trim(), utrId: String(req.body.cardDetails.utrId || "").trim() };
  }
  // Cheque detail capture (2026-09-05, agent.md) — "cheque" has been selectable in this dialog
  // (WALKIN_SETTLE_METHODS, HotelBilling.jsx) since 2026-08-13, but neither the client nor this
  // endpoint ever actually captured the reference — same gap bank transfer/UPI/card had before the
  // 2026-08-12 fix above, just missed for cheque. Required fields mirror updateWalkInGuestInfo's
  // identical cheque validation on the Re-Settle correction path.
  if (pm === "cheque") {
    const cd = req.body.chequeDetails || {};
    if (!String(cd.chequeNo || "").trim())   throw new ErrorHandler("Cheque No. is required for cheque payment", 400);
    if (!String(cd.chequeDate || "").trim()) throw new ErrorHandler("Cheque Date is required for cheque payment", 400);
    if (!String(cd.bankName || "").trim())   throw new ErrorHandler("Bank Name is required for cheque payment", 400);
    tx.chequeDetails = { chequeNo: String(cd.chequeNo).trim(), chequeDate: String(cd.chequeDate).trim(), bankName: String(cd.bankName).trim() };
  }
  // Split Payment (2026-09-05, agent.md) — same leg shape/validation as settleHotelTransaction's
  // own split settlement above; btc/hoadvance are valid legs for the same reason given there (this
  // bill is already postToRoom/btc/hoadvance-tagged, so "part of it is still owed via BTC/HO
  // Advance" is a legitimate partial settlement, not a contradiction).
  if (pm === "split") {
    const SETTLE_LEG_PM = ["cash", "card", "upi", "banktransfer", "btc", "hoadvance"];
    const legs = (Array.isArray(req.body.splitPayments) ? req.body.splitPayments : []).map((p) => ({
      method: String(p.method || "").toLowerCase(),
      amount: Number(p.amount) || 0,
      bankName: String(p.bankName || "").trim(),
      utrId:    String(p.utrId || "").trim(),
      upiTransactionId: String(p.upiTransactionId || "").trim(),
      upiApp:           String(p.upiApp || "").trim(),
      cardNo:           String(p.cardNo || "").trim(),
      cardUtrId:        String(p.cardUtrId || "").trim(),
    }));
    if (legs.length < 2) throw new ErrorHandler("Split settlement needs at least 2 payment methods", 400);
    if (legs.some((p) => !SETTLE_LEG_PM.includes(p.method) || p.amount <= 0)) {
      throw new ErrorHandler("Invalid split payment leg", 400);
    }
    if (legs.some((p) => p.method === "banktransfer" && (!p.bankName || !p.utrId))) {
      throw new ErrorHandler("Bank Name and UTR ID are required for a Bank Transfer split leg", 400);
    }
    const legTotal = legs.reduce((s, p) => s + p.amount, 0);
    const dueAmount = Number(tx.totalAmount) || 0;
    if (Math.abs(legTotal - dueAmount) > 1) {
      throw new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the amount due (₹${dueAmount.toFixed(2)})`, 400);
    }
    tx.splitPayments = legs;
  }

  // Redirecting to BTC/HO Advance is a RECLASSIFICATION, not a collection — no real money has
  // come in, so this must NOT be recorded as settled/collected revenue (that would silently
  // inflate cash-collected reports for a bill nobody has actually paid yet — the exact class of
  // bug this session's checkout-atomicity fix was about). It stays pending, just under a
  // different payment-method tag, and remains eligible for a real settle later via this same
  // endpoint (see the eligibility check above).
  const isDeferredChoice = pm === "btc" || pm === "hoadvance";
  if (isDeferredChoice) {
    tx.paymentMethod = pm;
    tx.postToRoom     = false;
    tx.settledMethod  = "";
    tx.settled        = false;
  } else {
    tx.settled       = true;
    tx.settledMethod = pm;
    // Payment Date (2026-10-22, agent.md) — same reasoning as settleHotelTransaction/
    // settleTransaction's identical addition. Falls back to "now" when not provided.
    tx.settledAt     = req.body.paymentDate ? istDayStart(String(req.body.paymentDate)) : new Date();
    tx.totalPaid     = tx.totalAmount;
    // Same "Received By" convention as settleHotelTransaction — this is the actual
    // payment-collection moment for a due-later Other Services bill.
    tx.settledBy     = req.user?._id || null;
    // Edit Log (2026-11-02, user request) — a real collection event, not a reclassification (the
    // isDeferredChoice branch above stays silent for the same reason settleOtherServiceBill's own
    // comment gives: no money actually moved yet).
    tx.editLog = tx.editLog || [];
    tx.editLog.push({ at: new Date(), by: req.user?.name || "", source: "system", summary: `Settled via ${pm.toUpperCase()}` });
  }
  await tx.save();
  ok(res, { transaction: tx });
});

// Receipt Collection Register — Search (2026-11-03, agent.md) — the standalone screen's own
// cross-module search, deliberately separate from HotelGuestAccountDialog's per-booking bill list
// (that dialog only ever shows one booking's bills at a time; this searches every still-due
// postToRoom bill across every booking by bill no/guest/room/company, same `q` free-text
// convention getCompanyLookup/getBillingRegister's own search box already use in this codebase).
// Only postToRoom + not-yet-fully-settled bills are eligible — same filter convention
// getRestaurantBillsByBooking/getBanquetBillsByBooking's default (non-folio) mode already uses,
// just not scoped to one booking.
exports.searchDueBillsForReceiptCollection = catchAsync(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const re = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
  const matchText = (...vals) => !re || vals.some((v) => re.test(String(v || "")));

  const [restTxs, walkIns, banquets] = await Promise.all([
    PosTransaction.find({ status: { $ne: "void" }, postToRoom: true, settledViaHotel: false })
      .select("billNo invoiceNumber custName companyName hotelRoomNumber hotelGuestName hotelBookingId businessDate roomPostAmount totalPaid roundOff partialReceipts")
      .sort({ updatedAt: -1 }).limit(200).lean(),
    HotelWalkInTransaction.find({ active: true, postToRoom: true, settled: false })
      .select("billNo invoiceNumber guestName companyName hotelRoomNumber hotelBookingId businessDate totalAmount partialReceipts")
      .sort({ updatedAt: -1 }).limit(200).lean(),
    BanquetReservation.find({ isActive: true, billPostToRoom: true, billSettledViaHotel: false })
      .select("reservationId billNumber guestName companyName billHotelRoomNumber billHotelBookingId billBusinessDate billFinalAmount billPartialReceipts")
      .sort({ updatedAt: -1 }).limit(200).lean(),
  ]);

  const rows = [];
  restTxs.forEach((tx) => {
    if (!matchText(tx.billNo, tx.invoiceNumber, tx.custName, tx.companyName, tx.hotelRoomNumber, tx.hotelGuestName)) return;
    const total = (Number(tx.roomPostAmount) || Number(tx.totalPaid) || 0) + (Number(tx.roundOff) || 0);
    const collected = (tx.partialReceipts || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
    rows.push({
      _id: tx._id, source: "restaurant", billNo: tx.billNo || tx.invoiceNumber || "—",
      guestName: tx.custName || tx.hotelGuestName || "", companyName: tx.companyName || "",
      roomNumber: tx.hotelRoomNumber || "", bookingId: tx.hotelBookingId || null,
      billDate: tx.businessDate || "", totalAmount: total, alreadyCollected: collected,
      remainingDue: Math.round((total - collected) * 100) / 100,
    });
  });
  walkIns.forEach((tx) => {
    if (!matchText(tx.billNo, tx.invoiceNumber, tx.guestName, tx.companyName, tx.hotelRoomNumber)) return;
    const total = Number(tx.totalAmount) || 0;
    const collected = (tx.partialReceipts || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
    rows.push({
      _id: tx._id, source: "other-services", billNo: tx.billNo || tx.invoiceNumber || "—",
      guestName: tx.guestName || "", companyName: tx.companyName || "",
      roomNumber: tx.hotelRoomNumber || "", bookingId: tx.hotelBookingId || null,
      billDate: tx.businessDate || "", totalAmount: total, alreadyCollected: collected,
      remainingDue: Math.round((total - collected) * 100) / 100,
    });
  });
  banquets.forEach((r) => {
    if (!matchText(r.billNumber, r.reservationId, r.guestName, r.companyName, r.billHotelRoomNumber)) return;
    const total = Number(r.billFinalAmount) || 0;
    const collected = (r.billPartialReceipts || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
    rows.push({
      _id: r._id, source: "banquet", billNo: r.billNumber || r.reservationId, guestName: r.guestName || "",
      companyName: r.companyName || "", roomNumber: r.billHotelRoomNumber || "", bookingId: r.billHotelBookingId || null,
      billDate: r.billBusinessDate || "", totalAmount: total, alreadyCollected: collected,
      remainingDue: Math.round((total - collected) * 100) / 100,
    });
  });

  rows.sort((a, b) => String(b.billDate).localeCompare(String(a.billDate)));
  ok(res, { bills: rows.slice(0, 200) });
});

// Receipt Collection Register — sync the parent BTC HotelTransaction's stored balanceDue
// (2026-11-03, agent.md, user-confirmed logic) — when one bundled bill (Restaurant/Banquet/Other
// Services) gets fully settled independently via this register, the parent room/FO
// HotelTransaction's own `balanceDue` (stamped once at BTC checkout to the FULL combined total,
// per settleHotelBill/mergeBills — see HotelTransaction.js's own balanceDue field) must drop by
// exactly the amount just collected, so Hotel Billing Register / the BTC checkout dialog show the
// live remaining balance instead of the stale full figure. Uses the existing
// pendingRestaurantBillIds/pendingBanquetBillIds/pendingOtherServiceBillIds arrays (already the
// established mechanism settleHotelTransaction itself uses to track which bundled bills a
// still-pending BTC HotelTransaction is waiting on) to find the right parent, and PULLS this
// bill's id out of that array so settleHotelTransaction (later, when the BTC bill itself finally
// gets collected) does not also try to mark this already-independently-settled bill settled again.
// No-op (silently) when no matching pending BTC HotelTransaction exists — e.g. the bundled bill
// was never actually part of any BTC checkout yet, or the FO hasn't been checked out at all.
async function syncParentBtcBalance(hotelBookingId, billId, pendingArrayField, amountCollected) {
  if (!hotelBookingId) return;
  const parent = await HotelTransaction.findOne({
    booking: hotelBookingId,
    status: "settlement_pending",
    [pendingArrayField]: billId,
  });
  if (!parent) return;
  const newBalance = Math.max(0, Math.round(((Number(parent.balanceDue) || 0) - amountCollected) * 100) / 100);
  await HotelTransaction.updateOne(
    { _id: parent._id },
    { $set: { balanceDue: newBalance }, $pull: { [pendingArrayField]: billId } }
  );
}

// Receipt Collection Register — Partial Payment, Other Services (2026-11-03, agent.md) — lets a
// postToRoom walk-in/Other Services bill be collected in pieces across different days,
// independent of the rest of its hotel folio and of any Day End lock on the folio's day.
// Deliberately NO businessDate/Day-End lock check — standalone bypass by design, mirrors
// posController.collectPartialPayment (restaurant side). businessDate is never touched. settledAt
// only gets stamped (and `settled` flipped) on the leg that brings the running total to the
// bill's full due, so every existing "Due" query elsewhere needs zero changes once fully paid.
exports.collectOtherServicePartialPayment = catchAsync(async (req, res) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (tx.status === "void") throw new ErrorHandler("Cannot collect payment on a voided bill", 400);

  const amount = Number(req.body.amount);
  if (!(amount > 0)) throw new ErrorHandler("Receipt amount must be greater than 0", 400);
  const mode = String(req.body.mode || "").toLowerCase().trim();
  if (!mode) throw new ErrorHandler("Payment mode is required", 400);

  const billTotal = Number(tx.totalAmount) || 0;
  tx.partialReceipts = tx.partialReceipts || [];
  const alreadyCollected = tx.partialReceipts.reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const remainingDue = Math.round((billTotal - alreadyCollected) * 100) / 100;
  if (amount > remainingDue + 0.5) {
    throw new ErrorHandler(`Receipt amount (₹${amount}) exceeds remaining due (₹${remainingDue})`, 400);
  }

  const receiptDate = req.body.receiptDate ? istDayStart(String(req.body.receiptDate)) : new Date();
  tx.partialReceipts.push({
    amount, mode, receiptDate,
    receivedBy: req.user?._id || null,
    notes: String(req.body.notes || "").trim(),
    createdAt: new Date(),
  });

  const runningTotal = alreadyCollected + amount;
  const isFullyPaid = runningTotal >= billTotal - 0.5;
  if (isFullyPaid) {
    tx.settled       = true;
    tx.settledMethod = mode;
    tx.settledAt     = receiptDate;
    tx.settledBy     = req.user?._id || null;
    tx.totalPaid     = tx.totalAmount;
  }
  // Edit Log (2026-11-03) — same audit-trail convention as every other manual bill action in this
  // file.
  tx.editLog = tx.editLog || [];
  tx.editLog.push({
    at: new Date(), by: req.user?.name || "", source: "manual",
    summary: `Receipt Collection: ₹${amount} (${mode}) collected${isFullyPaid ? " — bill fully settled" : ""}`,
  });
  await tx.save();
  if (isFullyPaid) {
    await syncParentBtcBalance(tx.hotelBookingId, tx._id, "pendingOtherServiceBillIds", amount);
  }

  res.status(200).json({
    success: true, status: 200,
    message: isFullyPaid ? "Bill fully settled" : "Partial payment collected",
    data: { remainingDue: Math.round((billTotal - runningTotal) * 100) / 100, isFullyPaid },
  });
});

// Propagate a GST correction back onto the linked booking (2026-09-19, agent.md, explicit
// request — client feedback item #25/#30: "If the GST number is added or updated while editing a
// bill from the Billing Register, the updated GST number should be automatically fetched and
// reflected in the corresponding booking details"). Every bill-edit endpoint below only ever
// mutated its OWN gstin/companyName snapshot — the booking itself, which is what
// HotelOtherServicesDialog/HotelQuickReservationDialog/etc. actually read GST off for a NEW bill
// against the same room, never got the correction. Best-effort (never blocks/throws the bill edit
// itself on a booking-save failure) and only fires when gstin was genuinely part of this edit and
// a booking is actually linked (bookingId present).
async function syncGstinToBooking(bookingId, gstin, companyName) {
  if (!bookingId) return;
  try {
    const update = { gstin: String(gstin || "").trim() };
    if (companyName !== undefined) update.companyName = String(companyName || "").trim();
    await HotelBooking.findByIdAndUpdate(bookingId, update);
  } catch (err) {
    console.error(`[syncGstinToBooking] Failed to sync GSTIN to booking ${bookingId}:`, err.message);
  }
}

// Propagates edited GST/company/billing-address fields to already-created SIBLING bills for the
// same booking (2026-09-21, agent.md, client request — real bug, softynex demo: editing GST on
// room bill SLGFOM/26/063 left the already-created, still-pending Other Services bill
// SLGMIS/26/035 with blank GST forever). syncGstinToBooking above only ever updated the BOOKING
// itself (the source new bills against this room read GST off), never bills already created
// against it — this is the missing other half. Only touches a sibling bill still pending/editable
// (postToRoom && not yet settled/e-invoiced) — a bill already collected or e-invoiced under its
// own (possibly deliberately different) buyer details is left untouched, same "never edit a locked
// bill" rule every other correction endpoint in this file follows. Best-effort: never blocks/
// throws the room bill edit itself on a sibling-bill save failure.
// Banquet deliberately excluded — its schema uses different field names/shape (gstinUin, one flat
// `address`, no separate state/stateCode/pincode) so mapping it here would risk writing the wrong
// field; revisit separately if this is also needed for Banquet.
async function syncGuestInfoToLinkedBills(bookingId, fields) {
  if (!bookingId) return;
  const { gstin, companyName, billingAddress, billingState, billingStateCode, billingPincode } = fields;
  const linkedBillUpdate = {};
  if (gstin             !== undefined) linkedBillUpdate.gstin             = String(gstin             || "").trim();
  if (companyName       !== undefined) linkedBillUpdate.companyName       = String(companyName       || "").trim();
  if (billingAddress    !== undefined) linkedBillUpdate.billingAddress    = String(billingAddress    || "").trim();
  if (billingState      !== undefined) linkedBillUpdate.billingState      = String(billingState      || "").trim();
  if (billingStateCode  !== undefined) linkedBillUpdate.billingStateCode  = String(billingStateCode  || "").trim();
  if (billingPincode    !== undefined) linkedBillUpdate.billingPincode    = String(billingPincode    || "").trim();
  if (!Object.keys(linkedBillUpdate).length) return;

  try {
    await HotelWalkInTransaction.updateMany(
      { hotelBookingId: bookingId, postToRoom: true, settled: false, einvoiceStatus: { $ne: "generated" } },
      { $set: linkedBillUpdate }
    );
  } catch (err) {
    console.error(`[syncGuestInfoToLinkedBills] Failed to sync Other Services bills for booking ${bookingId}:`, err.message);
  }
  try {
    const billFilter = { hotelBookingId: bookingId, postToRoom: true, settledViaHotel: false, einvoiceStatus: { $ne: "generated" } };
    // Edit log (2026-11-25) — read the old values first, so only bills that really change get a
    // "before → after" entry in the Modified Bills Report.
    const SYNC_LABELS = {
      gstin: "GSTIN", companyName: "Company Name", billingAddress: "Billing Address",
      billingState: "Billing State", billingStateCode: "Billing State Code", billingPincode: "Billing Pincode",
    };
    const linkedBills = await PosTransaction.find(billFilter).select(Object.keys(SYNC_LABELS).join(" ")).lean();
    await PosTransaction.updateMany(billFilter, { $set: linkedBillUpdate });
    const clean = (v) => String(v || "").replace(/[;→]/g, " ").trim() || "—";
    for (const bill of linkedBills) {
      const summary = Object.entries(linkedBillUpdate)
        .filter(([key, value]) => String(bill[key] || "") !== value)
        .map(([key, value]) => `${SYNC_LABELS[key]}: ${clean(bill[key])} → ${clean(value)}`)
        .join("; ");
      if (!summary) continue;
      await PosTransaction.updateOne(
        { _id: bill._id },
        { $push: { editLog: { at: new Date(), by: "", source: "system", summary: `Synced from Hotel Booking; ${summary}` } } }
      );
    }
  } catch (err) {
    console.error(`[syncGuestInfoToLinkedBills] Failed to sync Restaurant bills for booking ${bookingId}:`, err.message);
  }
}

// PATCH /hotel/billing/transactions/:id/guest-info
// Corrects guest/company identity fields, and — since 2026-07-14 — the "Re-Settle" correction:
// how an already-settled Room Bill was actually paid (e.g. front desk marked Cash but the guest
// actually paid UPI). Mirrors posController.js's updateTransactionInfo (Restaurant Billing
// Register's own equivalent "Edit → Payment Method" feature) — never touches financial amounts,
// and only allows switching between the same simple, self-contained methods the normal Settle
// Payment flow itself offers (settleHotelTransaction's own VALID list) — not "btc", which carries
// linked company/split data a plain correction can't safely represent.
exports.updateTransactionGuestInfo = catchAsync(async (req, res) => {
  const { guestName, phone, companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode, businessDate, businessDateChangeReason, paymentMethod, chequeDetails, bankTransferDetails, upiDetails, cardDetails, splitPayments, btcDetails } = req.body;

  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  // Security Access point 5 (agent.md, 2026-08-28) — once a GST e-invoice has been filed for this
  // bill, it can no longer be edited. Cancel/Delete Bill remains the only path forward (see
  // cancelEinvoice's own comment above on why post-24h correction routes through Delete Bill).
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400);
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — guest/company identity fields become
  // Company-Admin-only once the Final Bill has been printed; payment-method correction fields stay
  // open to whoever this route's guard already allows.
  assertContentEditAllowed(tx, req, req.body, HOTEL_RESETTLE_FIELDS);
  // Edit Log (2026-09-11, agent.md) — snapshot before any field below mutates `tx` in place, so
  // the diff pushed right before save() reflects exactly what this call changed.
  const beforeSnapshot = tx.toObject();

  if (guestName   !== undefined) tx.guestName   = String(guestName   || "").trim();
  if (phone       !== undefined) tx.phone       = String(phone       || "").trim();
  if (companyName !== undefined) tx.companyName = String(companyName || "").trim();
  if (gstin       !== undefined) tx.gstin       = String(gstin       || "").trim();
  if (billingAddress   !== undefined) tx.billingAddress   = String(billingAddress   || "").trim();
  if (billingState     !== undefined) tx.billingState     = String(billingState     || "").trim();
  if (billingStateCode !== undefined) tx.billingStateCode = String(billingStateCode || "").trim();
  if (billingPincode   !== undefined) tx.billingPincode   = String(billingPincode   || "").trim();
  // Bill Date correction (2026-08-12) — edits businessDate (the operating-day label Billing
  // Register/Day End/Manager Report/Tally group and filter by), NOT paidAt (see
  // posController.updateTransactionInfo's identical comment for the full rationale).
  // Reason mandatory (2026-08-13) whenever the date actually changes — same pattern as
  // posController.updateTransactionInfo.
  if (businessDate !== undefined) {
    const nextBusinessDate = String(businessDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextBusinessDate)) {
      throw new ErrorHandler("businessDate must be in YYYY-MM-DD format", 400);
    }
    if (nextBusinessDate !== (tx.businessDate || "")) {
      const reason = String(businessDateChangeReason || "").trim();
      if (!reason) throw new ErrorHandler("A reason is required when changing the Bill Date", 400);
      await assertBusinessDateEditAllowed(req.tenant.tenantId, req.user?.role, nextBusinessDate);
      tx.businessDateChangeReason = reason;
      tx.businessDateChangedBy = req.user?._id || null;
      tx.businessDateChangedAt = new Date();
    }
    tx.businessDate = nextBusinessDate;
  }

  if (paymentMethod !== undefined) {
    if (tx.status === "settlement_pending")
      throw new ErrorHandler("This bill hasn't been settled yet — use Settle Payment instead", 400);
    // "split" added 2026-08-08 — a correction (relabeling how the already-collected total was
    // paid), not a new collection, so it's safe to allow here unlike "room" (which would leave
    // hotelBookingId inconsistent — still not offered). "hoadvance" added 2026-08-13, agent.md —
    // same reasoning as split: relabels already-collected money as having come via an HO advance
    // account, status stays 'paid', no linkage field involved. Whole-bill "btc" is now ALSO
    // offered (2026-08-13, agent.md, explicit request, reversing the prior exclusion) — selecting
    // it means "this was never actually collected," so unlike every other method here it flips
    // `tx.status` back to "settlement_pending" instead of leaving it "paid" (see below).
    const EDITABLE_PM = ["cash", "card", "upi", "cheque", "banktransfer", "split", "hoadvance", "btc"];
    const newPm = String(paymentMethod || "").toLowerCase().trim();
    if (!EDITABLE_PM.includes(newPm)) throw new ErrorHandler("Invalid payment method for this correction", 400);
    // Clear stale splitPayments legs whenever the corrected method is NOT "split" (2026-09-10,
    // agent.md) — the "split" branch below is the only place that ever writes splitPayments, so
    // correcting a bill away from split (or a second time after it was once split) left the old
    // legs in place forever, still read by the billing register's cash/card/upi columns. Same
    // fix as posController.js's updateTransactionInfo.
    if (newPm !== "split") {
      tx.splitPayments = [];
    }
    if (newPm === "btc") {
      // Needs a contact to actually be collectable later — same requirement as a BTC split leg
      // below, same btcDetails object (reused, not duplicated).
      const bd = btcDetails || {};
      if (!String(bd.companyName || "").trim() && !String(bd.phone || "").trim()) {
        throw new ErrorHandler("Company name or phone is required for BTC", 400);
      }
      tx.btcDetails = { companyName: String(bd.companyName || "").trim(), phone: String(bd.phone || "").trim() };
      // The one field this correction actually needs to flip — every other `newPm` branch leaves
      // status "paid" (a relabeling of already-collected money); BTC alone means the bill goes
      // back to being uncollected. Deliberately does NOT touch paidAt/businessDate (unlike
      // settleHotelTransaction's forward transition) — this isn't a new collection event, so the
      // original ones stay accurate.
      tx.status = "settlement_pending";
    }
    if (newPm === "cheque") {
      const cd = chequeDetails || {};
      if (!String(cd.chequeNo || "").trim())   throw new ErrorHandler("Cheque No. is required for cheque payment", 400);
      if (!String(cd.chequeDate || "").trim()) throw new ErrorHandler("Cheque Date is required for cheque payment", 400);
      if (!String(cd.bankName || "").trim())   throw new ErrorHandler("Bank Name is required for cheque payment", 400);
      tx.chequeDetails = { chequeNo: String(cd.chequeNo).trim(), chequeDate: String(cd.chequeDate).trim(), bankName: String(cd.bankName).trim() };
    }
    if (newPm === "banktransfer") {
      const bd = bankTransferDetails || {};
      if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for bank transfer payment", 400);
      if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for bank transfer payment", 400);
      tx.bankTransferDetails = { bankName: String(bd.bankName).trim(), utrId: String(bd.utrId).trim() };
    }
    // UPI / Card detail capture (2026-07-16) — optional, unlike Cheque/Bank Transfer above.
    if (newPm === "upi" && upiDetails) {
      tx.upiDetails = { transactionId: String(upiDetails.transactionId || "").trim(), app: String(upiDetails.app || "").trim() };
    }
    if (newPm === "card" && cardDetails) {
      tx.cardDetails = { cardNo: String(cardDetails.cardNo || "").trim(), utrId: String(cardDetails.utrId || "").trim() };
    }
    if (newPm === "split") {
      // btc/hoadvance added 2026-08-13 as split legs (unlike whole-bill btc above, a SPLIT leg is
      // a legitimate partial correction, not a contradiction — mirrors Banquet's patchBanquetBill
      // split-leg set). Per-leg bankName/utrId/upiTransactionId/upiApp/cardNo/cardUtrId now
      // persisted (previously silently dropped here — the schema already supported them).
      const SPLIT_EDIT_LEG_PM = ["cash", "card", "upi", "banktransfer", "btc", "hoadvance"];
      const legs = (Array.isArray(splitPayments) ? splitPayments : []).map((p) => ({
        method: String(p.method || "").toLowerCase(),
        amount: Number(p.amount) || 0,
        bankName: String(p.bankName || "").trim(),
        utrId: String(p.utrId || "").trim(),
        upiTransactionId: String(p.upiTransactionId || "").trim(),
        upiApp: String(p.upiApp || "").trim(),
        cardNo: String(p.cardNo || "").trim(),
        cardUtrId: String(p.cardUtrId || "").trim(),
      }));
      if (legs.length < 2) throw new ErrorHandler("Split correction needs at least 2 payment methods", 400);
      if (legs.some((p) => !SPLIT_EDIT_LEG_PM.includes(p.method) || p.amount <= 0)) {
        throw new ErrorHandler("Invalid split payment leg", 400);
      }
      if (legs.some((p) => p.method === "banktransfer" && (!p.bankName || !p.utrId))) {
        throw new ErrorHandler("Bank Name and UTR ID are required for a Bank Transfer split leg", 400);
      }
      if (legs.some((p) => p.method === "btc") && !String(btcDetails?.companyName || "").trim() && !String(btcDetails?.phone || "").trim()) {
        throw new ErrorHandler("Company name or phone is required for the BTC split leg", 400);
      }
      const legTotal = legs.reduce((s, p) => s + p.amount, 0);
      const billTotal = Number(tx.totalPaid) || 0;
      if (Math.abs(legTotal - billTotal) > 1) {
        throw new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the bill total (₹${billTotal.toFixed(2)})`, 400);
      }
      tx.splitPayments = legs;
      if (btcDetails) tx.btcDetails = { companyName: String(btcDetails.companyName || "").trim(), phone: String(btcDetails.phone || "").trim() };
    }
    tx.paymentMethod = newPm;
  }

  pushEditLog(tx, req, "manual", buildEditSummary(beforeSnapshot, tx.toObject(), HOTEL_GUEST_EDIT_FIELDS));

  await tx.save();
  if (gstin !== undefined) await syncGstinToBooking(tx.booking, tx.gstin, tx.companyName);
  // Propagate to already-created sibling bills for this booking too (see
  // syncGuestInfoToLinkedBills's own comment) — fires whenever any of these six fields was part
  // of this edit, not just gstin, so a company-name-only or address-only correction still syncs.
  if ([gstin, companyName, billingAddress, billingState, billingStateCode, billingPincode].some((v) => v !== undefined)) {
    await syncGuestInfoToLinkedBills(tx.booking, { gstin, companyName, billingAddress, billingState, billingStateCode, billingPincode });
  }
  ok(res, { transaction: tx });
});

// PATCH /hotel/billing/transactions/:id/full-edit (2026-09-11, agent.md — "Full Edit Access"
// explicit request) — Room Rate/Discount/Nights/Dates/Food Plan/Extra Bed/Pax and their derived
// GST/total figures on an already-settled bill, restricted to the same SUPER_ADMIN/MANAGER guard
// tier as every other correction endpoint in this file. Same client-computed, server-trusted
// convention settleHotelBill has always used for these exact figures (roomRate/subtotal/
// taxableValue/cgstAmount/accom5Total/accom18Total/etc. — this file has never recomputed GST
// server-side); a full server-side GST recompute engine would be new architecture beyond this
// feature's scope. Accepted tradeoff (confirmed with the user): editing these after settlement
// will disagree with anything already exported (Tally vouchers, closed Day End reports, printed
// Booking Register) — the editLog entry below is the paper trail for that, not an auto-resync.
exports.updateTransactionFullBill = catchAsync(async (req, res) => {
  const tx = await HotelTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (tx.status === "void") throw new ErrorHandler("Cannot edit a voided transaction", 400);
  // Same e-invoice-generated lock as updateTransactionGuestInfo — never touched by this feature.
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400);
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — every field this endpoint accepts is a
  // content field (no payment-method fields here), so once printed it's Company-Admin-only outright.
  assertContentEditAllowed(tx, req, req.body, new Set());

  const beforeSnapshot = tx.toObject();

  const {
    roomRate, planCharges, foodPlanName, discountAmount, nights, arrivalDate, departureDate, pax,
    extraBedEnabled, extraBedQty, extraBedRate, extraBedDiscount, extraBedAmount,
    subtotal, taxableValue, cgstAmount, sgstAmount, taxAmount,
    accom5Total, accom18Total, accomCgst5, accomCgst18,
    totalAmount, totalPaid, roomCharges,
    // Guest/company identity (2026-09-11, agent.md — "full edit access... not a portion") — this
    // flow now drives from the full booking editor (HotelRoomBookingDialog), which can also change
    // guest identity, so those corrections must land on this bill's own snapshot fields too, same
    // names/behaviour as updateTransactionGuestInfo above.
    guestName, phone, companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode,
  } = req.body;

  if (guestName        !== undefined) tx.guestName        = String(guestName        || "").trim();
  if (phone            !== undefined) tx.phone            = String(phone            || "").trim();
  if (companyName      !== undefined) tx.companyName      = String(companyName      || "").trim();
  if (gstin            !== undefined) tx.gstin            = String(gstin            || "").trim();
  if (billingAddress   !== undefined) tx.billingAddress   = String(billingAddress   || "").trim();
  if (billingState     !== undefined) tx.billingState     = String(billingState     || "").trim();
  if (billingStateCode !== undefined) tx.billingStateCode = String(billingStateCode || "").trim();
  if (billingPincode   !== undefined) tx.billingPincode   = String(billingPincode   || "").trim();
  if (roomRate        !== undefined) tx.roomRate        = Math.max(0, Number(roomRate) || 0);
  if (planCharges      !== undefined) tx.planCharges      = Math.max(0, Number(planCharges) || 0);
  if (foodPlanName     !== undefined) tx.foodPlanName     = String(foodPlanName || "").trim();
  if (discountAmount   !== undefined) tx.discountAmount   = Math.max(0, Number(discountAmount) || 0);
  if (nights           !== undefined) tx.nights           = Math.max(1, Number(nights) || 1);
  if (arrivalDate      !== undefined) tx.arrivalDate      = arrivalDate ? new Date(arrivalDate) : tx.arrivalDate;
  if (departureDate    !== undefined) tx.departureDate    = departureDate ? new Date(departureDate) : tx.departureDate;
  if (pax              !== undefined) tx.pax              = Math.max(1, Number(pax) || 1);
  if (extraBedEnabled  !== undefined) tx.extraBedEnabled  = !!extraBedEnabled;
  if (extraBedQty      !== undefined) tx.extraBedQty      = Math.max(0, Number(extraBedQty) || 0);
  if (extraBedRate     !== undefined) tx.extraBedRate     = Math.max(0, Number(extraBedRate) || 0);
  if (extraBedDiscount !== undefined) tx.extraBedDiscount = Math.min(100, Math.max(0, Number(extraBedDiscount) || 0));
  if (extraBedAmount   !== undefined) tx.extraBedAmount   = Math.max(0, Number(extraBedAmount) || 0);
  if (roomCharges      !== undefined) tx.roomCharges      = Math.max(0, Number(roomCharges) || 0);
  if (subtotal         !== undefined) tx.subtotal         = Math.max(0, Number(subtotal) || 0);
  if (taxableValue     !== undefined) tx.taxableValue     = Math.max(0, Number(taxableValue) || 0);
  if (cgstAmount       !== undefined) tx.cgstAmount       = Math.max(0, Number(cgstAmount) || 0);
  if (sgstAmount       !== undefined) tx.sgstAmount       = Math.max(0, Number(sgstAmount) || 0);
  if (taxAmount        !== undefined) tx.taxAmount        = Math.max(0, Number(taxAmount) || 0);
  if (accom5Total      !== undefined) tx.accom5Total      = Math.max(0, Number(accom5Total) || 0);
  if (accom18Total     !== undefined) tx.accom18Total     = Math.max(0, Number(accom18Total) || 0);
  if (accomCgst5       !== undefined) tx.accomCgst5       = Math.max(0, Number(accomCgst5) || 0);
  if (accomCgst18      !== undefined) tx.accomCgst18      = Math.max(0, Number(accomCgst18) || 0);
  if (totalAmount      !== undefined) tx.totalAmount      = Math.max(0, Number(totalAmount) || 0);
  if (totalPaid        !== undefined) tx.totalPaid        = Math.max(0, Number(totalPaid) || 0);

  pushEditLog(tx, req, "manual", buildEditSummary(beforeSnapshot, tx.toObject(), [
    { key: "guestName", label: "Guest Name" },
    { key: "phone", label: "Phone" },
    { key: "companyName", label: "Company Name" },
    { key: "gstin", label: "GSTIN" },
    { key: "roomRate", label: "Room Rate", type: "money" },
    { key: "planCharges", label: "Plan Charges", type: "money" },
    { key: "foodPlanName", label: "Food Plan" },
    { key: "discountAmount", label: "Discount Amount", type: "money" },
    { key: "nights", label: "Nights" },
    { key: "arrivalDate", label: "Arrival Date", type: "date" },
    { key: "departureDate", label: "Departure Date", type: "date" },
    { key: "pax", label: "Pax" },
    { key: "extraBedEnabled", label: "Extra Bed", type: "bool" },
    { key: "extraBedQty", label: "Extra Bed Qty" },
    { key: "extraBedRate", label: "Extra Bed Rate", type: "money" },
    { key: "extraBedDiscount", label: "Extra Bed Discount %" },
    { key: "roomCharges", label: "Room Charges", type: "money" },
    { key: "totalAmount", label: "Total Amount", type: "money" },
    { key: "totalPaid", label: "Total Paid", type: "money" },
  ]));

  await tx.save();
  if (gstin !== undefined) await syncGstinToBooking(tx.booking, tx.gstin, tx.companyName);
  // Same sibling-bill propagation as updateTransactionGuestInfo above (see
  // syncGuestInfoToLinkedBills's own comment) — this endpoint edits the exact same guest/company/
  // GST fields on the same HotelTransaction, so it has the identical gap.
  if ([gstin, companyName, billingAddress, billingState, billingStateCode, billingPincode].some((v) => v !== undefined)) {
    await syncGuestInfoToLinkedBills(tx.booking, { gstin, companyName, billingAddress, billingState, billingStateCode, billingPincode });
  }
  ok(res, { transaction: tx });
});

// PATCH /hotel/billing/walk-in/:id/guest-info
// Corrects guest/company identity fields, and — since 2026-07-14 — the "Re-Settle" correction:
// how an already-settled Other Service Bill was actually paid. Same reasoning/EDITABLE_PM as
// updateTransactionGuestInfo above. A bill still posted-to-room and unsettled (postToRoom &&
// !settled) has nothing to re-settle yet — use Settle Other Services (settleOtherServiceBill)
// instead. Field choice on write: a postToRoom bill that's already settled carries its true
// payment method in `settledMethod` (settleOtherServiceBill leaves `paymentMethod` as "room" —
// an origin marker read elsewhere, e.g. the Other Services Due filter — so it must not be
// overwritten here); a directly-paid/standalone bill carries it in `paymentMethod` itself.
exports.updateWalkInGuestInfo = catchAsync(async (req, res) => {
  const { guestName, phone, companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode, isCompanyGuest, businessDate, businessDateChangeReason, paymentMethod, chequeDetails, bankTransferDetails, upiDetails, cardDetails, splitPayments, btcDetails } = req.body;

  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  // Security Access point 5 (agent.md, 2026-08-28) — see updateTransactionGuestInfo above.
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400);
  }
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — same rule as updateTransactionGuestInfo above.
  assertContentEditAllowed(tx, req, req.body, HOTEL_RESETTLE_FIELDS);

  const beforeSnapshot = tx.toObject();

  if (guestName      !== undefined) tx.guestName      = String(guestName      || "").trim();
  if (phone          !== undefined) tx.phone          = String(phone          || "").trim();
  if (companyName    !== undefined) tx.companyName    = String(companyName    || "").trim();
  if (gstin          !== undefined) tx.gstin          = String(gstin          || "").trim();
  if (billingAddress !== undefined) tx.billingAddress = String(billingAddress || "").trim();
  if (billingState     !== undefined) tx.billingState     = String(billingState     || "").trim();
  if (billingStateCode !== undefined) tx.billingStateCode = String(billingStateCode || "").trim();
  if (billingPincode   !== undefined) tx.billingPincode   = String(billingPincode   || "").trim();
  if (isCompanyGuest !== undefined) tx.isCompanyGuest = !!(isCompanyGuest);
  // Bill Date correction (2026-08-12) — same as updateTransactionGuestInfo above. Reason
  // mandatory (2026-08-13) whenever the date actually changes.
  if (businessDate !== undefined) {
    const nextBusinessDate = String(businessDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextBusinessDate)) {
      throw new ErrorHandler("businessDate must be in YYYY-MM-DD format", 400);
    }
    if (nextBusinessDate !== (tx.businessDate || "")) {
      const reason = String(businessDateChangeReason || "").trim();
      if (!reason) throw new ErrorHandler("A reason is required when changing the Bill Date", 400);
      await assertBusinessDateEditAllowed(req.tenant.tenantId, req.user?.role, nextBusinessDate);
      tx.businessDateChangeReason = reason;
      tx.businessDateChangedBy = req.user?._id || null;
      tx.businessDateChangedAt = new Date();
    }
    tx.businessDate = nextBusinessDate;
  }

  if (paymentMethod !== undefined) {
    // btc added 2026-08-12 alongside settleOtherServiceBill's own guard above (brain.md §68) —
    // an unsettled BTC bill has nothing collected yet either, same as postToRoom.
    if ((tx.postToRoom || tx.paymentMethod === "btc") && !tx.settled)
      throw new ErrorHandler("This bill hasn't been settled yet — use Settle Other Services instead", 400);
    // "split" added 2026-08-08 — same reasoning as updateTransactionGuestInfo above. "hoadvance"
    // added 2026-08-13, agent.md — same as the checkout endpoint's identical addition. Whole-bill
    // "btc" is now ALSO offered (2026-08-13, agent.md, explicit request, reversing the prior
    // exclusion) — selecting it means "this was never actually collected," so it flips `settled`
    // back to false instead of leaving it true (see the write logic at the bottom of this block).
    const EDITABLE_PM = ["cash", "card", "upi", "cheque", "banktransfer", "split", "hoadvance", "btc"];
    const newPm = String(paymentMethod || "").toLowerCase().trim();
    if (!EDITABLE_PM.includes(newPm)) throw new ErrorHandler("Invalid payment method for this correction", 400);
    // Clear stale splitPayments legs whenever the corrected method is NOT "split" (2026-09-10,
    // agent.md) — the "split" branch below is the only place that ever writes splitPayments, so
    // correcting a bill away from split (or a second time after it was once split) left the old
    // legs in place forever, still read by the billing register's cash/card/upi columns. Same
    // fix as posController.js's updateTransactionInfo.
    if (newPm !== "split") {
      tx.splitPayments = [];
    }
    if (newPm === "btc") {
      // Needs a contact to actually be collectable later — same requirement as a BTC split leg
      // below, same btcDetails object (reused, not duplicated).
      const bd = btcDetails || {};
      if (!String(bd.companyName || "").trim() && !String(bd.phone || "").trim()) {
        throw new ErrorHandler("Company name or phone is required for BTC", 400);
      }
      tx.btcDetails = { companyName: String(bd.companyName || "").trim(), phone: String(bd.phone || "").trim() };
    }
    if (newPm === "cheque") {
      const cd = chequeDetails || {};
      if (!String(cd.chequeNo || "").trim())   throw new ErrorHandler("Cheque No. is required for cheque payment", 400);
      if (!String(cd.chequeDate || "").trim()) throw new ErrorHandler("Cheque Date is required for cheque payment", 400);
      if (!String(cd.bankName || "").trim())   throw new ErrorHandler("Bank Name is required for cheque payment", 400);
      tx.chequeDetails = { chequeNo: String(cd.chequeNo).trim(), chequeDate: String(cd.chequeDate).trim(), bankName: String(cd.bankName).trim() };
    }
    if (newPm === "banktransfer") {
      const bd = bankTransferDetails || {};
      if (!String(bd.bankName || "").trim()) throw new ErrorHandler("Bank Name is required for bank transfer payment", 400);
      if (!String(bd.utrId || "").trim())    throw new ErrorHandler("UTR ID is required for bank transfer payment", 400);
      tx.bankTransferDetails = { bankName: String(bd.bankName).trim(), utrId: String(bd.utrId).trim() };
    }
    // UPI / Card detail capture (2026-07-16) — optional, unlike Cheque/Bank Transfer above.
    if (newPm === "upi" && upiDetails) {
      tx.upiDetails = { transactionId: String(upiDetails.transactionId || "").trim(), app: String(upiDetails.app || "").trim() };
    }
    if (newPm === "card" && cardDetails) {
      tx.cardDetails = { cardNo: String(cardDetails.cardNo || "").trim(), utrId: String(cardDetails.utrId || "").trim() };
    }
    if (newPm === "split") {
      // btc/hoadvance added 2026-08-13 as split legs — mirrors updateTransactionGuestInfo above.
      const SPLIT_EDIT_LEG_PM = ["cash", "card", "upi", "banktransfer", "btc", "hoadvance"];
      const legs = (Array.isArray(splitPayments) ? splitPayments : []).map((p) => ({
        method: String(p.method || "").toLowerCase(),
        amount: Number(p.amount) || 0,
        bankName: String(p.bankName || "").trim(),
        utrId: String(p.utrId || "").trim(),
        upiTransactionId: String(p.upiTransactionId || "").trim(),
        upiApp: String(p.upiApp || "").trim(),
        cardNo: String(p.cardNo || "").trim(),
        cardUtrId: String(p.cardUtrId || "").trim(),
      }));
      if (legs.length < 2) throw new ErrorHandler("Split correction needs at least 2 payment methods", 400);
      if (legs.some((p) => !SPLIT_EDIT_LEG_PM.includes(p.method) || p.amount <= 0)) {
        throw new ErrorHandler("Invalid split payment leg", 400);
      }
      if (legs.some((p) => p.method === "banktransfer" && (!p.bankName || !p.utrId))) {
        throw new ErrorHandler("Bank Name and UTR ID are required for a Bank Transfer split leg", 400);
      }
      if (legs.some((p) => p.method === "btc") && !String(btcDetails?.companyName || "").trim() && !String(btcDetails?.phone || "").trim()) {
        throw new ErrorHandler("Company name or phone is required for the BTC split leg", 400);
      }
      const legTotal = legs.reduce((s, p) => s + p.amount, 0);
      const billTotal = Number(tx.totalPaid) || 0;
      if (Math.abs(legTotal - billTotal) > 1) {
        throw new ErrorHandler(`Split amounts (₹${legTotal.toFixed(2)}) must add up to the bill total (₹${billTotal.toFixed(2)})`, 400);
      }
      tx.splitPayments = legs;
      if (btcDetails) tx.btcDetails = { companyName: String(btcDetails.companyName || "").trim(), phone: String(btcDetails.phone || "").trim() };
    }
    // Correcting TO "btc" (2026-08-13) always normalizes to the same shape as a freshly-created
    // unsettled BTC bill, regardless of what it was before (a plain direct-paid bill, or an
    // already-settled postToRoom/btc-origin one whose real collection method was sitting in
    // settledMethod) — clearer than trying to special-case "un-settling" each prior origin
    // separately, and matches exactly what the "pending BTC" query elsewhere checks for
    // (paymentMethod:"btc", settled:false).
    if (newPm === "btc") {
      tx.paymentMethod = "btc";
      tx.settled        = false;
      tx.settledMethod  = "";
      tx.settledAt      = null;
    }
    // btc added 2026-08-12 — same origin-marker convention as postToRoom/"room": once a btc bill
    // is actually settled (via settleOtherServiceBill), paymentMethod stays "btc" and the real
    // collection method lives in settledMethod, so a later Re-Settle correction here updates the
    // right field instead of clobbering the "was originally BTC" record.
    else if ((tx.postToRoom || tx.paymentMethod === "btc") && tx.settled) tx.settledMethod = newPm;
    else tx.paymentMethod = newPm;
  }

  pushEditLog(tx, req, "manual", buildEditSummary(beforeSnapshot, tx.toObject(), HOTEL_GUEST_EDIT_FIELDS));

  await tx.save();
  if (gstin !== undefined) await syncGstinToBooking(tx.hotelBookingId, tx.gstin, tx.companyName);
  ok(res, { transaction: tx });
});

// PATCH /hotel/billing/walk-in/:id/full-edit — "Full Edit — Services" (2026-09-19, agent.md,
// explicit request: Other Services bills had no way to correct the actual service line items
// after creation, only guest/payment info via updateWalkInGuestInfo above; Room Bills already had
// this via updateTransactionFullBill). Route-gated to Super Admin only (superAdminOnly, stricter
// than Room Bill's Full Edit which allows Manager too) — deliberately not using
// assertContentEditAllowed's printed-bill check, since the route guard already restricts this to
// Super Admin unconditionally, print status or not.
//
// Same "client computes, server trusts" pattern as settleWalkInBill (this codebase's established
// convention — see that function's own comment) for subtotal/discount/GST/round-off/total: the
// client recomputes these via HotelWalkInServicesDialog's exported computeWalkInBillTotals, the
// exact same function used to build the totals for a fresh bill, so there's no second/divergent
// tax calculation to drift out of sync.
exports.updateWalkInFullBill = catchAsync(async (req, res) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400);
  }

  const { services, subtotal, discountAmount, roundOff, cgstAmount, sgstAmount, taxAmount, totalAmount, totalPaid } = req.body;
  if (!Array.isArray(services) || services.length === 0) {
    throw new ErrorHandler("At least one service is required", 400);
  }

  const beforeSnapshot = tx.toObject();

  tx.services = services.map((s) => ({
    serviceName: String(s.serviceName || "").trim(),
    description: String(s.description || "").trim(),
    amount:      Number(s.amount) || 0,
    date:        s.date || null,
    gstRate:     Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : 18,
    sacCode:     String(s.sacCode || "").trim(),
  }));

  // Defensive backstop (mirrors settleWalkInBill) — a stale client that still computes GST for a
  // non-GST-registered tenant must not have it persisted here regardless.
  const isGstRegistered = !!(req.tenant?.gstRegistered);
  tx.subtotal       = Math.max(0, Number(subtotal) || 0);
  tx.discountAmount = Math.max(0, Number(discountAmount) || 0);
  tx.roundOff       = Number(roundOff) || 0;
  tx.cgstAmount     = isGstRegistered ? (Number(cgstAmount) || 0) : 0;
  tx.sgstAmount     = isGstRegistered ? (Number(sgstAmount) || 0) : 0;
  tx.taxAmount      = isGstRegistered ? (Number(cgstAmount) || 0) + (Number(sgstAmount) || 0) : 0;
  tx.totalAmount    = Math.max(0, Number(totalAmount) || 0);
  if (totalPaid !== undefined) tx.totalPaid = Math.max(0, Number(totalPaid) || 0);

  pushEditLog(tx, req, "manual", buildEditSummary(beforeSnapshot, tx.toObject(), [
    { key: "subtotal", label: "Subtotal", type: "money" },
    { key: "discountAmount", label: "Discount Amount", type: "money" },
    { key: "totalAmount", label: "Total Amount", type: "money" },
    { key: "totalPaid", label: "Total Paid", type: "money" },
  ]));

  await tx.save();
  ok(res, { transaction: tx });
});

// PATCH /hotel/billing/walk-in/:id/retag-room — "Change Room" correction (2026-07-10), mirrors
// posController.js's retagTransactionRoom for an individually-billed Other Services entry
// mistakenly posted to the wrong room. Only moves hotelBookingId/hotelRoomNumber — never touches
// paymentMethod/postToRoom/amounts.
//
// "Not Applicable" / clearRoom (2026-08-11) — reverses the earlier "no untag" decision: staff can
// now explicitly remove a mistaken room tag entirely (hotelBookingId back to null, same as a
// walk-in transaction created with no room to begin with — see createWalkInTransaction, which
// already allows `hotelBookingId: hotelBookingId || null`).
// Reversed 2026-10-31 (agent.md) — untagging a still-postToRoom-&&-unsettled bill is no longer
// blocked; mirrors posController.retagTransactionRoom's identical reversal. It's now the
// deliberate first step (from Guest Account) to pull a tagged-but-unpaid bill out of the room's
// folio so it can be collected directly via the Other Services tab's normal settle flow instead
// (settleOtherServiceBill's own new guard blocks settling it there WHILE still tagged).
exports.retagWalkInRoom = catchAsync(async (req, res) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id);
  if (!tx) throw new ErrorHandler("Transaction not found", 404);
  // Security Access point 5 (agent.md, 2026-08-28) — see updateTransactionGuestInfo above;
  // blocked broadly here too, not just GST-relevant fields.
  if (tx.einvoiceStatus === "generated") {
    throw new ErrorHandler("An e-invoice has already been generated for this bill — it can no longer be edited. Use Cancel Bill instead.", 400);
  }
  // Day End lock (2026-10-31, agent.md, user request) — mirrors posController.
  // retagTransactionRoom's identical guard. Once a date is permanently closed via Day End, its
  // bills' room tag can no longer be touched (tag, retag, or untag).
  if (tx.businessDate && await isBusinessDateLocked(req.tenant.tenantId, tx.businessDate)) {
    throw new ErrorHandler(`This bill's date (${tx.businessDate}) has already been closed via Day End — its room tag can no longer be changed.`, 400);
  }

  if (req.body.clearRoom === true) {
    tx.hotelBookingId  = null;
    tx.hotelRoomNumber = "";
    if (req.body.guestName != null) tx.guestName = String(req.body.guestName).trim();
    await tx.save();
    return ok(res, { transaction: tx });
  }

  const hotelBookingId = String(req.body.hotelBookingId || "").trim();
  if (!hotelBookingId) throw new ErrorHandler("A hotel room/booking must be selected", 400);

  tx.hotelBookingId  = hotelBookingId;
  tx.hotelRoomNumber = String(req.body.hotelRoomNumber || "").trim();
  if (req.body.guestName != null) tx.guestName = String(req.body.guestName).trim();
  // Same rule as the restaurant equivalent — a bill still posted to a room must be re-collected
  // under the CORRECT room's checkout; a bill already paid directly is left untouched.
  if (tx.postToRoom) tx.settled = false;
  await tx.save();
  ok(res, { transaction: tx });
});

// GET /hotel/bookings/:id/restaurant-bills
// ?folio=true  → all bills linked to this booking (for guest account folio view)
// default      → only pending post-to-room bills (for billing checkout)
exports.getRestaurantBillsByBooking = catchAsync(async (req, res) => {
  const { id: bookingId } = req.params;
  const isFolio = req.query.folio === 'true';

  const filter = { hotelBookingId: bookingId, status: { $ne: "void" } };
  if (!isFolio) {
    filter.postToRoom    = true;
    filter.settledViaHotel = false;
  }

  // "orderType" added to the populate select 2026-07-05 — needed so callers (Guest Account
  // folio, single/merge/split billing dialogs) can split "Restaurant (F&B)" into Food vs Bar
  // by tx.order?.orderType === "bar" vs everything else, instead of one combined bucket.
  // "roomServiceBillMode" added 2026-09-10 (agent.md) — a room-service order's orderType is
  // always "room-service", never "bar" (single-value enum), so a Bar item ordered via Room
  // Service needs this field too or every client-side isBarBill check silently misses it.
  const transactions = await PosTransaction.find(filter)
    .populate("order", "orderNo items orderType roomServiceBillMode")
    .sort({ paidAt: -1 })
    .lean();

  // For the folio view, also include pending room-service Orders that haven't
  // been billed yet — they appear immediately after the KOT is posted.
  let pendingOrders = [];
  if (isFolio) {
    const raw = await Order.find({
      hotelBookingId: bookingId,
      orderType:      'room-service',
      status:         { $in: ['pending', 'kotPrinted'] },
    }).lean();

    pendingOrders = raw.map((o) => ({
      _id:             o._id,
      isPendingOrder:  true,
      orderNo:         o.orderNo || '',
      hotelRoomNumber: o.hotelRoomNumber || '',
      hotelGuestName:  o.hotelGuestName  || '',
      items:           o.items           || [],
      totalAmount:     o.totalAmount || o.subtotal || 0,
      createdAt:       o.createdAt,
      startedAt:       o.startedAt,
      paymentMethod:   'pending-room-service',
      order:           { orderType: 'room-service' },
    }));
  }

  ok(res, { transactions: [...transactions, ...pendingOrders] });
});

// GET /hotel/bookings/:id/banquet-bills
// ?folio=true  → all billed banquet functions posted to this booking (guest account folio view)
// default      → only pending post-to-room bills (for billing checkout)
// Mirrors getRestaurantBillsByBooking's two modes, but over BanquetReservation instead of
// PosTransaction — a banquet function's bill can be posted to a hotel room the same way a
// restaurant bill can (agent.md early-checkout-style research, implemented 2026-07-08).
exports.getBanquetBillsByBooking = catchAsync(async (req, res) => {
  const { id: bookingId } = req.params;
  const isFolio = req.query.folio === 'true';

  const filter = { billHotelBookingId: bookingId, isActive: true, billStatus: { $ne: "unbilled" } };
  if (!isFolio) {
    filter.billPostToRoom = true;
    filter.billSettledViaHotel = false;
  }

  const bills = await BanquetReservation.find(filter)
    .select("reservationId billNumber guestName functionRoom eventType fromDate toDate billFinalAmount billPaymentMethod billPostToRoom billSettledViaHotel billHotelRoomNumber billHotelGuestName billStatus billPartialReceipts updatedAt")
    .sort({ updatedAt: -1 })
    .lean();

  ok(res, { bills });
});

// Receipt Collection Register — Partial Payment, Banquet (2026-11-03, agent.md) — lets a
// billPostToRoom banquet bill be collected in pieces across different days, independent of the
// rest of its hotel folio and of any Day End lock on the folio's day. Deliberately NO
// businessDate/Day-End lock check — standalone bypass by design, mirrors
// posController.collectPartialPayment. billBusinessDate is never touched. billPaidAt only gets
// stamped (and billSettledViaHotel flipped) on the leg that brings the running total to the
// bill's full due, so every existing "Due" query elsewhere needs zero changes once fully paid.
exports.collectBanquetPartialPayment = catchAsync(async (req, res) => {
  const bill = await BanquetReservation.findById(req.params.id);
  if (!bill) throw new ErrorHandler("Banquet reservation not found", 404);
  if (!bill.isActive) throw new ErrorHandler("Cannot collect payment on an inactive reservation", 400);

  const amount = Number(req.body.amount);
  if (!(amount > 0)) throw new ErrorHandler("Receipt amount must be greater than 0", 400);
  const mode = String(req.body.mode || "").toLowerCase().trim();
  if (!mode) throw new ErrorHandler("Payment mode is required", 400);

  const billTotal = Number(bill.billFinalAmount) || 0;
  bill.billPartialReceipts = bill.billPartialReceipts || [];
  const alreadyCollected = bill.billPartialReceipts.reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const remainingDue = Math.round((billTotal - alreadyCollected) * 100) / 100;
  if (amount > remainingDue + 0.5) {
    throw new ErrorHandler(`Receipt amount (₹${amount}) exceeds remaining due (₹${remainingDue})`, 400);
  }

  const receiptDate = req.body.receiptDate ? istDayStart(String(req.body.receiptDate)) : new Date();
  bill.billPartialReceipts.push({
    amount, mode, receiptDate,
    receivedBy: req.user?._id || null,
    notes: String(req.body.notes || "").trim(),
    createdAt: new Date(),
  });

  const runningTotal = alreadyCollected + amount;
  const isFullyPaid = runningTotal >= billTotal - 0.5;
  if (isFullyPaid) {
    bill.billSettledViaHotel = true;
    bill.billPaymentMethod   = mode;
    bill.billPaidAt          = receiptDate;
  }
  // Edit Log (2026-11-03) — same audit-trail convention as every other manual bill action.
  bill.editLog = bill.editLog || [];
  bill.editLog.push({
    at: new Date(), by: req.user?.name || "", source: "manual",
    summary: `Receipt Collection: ₹${amount} (${mode}) collected${isFullyPaid ? " — bill fully settled" : ""}`,
  });
  await bill.save();
  if (isFullyPaid) {
    await syncParentBtcBalance(bill.billHotelBookingId, bill._id, "pendingBanquetBillIds", amount);
  }

  res.status(200).json({
    success: true, status: 200,
    message: isFullyPaid ? "Bill fully settled" : "Partial payment collected",
    data: { remainingDue: Math.round((billTotal - runningTotal) * 100) / 100, isFullyPaid },
  });
});

// POST /hotel/billing/merge-settle
// Check out N occupied rooms together in a single combined invoice.
// All merged rooms + primary room go to "dirty" (housekeeping pending).
exports.mergeBills = catchAsync(async (req, res) => {
  const {
    primaryBookingId,
    mergeBookingIds,
    billNo,
    guestName, phone, companyName, gstin, billingAddress, billingState, billingStateCode, billingPincode,
    roomNumber, roomCategory,
    subtotal, cgstAmount, sgstAmount, taxAmount,
    accom5Total, accom18Total, accomCgst5, accomCgst18,
    otherServicesTotal, servicesCgst, servicesSgst, svc5Total, svc18Total, svcCgst5, svcCgst18,
    totalAmount, roundOff, advancePaid, balanceDue, totalPaid,
    paymentMethod, splitPayments, chequeDetails, btcDetails, bankTransferDetails, upiDetails, cardDetails,
    advancePaymentMethod, advanceBankTransferDetails, advanceUpiDetails, advanceCardDetails,
    notes,
    mergedRoomsSnapshot,
    planCharges,
    restaurantBillIds,
    banquetBillIds,
    isWhiteBill, whiteBillRemark,
    otherServicesPendingAmount,
    // Payment Date (2026-10-22, agent.md) — same as settleHotelBill above.
    paymentDate,
  } = req.body;

  if (!primaryBookingId || !Array.isArray(mergeBookingIds) || mergeBookingIds.length === 0)
    throw new ErrorHandler("primaryBookingId and mergeBookingIds[] are required", 400);

  const primaryBooking = await HotelBooking.findById(primaryBookingId).populate("foodPlan", "code");
  if (!primaryBooking) throw new ErrorHandler("Primary booking not found", 404);

  // Extra Bed / Food Plan name snapshot (2026-09-11, agent.md) — same fix/reasoning as
  // settleHotelBill above; a merged bill previously lost this breakdown at settlement too.
  // Sourced from the primary booking only, matching every other primaryBooking-derived field here.
  const mergeRatePeriodsList = Array.isArray(primaryBooking.ratePeriods) ? primaryBooking.ratePeriods : [];
  const mergePrimaryExtraBedPeriod = mergeRatePeriodsList.find((p) => p.extraBedEnabled) || mergeRatePeriodsList[0] || {};
  const mergeSnapFoodPlanName = primaryBooking.foodPlan?.code || "";

  // Complimentary / White Bill — see settleHotelBill for the full rationale (same tenant
  // gate, same mandatory reason, same "force every money field to 0" approach).
  const whiteBill = isWhiteBill === true;
  if (whiteBill) {
    if (!req.tenant?.whiteBillEnabled) throw new ErrorHandler("White Bill is not enabled for this property", 403);
    if (!String(whiteBillRemark || "").trim()) throw new ErrorHandler("A reason is required for White Bill", 400);
  }

  const isGstRegistered = !!(req.tenant?.gstRegistered);
  const finalCgst = whiteBill ? 0 : (isGstRegistered ? (Number(cgstAmount) || 0) : 0);
  const finalSgst = whiteBill ? 0 : (isGstRegistered ? (Number(sgstAmount) || 0) : 0);

  const VALID_PM = ["cash", "card", "upi", "wallet", "cheque", "btc", "banktransfer", "split", "hoadvance"];
  const pm = VALID_PM.includes(paymentMethod) ? paymentMethod : "cash";
  // HO Advance (2026-08-11) treated identically to BTC — see settleHotelBill's identical comment.
  const isBtc = !whiteBill && (pm === "btc" || pm === "hoadvance");
  // Payment Date override (2026-10-22, agent.md) — same reasoning/convention as settleHotelBill.
  const paidAtOverride = (!isBtc && !whiteBill && paymentDate) ? istDayStart(String(paymentDate)) : undefined;
  // Read once, used both to store as "pending" below (BTC/HO-Advance) and to mark settled
  // immediately further down (everything else) — mirrors settleHotelBill's identical pattern.
  const otherServiceBillIds = Array.isArray(req.body.otherServiceBillIds) ? req.body.otherServiceBillIds : [];

  // Use client-provided billNo (pre-fetched on dialog open) to keep Final Bill and Payment Receipt in sync.
  // Only auto-generate if no billNo was sent (fallback for direct API calls).
  let generatedBillNo = String(billNo || "").trim();
  if (!generatedBillNo) {
    generatedBillNo = await nextHotelBillNo(req.tenant);
  }

  const mergeNote = Array.isArray(mergedRoomsSnapshot) && mergedRoomsSnapshot.length
    ? "MERGED: " + mergedRoomsSnapshot.map((r) => `Room ${r.roomNumber} (${r.guestName})`).join(", ")
    : "";

  const transaction = await HotelTransaction.create({
    booking:       primaryBookingId,
    room:          primaryBooking.room,
    invoiceNumber: generateInvoiceNumber(),
    billNo:        generatedBillNo,
    businessDate:  await getCurrentBusinessDate(req.tenant.tenantId),
    paidAt:        paidAtOverride,
    guestName:     String(guestName    || "").trim(),
    phone:         String(phone        || "").trim(),
    companyName:   String(companyName  || "").trim(),
    gstin:         String(gstin        || "").trim(),
    // State/Address/Pincode (2026-09-19, agent.md — same gap/fix as settleHotelBill above).
    billingAddress:   String(billingAddress   || primaryBooking.companyAddress   || "").trim(),
    billingState:     String(billingState     || primaryBooking.companyState     || "").trim(),
    billingStateCode: String(billingStateCode || primaryBooking.companyStateCode || "").trim(),
    billingPincode:   String(billingPincode   || primaryBooking.companyPincode   || "").trim(),
    roomNumber:    String(roomNumber   || "").trim(),
    roomCategory:  String(roomCategory || "").trim(),
    arrivalDate:   primaryBooking.arrivalDate,
    departureDate: primaryBooking.departureDate,
    subtotal:      whiteBill ? 0 : (Number(subtotal)    || 0),
    cgstAmount:    finalCgst,
    sgstAmount:    finalSgst,
    taxAmount:     finalCgst + finalSgst,
    accom5Total:  whiteBill ? 0 : (Number(accom5Total)  || 0),
    accom18Total: whiteBill ? 0 : (Number(accom18Total) || 0),
    accomCgst5:   whiteBill ? 0 : (isGstRegistered ? (Number(accomCgst5)  || 0) : 0),
    accomCgst18:  whiteBill ? 0 : (isGstRegistered ? (Number(accomCgst18) || 0) : 0),
    otherServicesTotal: whiteBill ? 0 : (Number(otherServicesTotal) || 0),
    servicesCgst: whiteBill ? 0 : (isGstRegistered ? (Number(servicesCgst) || 0) : 0),
    servicesSgst: whiteBill ? 0 : (isGstRegistered ? (Number(servicesSgst) || 0) : 0),
    svc5Total:    whiteBill ? 0 : (Number(svc5Total)  || 0),
    svc18Total:   whiteBill ? 0 : (Number(svc18Total) || 0),
    svcCgst5:     whiteBill ? 0 : (isGstRegistered ? (Number(svcCgst5)  || 0) : 0),
    svcCgst18:    whiteBill ? 0 : (isGstRegistered ? (Number(svcCgst18) || 0) : 0),
    totalAmount:   whiteBill ? 0 : (Number(totalAmount) || 0),
    roundOff:      whiteBill ? 0 : (Number(roundOff) || 0),
    advancePaid:   whiteBill ? 0 : (Number(advancePaid) || 0),
    advancePaymentMethod: whiteBill ? '' : String(advancePaymentMethod || ''),
    advanceBankTransferDetails: whiteBill ? {} : (advanceBankTransferDetails || {}),
    advanceUpiDetails:  whiteBill ? {} : (advanceUpiDetails  || {}),
    advanceCardDetails: whiteBill ? {} : (advanceCardDetails || {}),
    balanceDue:    whiteBill ? 0 : (Number(balanceDue)  || 0),
    totalPaid:     whiteBill ? 0 : (Number(totalPaid)   || 0),
    paymentMethod: pm,
    splitPayments: whiteBill ? [] : (Array.isArray(splitPayments) ? splitPayments : []),
    chequeDetails: chequeDetails || {},
    btcDetails:    btcDetails    || {},
    bankTransferDetails: whiteBill ? {} : (bankTransferDetails || {}),
    upiDetails:    whiteBill ? {} : (upiDetails  || {}),
    cardDetails:   whiteBill ? {} : (cardDetails || {}),
    status:        isBtc ? "settlement_pending" : "paid",
    settledBy:     req.user?._id || null,
    notes:         [String(notes || "").trim(), mergeNote].filter(Boolean).join(" | "),
    isMergedBill:        true,
    mergedBookings:      mergeBookingIds,
    mergedRoomsSnapshot: whiteBill
      ? (Array.isArray(mergedRoomsSnapshot) ? mergedRoomsSnapshot.map((r) => ({ roomNumber: r.roomNumber, guestName: r.guestName, nights: r.nights, roomRate: 0, roomCharges: 0, planCharges: 0 })) : [])
      : (Array.isArray(mergedRoomsSnapshot) ? mergedRoomsSnapshot : []),
    planCharges:         whiteBill ? 0 : (Number(planCharges) || 0),
    foodPlanName:        whiteBill ? "" : mergeSnapFoodPlanName,
    extraBedEnabled:     whiteBill ? false : !!mergePrimaryExtraBedPeriod.extraBedEnabled,
    extraBedQty:         whiteBill ? 0     : (Number(mergePrimaryExtraBedPeriod.extraBedQty)      || 0),
    extraBedRate:        whiteBill ? 0     : (Number(mergePrimaryExtraBedPeriod.extraBedRate)     || 0),
    extraBedDiscount:    whiteBill ? 0     : (Number(mergePrimaryExtraBedPeriod.extraBedDiscount) || 0),
    extraBedAmount:      whiteBill ? 0     : mergeRatePeriodsList.filter((p) => p.extraBedEnabled).reduce((s, p) => s + (Number(p.extraBedAmount) || 0), 0),
    isWhiteBill:         whiteBill,
    whiteBillRemark:     whiteBill ? String(whiteBillRemark).trim() : "",
    otherServicesPendingAmount: whiteBill ? 0 : Math.max(0, Number(otherServicesPendingAmount) || 0),
    otherServicesSettled: whiteBill ? true : !(Number(otherServicesPendingAmount) > 0),
    // Recorded ONLY when deferred (isBtc) — mirrors settleHotelBill's identical fields/rationale
    // (HotelTransaction.js schema comment). Fixes a real inconsistency: the mark-settled block
    // below previously had NO isBtc gate at all, so a merged BTC/HO-Advance bill was marking its
    // linked restaurant/banquet/service bills "settled" immediately — even though nothing had
    // actually been collected yet, the opposite of settleHotelBill's own (correct) behavior.
    pendingRestaurantBillIds:   isBtc ? (Array.isArray(restaurantBillIds) ? restaurantBillIds : []) : [],
    pendingBanquetBillIds:      isBtc ? (Array.isArray(banquetBillIds)    ? banquetBillIds    : []) : [],
    pendingOtherServiceBillIds: isBtc ? otherServiceBillIds : [],
    // Permanent record regardless of isBtc/whiteBill — see HotelTransaction.js schema comment.
    restaurantBillIds:   Array.isArray(restaurantBillIds) ? restaurantBillIds : [],
    banquetBillIds:      Array.isArray(banquetBillIds)    ? banquetBillIds    : [],
    otherServiceBillIds,
    // Edit Log (2026-11-02, user request) — see settleHotelBill's identical addition above.
    editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: `Merged bill created (${mergeBookingIds.length} bookings)` }],
  });

  // Mark ALL bookings (primary + merged) as checkedOut, and every one of their rooms dirty.
  // Atomic (2026-08-14, agent.md §12) — same booking/room desync risk as settleHotelBill,
  // multiplied here across N bookings and their rooms; see withTenantTransaction's own comment.
  const allBookingIds = [primaryBookingId, ...mergeBookingIds];
  await withTenantTransaction(req, async (session) => {
    await HotelBooking.updateMany({ _id: { $in: allBookingIds } }, { $set: { status: "checkedOut", billDraft: null, splitBillSession: null, mergeBillSession: null } }, { session });

    // Collect all room IDs (primary + its linked rooms + merged rooms + their linked rooms) → dirty
    const mergedBookings = await HotelBooking.find({ _id: { $in: mergeBookingIds } }).select("room linkedRooms").session(session);
    const mergedRoomIds  = mergedBookings.flatMap((b) => [b.room, ...(b.linkedRooms || [])]).filter(Boolean);
    const allRoomIds     = [primaryBooking.room, ...(primaryBooking.linkedRooms || []), ...mergedRoomIds];

    await HotelRoom.updateMany({ _id: { $in: allRoomIds } }, { $set: { status: "dirty", billPrinted: false, splitBillPending: false } }, { session });
  });

  // Mark any restaurant bills pulled in from any of the merged bookings as settled — they
  // came from multiple different bookingIds (primary + each merged booking), unlike the
  // single-booking checkout/split-settle flows, so filter by the whole set. Not for White Bill
  // or BTC/HO-Advance — nothing was actually paid, so those bills stay unsettled/collectable
  // (BTC's own copy is instead stored above as pendingRestaurantBillIds/etc., for
  // settleHotelTransaction to mark settled later once this bill is actually paid). The `!isBtc`
  // gate here was missing entirely before this fix (2026-08-14) — confirmed inconsistency vs.
  // settleHotelBill, which already had it.
  if (Array.isArray(restaurantBillIds) && restaurantBillIds.length && !isBtc && !whiteBill) {
    await PosTransaction.updateMany(
      { _id: { $in: restaurantBillIds }, hotelBookingId: { $in: allBookingIds } },
      { $set: { settledViaHotel: true }, $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "system", summary: "Settled via Hotel Checkout" } } }
    );
  }
  if (Array.isArray(banquetBillIds) && banquetBillIds.length && !isBtc && !whiteBill) {
    await BanquetReservation.updateMany(
      { _id: { $in: banquetBillIds }, billHotelBookingId: { $in: allBookingIds } },
      { $set: { billSettledViaHotel: true } }
    );
  }
  // Individually-billed Other Services (2026-07-10) — same convention, filtered across every
  // merged booking's id since these bills may have come from any of the rooms being merged.
  // paymentMethod: "btc" match added 2026-08-12 (brain.md §68) — same reasoning as
  // settleHotelBill's identical filter above.
  if (otherServiceBillIds.length && !isBtc && !whiteBill) {
    await HotelWalkInTransaction.updateMany(
      { _id: { $in: otherServiceBillIds }, hotelBookingId: { $in: allBookingIds }, $or: [{ postToRoom: true }, { paymentMethod: "btc" }], settled: false },
      // Split Payment leg breakdown (fix, 2026-08-17) — same gap as settleHotelBill's identical sweep.
      // totalPaid: "$totalAmount" (2026-08-18, found via Tally sync testing) — same fix as the
      // other two identical sweeps; aggregation-pipeline update needs updatePipeline: true (Mongoose 9).
      [{ $set: { settled: true, settledMethod: pm, settledAt: new Date(), totalPaid: "$totalAmount",
        ...(pm === "split" && { splitPayments: Array.isArray(splitPayments) ? splitPayments : [] }) } }],
      { updatePipeline: true }
    );
  }

  ok(res, { transaction }, 201);
});

// POST /hotel/billing/split-settle
// One booking, N payers — creates a separate HotelTransaction per payer, each with its own bill number.
// Room is marked dirty and booking checkedOut only once, after all transactions are created.
exports.splitSettle = catchAsync(async (req, res) => {
  const {
    bookingId, roomId,
    payers,             // [{ guestName, phone, companyName, gstin, amount, paymentMethod, bankTransferDetails, upiDetails, cardDetails }]
    roomRate, nights, roomCharges, planCharges,
    subtotal, discountAmount, taxableValue, cgstAmount, sgstAmount,
    accom5Total, accom18Total, accomCgst5, accomCgst18,
    otherServicesTotal, servicesCgst, servicesSgst, svc5Total, svc18Total, svcCgst5, svcCgst18,
    totalAmount, advancePaid,
    arrivalDate, departureDate, roomNumber, roomCategory,
    restaurantBillIds,
    notes,
  } = req.body;

  if (!bookingId || !roomId)
    throw new ErrorHandler("bookingId and roomId are required", 400);
  if (!Array.isArray(payers) || payers.length < 2)
    throw new ErrorHandler("At least 2 payers are required for split billing", 400);

  const booking = await HotelBooking.findById(bookingId);
  if (!booking) throw new ErrorHandler("Booking not found", 404);

  const isGstRegistered = !!(req.tenant?.gstRegistered);
  const totalAmt = Number(totalAmount) || 0;

  const VALID_PM = ["cash", "card", "upi", "wallet", "cheque", "btc", "banktransfer", "hoadvance"];

  const transactions = [];
  const businessDate = await getCurrentBusinessDate(req.tenant.tenantId);

  for (const payer of payers) {
    // Use client-provided billNo (pre-fetched on dialog open) so Final Bill and Payment Receipt match.
    // Only auto-generate if no billNo was sent (fallback for direct API calls).
    let billNo = String(payer.billNo || "").trim();
    if (!billNo) {
      billNo = await nextHotelBillNo(req.tenant);
    }

    const payerAmount = Number(payer.amount) || 0;
    const pm = VALID_PM.includes(payer.paymentMethod) ? payer.paymentMethod : "cash";

    // If the caller pre-calculated per-payer GST (e.g. room-split mode where each room
    // may have a different GST tier), use those values directly instead of prorating.
    // Otherwise fall back to fractional proration from the booking totals (split-billing mode).
    const fraction       = totalAmt > 0 ? payerAmount / totalAmt : 0;
    const payerCgst      = isGstRegistered
      ? (payer.cgstAmount != null
          ? Math.round(Number(payer.cgstAmount) * 100) / 100
          : Math.round(Number(cgstAmount) * fraction * 100) / 100)
      : 0;
    const payerSgst      = isGstRegistered
      ? (payer.sgstAmount != null
          ? Math.round(Number(payer.sgstAmount) * 100) / 100
          : Math.round(Number(sgstAmount) * fraction * 100) / 100)
      : 0;
    const payerTax       = payerCgst + payerSgst;
    const payerRoomRate  = payer.roomRate     != null ? Number(payer.roomRate)     : Number(roomRate) || 0;
    const payerRoomCharges = payer.roomCharges != null
      ? Math.round(Number(payer.roomCharges) * 100) / 100
      : Math.round(Number(roomCharges) * fraction * 100) / 100;
    const payerPlanCharges = payer.planCharges != null
      ? Math.round(Number(payer.planCharges) * 100) / 100
      : Math.round(Number(planCharges || 0) * fraction * 100) / 100;
    const payerTaxable   = payer.taxableValue != null
      ? Math.round(Number(payer.taxableValue) * 100) / 100
      : Math.round(Number(taxableValue) * fraction * 100) / 100;
    const payerRoomNum   = String(payer.roomNumber || roomNumber || "").trim();

    const tx = await HotelTransaction.create({
      booking:      bookingId,
      room:         roomId,
      invoiceNumber: generateInvoiceNumber(),
      billNo,
      businessDate,
      guestName:    String(payer.guestName   || "").trim(),
      phone:        String(payer.phone        || "").trim(),
      companyName:  String(payer.companyName  || "").trim(),
      gstin:        String(payer.gstin        || "").trim(),
      // State/Address/Pincode (2026-09-19, agent.md — same gap/fix as settleHotelBill above).
      // No booking-level fallback here unlike settleHotelBill/mergeBills — a split bill's payers
      // can genuinely be different guests/companies from the booking's own, so defaulting every
      // payer to the booking's address would be actively wrong for a non-primary payer.
      billingAddress:   String(payer.billingAddress   || "").trim(),
      billingState:     String(payer.billingState     || "").trim(),
      billingStateCode: String(payer.billingStateCode || "").trim(),
      billingPincode:   String(payer.billingPincode   || "").trim(),
      roomNumber:   payerRoomNum,
      roomCategory: String(roomCategory       || "").trim(),
      arrivalDate,  departureDate,
      nights:       Number(nights)            || 1,
      roomRate:     payerRoomRate,
      roomCharges:  payerRoomCharges,
      planCharges:  payerPlanCharges,
      subtotal:     Math.round(Number(subtotal)    * fraction * 100) / 100,
      discountAmount: Math.round(Number(discountAmount) * fraction * 100) / 100,
      taxableValue: payerTaxable,
      cgstAmount:   payerCgst,
      sgstAmount:   payerSgst,
      taxAmount:    payerTax,
      // GST-slab bucketing + Other Services breakdown, prorated by the same fraction as every
      // other money field above — persisted so a later reprint can reconstruct the same GST/HSN
      // and Other Services sections the live split-bill print shows immediately after this call.
      accom5Total:  isGstRegistered ? Math.round(Number(accom5Total)  * fraction * 100) / 100 : 0,
      accom18Total: isGstRegistered ? Math.round(Number(accom18Total) * fraction * 100) / 100 : 0,
      accomCgst5:   isGstRegistered ? Math.round(Number(accomCgst5)   * fraction * 100) / 100 : 0,
      accomCgst18:  isGstRegistered ? Math.round(Number(accomCgst18)  * fraction * 100) / 100 : 0,
      otherServicesTotal: Math.round(Number(otherServicesTotal) * fraction * 100) / 100,
      servicesCgst: isGstRegistered ? Math.round(Number(servicesCgst) * fraction * 100) / 100 : 0,
      servicesSgst: isGstRegistered ? Math.round(Number(servicesSgst) * fraction * 100) / 100 : 0,
      svc5Total:    Math.round(Number(svc5Total)  * fraction * 100) / 100,
      svc18Total:   Math.round(Number(svc18Total) * fraction * 100) / 100,
      svcCgst5:     isGstRegistered ? Math.round(Number(svcCgst5)  * fraction * 100) / 100 : 0,
      svcCgst18:    isGstRegistered ? Math.round(Number(svcCgst18) * fraction * 100) / 100 : 0,
      totalAmount:  payerAmount,
      advancePaid:  0,
      // Stored balanceDue (fixed 2026-08-24) — was hardcoded 0 for every payer regardless of their
      // chosen method, even though BTC is a real, selectable per-payer option in this split flow
      // (HotelSplitDialog.jsx's PAYMENT_METHODS). A BTC payer's sub-bill was saved with nothing
      // marked due despite nothing actually being collected — Billing Register read that stored 0
      // and showed it as fully settled. HO Advance included too, same not-yet-collected convention
      // this checkout flow already uses elsewhere (settleHotelBill's isBtc = pm==='btc'||pm==='hoadvance').
      balanceDue:   (pm === "btc" || pm === "hoadvance") ? payerAmount : 0,
      totalPaid:    payerAmount,
      paymentMethod: pm,
      // Payment reference details (2026-08-14) — same fields/shape as settleHotelBill's own
      // top-level bankTransferDetails/upiDetails/cardDetails, just per-payer here since a split
      // bill has multiple independent payment methods. Previously never destructured or written
      // at all — a card/UPI/bank-transfer split payer's reference was silently dropped even when
      // the client captured it, so a later reprint of that specific transaction could never show
      // it (unlike a regular checkout, whose schema fields these already reuse unchanged).
      bankTransferDetails: payer.bankTransferDetails || {},
      upiDetails:   payer.upiDetails  || {},
      cardDetails:  payer.cardDetails || {},
      // HO Advance (2026-08-11) treated identically to BTC — deferred tag, nothing collected yet.
      status:       (pm === "btc" || pm === "hoadvance") ? "settlement_pending" : "paid",
      settledBy:    req.user?._id || null,
      notes:        String(notes || "").trim(),
      isSplitBill:  true,
      splitTag:     String(payer.guestName || "").trim(),
      // Edit Log (2026-11-02, user request) — see settleHotelBill's identical addition above.
      editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: "Split bill created" }],
    });

    transactions.push(tx);
  }

  // Checkout booking and mark room(s) dirty — only once. Atomic (2026-08-14, agent.md §12) —
  // same booking/room desync risk as settleHotelBill; see withTenantTransaction's own comment.
  // Use booking.room (primary) so settling via a linked roomId still marks the primary dirty.
  await withTenantTransaction(req, async (session) => {
    await HotelBooking.findByIdAndUpdate(bookingId, { status: "checkedOut", billDraft: null, splitBillSession: null, mergeBillSession: null }, { session });
    await HotelRoom.findByIdAndUpdate(booking.room, { status: "dirty", billPrinted: false, splitBillPending: false }, { session });
    if (booking.linkedRooms?.length) {
      await HotelRoom.updateMany({ _id: { $in: booking.linkedRooms } }, { $set: { status: "dirty", billPrinted: false, splitBillPending: false } }, { session });
    }
  });

  // Mark any included restaurant bills as settled — not while ANY payer is still
  // BTC/HO-Advance-deferred (2026-08-14 fix, mirrors settleHotelBill/mergeBills). This was
  // previously unconditional here — a split bill with even one deferred payer would still mark
  // every restaurant bill "settled" immediately, though nothing for that payer's share was
  // actually collected. Split billing has no single "whole bill" transaction to attribute a
  // pending reference to (multiple payer transactions), so it's stored on the first
  // deferred payer's own transaction instead — the natural place to look for it later.
  const deferredTx = transactions.find((tx) => tx.status === "settlement_pending");
  if (Array.isArray(restaurantBillIds) && restaurantBillIds.length) {
    if (deferredTx) {
      await HotelTransaction.findByIdAndUpdate(deferredTx._id, { pendingRestaurantBillIds: restaurantBillIds });
    } else {
      await PosTransaction.updateMany(
        { _id: { $in: restaurantBillIds }, hotelBookingId: bookingId },
        { $set: { settledViaHotel: true }, $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "system", summary: "Settled via Hotel Checkout" } } }
      );
    }
  }

  ok(res, { transactions }, 201);
});

// POST /hotel/billing/isolate-rooms
// Detaches linked rooms into independent bookings so each can be billed separately.
// groups = [{ roomIds: ['id1', 'id2', ...] }] — first roomId in each group becomes that group's primary.
// The group containing the original booking.room keeps the existing booking; all others get new ones.
exports.isolateRooms = catchAsync(async (req, res) => {
  const { bookingId, groups } = req.body;
  if (!bookingId || !Array.isArray(groups) || groups.length < 2) {
    throw new ErrorHandler('bookingId and at least 2 room groups are required', 400);
  }

  const booking = await HotelBooking.findById(bookingId);
  if (!booking) throw new ErrorHandler('Booking not found', 404);
  if (booking.status !== 'checkedIn') throw new ErrorHandler('Only checked-in bookings can be isolated', 400);

  const primaryRoomId = String(booking.room);

  // Identify which group the original primary room belongs to
  const primaryGroupIdx = groups.findIndex((g) =>
    (g.roomIds || []).map(String).includes(primaryRoomId)
  );
  if (primaryGroupIdx === -1) throw new ErrorHandler('Primary room must be present in one of the groups', 400);

  const primaryGroupRoomIds = (groups[primaryGroupIdx].roomIds || []).map(String);
  const otherGroups         = groups.filter((_, i) => i !== primaryGroupIdx);

  // Room-number lookup for every room across every group — otherServices/restaurant
  // bills are keyed by roomNumber (string), not room ObjectId, so we need this to
  // split them correctly between the primary booking and each new isolated booking.
  const allRoomIds = groups.flatMap((g) => (g.roomIds || []).map(String));
  const allRoomDocs = await HotelRoom.find({ _id: { $in: allRoomIds } }).select('roomNumber');
  const roomNumberById = new Map(allRoomDocs.map((r) => [String(r._id), r.roomNumber]));
  const roomNumbersForGroup = (roomIds) =>
    roomIds.map((id) => roomNumberById.get(String(id))).filter(Boolean);

  const primaryGroupRoomNumbers = roomNumbersForGroup(primaryGroupRoomIds);
  const allKnownRoomNumbers     = roomNumbersForGroup(allRoomIds);

  // Trim original booking to only its own group's linked rooms
  const newLinkedRooms         = primaryGroupRoomIds.filter((id) => id !== primaryRoomId);
  const newLinkedRoomFoodPlans = (booking.linkedRoomFoodPlans || []).filter(
    (fp) => newLinkedRooms.includes(String(fp.room))
  );
  // Room-tagged rate periods belong to a single room — keep only this group's periods
  // (untagged periods are backward-compat/primary-room and always stay with the primary booking)
  const newRatePeriods = (booking.ratePeriods || []).filter(
    (p) => !p.room || primaryGroupRoomIds.includes(String(p.room))
  );
  // Other Services are tagged by roomNumber (string) — keep only services for rooms staying
  // in the primary group. A service with no/unrecognized roomNumber stays with the primary
  // booking (never silently dropped).
  const primaryOtherServices = (booking.otherServices || []).filter(
    (s) => !s.roomNumber || !allKnownRoomNumbers.includes(s.roomNumber) || primaryGroupRoomNumbers.includes(s.roomNumber)
  );
  await HotelBooking.findByIdAndUpdate(bookingId, {
    $set: {
      linkedRooms:         newLinkedRooms,
      linkedRoomFoodPlans: newLinkedRoomFoodPlans,
      ratePeriods:         newRatePeriods,
      otherServices:       primaryOtherServices,
      roomCount:           primaryGroupRoomIds.length,
    },
    // Edit Log (2026-11-03, user request — "each and every activity record in edit logs") —
    // another real gap: splitting rooms off this booking mutated it with zero editLog trail.
    $push: { editLog: { at: new Date(), by: req.user?.name || "", source: "system", summary: `${otherGroups.length} room group(s) split off into separate booking(s)` } },
  });

  // Create an independent booking for each other group
  const newBookingIds = [];
  for (const group of otherGroups) {
    const roomIds = (group.roomIds || []).map(String);
    if (!roomIds.length) continue;

    const [newPrimaryRoomId, ...newLinkedRoomIds] = roomIds;
    const newPrimaryRoom = await HotelRoom.findById(newPrimaryRoomId).select('roomCategory');

    const newPrimaryFoodPlan = (booking.linkedRoomFoodPlans || []).find(
      (fp) => String(fp.room) === newPrimaryRoomId
    )?.foodPlan;

    const groupLinkedFoodPlans = newLinkedRoomIds.map((rId) => {
      const fp = (booking.linkedRoomFoodPlans || []).find((f) => String(f.room) === rId);
      return fp ? { room: rId, foodPlan: fp.foodPlan } : null;
    }).filter(Boolean);

    // Only carry over rate periods tagged to a room in THIS group — untagged
    // (primary-room/backward-compat) periods stay with the original booking, not here.
    const groupRatePeriods = (booking.ratePeriods || []).filter(
      (p) => p.room && roomIds.includes(String(p.room))
    );

    // Other Services tagged to a room in this group move here too — otherwise they'd
    // stay attached to the original booking even though that room now bills separately.
    const groupRoomNumbers = roomNumbersForGroup(roomIds);
    const groupOtherServices = (booking.otherServices || []).filter(
      (s) => s.roomNumber && groupRoomNumbers.includes(s.roomNumber)
    );

    const created = await HotelBooking.create({
      room:                newPrimaryRoomId,
      roomCategory:        newPrimaryRoom?.roomCategory || undefined,
      mode:                booking.mode,
      status:              'checkedIn',
      bookingDate:         booking.bookingDate,
      guestName:           booking.guestName,
      phone:               booking.phone,
      dob:                 booking.dob,
      gender:              booking.gender,
      email:               booking.email,
      country:             booking.country,
      isForeigner:         booking.isForeigner,
      arrivedFrom:         booking.arrivedFrom,
      purposeOfVisit:      booking.purposeOfVisit,
      address:             booking.address,
      idType:              booking.idType,
      idNumber:            booking.idNumber,
      arrivalDate:         booking.arrivalDate,
      departureDate:       booking.departureDate,
      nights:              booking.nights,
      arrivalTime:         booking.arrivalTime,
      departureTime:       booking.departureTime,
      pax:                 booking.pax,
      roomCount:           roomIds.length,
      ratePeriods:         groupRatePeriods,
      otherServices:       groupOtherServices,
      bedType:             booking.bedType,
      foodPlan:            newPrimaryFoodPlan || booking.foodPlan,
      bookingType:         booking.bookingType,
      companyName:         booking.companyName  || '',
      gstin:               booking.gstin        || '',
      companyBookingId:    booking.companyBookingId || '',
      billingInstructions: booking.billingInstructions || '',
      advanceAmount:       0,
      mktSegment:          booking.mktSegment   || '',
      bookedVia:           booking.bookedVia    || '',
      specialInstructions: booking.specialInstructions || '',
      linkedRooms:         newLinkedRoomIds,
      linkedRoomFoodPlans: groupLinkedFoodPlans,
      active:              true,
      // Edit Log (2026-11-03, user request) — full lifecycle trail starting at creation, same
      // convention as every other "Created" entry in this codebase.
      editLog: [{ at: new Date(), by: req.user?.name || "", source: "system", summary: `Isolated from booking ${booking.bookingNo || bookingId}` }],
    });
    newBookingIds.push(created._id);

    // Re-point restaurant bills (settled + pending) for this group's rooms to the new
    // booking, so the isolated room's own Guest Account / checkout sees its own history
    // instead of it staying attached to the original booking it was split out of.
    if (groupRoomNumbers.length) {
      await PosTransaction.updateMany(
        { hotelBookingId: bookingId, hotelRoomNumber: { $in: groupRoomNumbers } },
        { $set: { hotelBookingId: created._id } }
      );
      await Order.updateMany(
        { hotelBookingId: bookingId, hotelRoomNumber: { $in: groupRoomNumbers }, orderType: 'room-service' },
        { $set: { hotelBookingId: created._id } }
      );
    }
  }

  ok(res, {
    message:            `Rooms isolated into ${groups.length} independent billing units`,
    newBookingsCreated: newBookingIds.length,
  });
});

// GET /hotel/billing/transactions/:id/payment-receipt
// Returns monetary payment details for a hotel FO bill and all its tagged bills.
// BTC (deferred company collection) is excluded — only cash/card/UPI/bank/cheque is returned.
// Only serves bills settled on or after 01/Oct/2026 IST (paidAt >= 2026-09-30T18:30:00Z).
exports.getPaymentReceipt = catchAsync(async (req, res) => {
  const tx = await HotelTransaction.findById(req.params.id).lean();
  if (!tx) throw new ErrorHandler("Transaction not found", 404);

  // Void bills have no receipt
  if (tx.status === 'void') return ok(res, { receipt: null });

  // Only serve receipts from 01/Oct/2026 IST onwards
  const OCT1_UTC = new Date('2026-09-30T18:30:00.000Z');
  if (!tx.paidAt || tx.paidAt < OCT1_UTC) return ok(res, { receipt: null });

  const BTC_METHODS = new Set(['btc', 'hoadvance']);

  // Normalise a bill's payment fields into flat receipt entries.
  // Returns { payments: [...], monetaryAmount: Number }
  function extractEntries(pm, totalPaid, splitPayments, cardDetails, upiDetails, bankTransferDetails, paidAt) {
    if (pm === 'split') {
      const legs = (splitPayments || []).filter(sp => !BTC_METHODS.has(sp.method));
      return {
        payments: legs.map(sp => ({
          method:          sp.method,
          amount:          sp.amount,
          cardNo:          sp.cardNo        || '',
          cardUtrId:       sp.cardUtrId     || '',
          upiTransactionId: sp.upiTransactionId || '',
          upiApp:          sp.upiApp        || '',
          bankName:        sp.bankName      || '',
          bankUtrId:       sp.utrId         || '',
          paidAt,
        })),
        monetaryAmount: legs.reduce((s, sp) => s + (sp.amount || 0), 0),
      };
    }
    if (BTC_METHODS.has(pm)) return { payments: [], monetaryAmount: 0 };
    return {
      payments: [{
        method:          pm,
        amount:          totalPaid,
        cardNo:          (cardDetails && cardDetails.cardNo)          || '',
        cardUtrId:       (cardDetails && cardDetails.utrId)           || '',
        upiTransactionId: (upiDetails && upiDetails.transactionId)    || '',
        upiApp:          (upiDetails && upiDetails.app)               || '',
        bankName:        (bankTransferDetails && bankTransferDetails.bankName) || '',
        bankUtrId:       (bankTransferDetails && bankTransferDetails.utrId)    || '',
        paidAt,
      }],
      monetaryAmount: totalPaid,
    };
  }

  const allPayments     = [];
  const billBifurcation = [];

  // 1. FO bill's own payment
  const foEntry = extractEntries(
    tx.paymentMethod, tx.totalAmount,
    tx.splitPayments, tx.cardDetails, tx.upiDetails, tx.bankTransferDetails,
    tx.paidAt
  );
  if (foEntry.monetaryAmount > 0) {
    allPayments.push(...foEntry.payments);
    billBifurcation.push({ billNo: tx.billNo, billType: 'hotel', amount: foEntry.monetaryAmount });
  }

  // 2. Tagged restaurant bills (PosTransaction)
  if (tx.restaurantBillIds && tx.restaurantBillIds.length) {
    const resBills = await PosTransaction.find({
      _id: { $in: tx.restaurantBillIds },
      settledViaHotel: true,
      status:          { $ne: 'void' },
    }).lean();
    for (const rb of resBills) {
      if (BTC_METHODS.has(rb.paymentMethod)) continue;
      // roomPostAmount is the clean rounded figure; fall back to totalPaid + roundOff
      const amount = rb.roomPostAmount || Math.round((rb.totalPaid || 0) + (rb.roundOff || 0));
      const entry  = extractEntries(
        rb.paymentMethod, amount,
        rb.splitPayments, rb.cardDetails, rb.upiDetails, rb.bankTransferDetails,
        tx.paidAt
      );
      if (entry.monetaryAmount > 0) {
        allPayments.push(...entry.payments);
        billBifurcation.push({ billNo: rb.billNo, billType: 'restaurant', amount: entry.monetaryAmount });
      }
    }
  }

  // 3. Tagged banquet bills (BanquetReservation) — bill-prefixed fields
  if (tx.banquetBillIds && tx.banquetBillIds.length) {
    const banquetBills = await BanquetReservation.find({
      _id: { $in: tx.banquetBillIds },
      billSettledViaHotel: true,
    }).lean();
    for (const bb of banquetBills) {
      if (BTC_METHODS.has(bb.billPaymentMethod)) continue;
      const bpm = bb.billPaymentMethod;
      if (bpm === 'split') {
        const legs = (bb.billSplitPayments || []).filter(sp => !BTC_METHODS.has(sp.method));
        const amt  = legs.reduce((s, sp) => s + (sp.amount || 0), 0);
        if (amt > 0) {
          legs.forEach(sp => allPayments.push({
            method:          sp.method,
            amount:          sp.amount,
            cardNo:          sp.cardNo        || '',
            cardUtrId:       sp.cardUtrId     || '',
            upiTransactionId: sp.upiTransactionId || '',
            upiApp:          sp.upiApp        || '',
            bankName:        sp.bankName      || '',
            bankUtrId:       sp.utrId         || '',
            paidAt:          tx.paidAt,
          }));
          billBifurcation.push({ billNo: bb.billNumber, billType: 'banquet', amount: amt });
        }
      } else if (bpm) {
        allPayments.push({
          method:          bpm,
          amount:          bb.billFinalAmount,
          cardNo:          bb.billCardNo              || '',
          cardUtrId:       bb.billCardUtr             || '',
          upiTransactionId: bb.billUpiTransactionId   || '',
          upiApp:          bb.billUpiApp              || '',
          bankName:        bb.billBankTransferBankName || '',
          bankUtrId:       bb.billBankTransferUtr     || '',
          paidAt:          tx.paidAt,
        });
        billBifurcation.push({ billNo: bb.billNumber, billType: 'banquet', amount: bb.billFinalAmount });
      }
    }
  }

  // 4. Tagged other-service bills (HotelWalkInTransaction)
  // postToRoom bills keep paymentMethod='room'; the real collected method is in settledMethod.
  if (tx.otherServiceBillIds && tx.otherServiceBillIds.length) {
    const osBills = await HotelWalkInTransaction.find({
      _id: { $in: tx.otherServiceBillIds },
      settled: true,
    }).lean();
    for (const ob of osBills) {
      const effectivePm = ob.postToRoom ? ob.settledMethod : ob.paymentMethod;
      if (!effectivePm || BTC_METHODS.has(effectivePm)) continue;
      const entry = extractEntries(
        effectivePm, ob.totalPaid || ob.totalAmount,
        ob.splitPayments, ob.cardDetails, ob.upiDetails, ob.bankTransferDetails,
        tx.paidAt
      );
      if (entry.monetaryAmount > 0) {
        allPayments.push(...entry.payments);
        billBifurcation.push({ billNo: ob.billNo, billType: 'other-services', amount: entry.monetaryAmount });
      }
    }
  }

  const totalReceiptAmount = billBifurcation.reduce((s, b) => s + b.amount, 0);
  if (totalReceiptAmount === 0) return ok(res, { receipt: null });

  ok(res, {
    receipt: {
      receiptDate:         tx.businessDate,
      partyName:           tx.guestName    || '',
      companyName:         tx.companyName  || (tx.btcDetails && tx.btcDetails.companyName) || '',
      foBillNo:            tx.billNo,
      totalBillAmount:     tx.totalAmount,
      totalReceiptAmount,
      paymentDetails:      allPayments,
      billBifurcation,
    },
  });
});
