const PosTransaction   = require('../models/PosTransaction');
const HotelTransaction = require('../models/hotel/HotelTransaction');
const catchAsync     = require('../middlewares/catchAyncError');
const ErrorHandler   = require('../middlewares/errorHandler');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');
const { getTxItems, batchMenuData, buildTaxedItems } = require('../utils/restaurantBillItems');

const SALES_LEDGER = 'Restaurant Sales';

// folioMap: Map<hotelBookingId string, HotelTransaction lean doc> — populated by the list
// endpoints (getTallySales / getTallyReceipts) via a single batch fetch; single-record endpoints
// (getTallySaleById) do the same lookup for that one TX. Default empty map = no folio data.
function mapTransaction(tx, menuDataById, tenantFlags, folioMap = new Map()) {
  const order = tx.order || {};
  const pm    = (tx.paymentMethod || '').toLowerCase();
  const total = Number(tx.totalPaid) || 0;
  const split = tx.splitPayments || [];
  const splitAmt = (method) => Number(split.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;

  // getTxItems/batchMenuData/buildTaxedItems moved to server/utils/restaurantBillItems.js
  // (2026-08-23) — now also used by the e-invoice generation endpoint (posController.js).
  const items = buildTaxedItems(tx, menuDataById, tenantFlags);

  const subtotal      = Number(tx.subtotal)       || 0;
  const taxAmount     = Number(tx.taxAmount)       || 0;
  const discountAmount= Number(tx.discountAmount)  || 0;
  const serviceCharge = Number(tx.serviceCharge)   || 0;
  const roundOff      = Number(tx.roundOff)        || 0;
  // grandTotal/netPayable — trust tx.totalPaid (posController.checkoutOrder's own authoritative
  // final total), don't re-derive from subtotal - discountAmount (fixed 2026-08-24). PosTransaction
  // .subtotal's convention varies by checkout path: the live client (ProcessPaymentDialog.jsx)
  // always sends its own already-discounted postDiscSubtotal, so `subtotal` is ALREADY net —
  // subtracting discountAmount again here double-counted an already-baked-in discount, understating
  // every discounted bill's reported sale by its own discount amount. Confirmed live on
  // softynex-demo (SLGRES/26/002): a ₹73 discount on a ₹730 bill correctly settled/posted to the
  // room as ₹690 (totalPaid), but this used to report netPayable ₹617 — ₹73 short — to Tally.
  // checkoutOrder's totalPaid formula is already correct for BOTH subtotal conventions (it knows,
  // at request time, which case it's in — see its own comment), so trusting it here instead of
  // re-deriving is strictly safer: identical result for the already-correct case, fixed for the
  // broken one. `total` above (line 12) already treats tx.totalPaid the same way for payment-split
  // amounts, so this is also now internally consistent within this same function.
  const totalPaid     = Number(tx.totalPaid) || 0;
  const grandTotal    = +totalPaid.toFixed(2);
  // netPayable = totalPaid as-is (NOT totalPaid + roundOff) — tx.totalPaid is already the final
  // post-round-off amount stored by posController.checkoutOrder (rawTotalPaid + roundOff), so
  // adding roundOff again here double-counted it, making Sales Report's invoiceTotal disagree with
  // Receipt Report's amount (which correctly uses totalPaid directly) by one roundOff per bill.
  const netPayable    = totalPaid;

  // Bill-level CGST/SGST/VAT summed from the items' own rates rather than blindly splitting
  // taxAmount 50/50 — a bar (VAT) transaction has no CGST/SGST at all, and a merged dine+bar
  // checkout can carry both GST and VAT lines in the same bill.
  const cgstTotal = +items.reduce((s, it) => s + it.cgstAmount, 0).toFixed(2);
  const sgstTotal = +items.reduce((s, it) => s + it.sgstAmount, 0).toFixed(2);
  const vatTotal  = +items.reduce((s, it) => s + it.vatAmount, 0).toFixed(2);

  // paymentDate — when the money was actually received (UTC ISO, same timezone as all other dates).
  // Direct-pay (cash/card/upi/…): same as bill creation time (paidAt).
  // BTC: btcSettledAt — the moment posController.settleTransaction collected it.
  // Room-posted + settled via hotel checkout: the hotel bill's settledFromPendingAt, looked up
  //   from the batch-fetched folioMap (see getTallySales). Absent (null) while still pending.
  const folioTx = tx.postToRoom && tx.hotelBookingId
    ? (folioMap.get(String(tx.hotelBookingId)) || null)
    : null;
  let paymentDate;
  if (pm === 'btc') {
    paymentDate = tx.btcSettledAt || null;
  } else if (pm === 'room') {
    // Deferred to hotel folio — money collected at hotel checkout (handoff to FO = settled).
    // Use the bill's own roomSettledAt; fall back to folioTx.paidAt (same operation, same ms).
    // Hotel's BTC pending status is irrelevant here — restaurant considers it collected at handoff.
    paymentDate = tx.settledViaHotel && folioTx
      ? (tx.roomSettledAt || folioTx.paidAt || null)
      : null;
  } else {
    // cash/card/upi/… — paid at the restaurant counter at billing time, EXCEPT a room-posted bill
    // collected later (at counter or via hotel checkout): its real money-in date is roomSettledAt.
    // btcSettledAt → roomSettledAt → paidAt covers all three cases correctly:
    //   BTC: btcSettledAt; room-posted (hotel checkout or counter): roomSettledAt; direct-pay: paidAt.
    paymentDate = tx.roomSettledAt || tx.paidAt || null;
  }

  return {
    txId:          String(tx._id),
    billNo:        tx.billNo    || tx.invoiceNumber || '—',
    invoiceNo:     tx.invoiceNumber,
    date:          tx.paidAt,
    businessDate:  tx.businessDate || null,
    // Bill Generated Date (2026-10-29, user request) — the date Final Bill was FIRST printed for
    // this table's bill, fixed from that moment (unaffected by later reprints) — separate from
    // businessDate above (unchanged) and paymentDate below (also unchanged).
    billGeneratedDate: tx.billGeneratedDate || '',
    settledViaHotel: !!tx.settledViaHotel,
    paymentDate,

    party: {
      name:    tx.custName       || '',
      phone:   tx.customerPhone  || '',
      address: tx.billingAddress || '',
      company: tx.companyName    || '',
      gstin:   tx.gstin          || '',
      pax:     Number(order.guests) || 1,
    },

    table: {
      code: tx.tableCode     || order.tableCode   || '—',
      name: order.tableName  || tx.table?.name    || '—',
      area: tx.table?.area   || '—',
    },

    orderType: order.orderType || 'dine-in',
    items,

    subtotal,
    discountAmount,
    serviceCharge,
    taxAmount,
    cgst:       cgstTotal,
    sgst:       sgstTotal,
    vatAmount:  vatTotal,
    roundOff,
    grandTotal,
    netPayable,

    payment: {
      // method override (2026-10-05) — a bill posted to a hotel room folio must report "room"
      // regardless of what paymentMethod was stored in the DB (data inconsistency where some
      // records have e.g. "card" with postToRoom:true simultaneously — Connect Tally confirmed
      // this causes wrong Receipt Voucher routing in Tally). For a split with one room leg,
      // postToRoom is also true, but pm is "split" — keep "split" in that case so the legs[]
      // breakdown is still meaningful.
      method:       tx.postToRoom && pm !== 'split' ? 'room' : (tx.paymentMethod || '—'),
      cash:         pm === 'cash'   ? total : splitAmt('cash'),
      card:         pm === 'card'   ? total : splitAmt('card'),
      upi:          pm === 'upi'    ? total : splitAmt('upi'),
      wallet:       pm === 'wallet' ? total : splitAmt('wallet'),
      check:        pm === 'check'  ? total : splitAmt('check'),
      btc:          pm === 'btc'    ? total : 0,
      // roomPostAmount (not totalPaid) is the amount actually deferred to the room — for a
      // split bill only one leg may be posted, the rest already collected some other way
      // (project_split_payment_room_post memory). tx.postToRoom covers both the whole-bill
      // "room" paymentMethod AND a "split" paymentMethod with one room leg.
      room:         tx.postToRoom ? (Number(tx.roomPostAmount) || total) : 0,
      splitDetails: split,
      chequeDetails:       tx.chequeDetails || null,
      upiDetails:          pm === 'upi'          ? { transactionId: tx.upiDetails?.transactionId || '', app: tx.upiDetails?.app || '' }                   : null,
      cardDetails:         pm === 'card'         ? { cardNo: tx.cardDetails?.cardNo || '', utrId: tx.cardDetails?.utrId || '' }                           : null,
      bankTransferDetails: pm === 'banktransfer' ? { bankName: tx.bankTransferDetails?.bankName || '', utrId: tx.bankTransferDetails?.utrId || '' }       : null,
    },

    // btcStatus is present only for transactions that were/are BTC
    btcStatus:    tx.btcSettledAt ? 'settled' : (pm === 'btc' ? 'pending' : null),
    btcSettledAt: tx.btcSettledAt || null,

    // roomBill is present only for transactions posted (wholly or partly) to a hotel guest's
    // room folio — this is a receivable against the hotel, not collected revenue, so Tally
    // must not book it the same as a cash/card/upi sale until status is "settled". Absent
    // (not a zeroed/false object) for every ordinary bill, per agent.md §8.
    roomBill: tx.postToRoom ? {
      isRoomBill:     true,
      roomNumber:     tx.hotelRoomNumber || '',
      guestName:      tx.hotelGuestName  || '',
      hotelBookingId: tx.hotelBookingId ? String(tx.hotelBookingId) : null,
      amount:         Number(tx.roomPostAmount) || total,
      status:         tx.settledViaHotel ? 'settled' : 'pending',
      // bill was posted to room but settled directly from restaurant register (not via hotel FO checkout)
      // posController.settleTransaction sets paymentMethod→cash/card/upi + settledViaHotel:true while keeping postToRoom:true
      ...(tx.postToRoom && tx.settledViaHotel && tx.paymentMethod !== 'room' ? { isSettledAfterPosting: true } : {}),
    } : null,

    // folioBillNo / folioParty — present only when this restaurant bill was charged to a hotel
    // room and the hotel FO bill is found via the folioMap lookup. Absent for non-room bills and
    // for room bills whose FO bill cannot be resolved (e.g. old records without hotelBookingId),
    // per agent.md §8.
    ...(folioTx ? {
      folioBillNo: folioTx.billNo || folioTx.invoiceNumber || '—',
      folioParty: {
        name:    folioTx.guestName   || '',
        company: folioTx.companyName || '',
        gstin:   folioTx.gstin       || '',
      },
    } : {}),

    // is_ota (2026-10-14) — only meaningful for a bill posted to a hotel guest's room (roomBill
    // above): pulled from that room's own HotelBooking.isOta via the folioMap's HotelTransaction
    // lookup (postToRoom's hotelBookingId actually keys to HotelTransaction._id, not HotelBooking
    // — see folioMap comment — so this goes through folioTx.booking, not tx.hotelBookingId
    // directly). False for a dine-in/non-room bill, which has no booking to borrow it from.
    is_ota: !!folioTx?.booking?.isOta,

    salesLedger:  SALES_LEDGER,
    status:       tx.status,
    mergedTables: tx.mergedTableNames || [],

    // E-Invoice (IRN) details (2026-09-22, agent.md) — present only when this bill has actually
    // been filed as an NIC e-invoice (einvoiceStatus written by posController.generateEinvoice);
    // absent (not a zeroed/blank object) for every non-e-invoiced bill, per agent.md §8. Field
    // names mirror EinvoiceRecord's own irn/ackNo/ackDate convention; values are the same
    // tx.irn/einvoiceAckNo/einvoiceAckDate denormalized pair the E-Invoice Register already reads
    // (reportController.js).
    einvoice: tx.einvoiceStatus === 'generated' ? {
      irn:     tx.irn            || '',
      ackNo:   tx.einvoiceAckNo  || '',
      ackDate: tx.einvoiceAckDate|| '',
    } : null,

    // is_edited/is_deleted (2026-09-22, agent.md, user-requested) — lets the Tally connector tell
    // a bill it already imported apart from a genuinely new one: is_edited when the record changed
    // after creation (e.g. a Manager correction), is_deleted when it was voided since. Only
    // meaningful when the caller passes ?status=all (see getTallySales below) — the default filter
    // still excludes void bills entirely, so is_deleted would otherwise never reach this mapper.
    is_edited:  !!(tx.updatedAt && tx.createdAt && new Date(tx.updatedAt).getTime() !== new Date(tx.createdAt).getTime()),
    is_deleted: tx.status === 'void',
  };
}

const POPULATE_ORDER = [
  { path: 'order',  select: 'guests items startedAt closedAt tableName tableCode orderType', populate: { path: 'items.menuItem', select: 'hsn unit' } },
  { path: 'orders', select: 'guests items startedAt closedAt tableName tableCode orderType', populate: { path: 'items.menuItem', select: 'hsn unit' } },
];

const getTallySales = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, status, btc } = req.query;

  const filter = {};

  // status=all (2026-09-22, agent.md) — deliberately returns EVERY status including void, so the
  // is_deleted flag (mapTransaction above) can actually reach the Tally connector for a bill it
  // already synced before it got voided. Any other explicit status still filters to just that one
  // value; the default (no status param) keeps the original behaviour of excluding void bills.
  if (status === 'all') {
    // no status filter
  } else if (status) {
    filter.status = status;
  } else {
    filter.status = { $ne: 'void' };
  }

  // btc=pending → unsettled BTC; btc=settled → already settled BTC
  if (btc === 'pending')  filter.paymentMethod = 'btc';
  if (btc === 'settled')  filter.btcSettledAt  = { $ne: null };

  // Business Date (2026-08-11) — same rewiring as reportController.getBillingRegister: filters
  // by the shared operating-day label, not paidAt's literal timestamp. Plain string compare, no
  // IST-offset math needed. Requires the one-time backfill for pre-existing bills to keep
  // appearing in date-filtered exports (server/scripts/backfillBusinessDate.js).
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }

  const transactions = await PosTransaction.find(filter)
    .populate(POPULATE_ORDER)
    .populate('table', 'code name area')
    .sort({ paidAt: -1 })
    .lean();

  const menuDataById = await batchMenuData(transactions);
  const tenantFlags = { gstRegistered: !!req.tenant?.gstRegistered, vatRegistered: !!req.tenant?.vatRegistered, openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode };

  // Build folioMap — batch-fetch hotel FO bills for all room-posted transactions so mapTransaction
  // can add paymentDate (= hotel settledFromPendingAt) and folioBillNo/folioParty without per-row
  // queries. One HotelTransaction per unique hotelBookingId covers all restaurant bills from the
  // same hotel checkout.
  const folioMap = new Map();
  const roomPostedTxs = transactions.filter((tx) => tx.postToRoom && tx.hotelBookingId);
  if (roomPostedTxs.length) {
    const bookingIds = [...new Set(roomPostedTxs.map((tx) => String(tx.hotelBookingId)))];
    const hotelTxs = await HotelTransaction.find({ _id: { $in: bookingIds } })
      .select('billNo invoiceNumber settledFromPendingAt paidAt guestName companyName gstin booking')
      .populate({ path: 'booking', select: 'isOta' })
      .lean();
    for (const ht of hotelTxs) folioMap.set(String(ht._id), ht);
  }

  const data = transactions.map((tx) => mapTransaction(tx, menuDataById, tenantFlags, folioMap));

  res.status(200).json({
    success: true,
    status:  200,
    message: 'Tally sales data fetched successfully',
    count:   data.length,
    data,
  });
});

