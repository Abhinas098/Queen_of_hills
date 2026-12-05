// Changing the discount of a saved restaurant bill (Billing Register "Edit"). Pure.
//
// PosTransaction.subtotal is the amount AFTER discount (posController.checkoutOrder), so the amount
// before discount is subtotal + discountAmount. Tax is charged on the new subtotal.

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

// Why this bill's discount cannot be changed, or "" when it can. In each case the old total has
// already been used somewhere else, and changing it here would leave that record wrong.
function discountLockReason(tx) {
  if (tx.isProvisional || tx.provisionalSplit) {
    return "This bill is not paid yet. Change the discount on the payment screen.";
  }
  if (tx.postToRoom && tx.settledViaHotel) {
    return "This bill has already been collected through the hotel, so its discount cannot be changed.";
  }
  if ((tx.splitPayments || []).some((leg) => leg.method === "room")) {
    return "Part of this bill is posted to a room, so its discount cannot be changed.";
  }
  if (tx.paymentMethod === "onaccount") {
    return "This bill was paid from an On Account balance, so its discount cannot be changed.";
  }
  if (tx.partialReceipts?.length) {
    return "Part payments have been received for this bill, so its discount cannot be changed.";
  }
  return "";
}

const grossOf = (tx) => round2((Number(tx.subtotal) || 0) + (Number(tx.discountAmount) || 0));

// The money fields for the new discount. taxAmount is the tax on the new subtotal. The service
// charge is a saved amount and stays. As at checkout, a whole bill posted to a room is not rounded.
function discountedTotals(tx, { discountAmount, taxAmount, paymentMethod }) {
  const subtotal = round2(grossOf(tx) - discountAmount);
  const raw = Math.max(0, round2(subtotal + taxAmount + (Number(tx.serviceCharge) || 0)));
  const totalPaid = paymentMethod === "room" ? raw : Math.round(raw);
  return {
    subtotal,
    discountAmount: round2(discountAmount),
    taxAmount: round2(taxAmount),
    totalPaid,
    roundOff: round2(totalPaid - raw),
    // The amount a room still has to collect follows the bill.
    ...(tx.postToRoom && Number(tx.roomPostAmount) > 0 && { roomPostAmount: totalPaid }),
  };
}

module.exports = { discountLockReason, discountedTotals, grossOf, round2 };
