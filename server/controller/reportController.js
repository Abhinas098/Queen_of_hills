'use strict';

const { billAmount } = require("../utils/billAmount");
const { batchMenuData, buildTaxedItems } = require("../utils/restaurantBillItems");
const { PARTS, separates, partReader } = require("../utils/barBill");
const { rowsOfKind } = require("../utils/billKind");
const { happyHourFields } = require('../utils/happyHourLine');
const mongoose = require('mongoose');

const Order              = require('../models/Order');
const PosTransaction     = require('../models/PosTransaction');
const MenuItem           = require('../models/MenuItem');
const CashierCashRecord  = require('../models/CashierCashRecord');
// Deleted Bills Report only — every other export in this file is Restaurant/PosTransaction-scoped,
// these three are pulled in solely for getDeletedBillsReport's cross-module query (2026-08-22).
const HotelTransaction       = require('../models/hotel/HotelTransaction');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');
const BanquetReservation     = require('../models/BanquetReservation');
const HotelBooking           = require('../models/hotel/HotelBooking');
const { addItemKinds, discardedRegisterRows } = require('../utils/modifiedTickets');
const { ticketsEnabled } = require('../utils/ticketDocuments');
const { ticketRows } = require('../utils/ticketRegister');
const { sanitizeEditLog, stripOrderNoFromAudit } = require('../utils/auditText');
const OrderTicket = require('../models/OrderTicket');
const catchAsync     = require('../middlewares/catchAyncError');
const { findPosHeldBillIds, withoutPosHeldBills } = require('../utils/posHeldBill');
const { collectionLegs } = require('../utils/restaurantCollections');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');
// Split-payment bundled-bill allocation (2026-10-29, All Billing Register Cash/Card gap fix) —
// same FIFO allocation already proven correct for Tally's Receipt Voucher. Used below so a
// restaurant bill bundled into a SPLIT-paid hotel checkout gets its real share of cash/card
// instead of showing 0 — see the hotelSettlementByTxId block's own comment for the full story.
const { allocateFifo, buildBundledBills, buildPaymentLegs } = require('../utils/paymentAllocation');

// A checkout can include several confirmed orders/KOTs billed together (multiple
// rounds on one table, or merged tables) — `tx.orders` carries all of them, `tx.order`
// is kept only as a single-order fallback for transactions created before that field
// existed. Always read items via these helpers, never via `tx.order.items` directly.
function getTxOrderDocs(tx) {
  return (tx.orders && tx.orders.length ? tx.orders : [tx.order]).filter(Boolean);
}
// Item snapshot (2026-11-12, agent.md bug fix) — this file's OWN separate copy of getTxItems
// (distinct from server/utils/restaurantBillItems.js's — found only by grepping every call site,
// not by memory, per agent.md §2) must honor the same frozen `PosTransaction.items` snapshot or
// every report built here (Billing Register, Dashboard, Daily Sales, Category Sale, Waiter
// Report, Void Bill Report) keeps reading the live, possibly-incomplete order even after the
// checkout-side fix.
function getTxItems(tx) {
  if (Array.isArray(tx.items) && tx.items.length) {
    return tx.items.map((i) => (typeof i.toObject === "function" ? i.toObject() : i));
  }
  return getTxOrderDocs(tx).flatMap((o) => o.items || []);
}

// Snapshot category hydration (2026-11-14, agent.md bug fix) — the 2026-11-12 item-snapshot fix
// above stores `tx.items[].menuItem` as a bare ObjectId (posController.js's snapshotBillItems),
// not the populated document every category-bucketing report here expects. Any report reading
// `item.menuItem?.category` off a snapshot item got undefined for every bill checked out since
// then, silently miscounting Beverage/Bar Sale as Food Sale (confirmed live: a tenant's Beverage
// Sale showing ₹0 despite real beverage sales in Billing Register). Batch-resolves category by
// `itemId` instead — same fallback-by-itemId convention getBillingRegister's hsnByItemId already
// uses for the identical populate gap.
async function fetchCategoryByItemId(transactions) {
  const ids = new Set();
  transactions.forEach((tx) => {
    getTxItems(tx).forEach((i) => {
      if (i.isOpenItem) return;
      const hasCategory = i.menuItem && typeof i.menuItem === 'object' && i.menuItem.category;
      if (!hasCategory && i.itemId && /^[0-9a-fA-F]{24}$/.test(i.itemId)) ids.add(i.itemId);
    });
  });
  if (!ids.size) return {};
  const menuItems = await MenuItem.find({ _id: { $in: [...ids] } }).select('category categoryLabel hsn isLiquor').lean();
  return Object.fromEntries(menuItems.map((m) => [String(m._id), {
    category: m.category || '', categoryLabel: m.categoryLabel || '', hsn: m.hsn || '', isLiquor: !!m.isLiquor,
  }]));
}

// Resolves one item's category/categoryLabel/hsn: prefers an already-populated `menuItem`
// (live-order path, or a pre-11-12 snapshot bill), falls back to the itemId-keyed map above.
function resolveItemMenu(item, categoryByItemId) {
  if (item.menuItem && typeof item.menuItem === 'object' && item.menuItem.category) return item.menuItem;
  return categoryByItemId[String(item.itemId || '')] || {};
}

const POPULATE_ORDERS_WITH_ITEMS = (select, menuSelect) => [
  { path: 'order',  select, populate: { path: 'items.menuItem', select: menuSelect } },
  { path: 'orders', select, populate: { path: 'items.menuItem', select: menuSelect } },
];

// One KOT Register row per live numbered KOT: its own number and the value of its food.
async function kotTicketRows({ dateFrom, dateTo, search }) {
  const filter = { kind: 'KOT', status: { $ne: 'cancelled' } };
  if (dateFrom || dateTo) {
    filter.sentAt = {};
    if (dateFrom) filter.sentAt.$gte = istDayStart(dateFrom);
    if (dateTo)   filter.sentAt.$lte = istDayEnd(dateTo);
  }
  const term = String(search || '').trim().slice(0, 60);
  if (term) {
    const pattern = { $regex: term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    filter.$or = [{ ticketNo: pattern }, { tableName: pattern }, { orderNo: pattern }, { 'items.name': pattern }];
  }
  const tickets = await OrderTicket.find(filter).sort({ sentAt: -1, serial: -1 }).limit(2000).lean();
  return (await ticketRows(tickets)).map(({ number, lines, ticket, ...row }) => ({ ...row, kotNo: number, area: row.area || '—', remark: '' }));
}

// KitchenTickets are deleted on checkout, so we source history from Orders.
// Any order that moved past "ordering" had a KOT raised against it.
const getKotRegister = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, search, status } = req.query;

  // Cancel KOT Report reuses this endpoint with ?status=cancelled instead of the
  // default "everything that ever got a KOT except still-drafting/cancelled orders" scope
  // (agent.md, 2026-09-10) — cancelled orders shouldn't clutter the main register, they have
  // their own dedicated Cancel KOT Report for that.
  const filter = status ? { status } : { status: { $nin: ['ordering', 'cancelled'] } };

  if (dateFrom || dateTo) {
    filter.startedAt = {};
    if (dateFrom) filter.startedAt.$gte = istDayStart(dateFrom);
    if (dateTo)   filter.startedAt.$lte = istDayEnd(dateTo);
  }

  if (search && search.trim()) {
    filter.$or = [
      { orderNo:   { $regex: search.trim(), $options: 'i' } },
      { tableName: { $regex: search.trim(), $options: 'i' } },
    ];
  }

  let orders = await Order.find(filter)
    .populate('table', 'code name area')
    .sort({ startedAt: -1 })
    .lean();

  // Separate KOT / BOT: the register lists the numbered KOTs (food only), added below. An order is
  // listed whole, as before, only when it has no KOT or BOT at all (taken before the switch).
  const numbered = ticketsEnabled(req) && !status && req.query.kinds !== '1';
  if (numbered && orders.length) {
    const ticketed = new Set((await OrderTicket.distinct('items.order', { 'items.order': { $in: orders.map((o) => o._id) } })).map(String));
    orders = orders.filter((o) => !ticketed.has(String(o._id)));
  }

  const orderIds = orders.map((o) => o._id);
  const transactions = await PosTransaction.find({
    $or: [{ order: { $in: orderIds } }, { orders: { $in: orderIds } }],
    // A voided bill collected nothing — excluding it here (same convention as every other
    // PosTransaction report query in this file) makes `amount` fall back to the order's own
    // total instead of showing the cancelled bill's amount as if it were still collected.
    status: { $ne: "void" },
  })
    .select('order orders totalPaid roundOff paymentMethod splitPayments custName')
    .lean();
  const txAmountById = new Map();
  // HO Advance (2026-08-08) — was hardcoded 0 here too (same dead-column history as Billing
  // Register's own hoAdvance field, now fixed above in getBillingRegister).
  const txHoAdvanceById = new Map();
  // One bill covering several KOTs (merged tables / multiple rounds billed together) —
  // 2026-10-01 fix: the bill's totalPaid used to be written onto EVERY KOT in it, so each KOT row
  // showed the whole bill amount (e.g. 3 KOTs all showing ₹1,701). A multi-order bill's total is
  // not any single KOT's amount, so those KOTs fall back to their own amount below; only a bill
  // with exactly one KOT still shows the collected amount, as before.
  const multiOrderTxs = [];
  transactions.forEach((tx) => {
    const ids = [...new Set((tx.orders && tx.orders.length ? tx.orders : [tx.order]).filter(Boolean).map(String))];
    // Round-off fix (2026-10-31, agent.md) — totalPaid alone is the raw pre-round-off amount
    // (e.g. 473.35); the bill actually collected/printed totalPaid+roundOff (473). Same fix
    // applied across every report below that read totalPaid alone.
    const total = billAmount(tx);
    const pm = String(tx.paymentMethod || '').toLowerCase();
    const hoAdvance = pm === 'hoadvance'
      ? total
      : (pm === 'split'
          ? (tx.splitPayments || []).filter((p) => String(p.method || '').toLowerCase() === 'hoadvance')
              .reduce((s, p) => s + (Number(p.amount) || 0), 0)
          : 0);
    if (ids.length > 1) {
      multiOrderTxs.push({ ids, hoAdvance });
      return;
    }
    ids.forEach((id) => {
      txAmountById.set(id, total);
      txHoAdvanceById.set(id, hoAdvance);
    });
  });

  const rows = orders.map((o, idx) => {
    // Single Item Cancel (2026-08-10) — a cancelled item was never collected; excluded from both
    // the last-resort amount fallback and the particulars list (o.totalAmount/subtotal above it
    // in the amount fallback chain, and txAmt, already exclude it via calculateTotals()).
    const liveItems  = (o.items || []).filter((i) => i.status !== 'cancelled');
    const kotAmt     = liveItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
    const particulars = liveItems.map((i) => `${i.name} ×${i.quantity}`).join(', ') || '';
    const txAmt  = txAmountById.get(String(o._id)) || 0;
    const amount = txAmt > 0
      ? txAmt
      : (Number(o.totalAmount) > 0 ? Number(o.totalAmount)
        : (Number(o.subtotal) > 0 ? Number(o.subtotal) : kotAmt));

    return {
      sl:            idx + 1,
      date:          o.startedAt,
      kotNo:         o.orderNo,
      // Room-service orders have no table — show the room number there instead of a blank dash.
      tableName:     o.orderType === 'room-service'
        ? `Room ${o.hotelRoomNumber || '—'}`
        : (o.tableName || o.table?.name || '—'),
      tableCode:     o.tableCode || o.table?.code || '—',
      area:          o.table?.area || '—',
      arrivalTime:   o.startedAt,
      departureTime: o.closedAt || null,
      particulars,
      pax:           Number(o.guests) || 1,
      amount,
      hoAdvance:     txHoAdvanceById.get(String(o._id)) || 0,
      orderType:     o.orderType || 'dine-in',
      status:        o.status,
      remark:        o.cancelRemark || '',
      orderId:       String(o._id),
      editLog:       sanitizeEditLog(o.editLog || []),
    };
  });

  // HO Advance on a multi-KOT bill — split across that bill's KOTs in proportion to each KOT's own
  // amount, so the column adds up to the bill's HO Advance instead of repeating it on every row.
  multiOrderTxs.forEach(({ ids, hoAdvance }) => {
    if (!(hoAdvance > 0)) return;
    const present = rows.filter((r) => ids.includes(r.orderId));
    const sum = present.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    if (!(sum > 0)) return;
    present.forEach((r) => { r.hoAdvance = Math.round(hoAdvance * (Number(r.amount) || 0) / sum * 100) / 100; });
  });

  if (numbered) {
    rows.push(...(await kotTicketRows({ dateFrom, dateTo, search })));
    rows.sort((a, b) => new Date(b.date) - new Date(a.date));
    rows.forEach((row, index) => { row.sl = index + 1; });
  }

  // Cancel Order Report with separate KOT / BOT: say which each item was.
  if (req.query.kinds === '1' && req.tenant?.botEnabled === true) {
    await addItemKinds(rows, orders);
    if (status === 'cancelled') {
      const discarded = await discardedRegisterRows(filter.startedAt);
      const term = String(search || '').trim().toLowerCase();
      rows.push(...discarded.filter((row) => !term || `${row.kotNo} ${row.tableName}`.toLowerCase().includes(term)));
    }
  }

  res.status(200).json({ success: true, status: 200, message: 'KOT Register fetched successfully', count: rows.length, data: rows });
});

