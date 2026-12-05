// "Card/UPI Details Mandatory" (Tenant.cardUpiDetailsMandatory) applies to each leg of a split
// payment too. Returns the error message, or '' when nothing is missing.
function splitLegDetailsError(tenant, legs) {
  if (!tenant?.cardUpiDetailsMandatory || !Array.isArray(legs)) return "";
  for (const leg of legs) {
    if (!(Number(leg?.amount) > 0)) continue;
    const method = String(leg.method || "").toLowerCase();
    if (method === "card" && !String(leg.cardNo || "").trim()) return "Card No. is required for the card part of the split payment";
    if (method === "upi" && !String(leg.upiTransactionId || "").trim()) return "Transaction ID is required for the UPI part of the split payment";
  }
  return "";
}

module.exports = { splitLegDetailsError };
