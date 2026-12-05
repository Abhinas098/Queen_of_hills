// Buy X Get Y: how many units of each line are free, and the paid and free lines that follow. Pure.
//
// The free units are the same item (same menu item and rate option) as the bought ones.
// offer.buyGetScope decides what is counted together:
//   "table" — every KOT round of the table
//   "kot"   — only the units of one KOT round (one order)
// A unit is free only when staff added it as a free one (its line says happyHourBuyGet.free), and only
// while the paid units earn it: every buyQty paid units earn getQty free units. A free unit that is
// no longer earned is charged. Units added any other way are always paid.
// Terms marked `auto` (bill-time offers, which are priced when no one can add a free unit) are
// counted by themselves: every buyQty + getQty units give getQty free, the last added first.
// Weighed or measured (UOM) lines are not counted.

const countKey = (line, offer) =>
  [offer._id, line.itemId, line.rateLabel || "", offer.buyGetScope === "kot" ? line.orderId : ""].join("|");

// lines: [{ orderId, itemId, rateLabel, selectedUom, quantity, status, offerId, claimed }] in the order
// they were added. claimed: the line was added as free. offerId names the buy-get offer the line qualified for when it was added ("" if none).
// Returns an array with the number of free units for each line.
function allocateFreeUnits(lines, offers) {
  const offerById = new Map(offers.map((offer) => [String(offer._id), offer]));
  const free = lines.map(() => 0);
  const groups = new Map();

  lines.forEach((line, index) => {
    const offer = offerById.get(String(line.offerId || ""));
    if (!offer || offer.offerType !== "buy-get" || line.status === "cancelled" || line.selectedUom) return;

    const units = Math.floor(Number(line.quantity) || 0);
    if (units <= 0) return;

    const key = countKey(line, offer);
    if (!groups.has(key)) groups.set(key, { offer, members: [] });
    groups.get(key).members.push({ index, units, claimed: Boolean(line.claimed) });
  });

  for (const { offer, members } of groups.values()) {
    const buy = Number(offer.buyQty);
    const get = Number(offer.getQty);
    if (!(buy >= 1 && get >= 1)) continue;

    const total = members.reduce((sum, member) => sum + member.units, 0);
    const takers = offer.auto ? members : members.filter((member) => member.claimed);
    let remaining;
    if (offer.auto) {
      remaining = Math.floor(total / (buy + get)) * get;
    } else {
      // The most claimed units that the other units, all paid, still earn.
      remaining = takers.reduce((sum, member) => sum + member.units, 0);
      while (remaining > 0 && remaining > Math.floor((total - remaining) / buy) * get) remaining -= 1;
    }

    for (let i = takers.length - 1; i >= 0 && remaining > 0; i -= 1) {
      const given = Math.min(takers[i].units, remaining);
      free[takers[i].index] = given;
      remaining -= given;
    }
  }

  return free;
}

const round3 = (value) => Math.round(value * 1000) / 1000;
const isCounted = (item) => Boolean(item.happyHourBuyGet) && item.status !== "cancelled" && !item.selectedUom;

// Lines that differ only in being free or paid.
const sameSale = (item) => {
  const b = item.happyHourBuyGet;
  const grace = item.happyHourOffers?.some((o) => o.grace) ? "g" : "";
  return [item.itemId, item.rateLabel || "", b.offerId, b.buyQty, b.getQty, b.scope, b.paidPrice, item.regularPrice, grace, b.auto ? "a" : ""].join("|");
};

// One paid line and one free line from the members of a sale. Paid units come first, so units
// already sent to the kitchen stay on the paid line before the free one.
function splitSale(members, freeUnits) {
  const first = members[0];
  const total = round3(members.reduce((sum, m) => sum + (Number(m.quantity) || 0), 0));
  const sent = round3(members.reduce((sum, m) => sum + (Number(m.sentQuantity) || 0), 0));
  const terms = first.happyHourBuyGet;
  // The offers that changed the price of a paid unit are the ones other than this buy-get offer.
  const priceOffers = first.happyHourOffers.filter((o) => o.offerId !== terms.offerId);
  // The stored reference is kept, as it says whether grace time was used.
  const own = first.happyHourOffers.find((o) => o.offerId === terms.offerId) || { offerId: terms.offerId, name: terms.name };
  const offers = [...priceOffers, own];

  const part = (quantity, sentQuantity, free) => ({
    ...first,
    quantity,
    sentQuantity,
    unitPrice: free ? 0 : terms.paidPrice,
    happyHourOffers: offers,
    happyHourBuyGet: { ...terms, free },
  });

  const paidUnits = round3(total - freeUnits);
  const paidSent = Math.min(sent, paidUnits);
  const lines = [];
  if (paidUnits > 0) lines.push(part(paidUnits, paidSent, false));
  if (freeUnits > 0) lines.push(part(freeUnits, round3(sent - paidSent), true));
  // Only one of the two may keep the stored line id.
  if (lines.length > 1) delete lines[1]._id;
  return lines;
}

// orders: [{ key, items }] oldest first. Returns [{ key, items, changed }].
function rebalanceOrders(orders) {
  const counted = orders.flatMap((order) => order.items.filter(isCounted).map((item) => ({ order, item })));
  const termsId = (b) => [b.offerId, b.buyQty, b.getQty, b.scope, b.auto ? "a" : ""].join(":");

  const free = allocateFreeUnits(
    counted.map(({ order, item }) => ({
      orderId: order.key,
      itemId: item.itemId,
      rateLabel: item.rateLabel,
      quantity: item.quantity,
      status: item.status,
      offerId: termsId(item.happyHourBuyGet),
      claimed: item.happyHourBuyGet.free,
    })),
    counted.map(({ item: { happyHourBuyGet: b } }) => ({
      _id: termsId(b),
      offerType: "buy-get",
      buyQty: b.buyQty,
      getQty: b.getQty,
      buyGetScope: b.scope,
      auto: b.auto,
    }))
  );
  const freeByItem = new Map(counted.map(({ item }, index) => [item, free[index]]));
  const signature = (items) => items.map((i) => [i.itemId, i.quantity, i.unitPrice, i.happyHourBuyGet?.free ? 1 : 0].join(":")).join(",");

  return orders.map((order) => {
    const sales = new Map();
    for (const item of order.items.filter(isCounted)) {
      const key = sameSale(item);
      if (!sales.has(key)) sales.set(key, []);
      sales.get(key).push(item);
    }

    const items = order.items.flatMap((item) => {
      if (!isCounted(item)) return [item];
      const members = sales.get(sameSale(item));
      if (members[0] !== item) return [];
      return splitSale(members, members.reduce((sum, m) => sum + freeByItem.get(m), 0));
    });

    return { key: order.key, items, changed: signature(items) !== signature(order.items) };
  });
}

module.exports = { allocateFreeUnits, rebalanceOrders };
