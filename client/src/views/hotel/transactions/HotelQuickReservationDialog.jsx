import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import {
  fetchBedTypes, fetchFoodPlans, fetchBookingTypes,
  fetchRoomCategories, fetchBillingInstructions, fetchBookedVias, fetchCompanies, saveBookingEntry,
} from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import * as hotelApi from '../../../api/hotel';
import { splitInclusiveAmount, inclusiveOf } from '../../../utils/hotelGst';
import { UPI_APPS } from './HotelWalkInServicesDialog';
import { openPrintWindow, writeHtmlToPrintWindow, discardPrintWindow } from './printRegistrationCard';
import { combineWithReservationFormHtml } from './printReservationConfirmationSlip';
import GstinField from '../../../ui-component/GstinField';
import CompanyAutocompleteField from '../../../ui-component/CompanyAutocompleteField';

import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded';
import AttachmentIcon from '@mui/icons-material/Attachment';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CardGiftcardRoundedIcon from '@mui/icons-material/CardGiftcardRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

// ─── Constants ────────────────────────────────────────────────────────────────

const GRADIENT   = 'linear-gradient(135deg, #1565c0 0%, #1976d2 100%)';
const ACCENT     = '#1565c0';
const FG_COLOR   = '#e65100';
const FIELD_SX   = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const SELECT_SX  = { bgcolor: '#fff', borderRadius: 2 };

// Guest Special Requests (2026-07-09) — categorized ad hoc requests, e.g. "arrange airport
// cab". Kept as a local constant per-dialog, matching this codebase's existing convention of
// duplicating small fixed enum lists per file rather than a shared constants module (see
// BLOCK_CATEGORIES in HotelDashboard.jsx / MAINTENANCE_CATEGORIES in hotelMasterController.js).
const REQUEST_TYPES = ['Cab / Transport', 'Wake-up Call', 'Housekeeping', 'Extra Bed / Amenities', 'Food / Dietary', 'Other'];

// ─── Field label pattern (agent.md §9a) ──────────────────────────────────────

function Field({ label, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>
      {children}
    </Stack>
  );
}

function SectionHead({ label }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
      <Box sx={{ width: 3, height: 16, borderRadius: 2, bgcolor: ACCENT, flexShrink: 0 }} />
      <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: ACCENT, letterSpacing: 1, textTransform: 'uppercase' }}>
        {label}
      </Typography>
      <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(ACCENT, 0.2) }} />
    </Stack>
  );
}

// ─── Initial form state ────────────────────────────────────────────────────────

function makeForm() {
  const today = new Date().toISOString().split('T')[0];
  return {
    guestName: '', phone: '', dob: '', gender: '', email: '',
    country: 'India', isForeigner: false, arrivedFrom: '',
    purposeOfVisit: '', address: '', idType: '', idNumber: '', arrivalTime: '',
    indiaArrivalDate: '', stayDuration: '', nationality: '',
    passportNo: '', passportIssueDate: '', passportIssuedAt: '',
    visaNo: '', visaIssueDate: '', visaIssuedAt: '', visaExpiry: '',
    arrivalDate: today, departureDate: '',
    pax: 1, roomCount: 1, foodPlan: '', bookingType: '', bedType: '',
    // Rate (2026-07-16) — Quick Reservation previously captured no rate at all; a booking made
    // this way had an empty ratePeriods[] and billing re-read whatever HotelRoom.rate happened to
    // be AT CHECKOUT, not what it was at booking time. roomRate is auto-filled from the primary
    // selected room (see the useEffect below) but freely editable, same as the full dialogs.
    roomRate: '', rateInputMode: 'exclusive', rateInclusiveAmount: '',
    // Plan Rate override (2026-07-16) — auto-filled from the selected Food Plan's master
    // extraCharge × pax (see the useEffect below) but freely editable, same pattern as roomRate.
    planCharge: '',
    // Extra Bed (2026-09-10, agent.md) — per bed, per night; folded into ratePeriods[].amount and
    // the GST-slab decision at save time below, same convention as the full booking dialogs.
    extraBedEnabled: false, extraBedQty: '', extraBedRate: '',
    companyName: '', gstin: '', companyAddress: '',
    companyState: '', companyStateCode: '', companyPincode: '',
    companyBookingId: '', billingInstructions: '',
    advanceAmount: '', mktSegment: '', bookedVia: '',
    // Advance payment reference (2026-07-19) — kept flat here (matching this form's own
    // convention) and assembled into the nested advance*Details shape the server expects only
    // at submit time.
    advancePaymentMethod: '', advanceBankName: '', advanceBankUtrId: '',
    advanceUpiApp: '', advanceUpiTxnId: '', advanceCardNo: '', advanceCardUtrId: '',
    specialInstructions: '',
    additionalGuests: [],
    specialRequests: [],
    documents: [],
    // Complimentary Room — flagged at booking time, auto-applies a no-charge checkout later
    isComplimentary: false, complimentaryRemark: '',
  };
}

function makeRequest() {
  return { id: Date.now() + Math.random(), requestType: '', details: '' };
}

function makeGuest() {
  return {
    id: Date.now() + Math.random(),
    name: '', type: 'Adult', gender: '', mobile: '', idNumber: '',
    isForeigner: false, documents: [],
    indiaArrivalDate: '', stayDuration: '', nationality: '',
    passportNo: '', passportIssueDate: '', passportIssuedAt: '',
    visaNo: '', visaIssueDate: '', visaIssuedAt: '', visaExpiry: '',
  };
}

// ─── Blank Reservation Form print (2026-07-31) ────────────────────────────────
// A paper form a guest/agent can fill in by hand offline (no signal, phone booking, walk-in
// counter, etc.) — front office later types it into this same dialog. Purely static HTML built
// from printConfig only; never reads `form` state, since the whole point is that nothing is
// filled in yet. Field set mirrors every section of the digital dialog above, minus anything with
// no paper equivalent (document uploads) or that's system-computed (Age, Nights, Reservation ID).

function blankLine(widthPx) {
  return `<span class="bl" style="${widthPx ? `width:${widthPx}px;` : 'flex:1;'}"></span>`;
}

function checkbox(label) {
  return `<span class="chk-item"><span class="chk"></span>${label}</span>`;
}

