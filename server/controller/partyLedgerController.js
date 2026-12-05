'use strict';

// Party Ledger (2026-10-23, Sinclairs accountant request) — a Tally-style "Ledger Vouchers" statement
// for ONE party (a company like Make My Trip, or an individual guest): every bill raised on them is a
// DEBIT on the bill's date, every payment actually received from them is a CREDIT on the date the money
// came in, with Opening / Current Total / Closing Balance (= what they still owe) exactly like Tally's
// party ledger. Read-only — no field is written anywhere.
//
// Follows the same rules the Tally sync already applies, so this statement reconciles with it:
//  - Every Restaurant / Other Services / Banquet bill is its OWN debit line (its own Sales Voucher in
//    Tally), on its own bill date, under its own party — including room-posted bills, whether or not
//    the guest has checked out yet (2026-10-23, matches Tally).
//  - Hotel checkout: debit = the bill's own room portion (totalAmount minus the bundled bills it
//    collected, same roomOnlyAmount rule as tallyHotelController.mapHotelSale). The checkout's payment
//    legs are the credits (one real payment event), expandable per bill they paid for.
//  - A room-posted bill's money is credited ONCE: by the hotel checkout that collected it, or by its
//    own counter settlement — never both.
//  - BTC / HO-Advance / room-charge legs are NOT a credit until actually settled (no money received).
//  - Party name on a bill = companyName, else TOURIST (Tally's party ledger rule).
const HotelTransaction       = require('../models/hotel/HotelTransaction');
const HotelWalkInTransaction = require('../models/hotel/HotelWalkInTransaction');
const PosTransaction         = require('../models/PosTransaction');
const BanquetReservation     = require('../models/BanquetReservation');
const catchAsync             = require('../middlewares/catchAyncError');
const ErrorHandler           = require('../middlewares/errorHandler');

const DEFERRED = new Set(['btc', 'hoadvance', 'room']);
const MODE_LABEL = {
  cash: 'CASH', card: 'CREDIT CARD', upi: 'UPI', banktransfer: 'BANK TRANSFER',
  cheque: 'CHEQUE', hoadvance: 'HO ADVANCE', btc: 'BILL TO COMPANY', room: 'ROOM CHARGE',
};

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const num = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;

