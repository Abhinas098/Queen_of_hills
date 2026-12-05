// Shared FIFO payment-allocation helpers — extracted (2026-10-29, All Billing Register Cash/Card
// gap fix) from server/controller/tallyHotelController.js, where this logic was built and already
// proven correct for Tally's Receipt Voucher ("which actual payment instrument(s) funded this
// bundled bill" breakdown). Moved here, verbatim, so reportController.getBillingRegister can reuse
// the exact same allocation for a split-paid hotel checkout's bundled restaurant bills — previously
// those bills' Cash/Card columns were left at 0 whenever the hotel settlement was 'split'
// (reportController.js's own comment: "can't attribute a split settlement to one bundled bill"),
// undercounting All Billing Register's per-method totals against Day End Report, which reads the
// hotel transaction's own full splitPayments directly with no such gap.
//
// tallyHotelController.js now imports these from here instead of defining its own copies — pure
// extraction, zero behavior change to the existing Tally endpoints.

const PosTransaction         = require('../models/PosTransaction');
const BanquetReservation     = require('../models/BanquetReservation');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');

// Legs apply in their stored order EXCEPT btc/hoadvance, which always absorbs whatever's left
// last — matches the user's reference example ("priority to be given on last"), not an arbitrary
// cash>upi>card ranking that was never specified for the non-BTC methods.
function reorderLegsBtcLast(legs) {
  const isDeferred = (m) => m === 'btc' || m === 'hoadvance';
  return [...legs.filter((l) => !isDeferred(l.method)), ...legs.filter((l) => isDeferred(l.method))];
}

// Consumes each leg's amount against the bills oldest-first, splitting a leg across multiple
// bills (or a bill across multiple legs) exactly as needed. Returns a Map of bill key -> the
// list of {method, amount, ...refs} pieces that actually funded it.
function allocateFifo(bills, legs) {
  const remaining  = bills.map((b) => ({ key: b.key, due: b.amount }));
  const allocation = new Map(bills.map((b) => [b.key, []]));

  let billIdx = 0;
  for (const leg of reorderLegsBtcLast(legs)) {
    let legLeft = Number(leg.amount) || 0;
    while (legLeft > 0.005 && billIdx < remaining.length) {
      const bill = remaining[billIdx];
      if (bill.due <= 0.005) { billIdx += 1; continue; }
      const apply = Math.min(bill.due, legLeft);
      allocation.get(bill.key).push({
        method:           leg.method,
        amount:           +apply.toFixed(2),
        upiTransactionId: leg.upiTransactionId || '',
        upiApp:           leg.upiApp || '',
        cardNo:           leg.cardNo || '',
        cardUtrId:        leg.cardUtrId || '',
        bankName:         leg.bankName || '',
        utrId:            leg.utrId || '',
      });
      bill.due -= apply;
      legLeft  -= apply;
      if (bill.due <= 0.005) billIdx += 1;
    }
  }
  return allocation;
}

