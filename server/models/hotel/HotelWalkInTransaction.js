const mongoose = require("mongoose");

const hotelWalkInTransactionSchema = new mongoose.Schema(
  {
    invoiceNumber:  { type: String, required: true, trim: true },
    billNo:         { type: String, trim: true, default: "" },

    // Room-tied Other Services (2026-07-09): when a service is added against a room booking
    // instead of a true walk-in guest, these link the bill back to that booking/room so it can
    // be listed on the guest's folio and in Hotel Billing's "Other Services" tab. null/"" = a
    // genuine walk-in (no room booking involved) — the original, unrelated use of this model.
    hotelBookingId: { type: mongoose.Schema.Types.ObjectId, ref: "HotelBookings", default: null },
    hotelRoomNumber: { type: String, trim: true, default: "" },
    // true = posted to the room, collected later (mirrors Restaurant/Banquet's postToRoom); the
    // bill is created immediately with its own billNo regardless — only collection is deferred.
    postToRoom:     { type: Boolean, default: false },
    // Whether the amount has been collected. Defaults true (nothing pending) so every walk-in
    // bill (always paid at creation) and every pre-existing record reads as settled; only a
    // postToRoom bill is created with this false.
    settled:        { type: Boolean, default: true },
    settledMethod:  { type: String, trim: true, default: "" },
    settledAt:      { type: Date, default: null },

    // Guest info (optional — walk-in may be anonymous)
    guestName:      { type: String, trim: true, default: "" },
    phone:          { type: String, trim: true, default: "" },

    // Company billing (optional)
    isCompanyGuest: { type: Boolean, default: false },
    companyName:    { type: String, trim: true, default: "" },
    gstin:          { type: String, trim: true, default: "" },
    billingAddress: { type: String, trim: true, default: "" },
    // State/State Code/PIN (2026-08-23, agent.md) — same convention as PosTransaction's
    // billingState/billingStateCode/billingPincode; required for GST e-invoice generation on a
    // B2B bill, previously nowhere to be captured for a walk-in "Other Services" bill at all.
    billingState:     { type: String, trim: true, default: "" },
    billingStateCode: { type: String, trim: true, default: "" },
    billingPincode:   { type: String, trim: true, default: "" },

    // Services — mirrors HotelBooking.otherServices' shape. Bug fixed 2026-07-08: this used to
    // omit serviceName/date/gstRate entirely, so the client sent them but Mongoose silently
    // stripped them on save (strict-mode subdocument casting) — only the (usually empty,
    // optional) description field survived, so reprinted bills showed a generic "Service" label
    // instead of the actual service name (e.g. "Laundry").
    services: [{
      serviceName: { type: String, trim: true, default: "" },
      description: { type: String, trim: true, default: "" },
      amount:      { type: Number, default: 0, min: 0 },
      date:        { type: Date, default: null },
      gstRate:     { type: Number, default: 18 },
      // SAC/HSN code (2026-07-29) — denormalized from HotelServiceType.sacCode at the moment the
      // service was added, same convention as serviceName/gstRate above (a later edit to the
      // master must not silently change an already-billed invoice). Empty for services typed as a
      // custom name (no master Service Type selected) or for rows billed before this field existed.
      sacCode:     { type: String, trim: true, default: "" },
    }],

    // Totals
    subtotal:       { type: Number, required: true, min: 0 },
    // Discount + round-off (2026-07-28) — same percent/flat discount pattern as
    // HotelTransaction.discountAmount and BanquetReservation's bill discount; applied to
    // subtotal BEFORE GST (taxableValue = subtotal - discountAmount). roundOff mirrors
    // HotelBillingDialog's auto round-to-nearest-rupee adjustment, folded into totalAmount.
    // Both default to 0 so every pre-existing record (and Post to Room bills, which don't
    // support discount) reads as "no discount / no round-off" with no behavior change.
    discountAmount: { type: Number, default: 0, min: 0 },
    roundOff:       { type: Number, default: 0 },
    cgstAmount:     { type: Number, default: 0 },
    sgstAmount:     { type: Number, default: 0 },
    taxAmount:      { type: Number, default: 0 },
    totalAmount:    { type: Number, required: true, min: 0 },
    totalPaid:      { type: Number, required: true, min: 0 },

    // Payment
    // "btc" added 2026-08-12 (brain.md §68) — the client's "Save as BTC" option
    // (HotelWalkInServicesDialog.jsx PAYMENT_METHODS) has sent this value since BTC was first
    // offered here, but it was missing from both this enum and settleWalkInBill's own VALID_PM
    // whitelist, so every "Save as BTC" submission was silently downgraded to "cash" — a real
    // guest's BTC bill got recorded (and shown/collected) as a cash payment. Fixed together with
    // the settled/totalPaid handling below, which now treats "btc" as a deferred/pending
    // collection the same way postToRoom already was.
    // "cheque"/"hoadvance" added 2026-08-13, agent.md — discovered while adding "hoadvance" to
    // updateWalkInGuestInfo's Re-Settle correction below: that endpoint's own EDITABLE_PM has
    // allowed "cheque" as a correction target since 2026-07-14 and writes straight to this
    // enum-constrained field (not the free-form `settledMethod`, which is only used by
    // settleOtherServiceBill's later-settlement path) — so a Cheque re-settle correction on a
    // walk-in bill has been failing Mongoose validation ever since. Fixed together with adding
    // "hoadvance" for the same reason as HotelTransaction's identical fix.
    paymentMethod:  { type: String, enum: ["cash", "card", "upi", "split", "room", "banktransfer", "btc", "cheque", "hoadvance"], default: "cash" },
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
    bankTransferDetails: { bankName: { type: String, default: "" }, utrId: { type: String, default: "" } },
    // UPI / Card detail capture (2026-07-16) — optional, unlike bankTransferDetails above.
    upiDetails:  { transactionId: { type: String, default: "" }, app: { type: String, default: "" } },
    cardDetails: { cardNo: { type: String, default: "" }, utrId: { type: String, default: "" } },
    // Cheque detail capture (2026-09-05, agent.md) — "cheque" has been a valid paymentMethod on
    // this schema since 2026-08-13, but settleOtherServiceBill never actually asked for or stored
    // the reference details, unlike bankTransferDetails/upiDetails/cardDetails right above. Same
    // shape as HotelTransaction.chequeDetails.
    chequeDetails: { chequeNo: { type: String, default: "" }, chequeDate: { type: String, default: "" }, bankName: { type: String, default: "" } },

    status:    { type: String, enum: ["paid", "void"], default: "paid" },
    paidAt:    { type: Date, default: Date.now },
    // Business Date (2026-08-11) — shared tenant-wide operating day at creation time, independent
    // of paidAt's literal timestamp. See server/utils/businessDate.js and agent.md §8 (empty on
    // pre-existing records; reports fall back to a paidAt-derived date for those).
    businessDate: { type: String, default: "" },
    // Bill Generated Date (2026-10-29, user request) — unlike Hotel/Restaurant/Banquet, Other
    // Services has no separate "print before settle" step at all (settleOtherServiceBill draws its
    // invoice number and creates this record in one atomic step — there is no earlier print moment
    // for a Bill Date to diverge from). Always equal to businessDate at creation, kept as its own
    // field purely so the Tally API exposes the same field name consistently across every module.
    billGeneratedDate: { type: String, default: "" },
    // Bill Date change audit (2026-08-13, agent.md) — mirrors PosTransaction.voidReason's
    // convention. Reason mandatory whenever businessDate is edited to a different value than
    // currently stored (enforced in hotelBillingController.updateWalkInGuestInfo, not here).
    businessDateChangeReason: { type: String, trim: true, default: "" },
    businessDateChangedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    businessDateChangedAt:    { type: Date, default: null },
    settledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    notes:     { type: String, trim: true, default: "" },
    active:    { type: Boolean, default: true },
    // Delete Bill audit trail (2026-08-22, agent.md) — same convention as HotelTransaction's own
    // voidReason/voidedBy/voidedAt, see that model's comment for the full rationale.
    voidReason: { type: String, trim: true, default: "" },
    voidedBy:   { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    voidedAt:   { type: Date, default: null },
    // GST e-invoice (IRN) status (2026-08-23, agent.md) — same denormalized-for-list-view
    // convention as HotelTransaction.einvoiceStatus/irn; EinvoiceRecord (module:"hotelOtherServices")
    // is the source of truth for ack no/date, signed invoice/QR, cancel reason.
    einvoiceStatus: { type: String, enum: ["none", "generated", "cancelled"], default: "none" },
    irn: { type: String, trim: true, default: "" },
    einvoiceAckNo: { type: String, trim: true, default: "" },
    einvoiceAckDate: { type: String, trim: true, default: "" },
    einvoiceQrImage: { type: String, default: "" },
    // Post-Print Bill Lockdown (2026-09-11, agent.md) — see HotelTransaction's identical field for
    // the full rationale; same meaning here for Other Services/walk-in bills.
    finalBillPrinted: { type: Boolean, default: false },
    finalBillPrintedAt: { type: Date, default: null },
    // Edit Log (2026-11-02, user request) — full audit trail for guest-info/payment corrections
    // (updateWalkInGuestInfo) and the "Full Edit — Services" line-item correction
    // (updateWalkInFullBill), both in hotelBillingController.js. Same append-only shape as
    // HotelTransaction.editLog/BanquetReservation.editLog. updateWalkInFullBill already called
    // pushEditLog() before this field existed on the schema — those calls were silently dropped
    // by Mongoose strict-mode on save; this field makes them actually persist.
    editLog: [{
      at:      { type: Date, default: Date.now },
      by:      { type: String, trim: true, default: "" },
      source:  { type: String, enum: ["manual", "system"], default: "manual" },
      summary: { type: String, trim: true, default: "" },
    }],
    // Partial Receipt Collection (2026-11-03) — standalone Receipt Collection Register lets a
    // postToRoom Other Services bill be settled in pieces across different days, independent of
    // the rest of its hotel folio and of any Day End lock on the folio's day. settledAt (above)
    // still gets stamped on the leg that completes the bill, so every existing consumer keeps
    // working unchanged once fully paid. Empty array for every bill not touched by this flow.
    partialReceipts: [{
      amount:      { type: Number, default: 0, min: 0 },
      mode:        { type: String, trim: true, default: "" },
      receiptDate: { type: Date, default: Date.now },
      receivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
      notes:       { type: String, trim: true, default: "" },
      createdAt:   { type: Date, default: Date.now },
    }],
  },
  { timestamps: true }
);

hotelWalkInTransactionSchema.index({ paidAt: -1, status: 1 });
hotelWalkInTransactionSchema.index({ businessDate: 1, status: 1 });

const _HotelWalkInTransaction = mongoose.model("HotelWalkInTransactions", hotelWalkInTransactionSchema);
module.exports = require("../../utils/autoModel")("HotelWalkInTransactions", _HotelWalkInTransaction);
