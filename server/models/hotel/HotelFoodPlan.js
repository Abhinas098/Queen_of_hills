const mongoose = require("mongoose");

const hotelFoodPlanSchema = new mongoose.Schema(
  {
    code:        { type: String, required: true, trim: true, maxlength: 20, uppercase: true },
    name:        { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    breakfast:   { type: Number, default: 0, min: 0 },
    lunch:       { type: Number, default: 0, min: 0 },
    dinner:      { type: Number, default: 0, min: 0 },
    extraCharge: { type: Number, default: 0, min: 0 },
    active:      { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelFoodPlanSchema.index({ active: 1, code: 1 });

const _HotelFoodPlan = mongoose.model("HotelFoodPlans", hotelFoodPlanSchema);
module.exports = require("../../utils/autoModel")("HotelFoodPlans", _HotelFoodPlan);
