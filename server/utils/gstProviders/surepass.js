// Surepass GST verification adapter (2026-07-30).
//
// IMPORTANT — VERIFY BEFORE FIRST LIVE USE: this was written from Surepass's publicly documented
// GST verification API shape at the time this was built, WITHOUT a live account to test against
// (none was available in this session). The endpoint path, auth header, and response field names
// below are my best understanding, not a tested integration. Once the tenant has a real Surepass
// account, run one real lookup and diff the actual response against `normalize()` below — adjust
// the field paths there if Surepass's real response shape differs. Everything ELSE in this GST
// lookup feature (caching, rate limiting, per-tenant credentials, client auto-fill) does not
// depend on these exact field names being right on the first try.
//
// Docs (as of writing): https://surepass.io — "GST Verification" API, corporate KYC category.

const ENDPOINT = "https://kyc-api.surepass.io/api/v1/corporate/gstin";

// Normalizes Surepass's response into the one shape every caller in this app expects, regardless
// of provider — see server/utils/gstProviders/index.js. Any future second provider just needs its
// own normalize() returning this same shape.
function normalize(raw, queriedGstin) {
  const d = raw?.data || raw || {};
  const addr = d.principal_place_of_business_address || d.permanent_address || d.address || {};
  const pincode = String(addr.pincode || addr.pin_code || d.pincode || "").trim();
  return {
    legalName: String(d.legal_name || d.business_name || "").trim(),
    tradeName: String(d.trade_name || "").trim(),
    address: String(
      addr.building_name
        ? [addr.building_name, addr.street, addr.location, addr.city_district, addr.state].filter(Boolean).join(", ")
        : (addr.full_address || d.address_full || "")
    ).trim(),
    state: String(addr.state || d.state_jurisdiction || "").trim(),
    // Same 2-digit code already validated client-side in client/src/utils/gstin.js — GSTIN's own
    // first 2 characters ARE the state code, derived from the GSTIN we queried with rather than
    // trusting a possibly-differently-named/missing field in the provider's own response.
    stateCode: queriedGstin.slice(0, 2),
    pincode,
    raw: d,
  };
}

// `credentials` = the tenant's own gstLookupConfig ({ apiKey, apiSecret }) — Surepass's public API
// only documents a single Bearer token (apiKey); apiSecret is accepted or ignored for future
// providers that need a client_id/client_secret pair instead of a single token.
async function lookup(gstin, credentials) {
  if (!credentials?.apiKey) {
    throw new Error("GST lookup is enabled for this tenant but no API key is configured");
  }

  const res = await fetch(`${ENDPOINT}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.apiKey}`,
    },
    body: JSON.stringify({ id_number: gstin }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GST provider returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }

  const json = await res.json();
  return normalize(json, gstin);
}

module.exports = { lookup };