function buildBlankReservationFormHtml(printConfig) {
  const h = printConfig || {};
  const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>Blank Reservation Form</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
    .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; }

    .hdr { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #1565c0; padding-bottom:8px; margin-bottom:8px; }
    .hdr-name { font-size:19px; font-weight:800; letter-spacing:1px; color:#1565c0; }
    .hdr-sub  { font-size:10px; color:#555; margin-top:2px; line-height:1.6; }
    .hdr-gstin{ font-size:10px; font-weight:600; color:#333; margin-top:3px; }
    .hdr-logo { max-height:80px; max-width:220px; object-fit:contain; }
    .hdr-logo.pos-left  { position:absolute; left:0; top:0; }
    .hdr-logo.pos-right { position:absolute; right:0; top:0; }
    .hdr-logo.pos-center{ display:block; margin:0 auto 6px; }

    .inv-bar { background:#1565c0; color:#fff; text-align:center; font-weight:700;
               font-size:14px; padding:6px 0; letter-spacing:1.5px; margin:8px 0; }
    .inv-sub  { text-align:center; font-size:10px; color:#666; margin:-4px 0 8px; font-style:italic; }

    .sec { background:#1565c0; color:#fff; padding:4px 10px; font-weight:700; font-size:10.5px;
           margin-top:10px; letter-spacing:0.4px; border-radius:2px; }

    .box { border:1px solid #ccc; border-top:none; padding:8px 10px; }
    .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:9px 22px; }
    .grid3 { display:grid; grid-template-columns:1fr 1fr 1fr; gap:9px 18px; }
    .grid4 { display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:9px 16px; }
    .full  { grid-column: 1 / -1; }

    .field { display:flex; align-items:flex-end; gap:6px; }
    .field .lbl { font-weight:700; color:#333; white-space:nowrap; font-size:11px; }
    .bl { display:inline-block; flex:1; border-bottom:1.2px solid #555; height:15px; min-width:30px; }

    .chk-row { display:flex; flex-wrap:wrap; align-items:center; gap:4px 16px; margin-top:2px; }
    .chk-item { display:flex; align-items:center; gap:4px; font-size:11px; white-space:nowrap; }
    .chk { display:inline-block; width:11px; height:11px; border:1.4px solid #333; border-radius:2px; flex-shrink:0; }

    .note-lines { border:1px solid #ccc; border-top:none; padding:8px 10px; }
    .note-lines .rule { border-bottom:1px solid #bbb; height:20px; }

    table.guests { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
    table.guests th { background:#e3f2fd; padding:5px 8px; text-align:left; border-bottom:1px solid #b3d4f5; font-size:10px; font-weight:700; }
    table.guests td { padding:9px 8px; border-bottom:1px solid #eee; border-right:1px solid #f0f0f0; height:26px; }
    table.guests td:last-child { border-right:none; }

    .footer { margin-top:90px; display:flex; justify-content:space-between; gap:20mm; }
    .sig { flex:1; text-align:center; }
    .sig-line { border-top:1px solid #444; padding-top:5px; font-size:10px; color:#555; }
    .declaration { font-size:10px; color:#555; font-style:italic; margin-top:20px; padding-top:8px; border-top:1px dashed #ccc; }

    @media print {
      body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      .page { padding:8mm 10mm 10mm; }
      @page { size:A4 portrait; margin:5mm; }
    }
  </style>
  <script>window.onload=()=>setTimeout(window.print,350);</script>
  </head><body>
  <div class="page">

    <div class="hdr">
      ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
      <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
      ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
      ${h.tel   ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
      ${h.email ? `<div class="hdr-sub">E-Mail: ${h.email}</div>` : ''}
      ${h.gstin ? `<div class="hdr-gstin">GSTIN: ${h.gstin}</div>` : ''}
    </div>

    <div class="inv-bar">GUEST RESERVATION FORM</div>
    <div class="inv-sub">Please fill in BLOCK LETTERS · Front Office will confirm availability &amp; enter this into the system</div>

    <div class="sec">RESERVATION DETAILS</div>
    <div class="box grid3">
      <div class="field"><span class="lbl">Date :</span><span style="font-size:11px;">${today}</span></div>
      <div class="field"><span class="lbl">Booked Via :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Handled By :</span>${blankLine()}</div>
    </div>

    <div class="sec">GUEST INFORMATION</div>
    <div class="box grid2">
      <div class="field full"><span class="lbl">Guest Name :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Phone No. :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Email :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Date of Birth :</span>${blankLine(110)}</div>
      <div class="field">
        <span class="lbl">Gender :</span>
        <span class="chk-row">${checkbox('Male')}${checkbox('Female')}${checkbox('Other')}</span>
      </div>
      <div class="field"><span class="lbl">Country :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Arrived From :</span>${blankLine()}</div>
      <div class="field full"><span class="lbl">Purpose of Visit :</span>${blankLine()}</div>
      <div class="field full"><span class="lbl">Address :</span>${blankLine()}</div>
      <div class="field">
        <span class="lbl">ID Type :</span>
        <span class="chk-row">${['Aadhaar', 'PAN', 'Passport', 'DL', 'Voter ID'].map(checkbox).join('')}</span>
      </div>
      <div class="field"><span class="lbl">ID Number :</span>${blankLine()}</div>
      <div class="field full">
        <span class="lbl">Is Foreigner :</span>
        <span class="chk-row">${checkbox('Yes — complete Foreigner Details below')}${checkbox('No')}</span>
      </div>
    </div>

    <div class="sec">FOREIGNER DETAILS (if applicable)</div>
    <div class="box grid3">
      <div class="field"><span class="lbl">India Arrival Date :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Stay Duration :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Nationality :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Passport No. :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Date of Issue :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Issued At :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">VISA No. :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">VISA Issue Date :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">VISA Issued At :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">VISA Expiry :</span>${blankLine()}</div>
    </div>

    <div class="sec">STAY DETAILS</div>
    <div class="box grid3">
      <div class="field"><span class="lbl">Arrival Date :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Departure Date :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">No. of Nights :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Room Type / Category :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">No. of Rooms :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Pax (Adults) :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Rate / Night (₹) :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Food Plan :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Booking Type :</span>${blankLine()}</div>
    </div>

    <div class="sec">BILLING INFORMATION</div>
    <div class="box grid2">
      <div class="field"><span class="lbl">Company Name :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">GSTIN / UIN :</span>${blankLine()}</div>
      <div class="field full"><span class="lbl">Company Address :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">State :</span>${blankLine(90)}<span class="lbl">Code :</span>${blankLine(50)}<span class="lbl">PIN :</span>${blankLine(70)}</div>
      <div class="field"><span class="lbl">Company Booking ID :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">MKT Segment :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Billing Instructions :</span>${blankLine()}</div>
      <div class="field"><span class="lbl">Advance Amount (₹) :</span>${blankLine()}</div>
      <div class="field full">
        <span class="lbl">Advance Paid Via :</span>
        <span class="chk-row">${['Cash', 'Card', 'UPI', 'Bank Transfer'].map(checkbox).join('')}</span>
      </div>
    </div>

    <div class="sec">ADDITIONAL GUESTS</div>
    <table class="guests">
      <thead><tr><th style="width:32%">Name</th><th style="width:16%">Type (Adult/Child)</th><th style="width:16%">Gender</th><th style="width:36%">ID Number</th></tr></thead>
      <tbody>
        ${[1, 2, 3].map(() => '<tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr>').join('')}
      </tbody>
    </table>

    <div class="sec">SPECIAL REQUESTS / REMARKS</div>
    <div class="note-lines">
      ${[1, 2, 3].map(() => '<div class="rule"></div>').join('')}
    </div>

    <div class="declaration">I hereby confirm that the above information provided by me is true and correct to the best of my knowledge.</div>

    <div class="footer">
      <div class="sig"><div class="sig-line">Guest Signature &nbsp;&nbsp;·&nbsp;&nbsp; Date</div></div>
      <div class="sig"><div class="sig-line">Front Office Signature &nbsp;&nbsp;·&nbsp;&nbsp; Date</div></div>
    </div>

  </div>
  </body></html>`;
}

// ─── Filled Reservation Form print (2026-07-31) ───────────────────────────────
// The hard-copy RECORD of a reservation that was just saved (or is being reprinted later from
// Future Booking Report) — same exact layout/sections as the blank form above (so a filled copy
// and a blank copy look like the same document family), but every field shows the real value
// instead of a line to write on, and every checkbox row shows a tick against whichever option was
// actually chosen. Exported so FutureBookingReport.jsx's reprint action can reuse it — the same
// `booking` shape both HotelQuickReservationDialog.jsx's handleSave and FutureBookingReport.jsx
// already assemble for the old Registration Card print (form fields + mode/nights/room/roomCount/
// bedTypeName/foodPlanName/bookingTypeName) is exactly what this reads too.

function fmtDate(d) {
  if (!d) return '';
  const date = new Date(String(d).length <= 10 ? `${d}T00:00:00` : d);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function filledField(label, value, opts = {}) {
  const display = value === 0 || value ? String(value) : '';
  const style = opts.width ? `width:${opts.width}px;` : 'flex:1;';
  return `<div class="field${opts.full ? ' full' : ''}"><span class="lbl">${label} :</span><span class="fv" style="${style}">${display}</span></div>`;
}

function filledCheckboxRow(options, isSelected) {
  return options.map((opt) => {
    const on = isSelected(opt);
    return `<span class="chk-item"><span class="chk${on ? ' checked' : ''}">${on ? '&#10003;' : ''}</span>${opt}</span>`;
  }).join('');
}

export function buildFilledReservationFormHtml(booking, printConfig) {
  const h = printConfig || {};
  const b = booking || {};
  const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const genderVal = String(b.gender || '').toLowerCase();
  const idTypeVal = String(b.idType || '').toLowerCase();
  const roomTypeDisplay = b.room?.roomCategory?.name
    || (b.categorySelections?.length ? b.categorySelections.map((cs) => cs.roomCategory?.name || cs.categoryId).join(', ') : '');
  const additionalGuests = Array.isArray(b.additionalGuests) ? b.additionalGuests.filter((g) => g.name?.trim()) : [];
  const requestLines = [
    b.specialInstructions?.trim(),
    ...(Array.isArray(b.specialRequests) ? b.specialRequests.filter((r) => r.details?.trim()).map((r) => `${r.requestType ? `${r.requestType}: ` : ''}${r.details}`) : []),
  ].filter(Boolean);

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>Reservation Form — ${b.guestName || 'Guest'}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
    .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; }

    .hdr { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #1565c0; padding-bottom:8px; margin-bottom:8px; }
    .hdr-name { font-size:19px; font-weight:800; letter-spacing:1px; color:#1565c0; }
    .hdr-sub  { font-size:10px; color:#555; margin-top:2px; line-height:1.6; }
    .hdr-gstin{ font-size:10px; font-weight:600; color:#333; margin-top:3px; }
    .hdr-logo { max-height:80px; max-width:220px; object-fit:contain; }
    .hdr-logo.pos-left  { position:absolute; left:0; top:0; }
    .hdr-logo.pos-right { position:absolute; right:0; top:0; }
    .hdr-logo.pos-center{ display:block; margin:0 auto 6px; }

    .inv-bar { background:#1565c0; color:#fff; text-align:center; font-weight:700;
               font-size:14px; padding:6px 0; letter-spacing:1.5px; margin:8px 0; }
    .inv-sub  { text-align:center; font-size:10px; color:#666; margin:-4px 0 8px; font-style:italic; }

    .sec { background:#1565c0; color:#fff; padding:4px 10px; font-weight:700; font-size:10.5px;
           margin-top:10px; letter-spacing:0.4px; border-radius:2px; }

    .box { border:1px solid #ccc; border-top:none; padding:8px 10px; }
    .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:9px 22px; }
    .grid3 { display:grid; grid-template-columns:1fr 1fr 1fr; gap:9px 18px; }
    .full  { grid-column: 1 / -1; }

    .field { display:flex; align-items:flex-end; gap:6px; }
    .field .lbl { font-weight:700; color:#333; white-space:nowrap; font-size:11px; }
    .fv { display:inline-block; border-bottom:1.2px solid #555; height:16px; min-width:30px; font-weight:700; color:#0d1b3e; padding-bottom:1px; }

    .chk-row { display:flex; flex-wrap:wrap; align-items:center; gap:4px 16px; margin-top:2px; }
    .chk-item { display:flex; align-items:center; gap:4px; font-size:11px; white-space:nowrap; }
    .chk { display:inline-block; width:11px; height:11px; border:1.4px solid #333; border-radius:2px; flex-shrink:0; }
    .chk.checked { background:#1565c0; border-color:#1565c0; color:#fff; text-align:center; line-height:9px; font-size:9px; font-weight:900; }

    table.guests { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
    table.guests th { background:#e3f2fd; padding:5px 8px; text-align:left; border-bottom:1px solid #b3d4f5; font-size:10px; font-weight:700; }
    table.guests td { padding:6px 8px; border-bottom:1px solid #eee; border-right:1px solid #f0f0f0; font-size:11px; }
    table.guests td:last-child { border-right:none; }

    .note-lines { border:1px solid #ccc; border-top:none; padding:8px 10px; font-size:11px; min-height:20px; }
    .note-lines div { padding:2px 0; }

    .footer { margin-top:90px; display:flex; justify-content:space-between; gap:20mm; }
    .sig { flex:1; text-align:center; }
    .sig-line { border-top:1px solid #444; padding-top:5px; font-size:10px; color:#555; }
    .declaration { font-size:10px; color:#555; font-style:italic; margin-top:20px; padding-top:8px; border-top:1px dashed #ccc; }

    @media print {
      body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      .page { padding:8mm 10mm 10mm; }
      @page { size:A4 portrait; margin:5mm; }
    }
  </style>
  <script>window.onload=()=>setTimeout(window.print,350);</script>
  </head><body>
  <div class="page">

    <div class="hdr">
      ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
      <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
      ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
      ${h.tel   ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
      ${h.email ? `<div class="hdr-sub">E-Mail: ${h.email}</div>` : ''}
      ${h.gstin ? `<div class="hdr-gstin">GSTIN: ${h.gstin}</div>` : ''}
    </div>

    <div class="inv-bar">GUEST RESERVATION FORM</div>
    <div class="inv-sub">Reservation Record — printed ${today}</div>

    <div class="sec">RESERVATION DETAILS</div>
    <div class="box grid3">
      ${filledField('Reservation ID', b.resId || b.bookingNo || '', { full: true })}
      ${filledField('Date', today)}
      ${filledField('Booked Via', b.bookedVia)}
      ${filledField('Mode', b.mode === 'direct' ? 'Direct Check-In' : 'Reservation')}
    </div>

    <div class="sec">GUEST INFORMATION</div>
    <div class="box grid2">
      ${filledField('Guest Name', b.guestName, { full: true })}
      ${filledField('Phone No.', b.phone)}
      ${filledField('Email', b.email)}
      ${filledField('Date of Birth', fmtDate(b.dob), { width: 110 })}
      <div class="field">
        <span class="lbl">Gender :</span>
        <span class="chk-row">${filledCheckboxRow(['Male', 'Female', 'Other'], (opt) => opt.toLowerCase() === genderVal)}</span>
      </div>
      ${filledField('Country', b.country)}
      ${filledField('Arrived From', b.arrivedFrom)}
      ${filledField('Purpose of Visit', b.purposeOfVisit, { full: true })}
      ${filledField('Address', b.address, { full: true })}
      <div class="field">
        <span class="lbl">ID Type :</span>
        <span class="chk-row">${filledCheckboxRow(['Aadhaar', 'PAN', 'Passport', 'DL', 'Voter ID'], (opt) => opt.toLowerCase() === idTypeVal || (opt === 'DL' && idTypeVal === 'driving license'))}</span>
      </div>
      ${filledField('ID Number', b.idNumber)}
      <div class="field full">
        <span class="lbl">Is Foreigner :</span>
        <span class="chk-row">${filledCheckboxRow(['Yes', 'No'], (opt) => (opt === 'Yes') === !!b.isForeigner)}</span>
      </div>
    </div>

    ${b.isForeigner ? `
    <div class="sec">FOREIGNER DETAILS</div>
    <div class="box grid3">
      ${filledField('India Arrival Date', fmtDate(b.indiaArrivalDate))}
      ${filledField('Stay Duration', b.stayDuration)}
      ${filledField('Nationality', b.nationality)}
      ${filledField('Passport No.', b.passportNo)}
      ${filledField('Date of Issue', fmtDate(b.passportIssueDate))}
      ${filledField('Issued At', b.passportIssuedAt)}
      ${filledField('VISA No.', b.visaNo)}
      ${filledField('VISA Issue Date', fmtDate(b.visaIssueDate))}
      ${filledField('VISA Issued At', b.visaIssuedAt)}
      ${filledField('VISA Expiry', fmtDate(b.visaExpiry))}
    </div>` : ''}

    <div class="sec">STAY DETAILS</div>
    <div class="box grid3">
      ${filledField('Arrival Date', fmtDate(b.arrivalDate))}
      ${filledField('Departure Date', fmtDate(b.departureDate))}
      ${filledField('No. of Nights', b.nights)}
      ${filledField('Room Type / Category', roomTypeDisplay)}
      ${filledField('No. of Rooms', b.roomCount)}
      ${filledField('Pax (Adults)', b.pax)}
      ${filledField('Rate / Night (₹)', b.roomRate || b.room?.rate)}
      ${filledField('Food Plan', b.foodPlanName)}
      ${filledField('Booking Type', b.bookingTypeName)}
    </div>

    <div class="sec">BILLING INFORMATION</div>
    <div class="box grid2">
      ${filledField('Company Name', b.companyName)}
      ${filledField('GSTIN / UIN', b.gstin)}
      ${filledField('Company Address', b.companyAddress, { full: true })}
      <div class="field">
        <span class="lbl">State :</span><span class="fv" style="width:90px;">${b.companyState || ''}</span>
        <span class="lbl">Code :</span><span class="fv" style="width:50px;">${b.companyStateCode || ''}</span>
        <span class="lbl">PIN :</span><span class="fv" style="width:70px;">${b.companyPincode || ''}</span>
      </div>
      ${filledField('Company Booking ID', b.companyBookingId)}
      ${filledField('MKT Segment', b.mktSegment)}
      ${filledField('Billing Instructions', b.billingInstructions)}
      ${filledField('Advance Amount (₹)', b.advanceAmount)}
      ${Number(b.advanceAmount) > 0 ? `
      <div class="field full">
        <span class="lbl">Advance Paid Via :</span>
        <span class="chk-row">${filledCheckboxRow(['Cash', 'Card', 'UPI', 'Bank Transfer', 'BTC', 'HO Advance'], (opt) => {
          const map = { Cash: 'cash', Card: 'card', UPI: 'upi', 'Bank Transfer': 'banktransfer', BTC: 'btc', 'HO Advance': 'hoadvance' };
          return map[opt] === String(b.advancePaymentMethod || '').toLowerCase();
        })}</span>
      </div>` : ''}
    </div>

    ${additionalGuests.length > 0 ? `
    <div class="sec">ADDITIONAL GUESTS</div>
    <table class="guests">
      <thead><tr><th style="width:32%">Name</th><th style="width:16%">Type</th><th style="width:16%">Gender</th><th style="width:36%">ID Number</th></tr></thead>
      <tbody>
        ${additionalGuests.map((g) => `<tr><td>${g.name || '—'}</td><td>${g.type || '—'}</td><td>${g.gender || '—'}</td><td>${g.idNumber || '—'}</td></tr>`).join('')}
      </tbody>
    </table>` : ''}

    ${requestLines.length > 0 ? `
    <div class="sec">SPECIAL REQUESTS / REMARKS</div>
    <div class="note-lines">
      ${requestLines.map((line) => `<div>${line}</div>`).join('')}
    </div>` : ''}

    <div class="declaration">I hereby confirm that the above information provided by me is true and correct to the best of my knowledge.</div>

    <div class="footer">
      <div class="sig"><div class="sig-line">Guest Signature &nbsp;&nbsp;·&nbsp;&nbsp; Date</div></div>
      <div class="sig"><div class="sig-line">Front Office Signature &nbsp;&nbsp;·&nbsp;&nbsp; Date</div></div>
    </div>

  </div>
  </body></html>`;
}

// ─── Main dialog ──────────────────────────────────────────────────────────────

export default function HotelQuickReservationDialog({ open, onClose, onSaved }) {
  const dispatch       = useDispatch();
  const { printConfig } = useAuth();
  const complimentaryEnabled = !!(printConfig?.whiteBillEnabled);
  const theme          = useTheme();
  const isMobile       = useMediaQuery(theme.breakpoints.down('sm'));
  const rooms               = useSelector((s) => s.hotel.rooms);
  const roomCategories      = useSelector((s) => s.hotel.roomCategories);
  const bedTypes            = useSelector((s) => s.hotel.bedTypes);
  const foodPlans           = useSelector((s) => s.hotel.foodPlans);
  const bookingTypes        = useSelector((s) => s.hotel.bookingTypes);
  const billingInstructions = useSelector((s) => s.hotel.billingInstructions);
  const bookedVias          = useSelector((s) => s.hotel.bookedVias);
  const companies           = useSelector((s) => s.hotel.companies);

  const [categorySelections, setCategorySelections] = useState([]);
  const [selectedRoomIds,   setSelectedRoomIds]    = useState([]);
  const [form,               setForm]               = useState(makeForm);
  const [saving,             setSaving]             = useState(false);
  const [uploading,          setUploading]          = useState({});
  const [returningGuest,     setReturningGuest]     = useState(false);
  const idDocRef        = useRef();
  const phoneDebounceRef = useRef();

  useEffect(() => {
    if (open) {
      dispatch(fetchRoomCategories());
      dispatch(fetchBedTypes());
      dispatch(fetchFoodPlans());
      dispatch(fetchBookingTypes());
      dispatch(fetchBillingInstructions());
      dispatch(fetchBookedVias());
      dispatch(fetchCompanies());
    }
  }, [open, dispatch]);

  useEffect(() => {
    if (!open) {
      setCategorySelections([]);
      setSelectedRoomIds([]);
      setForm(makeForm);
      setReturningGuest(false);
      setUploading({});
      prevFoodPlanRef.current = '';
      lastAutoPlanCharge.current = null;
    }
  }, [open]);

  // When specific rooms are picked, keep roomCount in sync with the selection count
  useEffect(() => {
    if (selectedRoomIds.length > 0) setField('roomCount', selectedRoomIds.length);
  }, [selectedRoomIds.length]);

  function setField(key, val) { setForm((p) => ({ ...p, [key]: val })); }

  // All vacant rooms grouped by category (for multi-category selection)
  const allVacantRooms = useMemo(() => rooms.filter((r) => r.status === 'vacant'), [rooms]);

  // Auto-fill Rate / Night from the primary selected room's master rate, once — mirrors the
  // full booking dialogs' "fresh init" pattern, but only fires while the field is still empty so
  // it never clobbers a manual edit (2026-07-16).
  useEffect(() => {
    if (selectedRoomIds.length === 0) return;
    const primary = allVacantRooms.find((r) => r._id === selectedRoomIds[0]);
    if (primary?.rate == null) return;
    setForm((p) => (p.roomRate ? p : { ...p, roomRate: String(primary.rate) }));
  }, [selectedRoomIds, allVacantRooms]);

  // Auto-fill Plan Rate from the selected Food Plan's master extraCharge × pax — recalculates
  // whenever Food Plan or Pax changes, but a Pax change only rescales it if the field still
  // matches what auto-fill last produced (so a manual override survives a later Pax edit);
  // picking a different Food Plan always resets to that plan's fresh default. Mirrors the same
  // guard used in the full booking dialogs' RatePeriodBlock (2026-07-16).
  const prevFoodPlanRef  = useRef('');
  const lastAutoPlanCharge = useRef(null);
  useEffect(() => {
    if (!form.foodPlan) {
      prevFoodPlanRef.current = form.foodPlan;
      lastAutoPlanCharge.current = null;
      return;
    }
    const fp = foodPlans.find((f) => f._id === form.foodPlan);
    const autoCharge = (Number(fp?.extraCharge) || 0) * (Number(form.pax) || 1);
    const foodPlanChanged = prevFoodPlanRef.current !== form.foodPlan;
    const current = form.planCharge === '' ? null : Number(form.planCharge);
    if (foodPlanChanged || current === null || current === lastAutoPlanCharge.current) {
      setField('planCharge', String(autoCharge));
    }
    lastAutoPlanCharge.current = autoCharge;
    prevFoodPlanRef.current = form.foodPlan;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.foodPlan, form.pax]);

  const allVacantGrouped = useMemo(() => {
    const catMap = new Map();
    allVacantRooms.forEach((r) => {
      const catId   = r.roomCategory?._id || String(r.roomCategory);
      const catName = r.roomCategory?.name || 'Unknown';
      if (!catMap.has(catId)) catMap.set(catId, { _id: catId, name: catName, rooms: [] });
      catMap.get(catId).rooms.push(r);
    });
    return Array.from(catMap.values());
  }, [allVacantRooms]);

  function toggleRoom(roomId) {
    setSelectedRoomIds((prev) =>
      prev.includes(roomId) ? prev.filter((id) => id !== roomId) : [...prev, roomId]
    );
  }

  function addCategoryRow() {
    setCategorySelections((prev) => [...prev, { id: Date.now() + Math.random(), categoryId: '', count: 1 }]);
  }
  function removeCategoryRow(id) {
    setCategorySelections((prev) => prev.filter((s) => s.id !== id));
  }
  function updateCategoryRow(id, key, val) {
    setCategorySelections((prev) => prev.map((s) => s.id === id ? { ...s, [key]: val } : s));
  }

  const totalCategoryRoomCount = useMemo(
    () => categorySelections.reduce((sum, s) => sum + (Number(s.count) || 1), 0),
    [categorySelections]
  );

  const nights = useMemo(() => {
    if (!form.arrivalDate || !form.departureDate) return 0;
    const diff = Math.round((new Date(form.departureDate) - new Date(form.arrivalDate)) / 86400000);
    return diff <= 0 ? 1 : diff;
  }, [form.arrivalDate, form.departureDate]);

  const age = useMemo(() => {
    if (!form.dob) return '';
    return Math.floor((Date.now() - new Date(form.dob)) / (365.25 * 86400000));
  }, [form.dob]);

  function addGuest()         { setForm((p) => ({ ...p, additionalGuests: [...p.additionalGuests, makeGuest()] })); }
  function removeGuest(id)    { setForm((p) => ({ ...p, additionalGuests: p.additionalGuests.filter((g) => g.id !== id) })); }
  function setGuest(id, k, v) { setForm((p) => ({ ...p, additionalGuests: p.additionalGuests.map((g) => g.id === id ? { ...g, [k]: v } : g) })); }

  function addRequest()         { setForm((p) => ({ ...p, specialRequests: [...p.specialRequests, makeRequest()] })); }
  function removeRequest(id)    { setForm((p) => ({ ...p, specialRequests: p.specialRequests.filter((r) => r.id !== id) })); }
  function setRequest(id, k, v) { setForm((p) => ({ ...p, specialRequests: p.specialRequests.map((r) => r.id === id ? { ...r, [k]: v } : r) })); }

  async function handleDocUpload(file, label) {
    if (!file) return;
    setUploading((p) => ({ ...p, [label]: true }));
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) {
        setForm((p) => ({
          ...p,
          documents: [...p.documents.filter((d) => d.label !== label), { label, url: data.url }],
        }));
      }
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading((p) => ({ ...p, [label]: false }));
    }
  }

  function removeDoc(label) {
    setForm((p) => ({ ...p, documents: p.documents.filter((d) => d.label !== label) }));
  }

  async function handleGuestDocUpload(guestId, file) {
    if (!file) return;
    const key = `guest-${guestId}`;
    setUploading((p) => ({ ...p, [key]: true }));
    try {
      const data = await hotelApi.uploadGuestDoc(file);
      if (data.url) setGuest(guestId, 'documents', [{ label: 'ID Document', url: data.url }]);
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Upload failed', severity: 'error' }));
    } finally {
      setUploading((p) => ({ ...p, [key]: false }));
    }
  }

  function handlePhoneChange(val) {
    setField('phone', val);
    const digits = val.replace(/\D/g, '');
    clearTimeout(phoneDebounceRef.current);
    if (digits.length >= 10) {
      phoneDebounceRef.current = setTimeout(async () => {
        try {
          const data = await hotelApi.fetchGuestProfile(digits);
          if (data.found) {
            const toDate = (v) => v ? new Date(v).toISOString().split('T')[0] : '';
            setForm((p) => ({
              ...p,
              guestName:         data.guestName         || p.guestName,
              email:             data.email             || p.email,
              country:           data.country           || p.country,
              address:           data.address           || p.address,
              idType:            data.idType            || p.idType,
              idNumber:          data.idNumber          || p.idNumber,
              gender:            data.gender            || p.gender,
              dob:               toDate(data.dob)       || p.dob,
              isForeigner:       data.isForeigner       ?? p.isForeigner,
              arrivedFrom:       data.arrivedFrom       || p.arrivedFrom,
              nationality:       data.nationality       || p.nationality,
              passportNo:        data.passportNo        || p.passportNo,
              passportIssueDate: toDate(data.passportIssueDate) || p.passportIssueDate,
              passportIssuedAt:  data.passportIssuedAt  || p.passportIssuedAt,
              visaNo:            data.visaNo            || p.visaNo,
              visaIssueDate:     toDate(data.visaIssueDate) || p.visaIssueDate,
              visaIssuedAt:      data.visaIssuedAt      || p.visaIssuedAt,
              visaExpiry:        toDate(data.visaExpiry) || p.visaExpiry,
              stayDuration:      data.stayDuration      || p.stayDuration,
              indiaArrivalDate:  toDate(data.indiaArrivalDate) || p.indiaArrivalDate,
              documents:         data.documents?.length ? data.documents : p.documents,
            }));
            setReturningGuest(true);
          }
        } catch { /* silent */ }
      }, 600);
    } else {
      setReturningGuest(false);
    }
  }

  // Print a blank paper copy of this form (2026-07-31) — for a guest/agent to fill in by hand
  // offline (phone booking, walk-in counter, no signal, etc.); front office types it in later.
  // Deliberately ignores current `form` state — always blank, regardless of what's been typed
  // into the dialog so far, since staff may open this straight away before filling anything.
  function handlePrintBlankForm() {
    // Hidden-iframe print (brain.md §15.19b) — same reliable mechanism as the filled form after
    // Save, not a real popup window that a strict browser/extension policy could block.
    const html = buildBlankReservationFormHtml(printConfig);
    writeHtmlToPrintWindow(openPrintWindow(), html);
  }

  const hasValidCategories = categorySelections.some((s) => s.categoryId);

  // isValid: need at least one room selected OR at least one category row filled; plus guest + dates
  const isValid = (
    (selectedRoomIds.length > 0 || hasValidCategories) &&
    form.guestName.trim() &&
    form.phone.trim() &&
    form.arrivalDate &&
    form.departureDate &&
    nights >= 1 &&
    form.companyName.trim() &&
    (!form.isComplimentary || form.complimentaryRemark.trim()) &&
    (Number(form.advanceAmount) <= 0 || form.advancePaymentMethod !== 'banktransfer'
      || (form.advanceBankName.trim() && form.advanceBankUtrId.trim())) &&
    // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
    // Transfer's always-required fields above.
    (Number(form.advanceAmount) <= 0 || form.advancePaymentMethod !== 'card' || !printConfig?.cardUpiDetailsMandatory
      || form.advanceCardNo.trim()) &&
    (Number(form.advanceAmount) <= 0 || form.advancePaymentMethod !== 'upi' || !printConfig?.cardUpiDetailsMandatory
      || form.advanceUpiTxnId.trim())
  );

  async function handleSave() {
    if (!isValid || saving) return;
    setSaving(true);

    // Print surface created up front (hidden <iframe>, not a popup window — brain.md §15.19b).
    // Actual HTML is written into it once the save succeeds, further down.
    const printWin = openPrintWindow();

    const primaryRoomId  = selectedRoomIds[0] || null;
    const linkedRoomIds  = selectedRoomIds.slice(1);
    const primaryRoom    = allVacantRooms.find((r) => r._id === primaryRoomId);
    const roomCategoryId = primaryRoom
      ? (primaryRoom.roomCategory?._id || String(primaryRoom.roomCategory))
      : null;

    const validCategorySelections = categorySelections
      .filter((s) => s.categoryId)
      .map((s) => ({ categoryId: s.categoryId, count: Math.max(1, Number(s.count) || 1) }));

    const totalRoomCount = selectedRoomIds.length > 0 ? selectedRoomIds.length : totalCategoryRoomCount;

    // Rate capture (2026-07-16) — one flat rate applied to every selected room's full-stay
    // period (Quick Reservation has no per-room/per-date breakdown UI, unlike the full Edit
    // Booking dialog; staff can switch there later for that). Only built when specific rooms are
    // selected — a category-only reservation has no room to tag a period to.
    const enteredRate  = Number(form.roomRate) || 0;
    // Plan Rate (2026-07-16) — read from form state (auto-filled from the Food Plan master, but
    // staff may have overridden it) rather than recomputed fresh, so a manual override is
    // actually saved instead of being silently discarded at save time.
    const planCharge   = form.foodPlan ? (Number(form.planCharge) || 0) : 0;
    // Extra Bed (2026-09-10, agent.md) — per bed, per night, folded into `amount` below, same
    // convention as the full booking dialogs' calcAmount/extraBedAmountFor.
    const extraBedQty  = form.extraBedEnabled ? (Number(form.extraBedQty) || 0) : 0;
    const extraBedRate = form.extraBedEnabled ? (Number(form.extraBedRate) || 0) : 0;
    const extraBedAmount = Math.round(extraBedQty * extraBedRate * nights * 100) / 100;
    const ratePeriods  = selectedRoomIds.length > 0 && enteredRate > 0
      ? selectedRoomIds.map((rid) => ({
          ...(selectedRoomIds.length > 1 ? { room: rid } : {}),
          fromDate: form.arrivalDate, toDate: form.departureDate,
          roomRate: enteredRate, planCharge, discount: 0,
          pax: Number(form.pax) || 1, foodPlan: form.foodPlan || undefined, nights,
          amount: Math.round((enteredRate + planCharge) * nights * 100) / 100 + extraBedAmount,
          rateInputMode: form.rateInputMode || 'exclusive',
          rateInclusiveAmount: Number(form.rateInclusiveAmount) || 0,
          extraBedEnabled: !!form.extraBedEnabled, extraBedQty, extraBedRate, extraBedAmount,
        }))
      : [];
    // Category-only reservation rate quote (2026-08-22) — the "Rate / Night" field above is
    // shown and editable regardless of whether specific rooms or just a category was picked, but
    // a category-only reservation has no room to build a real ratePeriods entry for yet
    // (categorySelections has no 1:1 room mapping). Previously that entered rate was silently
    // dropped here (ratePeriods stayed [] with no other trace of it), so any downstream reader
    // (billing at checkout, Booking Register, Day End/Manager Report) fell back to whatever room
    // eventually got assigned at check-in's OWN flat master rate — not what was actually quoted
    // to the guest. categoryRateQuote (HotelBooking.js) preserves it; checkIn
    // (hotelMasterController.js) applies it to the real room(s) once assigned. Only sent when
    // genuinely category-only AND a rate was actually typed (agent.md §8, absent not zeroed).
    const categoryRateQuote = selectedRoomIds.length === 0 && enteredRate > 0
      ? {
          roomRate: enteredRate, planCharge,
          rateInputMode: form.rateInputMode || 'exclusive',
          rateInclusiveAmount: Number(form.rateInclusiveAmount) || 0,
          // Extra Bed (2026-09-19, agent.md — real bug: this object never carried these, so an
          // Extra Bed toggled on a category-only reservation was silently discarded the moment a
          // real room got assigned at check-in). Same fields as the ratePeriods branch above.
          extraBedEnabled: !!form.extraBedEnabled, extraBedQty, extraBedRate, extraBedAmount,
        }
      : undefined;

    // Advance payment reference (2026-07-19) — same required/optional convention as every other
    // payment-detail capture in this app; assembled into the nested shape the server expects.
    const advPm = Number(form.advanceAmount) > 0 ? form.advancePaymentMethod : '';
    const advanceDetailFields =
      advPm === 'banktransfer' ? { advanceBankTransferDetails: { bankName: form.advanceBankName.trim(), utrId: form.advanceBankUtrId.trim() } }
      : advPm === 'upi'  ? { advanceUpiDetails:  { transactionId: form.advanceUpiTxnId.trim(), app: form.advanceUpiApp } }
      : advPm === 'card' ? { advanceCardDetails: { cardNo: form.advanceCardNo.trim(), utrId: form.advanceCardUtrId.trim() } }
      : {};

    const result = await dispatch(saveBookingEntry({
      ...form,
      // Round-off (2026-10-31, agent.md) — same fix as HotelRoomBookingDialog: advanceAmount was
      // free-typed with no rounding, fractionalizing checkout's balanceDue downstream with the gap
      // never tracked anywhere. Rounded at the source; doesn't touch GST/e-invoice round-off.
      advanceAmount:      Number(form.advanceAmount) > 0 ? Math.round(Number(form.advanceAmount)) : form.advanceAmount,
      mode: 'reservation',
      nights,
      room:               primaryRoomId,
      roomCategory:       roomCategoryId,
      linkedRoomIds,
      categorySelections: validCategorySelections,
      roomCount:          totalRoomCount,
      documents:          form.documents,
      ratePeriods,
      ...(categoryRateQuote && { categoryRateQuote }),
      advancePaymentMethod: advPm,
      ...advanceDetailFields,
    }));

    setSaving(false);

    if (saveBookingEntry.rejected.match(result)) {
      discardPrintWindow(printWin); // nothing will ever be written to it
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to save reservation', severity: 'error' }));
      return;
    }

    dispatch(openSnackbar({ open: true, message: 'Reservation saved successfully', severity: 'success' }));

    // Print the filled Guest Reservation Form (2026-07-31) — same design as "Print Blank Form"
    // above, but showing the real values just saved, as a hard-copy record. (Not the older
    // Registration Card template — user asked specifically for this form's own design, filled in.)
    const selectedBedType     = bedTypes.find((bt) => bt._id === form.bedType);
    const selectedFoodPlan    = foodPlans.find((fp) => fp._id === form.foodPlan);
    const selectedBookingType = bookingTypes.find((bt) => bt._id === form.bookingType);
    // saveBookingEntry resolves to the server's created booking (hotelApi.createBooking returns
    // res.data.booking directly), which is where bookingNo actually gets assigned
    // (nextBookingNo(), hotelMasterController.js) — `form` is only ever client-side state and never
    // has it. Pulled in by name rather than spreading the whole object, since `result.payload.room`
    // is an unpopulated ObjectId reference while `primaryRoom` below is already the client's fully
    // populated room (with roomCategory) that roomTypeDisplay needs.
    const savedBooking = result.payload || {};
    const regFormHtml = buildFilledReservationFormHtml({
      ...form,
      mode: 'reservation',
      nights,
      room:            primaryRoom || null,
      roomCount:       totalRoomCount,
      bedTypeName:     selectedBedType?.name || '',
      foodPlanName:    selectedFoodPlan    ? `${selectedFoodPlan.code} — ${selectedFoodPlan.name}` : '',
      bookingTypeName: selectedBookingType?.name || '',
      bookingNo:       savedBooking.bookingNo || '',
      resId:           form.resId || savedBooking.resId || '',
    }, printConfig);

    // Combined into ONE print job with the Reservation Confirmation Slip (2026-08-17) — page 1 =
    // this Guest Reservation Form, page 2 = the Confirmation Slip — rather than firing two separate
    // print previews back-to-back (was two separate print dialogs; see
    // combineWithReservationFormHtml in printReservationConfirmationSlip.js). Room Rate on the slip
    // is GST-INCLUSIVE (enteredRate is always the exclusive base per HotelBooking.js's ratePeriods
    // schema comment), since the guest pays the inclusive figure.
    const combinedHtml = combineWithReservationFormHtml(regFormHtml, {
      guestName:       form.guestName,
      companyName:     form.companyName,
      confirmationNo:  savedBooking.bookingNo || savedBooking.resId || form.resId || '',
      bookingRefNo:    savedBooking.bookingNo ? (form.resId || savedBooking.resId || '') : '',
      arrivalDate:     form.arrivalDate,
      arrivalTime:     form.arrivalTime,
      departureDate:   form.departureDate,
      roomTypeName:    primaryRoom?.roomCategory?.name || '',
      mealPlanName:    selectedFoodPlan?.name || '',
      roomRate:        enteredRate > 0 ? inclusiveOf(enteredRate) : 0,
      nights,
      ratePeriods,
      roomId:            primaryRoomId,
      nightlyRoomRate:   enteredRate,
      nightlyPlanCharge: planCharge,
      noOfRooms:       totalRoomCount,
      totalPax:        form.pax,
      bookingDate:     savedBooking.bookingDate || new Date(),
      advanceAmount:   Number(form.advanceAmount) || 0,
      mktSegment:      form.mktSegment,
      paymentMode:     advPm ? advPm.toUpperCase() : '',
      billingInstructions: form.billingInstructions,
      specialInstructions: form.specialInstructions,
    }, printConfig);

    const printed = writeHtmlToPrintWindow(printWin, combinedHtml);
    if (!printed) {
      dispatch(openSnackbar({ open: true, message: 'Reservation saved, but the print preview could not be opened — reprint it from Future Booking Report', severity: 'warning' }));
    }

    onSaved?.(result.payload);
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <CalendarMonthRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 19, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Quick Reservation
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>
                  Book by category — rooms are optional
                </Typography>
              </Box>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              <Tooltip title="Print a blank copy of this form — for a guest/agent to fill in by hand offline, entered here later">
                <Button
                  size="small"
                  onClick={handlePrintBlankForm}
                  startIcon={<PrintRoundedIcon fontSize="small" />}
                  sx={{
                    color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2,
                    textTransform: 'none', fontWeight: 700, fontSize: 12.5, px: 1.5,
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' },
                  }}
                >
                  {isMobile ? '' : 'Print Blank Form'}
                </Button>
              </Tooltip>
              <IconButton size="small" onClick={onClose}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Form body ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {/* ── Complimentary Room — top of form (2026-07-13), see HotelRoomBookingDialog.jsx
              for the same pattern/rationale. ── */}
          {complimentaryEnabled && (
            <Box sx={{
              borderRadius: 2.5, p: 2, border: '1.5px solid',
              borderColor: form.isComplimentary ? '#6a1b9a' : alpha('#6a1b9a', 0.25),
              bgcolor: form.isComplimentary ? alpha('#6a1b9a', 0.08) : '#fff',
              transition: 'background-color 0.15s, border-color 0.15s',
            }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: alpha('#6a1b9a', 0.14), display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                    <CardGiftcardRoundedIcon sx={{ fontSize: 20, color: '#6a1b9a' }} />
                  </Box>
                  <Box>
                    <Typography sx={{ fontWeight: 800, fontSize: 14, color: form.isComplimentary ? '#6a1b9a' : 'text.primary' }}>
                      Complimentary Room
                    </Typography>
                    <Typography variant="caption" color="text.secondary">No charge will be collected for this stay</Typography>
                  </Box>
                </Stack>
                <Switch checked={form.isComplimentary}
                  onChange={(e) => setField('isComplimentary', e.target.checked)} color="secondary" />
              </Stack>
              <Collapse in={form.isComplimentary} unmountOnExit>
                <Box sx={{ mt: 1.5 }}>
                  <Field label="Reason for Complimentary Room *">
                    <TextField fullWidth multiline minRows={2} required
                      placeholder="e.g. VIP guest, management courtesy, service recovery…"
                      value={form.complimentaryRemark}
                      onChange={(e) => setField('complimentaryRemark', e.target.value)}
                      error={form.isComplimentary && !form.complimentaryRemark.trim()}
                      helperText={form.isComplimentary && !form.complimentaryRemark.trim() ? 'A remark is required' : ' '}
                      sx={FIELD_SX} />
                  </Field>
                </Box>
              </Collapse>
            </Box>
          )}

          {/* ── Section 0: Room Selection ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Room Selection" />

            <Stack spacing={2}>
              {/* All vacant rooms grouped by category — multi-select across any category */}
              {allVacantGrouped.length === 0 ? (
                <Box sx={{ py: 3, textAlign: 'center', bgcolor: 'grey.50', borderRadius: 2, border: '1px dashed', borderColor: 'divider' }}>
                  <MeetingRoomRoundedIcon sx={{ fontSize: 32, color: 'text.disabled', mb: 0.5 }} />
                  <Typography variant="body2" color="text.disabled">No vacant rooms available</Typography>
                  <Typography variant="caption" color="text.disabled">Reserve by category below</Typography>
                </Box>
              ) : (
                <Stack spacing={1.75}>
                  {allVacantGrouped.map((group) => (
                    <Box key={group._id}>
                      <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.8, display: 'block', mb: 0.75 }}>
                        {group.name}
                      </Typography>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                        {group.rooms.map((r) => {
                          const isSelected = selectedRoomIds.includes(r._id);
                          const isPrimary  = selectedRoomIds[0] === r._id;
                          return (
                            <Box key={r._id} onClick={() => toggleRoom(r._id)}
                              sx={{
                                minWidth: 72, px: 1.25, py: 1, borderRadius: 2,
                                border: '2px solid',
                                borderColor: isSelected ? ACCENT : alpha('#000', 0.15),
                                bgcolor: isSelected ? alpha(ACCENT, 0.06) : '#fff',
                                cursor: 'pointer', transition: 'all 0.15s', position: 'relative',
                                '&:hover': { borderColor: ACCENT, bgcolor: alpha(ACCENT, 0.04) },
                              }}>
                              {isSelected && (
                                <Box sx={{
                                  position: 'absolute', top: -6, right: -6,
                                  width: 18, height: 18, borderRadius: '50%',
                                  bgcolor: ACCENT, display: 'grid', placeItems: 'center',
                                }}>
                                  <CheckRoundedIcon sx={{ fontSize: 12, color: '#fff' }} />
                                </Box>
                              )}
                              <Typography sx={{ fontSize: 13, fontWeight: 800, color: isSelected ? ACCENT : 'text.primary', lineHeight: 1.2 }}>
                                {r.roomNumber}
                              </Typography>
                              {r.rate != null && (
                                <Typography sx={{ fontSize: 9.5, color: 'text.secondary', mt: 0.2 }}>
                                  ₹{Number(r.rate).toLocaleString('en-IN')}
                                </Typography>
                              )}
                              {isPrimary && (
                                <Typography sx={{ fontSize: 8.5, fontWeight: 800, color: ACCENT, letterSpacing: 0.4, textTransform: 'uppercase', mt: 0.2 }}>
                                  Primary
                                </Typography>
                              )}
                            </Box>
                          );
                        })}
                      </Box>
                    </Box>
                  ))}
                </Stack>
              )}

              {/* Selected rooms summary chips */}
              {selectedRoomIds.length > 0 && (
                <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                  {selectedRoomIds.map((rid, idx) => {
                    const r = allVacantRooms.find((x) => x._id === rid);
                    return (
                      <Chip key={rid} size="small"
                        label={`Room ${r?.roomNumber || rid}${idx === 0 ? ' (Primary)' : ''} — ${r?.roomCategory?.name || ''}`}
                        onDelete={() => toggleRoom(rid)}
                        sx={{ fontSize: 10.5, fontWeight: 700, height: 22, bgcolor: alpha(ACCENT, 0.1), color: ACCENT, '& .MuiChip-deleteIcon': { color: ACCENT } }} />
                    );
                  })}
                </Stack>
              )}

              {/* Fallback: category-only reservation (when no rooms selected) */}
              {selectedRoomIds.length === 0 && (
                <Box sx={{ pt: 0.5 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.disabled', display: 'block', mb: 0.75 }}>
                    Or reserve by category only (when no specific room is needed):
                  </Typography>
                  <Stack spacing={1.25}>
                    {categorySelections.map((sel) => (
                      <Stack key={sel.id} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'flex-end' }}>
                        <Box sx={{ flex: 1 }}>
                          <Select fullWidth displayEmpty value={sel.categoryId}
                            onChange={(e) => updateCategoryRow(sel.id, 'categoryId', e.target.value)} sx={SELECT_SX}>
                            <MenuItem value=""><em style={{ color: '#aaa' }}>— Select category —</em></MenuItem>
                            {roomCategories.map((c) => (
                              <MenuItem key={c._id} value={c._id}>{c.name}</MenuItem>
                            ))}
                          </Select>
                        </Box>
                        <Box sx={{ maxWidth: 120, flexShrink: 0 }}>
                          <Field label="Room Count">
                            <TextField fullWidth type="number" inputProps={{ min: 1 }}
                              value={sel.count}
                              onChange={(e) => updateCategoryRow(sel.id, 'count', e.target.value)}
                              onBlur={(e) => updateCategoryRow(sel.id, 'count', Math.max(1, Number(e.target.value) || 1))}
                              sx={FIELD_SX} />
                          </Field>
                        </Box>
                        <IconButton size="small" onClick={() => removeCategoryRow(sel.id)}
                          sx={{ color: 'error.main', mb: { sm: 0.25 }, flexShrink: 0 }}>
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    ))}
                    <Stack direction="row" alignItems="center" justifyContent="space-between">
                      <Button size="small" startIcon={<AddRoundedIcon />} onClick={addCategoryRow}
                        variant="outlined"
                        sx={{ borderRadius: 2, fontSize: 12, textTransform: 'none', color: ACCENT, borderColor: ACCENT }}>
                        Add Category
                      </Button>
                      {categorySelections.length > 1 && (
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                          Total: {totalCategoryRoomCount} room{totalCategoryRoomCount !== 1 ? 's' : ''}
                        </Typography>
                      )}
                    </Stack>
                  </Stack>
                </Box>
              )}
            </Stack>
          </Box>

          {/* ── Section 1: Guest Information ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Guest Information" />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Guest Name *">
                  <TextField fullWidth value={form.guestName}
                    onChange={(e) => setField('guestName', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Phone No. *">
                  <TextField fullWidth value={form.phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    sx={FIELD_SX}
                    InputProps={returningGuest ? {
                      endAdornment: (
                        <InputAdornment position="end">
                          <Chip label="Returning Guest" size="small"
                            sx={{ fontSize: 10, fontWeight: 700, height: 20, bgcolor: 'rgba(22,163,74,0.1)', color: '#16a34a', border: '1px solid rgba(22,163,74,0.3)' }} />
                        </InputAdornment>
                      )
                    } : undefined} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Date of Birth">
                  <TextField fullWidth type="date" value={form.dob}
                    onChange={(e) => setField('dob', e.target.value)}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Gender">
                  <Select fullWidth value={form.gender}
                    onChange={(e) => setField('gender', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    <MenuItem value="Male">Male</MenuItem>
                    <MenuItem value="Female">Female</MenuItem>
                    <MenuItem value="Other">Other</MenuItem>
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Age">
                  <TextField fullWidth disabled value={age !== '' ? `${age} yrs` : '—'} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Email">
                  <TextField fullWidth type="email" value={form.email}
                    onChange={(e) => setField('email', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Country">
                  <TextField fullWidth value={form.country}
                    onChange={(e) => setField('country', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Arrived From">
                  <TextField fullWidth value={form.arrivedFrom}
                    onChange={(e) => setField('arrivedFrom', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Purpose of Visit">
                  <TextField fullWidth value={form.purposeOfVisit}
                    onChange={(e) => setField('purposeOfVisit', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Field label="Address">
                  <TextField fullWidth multiline rows={2} value={form.address}
                    onChange={(e) => setField('address', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 5, sm: 4 }}>
                <Field label="ID Type">
                  <Select fullWidth value={form.idType}
                    onChange={(e) => setField('idType', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {['Aadhaar', 'PAN', 'Passport', 'Driving License', 'Voter ID'].map((t) => (
                      <MenuItem key={t} value={t}>{t}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 7, sm: 5 }}>
                <Field label="ID Number">
                  <TextField fullWidth value={form.idNumber}
                    onChange={(e) => setField('idNumber', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }} sx={{ display: 'flex', alignItems: 'flex-end', pb: 0.5 }}>
                <input ref={idDocRef} type="file" accept="image/*,application/pdf" hidden
                  onChange={(e) => handleDocUpload(e.target.files[0], 'ID Document')} />
                {form.documents.find((d) => d.label === 'ID Document') ? (
                  <Stack direction="row" spacing={0.75} alignItems="center"
                    sx={{ px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)', width: '100%' }}>
                    <AttachFileRoundedIcon sx={{ fontSize: 15, color: '#16a34a', flexShrink: 0 }} />
                    <Typography sx={{ fontSize: 11, color: '#15803d', fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Uploaded
                    </Typography>
                    <IconButton size="small" onClick={() => removeDoc('ID Document')} sx={{ p: 0.2, color: '#ef4444' }}>
                      <CloseRoundedIcon sx={{ fontSize: 13 }} />
                    </IconButton>
                  </Stack>
                ) : (
                  <Button fullWidth size="small" variant="outlined" onClick={() => idDocRef.current?.click()}
                    disabled={uploading['ID Document']}
                    startIcon={<AttachmentIcon sx={{ fontSize: 16 }} />}
                    sx={{ borderRadius: 2, textTransform: 'none', fontSize: 12, fontWeight: 700, color: ACCENT, borderColor: ACCENT }}>
                    {uploading['ID Document'] ? 'Uploading…' : 'Upload ID'}
                  </Button>
                )}
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }} sx={{ display: 'flex', alignItems: 'flex-end' }}>
                <FormControlLabel
                  control={
                    <Switch checked={form.isForeigner}
                      onChange={(e) => setField('isForeigner', e.target.checked)} color="warning" />
                  }
                  label={
                    <Typography variant="caption"
                      sx={{ fontWeight: 700, color: form.isForeigner ? FG_COLOR : 'text.secondary' }}>
                      Is Foreigner
                    </Typography>
                  }
                  sx={{ mb: 0.5, ml: 0 }}
                />
              </Grid>
            </Grid>
          </Box>

          {/* ── Section 2: Foreigner Details ── */}
          <Collapse in={form.isForeigner} unmountOnExit>
            <Box sx={{
              bgcolor: '#fff', borderRadius: 2.5, p: 2.5,
              border: `1.5px solid ${alpha(FG_COLOR, 0.32)}`,
              background: `linear-gradient(135deg, #fff 82%, ${alpha(FG_COLOR, 0.04)} 100%)`,
            }}>
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
                <Box sx={{ width: 3, height: 16, borderRadius: 2, bgcolor: FG_COLOR, flexShrink: 0 }} />
                <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: FG_COLOR, letterSpacing: 1, textTransform: 'uppercase' }}>Foreigner Details</Typography>
                <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(FG_COLOR, 0.2) }} />
              </Stack>
              <Grid container spacing={2.25}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="India Arrival Date">
                    <TextField fullWidth type="date" value={form.indiaArrivalDate}
                      onChange={(e) => setField('indiaArrivalDate', e.target.value)}
                      InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Stay Duration">
                    <TextField fullWidth value={form.stayDuration}
                      onChange={(e) => setField('stayDuration', e.target.value)}
                      placeholder="e.g. 7 days" sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Nationality">
                    <TextField fullWidth value={form.nationality}
                      onChange={(e) => setField('nationality', e.target.value)} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Passport No.">
                    <TextField fullWidth value={form.passportNo}
                      onChange={(e) => setField('passportNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Date of Issue">
                    <TextField fullWidth type="date" value={form.passportIssueDate}
                      onChange={(e) => setField('passportIssueDate', e.target.value)}
                      InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                  </Field>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Field label="Issued At">
                    <TextField fullWidth value={form.passportIssuedAt}
                      onChange={(e) => setField('passportIssuedAt', e.target.value)} sx={FIELD_SX} />
                  </Field>
                </Grid>
              </Grid>
              <Box sx={{ mt: 2.5, pt: 2, borderTop: `1px dashed ${alpha(FG_COLOR, 0.3)}` }}>
                <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.75 }}>
                  <Box sx={{ width: 3, height: 16, borderRadius: 2, bgcolor: FG_COLOR, flexShrink: 0 }} />
                  <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: FG_COLOR, letterSpacing: 1, textTransform: 'uppercase' }}>Visa Details</Typography>
                  <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(FG_COLOR, 0.2) }} />
                </Stack>
                <Grid container spacing={2.25}>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="VISA No.">
                      <TextField fullWidth value={form.visaNo}
                        onChange={(e) => setField('visaNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="Issue Date">
                      <TextField fullWidth type="date" value={form.visaIssueDate}
                        onChange={(e) => setField('visaIssueDate', e.target.value)}
                        InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="VISA Issued At">
                      <TextField fullWidth value={form.visaIssuedAt}
                        onChange={(e) => setField('visaIssuedAt', e.target.value)} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <Field label="Expiry of VISA">
                      <TextField fullWidth type="date" value={form.visaExpiry}
                        onChange={(e) => setField('visaExpiry', e.target.value)}
                        InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                </Grid>
              </Box>
            </Box>
          </Collapse>

          {/* ── Section 3: Stay Details ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Stay Details" />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Expected Arrival Date *">
                  <TextField fullWidth type="date" value={form.arrivalDate}
                    onChange={(e) => setField('arrivalDate', e.target.value)}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Expected Departure Date *">
                  <TextField fullWidth type="date" value={form.departureDate}
                    onChange={(e) => setField('departureDate', e.target.value)}
                    InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Nights">
                  <TextField fullWidth disabled value={nights > 0 ? nights : '—'}
                    InputProps={{ endAdornment: nights > 0 && (
                      <InputAdornment position="end">
                        <Typography variant="caption" color="text.secondary">nights</Typography>
                      </InputAdornment>
                    )}} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Field label="Pax (Adults)">
                  <TextField fullWidth type="number" inputProps={{ min: 1 }} value={form.pax}
                    onChange={(e) => setField('pax', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Stack spacing={0.4}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Rate / Night</Typography>
                    <ToggleButtonGroup size="small" exclusive value={form.rateInputMode || 'exclusive'}
                      onChange={(_, v) => v && setField('rateInputMode', v)}
                      sx={{ height: 18, '& .MuiToggleButton-root': {
                        px: 0.6, py: 0, fontSize: 8.5, fontWeight: 800, lineHeight: 1, border: 'none', color: 'text.disabled',
                        '&.Mui-selected': { bgcolor: alpha(ACCENT, 0.14), color: ACCENT, '&:hover': { bgcolor: alpha(ACCENT, 0.2) } },
                      } }}>
                      <ToggleButton value="exclusive">Excl</ToggleButton>
                      <ToggleButton value="inclusive">Incl</ToggleButton>
                    </ToggleButtonGroup>
                  </Stack>
                  <TextField fullWidth type="number"
                    value={form.rateInputMode === 'inclusive' ? form.rateInclusiveAmount : form.roomRate}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (form.rateInputMode === 'inclusive') {
                        const { exclusiveAmount } = splitInclusiveAmount(Number(val) || 0);
                        setForm((p) => ({ ...p, rateInclusiveAmount: val, roomRate: String(exclusiveAmount) }));
                      } else {
                        setField('roomRate', val);
                      }
                    }}
                    InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                    sx={FIELD_SX} />
                  <Typography sx={{ fontSize: 9, color: 'text.disabled', lineHeight: 1.2, minHeight: 11 }}>
                    {form.rateInputMode === 'inclusive'
                      ? (Number(form.roomRate) > 0 ? `≈ ₹${Number(form.roomRate).toLocaleString('en-IN')} excl. GST` : ' ')
                      : (Number(form.roomRate) > 0 ? `≈ ₹${inclusiveOf(form.roomRate).toLocaleString('en-IN')} incl. GST` : ' ')}
                  </Typography>
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Food Plan">
                  <Stack spacing={0.4}>
                    <Select fullWidth value={form.foodPlan}
                      onChange={(e) => setField('foodPlan', e.target.value)} displayEmpty sx={SELECT_SX}>
                      <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                      {foodPlans.map((fp) => (
                        <MenuItem key={fp._id} value={fp._id}>{fp.code} — {fp.name}</MenuItem>
                      ))}
                    </Select>
                    {/* Plan Rate override (2026-07-16) — auto-filled from the Food Plan master
                        (extraCharge × pax) but editable, e.g. a negotiated rate for a guest. */}
                    {form.foodPlan && (
                      <TextField fullWidth type="number" placeholder="Plan Rate"
                        value={form.planCharge}
                        onChange={(e) => setField('planCharge', e.target.value)}
                        InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                        sx={FIELD_SX} />
                    )}
                  </Stack>
                </Field>
              </Grid>
              {/* Extra Bed (2026-09-10, agent.md) — folded into ratePeriods[].amount and the
                  GST-slab decision at save time, not taxed as a separate flat-rate add-on. */}
              <Grid size={{ xs: 12, sm: 4 }}>
                <Stack spacing={0.4}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <Switch size="small" checked={!!form.extraBedEnabled}
                      onChange={(e) => setField('extraBedEnabled', e.target.checked)} />
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Extra Bed</Typography>
                  </Stack>
                  {form.extraBedEnabled && (
                    <Stack direction="row" spacing={1}>
                      <TextField fullWidth size="small" type="number" placeholder="No. of Beds"
                        inputProps={{ min: 0 }}
                        value={form.extraBedQty}
                        onChange={(e) => setField('extraBedQty', e.target.value)}
                        sx={FIELD_SX} />
                      <TextField fullWidth size="small" type="number" placeholder="Bed Rate / Night"
                        inputProps={{ min: 0 }}
                        value={form.extraBedRate}
                        onChange={(e) => setField('extraBedRate', e.target.value)}
                        InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                        sx={FIELD_SX} />
                    </Stack>
                  )}
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Booking Type">
                  <Select fullWidth value={form.bookingType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setField('bookingType', val);
                      if (val) {
                        const bt = bookingTypes.find((b) => b._id === val);
                        if (bt?.defaultBillingInstruction?.name) setField('billingInstructions', bt.defaultBillingInstruction.name);
                      }
                    }} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {bookingTypes.map((bt) => (
                      <MenuItem key={bt._id} value={bt._id}>{bt.name}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
            </Grid>
          </Box>

          {/* ── Section 4: Billing Information ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Billing Information" />
            <Grid container spacing={2.25}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Company Name">
                  <CompanyAutocompleteField fullWidth value={form.companyName} companies={companies}
                    restrictToMaster={!!printConfig?.enforceCompanyMaster}
                    onChange={(e) => setField('companyName', e.target.value)}
                    onSelectCompany={(c) => {
                      setForm((p) => ({
                        ...p,
                        companyName: c.name || p.companyName,
                        gstin: c.gstin || p.gstin,
                        companyAddress: c.address || p.companyAddress,
                        companyState: c.state || p.companyState,
                        companyStateCode: c.stateCode || p.companyStateCode,
                        companyPincode: c.pincode || p.companyPincode,
                      }));
                    }}
                    error={!!form.guestName.trim() && !form.companyName.trim()}
                    helperText={!!form.guestName.trim() && !form.companyName.trim() ? 'Required' : ''}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="GSTIN / UIN No.">
                  <GstinField fullWidth value={form.gstin}
                    onChange={(e) => setField('gstin', e.target.value)}
                    onAutoFill={(data) => {
                      setForm((p) => ({
                        ...p,
                        companyName: data.tradeName || data.legalName || p.companyName,
                        companyAddress: data.address || p.companyAddress,
                        companyState: data.state || p.companyState,
                        companyStateCode: data.stateCode || p.companyStateCode,
                        companyPincode: data.pincode || p.companyPincode,
                      }));
                    }}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <Field label="Company Address">
                  <TextField fullWidth multiline rows={2} value={form.companyAddress}
                    onChange={(e) => setField('companyAddress', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="State">
                  <TextField fullWidth value={form.companyState}
                    onChange={(e) => setField('companyState', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="State Code">
                  <TextField fullWidth value={form.companyStateCode}
                    onChange={(e) => setField('companyStateCode', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="PIN Code">
                  <TextField fullWidth value={form.companyPincode}
                    onChange={(e) => setField('companyPincode', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Company Booking ID">
                  <TextField fullWidth value={form.companyBookingId}
                    onChange={(e) => setField('companyBookingId', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="MKT Segment">
                  <TextField fullWidth value={form.mktSegment}
                    onChange={(e) => setField('mktSegment', e.target.value)} sx={FIELD_SX} />
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Field label="Booked Via (Third Party)">
                  <Select fullWidth value={form.bookedVia}
                    onChange={(e) => setField('bookedVia', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {bookedVias.map((bv) => (
                      <MenuItem key={bv._id} value={bv.name}>{bv.name}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 8 }}>
                <Field label="Billing Instructions">
                  <Select fullWidth value={form.billingInstructions}
                    onChange={(e) => setField('billingInstructions', e.target.value)} displayEmpty sx={SELECT_SX}>
                    <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                    {billingInstructions.map((bi) => (
                      <MenuItem key={bi._id} value={bi.name}>{bi.name}</MenuItem>
                    ))}
                  </Select>
                </Field>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Field label="Advance Amount">
                  <TextField fullWidth type="number" value={form.advanceAmount}
                    onChange={(e) => setField('advanceAmount', e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                    sx={FIELD_SX} />
                </Field>
              </Grid>
              {/* Advance payment method + reference (2026-07-19) — only relevant once an
                  advance amount is entered; same Bank Transfer required / UPI+Card optional
                  convention used everywhere else in this app. */}
              {Number(form.advanceAmount) > 0 && (
                <Grid size={12}>
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Advance Paid Via">
                          <Select fullWidth value={form.advancePaymentMethod}
                            onChange={(e) => setField('advancePaymentMethod', e.target.value)} displayEmpty sx={SELECT_SX}>
                            <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                            <MenuItem value="cash">Cash</MenuItem>
                            <MenuItem value="card">Card</MenuItem>
                            <MenuItem value="upi">UPI</MenuItem>
                            <MenuItem value="banktransfer">Bank Transfer</MenuItem>
                            <MenuItem value="btc">BTC</MenuItem>
                            <MenuItem value="hoadvance">HO Advance</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      {form.advancePaymentMethod === 'banktransfer' && (
                        <>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="Bank Name *">
                              <TextField fullWidth value={form.advanceBankName}
                                onChange={(e) => setField('advanceBankName', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="UTR ID *">
                              <TextField fullWidth value={form.advanceBankUtrId}
                                onChange={(e) => setField('advanceBankUtrId', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                        </>
                      )}
                      {form.advancePaymentMethod === 'upi' && (
                        <>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="Payment App">
                              <Select fullWidth value={form.advanceUpiApp}
                                onChange={(e) => setField('advanceUpiApp', e.target.value)} displayEmpty sx={SELECT_SX}>
                                <MenuItem value=""><em style={{ color: '#aaa' }}>—</em></MenuItem>
                                {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                              </Select>
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}>
                              <TextField fullWidth value={form.advanceUpiTxnId}
                                onChange={(e) => setField('advanceUpiTxnId', e.target.value)}
                                error={printConfig?.cardUpiDetailsMandatory && !form.advanceUpiTxnId.trim()} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                        </>
                      )}
                      {form.advancePaymentMethod === 'card' && (
                        <>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label={printConfig?.cardUpiDetailsMandatory ? 'Card No. (last 4) *' : 'Card No. (last 4)'}>
                              <TextField fullWidth value={form.advanceCardNo}
                                onChange={(e) => setField('advanceCardNo', e.target.value)}
                                error={printConfig?.cardUpiDetailsMandatory && !form.advanceCardNo.trim()} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <Field label="UTR ID">
                              <TextField fullWidth value={form.advanceCardUtrId}
                                onChange={(e) => setField('advanceCardUtrId', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                        </>
                      )}
                    </Grid>
                  </Collapse>
                </Grid>
              )}
            </Grid>
          </Box>

          {/* ── Section 5: Additional Guests ── */}
          <Accordion disableGutters elevation={0}
            sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}
              sx={{ bgcolor: '#fff', minHeight: 52, px: 2.5, '& .MuiAccordionSummary-content': { my: 0 } }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <GroupRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                <Typography sx={{ fontWeight: 700, fontSize: 12.5, color: ACCENT }}>Additional Guests</Typography>
                {form.additionalGuests.length > 0 && (
                  <Chip label={form.additionalGuests.length} size="small"
                    sx={{ fontWeight: 700, height: 22, fontSize: 11, bgcolor: ACCENT, color: '#fff' }} />
                )}
              </Stack>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 2.5, pb: 2.5, bgcolor: 'grey.50' }}>
              <Stack spacing={1.5}>
                {form.additionalGuests.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ py: 1, textAlign: 'center' }}>
                    No additional guests added.
                  </Typography>
                ) : form.additionalGuests.map((g, i) => (
                  <Box key={g.id} sx={{ p: 2, borderRadius: 2, bgcolor: '#fff', border: '1.5px solid', borderColor: g.isForeigner ? alpha(FG_COLOR, 0.35) : 'divider' }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest {i + 2}</Typography>
                      <IconButton size="small" color="error" onClick={() => removeGuest(g.id)} sx={{ borderRadius: 1.5 }}>
                        <DeleteOutlineRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                    <Grid container spacing={1.5}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Field label="Name">
                          <TextField size="small" fullWidth value={g.name}
                            onChange={(e) => setGuest(g.id, 'name', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Type">
                          <Select size="small" fullWidth value={g.type}
                            onChange={(e) => setGuest(g.id, 'type', e.target.value)} sx={SELECT_SX}>
                            <MenuItem value="Adult">Adult</MenuItem>
                            <MenuItem value="Child">Child</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Gender">
                          <Select size="small" fullWidth value={g.gender}
                            onChange={(e) => setGuest(g.id, 'gender', e.target.value)} displayEmpty sx={SELECT_SX}>
                            <MenuItem value="">—</MenuItem>
                            <MenuItem value="Male">Male</MenuItem>
                            <MenuItem value="Female">Female</MenuItem>
                          </Select>
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="Mobile">
                          <TextField size="small" fullWidth value={g.mobile}
                            onChange={(e) => setGuest(g.id, 'mobile', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                      <Grid size={{ xs: 6, sm: 2 }}>
                        <Field label="ID No.">
                          <TextField size="small" fullWidth value={g.idNumber}
                            onChange={(e) => setGuest(g.id, 'idNumber', e.target.value)} sx={FIELD_SX} />
                        </Field>
                      </Grid>
                    </Grid>
                    <Stack direction="row" alignItems="center" sx={{ mt: 1.25 }}>
                      <FormControlLabel
                        control={<Switch size="small" checked={g.isForeigner} onChange={(e) => setGuest(g.id, 'isForeigner', e.target.checked)} color="warning" />}
                        label={<Typography sx={{ fontSize: 11, fontWeight: 700, color: g.isForeigner ? FG_COLOR : 'text.secondary' }}>Is Foreigner</Typography>}
                        sx={{ ml: 0 }}
                      />
                    </Stack>
                    <Collapse in={g.isForeigner} unmountOnExit>
                      <Box sx={{ mt: 1.5, pt: 1.75, borderTop: `1px dashed ${alpha(FG_COLOR, 0.3)}`, bgcolor: alpha(FG_COLOR, 0.03), borderRadius: 1.5, px: 1.5, pb: 1.5 }}>
                        <Grid container spacing={1.5}>
                          <Grid size={{ xs: 6, sm: 4 }}>
                            <Field label="Passport No.">
                              <TextField size="small" fullWidth value={g.passportNo}
                                onChange={(e) => setGuest(g.id, 'passportNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 6, sm: 4 }}>
                            <Field label="Nationality">
                              <TextField size="small" fullWidth value={g.nationality}
                                onChange={(e) => setGuest(g.id, 'nationality', e.target.value)} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 6, sm: 4 }}>
                            <Field label="Visa No.">
                              <TextField size="small" fullWidth value={g.visaNo}
                                onChange={(e) => setGuest(g.id, 'visaNo', e.target.value.toUpperCase())} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 6, sm: 4 }}>
                            <Field label="Expiry of Visa">
                              <TextField size="small" fullWidth type="date" value={g.visaExpiry}
                                onChange={(e) => setGuest(g.id, 'visaExpiry', e.target.value)}
                                InputLabelProps={{ shrink: true }} sx={FIELD_SX} />
                            </Field>
                          </Grid>
                          <Grid size={{ xs: 12, sm: 2 }} sx={{ display: 'flex', alignItems: 'flex-end' }}>
                            <input type="file" id={`gq-doc-${g.id}`} accept="image/*,application/pdf" hidden
                              onChange={(e) => { handleGuestDocUpload(g.id, e.target.files[0]); e.target.value = ''; }} />
                            {(g.documents || []).length > 0 ? (
                              <Stack direction="row" spacing={0.5} alignItems="center"
                                sx={{ px: 1, py: 0.6, borderRadius: 1.5, bgcolor: 'rgba(22,163,74,0.08)', border: '1px solid rgba(22,163,74,0.25)', width: '100%' }}>
                                <AttachFileRoundedIcon sx={{ fontSize: 13, color: '#16a34a' }} />
                                <Typography sx={{ fontSize: 10, color: '#15803d', fontWeight: 600, flex: 1 }}>Uploaded</Typography>
                                <IconButton size="small" onClick={() => setGuest(g.id, 'documents', [])} sx={{ p: 0.15, color: '#ef4444' }}>
                                  <CloseRoundedIcon sx={{ fontSize: 12 }} />
                                </IconButton>
                              </Stack>
                            ) : (
                              <Button fullWidth size="small" variant="outlined"
                                disabled={uploading[`guest-${g.id}`]}
                                onClick={() => document.getElementById(`gq-doc-${g.id}`)?.click()}
                                startIcon={<AttachmentIcon sx={{ fontSize: 14 }} />}
                                sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 11, fontWeight: 700, color: ACCENT, borderColor: ACCENT, py: 0.6 }}>
                                {uploading[`guest-${g.id}`] ? 'Uploading…' : 'ID Doc'}
                              </Button>
                            )}
                          </Grid>
                        </Grid>
                      </Box>
                    </Collapse>
                  </Box>
                ))}
                <Box>
                  <Button size="small" startIcon={<AddRoundedIcon />} onClick={addGuest}
                    variant="outlined" sx={{ borderRadius: 2, fontSize: 12, textTransform: 'none' }}>
                    Add Guest
                  </Button>
                </Box>
              </Stack>
            </AccordionDetails>
          </Accordion>

          {/* ── Section 6: Special Request by Guest ── */}
          <Accordion disableGutters elevation={0}
            sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden', '&:before': { display: 'none' } }}>
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}
              sx={{ bgcolor: '#fff', minHeight: 52, px: 2.5, '& .MuiAccordionSummary-content': { my: 0 } }}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <RoomServiceRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                <Typography sx={{ fontWeight: 700, fontSize: 12.5, color: ACCENT }}>Special Request by Guest</Typography>
                {form.specialRequests.length > 0 && (
                  <Chip label={form.specialRequests.length} size="small"
                    sx={{ fontWeight: 700, height: 22, fontSize: 11, bgcolor: ACCENT, color: '#fff' }} />
                )}
              </Stack>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 2.5, pb: 2.5, bgcolor: 'grey.50' }}>
              <Stack spacing={1.5}>
                {form.specialRequests.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ py: 1, textAlign: 'center' }}>
                    No special requests recorded. e.g. "Send a cab for airport pickup".
                  </Typography>
                ) : form.specialRequests.map((r) => (
                  <Stack key={r.id} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'flex-end' }}>
                    <Box sx={{ minWidth: { sm: 200 } }}>
                      <Field label="Request Type">
                        <Select fullWidth size="small" displayEmpty value={r.requestType}
                          onChange={(e) => setRequest(r.id, 'requestType', e.target.value)} sx={SELECT_SX}>
                          <MenuItem value=""><em style={{ color: '#aaa' }}>— Select —</em></MenuItem>
                          {REQUEST_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                        </Select>
                      </Field>
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Field label="Details">
                        <TextField fullWidth size="small" value={r.details}
                          onChange={(e) => setRequest(r.id, 'details', e.target.value)}
                          placeholder="e.g. Airport cab pickup at 6:00 AM, flight AI202" sx={FIELD_SX} />
                      </Field>
                    </Box>
                    <IconButton size="small" color="error" onClick={() => removeRequest(r.id)}
                      sx={{ flexShrink: 0, mb: { sm: 0.25 } }}>
                      <DeleteOutlineRoundedIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                ))}
                <Box>
                  <Button size="small" startIcon={<AddRoundedIcon />} onClick={addRequest}
                    variant="outlined" sx={{ borderRadius: 2, fontSize: 12, textTransform: 'none' }}>
                    Add Request
                  </Button>
                </Box>
              </Stack>
            </AccordionDetails>
          </Accordion>

          {/* ── Section 7: Special Instructions ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
            <SectionHead label="Special Instructions" />
            <Field label="Instructions — applied across all hotel services and billing">
              <TextField
                fullWidth multiline rows={3}
                value={form.specialInstructions}
                onChange={(e) => setField('specialInstructions', e.target.value)}
                placeholder="e.g. 10% discount, Vegan meals, Extra towels…"
                sx={FIELD_SX}
              />
            </Field>
          </Box>

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1} sx={{ width: '100%' }}>
          {/* Info chips row */}
          {(nights > 0 || selectedRoomIds.length > 0 || Number(form.advanceAmount) > 0 || !isValid) && (
            <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', gap: 0.5 }}>
              {selectedRoomIds.length > 0 && (
                <Chip size="small" variant="outlined" color="success"
                  label={`${selectedRoomIds.length} room${selectedRoomIds.length > 1 ? 's' : ''} selected`}
                  sx={{ fontWeight: 700, fontSize: 11 }} />
              )}
              {selectedRoomIds.length === 0 && !hasValidCategories && (
                <Chip size="small"
                  label="Select a room or category"
                  sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
              )}
              {selectedRoomIds.length === 0 && hasValidCategories && (
                <Chip size="small" variant="outlined" color="success"
                  label={`${totalCategoryRoomCount} room${totalCategoryRoomCount !== 1 ? 's' : ''} (by category)`}
                  sx={{ fontWeight: 700, fontSize: 11 }} />
              )}
              {nights > 0 && (
                <Chip size="small" variant="outlined" color="primary"
                  label={`${nights} ${nights === 1 ? 'night' : 'nights'}`}
                  sx={{ fontWeight: 700, fontSize: 11 }} />
              )}
              {Number(form.advanceAmount) > 0 && (
                <Chip size="small" variant="outlined" color="success"
                  label={`Advance ₹${Number(form.advanceAmount).toLocaleString('en-IN')}`}
                  sx={{ fontWeight: 700, fontSize: 11 }} />
              )}
            </Stack>
          )}
          {/* Action buttons row */}
          <Stack direction="row" justifyContent="flex-end" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
            <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={!isValid || saving}
              startIcon={<EventRoundedIcon />}
              sx={{
                borderRadius: 2, px: 3,
                background: GRADIENT,
                '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' },
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {saving ? 'Saving…' : 'Save Reservation'}
            </Button>
          </Stack>
        </Stack>
      </DialogActions>

    </Dialog>
  );
}
