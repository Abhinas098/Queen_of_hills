// Inventory ledger rows store raw base-unit quantities (GM/ML) so stock math never loses
// precision to premature rounding — but showing "21001 GM" to a user is unreadable. This
// converts to the next SI unit up (GM→kg, ML→L) once the quantity crosses 1000, matching how
// a person would actually read a stock count (e.g. "21 kg" / "2.12 kg" instead of "21001 GM").
// Used across every real-ledger inventory table (Store/Allotment/Consumption/Reports) — see
// project brain/brain.md §restaurant-inventory-ledger. Dummy (non-ledger) rows already store
// pre-formatted display strings and never pass through here.
export function formatQty(qty, unit) {
  const n = Number(qty) || 0;
  const u = String(unit || '').trim().toUpperCase();

  const trim = (v) => String(Math.round(v * 100) / 100);

  if (u === 'GM' || u === 'G') {
    return Math.abs(n) >= 1000 ? `${trim(n / 1000)} kg` : `${trim(n)} g`;
  }
  if (u === 'ML') {
    return Math.abs(n) >= 1000 ? `${trim(n / 1000)} L` : `${trim(n)} ml`;
  }
  if (u === 'KG') return `${trim(n)} kg`;
  if (u === 'L') return `${trim(n)} L`;
  if (u === 'PCS') return `${trim(n)} pcs`;
  return `${trim(n)} ${unit || ''}`.trim();
}
