const mongoose = require("mongoose");

// An action staff (or auto-ready) asked Dyno to run on Swiggy/Zomato.
//   queued   -> waiting for Dyno's next poll
//   sent     -> handed to Dyno, no answer yet
//   reported -> Dyno called back; the aggregator has not yet shown the new state
//   confirmed-> the aggregator's own order state shows it happened
//   failed   -> expired, no answer, or Dyno returned an explicit error
const actionSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["accept", "ready", "reject"], required: true },
    state: { type: String, enum: ["queued", "sent", "reported", "confirmed", "failed"], default: "queued" },
    prepTime: { type: Number, default: null },
    requestedBy: { type: String, default: "" },
    requestedAt: { type: Date, default: Date.now },
    sentAt: { type: Date, default: null },
    attempts: { type: Number, default: 0 },
    error: { type: String, default: "" },
    response: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const aggregatorOrderSchema = new mongoose.Schema(
  {
    connection: { type: mongoose.Schema.Types.ObjectId, ref: "AggregatorConnections", required: true },
    vendor: { type: String, enum: ["swiggy", "zomato"], required: true },
    resId: { type: String, required: true, trim: true },
    externalId: { type: String, required: true, trim: true },
    // Normalised aggregator state, plus the string Dyno actually sent.
    state: {
      type: String,
      enum: ["NEW", "PREPARING", "READY", "PICKEDUP", "DELIVERED", "CANCELLED", "REJECTED", "UNKNOWN"],
      default: "UNKNOWN",
    },
    rawState: { type: String, default: "" },
    // Where the order stands inside this ERP.
    stage: { type: String, enum: ["new", "accepted", "ready", "done", "rejected", "cancelled"], default: "new" },
    // Best-effort reading of the payload, only to pre-fill the accept screen. See dynoPayload.js.
    itemsPreview: { type: [{ _id: false, name: String, quantity: Number }], default: [] },
    // The aggregator payload as received. Holds customer details; never log it.
    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    erpOrder: { type: mongoose.Schema.Types.ObjectId, ref: "Orders", default: null },
    kitchenClaimedAt: { type: Date, default: null },
    action: { type: actionSchema, default: undefined },
    // Something staff have to act on by hand.
    attention: { type: String, default: "" },
    receivedAt: { type: Date, default: Date.now },
    lastPushAt: { type: Date, default: Date.now },
    timeline: { type: [{ _id: false, at: Date, by: String, text: String }], default: [] },
  },
  { timestamps: true }
);

// The duplicate-order guard: Dyno re-sends orders (retries, state changes, after midnight).
aggregatorOrderSchema.index({ vendor: 1, externalId: 1 }, { unique: true });
aggregatorOrderSchema.index({ stage: 1, receivedAt: -1 });
aggregatorOrderSchema.index({ resId: 1, "action.state": 1 });

const _AggregatorOrder = mongoose.model("AggregatorOrders", aggregatorOrderSchema);
module.exports = require("../utils/autoModel")("AggregatorOrders", _AggregatorOrder);