// Billing Register — sources from PosTransactions (permanent record, never deleted)
const getBillingRegister = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, search, paymentMethod, gstOnly, orderType, hasDiscount, discountType, guestType, dateMode, isEvent, billKind, pending } = req.query;

  if (billKind && (!PARTS.includes(billKind) || !separates(req))) {
    return res.status(403).json({ success: false, status: 403, message: 'This feature is not enabled for this property' });
  }

  const filter = { status: { $ne: 'void' } };

  // Event Report (2026-11-19, agent.md) — reuses this exact register, pinned to isEvent:true,
  // same "parameterize, don't duplicate" approach as the client's fixedIsEvent prop.
  if (isEvent === 'true') {
    filter.isEvent = true;
  }
  // Partial Receipt Collection (2026-11-03) — set below, inside the settlement-date branch, when a
  // bill with partialReceipts must be excluded from the whole-bill date match and represented by its
  // own leg(s) instead. See that branch's comment for why.
  let settlementRange = null;

  if (gstOnly === 'true') {
    filter.gstin     = { $exists: true, $ne: '' };
    filter.taxAmount = { $gt: 0 };
  }

  // Settlement Date mode (2026-10-23, agent.md, Sinclairs request: "put settlement date wise
  // filter") — filters by when the money was actually COLLECTED instead of the bill's own
  // businessDate. A BTC bill settled later than it was billed must match on btcSettledAt, not
  // paidAt/businessDate; everything else (direct-pay) was collected at billing time, so paidAt is
  // its own settlement date. Still a bounded server-side query (same reasoning as the businessDate
  // filter's own comment — this endpoint has no row cap, the date range must always narrow it),
  // just matching a different field.
  if ((dateFrom || dateTo) && dateMode === 'settlement') {
    const range = {};
    if (dateFrom) range.$gte = istDayStart(dateFrom);
    if (dateTo)   range.$lte = istDayEnd(dateTo);
    // Legacy gap (2026-10-29, user-confirmed decision, agent.md) — a room-posted bill whose own
    // roomSettledAt was never stamped (settledViaHotel:true but roomSettledAt:null — a historical
    // gap, confirmed live: ~90 bills / ₹85,720 in October 2026 alone) must NOT match via its own
    // paidAt — that's only its order-creation time (PosTransaction.paidAt's schema default fires
    // at document creation unconditionally), not a real payment event; paymentMethod stays 'room'
    // forever, meaning no money was ever actually collected on this document. Its real settlement
    // date is its PARENT hotel checkout's own paidAt instead (confirmed live, SLGRES/26/4437 +
    // 4443: both bundled into SLGFOM/26/2220/2221, both settled 27-Oct per the hotel bill's own
    // paidAt, despite the restaurant bill's own paidAt reading 26-Oct). Looked up here so the query
    // itself fetches the right records for a given date, not just a display-only patch.
    const parentHotelTx = await HotelTransaction.find({ paidAt: range }).select('restaurantBillIds').lean();
    const idsSettledViaParent = parentHotelTx.flatMap((h) => h.restaurantBillIds || []);
    // Settlement date = btcSettledAt (BTC collected) || roomSettledAt (room-posted bill collected at
    // the counter) || paidAt (paid at billing, DIRECT-pay only — settledViaHotel bills go through
    // the parent-lookup branch above instead) || a legacy-gap bundled bill's parent checkout date.
    // Fixed 2026-10-23: the old first branch required paymentMethod 'btc', but settleTransaction
    // overwrites paymentMethod with the real mode, so a settled BTC bill was matched on its original
    // paidAt instead. A still-pending whole-bill BTC has no settlement date and stays excluded; a
    // split with an unsettled BTC leg falls back to paidAt (its other legs were collected then).
    filter.$or = [
      { btcSettledAt: range },
      { btcSettledAt: null, roomSettledAt: range },
      { btcSettledAt: null, roomSettledAt: null, settledViaHotel: { $ne: true }, paymentMethod: { $ne: 'btc' }, paidAt: range },
      { settledViaHotel: true, roomSettledAt: null, _id: { $in: idsSettledViaParent } },
    ];
    // Partial Receipt Collection exclusion (2026-11-03) — mirrors getDashboardSummary's
    // withPaidAtCollections. A bill with partialReceipts must never match the whole-bill $or above on
    // its own roomSettledAt/btcSettledAt/paidAt — it's represented by its own leg(s) below instead,
    // each counted on its real receiptDate. Without this, a bill only PARTIALLY collected (remaining
    // due > 0, so none of those three fields match this date) was invisible in this register even
    // though its leg's money was already counted in Day End's own Collections total — confirmed live,
    // 2026-11-03: Day End Collections showed Cash ₹294 but this register's drill-down (which reads
    // this same endpoint) showed zero bills for that date.
    settlementRange = range;
  } else if (dateFrom || dateTo) {
    // Business Date (2026-08-11) — filters by the shared operating-day label instead of paidAt's
    // literal timestamp, so a bill rung up at 12:30 AM still shows under the previous day's report
    // as long as staff haven't rolled the business date forward yet. Plain string compare — no
    // IST-offset math needed here (unlike paidAt, businessDate has no time-of-day component at
    // all). See server/utils/businessDate.js; requires the one-time backfill script for pre-existing
    // bills (server/scripts/backfillBusinessDate.js) to keep showing up in date-filtered results.
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }

  // Take-away / orderType filter and the payment-method filter below both need to combine with
  // $or conditions, so this is declared before either of them now.
  const andConditions = [];

  // Partial Receipt Collection exclusion — see the settlement-date branch above for why.
  if (settlementRange) {
    andConditions.push({ $or: [{ partialReceipts: { $exists: false } }, { partialReceipts: { $size: 0 } }] });
  }

  const pm = (paymentMethod || '').toLowerCase();
  if (pm && pm !== 'all') {
    if (pm === 'split') {
      filter.paymentMethod = 'split';
    } else {
      // Split-leg fix (2026-10-14) — a bill split across methods (e.g. cash + card) is stored with
      // paymentMethod:'split', with the real per-method amounts in splitPayments[]. The old
      // `filter.paymentMethod = pm` here only ever matched a bill paid ENTIRELY in that one method,
      // so picking "Cash" silently excluded a cash+card split bill that genuinely included a cash
      // leg — it only ever showed up under the separate "Split" filter option. Matching
      // splitPayments.method here surfaces it under its own leg's filter too (same fix applied to
      // the Hotel Consolidated Billing Report's client-side equivalent).
      const targetMethods = pm === 'online' ? ['upi', 'wallet'] : [pm]; // Online Sale = UPI + Wallet
      andConditions.push({
        $or: [
          { paymentMethod: { $in: targetMethods } },
          { paymentMethod: 'split', 'splitPayments.method': { $in: targetMethods } },
        ],
      });
    }
  }

  if (hasDiscount === 'true') {
    filter.discountAmount = { $gt: 0 };
  }

  if (discountType && discountType !== 'all') {
    filter.discountType = discountType;
  }

  // Take-away / orderType filter — PosTransaction references Order(s), so resolve IDs first.
  // Matches either the legacy single `order` field or any entry in `orders` (merged checkouts).
  if (orderType && orderType !== 'all') {
    const matchingOrderIds = await Order.find({ orderType }).distinct('_id');
    andConditions.push({ $or: [{ order: { $in: matchingOrderIds } }, { orders: { $in: matchingOrderIds } }] });
  }

  // In-House Guest vs Walk-in (2026-07-11) — a bill is "in-house" the moment it's tagged to a
  // hotel room (hotelRoomNumber set), regardless of whether it was posted to the room or paid
  // directly at the counter (see OrderPanel.jsx's "In-House Guest" vs "Post to Room" buttons).
  // Walk-in also matches transactions saved before this field existed on the schema (field
  // genuinely absent, not just empty) — otherwise old walk-in bills would be silently excluded.
  if (guestType === 'in-house') {
    andConditions.push({ hotelRoomNumber: { $exists: true, $ne: '' } });
  } else if (guestType === 'walk-in') {
    andConditions.push({ $or: [{ hotelRoomNumber: { $exists: false } }, { hotelRoomNumber: '' }] });
  }

  if (search && search.trim()) {
    andConditions.push({
      $or: [
        // Bug fix (2026-08-24, agent.md) — the client's own search box placeholder promises
        // "Search Bill No or Table…" (BillingRegister.jsx), but billNo was never actually in this
        // $or list — only orderNo/tableCode/invoiceNumber, none of which is the real, staff-facing
        // bill number (e.g. "SLGRES/26/007"). Searching by the actual printed bill number silently
        // returned nothing.
        { billNo:        { $regex: search.trim(), $options: 'i' } },
        { orderNo:       { $regex: search.trim(), $options: 'i' } },
        { tableCode:     { $regex: search.trim(), $options: 'i' } },
        { invoiceNumber: { $regex: search.trim(), $options: 'i' } },
      ],
    });
  }

  // pending=true (Dashboard's "Settlement Pending" card): only the bills that can still owe money are
  // loaded, instead of every bill of the range. Wider than needed on purpose; the exact rule is the
  // settlementPending filter applied to the finished rows below.
  if (pending === 'true') {
    andConditions.push({
      $or: [
        { paymentMethod: { $in: ['btc', 'room'] } },
        { 'splitPayments.method': 'btc' },
        { postToRoom: true, settledViaHotel: { $ne: true } },
      ],
    });
  }

  if (andConditions.length) filter.$and = andConditions;

  const transactions = await PosTransaction.find(filter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('guests items startedAt closedAt tableName tableCode orderType roomServiceBillMode waiterName notes', 'hsn'))
    .populate('table', 'code name area')
    .populate('settledBy', 'name')
    .lean();
  // Newest first. Sorted here, not in the query: asked to sort by paidAt, the database walked every
  // bill ever made in paidAt order instead of using the date filter's own index.
  transactions.sort((a, b) => new Date(b.paidAt || 0) - new Date(a.paidAt || 0));

  const missingHsnItemIds = new Set();
  transactions.forEach((tx) => {
    getTxItems(tx).forEach((i) => {
      if (!i.menuItem?.hsn && i.itemId && /^[0-9a-fA-F]{24}$/.test(i.itemId)) {
        missingHsnItemIds.add(i.itemId);
      }
    });
  });
  let hsnByItemId = {};
  if (missingHsnItemIds.size > 0) {
    const menuItems = await MenuItem.find({ _id: { $in: [...missingHsnItemIds] } }).select('hsn').lean();
    hsnByItemId = Object.fromEntries(menuItems.map((m) => [String(m._id), m.hsn || '']));
  }

  // Real settlement method for a room-posted bill collected via hotel checkout (2026-09-11,
  // agent.md) — `paymentMethod` stays "room" forever on the restaurant PosTransaction itself (an
  // origin marker, by design), so Cash/Card/UPI always showed blank for these rows even after the
  // guest actually paid. The real method only ever gets recorded on the HotelTransaction that
  // bundled this bill in with the room + other restaurant bills at checkout — batch-fetched here
  // and mapped back onto each restaurant bill's own row (its own totalPaid, not the hotel
  // transaction's combined total, so multiple restaurant bills bundled into one checkout each
  // still show their own correct amount under the real method). Only meaningful for a single
  // (non-split) hotel settlement here — a split hotel payment can't be attributed to one flat
  // method, so those go through hotelSplitAllocationByTxId below instead.
  const settledViaHotelIds = transactions.filter((tx) => tx.settledViaHotel).map((tx) => String(tx._id));
  let hotelSettlementByTxId = {};
  // Split-payment allocation (2026-10-29, agent.md — real bug, not a design limitation: Day End
  // Report's Collections section reads the hotel transaction's own full splitPayments directly and
  // counts every rupee; this register was silently dropping the bundled restaurant bills' whole
  // share of that split from every Cash/Card/UPI column, undercounting against Day End by exactly
  // the bundled total — confirmed live, SLGFOM/26/2237, ₹7,072 of real cash+card missing). Reuses
  // the same FIFO allocation already proven correct for Tally's Receipt Voucher (buildBundledBills/
  // allocateFifo, server/utils/paymentAllocation.js) so each bundled bill gets its fair,
  // oldest-first share of the split's cash/card/etc — no behavior change to how Tally itself
  // computes this, and no change to a SINGLE-method hotel settlement (still handled by
  // hotelSettlementByTxId above, unchanged).
  let hotelSplitAllocationByTxId = {};
  // Full per-piece legs (method + amount + cardNo/UTR/upiTransactionId/bankName), parallel to
  // hotelSplitAllocationByTxId's amount-only map above — needed to show the real card/UPI/bank
  // reference on a restaurant bill bundled into a split-paid FO checkout (2026-11-24 fix; see the
  // cardDetails/upiDetails/bankTransferDetails override below).
  let hotelSplitLegsByTxId = {};
  // Real settlement date for a room-posted bill (2026-10-29, user-confirmed decision) — a bundled
  // restaurant bill's own paidAt is only its ORDER creation time (PosTransaction.paidAt defaults
  // to Date.now() at document creation, unconditionally — see its own schema comment); for a
  // paymentMethod:'room' bill, no money was ever actually collected on that document at all. The
  // real collection event is the hotel checkout, so this bill's true settlement date is the
  // PARENT hotel transaction's own paidAt — used by AllBillingRegister.jsx as a fallback only when
  // this bill's own roomSettledAt is missing (a legacy gap, confirmed: 90 bills / ₹85,720 in
  // October alone never got roomSettledAt stamped despite settledViaHotel:true). Built from the
  // same hotelTxs loop below, for every bundled restaurant bill regardless of single/split method.
  let hotelPaidAtByTxId = {};
  if (settledViaHotelIds.length) {
    const hotelTxs = await HotelTransaction.find({ restaurantBillIds: { $in: settledViaHotelIds } })
      .select('paymentMethod splitPayments restaurantBillIds banquetBillIds otherServiceBillIds booking billNo invoiceNumber totalPaid paidAt upiDetails cardDetails bankTransferDetails chequeDetails')
      .lean();
    for (const htx of hotelTxs) {
      (htx.restaurantBillIds || []).forEach((id) => {
        hotelPaidAtByTxId[String(id)] = htx.paidAt;
      });
      if (htx.paymentMethod !== 'split') {
        // Card/UPI/bank/cheque reference fix (2026-11-24) — a room-posted restaurant bill's OWN
        // cardDetails/upiDetails/etc are never populated (it was billed as "room", not "card"); the
        // real instrument lives on the parent HotelTransaction. Only the method string was kept
        // here before, so the Billing Register / All Billing Register screen showed the correct
        // "Card" chip (via realSettledMethod below) but a blank card number beneath it — confirmed
        // live, SLGRES/26/497 bundled into SLGFOM/26/175 (card 254146): FO row showed the number,
        // the restaurant row didn't.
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
        pieces.forEach((piece) => {
          perMethod[piece.method] = (perMethod[piece.method] || 0) + piece.amount;
        });
        hotelSplitAllocationByTxId[restaurantId] = perMethod;
        // Split-FO card/UPI/bank gap fix (2026-11-24) — same reasoning as the single-method branch
        // above, for a split-paid FO checkout (e.g. part card + part cash): allocateFifo's pieces
        // already carry the real cardNo/upiTransactionId/bankName/utrId per piece.
        hotelSplitLegsByTxId[restaurantId] = pieces;
      });
    }
  }

  // Guest/company details for a room-posted bill (2026-09-11, agent.md) — a bill posted to a hotel
  // room is created at the table/order stage, before anyone's asked for company/GSTIN — those
  // fields stay blank on the PosTransaction forever unless staff manually typed them in later via
  // Edit Bill Details. But the linked HotelBooking already has the guest's phone/company/GSTIN on
  // file from check-in, so a Post-to-Room bill's Ph No./Company columns (and, in turn, e-invoice
  // eligibility, which is gated on `gstin` being present) shouldn't stay blank just because nobody
  // re-typed the same details onto this bill specifically. Only fills in what's missing — a manual
  // correction on the bill itself (already stored on the PosTransaction) always wins.
  const bookingIdsNeedingLookup = [...new Set(
    transactions
      .filter((tx) => tx.hotelBookingId && (!tx.customerPhone || !tx.companyName || !tx.gstin))
      .map((tx) => String(tx.hotelBookingId))
  )];
  let bookingDetailsById = {};
  if (bookingIdsNeedingLookup.length) {
    const bookings = await HotelBooking.find({ _id: { $in: bookingIdsNeedingLookup } })
      .select('phone companyName gstin companyAddress companyState companyStateCode companyPincode')
      .lean();
    bookingDetailsById = Object.fromEntries(bookings.map((b) => [String(b._id), b]));
  }

  // Booking-level history merged into a Post-to-Room bill's own Edit Log (2026-11-03, user
  // request — "we need each and every activity record in edit logs") — a guest-info/content
  // correction made on the BOOKING (HotelRoomBookingDialog's Edit) was always logged to
  // HotelBooking.editLog, but was invisible from BillingRegister.jsx's own Edit Log viewer, which
  // only ever read the restaurant bill's own array. Same manual-lookup pattern as
  // bookingDetailsById above (not populate-in-place — see
  // hotelBillingController.getHotelTransactions' own comment for why that broke this endpoint's
  // Hotel Billing counterpart: one bad legacy ref CastError'd the whole list). isValid() filter is
  // the extra guard that incident taught.
  const allBookingIdsForLog = [...new Set(
    transactions.map((tx) => String(tx.hotelBookingId || '')).filter((id) => mongoose.Types.ObjectId.isValid(id))
  )];
  let bookingEditLogById = {};
  if (allBookingIdsForLog.length) {
    const bookingsForLog = await HotelBooking.find({ _id: { $in: allBookingIdsForLog } }).select('editLog').lean();
    bookingEditLogById = Object.fromEntries(bookingsForLog.map((b) => [String(b._id), b.editLog || []]));
  }

  const posHeldIds = await findPosHeldBillIds(transactions);

  // Only for Tenant.plainBarBillEnabled: other tenants get no extra query.
  const partOf = req.tenant?.plainBarBillEnabled
    ? await partReader(transactions.map((tx) => ({ items: getTxItems(tx) })))
    : null;
  const txRows = transactions.map((tx) => {
    const bookingDetails = tx.hotelBookingId ? bookingDetailsById[String(tx.hotelBookingId)] : null;
    const order       = tx.order || {};
    // Single Item Cancel (2026-09-27 fix, agent.md §8) — a cancelled item was never collected and
    // must be ABSENT from the bill/reprint entirely, same rule already enforced at getTxItems'
    // other call sites in this file (lines ~554/907/1057/1205). This one was the gap: it fed
    // `orderItems` into the Billing Register export/reprint, whose itemsTotal (raw, includes
    // cancelled) then diverged from the transaction's real stored `subtotal` (correctly excludes
    // cancelled at checkout — posController.js), and buildReceiptConfig (client) silently
    // reinterpreted that gap as a "Discount" line instead of the item simply being absent.
    const items        = getTxItems(tx).filter((i) => i.status !== 'cancelled');
    const particulars = items.map((i) => `${i.name} ×${i.quantity}`).join(', ') || '—';
    // Only use hotel folio's payment method if the bill is still pm=room (pending in folio).
    // A counter-settled bill (pm=card/cash/upi) must show its own actual method, not the folio's.
    const hotelSettlement   = tx.paymentMethod === 'room' ? hotelSettlementByTxId[String(tx._id)] : null;
    const realSettledMethod = hotelSettlement?.method || null;
    // Split-payment allocation (2026-10-29) — this bill's own fair share of a SPLIT hotel
    // settlement, computed above via FIFO (hotelSplitAllocationByTxId). Only set when this bill is
    // still pm=room AND the hotel folio that collected it was paid 'split' (realSettledMethod is
    // null in exactly that case — see the hotelSettlementByTxId/hotelSplitAllocationByTxId split
    // above, each only ever populates one or the other for a given bundled bill).
    const splitAllocation = (tx.paymentMethod === 'room' && !realSettledMethod)
      ? hotelSplitAllocationByTxId[String(tx._id)]
      : null;
    const splitLegs = (tx.paymentMethod === 'room' && !realSettledMethod)
      ? hotelSplitLegsByTxId[String(tx._id)]
      : null;
    const pm          = (realSettledMethod || (splitAllocation ? 'split' : tx.paymentMethod) || '').toLowerCase();
    // Only while it still carries the 'btc' placeholder: once someone settles it from the register the
    // method becomes the real one (cash/card/...) and it must read as that, not as Pending.
    const isProvisionalTx = !!(tx.isProvisional || tx.provisionalSplit) && pm === 'btc';
    const total       = Number(tx.totalPaid) || 0;
    // netPayable = total as-is (NOT total + roundOff) — tx.totalPaid is already the final
    // post-round-off amount (posController.checkoutOrder stores rawTotalPaid + roundOff directly
    // into totalPaid since 2026-10-31), so adding roundOff again here double-counted it, making
    // Billing Register disagree with Sales/Receipt Report (tallyController.js) by one roundOff per
    // bill (2026-11-21, agent.md — same root cause already fixed there).
    const roundOff    = Number(tx.roundOff) || 0;
    const netPayable  = total;
    // splitLegs (this bill's real share of a split hotel settlement, WITH card/UPI/bank refs —
    // hotelSplitLegsByTxId, 2026-11-24 fix) takes priority over this bill's own splitPayments
    // (always empty for a room-posted bill — the split only ever lives on the hotel transaction
    // that actually collected it).
    const splitBreakdown = (splitLegs && splitLegs.length) ? splitLegs : (tx.splitPayments || []);
    // splitAllocation (this bill's real share of a split hotel settlement) takes priority over this
    // bill's own splitPayments (always empty for a room-posted bill — the split only ever lives on
    // the hotel transaction that actually collected it).
    const splitAmt    = (method) => splitAllocation
      ? (Number(splitAllocation[method]) || 0)
      : (Number(splitBreakdown.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0);
    const orderItems  = items.map((i) => ({
      name:      i.name,
      quantity:  Number(i.quantity) || 1,
      price:     Number(i.unitPrice) || 0,
      lineTotal: (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1),
      hsn:       i.menuItem?.hsn || hsnByItemId[i.itemId] || '',
      selectedUom: i.selectedUom || '',
      rateLabel: i.rateLabel || '',
      ...happyHourFields(i),
      // Section-wise Bill reprint (2026-11-28) — lets the print find each line's menu category
      // and tax. Not read by the normal bill print.
      itemId:    String(i.itemId || i.menuItem?._id || i.menuItem || ''),
      ...(i.isOpenItem ? { isOpenItem: true, category: i.category || '' } : {}),
    }));

    return {
      txId:              String(tx._id),
      date:              tx.paidAt,
      createdAt:         tx.createdAt,
      // Bill Date edit (2026-08-12) — the operating-day label itself (YYYY-MM-DD string, not a
      // timestamp), so the Edit Bill dialog can pre-fill and correct it. '' for records that
      // predate businessDate and haven't been through the backfill script.
      businessDate:      tx.businessDate || '',
      // Settlement Date (2026-10-23, agent.md) — when a BTC bill was actually collected, null
      // otherwise (direct-pay bills were collected at `date`/paidAt itself). Lets the client
      // compute its own settlement-date string consistently with the other sources.
      btcSettledAt:      tx.btcSettledAt || null,
      // Legacy-gap fallback (2026-10-29) — tx.roomSettledAt itself when present; else the parent
      // hotel checkout's own paidAt (hotelPaidAtByTxId, built above) for a settledViaHotel:true
      // bill that never got its own roomSettledAt stamped. Only ever a fallback — a bill with its
      // own real roomSettledAt is completely unaffected.
      roomSettledAt:     tx.roomSettledAt || (tx.settledViaHotel ? (hotelPaidAtByTxId[String(tx._id)] || null) : null),
      invoiceNo:         tx.invoiceNumber || '—',
      orderNo:           tx.orderNo || '—',
      billNo:            tx.billNo || tx.invoiceNumber || '—',
      // "bar" when every item is a bar item: its reprint can leave the company off.
      billPart:          tx.billPart || (partOf && items.length && items.every((i) => partOf(i) === 'bar') ? 'bar' : ''),
      tableCode:         tx.tableCode || order.tableCode || tx.table?.code || (tx.hotelRoomNumber ? `Rm-${tx.hotelRoomNumber}` : '—'),
      tableName:         order.tableName || tx.table?.name || (tx.hotelRoomNumber ? `Room ${tx.hotelRoomNumber}` : '—'),
      arrivalTime:       order.startedAt  || null,
      departureTime:     order.closedAt   || null,
      particulars,
      orderItems,
      mergedTableNames:  tx.mergedTableNames || [],
      // Event Report (2026-11-19, agent.md) — surfaced so BillingRegister.jsx can badge an event
      // bill inline, same pattern as the "Event" switch's own persisted flag on PosTransaction.
      isEvent:           !!tx.isEvent,
      channelType:       tx.channelType || '',
      // Zomato / Swiggy pay the GST on this sale: its receipt must show no tax lines.
      taxPaidByPlatform: tx.taxPaidByPlatform === true,
      custName:          tx.custName || tx.hotelGuestName || '',
      customerPhone:     tx.customerPhone  || bookingDetails?.phone || '',
      hotelRoomNumber:   tx.hotelRoomNumber || '',
      hotelGuestName:    tx.hotelGuestName  || '',
      // hotelBookingId (2026-09-10, agent.md) — was missing here entirely, so the reprint screen
      // had no way to fetch the booking's Guest/Stay Details for a room-posted bill's hotel-style
      // header (the fresh-print path, e.g. RoomServicePendingPanel.jsx, already has this via the
      // live order object; reprint never did).
      hotelBookingId:    tx.hotelBookingId  || '',
      companyName:       tx.companyName    || bookingDetails?.companyName || '',
      gstin:             tx.gstin          || bookingDetails?.gstin       || '',
      billingAddress:    tx.billingAddress || bookingDetails?.companyAddress || '',
      // GST auto-lookup fields (2026-07-30) — already stored on PosTransaction and already
      // editable via updateTransactionInfo, but never exposed to the Billing Register list before
      // now (needed so the Edit Bill dialog can show/save them — e-invoice generation requires
      // all three to be present). Falls back to the linked hotel booking's own company state/
      // code/pincode for a Post-to-Room bill that never had these typed onto it directly
      // (2026-09-11, agent.md — same reasoning as customerPhone/companyName/gstin above).
      billingState:      tx.billingState      || bookingDetails?.companyState     || '',
      billingStateCode:  tx.billingStateCode  || bookingDetails?.companyStateCode || '',
      billingPincode:    tx.billingPincode    || bookingDetails?.companyPincode   || '',
      pax:               Number(order.guests) || 1,
      // Waiter Name (2026-09-22 fix) — order.waiterName was already populated (see the
      // POPULATE_ORDERS_WITH_ITEMS select string above) but never surfaced on this row, so the
      // reprint path (buildReceiptConfig, client/BillingRegister.jsx) had no waiter to print even
      // though the live/fresh print already shows it.
      waiterName:        order.waiterName || '',
      amount:            netPayable,
      cash:              pm === 'cash'        ? netPayable : splitAmt('cash'),
      card:              pm === 'card'        ? netPayable : splitAmt('card'),
      upi:               pm === 'upi'         ? netPayable : splitAmt('upi'),
      wallet:            pm === 'wallet'      ? netPayable : splitAmt('wallet'),
      check:             pm === 'check'       ? netPayable : splitAmt('check'),
      // HO Advance (2026-08-08) — was hardcoded 0 (this column existed in the UI long before the
      // payment method it represents could actually be selected anywhere). Same whole-bill-or-
      // split-leg pattern as cash/card/upi/wallet/check above.
      hoAdvance:         pm === 'hoadvance'   ? netPayable : splitAmt('hoadvance'),
      // Bank Transfer / BTC (2026-08-20, Consolidated Billing Report) — same whole-bill-or-split-
      // leg pattern as cash/card/upi/hoAdvance above; additive fields, no existing consumer reads
      // them yet so BillingRegister.jsx is unaffected.
      bankTransfer:      pm === 'banktransfer' ? netPayable : splitAmt('banktransfer'),
      // On Account (2026-11-20) — the guest/company's wallet balance left AFTER this bill, so the
      // Billing Register can show it right next to the "ONACCOUNT: ₹X" tag without a second
      // lookup. null for every bill not paid this way (agent.md §8).
      onAccountBalance:  pm === 'onaccount' ? (tx.onAccountDetails?.balanceAfter ?? 0) : null,
      // A provisional bill (printed, not paid yet — paymentMethod 'btc' is only a placeholder) is not
      // real BTC (credit) money, so it stays out of this BTC column; it still counts as pending below.
      btc:               isProvisionalTx ? 0 : (pm === 'btc' ? total : splitAmt('btc')),
      // Pending = BTC (pay-later) OR a split payment with a BTC leg OR a bill posted to a hotel
      // room that the room's own checkout deliberately excluded (2026-07-08 — see brain.md). All
      // are settled via the same Settle Payment action. Uses roomPostAmount for split-room leg
      // (2026-07-10). For a split bill with a BTC leg, only the BTC leg amount is pending — the
      // cash/card/upi legs were already collected at the counter.
      settlementPending: pm === 'btc' ? total : (splitAmt('btc') > 0 ? splitAmt('btc') : (tx.postToRoom && !tx.settledViaHotel ? (Number(tx.roomPostAmount) || total) : 0)),
      splitPayments:     splitBreakdown,
      paymentMethod:     pm || tx.paymentMethod || '—',
      // Printed-but-unpaid bill (Print Final Bill / Split Bill Print All) — the register shows it as
      // "Pending" rather than as a BTC bill. paymentMethod stays 'btc' so settle/edit keep working.
      isProvisional:     isProvisionalTx,
      // Still open on the POS: the register must not offer Settle for it.
      heldByPos:         posHeldIds.has(String(tx._id)),
      subtotal:          Number(tx.subtotal)       || 0,
      taxAmount:         Number(tx.taxAmount)      || 0,
      discountAmount:    Number(tx.discountAmount) || 0,
      discountType:      tx.discountType || 'general',
      // Only on a birthday or anniversary offer bill; names the discount line on a reprint.
      ...(tx.specialOffer?.occasion && { specialOfferOccasion: tx.specialOffer.occasion }),
      serviceCharge:     Number(tx.serviceCharge)  || 0,
      status:            tx.status,
      // Card/UPI/bank/cheque reference override (2026-11-24 fix, see hotelSettlementByTxId's own
      // comment above) — for a room-posted bill settled via a single-method FO payment, the real
      // instrument lives on the parent HotelTransaction, not this bill's own (always-empty)
      // cardDetails/upiDetails/etc. Every other bill (not room-posted, or room-posted but still
      // unresolved) keeps reading its own fields unchanged, same as before.
      chequeDetails:     hotelSettlement ? (hotelSettlement.chequeDetails || null) : (tx.chequeDetails || null),
      bankTransferDetails: hotelSettlement ? (pm === 'banktransfer' ? { bankName: hotelSettlement.bankTransferDetails?.bankName || '', utrId: hotelSettlement.bankTransferDetails?.utrId || '' } : null) : (tx.bankTransferDetails || null),
      // UPI/Card reference details (2026-07-16, brain.md §8.21) were captured and stored on the
      // transaction but never forwarded here — the Billing Register's "Payment Details" column
      // read row.upiDetails/row.cardDetails but always got undefined for those two methods
      // (fixed 2026-07-31).
      upiDetails:        hotelSettlement ? (pm === 'upi' ? { transactionId: hotelSettlement.upiDetails?.transactionId || '', app: hotelSettlement.upiDetails?.app || '' } : null) : (tx.upiDetails || null),
      cardDetails:        hotelSettlement ? (pm === 'card' ? { cardNo: hotelSettlement.cardDetails?.cardNo || '', utrId: hotelSettlement.cardDetails?.utrId || '' } : null) : (tx.cardDetails || null),
      orderType:         order.orderType  || 'dine-in',
      // roomServiceBillMode (2026-09-10, agent.md) — a room-service order's orderType is always
      // "room-service", never "bar" (single-value enum); this carries the staff's Dine/Bar pick
      // so the register/reprint can correctly show VAT vs GST for a Bar item ordered via Room
      // Service instead of always falling through to Restaurant/GST.
      roomServiceBillMode: order.roomServiceBillMode || 'dine',
      isWhiteBill:       false,
      postToRoom:        !!tx.postToRoom,
      settledViaHotel:   !!tx.settledViaHotel,
      // The staff member logged in when this bill's payment was actually received (posController's
      // checkoutOrder/splitCheckout/standaloneCheckout at creation, or settleTransaction when a
      // BTC/room-posted bill is collected later — either way, whoever last touched settledBy is
      // whoever took the money).
      receivedBy:        tx.settledBy?.name || '',
      // GST e-invoice status (2026-08-23) — denormalized on PosTransaction so this list can show
      // a badge/button state without a join per row. See server/models/EinvoiceRecord.js.
      einvoiceStatus:    tx.einvoiceStatus || 'none',
      irn:               tx.irn || '',
      einvoiceAckNo:     tx.einvoiceAckNo || '',
      einvoiceAckDate:   tx.einvoiceAckDate || '',
      einvoiceQrImage:   tx.einvoiceQrImage || '',
      // Edit Log (2026-11-02, user request) — was recorded on PosTransaction (posController.js)
      // but never forwarded here, so the Billing Register had no way to show it even once a Edit
      // Log viewer was added client-side; this row is an explicit whitelist, not a spread, so it
      // was silently dropped like every other field added above before it was added to this list.
      editLog:           tx.editLog || [],
      // Linked booking's own history, merged client-side with editLog above (2026-11-03) — see
      // bookingEditLogById's own comment.
      bookingEditLog:    tx.hotelBookingId ? (bookingEditLogById[String(tx.hotelBookingId)] || []) : [],
      // Original/Duplicate Bill Watermark (2026-11-29, Tenant.billCopyMarkEnabled) — whether this
      // bill's paper copy has already gone out once before; the Reprint button reads this to decide
      // ORIGINAL vs DUPLICATE for the print it's about to fire (see buildReceiptConfig below).
      billCopyPrinted:   !!tx.billCopyPrinted,
    };
  });

  // White Bill orders — a price-less bill was printed instead of collecting payment, so no
  // PosTransaction exists for them. Still surfaced here as ₹0-collected, audit-only rows
  // (tagged paymentMethod: 'white-bill') so they never inflate revenue totals but stay visible.
  // Skipped whenever a filter that only makes sense for real transactions is active (payment
  // method, GST-only, discount) since White Bill orders have none of those attributes.
  const includeWhiteBill = (!pm || pm === 'all')
    && gstOnly !== 'true'
    && hasDiscount !== 'true'
    && (!discountType || discountType === 'all');

  let wbRows = [];
  if (includeWhiteBill) {
    const wbFilter = { isWhiteBill: true, status: 'completed' };
    if (dateFrom || dateTo) {
      wbFilter.closedAt = {};
      if (dateFrom) wbFilter.closedAt.$gte = istDayStart(dateFrom);
      if (dateTo)   wbFilter.closedAt.$lte = istDayEnd(dateTo);
    }
    if (orderType && orderType !== 'all') wbFilter.orderType = orderType;
    if (search && search.trim()) {
      wbFilter.$or = [
        { orderNo:   { $regex: search.trim(), $options: 'i' } },
        { tableCode: { $regex: search.trim(), $options: 'i' } },
        { billNo:    { $regex: search.trim(), $options: 'i' } },
      ];
    }

    const wbOrders = await Order.find(wbFilter)
      .populate('table', 'code name area')
      .populate('items.menuItem', 'hsn')
      .sort({ closedAt: -1 })
      .lean();

    // Orders checked out together in one White Bill share the same billNo — group them
    // into a single row, mirroring how one PosTransaction represents one checkout event.
    const groups = new Map();
    wbOrders.forEach((o) => {
      const key = o.billNo || String(o._id);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(o);
    });

    wbRows = Array.from(groups.values()).map((group) => {
      const first = group[0];
      // Single Item Cancel (2026-09-27 fix, agent.md §8) — same rule as the paid-bill path above:
      // a cancelled item must not appear on the reprint's item list.
      const items = group.flatMap((o) => o.items || []).filter((i) => i.status !== 'cancelled');
      const particulars = items.map((i) => `${i.name} ×${i.quantity}`).join(', ') || '—';
      // Rate (2026-10-01) — the original White Bill print shows each item's rate against a 0.00
      // amount (whiteBillShowRate, Sinclairs point 54), so the reprint needs the order line's own
      // unitPrice too (already the resolved Rate Option/UOM price). lineTotal and every bill
      // amount stay 0 — nothing was collected.
      const orderItems  = items.map((i) => ({
        name:      i.name,
        quantity:  Number(i.quantity) || 1,
        price:     Number(i.unitPrice) || 0,
        lineTotal: 0,
        hsn:       i.menuItem?.hsn || '',
        ...(i.selectedUom ? { selectedUom: i.selectedUom } : {}),
        ...(i.rateLabel ? { rateLabel: i.rateLabel } : {}),
      }));

      return {
        txId:              `wb_${first._id}`,
        date:              first.closedAt,
        invoiceNo:         first.billNo || `WB-${first._id}`,
        orderNo:           group.map((o) => o.orderNo).join(', '),
        billNo:            first.billNo || '—',
        tableCode:         first.tableCode || first.table?.code || '—',
        tableName:         first.tableName || first.table?.name || '—',
        arrivalTime:       first.startedAt || null,
        departureTime:     first.closedAt  || null,
        particulars,
        orderItems,
        mergedTableNames:  [],
        custName:          '',
        customerPhone:     '',
        hotelRoomNumber:   first.hotelRoomNumber || '',
        hotelGuestName:    first.hotelGuestName  || '',
        companyName:       '',
        gstin:             '',
        billingAddress:    '',
        pax:               Number(first.guests) || 1,
        amount:            0,
        cash:              0,
        card:              0,
        upi:               0,
        wallet:            0,
        check:             0,
        hoAdvance:         0,
        bankTransfer:      0,
        btc:               0,
        settlementPending: 0,
        splitPayments:     [],
        paymentMethod:     'white-bill',
        subtotal:          0,
        taxAmount:         0,
        discountAmount:    0,
        discountType:      'general',
        serviceCharge:     0,
        status:            'completed',
        chequeDetails:     null,
        bankTransferDetails: null,
        upiDetails:        null,
        cardDetails:        null,
        orderType:         first.orderType || 'dine-in',
        isWhiteBill:       true,
        remark:            first.whiteBillRemark || '',
        // No PosTransaction/settledBy exists for a White Bill — nothing was ever collected.
        receivedBy:        '',
      };
    });
  }

  // Partial Receipt Collection rows (2026-11-03) — one row per leg, for every bill the exclusion
  // above kept out of txRows. Only built in settlement-date mode (the only mode this gap affects —
  // see the exclusion's own comment); every other filter (search/orderType/guestType/gstOnly/
  // discount) is intentionally not applied here, matching withPaidAtCollections' own leg-counting
  // scope, since this endpoint's one settlement-mode caller (Day End Report's drill-down) never
  // combines those with a payment-method date query.
  let partialLegRows = [];
  if (settlementRange) {
    const FIELD_BY_LEGKEY = { cash: 'cash', card: 'card', upi: 'upi', wallet: 'wallet', cheque: 'check', btc: 'btc', banktransfer: 'bankTransfer', advance: 'hoAdvance' };
    const matchesPmFilter = (legKey) => {
      if (!pm || pm === 'all') return true;
      if (pm === 'online') return legKey === 'upi' || legKey === 'wallet';
      return legKey === normalizePmKey(pm);
    };
    const partialLegTx = await PosTransaction.find({ status: { $ne: 'void' }, 'partialReceipts.0': { $exists: true } })
      .select('billNo invoiceNumber custName hotelGuestName companyName hotelRoomNumber businessDate partialReceipts')
      .lean();
    partialLegRows = partialLegTx.flatMap((tx) => (tx.partialReceipts || []).map((leg, i) => ({ leg, i })).filter(({ leg }) => {
      if (!leg.amount || !leg.receiptDate) return false;
      const t = new Date(leg.receiptDate).getTime();
      if (settlementRange.$gte && t < settlementRange.$gte.getTime()) return false;
      if (settlementRange.$lte && t > settlementRange.$lte.getTime()) return false;
      return matchesPmFilter(normalizePmKey(leg.mode));
    }).map(({ leg, i }) => {
      const amt = Number(leg.amount) || 0;
      const legKey = normalizePmKey(leg.mode);
      const field = FIELD_BY_LEGKEY[legKey];
      return {
        txId: `${tx._id}_leg${i}`, date: leg.receiptDate, businessDate: tx.businessDate || '',
        btcSettledAt: null, roomSettledAt: leg.receiptDate,
        invoiceNo: tx.invoiceNumber || '—', orderNo: '—', billNo: tx.billNo || tx.invoiceNumber || '—',
        tableCode: tx.hotelRoomNumber ? `Rm-${tx.hotelRoomNumber}` : '—',
        tableName: tx.hotelRoomNumber ? `Room ${tx.hotelRoomNumber}` : '—',
        arrivalTime: null, departureTime: null, particulars: 'Receipt Collection', orderItems: [], mergedTableNames: [],
        custName: tx.custName || tx.hotelGuestName || '', customerPhone: '',
        hotelRoomNumber: tx.hotelRoomNumber || '', hotelGuestName: tx.hotelGuestName || '', hotelBookingId: '',
        companyName: tx.companyName || '', gstin: '', billingAddress: '', billingState: '', billingStateCode: '', billingPincode: '',
        pax: 1, waiterName: '', amount: amt,
        cash: 0, card: 0, upi: 0, wallet: 0, check: 0, hoAdvance: 0, bankTransfer: 0, btc: 0,
        ...(field ? { [field]: amt } : {}),
        settlementPending: 0, splitPayments: [], paymentMethod: leg.mode || 'cash', isProvisional: false,
        subtotal: amt, taxAmount: 0, discountAmount: 0, discountType: 'general', serviceCharge: 0, status: 'completed',
        chequeDetails: null, bankTransferDetails: null, upiDetails: null, cardDetails: null,
        orderType: 'dine-in', roomServiceBillMode: 'dine', isWhiteBill: false, postToRoom: true, settledViaHotel: false,
        receivedBy: '', einvoiceStatus: 'none', irn: '', einvoiceAckNo: '', einvoiceAckDate: '', einvoiceQrImage: '',
        editLog: [], bookingEditLog: [],
      };
    }));
  }

  // Newest day first, and the newest bill first within a day. `date` (paidAt) cannot order a day by
  // itself: a payment saved with a picked Payment Date is stored at 00:00 of that day.
  const istDayOf = (value) => new Date(new Date(value).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const timeOf = (row) => new Date(row.createdAt || row.date).getTime() || 0;
  const dayOf = (row) => (row.date ? istDayOf(row.date) : "");
  const everyRow = [...txRows, ...wbRows, ...partialLegRows];
  const rows = (billKind ? await rowsOfKind(req, everyRow, billKind) : everyRow)
    .filter((row) => pending !== 'true' || Number(row.settlementPending) > 0)
    .sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || timeOf(b) - timeOf(a))
    .map((row, idx) => ({ ...row, sl: idx + 1 }));

  res.status(200).json({ success: true, status: 200, message: 'Billing Register fetched successfully', count: rows.length, data: rows });
});

