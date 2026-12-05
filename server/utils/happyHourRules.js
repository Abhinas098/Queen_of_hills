// An offer can run several offer types at once, each with its own settings and items (offer.rules).
// Pure. The price code works on one type at a time, so an offer is split into one entry per type;
// the entries share the offer's id, name, channels and timing.

// Offers saved before this have a single type in their own fields, which counts as their one rule.
function rulesOf(offer) {
  if (offer.rules?.length) return Array.from(offer.rules);
  if (!offer.offerType) return [];
  const { offerType, percent, buyQty, getQty, buyGetScope, categories, items } = offer;
  return [{ offerType, percent, buyQty, getQty, buyGetScope, categories, items }];
}

// Takes plain (lean) offers.
const expandOffers = (offers) =>
  offers.flatMap((offer) => rulesOf(offer).map(({ _id, ...rule }) => ({ ...offer, rules: undefined, ...rule })));

// The property's grace time in minutes; 0 when it is off.
function graceMinutesOf(tenant) {
  if (tenant?.happyHourEnabled !== true || tenant.happyHourGraceEnabled !== true) return 0;
  return Math.min(30, Math.max(1, Math.round(Number(tenant.happyHourGraceMinutes) || 10)));
}

// A line lists each offer once, even when two types of it applied.
const uniqueRefs = (refs) => refs.filter((ref, i) => refs.findIndex((r) => r.offerId === ref.offerId) === i);

module.exports = { rulesOf, expandOffers, uniqueRefs, graceMinutesOf };
