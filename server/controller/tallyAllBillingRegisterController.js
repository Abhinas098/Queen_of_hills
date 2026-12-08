// All Billing Register — combined Tally feed (2026-11-11, manager request; broadened 2026-11-17
// per manager follow-up via the user). A brand-new, standalone endpoint — does NOT touch any of
// the 4 existing per-module Tally RECEIPT endpoints (tallyController.getTallyReceipts,
// tallyHotelController.getHotelTallyReceipts/getHotelOtherServicesReceipts,
// tallyBanquetController.getBanquetReceipts), which stay BTC/settlement-only by design (they feed
// a Tally Receipt Voucher, which only exists once money actually comes in). This endpoint is a
// different thing: a BILLING REGISTER, same scope as the in-app All Billing Register
// (`AllBillingRegister.jsx`, brain.md §179) — every bill, every payment mode, settled or not —
// just served as an API for Connect Tally's `res.tallyaddons.in` poller instead of client-side.
//
// 2026-11-17 change (manager, via agent, confirmed live): the original version of this file only
// returned the BTC/post-to-room-settled subset (reusing the 4 Receipt endpoints' own mappers +
// filters verbatim) — correct for a Receipt Voucher feed, but the manager's actual ask was "all
// data should show, same as our All Billing Register" (a count of 45-69 vs the UI's 353 for the
// same Sinclairs Nov 1-16 window, confirmed via a live diagnostic script + user sign-off before
// this change). Fixed by broadening each module's query to include every non-void/non-cancelled
// bill (not just the settled-later subset), and adding `dateMode` (mirrors AllBillingRegister.jsx
// §187's own Bill Date / Settlement Date toggle):
//   dateMode=business   (default) — dateFrom/dateTo filtered against the bill's OWN businessDate
//                         (or billBusinessDate for banquet) — when it was raised/billed.
//   dateMode=settlement — dateFrom/dateTo filtered against when the money was actually COLLECTED
//                         (same per-module "money-in" field §187/§191 already define).
// Every row still carries BOTH dates (billDate + paymentReceiptDate) regardless of which mode
// filtered it.
//
// 2026-11-17, second follow-up (manager, via agent): a still-unpaid BTC/Room/Due bill must not
// appear in this feed at all (previously included with status:'pending') — only bills that have
// actually been collected belong here. Also, `mode`/paymentMethod on a bill that WAS billed as
// BTC/Room but has since been settled must show the REAL method collected (cash/card/upi/etc),
// never "btc"/"room" forever — already true by construction (settleTransaction and its hotel/
// walk-in/banquet equivalents overwrite paymentMethod with the real method at settle time), just
// confirmed/explicit here. Each row also now carries a cash/card/upi/bankTransfer/btc/hoAdvance
// breakdown (`paymentSplit()` below), so a single-method OR split-paid bill's actual collected
// amounts are visible per row, not just a single `mode` string.
//
// Still reuses each of the 4 Receipt endpoints' mappers for party/amount/legs/salesLedger shape
// (not re-derived) — only the query scope, date-filter field, and billDate/receiptDate/status
// values are overridden on top, via the thin wrapper below.
//
// Partial Receipt Collection (restaurant only — e.g. SLGRES/26/4684, a room-posted bill later
// collected via the standalone Receipt Collection Register, which never rewrites the bill's own
// `paymentMethod`). Mirrors reportController.getBillingRegister's own already-shipped split
// behavior exactly (user-confirmed against the live UI, 2026-11-17):
//   dateMode=business   — the bill shows as ONE row under its original paymentMethod ("room"),
//                         no leg breakdown. Matches the UI's Bill Date mode ("Room").
//   dateMode=settlement — the whole-bill row is excluded and replaced by one row PER
//                         partialReceipts leg, each on its own receiptDate with its real method
//                         (e.g. "Cash ₹200"). Matches the UI's Settlement Date mode exactly
//                         ("Receipt Collection" in its Item Name column).
// An earlier attempt tried resolving the real method in BUSINESS mode too — reverted, since the
// live UI does NOT do that there. Hotel/Other-Services/Banquet have no equivalent leg-split in
// getBillingRegister today, so none is added here either.

