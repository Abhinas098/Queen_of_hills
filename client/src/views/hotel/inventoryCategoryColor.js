// Deterministic color per inventory category NAME (a free-text string matching a
// HotelInventoryCategory master entry, not a fixed enum — see agent.md §21/§22). Categories are
// now user-defined, so colors can't be a hardcoded {Toiletries: '#...'} map; instead every
// category name hashes to the same palette color everywhere it's shown (Inventory Item master,
// Item Check step, Item Assignment step, Inventory Report) without any shared state.
const PALETTE = ['#c2185b', '#1565c0', '#e65100', '#2e7d32', '#6a1b9a', '#00838f', '#ad1457', '#546e7a'];

export function categoryColor(category) {
  const name = String(category || '').trim();
  if (!name) return PALETTE[PALETTE.length - 1];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}
