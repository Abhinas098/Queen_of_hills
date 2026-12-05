// Shared by every document-number generator (posController.getNextBillNo,
// hotelBillingController.nextHotelBillNo + settleWalkInBill, hotelMasterController.nextBookingNo)
// and superAdminController's numbering preview/override endpoints — the ONE place that turns a
// financial-year start into the label printed on a bill, so "full" vs "short" (Tenant.
// numberingConfig.fyFormat, brain.md §28.6) can never drift out of sync between generators.
function buildFyLabel(fyStart, fyFormat) {
  const startSuffix = String(fyStart).slice(-2);
  if (fyFormat === "short") return startSuffix;
  const endSuffix = String(fyStart + 1).slice(-2);
  return `${startSuffix}-${endSuffix}`;
}

module.exports = { buildFyLabel };
