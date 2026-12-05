const mongoose = require("mongoose");
const { BAR_ENTRY_TYPES: ENTRY_TYPES } = require("../utils/barStock");

// Bar Inventory stock that left without a sale, entered by hand. A wrong entry is cancelled.

const barStockEntrySchema = new mongoose.Schema(
  {
    barItem: { type: mongoose.Schema.Types.ObjectId, ref: "BarItems", required: true },
    itemName: { type: String, required: true, trim: true },
    bottleSizeMl: { type: Number, required: true, min: 1 },
    type: { type: String, enum: ENTRY_TYPES, required: true }, // "return" = back to the supplier
    bottles: { type: Number, default: 0, min: 0 }, // sealed bottles
    ml: { type: Number, default: 0, min: 0 }, // loose liquor
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    date: { type: Date, required: true },
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    createdBy: { type: String, trim: true, default: "" },
    cancelledBy: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

barStockEntrySchema.index({ status: 1, date: -1 });

const _BarStockEntry = mongoose.model("BarStockEntries", barStockEntrySchema);
module.exports = require("../utils/autoModel")("BarStockEntries", _BarStockEntry);
