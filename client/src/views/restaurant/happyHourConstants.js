export const GRADIENT = 'linear-gradient(135deg, #6D28D9 0%, #4C1D95 100%)';
// Order type keys that may not be rows in Channel Master are listed here; Channel Master adds the rest.
export const BASE_CHANNELS = [
  { key: 'dine-in', name: 'Dine In' },
  { key: 'bar', name: 'Bar' },
  { key: 'take-away', name: 'Take Away' },
  { key: 'delivery', name: 'Delivery' }
];
export const OFFER_TYPES = [
  { value: 'percent', label: '% Off' },
  { value: 'special-price', label: 'Special Price' },
  { value: 'buy-get', label: 'Buy X Get Y' }
];
export const TIMING_HELP = {
  kot: 'Both off: an item gets the offer only if it is added to a KOT within the offer time.',
  'open-table': 'If the table order starts before the offer ends, items added later also get the offer.',
  'bill-time': 'The offer applies only if the bill is made within the offer time, whenever the items were added.'
};
// Offers saved before multiple time slots have only startTime/endTime (same rule as the server).
export function slotsOf(offer) {
  if (offer?.timeSlots?.length) return offer.timeSlots;
  return offer?.startTime && offer?.endTime ? [{ startTime: offer.startTime, endTime: offer.endTime }] : [];
}

const toMinutes = (time) => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

// A slot as clock ranges within one day; one that runs past midnight is two ranges.
function dayRanges({ startTime, endTime }) {
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  return start < end
    ? [[start, end]]
    : [
        [start, 24 * 60],
        [0, end]
      ];
}

const overlaps = (a, b) => dayRanges(a).some(([s1, e1]) => dayRanges(b).some(([s2, e2]) => s1 < e2 && s2 < e1));

// The first problem with the time slots, or "". The server checks the same rules.
export function findSlotProblem(slots) {
  if (slots.some((slot) => !slot.startTime || !slot.endTime)) return 'Select a start and end time for every slot';
  if (slots.some((slot) => slot.startTime === slot.endTime)) return 'Start time and end time cannot be the same';
  if (slots.some((slot, i) => slots.slice(i + 1).some((other) => overlaps(slot, other)))) return 'Time slots cannot overlap';
  return '';
}

// A special price is set per size, so each size of an item is its own choice. rateLabel "" is the
// normal price.
export const variantKey = (menuItemId, rateLabel) => `${menuItemId}|${rateLabel || ''}`;

export function variantsOf(menuItems) {
  return menuItems.flatMap((item) => {
    const normal = { key: variantKey(item._id), name: item.name, price: item.price, categoryLabel: item.categoryLabel };
    const sizes = (item.rateOptions || [])
      .filter((option) => option.category?.name)
      .map((option) => ({
        key: variantKey(item._id, option.category.name),
        name: `${item.name} — ${option.category.name}`,
        price: option.price,
        categoryLabel: item.categoryLabel
      }));
    return [normal, ...sizes];
  });
}

// A % Off or Buy X Get Y item key is "id" for every size, or "id|rateLabel" for one size ("id|" is the
// normal price).
export const itemIdOf = (key) => key.split('|')[0];

export const sizeKeyOf = (entry) => (entry.sizeOnly ? variantKey(entry.menuItem, entry.rateLabel) : String(entry.menuItem));

export function sizeEntryOf(key) {
  const separator = key.indexOf('|');
  if (separator < 0) return { menuItem: key };
  const rateLabel = key.slice(separator + 1);
  return { menuItem: key.slice(0, separator), sizeOnly: true, ...(rateLabel && { rateLabel }) };
}

// One choice for each size of an item; an item without sizes is a single choice.
export function sizeChoicesOf(menuItems) {
  return menuItems.flatMap((item) => {
    const variants = variantsOf([item]);
    if (variants.length === 1) return [{ ...variants[0], key: item._id }];
    return variants.map((v, index) => (index === 0 ? { ...v, name: `${v.name} — Regular` } : v));
  });
}

// The offer types an offer runs together. Offers saved with a single type count it as their one
// rule (same rule as the server).
export function rulesOf(offer) {
  if (offer?.rules?.length) return offer.rules;
  return offer?.offerType ? [offer] : [];
}

// One Buy X Get Y group of the offer form. `id` only tells the groups apart on screen.
let groupCount = 0;
export const newBuyGroup = (rule) => {
  groupCount += 1;
  return {
    id: `group-${groupCount}`,
    buyQty: String(rule?.buyQty ?? 1),
    getQty: String(rule?.getQty ?? 1),
    categories: rule?.categories || [],
    itemIds: (rule?.items || []).map(sizeKeyOf)
  };
};

// The Time Rules the Super Admin left on. Mirrors server/utils/happyHourTimeRules.js.
export function timingModesFor(printConfig) {
  const allowed = [
    ['kot', 'happyHourRuleOrderTimeEnabled'],
    ['open-table', 'happyHourRuleOpenTableEnabled'],
    ['bill-time', 'happyHourRuleBillTimeEnabled']
  ]
    .filter(([, name]) => printConfig?.[name] !== false)
    .map(([mode]) => mode);
  return allowed.length ? allowed : ['kot'];
}

// Index matches the server's day numbers: 0 = Sunday
export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
