const mongoose = require("mongoose");

const hotelServiceTypeSchema = new mongoose.Schema(
  {
    name:    { type: String, required: true, trim: true, maxlength: 80 },
    // 0% added 2026-08-15, agent.md — a genuinely GST-exempt service ledger (no CGST/SGST at all,
    // not merely a hidden/zeroed tax row). See client/src/utils/hotelGst.js resolveGstRate() for
    // why every consumer of this field needed a fix alongside this: `gstRate || 18` (used
    // everywhere before this) silently coerced an explicit 0 to 18, since 0 is falsy in JS.
    gstRate: { type: Number, enum: [0, 5, 18], default: 18 },
    // SAC/HSN code (2026-07-29) — required for GST-compliant tax invoices. Mirrors MenuItem.hsn
    // (restaurant side), but mandatory here since every hotel Other Service line now prints its
    // own code instead of the room's generic accommodation SAC (996311).
    sacCode: { type: String, required: true, trim: true, maxlength: 12 },
    active:  { type: Boolean, default: true },
  },
  { timestamps: true }
);

hotelServiceTypeSchema.index({ active: 1, name: 1 });

const _HotelServiceType = mongoose.model("HotelServiceTypes", hotelServiceTypeSchema);
module.exports = require("../../utils/autoModel")("HotelServiceTypes", _HotelServiceType);