// Category Sale — bills filtered to items in a specific menu category (e.g. "beverage", "food")
const getCategorySale = catchAsync(async (req, res) => {
  const { category, dateFrom, dateTo, search, paymentMethod, itemName } = req.query;

  // All items together is the All Item Sales report, a Super Admin switch.
  if ((!category || category === 'all') && req.tenant?.allItemSalesReportEnabled !== true) {
    return res.status(403).json({ success: false, status: 403, message: 'This feature is not enabled for this property' });
  }

  const filter = { status: { $ne: 'void' } };
  // Business Date (2026-11-08, agent.md) — same gap/fix as getDailySalesReport above: this report
  // must filter by the editable businessDate, not paidAt's fixed settlement timestamp.
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }
  if (paymentMethod && paymentMethod !== 'all') {
    filter.paymentMethod = paymentMethod;
  }
  if (search && search.trim()) {
    filter.$or = [
      { orderNo:   { $regex: search.trim(), $options: 'i' } },
      { tableCode: { $regex: search.trim(), $options: 'i' } },
    ];
  }

  const transactions = await PosTransaction.find(filter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('items tableName tableCode orderType guests startedAt', 'category categoryLabel shortName hsn'))
    .sort({ businessDate: -1, paidAt: -1 })
    .lean();

  const categoryByItemId = await fetchCategoryByItemId(transactions);

  const rows = [];
  let sl = 0;
  for (const tx of transactions) {
    const order = tx.order || {};
    // Single Item Cancel (2026-08-10) — a cancelled item was never collected, same `liveItems`
    // convention getBillingRegister already applies; this report was missing it (found via a
    // Day End Report Food Sale mismatch, 2026-08-20 — getDashboardSummary had the identical gap).
    const items = getTxItems(tx).filter((i) => i.status !== 'cancelled').filter((item) => {
      if (!category || category === 'all') return true;
      // Open Item report — items manually typed by staff (no MenuItem behind them at all, see
      // Order.js orderItemSchema), not a menu category match like every branch below.
      if (category.toLowerCase() === 'open-item') return !!item.isOpenItem;
      const cat = (resolveItemMenu(item, categoryByItemId).category || '').toLowerCase();
      // "food" has no matching literal category on most tenants' menus (categories are
      // free-form — chicken/momo/pizza/rice/etc., never literally "food"). So "food" means
      // "everything that isn't Bakery/Bar/Beverage" instead of an exact-string match — those 3
      // are the only categories with their own dedicated report, everything else is Food Sale.
      if (category.toLowerCase() === 'food') return !['bakery', 'bar', 'beverage'].includes(cat);
      return cat === category.toLowerCase();
    }).filter((item) => {
      if (!itemName || !itemName.trim()) return true;
      return (item.name || '').toLowerCase().includes(itemName.trim().toLowerCase());
    });
    if (!items.length) continue;
    for (const item of items) {
      sl++;
      const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
      rows.push({
        sl,
        date:         tx.paidAt,
        // Bill Date (2026-11-08, agent.md) — same fmtBusinessDate fallback convention
        // BillingRegister.jsx already uses: businessDate (edited, YYYY-MM-DD) wins, '' for legacy
        // bills predating the field so the client falls back to `date`/paidAt.
        businessDate: tx.businessDate || '',
        billNo:       tx.billNo || tx.invoiceNumber || '—',
        tableCode:    tx.tableCode || order.tableCode || '—',
        tableName:    order.tableName || '—',
        particular:   item.name,
        companyName:  tx.companyName || '',
        category:     item.isOpenItem ? (item.category || '') : (resolveItemMenu(item, categoryByItemId).category || ''),
        categoryLabel:item.isOpenItem ? 'Open Item' : (resolveItemMenu(item, categoryByItemId).categoryLabel || category || ''),
        hsn:          resolveItemMenu(item, categoryByItemId).hsn || '',
        rate:         Number(item.unitPrice) || 0,
        quantity:     Number(item.quantity)  || 1,
        lineTotal,
        paymentMethod: tx.paymentMethod || 'cash',
        orderType:    order.orderType || 'dine-in',
        txId:         String(tx._id),
      });
    }
  }

  res.status(200).json({ success: true, status: 200, message: 'Category sale fetched successfully', count: rows.length, data: rows });
});

