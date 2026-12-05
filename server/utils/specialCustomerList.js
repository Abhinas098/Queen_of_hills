// Filtering, summary and paging of the Special Customers list. Pure. Each customer here carries
// birthdayIn, anniversaryIn (days until, or null) and occasions (specialOffer.occasionStatuses).
// A birthday or anniversary has no year, so a date filter asks whether the day comes round inside it.

const PAGE_SIZE = 50;
const SOON_DAYS = 7;
const SOON_SHOWN = 30;
const DAYS_AHEAD = { today: 0, week: SOON_DAYS, month30: 30 };
const OCCASION_KEYS = ["birthday", "anniversary"];

const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

// Whether { day, month } falls from `from` to `to` (YYYY-MM-DD, both counted).
function inDateRange(value, from, to) {
  if (!value?.day || !isDate(from) || !isDate(to) || from > to) return false;
  // Two years already hold every day of the year.
  const last = Math.min(Number(to.slice(0, 4)), Number(from.slice(0, 4)) + 5);
  for (let year = Number(from.slice(0, 4)); year <= last; year += 1) {
    // 29 February falls on the 28th in other years.
    const day = Math.min(value.day, new Date(Date.UTC(year, value.month, 0)).getUTCDate());
    const date = `${year}-${String(value.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (date >= from && date <= to) return true;
  }
  return false;
}

function dateMatches(customer, occasion, { when, month, from, to }) {
  const value = customer[occasion];
  if (!value?.day) return false;
  if (when === "pick-month") return value.month === Number(month);
  // Until both dates are chosen nothing is filtered out.
  if (when === "range") return !isDate(from) || !isDate(to) ? true : inDateRange(value, from, to);
  if (!(when in DAYS_AHEAD)) return true;
  const away = customer[`${occasion}In`];
  return typeof away === "number" && away <= DAYS_AHEAD[when];
}

function filterCustomers(customers, query = {}) {
  const search = String(query.search || "").trim().toLowerCase();
  const wanted = OCCASION_KEYS.includes(query.occasion) ? [query.occasion] : OCCASION_KEYS;
  const offer = ["available", "used", "no-offer"].includes(query.offer) ? query.offer : "";

  return customers.filter((customer) => {
    if (search && !customer.name.toLowerCase().includes(search) && !customer.phone.includes(search)) return false;
    const matching = wanted.filter((occasion) => dateMatches(customer, occasion, query));
    if (!matching.length) return false;
    // The offer filter looks at the same occasions the other filters chose.
    return !offer || (customer.occasions || []).some((entry) => matching.includes(entry.occasion) && entry.state === offer);
  });
}

// The numbers on the summary cards, over every customer.
function summaryOf(customers) {
  const within = (days) => customers.filter((c) => OCCASION_KEYS.some((o) => typeof c[`${o}In`] === "number" && c[`${o}In`] <= days)).length;
  return {
    total: customers.length,
    today: within(0),
    week: within(SOON_DAYS),
    used: customers.reduce((sum, c) => sum + (c.occasions || []).filter((o) => o.state === "used").length, 0),
    noOffer: customers.filter((c) => (c.occasions || []).some((o) => o.state === "no-offer")).length,
  };
}

// Birthdays and anniversaries from today to SOON_DAYS ahead, nearest first: { list, total }.
function comingUp(customers) {
  const all = customers
    .flatMap((c) =>
      OCCASION_KEYS.filter((o) => typeof c[`${o}In`] === "number" && c[`${o}In`] <= SOON_DAYS).map((occasion) => ({
        customerId: String(c._id), name: c.name, occasion, days: c[`${occasion}In`], date: c[occasion],
      }))
    )
    .sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  return { list: all.slice(0, SOON_SHOWN), total: all.length };
}

// One page of at most PAGE_SIZE. A page past the end gives the last one.
function pageOf(customers, requested) {
  const pages = Math.max(1, Math.ceil(customers.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(requested)) || 1));
  return { items: customers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), page, pages, total: customers.length, pageSize: PAGE_SIZE };
}

module.exports = { PAGE_SIZE, inDateRange, filterCustomers, summaryOf, comingUp, pageOf };
