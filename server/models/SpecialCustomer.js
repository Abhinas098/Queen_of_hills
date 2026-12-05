const mongoose = require("mongoose");

// A guest kept for birthday and anniversary offers (Tenant.birthdayOfferEnabled). Only guests added
// on the Special Customers page are here; bills never create one.
const dayMonthSchema = new mongoose.Schema(
  {
    day: { type: Number, required: true, min: 1, max: 31 },
    month: { type: Number, required: true, min: 1, max: 12 },
  },
  { _id: false }
);

// The last greeting for one occasion: the year it was sent, the last day it was tried and why it failed.
const greetingSchema = new mongoose.Schema(
  { year: { type: Number }, triedOn: { type: String }, error: { type: String } },
  { _id: false }
);

const specialCustomerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    // The last 10 digits.
    phone: { type: String, required: true, trim: true, unique: true },
    birthday: { type: dayMonthSchema, default: undefined },
    anniversary: { type: dayMonthSchema, default: undefined },
    whatsappOptIn: { type: Boolean, default: false },
    greetings: {
      type: new mongoose.Schema(
        { birthday: { type: greetingSchema, default: undefined }, anniversary: { type: greetingSchema, default: undefined } },
        { _id: false }
      ),
      default: undefined,
    },
    // This guest's own discount; absent when the common offer applies.
    offer: {
      type: new mongoose.Schema(
        { type: { type: String, enum: ["percent", "flat"], required: true }, value: { type: Number, required: true, min: 0 } },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { timestamps: true }
);

const _SpecialCustomer = mongoose.model("SpecialCustomers", specialCustomerSchema);
module.exports = require("../utils/autoModel")("SpecialCustomers", _SpecialCustomer);