// IST calendar day (YYYY-MM-DD) of a real Date — a plain string so range/opening comparisons are
// simple lexicographic ones with none of the UTC-midnight day-shift risk.
function istDay(d) {
  if (!d) return '';
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  return t.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function explodeLegs(method, total, splitArr) {
  const pm = String(method || '').toLowerCase();
  if (pm === 'split' && Array.isArray(splitArr) && splitArr.length) {
    return splitArr.map((p) => ({ method: String(p.method || '').toLowerCase(), amount: num(p.amount) }));
  }
  return [{ method: pm, amount: num(total) }];
}

// Credits for one bill. `settled` = the deferred amount has really been collected (its stored
// paymentMethod is then the real mode), so deferred legs only count as money received when settled.
function creditsFor({ method, total, splitArr, settled, date, billNo, party, matchText, source }) {
  if (!date) return [];
  return explodeLegs(method, total, splitArr)
    .filter((leg) => leg.amount > 0 && (settled || !DEFERRED.has(leg.method)))
    .map((leg) => ({
      date, source, billNo, party, matchText,
      voucherType: 'Receipt', particulars: MODE_LABEL[leg.method] || String(leg.method || 'PAYMENT').toUpperCase(),
      debit: 0, credit: r2(leg.amount),
    }));
}

// A room-posted restaurant bill is only really "on the room" while its own payment method still
// says so. A BTC hotel checkout does not take room-posted bills in (hotelBillingController
// settleHotelBill's !isBtc guard), so staff collect them at the counter instead — posController
// .settleTransaction then sets paymentMethod to the real mode + settledViaHotel:true while leaving
// postToRoom/roomPostAmount as they were (confirmed live: SLGBAR/26/409 UPI, SLGRES/26/4395 card).
// Those are counter-paid bills with their own receipt, not part of any hotel bill.
// A split is still on the room only while one of its legs IS a room leg — roomPostAmount is not
// reliable: a whole-bill room post later settled at the counter as split keeps its old
// roomPostAmount (SLGRES/26/4323: card 2400 + cash 147, roomPostAmount 2547, no room leg).
const ROOM_CHARGED = { $or: [{ paymentMethod: 'room' }, { paymentMethod: 'split', 'splitPayments.method': 'room' }] };
// Still "on the room"? — paymentMethod unchanged from 'room' (or a split with a room leg) means its
// money was collected together with the parent hotel checkout's own payment, so it must ALWAYS be
// subtracted, regardless of when settledViaHotel/roomSettledAt was stamped. Needed because the
// settledBeforeParent guard below wrongly treated ordinary mid-stay "closing to room" (which
// routinely happens hours before the front-desk checkout event that creates tx.paidAt) the same as
// an independent counter payment — confirmed live 2026-11-20: 11 Sinclairs FO bills overstated ROOM
// SALES by a combined ₹54,193 (e.g. SLGFOM/26/2259 showed ₹17,945, real figure ₹4,725). Only once
// paymentMethod has actually flipped away from 'room' to a real mode (posController
// .settleTransaction's independent counter-payment flow, or a Billing Register Edit correction) does
// the settledBeforeParent timing check still apply, to tell apart SLGFOM/26/2033 (flipped, settled
// BEFORE parent, genuinely paid separately — must NOT subtract) from SLGFOM/26/2158 (flipped,
// settled AFTER parent via Receipt Collection — must subtract). Read-only calculation change — no
// bill/payment date field is written anywhere by this.
const isStillOnRoom = (paymentMethod, splitPayments) => {
  const pm = String(paymentMethod || '').toLowerCase();
  if (pm === 'room') return true;
  if (pm === 'split') return (splitPayments || []).some((p) => String(p.method || '').toLowerCase() === 'room');
  return false;
};
// Whether a claimed bundled bill is still subtracted from its parent's totalAmount — see the
// settledBeforeParent helper + comment where restDocs/banqDocs are processed below (2026-11-03).
// (Replaced an earlier paymentMethod/isStillDeferred-based rule: paymentMethod alone can't tell a
// bill settled independently BEFORE its parent existed apart from one settled, e.g. via Receipt
// Collection Register, AFTER — both stamp a real mode once paid. Confirmed live 2026-11-02/03:
// SLGFOM/26/2033 room debit 4,410 (SLGRES/26/4041 excluded, settled before parent existed) vs
// SLGFOM/26/2158 room debit 6,567 (3 bills settled after parent existed, via Receipt Collection —
// must be subtracted, which the old rule got wrong).
// Party = company name, else "TOURIST" — the same rule the Tally ledger follows (confirmed by
// Sinclairs' accountant 2026-10-23): every bill with no company is posted to the "Tourist" ledger,
// whatever the guest/customer name is. Before this the guest's own name was used, so e.g.
// SLGRES/26/3993 (no company, no name) never appeared under TOURIST and our TOURIST total was far
// below Tally's. Any spelling of "tourist" as a company name is folded into the same party.
const TOURIST = 'TOURIST';
const partyOf = (companyName) => {
  const c = String(companyName || '').trim();
  return !c || /^tourist$/i.test(c) ? TOURIST : c;
};
// Mongo filter for "bills of the searched party": company matches, OR (the search is TOURIST and the
// bill has no company). The guest/customer name still matches too, so a guest can be looked up by
// name — their no-company bills then show under party TOURIST.
const partyFilter = (rx, personField) => ({
  $or: [
    { companyName: rx },
    { [personField]: rx },
    ...(rx.test(TOURIST) ? [{ companyName: { $in: ['', null] } }, { companyName: { $exists: false } }] : []),
  ],
});
const matchTextOf = (companyName, personName) => `${partyOf(companyName)} ${companyName || ''} ${personName || ''}`;

// Case-insensitive party identity — "Booking.com" and "BOOKING.COM" are the same party even though
// companyName casing varies bill to bill. The first spelling encountered becomes the display
// spelling for the whole result (2026-10-30, Sinclairs: Booking.com was showing as two separate
// Group Summary rows). TOURIST is unaffected — partyOf already normalizes it before this runs.
function canonicalizeParties(entries) {
  const seen = new Map();
  entries.forEach((e) => {
    const key = e.party.toLowerCase();
    if (!seen.has(key)) seen.set(key, e.party);
    e.party = seen.get(key);
  });
  return entries;
}

const getPartyLedger = catchAsync(async (req, res) => {
  const search = String(req.query.party || '').trim();
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo   = String(req.query.dateTo   || '').trim();
  if (!search) throw new ErrorHandler('party is required', 400);

  const rx = new RegExp(escapeRegex(search), 'i');
  const entries = [];

  // ── 1. Hotel checkouts for this party (+ everything they bundled) ─────────────────────────────
  const hotelTxs = await HotelTransaction.find({
    status: { $ne: 'void' }, active: { $ne: false },
    ...partyFilter(rx, 'guestName'),
  }).select('billNo invoiceNumber guestName companyName totalAmount totalPaid paymentMethod splitPayments status paidAt businessDate settledFromPendingAt booking mergedBookings restaurantBillIds banquetBillIds otherServiceBillIds').lean();

  const txByBooking = new Map();
  const claimRest = new Map(); const claimBanq = new Map(); const claimOther = new Map();
  hotelTxs.forEach((tx) => {
    [tx.booking, ...(tx.mergedBookings || [])].filter(Boolean).forEach((b) => { if (!txByBooking.has(String(b))) txByBooking.set(String(b), tx); });
    (tx.restaurantBillIds   || []).forEach((id) => claimRest.set(String(id), tx));
    (tx.banquetBillIds      || []).forEach((id) => claimBanq.set(String(id), tx));
    (tx.otherServiceBillIds || []).forEach((id) => claimOther.set(String(id), tx));
  });

  // Room-posted restaurant bills a checkout collected but omitted from restaurantBillIds — same
  // read-side discovery tallyHotelController.buildBundledBills does.
  const bookingIds = [...txByBooking.keys()];
  const restDocs = (claimRest.size || bookingIds.length)
    ? await PosTransaction.find({
        status: { $ne: 'void' },
        $or: [{ _id: { $in: [...claimRest.keys()] } }, { hotelBookingId: { $in: bookingIds }, postToRoom: true, settledViaHotel: true, ...ROOM_CHARGED }],
      }).select('billNo invoiceNumber totalPaid roomPostAmount paidAt businessDate hotelBookingId paymentMethod splitPayments settledViaHotel roomSettledAt').lean()
    : [];
  const banqDocs = claimBanq.size
    ? await BanquetReservation.find({ _id: { $in: [...claimBanq.keys()] } })
        .select('reservationId billNumber billFinalAmount billBusinessDate billPaidAt updatedAt billPaymentMethod billSplitPayments billSettledViaHotel').lean()
    : [];
  const otherDocs = claimOther.size
    ? await HotelWalkInTransaction.find({ _id: { $in: [...claimOther.keys()] }, status: { $ne: 'void' } })
        .select('billNo invoiceNumber totalAmount totalPaid paidAt businessDate paymentMethod splitPayments settled settledMethod').lean()
    : [];

  const bundledByTx = new Map(); // hotel tx id -> [{ source, billNo, amount, date }]
  const addBundled = (tx, bill) => {
    const k = String(tx._id);
    if (!bundledByTx.has(k)) bundledByTx.set(k, []);
    bundledByTx.get(k).push(bill);
  };
  const hotelBillNo = (tx) => tx.billNo || tx.invoiceNumber || '—';
  const hotelParty = (tx) => ({ party: partyOf(tx.companyName), matchText: matchTextOf(tx.companyName, tx.guestName) });
  // Was a bundled bill already independently settled (settledViaHotel) BEFORE its parent folio's own
  // HotelTransaction was even created? If so, the checkout-total builder (HotelBillingDialog, see
  // agent.md §12's postToRoom:true/settledViaHotel:false checkout filter) never included it in
  // totalAmount to begin with, so it must NOT be subtracted again (the old counter-payment case,
  // e.g. SLGFOM/26/2033 / SLGRES/26/4041, user-confirmed 2026-11-02). But if it settled AFTER the
  // parent was created — e.g. via the new Receipt Collection Register (2026-11-03), which settles a
  // bundled bill days after checkout — totalAmount still has its amount baked in from checkout time,
  // so it DOES need subtracting. paymentMethod/isStillDeferred cannot tell these apart: both paths
  // stamp a real mode (cash/card/upi) once settled. Confirmed live, 2026-11-03: SLGFOM/26/2158's 3
  // restaurant/bar bills (SLGRES/26/4286, 4284, SLGBAR/26/554) settled via Receipt Collection on
  // 21-Oct, roomSettledAt all after the parent's 19-Oct creation — must subtract (6567), but the old
  // settledViaHotel/isStillDeferred-only logic got this wrong both ways in isolation.
  // Compare against tx.paidAt, not tx._id's creation timestamp — a checkout with a manually-set
  // payment date (paidAtOverride, hotelBillingController.js) stamps that SAME override value onto
  // both tx.paidAt and the bundled bill's roomSettledAt, so tx._id's real wall-clock creation time
  // can land AFTER that override and falsely look like the bundled bill settled "before" it even
  // though they're the same checkout event (confirmed live 2026-11-06, SLGFOM/26/2233: paidAt and
  // all 3 bundled bills' roomSettledAt identically 2026-10-27T18:30:00.000Z, wrongly excluded,
  // overstating ROOM SALES by ₹3,694).
  const settledBeforeParent = (settledAt, tx) => !!(settledAt && tx?.paidAt && settledAt < new Date(tx.paidAt));
  restDocs.forEach((b) => {
    const tx = claimRest.get(String(b._id)) || txByBooking.get(String(b.hotelBookingId));
    if (!tx) return;
    if (b.settledViaHotel && !isStillOnRoom(b.paymentMethod, b.splitPayments) && settledBeforeParent(b.roomSettledAt, tx)) return;
    addBundled(tx, { source: 'restaurant', billNo: b.billNo || b.invoiceNumber || '—', amount: num(b.roomPostAmount) || num(b.totalPaid), date: b.businessDate || istDay(b.paidAt) });
  });
  banqDocs.forEach((b) => {
    const tx = claimBanq.get(String(b._id));
    if (!tx) return;
    if (b.billSettledViaHotel && !isStillOnRoom(b.billPaymentMethod, b.billSplitPayments) && settledBeforeParent(b.billPaidAt, tx)) return;
    addBundled(tx, { source: 'banquet', billNo: b.billNumber || b.reservationId || '—', amount: num(b.billFinalAmount), date: b.billBusinessDate || istDay(b.billPaidAt || b.updatedAt) });
  });
  otherDocs.forEach((b) => {
    // Unlike Restaurant (whose paymentMethod switches away from 'room' the moment it's paid off
    // independently at the counter — see posController.settleTransaction), an Other Services bill
    // keeps paymentMethod:'room' forever once posted; `settled`/`settledMethod` only record how the
    // GUEST's overall hotel bill eventually got paid, never an independent collection event. So a
    // bill in otherServiceBillIds is ALWAYS inside its parent's totalAmount, regardless of
    // deferred/settled status — matching buildBundledBills/mapHotelSale's own unconditional
    // subtraction (server/utils/paymentAllocation.js), which Tally sync already uses for this bill
    // type. The isStillDeferred gate here caused a real double-count: confirmed live for Evecraft/
    // BCN ADD AGENCY/TATA POWER RENEWABLE ENERGY LIMITED — e.g. SLGMIS/26/521 (₹330.40, settled via
    // card) was staying inside SLGFOM/26/2060's ROOM SALES (15,497) AND getting its own separate
    // "Other Sales" debit line, double-counting ₹330.40 on that one party (2026-11-02).
    const tx = claimOther.get(String(b._id));
    if (!tx) return;
    // A room-posted Other Services bill stores totalPaid 0 until collected — its real amount is totalAmount.
    addBundled(tx, { source: 'other-services', billNo: b.billNo || b.invoiceNumber || '—', amount: num(b.totalAmount) || num(b.totalPaid), date: b.businessDate || istDay(b.paidAt) });
  });

  hotelTxs.forEach((tx) => {
    const billNo = hotelBillNo(tx);
    const pending = tx.status === 'settlement_pending';
    const bundled = bundledByTx.get(String(tx._id)) || [];
    const bundledSum = bundled.reduce((s, b) => s + b.amount, 0);
    const roomOnly = Math.max(0, num(tx.totalAmount) - bundledSum);
    const roomDate = tx.businessDate || istDay(tx.paidAt);
    entries.push({ date: roomDate, source: 'hotel', billNo, ...hotelParty(tx),
      voucherType: 'FO Bill', particulars: 'ROOM SALES', debit: r2(roomOnly), credit: 0 });

    const credits = creditsFor({
      method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: !pending,
      date: istDay(tx.settledFromPendingAt || tx.paidAt), billNo, ...hotelParty(tx), source: 'hotel',
    });
    // Breakdown — which bill(s) each collected payment actually paid for, so a single 7,677 UPI line
    // can be expanded into Room / Restaurant / Other Services. Same allocation the Tally sync sends
    // (tallyHotelController.allocateFifo): bills oldest-first, room last, BTC/HO-Advance legs absorb
    // what's left last. Only attached when this checkout bundled other bills.
    if (bundled.length && credits.length) {
      const bills = [...bundled].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        .concat([{ source: 'hotel', billNo, amount: Math.max(0, num(tx.totalPaid) - bundledSum) }])
        .map((b) => ({ ...b, due: b.amount }));
      const legs = explodeLegs(tx.paymentMethod, tx.totalPaid, tx.splitPayments);
      const ordered = [...legs.filter((l) => !DEFERRED.has(l.method)), ...legs.filter((l) => DEFERRED.has(l.method))];
      const piecesByLeg = new Map();
      let idx = 0;
      ordered.forEach((leg) => {
        const pieces = [];
        let left = leg.amount;
        while (left > 0.005 && idx < bills.length) {
          const b = bills[idx];
          if (b.due <= 0.005) { idx += 1; continue; }
          const apply = Math.min(b.due, left);
          pieces.push({ source: b.source, billNo: b.billNo, amount: r2(apply) });
          b.due -= apply; left -= apply;
          if (b.due <= 0.005) idx += 1;
        }
        piecesByLeg.set(leg, pieces);
      });
      // credits were built from the same explodeLegs order, filtered to collected legs only.
      const collected = legs.filter((l) => l.amount > 0 && (!pending || !DEFERRED.has(l.method)));
      credits.forEach((c, i) => {
        const pieces = piecesByLeg.get(collected[i]) || [];
        if (pieces.length > 1 || (pieces.length === 1 && pieces[0].billNo !== billNo)) c.breakdown = pieces;
      });
    }
    entries.push(...credits);
  });

  // ── 2-4. Every Restaurant / Other Services / Banquet bill of this party, on its own date ───────
  const posTxs = await PosTransaction.find({ status: { $ne: 'void' }, ...partyFilter(rx, 'custName') })
    .select('billNo invoiceNumber custName companyName totalPaid paymentMethod splitPayments paidAt businessDate btcSettledAt roomSettledAt postToRoom hotelBookingId').lean();
  const walkIns = await HotelWalkInTransaction.find({ status: { $ne: 'void' }, ...partyFilter(rx, 'guestName') })
    .select('billNo invoiceNumber guestName companyName totalAmount totalPaid paymentMethod settledMethod splitPayments settled settledAt paidAt businessDate postToRoom hotelBookingId').lean();
  const banquets = await BanquetReservation.find({ isActive: true, billStatus: { $ne: 'unbilled' }, ...partyFilter(rx, 'guestName') })
    .select('reservationId billNumber guestName companyName billFinalAmount billPaymentMethod billSplitPayments billBusinessDate billPaidAt billSettledFromPendingAt billHotelBookingId updatedAt').lean();

  // "via" tag + "was this collected at a hotel checkout" for every room-posted bill, whatever the
  // hotel bill's own party is.
  const roomPostedIds = [
    ...posTxs.filter((t) => t.postToRoom).map((t) => t._id),
    ...walkIns.filter((t) => t.hotelBookingId).map((t) => t._id),
    ...banquets.filter((r) => r.billHotelBookingId).map((r) => r._id),
  ];
  const viaById = new Map();
  if (roomPostedIds.length) {
    const claimers = await HotelTransaction.find({
      status: { $ne: 'void' },
      $or: [{ restaurantBillIds: { $in: roomPostedIds } }, { otherServiceBillIds: { $in: roomPostedIds } }, { banquetBillIds: { $in: roomPostedIds } }],
    }).select('billNo invoiceNumber restaurantBillIds otherServiceBillIds banquetBillIds').lean();
    claimers.forEach((h) => [...(h.restaurantBillIds || []), ...(h.otherServiceBillIds || []), ...(h.banquetBillIds || [])]
      .forEach((id) => viaById.set(String(id), hotelBillNo(h))));
  }
  const via = (id) => (viaById.has(String(id)) ? { viaBillNo: viaById.get(String(id)) } : {});

  posTxs.forEach((tx) => {
    const billNo = tx.billNo || tx.invoiceNumber || '—';
    const party = partyOf(tx.companyName);
    const matchText = matchTextOf(tx.companyName, tx.custName);
    entries.push({ date: tx.businessDate || istDay(tx.paidAt), source: 'restaurant', billNo, party, matchText, ...via(tx._id),
      voucherType: 'RES Bill', particulars: 'RESTAURANT FOOD SALE', debit: r2(num(tx.totalPaid)), credit: 0 });
    // Room legs are never credited here (collected by the hotel checkout); a room-posted bill later
    // paid at the counter already carries its real method (posController.settleTransaction).
    entries.push(...creditsFor({
      method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: !!tx.btcSettledAt,
      date: istDay(tx.btcSettledAt || tx.roomSettledAt || tx.paidAt), billNo, party, matchText, source: 'restaurant',
    }));
  });

  walkIns.forEach((tx) => {
    const billNo = tx.billNo || tx.invoiceNumber || '—';
    const party = partyOf(tx.companyName);
    const matchText = matchTextOf(tx.companyName, tx.guestName);
    entries.push({ date: tx.businessDate || istDay(tx.paidAt), source: 'other-services', billNo, party, matchText, ...via(tx._id),
      voucherType: 'Other Sales', particulars: 'OTHER SERVICES', debit: r2(num(tx.totalAmount) || num(tx.totalPaid)), credit: 0 });
    const pm = String(tx.paymentMethod || '').toLowerCase();
    if (DEFERRED.has(pm)) {
      // Room-posted / BTC: money only counts here when it was settled on its own (settledMethod).
      // Used to also require !viaById.has(tx._id) (skip crediting a room-claimed bill, on the
      // assumption its money was credited via the parent hotel checkout instead) — but ROOM SALES
      // now ALWAYS subtracts a claimed Other Services bill's amount (see the otherDocs bundling
      // comment above), so that assumption is gone: this bill's own real settlement must always get
      // its own credit here too, or its debit sits permanently uncredited even though the money was
      // actually collected (confirmed live, SLGFOM/26/2060: SLGMIS/26/521 ₹330.40 settled by card,
      // left with no credit line, inflating TATA POWER RENEWABLE ENERGY LIMITED's closing balance by
      // ₹330.40 — 2026-11-02).
      const sm = String(tx.settledMethod || '').toLowerCase();
      if (tx.settled && sm && !DEFERRED.has(sm)) {
        entries.push(...creditsFor({
          method: sm, total: num(tx.totalAmount) || num(tx.totalPaid), splitArr: tx.splitPayments, settled: true,
          date: istDay(tx.settledAt || tx.paidAt), billNo, party, matchText, source: 'other-services',
        }));
      }
    } else {
      entries.push(...creditsFor({
        method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: true,
        date: istDay(tx.settledAt || tx.paidAt), billNo, party, matchText, source: 'other-services',
      }));
    }
  });

  banquets.forEach((r) => {
    const billNo = r.billNumber || r.reservationId || '—';
    const party = partyOf(r.companyName);
    const matchText = matchTextOf(r.companyName, r.guestName);
    entries.push({ date: r.billBusinessDate || istDay(r.billPaidAt || r.updatedAt), source: 'banquet', billNo, party, matchText, ...via(r._id),
      voucherType: 'Banquet Bill', particulars: 'BANQUET SALES', debit: r2(num(r.billFinalAmount)), credit: 0 });
    if (r.billHotelBookingId) return; // billed to a room — collected (if at all) by that hotel checkout
    // Banquet's HO Advance is a plain already-collected tag (never a future promise) — only BTC defers.
    const btcPending = String(r.billPaymentMethod || '').toLowerCase() === 'btc' && !r.billSettledFromPendingAt;
    entries.push(...creditsFor({
      method: r.billPaymentMethod, total: r.billFinalAmount, splitArr: r.billSplitPayments, settled: !btcPending,
      date: istDay(r.billSettledFromPendingAt || r.billPaidAt || r.updatedAt), billNo, party, matchText, source: 'banquet',
    }));
  });

  // ── Opening / range / running balance ─────────────────────────────────────────────────────────
  canonicalizeParties(entries);
  // A hotel/bundled row was fetched because its HOTEL bill matched; keep only rows whose own party
  // text matches the search too (a bundled bill inherits the hotel bill's party, so it always does).
  const valid = entries.filter((e) => e.date && rx.test(e.matchText));
  valid.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (b.debit > 0) - (a.debit > 0) || String(a.billNo).localeCompare(String(b.billNo))));

  let opening = 0;
  const inRange = [];
  valid.forEach((e) => {
    if (dateFrom && e.date < dateFrom) { opening += e.debit - e.credit; return; }
    if (dateTo && e.date > dateTo) return;
    inRange.push(e);
  });
  opening = r2(opening);

  let running = opening;
  const rows = inRange.map((e) => {
    running = r2(running + e.debit - e.credit);
    const { matchText, ...rest } = e;
    return { ...rest, balance: running };
  });
  const totalDebit  = r2(rows.reduce((s, e) => s + e.debit, 0));
  const totalCredit = r2(rows.reduce((s, e) => s + e.credit, 0));

  res.status(200).json({
    success: true, status: 200, message: 'Party ledger fetched successfully',
    data: {
      search, dateFrom, dateTo,
      parties: [...new Set(valid.map((e) => e.party))].sort(),
      opening, totalDebit, totalCredit, closing: r2(opening + totalDebit - totalCredit),
      count: rows.length, rows,
    },
  });
});

