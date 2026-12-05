// Reading what Dyno sends. Two levels of certainty, kept apart on purpose:
//
// VERIFIED from Dyno 2.0.20's own client code and webhook documentation:
//   - the envelope { orderId, resId, vendor, status, data }
//   - Swiggy: data.status.{order_status, placed_status, placingState, delivery_status}
//   - Zomato: data.order.state (also sent as `status`) and data.order.resId
//
// NOT VERIFIED (no real order has been seen): where items and quantities sit inside `data`, and
// which strings Zomato uses in data.order.state. Both are read tolerantly below. The item list is
// only a pre-fill that staff confirm; it never creates a KOT on its own.

const VENDORS = ["swiggy", "zomato"];

const STATE_RANK = { UNKNOWN: 0, NEW: 1, PREPARING: 2, READY: 3, PICKEDUP: 4, DELIVERED: 5, REJECTED: 6, CANCELLED: 6 };
const TERMINAL_STATES = ["DELIVERED", "CANCELLED", "REJECTED"];

function toVendor(value) {
  const vendor = String(value || "").trim().toLowerCase();
  return VENDORS.includes(vendor) ? vendor : null;
}

// Swiggy's status arrives already reduced to words by Dyno (NEW, PREPARING, READY, PICKEDUP,
// CANCELLED, DELIVERED). Zomato's is the portal's own string, so match on word stems.
// PICKEDUP and DELIVERED close the kitchen order, so only past-tense wording counts for them:
// "ready_for_pickup" or "delivery_partner_assigned" must not.
function normalizeState(value) {
  const text = String(value || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (!text) return "UNKNOWN";
  if (text.includes("cancel")) return "CANCELLED";
  if (text.includes("reject")) return "REJECTED";
  if (text.includes("undelivered")) return "UNKNOWN";
  if (text.includes("ready")) return "READY";
  if (text.includes("picked") || text.includes("dispatched") || text.includes("out_for_delivery")) return "PICKEDUP";
  if (text.includes("delivered")) return "DELIVERED";
  if (text.includes("new") || text === "placed") return "NEW";
  if (text.includes("preparing") || text === "accepted" || text === "confirmed") return "PREPARING";
  return "UNKNOWN";
}

// Dyno labels every Swiggy status combination it does not recognise "PREPARING". Swiggy's own
// placed_status still says whether the restaurant has accepted, so trust that over the label.
function stateOfPush(vendor, status, data) {
  const state = normalizeState(status);
  const placed = String(data?.status?.placed_status || "").toLowerCase();
  if (vendor === "swiggy" && state === "PREPARING" && placed === "unplaced") return "UNKNOWN";
  return state;
}

// Whether a pushed state may replace the stored one. Dyno can replay an older push, so a finished
// order never goes back, and a known state is not replaced by an unreadable one.
function isStateAdvance(current, next) {
  if (TERMINAL_STATES.includes(current)) return false;
  return STATE_RANK[next] >= STATE_RANK[current];
}

const NAME_KEYS = ["name", "item_name", "itemName"];
const QTY_KEYS = ["quantity", "qty"];

function readLine(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const name = NAME_KEYS.map((key) => entry[key]).find((v) => typeof v === "string" && v.trim());
  const quantity = Number(QTY_KEYS.map((key) => entry[key]).find((v) => v !== undefined && v !== null && v !== ""));
  if (!name || !Number.isFinite(quantity) || quantity <= 0) return null;
  return { name: name.trim().slice(0, 120), quantity };
}

// The shallowest list whose every entry has a name and a quantity. Add-ons sit deeper than the
// items they belong to, so breadth-first picks the items.
function extractItems(data) {
  const queue = [[data, 0]];
  let visited = 0;
  while (queue.length && visited < 5000) {
    const [node, depth] = queue.shift();
    visited += 1;
    if (!node || typeof node !== "object" || depth > 8) continue;
    if (Array.isArray(node) && node.length) {
      const lines = node.map(readLine);
      if (lines.every(Boolean)) return lines.slice(0, 100);
    }
    for (const child of Object.values(node)) {
      if (child && typeof child === "object") queue.push([child, depth + 1]);
    }
  }
  return [];
}

// Finds one order inside an order-history push. The history layout is not documented, so match the
// order id itself (a long unique number) instead of assuming which field holds it.
function findInHistory(vendor, history, externalId) {
  const id = String(externalId);
  const holdsId = (obj) => Object.values(obj).some((v) => (typeof v === "string" || typeof v === "number") && String(v) === id);

  if (vendor === "zomato" && Array.isArray(history)) {
    const entry = history.find((e) => e?.order && typeof e.order === "object" && holdsId(e.order));
    return entry ? String(entry.order.state || "") : null;
  }

  const queue = [history];
  let visited = 0;
  while (queue.length && visited < 20000) {
    const node = queue.shift();
    visited += 1;
    if (!node || typeof node !== "object") continue;
    if (!Array.isArray(node) && String(node.order_id ?? "") === id) {
      const status = node.status?.order_status ?? node.order_status ?? node.status;
      return typeof status === "string" ? status : null;
    }
    for (const child of Object.values(node)) {
      if (child && typeof child === "object") queue.push(child);
    }
  }
  return null;
}

// Only explicit error markers count. A response with none of them is NOT treated as success: the
// action stays "reported" until the aggregator's own order state confirms it.
function explicitFailure(response) {
  if (!response || typeof response !== "object") return "";
  const failed = (v) => ["failed", "failure", "error"].includes(String(v || "").toLowerCase());
  if (typeof response.statusCode === "number" && response.statusCode !== 0) {
    return String(response.statusMessage || `statusCode ${response.statusCode}`).slice(0, 200);
  }
  if (failed(response.status) || failed(response.status?.status)) {
    return String(response.message || response.status?.message || "reported as failed").slice(0, 200);
  }
  if (response.error) return String(response.error?.message || response.error).slice(0, 200);
  if (response.detail) return String(response.detail).slice(0, 200);
  return "";
}

module.exports = {
  VENDORS,
  TERMINAL_STATES,
  toVendor,
  normalizeState,
  stateOfPush,
  isStateAdvance,
  extractItems,
  findInHistory,
  explicitFailure,
};
