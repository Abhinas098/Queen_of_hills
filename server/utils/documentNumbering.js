// Shared by every document-number generator (posController.getNextBillNo, hotelBillingController
// .nextHotelBillNo + settleWalkInBill, hotelMasterController.nextBookingNo,
// banquetController.nextBanquetBillNo, utils/ticketDocuments.drawNumber) and by
// superAdminController's numbering preview/override endpoints — the ONE place that turns a
// financial-year start into the label printed on a bill, so "full" vs "short" vs "none"
// (numberingConfig.fyFormat, brain.md §28.6) can never drift out of sync between generators.
// "none" prints no financial year at all: the number is just {prefix}/{seq}, and its counter is
// the timeless base id (no year suffix), so the plain serial runs across years instead of
// restarting at 001 every April under the same-looking number.
function buildFyLabel(fyStart, fyFormat) {
  if (fyFormat === "none") return "";
  const startSuffix = String(fyStart).slice(-2);
  if (fyFormat === "short") return startSuffix;
  const endSuffix = String(fyStart + 1).slice(-2);
  return `${startSuffix}-${endSuffix}`;
}

// {prefix}/{fyLabel}/{seq}, with the fy segment dropped entirely when there is none — never a
// doubled slash. `seq` is the already-padded sequence text.
function joinDocNo(prefix, fyLabel, seq) {
  return fyLabel ? `${prefix}/${fyLabel}/${seq}` : `${prefix}/${seq}`;
}

// The BillSequence _id a generator draws from: "{base}_{fy2}" normally, the bare base for
// fyFormat "none".
function fyCounterId(base, fyStart, fyFormat) {
  return fyFormat === "none" ? base : `${base}_${String(fyStart).slice(-2)}`;
}

module.exports = { buildFyLabel, joinDocNo, fyCounterId };
