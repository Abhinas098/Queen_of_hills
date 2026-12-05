// Whitebooks GSP adapter (2026-08-23) — GST e-invoice (IRN) generation/cancellation.
//
// CONFIRMED against a real Whitebooks sandbox call (2026-08-23, server/scripts/testEinvoiceSandbox.js):
// every response is wrapped as `{ irp, status_cd, status_desc, data }`. status_cd "1" = success,
// data contains `{ AckNo, AckDt, Irn, SignedInvoice, SignedQRCode, Status, EwbNo, EwbDt,
// EwbValidTill, Remarks }` exactly as normalized below. status_cd "0" = failure, status_desc is a
// JSON-ENCODED STRING (not a nested object) containing an array of `{ errorCode, errorMessage }` —
// see parseWhitebooksError(). Cancel IRN's success data is `{ Irn, CancelDate }`. The only piece
// still unconfirmed is the /authenticate success shape (AuthToken/TokenExpiry field names) — that
// endpoint was called successfully but its exact response body wasn't logged during the smoke
// test; normalizeAuthResponse()'s field names worked (a token came back and every subsequent
// authenticated call succeeded), so treat them as confirmed-by-behavior rather than by inspection.
//
// Docs (as of writing): https://whitebooks.docs.apiary.io — "E-Invoice API".

const SANDBOX_BASE = "https://apisandbox.whitebooks.in";
// NOT confirmed with Whitebooks — placeholder pattern only. Do NOT switch a tenant's
// einvoiceConfig.environment to "production" until this is verified with Whitebooks support.
const PRODUCTION_BASE = "https://api.whitebooks.in";

function baseUrlFor(environment) {
  return environment === "production" ? PRODUCTION_BASE : SANDBOX_BASE;
}

// In-memory auth-token cache, keyed per Whitebooks account (client_id+gstin) — not per-process
// singleton-safe across a PM2 cluster, but a lost cache just means one extra /authenticate call,
// never a correctness problem. Tokens are re-fetched automatically on expiry or a 401.
const tokenCache = new Map();
function cacheKey(credentials) {
  return `${credentials.environment}:${credentials.clientId}:${credentials.gstin}`;
}

function authHeaders(credentials, authToken) {
  const headers = {
    ip_address: credentials.ipAddress || "",
    client_id: credentials.clientId || "",
    client_secret: credentials.clientSecret || "",
    username: credentials.username || "",
    gstin: credentials.gstin || "",
  };
  if (authToken) headers["auth-token"] = authToken;
  return headers;
}

function requireCredentials(credentials) {
  const missing = ["clientId", "clientSecret", "username", "password", "gstin", "email"].filter((k) => !credentials?.[k]);
  if (missing.length) {
    throw new Error(`E-invoice is enabled but missing required credential field(s): ${missing.join(", ")}`);
  }
}

// UNVERIFIED shape — see file header. Whitebooks/NIC's documented auth response is commonly
// `{ status_cd, status_desc, data: { AuthToken, Sek, TokenExpiry } }` — TokenExpiry as a NIC-style
// "dd/MM/yyyy HH:mm:ss" string. Falls back to a conservative 6-hour assumption if no expiry is
// present at all, matching NIC's documented default token lifetime, rather than caching forever.
function normalizeAuthResponse(raw) {
  const d = raw?.data || raw || {};
  const token = d.AuthToken || d.authToken || d.token || "";
  if (!token) throw new Error("E-invoice authenticate call returned no token — check credentials/response shape");
  let expiresAt;
  if (d.TokenExpiry) {
    const parsed = Date.parse(d.TokenExpiry);
    expiresAt = Number.isNaN(parsed) ? Date.now() + 6 * 60 * 60 * 1000 : parsed;
  } else {
    expiresAt = Date.now() + 6 * 60 * 60 * 1000;
  }
  return { token, expiresAt };
}

