// A Print Station can own menu categories. The station is then saved on each item of those
// categories (MenuItem.kotStation), so KOT printing and stock consumption keep reading the item.
const MenuItem = require("../models/MenuItem");
const PrintStation = require("../models/PrintStation");
const ErrorHandler = require("../middlewares/errorHandler");

const idOf = (value) => String(value?._id || value || "");

// Category slugs as stored on MenuItem.category, without blanks or repeats.
const cleanCategories = (list) =>
  [...new Set((Array.isArray(list) ? list : []).map((entry) => String(entry || "").trim().toLowerCase()).filter(Boolean))];

// A category belongs to one station only.
async function assertCategoriesFree(categories, stationId) {
  if (!categories.length) return;
  const stations = await PrintStation.find({ active: true, categories: { $in: categories } }).select("name categories").lean();
  const other = stations.find((station) => idOf(station) !== idOf(stationId));
  if (!other) return;
  const taken = categories.filter((category) => other.categories.includes(category)).join(", ");
  throw new ErrorHandler(`Category "${taken}" is already in the print station "${other.name}"`, 400);
}

// Items of a newly added category move to the station. Items of a removed category go back to the
// no station, unless someone has since given them another station.
async function applyStationCategories(stationId, previous = [], next = []) {
  const added = next.filter((category) => !previous.includes(category));
  const removed = previous.filter((category) => !next.includes(category));
  if (removed.length) {
    await MenuItem.updateMany({ category: { $in: removed }, kotStation: stationId }, { kotStation: null });
  }
  if (added.length) {
    await MenuItem.updateMany({ category: { $in: added }, isActive: true }, { kotStation: stationId });
  }
}

// category slug -> station id
async function stationByCategory() {
  const stations = await PrintStation.find({ active: true }).select("categories").lean();
  return new Map(stations.flatMap((station) => (station.categories || []).map((category) => [category, station._id])));
}

// The station for an item whose category is being changed, or undefined to leave it alone. A station
// picked by hand in the same save wins.
function stationAfterMove({ map, current, nextCategory, submitted }) {
  if (!nextCategory || nextCategory === current.category) return undefined;
  const before = idOf(current.kotStation);
  if (submitted !== undefined && idOf(submitted) !== before) return undefined;
  const target = map.get(nextCategory);
  if (target) return target;
  // The station came from the old category, so it does not follow the item.
  return before && before === idOf(map.get(current.category)) ? null : undefined;
}

module.exports = { cleanCategories, assertCategoriesFree, applyStationCategories, stationByCategory, stationAfterMove };
