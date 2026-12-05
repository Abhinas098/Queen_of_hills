// Menu Excel Import: checks the sheet rows and works out what would be added. No database access;
// the preview and the import both use these, so they always agree.

const MAX_ROWS = 2000;
// Each item is saved one by one, so a larger file could outlast the web server's request timeout.
const MAX_ITEMS = 500;
const MAX_PRICE = 10000000;
const MAX_BOTTLE_ML = 10000;

const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim().replace(/\s+/g, " ") : "");
const key = (value) => text(value).toLowerCase();
const slugOf = (value) =>
  key(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// "1,200" and "220.50" are prices; "Rs 220" and "220/-" are not.
function readPrice(value) {
  const raw = text(value).replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const price = Number(raw);
  return price > 0 && price <= MAX_PRICE ? price : null;
}

// The first spelling of a name wins, so "Whisky" and "whisky" do not become two buttons.
function spellings(existing = []) {
  const known = new Map();
  for (const name of existing) if (text(name) && !known.has(key(name))) known.set(key(name), text(name));
  return (name) => {
    if (!known.has(key(name))) known.set(key(name), text(name));
    return known.get(key(name));
  };
}

function takenBy(menuItems = []) {
  const names = new Map();
  const slugs = new Map();
  for (const item of menuItems) {
    names.set(key(item.name), item);
    if (item.slug) slugs.set(item.slug, item);
  }
  return (name) => names.get(key(name)) || (slugOf(name) ? slugs.get(slugOf(name)) : undefined);
}

const EXISTS = "Already on the menu, so it is skipped";
const WAS_DELETED = "An item with this name was deleted earlier. A new item will be added";

// A deleted item stays in the database for old bills; its name can be imported again.
function splitMenu(menuItems) {
  return {
    live: menuItems.filter((item) => item.isActive !== false),
    deleted: menuItems.filter((item) => item.isActive === false),
  };
}

function lengthProblems(entries) {
  return entries.filter(([, value, max]) => value.length > max).map(([label, , max]) => `${label} is longer than ${max} characters`);
}

const result = (item) => ({
  ...item,
  status: item.errors.length ? "error" : !item.exists ? "new" : item.changes?.length ? "update" : "exists",
});

// The Stock Group cell names an active group that already exists; the import never creates one.
function readStockGroup(value, stockGroups) {
  const name = text(value);
  if (!name) return {};
  const found = stockGroups.filter((group) => key(group.name) === key(name));
  if (!found.length) return { error: `Stock Group "${name}" does not exist. Create it first` };
  if (found.length > 1) return { error: `There is more than one Stock Group named "${name}". Rename or delete one` };
  return { group: found[0] };
}

const groupChanges = (taken, group) => (group && String(taken.stockGroup || "") !== String(group._id) ? ["Stock Group"] : []);

// What an existing food item gets from its row. An empty optional cell changes nothing.
function foodChanges(taken, row, group) {
  const changes = groupChanges(taken, group);
  // With Rate Options the selling price comes from the rates, so the sheet does not change it.
  if (!taken.rateOptions?.length && row.price !== taken.price) changes.push("Price");
  if (key(row.category) !== key(taken.categoryLabel)) changes.push("Category");
  if (key(row.subCategory) !== key(taken.subCategory)) changes.push("Sub Category");
  if (row.dietGiven && row.dietaryType !== taken.dietaryType) changes.push("Veg/Non-Veg");
  if (row.shortName && row.shortName !== text(taken.shortName)) changes.push("Short Name");
  if (row.hsn && row.hsn !== text(taken.hsn)) changes.push("HSN");
  return changes;
}

const updateNote = (changes) => (changes.length ? `Will be updated: ${changes.join(", ")}` : "Already up to date, so it is skipped");

function planFood(rows, { menuItems: allItems = [], stockGroups = [], updateExisting = false } = {}) {
  const { live: menuItems, deleted } = splitMenu(allItems);
  const findTaken = takenBy(menuItems);
  const findDeleted = takenBy(deleted);
  const categoryName = spellings(menuItems.map((item) => item.categoryLabel));
  const subName = spellings(menuItems.map((item) => item.subCategory));
  const seen = new Map();

  return rows.map((raw) => {
    const errors = [];
    const warnings = [];
    const name = text(raw.name);
    const category = text(raw.category);
    const subCategory = text(raw.subCategory);
    const price = readPrice(raw.price);
    const diet = key(raw.dietaryType).replace(/[\s_]+/g, "-");
    const dietaryType = diet === "" || diet === "veg" ? "veg" : ["non-veg", "nonveg"].includes(diet) ? "non-veg" : null;
    const shortName = text(raw.shortName);
    const hsn = text(raw.hsn);

    if (!name) errors.push("Item Name is empty");
    if (!category) errors.push("Category is empty");
    if (!subCategory) errors.push("Sub Category is empty");
    if (price === null) errors.push("Price must be a number above 0");
    if (!dietaryType) errors.push("Veg/Non-Veg must be veg or non-veg");
    errors.push(
      ...lengthProblems([
        ["Item Name", name, 120],
        ["Category", category, 60],
        ["Sub Category", subCategory, 80],
      ])
    );

    // The same name, or names that differ only in spaces and symbols, would be one menu item.
    const identity = slugOf(name) || key(name);
    if (name) {
      if (seen.has(identity)) errors.push(`Same item name as row ${seen.get(identity)}`);
      else seen.set(identity, raw.row);
    }
    // The bill taxes any category containing "bar" as a bar item.
    if (/bar/i.test(category)) warnings.push('The category contains "bar", so the bill will tax this as a bar item');

    const stockGroup = readStockGroup(raw.stockGroup, stockGroups);
    if (stockGroup.error) errors.push(stockGroup.error);

    const taken = name ? findTaken(name) : undefined;
    const changes =
      taken && updateExisting && !errors.length
        ? foodChanges(taken, { price, category, subCategory, dietaryType, dietGiven: diet !== "", shortName, hsn }, stockGroup.group)
        : [];
    if (taken) warnings.push(updateExisting ? updateNote(changes) : EXISTS);
    else if (name && findDeleted(name)) warnings.push(WAS_DELETED);

    return result({
      stockGroupId: stockGroup.group?._id || null,
      stockGroupName: stockGroup.group?.name || "",
      existingId: taken?._id || null,
      changes,
      rows: [raw.row],
      name,
      categoryLabel: errors.length ? category : categoryName(category),
      subCategory: errors.length ? subCategory : subName(subCategory),
      price,
      dietaryType,
      shortName,
      hsn,
      exists: !!taken,
      errors,
      warnings,
    });
  });
}

// What one sale takes, from the Sale Size cell. `name` is the rate name used on the menu and the bill.
function readSize(value, bottleSizeMl) {
  const size = text(value);
  if (!size) return { error: "Sale Size is empty" };
  if (/^(full|full ?bottle|full ?btl|bottle|btl)$/i.test(size)) return { name: "Full Bottle", use: "bottle", qty: 1 };
  const ml = size.match(/^(\d+(?:\.\d+)?) ?(ml)?$/i);
  if (!ml || !(Number(ml[1]) > 0)) return { error: `Sale Size "${size}" must be like 30 ML or Full Bottle` };
  const qty = Number(ml[1]);
  if (bottleSizeMl && qty > bottleSizeMl) return { error: `${qty} ML is more than the ${bottleSizeMl} ML bottle` };
  // A sale of the whole bottle takes one sealed bottle.
  return qty === bottleSizeMl ? { name: `${qty} ml`, use: "bottle", qty: 1 } : { name: `${qty} ml`, use: "ml", qty };
}

const sizeKey = (name) => key(name).replace(/\s+/g, "");

// One row per sale size. Rows with the same Item Name make one menu item.
function planBar(rows, { menuItems: allItems = [], barItems = [], stockGroups = [], updateExisting = false } = {}) {
  const { live: menuItems, deleted } = splitMenu(allItems);
  const findTaken = takenBy(menuItems);
  const findDeleted = takenBy(deleted);
  const subName = spellings(menuItems.filter((item) => /bar/i.test(item.categoryLabel || "")).map((item) => item.subCategory));
  const groups = new Map();
  for (const raw of rows) {
    const identity = slugOf(raw.name) || key(raw.name) || `row-${raw.row}`;
    if (!groups.has(identity)) groups.set(identity, []);
    groups.get(identity).push(raw);
  }

  return [...groups.values()].map((group) => {
    const errors = [];
    const warnings = [];
    const first = group[0];
    const name = text(first.name);
    const subCategory = text(first.subCategory);
    const bottle = Number(text(first.bottleSizeMl).replace(/ ?ml$/i, ""));
    const bottleOk = Number.isInteger(bottle) && bottle >= 1 && bottle <= MAX_BOTTLE_ML;
    const rates = [];

    if (!name) errors.push(`Row ${first.row}: Item Name is empty`);
    if (!subCategory) errors.push(`Row ${first.row}: Sub Category is empty`);
    if (!bottleOk) errors.push(`Row ${first.row}: Bottle Size (ML) must be a whole number from 1 to ${MAX_BOTTLE_ML}`);
    errors.push(
      ...lengthProblems([
        ["Item Name", name, 120],
        ["Sub Category", subCategory, 60],
      ])
    );

    for (const raw of group) {
      const at = `Row ${raw.row}:`;
      if (key(raw.subCategory) !== key(subCategory)) errors.push(`${at} Sub Category differs from row ${first.row}`);
      if (Number(text(raw.bottleSizeMl).replace(/ ?ml$/i, "")) !== bottle && bottleOk) {
        errors.push(`${at} Bottle Size differs from row ${first.row}. For another bottle size use another Item Name`);
      }
      const size = readSize(raw.saleSize, bottleOk ? bottle : 0);
      const price = readPrice(raw.price);
      if (size.error) errors.push(`${at} ${size.error}`);
      if (price === null) errors.push(`${at} Price must be a number above 0`);
      if (size.error || price === null) continue;
      // "Full Bottle" and the bottle's own ML are the same sale.
      const clash = rates.find((rate) => sizeKey(rate.name) === sizeKey(size.name) || (rate.use === "bottle" && size.use === "bottle"));
      if (clash) errors.push(`${at} the same sale size as row ${clash.row}`);
      else rates.push({ ...size, price, row: raw.row });
    }

    // One item has one Stock Group; it may be written on any of its rows.
    const groupNames = [...new Set(group.map((raw) => key(raw.stockGroup)).filter(Boolean))];
    if (groupNames.length > 1) errors.push(`Row ${first.row}: the rows of this item name different Stock Groups`);
    const stockGroup = readStockGroup(group.find((raw) => key(raw.stockGroup))?.stockGroup, stockGroups);
    if (stockGroup.error) errors.push(stockGroup.error);

    const taken = name ? findTaken(name) : undefined;
    // An existing bar item gets only its Stock Group; its sizes, prices and stock links stay.
    const changes = taken && updateExisting && !errors.length ? groupChanges(taken, stockGroup.group) : [];
    if (taken) warnings.push(updateExisting ? updateNote(changes) : EXISTS);
    else if (name && findDeleted(name)) warnings.push(WAS_DELETED);

    const stock = barItems.find((item) => key(item.name) === key(name) && item.bottleSizeMl === bottle);
    if (!taken && stock && stock.active === false) errors.push("This bar stock item is switched off in Bar Inventory");
    if (!taken && stock && stock.active !== false) warnings.push("Uses the bar stock item that already exists");

    return result({
      stockGroupId: stockGroup.group?._id || null,
      stockGroupName: stockGroup.group?.name || "",
      existingId: taken?._id || null,
      changes,
      rows: group.map((raw) => raw.row),
      name,
      categoryLabel: "bar",
      subCategory: errors.length ? subCategory : subName(subCategory),
      bottleSizeMl: bottle,
      barItemId: stock?._id || null,
      rates,
      // The selling price follows the first sale size, as on the menu item form.
      price: rates[0]?.price ?? null,
      exists: !!taken,
      errors,
      warnings,
    });
  });
}

function readRows(body) {
  const rows = body?.rows;
  if (!Array.isArray(rows) || !rows.length) return { error: "The sheet has no item rows" };
  if (rows.length > MAX_ROWS) return { error: `The sheet has too many rows. Import at most ${MAX_ROWS} rows at a time` };
  if (rows.some((row) => !row || typeof row !== "object")) return { error: "The sheet could not be read" };
  return { rows: rows.map((row, index) => ({ ...row, row: Number(row.row) || index + 2 })) };
}

module.exports = { MAX_ROWS, MAX_ITEMS, planFood, planBar, readSize, readPrice, readRows, sizeKey, slugOf };