// Party dropdown — every distinct company name actually billed across the 4 sources (+ Company
// Master), so the accountant can pick instead of guessing a spelling. Guests are not listed (too
// many); a guest is still searchable by typing the name.
const getPartyLedgerParties = catchAsync(async (req, res) => {
  const HotelCompany = require('../models/hotel/HotelCompany');
  const lists = await Promise.all([
    HotelTransaction.distinct('companyName', { status: { $ne: 'void' } }),
    PosTransaction.distinct('companyName', { status: { $ne: 'void' } }),
    HotelWalkInTransaction.distinct('companyName', { status: { $ne: 'void' } }),
    BanquetReservation.distinct('companyName', { isActive: true, billStatus: { $ne: 'unbilled' } }),
    HotelCompany.distinct('name').catch(() => []),
  ]);
  const seen = new Map([[TOURIST.toLowerCase(), TOURIST]]); // case-insensitive de-dupe, keep first spelling; TOURIST always offered
  lists.flat().forEach((n) => {
    const v = String(n || '').trim();
    if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  });
  const data = [...seen.values()].sort((a, b) => a.localeCompare(b));
  res.status(200).json({ success: true, status: 200, count: data.length, data });
});

// Party Ledger Group Summary (2026-10-26) — Tally-style "Group Summary / Sundry Debtors" for ALL
// parties in a date range. Same debit/credit rules as getPartyLedger but no party filter: fetches
// everything, groups by party, returns { party, opening, debit, credit, closing }[].
const getPartyLedgerSummary = catchAsync(async (req, res) => {
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo   = String(req.query.dateTo   || '').trim();

  const entries = [];

  // ── 1. All hotel checkouts ────────────────────────────────────────────────────────────────────
  const hotelTxs = await HotelTransaction.find({ status: { $ne: 'void' }, active: { $ne: false } })
    .select('billNo invoiceNumber guestName companyName totalAmount totalPaid paymentMethod splitPayments status paidAt businessDate settledFromPendingAt booking mergedBookings restaurantBillIds banquetBillIds otherServiceBillIds').lean();

  const txByBooking = new Map();
  const claimRest = new Map(); const claimBanq = new Map(); const claimOther = new Map();
  hotelTxs.forEach((tx) => {
    [tx.booking, ...(tx.mergedBookings || [])].filter(Boolean).forEach((b) => { if (!txByBooking.has(String(b))) txByBooking.set(String(b), tx); });
    (tx.restaurantBillIds   || []).forEach((id) => claimRest.set(String(id), tx));
    (tx.banquetBillIds      || []).forEach((id) => claimBanq.set(String(id), tx));
    (tx.otherServiceBillIds || []).forEach((id) => claimOther.set(String(id), tx));
  });

  const bookingIds = [...txByBooking.keys()];
  const restDocs = (claimRest.size || bookingIds.length)
    ? await PosTransaction.find({
        status: { $ne: 'void' },
        $or: [{ _id: { $in: [...claimRest.keys()] } }, { hotelBookingId: { $in: bookingIds }, postToRoom: true, settledViaHotel: true, ...ROOM_CHARGED }],
      }).select('billNo invoiceNumber totalPaid roomPostAmount paidAt businessDate hotelBookingId paymentMethod splitPayments settledViaHotel roomSettledAt').lean()
    : [];
  const banqDocs = claimBanq.size
    ? await BanquetReservation.find({ _id: { $in: [...claimBanq.keys()] } })
        .select('reservationId billNumber billFinalAmount billBusinessDate billPaidAt updatedAt billPaymentMethod billSplitPayments billSettledViaHotel').lean()
    : [];
  const otherDocs = claimOther.size
    ? await HotelWalkInTransaction.find({ _id: { $in: [...claimOther.keys()] }, status: { $ne: 'void' } })
        .select('billNo invoiceNumber totalAmount totalPaid paidAt businessDate paymentMethod splitPayments settled settledMethod').lean()
    : [];

  const bundledByTx = new Map();
  const addBundled = (tx, bill) => {
    if (!tx) return;
    const k = String(tx._id);
    if (!bundledByTx.has(k)) bundledByTx.set(k, []);
    bundledByTx.get(k).push(bill);
  };
  const hotelBillNo2 = (tx) => tx.billNo || tx.invoiceNumber || '—';
  const hotelParty2  = (tx) => ({ party: partyOf(tx.companyName), matchText: matchTextOf(tx.companyName, tx.guestName) });

  // See the matching comment + settledBeforeParent helper on getPartyLedger's restDocs/banqDocs
  // loops above (2026-11-03 fix; 2026-11-06 fix — compare against tx.paidAt, not tx._id).
  const settledBeforeParent2 = (settledAt, tx) => !!(settledAt && tx?.paidAt && settledAt < new Date(tx.paidAt));
  restDocs.forEach((b) => {
    const tx = claimRest.get(String(b._id)) || txByBooking.get(String(b.hotelBookingId));
    if (!tx) return;
    if (b.settledViaHotel && !isStillOnRoom(b.paymentMethod, b.splitPayments) && settledBeforeParent2(b.roomSettledAt, tx)) return;
    addBundled(tx, { source: 'restaurant', billNo: b.billNo || b.invoiceNumber || '—', amount: num(b.roomPostAmount) || num(b.totalPaid), date: b.businessDate || istDay(b.paidAt) });
  });
  banqDocs.forEach((b) => {
    const tx = claimBanq.get(String(b._id));
    if (!tx) return;
    if (b.billSettledViaHotel && !isStillOnRoom(b.billPaymentMethod, b.billSplitPayments) && settledBeforeParent2(b.billPaidAt, tx)) return;
    addBundled(tx, { source: 'banquet', billNo: b.billNumber || b.reservationId || '—', amount: num(b.billFinalAmount), date: b.billBusinessDate || istDay(b.billPaidAt || b.updatedAt) });
  });
  otherDocs.forEach((b) => {
    // Always bundled — see the matching comment on the main getPartyLedger's otherDocs loop above.
    addBundled(claimOther.get(String(b._id)), { source: 'other-services', billNo: b.billNo || b.invoiceNumber || '—', amount: num(b.totalAmount) || num(b.totalPaid), date: b.businessDate || istDay(b.paidAt) });
  });

  hotelTxs.forEach((tx) => {
    const billNo  = hotelBillNo2(tx);
    const pending = tx.status === 'settlement_pending';
    const bundled = bundledByTx.get(String(tx._id)) || [];
    const bundledSum = bundled.reduce((s, b) => s + b.amount, 0);
    const roomOnly = Math.max(0, num(tx.totalAmount) - bundledSum);
    const roomDate = tx.businessDate || istDay(tx.paidAt);
    entries.push({ date: roomDate, ...hotelParty2(tx), debit: r2(roomOnly), credit: 0 });
    creditsFor({ method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: !pending,
      date: istDay(tx.settledFromPendingAt || tx.paidAt), billNo, ...hotelParty2(tx), source: 'hotel' })
      .forEach((c) => entries.push({ date: c.date, party: c.party, matchText: c.matchText, debit: 0, credit: c.credit }));
  });

  // ── 2-4. All Restaurant / Other Services / Banquet ────────────────────────────────────────────
  const posTxs = await PosTransaction.find({ status: { $ne: 'void' } })
    .select('billNo invoiceNumber custName companyName totalPaid paymentMethod splitPayments paidAt businessDate btcSettledAt roomSettledAt').lean();
  const walkIns = await HotelWalkInTransaction.find({ status: { $ne: 'void' } })
    .select('billNo invoiceNumber guestName companyName totalAmount totalPaid paymentMethod settledMethod splitPayments settled settledAt paidAt businessDate hotelBookingId').lean();
  const banquets = await BanquetReservation.find({ isActive: true, billStatus: { $ne: 'unbilled' } })
    .select('reservationId billNumber guestName companyName billFinalAmount billPaymentMethod billSplitPayments billBusinessDate billPaidAt billSettledFromPendingAt billHotelBookingId updatedAt').lean();

  posTxs.forEach((tx) => {
    const party = partyOf(tx.companyName);
    const matchText = matchTextOf(tx.companyName, tx.custName);
    entries.push({ date: tx.businessDate || istDay(tx.paidAt), party, matchText, debit: r2(num(tx.totalPaid)), credit: 0 });
    creditsFor({ method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: !!tx.btcSettledAt,
      date: istDay(tx.btcSettledAt || tx.roomSettledAt || tx.paidAt), billNo: '', party, matchText, source: 'restaurant' })
      .forEach((c) => entries.push({ date: c.date, party, matchText, debit: 0, credit: c.credit }));
  });

  walkIns.forEach((tx) => {
    const party = partyOf(tx.companyName);
    const matchText = matchTextOf(tx.companyName, tx.guestName);
    entries.push({ date: tx.businessDate || istDay(tx.paidAt), party, matchText, debit: r2(num(tx.totalAmount) || num(tx.totalPaid)), credit: 0 });
    const pm = String(tx.paymentMethod || '').toLowerCase();
    if (DEFERRED.has(pm)) {
      // Always credit a genuinely-settled Other Services bill here — see the matching comment on
      // getPartyLedger's walkIns.forEach above.
      const sm = String(tx.settledMethod || '').toLowerCase();
      if (tx.settled && sm && !DEFERRED.has(sm)) {
        entries.push({ date: istDay(tx.settledAt || tx.paidAt), party, matchText, debit: 0, credit: r2(num(tx.totalAmount) || num(tx.totalPaid)) });
      }
    } else {
      creditsFor({ method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: true,
        date: istDay(tx.settledAt || tx.paidAt), billNo: '', party, matchText, source: 'other-services' })
        .forEach((c) => entries.push({ date: c.date, party, matchText, debit: 0, credit: c.credit }));
    }
  });

  banquets.forEach((r) => {
    const party = partyOf(r.companyName);
    const matchText = matchTextOf(r.companyName, r.guestName);
    entries.push({ date: r.billBusinessDate || istDay(r.billPaidAt || r.updatedAt), party, matchText, debit: r2(num(r.billFinalAmount)), credit: 0 });
    if (r.billHotelBookingId) return;
    const btcPending = String(r.billPaymentMethod || '').toLowerCase() === 'btc' && !r.billSettledFromPendingAt;
    creditsFor({ method: r.billPaymentMethod, total: r.billFinalAmount, splitArr: r.billSplitPayments, settled: !btcPending,
      date: istDay(r.billSettledFromPendingAt || r.billPaidAt || r.updatedAt), billNo: '', party, matchText, source: 'banquet' })
      .forEach((c) => entries.push({ date: c.date, party, matchText, debit: 0, credit: c.credit }));
  });

  // ── Group by party + date range ────────────────────────────────────────────────────────────────
  canonicalizeParties(entries);
  const partyMap = new Map();
  entries.filter((e) => e.date).forEach((e) => {
    if (!partyMap.has(e.party)) partyMap.set(e.party, { party: e.party, opening: 0, debit: 0, credit: 0 });
    const p = partyMap.get(e.party);
    if (dateFrom && e.date < dateFrom) { p.opening = r2(p.opening + e.debit - e.credit); return; }
    if (dateTo && e.date > dateTo) return;
    p.debit  = r2(p.debit  + e.debit);
    p.credit = r2(p.credit + e.credit);
  });

  const data = [...partyMap.values()]
    .map((p) => ({ ...p, closing: r2(p.opening + p.debit - p.credit) }))
    .filter((p) => p.opening !== 0 || p.debit !== 0 || p.credit !== 0)
    .sort((a, b) => a.party.localeCompare(b.party));

  res.status(200).json({ success: true, status: 200, data });
});

