// Excel Import for the simple one-name masters (Location, Item Type, Unit). Checks the rows read from the
// sheet; nothing here touches the database.

const MAX_ROWS = 2000;

// Only plain text and numbers are read as text; an object or array becomes "".
const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const key = (value) => text(value).toLowerCase().replace(/\s+/g, " ");

// `rows`: [{ row, name }] from the sheet. `existing`: names already in the master ({ name }).
// `{ label, maxLength }`: what the master is called in a message, and the longest name its model allows.
// Returns one entry per row: { row, name, status: "new" | "exists" | "error", reason, data }.
// A name already in the master (any case), or earlier in the same file, is skipped and never changed.
function planSimpleMaster(rows, existing, { label, maxLength }) {
  const names = new Set(existing.map((entry) => key(entry.name)));
  return rows.map((raw) => {
    const name = text(raw.name).replace(/\s+/g, " ");
    const entry = { row: raw.row, name, status: "new", reason: "", data: { name } };
    if (!name) return Object.assign(entry, { status: "error", reason: `${label} is required` });
    if (name.length > maxLength) return Object.assign(entry, { status: "error", reason: `${label} is too long (${maxLength} characters at most)` });
    if (names.has(key(name))) return Object.assign(entry, { status: "exists", reason: "Name already in the master" });
    names.add(key(name));
    return entry;
  });
}

module.exports = { MAX_ROWS, planSimpleMaster };
