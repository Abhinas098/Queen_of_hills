const mongoose = require("mongoose");

// Caches GST provider lookups per-tenant (2026-07-30) — a company's GSTIN doesn't change, so once
// we've fetched it once for a tenant we never pay the provider for that same GSTIN again. Lives in
// the tenant's own DB (autoModel, same as every other per-tenant model) since credentials/usage are
// per-tenant, not shared platform-wide.
const gstLookupCacheSchema = new mongoose.Schema(
  {
    gstin:      { type: String, required: true, trim: true, uppercase: true, unique: true },
    legalName:  { type: String, trim: true, default: "" },
    tradeName:  { type: String, trim: true, default: "" },
    address:    { type: String, trim: true, default: "" },
    state:      { type: String, trim: true, default: "" },
    stateCode:  { type: String, trim: true, default: "" },
    pincode:    { type: String, trim: true, default: "" },
    // Raw provider response kept for troubleshooting a bad/incomplete parse — never sent to the
    // client (server/controller only), just read directly from Mongo if a lookup looks wrong.
    rawResponse: { type: mongoose.Schema.Types.Mixed, default: null },
    fetchedAt:  { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Lookups older than this are refetched instead of served from cache — a company's registered
// address/legal name can change (rare, but does happen), so the cache isn't kept forever.
gstLookupCacheSchema.index({ fetchedAt: 1 });

const _GstLookupCache = mongoose.model("GstLookupCaches", gstLookupCacheSchema);
module.exports = require("../utils/autoModel")("GstLookupCaches", _GstLookupCache);