// Looks up every bundled restaurant/banquet/other-service bill this hotel transaction actually
// paid for (via the always-populated restaurantBillIds/banquetBillIds/otherServiceBillIds —
// brain.md §87), plus the room+plan bill's OWN portion (tx.totalPaid minus everything bundled in
// — the room bill has no separate "amount" field of its own since totalPaid IS the combined
// checkout total), sorted oldest-first for FIFO allocation.
//
// Banquet has no dedicated bill-paid timestamp field the way Restaurant (paidAt)/Other Services
// (paidAt) do (BanquetReservation is a bill-prefixed-flat-field model, not a separate transaction
// document) — updatedAt is used as a best-effort proxy for its settle date. Flagged here rather
// than silently trusted.
async function buildBundledBills(tx) {
  const bills = [];

  // Base list from the stored restaurantBillIds array.
  const storedBillIds = new Set((tx.restaurantBillIds || []).map(String));
  if (storedBillIds.size) {
    const rows = await PosTransaction.find({ _id: { $in: [...storedBillIds] } })
      .select('billNo invoiceNumber totalPaid roomPostAmount paidAt').lean();
    rows.forEach((b) => bills.push({
      key: `restaurant:${b._id}`, source: 'restaurant',
      billNo: b.billNo || b.invoiceNumber || '—',
      // Bug fix (2026-08-24, agent.md) — this used to read totalPaid alone, but the printed hotel
      // bill's own restaurant line (HotelBillingDialog.jsx's roomAmtPrint) reads roomPostAmount
      // first — the amount actually posted to the room, which the live client can round to a whole
      // rupee (ProcessPaymentDialog.jsx's grandTotalRounded) before sending, separate from the
      // unrounded totalPaid stored on the bill itself (project_split_payment_room_post). Confirmed
      // live: SLGRES/26/001 — roomPostAmount 539, totalPaid 538.65 — Tally reported 538.65 while
      // the guest's actual printed bill showed 539, the two disagreeing over the same line.
      date: b.paidAt, amount: Number(b.roomPostAmount) || Number(b.totalPaid) || 0,
    }));
  }
  // Gap fix (2026-10-05) — the client sends restaurantBillIds at checkout, but some room-posted
  // bills get omitted (staff unchecks them, or an older flow didn't include them). They still get
  // settledViaHotel:true via the same checkout path, but are missing from restaurantBillIds so
  // they never appeared in this hotel bill's bundledBills. Auto-discover any such bills here
  // (read-side only — no changes to checkout logic) so the Tally connector sees the full folio.
  if (tx.booking) {
    const extraRows = await PosTransaction.find({
      hotelBookingId: tx.booking,
      postToRoom: true,
      settledViaHotel: true,
      status: { $ne: 'void' },
      _id: { $nin: [...storedBillIds] },
      // Fix (2026-10-23) — only bills still actually charged to the room. A room-posted bill a BTC
      // checkout left out and staff then collected at the restaurant counter (posController
      // .settleTransaction: paymentMethod → cash/card/upi, settledViaHotel → true, postToRoom kept)
      // was paid on its own, not through this hotel bill — confirmed live SLGBAR/26/409 (UPI) wrongly
      // bundled into BTC bill SLGFOM/26/1671.
      // A split counts only while it still has a room leg (roomPostAmount can be stale — see
      // partyLedgerController ROOM_CHARGED, SLGRES/26/4323).
      $or: [{ paymentMethod: 'room' }, { paymentMethod: 'split', 'splitPayments.method': 'room' }],
    }).select('billNo invoiceNumber totalPaid roomPostAmount paidAt').lean();
    extraRows.forEach((b) => bills.push({
      key: `restaurant:${b._id}`, source: 'restaurant',
      billNo: b.billNo || b.invoiceNumber || '—',
      date: b.paidAt, amount: Number(b.roomPostAmount) || Number(b.totalPaid) || 0,
    }));
  }
  if (tx.banquetBillIds?.length) {
    const rows = await BanquetReservation.find({ _id: { $in: tx.banquetBillIds } })
      .select('reservationId billNumber billFinalAmount updatedAt').lean();
    rows.forEach((b) => bills.push({
      key: `banquet:${b._id}`, source: 'banquet',
      billNo: b.billNumber || b.reservationId || '—',
      date: b.updatedAt, amount: Number(b.billFinalAmount) || 0,
      dateIsApproximate: true,
    }));
  }
  if (tx.otherServiceBillIds?.length) {
    const rows = await HotelWalkInTransaction.find({ _id: { $in: tx.otherServiceBillIds } })
      .select('billNo invoiceNumber totalPaid paidAt').lean();
    rows.forEach((b) => bills.push({
      key: `other-service:${b._id}`, source: 'other-services',
      billNo: b.billNo || b.invoiceNumber || '—',
      date: b.paidAt, amount: Number(b.totalPaid) || 0,
    }));
  }

  const bundledSum = bills.reduce((s, b) => s + b.amount, 0);
  bills.push({
    key: `room:${tx._id}`, source: 'hotel-room',
    billNo: tx.billNo || tx.invoiceNumber || '—',
    date: tx.paidAt, amount: +(Number(tx.totalPaid) - bundledSum).toFixed(2),
  });

  bills.sort((a, b) => new Date(a.date) - new Date(b.date));
  return bills;
}

// Shared by mapHotelReceipt (BTC/HO-Advance settlement) and mapHotelSale (direct-pay checkout) —
// both need the same "which actual payment instrument(s) funded this money" breakdown, just
// stamped with a different paymentDate (settledFromPendingAt vs the sale's own paidAt/paymentDate).
function buildPaymentLegs(tx, legPaymentDate) {
  const pm = (tx.paymentMethod || '').toLowerCase();
  return pm === 'split'
    ? (tx.splitPayments || []).map((p) => ({
        method: (p.method || '').toLowerCase(), amount: Number(p.amount) || 0,
        upiTransactionId: p.upiTransactionId || '', upiApp: p.upiApp || '',
        cardNo: p.cardNo || '', cardUtrId: p.cardUtrId || '',
        bankName: p.bankName || '', utrId: p.utrId || '',
        paymentDate: legPaymentDate,
      }))
    // Single-method settlement — the reference for that method lives in its own top-level
    // field (unlike a split leg, which carries its own), so pull it in here too.
    : [{
        method: pm, amount: Number(tx.totalPaid) || 0,
        upiTransactionId: tx.upiDetails?.transactionId || '', upiApp: tx.upiDetails?.app || '',
        cardNo: tx.cardDetails?.cardNo || '', cardUtrId: tx.cardDetails?.utrId || '',
        bankName: tx.bankTransferDetails?.bankName || tx.chequeDetails?.bankName || '',
        utrId: tx.bankTransferDetails?.utrId || '',
        paymentDate: legPaymentDate,
      }];
}

module.exports = { reorderLegsBtcLast, allocateFifo, buildBundledBills, buildPaymentLegs };
