// Birthday and anniversary WhatsApp greetings: who gets one today and what it says. Pure.
const { OCCASIONS, daysUntil, validOffer } = require("./specialOffer");

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_MESSAGE = 700;
const PLACEHOLDERS = ["name", "property", "offer", "date", "validity"];

const DEFAULT_MESSAGES = {
  birthday: "Happy Birthday, {name}! {property} wishes you a wonderful day. Enjoy {offer} on your bill {validity}.",
  anniversary: "Happy Anniversary, {name}! Warm wishes from {property}. Enjoy {offer} on your bill {validity}.",
};

const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));

const addDays = (isoDate, days) => new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const showDate = (isoDate) =>
  new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

const offerWords = (offer) => (offer.type === "percent" ? `${offer.value}% off` : `Rs.${offer.value} off`);

// The discount this customer would get for the occasion; null when there is none to announce.
function offerOf(customer, rule) {
  if (validOffer(customer.offer)) return customer.offer;
  return rule?.enabled && validOffer(rule) ? rule : null;
}

// The values of the placeholders for one greeting. `occasionDate` is the day itself (YYYY-MM-DD).
function messageValues({ name, property, offer, rule, occasionDate }) {
  const range = rule?.window === "range" && (Number(rule.daysBefore) || Number(rule.daysAfter));
  const validity = range
    ? `from ${showDate(addDays(occasionDate, -(Number(rule.daysBefore) || 0)))} to ${showDate(addDays(occasionDate, Number(rule.daysAfter) || 0))}`
    : `on ${showDate(occasionDate)}`;
  return { name, property, offer: offerWords(offer), date: showDate(occasionDate), validity };
}

// An unknown {word} is left as typed.
const fillMessage = (template, values) =>
  String(template || "").replace(/\{(\w+)\}/g, (match, key) => (PLACEHOLDERS.includes(key) ? values[key] : match));

// The greetings to send on `today`: customers who agreed to WhatsApp, whose day is exactly
// whatsapp.daysBefore away, with an offer, not yet sent this year and not already tried today.
function dueGreetings(customers, settings, today) {
  const daysBefore = Number(settings?.whatsapp?.daysBefore) || 0;
  const occasionDate = addDays(today, daysBefore);
  const year = Number(occasionDate.slice(0, 4));

  return customers.flatMap((customer) =>
    Object.keys(OCCASIONS).flatMap((occasion) => {
      if (!customer.whatsappOptIn || daysUntil(customer[occasion], today) !== daysBefore) return [];
      const rule = settings?.[occasion];
      const offer = offerOf(customer, rule);
      const sent = customer.greetings?.[occasion];
      if (!offer || sent?.year === year || sent?.triedOn === today) return [];
      return [{ customer, occasion, year, offer, rule, occasionDate }];
    })
  );
}

module.exports = { MAX_MESSAGE, DEFAULT_MESSAGES, isTime, addDays, offerOf, messageValues, fillMessage, dueGreetings };
