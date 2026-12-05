// E-invoice credential re-entry gate — client-side cache (2026-09-07, user request).
//
// Generate E-Invoice files a REAL government IRN the instant it's clicked, with no undo — a
// misclick had no confirmation step at all. Every generate call now requires staff to re-type the
// tenant's own stored e-invoice Username/Password (server-side verified — see
// posController.generateEinvoice's comment for why the check can't happen in the browser).
//
// This module only handles the "don't re-ask on every single click" convenience: once entered
// successfully, the credentials are cached here for 1 hour so repeated Generate clicks within
// that window don't re-prompt. This is NOT a security boundary by itself — the server
// independently re-verifies these same credentials on every call regardless of how they arrived
// client-side, so a stale/wrong cached value is simply rejected and the caller falls back to
// re-prompting (see each page's runGenerate `silent` fallback).
//
// sessionStorage (not localStorage) — clears when the browser tab closes, on top of the 1-hour
// expiry, so a shared/kiosk machine doesn't keep a valid credential cached indefinitely.
const KEY = 'einvoiceGateCreds';
const GRACE_MS = 60 * 60 * 1000; // 1 hour

export function getCachedEinvoiceCreds() {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const { userId, password, verifiedAt } = JSON.parse(raw);
    if (!userId || !password || !Number.isFinite(verifiedAt)) return null;
    if (Date.now() - verifiedAt > GRACE_MS) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return { userId, password };
  } catch {
    return null; // storage blocked/unavailable — fail safe to "ask again"
  }
}

export function setCachedEinvoiceCreds(userId, password) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ userId, password, verifiedAt: Date.now() }));
  } catch {
    // storage blocked — silently no-op, the next click will just ask again
  }
}

export function clearCachedEinvoiceCreds() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // no-op
  }
}
