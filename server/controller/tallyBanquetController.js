// Banquet module Tally sync — same Sales Voucher / Receipt Voucher split as
// tallyController.js (restaurant) and tallyHotelController.js (hotel), shaped around
// BanquetReservation's own bill-prefixed-flat-field model (one document carries the reservation,
// the bill, and the settlement — not three separate collections like Hotel's).

const BanquetReservation = require('../models/BanquetReservation');
const HotelBooking       = require('../models/hotel/HotelBooking');
const catchAsync         = require('../middlewares/catchAyncError');
const ErrorHandler        = require('../middlewares/errorHandler');
const { istDayStart, istDayEnd } = require('../utils/istDateRange');
const { splitBanquetAdvance }     = require('../utils/hotelGst');

const BANQUET_SALES_LEDGER = 'Banquet Sales';

// ─────────────────────────────────────────────────────────────────────────────
// 1. GET /api/v1/tally/banquet/reservations — pre-bill reservation/confirmation record
// ─────────────────────────────────────────────────────────────────────────────

function mapBanquetReservation(r, advanceGstAdjustEnabled) {
  const advanceAmount = Number(r.advanceAmount) || 0;
  // Banquet has no room-tariff slab — one flat rate (BanquetMakeBillDialog.jsx's own
  // GST_RATE_PERCENT = 9 each side), so no rate lookup is needed the way Hotel's advance needed
  // the room's own quoted rate.
  const advanceGst = (advanceGstAdjustEnabled && advanceAmount > 0)
    ? splitBanquetAdvance(advanceAmount)
    : null;

  return {
    reservationId: r.reservationId,
    status: r.status,

    party: {
      guestName:    r.guestName    || '',
      mobileNumber: r.mobileNumber || '',
      companyName:  r.companyName  || '',
      gstin:        r.gstinUin     || '',
    },

    eventType:    r.eventType    || '',
    functionRoom: r.functionRoom || '',
    fromDate: r.fromDate || null,
    toDate:   r.toDate   || null,
    fromTime: r.fromTime || '',
    toTime:   r.toTime   || '',
    expectedGuests:   Number(r.expectedGuests)   || 0,
    guaranteedGuests: Number(r.guaranteedGuests) || 0,

    bookingDate: r.createdAt || null,

    advanceAmount,
    advanceGst,
    advancePaymentMethod: r.advancePaymentMethod || '',

    billStatus: r.billStatus,
  };
}

const getBanquetReservations = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, status } = req.query;

  const filter = { isActive: true };
  if (status && status !== 'all') filter.status = status;
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = istDayStart(dateFrom);
    if (dateTo)   filter.createdAt.$lte = istDayEnd(dateTo);
  }

  const reservations = await BanquetReservation.find(filter).sort({ createdAt: -1 }).lean();
  const advanceGstAdjustEnabled = !!req.tenant?.advanceGstAdjustEnabled;
  const data = reservations.map((r) => mapBanquetReservation(r, advanceGstAdjustEnabled));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally banquet reservations fetched successfully',
    count: data.length,
    data,
  });
});

