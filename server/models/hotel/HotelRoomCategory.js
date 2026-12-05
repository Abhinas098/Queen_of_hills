const mongoose = require("mongoose");

const hotelRoomCategorySchema = new mongoose.Schema(
  {
    name:         { type: String, required: true, trim: true, maxlength: 80 },
    description:  { type: String, trim: true, maxlength: 200, default: "" },
    baseRate:     { type: Number, default: 0, min: 0 },
    maxOccupancy: { type: Number, default: 2, min: 1 },
    active:       { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelRoomCategorySchema.index({ active: 1, name: 1 });

const _HotelRoomCategory = mongoose.model("HotelRoomCategories", hotelRoomCategorySchema);
module.exports = require("../../utils/autoModel")("HotelRoomCategories", _HotelRoomCategory);
