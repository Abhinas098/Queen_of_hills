// Indian digit grouping for printed bills/receipts (Hotel/Restaurant/Banquet) — e.g. 10000000
// becomes "1,00,00,000" instead of the ungrouped/thousands-only output plain .toFixed(2) or a
// non-'en-IN' locale produces. Whole rupees only (no paise) per project convention for these
// printed documents — see project brain/brain.md for the call sites this is used from.
export function formatINR(amount) {
  return `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;
}

// Same grouping without the ₹ prefix — for table cells where the currency symbol is already
// shown in a column header, or the amount sits next to a literal +/− sign in the template.
export function formatINRPlain(amount) {
  return Math.round(Number(amount) || 0).toLocaleString('en-IN');
}

// CGST/SGST (and other GST-rate-derived figures) must NOT go through the whole-rupee rounding
// above — a 2.5%/9% split on an odd subtotal routinely lands on a half-rupee (e.g. ₹12.50), and
// rounding that to ₹13 prints a tax amount that doesn't match what was actually computed/charged
// (2026-07-31 fix; the exact rupee amount is what the customer is legally being taxed, not a
// rounded approximation of it — only the final settled Grand Total is allowed to round, via the
// existing separate "Round Off" line every one of these bills already has for exactly this
// reason). Always shows 2 decimal places, matching the `fmt`/`Intl.NumberFormat` helper already
// used by HotelGuestAccountDialog.jsx/HotelSplitDialog.jsx/HotelMergeBillDialog.jsx/
// BanquetMakeBillDialog.jsx for the same figures — this just gives the print-HTML generators that
// import from this shared file (HotelWalkInServicesDialog.jsx, HotelBilling.jsx,
// HotelBillingDialog.jsx) access to the same precision without duplicating the formatter.
export function formatINRDecimal(amount) {
  return `₹${(Number(amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Same 2-decimal precision as formatINRDecimal, without the ₹ prefix — for callers that already
// prefix a literal "Rs." (ASCII, thermal-safe) themselves or place the amount next to a literal
// +/− sign (the Round Off line).
export function formatINRPlainDecimal(amount) {
  return (Number(amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
