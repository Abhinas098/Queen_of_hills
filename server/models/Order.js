const mongoose = require("mongoose");

const happyHourOfferRefSchema = require("./happyHourOfferRefSchema");

const orderItemSchema = new mongoose.Schema(
  {
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems" },
    itemId: { type: String, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    shortName: { type: String, trim: true, default: '' },
    quantity:    { type: Number, required: true, min: 0 },
    unitPrice:   { type: Number, required: true, min: 0 },
    selectedUom: { type: String, trim: true, default: "" },
    uomFactor:   { type: Number, default: 1 },
    // Which named rate category (e.g. "Student") this line was added at, if any — see
    // MenuItem.rateOptions/RateCategory.js. Display/audit label only; unitPrice above already
    // carries the actual resolved price charged, same convention as selectedUom.
    rateLabel:   { type: String, trim: true, default: "" },
    // Happy Hour (2026-11-25) — both absent on a normal line. unitPrice above is the offer price,
    // regularPrice the price without the offer.
    happyHourOffers: { type: [happyHourOfferRefSchema], default: undefined },
    regularPrice: { type: Number, min: 0 },
    happyHourBuyGet: { type: happyHourOfferRefSchema.buyGetSchema, default: undefined },
    happyHourBill: { type: happyHourOfferRefSchema.billSchema, default: undefined },
    prepTimeLabel: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },
    // Open Item (added 2026-08-07) — a manually typed name+rate line for something the guest
    // wants that isn't in the Menu catalog. No `menuItem` ref exists for these, so category
    // (used everywhere for the Bar/Dine VAT-vs-GST split, e.g. ProcessPaymentDialog.jsx's
    // isBarItem()) must be persisted directly on the item instead of derived from a catalog
    // join. Auto-set from the table's own isBar flag at creation, never chosen by staff.
    // Blank/false for every catalog-picked item, same as before this field existed.
    isOpenItem: { type: Boolean, default: false },
    category: { type: String, trim: true, default: "" },
    // Single Item Cancel (added 2026-08-10) — cancels ONE item on an already-confirmed order
    // without touching the rest of the order/KOT. `status` already had an unused "cancelled"
    // enum value above; these three mirror Order.cancelRemark/cancelledAt/cancelledBy's own
    // shape and naming exactly (agent.md §3 — reuse the established pattern, don't invent a new
    // one), just at item level instead of whole-order level.
    cancelReason: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, trim: true, default: "" },
    // Print Station override for an Open Item's KOT (added 2026-08-10) — same reasoning as
    // category/isOpenItem above: an Open Item has no MenuItem to derive MenuItem.kotStation from
    // (see MenuItem.js), so staff pick a station directly in OpenItemDialog.jsx and it's stored
    // here instead. Only ever set for isOpenItem lines (see buildItems()/standaloneCheckout
    // whitelists) — a catalog item's station always comes live from its MenuItem, never this
    // field, so the two sources never compete. null = default printer, same fallback every
    // unassigned MenuItem.kotStation already has.
    kotStation: { type: mongoose.Schema.Types.ObjectId, ref: "PrintStations", default: null },
    sentQuantity: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["pending", "cooking", "ready", "served", "cancelled"],
      default: "pending",
    },
  },
  { _id: true }
);

