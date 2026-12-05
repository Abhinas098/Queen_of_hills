// Birthday and anniversary offers: who can get which discount on a given day. Pure.
const OCCASIONS = { birthday: "Birthday", anniversary: "Anniversary" };
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_WINDOW_DAYS = 60;

// The name of a bill's discount line. Mirrors discountTitle() in the client's tables/utils.js.
const discountTitle = ({ specialOffer, discountType } = {}) => {
  if (OCCASIONS[specialOffer?.occasion]) return `${OCCASIONS[specialOffer.occasion]} Offer`;
  return discountType === "staff" ? "Staff Discount" : "Discount";
};

// Phones are compared by their last 10 digits, so "+91 98765 43210" and "9876543210" are one.
const normalizePhone = (value) => String(value || "").replace(/\D/g, "").slice(-10);

// A date without a year. 29 February is allowed.
const isDayMonth = (value) => {
  const day = Number(value?.day);
  const month = Number(value?.month);
  return Number.isInteger(day) && Number.isInteger(month) && month >= 1 && month <= 12
    && day >= 1 && day <= new Date(Date.UTC(2024, month, 0)).getUTCDate();
};

// The date of a day and month in one year; 29 February falls on the 28th in other years.
const dateIn = (year, { day, month }) => {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Date.UTC(year, month - 1, Math.min(day, last));
};

const toTime = (isoDate) => Date.parse(`${isoDate}T00:00:00Z`);

// The occurrence whose window holds `today` (YYYY-MM-DD): { year, daysAway } or null. daysAway is
// negative once the day has passed. The neighbouring years cover windows across New Year.
function occurrenceFor(dayMonth, today, daysBefore, daysAfter) {
  if (!isDayMonth(dayMonth)) return null;
  const now = toTime(today);
  const thisYear = Number(today.slice(0, 4));
  for (const year of [thisYear - 1, thisYear, thisYear + 1]) {
    const daysAway = Math.round((dateIn(year, dayMonth) - now) / DAY_MS);
    if (daysAway <= daysBefore && -daysAway <= daysAfter) return { year, daysAway };
  }
  return null;
}

// Days from today to the next time the day comes round (0 = today).
function daysUntil(dayMonth, today) {
  if (!isDayMonth(dayMonth)) return null;
  const now = toTime(today);
  const year = Number(today.slice(0, 4));
  const next = dateIn(year, dayMonth) >= now ? dateIn(year, dayMonth) : dateIn(year + 1, dayMonth);
  return Math.round((next - now) / DAY_MS);
}

const validOffer = (offer) =>
  Boolean(offer) && ["percent", "flat"].includes(offer.type) && Number(offer.value) > 0
  && (offer.type !== "percent" || Number(offer.value) <= 100);

// The offers a customer can have today, before looking at whether they were used. A customer's own
// offer replaces the common one; when the day counts always comes from the settings.
function offersFor(customer, settings, today) {
  return Object.keys(OCCASIONS).flatMap((occasion) => {
    const rule = settings?.[occasion] || {};
    const own = validOffer(customer?.offer) ? customer.offer : null;
    const offer = own || (rule.enabled && validOffer(rule) ? rule : null);
    if (!offer) return [];
    const range = rule.window === "range";
    const found = occurrenceFor(customer?.[occasion], today, range ? Number(rule.daysBefore) || 0 : 0, range ? Number(rule.daysAfter) || 0 : 0);
    if (!found) return [];
    return [{ occasion, label: `${OCCASIONS[occasion]} Offer`, type: offer.type, value: Number(offer.value), ...found }];
  });
}

// Where each of the customer's occasions stands today, whether or not an offer can be had.
// `usedBills` are this customer's bills that used an offer. state: "available", "used" (this year),
// "not-now" (the day is not near enough) or "no-offer" (no offer is set for the occasion).
function occasionStatuses(customer, settings, today, usedBills = []) {
  const open = offersFor(customer, settings, today);
  return Object.keys(OCCASIONS).flatMap((occasion) => {
    if (!isDayMonth(customer?.[occasion])) return [];
    const rule = settings?.[occasion] || {};
    const offer = validOffer(customer.offer) ? customer.offer : rule.enabled && validOffer(rule) ? rule : null;
    const now = open.find((entry) => entry.occasion === occasion);
    const year = now ? now.year : Number(today.slice(0, 4));
    const bill = usedBills.find((b) => b.specialOffer?.occasion === occasion && b.specialOffer.year === year);
    let state = now ? "available" : "not-now";
    if (!offer) state = "no-offer";
    if (bill) state = "used";
    return [{
      occasion,
      state,
      date: { day: customer[occasion].day, month: customer[occasion].month },
      ...(offer && { offer: { type: offer.type, value: Number(offer.value) } }),
      ...(bill && { usedBillNo: bill.billNo || "", usedOn: bill.businessDate || "" }),
    }];
  });
}

// The most the offer takes off an amount.
const offerAmount = (offer, gross) => {
  const raw = offer.type === "percent" ? (gross * offer.value) / 100 : offer.value;
  return Math.min(Math.round(raw * 100) / 100, gross);
};

module.exports = { occasionStatuses, discountTitle, OCCASIONS, MAX_WINDOW_DAYS, normalizePhone, isDayMonth, occurrenceFor, daysUntil, validOffer, offersFor, offerAmount };
