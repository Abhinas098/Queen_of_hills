// The Happy Hour fields of an order or bill line, copied when the line is rebuilt.
// Returns {} for a normal line, so the fields stay absent (agent.md §8).
function happyHourFields(item) {
  const offers = Array.from(item?.happyHourOffers || []).filter((o) => o && o.offerId);
  const regularPrice = Number(item?.regularPrice);
  if (!offers.length || !(regularPrice > 0)) return {};

  const buyGet = item?.happyHourBuyGet;

  return {
    happyHourOffers: offers.map((o) => ({ offerId: String(o.offerId), name: String(o.name || ""), ...(o.grace && { grace: true }) })),
    regularPrice,
    ...(buyGet?.offerId && {
      happyHourBuyGet: {
        offerId: String(buyGet.offerId),
        name: String(buyGet.name || ""),
        buyQty: Number(buyGet.buyQty),
        getQty: Number(buyGet.getQty),
        scope: buyGet.scope === "kot" ? "kot" : "table",
        paidPrice: Math.max(0, Number(buyGet.paidPrice) || 0),
        free: Boolean(buyGet.free),
        ...(buyGet.auto && { auto: true }),
      },
    }),
    ...(item?.happyHourBill?.at && { happyHourBill: item.happyHourBill }),
  };
}

module.exports = { happyHourFields };
