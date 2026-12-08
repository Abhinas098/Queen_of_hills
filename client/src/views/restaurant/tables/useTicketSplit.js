// What a cart will print as: its food lines (KOT) and its bar lines (BOT). The server decides, with the
// same rule it uses to number the tickets, so the screen and the paper cannot disagree.
import { useEffect, useState } from 'react';

import { previewTickets } from '../../../api/tickets';
import { ticketConfig } from './ticketPrint';

export const splitInput = (items) =>
  (items || []).map((item) => ({
    itemId: item.itemId,
    menuItem: item.isOpenItem ? null : item.itemId,
    isOpenItem: Boolean(item.isOpenItem),
    category: item.category || '',
    name: item.name,
    quantity: item.quantity,
    rateLabel: item.rateLabel || '',
    selectedUom: item.selectedUom || '',
    notes: item.note || item.notes || '',
    kotStation: item.kotStation?._id || item.kotStation?.id || item.kotStation || null
  }));

// One unnumbered receipt config per kind that has lines, the KOT first.
export function splitSlips(base, split) {
  return ['KOT', 'BOT']
    .filter((kind) => split?.[kind]?.length)
    .map((kind) => ticketConfig(base, { kind, ticketNo: '', items: split[kind].map((line) => ({ ...line, liveQuantity: line.quantity })) }));
}

export function useTicketSplit(enabled, items) {
  const [result, setResult] = useState({ key: '', split: null });
  const key = enabled && items?.length ? JSON.stringify(splitInput(items)) : '';

  useEffect(() => {
    if (!key) return undefined;
    let stale = false;
    previewTickets(JSON.parse(key))
      .then((split) => !stale && setResult({ key, split }))
      .catch(() => !stale && setResult({ key, split: null }));
    return () => {
      stale = true;
    };
  }, [key]);

  // Nothing until the answer is for the lines now on screen.
  return result.key === key ? result.split : null;
}