// NC Report — orders flagged as Non-Chargeable (never billed)
const getNcReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, includeWhiteBill } = req.query;

  const filter = { isNonChargeable: true };
  if (dateFrom || dateTo) {
    filter.startedAt = {};
    if (dateFrom) filter.startedAt.$gte = istDayStart(dateFrom);
    if (dateTo)   filter.startedAt.$lte = istDayEnd(dateTo);
  }

  const orders = await Order.find(filter)
    .populate('waiter', 'name')
    .sort({ startedAt: -1 })
    .lean();

  const rows = orders.map((o, idx) => {
    const itemTotal  = (o.items || []).reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
    const particulars = (o.items || []).map((i) => `${i.name} ×${i.quantity}`).join(', ') || '—';
    return {
      sl:          idx + 1,
      date:        o.startedAt,
      orderNo:     o.orderNo,
      tableName:   o.tableName || '—',
      tableCode:   o.tableCode || '—',
      waiterName:  o.waiterName || o.waiter?.name || '—',
      particulars,
      ncReason:    o.ncReason || '',
      // 2026-07-10: NC bills now get their own bill number (same shared SO/FY sequence as every
      // other bill, mirroring White Bill) — older NC orders predating this change have no billNo.
      billNo:      o.billNo || '',
      amount:      itemTotal,
      pax:         Number(o.guests) || 1,
      orderType:   o.orderType || 'dine-in',
      type:        'nc',
      generatedBy: o.billGeneratedBy || '',
      editLog:     sanitizeEditLog(o.editLog || []),
    };
  });

  // White Bills (2026-10-02) — a price-less bill printed instead of collecting payment is also a
  // never-charged order, so the NC Report screen lists them in their own "White Bill" view. OPT-IN
  // (includeWhiteBill=true, sent only by NcReport.jsx): the Dashboard's NC count/loss also reads
  // this endpoint and must keep meaning "NC orders" only. Dated by closedAt (same as the Billing
  // Register's White Bill rows); one row per White Bill checkout (orders sharing a billNo).
  // isNonChargeable orders are excluded so an order can never appear twice.
  if (includeWhiteBill === 'true') {
    const wbFilter = { isWhiteBill: true, status: 'completed', isNonChargeable: { $ne: true } };
    if (dateFrom || dateTo) {
      wbFilter.closedAt = {};
      if (dateFrom) wbFilter.closedAt.$gte = istDayStart(dateFrom);
      if (dateTo)   wbFilter.closedAt.$lte = istDayEnd(dateTo);
    }
    const wbOrders = await Order.find(wbFilter)
      .populate('waiter', 'name')
      .sort({ closedAt: -1 })
      .lean();

    const wbGroups = new Map();
    wbOrders.forEach((o) => {
      const key = o.billNo || String(o._id);
      if (!wbGroups.has(key)) wbGroups.set(key, []);
      wbGroups.get(key).push(o);
    });

    Array.from(wbGroups.values()).forEach((group) => {
      const first = group[0];
      // Cancelled items were never served/charged — absent from the row (same rule as the register).
      const items = group.flatMap((o) => o.items || []).filter((i) => i.status !== 'cancelled');
      rows.push({
        date:        first.closedAt,
        orderNo:     group.map((o) => o.orderNo).filter(Boolean).join(', '),
        tableName:   first.tableName || '—',
        tableCode:   first.tableCode || '—',
        waiterName:  first.waiterName || first.waiter?.name || '—',
        particulars: items.map((i) => `${i.name} ×${i.quantity}`).join(', ') || '—',
        ncReason:    first.whiteBillRemark || '',
        billNo:      first.billNo || '',
        amount:      items.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0),
        pax:         Number(first.guests) || 1,
        orderType:   first.orderType || 'dine-in',
        type:        'white-bill',
        generatedBy: group.find((o) => o.billGeneratedBy)?.billGeneratedBy || '',
        // One row can cover several orders; their logs read as one timeline.
        editLog:     group
          .flatMap((o) => (o.editLog || []).map((e) => (group.length > 1 ? { ...e, summary: `${o.orderNo} | ${stripOrderNoFromAudit(e.summary)}` } : { ...e, summary: stripOrderNoFromAudit(e.summary) })))
          .sort((a, b) => new Date(a.at) - new Date(b.at)),
      });
    });

    rows.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    rows.forEach((r, idx) => { r.sl = idx + 1; });
  }

  res.status(200).json({ success: true, status: 200, message: 'NC Report fetched successfully', count: rows.length, data: rows });
});

// Cancel/Void Bill Report (2026-08-10, agent.md §46) — audit view for bills cancelled via
// posController.voidTransaction. Filtered by voidedAt (when the cancellation happened), not
// paidAt (when the original bill was created) — this report answers "what got cancelled in this
// period," not "what was billed in this period." Every other report/query excludes status:'void';
// this is the deliberate mirror-image that ONLY shows void bills.
const getVoidBillReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, search } = req.query;

  const filter = { status: 'void' };
  if (dateFrom || dateTo) {
    filter.voidedAt = {};
    if (dateFrom) filter.voidedAt.$gte = istDayStart(dateFrom);
    if (dateTo)   filter.voidedAt.$lte = istDayEnd(dateTo);
  }
  if (search && search.trim()) {
    filter.$or = [
      { billNo:   { $regex: search.trim(), $options: 'i' } },
      { orderNo:  { $regex: search.trim(), $options: 'i' } },
      { custName: { $regex: search.trim(), $options: 'i' } },
    ];
  }

  const transactions = await PosTransaction.find(filter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('tableName tableCode orderType', ''))
    .populate('voidedBy', 'name')
    .sort({ voidedAt: -1 })
    .lean();

  const rows = transactions.map((tx, idx) => {
    const items = getTxItems(tx);
    const particulars = items.map((i) => `${i.name} ×${i.quantity}`).join(', ') || '—';
    const order = getTxOrderDocs(tx)[0] || {};
    return {
      sl:           idx + 1,
      voidedAt:     tx.voidedAt,
      date:         tx.paidAt,
      billNo:       tx.billNo || tx.invoiceNumber || '—',
      orderNo:      tx.orderNo || '—',
      tableName:    order.tableName || tx.tableCode || (tx.hotelRoomNumber ? `Room ${tx.hotelRoomNumber}` : '—'),
      custName:     tx.custName || tx.hotelGuestName || '—',
      particulars,
      amount:       billAmount(tx),
      voidReason:   tx.voidReason || '',
      voidedByName: tx.voidedBy?.name || '—',
      orderType:    order.orderType || 'dine-in',
    };
  });

  res.status(200).json({ success: true, status: 200, message: 'Void Bill Report fetched successfully', count: rows.length, data: rows });
});

// Deleted Bills Report (2026-08-22, agent.md) — cross-module audit of every deleted/voided bill:
// Restaurant (PosTransaction.status='void'), Hotel (HotelTransaction/HotelWalkInTransaction.
// active=false), Banquet (BanquetReservation.isActive=false). Each module hides deleted records via
// a different pre-existing field (see each model's own comment for why), so this endpoint queries
// all four sources directly and normalizes them into one common shape rather than reusing any
// module's own list endpoint (which would exclude deleted records by design). Date filter is on
// the DELETION timestamp (voidedAt/billDeletedAt), not the bill's original date — this is an audit
// trail of what got deleted when, not a billing-period report.
const getDeletedBillsReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, module: moduleFilter, search } = req.query;
  const wantModule = (m) => !moduleFilter || moduleFilter === 'all' || moduleFilter === m;

  const dateRange = (field) => {
    if (!dateFrom && !dateTo) return {};
    const range = {};
    if (dateFrom) range.$gte = istDayStart(dateFrom);
    if (dateTo)   range.$lte = istDayEnd(dateTo);
    return { [field]: range };
  };
  const searchOr = (fields) => (search && search.trim())
    ? { $or: fields.map((f) => ({ [f]: { $regex: search.trim(), $options: 'i' } })) }
    : {};

  const [restaurant, hotel, walkIn, banquetDeleted, banquetCancelled] = await Promise.all([
    wantModule('restaurant')
      ? PosTransaction.find({ status: 'void', ...dateRange('voidedAt'), ...searchOr(['billNo', 'orderNo', 'custName']) })
          .populate('voidedBy', 'name').sort({ voidedAt: -1 }).lean()
      : [],
    wantModule('hotel')
      ? HotelTransaction.find({ active: false, ...dateRange('voidedAt'), ...searchOr(['billNo', 'invoiceNumber', 'guestName']) })
          .populate('voidedBy', 'name').sort({ voidedAt: -1 }).lean()
      : [],
    wantModule('hotel')
      ? HotelWalkInTransaction.find({ active: false, ...dateRange('voidedAt'), ...searchOr(['billNo', 'invoiceNumber', 'guestName']) })
          .populate('voidedBy', 'name').sort({ voidedAt: -1 }).lean()
      : [],
    wantModule('banquet')
      ? BanquetReservation.find({ isActive: false, ...dateRange('billDeletedAt'), ...searchOr(['reservationId', 'guestName', 'companyName']) })
          .populate('billDeletedBy', 'name').sort({ billDeletedAt: -1 }).lean()
      : [],
    // Cancel Booking on an already-numbered reservation (2026-09-09) — Banquet has a SECOND,
    // separate "cancel" path besides Delete Bill: patchBanquetStatus's status:'cancelled', which
    // deliberately leaves isActive:true (agent.md §8 — "the reservation didn't happen", not a
    // deleted document) and just resets billStatus back to 'unbilled'. That's invisible to the
    // isActive:false query above. But if a real billNumber was ever drawn for it (Print Final Bill
    // or a completed settlement, later cancelled before/after payment), a genuine sequential
    // invoice number WAS issued and then voided — exactly the kind of gap this audit report exists
    // to explain, so it must show up here too, not just silently vanish back to "unbilled".
    // Filtered to billNumber-bearing reservations only — a reservation cancelled before ever being
    // billed has no invoice number and nothing GST-relevant to audit.
    wantModule('banquet')
      ? BanquetReservation.find({
          // isActive:true guards against double-counting a reservation that was BOTH cancelled
          // and later deleted — that one's already covered by the isActive:false query above.
          status: 'cancelled', isActive: true, billNumber: { $nin: [null, ''] },
          ...dateRange('updatedAt'), ...searchOr(['reservationId', 'guestName', 'companyName']),
        }).sort({ updatedAt: -1 }).lean()
      : [],
  ]);
  const banquet = [...banquetDeleted, ...banquetCancelled];

  const rows = [
    ...restaurant.map((t) => ({
      module: 'Restaurant', billNo: t.billNo || t.invoiceNumber || '—', reference: t.orderNo || '—',
      guestName: t.custName || t.hotelGuestName || '—', amount: billAmount(t),
      reason: t.voidReason || '', deletedBy: t.voidedBy?.name || '—', deletedAt: t.voidedAt, billDate: t.paidAt,
    })),
    ...hotel.map((t) => ({
      module: 'Hotel', billNo: t.billNo || t.invoiceNumber || '—', reference: t.roomNumber ? `Room ${t.roomNumber}` : '—',
      guestName: t.guestName || '—', amount: Number(t.totalAmount) || 0,
      reason: t.voidReason || '', deletedBy: t.voidedBy?.name || '—', deletedAt: t.voidedAt, billDate: t.paidAt,
    })),
    ...walkIn.map((t) => ({
      module: 'Hotel — Other Services', billNo: t.billNo || t.invoiceNumber || '—',
      reference: t.hotelRoomNumber ? `Room ${t.hotelRoomNumber}` : '—',
      guestName: t.guestName || '—', amount: Number(t.totalAmount) || 0,
      reason: t.voidReason || '', deletedBy: t.voidedBy?.name || '—', deletedAt: t.voidedAt, billDate: t.paidAt,
    })),
    ...banquet.map((r) => ({
      module: 'Banquet', billNo: r.billNumber || r.reservationId || '—', reference: r.functionRoom || '—',
      guestName: r.guestName || r.companyName || '—', amount: Number(r.billFinalAmount) || 0,
      // billDeleteReason (Delete Bill) vs cancelRemark (Cancel Booking) — mutually exclusive,
      // never both set on the same record.
      reason: r.billDeleteReason || r.cancelRemark || '',
      deletedBy: r.billDeletedBy?.name || '—',
      // billDeletedAt (Delete Bill) vs updatedAt (Cancel Booking's closest approximation — no
      // dedicated cancelledAt timestamp exists on this model).
      deletedAt: r.billDeletedAt || r.updatedAt,
      billDate: r.fromDate,
    })),
  ].sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));

  res.status(200).json({
    success: true, status: 200,
    message: 'Cancelled Bills Report fetched successfully',
    count: rows.length,
    totalAmount: +rows.reduce((s, r) => s + r.amount, 0).toFixed(2),
    data: rows.map((r, idx) => ({ sl: idx + 1, ...r })),
  });
});

// Normalizes a PosTransaction payment-method spelling to the shared collections-bucket key —
// PosTransaction's enum spells these 'check'/'hoadvance' (posController.js/PosTransaction.js)
// where every other collections convention in this app (Hotel splitPayments, this report's own
// cash/card/upi/btc columns) spells them 'cheque'/'advance'. Hoisted to module scope (2026-09-02)
// so getDailySalesReport's per-day breakdown reuses the exact same mapping getDashboardSummary's
// Collections section already established, instead of a second, potentially-drifting copy.
function normalizePmKey(m) {
  const key = String(m || '').toLowerCase();
  if (key === 'check') return 'cheque';
  if (key === 'hoadvance') return 'advance';
  return key;
}

