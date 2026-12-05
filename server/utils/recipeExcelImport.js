// Recipe Excel Import: one sheet per menu item. Checks the sheets and works out each item's
// Portion Control ingredients. Nothing here touches the database. A sheet with a mistake is left out;
// the others can still be imported.
const MAX_SHEETS = 500;
const MAX_LINES = 100;

const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim().replace(/\s+/g, " ") : "");
const key = (value) => text(value).toLowerCase();
const compact = (value) => key(value).replace(/[^a-z0-9]/g, "");
const round6 = (value) => Math.round(value * 1e6) / 1e6;

// Spellings that mean one unit. The results are units the stock ledger knows how to add up.
const UNIT_ALIASES = { kg: "KG", kgs: "KG", gm: "GM", g: "GM", gms: "GM", l: "L", lt: "L", ltr: "L", lit: "L", litre: "L", ml: "ML", pcs: "PCS", pc: "PCS", pic: "PCS", nos: "PCS", no: "PCS", btl: "BTL", scoop: "SCOOP" };
const FAMILY = { KG: "weight", GM: "weight", L: "volume", ML: "volume" };
const unitOf = (value) => UNIT_ALIASES[key(value)] || "";

function numberOf(value) {
  const raw = text(value).replace(/,/g, "");
  if (!raw) return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number : NaN;
}

function planSheet(sheet, { itemsByName, stockByName }) {
  const errors = [];
  const warnings = [];
  const sheetName = text(sheet.sheet);
  const name = text(sheet.itemName);
  if (!name) errors.push("Item Name is empty");
  // A sheet tab holds 31 characters, so a longer item name is cut there.
  else if (compact(name) !== compact(sheetName) && !(sheetName.length >= 28 && compact(name).startsWith(compact(sheetName)))) {
    errors.push(`The sheet is "${sheetName}" but the Item Name inside is "${name}". Make them the same`);
  }

  const item = name ? itemsByName.get(key(name)) : undefined;
  if (name && !item) errors.push("There is no menu item with this name");
  if (item?.isCombo) errors.push("A combo has no recipe of its own");

  let portions = numberOf(sheet.portions);
  if (portions === null) {
    portions = 1;
    warnings.push("No. Portions is empty, so 1 is used");
  } else if (!(portions > 0)) errors.push("No. Portions must be a number above 0");

  const lines = Array.isArray(sheet.lines) ? sheet.lines : [];
  if (!lines.length) errors.push("The sheet has no ingredient");
  if (lines.length > MAX_LINES) errors.push(`At most ${MAX_LINES} ingredient lines in a sheet`);

  const ingredients = new Map();
  const missing = [];
  for (const line of lines.slice(0, MAX_LINES)) {
    const at = `Row ${Number(line.row) || "?"}:`;
    const ingredient = text(line.name);
    const unit = unitOf(line.unit);
    const quantity = numberOf(line.quantity);
    const rate = numberOf(line.rate);
    const wastage = numberOf(line.wastage);
    if (!ingredient) {
      errors.push(`${at} the ingredient name is empty`);
      continue;
    }
    const stock = stockByName.get(key(ingredient));
    if (!stock) {
      errors.push(`${at} "${ingredient}" is not in the Stock Item Master`);
      missing.push({ name: ingredient, unit });
    }
    if (!unit) errors.push(`${at} unit "${text(line.unit)}" is not known. Use KG, GM, L, ML, PCS, BTL or SCOOP`);
    const stockUnit = stock ? unitOf(stock.unit) || text(stock.unit).toUpperCase() : "";
    if (unit && stockUnit && (FAMILY[unit] || unit) !== (FAMILY[stockUnit] || stockUnit)) {
      errors.push(`${at} "${ingredient}" is in ${unit} but its stock item is in ${stockUnit}`);
    }
    if (!(quantity > 0)) errors.push(`${at} quantity of "${ingredient}" must be a number above 0`);
    if (rate !== null && !(rate >= 0)) errors.push(`${at} Purchase Rate must be a number`);
    if (wastage !== null && !(wastage >= 0 && wastage < 100)) errors.push(`${at} Wastage % must be from 0 to 99`);
    if (!stock || !unit || !(quantity > 0)) continue;

    const entry = { name: stock.name, unit, netQty: round6(quantity / (portions > 0 ? portions : 1)), wastagePercent: wastage || 0, purchaseRate: rate || 0 };
    const earlier = ingredients.get(key(stock.name));
    if (!earlier) ingredients.set(key(stock.name), entry);
    else if (earlier.unit !== unit) errors.push(`${at} "${ingredient}" is written twice with different units`);
    else {
      earlier.netQty = round6(earlier.netQty + entry.netQty);
      warnings.push(`"${ingredient}" is written more than once, so the quantities are added`);
    }
  }

  return { sheet: sheetName, name, itemId: item?._id || null, hasRecipe: Boolean(item?.portionControl?.ingredients?.length), ingredients: [...ingredients.values()], missing, errors, warnings };
}

// `sheets`: [{ sheet, itemName, portions, lines: [{ row, name, unit, quantity, rate, wastage }] }].
// status: "new" | "update" | "exists" (has a recipe, update is off) | "error".
function planRecipes(sheets, { menuItems = [], stockItems = [], updateExisting = false } = {}) {
  const byName = (list) => new Map(list.map((entry) => [key(entry.name), entry]));
  const context = { itemsByName: byName(menuItems), stockByName: byName(stockItems) };
  const items = sheets.map((sheet) => planSheet(sheet, context));

  const used = new Map();
  for (const item of items) if (item.itemId) used.set(String(item.itemId), [...(used.get(String(item.itemId)) || []), item]);
  for (const same of used.values()) {
    if (same.length > 1) for (const item of same) item.errors.push(`More than one sheet is for this item: ${same.map((s) => s.sheet).join(", ")}`);
  }

  return items.map((item) => ({
    ...item,
    status: item.errors.length ? "error" : !item.hasRecipe ? "new" : updateExisting ? "update" : "exists",
  }));
}

module.exports = { MAX_SHEETS, planRecipes, unitOf };
