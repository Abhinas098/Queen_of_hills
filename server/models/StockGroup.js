const mongoose = require("mongoose");

// One GST/VAT rate effective from a given date — a Stock Group can carry several of these over
// time (e.g. 5% from 2026-01-01, then 12% from 2026-11-10), so a bill always taxes at whichever
// rate was in force on ITS OWN businessDate, never retroactively changing an old bill when the
// rate is revised going forward.
const stockGroupRateSchema = new mongoose.Schema(
  {
    rate:          { type: Number, required: true, min: 0, max: 100 }, // whole-bill %, e.g. 5, 12, 18
    effectiveFrom: { type: Date, required: true },
    // Who added THIS rate entry (2026-11-07) — distinct from the group's own updatedBy, which only
    // ever holds whoever last touched the group (name/HSN edit or rate change alike), so it can't
    // say who set an OLDER rate once a newer one has been added since.
    changedBy:     { type: mongoose.Schema.Types.ObjectId, ref: "Users", default: null },
  },
  { _id: false }
);

const stockGroupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    hsn:  { type: String, trim: true, default: "" },
    // GST = CGST+SGST split 50/50 (restaurant food); VAT = single-rate, no split (bar/liquor) —
    // same two tax shapes already used throughout restaurantBillItems.js/getItemTaxConfig.
    taxType: { type: String, enum: ["GST", "VAT"], default: "GST" },
    rateHistory: { type: [stockGroupRateSchema], default: [] },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Users" },
  },
  { timestamps: true }
);

stockGroupSchema.index({ active: 1, name: 1 });

// Resolve the rate in force as of a given date (defaults to now) — the latest entry whose
// effectiveFrom is on or before asOfDate. Returns null if the group has no rate on/before that
// date (e.g. a brand-new group's first rate is dated in the future).
stockGroupSchema.methods.rateAsOf = function rateAsOf(asOfDate) {
  const asOf = asOfDate ? new Date(asOfDate) : new Date();
  const applicable = (this.rateHistory || [])
    .filter((r) => new Date(r.effectiveFrom).getTime() <= asOf.getTime())
    .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))[0];
  return applicable ? Number(applicable.rate) : null;
};

const _StockGroup = mongoose.model("StockGroups", stockGroupSchema);
module.exports = require("../utils/autoModel")("StockGroups", _StockGroup);