async function authenticate(credentials) {
  requireCredentials(credentials);
  const url = `${baseUrlFor(credentials.environment)}/einvoice/authenticate?email=${encodeURIComponent(credentials.email)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { ...authHeaders(credentials), password: credentials.password },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`E-invoice authenticate failed (${res.status})${text ? `: ${text.slice(0, 300)}` : ""}`);
  }
  const json = await res.json();
  const { token, expiresAt } = normalizeAuthResponse(json);
  tokenCache.set(cacheKey(credentials), { token, expiresAt });
  return token;
}

async function getValidToken(credentials, forceRefresh = false) {
  const key = cacheKey(credentials);
  const cached = tokenCache.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }
  return authenticate(credentials);
}

// Whitebooks answers an invalid/expired auth-token with HTTP 200 and status_cd:"0" — NOT a 401 —
// so a plain HTTP-status check never catches it. Confirmed 2026-09-18: "Generate IRN rejected by
// Whitebooks: Invalid authentication token. The token is missing or has expired." kept recurring
// forever (even after re-entering credentials in the UI gate dialog) because the stale cached
// auth-token was silently reused on every retry — the real fix is here, not the credentials.
function isAuthTokenError(json) {
  if (String(json?.status_cd) !== "0") return false;
  const desc = String(json?.status_desc || "");
  return /token/i.test(desc) && /(expired|invalid|missing)/i.test(desc);
}

// Single retry-once-after-reauth wrapper — a 401 mid-flow, OR a 200 whose body says the token is
// invalid/expired (Whitebooks' actual behavior, see isAuthTokenError above), reauthenticates and
// retries exactly once, rather than looping.
async function callWithAuth(credentials, makeRequest) {
  let token = await getValidToken(credentials);
  let res = await makeRequest(token);
  if (res.status === 401) {
    token = await getValidToken(credentials, true);
    res = await makeRequest(token);
    return res;
  }
  if (res.ok) {
    let json;
    try {
      json = await res.clone().json();
    } catch {
      json = null;
    }
    if (json && isAuthTokenError(json)) {
      token = await getValidToken(credentials, true);
      res = await makeRequest(token);
    }
  }
  return res;
}

// CONFIRMED against the real sandbox (2026-08-23): Whitebooks wraps every response in
// `{ irp, status_cd, status_desc, ... }`. status_cd "1" = success, "0" = failure. On failure,
// status_desc is a JSON-encoded STRING (not a nested object) containing an array of
// `{ errorCode, errorMessage }`. Parse it and throw a readable message instead of returning an
// empty/silent result — a caller must never see status:"generated" with no IRN.
function parseWhitebooksError(raw) {
  const desc = raw?.status_desc;
  if (typeof desc !== "string") return String(desc || "Unknown error");
  try {
    const parsed = JSON.parse(desc);
    if (Array.isArray(parsed)) {
      return parsed.map((e) => `${e.errorCode ? `[${e.errorCode}] ` : ""}${e.errorMessage || JSON.stringify(e)}`).join("; ");
    }
    return parsed?.errorMessage || desc;
  } catch {
    return desc; // not JSON — a plain-text status_desc, use as-is
  }
}

function normalizeGenerateResponse(raw) {
  if (String(raw?.status_cd) !== "1") {
    throw new Error(`Generate IRN rejected by Whitebooks: ${parseWhitebooksError(raw)}`);
  }
  const d = raw?.data || {};
  return {
    irn: d.Irn || d.irn || "",
    ackNo: String(d.AckNo || d.ackNo || ""),
    ackDate: d.AckDt || d.ackDate || "",
    signedInvoice: d.SignedInvoice || d.signedInvoice || "",
    signedQrCode: d.SignedQRCode || d.signedQrCode || "",
    raw: d,
  };
}

async function generateIRN(payload, credentials) {
  requireCredentials(credentials);
  const url = `${baseUrlFor(credentials.environment)}/einvoice/type/GENERATE/version/V1_03?email=${encodeURIComponent(credentials.email)}`;
  const res = await callWithAuth(credentials, (token) =>
    fetch(url, {
      method: "POST",
      headers: { ...authHeaders(credentials, token), "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Generate IRN failed (${res.status})${text ? `: ${text.slice(0, 500)}` : ""}`);
  }
  const json = await res.json();
  return normalizeGenerateResponse(json);
}