const ExcelJS                = require('exceljs');
const { runHeavy }           = require('../utils/heavyJobs');
const PosTransaction         = require('../models/PosTransaction');
const HotelTransaction       = require('../models/hotel/HotelTransaction');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');
const BanquetReservation     = require('../models/BanquetReservation');
const catchAsync             = require('../middlewares/catchAyncError');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');

const { mapReceipt } = require('./tallyController');
const { mapHotelReceipt, mapOtherServiceReceipt } = require('./tallyHotelController');
const { mapBanquetReceipt } = require('./tallyBanquetController');
const { buildBundledBills, buildPaymentLegs, allocateFifo } = require('../utils/paymentAllocation');

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
// Same "YYYY-MM-DD in IST" convention as AllBillingRegister.jsx's own toLocalISODate — only
// needed as a fallback for a record whose businessDate/billBusinessDate was never backfilled.
function toIstDateStr(date) {
  if (!date) return '';
  return new Date(new Date(date).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// Per-method amount breakdown (2026-11-17, manager request — "which is cash... not calculating")
// — same `pm === X ? total : splitAmt(X)` pattern reportController.getBillingRegister's own row
// builder already uses. `pm` is read off the bill's OWN paymentMethod, which a settlement always
// overwrites to the real collected method (posController.settleTransaction etc.) — so a bill
// originally billed as BTC/Room shows its real Cash/Card/UPI amount here once actually settled,
// not "btc"/"room" forever. Deliberately NOT netted against bundled child bills (unlike
// AllBillingRegister.jsx's own Hotel Checkout "room-only" column) — each row here reports its own
// full amount; a bundled Restaurant/Other-Services/Banquet bill already appears as its own
// separate row too, so summing this column across ALL rows would double-count a bundled bill's
// amount. Flagged as a known difference from the UI's summary-card totals, not fixed here.
// `splitSource` is either a splitPayments-style array ([{method, amount}]) or a plain
// per-method allocation map ({method: amount}) — the latter is what a bundled room-posted
// restaurant bill's own FIFO share of a split HOTEL settlement looks like (see restaurant block
// below), so this accepts both rather than forcing a reshape at every call site.
function paymentSplit(pm, total, splitSource) {
  const splitAmt = (method) => {
    if (Array.isArray(splitSource)) {
      return Number(splitSource.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
    }
    return Number(splitSource?.[method]) || 0;
  };
  const m = (pm || '').toLowerCase();
  return {
    cash:         m === 'cash'         ? total : splitAmt('cash'),
    card:         m === 'card'         ? total : splitAmt('card'),
    upi:          m === 'upi'          ? total : splitAmt('upi'),
    bankTransfer: m === 'banktransfer' ? total : splitAmt('banktransfer'),
    btc:          m === 'btc'          ? total : splitAmt('btc'),
    hoAdvance:    m === 'hoadvance'    ? total : splitAmt('hoadvance'),
  };
}

// Normalises any of the 4 mappers' own {businessDate, receiptDate, billDate, status, ...} shape
// into the manager's requested {billDate, paymentReceiptDate, status, module, ...} shape.
// Deliberately destructures the mapper's own `billDate` out too (mapHotelReceipt/
// mapOtherServiceReceipt both also return a `billDate: tx.paidAt` field alongside
// `businessDate` for the Receipt endpoints' own original purpose) — otherwise `...rest` below
// would silently overwrite the real businessDate-based billDate with that raw paidAt timestamp.
function toAllBillingRegisterRow(moduleName, row, { billDateStr, paymentReceiptDate, status }) {
  const { businessDate, receiptDate, billDate, status: _ignoredStatus, ...rest } = row;
  return {
    module: moduleName,
    billDate: billDateStr,
    paymentReceiptDate,
    status,
    ...rest,
  };
}

async function fetchAllBillingRegisterReceipts(dateFrom, dateTo, dateMode = 'business') {
  const isSettlementMode = dateMode === 'settlement';
  const data = [];

  // ── Restaurant ───────────────────────────────────────────────────────────────────────────────
  {
    const filter = { status: { $ne: 'void' } };
    if (isSettlementMode) {
      // Mirrors reportController.getBillingRegister's own Settlement Date filter (§187/§191) —
      // kept as an intentional, separately-maintained duplicate rather than importing an
      // unexported internal of that controller; if that filter is fixed again, mirror the fix here.
      const range = {};
      if (dateFrom) range.$gte = istDayStart(dateFrom);
      if (dateTo)   range.$lte = istDayEnd(dateTo);
      const parentHotelTx = await HotelTransaction.find({ paidAt: range }).select('restaurantBillIds').lean();
      const idsSettledViaParent = parentHotelTx.flatMap((h) => h.restaurantBillIds || []);
      filter.$or = [
        { btcSettledAt: range },
        { btcSettledAt: null, roomSettledAt: range },
        { btcSettledAt: null, roomSettledAt: null, settledViaHotel: { $ne: true }, paymentMethod: { $ne: 'btc' }, paidAt: range },
        { settledViaHotel: true, roomSettledAt: null, _id: { $in: idsSettledViaParent } },
      ];
      // Partial Receipt Collection exclusion (mirrors reportController.getBillingRegister's own
      // 2026-11-03 fix, same reasoning verbatim) — a bill with partialReceipts must NOT match the
      // whole-bill $or above; it's represented by its own per-leg row(s) below instead, each on
      // its real receiptDate with its real collected method (user-confirmed live, 2026-11-17: the
      // UI's own Settlement Date filter shows SLGRES/26/4684 this way — "Receipt Collection", Cash
      // ₹200 — while Bill Date mode still shows it as one "Room" row; ONLY settlement mode splits).
      filter.$and = [{ $or: [{ partialReceipts: { $exists: false } }, { partialReceipts: { $size: 0 } }] }];
    } else if (dateFrom || dateTo) {
      filter.businessDate = {};
      if (dateFrom) filter.businessDate.$gte = dateFrom;
      if (dateTo)   filter.businessDate.$lte = dateTo;
    }

    const transactions = await PosTransaction.find(filter).lean();

    // Real settled method for a room-posted bill (mirrors reportController.getBillingRegister's
    // own hotelSettlementByTxId/hotelSplitAllocationByTxId, lines ~383-433) — a bundled
    // restaurant bill's own paymentMethod stays 'room' forever (never rewritten); the REAL method
    // actually collected lives on the parent HotelTransaction's own paymentMethod/splitPayments.
    // Without this, a room-posted bill later paid Cash at hotel checkout showed mode:"room" here
    // instead of "cash" (confirmed live, SLGRES/26/4684, 2026-11-17).
    const settledViaHotelIds = transactions.filter((tx) => tx.settledViaHotel).map((tx) => String(tx._id));
    const hotelSettlementByTxId = {};
    const hotelSplitAllocationByTxId = {};
    const hotelSplitLegsByTxId = {};
    if (settledViaHotelIds.length) {
      const hotelTxs = await HotelTransaction.find({ restaurantBillIds: { $in: settledViaHotelIds } })
        .select('paymentMethod splitPayments restaurantBillIds banquetBillIds otherServiceBillIds booking billNo invoiceNumber totalPaid paidAt upiDetails cardDetails bankTransferDetails chequeDetails')
        .lean();
      for (const htx of hotelTxs) {
        if (htx.paymentMethod !== 'split') {
          // Carries the parent HotelTransaction's own payment-mode details (card number, UPI txn
          // id, bank UTR, cheque no) alongside the method — a room-posted restaurant bill's OWN
          // cardDetails/upiDetails/etc are never populated (it was billed as "room", not "card"),
          // so without this the restaurant row's payment details stayed empty even though the
          // real card number is known, on the hotel FO bill (manager request, 2026-11-22).
          (htx.restaurantBillIds || []).forEach((id) => {
            hotelSettlementByTxId[String(id)] = {
              method:              htx.paymentMethod,
              cardDetails:         htx.cardDetails || null,
              upiDetails:          htx.upiDetails || null,
              bankTransferDetails: htx.bankTransferDetails || null,
              chequeDetails:       htx.chequeDetails || null,
            };
          });
          continue;
        }
        // eslint-disable-next-line no-await-in-loop
        const bundledBills = await buildBundledBills(htx);
        const legs = buildPaymentLegs(htx, null);
        const allocation = allocateFifo(bundledBills, legs);
        bundledBills.forEach((b) => {
          if (b.source !== 'restaurant') return;
          const restaurantId = b.key.replace('restaurant:', '');
          const pieces = allocation.get(b.key) || [];
          const perMethod = {};
          pieces.forEach((piece) => { perMethod[piece.method] = (perMethod[piece.method] || 0) + piece.amount; });
          hotelSplitAllocationByTxId[restaurantId] = perMethod;
          // Split-FO card/UPI/bank gap fix (2026-11-23) — allocateFifo's pieces already carry
          // cardNo/cardUtrId/upiTransactionId/upiApp/bankName/utrId per piece, but only the bare
          // amount was ever kept here, so a restaurant bill bundled into a split-paid FO checkout
          // (e.g. part card + part cash) showed its split amounts correctly but with no card
          // number on the card leg. Kept alongside perMethod (not instead of) since paymentSplit's
          // amount totals still need one amount per method, summed, not one row per piece.
          hotelSplitLegsByTxId[restaurantId] = pieces;
        });
      }
    }

    transactions.forEach((tx) => {
      const pm = (tx.paymentMethod || '').toLowerCase();
      const isPending = (pm === 'btc' || pm === 'room') && !tx.btcSettledAt && !tx.roomSettledAt && !tx.settledViaHotel;
      if (isPending) return; // not yet actually paid — excluded (manager request, 2026-11-17)

      const hotelSettlement   = pm === 'room' ? hotelSettlementByTxId[String(tx._id)] : null;
      const realSettledMethod = hotelSettlement?.method || null;
      const splitAllocation   = (pm === 'room' && !realSettledMethod) ? hotelSplitAllocationByTxId[String(tx._id)] : null;
      const resolvedMethod    = (realSettledMethod || (splitAllocation ? 'split' : tx.paymentMethod) || '').toLowerCase();
      const total             = Number(tx.totalPaid) || 0;

      const row = mapReceipt(tx);
      row.mode = resolvedMethod || row.mode;
      Object.assign(row, paymentSplit(resolvedMethod, total, splitAllocation || tx.splitPayments));
      // Card/UPI/bank number fix for a room-posted restaurant bill bundled into an FO checkout
      // (2026-11-23 — supersedes a 2026-11-22 attempt that patched a `row.payment` object; dead
      // code, since mapReceipt (restaurant) never builds a `payment` field — only mapTransaction,
      // a different mapper, does — so that patch never actually ran). mapReceipt built row.legs
      // off the restaurant bill's OWN paymentMethod/cardDetails ('room'/empty, never rewritten —
      // see hotelSettlementByTxId's comment above); the real instrument lives on the parent
      // HotelTransaction. Single whole-method FO settlement → one leg, patched in place.
      if (hotelSettlement && row.legs?.[0]) {
        row.legs[0].method           = resolvedMethod;
        row.legs[0].cardNo           = resolvedMethod === 'card'         ? (hotelSettlement.cardDetails?.cardNo || '')         : '';
        row.legs[0].cardUtrId        = resolvedMethod === 'card'         ? (hotelSettlement.cardDetails?.utrId || '')          : '';
        row.legs[0].upiTransactionId = resolvedMethod === 'upi'          ? (hotelSettlement.upiDetails?.transactionId || '')   : '';
        row.legs[0].upiApp           = resolvedMethod === 'upi'          ? (hotelSettlement.upiDetails?.app || '')             : '';
        row.legs[0].bankName         = resolvedMethod === 'banktransfer' ? (hotelSettlement.bankTransferDetails?.bankName || '') : '';
        row.legs[0].utrId            = resolvedMethod === 'banktransfer' ? (hotelSettlement.bankTransferDetails?.utrId || '')    : '';
      }
      // Split FO settlement (e.g. part card + part cash) — allocateFifo's pieces (hotelSplitLegsByTxId,
      // see that block's comment above) already carry the real cardNo/upiTransactionId/bankName/utrId
      // per method; replace mapReceipt's single 'room' leg with one leg per piece so the card leg
      // carries its real card number instead of being blank.
      const splitLegs = (pm === 'room' && !realSettledMethod) ? hotelSplitLegsByTxId[String(tx._id)] : null;
      if (splitLegs && splitLegs.length) {
        row.legs = splitLegs.map((p) => ({
          method: p.method, amount: p.amount,
          upiTransactionId: p.upiTransactionId || '', upiApp: p.upiApp || '',
          cardNo: p.cardNo || '', cardUtrId: p.cardUtrId || '',
          bankName: p.bankName || '', utrId: p.utrId || '',
          paymentDate: null,
        }));
      }
      data.push(toAllBillingRegisterRow('restaurant', row, {
        billDateStr: tx.businessDate || toIstDateStr(tx.paidAt || tx.createdAt),
        paymentReceiptDate: tx.btcSettledAt || tx.roomSettledAt || tx.paidAt,
        status: 'settled',
      }));
    });

    // Partial Receipt Collection — one row per leg (mirrors reportController.getBillingRegister's
    // own partialLegRows, same particulars:'Receipt Collection' convention), settlement mode only.
    if (isSettlementMode) {
      const range = {};
      if (dateFrom) range.$gte = istDayStart(dateFrom);
      if (dateTo)   range.$lte = istDayEnd(dateTo);
      const partialLegTx = await PosTransaction.find({ status: { $ne: 'void' }, 'partialReceipts.0': { $exists: true } })
        .select('billNo invoiceNumber custName customerPhone companyName gstin businessDate partialReceipts')
        .lean();
      for (const tx of partialLegTx) {
        for (const leg of (tx.partialReceipts || [])) {
          if (!leg.amount || !leg.receiptDate) continue;
          const t = new Date(leg.receiptDate).getTime();
          if (range.$gte && t < range.$gte.getTime()) continue;
          if (range.$lte && t > range.$lte.getTime()) continue;
          const legMode = (leg.mode || 'cash').toLowerCase();
          const amt = Number(leg.amount) || 0;
          data.push({
            module: 'restaurant',
            billDate: tx.businessDate || '',
            paymentReceiptDate: leg.receiptDate,
            status: 'settled',
            source: 'restaurant',
            txId: String(tx._id),
            billNo: tx.billNo || tx.invoiceNumber || '—',
            party: {
              name:    tx.custName      || '',
              phone:   tx.customerPhone || '',
              company: tx.companyName   || '',
              gstin:   tx.gstin         || '',
            },
            amount: amt,
            mode: legMode,
            legs: [],
            salesLedger: 'Restaurant Sales',
            ...paymentSplit(legMode, amt, null),
          });
        }
      }
    }
  }

  // ── Hotel Checkout / BTC+HO-Advance ─────────────────────────────────────────────────────────
  {
    const filter = { active: true, status: { $in: ['paid', 'settlement_pending'] } };
    if (isSettlementMode) {
      const range = {};
      if (dateFrom) range.$gte = istDayStart(dateFrom);
      if (dateTo)   range.$lte = istDayEnd(dateTo);
      filter.$or = [
        { settledFromPendingAt: range },
        { settledFromPendingAt: null, paidAt: range },
      ];
    } else if (dateFrom || dateTo) {
      filter.businessDate = {};
      if (dateFrom) filter.businessDate.$gte = dateFrom;
      if (dateTo)   filter.businessDate.$lte = dateTo;
    }

    const transactions = await HotelTransaction.find(filter).limit(10000).lean();
    const mapped = await Promise.all(transactions.map(mapHotelReceipt));
    mapped.forEach((row, i) => {
      const tx = transactions[i];
      if (tx.status === 'settlement_pending') return; // not yet actually paid — excluded
      Object.assign(row, paymentSplit(tx.paymentMethod, Number(tx.totalPaid) || 0, tx.splitPayments));
      data.push(toAllBillingRegisterRow('hotel', row, {
        billDateStr: tx.businessDate || toIstDateStr(tx.paidAt || tx.createdAt),
        paymentReceiptDate: tx.settledFromPendingAt || tx.paidAt,
        status: 'settled',
      }));
    });
  }

  // ── Other Services ───────────────────────────────────────────────────────────────────────────
  // Deliberately NOT excluding hotelBookingId-tagged bills (unlike the real Tally Other Services
  // Receipt endpoint, which does — that one's bundled into the Hotel Checkout's own Receipt
  // Voucher instead, so counting both would double-count the MONEY). This Billing Register mirrors
  // AllBillingRegister.jsx's own convention instead (confirmed live, 2026-11-17): a room-tagged
  // Other Services bill still gets its own row here — the hotel checkout bill only nets that
  // amount out of its own room-only total, it never drops the walk-in bill's row entirely.
  {
    const filter = { active: true, status: { $ne: 'void' } };
    if (isSettlementMode) {
      const range = {};
      if (dateFrom) range.$gte = istDayStart(dateFrom);
      if (dateTo)   range.$lte = istDayEnd(dateTo);
      filter.$or = [
        { settledAt: range },
        { settledAt: null, paidAt: range },
      ];
    } else if (dateFrom || dateTo) {
      filter.businessDate = {};
      if (dateFrom) filter.businessDate.$gte = dateFrom;
      if (dateTo)   filter.businessDate.$lte = dateTo;
    }

    const transactions = await HotelWalkInTransaction.find(filter).limit(10000).lean();

    // Same gap/fix as restaurant's hotelSettlementByTxId above (2026-11-22) — a room-tagged Other
    // Services bill gets settledMethod bulk-copied at hotel checkout (hotelBillingController.js
    // lines ~547-559 direct checkout, ~701-713 later BTC-pending settle), but NEVER its
    // cardDetails/upiDetails/bankTransferDetails — those stay whatever they were at bill creation
    // (empty, since a postToRoom bill is never paid directly). The real details live only on the
    // parent HotelTransaction. Looked up the same way, via otherServiceBillIds this time.
    const roomTaggedIds = transactions.filter((tx) => tx.postToRoom && tx.settled).map((tx) => String(tx._id));
    const hotelSettlementByOsId = {};
    const hotelSplitAllocationByOsId = {};
    if (roomTaggedIds.length) {
      const hotelTxs = await HotelTransaction.find({ otherServiceBillIds: { $in: roomTaggedIds } })
        .select('paymentMethod splitPayments restaurantBillIds banquetBillIds otherServiceBillIds booking billNo invoiceNumber totalPaid paidAt upiDetails cardDetails bankTransferDetails chequeDetails')
        .lean();
      for (const htx of hotelTxs) {
        if (htx.paymentMethod !== 'split') {
          (htx.otherServiceBillIds || []).forEach((id) => {
            hotelSettlementByOsId[String(id)] = {
              method:              htx.paymentMethod,
              cardDetails:         htx.cardDetails || null,
              upiDetails:          htx.upiDetails || null,
              bankTransferDetails: htx.bankTransferDetails || null,
              chequeDetails:       htx.chequeDetails || null,
            };
          });
          continue;
        }
        // eslint-disable-next-line no-await-in-loop
        const bundledBills = await buildBundledBills(htx);
        const legs = buildPaymentLegs(htx, null);
        const allocation = allocateFifo(bundledBills, legs);
        bundledBills.forEach((b) => {
          if (b.source !== 'other-services') return;
          const osId = b.key.replace('other-service:', '');
          const perMethod = {};
          (allocation.get(b.key) || []).forEach((piece) => { perMethod[piece.method] = (perMethod[piece.method] || 0) + piece.amount; });
          hotelSplitAllocationByOsId[osId] = perMethod;
        });
      }
    }

    transactions.forEach((tx) => {
      if (tx.settled === false) return; // not yet actually paid — excluded
      const row = mapOtherServiceReceipt(tx);
      const hotelSettlement = tx.postToRoom ? hotelSettlementByOsId[String(tx._id)] : null;
      const splitAllocation = (tx.postToRoom && !hotelSettlement) ? hotelSplitAllocationByOsId[String(tx._id)] : null;
      const actualMethod = tx.settledMethod || tx.paymentMethod || '—';
      row.mode = actualMethod;
      Object.assign(row, paymentSplit(actualMethod, Number(tx.totalPaid) || 0, splitAllocation || tx.splitPayments));
      // Same non-split-only caveat as restaurant's identical override above. mapOtherServiceReceipt
      // (like mapReceipt — see that comment, 2026-11-23) has no row.payment object; its details
      // live in row.legs[0] instead, so that's what gets corrected here.
      if (hotelSettlement && row.legs?.[0]) {
        const m = (actualMethod || '').toLowerCase();
        row.legs[0].cardNo           = m === 'card'         ? (hotelSettlement.cardDetails?.cardNo || '')         : '';
        row.legs[0].cardUtrId        = m === 'card'         ? (hotelSettlement.cardDetails?.utrId || '')          : '';
        row.legs[0].upiTransactionId = m === 'upi'          ? (hotelSettlement.upiDetails?.transactionId || '')   : '';
        row.legs[0].upiApp           = m === 'upi'          ? (hotelSettlement.upiDetails?.app || '')             : '';
        row.legs[0].bankName         = m === 'banktransfer' ? (hotelSettlement.bankTransferDetails?.bankName || '') : '';
        row.legs[0].utrId            = m === 'banktransfer' ? (hotelSettlement.bankTransferDetails?.utrId || '')    : '';
      }
      data.push(toAllBillingRegisterRow('otherServices', row, {
        billDateStr: tx.businessDate || toIstDateStr(tx.paidAt || tx.createdAt),
        paymentReceiptDate: tx.settledAt || tx.paidAt,
        status: 'settled',
      }));
    });
  }

  // ── Banquet ──────────────────────────────────────────────────────────────────────────────────
  // billHotelBookingId:null — a banquet function billed to a hotel room is excluded here; its
  // money is collected at that room's Hotel Checkout instead (same double-count guard §179/§190
  // already document for the in-app register).
  {
    const filter = {
      isActive: true,
      status: { $ne: 'cancelled' },
      billStatus: { $in: ['paid', 'settlement_pending'] },
      billHotelBookingId: null,
    };
    if (isSettlementMode) {
      const range = {};
      if (dateFrom) range.$gte = istDayStart(dateFrom);
      if (dateTo)   range.$lte = istDayEnd(dateTo);
      filter.$or = [
        { billSettledFromPendingAt: range },
        { billSettledFromPendingAt: null, billPaidAt: range },
        { billSettledFromPendingAt: null, billPaidAt: null, updatedAt: range },
      ];
    } else if (dateFrom || dateTo) {
      filter.billBusinessDate = {};
      if (dateFrom) filter.billBusinessDate.$gte = dateFrom;
      if (dateTo)   filter.billBusinessDate.$lte = dateTo;
    }

    const reservations = await BanquetReservation.find(filter).limit(10000).lean();
    reservations.forEach((r) => {
      if (r.billStatus === 'settlement_pending') return; // not yet actually paid — excluded
      const row = mapBanquetReceipt(r);
      Object.assign(row, paymentSplit(r.billPaymentMethod, Number(r.billFinalAmount) || 0, r.billSplitPayments));
      data.push(toAllBillingRegisterRow('banquet', row, {
        billDateStr: r.billBusinessDate || toIstDateStr(r.billPaidAt || r.updatedAt),
        paymentReceiptDate: r.billSettledFromPendingAt || r.billPaidAt || r.updatedAt,
        status: 'settled',
      }));
    });
  }

  data.sort((a, b) => new Date(b.paymentReceiptDate || 0) - new Date(a.paymentReceiptDate || 0));
  return data;
}

// format=xlsx (manager request, 2026-11-22, via Amit Sir Tally) — same query/filters as the JSON
// response above, just streamed back as a workbook instead of res.json(). Flat columns only — no
// legs/splitPayments nesting — since this is for a manual Excel download, not the Connect Tally
// poller (which still gets the JSON shape unchanged when format is omitted).
async function sendAsXlsx(res, data) {
  const workbook  = new ExcelJS.Workbook();
  const sheet     = workbook.addWorksheet('All Billing Register');
  sheet.columns = [
    { header: 'Module',          key: 'module',     width: 14 },
    { header: 'Bill No',         key: 'billNo',      width: 18 },
    { header: 'Bill Date',       key: 'billDate',    width: 14 },
    { header: 'Settlement Date', key: 'receiptDate', width: 20 },
    { header: 'Status',         key: 'status',       width: 10 },
    { header: 'Customer Name',  key: 'custName',     width: 24 },
    { header: 'Phone',          key: 'phone',        width: 14 },
    { header: 'Company',        key: 'company',      width: 22 },
    { header: 'GSTIN',          key: 'gstin',         width: 18 },
    { header: 'Amount',         key: 'amount',        width: 14 },
    { header: 'Payment Mode',   key: 'mode',          width: 14 },
    { header: 'Cash',           key: 'cash',          width: 12 },
    { header: 'Card',           key: 'card',          width: 12 },
    { header: 'Card No',        key: 'cardNo',        width: 14 },
    { header: 'Card UTR',       key: 'cardUtr',       width: 20 },
    { header: 'UPI',            key: 'upi',           width: 12 },
    { header: 'Bank Transfer',  key: 'bankTransfer',  width: 14 },
    { header: 'BTC',            key: 'btc',           width: 12 },
    { header: 'HO Advance',     key: 'hoAdvance',     width: 14 },
    { header: 'Sales Ledger',   key: 'salesLedger',   width: 22 },
  ];
  sheet.getRow(1).font = { bold: true };

  data.forEach((row) => {
    sheet.addRow({
      module:       row.module || '',
      billNo:       row.billNo || '',
      billDate:     row.billDate || '',
      receiptDate:  row.paymentReceiptDate ? new Date(row.paymentReceiptDate).toISOString().slice(0, 10) : '',
      status:       row.status || '',
      custName:     row.party?.name    || '',
      phone:        row.party?.phone   || '',
      company:      row.party?.company || '',
      gstin:        row.party?.gstin   || '',
      amount:       Number(row.amount) || 0,
      mode:         row.mode || '',
      cash:         Number(row.cash)         || 0,
      card:         Number(row.card)         || 0,
      cardNo:       (row.legs || []).filter((l) => (l.method || '').toLowerCase() === 'card' && l.cardNo).map((l) => l.cardNo).join(', '),
      cardUtr:      (row.legs || []).filter((l) => (l.method || '').toLowerCase() === 'card' && l.cardUtrId).map((l) => l.cardUtrId).join(', '),
      upi:          Number(row.upi)          || 0,
      bankTransfer: Number(row.bankTransfer) || 0,
      btc:          Number(row.btc)          || 0,
      hoAdvance:    Number(row.hoAdvance)    || 0,
      salesLedger:  row.salesLedger || '',
    });
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="all-billing-register.xlsx"');
  await workbook.xlsx.write(res);
  res.end();
}

const getAllBillingRegisterReceipts = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, dateMode, format } = req.query;
  const load = () => fetchAllBillingRegisterReceipts(dateFrom, dateTo, dateMode === 'settlement' ? 'settlement' : 'business');

  // An Excel download is the heavy case: it waits its turn so a few of them cannot slow the whole server.
  if (format === 'xlsx') {
    return runHeavy(async () => sendAsXlsx(res, await load()));
  }
  const data = await load();

  res.status(200).json({
    success: true,
    status:  200,
    message: 'All Billing Register receipts fetched successfully',
    count:   data.length,
    data,
  });
});

module.exports = { getAllBillingRegisterReceipts, fetchAllBillingRegisterReceipts };
