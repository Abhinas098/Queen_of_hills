const mongoose = require("mongoose");

const hotelTransactionSchema = new mongoose.Schema(
  {
    booking:        { type: mongoose.Schema.Types.ObjectId, ref: "HotelBookings", required: true },
    room:           { type: mongoose.Schema.Types.ObjectId, ref: "HotelRooms",    required: true },
    invoiceNumber:  { type: String, required: true, trim: true },
    billNo:         { type: String, trim: true, default: "" },

    // Guest snapshot (denormalized from booking at time of checkout)
    guestName:      { type: String, trim: true, default: "" },
    phone:          { type: String, trim: true, default: "" },
    companyName:    { type: String, trim: true, default: "" },
    gstin:          { type: String, trim: true, default: "" },
    // Billing address/State/State Code/PIN (2026-08-23, agent.md) — required for GST e-invoice
    // generation, but previously only ever existed on HotelBooking.companyAddress/companyState/
    // companyStateCode/companyPincode, editable only via the booking's own (pre-checkout) edit
    // dialog. A checked-out bill's Edit dialog (HotelBilling.jsx) had no way to add/correct these
    // at all — generateEinvoice now checks these fields FIRST, falling back to the booking's for
    // backward compatibility with already-correctly-configured bookings.
    billingAddress:   { type: String, trim: true, default: "" },
    billingState:     { type: String, trim: true, default: "" },
    billingStateCode: { type: String, trim: true, default: "" },
    billingPincode:   { type: String, trim: true, default: "" },
    roomNumber:     { type: String, trim: true, default: "" },
    roomCategory:   { type: String, trim: true, default: "" },
    arrivalDate:    { type: Date },
    departureDate:  { type: Date },
    nights:         { type: Number, default: 1 },

    // Charges
    roomRate:       { type: Number, default: 0 },
    roomCharges:    { type: Number, default: 0 },   // combined room+plan total (kept as-is for backward compat)
    planCharges:    { type: Number, default: 0 },   // food-plan portion of roomCharges, tracked separately since 2026-07-05 (0 on pre-existing records — the split wasn't captured before this field existed)
    // serviceName added 2026-08-17: the client always builds Other-Services extraCharges entries
    // with `serviceName` (legacy booking.otherServices[] items carry both serviceName+description;
    // items derived from an already-billed HotelWalkInTransaction — HotelBillingDialog.jsx's
    // dueOtherServiceBills.map() — set ONLY serviceName, e.g. "Laundry Service (SLGMIS/26/030)").
    // Without this field, Mongoose's strict mode silently dropped serviceName on save, so a settled
    // bill's REPRINT (HotelBilling.jsx, reading this saved record) showed a bare 'Service' fallback
    // even though the live "Make Bill" preview — computed fresh client-side, never round-tripped
    // through this schema — showed the real name correctly.
    // serviceDate (2026-09-11, agent.md bug fix) — the itemized Other Services table on the
    // printed bill never showed a Date column at all (unlike Restaurant Food/Bar's per-row date,
    // read from each bundled PosTransaction's own paidAt) — optional/nullable so old records
    // (saved before this field existed) correctly show no date rather than a guessed one.
    extraCharges:   [{ serviceName: { type: String, trim: true }, description: { type: String, trim: true }, amount: { type: Number, default: 0 }, serviceDate: { type: Date, default: null } }],

    // Totals
    subtotal:       { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxableValue:   { type: Number, default: 0 },
    cgstAmount:     { type: Number, default: 0 },
    sgstAmount:     { type: Number, default: 0 },
    taxAmount:      { type: Number, default: 0 },
    // GST-slab bucketing (agent.md §20.10) + Other Services totals — computed live in the
    // billing dialogs (HotelBillingDialog/HotelMergeBillDialog/HotelSplitDialog) but never
    // persisted here before 2026-07-30, so a later reprint from HotelBilling.jsx/
    // SettlementPending.jsx had no way to reconstruct the GST/Other-Services breakdown and
    // silently rendered neither (generateHotelBillHTML's GST/HSN section and Other Services row
    // are both gated on these exact fields being > 0). All default to 0 — safe for every
    // pre-existing record, which simply won't show these sections on reprint (same as before).
    accom5Total:    { type: Number, default: 0 },
    accom18Total:   { type: Number, default: 0 },
    accomCgst5:     { type: Number, default: 0 },
    accomCgst18:    { type: Number, default: 0 },
    otherServicesTotal: { type: Number, default: 0 },
    servicesCgst:   { type: Number, default: 0 },
    servicesSgst:   { type: Number, default: 0 },
    svc5Total:      { type: Number, default: 0 },
    svc18Total:     { type: Number, default: 0 },
    svcCgst5:       { type: Number, default: 0 },
    svcCgst18:      { type: Number, default: 0 },
    // Whole-rupee rounding delta applied to totalAmount at settlement (agent.md, 2026-08-24) —
    // computed client-side (HotelBillingDialog/HotelMergeBillDialog) as Math.round(rawTotal) -
    // rawTotal but never persisted here before this fix, so every reprint (HotelBilling.jsx/
    // SettlementPending.jsx/ConsolidatedBillingReport.jsx — all already read tx.roundOff, just
    // always got 0) silently dropped the "Round Off" line the original live print showed, and
    // Tally's Room Sales Voucher (tallyHotelController.mapHotelSale) had no round-off figure to
    // reconcile against the printed Grand Total at all. Mirrors HotelWalkInTransaction's identical
    // field. Default 0 is correct/safe for every pre-existing record.
    roundOff:       { type: Number, default: 0 },
    totalAmount:    { type: Number, required: true, min: 0 },
    advancePaid:    { type: Number, default: 0 },
    // Payment method + reference the advance was originally collected with (2026-07-19) —
    // carried forward from HotelBooking.advancePaymentMethod/advance*Details at checkout
    // (settleHotelBill/mergeBills), same client-trusted forwarding pattern advancePaid itself
    // already uses. Deliberately separate from this record's own paymentMethod/bankTransferDetails/
    // upiDetails/cardDetails, which describe how the *remaining balance* was paid at checkout —
    // an advance and the balance can easily have been paid by two different methods.
    advancePaymentMethod: { type: String, trim: true, default: "" },
    advanceBankTransferDetails: { bankName: { type: String, default: "" }, utrId: { type: String, default: "" } },
    advanceUpiDetails:          { transactionId: { type: String, default: "" }, app: { type: String, default: "" } },
    advanceCardDetails:         { cardNo: { type: String, default: "" }, utrId: { type: String, default: "" } },
    balanceDue:     { type: Number, default: 0 },
    totalPaid:      { type: Number, required: true, min: 0 },

    // Payment
    // "hoadvance" added 2026-08-13, agent.md — settleHotelBill/mergeBills/splitSettle have all
    // stored this value here since 2026-08-11 (HO Advance rollout) via their own VALID_PM lists,
    // but the enum itself was never updated, so every HO Advance whole-bill checkout/split/merge
    // would fail Mongoose validation on save. Caught while adding HO Advance to the Re-Settle
    // correction endpoint (updateTransactionGuestInfo) below, which hits the same field.
    paymentMethod:  { type: String, enum: ["cash", "card", "upi", "wallet", "cheque", "btc", "banktransfer", "split", "hoadvance"], default: "cash" },
    splitPayments:  [{
      method:   { type: String, trim: true },
      amount:   { type: Number, default: 0 },
      // Only populated when method === "banktransfer" for that leg.
      bankName: { type: String, trim: true, default: "" },
      utrId:    { type: String, trim: true, default: "" },
      // Optional per-leg UPI/Card details (2026-07-16) — only populated when that leg's method
      // is "upi"/"card".
      upiTransactionId: { type: String, trim: true, default: "" },
      upiApp:           { type: String, trim: true, default: "" },
      cardNo:           { type: String, trim: true, default: "" },
      cardUtrId:        { type: String, trim: true, default: "" },
    }],
    chequeDetails:  { chequeNo: { type: String, default: "" }, chequeDate: { type: String, default: "" }, bankName: { type: String, default: "" } },
    btcDetails:     { companyName: { type: String, default: "" }, phone: { type: String, default: "" } },
    bankTransferDetails: { bankName: { type: String, default: "" }, utrId: { type: String, default: "" } },
    // UPI / Card detail capture (2026-07-16) — optional, unlike bankTransferDetails above.
    upiDetails:  { transactionId: { type: String, default: "" }, app: { type: String, default: "" } },
    cardDetails: { cardNo: { type: String, default: "" }, utrId: { type: String, default: "" } },

    status:        { type: String, enum: ["paid", "settlement_pending", "void"], default: "paid" },
    paidAt:        { type: Date, default: Date.now },
    // Business Date (2026-08-11) — shared tenant-wide operating day at creation/settle time,
    // independent of paidAt's literal timestamp. See server/utils/businessDate.js and agent.md §8
    // (empty on pre-existing records; reports fall back to a paidAt-derived date for those).
    businessDate:  { type: String, default: "" },
    // Bill Generated Date (2026-10-29, user request) — snapshot of booking.billDraft.
    // billGeneratedDate at settle time: the date Final Bill was FIRST printed for this booking,
    // fixed from that moment (a reprint never changes it) — unlike businessDate/paidAt right above,
    // which are both stamped at actual settle and stay completely unchanged by this field's
    // existence. Falls back to this same record's own businessDate when no prior print happened
    // (e.g. settled without ever printing Final Bill first) so the field is never blank for new
    // records going forward. Deliberately NOT named "billDate" — that name is already
    // businessDate's own established meaning in the rest of this app (printed bill/Billing
    // Register's "Bill Date"), left untouched.
    billGeneratedDate: { type: String, default: "" },
    // Bill Date change audit (2026-08-13, agent.md) — mirrors PosTransaction.voidReason's
    // convention. Reason mandatory whenever businessDate is edited to a different value than
    // currently stored (enforced in hotelBillingController.updateTransactionGuestInfo, not here).
    businessDateChangeReason: { type: String, trim: true, default: "" },
    businessDateChangedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    businessDateChangedAt:    { type: Date, default: null },
    settledBy:     { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    // Tally sync (2026-08-18) — stamped by settleHotelTransaction (the BTC/HO-Advance
    // settlement_pending → paid conversion) the moment the deferred bill is actually collected.
    // Restaurant's PosTransaction has btcSettledAt for this same purpose; HotelTransaction had no
    // equivalent — settleHotelTransaction only overwrote `paidAt` itself with the settlement
    // moment, giving no reliable way to tell "was this always an immediate sale" apart from "was
    // this originally deferred and only just collected", which the Tally Receipt Voucher endpoint
    // needs to distinguish. null for every bill that was never settlement_pending.
    settledFromPendingAt: { type: Date, default: null },
    notes:         { type: String, trim: true, default: "" },
    // Split bill fields — set when one booking's bill is split among multiple payers
    isSplitBill:         { type: Boolean, default: false },
    splitTag:            { type: String, trim: true, default: "" },
    // Merged bill fields — only set when multiple rooms are checked out together
    isMergedBill:        { type: Boolean, default: false },
    mergedBookings:      [{ type: mongoose.Schema.Types.ObjectId, ref: "HotelBookings" }],
    mergedRoomsSnapshot: [{
      roomNumber: { type: String, default: "" },
      guestName:  { type: String, default: "" },
      nights:     { type: Number, default: 0 },
      roomRate:   { type: Number, default: 0 },
      roomCharges:{ type: Number, default: 0 },
      planCharges:{ type: Number, default: 0 },
    }],
    // Complimentary / White Bill — no payment collected, mirrors Order.isWhiteBill in the
    // restaurant module. All money fields above are forced to 0 server-side when this is set
    // (settleHotelBill/mergeBills), so every revenue-summing report stays correct automatically.
    isWhiteBill:      { type: Boolean, default: false },
    whiteBillRemark:  { type: String, trim: true, default: "" },
    // Other Services deliberately excluded from this bill at checkout (agent.md, 2026-07-08) —
    // unlike Restaurant/Banquet (which have their own independent records to stay collectable
    // in), Other Services is just a field on the booking with nowhere else to "wait", so an
    // excluded amount is tracked here instead and settled separately via the Settlement Pending
    // report's "Settle Other Services" action. 0/true (the defaults) mean nothing is pending —
    // safe for every pre-existing record, which lacks these fields entirely.
    otherServicesPendingAmount: { type: Number, default: 0 },
    otherServicesSettled:       { type: Boolean, default: true },
    otherServicesSettledMethod: { type: String, trim: true, default: "" },
    otherServicesSettledAt:     { type: Date, default: null },
    // Payment reference for the Other Services settlement above (2026-07-17) — deliberately
    // separate from the whole-bill upiDetails/cardDetails/bankTransferDetails below: this
    // settlement can use a different method/reference than the room bill itself (e.g. room paid
    // Cash, Other Services settled later via UPI), so reusing the whole-bill fields would
    // overwrite that bill's own payment reference.
    otherServicesSettledBankTransferDetails: { bankName: { type: String, default: "" }, utrId: { type: String, default: "" } },
    otherServicesSettledUpiDetails:          { transactionId: { type: String, default: "" }, app: { type: String, default: "" } },
    otherServicesSettledCardDetails:         { cardNo: { type: String, default: "" }, utrId: { type: String, default: "" } },
    // BTC/HO-Advance-deferred settlement tracking (2026-08-14) — restaurant/banquet/other-service
    // bills posted to this room are correctly left unsettled at BTC checkout (nothing was actually
    // collected yet — see settleHotelBill's own comment on restaurantBillIds), but nothing
    // previously recorded WHICH bills those were, so settleHotelTransaction (the BTC → paid
    // conversion, fired later when the company/guest actually pays) had no way to go back and mark
    // them settled. Confirmed production gap: a restaurant Post-to-Room bill stayed permanently
    // "Due" even after its parent BTC hotel bill was fully collected. Populated at checkout time
    // (settleHotelBill/mergeBills/splitSettle) only when isBtc is true; read and cleared by
    // settleHotelTransaction once the bill is actually paid.
    pendingRestaurantBillIds:   [{ type: mongoose.Schema.Types.ObjectId, ref: "PosTransactions" }],
    pendingBanquetBillIds:      [{ type: mongoose.Schema.Types.ObjectId, ref: "BanquetReservations" }],
    pendingOtherServiceBillIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "HotelWalkInTransactions" }],
    // Tally sync (2026-08-18) — permanent record of which restaurant/banquet/other-service bills
    // were bundled into THIS checkout, populated unconditionally at checkout (settleHotelBill/
    // mergeBills), unlike pendingXBillIds above which is BTC-only and gets cleared once settled.
    // Without this, a completed non-BTC combined checkout had no way to later reconstruct which
    // bills it actually paid for — needed by the Tally receipts endpoint's per-bill payment
    // allocation. Empty on every pre-existing record and every non-combined checkout (agent.md §8
    // — absent, not backfilled).
    restaurantBillIds:   [{ type: mongoose.Schema.Types.ObjectId, ref: "PosTransactions" }],
    banquetBillIds:      [{ type: mongoose.Schema.Types.ObjectId, ref: "BanquetReservations" }],
    otherServiceBillIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "HotelWalkInTransactions" }],
    active:        { type: Boolean, default: true },
    // Delete Bill audit trail (2026-08-22, agent.md) — mirrors PosTransaction's existing
    // voidReason/voidedBy/voidedAt convention. `active` flipping to false is what every read path
    // (getHotelTransactions, tallyHotelController's Sales/Receipts exports) actually filters on;
    // `status` is also set to "void" (the enum already declared this value, previously unused) as
    // defense-in-depth for any query filtering by status instead of active. Blank/null on every
    // pre-existing record — safe default, no backfill needed (agent.md §8).
    voidReason: { type: String, trim: true, default: "" },
    voidedBy:   { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    voidedAt:   { type: Date, default: null },
    // GST e-invoice (IRN) status (2026-08-23, agent.md) — same denormalized-for-list-view
    // convention as PosTransaction.einvoiceStatus/irn; EinvoiceRecord (module:"hotel") is the
    // source of truth for ack no/date, signed invoice/QR, cancel reason.
    einvoiceStatus: { type: String, enum: ["none", "generated", "cancelled"], default: "none" },
    irn: { type: String, trim: true, default: "" },
    // Print data (2026-08-23) — same convention as PosTransaction's equivalent fields.
    einvoiceAckNo: { type: String, trim: true, default: "" },
    einvoiceAckDate: { type: String, trim: true, default: "" },
    einvoiceQrImage: { type: String, default: "" },
    // Pax (2026-09-11, agent.md) — was never captured on the settled bill itself (only on the
    // live HotelBooking), needed now that the "Full Edit" feature exposes it as an editable field
    // on an already-checked-out bill. Default 1, safe for every pre-existing record.
    pax: { type: Number, default: 1, min: 1 },
    // Extra Bed (2026-09-11, agent.md) — mirrors HotelBooking.ratePeriods[]'s shape, but flat
    // (this record has always been a single-bucket snapshot, never per-period) since a settled
    // bill's own Extra Bed charge is one whole-stay figure here, not per-period.
    extraBedEnabled: { type: Boolean, default: false },
    extraBedQty:     { type: Number, default: 0, min: 0 },
    extraBedRate:    { type: Number, default: 0, min: 0 },
    // Extra Bed Discount (2026-09-27, agent.md) — the % used against extraBedRate at booking
    // time, snapshotted here for audit parity with HotelBooking.ratePeriods[]; extraBedAmount
    // already reflects it (this is display/history only, not re-applied at billing).
    extraBedDiscount: { type: Number, default: 0, min: 0, max: 100 },
    extraBedAmount:  { type: Number, default: 0, min: 0 },
    // Food Plan display name (2026-09-11, agent.md) — this model has never stored a food-plan
    // reference, only the derived `planCharges` amount; a plain display snapshot (not a live ref)
    // matches this model's existing snapshot-everything convention, needed so the Full Edit
    // dialog can show/edit which plan this bill was actually billed under.
    foodPlanName: { type: String, trim: true, default: "" },
    // Edit Log (2026-09-11, agent.md) — full audit trail for the "Full Edit" feature. Same
    // append-only shape as Order.editLog/HotelBooking.editLog. Distinct from voidReason/voidedBy/
    // voidedAt and businessDateChange* above, which only ever hold the LATEST correction.
    editLog: [{
      at:      { type: Date, default: Date.now },
      by:      { type: String, trim: true, default: "" },
      source:  { type: String, enum: ["manual", "system"], default: "manual" },
      summary: { type: String, trim: true, default: "" },
    }],
    // Post-Print Bill Lockdown (2026-09-11, agent.md) — distinct from HotelRoom.billPrinted (a
    // transient pre-settlement display flag, reset at checkout). This one is set once, at
    // settlement (carried over from that room flag if "Final Bill" was printed during checkout) or
    // the first time this settled bill is reprinted from the Billing Register, and never reset —
    // once true, editing this bill's content is Company-Admin-only (server/utils/finalBillLock.js).
    finalBillPrinted: { type: Boolean, default: false },
    finalBillPrintedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

hotelTransactionSchema.index({ paidAt: -1, status: 1 });
hotelTransactionSchema.index({ businessDate: 1, status: 1 });
hotelTransactionSchema.index({ booking: 1 });

const _HotelTransaction = mongoose.model("HotelTransactions", hotelTransactionSchema);
module.exports = require("../../utils/autoModel")("HotelTransactions", _HotelTransaction);
