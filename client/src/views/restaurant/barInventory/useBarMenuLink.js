import { useCallback, useEffect, useRef, useState } from 'react';

import { createBarLink, fetchBarItems, removeBarLink, saveBarItem } from '../../../api/barInventory';
import { createRateCategory } from '../../../api/restaurant';

export const NEW_ITEM = '__new__';

export const OTHER = 'other';

// The ready choices of "One Sale Takes". `name` is the rate name used on the menu and the bill.
export const SIZES = [
  { key: '30', name: '30 ml', label: '30 ML' },
  { key: '60', name: '60 ml', label: '60 ML' },
  { key: '90', name: '90 ml', label: '90 ML' },
  { key: '180', name: '180 ml', label: '180 ML' },
  { key: 'full', name: 'Full Bottle', label: 'Full Bottle' }
];

// "30 ML", "30ml" and "30 ml" are the same rate name.
const sameName = (a, b) =>
  String(a || '')
    .toLowerCase()
    .replace(/\s+/g, '') ===
  String(b || '')
    .toLowerCase()
    .replace(/\s+/g, '');

let lineCount = 0;
const newLine = (extra) => {
  lineCount += 1;
  return { key: `line-${lineCount}`, size: '30', rateName: '', use: 'ml', qty: '', price: '', ...extra };
};

const initialState = () => ({
  on: false,
  barItem: NEW_ITEM,
  ownName: null, // null: the stock name follows the menu item name
  bottleSize: '',
  lines: [newLine()],
  plain: null, // typed "one sale takes" of an item without rates
  existing: [], // links the item had when an edit started
  ready: true // false while an edit waits for the item's links
});

// What one sale takes, read from a rate or item name: "30 ml" takes 30 ML, "Full Bottle" takes one
// bottle, and a size equal to the bottle ("650 ml" of a 650 ML bottle) is one bottle too. "" for a
// name that does not say.
export function guessTake(rateName, bottleSize) {
  const name = String(rateName || '');
  const ml = name.match(/(\d+(?:\.\d+)?)\s*ml\b/i);
  if (ml) return Number(ml[1]) === Number(bottleSize) ? { use: 'bottle', qty: '1' } : { use: 'ml', qty: ml[1] };
  if (/half|quarter|\d\s*\/\s*\d/i.test(name)) return { use: 'ml', qty: '' };
  if (/bottle|btl/i.test(name)) return { use: 'bottle', qty: '1' };
  return { use: 'ml', qty: '' };
}

const rateNameOf = (line) => (line.size === OTHER ? line.rateName.trim() : SIZES.find((size) => size.key === line.size).name);

const takeOf = (line, bottleSize) => (line.size === OTHER ? { use: line.use, qty: line.qty } : guessTake(rateNameOf(line), bottleSize));

