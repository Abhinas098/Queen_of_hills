const mongoose = require("mongoose");

// One Dyno APIs client install (one restaurant PC) pointing at this property. The install proves
// who it is with the secret inside its Cloud Webhook URL; only that secret's hash is stored.
// The Dyno access token is never stored here — Dyno uses it locally and never sends it to us.
const outletSchema = new mongoose.Schema(
  {
    vendor: { type: String, enum: ["swiggy", "zomato"], required: true },
    // The aggregator's restaurant ID, exactly as typed into Dyno (primary or group outlet ID).
    resId: { type: String, required: true, trim: true, maxlength: 40 },
    label: { type: String, trim: true, default: "", maxlength: 60 },
    // Set by the webhook. A poll proves Dyno reaches us for this outlet, nothing more: it does not
    // prove the Swiggy/Zomato login behind it still works.
    lastPollAt: { type: Date, default: null },
    lastOrderAt: { type: Date, default: null },
    // Order history for reconciliation: asked for when requestedAt is newer than servedAt, so each
    // request reaches Dyno once (one request makes Dyno fetch up to 40 orders).
    historyRequestedAt: { type: Date, default: null },
    historyServedAt: { type: Date, default: null },
    historyReceivedAt: { type: Date, default: null },
  },
  { _id: true }
);

const aggregatorConnectionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    secretHash: { type: String, required: true, select: false },
    secretHint: { type: String, default: "" },
    active: { type: Boolean, default: true },
    autoReady: { type: Boolean, default: true },
    defaultPrepTime: { type: Number, default: 30, min: 5, max: 120 },
    outlets: { type: [outletSchema], default: [] },
    lastSeenAt: { type: Date, default: null },
    lastError: { type: String, default: "" },
    lastErrorAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const _AggregatorConnection = mongoose.model("AggregatorConnections", aggregatorConnectionSchema);
module.exports = require("../utils/autoModel")("AggregatorConnections", _AggregatorConnection);
