'use strict';

// Modified Bills Report (2026-11-24) — one row per manual edit made to a restaurant bill: when,
// which user, and what changed. Read-only; reads PosTransaction.editLog only, no schema change.
//
// Listed: every "manual" entry, plus the "system" entries matched by SYSTEM_CHANGE below
// (settlement, void, e-invoice, hotel-booking sync). Void bills are included.
//
// "What Changed" = editLog.summary (before → after text built by utils/editSummary.js).
// "Remarks" = the editLog entry's own `remark` (typed in the Billing Register's "What was
// changed?" popup, mandatory on every real edit since 2026-11-24). Older entries have none, so for
// those only, a Business Date edit falls back to PosTransaction.businessDateChangeReason (stores
// the LATEST reason only, so an older Business Date edit shows the current reason).

const PosTransaction = require('../models/PosTransaction');
const catchAsync = require('../middlewares/catchAyncError');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');

// Current Split (2026-11-25, user request) — edits saved before "Payment Details" was logged only
// say "Payment Method: cash → split". For the ONE such entry that was the bill's last payment
// change, the split still saved on the bill is the split that edit made, so it can be shown.
// Returns that entry's editLog index, or -1 when nothing can be shown safely.
const PAYMENT_CHANGE = /Payment Method:|Payment Details:|^Settled via|^Receipt Collection:/i;

function currentSplitEntryIndex(tx) {
  if (tx.paymentMethod !== 'split') return -1;
  const log = tx.editLog || [];
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const summary = String(log[i].summary || '');
    if (!PAYMENT_CHANGE.test(summary)) continue;
    const isSplitEdit = log[i].source === 'manual' && /Payment Method:[^;]*→\s*split/i.test(summary);
    const isSplitSettle = log[i].source === 'system' && /^Settled via SPLIT/i.test(summary);
    return (isSplitEdit || isSplitSettle) && !/Payment Details:/i.test(summary) ? i : -1;
  }
  return -1;
}

const LEG_LABELS = {
  cash: 'Cash', card: 'Card', upi: 'UPI', wallet: 'Wallet', btc: 'BTC', check: 'Cheque',
  banktransfer: 'Bank Transfer', hoadvance: 'HO Advance', onaccount: 'On Account',
};

function describeSplit(legs) {
  return (legs || []).map((leg) => {
    const pairs = {
      upi: [['App', leg.upiApp], ['Txn', leg.upiTransactionId]],
      card: [['Card No', leg.cardNo], ['UTR', leg.cardUtrId]],
      banktransfer: [['Bank', leg.bankName], ['UTR', leg.utrId]],
    }[leg.method] || [];
    const refs = pairs.filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ');
    return `${LEG_LABELS[leg.method] || leg.method} ₹${(Number(leg.amount) || 0).toFixed(2)}${refs ? ` (${refs})` : ''}`;
  }).join(' + ');
}

// Automatic ("system") entries that still change a bill. "Bill created", "Payment collected" and
// "Final Bill printed" stay excluded — they are the normal life of a bill, not a modification.
const SYSTEM_CHANGE = /^(Settled via|Bill voided|E-invoice generated|E-invoice cancelled|Synced from Hotel Booking)/i;

const getModifiedBillsReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, user } = req.query;

  const at = {};
  if (dateFrom) at.$gte = istDayStart(dateFrom);
  if (dateTo)   at.$lte = istDayEnd(dateTo);

  const entryMatch = { $or: [{ source: 'manual' }, { source: 'system', summary: SYSTEM_CHANGE }] };
  if (dateFrom || dateTo) entryMatch.at = at;

  // Void bills are included on purpose: cancelling a bill is itself a modification.
  const transactions = await PosTransaction.find({
    editLog: { $elemMatch: entryMatch },
  })
    .populate('order', 'orderType tableName tableCode')
    .populate('table', 'code name')
    .lean();

  const userQ = String(user || '').trim().toLowerCase();
  const rows = [];

  transactions.forEach((tx) => {
    const splitIdx = currentSplitEntryIndex(tx);
    (tx.editLog || []).forEach((e, idx) => {
      if (e.source !== 'manual' && !SYSTEM_CHANGE.test(e.summary || '')) return;
      const when = e.at ? new Date(e.at) : null;
      if (dateFrom && (!when || when < at.$gte)) return;
      if (dateTo   && (!when || when > at.$lte)) return;
      if (userQ && String(e.by || '').trim().toLowerCase() !== userQ) return;

      // A save that detected no field change (and carried no remark) is not a modification.
      const noChange = /^Bill edited \(no field changes/i.test(e.summary || '');
      if (noChange && !e.remark) return;

      const touchedBusinessDate = /business date/i.test(e.summary || '');
      // "Bill voided — reason" / "E-invoice cancelled — reason": the typed reason is the remark.
      const reasoned = String(e.summary || '').match(/^(Bill voided|E-invoice cancelled)\s*—\s*(.*)$/i);
      const whatChanged = reasoned
        ? (/voided/i.test(reasoned[1]) ? 'Bill cancelled (void)' : 'E-invoice cancelled')
        : (e.summary || '');
      rows.push({
        id:            `${tx._id}-${idx}`,
        txId:          String(tx._id),
        editedAt:      e.at,
        billNo:        tx.billNo || tx.invoiceNumber || '',
        orderType:     tx.order?.orderType || 'dine-in',
        table:         tx.table?.name || tx.order?.tableName || tx.tableCode || '',
        custName:      tx.custName || '',
        customerPhone: tx.customerPhone || '',
        billAmount:    Number(tx.totalPaid) || 0,
        editedBy:      e.by || '',
        whatChanged,
        currentSplit:  idx === splitIdx ? describeSplit(tx.splitPayments) : '',
        remarks:       (reasoned && reasoned[2]) || e.remark || (touchedBusinessDate ? (tx.businessDateChangeReason || '') : ''),
      });
    });
  });

  rows.sort((a, b) => new Date(b.editedAt || 0) - new Date(a.editedAt || 0));

  res.status(200).json({ success: true, data: rows });
});

module.exports = { getModifiedBillsReport };
