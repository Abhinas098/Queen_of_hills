const mongoose = require("mongoose");

// Sale Type Master (2026-11-23) — a flat, tenant-managed list of sale types (e.g. "Birthday Sale",
// "Event Sale", "Corporate Sale"), independent of Channel Master. Unlike Channel Master's per-channel
// nested Types list, these are NOT tied to any one channel — the same Sale Type list is offered on
// every channel's order screen (Dine In, Bar, or any custom channel), so adding a sale type never
// requires creating or editing a channel. Same simple {name, active} recipe as UnitMaster.js.
const saleTypeMasterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

saleTypeMasterSchema.index({ active: 1, name: 1 });

const _SaleTypeMaster = mongoose.model("SaleTypeMasters", saleTypeMasterSchema);
module.exports = require("../utils/autoModel")("SaleTypeMasters", _SaleTypeMaster);