// Shared by getWaiterReport/getCashierReport — buckets one payment leg (whole-bill or a single
// split-payment leg) into the fixed Cash/Card/UPI/Bank Transfer/BTC/HO Advance/Other columns both
// reports' Payment-wise Summary sections use. Wallet/Cheque/Room-posted legs fall into "Other" —
// none of them has its own column in either Excel format this was built against.
function addPm(bucket, key, amount) {
  const FIELD_BY_KEY = { cash: 'cash', card: 'card', upi: 'upi', banktransfer: 'bankTransfer', btc: 'btc', advance: 'hoAdvance' };
  const field = FIELD_BY_KEY[key] || 'other';
  bucket[field] = (bucket[field] || 0) + amount;
  bucket[`${field}BillCount`] = (bucket[`${field}BillCount`] || 0) + 1;
}

// Dashboard summary — aggregates by order type and menu category for the selected date range.
// Room-service orders (including ones Posted to Room) are always included in byCategory —
// this used to have a separate byCategoryExRoomService field that excluded Post-to-Room orders,
// on the assumption hotel checkout later re-counts that revenue via HotelTransaction. Verified
// (2026-08-10) that assumption is false: checkout only flips PosTransaction.settledViaHotel and
// folds the amount into an opaque HotelTransaction.totalAmount — it's never itemized into
// roomCharges/extraCharges anywhere, so there was never anything to double-count against. That
// field was removed; Day End Report now reads byCategory directly (see DayEndReport.jsx).
const getDashboardSummary = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  // businessDate, not paidAt (fixed 2026-08-21) — every other date-range report bucketing
  // PosTransaction by day (getBillingRegister above) filters by the tenant's operating-day label,
  // not the literal payment timestamp, precisely because businessDate can be rolled forward
  // independently of the wall clock (brain.md §53). This endpoint feeds Day End Report's
  // Restaurant Food/Bar Sale and Restaurant GST (DayEndReport.jsx) and Sale Dashboard
  // (SaleDashboard.jsx) — both callers pick a date range the same way every other report does, so
  // both want the same businessDate semantics, not a special calendar-day exception. Plain string
  // comparison, same as getBillingRegister — no istDayStart/istDayEnd conversion needed since
  // businessDate has no time-of-day component at all.
  const txFilter = { status: { $ne: 'void' } };
  if (dateFrom || dateTo) {
    txFilter.businessDate = {};
    if (dateFrom) txFilter.businessDate.$gte = dateFrom;
    if (dateTo)   txFilter.businessDate.$lte = dateTo;
  }

  const transactions = await withoutPosHeldBills(await PosTransaction.find(txFilter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('items orderType isEvent', 'category categoryLabel'))
    .lean());

  const categoryByItemId = await fetchCategoryByItemId(transactions);

  // paidAt-based collections (Day End Report Collections section) — separate from the main
  // businessDate-filtered query above (which correctly drives Food/Bar Sale and GST). A bill
  // settled on 10th with businessDate=8th (because the operator hasn't advanced the business date)
  // would be invisible in 10th's Collections if we used businessDate for that section too.
  // Only computed when the caller explicitly requests it (withPaidAtCollections=true) to avoid
  // the extra DB round-trip on every other caller (SaleDashboard, etc.).
  let collectionsByPaidAt = null;
  if (req.query.withPaidAtCollections === 'true' && (dateFrom || dateTo)) {
    // Settlement date logic (2026-10-28) — mirrors getBillingRegister's settlement mode so Day End
    // Report Collections matches All Billing Register settlement-date totals exactly.
    // btcSettledAt wins for BTC bills; roomSettledAt for room-posted bills collected at the counter;
    // paidAt for everything else. Room-posted bills still pending hotel checkout are excluded
    // (paymentMethod:'room' filtered out of the paidAt branch, roomSettledAt branch won't match).
    const range = {};
    if (dateFrom) range.$gte = istDayStart(dateFrom);
    if (dateTo)   range.$lte = istDayEnd(dateTo);
    // Which bills count, and on which day: utils/restaurantCollections.js, shared with the restaurant Day End.
    const paCol = { cash: 0, card: 0, upi: 0, wallet: 0, cheque: 0, btc: 0, banktransfer: 0, advance: 0 };
    const bounds = { $gte: range.$gte || new Date(0), $lte: range.$lte || new Date(8640000000000000) };
    for (const leg of await collectionLegs(bounds)) {
      if (paCol[leg.method] !== undefined) paCol[leg.method] += leg.amount;
    }

    collectionsByPaidAt = paCol;
  }

  const summary = {
    total:       { count: 0, amount: 0 },
    byOrderType: {},
    byCategory:  {},
    // Room Service Bar (2026-08-12) — byCategory alone can't answer "how much bar revenue came
    // specifically from Room Service" (it blends every order type together), which Day End Report
    // needs to show a distinct Room Service Bar figure. Same {label,count,amount} shape as
    // byCategory, one level deeper by orderType.
    byOrderTypeCategory: {},
    // Restaurant GST for Day End's Taxes section, recomputed per item from the Stock Group rates
    // (buildTaxedItems). PosTransaction stores only one combined taxAmount.
    gst: { cgst: 0, sgst: 0 },
    // Collections by payment method (2026-09-01) — Day End Report's Collections section (E) only
    // ever read HotelTransaction's per-method breakdown (DayEndReport.jsx's aggregateHotelTx),
    // never a restaurant bill settled directly at the table (cash/card/UPI/etc, not posted to a
    // room) — a real missing-revenue gap in the cash-drawer reconciliation this section exists
    // for. Same {cash,card,upi,wallet,cheque,btc,banktransfer,advance} shape as the hotel side so
    // the client can add the two together per method. Method keys normalized to match Hotel's
    // spelling — PosTransaction's enum uses 'check'/'hoadvance' (posController.js/PosTransaction.js)
    // where Hotel's splitPayments/collections use 'cheque'/'advance'. A bill posted to a room
    // (paymentMethod/leg 'room') is deliberately excluded here — that revenue is already counted
    // once the room bill itself settles and lands in HotelTransaction's own collections, so
    // counting it here too would double it.
    collections: { cash: 0, card: 0, upi: 0, wallet: 0, cheque: 0, btc: 0, banktransfer: 0, advance: 0 },
  };
  const gstRegistered = req.tenant?.gstRegistered === true;
  const taxMenuData = gstRegistered ? await batchMenuData(transactions) : {};

  for (const tx of transactions) {
    const order     = tx.order || {};
    const total     = billAmount(tx);
    // Event switch (2026-11-19) — an Event-tagged bill is bucketed under its own "event" channel
    // instead of dine-in/takeaway/etc. on the Sales by Channels chart. tx.isEvent (the settled
    // snapshot) is checked first, falling back to order.isEvent for safety; either is false for
    // every bill that existed before this field was added, so pre-existing totals are unaffected.
    // Sale Type Master (2026-11-23) — for a non-Event bill, a selected Sale Type (tx.channelType,
    // snapshotted at checkout; falls back to order.channelType for an in-progress/unsettled order)
    // buckets the Sales by Channels chart by that sale type name instead of the plain channel, so
    // picking "Birthday Sale" on a Dine In order shows up as its own "Birthday Sale" slice. Empty
    // for every bill with no Sale Type picked, which falls through to the channel key unchanged.
    const saleType  = String(tx.channelType || order.channelType || "").trim();
    const orderType = (tx.isEvent || order.isEvent) ? 'event' : (saleType || order.orderType || 'dine-in');

    summary.total.count++;
    summary.total.amount += total;

    if (tx.splitPayments?.length) {
      tx.splitPayments.forEach((sp) => {
        const key = normalizePmKey(sp.method);
        if (summary.collections[key] !== undefined) summary.collections[key] += Number(sp.amount) || 0;
      });
    } else {
      const key = normalizePmKey(tx.paymentMethod);
      if (summary.collections[key] !== undefined) summary.collections[key] += total;
    }

    if (!summary.byOrderType[orderType]) summary.byOrderType[orderType] = { count: 0, amount: 0 };
    summary.byOrderType[orderType].count++;
    summary.byOrderType[orderType].amount += total;

    if (!summary.byOrderTypeCategory[orderType]) summary.byOrderTypeCategory[orderType] = {};

    // Single Item Cancel (2026-08-10) — a cancelled item was never collected, same convention
    // getBillingRegister's `liveItems` already applies; this loop was missing it, so a cancelled
    // item's price kept inflating byCategory/Food Sale forever even though the bill's own
    // subtotal correctly excluded it (found via a live Day End Report mismatch, 2026-08-20).
    const liveItems = getTxItems(tx).filter((i) => i.status !== 'cancelled');
    // Discount pro-ration (2026-08-20) — byCategory used to sum each item's raw unitPrice×quantity,
    // never netting the bill's own discountAmount. That made Food/Bar Sale disagree with Billing
    // Register's Subtotal column (which IS post-discount) by the exact size of any discount on a
    // bar/food-only bill — e.g. a ₹50 discount on an all-bar bill kept Bar Sale ₹50 too high with
    // nothing ever landing in Food instead. There's no per-item discount field on Order.js (only
    // one lump discountAmount per bill), so a mixed-category bill's discount is pro-rated across
    // its items by each item's share of the live (non-cancelled) raw total — exact for a
    // single-category bill (the common case), a fair split for a mixed one. Falls back to the raw
    // sum if subtotal isn't populated (pre-existing legacy transactions) rather than zeroing
    // everything out.
    const rawTotal = liveItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
    const netBasis = Number(tx.subtotal) || rawTotal;
    if (gstRegistered) {
      buildTaxedItems({ items: liveItems, subtotal: netBasis, businessDate: tx.businessDate, createdAt: tx.createdAt }, taxMenuData, { gstRegistered, vatRegistered: false })
        .forEach((it) => { summary.gst.cgst += it.cgstAmount; summary.gst.sgst += it.sgstAmount; });
    }
    for (const item of liveItems) {
      // Open Items (item.isOpenItem, Order.js) have no menuItem ref at all — they carry their own
      // stored item.category instead (set at add-item time, see Order.js's comment on that field).
      // This previously fell straight to 'other' for every Open Item regardless of its real
      // category, so a Room Service Open Item bar order (e.g. a drink not in the catalog) silently
      // miscounted as Food/'other' everywhere byCategory is used — including the existing Bar Sale
      // figure this fixes, not just the new Room Service breakout below.
      const menu     = resolveItemMenu(item, categoryByItemId);
      const cat      = (menu.category || item.category || 'other').toLowerCase();
      const catLabel = menu.categoryLabel || item.category || cat;
      const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
      const netAmount = rawTotal > 0 ? lineTotal / rawTotal * netBasis : 0;
      if (!summary.byCategory[cat]) summary.byCategory[cat] = { label: catLabel, count: 0, amount: 0 };
      summary.byCategory[cat].count  += Number(item.quantity) || 1;
      summary.byCategory[cat].amount += netAmount;

      const otc = summary.byOrderTypeCategory[orderType];
      if (!otc[cat]) otc[cat] = { label: catLabel, count: 0, amount: 0 };
      otc[cat].count  += Number(item.quantity) || 1;
      otc[cat].amount += netAmount;

    }
  }
  summary.gst.cgst = Math.round(summary.gst.cgst * 100) / 100;
  summary.gst.sgst = Math.round(summary.gst.sgst * 100) / 100;

  if (collectionsByPaidAt !== null) summary.collectionsByPaidAt = collectionsByPaidAt;
  res.status(200).json({ success: true, status: 200, message: 'Dashboard summary fetched successfully', data: summary });
});

// Same IST-day convention as istDateRange.js (brain.md, 2026-07-13 fix) — bucket each bill into
// the IST calendar day its paidAt instant actually falls on, not the UTC day. Module-scope
// (2026-09-02) so both getDailySalesReport and its MTD helper below share one definition.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const dayKey = (d) => new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
// "Today" as an IST calendar-day string (YYYY-MM-DD) — same instant-to-IST-day conversion as
// dayKey, just anchored on the current moment instead of a stored paidAt.
const istTodayKey = () => dayKey(new Date());

// Sums one PosTransaction's Gross Sale (subtotal+tax, matching this report's own row formula) and
// per-method collections into `bucket` — extracted (2026-09-02) so both the day-by-day loop and
// the separate Month-to-Date query below apply identically to a transaction, never two
// independently-drifting copies of the same "how much did this bill actually collect, by method"
// logic. Method breakdown reuses getDashboardSummary's exact whole-bill-or-split-leg walk and
// normalizePmKey mapping — BTC counts as collected immediately (PosTransaction.status has no
// separate pending state, same convention documented on getDashboardSummary's own collections).
function addCollections(bucket, tx) {
  const total = billAmount(tx);
  if (tx.splitPayments?.length) {
    tx.splitPayments.forEach((sp) => {
      const key = normalizePmKey(sp.method);
      if (bucket[key] !== undefined) bucket[key] += Number(sp.amount) || 0;
    });
  } else {
    const key = normalizePmKey(tx.paymentMethod);
    if (bucket[key] !== undefined) bucket[key] += total;
  }
}

// Month-to-Date Gross Sale (2026-09-02) — "1st-of-month → asOnDate" window, same convention
// DayEndReport.jsx's own Month bucket uses on the hotel side, applied here to Restaurant
// PosTransactions. asOnDate is the report's own dateTo (2026-11-16 fix — previously hardcoded to
// real "today" regardless of the filter, so MTD showed the same figure no matter what range was
// picked; caller falls back to today when no dateTo is given, e.g. standalone use).
// Buckets by businessDate (2026-11-16 fix), same as the daily rows below (96b5760, 2026-11-08) —
// was still filtering by paidAt, so a bill whose businessDate got edited after settlement landed
// under the wrong month/day here while the rows had already moved with it, desyncing MTD from the
// visible per-day totals (chai-chun).
async function computeMonthToDate(asOnDate) {
  const asOnKey = asOnDate || istTodayKey();
  const monthStartKey = `${asOnKey.slice(0, 7)}-01`;
  const transactions = await PosTransaction.find({
    status: { $ne: 'void' },
    businessDate: { $gte: monthStartKey, $lte: asOnKey },
  }).select('subtotal taxAmount order orders paymentMethod isProvisional provisionalSplit').lean();

  const grossSale = (await withoutPosHeldBills(transactions)).reduce((sum, tx) => sum + (Number(tx.subtotal) || 0) + (Number(tx.taxAmount) || 0), 0);
  return Math.round(grossSale * 100) / 100;
}

