// Happy Hour price calculation for one order line. Pure: no database, no clock of its own.
// Nothing calls this yet, so it changes no order or bill.
//
// Agreed rules:
//   - Every matching offer applies: special price first, then each % off one after another.
//   - A special price is for one size: an entry with a rateLabel matches only that rate option's line,
//     one without matches only the normal line. A UOM line never gets a special price.
//   - Two special prices on one item cannot both apply; the lower one is used.
//   - "buy-get" and offers without a type are ignored here.

const { slotsOf } = require("./happyHourSlots");

const istDate = (moment) => moment.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function shiftDate(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const istMoment = (date, time) => new Date(`${date}T${time}:00+05:30`);

// The most recent run of any of the offer's slots that had started by `moment`, looking at that IST
// day and the day before (enough for a slot that runs past midnight). Returns { start, end } or null.
function latestWindow(offer, moment) {
  const today = istDate(moment);
  let latest = null;

  for (const date of [today, shiftDate(today, -1)]) {
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (date < offer.startDate || date > offer.endDate || !offer.days.includes(weekday)) continue;

    for (const { startTime, endTime } of slotsOf(offer)) {
      const start = istMoment(date, startTime);
      if (start > moment || (latest && start <= latest.start)) continue;

      const endDate = startTime < endTime ? date : shiftDate(date, 1);
      latest = { start, end: istMoment(endDate, endTime) };
    }
  }

  return latest;
}

// The window includes its start and excludes its end. offer.graceMinutes (the property's grace time)
// keeps it running that much longer.
const graceEnd = (offer, window) => new Date(window.end.getTime() + (Number(offer.graceMinutes) || 0) * 60000);

const isRunningAt = (offer, moment) => {
  const window = latestWindow(offer, moment);
  return Boolean(window) && moment < graceEnd(offer, window);
};

// What a line stores for one applied offer. `grace` is set only when the offer applied because of the
// grace time, so reports can show it.
function offerRef(offer, context) {
  const ref = { offerId: String(offer._id), name: offer.name };
  if (!offer.graceMinutes) return ref;
  const exact = { ...offer, graceMinutes: 0 };
  return timingMatches(exact, context) ? ref : { ...ref, grace: true };
}

// context: { addedAt, orderStartedAt, billedAt } (Date objects)
function timingMatches(offer, { addedAt, orderStartedAt, billedAt }) {
  if (offer.timingMode === "bill-time") return Boolean(billedAt) && isRunningAt(offer, billedAt);
  if (!addedAt) return false;
  if (isRunningAt(offer, addedAt)) return true;

  if (offer.timingMode !== "open-table" || !orderStartedAt) return false;
  // The item was added after a run ended: it still counts if the table order began before that end.
  const window = latestWindow(offer, addedAt);
  return Boolean(window) && orderStartedAt < window.end;
}

function targetsLine(offer, line) {
  const menuItemId = String(line.menuItem?._id || line.menuItem || "");
  const sameSize = (entry) =>
    (offer.offerType !== "special-price" && !entry.sizeOnly) || (entry.rateLabel || "") === (line.rateLabel || "");
  const listed = (offer.items || []).find((entry) => String(entry.menuItem) === menuItemId && sameSize(entry)) || null;
  const byCategory = offer.offerType === "percent" && Boolean(line.category) && (offer.categories || []).includes(line.category.toLowerCase());
  return listed || byCategory ? { listed } : null;
}

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

// line: { menuItem, category, unitPrice, selectedUom, rateLabel, isOpenItem } — unitPrice is the
// normal price, and category is the menu item's category slug.
// channel: "dine-in" | "bar" | "take-away" | "delivery" | "event" | a Channel Master key
// Returns null when no offer changes the price, else { regularPrice, unitPrice, offers: [{ offerId, name }] }.
function priceHappyHourLine({ offers = [], line, channel, ...context }) {
  const regularPrice = Number(line?.unitPrice) || 0;
  // An open item is typed by hand and is not a menu item, so no offer can target it.
  if (line?.isOpenItem || !line?.menuItem || regularPrice <= 0) return null;

  const matches = offers
    .filter((offer) => offer.active && ["percent", "special-price"].includes(offer.offerType))
    .filter((offer) => (offer.channels || []).includes(channel))
    .map((offer) => ({ offer, target: targetsLine(offer, line) }))
    .filter(({ offer, target }) => target && timingMatches(offer, context));

  const applied = [];
  let price = regularPrice;

  if (!line.selectedUom) {
    const best = matches
      .filter(({ offer }) => offer.offerType === "special-price")
      .map(({ offer, target }) => ({ offer, value: Number(target.listed?.specialPrice) }))
      .filter(({ value }) => value > 0 && value < price)
      .sort((a, b) => a.value - b.value)[0];

    if (best) {
      price = best.value;
      applied.push(best.offer);
    }
  }

  for (const { offer } of matches) {
    if (offer.offerType !== "percent" || !(offer.percent > 0)) continue;
    price *= 1 - Math.min(offer.percent, 100) / 100;
    applied.push(offer);
  }

  if (!applied.length) return null;

  return {
    regularPrice,
    unitPrice: roundMoney(price),
    offers: applied.map((offer) => offerRef(offer, context)),
  };
}

// The buy-get offer a newly added line qualifies for, or null. When several match, the one that
// gives the largest share free is used. Free units are worked out later (happyHourBuyGet.js).
function findBuyGetOffer({ offers = [], line, channel, ...context }) {
  if (line?.isOpenItem || !line?.menuItem || line.selectedUom || !(Number(line.unitPrice) > 0)) return null;

  const share = (offer) => offer.getQty / (offer.buyQty + offer.getQty);

  return (
    offers
      .filter((offer) => offer.active && offer.offerType === "buy-get" && offer.buyQty >= 1 && offer.getQty >= 1)
      .filter((offer) => (offer.channels || []).includes(channel))
      // Items and categories are matched like % off; a sizeOnly entry still matches only its size.
      .filter((offer) => targetsLine({ ...offer, offerType: "percent" }, line) && timingMatches(offer, context))
      .sort((a, b) => share(b) - share(a))[0] || null
  );
}

module.exports = { priceHappyHourLine, findBuyGetOffer, isRunningAt, latestWindow, offerRef, graceEnd };
