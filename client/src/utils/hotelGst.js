// Hotel accommodation GST-slab logic (2026-07-16) — centralizes what used to be a byte-identical
// copy of `gstRateEachSide` duplicated in HotelBillingDialog.jsx, HotelSplitDialog.jsx,
// HotelMergeBillDialog.jsx, HotelGuestAccountDialog.jsx, and BookingRegisterReport.jsx.
// Centralized now because GST-inclusive rate entry (see RatePeriodBlock in
// HotelRoomBookingDialog.jsx / HotelEditBookingDialog.jsx) needs the exact same slab logic to
// convert an inclusive amount back to its exclusive base — duplicating a 6th copy would only
// make the eventual real fix (this file) harder.

// Returns the ONE-SIDE (CGST or SGST) percentage for a given GST-EXCLUSIVE per-night rate.
// ≤ ₹7,500 → 2.5% each side (5% total); above → 9% each side (18% total).
export function gstRateEachSide(exclusiveNightlyRate) {
  return (Number(exclusiveNightlyRate) || 0) <= 7500 ? 2.5 : 9;
}

// Splits a GST-INCLUSIVE amount into its exclusive base + which slab it falls into. Every stored
// rate in this codebase (HotelBooking.ratePeriods[].roomRate/planCharge) is always the exclusive
// base — inclusive is only ever an ENTRY convenience, never persisted as the source of truth — so
// this is the one place that conversion happens.
//
// Only two candidate slabs exist, so no iteration is needed: try the lower slab first: if the
// resulting exclusive amount itself falls at/under ₹7,500, that's correct and done. Otherwise
// retry with the higher slab. The RESULT (exclusive amount) is what's checked against ₹7,500, not
// the input, because that's what this codebase's slab logic has always been defined against
// (gstRateEachSide takes an exclusive rate) — an inclusive amount just above ₹7,500 can still
// resolve to an exclusive base at or under the threshold.
export function splitInclusiveAmount(inclusiveAmount) {
  const amt = Number(inclusiveAmount) || 0;
  const lowExclusive = Math.round((amt / 1.05) * 100) / 100;
  if (lowExclusive <= 7500) return { exclusiveAmount: lowExclusive, gstEachSidePct: 2.5 };
  const highExclusive = Math.round((amt / 1.18) * 100) / 100;
  return { exclusiveAmount: highExclusive, gstEachSidePct: 9 };
}

// Inverse of the above — for showing "≈ ₹X incl. GST" next to an exclusive-mode rate input, so
// staff can see the all-in figure without switching modes.
export function inclusiveOf(exclusiveAmount) {
  const amt = Number(exclusiveAmount) || 0;
  const pctEachSide = gstRateEachSide(amt);
  return Math.round(amt * (1 + (pctEachSide * 2) / 100) * 100) / 100;
}

// Resolves a service/item's own GST rate (Service Type master: 0%/5%/18%, agent.md 2026-08-15
// "0% GST ledger" feature), defaulting to 18 only when truly unset (undefined/null/NaN) — never
// when explicitly 0. Every call site across the hotel billing dialogs used to read
// `service.gstRate || 18` directly — a real bug: 0 is falsy in JS, so `0 || 18` silently became 18
// the instant a genuinely tax-exempt (0%) service existed, meaning it would have been billed at
// 18% instead of 0%. Use this wherever an ALREADY-SET gstRate is being read for bucketing/
// calculation/display. A brand-new, not-yet-picked row's *initial* default (a literal `gstRate: 18`
// in a freshly constructed row object, before any Service Type has been chosen) is a different,
// legitimate use and doesn't need this helper.
export function resolveGstRate(rate) {
  const r = Number(rate);
  return Number.isFinite(r) ? r : 18;
}