// Same calendar date, one month back (added 2026-11-18, agent.md-confirmed) — feeds the
// "Previous Month MTD" comparison card: computeMonthToDate() above is called a second time with
// this shifted date, so the previous-month figure is produced by the exact same MTD formula, not
// a new one. Day-of-month is clamped to the previous month's own last day (e.g. 31-Jan → 28/29-Feb
// has no 31st) using plain local-Date arithmetic — these are calendar-date strings with no
// time-of-day component, same treatment computeMonthToDate itself already gives `asOnDate`.
function shiftDateKeyBackOneMonth(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const base = new Date(y, m - 2, 1);
  const lastDayOfTargetMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const result = new Date(base.getFullYear(), base.getMonth(), Math.min(d, lastDayOfTargetMonth));
  const yy = result.getFullYear();
  const mm = String(result.getMonth() + 1).padStart(2, '0');
  const dd = String(result.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

// Daily Sales Report (added 2026-08-11) — Food Sale / Beverage Sale / Net Sale / Tax / Gross
// Sale / Pax, one row per calendar day (IST). No existing report grouped by day at all (every
// other report here takes one dateFrom/dateTo window and returns either a single aggregate or a
// flat list of rows) — built fresh rather than extending one of them, though it reuses their
// exact conventions: the food/beverage item classification mirrors getCategorySale's "food = not
// bakery/bar/beverage" logic (folded down to a 2-bucket split — Beverage vs everything else,
// since this report has no separate Bakery/Bar columns), and Gross/Net Sale reuse
// BillingRegister.jsx's own formulas (Gross = subtotal+tax; Net = subtotal alone, fixed 2026-08-22
// — see that field's own comment below for why) so the numbers agree with that report for the
// same date range.
//
// Liquor Sale (added 2026-11-29, user request) — a third bucket, split out of Food Sale, for
// items with MenuItem.isLiquor set (the Bar Module's "Liquor Item" toggle on Menu.jsx). Checked
// BEFORE the beverage/food category check above: a liquor item's free-text `category` is whatever
// the tenant typed and often isn't "bar", so without this override it kept landing in Food Sale
// with no way to tell. Open Items can't carry the flag (no MenuItem), so they're never Liquor Sale.
//
// Payment method columns + APC/MTD/APD (added 2026-09-02, client requirements batch — see
// brain.md §144): Cash/Card/UPI/BTC per day reuse getDashboardSummary's exact collections
// convention (addCollections above). APC (Average Per Cover) = that day's Gross Sale ÷ that day's
// Pax — a per-day figure, so it's a row column. MTD (Month to Date) and APD (Average Per Day) are
// NOT day-specific — MTD is a live "this calendar month so far" snapshot independent of the
// selected range (computeMonthToDate above); APD is the selected range's total Gross Sale ÷ the
// number of calendar days actually spanned by dateFrom..dateTo (not the number of days that had
// any sales — a day with zero bills still counts as a day for the average). Both are returned as
// standalone summary fields alongside `data`, not as columns on every row.
const getDailySalesReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  if (!dateFrom || !dateTo) {
    return res.status(400).json({ success: false, status: 400, message: 'dateFrom and dateTo are required' });
  }

  // Business Date (2026-11-08, agent.md) — filters/buckets by the shared operating-day label,
  // not paidAt's literal timestamp, same convention getBillingRegister/getWaiterReport already use.
  // A bill whose businessDate is edited after settlement (paidAt stays fixed) must move with it —
  // confirmed live: SO/26-27/401 & SO/26-27/402 (chai-chun), settled 08-Nov, businessDate edited to
  // 07-Nov, stayed stuck under 08-Nov here while Billing Register already showed them on 07-Nov.
  const filter = {
    status: { $ne: 'void' },
    businessDate: { $gte: dateFrom, $lte: dateTo },
  };

  const [transactions, mtd, mtdPrevMonth] = await Promise.all([
    PosTransaction.find(filter)
      .populate(POPULATE_ORDERS_WITH_ITEMS('items guests', 'category isLiquor'))
      .lean(),
    computeMonthToDate(dateTo),
    computeMonthToDate(shiftDateKeyBackOneMonth(dateTo)),
  ]);

  const categoryByItemId = await fetchCategoryByItemId(transactions);

  const byDay = {};
  for (const tx of await withoutPosHeldBills(transactions)) {
    // businessDate is already a plain YYYY-MM-DD string — no IST-offset dayKey() needed (unlike
    // paidAt, it has no time-of-day component). Falls back to paidAt-derived dayKey for legacy
    // records predating the businessDate backfill (server/scripts/backfillBusinessDate.js).
    const key = tx.businessDate || dayKey(tx.paidAt);
    if (!byDay[key]) {
      byDay[key] = {
        date: key, foodSale: 0, beverageSale: 0, liquorSale: 0, subtotal: 0, taxAmount: 0, pax: 0, billCount: 0,
        cash: 0, card: 0, upi: 0, btc: 0,
      };
    }
    const bucket = byDay[key];

    // Single Item Cancel (2026-08-10) — a cancelled item was never collected, same `liveItems`
    // convention getBillingRegister already applies (found via a Day End Report Food Sale
    // mismatch, 2026-08-20 — getDashboardSummary/getCategorySale had the identical gap).
    // Discount pro-ration (2026-08-20) — same reasoning as getDashboardSummary above: foodSale/
    // beverageSale used to sum raw unitPrice×quantity with the bill's own discountAmount never
    // netted out, so this disagreed with the day's own subtotal-based totals (Net/Gross Sale) by
    // however much discount landed on food vs beverage items. No per-item discount field exists
    // (Order.js has one lump discountAmount per bill), so it's pro-rated by each live item's share
    // of the bill's raw total — exact for a single-category bill, a fair split for a mixed one.
    const liveItems = getTxItems(tx).filter((i) => i.status !== 'cancelled');
    const rawTotal = liveItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
    const netBasis = Number(tx.subtotal) || rawTotal;
    for (const item of liveItems) {
      const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
      const netAmount = rawTotal > 0 ? lineTotal / rawTotal * netBasis : 0;
      // Same category resolution as getCategorySale (line ~469 above): Open Items carry their
      // own flat `category`, menu items read it off the populated MenuItem.
      const menu = item.isOpenItem ? null : resolveItemMenu(item, categoryByItemId);
      const cat = (item.isOpenItem ? (item.category || '') : (menu.category || '')).toLowerCase();
      // Liquor Sale (2026-11-29, user request) — MenuItem.isLiquor (the Bar Module "Liquor Item"
      // toggle on Menu.jsx) takes priority over the plain category text: a liquor item's own
      // `category` field is free text the tenant may never have set to "bar", and until now this
      // report had no bucket for it at all, so it silently fell into Food Sale regardless of the
      // toggle. Open Items have no MenuItem to carry the flag, so they can never be Liquor Sale.
      if (menu?.isLiquor) bucket.liquorSale += netAmount;
      else if (cat === 'beverage') bucket.beverageSale += netAmount;
      else bucket.foodSale += netAmount;
    }

    bucket.subtotal += Number(tx.subtotal) || 0;
    bucket.taxAmount += Number(tx.taxAmount) || 0;
    // Same fallback-to-primary-order convention as getBillingRegister's own `pax` field —
    // not summed across every order in a merged checkout.
    const order = tx.order || {};
    bucket.pax += Number(order.guests) || 1;
    bucket.billCount += 1;
    addCollections(bucket, tx);
  }

  const round2 = (n) => Math.round(n * 100) / 100;
  const rows = Object.values(byDay)
    .map((b) => {
      const grossSale = round2(b.subtotal + b.taxAmount);
      return {
        date: b.date,
        foodSale: round2(b.foodSale),
        beverageSale: round2(b.beverageSale),
        liquorSale: round2(b.liquorSale),
        grossSale,
        // Net Sale (fixed 2026-08-22, accountant/standard-practice — see the matching fix and full
        // explanation in BillingRegister.jsx's own `totals.netSale`, which this was built to mirror
        // exactly per this function's own file-header comment) = `subtotal` alone, excluding tax
        // entirely (a pass-through liability, not revenue) and NOT subtracting discountAmount again
        // (already netted into `subtotal`).
        netSale: round2(b.subtotal),
        tax: round2(b.taxAmount),
        pax: b.pax,
        billCount: b.billCount,
        cash: round2(b.cash),
        card: round2(b.card),
        upi: round2(b.upi),
        btc: round2(b.btc),
        // Average Per Cover — this day's Gross Sale spread over this day's Pax. 0 (not NaN/
        // Infinity) on a day with bills but somehow zero recorded pax, same defensive-divide
        // convention used throughout this file.
        apc: b.pax > 0 ? round2(grossSale / b.pax) : 0,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  // Average Per Day — the SELECTED range's total Gross Sale over the number of calendar days the
  // range actually spans (inclusive of both ends), not just the days that happened to have a bill
  // — a 7-day range with one slow day still divides by 7, same meaning as any other "daily
  // average" figure.
  const rangeGrossTotal = rows.reduce((sum, r) => sum + r.grossSale, 0);
  // Calendar-date arithmetic on the plain "YYYY-MM-DD" strings themselves, not on
  // istDayStart/istDayEnd's millisecond-precision boundaries — those two are 23:59:59.999 apart
  // even for the SAME single day, which would round down to 0 extra days instead of the correct 1.
  const rangeDays = Math.round((new Date(`${dateTo}T00:00:00Z`) - new Date(`${dateFrom}T00:00:00Z`)) / (24 * 60 * 60 * 1000)) + 1;
  const apd = rangeDays > 0 ? round2(rangeGrossTotal / rangeDays) : 0;

  res.status(200).json({
    success: true,
    status: 200,
    message: 'Daily sales report fetched successfully',
    count: rows.length,
    data: rows,
    mtd,
    mtdPrevMonth,
    apd,
  });
});

// Waiter Report (added 2026-09-17) — one row per waiter: KOT/item/bill counts, cancellations,
// discount, GST, payment-wise collection and an item-wise sale breakdown. Two sources joined by
// `waiterName` (the only field shared between them — PosTransaction has no waiter field of its
// own, only via its order(s)):
//   Orders (filtered by `startedAt`, same convention getKotRegister already uses) → KOT/item/
//     cancelled-KOT counts
//   PosTransactions (filtered by `businessDate`, same convention getBillingRegister already uses)
//     → sales/GST/discount/payment-wise figures + the item-wise breakdown
// "Complimentary Bills" maps to Order.isNonChargeable (the same flag the existing NC Report
// reports on) — there is no separate bill-level "complimentary" concept anywhere in this schema,
// so reusing that one existing flag was the only real (non-fabricated) option.
const getWaiterReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, waiter, search } = req.query;
  if (!dateFrom || !dateTo) {
    return res.status(400).json({ success: false, status: 400, message: 'dateFrom and dateTo are required' });
  }

  const orderFilter = { startedAt: { $gte: istDayStart(dateFrom), $lte: istDayEnd(dateTo) } };
  if (waiter) orderFilter.waiterName = waiter;
  const orders = await Order.find(orderFilter).select('waiterName status items startedAt').lean();

  const paidFilter = { status: 'paid', businessDate: { $gte: dateFrom, $lte: dateTo } };
  const transactions = await PosTransaction.find(paidFilter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('waiterName items isNonChargeable', ''))
    .lean();

  const byWaiter = {};
  const ensure = (name) => {
    const key = name || 'Unassigned';
    if (!byWaiter[key]) {
      byWaiter[key] = {
        waiterName: key, totalKot: 0, totalItems: 0, totalBills: 0, cancelledKot: 0,
        cancelledBills: 0, discountGiven: 0, complimentaryBills: 0, grossSale: 0, gst: 0, netSale: 0,
        cash: 0, card: 0, upi: 0, bankTransfer: 0, btc: 0, hoAdvance: 0, other: 0,
        items: {},
      };
    }
    return byWaiter[key];
  };

  orders.forEach((o) => {
    if (o.status === 'ordering') return; // never-sent draft, not a real KOT
    const b = ensure(o.waiterName);
    if (o.status === 'cancelled') { b.cancelledKot += 1; return; }
    b.totalKot += 1;
    const liveItems = (o.items || []).filter((i) => i.status !== 'cancelled');
    b.totalItems += liveItems.reduce((s, i) => s + (Number(i.quantity) || 1), 0);
  });

  transactions.forEach((tx) => {
    // A merged checkout can span several orders/waiters — attribute the bill to the first order's
    // waiter, the same "primary order" convention getBillingRegister's own pax/table fields use.
    const orderDocs = getTxOrderDocs(tx);
    const waiterName = orderDocs[0]?.waiterName || '';
    if (waiter && waiterName !== waiter) return;
    const b = ensure(waiterName);
    b.totalBills += 1;
    b.discountGiven += Number(tx.discountAmount) || 0;
    b.grossSale += (Number(tx.subtotal) || 0) + (Number(tx.taxAmount) || 0);
    b.gst += Number(tx.taxAmount) || 0;
    b.netSale += Number(tx.subtotal) || 0;
    if (orderDocs.some((o) => o.isNonChargeable)) b.complimentaryBills += 1;

    if (tx.splitPayments?.length) {
      tx.splitPayments.forEach((sp) => addPm(b, normalizePmKey(sp.method), Number(sp.amount) || 0));
    } else {
      addPm(b, normalizePmKey(tx.paymentMethod), billAmount(tx));
    }

    // Item-wise Net Amount pro-rates this bill's discount across its live items by each item's
    // share of the raw (pre-discount) total — same convention getDailySalesReport's foodSale/
    // beverageSale split already uses, since there is no per-item discount field on the schema
    // (Order.js has one lump discountAmount per bill only).
    const liveItems = getTxItems(tx).filter((i) => i.status !== 'cancelled');
    const rawTotal = liveItems.reduce((s, i) => s + (Number(i.unitPrice) || 0) * (Number(i.quantity) || 1), 0);
    const netBasis = Number(tx.subtotal) || rawTotal;
    liveItems.forEach((item) => {
      const name = item.name || 'Item';
      const qty = Number(item.quantity) || 1;
      const lineGross = (Number(item.unitPrice) || 0) * qty;
      const netAmount = rawTotal > 0 ? (lineGross / rawTotal) * netBasis : 0;
      if (!b.items[name]) b.items[name] = { qty: 0, rate: Number(item.unitPrice) || 0, gross: 0, net: 0 };
      b.items[name].qty += qty;
      b.items[name].gross += lineGross;
      b.items[name].net += netAmount;
    });
  });

  // Cancelled Bills — void transactions, attributed to the same primary-order waiter.
  const voidTx = await PosTransaction.find({ status: 'void', businessDate: { $gte: dateFrom, $lte: dateTo } })
    .populate(POPULATE_ORDERS_WITH_ITEMS('waiterName', ''))
    .lean();
  voidTx.forEach((tx) => {
    const waiterName = getTxOrderDocs(tx)[0]?.waiterName || '';
    if (waiter && waiterName !== waiter) return;
    ensure(waiterName).cancelledBills += 1;
  });

  const round2 = (n) => Math.round(n * 100) / 100;
  let rows = Object.values(byWaiter).map((b) => ({
    ...b,
    discountGiven: round2(b.discountGiven),
    grossSale: round2(b.grossSale),
    gst: round2(b.gst),
    netSale: round2(b.netSale),
    cash: round2(b.cash), card: round2(b.card), upi: round2(b.upi),
    bankTransfer: round2(b.bankTransfer), btc: round2(b.btc), hoAdvance: round2(b.hoAdvance), other: round2(b.other),
    itemWise: Object.entries(b.items)
      .map(([name, v]) => ({ name, qty: v.qty, rate: round2(v.rate), gross: round2(v.gross), discount: round2(v.gross - v.net), net: round2(v.net) }))
      .sort((a, c) => c.gross - a.gross),
  }));

  if (search && search.trim()) {
    const s = search.trim().toLowerCase();
    rows = rows.filter((r) => r.waiterName.toLowerCase().includes(s));
  }
  rows.sort((a, c) => c.grossSale - a.grossSale);

  res.status(200).json({ success: true, status: 200, message: 'Waiter Report fetched successfully', count: rows.length, data: rows });
});

