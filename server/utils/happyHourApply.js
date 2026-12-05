// Puts Happy Hour prices on order lines when an order is saved (KOT-time and open-table rules).
//
// A price is decided once, for units that are NEW in this save. Units already on the order keep the
// price they have. Because the client sends the whole item list each time, and may send it again
// before it has seen the server's offer price, existing units are matched per item variant first by
// price and then by count; only what is left over counts as new.
//
// Does nothing unless the tenant has happyHourEnabled.
const HappyHourOffer = require("../models/HappyHourOffer");
const MenuItem = require("../models/MenuItem");
const Order = require("../models/Order");
const { priceHappyHourLine, findBuyGetOffer, isRunningAt, latestWindow, offerRef, graceEnd } = require("./happyHourPricing");
const { removeHappyHour } = require("./happyHourSwitch");
const { expandOffers, uniqueRefs, graceMinutesOf } = require("./happyHourRules");

// Active offers, one entry for each offer type they run, each carrying the property's grace time.
const activeOffers = async (graceMinutes = 0) => {
  const offers = expandOffers(await HappyHourOffer.find({ active: true }).lean());
  return graceMinutes ? offers.map((offer) => ({ ...offer, graceMinutes })) : offers;
};
const { rebalanceOrders } = require("./happyHourBuyGet");
const { applyBillTime } = require("./happyHourBillTime");
const { happyHourFields } = require("./happyHourLine");

const round3 = (value) => Math.round(value * 1000) / 1000;
const plain = (item) => (typeof item?.toObject === "function" ? item.toObject() : { ...item });

const variantKey = (item) => [item.itemId || "", item.selectedUom || "", item.rateLabel || ""].join("|");

// "plain" for a line without an offer; otherwise the offers and the offer price.
function pricingKey(item) {
  const fields = happyHourFields(item);
  if (!fields.happyHourOffers) return "plain";
  const offers = fields.happyHourOffers.map((o) => `${o.offerId}${o.grace ? "g" : ""}`).join("-");
  // A free line and a paid line stay apart, also when the paid price is 0.
  return `${offers}@${Number(item.unitPrice)}${fields.happyHourBuyGet?.free ? "free" : ""}`;
}

function withPricing(line, pricing) {
  const { happyHourOffers, regularPrice, happyHourBuyGet, happyHourBill, ...rest } = line;
  return { ...rest, unitPrice: pricing.unitPrice, ...happyHourFields(pricing) };
}

// More units on a free line are still asked for as free ones, when the same offer applies to them now.
// The Buy X Get Y recount then decides whether they are earned.
function keepFreeClaim(line, pricing) {
  const asked = line.happyHourBuyGet;
  if (!asked?.free || String(pricing.happyHourBuyGet?.offerId) !== String(asked.offerId)) return pricing;
  return { ...pricing, unitPrice: 0, happyHourBuyGet: { ...pricing.happyHourBuyGet, free: true } };
}

// priceNewUnits(line) -> { unitPrice, happyHourOffers?, regularPrice? } for units added now.
function reconcileHappyHourLines(existingItems, incomingItems, priceNewUnits) {
  const pools = existingItems.map(plain).map((item) => ({
    variant: variantKey(item),
    key: pricingKey(item),
    cancelled: item.status === "cancelled",
    pricing: { unitPrice: item.unitPrice, ...happyHourFields(item) },
    units: Number(item.quantity) || 0,
    sent: Number(item.sentQuantity) || 0,
  }));

  const take = (pool, wanted) => {
    const units = round3(Math.min(wanted, pool.units));
    const sent = round3(Math.min(units, pool.sent));
    pool.units = round3(pool.units - units);
    pool.sent = round3(pool.sent - sent);
    return { units, sent };
  };

  const entries = incomingItems.map((line) => ({
    line,
    variant: variantKey(line),
    key: pricingKey(line),
    remaining: Number(line.quantity) || 0,
    segments: [],
  }));

  const addSegment = (entry, pricing, units, sent) => {
    if (units > 0) entry.segments.push({ pricing, units, sent });
  };

  const consume = (entry, pool, pricing) => {
    const { units, sent } = take(pool, entry.remaining);
    entry.remaining = round3(entry.remaining - units);
    addSegment(entry, pricing || pool.pricing, units, sent);
  };

  // A cancelled line is never priced; it only uses up the units it stands for.
  const cancelled = entries.filter((e) => e.line.status === "cancelled");
  for (const entry of cancelled) {
    let wanted = entry.remaining;
    let sent = 0;
    const candidates = pools.filter((p) => p.variant === entry.variant && p.key === entry.key);
    for (const pool of [...candidates.filter((p) => p.cancelled), ...candidates.filter((p) => !p.cancelled)]) {
      const used = take(pool, wanted);
      wanted = round3(wanted - used.units);
      sent = round3(sent + used.sent);
    }
    entry.segments.push({ pricing: entry.line, units: entry.remaining, sent });
    entry.remaining = 0;
  }

  const active = entries.filter((e) => e.line.status !== "cancelled");

  // 1. Same item at the same price: these are the existing units.
  for (const entry of active) {
    for (const pool of pools) {
      if (entry.remaining <= 0) break;
      if (pool.cancelled || pool.variant !== entry.variant || pool.key !== entry.key || pool.units <= 0) continue;
      consume(entry, pool, entry.key === "plain" ? entry.line : pool.pricing);
    }
  }

  // 2. A line without an offer may stand for units the server already priced with one.
  for (const entry of active.filter((e) => e.key === "plain")) {
    for (const pool of pools) {
      if (entry.remaining <= 0) break;
      if (pool.cancelled || pool.variant !== entry.variant || pool.units <= 0) continue;
      consume(entry, pool);
    }
  }

  // 3. What is left is new.
  for (const entry of active) {
    if (entry.remaining <= 0) continue;
    const knownPrice = pools.some((p) => p.variant === entry.variant && p.key === entry.key);
    // An offer line that this order never had was moved here from elsewhere: keep it as sent.
    const pricing = entry.key !== "plain" && !knownPrice ? entry.line : keepFreeClaim(entry.line, priceNewUnits(entry.line));
    addSegment(entry, pricing, entry.remaining, 0);
  }

  const result = [];
  for (const entry of entries) {
    for (const segment of entry.segments) {
      const line = withPricing(entry.line, segment.pricing);
      const key = pricingKey(line);
      // Offer lines of one item at one price become one line. Other lines stay as the client sent them.
      const twin =
        line.status !== "cancelled" &&
        result.find(
          (r) =>
            r.status !== "cancelled" &&
            variantKey(r) === entry.variant &&
            pricingKey(r) === key &&
            (key !== "plain" || r.sourceLine === entry.line)
        );

      if (twin) {
        twin.quantity = round3(twin.quantity + segment.units);
        twin.sentQuantity = round3(twin.sentQuantity + segment.sent);
      } else {
        result.push({ ...line, quantity: segment.units, sentQuantity: segment.sent, sourceLine: entry.line });
      }
    }
  }

  return result.map(({ sourceLine, ...line }) => line);
}

