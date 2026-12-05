const mongoose = require("mongoose");

// Buy X Get Y on a line: the offer terms as they were, the price of a paid unit, and whether this
// line holds the free units.
const happyHourBuyGetSchema = new mongoose.Schema(
  {
    offerId: { type: String, trim: true, required: true },
    name: { type: String, trim: true, default: "" },
    buyQty: { type: Number, required: true, min: 1 },
    getQty: { type: Number, required: true, min: 1 },
    scope: { type: String, enum: ["table", "kot"], default: "table" },
    paidPrice: { type: Number, required: true, min: 0 },
    free: { type: Boolean, default: false },
    // Present only on bill-time terms, whose free units are counted without being added as free.
    auto: { type: Boolean, default: undefined },
  },
  { _id: false }
);

// Set on a line priced by a bill-time offer: what the line was before, so it can be put back.
const happyHourBillSchema = new mongoose.Schema(
  {
    basePrice: { type: Number, required: true, min: 0 },
    baseOffers: { type: [{ _id: false, offerId: String, name: String, grace: Boolean }], default: undefined },
    baseRegularPrice: { type: Number, min: 0 },
    baseBuyGet: { type: happyHourBuyGetSchema, default: undefined },
    at: { type: String, enum: ["print", "payment"], default: "print" },
    locked: { type: Boolean, default: false },
  },
  { _id: false }
);

// Which Happy Hour offer priced an order or bill line. The name is copied so that editing or
// deleting the offer later does not change an old line. Shared by Order and PosTransaction.
module.exports = new mongoose.Schema(
  {
    offerId: { type: String, trim: true, required: true },
    name: { type: String, trim: true, default: "" },
    // Present only when the offer applied because of the grace time after it ended.
    grace: { type: Boolean, default: undefined },
  },
  { _id: false }
);

module.exports.buyGetSchema = happyHourBuyGetSchema;
module.exports.billSchema = happyHourBillSchema;
