// "Update existing" for the master Excel imports: what an existing record gets from its sheet row.
// An empty cell changes nothing. Nothing here touches the database.
const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const key = (value) => text(value).toLowerCase().replace(/\s+/g, " ");

// Same match as the planners: GST number, or name for a record without one (companies); name otherwise.
function findExisting(data, existing) {
  const gstin = key(data.gstin);
  if (gstin) return existing.find((record) => key(record.gstin) === gstin);
  return existing.find((record) => !key(record.gstin) && key(record.name) === key(data.name));
}

function changedFields(record, data, raw) {
  const set = {};
  for (const [field, value] of Object.entries(data)) {
    // The parsed value of an empty number or yes/no cell is 0 or false, so the sheet cell decides.
    if (!text(raw[field])) continue;
    if (String(record[field] ?? "") !== String(value)) set[field] = value;
  }
  return set;
}

// Returns [{ item, id, set }] for the skipped rows that change a saved record. A record is updated once.
function planUpdates(items, rows, existing) {
  const rawByRow = new Map(rows.map((raw) => [raw.row, raw]));
  const used = new Set();
  const updates = [];
  for (const item of items.filter((entry) => entry.status === "exists")) {
    const record = findExisting(item.data, existing);
    if (!record || used.has(String(record._id))) continue;
    used.add(String(record._id));
    const set = changedFields(record, item.data, rawByRow.get(item.row) || {});
    if (Object.keys(set).length) updates.push({ item, id: record._id, set });
  }
  return updates;
}

module.exports = { planUpdates };