const getTallySaleById = catchAsync(async (req, res, next) => {
  const tx = await PosTransaction.findById(req.params.id)
    .populate(POPULATE_ORDER)
    .populate('table', 'code name area')
    .lean();

  if (!tx) return next(new ErrorHandler('Transaction not found', 404));

  const menuDataById = await batchMenuData([tx]);
  const tenantFlags = { gstRegistered: !!req.tenant?.gstRegistered, vatRegistered: !!req.tenant?.vatRegistered, openItemHsnCode: req.tenant?.einvoiceConfig?.openItemHsnCode };

  const folioMap = new Map();
  if (tx.postToRoom && tx.hotelBookingId) {
    const ht = await HotelTransaction.findById(tx.hotelBookingId)
      .select('billNo invoiceNumber settledFromPendingAt paidAt guestName companyName gstin booking')
      .populate({ path: 'booking', select: 'isOta' })
      .lean();
    if (ht) folioMap.set(String(ht._id), ht);
  }
  const data = mapTransaction(tx, menuDataById, tenantFlags, folioMap);

  res.status(200).json({
    success: true,
    status:  200,
    message: 'Tally transaction fetched successfully',
    data,
  });
});

// Receipt Voucher data — separate from the Sales Voucher `/sales` returns above. A BTC bill moves
// no cash at sale time; the receipt only happens later when settleTransaction (posController.js)
// collects it, overwriting paymentMethod with the real mode and stamping btcSettledAt. `source` is
// included even though restaurant is the only contributor today — hotel/banquet settlement will
// plug in as their own mapper feeding the same merged list once those modules are built, without
// reshaping this response.
function mapReceipt(tx) {
  const pm = (tx.paymentMethod || '').toLowerCase();
  // paymentDate per leg — all legs in a BTC settlement happen at the same instant (btcSettledAt),
  // so each leg carries the same paymentDate. Field added per Connect Tally request 2026-10-03
  // ("if legs of one payment fall on different days, add paymentDate to each leg").
  const legs = pm === 'split'
    ? (tx.splitPayments || []).map((p) => ({
        method:           p.method || '',
        amount:           Number(p.amount) || 0,
        upiTransactionId: p.upiTransactionId || '',
        upiApp:           p.upiApp || '',
        cardNo:           p.cardNo || '',
        cardUtrId:        p.cardUtrId || '',
        bankName:         p.bankName || '',
        utrId:            p.utrId || '',
        paymentDate:      tx.btcSettledAt || null,
      }))
    // Single-method settlement — the reference for that method lives in its own top-level
    // field (unlike a split leg, which carries its own), mirrors paymentAllocation.js's
    // buildPaymentLegs (Hotel/Other-Services/Banquet already did this; Restaurant didn't —
    // 2026-11-20 gap fix, manager-reported via Connect Tally: single-method restaurant bills
    // had no card/UPI/UTR details in the All Billing Register receipts feed).
    : [{
        method:           tx.paymentMethod || '',
        amount:           Number(tx.totalPaid) || 0,
        upiTransactionId: tx.upiDetails?.transactionId || '',
        upiApp:           tx.upiDetails?.app || '',
        cardNo:           tx.cardDetails?.cardNo || '',
        cardUtrId:        tx.cardDetails?.utrId || '',
        bankName:         tx.bankTransferDetails?.bankName || tx.chequeDetails?.bankName || '',
        utrId:            tx.bankTransferDetails?.utrId || '',
        paymentDate:      tx.btcSettledAt || null,
      }];

  return {
    source:  'restaurant',
    txId:    String(tx._id),
    billNo:  tx.billNo || tx.invoiceNumber || '—',

    party: {
      name:    tx.custName       || '',
      phone:   tx.customerPhone  || '',
      company: tx.companyName    || '',
      gstin:   tx.gstin          || '',
    },

    originalBillDate: tx.paidAt,
    // businessDate (2026-11-01, agent.md) — every Sales JSON (mapTransaction above) already
    // exposes it; this Receipt JSON never did, so a BTC receipt couldn't be matched back to its
    // bill's own operating-day label, only its real paidAt timestamp.
    businessDate:     tx.businessDate || '',
    receiptDate:      tx.btcSettledAt,
    amount:           Number(tx.totalPaid) || 0,
    mode:             tx.paymentMethod || '—',
    // One leg per split-payment method, or a single leg for a non-split payment — each leg's
    // own method + amount (+ card/UPI/UTR refs).
    legs,

    salesLedger: SALES_LEDGER,
    status:      'settled',
  };
}

