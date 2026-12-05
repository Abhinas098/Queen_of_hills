// Hotel module Tally sync — mirrors server/controller/tallyController.js's restaurant endpoints
// (Sales Voucher / Receipt Voucher split, same reasoning) but shaped around HotelTransaction's own
// GST-slab bucketing and settlement model, which is genuinely different from restaurant's (see
// project brain/brain.md §87 for the full research this was built against).

const HotelTransaction       = require('../models/hotel/HotelTransaction');
const HotelBooking           = require('../models/hotel/HotelBooking');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');
const PosTransaction         = require('../models/PosTransaction');
const BanquetReservation     = require('../models/BanquetReservation');
const catchAsync             = require('../middlewares/catchAyncError');
const ErrorHandler           = require('../middlewares/errorHandler');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');
const { splitAdvanceByRoomRate }  = require('../utils/hotelGst');
// Extracted (2026-10-29) to server/utils/paymentAllocation.js — reused by reportController.js's
// getBillingRegister for the same bundled-bill allocation, so All Billing Register's Cash/Card
// columns can reconcile with Day End Report for a split-paid checkout. Verbatim move, no behavior
// change here.
const { allocateFifo, buildBundledBills, buildPaymentLegs } = require('../utils/paymentAllocation');

const ROOM_SALES_LEDGER  = 'Room Sales';
const OTHER_SVC_LEDGER   = 'Hotel Other Services Sales';

// Per-room + meal-plan Sales Voucher line items (2026-08-23, agent.md) — accounting needs the same
// "Room Accommodation {roomNumber}" / "Plan Charge" breakdown the reprinted invoice now shows
// (client's buildLinkedRoomBilling, HotelBillingDialog.jsx), not just the blended room total this
// endpoint already sends. Built independently here rather than importing that client-only
// function — same source data (booking.ratePeriods tagged per room), simpler shape (no HTML/date
// formatting needed, just description+amount pairs for a ledger). Returns null (not an empty
// array, agent.md §8) when this isn't a linked-room booking.
function buildRoomLineItems(booking, nights) {
  const linkedRooms = booking?.linkedRooms || [];
  if (!linkedRooms.length || linkedRooms[0]?.roomNumber == null) return null;
  const primaryRoom = booking?.room;
  if (!primaryRoom?.roomNumber) return null;
  const n = Math.max(1, Number(nights) || 1);

  const items = [];
  for (const r of [primaryRoom, ...linkedRooms]) {
    const roomPeriods = (booking?.ratePeriods || []).filter(
      (p) => p.room && String(p.room?._id || p.room) === String(r._id)
    );
    let roomAmount = 0;
    let planAmount = 0;
    if (roomPeriods.length) {
      for (const p of roomPeriods) {
        const pNights = Number(p.nights) || 0;
        const factor  = 1 - (Number(p.discount) || 0) / 100;
        roomAmount += (Number(p.roomRate)   || 0) * pNights * factor;
        planAmount += (Number(p.planCharge) || 0) * pNights * factor;
      }
    } else {
      // No tagged rate period for this room — fall back to the flat rate + linked-room food plan,
      // same convention buildLinkedRoomBilling's own fallback uses.
      roomAmount = (Number(r.rate) || 0) * n;
      const isPrimary = String(r._id) === String(primaryRoom._id);
      const fp = isPrimary
        ? (booking?.foodPlan || null)
        : (booking?.linkedRoomFoodPlans || []).find(
            (lfp) => String(lfp.room?._id || lfp.room) === String(r._id)
          )?.foodPlan || null;
      planAmount = (Number(fp?.extraCharge) || 0) * (Number(booking?.pax) || 1) * n;
    }
    items.push({ roomNumber: r.roomNumber || '?', description: 'Room Accommodation', amount: +roomAmount.toFixed(2) });
    if (planAmount > 0) {
      items.push({ roomNumber: r.roomNumber || '?', description: 'Plan Charge', amount: +planAmount.toFixed(2) });
    }
  }
  return items;
}

const BOOKING_POPULATE = [
  { path: 'room',         select: 'roomNumber rate' },
  { path: 'linkedRooms',  select: 'roomNumber rate' },
  { path: 'foodPlan',     select: 'code name extraCharge' },
  { path: 'linkedRoomFoodPlans.foodPlan', select: 'code name extraCharge' },
  { path: 'ratePeriods.foodPlan',         select: 'code name extraCharge' },
  { path: 'ratePeriods.room',             select: 'roomNumber rate' },
];

// ─────────────────────────────────────────────────────────────────────────────
// 1. GET /api/v1/tally/hotel/sales — Room+Plan Sales Voucher
// ─────────────────────────────────────────────────────────────────────────────

