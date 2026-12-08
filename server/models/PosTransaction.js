const mongoose = require("mongoose");
const happyHourOfferRefSchema = require("./happyHourOfferRefSchema");

const posTransactionSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, trim: true, unique: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", required: true },
    // All orders included in this checkout — a table can have several confirmed KOTs
    // (multiple rounds, or merged tables) billed together in one transaction. `order`
    // above stays as the first/main one for backward compatibility with old reads;
    // `orders` is the authoritative list to use whenever pulling items for this bill.
    orders: [{ type: mongoose.Schema.Types.ObjectId, ref: "Orders" }],
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", default: null },
    orderNo: { type: String, trim: true, required: true },
    tableCode: { type: String, trim: true, uppercase: true, default: "" },
    billNo: { type: String, trim: true, default: "" },
    // "food" or "bar" on a part bill (Tenant.separateBarBillEnabled). Absent on every other bill.
    billPart: { type: String, enum: ["food", "bar"], default: undefined },
    custName: { type: String, trim: true, default: "" },
    customerPhone: { type: String, trim: true, default: "" },
    companyName: { type: String, trim: true, default: "" },
    gstin: { type: String, trim: true, default: "" },
    // Event switch (2026-11-19) — mirrors Order.isEvent, snapshotted onto the settled bill the
    // same way every other order-level flag is carried through at checkout. Drives the Dashboard's
    // Sales-by-Channels "Event" bucket (reportController.getDashboardSummary). Defaults false.
    isEvent: { type: Boolean, default: false },
    // Channel Type (2026-11-22, generalized) — mirrors Order.channelType, snapshotted at checkout
    // the same way isEvent is. Defaults "" for every bill with no type picked.
    channelType: { type: String, trim: true, default: "" },
    paymentMethod: {
      type: String,
      enum: ["cash", "card", "upi", "wallet", "split", "btc", "check", "room", "banktransfer", "hoadvance", "onaccount"],
      default: "cash",
    },
    // On Account / wallet ledger (2026-11-20, bar-shop) — denormalized snapshot of the
    // CustomerAccount balance movement this bill caused, so the Billing Register / a reprint can
    // show it without a join. Only ever populated when paymentMethod is "onaccount"; zero/empty
    // for every other bill (agent.md §8).
    onAccountDetails: {
      amountTendered: { type: Number, default: 0 },
      balanceBefore:  { type: Number, default: 0 },
      balanceAfter:   { type: Number, default: 0 },
    },
    subtotal: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    // The platform (Zomato / Swiggy) pays the GST on this sale, so the bill has no tax lines. Absent / false on every other bill.
    taxPaidByPlatform: { type: Boolean, default: false },
    discountAmount: { type: Number, default: 0, min: 0 },
    discountType: { type: String, enum: ['general', 'staff', 'promotional'], default: 'general' },
    // Discount Reason Mandatory (2026-08-06, agent.md) — free-text reason staff typed when
    // applying a discount, only ever populated when Tenant.discountReasonMandatory is on and a
    // discount was actually applied. Blank for every other bill, same as notes.
    discountReason: { type: String, trim: true, default: "" },
    // The birthday or anniversary offer used on this bill; absent on every other bill.
    specialOffer: {
      type: new mongoose.Schema(
        {
          customerId: { type: mongoose.Schema.Types.ObjectId, ref: "SpecialCustomers", required: true },
          occasion: { type: String, enum: ["birthday", "anniversary"], required: true },
          // The year of the occasion, so each is used once a year.
          year: { type: Number, required: true },
        },
        { _id: false }
      ),
      default: undefined,
    },
    serviceCharge: { type: Number, default: 0, min: 0 },
    totalPaid: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["paid", "refunded", "void"], default: "paid" },
    // Split Bill "Print All" (2026-10-02) — a printed split bill is saved right away as a pending
    // (paymentMethod "btc") row so it shows in the Billing Register, mirroring the normal Print Final
    // Bill provisional row. true = still provisional (order not closed yet); the final split checkout
    // updates the same row in place (by billNo) and sets this back to false. Default false, so every
    // existing/other bill behaves exactly as before.
    provisionalSplit: { type: Boolean, default: false },
    // Print Final Bill (2026-09-13 provisional row, paymentMethod "btc" only as a placeholder) —
    // true while the bill is printed but not yet paid. Lets the Billing Register show such a row as
    // plain "Pending" instead of a BTC (credit) bill. Cleared by the real checkout that updates the
    // same row. Default false: rows created before this flag existed keep their old look.
    isProvisional: { type: Boolean, default: false },
    // Manual WhatsApp send-on-print (2026-11-16) — set the moment "Print Final Bill" actually
    // sends the WhatsApp message (opt-in checkbox, provisional stage). The later real checkout
    // that finalizes this same row checks this before firing its own auto-send, so the guest
    // never gets the same bill twice.
    whatsappBillSentAt: { type: Date, default: null },
    // Void audit trail (2026-08-09, agent.md) — reason is mandatory whenever status is set to
    // "void" (enforced in posController.voidTransaction, not here, since status itself has no
    // conditional-requirement support in Mongoose). voidedBy mirrors settledBy's convention
    // (captured server-side from req.user, never trusted from the client).
    voidReason: { type: String, trim: true, default: "" },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    voidedAt: { type: Date, default: null },
    paidAt: { type: Date, default: Date.now },
    // Business Date (2026-08-11) — the shared tenant-wide "operating day" (night-audit style) at
    // the moment this bill was created, independent of paidAt's literal timestamp. A bill paid at
    // 12:30 AM still carries yesterday's businessDate if staff haven't rolled the date yet. Empty
    // string on records created before this field existed (agent.md §8) — reports fall back to a
    // paidAt-derived date for those. See server/utils/businessDate.js.
    businessDate: { type: String, default: "" },
    // Bill Generated Date (2026-10-29, user request) — snapshot of RestaurantTable.billDraft.
    // billGeneratedDate at real-checkout time: the date Final Bill was FIRST printed for this
    // table's bill, fixed from that moment (a reprint never changes it) — unlike businessDate
    // right above, which is already frozen at first print too (see posController's own comment on
    // isReusableProvisional) but is NOT renamed/repurposed here; this is a new, separate field so
    // "Bill Date" (businessDate) keeps its existing meaning everywhere it's already used (printed
    // bill, Billing Register). Falls back to this record's own businessDate when there was no
    // table (e.g. a walk-in without the table print-first flow).
    billGeneratedDate: { type: String, default: "" },
    // Bill Date change audit (2026-08-13, agent.md) — mirrors voidReason's convention. Reason is
    // mandatory whenever businessDate is edited to a different value than currently stored
    // (enforced in posController.updateTransactionInfo, not here). Overwritten by each subsequent
    // change — this is a "latest correction" trail, not a full history log.
    businessDateChangeReason: { type: String, trim: true, default: "" },
    businessDateChangedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    businessDateChangedAt:    { type: Date, default: null },
    settledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
    // GST e-invoice (IRN) status (2026-08-23, agent.md) — denormalized from EinvoiceRecord so list
    // views (Billing Register) can show a status badge without a join per row. EinvoiceRecord
    // remains the source of truth (ack no/date, signed invoice/QR, cancel reason); these two
    // fields are written only at generate/cancel time, mirroring settledBy's convention.
    einvoiceStatus: { type: String, enum: ["none", "generated", "cancelled"], default: "none" },
    irn: { type: String, trim: true, default: "" },
    // Print data (2026-08-23) — denormalized from EinvoiceRecord alongside irn above, so the A4
    // print template can render the QR + ack details without a join at print time. einvoiceQrImage
    // is a PNG data: URI (server/utils/einvoiceQrImage.js), not the raw signed-QR string.
    einvoiceAckNo: { type: String, trim: true, default: "" },
    einvoiceAckDate: { type: String, trim: true, default: "" },
    einvoiceQrImage: { type: String, default: "" },
    splitPayments: [{
      method: { type: String, trim: true },
      amount: { type: Number, default: 0 },
      // Bank Transfer per-leg details (2026-08-13, agent.md) — "banktransfer" has been a valid
      // split-leg method (splitCheckout/updateTransactionInfo's SPLIT_EDIT_LEG_PM) since
      // 2026-07-10/2026-08-08, but this subdoc had nowhere to store its bank name/UTR, unlike
      // Hotel's identical splitPayments schema which already had these — found while bringing
      // Restaurant's split-leg detail capture up to parity with Hotel/Banquet.
      bankName: { type: String, trim: true, default: "" },
      utrId:    { type: String, trim: true, default: "" },
      // Optional per-leg UPI/Card details (2026-07-16) — only populated when that leg's method
      // is "upi"/"card", mirroring the whole-bill upiDetails/cardDetails convention above.
      upiTransactionId: { type: String, trim: true, default: "" },
      upiApp:           { type: String, trim: true, default: "" },
      cardNo:           { type: String, trim: true, default: "" },
      cardUtrId:        { type: String, trim: true, default: "" },
    }],
    mergedTableNames: [{ type: String, trim: true }],
    notes: { type: String, trim: true, default: "" },
    billingAddress: { type: String, trim: true, default: "" },
    // GST auto-lookup (2026-07-30) — auto-filled from the company's GSTIN, editable afterward.
    // Absent on every transaction before this shipped (agent.md §8).
    billingState:     { type: String, trim: true, default: "" },
    billingStateCode: { type: String, trim: true, default: "" },
    billingPincode:   { type: String, trim: true, default: "" },
    roundOff:       { type: Number, default: 0 },
    btcSettledAt:   { type: Date, default: null },
    // Room-posted bill collected at the restaurant counter instead (2026-10-23) — the real money-in
    // date, stamped by posController.settleTransaction. Before this the only date was paidAt (the
    // bill's own creation time), so Receipt Register/Party Ledger showed e.g. SLGRES/26/4375 on
    // 22 Oct though the card was swiped on 23 Oct at checkout. Null for every bill not settled this way.
    roomSettledAt:  { type: Date, default: null },
    // Hotel integration — restaurant bill posted to a hotel guest's room folio
    postToRoom:      { type: Boolean, default: false },
    hotelBookingId:  { type: mongoose.Schema.Types.ObjectId, ref: "HotelBookings", default: null },
    hotelRoomNumber: { type: String, trim: true, default: "" },
    hotelGuestName:  { type: String, trim: true, default: "" },
    settledViaHotel: { type: Boolean, default: false },
    // Amount actually deferred to the room (2026-07-10) — for a whole-bill Post to Room this
    // equals totalPaid; for a split bill where only one leg is posted to the room (the rest
    // collected in cash/card/upi at the counter), this is just that leg's amount. Consumers that
    // charge this bill at hotel checkout must use this (falling back to totalPaid for older
    // records that predate this field, which are always whole-bill room posts) — never totalPaid
    // outright, or a split bill's already-collected legs would be charged again.
    roomPostAmount:  { type: Number, default: 0 },
    chequeDetails: {
      chequeNo:      { type: String, trim: true, default: "" },
      chequeDate:    { type: String, trim: true, default: "" },
      bankName:      { type: String, trim: true, default: "" },
      chequeImageUrl: { type: String, trim: true, default: "" },
    },
    bankTransferDetails: {
      bankName: { type: String, trim: true, default: "" },
      utrId:    { type: String, trim: true, default: "" },
    },
    // UPI / Card detail capture (2026-07-16) — optional, unlike bankTransferDetails above (which
    // is required when its method is selected). Mirrors the same nested-object convention.
    upiDetails: {
      transactionId: { type: String, trim: true, default: "" },
      app:           { type: String, trim: true, default: "" },
    },
    cardDetails: {
      cardNo: { type: String, trim: true, default: "" },
      utrId:  { type: String, trim: true, default: "" },
    },
    // Edit Log (2026-09-11, agent.md) — full audit trail for the "Full Edit" feature (guest info,
    // payment method, and now full financial/line-item corrections). Same append-only shape as
    // Order.editLog/HotelBooking.editLog — one entry per manual save, `by` is a denormalized
    // staff-name string (not an ObjectId ref), same convention those two models already use.
    // Distinct from voidReason/voidedBy/voidedAt and businessDateChange* above, which only ever
    // hold the LATEST correction, not a full history.
    editLog: [{
      at:      { type: Date, default: Date.now },
      by:      { type: String, trim: true, default: "" },
      source:  { type: String, enum: ["manual", "system"], default: "manual" },
      summary: { type: String, trim: true, default: "" },
      // Edit Remark (2026-11-24) — typed reason for a manual Edit Bill Details save; blank on
      // every older entry and on every system entry.
      remark:  { type: String, trim: true, default: "" },
    }],
    // Post-Print Bill Lockdown (2026-09-11, agent.md) — distinct from RestaurantTable.billPrinted
    // (a transient pre-checkout display flag, reset once the table clears). This one is set once,
    // at checkout (carried over from that table flag if "Print Final Bill" was clicked beforehand)
    // or the first time this settled bill is reprinted from the Billing Register, and never reset —
    // once true, editing this bill's content is Company-Admin-only (server/utils/finalBillLock.js).
    finalBillPrinted: { type: Boolean, default: false },
    finalBillPrintedAt: { type: Date, default: null },
    // Original/Duplicate Bill Watermark (2026-11-29, user request, Tenant.billCopyMarkEnabled) —
    // DISTINCT from finalBillPrinted above: that one deliberately does NOT carry over from the
    // pre-checkout "Print Final Bill" click (see its own comment), because it exists for a
    // different purpose (edit-lockdown) that would over-trigger if it did. This one is exactly the
    // opposite on purpose — it tracks whether THIS bill's paper copy has ever been printed at all,
    // across the whole lifecycle (pre-checkout Print Final Bill, immediate post-checkout print, any
    // later reprint), so it DOES carry over from `RestaurantTable.billPrinted` at checkout
    // (posController.checkoutOrder) and flips true on first print either side of settlement. A
    // one-way latch, same as finalBillPrinted — never reset back to false.
    billCopyPrinted: { type: Boolean, default: false },
    // Partial Receipt Collection (2026-11-03) — standalone Receipt Collection Register lets a
    // postToRoom bill be settled in pieces across different days, independent of the rest of its
    // hotel folio and of any Day End lock on the folio's day. Each leg is its own real money-in
    // event; roomSettledAt/btcSettledAt (above) still get stamped on the leg that completes the
    // bill, so every existing consumer of those two fields keeps working unchanged once the bill
    // is fully paid. Empty array for every bill not touched by this flow (agent.md §8).
    partialReceipts: [{
      amount:      { type: Number, default: 0, min: 0 },
      mode:        { type: String, trim: true, default: "" },
      receiptDate: { type: Date, default: Date.now },
      receivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
      notes:       { type: String, trim: true, default: "" },
      createdAt:   { type: Date, default: Date.now },
    }],
    // Item snapshot (2026-11-12, agent.md bug fix) — frozen copy of THIS bill's own items at
    // checkout time. Before this, every consumer (Billing Register, Dashboard, Daily Sales,
    // Category Sale, Waiter Report, Void Bill Report, Tally, e-invoice, GST reports) re-read items
    // live off `order`/`orders` on every display/export. Confirmed root cause (SLGRES/26/4581-83,
    // Sinclairs, 2026-11-05): a table can have MULTIPLE separate KOT orders (one per confirmed
    // round) — splitCheckout only ever saved ONE of them (`order`), never the rest, into `orders`.
    // So a split bill whose items actually lived on a different round's order showed a completely
    // different item (or nothing) forever, with no way to recover which item was real. Only used
    // for a "by items" split leg that has a real per-item assignment to snapshot; empty for every
    // bill created before this field existed and for a "by people" split leg (no item-level
    // assignment exists — agent.md §8, absent not fabricated). Not a substitute for `orders` being
    // complete — see splitCheckout's own fix for that.
    items: [{
      menuItem:    { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", default: null },
      itemId:      { type: String, trim: true, default: "" },
      name:        { type: String, trim: true, default: "" },
      quantity:    { type: Number, default: 1 },
      unitPrice:   { type: Number, default: 0 },
      selectedUom: { type: String, trim: true, default: "" },
      rateLabel:   { type: String, trim: true, default: "" },
      // Happy Hour — absent on a normal line, same meaning as on Order.items
      happyHourOffers: { type: [happyHourOfferRefSchema], default: undefined },
      regularPrice: { type: Number, min: 0 },
      happyHourBuyGet: { type: happyHourOfferRefSchema.buyGetSchema, default: undefined },
      happyHourBill: { type: happyHourOfferRefSchema.billSchema, default: undefined },
      isOpenItem:  { type: Boolean, default: false },
      category:    { type: String, trim: true, default: "" },
      status:      { type: String, trim: true, default: "" },
      _orderType:  { type: String, trim: true, default: "" },
    }],
  },
  { timestamps: true }
);