// Online order (2026-12-02) — present ONLY on an order that arrived from outside the restaurant
// (Zomato, Swiggy, own website...). Absent (undefined) on every dine-in/POS order, so nothing about
// existing orders changes. status "new" = waiting for staff to accept or reject (the on-screen
// alert in OnlineOrderAlert.jsx polls for these); it never blocks billing of an accepted order.
const onlineOrderSchema = new mongoose.Schema(
  {
    source: { type: String, trim: true, default: "online", maxlength: 40 },
    externalId: { type: String, trim: true, default: "", maxlength: 80 },
    status: { type: String, enum: ["new", "accepted", "rejected", "expired", "cancelled"], default: "new" },
    fulfilment: { type: String, enum: ["delivery", "take-away"], default: "delivery" },
    paymentMode: { type: String, enum: ["prepaid", "cod", "unknown"], default: "unknown" },
    customerName: { type: String, trim: true, default: "", maxlength: 80 },
    customerPhone: { type: String, trim: true, default: "", maxlength: 30 },
    address: { type: String, trim: true, default: "", maxlength: 300 },
    instructions: { type: String, trim: true, default: "", maxlength: 300 },
    receivedAt: { type: Date, default: Date.now },
    respondedAt: { type: Date, default: null },
    respondedBy: { type: String, trim: true, default: "" },
    rejectReason: { type: String, trim: true, default: "" },
    prepMinutes: { type: Number, default: 0, min: 0 },
    // Set for an order that came through the Dyno webhook (Zomato / Swiggy): the platform-side record that
    // carries accept / ready / reject to the platform. See integrations/dyno/. Null for every other source.
    aggregatorOrder: { type: mongoose.Schema.Types.ObjectId, ref: "AggregatorOrders", default: null },
    // Zomato / Swiggy pay the GST on these sales themselves (section 9(5) CGST), so the bill carries no tax.
    // Chosen per order when it arrives from the tenant's setting; false = the restaurant bills GST as usual.
    taxByPlatform: { type: Boolean, default: false },
    // The platform's delivery partner has the food (set when Zomato / Swiggy report the pickup). Ready and billed are not
    // stored here: they follow the order's own status (kitchen "Dish Ready", checkout), so there is one source of truth.
    dispatchedAt: { type: Date, default: null },
    // A "Send test order" from the settings page — deleted again as soon as staff respond to it.
    isTest: { type: Boolean, default: false },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNo: { type: String, required: true, trim: true, unique: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", default: null },
    tableCode: { type: String, trim: true, uppercase: true },
    tableName: { type: String, trim: true },
    guests: { type: Number, default: 1, min: 1 },
    waiter: { type: mongoose.Schema.Types.ObjectId, ref: "StaffMembers", default: null },
    waiterName: { type: String, trim: true, default: "" },
    // Channel Master (2026-11-22) — the enum used to hard-stop at the 5 built-ins; relaxed to a
    // plain string so a tenant-defined Channel Master entry's `key` can be stored here too. The 5
    // built-in values are still what every existing comparison in the codebase checks for, so
    // nothing changes for them; a custom channel just doesn't match any of those branches and falls
    // through to their generic/else paths (agent.md §2 blast-radius note on ChannelMaster.js).
    orderType: { type: String, trim: true, default: "dine-in" },
    // Room Service Dine/Bar hint (2026-08-10) — a manual staff pick made while adding items to a
    // room-service order (which has no RestaurantTable to derive Bar/Dine from, unlike every other
    // order type). Purely a convenience label + a default for Open Item's category — never filters
    // the menu (a room-service guest can always order anything, agent.md §8, see
    // RestaurantTablesPOSModule.jsx's displayMenuItems). Also pre-fills the bill-sequence choice at
    // checkout (ProcessPaymentDialog/RoomServicePendingPanel) so staff don't have to re-pick the
    // same thing twice — still changeable there, this is a starting point, not a lock. Irrelevant
    // for every other orderType.
    roomServiceBillMode: { type: String, enum: ["dine", "bar"], default: "dine" },
    // Event switch (2026-11-19) — staff marks this order as catering a restaurant event (party/
    // function on the dine-in floor, not a Banquet reservation). Set at Pax-entry time
    // (OrderPanel.jsx's Enter Pax dialog) or, if forgotten, at the Payment dialog instead — either
    // UI reads/writes this same field so the two stay in sync. Defaults false: zero behavior
    // change for every existing order/tenant.
    isEvent: { type: Boolean, default: false },
    // "Happy Hour off for this order" (2026-11-26). Both absent while Happy Hour applies. The
    // snapshot holds the lines as they were priced when it was turned off, so turning it on again
    // gives those units their offers back. Set only by the happy-hour switch endpoint.
    happyHourOff: { type: Boolean, default: undefined },
    happyHourSnapshot: { type: mongoose.Schema.Types.Mixed, default: undefined },
    // Grace time is off unless staff turn it on for the order; this is when that grace time ends.
    // Absent otherwise. Set only by the happy-hour switch endpoint.
    happyHourGraceUntil: { type: Date, default: undefined },
    // Channel Type (2026-11-22, generalized) — a free pick from whichever Channel Master row this
    // order's channel is (isEvent ? the "event" channel : the orderType channel), ONLY when that
    // channel has a non-empty Types list defined. Not special-cased to Event: any channel with
    // Types shows this same picker. Stored as plain text (the type's name), not a ref, so renaming
    // or deleting a channel's type later never breaks an already-placed order. Defaults "": absent,
    // not a placeholder value, when the channel has no types or none was picked (agent.md §8).
    channelType: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["ordering", "pending", "cooking", "ready", "served", "completed", "cancelled"],
      default: "ordering",
    },
    online: { type: onlineOrderSchema, default: undefined },
    items: [orderItemSchema],
    notes: { type: String, trim: true, default: "" },
    // The customer's QR / NFC order number (QR/0003). Absent on every other order.
    qrRequestNo: { type: String, trim: true, default: undefined },
    // Name and phone the guest typed while ordering from the table.
    qrCustomerName: { type: String, trim: true, default: undefined },
    qrCustomerPhone: { type: String, trim: true, default: undefined },
    kotPrinted: { type: Boolean, default: false },
    // KOT/BOT documents (utils/ticketDocuments.js). ticketRev is only written to serialise two sends
    // of the same order; ticketDraftKey links tickets printed from a cart before the order was saved.
    ticketRev: { type: Number },
    ticketDraftKey: { type: String, trim: true },
    // Set on the drinks order made from a mixed order for a separate bar bill (utils/barBill.js).
    splitFrom: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", default: undefined },
    // A bill covering this order has been printed (Original/Duplicate mark). Kept on the order, not
    // the table: a new guest gets new orders, and it does not trigger the billPrinted table lock.
    billCopyPrinted: { type: Boolean, default: false },
    hotelRoomNumber: { type: String, trim: true, default: '' },
    hotelGuestName:  { type: String, trim: true, default: '' },
    hotelBookingId:  { type: mongoose.Schema.Types.ObjectId, default: null },
    subtotal: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
    // The signed-in user who made the NC Bill or White Bill. Blank on older orders.
    billGeneratedBy: { type: String, trim: true, default: '' },
    isNonChargeable: { type: Boolean, default: false },
    ncReason: { type: String, trim: true, default: '' },
    isWhiteBill: { type: Boolean, default: false },
    whiteBillRemark: { type: String, trim: true, default: '' },
    billNo: { type: String, trim: true, default: '' },
    startedAt: { type: Date, default: Date.now },
    closedAt: { type: Date, default: null },
    cancelRemark: { type: String, trim: true, default: '' },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, trim: true, default: '' },
    // Append-only audit trail for KOT Register's "Edit Log" (added 2026-07-26) — only entries
    // made AFTER a KOT was actually sent (kotPrinted=true) are pushed, so building the initial
    // cart never spams this log; see orderController.js's pushEditLog()/buildOrderEditSummary().
    // Never edited or trimmed. Same shape as HotelBooking.editLog (server/models/hotel/HotelBooking.js).
    editLog: [{
      at:      { type: Date, default: Date.now },
      by:      { type: String, trim: true, default: "" },
      source:  { type: String, enum: ["manual", "system"], required: true },
      summary: { type: String, trim: true, default: "" },
      // Edit Remark (2026-11-25) — typed in the KOT remark popup; blank on older entries.
      remark:  { type: String, trim: true, default: "" },
      _id: false,
    }],
  },
  { timestamps: true }
);

orderSchema.index({ status: 1, startedAt: -1 });
orderSchema.index({ ticketDraftKey: 1 }, { partialFilterExpression: { ticketDraftKey: { $type: "string" } } });
orderSchema.index({ table: 1, status: 1 });
// Reports filter by date alone; { status, startedAt } cannot serve that.
orderSchema.index({ startedAt: -1 });
// White bills of a period (Billing Register).
orderSchema.index({ closedAt: -1 }, { partialFilterExpression: { isWhiteBill: true } });
orderSchema.index({ splitFrom: 1 }, { partialFilterExpression: { splitFrom: { $type: "objectId" } } });
// Only orders still waiting for a decision are indexed, so this stays tiny.
orderSchema.index({ "online.status": 1, createdAt: -1 }, { partialFilterExpression: { "online.status": "new" } });
// Bar Inventory sales (utils/barSales.js) look orders up by their menu items.
orderSchema.index({ "items.menuItem": 1, createdAt: 1 });
orderSchema.index({ "items.itemId": 1, createdAt: 1 });
orderSchema.index({ orderNo: "text", tableCode: "text", tableName: "text", waiterName: "text" });

const _Order = mongoose.model("Orders", orderSchema);
module.exports = require("../utils/autoModel")("Orders", _Order);
