const mongoose = require("mongoose");

const additionalGuestSchema = new mongoose.Schema({
  name:             { type: String, trim: true, default: "" },
  type:             { type: String, default: "Adult" },
  gender:           { type: String, default: "" },
  mobile:           { type: String, default: "" },
  idNumber:         { type: String, default: "" },
  isForeigner:      { type: Boolean, default: false },
  documents:        [{ label: { type: String, default: "" }, url: { type: String, default: "" }, uploadedAt: { type: Date, default: Date.now } }],
  indiaArrivalDate: { type: Date },
  stayDuration:     { type: String, default: "" },
  nationality:      { type: String, default: "" },
  passportNo:       { type: String, default: "" },
  passportIssueDate:{ type: Date },
  passportIssuedAt: { type: String, default: "" },
  visaNo:           { type: String, default: "" },
  visaIssueDate:    { type: Date },
  visaIssuedAt:     { type: String, default: "" },
  visaExpiry:       { type: Date },
}, { _id: false });

const hotelBookingSchema = new mongoose.Schema(
  {
    room:             { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms" },
    roomCategory:     { type: mongoose.Schema.Types.ObjectId, ref: "HotelRoomCategories" },
    mode:             { type: String, enum: ["reservation", "direct"], required: true },
    status:           { type: String, enum: ["reservation", "checkedIn", "checkedOut", "cancelled", "noShow"], default: "reservation" },
    bookingDate:      { type: Date, default: Date.now },

    // No Show tracking — set when a reservation's arrival date passes without check-in
    noShowAt:         { type: Date },
    noShowBy:         { type: String, default: "" },   // denormalized staff name (same convention as hotelGuestName etc.)
    noShowRemark:     { type: String, default: "" },
    // Two separate charges (split 2026-07-12 — previously one combined field): noShowCharges is
    // the ROOM-side penalty staff decides to retain from advanceAmount; noShowThirdPartyCharges is
    // the charge owed to/by the booking's third-party channel (HotelBookedVia.defaultCharge,
    // auto-filled but editable in Mark No Show). Kept as two fields because they're unrelated
    // amounts from unrelated parties — the guest's advance vs. the OTA's own policy — not a single
    // number, even though a single combined "Charges" textfield used to conflate them.
    noShowCharges:    { type: Number, default: 0 },    // penalty amount staff decides to retain from advanceAmount (ROOM charges)
    noShowThirdPartyCharges: { type: Number, default: 0 }, // charge owed to/by the third-party channel (Booked Via)

    // Cancellation tracking — set when a pending reservation is cancelled from Future Booking
    // Report before the guest ever arrives (distinct from No Show, where arrival date passed
    // without check-in, and from cancelBookingRooms, which cancels specific already-assigned
    // rooms and soft-deletes the booking via `active`). `active` is deliberately left untouched
    // here so a cancelled reservation stays visible in Future Booking Report (greyed out with a
    // "Cancelled" chip) instead of disappearing like a soft-deleted record.
    cancelledAt:      { type: Date },
    cancelledBy:      { type: String, default: "" },   // denormalized staff name
    cancelRemark:     { type: String, default: "" },

    // Complimentary Room (added 2026-07-13) — staff can flag a reservation complimentary at
    // booking-creation (or edit) time, before the guest ever checks out. Mirrors the existing
    // isWhiteBill/whiteBillRemark mechanism on HotelTransaction (set at Make Bill time) — this is
    // the booking-level DECLARATION of intent, captured earlier in the flow, so Make Bill can
    // auto-apply the no-charge checkout instead of requiring a second manual toggle at checkout.
    // Gated tenant-side by the same `whiteBillEnabled` flag as White Bill (hotelMasterController.js).
    isComplimentary:      { type: Boolean, default: false },
    complimentaryRemark:  { type: String, trim: true, default: "" },

    // Early Checkout tracking — set when a checked-in guest departs before the booked departureDate.
    // originalDepartureDate preserves the date the stay was booked for (set once, on first early
    // checkout); departureDate itself is shortened to the actual date so billing/nights recompute
    // correctly through the existing checkout flow (agent.md early-checkout research doc).
    originalDepartureDate: { type: Date },
    earlyCheckoutAt:      { type: Date },
    earlyCheckoutBy:      { type: String, default: "" },  // denormalized staff name
    earlyCheckoutRemark:  { type: String, default: "" },
    earlyCheckoutCharges: { type: Number, default: 0 },   // optional penalty staff notes for MIS — not a bill line item

    // Guest
    guestName:        { type: String, required: true, trim: true },
    phone:            { type: String, required: true, trim: true },
    dob:              { type: Date },
    gender:           { type: String, default: "" },
    email:            { type: String, trim: true, default: "" },
    country:          { type: String, default: "India" },
    isForeigner:      { type: Boolean, default: false },
    arrivedFrom:      { type: String, default: "" },
    purposeOfVisit:   { type: String, default: "" },
    address:          { type: String, default: "" },
    idType:           { type: String, default: "" },
    idNumber:         { type: String, default: "" },

    // Stay
    arrivalDate:      { type: Date, required: true },
    departureDate:    { type: Date, required: true },
    nights:           { type: Number, default: 1, min: 1 },
    arrivalTime:      { type: String, default: "" },
    departureTime:    { type: String, default: "" },
    pax:              { type: Number, default: 1, min: 1 },
    roomCount:        { type: Number, default: 1, min: 1 },
    ratePeriods: [{
      room:       { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms" },  // omitted = primary room (backward compat / single-room bookings)
      fromDate:   { type: Date },
      toDate:     { type: Date },
      roomRate:   { type: Number, default: 0 },  // ALWAYS the GST-exclusive base — see rateInputMode below
      planCharge: { type: Number, default: 0 },  // food plan extraCharge at booking time
      discount:   { type: Number, default: 0 },  // Room Tariff discount % only (see planDiscount below)
      // Plan Discount % (2026-09-27, agent.md) — separate from the room's own `discount` above, so
      // Food Plan can be discounted independently. Default 0 preserves every existing booking's
      // amount unchanged (agent.md §8).
      planDiscount: { type: Number, default: 0, min: 0, max: 100 },
      pax:        { type: Number, default: 1 },
      foodPlan:   { type: mongoose.Schema.Types.ObjectId, ref: "HotelFoodPlans" },
      nights:     { type: Number, default: 1 },
      amount:     { type: Number, default: 0 },  // roomRate×nights×(1−discount%) + planCharge×nights×(1−planDiscount%)
      // GST entry mode (2026-07-16) — how staff typed the rate, NOT how it's stored. `roomRate`
      // above is always the exclusive base regardless of this value, so every downstream
      // consumer (billing, reports, print) needs zero changes — this pair exists purely so
      // re-opening Edit Booking can show staff what they actually typed instead of a lossy
      // back-converted exclusive figure. Absent (undefined) on any booking created before this
      // field existed — always read as "exclusive" (agent.md §8, matches the only behavior that
      // has ever existed). See client/src/utils/hotelGst.js's splitInclusiveAmount().
      rateInputMode:       { type: String, enum: ["exclusive", "inclusive"], default: "exclusive" },
      rateInclusiveAmount: { type: Number, default: 0 },  // only meaningful when rateInputMode === "inclusive"
      // Extra Bed (2026-09-10, agent.md) — an optional add-on per rate period. extraBedRate is
      // per bed, per night (same convention as roomRate); extraBedAmount is the computed total
      // (qty × rate × nights), included in `amount` above AND folded into the GST-slab decision
      // (client/src/utils/hotelGst.js's gstRateEachSide) alongside roomRate+planCharge, since a
      // room under the ₹7500 threshold alone can cross into the 18% slab once the bed charge is
      // added. Defaults preserve every existing booking's behavior unchanged (no extra bed).
      extraBedEnabled: { type: Boolean, default: false },
      extraBedQty:     { type: Number, default: 0, min: 0 },
      extraBedRate:    { type: Number, default: 0, min: 0 },
      // Extra Bed Discount (2026-09-27, agent.md) — separate from the room's own `discount` above;
      // applies only to the bed charge (qty × rate × nights), never to roomRate/planCharge. Default
      // 0 preserves every existing booking's amount unchanged (agent.md §8).
      extraBedDiscount: { type: Number, default: 0, min: 0, max: 100 },
      extraBedAmount:  { type: Number, default: 0, min: 0 },
      _id: false,
    }],

    // Master refs (stored as IDs — populated on read)
    bedType:          { type: mongoose.Schema.Types.ObjectId, ref: "HotelBedTypes" },
    foodPlan:         { type: mongoose.Schema.Types.ObjectId, ref: "HotelFoodPlans" },
    bookingType:      { type: mongoose.Schema.Types.ObjectId, ref: "HotelBookingTypes" },

    // External reservation reference (2026-07-10) — the source system's own reservation code,
    // e.g. a bulk-imported Excel "Res. ID" (FBSLG/0032/24-25) or a future channel-manager (STAAH)
    // booking reference. Distinct from companyBookingId, which is the corporate client's own
    // booking reference, not the property's/channel's reservation code. Left unset (not "") for
    // normal UI-created bookings so it never collides with imported/synced records.
    resId:            { type: String, trim: true, index: true },

    // Internal booking number (2026-07-15) — a real, persisted, per-tenant sequential reference
    // (`BK/26-27/000123`), generated once at creation via BillSequence (same atomic-counter
    // mechanism/format as hotel bill numbers — see nextBookingNo() in hotelMasterController.js).
    // Added because Booking Register's "Order No." column previously fell back to the raw 24-char
    // Mongo _id (unreadable) for any booking without an external resId — a client-side computed
    // sequence was tried first but rejected as not stable enough for a register/audit report (it
    // shifts if bookings are added/removed). Left unset on bookings created before this field
    // existed (agent.md §8 — absent, not backfilled); display falls back to resId, then this, then
    // _id as a last resort for those older records.
    bookingNo:        { type: String, trim: true, index: true },

    // External booking-channel reference (2026-09-20) — set when this reservation was created or
    // last touched by an external feed sync (server/utils/bookingChannelSync.js), e.g. the WBTDCL
    // government booking feed. `id` is that channel's own booking key (WBTDCL's `BookingKey`) —
    // together with `channel` this is the upsert/dedup key so repeated polling never creates
    // duplicate reservations for the same source booking. `raw` keeps the last payload received
    // for that record, for audit/debugging when a mapping question comes up later. Absent for
    // every booking created directly in the UI (agent.md §8) — never set except by a channel sync.
    externalRef: {
      channel:  { type: String, enum: ["wbtdcl", "staah"] },
      id:       { type: String, trim: true },
      syncedAt: { type: Date },
      raw:      { type: mongoose.Schema.Types.Mixed },
    },

    // Billing
    companyName:      { type: String, trim: true, default: "" },
    gstin:            { type: String, trim: true, default: "" },
    // Company's billing address (2026-07-28) — distinct from the guest's own `address` field
    // above; mirrors the billingAddress field Other Services/Restaurant company bills already
    // have, which HotelBooking never got an equivalent for until now.
    companyAddress:   { type: String, trim: true, default: "" },
    companyBookingId: { type: String, trim: true, default: "" },
    // GST auto-lookup (2026-07-30) — auto-filled from companyName's GSTIN via the new GST lookup
    // feature (see server/utils/gstProviders/), but always editable afterward like every other
    // field here. Absent on every booking created before this shipped (agent.md §8) — printed
    // invoices simply omit these lines rather than showing blank labels for old bookings.
    companyState:     { type: String, trim: true, default: "" },
    companyStateCode: { type: String, trim: true, default: "" },
    companyPincode:   { type: String, trim: true, default: "" },
    billingInstructions: { type: String, default: "" },
    advanceAmount:    { type: Number, default: 0, min: 0 },
    // Payment method + reference for the advance itself (2026-07-19) — distinct from the
    // room bill's own paymentMethod/bankTransferDetails/upiDetails/cardDetails on
    // HotelTransaction (set later at checkout, for the *remaining balance*). Same required/
    // optional convention as every other payment-detail capture in this app: Bank Transfer's
    // pair required, UPI/Card optional. Empty/"" is correct for every pre-existing booking and
    // any booking with no advance at all — not every reservation takes one.
    advancePaymentMethod: { type: String, trim: true, default: "" },
    advanceBankTransferDetails: { bankName: { type: String, trim: true, default: "" }, utrId: { type: String, trim: true, default: "" } },
    advanceUpiDetails:          { transactionId: { type: String, trim: true, default: "" }, app: { type: String, trim: true, default: "" } },
    advanceCardDetails:         { cardNo: { type: String, trim: true, default: "" }, utrId: { type: String, trim: true, default: "" } },
    // advancePaidAt (2026-10-27) — timestamp of when the advance was actually collected; set on
    // create (when advanceAmount > 0) and on update (when advance is added to an existing booking).
    // Used by DayEndReport to bucket the advance on the correct collection day instead of createdAt.
    advancePaidAt: { type: Date },
    // Receipt Summary (2026-10-31, agent.md, Guest Account feature) — advanceAmount above is a
    // running TOTAL only; every prior edit to it (createBookingRecord at booking time,
    // updateBooking for a later top-up) overwrote the previous payment-method/reference fields
    // with no trace of WHEN or via WHAT MODE each individual chunk came in, across a multi-day
    // stay. receiptEntries is the append-only ledger that fixes that gap: one entry per actual
    // money-in event collected against the room/accommodation side of the account (NOT
    // restaurant/Other-Services bills — those already have their own paidAt/roomSettledAt/
    // settledAt and are read directly for Receipt Summary instead of duplicated here). Pushed by
    // createBookingRecord (the very first advance) and updateBooking (any later increase only —
    // a decrease/correction is not a new receipt, so no entry for that).
    receiptEntries: [{
      amount: { type: Number, required: true },
      method: { type: String, trim: true, default: "" },
      date:   { type: Date, default: Date.now },
      bankTransferDetails: { bankName: { type: String, trim: true, default: "" }, utrId: { type: String, trim: true, default: "" } },
      upiDetails:          { transactionId: { type: String, trim: true, default: "" }, app: { type: String, trim: true, default: "" } },
      cardDetails:         { cardNo: { type: String, trim: true, default: "" }, utrId: { type: String, trim: true, default: "" } },
      chequeDetails:       { chequeNo: { type: String, trim: true, default: "" }, chequeDate: { type: String, trim: true, default: "" }, bankName: { type: String, trim: true, default: "" } },
      collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    }],
    mktSegment:       { type: String, default: "" },
    bookedVia:        { type: String, default: "" },
    // isOta (2026-10-14) — snapshot of HotelBookedVia.isOta at the moment `bookedVia` was set on
    // this booking (hotelMasterController's resolveIsOta), not a live lookup. Snapshotting keeps
    // this booking's OTA flag stable even if the Booked Via master entry is edited/renamed later —
    // same "capture at the time" convention as every other denormalized booking-time field here.
    // Default false so every pre-existing booking (created before this field existed) reads as
    // not-OTA rather than throwing off Tally/report totals, agent.md §8.
    isOta:            { type: Boolean, default: false },

    // Foreigner (primary guest)
    indiaArrivalDate: { type: Date },
    stayDuration:     { type: String, default: "" },
    nationality:      { type: String, default: "" },
    passportNo:       { type: String, default: "" },
    passportIssueDate:{ type: Date },
    passportIssuedAt: { type: String, default: "" },
    visaNo:           { type: String, default: "" },
    visaIssueDate:    { type: Date },
    visaIssuedAt:     { type: String, default: "" },
    visaExpiry:       { type: Date },

    additionalGuests: { type: [additionalGuestSchema], default: [] },
    specialInstructions: { type: String, default: "" },
    // Guest Special Requests (2026-07-09) — ad hoc requests captured during reservation or
    // edit, e.g. "arrange airport cab", "extra pillow". Distinct from specialInstructions
    // (a single billing-wide note applied across hotel/restaurant/billing) — this is a
    // categorized, addable/removable list surfaced in the dedicated Guest Special Requests
    // report (client/src/views/hotel/reports/GuestSpecialRequestsReport.jsx).
    specialRequests: [{
      requestType: { type: String, trim: true, default: "Other" },
      details:     { type: String, trim: true, default: "" },
      _id: false,
    }],
    linkedRooms: [{ type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms" }],
    // Resume snapshot for HotelBillingDialog's "Print Final Bill" (Final Bill step, before the
    // Payment step/actual settle) — mirrors RestaurantTable.billDraft (see brain.md §26/§27).
    // Lives on the booking (not per-room) since one booking's bill covers its primary + all
    // linked rooms together. `itemCheckSubmitted` is the critical field: Item Check (the dialog's
    // step 1) performs a real, non-idempotent server mutation (inventory deduction + Other
    // Services append, hotelBillingController.recordInventoryCheckoutUsageEntry/
    // appendOtherServicesEntry) — resuming MUST restore this as true so the dialog never re-runs
    // that step and double-charges/double-deducts. `billNo` is likewise preserved so the number
    // already printed on the physical bill matches what actually gets settled later, instead of
    // silently burning a second sequence number on re-open.
    billDraft: {
      billNo: { type: String, trim: true, default: "" },
      // Bill Generated Date (2026-10-29, user request) — fixed the FIRST time Final Bill is
      // printed, same immutability principle as billNo above: a later reprint (even same-booking,
      // days later) must never re-stamp it. Named "billGeneratedDate", NOT "billDate" — that name
      // is already taken by HotelTransaction.businessDate elsewhere in this app (printed bill's own
      // "Bill Date" label/Billing Register's "Bill Date" column — left completely untouched by
      // this, still means exactly what it always has). Also deliberately separate from
      // paidAt/Payment Receipt Date (unchanged). Not shown on any print template yet — a new,
      // backend-only field. See hotelBillingController.markHotelBillPrinted, which reads this back
      // before overwriting so it only ever gets set once per booking's checkout.
      billGeneratedDate: { type: String, trim: true, default: "" },
      itemCheckSubmitted: { type: Boolean, default: false },
      discType: { type: String, trim: true, default: "percent" },
      discValue: { type: Number, default: 0 },
      method: { type: String, trim: true, default: "cash" },
      notes: { type: String, trim: true, default: "" },
      includeFood: { type: Boolean, default: false },
      includeBar: { type: Boolean, default: false },
      includeBanquet: { type: Boolean, default: false },
      includeOtherServices: { type: Boolean, default: true },
      planSeparate: { type: Boolean, default: false },
      savedAt: { type: Date, default: null },
    },
    // Split Bill session snapshot (2026-08-12, brain.md §65 follow-up) — mirrors billDraft's
    // resume purpose above, but for HotelSplitDialog's "Split Billing Within Room" mode, which
    // previously had NO server-side persistence at all: `payers`/`splitBillNos` lived only in
    // that dialog's local React state and were unconditionally wiped every time it reopened, so
    // printing one payer's Final Bill (a real bill number, physically handed to a guest) and then
    // closing/refreshing before finishing the rest silently lost it — the next print drew a
    // brand-new number. Mixed/untyped for the same reason as RestaurantTable.splitBillSession:
    // HotelSplitDialog's payer shape has several optional payment-reference fields that already
    // mirror client-side state 1:1; typing them here would just be a second, easily-drifting copy.
    splitBillSession: { type: mongoose.Schema.Types.Mixed, default: null },
    // Merge Bill session snapshot (2026-08-12, brain.md §65 follow-up) — same gap, worse: the
    // dialog's own prior code comments explicitly documented "no resume/reuse concept" as an
    // intentional design assumption. Saves selected rooms/bookings, payment config, and the drawn
    // bill number as they're set, so closing mid-merge is no longer a full loss.
    mergeBillSession: { type: mongoose.Schema.Types.Mixed, default: null },
    linkedRoomFoodPlans: [{
      room:     { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms" },
      foodPlan: { type: mongoose.Schema.Types.ObjectId, ref: "HotelFoodPlans" },
      _id: false,
    }],
    categorySelections: [{
      roomCategory: { type: mongoose.Schema.Types.ObjectId, ref: "HotelRoomCategories" },
      count:        { type: Number, default: 1, min: 1 },
    }],
    // Category-only reservation rate quote (2026-08-22) — Quick Reservation lets staff type a
    // rate even when only a room CATEGORY was picked (no specific room yet to attach a real
    // ratePeriods entry to — that array needs an actual room). Previously that typed rate was
    // silently discarded at save time; this captures it so it can be applied to whichever real
    // room(s) eventually get assigned (checkIn's reconciliation, hotelMasterController.js, or
    // HotelRoomBookingDialog.jsx's edit-mode fresh-init when staff assigns a room before
    // check-in) instead of falling back to that room's own flat master rate. Left unset for
    // every booking created with a specific room from the start (agent.md §8) — never read
    // once real ratePeriods exist, so it's safe to leave in place afterward as a historical
    // record of what was quoted at reservation time.
    categoryRateQuote: {
      roomRate:            { type: Number, default: 0 },
      planCharge:          { type: Number, default: 0 },
      rateInputMode:       { type: String, enum: ["exclusive", "inclusive"], default: "exclusive" },
      rateInclusiveAmount: { type: Number, default: 0 },
      // Extra Bed (2026-09-19, agent.md — real bug: staff could enable Extra Bed + qty/rate on a
      // category-only Quick Reservation, but it was silently discarded the moment a real room got
      // assigned at check-in, since this quote object never had anywhere to hold it). Same 4
      // fields as a real ratePeriods entry, so check-in's rebuild (hotelMasterController.js) can
      // carry them straight through.
      extraBedEnabled:     { type: Boolean, default: false },
      extraBedQty:         { type: Number, default: 0 },
      extraBedRate:        { type: Number, default: 0 },
      // Extra Bed Discount (2026-09-27, agent.md) — same field as ratePeriods above; kept here too
      // so check-in's rebuild (hotelMasterController.js) has somewhere to carry it through from.
      extraBedDiscount:    { type: Number, default: 0, min: 0, max: 100 },
      extraBedAmount:      { type: Number, default: 0 },
    },
    documents: [{
      label:      { type: String, default: "" },
      url:        { type: String, default: "" },
      uploadedAt: { type: Date,   default: Date.now },
    }],
    roomTransferHistory: [{
      fromRoom:           { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms" },
      toRoom:             { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms" },
      type:               { type: String, enum: ["shift", "transfer"], default: "transfer" },
      remark:             { type: String, trim: true, default: "" },
      date:               { type: Date, default: Date.now },       // shift date: old room checkout = new room arrival
      // Snapshot of the intended departure date AT THE TIME of this shift — historical record
      // only. Every client read site derives the current room's live segment end from the
      // booking's own (current) departureDate instead, since this snapshot goes stale the moment
      // departureDate is changed afterward by any other path (e.g. Edit Booking) with no linkage
      // back to this entry. Do not use this field to compute current billing/display ranges.
      shiftDepartureDate: { type: Date },
      prevRoomRate:       { type: Number, default: 0 },            // old room's rate at time of shift (for billing)
    }],
    otherServices: [{
      serviceName:  { type: String, trim: true, default: '' },
      description:  { type: String, trim: true, default: '' },
      amount:       { type: Number, default: 0, min: 0 },
      serviceDate:  { type: Date, default: null },
      roomNumber:   { type: String, trim: true, default: '' },
      gstRate:      { type: Number, default: 18 },
      addedAt:      { type: Date, default: Date.now },
    }],
    active:           { type: Boolean, default: true },

    // Edit Log (2026-07-15) — audit trail distinguishing a deliberate manual correction (staff
    // opened Edit Booking and changed a field) from a routine system-driven lifecycle transition
    // (check-in, no-show, cancellation, room transfer, early checkout, linked-room add/cancel) —
    // see Booking Register report, hotelMasterController.js's pushEditLog(). Append-only; never
    // edited or trimmed.
    editLog: [{
      at:      { type: Date, default: Date.now },
      by:      { type: String, trim: true, default: "" },   // denormalized staff name (same convention as noShowBy etc.)
      source:  { type: String, enum: ["manual", "system"], required: true },
      summary: { type: String, trim: true, default: "" },
      _id: false,
    }],
  },
  { timestamps: true }
);

hotelBookingSchema.index({ active: 1, status: 1 });
hotelBookingSchema.index({ arrivalDate: 1 });
hotelBookingSchema.index({ guestName: 1 });
// Dedup key for channel-synced bookings — partialFilterExpression (not `sparse`) so it only
// applies to documents that actually have an externalRef.id, same fix as EinvoiceRecord's irn
// index (see server/config/tenantDb.js's syncIndexes comment for why sparse alone isn't enough).
hotelBookingSchema.index(
  { "externalRef.channel": 1, "externalRef.id": 1 },
  { unique: true, partialFilterExpression: { "externalRef.id": { $exists: true } } }
);

const _HotelBooking = mongoose.model("HotelBookings", hotelBookingSchema);
module.exports = require("../../utils/autoModel")("HotelBookings", _HotelBooking);
