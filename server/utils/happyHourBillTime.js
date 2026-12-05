// "bill-time" offers: priced when the bill is made, and taken off again if the bill is made again
// outside the offer time. Pure.
//
// A line priced here remembers what it was before, in happyHourBill, so it can be restored.
//   billTimeAt "print"   — decided when the bill is first printed; it stays after that
//   billTimeAt "payment" — decided again every time the bill is opened, up to payment
//
// stage: "open" (payment or split screen) | "print" (bill print)
// printed: the table's final bill is already printed
const { priceHappyHourLine, findBuyGetOffer, offerRef } = require("./happyHourPricing");
const { happyHourFields } = require("./happyHourLine");
const { uniqueRefs } = require("./happyHourRules");

const withoutHappyHour = (line) => {
  const { happyHourOffers, regularPrice, happyHourBuyGet, happyHourBill, ...rest } = line;
  return rest;
};

function restoreLine(line) {
  const state = line.happyHourBill;
  if (!state) return line;

  const before = {
    happyHourOffers: state.baseOffers,
    regularPrice: state.baseRegularPrice,
    happyHourBuyGet: state.baseBuyGet,
  };
  return { ...withoutHappyHour(line), unitPrice: state.basePrice, ...happyHourFields(before) };
}

function applyBillTimeToLine(line, { offers, channel, now, stage, printed, category }) {
  if (line.status === "cancelled") return line;

  const state = line.happyHourBill;
  // A printed "print" price stays.
  if (state?.at === "print" && (state.locked || printed)) {
    return state.locked || !printed ? line : { ...line, happyHourBill: { ...state, locked: true } };
  }

  const base = restoreLine(line);
  // After the final bill is printed only "payment" offers may still change the price.
  const usable = offers.filter((o) => o.timingMode === "bill-time" && (!printed || o.billTimeAt === "payment"));
  // A Buy X Get Y line is priced from what a paid unit costs, also when this line is the free one.
  const currentPrice = Number(base.happyHourBuyGet ? base.happyHourBuyGet.paidPrice : base.unitPrice) || 0;
  const request = { offers: usable, channel, billedAt: now, line: { ...base, unitPrice: currentPrice, category } };

  const result = priceHappyHourLine(request);
  const buyGet = base.happyHourBuyGet ? null : findBuyGetOffer(request);
  if (!result && !buyGet) return base;

  const price = result ? result.unitPrice : currentPrice;
  const buyGetRef = buyGet ? offerRef(buyGet, request) : null;
  const added = [
    ...uniqueRefs(result?.offers || []).filter((o) => o.offerId !== buyGetRef?.offerId),
    ...(buyGetRef ? [buyGetRef] : [])
  ];
  const appliedIds = new Set(added.map((o) => o.offerId));
  const at = usable.some((o) => appliedIds.has(String(o._id)) && o.billTimeAt === "payment") ? "payment" : "print";

  const terms = base.happyHourBuyGet
    ? { ...base.happyHourBuyGet, paidPrice: price }
    : buyGet && {
        offerId: String(buyGet._id),
        name: buyGet.name,
        buyQty: buyGet.buyQty,
        getQty: buyGet.getQty,
        scope: "table",
        paidPrice: price,
        free: false,
        // No one can add a free unit while the bill is being priced.
        auto: true,
      };

  return {
    ...base,
    unitPrice: base.happyHourBuyGet?.free ? 0 : price,
    regularPrice: Number(base.happyHourOffers?.length ? base.regularPrice : base.unitPrice) || currentPrice,
    happyHourOffers: [...(base.happyHourOffers || []).filter((o) => !appliedIds.has(String(o.offerId))), ...added],
    ...(terms && { happyHourBuyGet: terms }),
    happyHourBill: {
      basePrice: base.unitPrice,
      baseOffers: base.happyHourOffers?.length ? base.happyHourOffers : undefined,
      baseRegularPrice: base.happyHourOffers?.length ? base.regularPrice : undefined,
      baseBuyGet: base.happyHourBuyGet || undefined,
      at,
      locked: at === "print" && (stage === "print" || printed),
    },
  };
}

// categoryOf(line) -> the menu item's category slug
function applyBillTime(items, { categoryOf, ...context }) {
  return items.map((item) => {
    const line = typeof item?.toObject === "function" ? item.toObject() : item;
    return applyBillTimeToLine(line, { ...context, category: categoryOf(line) });
  });
}

module.exports = { applyBillTime, restoreLine };
