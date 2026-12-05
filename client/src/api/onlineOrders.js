import axios from '../utils/axios';

const BASE = '/api/v1/online-orders';

// Orders still waiting for Accept / Reject. The on-screen alert polls this.
export async function fetchPendingOnlineOrders() {
  const response = await axios.get(`${BASE}/pending`);
  return {
    orders: response?.data?.data || [],
    serverTime: response?.data?.serverTime || null,
    settings: response?.data?.settings || {}
  };
}

export async function acceptOnlineOrder(id, prepMinutes) {
  const response = await axios.patch(`${BASE}/${id}/accept`, { prepMinutes });
  return response?.data || {};
}

// confirmPartnerApp: a Swiggy order has to be rejected in the Swiggy partner app first; staff confirm they did.
export async function rejectOnlineOrder(id, reason, confirmPartnerApp = false) {
  const response = await axios.patch(`${BASE}/${id}/reject`, { reason, ...(confirmPartnerApp ? { confirmPartnerApp: true } : {}) });
  return response?.data || {};
}

export async function fetchOnlineOrderSettings() {
  const response = await axios.get(`${BASE}/settings`);
  return response?.data?.data || {};
}

export async function saveOnlineOrderSettings(payload) {
  const response = await axios.put(`${BASE}/settings`, payload);
  return response?.data?.data || {};
}

export async function sendTestOnlineOrder() {
  const response = await axios.post(`${BASE}/test`);
  return response?.data?.data || {};
}

// ---- Accepted orders (the Online Orders page) ------------------------------------------------

// scope: 'active' (preparing / ready / out for delivery) or 'done' (billed or cancelled). Filters, all optional:
// q, source, stage (active), outcome / dateFrom / dateTo (done), limit. Also returns the counts per stage, the sources
// seen (for the filter chips) and whether there is more than the limit.
export async function fetchOnlineOrders(scope = 'active', filters = {}) {
  const params = { scope };
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== 'all') params[key] = value;
  });
  const response = await axios.get(`${BASE}/orders`, { params });
  const body = response?.data || {};
  return {
    orders: body.data || [],
    waitingForAnswer: Number(body.waitingForAnswer) || 0,
    counts: body.counts || { preparing: 0, ready: 0, dispatched: 0 },
    sources: body.sources || [],
    hasMore: Boolean(body.hasMore)
  };
}

export async function markOnlineOrderReady(id) {
  const response = await axios.patch(`${BASE}/${id}/ready`);
  return response?.data?.data || {};
}

// { subtotal, tax, roundOff, total, showTax, paymentMode, source } — what the bill will come to
export async function fetchOnlineBillPreview(id) {
  const response = await axios.get(`${BASE}/${id}/bill-preview`);
  return response?.data?.data || {};
}

// Creates the bill through the normal checkout. Returns { billNo, total, paymentMethod, transactionId }.
export async function settleOnlineOrder(id, paymentMethod) {
  const response = await axios.post(`${BASE}/${id}/settle`, { paymentMethod });
  return response?.data?.data || {};
}

// ---- Dyno connections (one per restaurant PC running Dyno APIs) -------------------------------
const data = (response) => response?.data?.data;
export const fetchConnections = async () => data(await axios.get(`${BASE}/connections`));
export const createConnection = async (name) => data(await axios.post(`${BASE}/connections`, { name }));
export const updateConnection = async (id, payload) => data(await axios.put(`${BASE}/connections/${id}`, payload));
export const rotateConnectionSecret = async (id) => data(await axios.post(`${BASE}/connections/${id}/rotate`));
export const reconcileConnection = async (id) => (await axios.post(`${BASE}/connections/${id}/reconcile`)).data?.message;

// The full address to paste into Dyno: this server plus the one-time secret path.
export function toWebhookUrl(webhookPath) {
  const base = axios.defaults.baseURL || window.location.origin;
  return `${base.replace(/\/$/, '')}${webhookPath}`;
}

// Lines: [{ lineId, menuItem }] — matches platform items to menu items (name and price come from the menu).
export async function matchOnlineOrderItems(id, lines) {
  const response = await axios.patch(`${BASE}/${id}/items`, { lines });
  return response?.data?.data || {};
}

// { summary, bySource, payments, rejectReasons, topItems, rows } for the Online Orders Report
export async function fetchOnlineOrdersReport({ dateFrom, dateTo, source = 'all' }) {
  const response = await axios.get(`${BASE}/report`, { params: { dateFrom, dateTo, source } });
  return response?.data?.data || {};
}

// Turns a failed request into a sentence staff can act on. utils/axios.js rejects with the response body, so
// a server that has not been restarted after an update (404 with a web page, not JSON) arrives as a plain
// string or an object with no message. Say what that means instead of a generic "could not load".
export function describeLoadError(error, what = 'online orders') {
  if (error && typeof error === 'object' && typeof error.message === 'string' && error.message) {
    if (Number(error.status) === 403) return `You do not have access to ${what}, or this company does not have Online Orders switched on.`;
    return error.message;
  }
  if (typeof error === 'string' && /^\s*</.test(error)) {
    return `The server does not have the ${what} update yet. Restart the server, then reload this page.`;
  }
  return `Could not load ${what}. Check the connection and try again.`;
}