// Receipt Collection Register — Partial Payment legs (2026-11-03, agent.md). A postToRoom bill
// paid in pieces via the standalone Receipt Collection Register never gets its paymentMethod
// flipped away from 'room'/'split' (unlike a BTC bill, which settleTransaction fully reclassifies)
// and is deliberately never folded into a Hotel Checkout, so mapReceipt's btcSettledAt-only query
// above would never see this money at all. Each leg is its own real receipt event and must appear
// on its own receiptDate, which is why this is a separate mapper instead of extending mapReceipt.
function mapPartialReceiptLeg(tx, leg) {
  return {
    source:  'restaurant',
    txId:    String(tx._id),
    billNo:  tx.billNo || tx.invoiceNumber || '—',

    party: {
      name:    tx.custName      || '',
      phone:   tx.customerPhone || '',
      company: tx.companyName   || '',
      gstin:   tx.gstin         || '',
    },

    originalBillDate: tx.paidAt,
    businessDate:     tx.businessDate || '',
    receiptDate:      leg.receiptDate,
    amount:           Number(leg.amount) || 0,
    mode:             leg.mode || '—',
    legs:             [],

    salesLedger: SALES_LEDGER,
    status:      'settled',
  };
}

const getTallyReceipts = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  // Only BTC bills that have actually been collected — btcSettledAt is null for a still-pending
  // BTC bill (that belongs in /sales with btcStatus:"pending", not here).
  const filter = { status: { $ne: 'void' }, btcSettledAt: { $ne: null } };

  // Filtered by receiptDate (btcSettledAt), not the original bill date — a receipt voucher books
  // on the day the cash actually came in. btcSettledAt is a real Date (unlike businessDate's plain
  // string on /sales), so it needs the same IST-day-boundary conversion every other date-ranged
  // report in this codebase already applies (server/utils/istDateRange.js) to avoid the classic
  // "record timestamped 00:00-05:29 IST falls into the previous UTC day" bug.
  if (dateFrom) filter.btcSettledAt.$gte = istDayStart(dateFrom);
  if (dateTo)   filter.btcSettledAt.$lte = istDayEnd(dateTo);

  const transactions = await PosTransaction.find(filter)
    .sort({ btcSettledAt: -1 })
    .lean();

  const data = transactions.map(mapReceipt);

  // Partial Receipt Collection legs — excluded from the BTC-only query above since these bills
  // never have btcSettledAt set (unless the leg's own mode is 'btc', in which case it's still a
  // distinct per-leg receipt, not a whole-bill BTC settlement).
  const partialTxs = await PosTransaction.find({ status: { $ne: 'void' }, 'partialReceipts.0': { $exists: true } })
    .select('billNo invoiceNumber custName customerPhone companyName gstin paidAt businessDate partialReceipts')
    .lean();
  for (const tx of partialTxs) {
    for (const leg of (tx.partialReceipts || [])) {
      if (!leg.amount || !leg.receiptDate) continue;
      const t = new Date(leg.receiptDate).getTime();
      if (dateFrom && t < istDayStart(dateFrom).getTime()) continue;
      if (dateTo && t > istDayEnd(dateTo).getTime()) continue;
      data.push(mapPartialReceiptLeg(tx, leg));
    }
  }
  data.sort((a, b) => new Date(b.receiptDate) - new Date(a.receiptDate));

  res.status(200).json({
    success: true,
    status:  200,
    message: 'Tally receipts fetched successfully',
    count:   data.length,
    data,
  });
});

// mapReceipt/mapPartialReceiptLeg also exported (2026-11-11) so the new combined
// All Billing Register Tally feed (tallyAllBillingRegisterController.js) can reuse this module's
// already-correct restaurant receipt shape instead of re-deriving it — getTallyReceipts itself is
// untouched.
// mapTransaction also exported (2026-11-12) so the new combined Sync to Tally Sales Report export
// (tallySyncExportController.js) can reuse this module's already-correct restaurant sale shape
// instead of re-deriving it — getTallySales itself is untouched.
module.exports = { getTallySales, getTallySaleById, getTallyReceipts, mapTransaction, mapReceipt, mapPartialReceiptLeg };
