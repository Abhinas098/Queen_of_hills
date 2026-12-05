const mongoose = require("mongoose");

// Bar Inventory — one document per brand AND bottle size, e.g. "Royal Stag" 750 ML and 180 ML are
// two items. Kept apart from the restaurant inventory's StockItemMaster.
const barItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    category: { type: String, trim: true, default: "" }, // e.g. Whisky, Rum, Beer
    bottleSizeMl: { type: Number, required: true, min: 1 },
    // Low stock alert, in sealed bottles. 0 = no alert.
    reorderBottles: { type: Number, default: 0, min: 0 },
    // Stock held before the first receipt note. openingMl is loose liquor in opened bottles.
    openingBottles: { type: Number, default: 0, min: 0 },
    openingMl: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

barItemSchema.index({ active: 1, name: 1 });

const _BarItem = mongoose.model("BarItems", barItemSchema);
module.exports = require("../utils/autoModel")("BarItems", _BarItem);
