const mongoose = require("mongoose");

const hotelBedTypeSchema = new mongoose.Schema(
  {
    name:        { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    active:      { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelBedTypeSchema.index({ active: 1, name: 1 });

const _HotelBedType = mongoose.model("HotelBedTypes", hotelBedTypeSchema);
module.exports = require("../../utils/autoModel")("HotelBedTypes", _HotelBedType);
