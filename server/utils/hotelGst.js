// Server-side counterpart to client/src/utils/hotelGst.js's `gstRateEachSide` — same ≤₹7,500 →
// 2.5% each side (5% total) / above → 9% each side (18% total) slab, kept in sync deliberately
// (not shared across the client/server boundary, matching this codebase's existing convention of
// duplicating small rate tables per side rather than a cross-boundary shared module — see
// tallyController.js's getItemTaxConfig for the restaurant-side equivalent of this same tradeoff).
function gstRateEachSide(exclusiveNightlyRate) {
  return (Number(exclusiveNightlyRate) || 0) <= 7500 ? 2.5 : 9;
}

// Tally sync — Advance GST Adjustment (2026-08-18, Tenant.advanceGstAdjustEnabled). An advance
// payment is collected as a GST-INCLUSIVE figure; this back-calculates its taxable value + CGST/
// SGST at a known flat rate (each side, e.g. 2.5 for GST or 9 for Banquet's flat 18%).
// Formula: taxableValue = advance × 100 / (100 + ratePct); CGST = SGST = taxableValue × (ratePct/2) / 100.
function splitInclusiveAtRate(advanceAmount, pctEachSide) {
  const advance = Number(advanceAmount) || 0;
  const ratePct = (Number(pctEachSide) || 0) * 2;
  const taxableValue = +(advance * 100 / (100 + ratePct)).toFixed(2);
  const cgstAmount = +(taxableValue * pctEachSide / 100).toFixed(2);
  const sgstAmount = cgstAmount;
  return { taxableValue, cgstAmount, sgstAmount, gstRate: ratePct };
}

// Hotel — rate comes from the room's own quoted rate (GST-exclusive ratePeriods[].roomRate), NOT
// a fixed rate and NOT guessed from the advance amount itself the way client hotelGst.js's
// splitInclusiveAmount does for room-rate entry, since an advance is a smaller, unrelated figure
// that would fall in the wrong slab if judged on its own size.
function splitAdvanceByRoomRate(advanceAmount, exclusiveNightlyRate) {
  return splitInclusiveAtRate(advanceAmount, gstRateEachSide(exclusiveNightlyRate));
}

// Banquet — no room-tariff slab concept; BanquetMakeBillDialog.jsx's own bill uses one flat
// GST_RATE_PERCENT = 9 (18% total) whenever the tenant is GST-registered, so the advance uses that
// same flat rate rather than a lookup.
const BANQUET_GST_RATE_EACH_SIDE = 9;
function splitBanquetAdvance(advanceAmount) {
  return splitInclusiveAtRate(advanceAmount, BANQUET_GST_RATE_EACH_SIDE);
}

module.exports = { gstRateEachSide, splitInclusiveAtRate, splitAdvanceByRoomRate, splitBanquetAdvance };
