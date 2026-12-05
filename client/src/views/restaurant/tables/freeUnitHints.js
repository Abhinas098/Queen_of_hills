// Buy X Get Y free units that are earned but not on the order yet. A free unit is never added by
// itself: staff add each one, and every other unit is paid. The server checks each claim.
const saleKey = (line) => {
  const terms = line.happyHourBuyGet;
  return [terms.offerId, terms.buyQty, terms.getQty, line.itemId, line.rateLabel || ''].join('|');
};
// Bill-time terms (auto) and old 'kot' lines are not added by hand.
const isCounted = (line) =>
  Boolean(line.happyHourBuyGet) &&
  !line.happyHourBuyGet.auto &&
  line.happyHourBuyGet.scope !== 'kot' &&
  line.status !== 'cancelled' &&
  !line.selectedUom;

// Returns { [cartKey of the paid line]: { free: how many can be added } }.
export default function freeUnitHints(lines, runningOffers) {
  // Only an offer that applies right now can give a newly added unit free.
  const running = new Set(runningOffers.filter((offer) => offer.offerType === 'buy-get').map((offer) => String(offer._id)));
  const sales = new Map();

  for (const line of lines) {
    if (!isCounted(line) || !running.has(String(line.happyHourBuyGet.offerId))) continue;

    const key = saleKey(line);
    const sale = sales.get(key) || { terms: line.happyHourBuyGet, paid: 0, added: 0, paidLine: null };
    const units = Math.floor(Number(line.quantity) || 0);
    if (line.happyHourBuyGet.free) sale.added += units;
    else {
      sale.paid += units;
      sale.paidLine = line;
    }
    sales.set(key, sale);
  }

  const hints = {};
  for (const { terms, paid, added, paidLine } of sales.values()) {
    const buy = Number(terms.buyQty);
    const get = Number(terms.getQty);
    if (!paidLine || !(buy >= 1 && get >= 1)) continue;

    const free = Math.floor(paid / buy) * get - added;
    if (free > 0) hints[paidLine.cartKey || paidLine.itemId] = { free };
  }
  return hints;
}

// The lines with one more free unit for the sale of the paid line `paidKey`.
export function addFreeUnit(lines, paidKey, keyOf) {
  const paid = lines.find((line) => keyOf(line) === paidKey);
  if (!paid || !isCounted(paid) || paid.happyHourBuyGet.free) return lines;

  const freeLine = lines.find((line) => isCounted(line) && line.happyHourBuyGet.free && saleKey(line) === saleKey(paid));
  if (freeLine) return lines.map((line) => (line === freeLine ? { ...line, quantity: line.quantity + 1 } : line));

  const { _id, ...copy } = paid;
  const added = { ...copy, quantity: 1, sentQuantity: 0, unitPrice: 0, happyHourBuyGet: { ...paid.happyHourBuyGet, free: true } };
  return lines.flatMap((line) => (line === paid ? [line, added] : [line]));
}
