const mongoose = require("mongoose");

const reservationSchema = new mongoose.Schema({
  name:    { type: String, trim: true, maxlength: 120 },
  date:    { type: String, trim: true, maxlength: 20 },
  time:    { type: String, trim: true, maxlength: 50 },
  phone:   { type: String, trim: true, maxlength: 30 },
  guests:  { type: Number, min: 1, max: 100 },
  advance: { type: Number, default: 0, min: 0 },
});

const restaurantTableSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    area: { type: String, required: true, trim: true, maxlength: 80 },
    // Explicit Bar/Dining flag (added 2026-07-05) — previously inferred purely from whether
    // `area` text contained the substring "BAR", which made it impossible to create a Bar-section
    // area named e.g. "Indoor"/"Outdoor" (mirroring Dining's zone names) since the classification
    // had no way to know which section you intended, only what the text said. Existing tables
    // created before this field existed have no `isBar` key at all in the DB (`.lean()` reads
    // return it as `undefined`, not `false`) — every read site must fall back to the legacy
    // text-match for those, and only trust this field when it's explicitly set.
    isBar: { type: Boolean, default: false },
    // Channel Master zone (2026-11-22) — which Channel Master entry this table belongs to (feeds
    // the Floor pill switcher and the Order.orderType a new order on this table gets). "" means
    // legacy/unset — resolveTableZoneKey(table) in tableController.js falls back to isBar in that
    // case, so existing tables never need a migration. isBar itself is kept in sync (true only when
    // zoneKey === "bar") purely so the ~15 existing isBar-reading tax/billing-sequence/Tally call
    // sites keep working unchanged for the two built-in zones.
    zoneKey: { type: String, trim: true, default: "" },
    seats: { type: Number, required: true, min: 1 },
    guestsCurrent: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["Available", "Occupied", "Reserved", "Cleaning"],
      default: "Available",
    },
    runningBill: { type: Number, default: 0, min: 0 },
    // Set directly by staff action (Print Final Bill in ProcessPaymentDialog, via
    // tableController.markTableBillPrinted) — NOT derived from order line items, so it's left
    // untouched by the routine order-edit recalculation in orderController.recalculateTableTotals.
    // Lets the floor grid show a distinct "Bill Printed / awaiting payment" color, and lets
    // re-opening this table's dialog resume straight at the Payment step. Always reset to false
    // the moment the table genuinely clears (every direct status reset to Available/Cleaning, plus
    // the "no active orders left" branch of recalculateTableTotals, must include this).
    billPrinted: { type: Boolean, default: false },
    // Bill number drawn off the shared sequence (posController.getNextBillNo) for this table's
    // CURRENT occupancy, persisted the moment ProcessPaymentDialog first fetches one — well before
    // billPrinted/billDraft exist (those are only written once Print Final Bill is actually
    // clicked). Reusing this on every dialog reopen is what stops the sequence from being burned
    // on every open/close cycle (brain.md §26.7). Cleared to "" at the exact same sites that reset
    // billPrinted to false below, so a table's next, new occupancy always starts clean.
    reservedBillNo: { type: String, trim: true, default: "" },
    // Which bill that number was drawn for, with separate food and bar bills.
    reservedBillPart: { type: String, trim: true, default: "" },
    // Snapshot of Customer Details step fields captured at the same moment billPrinted is set —
    // purely a UI resume convenience for re-opening the Payment step pre-filled; the actual
    // checkout still recomputes/validates everything fresh and is never sourced from this.
    billDraft: {
      customerName: { type: String, trim: true, default: "" },
      customerPhone: { type: String, trim: true, default: "" },
      customerAddress: { type: String, trim: true, default: "" },
      isCompany: { type: Boolean, default: false },
      companyName: { type: String, trim: true, default: "" },
      gstin: { type: String, trim: true, default: "" },
      // Customer/company State, State Code and Pincode (2026-10-02) — typed on the Payment step and
      // printed on the GST bill. Were never snapshotted here, so reopening the Payment dialog after
      // Print Final Bill restored name/address/GSTIN but blanked these three, and the second bill
      // print came out without them.
      billingState: { type: String, trim: true, default: "" },
      billingStateCode: { type: String, trim: true, default: "" },
      billingPincode: { type: String, trim: true, default: "" },
      discountAmount: { type: Number, default: 0 },
      // The birthday or anniversary offer on the printed bill, so reopening it keeps the offer.
      specialOffer: { type: mongoose.Schema.Types.Mixed, default: undefined },
      discountLabel: { type: String, trim: true, default: "" },
      // Raw discount type/value (2026-08-10) — discountAmount/discountLabel above are already the
      // COMPUTED result (a ₹ figure + display text), which isn't enough to losslessly restore
      // ProcessPaymentDialog.jsx's own appliedOverallDisc ({type,value}) on resume — without these
      // two, reopening a printed bill after navigating away silently dropped the discount from the
      // checkout total entirely (agent.md session note), even though the guest's printed bill
      // already showed it applied. discountType/"percent"|"flat" mirrors appliedOverallDisc.type.
      discountType: { type: String, trim: true, default: "" },
      discountValue: { type: Number, default: 0 },
      // Discount Reason (2026-10-01) — typed on the Payment step when "Discount Reason Mandatory"
      // is on. Was never snapshotted here, so reopening the Payment dialog after Print Final Bill
      // restored name/phone/discount but wiped the reason, blocking Confirm until retyped.
      discountReason: { type: String, trim: true, default: "" },
      // Bill number reserved off the shared sequence (BillSequence, posController.getNextBillNo)
      // when the Final Bill was printed — carried in the resume-snapshot so reopening this
      // table's dialog reuses it instead of drawing a new number off the sequence every time.
      billNo: { type: String, trim: true, default: "" },
      billPart: { type: String, trim: true, default: "" },
      // Separate food / bar bills: each part keeps its own printed snapshot and drawn number here, so
      // printing one never wipes the other. Cleared together with billDraft whenever the table resets.
      parts: { type: mongoose.Schema.Types.Mixed, default: undefined },
      // Bill Generated Date (2026-10-29, user request) — fixed the FIRST time Final Bill is
      // printed, same immutability principle as billNo above: a later reprint never re-stamps it.
      // Read back into PosTransaction.billGeneratedDate at posController's real checkout, since
      // billDraft itself gets cleared (EMPTY_BILL_DRAFT) once that happens.
      billGeneratedDate: { type: String, trim: true, default: "" },
      savedAt: { type: Date, default: null },
    },
    // Split Bill session snapshot (2026-08-12) — mirrors billDraft's "resume across close/reopen"
    // purpose above, but for the Split Bill flow (SplitBillDialog.jsx), which previously had NO
    // server-side persistence at all: the whole multi-bill session (which bills are printed, their
    // drawn bill numbers, which are paid, every per-bill config field) lived only in
    // RestaurantTablesPOSModule.jsx's local React state, so closing the Split Bill dialog before
    // finishing all bills silently lost everything, including already-printed bill numbers
    // (brain.md §65 follow-up). Mixed/untyped because SplitBillDialog's per-bill shape has many
    // optional payment-reference fields (cheque/bank/UPI/card) that already mirror client-side
    // state 1:1 (normalizedSplitBills in RestaurantTablesPOSModule.jsx) — typing every one here
    // would just be a second, easily-drifting copy of that shape. `orderNo` is included in the
    // saved shape so a session tied to a PREVIOUS order on this table (already abandoned or
    // completed, not just paused) is detected as stale and ignored on resume instead of being
    // silently resurrected onto a brand new, unrelated order. Cleared to null at every one of the
    // SAME sites that already reset billPrinted/reservedBillNo/billDraft (see the EMPTY_BILL_DRAFT
    // comment in posController.js/orderController.js) — must stay in sync with that list.
    splitBillSession: { type: mongoose.Schema.Types.Mixed, default: null },
    // The discount applied in Make Bill, kept when the dialog is closed without printing or paying.
    // Carries the order ids it was given on, so it never applies to a later guest (no reset needed).
    discountDraft: { type: mongoose.Schema.Types.Mixed, default: null },
    startedAt: { type: Date, default: null },
    reservations: { type: [reservationSchema], default: [] },
    mergedWith: [{ type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables" }],
    notes: { type: String, trim: true, default: "" },
    // Waiters who look after this table; they get its alerts (utils/tableWaiters.js). Empty = everyone.
    assignedWaiters: [{ type: mongoose.Schema.Types.ObjectId, ref: "StaffMembers" }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

restaurantTableSchema.index({ status: 1, area: 1, name: 1 });

const _RestaurantTable = mongoose.model("RestaurantTables", restaurantTableSchema);
module.exports = require("../utils/autoModel")("RestaurantTables", _RestaurantTable);
