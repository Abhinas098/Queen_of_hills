const mongoose = require("mongoose");

// One visit at a table, as the customer ordering page sees it: everyone who scans the table's code
// during it shares its orders, bill and host mode. It ends when the table's orders are all finished,
// so the next guests start empty.
const qrSittingSchema = new mongoose.Schema(
  {
    table: { type: mongoose.Schema.Types.ObjectId, ref: "RestaurantTables", required: true },
    // Present only while the visit is on, so a table has at most one.
    openKey: { type: String },
    lastSeenAt: { type: Date, default: Date.now },
    // Table orders seen during this visit, however they were taken.
    orderIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Orders" }], default: [] },
    members: { type: [String], default: [] },
    // Host mode: prices are hidden from every phone that has not given the PIN.
    host: {
      type: new mongoose.Schema({ deviceKey: String, pinHash: String }, { _id: false }),
      default: undefined,
    },
    unlocked: { type: [String], default: [] },
    pinFails: { type: Number, default: 0 },
    pinLockedUntil: { type: Date, default: null },
    endedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

qrSittingSchema.index({ openKey: 1 }, { unique: true, partialFilterExpression: { openKey: { $type: "string" } } });
qrSittingSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });

const _QrSitting = mongoose.model("QrSittings", qrSittingSchema);
module.exports = require("../utils/autoModel")("QrSittings", _QrSitting);
