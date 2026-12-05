const mongoose = require("mongoose");

// Bar Inventory physical count of one item. From this moment the stock starts at the counted
// figures. `baseline` holds the running totals at that moment, so only later changes are added.
const barStockCountSchema = new mongoose.Schema(
  {
    barItem: { type: mongoose.Schema.Types.ObjectId, ref: "BarItems", required: true },
    itemName: { type: String, required: true, trim: true },
    bottleSizeMl: { type: Number, required: true, min: 1 },
    systemBottles: { type: Number, required: true }, // below zero when the item was short
    systemMl: { type: Number, required: true },
    countedBottles: { type: Number, required: true, min: 0 },
    countedMl: { type: Number, required: true, min: 0 },
    diffMl: { type: Number, required: true }, // counted minus system, in total ML
    baseline: {
      receivedBottles: { type: Number, default: 0 },
      bottlesSold: { type: Number, default: 0 },
      pegMl: { type: Number, default: 0 },
      removedBottles: { type: Number, default: 0 },
      removedMl: { type: Number, default: 0 },
    },
    note: { type: String, trim: true, default: "", maxlength: 300 },
    status: { type: String, enum: ["active", "cancelled"], default: "active" },
    createdBy: { type: String, trim: true, default: "" },
    cancelledBy: { type: String, trim: true, default: "" },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

barStockCountSchema.index({ status: 1, barItem: 1, createdAt: -1 });

const _BarStockCount = mongoose.model("BarStockCounts", barStockCountSchema);
module.exports = require("../utils/autoModel")("BarStockCounts", _BarStockCount);