function mapHotelSale(tx, advanceGstAdjustEnabled, bundledBills = [], bookingDoc = null) {
  const pm    = (tx.paymentMethod || '').toLowerCase();
  const split = tx.splitPayments || [];
  const splitAmt = (method) => Number(split.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
  const total = Number(tx.totalPaid) || 0;

  // Per-room + meal-plan line items (2026-08-23, agent.md) — same "Room Accommodation {room}" /
  // "Plan Charge" breakdown the reprinted invoice now shows for a linked-room booking; null (not
  // an empty array) for an ordinary single-room booking.
  const roomLineItems = buildRoomLineItems(bookingDoc, tx.nights);

  // Bundled Restaurant/Banquet/Other-Services revenue (2026-08-23 fix, agent.md) — each bundled
  // bill already gets its OWN Sales Voucher via its own module's Tally endpoint (Restaurant's
  // /tally/sales, Banquet's tally endpoint, Hotel's own /tally/hotel/other-services). Before this
  // fix, `totalAmount` here was the FULL combined checkout figure (tx.totalAmount, which includes
  // those bundled bills' amounts), so a bundled bill's revenue was booked to Tally TWICE — once
  // under its own ledger, once again here under "Room Sales". Confirmed live on softynex-demo's
  // SLGFOM/26/015 (Rs 598.50 bundled Restaurant bill counted twice). `totalPaid`/`payment.*` below
  // deliberately stay as the FULL amount actually collected in this one checkout (that really did
  // happen as a single payment event) — only `totalAmount` (the Room Sales ledger posting figure)
  // is corrected; `bundledBills` is exposed so the Tally-side posting can route the difference to
  // each bundled bill's own ledger instead of crediting Room Sales for it a second time.
  // subtotal/taxableValue/cgstAmount/sgstAmount/gstSlabs below are UNAFFECTED by this — those were
  // already computed from only this bill's own room+plan+embedded-extraCharges figures.
  const bundledOnly  = bundledBills.filter((b) => b.source !== 'hotel-room');
  const bundledAmount = +bundledOnly.reduce((s, b) => s + (Number(b.amount) || 0), 0).toFixed(2);
  const roomOnlyAmount = +((Number(tx.totalAmount) || 0) - bundledAmount).toFixed(2);

  // Absent (not zeroed) unless the tenant opted in AND an advance was actually collected — the
  // room's own quoted rate (GST-exclusive base) decides which slab the advance falls in, not a
  // fixed rate (agent.md §8 + user-confirmed design, brain.md §87.1).
  const advancePaid = Number(tx.advancePaid) || 0;
  const advanceGst = (advanceGstAdjustEnabled && advancePaid > 0)
    ? splitAdvanceByRoomRate(advancePaid, tx.roomRate)
    : null;

  // paymentDate — when money was actually received.
  // settlement_pending (BTC/HO-Advance): settledFromPendingAt once collected, null while pending.
  // All direct-pay statuses: use businessDate (the operating-day label, manually correctable) so
  // that a bill created just past midnight still lands on the correct Tally receipt date.
  const paymentDate = (tx.status === 'settlement_pending')
    ? (tx.settledFromPendingAt || null)
    : (tx.businessDate ? new Date(tx.businessDate + 'T00:00:00.000Z') : (tx.paidAt || null));

  // allocation (2026-10-22, agent.md) — which actual payment instrument(s) funded which bundled
  // bill, for a DIRECT-pay checkout (card/cash/upi paid now, not BTC/HO-Advance). Pure traceability:
  // reuses the same FIFO allocation already built for mapHotelReceipt's BTC/HO-Advance path, but
  // attached to THIS Sales Voucher as a non-posting data field — payment.*/totalPaid/bundledBills
  // above are untouched, so no new money entry reaches Tally, only a breakdown of the one already
  // reported there. Skipped for settlement_pending (nothing has actually been paid yet to allocate)
  // and absent (not empty-array, agent.md §8) when there's nothing bundled to trace.
  const allocationLegs = (tx.status !== 'settlement_pending' && bundledOnly.length)
    ? allocateFifo(bundledBills, buildPaymentLegs(tx, paymentDate))
    : null;

  return {
    txId:      String(tx._id),
    billNo:    tx.billNo || tx.invoiceNumber || '—',
    invoiceNo: tx.invoiceNumber,
    date:      tx.paidAt,
    businessDate: tx.businessDate || '',
    // Bill Generated Date (2026-10-29, user request) — the date Final Bill was FIRST printed for
    // this booking, fixed from that moment (unaffected by later reprints) — separate from
    // businessDate above (unchanged) and from paymentDate below (also unchanged).
    billGeneratedDate: tx.billGeneratedDate || '',
    paymentDate,

    party: {
      name:      tx.guestName   || '',
      phone:     tx.phone       || '',
      company:   tx.companyName || '',
      gstin:     tx.gstin       || '',
      bookedVia: bookingDoc?.bookedVia || '',
    },

    room: {
      number:        tx.roomNumber   || '',
      category:      tx.roomCategory || '',
      arrivalDate:   tx.arrivalDate   || null,
      departureDate: tx.departureDate || null,
      nights:        Number(tx.nights) || 1,
    },

    roomRate:    Number(tx.roomRate)    || 0,
    roomCharges: Number(tx.roomCharges) || 0,
    planCharges: Number(tx.planCharges) || 0,
    // Extra Bed — was missing from Tally payload since the feature shipped; roomCharges already
    // INCLUDES extraBedAmount at billing time (correct total), but Tally needs the breakdown to
    // post it as its own line. Absent (not zeroed) when not enabled, agent.md §8.
    ...(tx.extraBedEnabled ? {
      extraBed: {
        qty:      Number(tx.extraBedQty)      || 0,
        rate:     Number(tx.extraBedRate)     || 0,
        discount: Number(tx.extraBedDiscount) || 0,
        amount:   Number(tx.extraBedAmount)   || 0,
      },
    } : {}),
    // SAC Code (2026-09-11, agent.md bug fix) — accommodation always posts under the fixed hotel
    // SAC 996311 everywhere else in this app (printed invoice, Billing Register, HotelBillingDialog's
    // own HOTEL_SAC constant) but this Tally export never carried it at all, unlike the sibling
    // Other-Services export (mapOtherServiceSale below, which already returns sacCode per line).
    sacCode: '996311',
    // Present only for a linked-room booking (agent.md §8) — absent otherwise, same convention as
    // bundledBills above.
    ...(roomLineItems && { roomLineItems }),
    extraCharges: (tx.extraCharges || []).map((e) => ({
      serviceName: e.serviceName || '',
      description: e.description || '',
      amount:      Number(e.amount) || 0,
      // Legacy inline Other Services baked into this same room bill print under the same fixed
      // hotel SAC too (generateHotelBillHTML's extraRows) — matches that convention here.
      sacCode:     '996311',
    })),

    subtotal:       Number(tx.subtotal)       || 0,
    discountAmount: Number(tx.discountAmount) || 0,
    taxableValue:   Number(tx.taxableValue)   || 0,
    cgstAmount:     Number(tx.cgstAmount)     || 0,
    sgstAmount:     Number(tx.sgstAmount)     || 0,
    taxAmount:      Number(tx.taxAmount)      || 0,

    // Already computed/stored at billing time — accom = room+plan, svc = extraCharges/Other
    // Services baked directly into this same bill (not the separately-billed HotelWalkInTransaction
    // ones, which have their own Sales Voucher via getHotelOtherServicesSales below).
    gstSlabs: {
      accom5Total:  Number(tx.accom5Total)  || 0,
      accom18Total: Number(tx.accom18Total) || 0,
      accomCgst5:   Number(tx.accomCgst5)   || 0,
      accomCgst18:  Number(tx.accomCgst18)  || 0,
      svc5Total:    Number(tx.svc5Total)    || 0,
      svc18Total:   Number(tx.svc18Total)   || 0,
      svcCgst5:     Number(tx.svcCgst5)     || 0,
      svcCgst18:    Number(tx.svcCgst18)    || 0,
    },

    totalAmount: roomOnlyAmount,
    // Already the whole-rupee-rounding delta applied to the printed Grand Total at settlement
    // (agent.md, 2026-08-24) — was never persisted on HotelTransaction until this fix, so Tally
    // could never reconcile its own totalAmount+roundOff against the figure actually printed on
    // the guest's bill. Not split out of roomOnlyAmount above — the round-off correction applies
    // to the whole combined checkout total, same "remainder bucket" reasoning roomOnlyAmount
    // itself already uses.
    roundOff: Number(tx.roundOff) || 0,
    advancePaid,
    advanceGst,
    balanceDue:  Number(tx.balanceDue) || 0,
    totalPaid:   total,
    // Present only when this checkout bundled in another module's bill — see the fix comment
    // above. Absent (not an empty-array default rendered as zero) on every ordinary, non-bundled
    // hotel bill, agent.md §8.
    ...(bundledOnly.length ? {
      bundledBills: bundledOnly.map((b) => ({ source: b.source, billNo: b.billNo, amount: b.amount })),
    } : {}),
    ...(allocationLegs ? {
      allocation: bundledBills.map((b) => ({
        source: b.source, billNo: b.billNo, amount: b.amount,
        fundedBy: allocationLegs.get(b.key),
      })),
    } : {}),

    payment: {
      method:       tx.paymentMethod || '—',
      cash:         pm === 'cash'         ? total : splitAmt('cash'),
      card:         pm === 'card'         ? total : splitAmt('card'),
      upi:          pm === 'upi'          ? total : splitAmt('upi'),
      cheque:       pm === 'cheque'       ? total : 0,
      banktransfer: pm === 'banktransfer' ? total : splitAmt('banktransfer'),
      hoadvance:    pm === 'hoadvance'    ? total : splitAmt('hoadvance'),
      btc:          pm === 'btc'          ? total : splitAmt('btc'),
      splitDetails: split,
      chequeDetails: tx.chequeDetails || null,
      upiDetails:   pm === 'upi'          ? { transactionId: tx.upiDetails?.transactionId || '', app: tx.upiDetails?.app || '' }         : null,
      cardDetails:  pm === 'card'         ? { cardNo: tx.cardDetails?.cardNo || '', utrId: tx.cardDetails?.utrId || '' }                 : null,
      bankTransferDetails: pm === 'banktransfer' ? { bankName: tx.bankTransferDetails?.bankName || '', utrId: tx.bankTransferDetails?.utrId || '' } : null,
    },

    // "settlement_pending" = BTC/HO-Advance, nothing collected yet — see /hotel/receipts once paid.
    status: tx.status,

    // is_ota (2026-10-14) — snapshot of HotelBooking.isOta (itself snapshotted from the Booked Via
    // master's isOta flag at booking time, hotelMasterController's resolveIsOta) so Tally can
    // separate OTA-sourced room revenue from direct/walk-in/corporate without guessing from the
    // free-text bookedVia name. False/absent-booking defaults to false, same as every other flag
    // here when the linked booking doc isn't available.
    is_ota:          !!bookingDoc?.isOta,
    isWhiteBill:     !!tx.isWhiteBill,
    whiteBillRemark: tx.whiteBillRemark || '',
    isMergedBill:    !!tx.isMergedBill,
    isSplitBill:     !!tx.isSplitBill,

    salesLedger: ROOM_SALES_LEDGER,

    // E-Invoice (IRN) details — same convention as tallyController.mapTransaction (restaurant).
    // Present only when hotelBillingController.generateEinvoice has actually filed this room bill;
    // absent otherwise, agent.md §8.
    einvoice: tx.einvoiceStatus === 'generated' ? {
      irn:     tx.irn            || '',
      ackNo:   tx.einvoiceAckNo  || '',
      ackDate: tx.einvoiceAckDate|| '',
    } : null,

    // is_edited/is_deleted — same convention as tallyController.mapTransaction. A deleted hotel
    // bill sets BOTH active:false and status:'void' (Delete Bill feature), so is_deleted checks
    // both; only reachable at all when getHotelTallySales is called with ?status=all (below).
    is_edited:  !!(tx.updatedAt && tx.createdAt && new Date(tx.updatedAt).getTime() !== new Date(tx.createdAt).getTime()),
    is_deleted: tx.status === 'void' || tx.active === false,
  };
}

const getHotelTallySales = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, status } = req.query;

  // active:true (2026-08-22, agent.md) — a deleted bill (Delete Bill feature) sets active:false
  // AND status:'void', but this endpoint only ever filtered status, so a deleted bill with an
  // explicit ?status= override could still slip into Tally. Filtering active separately closes
  // that regardless of the status query param.
  //
  // status=all (2026-09-22, agent.md) — the one deliberate exception to the above: it drops BOTH
  // the active and status filters, so a deleted bill can reach mapHotelSale and be reported with
  // is_deleted:true instead of just vanishing from the feed with no signal.
  const filter = {};
  if (status === 'all') {
    // no active/status filter
  } else {
    filter.active = true;
    filter.status = status || { $ne: 'void' };
  }
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }

  // booking populate (2026-08-23, agent.md) — needed to rebuild the per-room+plan line items
  // (buildRoomLineItems); harmless for an ordinary single-room booking (buildRoomLineItems
  // returns null when there are no linkedRooms).
  const transactions = await HotelTransaction.find(filter)
    .populate({ path: 'booking', populate: BOOKING_POPULATE })
    .sort({ paidAt: -1 }).lean();
  const advanceGstAdjustEnabled = !!req.tenant?.advanceGstAdjustEnabled;
  // buildBundledBills (defined below, hoisted) — same bundled-bill lookup already used for the
  // Receipts endpoint, reused here so this Sales Voucher doesn't double-count a bundled bill's
  // revenue (see mapHotelSale's fix comment).
  const data = await Promise.all(transactions.map(async (tx) => {
    const bundledBills = await buildBundledBills(tx);
    return mapHotelSale(tx, advanceGstAdjustEnabled, bundledBills, tx.booking);
  }));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel sales data fetched successfully',
    count: data.length,
    data,
  });
});