// The "Bar Item" part of the new menu item form. With `withRates` (the company has Rate Options) each
// line is a rate with its price; without it the item has one plain sale.
export default function useBarMenuLink({ menuName, withRates, rateCategories }) {
  const [state, setState] = useState(initialState);
  const [barItems, setBarItems] = useState([]);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!state.on) return;
    setLoadError('');
    fetchBarItems()
      .then((items) => setBarItems(items.filter((item) => item.active)))
      .catch((e) => setLoadError(e?.message || 'Could not load the bar items'));
  }, [state.on]);

  const reset = useCallback(() => setState(initialState()), []);
  const startLoad = useCallback(() => setState({ ...initialState(), ready: false }), []);
  const set = (key, value) => setState((s) => ({ ...s, [key]: value }));
  const addLine = () => setState((s) => ({ ...s, lines: [...s.lines, newLine({ size: OTHER })] }));
  const removeLine = (key) => setState((s) => ({ ...s, lines: s.lines.filter((line) => line.key !== key) }));
  const setLine = (key, changes) =>
    setState((s) => ({ ...s, lines: s.lines.map((line) => (line.key === key ? { ...line, ...changes } : line)) }));

  const madeHere = useRef([]);
  const categoryOf = (name) => [...(rateCategories || []), ...madeHere.current].find((category) => sameName(category.name, name));
  const idOf = (category) => category.id || category._id;

  // Turning on: the rate options already typed become lines.
  const turnOn = (rateOptions) => {
    const typed = (rateOptions || []).filter((option) => option.category);
    const lines = typed.map((option) => {
      const name = (rateCategories || []).find((category) => idOf(category) === option.category)?.name || '';
      const size = SIZES.find((entry) => sameName(entry.name, name));
      return newLine({
        size: size ? size.key : OTHER,
        rateName: size ? '' : name,
        price: option.price,
        ...(size ? {} : guessTake(name, state.bottleSize))
      });
    });
    setState((s) => {
      const unsaved = s.lines.filter((line) => line.size === OTHER && line.rateName.trim() && !categoryOf(line.rateName));
      const all = [...lines, ...unsaved];
      return { ...s, on: true, lines: all.length ? all : s.lines };
    });
  };

  // Editing: the switch starts on when the item has links; its rates and links become lines.
  const load = useCallback(
    (rateOptions, links) => {
      const linkOf = (name) => links.find((link) => sameName(link.rateLabel, name));
      const base = { ...initialState(), existing: links };
      if (!links.length) {
        setState(base);
        return;
      }
      const size = links[0].barItem?.bottleSizeMl;
      const lines = (rateOptions || [])
        .filter((option) => option.category)
        .map((option) => {
          const name = (rateCategories || []).find((category) => (category.id || category._id) === option.category)?.name || '';
          const link = linkOf(name);
          const take = link ? { use: link.use, qty: String(link.qty) } : guessTake(name, size);
          const preset = SIZES.find((entry) => sameName(entry.name, name));
          const guessed = preset && guessTake(preset.name, size);
          const fits = preset && guessed.use === take.use && Number(guessed.qty) === Number(take.qty);
          return newLine({ size: fits ? preset.key : OTHER, rateName: fits ? '' : name, price: option.price, ...take });
        });
      const plainLink = linkOf('');
      setState({
        ...base,
        on: true,
        barItem: links[0].barItem?._id || NEW_ITEM,
        lines: lines.length ? lines : base.lines,
        plain: plainLink ? { use: plainLink.use, qty: String(plainLink.qty) } : null
      });
    },
    [rateCategories]
  );

  // Turning off: the lines go back to rate options. A rate name that does not exist yet has no
  // option; it stays here for when the switch is turned on again.
  const turnOff = () => {
    set('on', false);
    return state.lines
      .filter((line) => line.price !== '' && categoryOf(rateNameOf(line)))
      .map((line) => ({ category: idOf(categoryOf(rateNameOf(line))), price: line.price, stockItem: '', consumeQty: '' }));
  };

  const chosen = barItems.find((item) => item._id === state.barItem);
  const stockName = (state.ownName ?? menuName).trim();
  const bottleSize = chosen ? chosen.bottleSizeMl : state.bottleSize;
  const lines = state.lines.map((line) => ({ ...line, ...takeOf(line, bottleSize) }));
  const plain = state.plain || guessTake(menuName, bottleSize);
  const takes = withRates ? lines.map((line) => ({ ...line, label: rateNameOf(line) })) : [{ ...plain, label: '' }];

  // "" when everything needed is filled in.
  const problem = () => {
    if (!state.on) return '';
    if (!chosen && !stockName) return 'Bar Item: enter the item name';
    if (!chosen && !(Number(state.bottleSize) >= 1)) return 'Bar Item: enter the bottle size in ML';
    if (!takes.length) return 'Bar Item: add at least one line';
    for (const take of takes) {
      if (withRates && !take.label) return 'Bar Item: enter the rate name of every "Other" line';
      if (withRates && !(Number(take.price) > 0)) return `Bar Item: enter the rate of ${take.label}`;
      if (!(Number(take.qty) > 0)) return `Bar Item: enter what one sale takes for ${take.label || 'this item'}`;
      if (take.use === 'bottle' && !Number.isInteger(Number(take.qty))) return 'Bar Item: bottles must be a whole number';
    }
    const names = takes.map((take) => take.label.toLowerCase().replace(/\s+/g, ''));
    return new Set(names).size === names.length ? '' : 'Bar Item: the same size is listed twice';
  };

  // Call before the menu item is saved. A rate name that exists is reused; a new one is created.
  const prepare = async () => {
    if (!withRates) return takes;
    const prepared = [];
    for (const take of takes) {
      let category = categoryOf(take.label);
      if (!category) {
        category = await createRateCategory({ name: take.label });
        madeHere.current.push(category);
      }
      prepared.push({ ...take, label: category.name, category: idOf(category) });
    }
    return prepared;
  };

  // Call after the menu item is saved, with the result of prepare(). A saved link replaces the old
  // one of its rate from now on; links of rates no longer listed, or all of them when the switch was
  // turned off, are removed.
  const save = async (menuItemId, prepared) => {
    const kept = state.on ? prepared.map((take) => take.label) : [];
    for (const link of state.existing) {
      if (!kept.some((label) => sameName(label, link.rateLabel))) await removeBarLink(link._id);
    }
    if (!state.on) return;
    let barItemId = chosen?._id;
    if (!barItemId) {
      // The same name and size may exist already; use it.
      const same = barItems.find(
        (item) => item.name.toLowerCase() === stockName.toLowerCase() && item.bottleSizeMl === Number(state.bottleSize)
      );
      barItemId = same?._id || (await saveBarItem(null, { name: stockName, category: '', bottleSizeMl: state.bottleSize }))._id;
    }
    for (const take of prepared) {
      await createBarLink({ menuItem: menuItemId, rateLabel: take.label, barItem: barItemId, use: take.use, qty: take.qty });
    }
  };

  return {
    ...state,
    lines,
    plain,
    chosen,
    stockName,
    barItems,
    loadError,
    withRates,
    firstPrice: withRates ? state.lines[0]?.price || '' : '',
    set,
    addLine,
    removeLine,
    setLine,
    turnOn,
    turnOff,
    load,
    startLoad,
    reset,
    problem,
    prepare,
    save
  };
}
