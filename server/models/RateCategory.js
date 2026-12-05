const mongoose = require("mongoose");

// Named customer-type pricing tiers (e.g. "Student", "Staff") a menu item can offer alongside
// its normal price — see MenuItem.rateOptions. A tenant-wide master (same shape/rationale as
// PrintStation.js) so the same category name is reused consistently across items instead of
// being re-typed per item.
const rateCategorySchema = new mongoose.Schema(
  {
    name:   { type: String, required: true, trim: true, maxlength: 80 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

rateCategorySchema.index({ active: 1, name: 1 });

const _RateCategory = mongoose.model("RateCategories", rateCategorySchema);
module.exports = require("../utils/autoModel")("RateCategories", _RateCategory);
