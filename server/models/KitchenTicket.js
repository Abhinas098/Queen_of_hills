const mongoose = require("mongoose");

const kitchenTicketItemSchema = new mongoose.Schema(
  {
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems" },
    itemId: { type: String, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    prepTimeLabel: { type: String, trim: true, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    done: { type: Boolean, default: false },
    // A drink, prepared against a BOT (Tenant.botEnabled): the kitchen screen leaves it out.
    bot: { type: Boolean, default: undefined },
    price: { type: Number, default: 0, min: 0 },
    // Single Item Cancel (2026-08-10) — set alongside Order.items[].status='cancelled' when a
    // still-cooking item is cancelled, so the Kitchen Display (Kitchen.jsx) can show kitchen
    // staff it's cancelled instead of it silently sitting there unprepared with no signal at
    // all. Distinct from `done` (finished cooking) — a cancelled item is neither done nor
    // pending, it's removed from what the kitchen needs to make.
    cancelled: { type: Boolean, default: false },
  },
  { _id: true }
);

const kitchenTicketSchema = new mongoose.Schema(
  {
    ticketNo: { type: String, required: true, trim: true, unique: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", required: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", default: null },
    tableCode: { type: String, trim: true, uppercase: true },
    tableName: { type: String, trim: true, required: true },
    area: { type: String, trim: true, default: "General" },
    orderType: { type: String, enum: ["dine-in", "bar", "take-away", "delivery", "room-service"], default: "dine-in" },
    status: { type: String, enum: ["cooking", "ready", "served", "cancelled"], default: "cooking" },
    items: [kitchenTicketItemSchema],
    sentAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    // Who actually sent this KOT (2026-09-02) — the logged-in staff member who triggered
    // createKitchenTicket, captured server-side from req.user (never client-trusted). Printed on
    // the ticket as "Entered By". Plain name string, same simple audit-trail convention as
    // Order.cancelledBy/transferredBy elsewhere in this codebase — not a populated ref, since
    // nothing needs to query by it.
    sentByName: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

kitchenTicketSchema.index({ status: 1, sentAt: -1 });
kitchenTicketSchema.index({ order: 1, sentAt: -1 });

const _KitchenTicket = mongoose.model("KitchenTickets", kitchenTicketSchema);
module.exports = require("../utils/autoModel")("KitchenTickets", _KitchenTicket);
