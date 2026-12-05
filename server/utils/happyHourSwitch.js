// "Happy Hour off for this order": takes every offer off a list of order lines. Pure.
const { happyHourFields } = require("./happyHourLine");

const plain = (item) => (typeof item?.toObject === "function" ? item.toObject() : { ...item });

// Lines that are now the same sale. The screens find a normal line by item, so two of them would
// both change together. Cancelled and open-item lines are left as they are.
const mergeKey = (line) =>
  line.status === "cancelled" || line.isOpenItem
    ? null
    : JSON.stringify([line.itemId, line.selectedUom || "", line.rateLabel || "", Number(line.unitPrice), line.notes || ""]);

// shouldStrip(line) limits it to some of the offer lines; the others stay as they are.
function removeHappyHour(items = [], shouldStrip = () => true) {
  const result = [];
  const byKey = new Map();

  for (const item of items) {
    if (!shouldStrip(item)) {
      const kept = plain(item);
      result.push(kept);
      if (!kept.happyHourOffers?.length && mergeKey(kept)) byKey.set(mergeKey(kept), kept);
      continue;
    }
    const { happyHourOffers, regularPrice, happyHourBuyGet, happyHourBill, ...rest } = plain(item);
    const normalPrice = Number(happyHourFields(item).regularPrice);
    const line = normalPrice > 0 ? { ...rest, unitPrice: normalPrice } : rest;

    const key = mergeKey(line);
    const twin = key && byKey.get(key);
    if (twin) {
      twin.quantity = Math.round((Number(twin.quantity) + Number(line.quantity)) * 1000) / 1000;
      twin.sentQuantity = Math.round(((Number(twin.sentQuantity) || 0) + (Number(line.sentQuantity) || 0)) * 1000) / 1000;
    } else {
      result.push(line);
      if (key) byKey.set(key, line);
    }
  }

  return result;
}

// Takes back only what was given because of grace time.
const removeGrace = (items) => removeHappyHour(items, (item) => Array.from(item.happyHourOffers || []).some((o) => o.grace));

module.exports = { removeHappyHour, removeGrace };