// The offer is chosen from the normal price of the line.
const normalPriceOf = (line) => Number(happyHourFields(line).regularPrice ?? line.unitPrice) || 0;

async function buildPricer({ offers, items, channel, addedAt, orderStartedAt }) {
  const ids = [...new Set(items.map((i) => String(i.menuItem?._id || i.menuItem || "")).filter(Boolean))];
  const menuItems = ids.length ? await MenuItem.find({ _id: { $in: ids } }).select("category") : [];
  const categoryById = new Map(menuItems.map((m) => [String(m._id), m.category]));

  return (line) => {
    const regularPrice = normalPriceOf(line);
    const request = {
      offers,
      channel,
      addedAt,
      orderStartedAt,
      line: { ...line, unitPrice: regularPrice, category: categoryById.get(String(line.menuItem?._id || line.menuItem || "")) || "" },
    };
    const result = priceHappyHourLine(request);
    const buyGet = findBuyGetOffer(request);
    const unitPrice = result ? result.unitPrice : regularPrice;

    if (!buyGet) {
      return result ? { unitPrice, happyHourOffers: uniqueRefs(result.offers), regularPrice } : { unitPrice };
    }

    // The unit starts as a paid one; rebalancing decides which units are free.
    const ref = offerRef(buyGet, request);
    return {
      unitPrice,
      regularPrice,
      happyHourOffers: [...uniqueRefs(result?.offers || []).filter((o) => o.offerId !== ref.offerId), ref],
      happyHourBuyGet: {
        ...ref,
        buyQty: buyGet.buyQty,
        getQty: buyGet.getQty,
        scope: "table",
        paidPrice: unitPrice,
        free: false,
      },
    };
  };
}

// A table's order can span several KOT rounds (one Order each); it started with the earliest open one.
async function tableOrderStartedAt(tableId, fallback) {
  if (!tableId) return fallback;
  const first = await Order.findOne({ table: tableId, status: { $nin: ["completed", "cancelled"] } })
    .sort({ startedAt: 1 })
    .select("startedAt");
  return first?.startedAt && first.startedAt < fallback ? first.startedAt : fallback;
}

// Whether Happy Hour is turned off for the table's current order (any of its open KOT rounds).
async function isTableHappyHourOff(tableId) {
  if (!tableId) return false;
  return Boolean(await Order.exists({ table: tableId, happyHourOff: true, status: { $nin: ["completed", "cancelled"] } }));
}

// Whether grace time is turned on, and not yet over, for the table's current order.
async function isTableGraceOn(tableId) {
  if (!tableId) return false;
  return Boolean(
    await Order.exists({ table: tableId, happyHourGraceUntil: { $gt: new Date() }, status: { $nin: ["completed", "cancelled"] } })
  );
}

