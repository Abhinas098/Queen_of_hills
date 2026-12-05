// Stock Item Master Excel Import: checks the rows read from the sheet and plans the import. Nothing here
// touches the database.

const MAX_ROWS = 2000;

// Only plain text and numbers are read as text; an object or array becomes "".
const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const key = (value) => text(value).toLowerCase().replace(/\s+/g, " ");

const YES = new Set(["yes", "y", "true", "1"]);
const NO = new Set(["", "no", "n", "false", "0"]);

// `rows`: [{ row, name, category, unit, reorderLevel, isLiquor }] from the sheet.
// `existing`: stock items already in the master ({ name }).
// `units` / `itemTypes`: the names in Unit Master / Item Type Master. A master with no entries accepts any
// text; one with entries accepts only those names (spelled as in the master).
// `liquorAllowed`: the company has the Bar Module. Without it the Liquor Item column is not part of the sheet.
// Returns one entry per row: { row, name, status: "new" | "exists" | "error", reason, data }.
function planStockItems(rows, existing, { units = [], itemTypes = [], liquorAllowed = false } = {}) {
  const names = new Set(existing.map((item) => key(item.name)));
  const unitByKey = new Map(units.map((name) => [key(name), name]));
  const typeByKey = new Map(itemTypes.map((name) => [key(name), name]));

  return rows.map((raw) => {
    const data = { name: text(raw.name), category: text(raw.category), unit: text(raw.unit), reorderLevel: 0, isLiquor: false };
    const entry = { row: raw.row, name: data.name, status: "new", reason: "", data };
    const fail = (reason) => Object.assign(entry, { status: "error", reason });

    if (!data.name) return fail("Item Name is required");
    if (data.name.length > 150) return fail("Item Name is too long (150 characters at most)");

    if (data.category) {
      if (typeByKey.size) {
        const match = typeByKey.get(key(data.category));
        if (!match) return fail(`Category "${data.category}" is not in the Item Type Master`);
        data.category = match;
      }
    }
    if (data.unit) {
      if (unitByKey.size) {
        const match = unitByKey.get(key(data.unit));
        if (!match) return fail(`Unit "${data.unit}" is not in the Unit Master`);
        data.unit = match;
      }
    }

    const level = text(raw.reorderLevel);
    if (level) {
      const number = Number(level);
      if (!Number.isFinite(number) || number < 0) return fail("Reorder Level must be a number, 0 or more");
      data.reorderLevel = number;
    }

    if (liquorAllowed) {
      const flag = key(raw.isLiquor);
      if (!YES.has(flag) && !NO.has(flag)) return fail('Liquor Item must be "yes" or "no"');
      data.isLiquor = YES.has(flag);
    }

    const nameKey = key(data.name);
    if (names.has(nameKey)) return Object.assign(entry, { status: "exists", reason: "Name already in the master" });
    names.add(nameKey);
    return entry;
  });
}

module.exports = { MAX_ROWS, planStockItems };
