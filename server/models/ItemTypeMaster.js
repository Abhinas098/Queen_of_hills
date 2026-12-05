const mongoose = require("mongoose");

// Item Type Master (2026-09-03) — a managed list of raw-material item types/categories (e.g.
// "Meat", "Vegetable", "Spice", "Dairy"). Replaces the free-text `category` field Receipt Note
// items and Stock Item Master have used until now (same recipe as LocationMaster.js).
const itemTypeMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

itemTypeMasterSchema.index({ active: 1, name: 1 });

const _ItemTypeMaster = mongoose.model("ItemTypeMasters", itemTypeMasterSchema);
module.exports = require("../utils/autoModel")("ItemTypeMasters", _ItemTypeMaster);