// Third Party Ledger (2026-11-05, Teesta Kolkata request) — same idea as Party Ledger, but the
// "party" is the OTA/booking channel (HotelBooking.bookedVia) instead of a company. Scope is
// deliberately HOTEL ROOM REVENUE ONLY (debit = roomOnly, same bundling-subtraction math as
// getPartyLedgerSummary's hotel block below, copied verbatim then re-keyed) — Restaurant/Banquet/
// Other-Services spend essentially never flows through an OTA's own billing, and reusing every
// bundling edge case from Party Ledger for sources that don't belong in an OTA reconciliation
// would only add bug surface to an already bundling-sensitive module for no real benefit.
// Channel = whatever HotelBooking.bookedVia was set to, exactly the same "just use the field,
// no extra gate" convention Party Ledger itself uses for companyName (2026-11-05 fix — an
// earlier draft also required HotelBookedVia.isOta:true, a manually-ticked checkbox that
// defaults OFF on every Booked Via master entry, so a real tenant's Agoda/MakeMyTrip bookings
// never showed up until someone separately ticked that box; dropped, matching user's explicit
// correction). A booking with no bookedVia at all (walk-in/direct) has nothing to attribute to a
// channel, so it's still excluded — not every booking belongs in a third-party ledger, just ones
// with no channel recorded.
// Read-only, same as Party Ledger — no field is written anywhere.
const channelOf = (bookedVia) => String(bookedVia || '').trim();

