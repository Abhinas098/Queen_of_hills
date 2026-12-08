const mongoose = require("mongoose");

// A numbered KOT (food) or BOT (drinks), Tenant.botEnabled. Unlike KitchenTicket, which only feeds
// the live kitchen screen and is deleted at checkout, this is the permanent document: it backs the
// KOT and BOT registers, reprints and print history. KOT and BOT draw from separate sequences.
const ticketLineSchema = new mongoose.Schema(
  {
    // The order this line belongs to now. It moves when one item is transferred to another table.
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", default: null },
    // Identifies "the same thing" on the order across edits (utils/ticketDocuments.js lineKeyOf).
    lineKey: { type: String, required: true },
    itemId: { type: String, trim: true, default: "" },
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", default: null },
    name: { type: String, required: true, trim: true },
    shortName: { type: String, trim: true, default: "" },
    rateLabel: { type: String, trim: true, default: "" },
    selectedUom: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },
    kotStation: { type: mongoose.Schema.Types.ObjectId, ref: "PrintStations", default: null },
    quantity: { type: Number, required: true, min: 0 },
    cancelledQuantity: { type: Number, default: 0, min: 0 },
    cancelReason: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, trim: true, default: "" },
  },
  { _id: true }
);

const orderTicketSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["KOT", "BOT"], required: true },
    ticketNo: { type: String, required: true, unique: true },
    serial: { type: Number, required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", default: null },
    // A take-away / delivery / room-service cart that is printed before its order is saved.
    draftKey: { type: String, trim: true, default: "" },
    orderNo: { type: String, trim: true, default: "" },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", default: null },
    tableName: { type: String, trim: true, default: "" },
    orderType: { type: String, trim: true, default: "dine-in" },
    roomNumber: { type: String, trim: true, default: "" },
    waiterName: { type: String, trim: true, default: "" },
    source: { type: String, enum: ["pos", "online", "qr"], default: "pos" },
    status: { type: String, enum: ["pending", "ready", "served", "cancelled"], default: "pending" },
    items: [ticketLineSchema],
    sentAt: { type: Date, default: Date.now },
    sentByName: { type: String, trim: true, default: "" },
    prints: [
      {
        _id: false,
        at: { type: Date, default: Date.now },
        by: { type: String, trim: true, default: "" },
        kind: { type: String, enum: ["print", "reprint"], required: true },
      },
    ],
  },
  { timestamps: true }
);

orderTicketSchema.index({ kind: 1, sentAt: -1 });
orderTicketSchema.index({ order: 1 });
orderTicketSchema.index({ "items.order": 1 });
orderTicketSchema.index({ draftKey: 1 }, { partialFilterExpression: { draftKey: { $type: "string", $gt: "" } } });
orderTicketSchema.index({ kind: 1, status: 1, sentAt: -1 });

const _OrderTicket = mongoose.model("OrderTickets", orderTicketSchema);
module.exports = require("../utils/autoModel")("OrderTickets", _OrderTicket);
