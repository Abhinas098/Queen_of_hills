const mongoose = require("mongoose");
const autoModel = require("../utils/autoModel");

// A phone that signed in and agreed to receive push notifications (tenant-scoped, so one company's
// phones can never be reached from another company). One row per Firebase token; if another person
// signs in on the same phone the row moves to them, so a push never reaches the previous user.
const pushDeviceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    token: { type: String, required: true, trim: true },
    platform: { type: String, enum: ["android", "ios"], default: "android" },
    appVersion: { type: String, default: "" },
    // How this phone wants a new-order push to ring (the phone app's alert settings). Empty = the
    // channel the push type already uses, which is what apps before 1.0.7 register.
    alertChannel: { type: String, enum: ["", "orders_urgent", "online_orders", "orders_no_vibrate"], default: "" },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

pushDeviceSchema.index({ token: 1 }, { unique: true });
// A phone that has not opened the app for 120 days is gone: forget it (the app refreshes lastSeenAt on every start).
pushDeviceSchema.index({ lastSeenAt: 1 }, { expireAfterSeconds: 120 * 24 * 60 * 60 });

const _PushDevice = mongoose.model("PushDevices", pushDeviceSchema);
module.exports = autoModel("PushDevices", _PushDevice);
