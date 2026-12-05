// What a running Happy Hour gives one size of an item, for showing before it is added. The server
// decides the real price; this follows server/utils/happyHourPricing.js: the lowest special price
// first, then each % off. `offers` holds one entry per offer type, as the running list sends it.
export default function happyHourPreview(offers, { item, rateLabel = '', price }) {
  const regular = Number(price) || 0;
  const category = String(item?.category || '').toLowerCase();
  const entriesOf = (offer) => (offer.items || []).filter((entry) => String(entry.menuItem) === String(item?.id));
  const coversItem = (offer) =>
    entriesOf(offer).some((entry) => !entry.sizeOnly || (entry.rateLabel || '') === rateLabel) ||
    (offer.categories || []).includes(category);

  const specials = offers
    .filter((offer) => offer.offerType === 'special-price')
    .map((offer) => ({ offer, value: Number(entriesOf(offer).find((entry) => (entry.rateLabel || '') === rateLabel)?.specialPrice) }))
    .filter(({ value }) => value > 0 && value < regular)
    .sort((a, b) => a.value - b.value);

  const percents = offers.filter((offer) => offer.offerType === 'percent' && offer.percent > 0 && coversItem(offer));
  const buyGets = offers.filter((offer) => offer.offerType === 'buy-get' && coversItem(offer));

  const base = specials.length ? specials[0].value : regular;
  const offerPrice = percents.reduce((value, offer) => value * (1 - Math.min(offer.percent, 100) / 100), base);
  const applied = [...(specials.length ? [specials[0].offer] : []), ...percents, ...buyGets];
  if (!applied.length) return null;

  // Of several buy-get offers the server uses the one that gives the largest share free.
  const share = (offer) => offer.getQty / (offer.buyQty + offer.getQty);
  const buyGet = [...buyGets].sort((a, b) => share(b) - share(a))[0];

  return {
    offerPrice: Math.round((offerPrice + Number.EPSILON) * 100) / 100,
    buyGetText: buyGet ? `Buy ${buyGet.buyQty} Get ${buyGet.getQty}` : '',
    // A bill-time offer is priced when the bill is made, not when the item is added.
    atBill: applied.some((offer) => offer.timingMode === 'bill-time')
  };
}
