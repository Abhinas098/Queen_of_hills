const mongoose = require("mongoose");

const hotelFloorSchema = new mongoose.Schema(
  {
    floorNo:     { type: Number, required: true },
    floorName:   { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    active:      { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelFloorSchema.index({ active: 1, floorNo: 1 });

const _HotelFloor = mongoose.model("HotelFloors", hotelFloorSchema);
module.exports = require("../../utils/autoModel")("HotelFloors", _HotelFloor);
