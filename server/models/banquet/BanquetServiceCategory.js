const mongoose = require("mongoose");

const banquetServiceCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    items: { type: [String], default: [] },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

const _BanquetServiceCategory = mongoose.model("BanquetServiceCategories", banquetServiceCategorySchema);
module.exports = require("../../utils/autoModel")("BanquetServiceCategories", _BanquetServiceCategory);