const getHotelTallySaleById = catchAsync(async (req, res, next) => {
  const tx = await HotelTransaction.findById(req.params.id)
    .populate({ path: 'booking', populate: BOOKING_POPULATE })
    .lean();
  if (!tx) return next(new ErrorHandler('Transaction not found', 404));
  const advanceGstAdjustEnabled = !!req.tenant?.advanceGstAdjustEnabled;
  const bundledBills = await buildBundledBills(tx);
  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel transaction fetched successfully',
    data: mapHotelSale(tx, advanceGstAdjustEnabled, bundledBills, tx.booking),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. GET /api/v1/tally/hotel/receipts — Receipt Vouchers for settled BTC/HO-Advance
//    hotel bills, incl. FIFO/BTC-last per-bundled-bill payment allocation.
// ─────────────────────────────────────────────────────────────────────────────

// reorderLegsBtcLast / allocateFifo / buildBundledBills / buildPaymentLegs — moved to
// server/utils/paymentAllocation.js (2026-10-29), imported at the top of this file. See that
// file's header comment for why (reused by reportController.getBillingRegister).

async function mapHotelReceipt(tx) {
  // paymentDate per leg — all legs in this settlement happened at settledFromPendingAt
  // (one atomic checkout event). Field added per Connect Tally request 2026-10-03.
  const legs = buildPaymentLegs(tx, tx.settledFromPendingAt || null);

  const bundledBills = await buildBundledBills(tx);
  const allocation    = allocateFifo(bundledBills, legs);

  return {
    source:  'hotel',
    txId:    String(tx._id),
    billNo:  tx.billNo || tx.invoiceNumber || '—',

    party: {
      name:    tx.guestName   || '',
      phone:   tx.phone       || '',
      company: tx.companyName || '',
      gstin:   tx.gstin       || '',
    },

    // billDate vs receiptDate (2026-08-23, agent.md, user-confirmed design) — the Sales Voucher
    // was already raised on the bill's own original date (getHotelTallySales); this Receipt
    // Voucher fires later, when the BTC/HO-Advance amount is actually collected. Both dates must
    // travel together so Tally can match this receipt back to its own original invoice date
    // rather than only knowing when the cash arrived — mirrors tallyController.mapReceipt's
    // (Restaurant) already-correct originalBillDate/receiptDate pair, which this endpoint was
    // missing at the top level (each bundled bill's OWN date was already in `allocation` below,
    // just never the room bill's own date itself).
    billDate:    tx.paidAt,
    // businessDate (2026-11-01, agent.md) — same gap/fix as tallyController.mapReceipt (Restaurant);
    // mapHotelSale already exposes it on every Sales JSON, this Receipt JSON never did.
    businessDate: tx.businessDate || '',
    receiptDate: tx.settledFromPendingAt,
    amount:      Number(tx.totalPaid) || 0,
    mode:        tx.paymentMethod || '—',
    legs,

    // Per-bundled-bill breakdown of exactly which payment(s) funded it, oldest bill first, BTC
    // absorbing the residual last — the FIFO allocation from the user's reference example.
    allocation: bundledBills.map((b) => ({
      source: b.source,
      billNo: b.billNo,
      date:   b.date,
      amount: b.amount,
      ...(b.dateIsApproximate ? { dateIsApproximate: true } : {}),
      fundedBy: allocation.get(b.key),
    })),

    salesLedger: ROOM_SALES_LEDGER,
    status: 'settled',
  };
}

const getHotelTallyReceipts = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  // active:true (2026-08-22, agent.md) — this endpoint had no void/delete exclusion at all before
  // Delete Bill existed; a deleted BTC-settled bill would otherwise still generate a Receipt Voucher.
  const filter = { status: 'paid', active: true, settledFromPendingAt: { $ne: null } };
  if (dateFrom) filter.settledFromPendingAt.$gte = istDayStart(dateFrom);
  if (dateTo)   filter.settledFromPendingAt.$lte = istDayEnd(dateTo);

  const transactions = await HotelTransaction.find(filter).sort({ settledFromPendingAt: -1 }).lean();
  const data = await Promise.all(transactions.map(mapHotelReceipt));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel BTC/HO-Advance receipts fetched successfully',
    count: data.length,
    data,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. GET /api/v1/tally/hotel/other-services — HotelWalkInTransaction Sales Voucher
// ─────────────────────────────────────────────────────────────────────────────

function mapOtherServiceSale(tx, bookingDoc = null) {
  const pm    = (tx.paymentMethod || '').toLowerCase();
  const split = tx.splitPayments || [];
  const splitAmt = (method) => Number(split.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
  const total = Number(tx.totalPaid) || 0;

  // paymentDate for Other Services:
  // Room-posted (pm=room) or BTC: settled flag + settledAt timestamp.
  // Direct-pay: paidAt.
  const osPaymentDate = (pm === 'btc' || pm === 'room')
    ? (tx.settledAt || null)
    : (tx.paidAt || null);

  return {
    txId:      String(tx._id),
    billNo:    tx.billNo || tx.invoiceNumber || '—',
    invoiceNo: tx.invoiceNumber,
    date:      tx.paidAt,
    businessDate: tx.businessDate || '',
    // Bill Generated Date (2026-10-29, user request) — see HotelWalkInTransaction.js schema
    // comment: always equal to businessDate for this module (no separate print-first step exists),
    // exposed as its own field purely for consistency with Hotel/Restaurant/Banquet's Tally output.
    billGeneratedDate: tx.billGeneratedDate || '',
    paymentDate: osPaymentDate,

    party: {
      name:      tx.guestName   || '',
      phone:     tx.phone       || '',
      company:   tx.companyName || '',
      gstin:     tx.gstin       || '',
      bookedVia: bookingDoc?.bookedVia || '',
    },

    // Already a real, per-item GST rate (Service Type SAC/HSN feature) — no derivation needed,
    // unlike restaurant's items[] which has to infer a rate from order type (brain.md §86).
    services: (tx.services || []).map((s) => ({
      serviceName: s.serviceName || '',
      description: s.description || '',
      amount:      Number(s.amount) || 0,
      gstRate:     Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : 18,
      sacCode:     s.sacCode || '',
      date:        s.date || null,
    })),

    subtotal:       Number(tx.subtotal)       || 0,
    discountAmount: Number(tx.discountAmount) || 0,
    roundOff:       Number(tx.roundOff)       || 0,
    cgstAmount:     Number(tx.cgstAmount)     || 0,
    sgstAmount:     Number(tx.sgstAmount)     || 0,
    taxAmount:      Number(tx.taxAmount)      || 0,
    totalAmount:    Number(tx.totalAmount)    || 0,
    totalPaid:      total,

    payment: {
      method:       tx.paymentMethod || '—',
      cash:         pm === 'cash'         ? total : splitAmt('cash'),
      card:         pm === 'card'         ? total : splitAmt('card'),
      upi:          pm === 'upi'          ? total : splitAmt('upi'),
      cheque:       pm === 'cheque'       ? total : 0,
      banktransfer: pm === 'banktransfer' ? total : splitAmt('banktransfer'),
      hoadvance:    pm === 'hoadvance'    ? total : splitAmt('hoadvance'),
      btc:          pm === 'btc'          ? total : splitAmt('btc'),
      // "room" — posted to the hotel room folio, collected later at hotel checkout (same
      // convention as restaurant's roomBill, brain.md §86.1).
      room:         pm === 'room'         ? total : 0,
      splitDetails: split,
      upiDetails:          pm === 'upi'          ? { transactionId: tx.upiDetails?.transactionId || '', app: tx.upiDetails?.app || '' }                   : null,
      cardDetails:         pm === 'card'         ? { cardNo: tx.cardDetails?.cardNo || '', utrId: tx.cardDetails?.utrId || '' }                           : null,
      bankTransferDetails: pm === 'banktransfer' ? { bankName: tx.bankTransferDetails?.bankName || '', utrId: tx.bankTransferDetails?.utrId || '' }       : null,
      chequeDetails:       tx.chequeDetails || null,
    },

    // roomBill mirrors the restaurant payload's field of the same name — null unless this bill
    // was posted (wholly) to a room, so it doesn't get mistaken for collected revenue.
    roomBill: pm === 'room' ? {
      isRoomBill: true,
      // Populated to an {_id, isOta} object now (is_ota below), so take _id explicitly — String()
      // on the populated object itself would stringify to "[object Object]".
      hotelBookingId: tx.hotelBookingId?._id ? String(tx.hotelBookingId._id) : null,
      roomNumber: tx.hotelRoomNumber || '',
      status: tx.settled ? 'settled' : 'pending',
      settledMethod: tx.settledMethod || '',
      settledAt: tx.settledAt || null,
    } : null,

    status: tx.status,
    salesLedger: OTHER_SVC_LEDGER,

    // E-Invoice (IRN) details — same convention as mapHotelSale above.
    einvoice: tx.einvoiceStatus === 'generated' ? {
      irn:     tx.irn            || '',
      ackNo:   tx.einvoiceAckNo  || '',
      ackDate: tx.einvoiceAckDate|| '',
    } : null,

    // is_ota (2026-10-14) — only meaningful for a bill actually tied to a room booking
    // (hotelBookingId set, unlike roomBill's pm==='room' check which also covers standalone
    // walk-in bills with no booking at all); pulled from that booking's own isOta snapshot, same
    // convention as mapHotelSale. False when this bill has no linked booking.
    is_ota: !!bookingDoc?.isOta,

    // is_edited/is_deleted — same convention as mapHotelSale above.
    is_edited:  !!(tx.updatedAt && tx.createdAt && new Date(tx.updatedAt).getTime() !== new Date(tx.createdAt).getTime()),
    is_deleted: tx.status === 'void' || tx.active === false,
  };
}

const getHotelOtherServicesSales = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, status } = req.query;

  // active:true (2026-08-22, agent.md) — same gap/fix as getHotelTallySales above.
  // status=all (2026-09-22, agent.md) — same is_deleted-visibility exception as getHotelTallySales.
  const filter = {};
  if (status === 'all') {
    // no active/status filter
  } else {
    filter.active = true;
    filter.status = status || { $ne: 'void' };
  }
  if (dateFrom || dateTo) {
    filter.businessDate = {};
    if (dateFrom) filter.businessDate.$gte = dateFrom;
    if (dateTo)   filter.businessDate.$lte = dateTo;
  }

  const transactions = await HotelWalkInTransaction.find(filter)
    .populate({ path: 'hotelBookingId', select: 'isOta' })
    .sort({ paidAt: -1 }).lean();
  const data = transactions.map((tx) => mapOtherServiceSale(tx, tx.hotelBookingId));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel other-services data fetched successfully',
    count: data.length,
    data,
  });
});