// Cashier Report (added 2026-09-17) — one row per cashier (PosTransaction.settledBy): bill/
// discount/GST/payment-wise figures (same real fields as Waiter Report above), PLUS a cash-
// reconciliation section (Opening Cash / Cash Paid Out / Expected Cash / Actual Cash / Cash
// Short-Excess) backed by the new CashierCashRecord model. No shift/till system existed anywhere
// in this codebase before — those five fields would otherwise have to be fabricated (0 or blank
// with no real entry behind them), which agent.md §8 rules out. Actual Cash / Cash Short-Excess
// stay `null` (absent, not ₹0.00) until a real count has been saved for at least one day in the
// selected range via saveCashierCashRecord below.
const getCashierReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, cashier } = req.query;
  if (!dateFrom || !dateTo) {
    return res.status(400).json({ success: false, status: 400, message: 'dateFrom and dateTo are required' });
  }

  // Settlement date logic (2026-10-28) — mirrors getDashboardSummary so Cashier Report
  // payment-method totals match Day End Collections exactly.
  const range = { $gte: istDayStart(dateFrom), $lte: istDayEnd(dateTo) };
  // Partial Receipt Collection exclusion (2026-11-03) — same rule as getBillingRegister/
  // withPaidAtCollections: a bill with partialReceipts must never match here on its own
  // roomSettledAt/btcSettledAt/paidAt (it would either be invisible while still partially due, or
  // double-counted once fully paid via its final leg). Counted leg-by-leg below instead.
  const noPartialLegs = { $or: [{ partialReceipts: { $exists: false } }, { partialReceipts: { $size: 0 } }] };
  const paidFilter = { status: 'paid', $and: [
    noPartialLegs,
    { $or: [
      { btcSettledAt: range },
      { btcSettledAt: null, roomSettledAt: range },
      { btcSettledAt: null, roomSettledAt: null, paymentMethod: { $nin: ['btc', 'room'] }, paidAt: range },
    ] },
  ]};
  const transactions = await PosTransaction.find(paidFilter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('isNonChargeable', ''))
    .populate('settledBy', 'name')
    .lean();

  const byCashier = {};
  const PM_FIELD = { cash: 'cash', card: 'card', upi: 'upi', banktransfer: 'bankTransfer', btc: 'btc', advance: 'hoAdvance' };
  const pmField = (method) => PM_FIELD[normalizePmKey(method)] || 'other';
  const ensure = (id, name) => {
    const key = id || 'unassigned';
    if (!byCashier[key]) {
      byCashier[key] = {
        cashierId: id || null, cashierName: name || 'Unassigned',
        totalBills: 0, cancelledBills: 0, discountGiven: 0, complimentaryBills: 0,
        refund: 0, grossSale: 0, gst: 0, netSale: 0,
        cash: 0, card: 0, upi: 0, bankTransfer: 0, btc: 0, hoAdvance: 0, other: 0,
        bills: [],
      };
    }
    return byCashier[key];
  };

  transactions.forEach((tx) => {
    const id = tx.settledBy?._id ? String(tx.settledBy._id) : '';
    if (cashier && id !== cashier) return;
    const b = ensure(id, tx.settledBy?.name);
    b.totalBills += 1;
    b.discountGiven += Number(tx.discountAmount) || 0;
    b.grossSale += (Number(tx.subtotal) || 0) + (Number(tx.taxAmount) || 0);
    b.gst += Number(tx.taxAmount) || 0;
    b.netSale += Number(tx.subtotal) || 0;
    if (getTxOrderDocs(tx).some((o) => o.isNonChargeable)) b.complimentaryBills += 1;
    const orderDoc = getTxOrderDocs(tx)[0];
    const label = tx.custName || orderDoc?.tableName || orderDoc?.orderType || '—';
    if (tx.splitPayments?.length) {
      tx.splitPayments.forEach((sp) => {
        addPm(b, normalizePmKey(sp.method), Number(sp.amount) || 0);
        b.bills.push({ billNo: tx.billNo, type: 'restaurant', label, pmField: pmField(sp.method), amount: Number(sp.amount) || 0 });
      });
    } else {
      const amt = billAmount(tx);
      addPm(b, normalizePmKey(tx.paymentMethod), amt);
      b.bills.push({ billNo: tx.billNo, type: 'restaurant', label, pmField: pmField(tx.paymentMethod), amount: amt });
    }
  });

  const voidTx = await PosTransaction.find({ status: 'void', businessDate: { $gte: dateFrom, $lte: dateTo } })
    .populate('settledBy', 'name')
    .lean();
  voidTx.forEach((tx) => {
    const id = tx.settledBy?._id ? String(tx.settledBy._id) : '';
    if (cashier && id !== cashier) return;
    ensure(id, tx.settledBy?.name).cancelledBills += 1;
  });

  // "refunded" is a real (if rarely-used) PosTransaction.status enum value — summed here rather
  // than left permanently at 0, so this figure reflects reality the moment that status is ever
  // actually set by a future refund flow.
  const refundedTx = await PosTransaction.find({ status: 'refunded', businessDate: { $gte: dateFrom, $lte: dateTo } })
    .select('settledBy totalPaid roundOff')
    .lean();
  refundedTx.forEach((tx) => {
    const id = tx.settledBy ? String(tx.settledBy) : '';
    if (cashier && id !== cashier) return;
    if (!byCashier[id || 'unassigned']) return;
    byCashier[id || 'unassigned'].refund += billAmount(tx);
  });

  // Hotel booking advances — cash/card/upi taken at check-in, no cashier attribution on HotelBooking
  // so they appear as a separate "Hotel Advances" row (cashierId: 'hotel-advances').
  // Excluded when filtering by a specific cashier since they are unattributed.
  //
  // Per-entry bucketing (2026-10-31, agent.md, Guest Account Collect Payment) — this used to match
  // on createdAt (booking creation date) but sum the CURRENT advanceAmount total — so a booking
  // created on day 1 with a later top-up on day 3 reported its day-3 total entirely under day 1,
  // and a booking created outside the range with an in-range top-up was missed completely.
  // receiptEntries[] (HotelBooking.js) has the correct per-entry amount+date+method; each entry is
  // matched against the range by ITS OWN date instead. A booking with no receiptEntries falls back
  // to the old single-entry behavior (its advanceAmount dated by advancePaidAt||createdAt).
  if (!cashier) {
    const rangeStart = istDayStart(dateFrom), rangeEnd = istDayEnd(dateTo);
    const advanceBookings = await HotelBooking.find({
      active: true,
      $or: [{ advanceAmount: { $gt: 0 } }, { 'receiptEntries.0': { $exists: true } }],
    }).select('advanceAmount advancePaymentMethod advancePaidAt createdAt receiptEntries').lean();
    const matches = [];
    for (const bk of advanceBookings) {
      const entries = Array.isArray(bk.receiptEntries) && bk.receiptEntries.length
        ? bk.receiptEntries
        : ((Number(bk.advanceAmount) || 0) > 0
          ? [{ amount: bk.advanceAmount, method: bk.advancePaymentMethod, date: bk.advancePaidAt || bk.createdAt }]
          : []);
      entries.forEach((e) => {
        const amt = Number(e.amount) || 0;
        if (!amt || !e.date) return;
        const d = new Date(e.date);
        if (d >= rangeStart && d <= rangeEnd) matches.push({ method: e.method, amount: amt });
      });
    }
    if (matches.length > 0) {
      const hab = ensure('hotel-advances', 'Hotel Advances');
      matches.forEach((m) => addPm(hab, normalizePmKey(m.method || 'cash'), m.amount));
    }
  }

  // Hotel checkout + walk-in collections (2026-10-28) — attributed to whoever's settledBy matches,
  // same as restaurant bills. Falls back to 'hotel-unassigned' / 'walkin-unassigned' when no
  // settledBy is set. Mirrors DayEndReport's hotelCollByPaidAt so grand-total matches Day End.
  if (!cashier) {
    const hotelTxs = await HotelTransaction.find({
      status: { $ne: 'void' },
      paidAt: { $gte: istDayStart(dateFrom), $lte: istDayEnd(dateTo) },
    }).select('billNo guestName roomNumber paymentMethod splitPayments totalPaid settledBy otherServiceBillIds').populate('settledBy', 'name').lean();
    // Other Services bills bundled into a hotel checkout's own settlement (2026-10-29, fix
    // follow-up — mirrors DayEndReport.jsx's bundledOtherServiceIds) — their money is already
    // inside hotelTxs' own totalPaid/splitPayments summed just above, so the walk-in loop below
    // must NOT count them again via settledMethod, or every such bill gets double-counted.
    const bundledOtherServiceIds = new Set(hotelTxs.flatMap((t) => (t.otherServiceBillIds || []).map(String)));
    for (const t of hotelTxs) {
      const id   = t.settledBy?._id ? String(t.settledBy._id) : 'hotel-unassigned';
      const name = t.settledBy?.name || 'Hotel (Unassigned)';
      const hb = ensure(id, name);
      hb.totalBills += 1;
      hb.grossSale += Number(t.totalPaid) || 0;
      const label = [t.guestName, t.roomNumber ? `Rm ${t.roomNumber}` : ''].filter(Boolean).join(' / ') || '—';
      if (t.splitPayments?.length) {
        t.splitPayments.forEach((sp) => {
          addPm(hb, normalizePmKey(sp.method), Number(sp.amount) || 0);
          hb.bills.push({ billNo: t.billNo, type: 'hotel', label, pmField: pmField(sp.method), amount: Number(sp.amount) || 0 });
        });
      } else {
        const amt = Number(t.totalPaid) || 0;
        addPm(hb, normalizePmKey(t.paymentMethod), amt);
        hb.bills.push({ billNo: t.billNo, type: 'hotel', label, pmField: pmField(t.paymentMethod), amount: amt });
      }
    }
    // settledAt cascade (2026-10-29, user-confirmed date-logic fix) — a walk-in Other Services
    // bill billed on one day but actually collected later (settled:true, settledMethod set) must
    // land under its REAL collection day (settledAt), not its billing day (paidAt). Same cascade
    // principle PosTransaction already uses (btcSettledAt → roomSettledAt → paidAt) and
    // AllBillingRegister.jsx already applies to this exact field — this endpoint previously used
    // paidAt unconditionally, which disagreed with Billing Register whenever settledAt differs
    // from paidAt (confirmed live: SLGMIS/26/545, paidAt=14-Oct but settledAt=15-Oct card).
    const walkInTxs = await HotelWalkInTransaction.find({
      status: { $ne: 'void' },
      $or: [
        { settledAt: { $gte: istDayStart(dateFrom), $lte: istDayEnd(dateTo) } },
        { settledAt: null, paidAt: { $gte: istDayStart(dateFrom), $lte: istDayEnd(dateTo) } },
      ],
    }).select('billNo guestName paymentMethod splitPayments totalPaid settledBy settled settledMethod settledAt paidAt').populate('settledBy', 'name').lean();
    for (const t of walkInTxs) {
      // Real settled method for a room-posted bill (2026-10-29, user-reported bug, same fix as
      // DayEndReport.jsx's walkinCollByPaidAt) — paymentMethod stays 'room' forever as an origin
      // marker; the real collected method lives in settledMethod once settled:true, whether this
      // bill was settled directly at the counter or bundled into a hotel checkout (both paths set
      // settledMethod identically — hotelBillingController.js). `pm === 'room'` used to skip the
      // WHOLE bill outright regardless of whether it was actually settled, silently dropping every
      // directly-settled room-posted Other Services bill from this report entirely (confirmed live,
      // SLGMIS/26/582, ₹1,365 missing). A genuinely still-pending bill (settled:false) still
      // correctly gets skipped below, unchanged — and so does one actually bundled into a hotel
      // checkout (bundledOtherServiceIds above), whose money is already counted via hotelTxs'
      // own lump sum — falling back to settledMethod for THAT case would double-count it
      // (confirmed live, SLGMIS/26/583, bundled into SLGFOM/26/2240).
      const isBundledViaHotel = bundledOtherServiceIds.has(String(t._id));
      const pm = (t.paymentMethod === 'room' && t.settled && !isBundledViaHotel)
        ? String(t.settledMethod || '').toLowerCase()
        : String(t.paymentMethod || '').toLowerCase();
      if (pm === 'room' || !pm) continue;
      const id   = t.settledBy?._id ? String(t.settledBy._id) : 'walkin-unassigned';
      const name = t.settledBy?.name || 'Walk-in (Unassigned)';
      const wb = ensure(id, name);
      wb.totalBills += 1;
      wb.grossSale += Number(t.totalPaid) || 0;
      const label = t.guestName || '—';
      if (t.splitPayments?.length) {
        t.splitPayments.forEach((sp) => {
          if (String(sp.method || '').toLowerCase() !== 'room') {
            addPm(wb, normalizePmKey(sp.method), Number(sp.amount) || 0);
            wb.bills.push({ billNo: t.billNo, type: 'walkin', label, pmField: pmField(sp.method), amount: Number(sp.amount) || 0 });
          }
        });
      } else {
        const amt = Number(t.totalPaid) || 0;
        addPm(wb, normalizePmKey(pm), amt);
        wb.bills.push({ billNo: t.billNo, type: 'walkin', label, pmField: pmField(pm), amount: amt });
      }
    }
  }

  // Partial Receipt Collection legs (2026-11-03) — counted on their own receiptDate/receivedBy
  // instead of the whole bill, mirroring the exclusion above and withPaidAtCollections' identical
  // fix. Restaurant-origin only (PosTransaction) — Other Services/Banquet partial legs have no
  // cashier attribution field (receivedBy) to bucket them by here, same gap Day End Report's own
  // Banquet collections bucket has (documented, pre-existing, not introduced by this fix).
  {
    const partialLegTx = await PosTransaction.find({ status: { $ne: 'void' }, 'partialReceipts.0': { $exists: true } })
      .select('billNo custName partialReceipts')
      .populate('partialReceipts.receivedBy', 'name')
      .lean();
    for (const tx of partialLegTx) {
      for (const leg of (tx.partialReceipts || [])) {
        if (!leg.amount || !leg.receiptDate) continue;
        const d = new Date(leg.receiptDate);
        if (d < istDayStart(dateFrom) || d > istDayEnd(dateTo)) continue;
        const id = leg.receivedBy?._id ? String(leg.receivedBy._id) : '';
        if (cashier && id !== cashier) continue;
        const b = ensure(id, leg.receivedBy?.name);
        const amt = Number(leg.amount) || 0;
        b.totalBills += 1;
        b.grossSale += amt;
        b.netSale += amt;
        addPm(b, normalizePmKey(leg.mode), amt);
        b.bills.push({ billNo: tx.billNo, type: 'restaurant', label: tx.custName || '—', pmField: pmField(leg.mode), amount: amt });
      }
    }
  }

  const cashRecordFilter = { businessDate: { $gte: dateFrom, $lte: dateTo } };
  if (cashier) cashRecordFilter.cashier = cashier;
  const cashRecords = await CashierCashRecord.find(cashRecordFilter).lean();
  cashRecords.forEach((rec) => {
    const id = String(rec.cashier);
    const b = byCashier[id];
    if (!b) return; // no bills settled by this cashier in range — nothing to reconcile against
    b.openingCash = (b.openingCash || 0) + (Number(rec.openingCash) || 0);
    b.cashPaidOut = (b.cashPaidOut || 0) + (rec.cashPaidOutEntries || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
    if (rec.actualCash !== null && rec.actualCash !== undefined) {
      b.actualCash = (b.actualCash || 0) + Number(rec.actualCash);
      b.actualCashDaysCounted = (b.actualCashDaysCounted || 0) + 1;
    }
  });

  const round2 = (n) => Math.round(n * 100) / 100;
  let rows = Object.values(byCashier).map((b) => {
    const openingCash = round2(b.openingCash || 0);
    const cashPaidOut = round2(b.cashPaidOut || 0);
    const expectedCash = round2(openingCash + (b.cash || 0) - cashPaidOut);
    const hasActualCash = (b.actualCashDaysCounted || 0) > 0;
    return {
      ...b,
      discountGiven: round2(b.discountGiven),
      refund: round2(b.refund),
      grossSale: round2(b.grossSale),
      gst: round2(b.gst),
      netSale: round2(b.netSale),
      cash: round2(b.cash), card: round2(b.card), upi: round2(b.upi),
      bankTransfer: round2(b.bankTransfer), btc: round2(b.btc), hoAdvance: round2(b.hoAdvance), other: round2(b.other),
      openingCash,
      cashPaidOut,
      expectedCash,
      actualCash: hasActualCash ? round2(b.actualCash) : null,
      cashShortExcess: hasActualCash ? round2(b.actualCash - expectedCash) : null,
    };
  });

  if (!cashier) rows.sort((a, c) => c.grossSale - a.grossSale);

  res.status(200).json({ success: true, status: 200, message: 'Cashier Report fetched successfully', count: rows.length, data: rows });
});

// Cashier cash-drawer entry (added 2026-09-17, backs getCashierReport above) — GET the saved
// record for one cashier+businessDate (used to pre-fill the entry form), PATCH to set Opening
// Cash/Actual Cash/Shift label, POST to append one Cash Paid Out ledger entry. One record per
// (cashier, businessDate) — see CashierCashRecord.js for why this exists instead of a fuller
// shift-lifecycle model.
const getCashierCashRecord = catchAsync(async (req, res) => {
  const { businessDate, cashier } = req.query;
  const cashierId = cashier || req.user?._id;
  if (!businessDate || !cashierId) {
    return res.status(400).json({ success: false, status: 400, message: 'businessDate and cashier are required' });
  }
  const record = await CashierCashRecord.findOne({ cashier: cashierId, businessDate }).populate('cashier', 'name').lean();
  res.status(200).json({ success: true, status: 200, data: record || null });
});

const saveCashierCashRecord = catchAsync(async (req, res) => {
  const { businessDate, cashier, shiftLabel, openingCash, actualCash, remarks } = req.body;
  const cashierId = cashier || req.user?._id;
  if (!businessDate || !cashierId) {
    return res.status(400).json({ success: false, status: 400, message: 'businessDate and cashier are required' });
  }
  const update = {};
  if (shiftLabel !== undefined) update.shiftLabel = shiftLabel;
  if (openingCash !== undefined) update.openingCash = Number(openingCash) || 0;
  if (remarks !== undefined) update.remarks = remarks;
  if (actualCash !== undefined && actualCash !== null && actualCash !== '') {
    update.actualCash = Number(actualCash);
    update.closedAt = new Date();
    update.closedBy = req.user?._id || null;
  }
  const record = await CashierCashRecord.findOneAndUpdate(
    { cashier: cashierId, businessDate },
    { $set: update, $setOnInsert: { cashier: cashierId, businessDate } },
    { upsert: true, new: true }
  );
  res.status(200).json({ success: true, status: 200, message: 'Cash record saved', data: record });
});

const addCashierPaidOut = catchAsync(async (req, res) => {
  const { businessDate, cashier, amount, reason } = req.body;
  const cashierId = cashier || req.user?._id;
  const amt = Number(amount);
  if (!businessDate || !cashierId || !amt || amt <= 0) {
    return res.status(400).json({ success: false, status: 400, message: 'businessDate, cashier and a positive amount are required' });
  }
  const record = await CashierCashRecord.findOneAndUpdate(
    { cashier: cashierId, businessDate },
    {
      $push: { cashPaidOutEntries: { amount: amt, reason: reason || '', at: new Date(), enteredBy: req.user?._id || null } },
      $setOnInsert: { cashier: cashierId, businessDate },
    },
    { upsert: true, new: true }
  );
  res.status(200).json({ success: true, status: 200, message: 'Cash paid-out entry added', data: record });
});

// Repeated Customer Report (added 2026-09-17) — groups paid PosTransactions by `customerPhone`
// (the only real per-guest identity key on this schema; no separate Customer/CRM model exists) to
// find repeat visitors. `custName`/`customerPhone` already existed on PosTransaction (captured at
// billing time) — no schema change needed. There is no email field anywhere on PosTransaction, so
// unlike the Excel template this report has no Email column at all (agent.md §8 — absent, not a
// permanently-blank fabricated one).
const getRepeatCustomerReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, search } = req.query;
  if (!dateFrom || !dateTo) {
    return res.status(400).json({ success: false, status: 400, message: 'dateFrom and dateTo are required' });
  }

  const filter = {
    status: 'paid',
    businessDate: { $gte: dateFrom, $lte: dateTo },
    customerPhone: { $exists: true, $ne: '' },
  };
  const transactions = await PosTransaction.find(filter)
    .populate(POPULATE_ORDERS_WITH_ITEMS('waiterName tableName', ''))
    .sort({ paidAt: 1 })
    .lean();

  const byPhone = {};
  transactions.forEach((tx) => {
    const phone = String(tx.customerPhone || '').trim();
    if (!phone) return;
    if (!byPhone[phone]) byPhone[phone] = { phone, name: tx.custName || '', visits: [], totalSales: 0, totalDiscount: 0 };
    const c = byPhone[phone];
    if (!c.name && tx.custName) c.name = tx.custName;
    const order = getTxOrderDocs(tx)[0] || {};
    c.visits.push({
      date: tx.businessDate || null,
      billNo: tx.billNo || tx.invoiceNumber || '—',
      tableNo: order.tableName || tx.tableCode || '—',
      waiter: order.waiterName || '—',
      amount: billAmount(tx),
      paymentMode: tx.paymentMethod || '—',
    });
    c.totalSales += billAmount(tx);
    c.totalDiscount += Number(tx.discountAmount) || 0;
  });

  const round2 = (n) => Math.round(n * 100) / 100;
  let customers = Object.values(byPhone).map((c) => {
    const visitsSorted = [...c.visits].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return {
      name: c.name || 'Guest',
      mobile: c.phone,
      visitCount: c.visits.length,
      firstVisit: visitsSorted[0]?.date || null,
      lastVisit: visitsSorted[visitsSorted.length - 1]?.date || null,
      totalBills: c.visits.length,
      totalSales: round2(c.totalSales),
      totalDiscount: round2(c.totalDiscount),
      avgBillValue: c.visits.length ? round2(c.totalSales / c.visits.length) : 0,
      visits: visitsSorted,
    };
  });

  if (search && search.trim()) {
    const s = search.trim().toLowerCase();
    customers = customers.filter((c) => c.name.toLowerCase().includes(s) || c.mobile.includes(s));
  }
  customers.sort((a, b) => b.visitCount - a.visitCount);

  const repeated = customers.filter((c) => c.visitCount > 1);
  const summary = {
    totalUniqueCustomers: customers.length,
    repeatedCustomers: repeated.length,
    totalVisitsByRepeated: repeated.reduce((s, c) => s + c.visitCount, 0),
    totalSalesFromRepeated: round2(repeated.reduce((s, c) => s + c.totalSales, 0)),
  };

  res.status(200).json({ success: true, status: 200, message: 'Repeated Customer Report fetched successfully', count: customers.length, data: customers, summary });
});

// ─────────────────────────────────────────────────────────────────────────────
// Receipt Register (2026-10-15) — a Billing/Sales Register lists BILLS RAISED; this lists MONEY
// ACTUALLY RECEIVED, across all 4 modules. One row per payment LEG (a split cash+card bill becomes
// two rows), dated the day the cash/card/UPI genuinely came in — not the bill date for a bill that
// was paid later (BTC/HO-Advance/room-folio settlement).
//
// Double-count guard: a bill POSTED TO A HOTEL ROOM (Restaurant/Other-Services/Banquet) is not
// paid at its own counter — the guest pays everything in one go at Hotel Checkout. So each of those
// three sections below explicitly EXCLUDES its own room-posted bills, and section 2 (Hotel
// Checkout) reports that checkout's full totalPaid as the one real payment event covering all of
// it — same reasoning mapHotelSale (tallyHotelController.js) already uses for bundledBills, applied
// here to receipts instead of sales.
//
// Known gap (documented, not silently mishandled): a SPLIT bill with one leg still BTC/pending
// (e.g. cash paid now, remainder on credit) only shows its already-collected legs here until the
// whole bill's btcSettledAt/settled flag is set — same "can't cleanly attribute a split
// settlement" limitation tallyController.js's own mapReceipt comment already flags.
function explodeLegs(method, total, splitArr) {
  const pm = String(method || '').toLowerCase();
  if (pm === 'split' && Array.isArray(splitArr) && splitArr.length) {
    return splitArr.map((p) => ({ method: String(p.method || '').toLowerCase(), amount: Number(p.amount) || 0 }));
  }
  return [{ method: pm, amount: Number(total) || 0 }];
}

