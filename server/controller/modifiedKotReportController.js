'use strict';

// Modified Orders Report (2026-11-24, shown as "Modified KOT Report" until 2026-12-06) — one row per
// modification made to an order after it was sent: item edits, order cancels and single-item
// cancels, with the user and the remark. Read-only, from Order.editLog. With Tenant.botEnabled each
// change also says whether it touched a KOT (food) or a BOT (drinks) and names those tickets
// (utils/modifiedTickets.js).
//
// Included editLog entries:
//   - source "manual"                       → Edit KOT (add/remove item, qty, notes, guests, waiter…)
//   - system "Order cancelled — <remark>"   → whole KOT cancelled (remark already typed by staff)
//   - system "Item cancelled — <item> — <reason>" → single item cancelled (reason already typed)
// Skipped: "KOT created" and "Status changed" (automatic lifecycle entries, not modifications).
//
// Remarks: for the two cancel entries the typed text is split out of the summary; for manual
// edits it is the entry's own `remark` when present (not captured on older entries / plain cart
// updates, so those show blank).

const Order = require('../models/Order');
const catchAsync = require('../middlewares/catchAyncError');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');
const { ticketsEnabled } = require('../utils/ticketDocuments');
const { addTicketKinds, discardedCartRows } = require('../utils/modifiedTickets');

const ORDER_CANCEL = /^Order cancelled\s*—\s*/i;
const ITEM_CANCEL = /^Item cancelled\s*—\s*/i;

function classify(entry) {
  const summary = String(entry.summary || '');
  if (entry.source === 'manual') {
    return { type: 'edit', whatChanged: summary, remarks: entry.remark || '' };
  }
  if (ORDER_CANCEL.test(summary)) {
    return { type: 'cancel-kot', whatChanged: 'Order cancelled', remarks: summary.replace(ORDER_CANCEL, '').trim() };
  }
  if (ITEM_CANCEL.test(summary)) {
    // "Item cancelled — Naan ×2 — reason": last " — " separates the reason from the item.
    const body = summary.replace(ITEM_CANCEL, '');
    const cut = body.lastIndexOf(' — ');
    const item = cut === -1 ? body : body.slice(0, cut);
    const reason = cut === -1 ? '' : body.slice(cut + 3);
    return { type: 'cancel-item', whatChanged: `Item cancelled: ${item.trim()}`, remarks: reason.trim() };
  }
  return null;
}

const getModifiedKotReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  const at = {};
  if (dateFrom) at.$gte = istDayStart(dateFrom);
  if (dateTo)   at.$lte = istDayEnd(dateTo);

  const entryMatch = {};
  if (dateFrom || dateTo) entryMatch.at = at;
  entryMatch.$or = [
    { source: 'manual' },
    { source: 'system', summary: /^(Order|Item) cancelled/i },
  ];

  const orders = await Order.find({ editLog: { $elemMatch: entryMatch } })
    .select('orderNo tableName tableCode waiterName orderType billNo isEvent startedAt closedAt editLog items')
    .lean();

  const rows = [];
  orders.forEach((o) => {
    (o.editLog || []).forEach((e, idx) => {
      const when = e.at ? new Date(e.at) : null;
      if (dateFrom && (!when || when < at.$gte)) return;
      if (dateTo   && (!when || when > at.$lte)) return;

      const c = classify(e);
      if (!c) return;
      // A save that detected no change and carried no remark is not a modification.
      if (c.type === 'edit' && /no changes detected/i.test(c.whatChanged) && !c.remarks) return;

      rows.push({
        orderId:     String(o._id),
        id:          `${o._id}-${idx}`,
        editedAt:    e.at,
        type:        c.type,
        orderNo:     o.orderNo || '',
        orderType:   o.orderType || 'dine-in',
        // Same rule as the Dashboard's Sales-by-Channels: an Event order counts as Event,
        // otherwise its own order type (dine-in, bar, take-away… or a custom channel).
        channel:     o.isEvent ? 'event' : (o.orderType || 'dine-in'),
        table:       o.tableName || o.tableCode || '',
        billNo:      o.billNo || '',
        // Same meaning as the KOT Register's "Arrival / Depart": when the KOT was started and closed.
        arrivalTime:   o.startedAt || null,
        departureTime: o.closedAt || null,
        editedBy:    e.by || '',
        whatChanged: c.whatChanged,
        remarks:     c.remarks,
      });
    });
  });

  if (ticketsEnabled(req)) {
    await addTicketKinds(rows, orders);
    rows.push(...(await discardedCartRows(dateFrom || dateTo ? at : null)));
  }

  rows.sort((a, b) => new Date(b.editedAt || 0) - new Date(a.editedAt || 0));

  res.status(200).json({ success: true, data: rows.map(({ orderId, ...row }) => row) });
});

module.exports = { getModifiedKotReport };
