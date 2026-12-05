import axios from '../utils/axios';

// GST auto-lookup (2026-07-30) — server decides per-tenant whether this is available at all
// (Tenant.gstLookupConfig.enabled) and never throws for "not configured"/"provider down"; it
// always replies 200 with `available`/`found` flags so the caller can silently fall back to
// manual entry instead of surfacing an error for something staff can just type in by hand.
export async function fetchGstDetails(gstin) {
  const res = await axios.get(`/api/v1/gst/lookup/${encodeURIComponent(gstin)}`);
  return res?.data || { available: false, found: false };
}
