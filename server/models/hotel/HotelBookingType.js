const mongoose = require("mongoose");

const hotelBookingTypeSchema = new mongoose.Schema(
  {
    code:                      { type: String, trim: true, maxlength: 20, uppercase: true, default: "" },
    name:                      { type: String, required: true, trim: true, maxlength: 80 },
    description:               { type: String, trim: true, maxlength: 200, default: "" },
    defaultBillingInstruction: { type: mongoose.Schema.Types.ObjectId, ref: "HotelBillingInstructions", default: null },
    active:                    { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelBookingTypeSchema.index({ active: 1, name: 1 });

const _HotelBookingType = mongoose.model("HotelBookingTypes", hotelBookingTypeSchema);
module.exports = require("../../utils/autoModel")("HotelBookingTypes", _HotelBookingType);
