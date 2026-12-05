const mongoose = require("mongoose");

// Unit Master (2026-09-03) — a managed list of quantity units (e.g. "KG", "GM", "L", "ML", "PCS").
// Replaces the hardcoded UNITS array duplicated across Receipt Note / Stock Item Master / the
// Restaurant Inventory ledger dialogs' unit dropdowns (same recipe as LocationMaster.js).
const unitMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    active: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

unitMasterSchema.index({ active: 1, name: 1 });

const _UnitMaster = mongoose.model("UnitMasters", unitMasterSchema);
module.exports = require("../utils/autoModel")("UnitMasters", _UnitMaster);