const getThirdPartyLedgerSummary = catchAsync(async (req, res) => {
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo   = String(req.query.dateTo   || '').trim();

  const hotelTxs = await HotelTransaction.find({ status: { $ne: 'void' }, active: { $ne: false } })
    .select('billNo invoiceNumber guestName companyName totalAmount totalPaid paymentMethod splitPayments status paidAt businessDate settledFromPendingAt booking mergedBookings restaurantBillIds banquetBillIds otherServiceBillIds')
    .populate('booking', 'bookedVia')
    .lean();

  // Any booking with a recorded channel — same bundling discovery as getPartyLedgerSummary
  // (restDocs/banqDocs/otherDocs), scoped to just these transactions' ids.
  const otaTxs = hotelTxs.filter((tx) => channelOf(tx.booking?.bookedVia));
  if (!otaTxs.length) {
    return res.status(200).json({ success: true, status: 200, data: [] });
  }

  const claimRest = new Map(); const claimBanq = new Map(); const claimOther = new Map();
  otaTxs.forEach((tx) => {
    (tx.restaurantBillIds   || []).forEach((id) => claimRest.set(String(id), tx));
    (tx.banquetBillIds      || []).forEach((id) => claimBanq.set(String(id), tx));
    (tx.otherServiceBillIds || []).forEach((id) => claimOther.set(String(id), tx));
  });

  const restDocs = claimRest.size
    ? await PosTransaction.find({ _id: { $in: [...claimRest.keys()] }, status: { $ne: 'void' } })
        .select('billNo invoiceNumber totalPaid roomPostAmount paidAt businessDate paymentMethod splitPayments settledViaHotel roomSettledAt').lean()
    : [];
  const banqDocs = claimBanq.size
    ? await BanquetReservation.find({ _id: { $in: [...claimBanq.keys()] } })
        .select('reservationId billNumber billFinalAmount billBusinessDate billPaidAt updatedAt billPaymentMethod billSplitPayments billSettledViaHotel').lean()
    : [];
  const otherDocs = claimOther.size
    ? await HotelWalkInTransaction.find({ _id: { $in: [...claimOther.keys()] }, status: { $ne: 'void' } })
        .select('billNo invoiceNumber totalAmount totalPaid paidAt businessDate').lean()
    : [];

  const bundledByTx = new Map();
  const addBundled = (tx, bill) => {
    if (!tx) return;
    const k = String(tx._id);
    if (!bundledByTx.has(k)) bundledByTx.set(k, []);
    bundledByTx.get(k).push(bill);
  };
  // Same settledBeforeParent rule as getPartyLedgerSummary — see that function's comment
  // (2026-11-06 fix — compare against tx.paidAt, not tx._id; 2026-11-20 fix — gate it behind
  // isStillOnRoom, see that helper's comment near ROOM_CHARGED above).
  const settledBeforeParent = (settledAt, tx) => !!(settledAt && tx?.paidAt && settledAt < new Date(tx.paidAt));
  restDocs.forEach((b) => {
    const tx = claimRest.get(String(b._id));
    if (!tx) return;
    if (b.settledViaHotel && !isStillOnRoom(b.paymentMethod, b.splitPayments) && settledBeforeParent(b.roomSettledAt, tx)) return;
    addBundled(tx, { amount: num(b.roomPostAmount) || num(b.totalPaid) });
  });
  banqDocs.forEach((b) => {
    const tx = claimBanq.get(String(b._id));
    if (!tx) return;
    if (b.billSettledViaHotel && !isStillOnRoom(b.billPaymentMethod, b.billSplitPayments) && settledBeforeParent(b.billPaidAt, tx)) return;
    addBundled(tx, { amount: num(b.billFinalAmount) });
  });
  otherDocs.forEach((b) => {
    addBundled(claimOther.get(String(b._id)), { amount: num(b.totalAmount) || num(b.totalPaid) });
  });

  const entries = [];
  otaTxs.forEach((tx) => {
    const channel = channelOf(tx.booking?.bookedVia);
    const bundled = bundledByTx.get(String(tx._id)) || [];
    const bundledSum = bundled.reduce((s, b) => s + b.amount, 0);
    const roomOnly = Math.max(0, num(tx.totalAmount) - bundledSum);
    entries.push({ date: tx.businessDate || istDay(tx.paidAt), channel, debit: r2(roomOnly), credit: 0 });

    const pending = tx.status === 'settlement_pending';
    creditsFor({
      method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: !pending,
      date: istDay(tx.settledFromPendingAt || tx.paidAt), billNo: '', party: channel, matchText: '', source: 'hotel',
    }).forEach((c) => entries.push({ date: c.date, channel, debit: 0, credit: c.credit }));
  });

  const channelMap = new Map();
  entries.filter((e) => e.date).forEach((e) => {
    if (!channelMap.has(e.channel)) channelMap.set(e.channel, { channel: e.channel, opening: 0, debit: 0, credit: 0 });
    const c = channelMap.get(e.channel);
    if (dateFrom && e.date < dateFrom) { c.opening = r2(c.opening + e.debit - e.credit); return; }
    if (dateTo && e.date > dateTo) return;
    c.debit  = r2(c.debit  + e.debit);
    c.credit = r2(c.credit + e.credit);
  });

  const data = [...channelMap.values()]
    .map((c) => ({ ...c, closing: r2(c.opening + c.debit - c.credit) }))
    .filter((c) => c.opening !== 0 || c.debit !== 0 || c.credit !== 0)
    .sort((a, b) => a.channel.localeCompare(b.channel));

  res.status(200).json({ success: true, status: 200, data });
});