async function cancelIRN(irn, reasonCode, remarks, credentials) {
  requireCredentials(credentials);
  const url = `${baseUrlFor(credentials.environment)}/einvoice/type/CANCEL/version/V1_03?email=${encodeURIComponent(credentials.email)}`;
  const body = { Irn: irn, CnlRsn: String(reasonCode || "1"), CnlRem: String(remarks || "").slice(0, 100) };
  const res = await callWithAuth(credentials, (token) =>
    fetch(url, {
      method: "POST",
      headers: { ...authHeaders(credentials, token), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Cancel IRN failed (${res.status})${text ? `: ${text.slice(0, 500)}` : ""}`);
  }
  const json = await res.json();
  const d = json?.data || json || {};
  return { irn, cancelDate: d.CancelDate || d.cancelDate || "", raw: d };
}

// GSTN Details lookup (2026-08-23) — the SAME Whitebooks account already configured for e-invoice
// generation also exposes a "look up any GSTIN" endpoint. Used by posController.generateEinvoice
// to fill in the buyer's real registered address/locality (there is no dedicated "buyer city"
// field anywhere in this app otherwise — see restaurantBillItems.js/guessCity()'s comment).
//
// CONFIRMED against the real sandbox (2026-08-23): success is `{ status_cd:"1", data: { Gstin,
// TradeName, LegalName, AddrBno, AddrBnm, AddrFlno, AddrSt, AddrLoc, StateCode, AddrPncd, TxpType,
// Status, BlkStatus, DtReg, DtDReg } }` — flat PascalCase, NOT the nested lowercase shape a first
// guess assumed. `AddrLoc` ("CHANNAPATNA" in the confirming test call) is exactly the locality/
// city value this app has never had a dedicated field for. LegalName/TradeName can carry
// significant trailing whitespace padding — always trim.
function normalizeGstnDetails(raw) {
  if (String(raw?.status_cd) !== "1") {
    throw new Error(`GSTN lookup rejected by Whitebooks: ${parseWhitebooksError(raw)}`);
  }
  const d = raw?.data || {};
  return {
    legalName: String(d.LegalName || "").trim(),
    tradeName: String(d.TradeName || "").trim(),
    city: String(d.AddrLoc || "").trim(),
    address: [d.AddrBno, d.AddrBnm, d.AddrFlno, d.AddrSt].map((s) => String(s || "").trim()).filter(Boolean).join(", "),
    pincode: String(d.AddrPncd || ""),
    stateCode: String(d.StateCode || "").padStart(2, "0"),
    raw: d,
  };
}

async function lookupGstn(gstin, credentials) {
  requireCredentials(credentials);
  const url = `${baseUrlFor(credentials.environment)}/einvoice/type/GSTNDETAILS/version/V1_03?param1=${encodeURIComponent(gstin)}&email=${encodeURIComponent(credentials.email)}`;
  const res = await callWithAuth(credentials, (token) =>
    fetch(url, { method: "GET", headers: authHeaders(credentials, token) })
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GSTN lookup failed (${res.status})${text ? `: ${text.slice(0, 500)}` : ""}`);
  }
  const json = await res.json();
  return normalizeGstnDetails(json);
}

// Reconciliation/debug only — not called from the main generate/cancel flow.
async function getEinvoiceByIrn(irn, credentials) {
  requireCredentials(credentials);
  const url = `${baseUrlFor(credentials.environment)}/einvoice/type/GETIRN/version/V1_03?param1=${encodeURIComponent(irn)}&email=${encodeURIComponent(credentials.email)}`;
  const res = await callWithAuth(credentials, (token) =>
    fetch(url, { method: "GET", headers: authHeaders(credentials, token) })
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Get e-invoice details failed (${res.status})${text ? `: ${text.slice(0, 500)}` : ""}`);
  }
  return res.json();
}

module.exports = { authenticate, generateIRN, cancelIRN, getEinvoiceByIrn, lookupGstn };
