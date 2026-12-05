import { useMemo, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { gstRateEachSide, resolveGstRate } from '../../../utils/hotelGst';
import useAuth from '../../../hooks/useAuth';
import { normalizeRole } from '../../../utils/accessControl';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme, alpha } from '@mui/material/styles';

import { fetchRestaurantBillsByBooking, fetchBanquetBillsByBooking, fetchOtherServiceBillsByBooking, settleOtherServiceBill, retagWalkInRoom, fetchBookingById, updateBooking, fetchCheckedInBookings } from '../../../api/hotel';
import { settleBillingEntry, retagTransactionRoom } from '../../../api/restaurant';

import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import AddCardRoundedIcon from '@mui/icons-material/AddCardRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LinkOffRoundedIcon from '@mui/icons-material/LinkOffRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmt = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);

const fmtDate = (d) => {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fmtShort = (d) => {
  if (!d) return '';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

function nightsBetween(d1, d2) {
  if (!d1 || !d2) return 0;
  return Math.max(0, Math.round((new Date(String(d2).slice(0, 10)) - new Date(String(d1).slice(0, 10))) / 86400000));
}

function buildRoomSegments(booking, room) {
  const history = (booking?.roomTransferHistory || []).filter((h) => h.type === 'shift');
  if (!history.length) return null;
  const sorted  = [...history].sort((a, b) => new Date(a.date) - new Date(b.date));
  const periods = booking?.ratePeriods || [];

  // Try to enrich each segment with rate/plan/discount from the matching rate period (same date
  // range). planCharge (2026-07-16) — a manually overridden Plan Rate is saved per-period; without
  // reading it here, the aggregate Food Plan row below fell back to a fresh master-rate recompute
  // (booking.foodPlan.extraCharge), ignoring the override for any shift-history booking.
  // roomRate (2026-08-22 fix, same as HotelBillingDialog.jsx's buildRoomSegments — this is that
  // exact function duplicated per this codebase's convention, brain.md §106) — this used to only
  // enrich planCharge/discount, leaving the rate itself to always come from
  // prevRoomRate/fromRoom.rate/room.rate (the ROOM's own flat master rate) even when a real quoted
  // ratePeriods entry already existed for that exact date range, showing guests/staff a wrong
  // running-stay estimate during check-in that would then also mismatch the eventual real bill.
  const enrich = (fromDate, toDate) => {
    const from = String(fromDate || '').slice(0, 10);
    const to   = String(toDate   || '').slice(0, 10);
    const p    = periods.find(
      (p) => String(p.fromDate || '').slice(0, 10) === from && String(p.toDate || '').slice(0, 10) === to
    );
    return p
      ? { roomRate: p.roomRate != null ? Number(p.roomRate) : null, planCode: p.foodPlan?.code || '', discount: Number(p.discount) || 0, planCharge: Number(p.planCharge) || 0, matched: true }
      : { roomRate: null, planCode: '', discount: 0, planCharge: 0, matched: false };
  };

  const segments = [];
  let segStart = booking.arrivalDate;
  for (const entry of sorted) {
    const n = nightsBetween(segStart, entry.date);
    const enriched = enrich(segStart, entry.date);
    const r = enriched.roomRate != null ? enriched.roomRate : (entry.prevRoomRate || entry.fromRoom?.rate || 0);
    segments.push({ roomNumber: entry.fromRoom?.roomNumber || '?', rate: r, nights: n, charges: r * n, ...enriched });
    segStart = entry.date;
  }
  // Current room's segment always runs to the LIVE booking.departureDate, not the
  // shiftDepartureDate snapshot taken at shift time — see matching comment in
  // HotelBillingDialog.jsx's buildRoomSegments (agent.md §12 production incident).
  const depDate = booking.departureDate;
  const n       = nightsBetween(segStart, depDate);
  const enriched = enrich(segStart, depDate);
  const r       = enriched.roomRate != null ? enriched.roomRate : (Number(room?.rate) || 0);
  segments.push({ roomNumber: room?.roomNumber || '?', rate: r, nights: n, charges: r * n, ...enriched });
  return segments.filter((s) => s.nights > 0);
}

// When the booking's date-wise ratePeriods are tagged with a `room` (agent.md §20.12
// per-room rate plans), that room's own periods are authoritative — each period already
// bakes in its own rate/discount/pax/food-plan combination. Rooms without any tagged
// period fall back to the flat rate × nights + linkedRoomFoodPlans calculation.
function buildLinkedRoomBilling(booking, nights, pax = 1) {
  const linked = booking?.linkedRooms || [];
  if (!linked.length || linked[0]?.roomNumber == null) return null;
  const primary = booking?.room;
  if (!primary?.roomNumber) return null;
  const n = Math.max(1, nights || 1);
  return [primary, ...linked].map((r, i) => {
    const roomPeriods = (booking?.ratePeriods || []).filter(
      (p) => p.room && String(p.room?._id || p.room) === String(r._id)
    );

    if (roomPeriods.length) {
      const periods = roomPeriods.map((p) => {
        const pNights = Number(p.nights) || 0;
        const factor  = 1 - (Number(p.discount) || 0) / 100;
        // Plan Discount % (2026-09-27, agent.md) — separate from the room's own factor above.
        const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
        return {
          fromDate: p.fromDate, toDate: p.toDate, nights: pNights,
          roomRate: Number(p.roomRate) || 0, planCharge: Number(p.planCharge) || 0,
          discount: Number(p.discount) || 0, planDiscount: Number(p.planDiscount) || 0, pax: Number(p.pax) || 1,
          planCode: p.foodPlan?.code || '',
          roomCharges: (Number(p.roomRate) || 0) * pNights * factor,
          planCharges: (Number(p.planCharge) || 0) * pNights * planFactor,
          amount: Number(p.amount) || 0,
        };
      });
      const roomCharges = periods.reduce((s, p) => s + p.roomCharges, 0);
      const planCharges = periods.reduce((s, p) => s + p.planCharges, 0);
      const charges     = periods.reduce((s, p) => s + p.amount, 0);
      const planPeriod  = periods.find((p) => p.planCharge > 0);
      return {
        roomNumber: r.roomNumber || '?',
        rate:       roomCharges / n,
        planCharge: planCharges / n,
        planCode:   planPeriod?.planCode || '',
        hasPlan:    planCharges > 0,
        nights:     n,
        roomCharges, planCharges, charges,
        isPrimary:  i === 0,
        periods,
      };
    }

    const roomRate = Number(r.rate) || 0;
    const fp = i === 0
      ? (booking?.foodPlan || null)
      : (booking?.linkedRoomFoodPlans || []).find(
          (lfp) => String(lfp.room?._id || lfp.room) === String(r._id)
        )?.foodPlan || null;
    const planCharge = (Number(fp?.extraCharge) || 0) * pax;
    return {
      roomNumber:  r.roomNumber || '?',
      rate:        roomRate,
      planCharge,
      planCode:    fp?.code    || '',
      hasPlan:     planCharge > 0,
      nights:      n,
      roomCharges: roomRate * n,
      planCharges: planCharge * n,
      charges:     (roomRate + planCharge) * n,
      isPrimary:   i === 0,
      periods:     null,
      pax,
    };
  });
}

// ─── Print ────────────────────────────────────────────────────────────────────

function printGuestAccount({ booking, room, nights, roomRows, hasRatePeriods, otherServices, otherServicesTotal,
  cgstAmount, sgstAmount, accomCgst5, accomCgst18, servicesCgst, servicesSgst, restaurantTotal, restaurantBills,
  banquetTotal, banquetBills, otherServiceBills,
  grossTotal, advancePaid, balanceDue, gstRegistered, printConfig, roomJourney }) {

  const h    = printConfig || {};
  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const HOTEL_SAC = '996311';

  // Per-rate service GST breakdown
  const _svc5  = gstRegistered ? (otherServices || []).filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0)  : 0;
  const _svc18 = gstRegistered ? (otherServices || []).filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0) : 0;
  const _cgst5  = Math.round(_svc5  * 0.025 * 100) / 100;
  const _cgst18 = Math.round(_svc18 * 0.09  * 100) / 100;

  const roomHtml = roomRows.map((seg, i) => `
    <tr>
      <td class="cn">${i + 1}</td>
      <td>Room ${seg.roomNumber} — ${seg.description || 'Accommodation'}</td>
      ${hasRatePeriods ? `<td class="cn">${seg.planCode || '—'}</td>` : ''}
      ${hasRatePeriods ? `<td class="cn">${(seg.discount || 0) > 0 ? `${seg.discount}%` : '—'}</td>` : ''}
      ${hasRatePeriods ? `<td class="cr">${(seg.extraBedAmount || 0) > 0 ? '₹' + Number(seg.extraBedAmount).toFixed(2) : '—'}</td>` : ''}
      <td class="cr">₹${Number(seg.displayRate ?? seg.rate).toFixed(2)}</td>
      <td class="cn">${seg.nights}</td>
      <td class="cr">₹${Number(seg.charges).toFixed(2)}</td>
    </tr>`).join('');

  // roomPostAmount (2026-07-10): a split restaurant bill where only one leg was posted to the
  // room owes just that leg's amount here, not the whole totalPaid (banquet bills have no such
  // field, so this safely falls through to totalPaid for them as before).
  const txAmtFn = (t) => Number(t.roomPostAmount) || Number(t.totalPaid) || (Number(t.subtotal) + Number(t.taxAmount) + Number(t.serviceCharge));
  const isRoomFn = (t) => !!(t.postToRoom) || t.paymentMethod === 'room';
  // Room-service Bar item (agent.md 2026-09-10) — orderType stays "room-service", never "bar".
  const isBarFn  = (t) => t.order?.orderType === 'bar' || (t.order?.orderType === 'room-service' && t.order?.roomServiceBillMode === 'bar');
  const restBillsAll = (Array.isArray(restaurantBills) ? restaurantBills : []).filter(t => !t.isPendingOrder);
  const restFoodBills = restBillsAll.filter(t => !isBarFn(t));
  const restBarBills  = restBillsAll.filter(isBarFn);

  // Same row-rendering + totals logic for every bucket — Food/Bar split 2026-07-05, reused
  // as-is for Banquet Functions (2026-07-08) since both are just { hotelRoomNumber, billNo,
  // paidAt, totalPaid, paymentMethod, postToRoom }-shaped bills.
  const renderRestBucket = (bills, noun = 'restaurant') => {
    const roomTotal   = bills.filter(isRoomFn).reduce((s, t) => s + txAmtFn(t), 0);
    const btcTotal    = bills.filter(t => !isRoomFn(t) && t.paymentMethod === 'btc').reduce((s, t) => s + txAmtFn(t), 0);
    const directTotal = bills.filter(t => !isRoomFn(t) && t.paymentMethod !== 'btc').reduce((s, t) => s + txAmtFn(t), 0);
    const html = bills.length
      ? bills.map((tx, i) => {
          const isRoom  = isRoomFn(tx);
          const isBtcP  = !isRoom && tx.paymentMethod === 'btc';
          const pmLabelP = isRoom ? 'Posted' : isBtcP ? 'BTC' : (tx.paymentMethod || 'paid').toUpperCase();
          const pmColorP = isRoom ? '#2e7d32' : isBtcP ? '#d97706' : '#1565c0';
          const roomNo  = tx.hotelRoomNumber || room?.roomNumber || '—';
          const amt     = txAmtFn(tx);
          const statusTd = `<td style="text-align:center;color:${pmColorP};font-weight:700;">${pmLabelP}</td>`;
          return `
    <tr>
      <td class="cn">${i + 1}</td>
      <td class="cn">${roomNo}</td>
      <td>${tx.billNo || tx.invoiceNumber || `${noun === 'banquet' ? 'Banquet' : 'Restaurant'} Bill`}</td>
      <td>${tx.paidAt ? new Date(tx.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
      <td class="cr">₹${Number(amt).toFixed(2)}</td>
      ${statusTd}
    </tr>`;
        }).join('')
      : `<tr><td colspan="6" class="empty">No ${noun} bills posted to this room</td></tr>`;
    return { roomTotal, btcTotal, directTotal, html };
  };

  const restFood = renderRestBucket(restFoodBills);
  const restBar  = renderRestBucket(restBarBills);
  const banquet  = renderRestBucket(Array.isArray(banquetBills) ? banquetBills : [], 'banquet');
  // Aggregates — used where the print still needs a single combined figure (none currently, kept
  // for parity with the on-screen dialog's naming in case future sections need it).
  const restRoomTotal   = restFood.roomTotal + restBar.roomTotal;
  const restBtcTotal    = restFood.btcTotal + restBar.btcTotal;
  const restDirectTotal = restFood.directTotal + restBar.directTotal;

  const svcHtml = otherServices.length
    ? otherServices.map((s, i) => {
        const label   = s.serviceName || s.description || 'Service';
        const notes   = s.serviceName && s.description ? s.description : '';
        const date    = s.serviceDate ? new Date(s.serviceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
        const roomNo  = s.roomNumber || room?.roomNumber || '—';
        return `
    <tr>
      <td class="cn">${i + 1}</td>
      <td class="cn">${roomNo}</td>
      <td>${label}</td>
      <td>${notes}</td>
      <td>${date}</td>
      <td class="cr">₹${Number(s.amount).toFixed(2)}</td>
    </tr>`;
      }).join('')
    : '<tr><td colspan="6" class="empty">No other services</td></tr>';

  // Individually-billed Other Services (2026-07-09) — each its own bill/status, unlike the
  // legacy booking.otherServices[] array above (kept only for bookings predating this change).
  const otherSvcBillsAll = Array.isArray(otherServiceBills) ? otherServiceBills : [];
  // btc-tagged unsettled bills are Due too, same as postToRoom (2026-08-12, brain.md §68).
  const isOtherSvcDueFn  = (t) => (!!(t.postToRoom) || t.paymentMethod === 'btc') && !t.settled;
  const otherSvcDueTotal  = otherSvcBillsAll.filter(isOtherSvcDueFn).reduce((s, t) => s + (Number(t.totalAmount) || 0), 0);
  const otherSvcPaidTotal = otherSvcBillsAll.filter((t) => !isOtherSvcDueFn(t)).reduce((s, t) => s + (Number(t.totalAmount) || 0), 0);
  const otherSvcBillsHtml = otherSvcBillsAll.length
    ? otherSvcBillsAll.map((tx, i) => {
        const isDue  = isOtherSvcDueFn(tx);
        const svc    = tx.services?.[0] || {};
        const label  = svc.serviceName || svc.description || 'Service';
        const roomNo = tx.hotelRoomNumber || room?.roomNumber || '—';
        const dateStr = tx.paidAt ? new Date(tx.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
        return `
    <tr>
      <td class="cn">${i + 1}</td>
      <td class="cn">${roomNo}</td>
      <td>${tx.billNo || tx.invoiceNumber || '—'}</td>
      <td>${label}</td>
      <td>${dateStr}</td>
      <td class="cr">₹${Number(tx.totalAmount).toFixed(2)}</td>
      <td style="text-align:center;color:${isDue ? '#d97706' : '#2e7d32'};font-weight:700;">${isDue ? 'DUE' : 'PAID'}</td>
    </tr>`;
      }).join('')
    : '<tr><td colspan="7" class="empty">No other services billed yet</td></tr>';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Guest Account — ${booking?.guestName || 'Guest'}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
  .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; }

  .hdr { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #6a1b9a; padding-bottom:8px; margin-bottom:8px; }
  .hdr-name { font-size:18px; font-weight:700; letter-spacing:1px; color:#6a1b9a; }
  .hdr-logo { max-height:80px; max-width:220px; object-fit:contain; }
  .hdr-logo.pos-left  { position:absolute; left:0; top:0; }
  .hdr-logo.pos-right { position:absolute; right:0; top:0; }
  .hdr-logo.pos-center{ display:block; margin:0 auto 6px; }
  .hdr-sub  { font-size:10px; color:#555; margin-top:2px; line-height:1.6; }

  .inv-bar { background:#6a1b9a; color:#fff; text-align:center; font-weight:700;
             font-size:13px; padding:5px 0; letter-spacing:1.5px; margin:8px 0; }

  .sec { background:#6a1b9a; color:#fff; padding:3.5px 10px; font-weight:700;
         font-size:10.5px; margin-top:10px; letter-spacing:0.3px; }
  .sec.blue { background:#1565c0; }
  .sec.orange { background:#e65100; }
  .sec.teal { background:#00695c; }

  .guest-grid { display:grid; grid-template-columns:1fr 1fr; border:1px solid #ccc; border-top:none; }
  .dc { padding:4px 10px; border-bottom:1px solid #eee; font-size:10.5px; display:flex; gap:5px; }
  .dc:nth-child(odd) { border-right:1px solid #eee; }
  .dc.full { grid-column:1 / -1; }
  .lbl { font-weight:600; min-width:120px; color:#555; flex-shrink:0; }

  table.items { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
  table.items thead th { background:#f3e5f5; padding:5px 8px; text-align:left;
                          border-bottom:1px solid #ce93d8; font-size:10.5px; }
  table.items thead th.blue-head { background:#e3f2fd; border-bottom-color:#90caf9; }
  table.items thead th.orange-head { background:#fbe9e7; border-bottom-color:#ffab91; }
  table.items td { padding:4px 8px; border-bottom:1px solid #f0f0f0; font-size:11px; }
  table.items td.empty { text-align:center; color:#999; font-style:italic; padding:10px; }
  table.items tfoot td { font-weight:700; background:#f5f5f5; padding:5px 8px; font-size:11px; }
  .cr { text-align:right; }
  .cn { text-align:center; }

  .gst-note { font-size:10px; color:#666; padding:3px 8px; border:1px solid #ccc; border-top:none; }

  .totals { border:1px solid #ccc; border-top:none; }
  .tr     { display:flex; justify-content:space-between; padding:4.5px 12px;
            border-bottom:1px solid #eee; font-size:11px; }
  .tr.grand { font-weight:700; font-size:13px; background:#f3e5f5; padding:7px 12px; }
  .tr.adv   { color:#16a34a; font-weight:600; }
  .tr.bal   { font-weight:800; font-size:14px; background:#e8f5e9; padding:8px 12px; border-bottom:none; }

  .footer { margin-top:28px; display:grid; grid-template-columns:1fr 1fr 1fr; gap:10mm; }
  .sig { text-align:center; }
  .sig-line { border-top:1px solid #555; padding-top:5px; font-size:10px; color:#666; margin-top:18px; }

  .watermark { position:fixed; top:42%; left:50%; transform:translate(-50%,-50%) rotate(-35deg);
    font-size:72px; font-weight:900; color:rgba(106,27,154,0.05); white-space:nowrap;
    pointer-events:none; z-index:0; letter-spacing:4px; }

  @media print {
    body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .page { padding:8mm 10mm 10mm; }
    @page { size:A4 portrait; margin:5mm; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="watermark">FOLIO</div>

  <!-- Hotel header -->
  <div class="hdr">
    ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
    ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
    ${h.tel   ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
    ${h.gstin ? `<div class="hdr-sub" style="font-weight:600;">GSTIN: ${h.gstin}</div>` : ''}
  </div>

  <div class="inv-bar">GUEST ACCOUNT — FOLIO</div>

  <!-- Guest details -->
  <div class="sec">GUEST DETAILS</div>
  <div class="guest-grid">
    <div class="dc"><span class="lbl">Guest Name :</span><span>${booking?.guestName || '—'}</span></div>
    <div class="dc"><span class="lbl">Print Date :</span><span>${today}</span></div>
    <div class="dc"><span class="lbl">Phone :</span><span>${booking?.phone || '—'}</span></div>
    <div class="dc"><span class="lbl">Room No. :</span><span>${roomJourney || room?.roomNumber || '—'}</span></div>
    <div class="dc"><span class="lbl">Arrival :</span><span>${fmtDate(booking?.arrivalDate)}</span></div>
    <div class="dc"><span class="lbl">Departure :</span><span>${fmtDate(booking?.departureDate)}</span></div>
    <div class="dc"><span class="lbl">Nights :</span><span>${nights}</span></div>
    <div class="dc"><span class="lbl">Pax :</span><span>${booking?.pax || 1}</span></div>
    ${booking?.companyName ? `<div class="dc full"><span class="lbl">Company :</span><span>${booking.companyName}</span></div>` : ''}
    ${booking?.specialInstructions ? `<div class="dc full"><span class="lbl">Instructions :</span><span>${booking.specialInstructions}</span></div>` : ''}
  </div>

  <!-- Room Accommodation -->
  <div class="sec blue">ROOM ACCOMMODATION</div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn blue-head" style="width:5%">S.No</th>
        <th class="blue-head" style="${hasRatePeriods ? 'width:24%' : 'width:42%'}">Description</th>
        ${hasRatePeriods ? '<th class="cn blue-head" style="width:6%">Plan</th>' : ''}
        ${hasRatePeriods ? '<th class="cn blue-head" style="width:6%">Disc.</th>' : ''}
        ${hasRatePeriods ? '<th class="cr blue-head" style="width:11%">Extra Bed (₹)</th>' : ''}
        <th class="cr blue-head" style="width:13%">Rate/Night (₹)</th>
        <th class="cn blue-head" style="width:6%">Nts</th>
        <th class="cr blue-head" style="width:13%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>${roomHtml}</tbody>
    <tfoot>
      <tr><td colspan="${hasRatePeriods ? 7 : 4}" class="cr">Accommodation</td><td class="cr">₹${Number(roomRows.reduce((s, r) => s + r.charges, 0)).toFixed(2)}</td></tr>
    </tfoot>
  </table>
  ${gstRegistered && (accomCgst5 > 0 || accomCgst18 > 0) ? `<div class="gst-note">
    ${accomCgst5  > 0 ? `CGST @ 2.5% : ₹${Number(accomCgst5).toFixed(2)} &nbsp;|&nbsp; SGST @ 2.5% : ₹${Number(accomCgst5).toFixed(2)}` : ''}
    ${accomCgst5 > 0 && accomCgst18 > 0 ? ' &nbsp;|&nbsp; ' : ''}
    ${accomCgst18 > 0 ? `CGST @ 9% : ₹${Number(accomCgst18).toFixed(2)} &nbsp;|&nbsp; SGST @ 9% : ₹${Number(accomCgst18).toFixed(2)}` : ''}
  </div>` : ''}

  <!-- Other Services -->
  <div class="sec orange">OTHER SERVICES</div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn orange-head" style="width:5%">S.No</th>
        <th class="cn orange-head" style="width:9%">Room</th>
        <th class="orange-head" style="width:18%">Bill No</th>
        <th class="orange-head" style="width:24%">Service</th>
        <th class="orange-head" style="width:14%">Date</th>
        <th class="cr orange-head" style="width:16%">Amount (₹)</th>
        <th class="orange-head" style="width:14%;text-align:center">Status</th>
      </tr>
    </thead>
    <tbody>${otherSvcBillsHtml}</tbody>
    ${otherSvcDueTotal > 0 ? `<tfoot><tr><td colspan="5" class="cr" style="color:#d97706;">Due — Collect at Checkout</td><td class="cr" style="color:#d97706;">₹${otherSvcDueTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${otherSvcPaidTotal > 0 ? `<tfoot><tr><td colspan="5" class="cr" style="color:#2e7d32;">Paid</td><td class="cr" style="color:#2e7d32;">₹${otherSvcPaidTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
  </table>

  ${otherServices.length ? `
  <!-- Other Services (Legacy) — bookings predating individual billing (2026-07-09) -->
  <div class="sec orange">OTHER SERVICES (LEGACY)</div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn orange-head" style="width:5%">S.No</th>
        <th class="cn orange-head" style="width:10%">Room</th>
        <th class="orange-head" style="width:18%">Service</th>
        <th class="orange-head" style="width:32%">Notes</th>
        <th class="orange-head" style="width:15%">Date</th>
        <th class="cr orange-head" style="width:20%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>${svcHtml}</tbody>
    ${otherServicesTotal > 0 ? `<tfoot><tr><td colspan="5" class="cr">Services Total</td><td class="cr">₹${Number(otherServicesTotal).toFixed(2)}</td></tr></tfoot>` : ''}
  </table>
  ${otherServicesTotal > 0 && gstRegistered ? `<div class="gst-note">${_svc5 > 0 ? `CGST 2.5%: ₹${_cgst5.toFixed(2)} | SGST 2.5%: ₹${_cgst5.toFixed(2)}` : ''}${_svc5 > 0 && _svc18 > 0 ? ' &nbsp;|&nbsp; ' : ''}${_svc18 > 0 ? `CGST 9%: ₹${_cgst18.toFixed(2)} | SGST 9%: ₹${_cgst18.toFixed(2)}` : ''}</div>` : ''}` : ''}

  <!-- Restaurant (Food) -->
  <div class="sec" style="background:#2e7d32;">RESTAURANT (FOOD)</div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="background:#e8f5e9;border-bottom-color:#a5d6a7;width:6%">S.No</th>
        <th class="cn" style="background:#e8f5e9;border-bottom-color:#a5d6a7;width:10%">Room</th>
        <th style="background:#e8f5e9;border-bottom-color:#a5d6a7;width:30%">Bill No</th>
        <th style="background:#e8f5e9;border-bottom-color:#a5d6a7;width:22%">Date</th>
        <th class="cr" style="background:#e8f5e9;border-bottom-color:#a5d6a7;width:18%">Amount (₹)</th>
        <th style="background:#e8f5e9;border-bottom-color:#a5d6a7;width:14%;text-align:center">Status</th>
      </tr>
    </thead>
    <tbody>${restFood.html}</tbody>
    ${restFood.roomTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr">Collectable at Checkout</td><td class="cr" style="color:#2e7d32;">₹${restFood.roomTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${restFood.btcTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr" style="color:#d97706;">BTC — Record Only</td><td class="cr" style="color:#d97706;">₹${restFood.btcTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${restFood.directTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr" style="color:#1565c0;">Paid at Restaurant (for reference)</td><td class="cr" style="color:#1565c0;">₹${restFood.directTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
  </table>

  <!-- Restaurant (Bar) -->
  <div class="sec" style="background:#7C3AED;">RESTAURANT (BAR)</div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="background:#ede7f6;border-bottom-color:#b39ddb;width:6%">S.No</th>
        <th class="cn" style="background:#ede7f6;border-bottom-color:#b39ddb;width:10%">Room</th>
        <th style="background:#ede7f6;border-bottom-color:#b39ddb;width:30%">Bill No</th>
        <th style="background:#ede7f6;border-bottom-color:#b39ddb;width:22%">Date</th>
        <th class="cr" style="background:#ede7f6;border-bottom-color:#b39ddb;width:18%">Amount (₹)</th>
        <th style="background:#ede7f6;border-bottom-color:#b39ddb;width:14%;text-align:center">Status</th>
      </tr>
    </thead>
    <tbody>${restBar.html}</tbody>
    ${restBar.roomTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr">Collectable at Checkout</td><td class="cr" style="color:#7C3AED;">₹${restBar.roomTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${restBar.btcTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr" style="color:#d97706;">BTC — Record Only</td><td class="cr" style="color:#d97706;">₹${restBar.btcTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${restBar.directTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr" style="color:#1565c0;">Paid at Restaurant (for reference)</td><td class="cr" style="color:#1565c0;">₹${restBar.directTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
  </table>

  ${banquet.html && Array.isArray(banquetBills) && banquetBills.length ? `
  <!-- Banquet Functions -->
  <div class="sec" style="background:#1565c0;">BANQUET FUNCTIONS</div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="background:#e3f2fd;border-bottom-color:#90caf9;width:6%">S.No</th>
        <th class="cn" style="background:#e3f2fd;border-bottom-color:#90caf9;width:10%">Room</th>
        <th style="background:#e3f2fd;border-bottom-color:#90caf9;width:30%">Res. No</th>
        <th style="background:#e3f2fd;border-bottom-color:#90caf9;width:22%">Date</th>
        <th class="cr" style="background:#e3f2fd;border-bottom-color:#90caf9;width:18%">Amount (₹)</th>
        <th style="background:#e3f2fd;border-bottom-color:#90caf9;width:14%;text-align:center">Status</th>
      </tr>
    </thead>
    <tbody>${banquet.html}</tbody>
    ${banquet.roomTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr">Collectable at Checkout</td><td class="cr" style="color:#1565c0;">₹${banquet.roomTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${banquet.btcTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr" style="color:#d97706;">BTC — Record Only</td><td class="cr" style="color:#d97706;">₹${banquet.btcTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
    ${banquet.directTotal > 0 ? `<tfoot><tr><td colspan="4" class="cr" style="color:#1565c0;">Paid at Banquet Counter (for reference)</td><td class="cr" style="color:#1565c0;">₹${banquet.directTotal.toFixed(2)}</td><td></td></tr></tfoot>` : ''}
  </table>` : ''}

  <!-- Account Summary -->
  <div class="sec teal" style="margin-top:12px;">ACCOUNT SUMMARY</div>
  <div class="totals">
    <div class="tr"><span>Accommodation</span><span>₹${Number(roomRows.reduce((s, r) => s + r.charges, 0)).toFixed(2)}</span></div>
    ${gstRegistered && accomCgst5 > 0 ? `
    <div class="tr"><span>CGST @ 2.5% (Room)</span><span>₹${Number(accomCgst5).toFixed(2)}</span></div>
    <div class="tr"><span>SGST @ 2.5% (Room)</span><span>₹${Number(accomCgst5).toFixed(2)}</span></div>` : ''}
    ${gstRegistered && accomCgst18 > 0 ? `
    <div class="tr"><span>CGST @ 9% (Room)</span><span>₹${Number(accomCgst18).toFixed(2)}</span></div>
    <div class="tr"><span>SGST @ 9% (Room)</span><span>₹${Number(accomCgst18).toFixed(2)}</span></div>` : ''}
    ${otherServicesTotal > 0 ? `
    <div class="tr"><span>Other Services</span><span>₹${Number(otherServicesTotal).toFixed(2)}</span></div>
    ${gstRegistered && _svc5 > 0 ? `
    <div class="tr"><span>CGST @ 2.5% (5% Services)</span><span>₹${_cgst5.toFixed(2)}</span></div>
    <div class="tr"><span>SGST @ 2.5% (5% Services)</span><span>₹${_cgst5.toFixed(2)}</span></div>` : ''}
    ${gstRegistered && _svc18 > 0 ? `
    <div class="tr"><span>CGST @ 9% (18% Services)</span><span>₹${_cgst18.toFixed(2)}</span></div>
    <div class="tr"><span>SGST @ 9% (18% Services)</span><span>₹${_cgst18.toFixed(2)}</span></div>` : ''}` : ''}
    ${otherSvcDueTotal > 0 ? `<div class="tr"><span>Other Services (Due)</span><span>₹${otherSvcDueTotal.toFixed(2)}</span></div>` : ''}
    ${otherSvcPaidTotal > 0 ? `<div class="tr" style="opacity:0.6;"><span>Other Services (Paid)</span><span>₹${otherSvcPaidTotal.toFixed(2)}</span></div>` : ''}
    ${restFood.roomTotal > 0 ? `<div class="tr"><span>Restaurant (Food)</span><span>₹${restFood.roomTotal.toFixed(2)}</span></div>` : ''}
    ${restBar.roomTotal > 0 ? `<div class="tr"><span>Restaurant (Bar)</span><span>₹${restBar.roomTotal.toFixed(2)}</span></div>` : ''}
    ${banquet.roomTotal > 0 ? `<div class="tr"><span>Banquet Functions</span><span>₹${banquet.roomTotal.toFixed(2)}</span></div>` : ''}
    ${banquet.btcTotal > 0 ? `<div class="tr" style="opacity:0.6;"><span>Banquet Functions (BTC — record)</span><span>₹${banquet.btcTotal.toFixed(2)}</span></div>` : ''}
    ${restFood.btcTotal > 0 ? `<div class="tr" style="opacity:0.6;"><span>Restaurant Food (BTC — record)</span><span>₹${restFood.btcTotal.toFixed(2)}</span></div>` : ''}
    ${restBar.btcTotal > 0 ? `<div class="tr" style="opacity:0.6;"><span>Restaurant Bar (BTC — record)</span><span>₹${restBar.btcTotal.toFixed(2)}</span></div>` : ''}
    ${restFood.directTotal > 0 ? `<div class="tr" style="opacity:0.6;"><span>Restaurant Food (paid at counter)</span><span>₹${restFood.directTotal.toFixed(2)}</span></div>` : ''}
    ${restBar.directTotal > 0 ? `<div class="tr" style="opacity:0.6;"><span>Restaurant Bar (paid at counter)</span><span>₹${restBar.directTotal.toFixed(2)}</span></div>` : ''}
    <div class="tr grand"><span>Gross Total</span><span>₹${Number(grossTotal).toFixed(2)}</span></div>
    ${advancePaid > 0 ? `<div class="tr adv"><span>Advance Paid${booking?.advancePaymentMethod ? ` (${booking.advancePaymentMethod.toUpperCase()})` : ''}</span><span>− ₹${Number(advancePaid).toFixed(2)}</span></div>` : ''}
    <div class="tr bal"><span>Balance Due</span><span>₹${Number(balanceDue).toFixed(2)}</span></div>
  </div>

  <div class="footer">
    <div class="sig"><div class="sig-line">Receptionist</div></div>
    <div class="sig"><div class="sig-line">Duty Manager</div></div>
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
  </div>
</div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHead({ label, icon: Icon, color }) {
  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
      <Box sx={{ width: 3, height: 16, borderRadius: 2, bgcolor: color, flexShrink: 0 }} />
      {Icon && <Icon sx={{ fontSize: 16, color }} />}
      <Typography sx={{ fontSize: 10.5, fontWeight: 800, color, letterSpacing: 1, textTransform: 'uppercase' }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(color, 0.2) }} />
    </Stack>
  );
}

function FolioTable({ columns, rows, widths, emptyMessage = 'No records' }) {
  // Fixed-column widths can add up to more than a phone viewport (worse now that the Status
  // column needs room for a chip + up to 3 action icons, 2026-10-31, agent.md) — scrolls
  // horizontally within the table itself on narrow screens instead of clipping/wrapping action
  // icons out of view, per agent.md §10 (mobile-first; a scrollable data table is the accepted
  // pattern here, distinct from letting the whole page scroll horizontally).
  const minWidth = widths.reduce((s, w) => s + (w === 'flex' ? 160 : w), 0);
  return (
    <Box sx={{ borderRadius: 2, overflow: 'hidden', border: '1.5px solid', borderColor: 'divider' }}>
      <Box sx={{ overflowX: 'auto' }}>
        <Box sx={{ minWidth }}>
          {/* Header */}
          <Stack direction="row" sx={{ bgcolor: '#f1f5f9', borderBottom: '1.5px solid', borderColor: 'divider' }}>
            {columns.map((col, i) => (
              <Box key={col} sx={{
                width: widths[i] === 'flex' ? undefined : widths[i],
                flex: widths[i] === 'flex' ? 1 : undefined,
                px: 1.5, py: 0.875,
                borderRight: i < columns.length - 1 ? '1px solid' : 'none', borderColor: 'divider',
              }}>
                <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {col}
                </Typography>
              </Box>
            ))}
          </Stack>

          {/* Body */}
          {rows.length === 0 ? (
            <Box sx={{ py: 3, textAlign: 'center' }}>
              <Typography variant="caption" color="text.disabled" sx={{ fontStyle: 'italic' }}>{emptyMessage}</Typography>
            </Box>
          ) : rows.map((cells, ri) => (
            <Stack key={ri} direction="row"
              sx={{ bgcolor: ri % 2 === 0 ? '#fff' : '#fafafa', borderBottom: ri < rows.length - 1 ? '1px solid' : 'none', borderColor: 'divider' }}>
              {cells.map((cell, ci) => (
                <Box key={ci} sx={{
                  width: widths[ci] === 'flex' ? undefined : widths[ci],
                  flex: widths[ci] === 'flex' ? 1 : undefined,
                  px: 1.5, py: 1,
                  borderRight: ci < cells.length - 1 ? '1px solid' : 'none', borderColor: 'divider',
                  display: 'flex', alignItems: 'center',
                }}>
                  {typeof cell === 'string' || typeof cell === 'number' ? (
                    <Typography sx={{ fontSize: 11.5, fontWeight: ci === cells.length - 1 ? 700 : 500, color: 'text.primary' }}>
                      {cell}
                    </Typography>
                  ) : cell}
                </Box>
              ))}
            </Stack>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

// Renders one Food or Bar restaurant-bills sub-section (FolioTable + totals breakdown) — shared
// by both, since they're identical apart from data/color/icon/labels. Split out of a single
// combined "Restaurant (F&B)" section 2026-07-05, per explicit ask to see Food vs Bar
// separately everywhere this bucket appears.
function RestaurantBillsSection({ label, color, icon, bills, pendingOrders = [], room, isPostedToRoom, txAmt, fmt,
  roomBillsTotal, btcBillsTotal, directPaidTotal, pendingRsTotal = 0, billKind, canAct, onUntag, onSettle, onRetag, isLocked }) {
  return (
    <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.25, border: '1px solid', borderColor: alpha(color, 0.2) }}>
      <SectionHead label={label} icon={icon} color={color} />
      <FolioTable
        columns={['S.No', 'Room', 'Bill No', 'Date', 'Amount', 'Status']}
        widths={[40, 68, 'flex', 100, 100, 184]}
        rows={[...bills, ...pendingOrders].map((tx, i) => {
          if (tx.isPendingOrder) {
            return [
              String(i + 1),
              tx.hotelRoomNumber || room?.roomNumber || '—',
              tx.orderNo || '—',
              tx.startedAt ? new Date(tx.startedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—',
              fmt(Number(tx.totalAmount) || 0),
              <Chip key="status" label="KOT PENDING" size="small" sx={{ fontSize: 9, fontWeight: 700, height: 20, bgcolor: 'rgba(245,158,11,0.12)', color: '#d97706', border: '1px solid rgba(245,158,11,0.35)' }} />,
            ];
          }
          const isRoom = isPostedToRoom(tx);
          const isBtc  = !isRoom && tx.paymentMethod === 'btc';
          const pmLabel = isRoom ? 'Posted' : isBtc ? 'BTC' : (tx.paymentMethod || 'paid').toUpperCase();
          const chipColor = isRoom ? '#2e7d32' : isBtc ? '#d97706' : '#1565c0';
          const chipBg   = isRoom ? 'rgba(46,125,50,0.1)' : isBtc ? 'rgba(245,158,11,0.12)' : 'rgba(21,101,192,0.1)';
          const chipBorder = isRoom ? 'rgba(46,125,50,0.3)' : isBtc ? 'rgba(245,158,11,0.4)' : 'rgba(21,101,192,0.3)';
          // Still owed via this room, not just historically tagged (agent.md, 2026-10-31) —
          // a bill already collected keeps postToRoom true forever as an origin marker, so
          // Untag/Settle must only ever show while it's genuinely unsettled.
          const isDueViaRoom = !!tx.postToRoom && !tx.settledViaHotel;
          return [
            String(i + 1),
            tx.hotelRoomNumber || room?.roomNumber || '—',
            tx.billNo || tx.invoiceNumber || '—',
            tx.paidAt ? new Date(tx.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—',
            fmt(txAmt(tx)),
            <Stack key="status" direction="row" spacing={0.5} alignItems="center" justifyContent="center" flexWrap="wrap" useFlexGap>
              <Chip
                label={pmLabel}
                size="small"
                sx={{
                  fontSize: 10, fontWeight: 700, height: 20,
                  bgcolor: chipBg, color: chipColor,
                  border: `1px solid ${chipBorder}`,
                }}
              />
              {billKind === 'restaurant' && canAct && isDueViaRoom && (() => {
                const dateLocked = isLocked ? isLocked(tx) : false;
                return (
                  <>
                    <Tooltip title={dateLocked ? `Bill date already closed via Day End — room tag can no longer be changed` : 'Re-tag to a different room (mistakenly tagged to the wrong one)'} arrow>
                      <span>
                        <IconButton size="small" disabled={dateLocked} onClick={() => onRetag(tx)}
                          sx={{ color: dateLocked ? '#9CA3AF' : '#7c3aed', p: 0.3, border: '1px solid', borderColor: dateLocked ? '#E5E7EB' : 'rgba(124,58,237,0.3)', borderRadius: 1.5 }}>
                          <SwapHorizRoundedIcon sx={{ fontSize: 13 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title={dateLocked ? `Bill date already closed via Day End — room tag can no longer be changed` : 'Untag from room (settle separately in Billing Register)'} arrow>
                      <span>
                        <IconButton size="small" disabled={dateLocked} onClick={() => onUntag(tx)}
                          sx={{ color: dateLocked ? '#9CA3AF' : '#475569', p: 0.3, border: '1px solid', borderColor: dateLocked ? '#E5E7EB' : 'rgba(71,85,105,0.3)', borderRadius: 1.5 }}>
                          <LinkOffRoundedIcon sx={{ fontSize: 13 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Settle now (collect payment directly)" arrow>
                      <IconButton size="small" onClick={() => onSettle(tx)}
                        sx={{ color: '#2e7d32', p: 0.3, border: '1px solid rgba(46,125,50,0.3)', borderRadius: 1.5 }}>
                        <PaymentRoundedIcon sx={{ fontSize: 13 }} />
                      </IconButton>
                    </Tooltip>
                  </>
                );
              })()}
            </Stack>,
          ];
        })}
        emptyMessage={`No ${label.toLowerCase()} bills posted to this room yet`}
      />
      {(roomBillsTotal > 0 || btcBillsTotal > 0 || pendingRsTotal > 0) && (
        <Stack spacing={0.5} sx={{ mt: 1.5, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
          {roomBillsTotal > 0 && (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontSize: 11, color, fontWeight: 600 }}>Collectable at Checkout</Typography>
              <Typography sx={{ fontSize: 12.5, fontWeight: 800, color }}>{fmt(roomBillsTotal)}</Typography>
            </Stack>
          )}
          {btcBillsTotal > 0 && (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontSize: 11, color: '#d97706', fontWeight: 600 }}>BTC — Record Only</Typography>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#d97706' }}>{fmt(btcBillsTotal)}</Typography>
            </Stack>
          )}
          {directPaidTotal > 0 && (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontSize: 11, color: '#1565c0', fontWeight: 600 }}>Paid at Restaurant</Typography>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#1565c0' }}>{fmt(directPaidTotal)}</Typography>
            </Stack>
          )}
          {pendingRsTotal > 0 && (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontSize: 11, color: '#d97706', fontWeight: 600 }}>KOT Pending Settlement</Typography>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#d97706' }}>{fmt(pendingRsTotal)}</Typography>
            </Stack>
          )}
        </Stack>
      )}
    </Box>
  );
}

function SummaryRow({ label, value, highlight }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body2" color={highlight ? '#16a34a' : 'text.secondary'}>{label}</Typography>
      <Typography variant="body2" fontWeight={600} color={highlight ? '#16a34a' : 'text.primary'}>{value}</Typography>
    </Stack>
  );
}

// ─── Main dialog ──────────────────────────────────────────────────────────────

export default function HotelGuestAccountDialog({ open, onClose, booking, room }) {
  const { printConfig, user } = useAuth();
  const gstRegistered   = !!(printConfig?.gstRegistered);
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // Receipt Summary (2026-10-31, agent.md) — Collect Payment below can change
  // booking.advanceAmount/receiptEntries, but `booking` itself is a prop owned by the parent
  // (HotelDashboard.jsx) with no refresh callback passed down. A local live copy, re-synced from
  // the prop on open and overwritten after any mutation here, keeps this dialog's own numbers
  // correct without needing a parent-side change — same local-fetch convention this dialog
  // already uses for restaurantBills/banquetBills/otherServiceBills above.
  const [bookingLive, setBookingLive] = useState(booking);
  useEffect(() => { setBookingLive(booking); }, [booking, open]);
  const reloadBooking = () => {
    if (!booking?._id) return;
    fetchBookingById(booking._id).then((b) => { if (b) setBookingLive(b); }).catch(() => {});
  };

  // Untag / Settle actions (2026-10-31, agent.md) — same permission tier as every sibling
  // room-tag/edit action in this codebase (retagTransactionRoom/retagWalkInRoom's own route
  // guards are SUPER_ADMIN+MANAGER only — no CASHIER), so gating any looser here would just
  // produce a 403 after the fact.
  const canActOnTaggedBills = ['super admin', 'super-admin', 'admin', 'manager'].includes(normalizeRole(user?.role));

  // Day End lock (2026-10-31, agent.md, explicit user request) — Re-tag/Untag must look disabled
  // here too, not just get rejected server-side after the fact (retagTransactionRoom/
  // retagWalkInRoom's own isBusinessDateLocked guard already blocks both — this only mirrors that
  // in the UI). Settle is deliberately NOT gated by this — a postToRoom bill no longer blocks Day
  // End locking at all (§194 addendum) specifically so it can still be collected later, including
  // via Settle, after its date is closed.
  const lockedThrough = useSelector((s) => s.businessDate.lockedThrough);
  const isRoomTagLocked = (tx) => !!(lockedThrough && tx.businessDate && tx.businessDate <= lockedThrough);

  const [restaurantBills, setRestaurantBills] = useState([]);
  const reloadRestaurantBills = () => {
    if (!booking?._id) return;
    fetchRestaurantBillsByBooking(booking._id, true)
      .then(setRestaurantBills)
      .catch(() => setRestaurantBills([]));
  };
  useEffect(() => {
    if (!open || !booking?._id) { setRestaurantBills([]); return; }
    reloadRestaurantBills();
  }, [open, booking?._id]);

  // Banquet functions posted to this room — adapted below into the same shape
  // RestaurantBillsSection already expects, so it can be reused as-is.
  const [banquetBills, setBanquetBills] = useState([]);
  useEffect(() => {
    if (!open || !booking?._id) { setBanquetBills([]); return; }
    fetchBanquetBillsByBooking(booking._id, true)
      .then(setBanquetBills)
      .catch(() => setBanquetBills([]));
  }, [open, booking?._id]);

  // Individually-billed Other Services (2026-07-09) — each its own HotelWalkInTransaction with a
  // billNo + Paid/Due status. Replaces relying on booking.otherServices[] for new bookings; that
  // array is still read below (as "Legacy") for bookings created before this change.
  const [otherServiceBills, setOtherServiceBills] = useState([]);
  const reloadOtherServiceBills = () => {
    if (!booking?._id) return;
    fetchOtherServiceBillsByBooking(booking._id)
      .then(setOtherServiceBills)
      .catch(() => setOtherServiceBills([]));
  };
  useEffect(() => {
    if (!open || !booking?._id) { setOtherServiceBills([]); return; }
    reloadOtherServiceBills();
  }, [open, booking?._id]);

  // Untag / Settle action dialog (2026-10-31, agent.md) — one shared panel for both Restaurant
  // (PosTransaction, via settleBillingEntry/retagTransactionRoom) and Other Services
  // (HotelWalkInTransaction, via settleOtherServiceBill/retagWalkInRoom) rows. `actionTx.kind`
  // picks which pair of endpoints to call; the two models' settle endpoints take slightly
  // different param shapes (see handleConfirmSettle below).
  const [actionTx, setActionTx]     = useState(null); // { kind: 'restaurant' | 'otherService', tx }
  const [actionMode, setActionMode] = useState(''); // 'untag' | 'settle' | 'retag'
  const [actionMethod, setActionMethod] = useState('');
  const [actionDetail, setActionDetail] = useState({});
  const [actionBusy, setActionBusy]   = useState(false);
  const [actionError, setActionError] = useState('');

  // Re-tag (2026-10-31, agent.md, explicit user request) — fixes a bill mistakenly tagged to the
  // WRONG room (e.g. tagged 303, should've been 304) by moving it to a DIFFERENT room, as opposed
  // to Untag which disconnects it entirely. Reuses the exact endpoints/payload shape
  // BillingRegister.jsx's/HotelBilling.jsx's own "Change Room" Edit-dialog pickers already use
  // (retagTransactionRoom/retagWalkInRoom WITHOUT clearRoom) — just surfaced here too, since
  // staff working from Guest Account shouldn't need to go hunt the bill down in a register just
  // to fix a room typo.
  const [retagBookings, setRetagBookings] = useState([]);
  const [retagTarget, setRetagTarget]     = useState(null);
  useEffect(() => {
    if (actionMode !== 'retag') return;
    fetchCheckedInBookings().then(setRetagBookings).catch(() => setRetagBookings([]));
  }, [actionMode]);

  const closeActionDialog = () => {
    if (actionBusy) return;
    setActionTx(null); setActionMode(''); setActionMethod(''); setActionDetail({}); setActionError('');
    setRetagTarget(null);
  };

  const reloadAfterAction = (kind) => {
    if (kind === 'restaurant') reloadRestaurantBills();
    else reloadOtherServiceBills();
  };

  const handleUntag = async () => {
    if (!actionTx) return;
    setActionBusy(true); setActionError('');
    try {
      if (actionTx.kind === 'restaurant') {
        await retagTransactionRoom(actionTx.tx._id, { clearRoom: true });
      } else {
        await retagWalkInRoom(actionTx.tx._id, { clearRoom: true });
      }
      reloadAfterAction(actionTx.kind);
      closeActionDialog();
    } catch (err) {
      setActionError(err?.response?.data?.message || err?.message || 'Failed to remove room tag');
      setActionBusy(false);
    }
  };

  const handleRetag = async () => {
    if (!actionTx || !retagTarget) return;
    setActionBusy(true); setActionError('');
    try {
      const payload = {
        hotelBookingId:  retagTarget._id,
        hotelRoomNumber: retagTarget.room?.roomNumber || '',
        ...(actionTx.kind === 'restaurant'
          ? { hotelGuestName: retagTarget.guestName || '' }
          : { guestName: retagTarget.guestName || '' }),
      };
      if (actionTx.kind === 'restaurant') {
        await retagTransactionRoom(actionTx.tx._id, payload);
      } else {
        await retagWalkInRoom(actionTx.tx._id, payload);
      }
      reloadAfterAction(actionTx.kind);
      closeActionDialog();
    } catch (err) {
      setActionError(err?.response?.data?.message || err?.message || 'Failed to re-tag to the new room');
      setActionBusy(false);
    }
  };

  // Settling here always collects money "now" — no date picker, unlike Billing Register's own
  // settle dialog, since this specifically covers paying a room-tagged bill mid-stay, before
  // room checkout (agent.md point 3: receipt date must be today, never the room's business/
  // checkout date). Neither settleBillingEntry nor settleOtherServiceBill is given a
  // paymentDate here, so both endpoints fall back to their own `new Date()` default.
  // Settling from Guest Account deliberately does NOT untag (agent.md, 2026-10-31 — "senior"
  // scenario) — the bill stays linked to the room (hotelBookingId kept) so it still shows in this
  // folio (now as Paid, not Due) and remains available for optional reference-printing on the
  // room's checkout bill later. Only `postToRoom` flips to false server-side (keepRoomTag: true),
  // excluding it from the room's *collectable* total without disconnecting it from the room.
  // Untag (handleUntag above) stays the separate, explicit action for "wrong room, not related at
  // all" corrections.
  const handleSettle = async () => {
    if (!actionTx || !actionMethod) return;
    setActionBusy(true); setActionError('');
    try {
      if (actionTx.kind === 'restaurant') {
        await settleBillingEntry(
          actionTx.tx._id, actionMethod,
          actionMethod === 'check' ? actionDetail : null,
          actionMethod === 'upi' ? actionDetail : null,
          actionMethod === 'card' ? actionDetail : null,
          actionMethod === 'banktransfer' ? actionDetail : null,
          null, true,
        );
      } else {
        const detailKey = actionMethod === 'banktransfer' ? 'bankTransferDetails'
          : actionMethod === 'upi' ? 'upiDetails'
          : actionMethod === 'card' ? 'cardDetails'
          : actionMethod === 'cheque' ? 'chequeDetails' : null;
        await settleOtherServiceBill(actionTx.tx._id, actionMethod, { ...(detailKey ? { [detailKey]: actionDetail } : {}), keepRoomTag: true });
      }
      reloadAfterAction(actionTx.kind);
      closeActionDialog();
    } catch (err) {
      setActionError(err?.response?.data?.message || err?.message || 'Settlement failed');
      setActionBusy(false);
    }
  };

  // ── Calculations ────────────────────────────────────────────────────────────

  const nights = useMemo(() => {
    if (!booking?.arrivalDate || !booking?.departureDate) return booking?.nights || 1;
    const a = new Date(String(booking.arrivalDate).slice(0, 10));
    const d = new Date(String(booking.departureDate).slice(0, 10));
    return Math.max(1, Math.round((d - a) / 86400000));
  }, [booking]);

  // Primary room food plan
  const primaryFoodPlan   = booking?.foodPlan || null;
  const pax               = Number(booking?.pax) || 1;
  const primaryPlanCharge = (Number(primaryFoodPlan?.extraCharge) || 0) * pax;

  const roomSegments = useMemo(() => buildRoomSegments(booking, room), [booking, room]);

  const linkedRoomBilling = useMemo(() => buildLinkedRoomBilling(booking, nights, pax), [booking, nights, pax]);
  const hasLinked         = linkedRoomBilling !== null;

  // hasShift is true ONLY for a simple single-room stay — buildRoomSegments has zero awareness
  // of linkedRooms, so if the booking currently has linked rooms too, using shift-segment
  // billing instead of linkedRoomBilling silently drops every linked room from the folio.
  // Same production incident/fix as HotelBillingDialog.jsx's hasShiftHistory (2026-08-14,
  // Sinclairs booking 318+320) — hasLinked must win whenever both are true.
  const hasShift = roomSegments !== null && !hasLinked;

  // roomRows is the display data for the accommodation table (folio always shows combined)
  const roomRows = useMemo(() => {
    if (hasShift) {
      const rows = roomSegments.map((seg) => ({ ...seg, description: 'Accommodation' }));
      // Plan Rate overrides (2026-07-16) are saved per-period — prefer each segment's own
      // ratePeriods-matched planCharge over a fresh master-rate recompute (primaryPlanCharge),
      // which ignored any override. Only fall back to primaryPlanCharge when NO segment matched
      // a rate period at all (a shift-history booking that predates ratePeriods entirely).
      const anySegmentMatched = roomSegments.some((seg) => seg.matched);
      const totalNights = roomSegments.reduce((s, seg) => s + seg.nights, 0);
      const planRate = anySegmentMatched
        ? (totalNights > 0
            ? roomSegments.reduce((s, seg) => s + (Number(seg.planCharge) || 0) * seg.nights, 0) / totalNights
            : 0)
        : primaryPlanCharge;
      if (planRate > 0) {
        rows.push({
          roomNumber: room?.roomNumber || '?',
          description: `${primaryFoodPlan?.code || 'Food Plan'} — Food Plan`,
          rate: planRate,
          nights: totalNights,
          charges: planRate * totalNights,
        });
      }
      return rows;
    }
    if (hasLinked) {
      return linkedRoomBilling.flatMap((seg) => {
        if (seg.periods?.length) {
          const catName = seg.isPrimary ? 'Primary' : 'Linked';
          return seg.periods.map((p) => {
            const fromStr = fmtShort(p.fromDate);
            const toStr   = fmtShort(p.toDate);
            const dateRange = fromStr && toStr ? ` (${fromStr}–${toStr})` : '';
            return {
              roomNumber:  seg.roomNumber,
              description: `${catName} Accommodation${dateRange}${p.planCharge > 0 ? ` — ${p.pax} pax` : ''}`,
              planCode:    p.planCode,
              discount:    p.discount,
              planDiscount: p.planDiscount,
              rate:        p.roomRate + p.planCharge,
              nights:      p.nights,
              charges:     p.amount,
              fromDate:    p.fromDate,
              toDate:      p.toDate,
            };
          });
        }
        return [{
          roomNumber: seg.roomNumber,
          description: seg.hasPlan
            ? `${seg.isPrimary ? 'Primary' : 'Linked'} Accommodation incl. ${seg.planCode} (₹${Number(seg.planCharge).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/night — ${seg.pax || pax} pax)`
            : seg.isPrimary ? 'Primary Accommodation' : 'Linked Accommodation',
          rate:    seg.rate + seg.planCharge,
          nights:  seg.nights,
          charges: seg.charges,
        }];
      });
    }
    // Date-wise rate periods — only for simple stays (no shift history, no linked rooms)
    const periods = booking?.ratePeriods;
    if (periods?.length && !hasShift && !hasLinked) {
      const catName = room?.roomCategory?.name || 'Accommodation';
      return periods.map((p) => {
        // p.planCharge != null (not `Number(p.planCharge) || ...`) — a deliberate override to
        // ₹0 must not be treated as "missing" and silently replaced by the master rate; only a
        // genuinely absent field (a pre-ratePeriods legacy record) falls back to it.
        const pc = p.planCharge != null ? Number(p.planCharge) : (Number(p.foodPlan?.extraCharge) || 0);
        const fromStr = fmtShort(p.fromDate);
        const toStr   = fmtShort(p.toDate);
        const dateRange = fromStr && toStr ? ` (${fromStr}–${toStr})` : '';
        // Extra Bed (2026-09-10, agent.md) — per-night equivalent folded into `rate` (used for
        // GST slab) only. `charges` stays Number(p.amount) unchanged below — p.amount is
        // computed by calcAmount() at booking time and already includes the extra bed total, so
        // adding it again here would double-count it.
        const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0;
        // Extra Bed shown as its own column (2026-09-21, agent.md, client request) — the period
        // TOTAL (not per-night), same figure already folded into `rate`/`charges` above (kept
        // unchanged, no double-count) so this is purely an added breakdown, not a new amount.
        // p.extraBedAmount is the server-computed total (HotelBooking.js ratePeriods schema);
        // qty×rate×nights is only a fallback for a legacy record missing that field.
        const extraBedAmount = p.extraBedEnabled
          ? (Number(p.extraBedAmount) || extraBedPerNight * (Number(p.nights) || 1))
          : 0;
        return {
          roomNumber:  room?.roomNumber || '?',
          description: `${catName}${dateRange}`,
          planCode:    p.foodPlan?.code || '',
          discount:    Number(p.discount) || 0,
          planDiscount: Number(p.planDiscount) || 0,
          rate:        (Number(p.roomRate) || 0) + pc + extraBedPerNight,
          // Display-only Rate/Night WITHOUT the extra bed (Sinclairs point 41) — `rate` above stays
          // exactly as it was because gstRateEachSide() below reads it for the GST slab decision;
          // this field is only what the Rate / Night column PRINTS, so Room Rate and Extra Bed
          // Amount now show separately instead of Extra Bed being folded into Rate/Night.
          displayRate: (Number(p.roomRate) || 0) + pc,
          nights:      p.nights || 1,
          charges:     Number(p.amount) || 0,
          extraBedAmount,
          fromDate:    p.fromDate,
          toDate:      p.toDate,
        };
      });
    }
    const baseRate = Number(room?.rate) || 0;
    const blended  = baseRate + primaryPlanCharge;
    const desc     = primaryFoodPlan
      ? `${room?.roomCategory?.name || 'Accommodation'} incl. ${primaryFoodPlan.code} (₹${Number(primaryPlanCharge).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/night)`
      : (room?.roomCategory?.name || 'Accommodation');
    return [{ roomNumber: room?.roomNumber || '?', description: desc, rate: blended, nights, charges: blended * nights }];
  }, [hasShift, hasLinked, roomSegments, linkedRoomBilling, room, nights, primaryPlanCharge, primaryFoodPlan, booking?.ratePeriods]);

  const roomCharges   = roomRows.reduce((s, r) => s + r.charges, 0);
  const otherServices = (booking?.otherServices || []).filter((s) => Number(s.amount) > 0);
  const otherTotal    = otherServices.reduce((s, sv) => s + Number(sv.amount), 0);
  // Accommodation GST is bucketed by each row's OWN nightly rate (agent.md §20.10) — a stay
  // mixing an under-₹7,500 room with an over-₹7,500 room must be taxed at BOTH slabs, not
  // one blended rate (e.g. the highest room's) applied to the combined total.
  const accom5Total  = gstRegistered ? roomRows.filter((r) => gstRateEachSide(r.rate) === 2.5).reduce((s, r) => s + r.charges, 0) : 0;
  const accom18Total = gstRegistered ? roomRows.filter((r) => gstRateEachSide(r.rate) === 9).reduce((s, r) => s + r.charges, 0)   : 0;
  const accomCgst5   = Math.round(accom5Total  * 0.025 * 100) / 100;
  const accomCgst18  = Math.round(accom18Total * 0.09  * 100) / 100;
  const cgstAmt       = accomCgst5 + accomCgst18;
  const sgstAmt       = cgstAmt;
  // Services use their own GST rate (5% or 18%) set per service type
  const svc5Total_ga  = gstRegistered ? otherServices.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0)  : 0;
  const svc18Total_ga = gstRegistered ? otherServices.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0) : 0;
  const svcCgst5_ga   = Math.round(svc5Total_ga  * 0.025 * 100) / 100;
  const svcCgst18_ga  = Math.round(svc18Total_ga * 0.09  * 100) / 100;
  const svcCgst       = svcCgst5_ga + svcCgst18_ga;
  const svcSgst       = svcCgst;
  // Determine effective amount: roomPostAmount (2026-07-10) takes priority for a split bill
  // where only one leg was posted to the room; else totalPaid is authoritative; fall back to
  // subtotal+tax+sc for older "Post to Room" bills where totalPaid was mistakenly stored as 0.
  const txAmt = (tx) => Number(tx.roomPostAmount) || Number(tx.totalPaid) || (Number(tx.subtotal) + Number(tx.taxAmount) + Number(tx.serviceCharge));
  // Pending Orders (KOT posted to room, not yet billed) are shown informatively only — excluded from totals.
  const isPostedToRoom  = (tx) => !!(tx.postToRoom) || tx.paymentMethod === 'room';
  // Food vs Bar split — the only field distinguishing them is Order.orderType === "bar"
  // (populated server-side in getRestaurantBillsByBooking, 2026-07-05). Pending room-service
  // Orders are never bar orders (the server only pulls orderType: 'room-service' for those), so
  // they always fall under Food.
  // Room-service Bar item (agent.md 2026-09-10) — orderType stays "room-service", never "bar".
  const isBarBill       = (tx) => tx.order?.orderType === 'bar' || (tx.order?.orderType === 'room-service' && tx.order?.roomServiceBillMode === 'bar');
  const settledBills    = restaurantBills.filter(tx => !tx.isPendingOrder);
  const pendingRsSvcs   = restaurantBills.filter(tx => tx.isPendingOrder);
  const pendingRsTotal  = pendingRsSvcs.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
  const foodBills = settledBills.filter(tx => !isBarBill(tx));
  const barBills  = settledBills.filter(isBarBill);
  const foodRoomBillsTotal  = foodBills.filter(isPostedToRoom).reduce((s, tx) => s + txAmt(tx), 0);
  const foodBtcBillsTotal   = foodBills.filter(tx => !isPostedToRoom(tx) && tx.paymentMethod === 'btc').reduce((s, tx) => s + txAmt(tx), 0);
  const foodDirectPaidTotal = foodBills.filter(tx => !isPostedToRoom(tx) && tx.paymentMethod !== 'btc').reduce((s, tx) => s + txAmt(tx), 0);
  const barRoomBillsTotal   = barBills.filter(isPostedToRoom).reduce((s, tx) => s + txAmt(tx), 0);
  const barBtcBillsTotal    = barBills.filter(tx => !isPostedToRoom(tx) && tx.paymentMethod === 'btc').reduce((s, tx) => s + txAmt(tx), 0);
  const barDirectPaidTotal  = barBills.filter(tx => !isPostedToRoom(tx) && tx.paymentMethod !== 'btc').reduce((s, tx) => s + txAmt(tx), 0);
  // Aggregates across both — used for Gross Total / Balance Due, which don't care about the
  // Food/Bar display split, only the actual amount owed.
  const roomBillsTotal  = foodRoomBillsTotal + barRoomBillsTotal;
  const btcBillsTotal   = foodBtcBillsTotal + barBtcBillsTotal;
  const directPaidTotal = foodDirectPaidTotal + barDirectPaidTotal;
  const restaurantTotal = roomBillsTotal; // only room-posted bills owed at hotel checkout

  // Banquet functions posted to this room — adapted into the same tx shape RestaurantBillsSection
  // and txAmt/isPostedToRoom already understand (billFinalAmount → totalPaid, billPaymentMethod →
  // paymentMethod, billPostToRoom → postToRoom, billHotelRoomNumber → hotelRoomNumber).
  const banquetBillsAdapted = banquetBills.map((b) => ({
    _id: b._id,
    hotelRoomNumber: b.billHotelRoomNumber,
    // Real invoice number when this function has one (nextBanquetBillNo, 2026-09-09) — falls back
    // to reservationId only for a bill raised before that field existed.
    billNo: b.billNumber || b.reservationId,
    paidAt: b.updatedAt,
    totalPaid: Number(b.billFinalAmount) || 0,
    paymentMethod: b.billPaymentMethod,
    postToRoom: b.billPostToRoom,
  }));
  const banquetRoomBillsTotal   = banquetBillsAdapted.filter(isPostedToRoom).reduce((s, tx) => s + txAmt(tx), 0);
  const banquetBtcBillsTotal    = banquetBillsAdapted.filter(tx => !isPostedToRoom(tx) && tx.paymentMethod === 'btc').reduce((s, tx) => s + txAmt(tx), 0);
  const banquetDirectPaidTotal  = banquetBillsAdapted.filter(tx => !isPostedToRoom(tx) && tx.paymentMethod !== 'btc').reduce((s, tx) => s + txAmt(tx), 0);

  // btc-tagged unsettled bills are Due too, same as postToRoom (2026-08-12, brain.md §68).
  const isOtherSvcDue         = (t) => (!!(t.postToRoom) || t.paymentMethod === 'btc') && !t.settled;
  const otherServiceDueTotal  = otherServiceBills.filter(isOtherSvcDue).reduce((s, t) => s + (Number(t.totalAmount) || 0), 0);
  const otherServicePaidTotal = otherServiceBills.filter((t) => !isOtherSvcDue(t)).reduce((s, t) => s + (Number(t.totalAmount) || 0), 0);

  const grossTotal      = roomCharges + cgstAmt + sgstAmt + otherTotal + svcCgst + svcSgst + roomBillsTotal + banquetRoomBillsTotal + otherServiceDueTotal;
  const advancePaid     = Number(bookingLive?.advanceAmount) || 0;
  const balanceDue      = Math.max(0, grossTotal - advancePaid);

  // Receipt Summary (2026-10-31, agent.md) — every money-in event collected against this guest's
  // stay, across both the room/accommodation side (receiptEntries, pushed by hotelMasterController
  // createBooking/updateBooking) and the restaurant/Other-Services/Banquet side (any bill on this
  // booking that's no longer Due — paid directly, or settled via Guest Account's Settle action
  // above). Banquet (2026-10-31, read-only addition) — shown here same as the other two, but
  // deliberately NOT given Untag/Settle action buttons: `BanquetReservation.billPostToRoom`/
  // `billSettledViaHotel` mirror the restaurant/Other-Services fields exactly, but there is no
  // narrow "settle" endpoint to attach a keepRoomTag bypass to — Banquet's only billing/correction
  // path is the single monolithic `patchBanquetBill` (handles first bill AND every later
  // correction at once), and adding a blocking guard there risks breaking normal banquet billing
  // for every tenant. Flagged for the user rather than silently expanding scope into that endpoint.
  const receiptRows = useMemo(() => {
    const rows = [];
    (bookingLive?.receiptEntries || []).forEach((e) => {
      rows.push({ date: e.date, mode: e.method || '—', amount: Number(e.amount) || 0, label: 'Advance / Room' });
    });
    [...foodBills, ...barBills].forEach((tx) => {
      if (isPostedToRoom(tx)) return; // still Due — not a receipt yet
      rows.push({
        date: tx.roomSettledAt || tx.paidAt,
        mode: (tx.paymentMethod || '—').toUpperCase(),
        amount: txAmt(tx),
        label: `Restaurant — ${tx.billNo || tx.invoiceNumber || ''}`,
      });
    });
    otherServiceBills.forEach((tx) => {
      if (isOtherSvcDue(tx)) return; // still Due — not a receipt yet
      rows.push({
        date: tx.settledAt || tx.paidAt,
        mode: (tx.settledMethod || tx.paymentMethod || '—').toUpperCase(),
        amount: Number(tx.totalAmount) || 0,
        label: `Other Services — ${tx.billNo || tx.invoiceNumber || ''}`,
      });
    });
    banquetBillsAdapted.forEach((tx) => {
      if (isPostedToRoom(tx)) return; // still Due — not a receipt yet
      rows.push({
        date: tx.paidAt,
        mode: (tx.paymentMethod || '—').toUpperCase(),
        amount: txAmt(tx),
        label: `Banquet — ${tx.billNo || ''}`,
      });
    });
    return rows.filter((r) => r.date && r.amount > 0).sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [bookingLive, foodBills, barBills, otherServiceBills, banquetBillsAdapted]);

  // Collect Payment (2026-10-31, agent.md) — a single payment received against the stay, which
  // staff can allocate across any currently-Due room-tagged bills (settled in full, same
  // keepRoomTag mechanism as the per-row Settle button above) with whatever's left automatically
  // going toward the room/accommodation side as an advance top-up (hotelMasterController.
  // updateBooking, which logs its own receiptEntries row). A bill allocation must equal that
  // bill's FULL due amount — partial settlement of a single restaurant/Other-Services bill isn't
  // supported by the underlying settle endpoints, so this dialog doesn't offer it either.
  const dueBillOptions = useMemo(() => {
    const opts = [];
    [...foodBills, ...barBills].forEach((tx) => {
      if (!isPostedToRoom(tx)) return;
      opts.push({ id: tx._id, kind: 'restaurant', label: `Restaurant — ${tx.billNo || tx.invoiceNumber || ''}`, amount: txAmt(tx) });
    });
    otherServiceBills.forEach((tx) => {
      if (!isOtherSvcDue(tx)) return;
      opts.push({ id: tx._id, kind: 'otherService', label: `Other Services — ${tx.billNo || tx.invoiceNumber || ''}`, amount: Number(tx.totalAmount) || 0 });
    });
    return opts;
  }, [foodBills, barBills, otherServiceBills]);

  const [collectOpen, setCollectOpen]       = useState(false);
  const [collectAmount, setCollectAmount]   = useState('');
  const [collectMethod, setCollectMethod]   = useState('');
  const [collectDetail, setCollectDetail]   = useState({});
  const [collectBillIds, setCollectBillIds] = useState([]); // dueBillOptions ids checked
  const [collectBusy, setCollectBusy]       = useState(false);
  const [collectError, setCollectError]     = useState('');

  const collectEnteredAmount = Number(collectAmount) || 0;
  const collectAllocatedToBills = dueBillOptions.filter((o) => collectBillIds.includes(o.id)).reduce((s, o) => s + o.amount, 0);
  const collectRemainder = +(collectEnteredAmount - collectAllocatedToBills).toFixed(2);

  const closeCollectDialog = () => {
    if (collectBusy) return;
    setCollectOpen(false);
  };

  const handleCollectPayment = async () => {
    if (!collectMethod || collectEnteredAmount <= 0 || collectRemainder < 0) return;
    setCollectBusy(true); setCollectError('');
    try {
      const detailArg = Object.keys(collectDetail).length ? collectDetail : null;
      for (const opt of dueBillOptions.filter((o) => collectBillIds.includes(o.id))) {
        if (opt.kind === 'restaurant') {
          await settleBillingEntry(
            opt.id, collectMethod,
            collectMethod === 'check' ? detailArg : null,
            collectMethod === 'upi' ? detailArg : null,
            collectMethod === 'card' ? detailArg : null,
            collectMethod === 'banktransfer' ? detailArg : null,
            null, true,
          );
        } else {
          const detailKey = collectMethod === 'banktransfer' ? 'bankTransferDetails'
            : collectMethod === 'upi' ? 'upiDetails'
            : collectMethod === 'card' ? 'cardDetails'
            : collectMethod === 'cheque' ? 'chequeDetails' : null;
          await settleOtherServiceBill(opt.id, collectMethod, { ...(detailKey && detailArg ? { [detailKey]: detailArg } : {}), keepRoomTag: true });
        }
      }
      if (collectRemainder > 0) {
        const advPm = collectMethod === 'check' ? 'cheque' : collectMethod; // advance fields use "cheque", restaurant settle uses "check"
        await updateBooking(booking._id, {
          advanceAmount: (Number(bookingLive?.advanceAmount) || 0) + collectRemainder,
          advancePaymentMethod: advPm,
          ...(advPm === 'banktransfer' && { advanceBankTransferDetails: collectDetail }),
          ...(advPm === 'upi'  && { advanceUpiDetails: collectDetail }),
          ...(advPm === 'card' && { advanceCardDetails: collectDetail }),
        });
      }
      reloadRestaurantBills();
      reloadOtherServiceBills();
      reloadBooking();
      setCollectOpen(false);
    } catch (err) {
      setCollectError(err?.response?.data?.message || err?.message || 'Failed to collect payment');
    } finally {
      setCollectBusy(false);
    }
  };

  // Advance's own payment reference (2026-07-19) — '' when nothing applies (cash advance, no
  // advance, or a pre-existing booking from before this feature).
  const advanceRefText = (() => {
    const m = booking?.advancePaymentMethod;
    if (m === 'card' && (booking?.advanceCardDetails?.cardNo || booking?.advanceCardDetails?.utrId))
      return [booking.advanceCardDetails.cardNo && `Card: ${booking.advanceCardDetails.cardNo}`, booking.advanceCardDetails.utrId && `UTR: ${booking.advanceCardDetails.utrId}`].filter(Boolean).join(' · ');
    if (m === 'upi' && (booking?.advanceUpiDetails?.transactionId || booking?.advanceUpiDetails?.app))
      return [booking.advanceUpiDetails.app, booking.advanceUpiDetails.transactionId && `Txn: ${booking.advanceUpiDetails.transactionId}`].filter(Boolean).join(' · ');
    if (m === 'banktransfer' && (booking?.advanceBankTransferDetails?.bankName || booking?.advanceBankTransferDetails?.utrId))
      return [booking.advanceBankTransferDetails.bankName, booking.advanceBankTransferDetails.utrId && `UTR: ${booking.advanceBankTransferDetails.utrId}`].filter(Boolean).join(' · ');
    return '';
  })();

  // Show Plan/Discount columns whenever any row carries per-period plan/discount data —
  // either a simple-stay date-wise rate plan, or a linked room with its own tagged periods.
  const hasRatePeriods = !!(booking?.ratePeriods?.length && (!hasLinked || linkedRoomBilling?.some((s) => s.periods?.length)));

  // Table rows for the dialogs — rate-period rows get an extra Plan/Discount/Extra Bed column.
  // Extra Bed (2026-09-21, agent.md, client request) shown as its own breakdown column — the
  // figure is already folded into Rate/Night and Amount (unchanged), this is purely additive.
  const roomTableRows = roomRows.map((seg, i) => hasRatePeriods
    ? [String(i + 1), `Room ${seg.roomNumber} — ${seg.description}`, seg.planCode || '—',
       (seg.discount || 0) > 0 ? `${seg.discount}%` : '—',
       (seg.extraBedAmount || 0) > 0 ? fmt(seg.extraBedAmount) : '—',
       fmt(seg.displayRate ?? seg.rate), String(seg.nights), fmt(seg.charges)]
    : [String(i + 1), `Room ${seg.roomNumber} — ${seg.description}`, fmt(seg.rate), String(seg.nights), fmt(seg.charges)]
  );

  const svcTableRows = otherServices.map((s, i) => [
    String(i + 1),
    s.roomNumber || room?.roomNumber || '—',
    s.serviceName || s.description || 'Service',
    s.description && s.serviceName ? s.description : '',
    s.serviceDate ? new Date(s.serviceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—',
    fmt(Number(s.amount)),
  ]);

  // Room journey: "201 → 202" for shifted stays, "201 → 202" for transferred, null otherwise.
  // Uses RAW shift-history presence (not the hasShift billing flag, which is deliberately false
  // whenever the booking also has linked rooms) so this purely-informational text still shows
  // even for a shifted + linked-rooms booking.
  const roomJourney = useMemo(() => {
    const rawShiftHistory = (booking?.roomTransferHistory || []).filter((h) => h.type === 'shift');
    if (rawShiftHistory.length > 0) {
      // Read from history so 0-night rooms (same-day shifts) still appear
      const sorted = [...rawShiftHistory].sort((a, b) => new Date(a.date) - new Date(b.date));
      const allRooms = [...sorted.map((e) => e.fromRoom?.roomNumber).filter(Boolean), room?.roomNumber].filter(Boolean);
      if (allRooms.length > 1) return allRooms.join(' → ');
    }
    const xfers = (booking?.roomTransferHistory || []).filter((h) => h.type !== 'shift');
    if (xfers.length > 0) {
      const sorted = [...xfers].sort((a, b) => new Date(a.date) - new Date(b.date));
      const fromNo = sorted[0].fromRoom?.roomNumber || null;
      if (fromNo && room?.roomNumber && fromNo !== room.roomNumber) {
        return `${fromNo} → ${room.roomNumber}`;
      }
    }
    return null;
  }, [booking, room]);

  const handlePrint = () => printGuestAccount({
    booking, room, nights, roomRows, hasRatePeriods, otherServices, otherServicesTotal: otherTotal,
    cgstAmount: cgstAmt, sgstAmount: sgstAmt, accomCgst5, accomCgst18, servicesCgst: svcCgst, servicesSgst: svcSgst,
    restaurantTotal, restaurantBills,
    banquetTotal: banquetRoomBillsTotal, banquetBills: banquetBillsAdapted,
    otherServiceBills,
    grossTotal, advancePaid, balanceDue, gstRegistered, printConfig,
    roomJourney,
  });

  if (!open || !booking || !room) return null;

  return (
    <>
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden', maxHeight: '95vh', display: 'flex', flexDirection: 'column' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <AccountBalanceWalletRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 19, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Guest Account
                </Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.5, flexWrap: 'wrap', gap: 0.5 }}>
                  <Chip label={`Room ${roomJourney || room.roomNumber}`} size="small"
                    sx={{ height: 20, fontSize: 10.5, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.2)', color: '#fff' }} />
                  <Chip label={booking.guestName} size="small"
                    sx={{ height: 20, fontSize: 10.5, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.14)', color: '#fff' }} />
                  <Chip label={`${nights} Night${nights > 1 ? 's' : ''}`} size="small"
                    sx={{ height: 20, fontSize: 10.5, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.1)', color: '#fff' }} />
                </Stack>
                <Typography sx={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', mt: 0.4 }}>
                  {fmtDate(booking.arrivalDate)} → {fmtDate(booking.departureDate)}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Content ── */}
      <DialogContent sx={{ flex: 1, overflowY: 'auto', p: { xs: 2, sm: 2.5 }, bgcolor: '#f8fafc' }}>
        <Stack spacing={2.5}>

          {/* ── 1. Room Accommodation ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.25, border: '1px solid', borderColor: alpha('#1565c0', 0.2) }}>
            <SectionHead label="Room Accommodation" icon={HotelRoundedIcon} color="#1565c0" />
            <FolioTable
              columns={hasRatePeriods
                ? ['S.No', 'Description', 'Plan', 'Discount', 'Extra Bed', 'Rate / Night', 'Nights', 'Amount']
                : ['S.No', 'Description', 'Rate / Night', 'Nights', 'Amount']}
              widths={hasRatePeriods
                ? [36, 'flex', 48, 60, 76, 88, 48, 88]
                : [48, 'flex', 120, 68, 120]}
              rows={roomTableRows}
            />
            {gstRegistered && accomCgst5 > 0 && (
              <Stack direction="row" spacing={3} sx={{ mt: 1.25, px: 1 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>CGST @ 2.5%</Typography>
                  <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(accomCgst5)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>SGST @ 2.5%</Typography>
                  <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(accomCgst5)}</Typography>
                </Stack>
              </Stack>
            )}
            {gstRegistered && accomCgst18 > 0 && (
              <Stack direction="row" spacing={3} sx={{ mt: 1.25, px: 1 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>CGST @ 9%</Typography>
                  <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(accomCgst18)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>SGST @ 9%</Typography>
                  <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(accomCgst18)}</Typography>
                </Stack>
              </Stack>
            )}
            <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
              <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#1565c0' }}>
                Subtotal: {fmt(roomCharges + cgstAmt + sgstAmt)}
              </Typography>
            </Stack>
          </Box>

          {/* ── 2. Other Services — each individually billed (billNo + Paid/Due) ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.25, border: '1px solid', borderColor: alpha('#e65100', 0.2) }}>
            <SectionHead label="Other Services" icon={RoomServiceRoundedIcon} color="#e65100" />
            <FolioTable
              columns={['S.No', 'Room', 'Bill No', 'Service', 'Date', 'Amount', 'Status']}
              widths={[36, 60, 92, 'flex', 80, 92, 160]}
              rows={otherServiceBills.map((tx, i) => {
                const isDue = isOtherSvcDue(tx);
                const svc   = tx.services?.[0] || {};
                // Only the room-posted case (not BTC-due) is pulled into Guest Account's
                // Untag/Settle flow — a BTC-due bill has nothing to do with the room tag and
                // is already settleable from the Other Services tab untouched (agent.md, 2026-10-31).
                const isDueViaRoom = !!tx.postToRoom && !tx.settled;
                return [
                  String(i + 1),
                  tx.hotelRoomNumber || room?.roomNumber || '—',
                  tx.billNo || tx.invoiceNumber || '—',
                  svc.serviceName || svc.description || 'Service',
                  svc.date ? new Date(svc.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—',
                  fmt(Number(tx.totalAmount) || 0),
                  <Stack key="status" direction="row" spacing={0.5} alignItems="center" justifyContent="center" flexWrap="wrap" useFlexGap>
                    <Chip label={isDue ? 'Due' : 'Paid'} size="small" sx={{ fontSize: 10, fontWeight: 700, height: 20,
                      bgcolor: isDue ? 'rgba(217,119,6,0.12)' : 'rgba(46,125,50,0.1)',
                      color:   isDue ? '#d97706' : '#2e7d32',
                      border:  `1px solid ${isDue ? 'rgba(217,119,6,0.35)' : 'rgba(46,125,50,0.3)'}` }} />
                    {canActOnTaggedBills && isDueViaRoom && (() => {
                      const dateLocked = isRoomTagLocked(tx);
                      return (
                        <>
                          <Tooltip title={dateLocked ? `Bill date already closed via Day End — room tag can no longer be changed` : 'Re-tag to a different room (mistakenly tagged to the wrong one)'} arrow>
                            <span>
                              <IconButton size="small" disabled={dateLocked} onClick={() => { setActionTx({ kind: 'otherService', tx }); setActionMode('retag'); setRetagTarget(null); }}
                                sx={{ color: dateLocked ? '#9CA3AF' : '#7c3aed', p: 0.3, border: '1px solid', borderColor: dateLocked ? '#E5E7EB' : 'rgba(124,58,237,0.3)', borderRadius: 1.5 }}>
                                <SwapHorizRoundedIcon sx={{ fontSize: 13 }} />
                              </IconButton>
                            </span>
                          </Tooltip>
                          <Tooltip title={dateLocked ? `Bill date already closed via Day End — room tag can no longer be changed` : 'Untag from room (settle separately in Other Services)'} arrow>
                            <span>
                              <IconButton size="small" disabled={dateLocked} onClick={() => { setActionTx({ kind: 'otherService', tx }); setActionMode('untag'); }}
                                sx={{ color: dateLocked ? '#9CA3AF' : '#475569', p: 0.3, border: '1px solid', borderColor: dateLocked ? '#E5E7EB' : 'rgba(71,85,105,0.3)', borderRadius: 1.5 }}>
                                <LinkOffRoundedIcon sx={{ fontSize: 13 }} />
                              </IconButton>
                            </span>
                          </Tooltip>
                          <Tooltip title="Settle now (collect payment directly)" arrow>
                            <IconButton size="small" onClick={() => { setActionTx({ kind: 'otherService', tx }); setActionMode('settle'); setActionMethod(''); setActionDetail({}); }}
                              sx={{ color: '#2e7d32', p: 0.3, border: '1px solid rgba(46,125,50,0.3)', borderRadius: 1.5 }}>
                              <PaymentRoundedIcon sx={{ fontSize: 13 }} />
                            </IconButton>
                          </Tooltip>
                        </>
                      );
                    })()}
                  </Stack>,
                ];
              })}
              emptyMessage="No other services billed yet"
            />
            {(otherServiceDueTotal > 0 || otherServicePaidTotal > 0) && (
              <Stack spacing={0.5} sx={{ mt: 1.5, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
                {otherServiceDueTotal > 0 && (
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography sx={{ fontSize: 11, color: '#d97706', fontWeight: 600 }}>Due — Collect at Checkout</Typography>
                    <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#d97706' }}>{fmt(otherServiceDueTotal)}</Typography>
                  </Stack>
                )}
                {otherServicePaidTotal > 0 && (
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography sx={{ fontSize: 11, color: '#2e7d32', fontWeight: 600 }}>Paid</Typography>
                    <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#2e7d32' }}>{fmt(otherServicePaidTotal)}</Typography>
                  </Stack>
                )}
              </Stack>
            )}
          </Box>

          {/* ── 2b. Other Services (Legacy) — bookings predating individual billing ── */}
          {otherServices.length > 0 && (
            <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.25, border: '1px solid', borderColor: alpha('#e65100', 0.2) }}>
              <SectionHead label="Other Services (Legacy)" icon={RoomServiceRoundedIcon} color="#e65100" />
              <FolioTable
                columns={['S.No', 'Room', 'Service', 'Notes', 'Date', 'Amount']}
                widths={[40, 68, 120, 'flex', 88, 100]}
                rows={svcTableRows}
              />
              {otherTotal > 0 && (
                <>
                  {gstRegistered && (
                    <Stack spacing={0.5} sx={{ mt: 1.25, px: 1 }}>
                      {svc5Total_ga > 0 && (
                        <Stack direction="row" spacing={3}>
                          <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                            <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>CGST @ 2.5% (5% services)</Typography>
                            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(svcCgst5_ga)}</Typography>
                          </Stack>
                          <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                            <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>SGST @ 2.5%</Typography>
                            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(svcCgst5_ga)}</Typography>
                          </Stack>
                        </Stack>
                      )}
                      {svc18Total_ga > 0 && (
                        <Stack direction="row" spacing={3}>
                          <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                            <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>CGST @ 9% (18% services)</Typography>
                            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(svcCgst18_ga)}</Typography>
                          </Stack>
                          <Stack direction="row" justifyContent="space-between" sx={{ flex: 1 }}>
                            <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>SGST @ 9%</Typography>
                            <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(svcCgst18_ga)}</Typography>
                          </Stack>
                        </Stack>
                      )}
                    </Stack>
                  )}
                  <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
                    <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#e65100' }}>
                      Subtotal: {fmt(otherTotal + svcCgst + svcSgst)}
                    </Typography>
                  </Stack>
                </>
              )}
            </Box>
          )}

          {/* ── 3a. Restaurant (Food) ── */}
          <RestaurantBillsSection
            label="Restaurant (Food)" color="#2e7d32" icon={RestaurantRoundedIcon}
            bills={foodBills} pendingOrders={pendingRsSvcs} room={room}
            isPostedToRoom={isPostedToRoom} txAmt={txAmt} fmt={fmt}
            roomBillsTotal={foodRoomBillsTotal} btcBillsTotal={foodBtcBillsTotal}
            directPaidTotal={foodDirectPaidTotal} pendingRsTotal={pendingRsTotal}
            billKind="restaurant" canAct={canActOnTaggedBills}
            onUntag={(tx) => { setActionTx({ kind: 'restaurant', tx }); setActionMode('untag'); }}
            onSettle={(tx) => { setActionTx({ kind: 'restaurant', tx }); setActionMode('settle'); setActionMethod(''); setActionDetail({}); }}
            onRetag={(tx) => { setActionTx({ kind: 'restaurant', tx }); setActionMode('retag'); setRetagTarget(null); }}
            isLocked={isRoomTagLocked}
          />

          {/* ── 3b. Restaurant (Bar) ── */}
          <RestaurantBillsSection
            label="Restaurant (Bar)" color="#7C3AED" icon={LocalBarRoundedIcon}
            bills={barBills} room={room}
            isPostedToRoom={isPostedToRoom} txAmt={txAmt} fmt={fmt}
            roomBillsTotal={barRoomBillsTotal} btcBillsTotal={barBtcBillsTotal}
            directPaidTotal={barDirectPaidTotal}
            billKind="restaurant" canAct={canActOnTaggedBills}
            onUntag={(tx) => { setActionTx({ kind: 'restaurant', tx }); setActionMode('untag'); }}
            onSettle={(tx) => { setActionTx({ kind: 'restaurant', tx }); setActionMode('settle'); setActionMethod(''); setActionDetail({}); }}
            onRetag={(tx) => { setActionTx({ kind: 'restaurant', tx }); setActionMode('retag'); setRetagTarget(null); }}
            isLocked={isRoomTagLocked}
          />

          {/* ── 3c. Banquet Functions — out of scope (agent.md, 2026-10-31): Banquet never used
              postToRoom in the restaurant/other-services sense this change targets. ── */}
          <RestaurantBillsSection
            label="Banquet Functions" color="#1565c0" icon={EventRoundedIcon}
            bills={banquetBillsAdapted} room={room}
            isPostedToRoom={isPostedToRoom} txAmt={txAmt} fmt={fmt}
            roomBillsTotal={banquetRoomBillsTotal} btcBillsTotal={banquetBtcBillsTotal}
            directPaidTotal={banquetDirectPaidTotal}
          />

          {/* ── 3d. Receipt Summary (2026-10-31, agent.md) — every money-in event across the stay,
              with an option to collect a new payment and allocate it across due bills / the room. ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.25, border: '1px solid', borderColor: alpha('#0288D1', 0.2) }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" sx={{ mb: 1 }}>
              <SectionHead label="Receipt Summary" icon={AddCardRoundedIcon} color="#0288D1" />
              {canActOnTaggedBills && (
                <Button size="small" variant="contained" startIcon={<AddCardRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={() => { setCollectOpen(true); setCollectAmount(''); setCollectMethod(''); setCollectDetail({}); setCollectBillIds([]); setCollectError(''); }}
                  sx={{ borderRadius: 2, bgcolor: '#0288D1', '&:hover': { bgcolor: '#0277BD' } }}>
                  Collect Payment
                </Button>
              )}
            </Stack>
            <FolioTable
              columns={['S.No', 'Date', 'Mode', 'For', 'Amount']}
              widths={[36, 90, 90, 'flex', 100]}
              rows={receiptRows.map((r, i) => [
                String(i + 1),
                fmtDate(r.date),
                r.mode,
                r.label,
                fmt(r.amount),
              ])}
              emptyMessage="No payments collected against this stay yet"
            />
            {receiptRows.length > 0 && (
              <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1.5, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#0288D1' }}>
                  Total Received: {fmt(receiptRows.reduce((s, r) => s + r.amount, 0))}
                </Typography>
              </Stack>
            )}
          </Box>

          {/* ── 4. Account Summary ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.25, border: '1px solid', borderColor: alpha('#00695c', 0.25) }}>
            <SectionHead label="Account Summary" icon={ReceiptLongRoundedIcon} color="#00695c" />

            <Stack spacing={0.65}>
              <SummaryRow label="Accommodation" value={fmt(roomCharges)} />
              {gstRegistered && accomCgst5 > 0 && (
                <>
                  <SummaryRow label="CGST @ 2.5% (Room)" value={fmt(accomCgst5)} />
                  <SummaryRow label="SGST @ 2.5% (Room)" value={fmt(accomCgst5)} />
                </>
              )}
              {gstRegistered && accomCgst18 > 0 && (
                <>
                  <SummaryRow label="CGST @ 9% (Room)" value={fmt(accomCgst18)} />
                  <SummaryRow label="SGST @ 9% (Room)" value={fmt(accomCgst18)} />
                </>
              )}

              {(otherServiceDueTotal > 0 || otherServicePaidTotal > 0) && (
                <>
                  <Divider sx={{ my: 0.5 }} />
                  {otherServiceDueTotal > 0 && <SummaryRow label="Other Services (Due)" value={fmt(otherServiceDueTotal)} />}
                  {otherServicePaidTotal > 0 && (
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="body2" color="text.disabled">Other Services (Paid)</Typography>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip label="Already paid" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(46,125,50,0.08)', color: '#2e7d32' }} />
                        <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(otherServicePaidTotal)}</Typography>
                      </Stack>
                    </Stack>
                  )}
                </>
              )}
              {otherTotal > 0 && (
                <>
                  <Divider sx={{ my: 0.5 }} />
                  <SummaryRow label="Other Services (Legacy)" value={fmt(otherTotal)} />
                  {gstRegistered && svc5Total_ga > 0 && (
                    <>
                      <SummaryRow label="CGST @ 2.5% (5% Services)" value={fmt(svcCgst5_ga)} />
                      <SummaryRow label="SGST @ 2.5% (5% Services)" value={fmt(svcCgst5_ga)} />
                    </>
                  )}
                  {gstRegistered && svc18Total_ga > 0 && (
                    <>
                      <SummaryRow label="CGST @ 9% (18% Services)" value={fmt(svcCgst18_ga)} />
                      <SummaryRow label="SGST @ 9% (18% Services)" value={fmt(svcCgst18_ga)} />
                    </>
                  )}
                </>
              )}

              {(foodRoomBillsTotal > 0 || barRoomBillsTotal > 0 || banquetRoomBillsTotal > 0) && <Divider sx={{ my: 0.5 }} />}
              {foodRoomBillsTotal > 0 && <SummaryRow label="Restaurant (Food)" value={fmt(foodRoomBillsTotal)} />}
              {barRoomBillsTotal > 0 && <SummaryRow label="Restaurant (Bar)" value={fmt(barRoomBillsTotal)} />}
              {banquetRoomBillsTotal > 0 && <SummaryRow label="Banquet Functions" value={fmt(banquetRoomBillsTotal)} />}
              {(foodBtcBillsTotal > 0 || barBtcBillsTotal > 0) && (
                <>
                  {roomBillsTotal === 0 && <Divider sx={{ my: 0.5 }} />}
                  {foodBtcBillsTotal > 0 && (
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="body2" color="text.disabled">Restaurant Food (BTC — record)</Typography>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip label="Not collected" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(245,158,11,0.1)', color: '#d97706' }} />
                        <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(foodBtcBillsTotal)}</Typography>
                      </Stack>
                    </Stack>
                  )}
                  {barBtcBillsTotal > 0 && (
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="body2" color="text.disabled">Restaurant Bar (BTC — record)</Typography>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip label="Not collected" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(245,158,11,0.1)', color: '#d97706' }} />
                        <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(barBtcBillsTotal)}</Typography>
                      </Stack>
                    </Stack>
                  )}
                  {banquetBtcBillsTotal > 0 && (
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="body2" color="text.disabled">Banquet Functions (BTC — record)</Typography>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip label="Not collected" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(245,158,11,0.1)', color: '#d97706' }} />
                        <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(banquetBtcBillsTotal)}</Typography>
                      </Stack>
                    </Stack>
                  )}
                </>
              )}
              {pendingRsTotal > 0 && (
                <>
                  {roomBillsTotal === 0 && btcBillsTotal === 0 && directPaidTotal === 0 && <Divider sx={{ my: 0.5 }} />}
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2" color="text.disabled">Restaurant (KOT Pending)</Typography>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Chip label="Not settled" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(245,158,11,0.1)', color: '#d97706' }} />
                      <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(pendingRsTotal)}</Typography>
                    </Stack>
                  </Stack>
                </>
              )}
              {directPaidTotal > 0 && (
                <>
                  {roomBillsTotal === 0 && btcBillsTotal === 0 && <Divider sx={{ my: 0.5 }} />}
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2" color="text.disabled">Restaurant (Paid at counter)</Typography>
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Chip label="Already paid" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(21,101,192,0.08)', color: '#1565c0' }} />
                      <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(directPaidTotal)}</Typography>
                    </Stack>
                  </Stack>
                </>
              )}
              {banquetDirectPaidTotal > 0 && (
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="body2" color="text.disabled">Banquet (Paid at counter)</Typography>
                  <Stack direction="row" spacing={0.75} alignItems="center">
                    <Chip label="Already paid" size="small" sx={{ fontSize: 9, height: 16, bgcolor: 'rgba(21,101,192,0.08)', color: '#1565c0' }} />
                    <Typography variant="body2" fontWeight={600} color="text.disabled">{fmt(banquetDirectPaidTotal)}</Typography>
                  </Stack>
                </Stack>
              )}

              <Divider sx={{ my: 0.75 }} />

              {/* Gross Total */}
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(0,105,92,0.06)', border: '1px solid rgba(0,105,92,0.15)' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#004d40' }}>Gross Total</Typography>
                  <Typography sx={{ fontSize: 18, fontWeight: 900, color: '#00695c' }}>{fmt(grossTotal)}</Typography>
                </Stack>
              </Box>

              {advancePaid > 0 && (
                <Box sx={{ px: 0.5 }}>
                  <SummaryRow
                    label={`Advance Paid${booking?.advancePaymentMethod ? ` (${booking.advancePaymentMethod.toUpperCase()})` : ''}`}
                    value={`− ${fmt(advancePaid)}`} highlight />
                  {advanceRefText && (
                    <Typography variant="caption" sx={{ display: 'block', textAlign: 'right', color: 'text.disabled', fontSize: 10.5 }}>
                      {advanceRefText}
                    </Typography>
                  )}
                </Box>
              )}

              {/* Balance Due */}
              <Box sx={{ p: 2, borderRadius: 2, background: 'linear-gradient(135deg, rgba(0,105,92,0.12) 0%, rgba(0,137,123,0.08) 100%)', border: '2px solid rgba(0,105,92,0.3)' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#004d40', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      Balance Due
                    </Typography>
                    <Typography sx={{ fontSize: 10, color: 'text.disabled', mt: 0.2 }}>
                      Estimated · Excludes checkout round-off
                    </Typography>
                  </Box>
                  <Typography sx={{ fontSize: 26, fontWeight: 900, color: '#00695c', letterSpacing: -0.5 }}>
                    {fmt(balanceDue)}
                  </Typography>
                </Stack>
              </Box>
            </Stack>
          </Box>

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Close</Button>
          <Button variant="contained" startIcon={<LocalPrintshopRoundedIcon />} onClick={handlePrint}
            sx={{
              borderRadius: 2, px: 3,
              background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)', filter: 'brightness(1.08)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}>
            Print Folio
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>

    {/* ── Untag / Settle a room-tagged pending bill (2026-10-31, agent.md) ── */}
    <Dialog open={!!actionTx} onClose={closeActionDialog} fullWidth maxWidth="xs" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: actionMode === 'untag' ? 'linear-gradient(135deg, #475569 0%, #64748B 100%)' : actionMode === 'retag' ? 'linear-gradient(135deg, #7c3aed 0%, #a78bfa 100%)' : 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                {actionMode === 'untag' ? <LinkOffRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                  : actionMode === 'retag' ? <SwapHorizRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                  : <PaymentRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />}
              </Box>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>
                  {actionMode === 'untag' ? 'Untag from Room' : actionMode === 'retag' ? 'Re-tag to Another Room' : 'Settle Now'}
                </Typography>
                <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', mt: 0.3 }}>
                  Bill {actionTx?.tx?.billNo || actionTx?.tx?.invoiceNumber || ''} · {fmt(Number(actionTx?.tx?.totalAmount ?? actionTx?.tx?.totalPaid) || 0)}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={closeActionDialog}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        {actionError && <Alert severity="error" sx={{ mb: 2 }}>{actionError}</Alert>}

        {actionMode === 'untag' && (
          <Typography sx={{ fontSize: 13.5, color: 'text.secondary' }}>
            This removes the room tag from this bill. It stops appearing on this guest's folio and
            can no longer be collected at hotel checkout — settle it separately afterward in{' '}
            {actionTx?.kind === 'restaurant' ? 'the Restaurant Billing Register' : 'Master / Billing’s Other Services tab'}.
          </Typography>
        )}

        {actionMode === 'retag' && (
          <Stack spacing={2}>
            <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
              Moves this bill to the correct room — for a bill tagged to the wrong room by
              mistake. Payment status, amount, and payment method are untouched.
            </Typography>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Correct Room *</Typography>
              <Autocomplete
                options={retagBookings}
                getOptionLabel={(b) => `Room ${b.room?.roomNumber || '?'} — ${b.guestName || ''}`}
                value={retagTarget}
                onChange={(_, v) => setRetagTarget(v)}
                isOptionEqualToValue={(a, b) => a._id === b._id}
                renderInput={(params) => (
                  <TextField {...params} size="small" placeholder="Search checked-in rooms…"
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                )}
              />
            </Stack>
          </Stack>
        )}

        {actionMode === 'settle' && (
          <Stack spacing={2}>
            <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
              Collects payment for this bill right now and removes its room tag — receipt date is
              always today.
            </Typography>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment Method *</Typography>
              <TextField select fullWidth size="small" value={actionMethod}
                onChange={(e) => { setActionMethod(e.target.value); setActionDetail({}); }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                <MenuItem value="cash">Cash</MenuItem>
                <MenuItem value="card">Card</MenuItem>
                <MenuItem value="upi">UPI</MenuItem>
                <MenuItem value={actionTx?.kind === 'restaurant' ? 'check' : 'cheque'}>Cheque</MenuItem>
                <MenuItem value="banktransfer">Bank Transfer</MenuItem>
              </TextField>
            </Stack>

            {actionMethod === 'upi' && (
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UPI Transaction ID</Typography>
                <TextField fullWidth size="small" value={actionDetail.transactionId || ''}
                  onChange={(e) => setActionDetail((d) => ({ ...d, transactionId: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            )}
            {actionMethod === 'card' && (
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Card UTR / Approval Code</Typography>
                <TextField fullWidth size="small" value={actionDetail.utrId || ''}
                  onChange={(e) => setActionDetail((d) => ({ ...d, utrId: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            )}
            {actionMethod === 'banktransfer' && (
              <>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                  <TextField fullWidth size="small" value={actionDetail.bankName || ''}
                    onChange={(e) => setActionDetail((d) => ({ ...d, bankName: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                  <TextField fullWidth size="small" value={actionDetail.utrId || ''}
                    onChange={(e) => setActionDetail((d) => ({ ...d, utrId: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </>
            )}
            {(actionMethod === 'check' || actionMethod === 'cheque') && (
              <>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque No. *</Typography>
                  <TextField fullWidth size="small" value={actionDetail.chequeNo || ''}
                    onChange={(e) => setActionDetail((d) => ({ ...d, chequeNo: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque Date *</Typography>
                  <TextField fullWidth size="small" type="date" InputLabelProps={{ shrink: true }} value={actionDetail.chequeDate || ''}
                    onChange={(e) => setActionDetail((d) => ({ ...d, chequeDate: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                  <TextField fullWidth size="small" value={actionDetail.bankName || ''}
                    onChange={(e) => setActionDetail((d) => ({ ...d, bankName: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={closeActionDialog} disabled={actionBusy} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" disabled={actionBusy || (actionMode === 'settle' && !actionMethod) ||
              (actionMode === 'retag' && !retagTarget) ||
              (actionMethod === 'banktransfer' && (!actionDetail.bankName || !actionDetail.utrId)) ||
              ((actionMethod === 'check' || actionMethod === 'cheque') && (!actionDetail.chequeNo || !actionDetail.chequeDate || !actionDetail.bankName))}
            onClick={actionMode === 'untag' ? handleUntag : actionMode === 'retag' ? handleRetag : handleSettle}
            startIcon={actionBusy ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: 2, px: 3,
              background: actionMode === 'untag' ? 'linear-gradient(135deg, #475569 0%, #64748B 100%)' : actionMode === 'retag' ? 'linear-gradient(135deg, #7c3aed 0%, #a78bfa 100%)' : 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)',
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}>
            {actionMode === 'untag' ? 'Remove Tag' : actionMode === 'retag' ? 'Re-tag' : 'Confirm Settlement'}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>

    {/* ── Collect Payment (2026-10-31, agent.md) ── */}
    <Dialog open={collectOpen} onClose={closeCollectDialog} fullWidth maxWidth="xs" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #0288D1 0%, #4FC3F7 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <AddCardRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Collect Payment</Typography>
                <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', mt: 0.3 }}>
                  {room?.roomNumber ? `Room ${room.roomNumber}` : ''} · {booking?.guestName || ''}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={closeCollectDialog}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          {collectError && <Alert severity="error">{collectError}</Alert>}

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Amount Received *</Typography>
            <TextField fullWidth size="small" type="number" value={collectAmount}
              onChange={(e) => setCollectAmount(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>

          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment Method *</Typography>
            <TextField select fullWidth size="small" value={collectMethod}
              onChange={(e) => { setCollectMethod(e.target.value); setCollectDetail({}); }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
              <MenuItem value="cash">Cash</MenuItem>
              <MenuItem value="card">Card</MenuItem>
              <MenuItem value="upi">UPI</MenuItem>
              <MenuItem value="check">Cheque</MenuItem>
              <MenuItem value="banktransfer">Bank Transfer</MenuItem>
            </TextField>
          </Stack>

          {collectMethod === 'upi' && (
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UPI Transaction ID</Typography>
              <TextField fullWidth size="small" value={collectDetail.transactionId || ''}
                onChange={(e) => setCollectDetail((d) => ({ ...d, transactionId: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          )}
          {collectMethod === 'card' && (
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Card UTR / Approval Code</Typography>
              <TextField fullWidth size="small" value={collectDetail.utrId || ''}
                onChange={(e) => setCollectDetail((d) => ({ ...d, utrId: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          )}
          {collectMethod === 'banktransfer' && (
            <>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                <TextField fullWidth size="small" value={collectDetail.bankName || ''}
                  onChange={(e) => setCollectDetail((d) => ({ ...d, bankName: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                <TextField fullWidth size="small" value={collectDetail.utrId || ''}
                  onChange={(e) => setCollectDetail((d) => ({ ...d, utrId: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </>
          )}
          {collectMethod === 'check' && (
            <>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque No. *</Typography>
                <TextField fullWidth size="small" value={collectDetail.chequeNo || ''}
                  onChange={(e) => setCollectDetail((d) => ({ ...d, chequeNo: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque Date *</Typography>
                <TextField fullWidth size="small" type="date" InputLabelProps={{ shrink: true }} value={collectDetail.chequeDate || ''}
                  onChange={(e) => setCollectDetail((d) => ({ ...d, chequeDate: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                <TextField fullWidth size="small" value={collectDetail.bankName || ''}
                  onChange={(e) => setCollectDetail((d) => ({ ...d, bankName: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </>
          )}

          {dueBillOptions.length > 0 && (
            <Stack spacing={0.5}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Apply to Due Bill(s) — optional</Typography>
              {dueBillOptions.map((opt) => (
                <FormControlLabel key={opt.id}
                  control={<Checkbox size="small" checked={collectBillIds.includes(opt.id)}
                    onChange={(e) => setCollectBillIds((ids) => e.target.checked ? [...ids, opt.id] : ids.filter((id) => id !== opt.id))} />}
                  label={<Typography sx={{ fontSize: 12.5 }}>{opt.label} — {fmt(opt.amount)} (full amount)</Typography>} />
              ))}
            </Stack>
          )}

          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: collectRemainder < 0 ? 'rgba(220,38,38,0.08)' : 'rgba(2,136,209,0.08)', border: '1px solid', borderColor: collectRemainder < 0 ? 'rgba(220,38,38,0.3)' : 'rgba(2,136,209,0.25)' }}>
            <Stack direction="row" justifyContent="space-between">
              <Typography sx={{ fontSize: 12, fontWeight: 600, color: collectRemainder < 0 ? '#DC2626' : '#0288D1' }}>
                {collectRemainder < 0 ? 'Selected bills exceed amount entered' : 'Remaining → Room / Advance'}
              </Typography>
              <Typography sx={{ fontSize: 13, fontWeight: 800, color: collectRemainder < 0 ? '#DC2626' : '#0288D1' }}>
                {fmt(Math.max(0, collectRemainder))}
              </Typography>
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={closeCollectDialog} disabled={collectBusy} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" disabled={collectBusy || !collectMethod || collectEnteredAmount <= 0 || collectRemainder < 0 ||
              (collectMethod === 'banktransfer' && (!collectDetail.bankName || !collectDetail.utrId)) ||
              (collectMethod === 'check' && (!collectDetail.chequeNo || !collectDetail.chequeDate || !collectDetail.bankName))}
            onClick={handleCollectPayment}
            startIcon={collectBusy ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #0288D1 0%, #4FC3F7 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            Confirm Collection
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
    </>
  );
}