// Detail drill-down — one channel's individual room-sale/receipt lines, same shape as
// getPartyLedger's rows but for one OTA channel instead of one company.
const getThirdPartyLedger = catchAsync(async (req, res) => {
  const search = String(req.query.channel || '').trim();
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo   = String(req.query.dateTo   || '').trim();
  if (!search) throw new ErrorHandler('channel is required', 400);

  const hotelTxs = await HotelTransaction.find({ status: { $ne: 'void' }, active: { $ne: false } })
    .select('billNo invoiceNumber guestName companyName totalAmount totalPaid paymentMethod splitPayments status paidAt businessDate settledFromPendingAt booking restaurantBillIds banquetBillIds otherServiceBillIds')
    .populate('booking', 'bookedVia')
    .lean();

  const otaTxs = hotelTxs.filter((tx) => channelOf(tx.booking?.bookedVia) === search);

  const claimRest = new Map(); const claimBanq = new Map(); const claimOther = new Map();
  otaTxs.forEach((tx) => {
    (tx.restaurantBillIds   || []).forEach((id) => claimRest.set(String(id), tx));
    (tx.banquetBillIds      || []).forEach((id) => claimBanq.set(String(id), tx));
    (tx.otherServiceBillIds || []).forEach((id) => claimOther.set(String(id), tx));
  });

  const restDocs = claimRest.size
    ? await PosTransaction.find({ _id: { $in: [...claimRest.keys()] }, status: { $ne: 'void' } })
        .select('billNo invoiceNumber totalPaid roomPostAmount paidAt businessDate paymentMethod splitPayments settledViaHotel roomSettledAt').lean()
    : [];
  const banqDocs = claimBanq.size
    ? await BanquetReservation.find({ _id: { $in: [...claimBanq.keys()] } })
        .select('reservationId billNumber billFinalAmount billBusinessDate billPaidAt updatedAt billPaymentMethod billSplitPayments billSettledViaHotel').lean()
    : [];
  const otherDocs = claimOther.size
    ? await HotelWalkInTransaction.find({ _id: { $in: [...claimOther.keys()] }, status: { $ne: 'void' } })
        .select('billNo invoiceNumber totalAmount totalPaid paidAt businessDate').lean()
    : [];

  const bundledByTx = new Map();
  const addBundled = (tx, bill) => {
    if (!tx) return;
    const k = String(tx._id);
    if (!bundledByTx.has(k)) bundledByTx.set(k, []);
    bundledByTx.get(k).push(bill);
  };
  // Same settledBeforeParent rule as getPartyLedgerSummary — see that function's comment
  // (2026-11-06 fix — compare against tx.paidAt, not tx._id; 2026-11-20 fix — gate it behind
  // isStillOnRoom, see that helper's comment near ROOM_CHARGED above).
  const settledBeforeParent = (settledAt, tx) => !!(settledAt && tx?.paidAt && settledAt < new Date(tx.paidAt));
  restDocs.forEach((b) => {
    const tx = claimRest.get(String(b._id));
    if (!tx) return;
    if (b.settledViaHotel && !isStillOnRoom(b.paymentMethod, b.splitPayments) && settledBeforeParent(b.roomSettledAt, tx)) return;
    addBundled(tx, { amount: num(b.roomPostAmount) || num(b.totalPaid) });
  });
  banqDocs.forEach((b) => {
    const tx = claimBanq.get(String(b._id));
    if (!tx) return;
    if (b.billSettledViaHotel && !isStillOnRoom(b.billPaymentMethod, b.billSplitPayments) && settledBeforeParent(b.billPaidAt, tx)) return;
    addBundled(tx, { amount: num(b.billFinalAmount) });
  });
  otherDocs.forEach((b) => {
    addBundled(claimOther.get(String(b._id)), { amount: num(b.totalAmount) || num(b.totalPaid) });
  });

  const entries = [];
  otaTxs.forEach((tx) => {
    const billNo = tx.billNo || tx.invoiceNumber || '—';
    const bundled = bundledByTx.get(String(tx._id)) || [];
    const bundledSum = bundled.reduce((s, b) => s + b.amount, 0);
    const roomOnly = Math.max(0, num(tx.totalAmount) - bundledSum);
    entries.push({
      date: tx.businessDate || istDay(tx.paidAt), billNo, guestName: tx.guestName || '',
      voucherType: 'FO Bill', particulars: 'ROOM SALES', debit: r2(roomOnly), credit: 0,
    });
    const pending = tx.status === 'settlement_pending';
    creditsFor({
      method: tx.paymentMethod, total: tx.totalPaid, splitArr: tx.splitPayments, settled: !pending,
      date: istDay(tx.settledFromPendingAt || tx.paidAt), billNo, party: '', matchText: '', source: 'hotel',
    }).forEach((c) => entries.push({ date: c.date, billNo: c.billNo, guestName: tx.guestName || '', voucherType: c.voucherType, particulars: c.particulars, debit: 0, credit: c.credit }));
  });

  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (b.debit > 0) - (a.debit > 0)));

  let opening = 0;
  const inRange = [];
  entries.forEach((e) => {
    if (!e.date) return;
    if (dateFrom && e.date < dateFrom) { opening += e.debit - e.credit; return; }
    if (dateTo && e.date > dateTo) return;
    inRange.push(e);
  });
  opening = r2(opening);

  let running = opening;
  const rows = inRange.map((e) => { running = r2(running + e.debit - e.credit); return { ...e, balance: running }; });
  const totalDebit  = r2(rows.reduce((s, e) => s + e.debit, 0));
  const totalCredit = r2(rows.reduce((s, e) => s + e.credit, 0));

  res.status(200).json({
    success: true, status: 200, message: 'Third party ledger fetched successfully',
    data: { channel: search, dateFrom, dateTo, opening, totalDebit, totalCredit, closing: r2(opening + totalDebit - totalCredit), count: rows.length, rows },
  });
});

module.exports = {
  getPartyLedger, getPartyLedgerParties, getPartyLedgerSummary,
  getThirdPartyLedger, getThirdPartyLedgerSummary,
};
