const mongoose = require("mongoose");

const banquetReservationSchema = new mongoose.Schema(
  {
    reservationId: { type: String, required: true, unique: true, trim: true, uppercase: true },
    guestName: { type: String, required: true, trim: true, maxlength: 140 },
    email: { type: String, trim: true, lowercase: true, maxlength: 160, default: "" },
    mobileNumber: { type: String, required: true, trim: true, maxlength: 30 },
    handledBy: { type: String, trim: true, maxlength: 120, default: "" },
    property: { type: String, trim: true, maxlength: 120, default: "" },
    eventType: { type: String, trim: true, maxlength: 80, default: "" },
    serviceManager: { type: String, trim: true, maxlength: 120, default: "" },
    fromDate: { type: Date, required: true },
    toDate: { type: Date, required: true },
    fromTime: { type: String, required: true, trim: true, maxlength: 20 },
    toTime: { type: String, required: true, trim: true, maxlength: 20 },
    expectedGuests: { type: Number, min: 0, default: 0 },
    guaranteedGuests: { type: Number, min: 0, default: 0 },
    serviceItems: { type: [String], default: [] },
    status: { type: String, enum: ["pending", "arrived", "cancelled", "confirmed"], default: "pending" },
    functionRoom: { type: String, trim: true, maxlength: 120, default: "" },
    hallCharges: { type: Number, min: 0, default: 0 },
    ratePerPax: { type: Number, min: 0, default: 0 },
    additionalService: { type: Boolean, default: false },
    additionalCharges: {
      type: [{ name: { type: String, trim: true }, amount: { type: Number, min: 0, default: 0 } }],
      default: []
    },
    companyName: { type: String, trim: true, maxlength: 160, default: "" },
    gstinUin: { type: String, trim: true, uppercase: true, maxlength: 30, default: "" },
    address: { type: String, trim: true, maxlength: 600, default: "" },
    // GST auto-lookup (2026-07-30) — auto-filled from gstinUin, editable afterward. Absent on
    // every reservation before this shipped (agent.md §8).
    state:     { type: String, trim: true, maxlength: 80, default: "" },
    stateCode: { type: String, trim: true, maxlength: 4,  default: "" },
    pincode:   { type: String, trim: true, maxlength: 10, default: "" },
    companyEmail: { type: String, trim: true, lowercase: true, maxlength: 160, default: "" },
    companyMobile: { type: String, trim: true, maxlength: 30, default: "" },
    advanceAmount: { type: Number, min: 0, default: 0 },
    // Payment method + reference for the advance itself (2026-07-19) — captured via the
    // post-save "Advance Amount Received" receipt dialog (BanquetReservation.jsx), not the
    // create form itself (the method isn't known until the receipt is actually printed).
    // Separate from this reservation's own billPaymentMethod/billCardNo/etc. (set later at
    // patchBanquetBill, for the *final bill*). Bank Transfer/Cheque required, UPI/Card optional
    // — matches that dialog's own PAYMENT_METHODS set (the only advance-capture flow in this
    // app that also offers Cheque, since it already existed before this feature).
    advancePaymentMethod: { type: String, trim: true, default: "" },
    advanceBankTransferDetails: { bankName: { type: String, trim: true, default: "" }, utrId: { type: String, trim: true, default: "" } },
    advanceUpiDetails:          { transactionId: { type: String, trim: true, default: "" }, app: { type: String, trim: true, default: "" } },
    advanceCardDetails:         { cardNo: { type: String, trim: true, default: "" }, utrId: { type: String, trim: true, default: "" } },
    advanceChequeDetails:       { chequeNo: { type: String, trim: true, default: "" }, chequeDate: { type: String, trim: true, default: "" }, bankName: { type: String, trim: true, default: "" } },
    estimatedRevenue: { type: Number, min: 0, default: 0 },
    balanceAmount: { type: Number, min: 0, default: 0 },
    durationMinutes: { type: Number, min: 0, default: 0 },
    billStatus: { type: String, enum: ["unbilled", "paid", "settlement_pending"], default: "unbilled" },
    // Set when staff clicks "Print" in BanquetMakeBillDialog (before Confirm/Settle commits
    // billStatus above) — mirrors RestaurantTable.billPrinted / HotelRoom.billPrinted (brain.md
    // §26/§27). Distinct from billStatus: printing never changes billStatus, only the actual
    // Confirm & Print / BTC — Settle Later actions do (patchBanquetBill, which also clears this
    // pair back to false/null on commit).
    billPrinted: { type: Boolean, default: false },
    // Resume snapshot of function-time edits + draft payment selection made in the single-step
    // Make Bill dialog, captured at print time — purely a UI convenience for re-opening the
    // dialog pre-filled; the actual commit (patchBanquetBill) still recomputes everything fresh.
    billDraft: {
      discType: { type: String, trim: true, default: "percent" },
      discValue: { type: Number, default: 0 },
      method: { type: String, trim: true, default: "cash" },
      billGuests: { type: Number, default: 0 },
      billServiceItems: {
        type: [{ name: { type: String, trim: true, default: "" }, amount: { type: mongoose.Schema.Types.Mixed, default: "" }, _id: false }],
        default: [],
      },
      billExtraCharges: {
        type: [{ name: { type: String, trim: true, default: "" }, amount: { type: mongoose.Schema.Types.Mixed, default: "" }, _id: false }],
        default: [],
      },
      // Bill Generated Date (2026-10-29, user request) — fixed the FIRST time "Print" is clicked
      // in BanquetMakeBillDialog, same immutability principle billNumber already has — a later
      // reprint never re-stamps it. Read back into reservation.billGeneratedDate (below) at
      // patchBanquetBill's commit, since this whole billDraft is nulled out at that point.
      billGeneratedDate: { type: String, trim: true, default: "" },
      savedAt: { type: Date, default: null },
    },
    billPaymentMethod: { type: String, enum: ["cash", "upi", "cheque", "card", "btc", "room", "banktransfer", "hoadvance", "split", ""], default: "" },
    // Split Payment (2026-08-11) — mirrors PosTransaction/HotelTransaction's flat splitPayments
    // array convention: one entry per leg, only the fields matching that leg's own method are
    // meaningful (server strips/validates per method, same as posController.splitCheckout).
    billSplitPayments: {
      type: [{
        method: { type: String, trim: true, default: "" },
        amount: { type: Number, default: 0 },
        bankName: { type: String, trim: true, default: "" },
        utrId: { type: String, trim: true, default: "" },
        upiTransactionId: { type: String, trim: true, default: "" },
        upiApp: { type: String, trim: true, default: "" },
        cardNo: { type: String, trim: true, default: "" },
        cardUtrId: { type: String, trim: true, default: "" },
        chequeNo: { type: String, trim: true, default: "" },
        chequeDate: { type: String, trim: true, default: "" },
        chequeBankName: { type: String, trim: true, default: "" },
        _id: false,
      }],
      default: [],
    },
    billDiscountType: { type: String, enum: ["percent", "flat", ""], default: "" },
    billDiscountAmount: { type: Number, min: 0, default: 0 },
    billFinalAmount: { type: Number, min: 0, default: 0 },
    // Business Date (2026-08-11) — shared tenant-wide operating day at the moment this bill first
    // transitioned to paid/settlement_pending (not re-stamped on later corrections to an
    // already-paid bill, see patchBanquetBill's wasAlreadyPaid guard). Empty until first billed.
    // See server/utils/businessDate.js and agent.md §8.
    billBusinessDate: { type: String, default: "" },
    // Bill Generated Date (2026-10-29, user request) — snapshot of billDraft.billGeneratedDate at
    // commit time: the date "Print" was FIRST clicked for this bill, fixed from that moment (a
    // later reprint/correction never changes it) — unlike billBusinessDate right above, which stays
    // completely unchanged by this and is still what gets re-stamped at commit/correction time.
    // Falls back to billBusinessDate when no prior print happened. Deliberately NOT reusing the
    // name "billDate" — patchBanquetBill's req.body already uses that name for a billBusinessDate
    // correction payload field; this is a new, separate field.
    billGeneratedDate: { type: String, default: "" },
    // Bill Number (2026-09-09) — assigned ONCE, atomically, the first time this reservation is
    // actually billed (patchBanquetBill's fresh-bill branch, same wasAlreadyPaid/wasSettlementPending
    // guard as billBusinessDate above) via a dedicated "bqbill_{fy}" BillSequence counter. Empty
    // until first billed (agent.md §8: absent, not zeroed/faked) — never regenerated on later
    // corrections/re-settlements, so a printed/e-invoiced number never changes underneath itself.
    // Replaces the previous approach of deriving the invoice number from reservationId's trailing
    // digits, which came from getNextReservationId() — a counter that ticks on every reservation
    // CREATED (and even every time the New/Edit Reservation form loads, via getBanquetMeta's
    // preview call), producing invoice numbers with unexplainable gaps that have no GST-defensible
    // "cancelled document" behind them. buildBanquetInvoiceNo() (BanquetMakeBillDialog.jsx) still
    // falls back to the old reservationId-digit method when this field is empty, so bills raised
    // before this change keep the exact number they were already printed/filed with.
    billNumber: { type: String, trim: true, default: "" },
    // Bill Date change audit (2026-08-13, agent.md) — mirrors PosTransaction.voidReason's
    // convention. Reason mandatory whenever billBusinessDate is edited to a different value than
    // currently stored (enforced in banquetController.patchBanquetBill, not here).
    billDateChangeReason: { type: String, trim: true, default: "" },
    billDateChangedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    billDateChangedAt:    { type: Date, default: null },
    // Tally sync (2026-08-18) — mirrors HotelTransaction.settledFromPendingAt (brain.md §87.2).
    // Stamped by patchBanquetBill ONLY on the genuine settlement_pending → paid transition (a BTC/
    // HO-Advance bill actually getting collected), not on the original first-time bill or a later
    // correction of an already-paid bill — needed because Banquet has no other reliable "was this
    // deferred and just collected" signal (billBusinessDate gets re-stamped on the same transition
    // and gives no way to tell a fresh sale apart from a settled deferral).
    billSettledFromPendingAt: { type: Date, default: null },
    // Payment Date (2026-10-22, agent.md) — Banquet had no dedicated "money actually collected on
    // this date" field for a direct-pay bill (tallyBanquetController.mapBanquetSale fell back to
    // `updatedAt` as an approximation — flagged as a known gap). Stamped by patchBanquetBill ONLY on
    // a genuinely fresh direct-pay bill (same "never re-stamped on a later correction" rule as
    // billBusinessDate above), from the staff-chosen Payment Date field (BanquetMakeBillDialog.jsx),
    // defaulting to today. null for a bill that predates this field — mapBanquetSale falls back to
    // the old updatedAt approximation in that case.
    billPaidAt: { type: Date, default: null },
    // GST/hall-charge breakdown (2026-08-10) — previously computed on-screen and printed on the
    // invoice but never persisted, so reports (Day End Report) had no way to know Banquet's real
    // GST or separate its Hall Charge portion from the rest. billGrossAmount is pre-discount/
    // pre-GST (hall + food/pax + additional charges); billTaxableValue is post-discount, pre-GST;
    // billHallChargeAmount is a snapshot of reservation.hallCharges at the moment this bill was
    // made (reservation.hallCharges could theoretically be edited later — this stays frozen to
    // what was actually billed, same "bill*" snapshot convention every other field here follows).
    billGrossAmount: { type: Number, min: 0, default: 0 },
    billTaxableValue: { type: Number, min: 0, default: 0 },
    billCgstAmount: { type: Number, min: 0, default: 0 },
    billSgstAmount: { type: Number, min: 0, default: 0 },
    billHallChargeAmount: { type: Number, min: 0, default: 0 },
    billChequeNo: { type: String, trim: true, default: "" },
    billChequeDate: { type: Date, default: null },
    billBankName: { type: String, trim: true, default: "" },
    billCardNo: { type: String, trim: true, default: "" },
    billBtcCompanyName: { type: String, trim: true, default: "" },
    billBtcPhone: { type: String, trim: true, default: "" },
    // Bank Transfer (2026-07-13) — distinct field names from billBankName (already used by
    // cheque above) to avoid collision; mirrors the billBtc*/billCheque* per-method convention.
    billBankTransferBankName: { type: String, trim: true, default: "" },
    billBankTransferUtr: { type: String, trim: true, default: "" },
    // UPI / Card detail capture (2026-07-16) — optional. billCardNo already existed (Card was
    // wired earlier); billCardUtr is new. UPI gets two new flat fields, matching this model's
    // existing flat billBtc*/billBankTransfer* per-method convention.
    billCardUtr: { type: String, trim: true, default: "" },
    billUpiTransactionId: { type: String, trim: true, default: "" },
    billUpiApp: { type: String, trim: true, default: "" },
    // Post to Room — mirrors PosTransaction's postToRoom/hotelBookingId/settledViaHotel convention
    // (server/models/PosTransaction.js) so a banquet function's charge can be collected at hotel
    // checkout instead of paid at the banquet counter.
    billPostToRoom: { type: Boolean, default: false },
    billHotelBookingId: { type: mongoose.Schema.Types.ObjectId, ref: "HotelBooking", default: null },
    billHotelRoomNumber: { type: String, trim: true, default: "" },
    billHotelGuestName: { type: String, trim: true, default: "" },
    billSettledViaHotel: { type: Boolean, default: false },
    // Partial Receipt Collection (2026-11-03) — standalone Receipt Collection Register lets a
    // billPostToRoom bill be settled in pieces across different days, independent of the rest of
    // its hotel folio and of any Day End lock on the folio's day. billPaidAt (above) still gets
    // stamped on the leg that completes the bill. Empty array for every bill not touched by this.
    billPartialReceipts: [{
      amount:      { type: Number, default: 0, min: 0 },
      mode:        { type: String, trim: true, default: "" },
      receiptDate: { type: Date, default: Date.now },
      receivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
      notes:       { type: String, trim: true, default: "" },
      createdAt:   { type: Date, default: Date.now },
    }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    // Mandatory reason captured when a reservation is cancelled (added 2026-07-05) — see
    // patchBanquetStatus, which rejects a "cancelled" status update without one.
    cancelRemark: { type: String, trim: true, maxlength: 500, default: "" },
    isActive: { type: Boolean, default: true },
    // Delete Bill audit trail (2026-08-22, agent.md) — the hide-mechanism is the pre-existing
    // isActive flag above (already the universal existence-guard across banquetController.js and
    // tallyBanquetController.js, see deleteBanquetBill's own comment), these three fields are only
    // the audit record of who/why/when. Named bill*, not void*/delete* bare, to match this model's
    // existing bill-scoped field convention (billDateChangeReason etc.) even though isActive
    // itself hides the whole reservation, not just its billing — Banquet has no separate bill
    // document to flip a status on independently.
    billDeleteReason: { type: String, trim: true, default: "" },
    billDeletedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    billDeletedAt:    { type: Date, default: null },
    // GST e-invoice (IRN) status (2026-08-23, agent.md) — same denormalized-for-list-view
    // convention as PosTransaction/HotelTransaction's einvoiceStatus/irn; EinvoiceRecord
    // (module:"banquet") is the source of truth for ack no/date, signed invoice/QR, cancel reason.
    einvoiceStatus: { type: String, enum: ["none", "generated", "cancelled"], default: "none" },
    irn: { type: String, trim: true, default: "" },
    // Print data (2026-08-23) — same convention as PosTransaction's equivalent fields.
    einvoiceAckNo: { type: String, trim: true, default: "" },
    einvoiceAckDate: { type: String, trim: true, default: "" },
    einvoiceQrImage: { type: String, default: "" },
    // Edit Log (2026-09-11, agent.md) — full audit trail for the "Full Edit" feature. Same
    // append-only shape as Order.editLog/HotelBooking.editLog. Distinct from the bare `updatedBy`
    // above (no timestamp/reason) and billDeleteReason/billDeletedBy/billDeletedAt (delete-only).
    editLog: [{
      at:      { type: Date, default: Date.now },
      by:      { type: String, trim: true, default: "" },
      source:  { type: String, enum: ["manual", "system"], default: "manual" },
      summary: { type: String, trim: true, default: "" },
    }],
    // Post-Print Bill Lockdown (2026-09-11, agent.md) — distinct from `billPrinted` above (a
    // transient pre-settlement flag reset on every patchBanquetBill commit). This one is a
    // one-way latch: set true once, at commit (carried over from `billPrinted` if "Print" was
    // clicked in BanquetMakeBillDialog beforehand) or the first time this bill is reprinted from
    // the Invoice register, and never reset — once true, editing this bill's content is
    // Company-Admin-only (server/utils/finalBillLock.js).
    finalBillPrinted: { type: Boolean, default: false },
    finalBillPrintedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

banquetReservationSchema.index({ reservationId: 1, status: 1, fromDate: -1 });
banquetReservationSchema.index({ guestName: "text", companyName: "text", functionRoom: "text", eventType: "text" });
// Bill-date range scans (GST Reports, Tally banquet sales) — same as the businessDate index on
// PosTransaction / HotelTransaction / HotelWalkInTransaction.
banquetReservationSchema.index({ billBusinessDate: 1 });

const _BanquetReservation = mongoose.model("BanquetReservations", banquetReservationSchema);
module.exports = require("../utils/autoModel")("BanquetReservations", _BanquetReservation);
