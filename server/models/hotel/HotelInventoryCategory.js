const mongoose = require("mongoose");

const hotelInventoryCategorySchema = new mongoose.Schema(
  {
    code:        { type: String, trim: true, maxlength: 20, uppercase: true, default: "" },
    name:        { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    active:      { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelInventoryCategorySchema.index({ active: 1, name: 1 });

const _HotelInventoryCategory = mongoose.model("HotelInventoryCategories", hotelInventoryCategorySchema);
module.exports = require("../../utils/autoModel")("HotelInventoryCategories", _HotelInventoryCategory);