const getBanquetReservationById = catchAsync(async (req, res, next) => {
  const r = await BanquetReservation.findById(req.params.id).lean();
  if (!r || !r.isActive) return next(new ErrorHandler('Reservation not found', 404));
  const advanceGstAdjustEnabled = !!req.tenant?.advanceGstAdjustEnabled;
  res.status(200).json({
    success: true, status: 200,
    message: 'Tally banquet reservation fetched successfully',
    data: mapBanquetReservation(r, advanceGstAdjustEnabled),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. GET /api/v1/tally/banquet/sales — the actual bill (Sales Voucher)
// ─────────────────────────────────────────────────────────────────────────────

// sacCode (2026-09-11, agent.md bug fix) — Banquet has no fixed SAC the way Hotel accommodation
// does (996311 everywhere); it's a per-tenant configured value (Tenant.einvoiceConfig.
// banquetSacCode, the same field generateEinvoice already requires before filing an e-invoice —
// banquetController.js) but this Tally Sales Voucher export never carried it at all, same gap as
// tallyHotelController.js's Room Sales export before its own fix.
function mapBanquetSale(r, sacCode, isOta = false) {
  const pm    = (r.billPaymentMethod || '').toLowerCase();
  const split = r.billSplitPayments || [];
  const splitAmt = (method) => Number(split.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
  const total = Number(r.billFinalAmount) || 0;

  // paymentDate for Banquet:
  // BTC/HO-Advance: billSettledFromPendingAt (stamped only on the deferred→paid transition).
  // Room-posted (pm=room): no settlement timestamp stored on BanquetReservation; use null until
  //   a folio-lookup path is added (same gap as restaurant room-posted, flagged to user).
  // Direct-pay: billPaidAt (2026-10-22, agent.md) — staff-confirmed actual collection date,
  //   stamped by patchBanquetBill on a bill's first direct-pay settlement. Falls back to the old
  //   `updatedAt` approximation for any bill that predates this field (billPaidAt still null).
  let paymentDate;
  if (pm === 'btc' || pm === 'hoadvance') {
    paymentDate = r.billSettledFromPendingAt || null;
  } else if (pm === 'room') {
    paymentDate = null; // TODO: add batch hotel-TX lookup like restaurant
  } else {
    paymentDate = r.billPaidAt || r.updatedAt || null;
  }

  return {
    reservationId: r.reservationId,
    // Bill Number (2026-09-09) — a dedicated invoice counter now exists, assigned once at actual
    // bill time (banquetController.nextBanquetBillNo); before this it was just reservationId, so
    // this Tally voucher number could drift from the printed invoice number once billNumber
    // shipped. Falls back to reservationId only for a bill raised before this field existed.
    billNo: r.billNumber || r.reservationId,
    paymentDate,

    party: {
      guestName:   r.guestName   || '',
      mobileNumber: r.mobileNumber || '',
      companyName: r.companyName || '',
      gstin:       r.gstinUin    || '',
    },

    eventType:    r.eventType    || '',
    functionRoom: r.functionRoom || '',
    fromDate: r.fromDate || null,
    toDate:   r.toDate   || null,
    guaranteedGuests: Number(r.guaranteedGuests) || 0,

    sacCode: sacCode || '',
    hallCharges:  Number(r.hallCharges)  || 0,
    ratePerPax:   Number(r.ratePerPax)   || 0,
    serviceItems: r.serviceItems || [],
    additionalCharges: (r.additionalCharges || []).map((c) => ({
      name: c.name || '', amount: Number(c.amount) || 0,
    })),

    billGrossAmount:      Number(r.billGrossAmount)      || 0,
    billDiscountType:     r.billDiscountType || '',
    billDiscountAmount:   Number(r.billDiscountAmount)   || 0,
    billTaxableValue:     Number(r.billTaxableValue)     || 0,
    billCgstAmount:       Number(r.billCgstAmount)       || 0,
    billSgstAmount:       Number(r.billSgstAmount)       || 0,
    billHallChargeAmount: Number(r.billHallChargeAmount) || 0,
    billFinalAmount: total,

    payment: {
      method:       r.billPaymentMethod || '—',
      cash:         pm === 'cash'         ? total : splitAmt('cash'),
      card:         pm === 'card'         ? total : splitAmt('card'),
      upi:          pm === 'upi'          ? total : splitAmt('upi'),
      cheque:       pm === 'cheque'       ? total : 0,
      banktransfer: pm === 'banktransfer' ? total : splitAmt('banktransfer'),
      hoadvance:    pm === 'hoadvance'    ? total : splitAmt('hoadvance'),
      btc:          pm === 'btc'          ? total : splitAmt('btc'),
      // "room" — posted to a hotel room folio, collected later at hotel checkout (same convention
      // as restaurant's/other-services' roomBill, brain.md §86.1/§87.2).
      room:         pm === 'room'         ? total : 0,
      splitDetails: split,
      upiDetails:          pm === 'upi'          ? { transactionId: r.billUpiTransactionId || '', app: r.billUpiApp || '' }                              : null,
      cardDetails:         pm === 'card'         ? { cardNo: r.billCardNo || '', utrId: r.billCardUtr || '' }                                            : null,
      bankTransferDetails: pm === 'banktransfer' ? { bankName: r.billBankTransferBankName || '', utrId: r.billBankTransferUtr || '' }                   : null,
      chequeDetails:       pm === 'cheque'       ? { chequeNo: r.billChequeNo || '', chequeDate: r.billChequeDate || null, bankName: r.billBankName || '' } : null,
    },

    roomBill: pm === 'room' ? {
      isRoomBill: true,
      hotelBookingId: r.billHotelBookingId ? String(r.billHotelBookingId) : null,
      roomNumber: r.billHotelRoomNumber || '',
      guestName:  r.billHotelGuestName  || '',
      status: r.billSettledViaHotel ? 'settled' : 'pending',
    } : null,

    status: r.billStatus,
    businessDate: r.billBusinessDate || '',
    // Bill Generated Date (2026-10-29, user request) — the date "Print" was FIRST clicked for this
    // bill, fixed from that moment (unaffected by later reprints) — separate from businessDate
    // above (unchanged) and paymentDate below (also unchanged).
    billGeneratedDate: r.billGeneratedDate || '',
    salesLedger: BANQUET_SALES_LEDGER,

    // E-Invoice (IRN) details — same convention as tallyController.mapTransaction (restaurant) /
    // tallyHotelController.mapHotelSale. Present only when banquetController.generateEinvoice has
    // actually filed this bill; absent otherwise, agent.md §8.
    einvoice: r.einvoiceStatus === 'generated' ? {
      irn:     r.irn            || '',
      ackNo:   r.einvoiceAckNo  || '',
      ackDate: r.einvoiceAckDate|| '',
    } : null,

    // is_ota (2026-10-14) — only meaningful for a bill posted to a hotel room folio
    // (billHotelBookingId set); pulled from that booking's own isOta snapshot via a manual batch
    // lookup, NOT mongoose .populate() — BanquetReservation.billHotelBookingId's own `ref` is the
    // string "HotelBooking" (singular) but the model is actually registered as "HotelBookings"
    // (plural, see HotelBooking.js's own mongoose.model(...) call), so populating that field
    // directly throws MissingSchemaError. False when this bill has no linked room booking.
    is_ota: !!isOta,

    // is_edited/is_deleted — same convention as tallyController.mapTransaction. Banquet has no
    // 'void' billStatus; a deleted bill is signalled by isActive:false (billDeletedAt) instead.
    is_edited:  !!(r.updatedAt && r.createdAt && new Date(r.updatedAt).getTime() !== new Date(r.createdAt).getTime()),
    is_deleted: r.isActive === false,
  };
}

const getBanquetSales = catchAsync(async (req, res) => {
  const { dateFrom, dateTo, status } = req.query;

  // status=all (2026-09-22, agent.md) — same is_deleted-visibility exception as
  // tallyHotelController's getHotelTallySales: drops isActive too, so a deleted banquet bill can
  // reach mapBanquetSale and be reported with is_deleted:true instead of just vanishing.
  const filter = status === 'all'
    ? {}
    : { isActive: true, billStatus: { $ne: 'unbilled' } };
  if (status && status !== 'all') filter.billStatus = status;
  if (dateFrom || dateTo) {
    filter.billBusinessDate = {};
    if (dateFrom) filter.billBusinessDate.$gte = dateFrom;
    if (dateTo)   filter.billBusinessDate.$lte = dateTo;
  }

  const reservations = await BanquetReservation.find(filter).sort({ updatedAt: -1 }).lean();
  const sacCode = req.tenant?.einvoiceConfig?.banquetSacCode || '';

  // Batch isOta lookup (2026-10-14) — see mapBanquetSale's is_ota comment for why this is a
  // manual map instead of .populate(). One query covers every room-posted bill in this page.
  const bookingIds = [...new Set(reservations.filter((r) => r.billHotelBookingId).map((r) => String(r.billHotelBookingId)))];
  const otaMap = new Map();
  if (bookingIds.length) {
    const bookings = await HotelBooking.find({ _id: { $in: bookingIds } }).select('isOta').lean();
    for (const b of bookings) otaMap.set(String(b._id), !!b.isOta);
  }

  const data = reservations.map((r) => mapBanquetSale(r, sacCode, otaMap.get(String(r.billHotelBookingId))));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally banquet sales data fetched successfully',
    count: data.length,
    data,
  });
});

const getBanquetSaleById = catchAsync(async (req, res, next) => {
  const r = await BanquetReservation.findById(req.params.id).lean();
  if (!r || !r.isActive) return next(new ErrorHandler('Reservation not found', 404));
  let isOta = false;
  if (r.billHotelBookingId) {
    const booking = await HotelBooking.findById(r.billHotelBookingId).select('isOta').lean();
    isOta = !!booking?.isOta;
  }
  res.status(200).json({
    success: true, status: 200,
    message: 'Tally banquet transaction fetched successfully',
    data: mapBanquetSale(r, req.tenant?.einvoiceConfig?.banquetSacCode || '', isOta),
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. GET /api/v1/tally/banquet/receipts — Receipt Vouchers for settled BTC/HO-Advance bills
// ─────────────────────────────────────────────────────────────────────────────

function mapBanquetReceipt(r) {
  const pm   = (r.billPaymentMethod || '').toLowerCase();
  const legPaymentDate = r.billSettledFromPendingAt || null;
  const legs = pm === 'split'
    ? (r.billSplitPayments || []).map((p) => ({
        method: (p.method || '').toLowerCase(), amount: Number(p.amount) || 0,
        upiTransactionId: p.upiTransactionId || '', upiApp: p.upiApp || '',
        cardNo: p.cardNo || '', cardUtrId: p.cardUtrId || '',
        bankName: p.bankName || '', utrId: p.utrId || '',
        chequeNo: p.chequeNo || '', chequeDate: p.chequeDate || '', chequeBankName: p.chequeBankName || '',
        paymentDate: legPaymentDate,
      }))
    : [{
        method: pm, amount: Number(r.billFinalAmount) || 0,
        upiTransactionId: r.billUpiTransactionId || '', upiApp: r.billUpiApp || '',
        cardNo: r.billCardNo || '', cardUtrId: r.billCardUtr || '',
        bankName: r.billBankName || r.billBankTransferBankName || '', utrId: r.billBankTransferUtr || '',
        chequeNo: r.billChequeNo || '', chequeDate: r.billChequeDate || '',
        paymentDate: legPaymentDate,
      }];

  return {
    source: 'banquet',
    reservationId: r.reservationId,
    billNo: r.billNumber || r.reservationId,

    party: {
      guestName:    r.guestName    || '',
      mobileNumber: r.mobileNumber || '',
      companyName:  r.companyName  || '',
      gstin:        r.gstinUin     || '',
    },

    // businessDate (2026-11-01, agent.md) — same gap/fix as the Hotel/Restaurant receipt JSONs;
    // mapBanquetSale already exposes it (as billBusinessDate), this Receipt JSON never did.
    businessDate: r.billBusinessDate || '',
    receiptDate: r.billSettledFromPendingAt,
    amount:      Number(r.billFinalAmount) || 0,
    mode:        r.billPaymentMethod || '—',
    legs,

    salesLedger: BANQUET_SALES_LEDGER,
    status: 'settled',
  };
}

// Receipt Collection Register — Partial Payment legs, Banquet (2026-11-03, agent.md) — mirrors
// tallyController.js's mapPartialReceiptLeg. A billPostToRoom bill paid in pieces via the
// standalone Receipt Collection Register never sets billSettledFromPendingAt until (if ever) its
// final leg completes it, so the whole-bill query above would miss this money entirely.
function mapBanquetPartialReceiptLeg(r, leg) {
  return {
    source: 'banquet',
    reservationId: r.reservationId,
    billNo: r.billNumber || r.reservationId,

    party: {
      guestName:    r.guestName    || '',
      mobileNumber: r.mobileNumber || '',
      companyName:  r.companyName  || '',
      gstin:        r.gstinUin     || '',
    },

    businessDate: r.billBusinessDate || '',
    receiptDate:  leg.receiptDate,
    amount:       Number(leg.amount) || 0,
    mode:         leg.mode || '—',
    legs:         [],

    salesLedger: BANQUET_SALES_LEDGER,
    status: 'settled',
  };
}

const getBanquetReceipts = catchAsync(async (req, res) => {
  const { dateFrom, dateTo } = req.query;

  const filter = { isActive: true, billStatus: 'paid', billSettledFromPendingAt: { $ne: null } };
  if (dateFrom) filter.billSettledFromPendingAt.$gte = istDayStart(dateFrom);
  if (dateTo)   filter.billSettledFromPendingAt.$lte = istDayEnd(dateTo);

  const reservations = await BanquetReservation.find(filter).sort({ billSettledFromPendingAt: -1 }).lean();
  const data = reservations.map(mapBanquetReceipt);

  const partialRes = await BanquetReservation.find({ isActive: true, 'billPartialReceipts.0': { $exists: true } })
    .select('reservationId billNumber guestName mobileNumber companyName gstinUin billBusinessDate billPartialReceipts')
    .lean();
  for (const r of partialRes) {
    for (const leg of (r.billPartialReceipts || [])) {
      if (!leg.amount || !leg.receiptDate) continue;
      const t = new Date(leg.receiptDate).getTime();
      if (dateFrom && t < istDayStart(dateFrom).getTime()) continue;
      if (dateTo && t > istDayEnd(dateTo).getTime()) continue;
      data.push(mapBanquetPartialReceiptLeg(r, leg));
    }
  }
  data.sort((a, b) => new Date(b.receiptDate) - new Date(a.receiptDate));

  res.status(200).json({
    success: true, status: 200,
    message: 'Tally banquet receipts fetched successfully',
    count: data.length,
    data,
  });
});

// mapBanquetReceipt/mapBanquetPartialReceiptLeg also exported (2026-11-11) so the new combined
// All Billing Register Tally feed (tallyAllBillingRegisterController.js) can reuse this module's
// already-correct receipt shape instead of re-deriving it — getBanquetReceipts itself untouched.
// mapBanquetSale also exported (2026-11-12) for the new combined Sync to Tally Sales Report
// export (tallySyncExportController.js), same reuse reasoning as mapBanquetReceipt below.
module.exports = {
  getBanquetReservations, getBanquetReservationById,
  getBanquetSales, getBanquetSaleById,
  getBanquetReceipts,
  mapBanquetReceipt, mapBanquetPartialReceiptLeg,
  mapBanquetSale,
};
