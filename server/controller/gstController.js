const catchAsync = require("../middlewares/catchAyncError");
const ErrorHandler = require("../middlewares/errorHandler");
const GstLookupCache = require("../models/GstLookupCache");
const { lookupGstin } = require("../utils/gstProviders");

// Same checksum rules as client/src/utils/gstin.js — duplicated here (not required-in, since
// this is a different runtime/module system) so a malformed GSTIN never reaches the paid
// provider call at all. Kept minimal: format + length only, not the full checksum re-derivation,
// since the client already did that; this is a defense-in-depth backstop, not the primary check.
const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// UIN (embassies/UN bodies, not PAN-based) — mirrors client/src/utils/gstin.js's UIN_REGEX so the
// server doesn't reject what the client already accepted.
const UIN_SHAPE = /^[0-9]{2}[A-Z0-9]{13}$/;

// Lookups older than this are refetched — see GstLookupCache.js's own comment.
const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// GET /api/v1/gst/lookup/:gstin
// Auto-fill for "type a GSTIN, get back Name/Address/State/State Code/PIN" across Hotel/
// Restaurant/Banquet (2026-07-30). Per-tenant credentials (req.tenant.gstLookupConfig) — a tenant
// with the feature off, or no provider configured, gets a clean 404-shaped "not available" response
// rather than an error, so the client can silently fall back to manual entry.
exports.lookupGstin = catchAsync(async (req, res, next) => {
  const gstin = String(req.params.gstin || "").trim().toUpperCase();
  if (!GSTIN_SHAPE.test(gstin) && !UIN_SHAPE.test(gstin)) {
    throw new ErrorHandler("Invalid GSTIN format", 400);
  }

  const cfg = req.tenant?.gstLookupConfig;
  if (!cfg?.enabled || cfg.provider === "none") {
    return res.status(200).json({ success: true, available: false, found: false });
  }

  const cached = await GstLookupCache.findOne({ gstin });
  if (cached && Date.now() - new Date(cached.fetchedAt).getTime() < CACHE_MAX_AGE_MS) {
    return res.status(200).json({
      success: true, available: true, found: true, source: "cache",
      data: {
        legalName: cached.legalName, tradeName: cached.tradeName, address: cached.address,
        state: cached.state, stateCode: cached.stateCode, pincode: cached.pincode,
      },
    });
  }

  // "whitebooks" reuses the tenant's own e-invoice Whitebooks account (its GSTNDETAILS endpoint is
  // already CONFIRMED working — see einvoiceProviders/whitebooks.js) instead of gstLookupConfig's
  // apiKey/apiSecret, which that provider doesn't use at all. Same credentialsFromEinvoiceConfig
  // shape as hotelBillingController.js/banquetController.js/posController.js.
  let credentials = { apiKey: cfg.apiKey, apiSecret: cfg.apiSecret };
  if (cfg.provider === "whitebooks") {
    const einvCfg = req.tenant?.einvoiceConfig;
    if (!einvCfg?.enabled || einvCfg.provider === "none") {
      return res.status(200).json({
        success: true, available: true, found: false,
        error: "GST auto-lookup is set to Whitebooks but E-Invoice is not configured/enabled for this company",
      });
    }
    const active = einvCfg[einvCfg.environment] || {};
    credentials = {
      environment: einvCfg.environment, clientId: active.clientId, clientSecret: active.clientSecret,
      username: active.username, password: active.password, gstin: active.gstin, email: active.email,
      ipAddress: req.ip || req.connection?.remoteAddress || active.ipAddress || "",
    };
  }

  let result;
  try {
    result = await lookupGstin(cfg.provider, gstin, credentials);
  } catch (err) {
    // Provider down/rejected/misconfigured — never a hard failure for the caller. Staff can
    // still type everything in by hand; this just means auto-fill isn't available right now.
    return res.status(200).json({ success: true, available: true, found: false, error: err.message });
  }

  await GstLookupCache.findOneAndUpdate(
    { gstin },
    {
      gstin,
      legalName: result.legalName, tradeName: result.tradeName, address: result.address,
      state: result.state, stateCode: result.stateCode, pincode: result.pincode,
      rawResponse: result.raw, fetchedAt: new Date(),
    },
    { upsert: true }
  );

  res.status(200).json({
    success: true, available: true, found: true, source: "live",
    data: {
      legalName: result.legalName, tradeName: result.tradeName, address: result.address,
      state: result.state, stateCode: result.stateCode, pincode: result.pincode,
    },
  });
});
