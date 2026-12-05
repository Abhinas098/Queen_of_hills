import useAuth from '../../../hooks/useAuth';
import { printReservationConfirmationSlip } from './printReservationConfirmationSlip';
import { inclusiveOf } from '../../../utils/hotelGst';

import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

const GRADIENT = 'linear-gradient(135deg, #0d1b2a 0%, #1e3a5f 100%)';
const ACCENT   = '#1e3a5f';

// ─── Date formatter ───────────────────────────────────────────────────────────
function fmtDate(d, opts = { day: '2-digit', month: 'short', year: 'numeric' }) {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', opts);
}
function fmtTime(t) {
  if (!t) return '—';
  try {
    const [h, m] = t.split(':');
    const hr = parseInt(h, 10);
    const suffix = hr >= 12 ? 'PM' : 'AM';
    const hr12   = hr % 12 || 12;
    return `${String(hr12).padStart(2, '0')}:${m || '00'} ${suffix}`;
  } catch { return t; }
}

// Manual rate overrides (GST-inclusive/exclusive rate entry, 2026-07-16) are saved per-period in
// booking.ratePeriods, not on the room master — reading room.rate directly ignores any override
// the room actually has, showing the master price even when a different rate was actually entered
// and billed. Mirrors the Total Tariff figure's own ratePeriods-first logic (agent.md §20.12),
// scoped to just this room's own periods. Multiple periods for the same room (a date-wise plan)
// are nights-weighted into one representative average nightly rate, since this is a single
// summary line, not a period-by-period breakdown.
function roomNightlyRate(booking, room) {
  const periods = booking?.ratePeriods || [];
  if (!periods.length) return Number(room?.rate) || 0;
  const isPrimary  = String(booking?.room?._id || booking?.room) === String(room?._id);
  const ownPeriods = periods.filter((p) => p.room ? String(p.room?._id || p.room) === String(room?._id) : isPrimary);
  if (!ownPeriods.length) return Number(room?.rate) || 0;
  const totalNights = ownPeriods.reduce((s, p) => s + (Number(p.nights) || 0), 0);
  if (totalNights <= 0) return Number(ownPeriods[0].roomRate) || 0;
  return ownPeriods.reduce((s, p) => s + (Number(p.roomRate) || 0) * (Number(p.nights) || 0), 0) / totalNights;
}

// The primary room's food plan lives on booking.foodPlan; a linked room's own plan (which can
// differ from the primary's) lives in booking.linkedRoomFoodPlans, keyed by room — same
// resolution already used by HotelBillingDialog.jsx/HotelSplitDialog.jsx for per-room plan
// charges. Reading booking.foodPlan unconditionally would show the PRIMARY room's plan even
// when printing a linked room's own card.
function resolveFoodPlan(booking, room) {
  const isPrimary = String(booking?.room?._id || booking?.room) === String(room?._id);
  if (isPrimary) return booking?.foodPlan || null;
  return (booking?.linkedRoomFoodPlans || []).find(
    (lfp) => String(lfp.room?._id || lfp.room) === String(room?._id)
  )?.foodPlan || null;
}

// Same shape as roomNightlyRate above, scoped to the food plan's own per-night extra charge
// (booking.ratePeriods[].planCharge) instead of the room rate — kept as a separate function
// rather than a shared "field" param since the no-ratePeriods fallback differs (food plan
// master's extraCharge, not room.rate). Mirrors HotelDashboard.jsx's inline Food Plan rate calc.
function planNightlyRate(booking, room) {
  const periods = booking?.ratePeriods || [];
  if (!periods.length) return Number(resolveFoodPlan(booking, room)?.extraCharge) || 0;
  const isPrimary  = String(booking?.room?._id || booking?.room) === String(room?._id);
  const ownPeriods = periods.filter((p) => p.room ? String(p.room?._id || p.room) === String(room?._id) : isPrimary);
  if (!ownPeriods.length) return Number(resolveFoodPlan(booking, room)?.extraCharge) || 0;
  const totalNights = ownPeriods.reduce((s, p) => s + (Number(p.nights) || 0), 0);
  if (totalNights <= 0) return Number(ownPeriods[0].planCharge) || 0;
  return ownPeriods.reduce((s, p) => s + (Number(p.planCharge) || 0) * (Number(p.nights) || 0), 0) / totalNights;
}

