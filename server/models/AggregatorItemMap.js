const mongoose = require("mongoose");

// Remembers which menu item staff picked for an aggregator's item name, to pre-fill the next order.
const aggregatorItemMapSchema = new mongoose.Schema(
  {
    vendor: { type: String, enum: ["swiggy", "zomato"], required: true },
    nameKey: { type: String, required: true, trim: true, lowercase: true },
    menuItem: { type: mongoose.Schema.Types.ObjectId, ref: "MenuItems", required: true },
  },
  { timestamps: true }
);

aggregatorItemMapSchema.index({ vendor: 1, nameKey: 1 }, { unique: true });

const _AggregatorItemMap = mongoose.model("AggregatorItemMaps", aggregatorItemMapSchema);
module.exports = require("../utils/autoModel")("AggregatorItemMaps", _AggregatorItemMap);