posTransactionSchema.index({ paidAt: -1, status: 1 });
posTransactionSchema.index({ businessDate: 1, status: 1 });
// Bills of an order: checkout looks them up on every payment.
posTransactionSchema.index({ order: 1 });
posTransactionSchema.index({ orders: 1 });
// Part-collected bills and voided bills are few; the reports ask for them by themselves.
posTransactionSchema.index({ status: 1 }, { partialFilterExpression: { "partialReceipts.0": { $exists: true } } });
posTransactionSchema.index({ voidedAt: -1 }, { partialFilterExpression: { status: "void" } });
// Money received on a later day than the bill (BTC settled, room bill paid at the counter). Only the
// bills that have such a date are indexed: nearly every bill has none (null), and an index holding
// all of them cannot narrow the Day End / Dashboard collections query (utils/restaurantCollections.js),
// which was reading every bill ever made on each load.
posTransactionSchema.index({ btcSettledAt: 1 }, { partialFilterExpression: { btcSettledAt: { $gte: new Date(0) } } });
posTransactionSchema.index({ roomSettledAt: 1 }, { partialFilterExpression: { roomSettledAt: { $gte: new Date(0) } } });

const _PosTransaction = mongoose.model("PosTransactions", posTransactionSchema);
module.exports = require("../utils/autoModel")("PosTransactions", _PosTransaction);