const getReceiptRegister = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  const rows = [];

  // 1. Restaurant — direct-pay + already-settled-BTC bills only. A room-posted bill (postToRoom)
  // is excluded here — its money is collected at Hotel Checkout (section 2), not at the
  // restaurant counter, so including it here too would double-count that same cash.
  // A room-posted bill that was then collected at the counter (posController.settleTransaction sets
  // paymentMethod to the real mode, keeps postToRoom) IS a real counter receipt — only bills still
  // charged to the room (method room / split with a room leg) are left to Hotel Checkout. Fixed
  // 2026-10-23 (SLGBAR/26/409 UPI was missing from this register).
  const restTxs = await PosTransaction.find({
    status: { $ne: 'void' },
    // A split is still on the room only while it has a room leg (roomPostAmount can be stale).
    $or: [{ postToRoom: { $ne: true } }, { paymentMethod: { $nin: ['room', 'split'] } }, { paymentMethod: 'split', 'splitPayments.method': { $ne: 'room' } }],
  })
    .select('billNo invoiceNumber custName companyName paymentMethod splitPayments totalPaid roundOff paidAt btcSettledAt roomSettledAt settledBy')
    .populate('settledBy', 'name')
    .lean();
  restTxs.forEach((tx) => {
    const pm = String(tx.paymentMethod || '').toLowerCase();
    if (pm === 'btc' && !tx.btcSettledAt) return; // still pending, no money received yet
    const receiptDate = tx.btcSettledAt || tx.roomSettledAt || tx.paidAt;
    if (!receiptDate) return;
    // Round-off fix (2026-10-31) — only the restaurant leg needs +roundOff; Hotel/Walk-In's own
    // totalPaid already has round-off baked in before save (see their explodeLegs calls below).
    explodeLegs(tx.paymentMethod, billAmount(tx), tx.splitPayments).forEach((leg) => {
      if (!leg.amount) return;
      rows.push({
        source: 'restaurant', date: receiptDate, billNo: tx.billNo || tx.invoiceNumber || '—',
        guestName: tx.custName || tx.companyName || '', mode: leg.method, amount: leg.amount,
        receivedBy: tx.settledBy?.name || '',
      });
    });
  });

  // 2. Hotel Checkout — the FULL amount collected at the room checkout counter. This already
  // covers any bundled Restaurant/Other-Services/Banquet charges posted to that room as part of
  // the SAME single payment event — which is exactly why sections 1/3/4 skip their own
  // room-posted bills instead of reporting that money a second time.
  const hotelTxs = await HotelTransaction.find({ status: { $ne: 'void' } })
    .select('billNo invoiceNumber guestName companyName paymentMethod splitPayments totalPaid paidAt settledFromPendingAt status otherServiceBillIds')
    .lean();
  // Other Services bills actually bundled into a hotel checkout (2026-10-29 fix, same
  // bundledOtherServiceIds pattern as DayEndReport.jsx/getCashierReport) — their money is already
  // inside the hotel row above; section 3 below must only ADD bills NOT in this set.
  const bundledOtherServiceIds = new Set(hotelTxs.flatMap((t) => (t.otherServiceBillIds || []).map(String)));
  hotelTxs.forEach((tx) => {
    if (tx.status === 'settlement_pending') return; // BTC/HO-Advance not yet settled
    const receiptDate = tx.settledFromPendingAt || tx.paidAt;
    if (!receiptDate) return;
    explodeLegs(tx.paymentMethod, tx.totalPaid, tx.splitPayments).forEach((leg) => {
      if (!leg.amount) return;
      rows.push({
        source: 'hotel', date: receiptDate, billNo: tx.billNo || tx.invoiceNumber || '—',
        guestName: tx.guestName || tx.companyName || '', mode: leg.method, amount: leg.amount, receivedBy: '',
      });
    });
  });

  // 3. Other Services — standalone (hotelBookingId: null) OR room-tied but settled on its own,
  // never actually bundled into a hotel checkout (2026-10-29 fix — the old hotelBookingId:null
  // filter wrongly assumed every room-tied Other Services bill is bundled into Hotel Checkout
  // above; a bill settled directly at the counter, even though tied to a room/guest, was being
  // dropped from this register entirely — confirmed live, SLGMIS/26/578, ₹1,365 card missing).
  // paymentMethod stays 'room' forever once postToRoom — effectivePm falls back to settledMethod
  // (the real collected method) whenever settled:true, same pattern as DayEndReport.jsx.
  const walkIns = await HotelWalkInTransaction.find({ status: { $ne: 'void' } })
    .select('billNo invoiceNumber guestName companyName paymentMethod splitPayments totalPaid paidAt settledAt settled settledMethod hotelBookingId')
    .lean();
  walkIns.forEach((tx) => {
    if (tx.hotelBookingId && bundledOtherServiceIds.has(String(tx._id))) return; // already counted via its hotel row above
    const effectivePm = (tx.paymentMethod === 'room' && tx.settled) ? (tx.settledMethod || '') : tx.paymentMethod;
    const pm = String(effectivePm || '').toLowerCase();
    if ((pm === 'btc' || pm === 'room' || !pm) && !tx.settled) return; // not yet collected
    const receiptDate = tx.settledAt || tx.paidAt;
    if (!receiptDate) return;
    explodeLegs(effectivePm, tx.totalPaid, tx.splitPayments).forEach((leg) => {
      if (!leg.amount) return;
      rows.push({
        source: 'other-services', date: receiptDate, billNo: tx.billNo || tx.invoiceNumber || '—',
        guestName: tx.guestName || tx.companyName || '', mode: leg.method, amount: leg.amount, receivedBy: '',
      });
    });
  });

  // 4. Banquet — direct-pay bills only (billHotelBookingId: null); a room-posted one is bundled
  // into Hotel Checkout above, same reasoning as Restaurant/Other Services. BanquetReservation has
  // no dedicated bill-creation timestamp (createdAt is the reservation date) — updatedAt is used as
  // the best available approximation for a direct-pay bill's receipt date, same convention
  // tallyBanquetController.js's own mapBanquetSale comment already documents.
  const banquets = await BanquetReservation.find({ isActive: true, billStatus: { $ne: 'unbilled' }, billHotelBookingId: null })
    .select('reservationId billNumber guestName companyName billPaymentMethod billSplitPayments billFinalAmount updatedAt billSettledFromPendingAt')
    .lean();
  banquets.forEach((r) => {
    const pm = String(r.billPaymentMethod || '').toLowerCase();
    if ((pm === 'btc' || pm === 'hoadvance') && !r.billSettledFromPendingAt) return; // not yet collected
    const receiptDate = r.billSettledFromPendingAt || r.updatedAt;
    if (!receiptDate) return;
    explodeLegs(r.billPaymentMethod, r.billFinalAmount, r.billSplitPayments).forEach((leg) => {
      if (!leg.amount) return;
      rows.push({
        source: 'banquet', date: receiptDate, billNo: r.billNumber || r.reservationId,
        guestName: r.guestName || r.companyName || '', mode: leg.method, amount: leg.amount, receivedBy: '',
      });
    });
  });

  // 5. Receipt Collection Register — Partial Payment legs (2026-11-03, agent.md). A postToRoom
  // bill paid in pieces via the standalone Receipt Collection Register screen never flips its
  // paymentMethod away from 'room'/'split' and is NEVER bundled into a Hotel Checkout row (it's
  // deliberately collected independent of the rest of the folio) — so sections 1/3/4 above always
  // exclude it, same as a still-pending room-posted bill. Each leg is real money that must show up
  // here once, dated on its OWN receiptDate (not dumped on the bill's last leg), which is exactly
  // why this loop is separate instead of trying to fold into sections 1/3/4's bill-level logic.
  const legSource = (list, billNoField, guestField, legsField) => {
    list.forEach((doc) => {
      (doc[legsField] || []).forEach((leg) => {
        if (!leg.amount || !leg.receiptDate) return;
        rows.push({
          source: legSource.SOURCE, date: leg.receiptDate, billNo: doc[billNoField] || doc.invoiceNumber || doc.reservationId || '—',
          guestName: doc[guestField] || doc.companyName || '', mode: leg.mode || '', amount: Number(leg.amount) || 0,
          receivedBy: '', isPartial: true,
        });
      });
    });
  };
  const partialRestTxs = await PosTransaction.find({ 'partialReceipts.0': { $exists: true } })
    .select('billNo invoiceNumber custName companyName partialReceipts').lean();
  legSource.SOURCE = 'restaurant';
  legSource(partialRestTxs, 'billNo', 'custName', 'partialReceipts');

  const partialWalkIns = await HotelWalkInTransaction.find({ 'partialReceipts.0': { $exists: true } })
    .select('billNo invoiceNumber guestName companyName partialReceipts').lean();
  legSource.SOURCE = 'other-services';
  legSource(partialWalkIns, 'billNo', 'guestName', 'partialReceipts');

  const partialBanquets = await BanquetReservation.find({ 'billPartialReceipts.0': { $exists: true } })
    .select('billNumber reservationId guestName companyName billPartialReceipts').lean();
  legSource.SOURCE = 'banquet';
  legSource(partialBanquets, 'billNumber', 'guestName', 'billPartialReceipts');

  const fromMs = dateFrom ? istDayStart(dateFrom).getTime() : null;
  const toMs   = dateTo   ? istDayEnd(dateTo).getTime()     : null;
  const data = rows
    .filter((r) => {
      const t = new Date(r.date).getTime();
      if (fromMs != null && t < fromMs) return false;
      if (toMs   != null && t > toMs)   return false;
      return true;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  res.status(200).json({
    success: true, status: 200,
    message: 'Receipt register fetched successfully',
    count: data.length,
    data,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Advance Receipt Report (2026-11-03) — one row per actual money-in event collected
// against a Hotel Booking's room/accommodation advance (HotelBooking.receiptEntries[],
// see that field's own comment) — both advance paid at booking time and a later
// Guest Account top-up/overpayment (indistinguishable in the data; both just push to
// the same array). Banquet is deliberately NOT included here — BanquetReservation has
// only a single running advanceAmount/advancePaymentMethod, no per-event ledger and no
// collectedBy, so it can't produce individual dated receipt rows with Received By the
// way Hotel can; adding that would require a schema change mirroring HotelBooking's
// 2026-10-31 receiptEntries addition first (agent.md — user-confirmed 2026-11-03).
// Same per-entry date-matching + legacy-booking fallback as getCashierReport's own
// Hotel Advances bucket above (receiptEntries present -> use it; else synthesize one
// entry from advanceAmount/advancePaymentMethod/advancePaidAt||createdAt).
const getAdvanceReceiptReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  const rangeStart = dateFrom ? istDayStart(dateFrom) : null;
  const rangeEnd   = dateTo   ? istDayEnd(dateTo)     : null;

  const bookings = await HotelBooking.find({
    $or: [{ advanceAmount: { $gt: 0 } }, { 'receiptEntries.0': { $exists: true } }],
  })
    .select('bookingNo guestName companyName room advanceAmount advancePaymentMethod advancePaidAt createdAt receiptEntries')
    .populate('room', 'roomNumber')
    .populate('receiptEntries.collectedBy', 'name')
    .lean();

  function formatDetails(e) {
    const m = String(e.method || '').toLowerCase();
    if (m === 'upi' && e.upiDetails?.transactionId) return `UPI: ${e.upiDetails.transactionId}${e.upiDetails.app ? ` (${e.upiDetails.app})` : ''}`;
    if (m === 'card' && (e.cardDetails?.cardNo || e.cardDetails?.utrId)) return [e.cardDetails.cardNo && `Card: ${e.cardDetails.cardNo}`, e.cardDetails.utrId && `UTR: ${e.cardDetails.utrId}`].filter(Boolean).join(' · ');
    if (m === 'banktransfer' && e.bankTransferDetails?.utrId) return `${e.bankTransferDetails.bankName || 'Bank'}: ${e.bankTransferDetails.utrId}`;
    if (m === 'cheque' && e.chequeDetails?.chequeNo) return `Cheque: ${e.chequeDetails.chequeNo}${e.chequeDetails.bankName ? ` (${e.chequeDetails.bankName})` : ''}`;
    return '';
  }

  const rows = [];
  for (const bk of bookings) {
    const entries = Array.isArray(bk.receiptEntries) && bk.receiptEntries.length
      ? bk.receiptEntries
      : ((Number(bk.advanceAmount) || 0) > 0
        ? [{ amount: bk.advanceAmount, method: bk.advancePaymentMethod, date: bk.advancePaidAt || bk.createdAt, collectedBy: null }]
        : []);
    entries.forEach((e) => {
      const amt = Number(e.amount) || 0;
      if (!amt || !e.date) return;
      const d = new Date(e.date);
      if (rangeStart && d < rangeStart) return;
      if (rangeEnd && d > rangeEnd) return;
      const method = String(e.method || '').toLowerCase();
      rows.push({
        date: e.date,
        bookingId: bk.bookingNo || '—',
        roomNo: bk.room?.roomNumber || '',
        guestName: bk.guestName || '',
        company: bk.companyName || '',
        amount: amt,
        method,
        cash: method === 'cash' ? amt : 0,
        card: method === 'card' ? amt : 0,
        upi: method === 'upi' ? amt : 0,
        paymentDetails: formatDetails(e),
        receivedBy: e.collectedBy?.name || '',
      });
    });
  }

  rows.sort((a, b) => new Date(b.date) - new Date(a.date));

  res.status(200).json({
    success: true, status: 200,
    message: 'Advance receipt report fetched successfully',
    count: rows.length,
    data: rows,
  });
});

// Cashier Summary Report (2026-11-05) — Hotel-only shift reconciliation: every Advance (future
// booking advance, from HotelBooking.receiptEntries — same source as getAdvanceReceiptReport)
// and every Settlement (checkout payment, from HotelTransaction) collected in the date range,
// each split into its own payment-mode leg via buildPaymentLegs (split payments become one row
// per leg, same convention mapHotelReceipt/mapHotelSale already use for Tally). Grouped two ways,
// mirroring the PMS sample this was modeled on: by Mode (Cashier Summary — Advance/Settlement
// totals per payment mode) and by Currency (Currency Summary — grand Advance/Settlement totals).
// cashierId filtering is left to the client (same convention as AdvanceReceiptReport's method/
// search filters) — the full date-range rows always come back; the client narrows by selected
// cashier without another round trip.
const getCashierSummaryReport = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;
  // istDayStart/istDayEnd take a "YYYY-MM-DD" string, not a Date object — default to today's
  // date in that exact shape when the client omits the param (it always sends one today, but
  // this keeps the endpoint correct standalone too).
  const todayStr = new Date().toISOString().split('T')[0];
  const rangeStart = istDayStart(dateFrom || todayStr);
  const rangeEnd   = istDayEnd(dateTo || todayStr);

  // ── Advance rows (same source/shape as getAdvanceReceiptReport) ──
  const bookings = await HotelBooking.find({
    $or: [{ advanceAmount: { $gt: 0 } }, { 'receiptEntries.0': { $exists: true } }],
  })
    .select('bookingNo guestName room advanceAmount advancePaymentMethod advancePaidAt createdAt receiptEntries')
    .populate('room', 'roomNumber')
    .populate('receiptEntries.collectedBy', 'name')
    .lean();

  const advanceRows = [];
  for (const bk of bookings) {
    const entries = Array.isArray(bk.receiptEntries) && bk.receiptEntries.length
      ? bk.receiptEntries
      : ((Number(bk.advanceAmount) || 0) > 0
        ? [{ amount: bk.advanceAmount, method: bk.advancePaymentMethod, date: bk.advancePaidAt || bk.createdAt, collectedBy: null }]
        : []);
    entries.forEach((e) => {
      const amt = Number(e.amount) || 0;
      if (!amt || !e.date) return;
      const d = new Date(e.date);
      if (d < rangeStart || d > rangeEnd) return;
      advanceRows.push({
        kind: 'advance',
        date: e.date,
        refNo: bk.bookingNo || '—',
        billNo: '',
        roomNo: bk.room?.roomNumber || '',
        guestName: bk.guestName || '',
        method: String(e.method || '').toLowerCase(),
        amount: amt,
        cashier: e.collectedBy?.name || '',
      });
    });
  }

  // ── Settlement rows (checkout payments) ──
  const transactions = await HotelTransaction.find({
    status: 'paid',
    paidAt: { $gte: rangeStart, $lte: rangeEnd },
  })
    .select('billNo invoiceNumber booking roomNumber guestName totalPaid paymentMethod splitPayments paidAt settledBy')
    .populate('settledBy', 'name')
    .populate('booking', 'bookingNo')
    .lean();

  const settlementRows = [];
  transactions.forEach((tx) => {
    const legs = buildPaymentLegs(tx, tx.paidAt);
    legs.forEach((leg) => {
      if (!leg.amount) return;
      settlementRows.push({
        kind: 'settlement',
        date: tx.paidAt,
        refNo: tx.booking?.bookingNo || '—',
        billNo: tx.billNo || tx.invoiceNumber || '—',
        roomNo: tx.roomNumber || '',
        guestName: tx.guestName || '',
        method: (leg.method || '').toLowerCase(),
        amount: leg.amount,
        cashier: tx.settledBy?.name || '',
      });
    });
  });

  advanceRows.sort((a, b) => new Date(a.date) - new Date(b.date));
  settlementRows.sort((a, b) => new Date(a.date) - new Date(b.date));

  // ── Cashier Summary (grouped by payment mode) ──
  const modeTotals = new Map();
  function addToMode(method, field, amount) {
    const key = method || 'other';
    if (!modeTotals.has(key)) modeTotals.set(key, { method: key, advance: 0, settlement: 0 });
    modeTotals.get(key)[field] += amount;
  }
  advanceRows.forEach((r) => addToMode(r.method, 'advance', r.amount));
  settlementRows.forEach((r) => addToMode(r.method, 'settlement', r.amount));
  const cashierSummary = [...modeTotals.values()].map((m) => ({ ...m, total: m.advance + m.settlement }));

  // ── Currency Summary (grand totals — single currency, INR, today) ──
  const totalAdvance = advanceRows.reduce((s, r) => s + r.amount, 0);
  const totalSettlement = settlementRows.reduce((s, r) => s + r.amount, 0);
  const currencySummary = { currency: 'INR', advance: totalAdvance, settlement: totalSettlement, total: totalAdvance + totalSettlement };

  res.status(200).json({
    success: true, status: 200,
    message: 'Cashier summary report fetched successfully',
    data: { advanceRows, settlementRows, cashierSummary, currencySummary },
  });
});

module.exports = { getKotRegister, getBillingRegister, getCategorySale, getNcReport, getVoidBillReport, getDeletedBillsReport, getDashboardSummary, getDailySalesReport, getWaiterReport, getCashierReport, getCashierCashRecord, saveCashierCashRecord, addCashierPaidOut, getRepeatCustomerReport, getReceiptRegister, getAdvanceReceiptReport, getCashierSummaryReport };
