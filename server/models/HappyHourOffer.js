const mongoose = require("mongoose");

// Happy Hour offer (2026-11-25) — a time-window offer defined by a tenant that has the Super Admin
// switch Tenant.happyHourEnabled on. Nothing applies it to orders or bills yet.
// Dates are "YYYY-MM-DD" and times "HH:mm", both meant as IST wall-clock values.
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const happyHourItemSchema = new mongoose.Schema(
  {
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", required: true },
    // Used by "special-price", and by "percent" and "buy-get" entries with sizeOnly. rateLabel is the rate
    // option's name as order lines carry it ("30 ML"); absent = the item at its normal price.
    rateLabel: { type: String, trim: true },
    // For "percent" and "buy-get": the entry covers just the size named by rateLabel. Absent = every size.
    sizeOnly: { type: Boolean },
    // Only for "special-price".
    specialPrice: { type: Number, min: 0 },
  },
  { _id: false }
);

const happyHourSlotSchema = new mongoose.Schema(
  {
    startTime: { type: String, required: true, match: TIME_PATTERN },
    endTime: { type: String, required: true, match: TIME_PATTERN },
  },
  { _id: false }
);

// One offer type of an offer, with its own settings and items.
const happyHourRuleSchema = new mongoose.Schema(
  {
    offerType: { type: String, enum: ["percent", "special-price", "buy-get"], required: true },
    percent: { type: Number, min: 0, max: 100 },
    // "buy-get": the free units are the same item as the bought ones
    buyQty: { type: Number, min: 1 },
    getQty: { type: Number, min: 1 },
    // Only for "buy-get": count all KOT rounds of a table together, or each round alone.
    buyGetScope: { type: String, enum: ["table", "kot"] },
    // MenuItem.category slugs, and/or individually picked items
    categories: { type: [{ type: String, trim: true, lowercase: true }], default: [] },
    items: { type: [happyHourItemSchema], default: [] },
  },
  { _id: false }
);

const happyHourOfferSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    active: { type: Boolean, default: true },

    startDate: { type: String, required: true, match: DATE_PATTERN },
    endDate: { type: String, required: true, match: DATE_PATTERN },
    // 0 = Sunday ... 6 = Saturday
    days: {
      type: [{ type: Number, min: 0, max: 6 }],
      validate: { validator: (v) => v.length > 0, message: "Select at least one day" },
    },
    // One or more daily time slots; read them through utils/happyHourSlots.js.
    timeSlots: { type: [happyHourSlotSchema], default: [] },
    // Only on offers saved before multiple slots; moved into timeSlots on their next save.
    startTime: { type: String, match: TIME_PATTERN },
    endTime: { type: String, match: TIME_PATTERN },

    // Which moment decides whether the offer applies:
    //   kot        — the item is added to a KOT inside the window (both switches off)
    //   open-table — the table's order started before the window ended; later items also get it
    //   bill-time  — the bill is made inside the window
    timingMode: { type: String, enum: ["kot", "open-table", "bill-time"], default: "kot" },

    // Only for timingMode "bill-time": which moment is "the bill".
    billTimeAt: { type: String, enum: ["print", "payment"] },
    // Only for offerType "buy-get": count all KOT rounds of a table together, or each round alone.
    buyGetScope: { type: String, enum: ["table", "kot"] },

    // Order type keys ("dine-in", "take-away", a Channel Master key, ...)
    channels: { type: [{ type: String, trim: true }], default: [] },

    // The offer types running together; read them through utils/happyHourRules.js. An offer with
    // none is never applied.
    rules: { type: [happyHourRuleSchema], default: [] },

    // The fields below hold the single type of offers saved before "rules"; they move into rules on
    // the next save.
    categories: { type: [{ type: String, trim: true, lowercase: true }], default: [] },
    items: { type: [happyHourItemSchema], default: [] },

    // "" = not chosen yet; such an offer must never be applied.
    offerType: { type: String, enum: ["", "percent", "special-price", "buy-get"], default: "" },
    percent: { type: Number, min: 0, max: 100 },
    // "buy-get": the free units are the same item as the bought ones
    buyQty: { type: Number, min: 1 },
    getQty: { type: Number, min: 1 },
  },
  { timestamps: true }
);

happyHourOfferSchema.index({ active: 1, startDate: 1, endDate: 1 });

const _HappyHourOffer = mongoose.model("HappyHourOffers", happyHourOfferSchema);
module.exports = require("../utils/autoModel")("HappyHourOffers", _HappyHourOffer);
