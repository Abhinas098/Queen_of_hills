// Combo items on a kitchen ticket. Pure. The parts come from the menu as it is now, so a reprint shows
// the combo's current parts.

const idOf = (value) => String(value?._id || value?.id || value || '');
const stationOf = (value) => (value && typeof value === 'object' ? value : null);

// The parts of one unit of a combo: [{ name, shortName, quantity, kotStation }]. [] for any other item.
export function comboPartsOf(itemId, menuItems = []) {
  const find = (id) => menuItems.find((entry) => idOf(entry) === String(id));
  const combo = find(itemId);
  if (!combo?.isCombo) return [];

  return (combo.comboItems || []).map((part) => {
    const item = find(idOf(part.menuItem));
    const withSize = (name) => (part.rateLabel ? `${name} (${part.rateLabel})` : name);
    return {
      name: withSize(item?.name || 'Item no longer on the menu'),
      shortName: item?.shortName ? withSize(item.shortName) : '',
      quantity: Number(part.quantity) || 1,
      kotStation: stationOf(item?.kotStation)
    };
  });
}

// One ticket line for each thing to cook. Lines the bill keeps apart only for their price, such as
// the paid and free units of Buy X Get Y, are added together. A different size, unit, note, station
// or status stays on its own line.
export function mergeKotLines(lines = []) {
  const merged = new Map();
  for (const line of lines) {
    const key = JSON.stringify([
      line.itemId, line.name, line.rateLabel || '', line.selectedUom || '', line.notes || '', line.status || '', idOf(line.kotStation)
    ]);
    const found = merged.get(key);
    if (found) found.quantity = Math.round((found.quantity + (Number(line.quantity) || 0)) * 1000) / 1000;
    else merged.set(key, { ...line, quantity: Number(line.quantity) || 0 });
  }
  return [...merged.values()];
}

// Replaces each combo line with ordinary ticket lines, so the KOT print and preview show them
// without knowing about combos: the combo's name, then its parts.
//
// With splitByStation (Print Agent station printers) a part goes to its own item's station, or else
// the combo's, and each station gets the combo name above its own parts. Without it (the preview and
// the browser ticket, which are one list) the name appears once, so it never reads as two combos.
export function expandCombosForKot(lines = [], menuItems = [], { splitByStation = false } = {}) {
  return lines.flatMap((line) => {
    // An open item is typed by hand, so it is never a combo.
    const parts = line.isOpenItem ? [] : comboPartsOf(line.itemId, menuItems);
    if (!parts.length) return [line];

    const quantity = Number(line.quantity) || 0;
    const station = stationOf(line.kotStation);
    const partLine = (part, partStation) => ({
      itemId: `${line.itemId}-part`,
      name: `+ ${part.name}`,
      shortName: part.shortName ? `+ ${part.shortName}` : '',
      quantity: part.quantity * quantity,
      kotStation: partStation,
      isComboPart: true
    });
    if (!splitByStation) return [line, ...parts.map((part) => partLine(part, station))];

    const byStation = new Map();
    for (const part of parts) {
      const own = part.kotStation || station;
      const key = own ? idOf(own) : '';
      if (!byStation.has(key)) byStation.set(key, { station: own, parts: [] });
      byStation.get(key).parts.push(part);
    }
    return [...byStation.values()].flatMap((group) => [
      { ...line, kotStation: group.station },
      ...group.parts.map((part) => partLine(part, group.station))
    ]);
  });
}