// ─── HTML registration card builder ──────────────────────────────────────────
function buildRegistrationCardHtml(booking, room, printConfig) {
  if (!booking || !room) return '<html><body>No booking data.</body></html>';

  const pc = printConfig || {};
  const b  = booking;

  const dateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const addlGuestsHtml = (b.additionalGuests || []).length === 0 ? '' : `
    <div class="section-head">ADDITIONAL GUESTS</div>
    <table class="guest-table" style="margin-top:0">
      <thead>
        <tr>
          <th style="width:5%">S.No</th>
          <th>Name</th>
          <th style="width:12%">Type</th>
          <th style="width:12%">Gender</th>
          <th style="width:20%">Mobile</th>
          <th style="width:18%">ID No.</th>
          <th style="width:8%">FGN</th>
        </tr>
      </thead>
      <tbody>
        ${(b.additionalGuests || []).map((g, i) => `
          <tr>
            <td style="text-align:center">${i + 1}</td>
            <td>${g.name || '—'}</td>
            <td>${g.type || '—'}</td>
            <td>${g.gender || '—'}</td>
            <td>${g.mobile || '—'}</td>
            <td>${g.idNumber || '—'}</td>
            <td style="text-align:center">${g.isForeigner ? '✓' : ''}</td>
          </tr>
          ${g.isForeigner ? `
            <tr>
              <td colspan="7" style="background:#fff8f6;padding:4px 8px;font-size:8pt;color:#b71c1c">
                Passport: ${g.passportNo || '—'} &nbsp;|&nbsp; Visa: ${g.visaNo || '—'} &nbsp;|&nbsp;
                Nationality: ${g.nationality || '—'} &nbsp;|&nbsp;
                India Arrival: ${g.indiaArrivalDate ? fmtDate(g.indiaArrivalDate) : '—'} &nbsp;|&nbsp;
                Visa Expiry: ${g.visaExpiry ? fmtDate(g.visaExpiry) : '—'}
              </td>
            </tr>
          ` : ''}
        `).join('')}
      </tbody>
    </table>
  `;

  const foreignerHtml = !b.isForeigner ? '' : `
    <div class="section-head foreigner-head">FOREIGNER / VISA DETAILS</div>
    <table class="foreigner-table" style="margin-top:0">
      <tr><th>Nationality</th><td>${b.nationality || '—'}</td><th>India Arrival</th><td>${b.indiaArrivalDate ? fmtDate(b.indiaArrivalDate) : '—'}</td></tr>
      <tr><th>Passport No.</th><td>${b.passportNo || '—'}</td><th>Passport Issued At</th><td>${b.passportIssuedAt || '—'}</td></tr>
      <tr><th>Passport Issue Date</th><td>${b.passportIssueDate ? fmtDate(b.passportIssueDate) : '—'}</td><th>Stay Duration</th><td>${b.stayDuration || '—'}</td></tr>
      <tr><th>Visa No.</th><td>${b.visaNo || '—'}</td><th>Visa Issued At</th><td>${b.visaIssuedAt || '—'}</td></tr>
      <tr><th>Visa Issue Date</th><td>${b.visaIssueDate ? fmtDate(b.visaIssueDate) : '—'}</td><th>Visa Expiry Date</th><td>${b.visaExpiry ? fmtDate(b.visaExpiry) : '—'}</td></tr>
    </table>
  `;

  // Absent entirely when switched off (agent.md §8) — not shown with empty/zeroed text.
  // Defaults to enabled (matches pc.guestDeclarationEnabled's own `?? true` fallback in
  // authController.js/handleToken.js — this paragraph printed unconditionally before the
  // toggle existed).
  const _declarationHtml = pc.guestDeclarationEnabled === false ? '' : `
    <div class="declaration">
      <strong>DECLARATION BY GUEST:</strong> ${pc.guestDeclarationText || 'I hereby declare that the particulars furnished above are true and correct to the best of my knowledge. I agree to abide by the rules and regulations of the hotel. I am aware that the hotel has the right to take any action deemed necessary in case of any misbehaviour or violation of hotel policies. In case of foreign guests — The above particulars are correct as per the travel documents produced.'}
    </div>
  `;

  const linkedRoomsText = (b.linkedRooms || []).length > 0
    ? `Room ${room.roomNumber} + Linked: ${(b.linkedRooms || []).map((lr) => `Room ${lr.roomNumber || lr}`).join(', ')}`
    : `Room ${room.roomNumber}`;

  const _hasLinked = (b.linkedRooms || []).length > 0 && b.room?.roomNumber;
  // ratePeriods sums every period regardless of which room it's tagged to (agent.md §20.12),
  // so it's the correct total whenever present — including linked-room bookings.
  const _hasRP     = (b.ratePeriods || []).length > 0;
  const _rpTotal   = _hasRP ? (b.ratePeriods || []).reduce((s, p) => s + (Number(p.amount) || 0), 0) : null;
  const _otherSvc  = (b.otherServices || []).reduce((s, sv) => s + (Number(sv.amount) || 0), 0);
  const _rate      = roomNightlyRate(b, room);
  const _planRate  = planNightlyRate(b, room);
  // The room being printed may be a linked room with its OWN food plan (ratePeriods.foodPlan for
  // its own periods, else linkedRoomFoodPlans) — distinct from the primary room's booking.foodPlan.
  const _roomFoodPlan = _hasRP
    ? (b.ratePeriods || []).find((p) =>
        (p.room ? String(p.room?._id || p.room) === String(room?._id) : String(b.room?._id || b.room) === String(room?._id)) && p.foodPlan
      )?.foodPlan
    : resolveFoodPlan(b, room);
  const _hasPlan   = !!_roomFoodPlan;
  // "(C-Form)" is the foreigner registration form — only append it when the primary guest OR any
  // additional guest is actually a foreigner, not on every domestic card.
  const _isForeignerCard = b.isForeigner || (b.additionalGuests || []).some((g) => g.isForeigner);
  const _cardTitle = `Guest Registration Card${_isForeignerCard ? ' (C-Form)' : ''}`;
  const _accom     = _rpTotal !== null
    ? _rpTotal
    : (_hasLinked
        ? [b.room, ...(b.linkedRooms || [])].reduce((s, r) => s + (Number(r?.rate) || 0), 0)
        : Number(room.rate) || 0
      ) * Number(b.nights || 0);
  // ratePeriods.amount already folds planCharge in (schema: amount = (roomRate + planCharge) ×
  // nights), so only add the plan charge separately when there are no ratePeriods to avoid
  // double-counting it.
  const _totalTariff = _accom + (!_hasRP ? _planRate * Number(b.nights || 0) : 0) + _otherSvc;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Guest Registration Card — ${b.guestName}</title>
<style>
  @page { size: A4; margin: 14mm 14mm 14mm 14mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9pt;
    color: #111;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* ── Hotel Header ── */
  .hotel-header {
    position: relative;
    text-align: ${pc.headerAlignment || 'center'};
    border-bottom: 3px double #333;
    padding-bottom: 8px;
    margin-bottom: 6px;
  }
  .hotel-header-logo { max-height: 80px; max-width: 220px; object-fit: contain; }
  .hotel-header-logo.pos-left  { position: absolute; left: 0; top: 0; }
  .hotel-header-logo.pos-right { position: absolute; right: 0; top: 0; }
  .hotel-header-logo.pos-center{ display: block; margin: 0 auto 6px; }
  .hotel-name {
    font-size: 20pt;
    font-weight: bold;
    letter-spacing: 1.5px;
    color: #0d1b2a;
    text-transform: uppercase;
  }
  .hotel-tagline {
    font-size: 9pt;
    color: #555;
    font-style: italic;
    margin-top: 1px;
  }
  .hotel-meta {
    font-size: 8pt;
    color: #333;
    margin-top: 4px;
    letter-spacing: 0.2px;
  }

  /* ── Card title banner — border-only so it prints with no background needed ── */
  .card-title {
    color: #0d1b2a;
    font-size: 11pt;
    font-weight: bold;
    text-align: center;
    letter-spacing: 3px;
    text-transform: uppercase;
    padding: 5px 0;
    margin: 8px 0;
    border-top: 2.5px solid #0d1b2a;
    border-bottom: 2.5px solid #0d1b2a;
  }

  /* ── Top meta bar ── */
  .meta-bar {
    display: flex;
    justify-content: space-between;
    font-size: 8pt;
    border: 1px solid #ccc;
    background: #f5f5f5;
    padding: 4px 8px;
    margin-bottom: 6px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .meta-bar span { font-weight: bold; }

  /* ── Section heads — light bg + left accent border, always readable in print ── */
  .section-head {
    background: #e8eaf6;
    color: #1a237e;
    font-size: 8.5pt;
    font-weight: bold;
    padding: 3px 6px 3px 12px;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    margin-top: 8px;
    border-left: 4px solid #1a237e;
    border-bottom: 1px solid #c5cae9;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .foreigner-head {
    background: #ffebee;
    color: #b71c1c;
    border-left-color: #b71c1c;
    border-bottom-color: #ffcdd2;
  }

  /* ── Tables ── */
  table { width: 100%; border-collapse: collapse; font-size: 9pt; }
  th, td { border: 1px solid #bbb; padding: 4px 7px; vertical-align: middle; }
  th { background: #eceff5; font-weight: bold; text-align: left; width: 28%; white-space: nowrap; }

  .guest-table th {
    background: #e8eaf6;
    text-align: center;
    width: auto;
  }
  .guest-table td { text-align: left; }

  .foreigner-table th { background: #ffebee; width: 22%; }

  /* ── Billing row ── */
  .billing-row td { padding: 4px 7px; }

  /* ── Declaration ── */
  .declaration {
    font-size: 7.5pt;
    color: #333;
    margin-top: 10px;
    border: 1px solid #bbb;
    padding: 6px 8px;
    line-height: 1.65;
    background: #fafafa;
  }
  .declaration strong { color: #0d1b2a; }

  /* ── Signature area ── */
  .sign-area {
    display: flex;
    gap: 16px;
    margin-top: 18px;
    border-top: 2px solid #333;
    padding-top: 4px;
  }
  .sign-box { flex: 1; padding-top: 38px; border-top: 1px solid #444; font-size: 8pt; font-weight: bold; }
  .sign-label { font-size: 8pt; color: #555; margin-bottom: 4px; }

  /* ── Footer note ── */
  .footer-note {
    text-align: center;
    font-size: 7.5pt;
    color: #888;
    margin-top: 8px;
    border-top: 1px solid #ddd;
    padding-top: 5px;
  }

  @media print {
    .no-print { display: none !important; }
  }
</style>
</head>
<body>

<!-- ── Hotel Header ── -->
<div class="hotel-header">
  ${pc.a4LogoEnabled && pc.logo ? `<img src="${pc.logo}" alt="logo" class="hotel-header-logo pos-${pc.a4LogoPosition === 'right' ? 'right' : pc.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
  <div class="hotel-name">${pc.name || 'Hotel Name'}</div>
  ${pc.tagline ? `<div class="hotel-tagline">${pc.tagline}</div>` : ''}
  <div class="hotel-meta">
    ${[pc.address, pc.city].filter(Boolean).join(', ')}
    ${pc.stateName ? `&nbsp;·&nbsp; ${pc.stateName}` : ''}
    ${pc.tel ? `&nbsp;·&nbsp; Tel: ${pc.tel}` : ''}
    ${pc.email ? `&nbsp;·&nbsp; ${pc.email}` : ''}
    ${pc.gstin ? `<br><strong>GSTIN:</strong> ${pc.gstin}` : ''}
  </div>
</div>

<!-- ── Card title ── -->
<div class="card-title">${_cardTitle}</div>

<!-- ── Meta bar ── -->
<div class="meta-bar">
  <div>Date: <span>${dateStr}</span></div>
  <div>Room(s): <span>${linkedRoomsText}</span></div>
  <div>Floor: <span>${room.floor?.floorName || '—'}</span></div>
  <div>Category: <span>${room.roomCategory?.name || '—'}</span></div>
  <div>Mode: <span>${b.mode === 'reservation' ? 'Reservation' : 'Walk-In'}</span></div>
</div>

<!-- ── Primary Guest Details ── -->
<div class="section-head">Primary Guest Details</div>
<table style="margin-top:0">
  <tr>
    <th>Full Name</th><td colspan="3"><strong>${b.guestName || '—'}</strong></td>
  </tr>
  <tr>
    <th>Mobile No.</th><td>${b.phone || '—'}</td>
    <th>Email</th><td>${b.email || '—'}</td>
  </tr>
  <tr>
    <th>Date of Birth</th><td>${b.dob ? fmtDate(b.dob) : '—'}</td>
    <th>Gender</th><td>${b.gender || '—'}</td>
  </tr>
  <tr>
    <th>Country</th><td>${b.country || '—'}</td>
    <th>Nationality</th><td>${b.isForeigner ? (b.nationality || '—') : 'Indian'}</td>
  </tr>
  <tr>
    <th>Arrived From</th><td>${b.arrivedFrom || '—'}</td>
    <th>Purpose of Visit</th><td>${b.purposeOfVisit || '—'}</td>
  </tr>
  <tr>
    <th>Address</th><td colspan="3">${b.address || '—'}</td>
  </tr>
  <tr>
    <th>ID Type</th><td>${b.idType || '—'}</td>
    <th>ID No.</th><td>${b.idNumber || '—'}</td>
  </tr>
  <tr>
    <th>Foreigner</th><td>${b.isForeigner ? '✓ YES' : 'No'}</td>
    <th>No. of Guests</th><td>${b.pax || 1} pax${(b.additionalGuests || []).length > 0 ? ` (${(b.additionalGuests.length + 1)} persons)` : ''}</td>
  </tr>
</table>

<!-- ── Room Information ── -->
<div class="section-head">Room Information</div>
<table style="margin-top:0">
  <tr>
    <th>Room No.</th><td><strong>${[room.roomNumber, ...(b.linkedRooms || []).map((lr) => lr.roomNumber || lr)].filter(Boolean).join(', ')}</strong></td>
    <th>Floor</th><td>${room.floor?.floorName || '—'}</td>
  </tr>
  <tr>
    <th>Room Category</th><td>${room.roomCategory?.name || '—'}</td>
    <th>Bed Type</th><td>${room.bedType?.name || b.bedType?.name || '—'}</td>
  </tr>
  <tr>
    <th>Room Rate / Night</th>
    <td><strong>₹ ${_rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
    ${_hasPlan ? `
    <th>Plan Rate / Night</th>
    <td><strong>₹ ${_planRate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
    ` : `
    <th>Total Tariff (${b.nights || '—'} nights)</th>
    <td><strong>${b.nights ? `₹ ${_totalTariff.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}</strong></td>
    `}
  </tr>
  ${_hasPlan ? `
  <tr>
    <th>Total Tariff (${b.nights || '—'} nights)</th>
    <td colspan="3"><strong>${b.nights ? `₹ ${_totalTariff.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}</strong></td>
  </tr>
  ` : ''}
</table>

<!-- ── Stay Details ── -->
<div class="section-head">Stay Details</div>
<table style="margin-top:0">
  <tr>
    <th>Check-In Date</th><td>${fmtDate(b.arrivalDate)}</td>
    <th>Check-In Time</th><td>${fmtTime(b.arrivalTime)}</td>
  </tr>
  <tr>
    <th>Check-Out Date</th><td>${fmtDate(b.departureDate)}</td>
    <th>No. of Nights</th><td>${b.nights || '—'}</td>
  </tr>
  <tr>
    <th>Food Plan</th><td>${_roomFoodPlan?.name || _roomFoodPlan || '—'}</td>
    <th>Bed Type</th><td>${b.bedType?.name || b.bedType || '—'}</td>
  </tr>
  <tr>
    <th>Booking Type</th><td>${b.bookingType?.name || b.bookingType || '—'}</td>
    <th>Market Segment</th><td>${b.mktSegment || '—'}</td>
  </tr>
  ${b.bookedVia ? `<tr><th>Booked Via</th><td colspan="3">${b.bookedVia}</td></tr>` : ''}
</table>

<!-- ── Billing / Company ── -->
<div class="section-head">Billing Information</div>
<table style="margin-top:0">
  <tr>
    <th>Advance Amount</th><td>₹ ${Number(b.advanceAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}${b.advanceAmount && b.advancePaymentMethod ? ` (${b.advancePaymentMethod.toUpperCase()})` : ''}</td>
    <th>Company Name</th><td>${b.companyName || '—'}</td>
  </tr>
  <tr>
    <th>Company GSTIN</th><td>${b.gstin || '—'}</td>
    <th>Company Booking Ref</th><td>${b.companyBookingId || '—'}</td>
  </tr>
  ${b.billingInstructions ? `<tr><th>Billing Instr.</th><td colspan="3">${b.billingInstructions}</td></tr>` : ''}
  ${b.specialInstructions ? `<tr><th>Special Instr.</th><td colspan="3">${b.specialInstructions}</td></tr>` : ''}
</table>

<!-- ── Foreigner Details (if applicable) ── -->
${foreignerHtml}

<!-- ── Additional Guests ── -->
${addlGuestsHtml}

<!-- ── Declaration (absent entirely when switched off, not zeroed — agent.md §8) ── -->
${_declarationHtml}

<!-- ── Signature area ── -->
<div class="sign-area">
  <div class="sign-box">
    <div class="sign-label">Guest Signature</div>
    <div style="margin-top:4px">Name: ___________________________</div>
    <div style="margin-top:6px">Date: ___________________________</div>
  </div>
  <div style="width: 1px; background: #ccc; margin: 0 8px;"></div>
  <div class="sign-box">
    <div class="sign-label">Received By (Front Desk)</div>
    <div style="margin-top:4px">Name: ___________________________</div>
    <div style="margin-top:6px">Date: ___________________________</div>
  </div>
  <div style="width: 1px; background: #ccc; margin: 0 8px;"></div>
  <div class="sign-box">
    <div class="sign-label">Authorized Signatory</div>
    <div style="margin-top:4px">Name: ___________________________</div>
    <div style="margin-top:6px">Stamp &amp; Seal:</div>
  </div>
</div>

<!-- ── Footer ── -->
<div class="footer-note">
  ${pc.name || ''} &nbsp;·&nbsp; Registration Card generated on ${dateStr}
  ${pc.address ? `&nbsp;·&nbsp; ${pc.address}` : ''}
  &nbsp;·&nbsp; This is a computer-generated document.
</div>

<script>
window.onload = function () {
  setTimeout(function () { window.print(); }, 350);
};
</script>
</body>
</html>`;
}

// ─── Preview Row helper ────────────────────────────────────────────────────────
function PreviewRow({ label, value, bold }) {
  return (
    <Stack direction="row" sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ width: '38%', px: 1.25, py: 0.65, bgcolor: alpha(ACCENT, 0.05), borderRight: '1px solid', borderColor: 'divider', flexShrink: 0 }}>
        <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary' }}>{label}</Typography>
      </Box>
      <Box sx={{ flex: 1, px: 1.25, py: 0.65 }}>
        <Typography sx={{ fontSize: 11, fontWeight: bold ? 700 : 500, color: 'text.primary' }}>{value ?? '—'}</Typography>
      </Box>
    </Stack>
  );
}

// ─── Section header ────────────────────────────────────────────────────────────
function PreviewSection({ icon: Icon, label, color = ACCENT }) {
  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 2, mb: 0.5 }}>
      <Icon sx={{ fontSize: 14, color }} />
      <Typography sx={{ fontSize: 10, fontWeight: 800, color, letterSpacing: 0.8, textTransform: 'uppercase' }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(color, 0.25) }} />
    </Stack>
  );
}

// ─── Main dialog ──────────────────────────────────────────────────────────────
export default function HotelPrintReceiptDialog({ open, booking, room, onClose }) {
  const { printConfig } = useAuth();
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  if (!open || !booking || !room) return null;

  const b = booking;

  const previewHasLinked   = (b.linkedRooms || []).length > 0 && b.room?.roomNumber;
  // ratePeriods sums every period regardless of which room it's tagged to (agent.md §20.12),
  // so it's the correct total whenever present — including linked-room bookings.
  const previewHasRP       = (b.ratePeriods || []).length > 0;
  const previewRpTotal     = previewHasRP ? (b.ratePeriods || []).reduce((s, p) => s + (Number(p.amount) || 0), 0) : null;
  const previewOtherSvc    = (b.otherServices || []).reduce((s, sv) => s + (Number(sv.amount) || 0), 0);
  const previewRate        = roomNightlyRate(b, room);
  const previewPlanRate    = planNightlyRate(b, room);
  const previewRoomFoodPlan = previewHasRP
    ? (b.ratePeriods || []).find((p) =>
        (p.room ? String(p.room?._id || p.room) === String(room?._id) : String(b.room?._id || b.room) === String(room?._id)) && p.foodPlan
      )?.foodPlan
    : resolveFoodPlan(b, room);
  const previewHasPlan     = !!previewRoomFoodPlan;
  const previewAccom       = previewRpTotal !== null
    ? previewRpTotal
    : (previewHasLinked
        ? [b.room, ...(b.linkedRooms || [])].reduce((s, r) => s + (Number(r?.rate) || 0), 0)
        : Number(room.rate) || 0
      ) * Number(b.nights || 0);
  const previewTotalTariff = previewAccom + (!previewHasRP ? previewPlanRate * Number(b.nights || 0) : 0) + previewOtherSvc;

  function handlePrint() {
    const html = buildRegistrationCardHtml(b, room, printConfig);
    const win  = window.open('', '_blank', 'width=960,height=1200,scrollbars=yes,resizable=yes');
    if (!win) {
      // Popup blocked — fallback via blob URL
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url  = URL.createObjectURL(blob);
      window.open(url, '_blank');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  // Reservation Confirmation Slip (2026-08-17) — the shorter guest-facing slip, offered as a
  // second print option alongside the Registration Card. Room Rate is GST-INCLUSIVE (roomRate is
  // always the exclusive base on ratePeriods — see printReservationConfirmationSlip.js), matching
  // what the guest actually pays.
  function handlePrintConfirmationSlip() {
    const printed = printReservationConfirmationSlip({
      guestName:       b.guestName,
      companyName:     b.companyName,
      confirmationNo:  b.bookingNo || b.resId || '',
      bookingRefNo:    b.bookingNo ? (b.resId || '') : '',
      arrivalDate:     b.arrivalDate,
      arrivalTime:     b.arrivalTime,
      departureDate:   b.departureDate,
      departureTime:   b.departureTime,
      roomTypeName:    room.roomCategory?.name || '',
      mealPlanName:    previewRoomFoodPlan?.name || '',
      roomRate:        previewRate ? inclusiveOf(previewRate) : 0,
      nights:          b.nights,
      ratePeriods:     b.ratePeriods,
      roomId:          room?._id,
      noOfRooms:       [room, ...(b.linkedRooms || [])].filter(Boolean).length,
      totalPax:        b.pax,
      bookingDate:     b.bookingDate,
      advanceAmount:   Number(b.advanceAmount) || 0,
      mktSegment:      b.mktSegment,
      paymentMode:     b.advancePaymentMethod ? b.advancePaymentMethod.toUpperCase() : '',
      billingInstructions: b.billingInstructions,
      specialInstructions: b.specialInstructions,
    }, printConfig);
    if (!printed) {
      // eslint-disable-next-line no-alert
      alert('The print preview could not be opened — please try again.');
    }
  }

  const fmtD = (d) => fmtDate(d);
  const addlCount = (b.additionalGuests || []).length;
  const hasForeigner = b.isForeigner || (b.additionalGuests || []).some((g) => g.isForeigner);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.13)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <PrintRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Print Registration Card</Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4, flexWrap: 'wrap', gap: 0.5 }}>
                  <Chip
                    label={`Room ${[room.roomNumber, ...(b.linkedRooms || []).map((lr) => lr.roomNumber || lr)].filter(Boolean).join(', ')}`}
                    size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.18)', color: '#fff' }}
                  />
                  <Chip label={b.guestName} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.12)', color: '#fff' }} />
                  {hasForeigner && (
                    <Chip label="Foreigner" size="small"
                      sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(183,28,28,0.55)', color: '#fff' }} />
                  )}
                  <Chip label="A4 Format" size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }} />
                </Stack>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Content — Card Preview ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>

        {/* Hotel header preview */}
        <Box sx={{ bgcolor: ACCENT, borderRadius: 2, p: 2, textAlign: 'center', mb: 1.5 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 800, color: '#fff', letterSpacing: 1, textTransform: 'uppercase', lineHeight: 1.2 }}>
            {printConfig?.name || 'Hotel Name'}
          </Typography>
          {printConfig?.tagline && (
            <Typography sx={{ fontSize: 10.5, color: 'rgba(255,255,255,0.65)', fontStyle: 'italic', mt: 0.4 }}>
              {printConfig.tagline}
            </Typography>
          )}
          <Typography sx={{ fontSize: 10, color: 'rgba(255,255,255,0.72)', mt: 0.5 }}>
            {[printConfig?.address, printConfig?.city, printConfig?.stateName].filter(Boolean).join(', ')}
          </Typography>
          {printConfig?.tel && (
            <Typography sx={{ fontSize: 9.5, color: 'rgba(255,255,255,0.6)', mt: 0.2 }}>
              Tel: {printConfig.tel}{printConfig?.gstin ? `  |  GSTIN: ${printConfig.gstin}` : ''}
            </Typography>
          )}
          <Divider sx={{ my: 1, borderColor: 'rgba(255,255,255,0.2)' }} />
          <Typography sx={{ fontSize: 10, fontWeight: 800, color: '#fff', letterSpacing: 2, textTransform: 'uppercase' }}>
            Guest Registration Card{hasForeigner ? ' (C-Form)' : ''}
          </Typography>
        </Box>

        {/* Preview sections */}
        <Box sx={{ bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>

          <PreviewSection icon={BadgeRoundedIcon} label="Guest Details" />
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, mx: 1.5, mb: 1, overflow: 'hidden' }}>
            <PreviewRow label="Guest Name"     value={b.guestName}                bold />
            <PreviewRow label="Mobile"         value={b.phone} />
            <PreviewRow label="Gender / Age"   value={[b.gender, b.dob ? `DOB: ${fmtD(b.dob)}` : null].filter(Boolean).join(' · ')} />
            <PreviewRow label="ID"             value={[b.idType, b.idNumber].filter(Boolean).join(': ') || '—'} />
            <PreviewRow label="Address"        value={b.address || '—'} />
            <PreviewRow label="Arrived From"   value={b.arrivedFrom || '—'} />
          </Box>

          <PreviewSection icon={HotelRoundedIcon} label="Room Information" />
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, mx: 1.5, mb: 1, overflow: 'hidden' }}>
            <PreviewRow label="Room No."
              value={`${[room.roomNumber, ...(b.linkedRooms || []).map((lr) => lr.roomNumber || lr)].filter(Boolean).join(', ')}${room.floor?.floorName ? ` · ${room.floor.floorName}` : ''}`}
              bold
            />
            <PreviewRow label="Category"          value={room.roomCategory?.name || '—'} />
            <PreviewRow label="Bed Type"          value={room.bedType?.name || b.bedType?.name || '—'} />
            <PreviewRow label="Room Rate / Night" value={`₹ ${previewRate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} bold />
            {previewHasPlan && (
              <PreviewRow label="Plan Rate / Night" value={`₹ ${previewPlanRate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`} bold />
            )}
            <PreviewRow
              label={`Total Tariff (${b.nights || '—'} nights)`}
              value={b.nights ? `₹ ${previewTotalTariff.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
              bold
            />
          </Box>

          <PreviewSection icon={CalendarMonthRoundedIcon} label="Stay Details" color="#2e7d32" />
          <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, mx: 1.5, mb: 1, overflow: 'hidden' }}>
            <PreviewRow label="Check-In"       value={`${fmtD(b.arrivalDate)} at ${fmtTime(b.arrivalTime)}`}    bold />
            <PreviewRow label="Check-Out"      value={fmtD(b.departureDate)} />
            <PreviewRow label="Nights"         value={b.nights} bold />
            <PreviewRow label="Pax"            value={b.pax} />
            <PreviewRow label="Food Plan"      value={previewRoomFoodPlan?.name || previewRoomFoodPlan || '—'} />
            <PreviewRow label="Booking Type"   value={b.bookingType?.name || b.bookingType || '—'} />
            <PreviewRow label="Advance Paid"   value={b.advanceAmount ? `₹ ${Number(b.advanceAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}${b.advancePaymentMethod ? ` (${b.advancePaymentMethod.toUpperCase()})` : ''}` : '₹ 0.00'} />
          </Box>

          {addlCount > 0 && (
            <>
              <PreviewSection icon={GroupRoundedIcon} label={`Additional Guests (${addlCount})`} color="#7b1fa2" />
              <Box sx={{ mx: 1.5, mb: 1 }}>
                <Stack spacing={0.5}>
                  {b.additionalGuests.map((g, i) => (
                    <Stack key={i} direction="row" spacing={1} alignItems="center"
                      sx={{ p: 0.85, bgcolor: 'grey.50', borderRadius: 1, border: '1px solid', borderColor: 'divider' }}>
                      <Typography sx={{ fontSize: 11, fontWeight: 600, flex: 1 }}>{g.name || `Guest ${i + 2}`}</Typography>
                      <Chip label={g.type || 'Adult'} size="small" sx={{ height: 18, fontSize: 9.5, fontWeight: 700 }} />
                      {g.isForeigner && (
                        <Chip label="FGN" size="small" sx={{ height: 18, fontSize: 9, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                      )}
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </>
          )}

          {b.isForeigner && (
            <>
              <PreviewSection icon={PublicRoundedIcon} label="Foreigner Details" color="#b71c1c" />
              <Box sx={{ border: '1.5px solid', borderColor: alpha('#b71c1c', 0.35), borderRadius: 1, mx: 1.5, mb: 1, overflow: 'hidden' }}>
                <PreviewRow label="Nationality"    value={b.nationality || '—'} />
                <PreviewRow label="Passport No."   value={b.passportNo || '—'} bold />
                <PreviewRow label="Visa No."       value={b.visaNo || '—'} bold />
                <PreviewRow label="Visa Expiry"    value={b.visaExpiry ? fmtD(b.visaExpiry) : '—'} />
              </Box>
            </>
          )}

          {b.companyName && (
            <Box sx={{ p: 1.5, pt: 0 }}>
              <Chip label={`Company: ${b.companyName}`} size="small" sx={{ fontWeight: 600, fontSize: 10.5, height: 24 }} />
            </Box>
          )}
        </Box>

        {/* Print hint */}
        <Stack direction="row" spacing={0.75} alignItems="flex-start" sx={{ mt: 1.5, p: 1.25, bgcolor: alpha(ACCENT, 0.05), borderRadius: 1.5, border: `1px solid ${alpha(ACCENT, 0.18)}` }}>
          <InfoRoundedIcon sx={{ fontSize: 15, color: ACCENT, mt: 0.1, flexShrink: 0 }} />
          <Typography sx={{ fontSize: 11, color: 'text.secondary', lineHeight: 1.55 }}>
            Clicking <strong>Print</strong> will open a new window with the registration card in A4 format. The browser print dialog will appear automatically. Use <em>Ctrl+P</em> inside the window if it doesn't.
          </Typography>
        </Stack>

      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Close</Button>
          <Tooltip title="Opens the guest-facing Reservation Confirmation Slip for print" arrow>
            <Button variant="outlined" onClick={handlePrintConfirmationSlip}
              startIcon={<ReceiptLongRoundedIcon sx={{ fontSize: '16px !important' }} />}
              sx={{ borderRadius: 2, px: 2.5, borderColor: ACCENT, color: ACCENT, '&:hover': { borderColor: ACCENT, bgcolor: alpha(ACCENT, 0.06) } }}>
              Confirmation Slip
            </Button>
          </Tooltip>
          <Tooltip title="Preview will open in new tab — print dialog launches automatically" arrow>
            <Button variant="contained" onClick={handlePrint}
              startIcon={<OpenInNewRoundedIcon sx={{ fontSize: '16px !important' }} />}
              sx={{
                borderRadius: 2, px: 3,
                background: GRADIENT,
                '&:hover': { background: GRADIENT, filter: 'brightness(1.12)' },
              }}>
              Print Registration Card
            </Button>
          </Tooltip>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
