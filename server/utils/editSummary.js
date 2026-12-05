// Shared field-level diff formatter for the "Full Edit" audit log (2026-09-11, agent.md) —
// generalizes hotelMasterController.js's buildEditSummary()/fmtEditVal() (which is specific to
// HotelBooking's own field list) into a reusable util, since posController.js/
// hotelBillingController.js/banquetController.js all need the identical before/after diff
// rendering for their own, different field lists. The editLog ARRAY itself still follows this
// codebase's per-file pushEditLog() duplication convention (see each controller) — only this
// formatting logic is shared, since duplicating it three times would drift.
//
// fieldDefs: array of { key, label, type } where type is one of:
//   'plain'  (default) — String(before) vs String(after)
//   'date'   — compared by Date value, rendered dd-Mon-yyyy
//   'bool'   — rendered Yes/No
//   'money'  — rendered with 2 decimals, no currency symbol (keeps log text compact)
//   'ref'    — ObjectId-ish field with no readable label available here; reports "<Label> changed"
//   'array'  — reports "<Label> updated" rather than dumping the raw array

function fmtVal(type, v) {
  if (v === undefined || v === null || v === "") return "—";
  if (type === "date") {
    const d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }
  if (type === "bool") return v ? "Yes" : "No";
  if (type === "money") return (Number(v) || 0).toFixed(2);
  return String(v);
}

// Full field dump for the "Created" editLog entry (2026-11-02, user request — Tally's own Edit
// Log shows every field's value on the Created version, not just a bare "Bill created" line).
// Reuses the same fieldDefs list each controller already built for its buildEditSummary() call,
// so Created and Altered entries read consistently. Blank/undefined fields are skipped — a bill
// at creation legitimately has no GSTIN/company yet, and dumping "—" for every unset field would
// bury the fields that do have real values.
function buildCreateSummary(data, fieldDefs, { fallback = "Bill created" } = {}) {
  const parts = fieldDefs
    .filter(({ type }) => type !== "ref" && type !== "array")
    .map(({ key, label, type = "plain" }) => {
      const formatted = fmtVal(type, data[key]);
      return formatted === "—" ? null : `${label}: ${formatted}`;
    })
    .filter(Boolean);
  return parts.length ? parts.join("; ") : fallback;
}

function buildEditSummary(before, after, fieldDefs, { fallback = "Bill edited (no field changes detected)" } = {}) {
  const changes = [];

  fieldDefs.forEach(({ key, label, type = "plain" }) => {
    const a = before[key];
    const b = after[key];

    if (type === "ref") {
      if (String(a || "") !== String(b || "")) changes.push(`${label} changed`);
      return;
    }
    if (type === "array") {
      if (JSON.stringify(a || []) !== JSON.stringify(b || [])) changes.push(`${label} updated`);
      return;
    }

    const changed = type === "date"
      ? new Date(a || 0).getTime() !== new Date(b || 0).getTime()
      : type === "money"
        ? Math.abs((Number(a) || 0) - (Number(b) || 0)) > 0.005
        : JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);

    if (changed) changes.push(`${label}: ${fmtVal(type, a)} → ${fmtVal(type, b)}`);
  });

  return changes.length ? changes.join("; ") : fallback;
}

module.exports = { buildEditSummary, buildCreateSummary, fmtVal };
