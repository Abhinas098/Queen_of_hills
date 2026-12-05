// Whitebooks GST auto-lookup adapter (2026-09-16) — reuses the SAME Whitebooks/GSP account a
// tenant already has configured for e-invoicing (server/utils/einvoiceProviders/whitebooks.js's
// CONFIRMED GSTNDETAILS endpoint, https://apisandbox.whitebooks.in|api.whitebooks.in/einvoice/
// type/GSTNDETAILS/version/V1_03) to power "type a GSTIN, auto-fill Name/Address/State/PIN" in
// Hotel/Restaurant/Banquet dialogs. Unlike surepass.js (unverified, needs its own apiKey/apiSecret),
// this endpoint has already been confirmed against a real sandbox call and needs no separate
// credentials — gstController.js passes it the tenant's existing einvoiceConfig active-environment
// credentials instead of gstLookupConfig.apiKey/apiSecret.
const { lookupGstn } = require("../einvoiceProviders/whitebooks");

// Official CBIC GST state code list — GSTNDETAILS only returns a numeric StateCode, never a state
// name, so this maps it to the name every onAutoFill consumer (e.g. Company.jsx) expects in
// `data.state`. Matches the 01-38 range already validated client-side in client/src/utils/gstin.js.
const STATE_NAMES = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
  "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
  "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "25": "Daman and Diu", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra",
  "28": "Andhra Pradesh (Old)", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep",
  "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands",
  "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

// `credentials` here is NOT gstLookupConfig's {apiKey, apiSecret} — gstController.js builds this
// from the tenant's einvoiceConfig active environment instead (see credentialsFromEinvoiceConfig
// convention already used in hotelBillingController.js/banquetController.js/posController.js):
// { environment, clientId, clientSecret, username, password, gstin, email, ipAddress }.
async function lookup(gstin, credentials) {
  const result = await lookupGstn(gstin, credentials);
  const stateCode = String(result.stateCode || "").padStart(2, "0");
  return {
    legalName: result.legalName,
    tradeName: result.tradeName,
    address: [result.address, result.city].filter(Boolean).join(", "),
    state: STATE_NAMES[stateCode] || "",
    stateCode,
    pincode: result.pincode,
    raw: result.raw,
  };
}

module.exports = { lookup };
