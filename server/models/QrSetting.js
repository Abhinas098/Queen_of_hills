const mongoose = require("mongoose");

// One document per restaurant: how the customer ordering page behaves.
const qrSettingSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "qr" },
    acceptingOrders: { type: Boolean, default: true },
    // Off: staff accept each order before it reaches the table and the kitchen.
    autoAccept: { type: Boolean, default: false },
    requireName: { type: Boolean, default: false },
    // Offers UPI payment from the phone. Needs the restaurant's UPI ID; staff confirm the money.
    upiEnabled: { type: Boolean, default: false },
    welcomeMessage: { type: String, trim: true, default: "", maxlength: 200 },
    hiddenCategories: { type: [String], default: [] },
    showLiquor: { type: Boolean, default: false },
    // Offers spice level, ice and the like on dishes that have no choices of their own.
    standardModifiers: { type: Boolean, default: true },
    // Address customers' phones open, e.g. https://example.com. Blank = the address staff use.
    publicBaseUrl: { type: String, trim: true, default: "", maxlength: 200 },
  },
  { timestamps: true }
);

const _QrSetting = mongoose.model("QrSettings", qrSettingSchema);
module.exports = require("../utils/autoModel")("QrSettings", _QrSetting);