// The offers running right now, each with the moment its current slot ends.
async function runningOffers(now = new Date(), graceMinutes = 0) {
  const offers = await activeOffers(graceMinutes);
  return offers
    .filter((offer) => isRunningAt(offer, now))
    .map((offer) => {
      const { _id, name, offerType, percent, buyQty, getQty, channels, categories, items, timingMode } = offer;
      const window = latestWindow(offer, now);
      // In grace time the offer's own end has passed; endsAt is then the end of the grace time.
      const grace = now >= window.end;
      const endsAt = grace ? graceEnd(offer, window) : window.end;
      return { _id, name, offerType, percent, buyQty, getQty, channels, categories, items, timingMode, endsAt, ...(grace && { grace, graceMinutes }) };
    });
}

// Turning Happy Hour back on for one saved order: units that were there when it was turned off get
// their earlier pricing back; units added since are priced as added now.
async function restoreHappyHour({ snapshot = [], items, order, graceMinutes = 0 }) {
  const offers = await activeOffers(graceMinutes);
  const now = new Date();
  const pricer = await buildPricer({
    offers,
    items,
    channel: order.isEvent ? "event" : order.orderType || "dine-in",
    addedAt: now,
    orderStartedAt: await tableOrderStartedAt(order.table, order.startedAt ? new Date(order.startedAt) : now),
  });
  return reconcileHappyHourLines(snapshot, items, pricer);
}

// Returns the items to save. `order` describes the order being saved:
// { table, orderType, isEvent, startedAt, happyHourOff, graceOn }.
async function applyHappyHour(req, { existingItems = [], items, order }) {
  if (req.tenant?.happyHourEnabled !== true) return items;
  if (order.happyHourOff) return removeHappyHour(items);

  // Grace time counts only for an order it was turned on for.
  const offers = await activeOffers(order.graceOn ? graceMinutesOf(req.tenant) : 0);
  const hasOfferLine = [...existingItems, ...items].some((i) => happyHourFields(i).happyHourOffers);
  if (!offers.length && !hasOfferLine) return items;

  const now = new Date();
  const pricer = await buildPricer({
    offers,
    items,
    channel: order.isEvent ? "event" : order.orderType || "dine-in",
    addedAt: now,
    orderStartedAt: await tableOrderStartedAt(order.table, order.startedAt ? new Date(order.startedAt) : now),
  });

  return reconcileHappyHourLines(existingItems, items, pricer);
}

// After any change to an order: recount Buy X Get Y over the table's open orders (or the one order
// without a table) and save those whose free units moved. Returns the ids of the saved orders.
async function rebalanceHappyHour(req, { tableId, orderId, totalsOf }) {
  if (req.tenant?.happyHourEnabled !== true) return [];

  const filter = tableId ? { table: tableId, status: { $nin: ["completed", "cancelled"] } } : { _id: orderId };
  const orders = await Order.find(filter).sort({ createdAt: 1 }).lean();
  if (!orders.some((order) => order.items.some((item) => item.happyHourBuyGet))) return [];

  const changed = rebalanceOrders(orders.map((order) => ({ key: String(order._id), items: order.items }))).filter((o) => o.changed);

  for (const { key, items } of changed) {
    await Order.updateOne({ _id: key }, { items, ...totalsOf(items) });
  }

  return changed.map((o) => o.key);
}

async function categoryLookup(items) {
  const idOf = (item) => String(item.menuItem?._id || item.menuItem || "");
  const ids = [...new Set(items.map(idOf).filter(Boolean))];
  const menuItems = ids.length ? await MenuItem.find({ _id: { $in: ids } }).select("category") : [];
  const byId = new Map(menuItems.map((m) => [String(m._id), m.category]));
  return (item) => byId.get(idOf(item)) || "";
}

const priceState = (items) =>
  JSON.stringify(items.map((i) => [i.itemId, i.quantity, i.unitPrice, i.happyHourBill?.at || "", Boolean(i.happyHourBill?.locked), Boolean(i.happyHourBuyGet?.free)]));

// Bill-time prices for a list of orders ([{ key, items, orderType, isEvent }]), then the Buy X Get Y
// recount over them. Returns [{ key, items, changed }].
async function priceBill(orders, { stage, printed, graceMinutes = 0 }) {
  const offers = await activeOffers(graceMinutes);
  const all = orders.flatMap((o) => o.items);
  if (!offers.some((o) => o.timingMode === "bill-time") && !all.some((i) => i.happyHourBill)) {
    return orders.map(({ key, items }) => ({ key, items, changed: false }));
  }

  const categoryOf = await categoryLookup(all);
  const now = new Date();
  const priced = orders.map((order) => ({
    key: order.key,
    items: applyBillTime(order.items, {
      offers,
      channel: order.isEvent ? "event" : order.orderType || "dine-in",
      now,
      stage,
      printed,
      categoryOf,
    }),
  }));
  const recounted = rebalanceOrders(priced);

  return recounted.map(({ key, items }, index) => ({ key, items, changed: priceState(items) !== priceState(orders[index].items) }));
}

module.exports = {
  applyHappyHour,
  reconcileHappyHourLines,
  rebalanceHappyHour,
  priceBill,
  isTableHappyHourOff,
  isTableGraceOn,
  runningOffers,
  restoreHappyHour,
};
