// Turns the numbered KOT / BOT documents of the server into receipt configs, one slip per document.
import { requestTicketPrint } from '../../../api/tickets';

export const isSavedId = (id) => /^[0-9a-fA-F]{24}$/.test(String(id || ''));

// Reference of a cart that is printed before its order is saved (take-away, delivery, room service).
export const newDraftKey = () => `cart-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// `base` is the receipt config the screen would have printed; the items, number and title come from the
// document. `notes` holds kitchen notes by itemId that were typed on the screen.
export function ticketConfig(base, ticket, notes = {}) {
  const lastPrint = ticket.prints?.[ticket.prints.length - 1];
  return {
    ...base,
    tableName: base.tableName || ticket.tableName,
    orderNoLabel: base.orderNoLabel || (ticket.orderNo ? `#${ticket.orderNo}` : ''),
    items: (ticket.items || [])
      .filter((line) => line.liveQuantity > 0)
      .map((line) => ({
        itemId: line.itemId,
        name: line.name,
        shortName: line.shortName,
        rateLabel: line.rateLabel,
        selectedUom: line.selectedUom,
        note: notes[line.itemId] || line.notes || '',
        kotStation: line.kotStation,
        quantity: line.liveQuantity,
        price: 0,
        lineTotal: 0
      })),
    stationItems: undefined,
    ticketKind: ticket.kind,
    ticketNo: ticket.ticketNo,
    receiptType: lastPrint?.kind === 'reprint' ? 'latest-kot' : 'kot'
  };
}

// source: { orderIds: [...] } or { draftKey, items, orderType, tableName, roomNumber, waiterName }.
export async function fetchTicketSlips(base, source, { reprint = false, notes = {} } = {}) {
  const mode = reprint ? 'reprint' : 'new';
  // ticketIds: only these documents (the Print KOT list); the server ignores ids that are not on that order.
  const requests = source.orderIds ? source.orderIds.map((orderId) => ({ orderId, mode, notes, ticketIds: source.ticketIds })) : [{ ...source, mode, notes }];
  const tickets = [];
  // One after another, so numbers follow the order of the rounds.
  for (const body of requests) tickets.push(...(await requestTicketPrint(body)));
  // All food tickets first, then the bar's.
  tickets.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'KOT' ? -1 : 1));
  return tickets.map((ticket) => ticketConfig(base, ticket, notes)).filter((config) => config.items.length);
}