const getHotelOtherServiceSaleById = catchAsync(async (req, res, next) => {
  const tx = await HotelWalkInTransaction.findById(req.params.id)
    .populate({ path: 'hotelBookingId', select: 'isOta' })
    .lean();
  if (!tx) return next(new ErrorHandler('Transaction not found', 404));
  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel other-service transaction fetched successfully',
    data: mapOtherServiceSale(tx, tx.hotelBookingId),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3b. GET /api/v1/tally/hotel/other-services/receipts (2026-08-23, agent.md) — Receipt Voucher
//     for a STANDALONE walk-in Other Services bill (no room/booking involved at all) that was
//     BTC/pay-later and has since been settled via settleOtherServiceBill. This is a real gap
//     that existed until now: a room-tied Other Services bill (postToRoom, or BTC-tagged but
//     still linked to a booking) already gets its own receipt exposure through
//     getHotelTallyReceipts' `allocation` breakdown (via buildBundledBills' otherServiceBillIds
//     lookup) when the WHOLE hotel bill is settled — but a genuinely standalone walk-in bill
//     (hotelBookingId: null, per HotelWalkInTransaction.js's own schema comment — "null/'' = a
//     genuine walk-in") settled directly at the Other Services counter had NO receipt voucher
//     anywhere; only its Sales Voucher (getHotelOtherServicesSales) existed, always dated by its
//     ORIGINAL bill date regardless of when the BTC amount was actually collected.
//
// hotelBookingId: null is the filter that keeps this from double-reporting a room-tied bill that
// was ALSO settled via the exact same settled/settledMethod/settledAt fields when its hotel
// checkout swept it in (settleHotelBill's own bulk update) — that path only ever touches bills
// with a real hotelBookingId, so filtering to null here is the same distinction the schema itself
// already documents, not a new invented rule.
function mapOtherServiceReceipt(tx) {
  const pm = (tx.settledMethod || '').toLowerCase();
  return {
    source:  'hotel-other-services',
    txId:    String(tx._id),
    billNo:  tx.billNo || tx.invoiceNumber || '—',

    party: {
      name:    tx.guestName   || '',
      phone:   tx.phone       || '',
      company: tx.companyName || '',
      gstin:   tx.gstin       || '',
    },

    // billDate vs receiptDate — same pairing as mapHotelReceipt/mapReceipt (Restaurant) above.
    billDate:    tx.paidAt,
    // businessDate (2026-11-01, agent.md) — same gap/fix as mapHotelReceipt/mapReceipt above.
    businessDate: tx.businessDate || '',
    receiptDate: tx.settledAt,
    amount:      Number(tx.totalPaid) || 0,
    mode:        tx.settledMethod || '—',
    // settleOtherServiceBill only ever accepts a single method (cash/card/upi/cheque/
    // banktransfer, never "split") — one leg, unlike Hotel/Restaurant's receipts.
    legs: [{
      method: pm, amount: Number(tx.totalPaid) || 0,
      upiTransactionId: tx.upiDetails?.transactionId || '', upiApp: tx.upiDetails?.app || '',
      cardNo: tx.cardDetails?.cardNo || '', cardUtrId: tx.cardDetails?.utrId || '',
      bankName: tx.bankTransferDetails?.bankName || '', utrId: tx.bankTransferDetails?.utrId || '',
    }],

    salesLedger: OTHER_SVC_LEDGER,
    status: 'settled',
  };
}

// Receipt Collection Register — Partial Payment legs, Other Services (2026-11-03, agent.md) —
// mirrors tallyController.js's mapPartialReceiptLeg. Deliberately NOT restricted to
// hotelBookingId:null (unlike the whole-bill filter below) — a room-tied Other Services bill
// collected in pieces via the standalone Receipt Collection Register still needs its money to
// reach Tally, same as a standalone walk-in bill's partial legs do.
function mapOtherServicePartialReceiptLeg(tx, leg) {
  return {
    source:  'hotel-other-services',
    txId:    String(tx._id),
    billNo:  tx.billNo || tx.invoiceNumber || '—',

    party: {
      name:    tx.guestName   || '',
      phone:   tx.phone       || '',
      company: tx.companyName || '',
      gstin:   tx.gstin       || '',
    },

    billDate:     tx.paidAt,
    businessDate: tx.businessDate || '',
    receiptDate:  leg.receiptDate,
    amount:       Number(leg.amount) || 0,
    mode:         leg.mode || '—',
    legs: [],

    salesLedger: OTHER_SVC_LEDGER,
    status: 'settled',
  };
}

const getHotelOtherServicesReceipts = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  const filter = { active: true, hotelBookingId: null, settled: true, settledAt: { $ne: null } };
  if (dateFrom) filter.settledAt.$gte = istDayStart(dateFrom);
  if (dateTo)   filter.settledAt.$lte = istDayEnd(dateTo);

  const transactions = await HotelWalkInTransaction.find(filter).sort({ settledAt: -1 }).lean();
  const data = transactions.map(mapOtherServiceReceipt);

  const partialTxs = await HotelWalkInTransaction.find({ active: true, 'partialReceipts.0': { $exists: true } })
    .select('billNo invoiceNumber guestName phone companyName gstin paidAt businessDate partialReceipts')
    .lean();
  for (const tx of partialTxs) {
    for (const leg of (tx.partialReceipts || [])) {
      if (!leg.amount || !leg.receiptDate) continue;
      const t = new Date(leg.receiptDate).getTime();
      if (dateFrom && t < istDayStart(dateFrom).getTime()) continue;
      if (dateTo && t > istDayEnd(dateTo).getTime()) continue;
      data.push(mapOtherServicePartialReceiptLeg(tx, leg));
    }
  }
  data.sort((a, b) => new Date(b.receiptDate) - new Date(a.receiptDate));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel other-services receipts fetched successfully',
    count: data.length,
    data,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. GET /api/v1/tally/hotel/reservations — pre-bill reservation/party record
// ─────────────────────────────────────────────────────────────────────────────

function mapReservation(booking) {
  return {
    bookingId: String(booking._id),
    // resId is the guest-facing external reservation reference (agent.md §15.15) — a reservation
    // has no billNo of its own until it's actually billed at checkout (HotelTransaction.billNo).
    confirmationNo: booking.resId || '',
    status: booking.status,

    party: {
      guestName:   booking.guestName   || '',
      phone:       booking.phone       || '',
      companyName: booking.companyName || '',
      gstin:       booking.gstin       || '',
      bookedVia:   booking.bookedVia   || '',
    },

    room: {
      number:   booking.room?.roomNumber || '',
      category: booking.roomCategory?.name || '',
    },

    bookingDate:   booking.bookingDate   || null,
    arrivalDate:   booking.arrivalDate   || null,
    departureDate: booking.departureDate || null,
    nights:        Number(booking.nights) || 1,

    advanceAmount:        Number(booking.advanceAmount) || 0,
    advancePaymentMethod: booking.advancePaymentMethod || '',
    // Per-entry breakdown (2026-10-31, agent.md, Guest Account Collect Payment) — advanceAmount
    // above is only the CURRENT running total with no date history; a booking topped up on
    // several different dates (now routine via Guest Account's Collect Payment) needs each
    // collection dated on its own, same reasoning as DayEndReport.jsx's identical fix. Additive —
    // advanceAmount/advancePaymentMethod are left exactly as they were for any existing consumer
    // that only reads those two fields.
    advanceReceipts: (Array.isArray(booking.receiptEntries) ? booking.receiptEntries : []).map((e) => ({
      amount: Number(e.amount) || 0,
      method: e.method || '',
      date:   e.date || null,
    })),
  };
}

const getHotelReservations = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, status } = req.query;

  const filter = { active: true };
  if (status && status !== 'all') filter.status = status;
  if (dateFrom || dateTo) {
    filter.bookingDate = {};
    if (dateFrom) filter.bookingDate.$gte = istDayStart(dateFrom);
    if (dateTo)   filter.bookingDate.$lte = istDayEnd(dateTo);
  }

  const bookings = await HotelBooking.find(filter)
    .populate({ path: 'room', select: 'roomNumber' })
    .populate({ path: 'roomCategory', select: 'name' })
    .sort({ bookingDate: -1 })
    .lean();
  const data = bookings.map(mapReservation);

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel reservations fetched successfully',
    count: data.length,
    data,
  });
});

