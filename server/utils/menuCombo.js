// A combo is a menu item with one price that is made of other menu items (Tenant.comboEnabled).
// It is taxed as one line, so it may not hold liquor or bar items, which are taxed differently.
const mongoose = require("mongoose");
const MenuItem = require("../models/MenuItem");

// The same test billing uses to tax a line as bar (ProcessPaymentDialog isBarItem).
const isBarCategory = (category) => String(category || "").toLowerCase().includes("bar");

// Cleans the submitted list: one entry per item and size, with a whole quantity of 1 or more.
function readComboItems(raw) {
  const entries = new Map();
  for (const row of Array.isArray(raw) ? raw : []) {
    const menuItem = String(row?.menuItem?._id || row?.menuItem || "");
    const quantity = Number(row?.quantity);
    if (!mongoose.Types.ObjectId.isValid(menuItem) || !Number.isInteger(quantity) || quantity < 1) {
      return { error: "Each combo item needs an item and a whole quantity of 1 or more" };
    }

    const rateLabel = String(row.rateLabel || "").trim();
    const key = `${menuItem}|${rateLabel}`;
    const entry = entries.get(key) || { menuItem, quantity: 0, ...(rateLabel && { rateLabel }) };
    entry.quantity += quantity;
    entries.set(key, entry);
  }
  return { comboItems: [...entries.values()] };
}

// Returns { comboItems, dietaryType } ready to save, or { error }.
async function checkCombo(raw, { selfId, category } = {}) {
  const { comboItems, error } = readComboItems(raw);
  if (error) return { error };
  if (comboItems.reduce((sum, item) => sum + item.quantity, 0) < 2) return { error: "A combo needs at least 2 units" };
  if (isBarCategory(category)) return { error: "A combo cannot be in a bar category" };

  const found = await MenuItem.find({ _id: { $in: comboItems.map((item) => item.menuItem) }, isActive: true })
    .populate("rateOptions.category", "name")
    .populate("stockGroup", "taxType");
  const byId = new Map(found.map((item) => [String(item._id), item]));

  for (const entry of comboItems) {
    const item = byId.get(entry.menuItem);
    if (!item) return { error: "A combo item is no longer on the menu" };
    if (selfId && entry.menuItem === String(selfId)) return { error: "A combo cannot contain itself" };
    if (item.isCombo) return { error: `${item.name} is a combo, and a combo cannot contain another combo` };
    if (item.isLiquor || item.stockGroup?.taxType === "VAT" || isBarCategory(item.category)) {
      return { error: `${item.name} is a bar or liquor item, which cannot be part of a combo` };
    }
    if (entry.rateLabel && !(item.rateOptions || []).some((option) => option.category?.name === entry.rateLabel)) {
      return { error: `${item.name} has no "${entry.rateLabel}" size` };
    }
  }

  // Veg only when every part is veg, so a combo can never be wrongly marked veg.
  const allVeg = comboItems.every((entry) => byId.get(entry.menuItem).dietaryType === "veg");
  return { comboItems, dietaryType: allVeg ? "veg" : "non-veg" };
}

module.exports = { checkCombo, readComboItems };