const getHotelReservationById = catchAsync(async (req, res, next) => {
  const booking = await HotelBooking.findById(req.params.id)
    .populate({ path: 'room', select: 'roomNumber' })
    .populate({ path: 'roomCategory', select: 'name' })
    .lean();
  if (!booking) return next(new ErrorHandler('Reservation not found', 404));
  res.status(200).json({
    success: true, status: 200,
    message: 'Tally hotel reservation fetched successfully',
    data: mapReservation(booking),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/v1/tally/hotel/payment-receipts
// Monetary payment details for every FO bill (+ tagged res/banquet/other-service
// bills) settled on or after 01-Oct-2026 IST. BTC / hoadvance excluded.
// Mirrors getPaymentReceipt (hotelBillingController) but as a date-filtered list.
// ─────────────────────────────────────────────────────────────────────────────

const BTC_METHODS_SET = new Set(['btc', 'hoadvance']);
const OCT1_UTC = new Date('2026-09-30T18:30:00.000Z');

function extractReceiptEntries(pm, totalPaid, splitPayments, cardDetails, upiDetails, bankTransferDetails, paidAt) {
  if (pm === 'split') {
    const legs = (splitPayments || []).filter(sp => !BTC_METHODS_SET.has(sp.method));
    return {
      payments: legs.map(sp => ({
        method: sp.method, amount: sp.amount,
        cardNo: sp.cardNo || '', cardUtrId: sp.cardUtrId || '',
        upiTransactionId: sp.upiTransactionId || '', upiApp: sp.upiApp || '',
        bankName: sp.bankName || '', bankUtrId: sp.utrId || '',
        paidAt,
      })),
      monetaryAmount: legs.reduce((s, sp) => s + (sp.amount || 0), 0),
    };
  }
  if (BTC_METHODS_SET.has(pm)) return { payments: [], monetaryAmount: 0 };
  return {
    payments: [{
      method: pm, amount: totalPaid,
      cardNo: cardDetails?.cardNo || '', cardUtrId: cardDetails?.utrId || '',
      upiTransactionId: upiDetails?.transactionId || '', upiApp: upiDetails?.app || '',
      bankName: bankTransferDetails?.bankName || '', bankUtrId: bankTransferDetails?.utrId || '',
      paidAt,
    }],
    monetaryAmount: totalPaid,
  };
}

const getHotelPaymentReceipts = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  const filter = {
    active: true,
    status: { $ne: 'void' },
    businessDate: { $gte: dateFrom || '2026-10-01', ...(dateTo ? { $lte: dateTo } : {}) },
  };

  const transactions = await HotelTransaction.find(filter)
    .populate({ path: 'booking', select: 'bookedVia isOta' })
    .sort({ businessDate: 1 }).lean();

  const results = await Promise.all(transactions.map(async (tx) => {
    const allPayments     = [];
    const billBifurcation = [];

    // roomPostedAmt — sum of tagged bills collected via the FO card (postToRoom: true).
    // These are NOT separate payments; the FO card covers them. Folded into the FO entry below.
    let roomPostedAmt = 0;

    // Tagged restaurant bills
    if (tx.restaurantBillIds && tx.restaurantBillIds.length) {
      const resBills = await PosTransaction.find({
        _id: { $in: tx.restaurantBillIds },
        settledViaHotel: true,
        status: { $ne: 'void' },
      }).lean();
      for (const rb of resBills) {
        if (BTC_METHODS_SET.has(rb.paymentMethod)) continue;
        const amount = rb.roomPostAmount || Math.round((rb.totalPaid || 0) + (rb.roundOff || 0));
        if (!amount) continue;
        if (rb.postToRoom) {
          // Charged to room → paid via FO card; fold into FO entry, just bifurcate
          roomPostedAmt += amount;
          billBifurcation.push({ billNo: rb.billNo, billType: 'restaurant', amount });
        } else {
          const entry = extractReceiptEntries(
            rb.paymentMethod, amount,
            rb.splitPayments, rb.cardDetails, rb.upiDetails, rb.bankTransferDetails,
            tx.paidAt
          );
          if (entry.monetaryAmount > 0) {
            allPayments.push(...entry.payments);
            billBifurcation.push({ billNo: rb.billNo, billType: 'restaurant', amount: entry.monetaryAmount });
          }
        }
      }
    }

    // Tagged banquet bills
    if (tx.banquetBillIds && tx.banquetBillIds.length) {
      const banquetBills = await BanquetReservation.find({
        _id: { $in: tx.banquetBillIds },
        billSettledViaHotel: true,
      }).lean();
      for (const bb of banquetBills) {
        if (BTC_METHODS_SET.has(bb.billPaymentMethod)) continue;
        const bpm = bb.billPaymentMethod;
        if (bpm === 'split') {
          const legs = (bb.billSplitPayments || []).filter(sp => !BTC_METHODS_SET.has(sp.method));
          const amt  = legs.reduce((s, sp) => s + (sp.amount || 0), 0);
          if (amt > 0) {
            legs.forEach(sp => allPayments.push({
              method: sp.method, amount: sp.amount,
              cardNo: sp.cardNo || '', cardUtrId: sp.cardUtrId || '',
              upiTransactionId: sp.upiTransactionId || '', upiApp: sp.upiApp || '',
              bankName: sp.bankName || '', bankUtrId: sp.utrId || '',
              paidAt: tx.paidAt,
            }));
            billBifurcation.push({ billNo: bb.billNumber, billType: 'banquet', amount: amt });
          }
        } else if (bpm) {
          allPayments.push({
            method: bpm, amount: bb.billFinalAmount,
            cardNo: bb.billCardNo || '', cardUtrId: bb.billCardUtr || '',
            upiTransactionId: bb.billUpiTransactionId || '', upiApp: bb.billUpiApp || '',
            bankName: bb.billBankTransferBankName || '', bankUtrId: bb.billBankTransferUtr || '',
            paidAt: tx.paidAt,
          });
          billBifurcation.push({ billNo: bb.billNumber, billType: 'banquet', amount: bb.billFinalAmount });
        }
      }
    }

    // Tagged other-service bills
    if (tx.otherServiceBillIds && tx.otherServiceBillIds.length) {
      const osBills = await HotelWalkInTransaction.find({
        _id: { $in: tx.otherServiceBillIds },
        settled: true,
      }).lean();
      for (const ob of osBills) {
        const effectivePm = ob.postToRoom ? ob.settledMethod : ob.paymentMethod;
        if (!effectivePm || BTC_METHODS_SET.has(effectivePm)) continue;
        const entry = extractReceiptEntries(
          effectivePm, ob.totalPaid || ob.totalAmount,
          ob.splitPayments, ob.cardDetails, ob.upiDetails, ob.bankTransferDetails,
          tx.paidAt
        );
        if (entry.monetaryAmount > 0) {
          allPayments.push(...entry.payments);
          billBifurcation.push({ billNo: ob.billNo, billType: 'other-services', amount: entry.monetaryAmount });
        }
      }
    }

    // FO bill's own payment — net of advance + room-posted tagged bills (those are
    // collected on the same card/cash transaction, not as separate payments)
    const foNetAmount = tx.totalAmount - (tx.advancePaid || 0) + roomPostedAmt;
    const foEntry = extractReceiptEntries(
      tx.paymentMethod, foNetAmount,
      tx.splitPayments, tx.cardDetails, tx.upiDetails, tx.bankTransferDetails,
      tx.paidAt
    );
    if (foEntry.monetaryAmount > 0) {
      allPayments.push(...foEntry.payments);
      billBifurcation.push({ billNo: tx.billNo, billType: 'hotel', amount: tx.totalAmount - (tx.advancePaid || 0) });
    }

    const totalReceiptAmount = billBifurcation.reduce((s, b) => s + b.amount, 0);
    if (totalReceiptAmount === 0) return null;

    return {
      txId:              String(tx._id),
      foBillNo:          tx.billNo,
      // businessDate (2026-11-01, agent.md) — explicit key alongside receiptDate (which already
      // carried this same value, just under a different name) for consistency with every other
      // Tally sales/receipt JSON in this codebase.
      businessDate:      tx.businessDate || '',
      receiptDate:       tx.businessDate,
      partyName:         tx.guestName    || '',
      companyName:       tx.companyName  || tx.btcDetails?.companyName || '',
      bookedVia:         tx.booking?.bookedVia || '',
      totalBillAmount:   tx.totalAmount + roomPostedAmt,
      totalReceiptAmount,
      paymentDetails:    allPayments,
      billBifurcation,
    };
  }));

  const foData = results.filter(Boolean);

  // Standalone restaurant bills — paid directly at the restaurant counter (not posted to room,
  // not settled via hotel). These are NOT linked to any FO bill so the FO-traversal above misses
  // them entirely. Include as top-level receipt entries so the register is complete.
  const resFilter = {
    status:          { $ne: 'void' },
    paymentMethod:   { $nin: ['btc', 'hoadvance', 'room'] },
    postToRoom:      { $ne: true },
    settledViaHotel: { $ne: true },
    businessDate:    { $gte: dateFrom || '2026-10-01', ...(dateTo ? { $lte: dateTo } : {}) },
  };

  const standaloneRes = await PosTransaction.find(resFilter).sort({ paidAt: 1 }).lean();
  const resData = standaloneRes.map((rb) => {
    const amount = rb.roomPostAmount || Math.round((rb.totalPaid || 0) + (rb.roundOff || 0));
    const entry  = extractReceiptEntries(
      rb.paymentMethod, amount,
      rb.splitPayments, rb.cardDetails, rb.upiDetails, rb.bankTransferDetails,
      rb.paidAt
    );
    if (entry.monetaryAmount === 0) return null;
    return {
      txId:              String(rb._id),
      foBillNo:          null,
      businessDate:      rb.businessDate || '',
      receiptDate:       rb.businessDate,
      partyName:         rb.customerName || rb.guestName || '',
      companyName:       rb.companyName  || '',
      bookedVia:         '',
      totalBillAmount:   amount,
      totalReceiptAmount: entry.monetaryAmount,
      paymentDetails:    entry.payments,
      billBifurcation:   [{ billNo: rb.billNo, billType: 'restaurant', amount: entry.monetaryAmount }],
    };
  }).filter(Boolean);

  // Standalone other-service (walk-in) bills — not posted to room, not in any FO bill's
  // otherServiceBillIds. Include as top-level receipt entries so the register is complete.
  const osFilter = {
    status:        { $ne: 'void' },
    settled:       true,
    postToRoom:    { $ne: true },
    paymentMethod: { $nin: ['btc', 'hoadvance', 'room'] },
    businessDate:  { $gte: dateFrom || '2026-10-01', ...(dateTo ? { $lte: dateTo } : {}) },
  };

  const standaloneOs = await HotelWalkInTransaction.find(osFilter).sort({ businessDate: 1 }).lean();
  const osData = standaloneOs.map((ob) => {
    const amount = ob.totalPaid || ob.totalAmount || 0;
    const entry  = extractReceiptEntries(
      ob.paymentMethod, amount,
      ob.splitPayments, ob.cardDetails, ob.upiDetails, ob.bankTransferDetails,
      ob.settledAt || ob.createdAt
    );
    if (entry.monetaryAmount === 0) return null;
    return {
      txId:              String(ob._id),
      foBillNo:          null,
      businessDate:      ob.businessDate || '',
      receiptDate:       ob.businessDate,
      partyName:         ob.guestName || ob.customerName || '',
      companyName:       ob.companyName || '',
      bookedVia:         '',
      totalBillAmount:   amount,
      totalReceiptAmount: entry.monetaryAmount,
      paymentDetails:    entry.payments,
      billBifurcation:   [{ billNo: ob.billNo, billType: 'other-services', amount: entry.monetaryAmount }],
    };
  }).filter(Boolean);

  const data = [...foData, ...resData, ...osData].sort((a, b) => a.receiptDate > b.receiptDate ? 1 : -1);
  res.status(200).json({
    success: true, status: 200,
    message: 'Hotel payment receipts fetched successfully',
    count: data.length,
    data,
  });
});

// mapHotelReceipt/mapOtherServiceReceipt/mapOtherServicePartialReceiptLeg also exported
// (2026-11-11) so the new combined All Billing Register Tally feed
// (tallyAllBillingRegisterController.js) can reuse this module's already-correct receipt shapes
// instead of re-deriving them — none of the endpoints below are touched.
// mapHotelSale/mapOtherServiceSale also exported (2026-11-12) for the new combined Sync to Tally
// Sales Report export (tallySyncExportController.js), same reuse reasoning.
module.exports = {
  getHotelTallySales, getHotelTallySaleById,
  getHotelTallyReceipts,
  getHotelOtherServicesSales, getHotelOtherServiceSaleById, getHotelOtherServicesReceipts,
  getHotelReservations, getHotelReservationById,
  getHotelPaymentReceipts,
  mapHotelReceipt, mapOtherServiceReceipt, mapOtherServicePartialReceiptLeg,
  mapHotelSale, mapOtherServiceSale,
};
