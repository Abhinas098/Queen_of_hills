import { useEffect, useMemo, useState } from 'react';
// Payment Date default source (2026-10-29, user-reported bug) — this file had no Redux usage at
// all before; state.businessDate.date is a verified store path (store/reducer.js, already used
// safely by DayEndReport.jsx) — not an unverified one (agent.md §3's useSelector warning is about
// guessing a store path, not about this file not having used useSelector before).
import { useSelector } from '../../store';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DiscountRoundedIcon from '@mui/icons-material/DiscountRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import PhoneAndroidRoundedIcon from '@mui/icons-material/PhoneAndroidRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import Divider from '@mui/material/Divider';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';

import { useDispatch } from '../../store';
import { patchBanquetBillEntry, markBanquetBillPrintedEntry } from '../../store/slices/banquet';
import { getNextBanquetBillNo } from '../../api/banquet';
import useAuth from '../../hooks/useAuth';
import { normalizeRole } from '../../utils/accessControl';
import { duplicateBodyForTwoCopies } from '../../utils/printCopies';
import { fetchCheckedInBookings } from '../../api/hotel';
import { formatINRPlainDecimal } from '../../utils/currency';

const GST_RATE_PERCENT = 9; // CGST + SGST, 9% each => 18% total
const BANQUET_HSN_CODE = '996339';

// Common UPI apps for the optional "Payment App" picker (2026-07-16) — quick-pick list only.
const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

// Local-date convention (2026-10-29, user-reported bug) — never new Date().toISOString() (UTC,
// wrong before 5:30 AM IST); used only as the Payment Date field's fallback, for the rare case the
// Redux businessDate slice hasn't loaded yet. Same helper as HotelBillingDialog.jsx's own.
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function twoDigitsToWords(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigitsToWords(n) {
  if (n < 100) return twoDigitsToWords(n);
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigitsToWords(n % 100)}` : ''}`;
}

function numberToWordsIndian(value) {
  let num = Math.round(Number(value) || 0);
  if (num === 0) return 'Zero';
  const crore = Math.floor(num / 10000000); num %= 10000000;
  const lakh = Math.floor(num / 100000); num %= 100000;
  const thousand = Math.floor(num / 1000); num %= 1000;
  const hundred = num;

  let words = '';
  if (crore) words += `${threeDigitsToWords(crore)} Crore `;
  if (lakh) words += `${threeDigitsToWords(lakh)} Lakh `;
  if (thousand) words += `${threeDigitsToWords(thousand)} Thousand `;
  if (hundred) words += threeDigitsToWords(hundred);
  return words.trim();
}

function buildBanquetLineItems(reservation) {
  const items = [];
  if (Number(reservation.hallCharges) > 0) {
    items.push({ name: 'Hall Hire Charges', hsn: BANQUET_HSN_CODE, qty: 1, rate: Number(reservation.hallCharges), value: Number(reservation.hallCharges) });
  }
  if (Number(reservation.guaranteedGuests) > 0 && Number(reservation.ratePerPax) > 0) {
    const qty = Number(reservation.guaranteedGuests);
    const rate = Number(reservation.ratePerPax);
    // Label shows whichever Service Items were actually selected on this reservation (the
    // picklist feature, reservation.serviceItems) instead of a generic event-type-derived name —
    // confirmed with user 2026-07-31. Falls back to the event-type label only when nothing was
    // selected, so the row is never blank.
    const selectedItems = (reservation.serviceItems || []).map((s) => String(s || '').trim()).filter(Boolean);
    const itemName = selectedItems.length > 0
      ? selectedItems.join(', ')
      : `${(reservation.eventType || 'BANQUET').toUpperCase()} - BANQUET`;
    items.push({ name: itemName, hsn: BANQUET_HSN_CODE, qty, rate, value: qty * rate });
  }
  (reservation.additionalCharges || []).filter((c) => Number(c.amount) > 0).forEach((c) => {
    items.push({ name: c.name, hsn: BANQUET_HSN_CODE, qty: 1, rate: Number(c.amount), value: Number(c.amount) });
  });
  return items;
}

function computeBanquetBillTotals(reservation, discountAmount, gstRegistered = false) {
  const lineItems = buildBanquetLineItems(reservation);
  const grossTotal = lineItems.reduce((sum, item) => sum + item.value, 0);
  const taxableValue = Math.max(0, grossTotal - (Number(discountAmount) || 0));
  const cgstAmount = gstRegistered ? Math.round(taxableValue * (GST_RATE_PERCENT / 100) * 100) / 100 : 0;
  const sgstAmount = cgstAmount;
  const netAmount = taxableValue + cgstAmount + sgstAmount;
  const advanceAmount = Number(reservation.advanceAmount) || 0;
  const balanceDue = Math.max(0, netAmount - advanceAmount);
  return {
    lineItems, grossTotal, taxableValue, cgstAmount, sgstAmount, netAmount, advanceAmount, balanceDue,
    // Advance's own payment method/reference (2026-07-19) — separate from this bill's own
    // billPaymentMethod/etc. (set later, for the final bill itself).
    advancePaymentMethod: reservation.advancePaymentMethod || '',
    advanceBankTransferDetails: reservation.advanceBankTransferDetails || {},
    advanceUpiDetails: reservation.advanceUpiDetails || {},
    advanceCardDetails: reservation.advanceCardDetails || {},
  };
}

// numberingConfig comes from useAuth()'s printConfig (agent.md §3/rule 7 — same hook every other
// per-tenant config in this app reads from, not useSelector) — see EditCompanyDialog.jsx's
// "Document Numbering" section (brain.md §28) for where Super Admin sets these.
// Exported so BanquetInvoice.jsx (the "Invoice List" page) can show the same invoice number in
// its grid that print produces, instead of only ever showing the reservation ID (brain.md §28.7).
export function buildBanquetInvoiceNo(reservation, numberingConfig) {
  // Real bill number (2026-09-09) — assigned server-side, once, at actual bill time
  // (banquetController.patchBanquetBill's nextBanquetBillNo). Always wins when present: it's the
  // only number guaranteed to correspond to a bill that actually exists, unlike the
  // reservationId-digit fallback below (see BanquetReservation.billNumber's schema comment).
  // Reservations billed before this shipped have no billNumber, so they keep falling through to
  // the old method below — their already-printed/e-invoiced number must never change.
  if (reservation?.billNumber) return reservation.billNumber;
  // Default param wouldn't catch this — printConfig from useAuth() starts as `null` (not
  // `undefined`) until /auth/me resolves, e.g. BanquetInvoice.jsx rendering before auth loads.
  numberingConfig = numberingConfig || {};
  const yy = (reservation.fromDate ? new Date(reservation.fromDate).getFullYear() : new Date().getFullYear()) % 100;
  const yyStr = String(yy).padStart(2, '0');
  // fyFormat (brain.md §28.6) — "full" prints "26-27" (default, matches every other document
  // type), "short" prints just "26" (banquet's own pre-existing behavior before this setting
  // existed).
  const fyLabel = numberingConfig.fyFormat === 'none' ? '' : numberingConfig.fyFormat === 'short' ? yyStr : `${yyStr}-${String((yy + 1) % 100).padStart(2, '0')}`;
  const prefix = String(numberingConfig.banquetPrefix || '').trim() || 'BQT';
  // Plain running sequence only (e.g. "0001"), matching {prefix}/{FY}/{seq} exactly like every
  // other document type (hotel/restaurant/other services/booking) — no property abbreviation, no
  // embedded reservationId (confirmed with user 2026-07-31, revises the §28.6 decision to keep
  // the property code). reservationId is always "BQ-YYYYMMDD-NNNN" (banquetController.js's
  // getNextReservationId, brain.md §28.5) — NNNN is exactly the atomic counter's seq value,
  // always present, so the trailing-digits regex is safe by construction.
  const seqMatch = String(reservation.reservationId || '').match(/(\d+)$/);
  const seq = seqMatch ? seqMatch[1] : '';
  return fyLabel ? `${prefix}/${fyLabel}/${seq}` : `${prefix}/${seq}`;
}

const PAYMENT_METHODS = [
  { id: 'cash',         label: 'Cash',              icon: LocalAtmRoundedIcon,       color: '#16a34a' },
  { id: 'card',         label: 'Card',               icon: CreditCardRoundedIcon,     color: '#2563eb' },
  { id: 'upi',          label: 'UPI',                icon: QrCodeRoundedIcon,         color: '#7c3aed' },
  { id: 'cheque',       label: 'Cheque',             icon: PaymentRoundedIcon,        color: '#0891b2' },
  { id: 'banktransfer', label: 'Bank Transfer',      icon: AccountBalanceRoundedIcon, color: '#0ea5e9' },
  { id: 'btc',          label: 'BTC — Settle Later', icon: BusinessRoundedIcon,       color: '#f7931a' },
  // HO Advance (2026-08-11) — extended from Restaurant (Tier 3, brain.md §45), a plain
  // deferred-payment tag same as BTC, not a real ledger.
  { id: 'hoadvance',    label: 'HO Advance',        icon: AccountBalanceWalletRoundedIcon, color: '#9333EA' },
  { id: 'room',         label: 'Post to Room',       icon: HotelRoundedIcon,          color: '#1565c0' },
];

const fmt = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);

export function generateBanquetBillHTML({ reservation, discountType, discountAmount, method, payment, settleNow, hotel, gstRegistered = false, billDate = null }) {
  // billDate (2026-08-13, agent.md) — when printing right after a Bill Date correction, the
  // caller passes the just-saved value (YYYY-MM-DD) so the printed invoice actually shows it —
  // reservation.billBusinessDate alone would still be the pre-save value in memory at print
  // time. Falls back to live "today" for a normal fresh settlement print, which has no saved
  // billBusinessDate yet — that IS today's date.
  const today = (billDate ? new Date(`${billDate}T00:00:00`) : new Date())
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const fmtDate = (v) => {
    if (!v) return '—';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const methodLabel = method === 'split' ? 'Split Payment' : (PAYMENT_METHODS.find((m) => m.id === method)?.label || method);
  const h = hotel || {};
  const invoiceNo = buildBanquetInvoiceNo(reservation, h);
  // Committed vs draft (2026-09-09) — "Print Final Bill" now draws and persists the real
  // billNumber via ensureBillNo() before payment is even collected (mirrors HotelBillingDialog's
  // "Print Final Bill"/ensureBillNo), so `reservation.billNumber` being present is itself proof
  // this print carries a real, final number — even while billStatus is still "unbilled". Also true
  // once billStatus reaches paid/settlement_pending (covers an already-committed OLD bill from
  // before this session's numbering fix, which legitimately has no billNumber and must keep
  // showing its already-issued reservationId-based number, session note: "must never change").
  const isCommitted = !!reservation.billNumber
    || reservation.billStatus === 'paid' || reservation.billStatus === 'settlement_pending';
  const { lineItems, taxableValue, cgstAmount, sgstAmount, netAmount, advanceAmount, balanceDue } =
    computeBanquetBillTotals(reservation, discountAmount, gstRegistered);

  // Printed "Balance ___" figure (fixed 2026-08-26) — `balanceDue` above is the PRE-payment
  // "amount owed before this payment" figure, correctly left untouched for the "Net Amount INR"
  // line. But the final "Balance Settled/Due" line below used to always print this same
  // pre-payment number even when settleNow is true, so a bill fully paid via Cash/Card/UPI/HO
  // Advance printed "Balance Settled ₹<full amount>" instead of ₹0 — same class of gap as the
  // 2026-08-24 balanceDue fixes (BanquetInvoice.jsx, HotelBillingDialog.jsx). Once settled,
  // whatever's genuinely still outstanding is: the full balanceDue for "Posted to Room" (still to
  // be collected at hotel checkout), only the BTC leg(s) of a split (HO Advance legs are already-
  // collected here, same convention as BanquetInvoice.jsx's btcDue), and ₹0 for every other single
  // method (Cash/Card/UPI/Cheque/Bank Transfer/HO Advance — all genuinely collected already).
  const splitBtcDue = method === 'split'
    ? (payment?.splitPayments || []).reduce((s, leg) => s + (leg.method === 'btc' ? (Number(leg.amount) || 0) : 0), 0)
    : 0;
  const printedBalance = !settleNow || method === 'room'
    ? balanceDue
    : method === 'split' ? splitBtcDue : 0;

  const itemRows = lineItems
    .map((item) => `<tr><td>${item.name}</td><td>${item.hsn}</td><td>${item.qty.toFixed(2)}</td><td>${formatINRPlainDecimal(item.rate)}</td><td>${formatINRPlainDecimal(item.value)}</td></tr>`)
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Banquet Invoice — ${reservation.reservationId}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,sans-serif; font-size:12px; color:#222; }
    .page { padding:12mm 15mm; }
    .header { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #16A34A; padding-bottom:10px; margin-bottom:10px; }
    .header-logo { max-height:80px; max-width:220px; object-fit:contain; }
    .header-logo.pos-left  { position:absolute; left:0; top:0; }
    .header-logo.pos-right { position:absolute; right:0; top:0; }
    .header-logo.pos-center{ display:block; margin:0 auto 6px; }
    .header h1 { font-size:18px; font-weight:bold; letter-spacing:1px; }
    .header p { font-size:11px; color:#444; margin-top:2px; }
    .inv-bar { background:#16A34A; color:#fff; text-align:center; font-weight:bold; font-size:13px; padding:5px; letter-spacing:1px; }
    .sec-hdr { background:#16A34A; color:#fff; padding:4px 10px; font-weight:bold; font-size:11px; margin-top:10px; }
    .grid { display:grid; grid-template-columns:1fr 1fr; border:1px solid #ccc; border-top:none; }
    .dc { padding:4px 10px; border-bottom:1px solid #eee; font-size:11px; display:flex; gap:6px; }
    .dc:nth-child(odd) { border-right:1px solid #eee; }
    .dc.full { grid-column: 1 / -1; }
    .lbl { font-weight:bold; min-width:140px; color:#555; }
    table.items { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
    table.items th { background:#f0f0f0; padding:5px 8px; text-align:left; border-bottom:1px solid #ccc; border-right:1px solid #eee; font-size:10.5px; }
    table.items td { padding:4px 8px; border-bottom:1px solid #eee; border-right:1px solid #eee; font-size:11px; }
    table.items th:last-child, table.items td:last-child { border-right:none; text-align:right; }
    .totals { border:1px solid #ccc; border-top:none; }
    .tr { display:flex; justify-content:space-between; padding:5px 12px; border-bottom:1px solid #eee; font-size:11px; }
    .tr.disc { color:#16a34a; }
    .tr.total { font-weight:bold; font-size:12px; background:#f0f4ff; padding:6px 12px; border-bottom:1px solid #eee; }
    .tr.paid { color:#16a34a; font-weight:600; }
    .tr.balance { font-weight:bold; font-size:13px; background:#fff3e0; padding:7px 12px; border-bottom:none; }
    .net-amount { display:flex; justify-content:space-between; align-items:center; background:#16A34A; color:#fff; padding:7px 12px; font-weight:bold; font-size:12.5px; margin-top:10px; }
    .words { padding:6px 10px; border:1px solid #ccc; border-top:none; font-size:11px; font-style:italic; }
    table.tax { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; margin-top:0; }
    table.tax th, table.tax td { padding:4px 8px; border:1px solid #eee; font-size:10.5px; text-align:center; }
    table.tax th { background:#f0f0f0; }
    .badge { display:inline-block; padding:3px 10px; border-radius:4px; font-size:11px; font-weight:bold; margin-top:6px; }
    .badge.paid { background:#dcfce7; color:#16a34a; border:1px solid #bbf7d0; }
    .badge.btc { background:#fff3e0; color:#f7931a; border:1px solid #fed7aa; }
    .badge.room { background:#e0f2fe; color:#1565c0; border:1px solid #93c5fd; }
    .footer { margin-top:36px; display:flex; justify-content:space-between; }
    .sig { text-align:center; width:150px; }
    .sig-line { border-top:1px solid #444; padding-top:5px; font-size:10px; color:#555; }
    /* GST E-Invoice (2026-08-23) — same convention as the Restaurant/Hotel A4 templates. */
    .einv-block { display:flex; align-items:center; gap:10px; border:1px solid #ccc; padding:8px 10px; margin-top:10px; }
    .einv-qr { width:70px; height:70px; flex-shrink:0; }
    .einv-details { font-size:9.5px; color:#333; line-height:1.6; word-break:break-all; }
    .einv-details .lbl { font-weight:bold; }
    @media print {
      body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      .page { padding:8mm 10mm; }
      @page { size:A4 portrait; margin:5mm; }
    }
  </style>
</head>
<body>
<div class="page">
  <div class="header">
    ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="header-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <h1>${(h.name || reservation.property || 'BANQUET').toUpperCase()}</h1>
    ${h.address || h.city ? `<p>${[h.address, h.city, h.pin].filter(Boolean).join(', ')}</p>` : ''}
    ${h.fssai ? `<p>FSSAI :- ${h.fssai}</p>` : ''}
    ${h.gstin ? `<p>GSTIN: ${h.gstin}</p>` : ''}
    ${h.stateName ? `<p>State Name : ${h.stateName}</p>` : ''}
    ${h.tel ? `<p>Tel: ${h.tel}</p>` : ''}
    ${h.email ? `<p>E-Mail : ${h.email}</p>` : ''}
  </div>

  <div class="inv-bar">${isCommitted ? 'TAX INVOICE' : 'PROFORMA — NOT A TAX INVOICE'}</div>

  <div class="sec-hdr">GUEST DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Res No. :</span><span>${reservation.reservationId || '—'}</span></div>
    <div class="dc"><span class="lbl">Invoice No. :</span><span>${isCommitted ? invoiceNo : 'Not yet issued'}</span></div>
    ${reservation.companyName ? `<div class="dc"><span class="lbl">Company Name :</span><span>${reservation.companyName}</span></div>` : ''}
    <div class="dc"><span class="lbl">Bill Date :</span><span>${today}</span></div>
    ${reservation.gstinUin ? `<div class="dc"><span class="lbl">Company GST No. :</span><span>${reservation.gstinUin}</span></div>` : ''}
    ${reservation.companyMobile ? `<div class="dc"><span class="lbl">Comp. Contact Details :</span><span>${reservation.companyMobile}</span></div>` : ''}
    ${reservation.address ? `<div class="dc full"><span class="lbl">Company Address :</span><span>${reservation.address}</span></div>` : ''}
    <div class="dc"><span class="lbl">Guest Name :</span><span>${reservation.guestName || '—'}</span></div>
    <div class="dc"><span class="lbl">Guest Contact Details :</span><span>${reservation.mobileNumber || '—'}</span></div>
    ${reservation.email || reservation.companyEmail ? `<div class="dc full"><span class="lbl">Email :</span><span>${reservation.email || reservation.companyEmail}</span></div>` : ''}
  </div>

  <div class="sec-hdr">FUNCTION DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Venue :</span><span>${reservation.functionRoom || '—'}</span></div>
    <div class="dc"><span class="lbl">Function Start Date :</span><span>${fmtDate(reservation.fromDate)}</span></div>
    <div class="dc"><span class="lbl">Event Type :</span><span>${reservation.eventType || '—'}</span></div>
    <div class="dc"><span class="lbl">Function End Date :</span><span>${fmtDate(reservation.toDate)}</span></div>
    <div class="dc"><span class="lbl">Guaranteed Pax :</span><span>${reservation.guaranteedGuests || 0}</span></div>
    <div class="dc"><span class="lbl">Expected Pax :</span><span>${reservation.expectedGuests || 0}</span></div>
  </div>

  <table class="items">
    <thead>
      <tr><th>Item Name</th><th>SAC/HSN No.</th><th>Qty</th><th>Rate</th><th>Value</th></tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>

  <div class="totals">
    ${discountAmount > 0
      ? `<div class="tr disc"><span>Discount (${discountType === 'percent' ? discountAmount + '%' : 'Flat'})</span><span>−${fmt(discountAmount)}</span></div>`
      : ''}
    <div class="tr"><span>Taxable Value</span><span>${fmt(taxableValue)}</span></div>
    ${gstRegistered ? `<div class="tr"><span>CGST @ ${GST_RATE_PERCENT}%</span><span>${fmt(cgstAmount)}</span></div><div class="tr"><span>SGST @ ${GST_RATE_PERCENT}%</span><span>${fmt(sgstAmount)}</span></div>` : ''}
    ${advanceAmount > 0 ? `<div class="tr paid"><span>Advance Paid${reservation.advancePaymentMethod ? ` (${reservation.advancePaymentMethod.toUpperCase()})` : ''}</span><span>−${fmt(advanceAmount)}</span></div>` : ''}
  </div>

  <div class="net-amount"><span>Net Amount INR</span><span>${fmt(balanceDue)}</span></div>
  <div class="words">Amount in Words : INR ${numberToWordsIndian(balanceDue)} Only</div>

  ${gstRegistered ? `
  <div class="sec-hdr">HSN/SAC SUMMARY</div>
  <table class="tax">
    <thead>
      <tr><th rowspan="2">HSN/SAC</th><th rowspan="2">Taxable Value</th><th colspan="2">CGST</th><th colspan="2">SGST/UTGST</th><th rowspan="2">Total Tax Amount</th></tr>
      <tr><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>${BANQUET_HSN_CODE}</td>
        <td>${formatINRPlainDecimal(taxableValue)}</td>
        <td>${GST_RATE_PERCENT}%</td><td>${formatINRPlainDecimal(cgstAmount)}</td>
        <td>${GST_RATE_PERCENT}%</td><td>${formatINRPlainDecimal(sgstAmount)}</td>
        <td>${formatINRPlainDecimal(cgstAmount + sgstAmount)}</td>
      </tr>
    </tbody>
  </table>` : ''}

  <div class="totals" style="margin-top:8px;">
    <div class="tr balance"><span>Balance ${method === 'room' ? 'Posted to Room' : settleNow ? 'Settled' : 'Due'}</span><span>${fmt(printedBalance)}</span></div>
  </div>

  ${method === 'room' ? `
  <div class="sec-hdr">POSTED TO ROOM</div>
  <div class="totals">
    <div class="tr"><span>Room No.</span><span>${payment.hotelRoomNumber || '—'}</span></div>
    <div class="tr"><span>Guest Name</span><span>${payment.hotelGuestName || '—'}</span></div>
    <div class="tr"><span>Collection Status</span><span style="color:#1565c0;font-weight:bold;">Collected at Hotel Checkout</span></div>
  </div>` : method === 'split' ? `
  <div class="sec-hdr">SPLIT PAYMENT DETAILS</div>
  <div class="totals">
    ${(payment.splitPayments || []).map((p) => {
      const legLabel = PAYMENT_METHODS.find((m) => m.id === p.method)?.label || p.method;
      return `<div class="tr"><span>${legLabel}</span><span>${fmt(p.amount)}</span></div>`;
    }).join('')}
  </div>` : method !== 'btc' ? `
  <div class="sec-hdr">PAYMENT DETAILS</div>
  <div class="totals">
    <div class="tr"><span>Payment Method</span><span>${methodLabel}</span></div>
    ${method === 'cheque' && payment.chequeNo ? `<div class="tr"><span>Cheque No</span><span>${payment.chequeNo}</span></div>` : ''}
    ${method === 'cheque' && payment.chequeDate ? `<div class="tr"><span>Cheque Date</span><span>${fmtDate(payment.chequeDate)}</span></div>` : ''}
    ${method === 'cheque' && payment.bankName ? `<div class="tr"><span>Bank Name</span><span>${payment.bankName}</span></div>` : ''}
    ${method === 'card' && payment.cardNo ? `<div class="tr"><span>Card No</span><span>${payment.cardNo}</span></div>` : ''}
    ${method === 'card' && payment.cardUtrId ? `<div class="tr"><span>UTR ID</span><span>${payment.cardUtrId}</span></div>` : ''}
    ${method === 'upi' && payment.upiApp ? `<div class="tr"><span>Payment App</span><span>${payment.upiApp}</span></div>` : ''}
    ${method === 'upi' && payment.upiTransactionId ? `<div class="tr"><span>Transaction ID</span><span>${payment.upiTransactionId}</span></div>` : ''}
    ${method === 'banktransfer' && payment.bankTransferBankName ? `<div class="tr"><span>Bank Name</span><span>${payment.bankTransferBankName}</span></div>` : ''}
    ${method === 'banktransfer' && payment.bankTransferUtrId ? `<div class="tr"><span>UTR ID</span><span>${payment.bankTransferUtrId}</span></div>` : ''}
  </div>` : `
  <div class="sec-hdr">BTC DETAILS</div>
  <div class="totals">
    ${payment.btcCompanyName ? `<div class="tr"><span>Company</span><span>${payment.btcCompanyName}</span></div>` : ''}
    ${payment.btcPhone ? `<div class="tr"><span>Contact</span><span>${payment.btcPhone}</span></div>` : ''}
    <div class="tr"><span>Settlement Status</span><span style="color:#f7931a;font-weight:bold;">Pending</span></div>
  </div>`}

  <div style="text-align:center;margin-top:6px;">
    <span class="badge ${method === 'btc' || method === 'hoadvance' ? 'btc' : method === 'room' ? 'room' : settleNow ? 'paid' : 'btc'}">${
      method === 'btc' || method === 'hoadvance' ? 'SETTLEMENT PENDING'
      : method === 'room' ? 'POSTED TO ROOM'
      // "PAID" must never print before payment is actually collected (fixed 2026-09-09) — this
      // badge used to say "PAID — <method>" unconditionally, even on "Print Final Bill"'s
      // before-payment print (settleNow:false). A method may also not be chosen yet at Final Bill
      // print time (no default anymore), hence the blank-method fallback.
      : settleNow ? 'PAID — ' + methodLabel.toUpperCase()
      : method ? 'DUE — ' + methodLabel.toUpperCase() : 'PAYMENT PENDING'
    }</span>
  </div>

  ${reservation.einvoiceStatus === 'generated' ? `
  <div class="einv-block">
    <img src="${reservation.einvoiceQrImage}" alt="e-invoice QR" class="einv-qr" />
    <div class="einv-details">
      <div><span class="lbl">IRN:</span> ${reservation.irn}</div>
      <div><span class="lbl">Ack No:</span> ${reservation.einvoiceAckNo} &nbsp; <span class="lbl">Ack Date:</span> ${reservation.einvoiceAckDate}</div>
    </div>
  </div>` : ''}

  <div class="footer">
    <div class="sig"><div class="sig-line">Cashier Signature</div></div>
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
  </div>
</div>
</body>
</html>`;
}

// resettleMode (2026-08-12, points 6/7/8) — distinct from settlementMode (which only means
// "collecting a previously-deferred BTC/HO-Advance bill", billStatus 'settlement_pending').
// resettleMode means "correcting an already-fully-PAID bill" — a genuinely different case that
// this dialog previously had NO way to distinguish from a fresh, never-billed reservation (both
// had settlementMode=false), which caused the default-payment-method and BTC/HO-Advance gating
// bugs described at each usage below.
// fullEditMode (Sinclairs point 14) - "Edit Bill" on an already-billed reservation (paid or BTC
// settlement-pending): Hall Charges, Rate per Pax, Guests, every existing Additional Charge (edit /
// remove), Service Items, Extra Charges, Discount and Payment are all editable, and the bill totals
// are recalculated by the SAME formulas this dialog already uses for a fresh bill (see the derived
// totals below) - nothing here has its own maths. Saved through the same patchBanquetBill. Never
// offered once an e-invoice exists (isLockedByEinvoice) or, for a non-Company-Admin, once the Final
// Bill is printed - BanquetInvoice.jsx hides the action, the server enforces both independently.
export default function BanquetMakeBillDialog({ open, onClose, reservation, settlementMode = false, resettleMode = false, fullEditMode = false }) {
  const dispatch = useDispatch();
  const { printConfig, modules, user } = useAuth();
  const gstRegistered = !!(printConfig?.gstRegistered);
  const hasHotelModule = Array.isArray(modules) && modules.includes('hotel');
  // Bill Date correction (2026-08-12) — only meaningful/offered when CORRECTING an already-billed
  // reservation (unlike Restaurant/Hotel, this one dialog is reused for both the first bill and
  // later corrections — see banquetController.patchBanquetBill's wasAlreadyPaid guard). Role
  // gating mirrors Restaurant/Hotel's canEditBilling convention exactly, since this endpoint's own
  // route guard (checkAccess([], {permissionKey:"banquet"})) is looser than their explicit
  // SUPER_ADMIN+MANAGER tier — server-side enforces the same tier for this field specifically.
  const isBillCorrection = reservation?.billStatus === 'paid' || reservation?.billStatus === 'settlement_pending';
  const canEditBillDate = ['super admin', 'super-admin', 'admin', 'manager'].includes(normalizeRole(user?.role));
  // Security Access point 5 (agent.md, 2026-08-28) — once a GST e-invoice has been filed for this
  // reservation's bill, no further correction is allowed (mirrors banquetController.patchBanquetBill's
  // server-side guard). Can only ever be true on a correction, never a fresh, never-billed
  // reservation. Cancel E-Invoice (BanquetInvoice.jsx) remains the only path forward.
  const isLockedByEinvoice = isBillCorrection && reservation?.einvoiceStatus === 'generated';

  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date,
  // not the browser's local/UTC clock. See the paymentDate useState below.
  const businessDateToday = useSelector((s) => s.businessDate.date);

  // ── All state up front (hooks must not be after conditional returns) ──────────
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [discountOpen, setDiscountOpen] = useState(false);

  // No default method (2026-09-09, explicit request) — Cash was pre-selected/checkmarked the
  // instant the dialog opened, before staff had chosen anything; must be a deliberate pick every
  // time, same as the blank-start convention resettleMode already uses below (Point 8's fix).
  const [method, setMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — same field/reasoning as Hotel/Restaurant's identical
  // addition. Hidden for btc/hoadvance/room (nothing collected now — see isDeferredBanquetMethod).
  const [paymentDate, setPaymentDate] = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [cashReceived, setCashReceived] = useState('');
  const [cardNo, setCardNo] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState(null);
  const [bankName, setBankName] = useState('');
  const [btcCompanyName, setBtcCompanyName] = useState('');
  const [btcPhone, setBtcPhone] = useState('');
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId, setBankTransferUtrId] = useState('');
  // UPI / Card detail capture (2026-07-16) — optional. Card No. already existed (cardNo above);
  // cardUtrId is new. UPI gets two new optional fields, unlike Bank Transfer's required pair.
  const [cardUtrId, setCardUtrId] = useState('');
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [upiApp, setUpiApp] = useState('');

  // Split Payment (2026-08-11) — built from scratch, modeled on Hotel's split-leg pattern
  // (HotelBillingDialog.jsx): per-leg method + amount + conditional reference-detail fields, a
  // live remaining-amount box, and a balance-gated Confirm. `billPaymentMethod` stays 'split'
  // regardless of leg composition (matches Hotel §45.8/Restaurant precedent — status is 'paid'
  // even with an embedded BTC/HO Advance leg; that leg's deferred-ness is informational only,
  // same accepted limitation documented there).
  const emptySplitLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '', chequeNo: '', chequeDate: '', chequeBankName: '' });
  const [isSplit, setIsSplit] = useState(false);
  const [splitPayments, setSplitPayments] = useState([emptySplitLeg('cash'), emptySplitLeg('card')]);
  // Print 2 copies (2026-09-10, agent.md) — same convention as Restaurant/Hotel bill printouts.
  const [printTwoCopies, setPrintTwoCopies] = useState(false);
  const updateSplitLeg = (idx, field, value) =>
    setSplitPayments((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));

  // ── Post to Room ──
  const [selectedRoom,   setSelectedRoom]   = useState(null);
  const [checkedInRooms, setCheckedInRooms] = useState([]);
  const [loadingRooms,   setLoadingRooms]   = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Real invoice number, drawn once (2026-09-09, explicit request — mirrors HotelBillingDialog's
  // billNo/ensureBillNo exactly). "Print Final Bill" below draws this the first time it's clicked
  // for a fresh reservation and persists it via markBanquetBillPrintedEntry; Confirm & Print later
  // reuses the SAME number (patchBanquetBill's `if (!reservation.billNumber)` guard skips
  // re-drawing once it's set) — never two different numbers for one bill.
  const [billNo, setBillNo] = useState('');

  const [billGuests, setBillGuests] = useState(0);
  const [billServiceItems, setBillServiceItems] = useState([]);
  const [billExtraCharges, setBillExtraCharges] = useState([]);
  // Full Edit only - editable copies of the reservation's own money inputs.
  const [editHallCharges, setEditHallCharges] = useState('');
  const [editRatePerPax, setEditRatePerPax] = useState('');
  const [editAdditional, setEditAdditional] = useState([]);
  const [functionUpdatesOpen, setFunctionUpdatesOpen] = useState(true);
  const [billDate, setBillDate] = useState('');
  // Bill Date change reason (2026-08-13, agent.md) — mandatory only when billDate is actually
  // being changed from what it was when the dialog opened, mirrors Restaurant/Hotel's identical
  // gate.
  const [originalBillDate, setOriginalBillDate] = useState('');
  const [billDateReason,   setBillDateReason]   = useState('');
  // "Update Bill Date Only" (2026-08-13, agent.md) — lets a manager correct just the Bill Date
  // on a Settlement Pending (BTC/HO Advance) bill without walking through payment collection,
  // since nothing has actually been paid yet — see the toggle + handleConfirmDateOnly below.
  const [dateOnlyMode, setDateOnlyMode] = useState(false);

  useEffect(() => {
    if (open && reservation) {
      // Resume support (brain.md §27): if "Print" was already clicked for this reservation
      // (reservation.billPrinted, set by markBanquetBillPrinted) before the dialog was closed
      // without confirming, pre-fill everything from that snapshot instead of the fresh defaults
      // below — same convention as restaurant/hotel's billDraft.
      // Full Edit starts from the SAVED bill, never from a Print-Final-Bill resume draft.
      const draft = (reservation.billPrinted && !fullEditMode) ? reservation.billDraft : null;
      // Resume the real invoice number too (2026-09-09) — reservation.billNumber is the single
      // source of truth once drawn (by a prior Print Final Bill or Confirm & Print), so reopening
      // this dialog for the same reservation must never draw a second one.
      setBillNo(reservation.billNumber || '');
      setBillGuests(draft ? draft.billGuests : (Number(reservation.guaranteedGuests) || 0));
      setBillServiceItems(
        draft?.billServiceItems?.length
          ? draft.billServiceItems
          : (reservation.serviceItems || []).map((s) => ({ name: s, amount: '' }))
      );
      setBillExtraCharges(draft?.billExtraCharges || []);
      setEditHallCharges(String(Number(reservation.hallCharges) || 0));
      setEditRatePerPax(String(Number(reservation.ratePerPax) || 0));
      setEditAdditional((reservation.additionalCharges || []).map((c) => ({ name: c.name || '', amount: String(c.amount ?? '') })));
      setDiscountType(draft?.discType || 'percent');
      setDiscountValue('');
      setAppliedDiscount(draft?.discValue > 0 ? { type: draft.discType || 'percent', value: draft.discValue } : null);
      // Full Edit keeps the discount the bill was saved with (as a flat amount - only the computed
      // amount is stored, not the original percent); staff can Remove / re-apply it below.
      if (fullEditMode && Number(reservation.billDiscountAmount) > 0) {
        setAppliedDiscount({ type: 'flat', value: Number(reservation.billDiscountAmount) });
      }

      // Re-settlement prefill (2026-08-13) — pre-fill from the bill's OWN already-saved payment
      // method/details instead of leaving the picker blank (the previous "point 8" fix). That
      // fix was to stop an accidental silent "cash" default; blanking it entirely then forced
      // staff to re-pick/re-enter payment info that hadn't actually changed, even for a
      // date-only correction. A 'split' bill can't be represented by the single `method` picker,
      // so it's reconstructed into isSplit + splitPayments instead.
      if (!draft && resettleMode) {
        if (reservation.billPaymentMethod === 'split' && Array.isArray(reservation.billSplitPayments) && reservation.billSplitPayments.length >= 2) {
          setIsSplit(true);
          setSplitPayments(reservation.billSplitPayments.map((p) => ({
            ...emptySplitLeg(p.method || 'cash'),
            ...p,
            amount: p.amount != null ? String(p.amount) : '',
            chequeDate: p.chequeDate ? String(p.chequeDate).slice(0, 10) : '',
          })));
          setMethod('cash');
        } else {
          setIsSplit(false);
          setSplitPayments([emptySplitLeg('cash'), emptySplitLeg('card')]);
          const savedMethod = reservation.billPaymentMethod || '';
          setMethod(savedMethod);
          setCashReceived(savedMethod === 'cash' ? String(reservation.billFinalAmount || '') : '');
          setCardNo(reservation.billCardNo || '');
          setCardUtrId(reservation.billCardUtr || '');
          setChequeNo(reservation.billChequeNo || '');
          setChequeDate(reservation.billChequeDate ? dayjs(reservation.billChequeDate) : null);
          setBankName(reservation.billBankName || '');
          setBankTransferBankName(reservation.billBankTransferBankName || '');
          setBankTransferUtrId(reservation.billBankTransferUtr || '');
          setUpiTransactionId(reservation.billUpiTransactionId || '');
          setUpiApp(reservation.billUpiApp || '');
        }
      } else {
        // No default method (2026-09-09, explicit request) — a fresh bill used to silently
        // default to 'cash' the instant the dialog opened, showing it pre-checked before staff
        // had picked anything. Only a genuine resume draft (staff already clicked Print once for
        // this bill) prefills a method now; otherwise the picker starts blank, same as resettleMode.
        setIsSplit(false);
        setSplitPayments([emptySplitLeg('cash'), emptySplitLeg('card')]);
        setMethod(draft?.method || '');
      }

      // BTC Company/Phone auto-fill (2026-09-12, agent.md) — mirrors HotelBillingDialog's
      // 2026-09-10 fix: the reservation already captured Company Name/Mobile (and GSTIN, shown
      // separately on the invoice from reservation.gstinUin regardless of payment method) at
      // booking time, so re-typing it again just to pick BTC was pure friction. Re-settling an
      // already-BTC bill restores its own saved billBtcCompanyName/billBtcPhone (may differ from
      // the reservation if staff corrected it at billing time); a fresh bill falls back to the
      // reservation's own company details. Still fully editable either way — this only changes
      // the starting value.
      setBtcCompanyName(reservation.billBtcCompanyName || reservation.companyName || '');
      setBtcPhone(reservation.billBtcPhone || reservation.companyMobile || reservation.mobileNumber || '');

      setDateOnlyMode(false);
      // Falls back to today when there's nothing to correct yet (a fresh, not-yet-billed
      // reservation) — harmless since it's only ever sent when isBillCorrection is also true.
      const initialBillDate = reservation.billBusinessDate || new Date().toLocaleDateString('en-CA');
      setBillDate(initialBillDate);
      setOriginalBillDate(initialBillDate);
      setBillDateReason('');
    }
  }, [open, reservation?.id, resettleMode, fullEditMode]);

  // Fetch checked-in hotel rooms when Post to Room is selected — same source/shape as
  // ProcessPaymentDialog's restaurant Post to Room picker (client/src/api/hotel.js).
  useEffect(() => {
    if (method !== 'room') { setSelectedRoom(null); return; }
    setLoadingRooms(true);
    fetchCheckedInBookings()
      .then(setCheckedInRooms)
      .catch(() => setCheckedInRooms([]))
      .finally(() => setLoadingRooms(false));
  }, [method]);

  // ── Derived totals (billGuests + billExtraCharges + billServiceItems reflect function-time changes) ──
  const hallAmount = fullEditMode ? (Number(editHallCharges) || 0) : (Number(reservation?.hallCharges) || 0);
  const effRatePerPax = fullEditMode ? (Number(editRatePerPax) || 0) : (Number(reservation?.ratePerPax) || 0);
  const paxAmount = billGuests * effRatePerPax;
  // The reservation's already-billed additional charges - editable/removable in Full Edit, read-only
  // (add-only via the sections below) everywhere else.
  const baseAdditional = fullEditMode
    ? editAdditional.filter((c) => String(c.name || '').trim()).map((c) => ({ name: String(c.name).trim(), amount: Number(c.amount) || 0 }))
    : (reservation?.additionalCharges || []);
  const existingAdditionalTotal = baseAdditional.reduce(
    (sum, c) => sum + (Number(c.amount) || 0), 0
  );
  const newAdditionalTotal = billExtraCharges.reduce(
    (sum, c) => sum + (Number(c.amount) || 0), 0
  );
  const serviceItemsTotal = billServiceItems.reduce(
    (sum, s) => sum + (Number(s.amount) || 0), 0
  );
  const grossTotal = hallAmount + paxAmount + existingAdditionalTotal + newAdditionalTotal + serviceItemsTotal;
  const advanceAmount = Number(reservation?.advanceAmount) || 0;

  const discountAmount = useMemo(() => {
    if (!appliedDiscount) return 0;
    if (appliedDiscount.type === 'percent')
      return Math.round(grossTotal * Math.min(appliedDiscount.value, 100) / 100 * 100) / 100;
    return Math.min(Number(appliedDiscount.value), grossTotal);
  }, [appliedDiscount, grossTotal]);

  const netTotal = Math.max(0, grossTotal - discountAmount);
  const taxableValue = netTotal;
  const cgstAmount = gstRegistered ? Math.round(taxableValue * (GST_RATE_PERCENT / 100) * 100) / 100 : 0;
  const sgstAmount = cgstAmount;
  const netAmount = taxableValue + cgstAmount + sgstAmount;
  const balanceDue = Math.max(0, netAmount - advanceAmount);
  const cashChange = (parseFloat(cashReceived) || 0) - balanceDue;

  // Merged reservation for print — includes function-time updates
  const mergedAdditionalCharges = [
    ...baseAdditional,
    ...billServiceItems.filter((s) => s.name.trim() && Number(s.amount) > 0).map((s) => ({ name: s.name.trim(), amount: Number(s.amount) })),
    ...billExtraCharges.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), amount: Number(c.amount) || 0 }))
  ];
  const updatedReservation = reservation ? {
    ...reservation,
    guaranteedGuests: billGuests,
    ...(fullEditMode ? { hallCharges: hallAmount, ratePerPax: effRatePerPax } : {}),
    serviceItems: billServiceItems.filter((s) => s.name.trim()).map((s) => s.name.trim()),
    additionalCharges: mergedAdditionalCharges
  } : null;

  const isBtc = !isSplit && method === 'btc';
  // Deferred payment (2026-08-11, HO Advance carve-out removed 2026-08-26) — only BTC defers as
  // settlement_pending via the "Settle Later" button. HO Advance is a payment MODE, same tier as
  // Cash/Card/UPI (agent.md, explicit user confirmation) — money already collected at billing
  // time, not a future promise — so it always takes the normal "Confirm & Print" path straight to
  // billStatus:'paid', in both fresh-bill and resettleMode, matching Restaurant's own established
  // "HO Advance falls through to the same generic validity as Cash/Card/UPI" convention
  // ([[2026-08-10 hoadvance-simplify]]) and the server's own documented invariant
  // (banquetController.js patchBanquetBill: "a whole-bill HO Advance ... stays 'paid'"). Never true
  // in split mode either — a split payment's status stays 'paid' regardless of leg composition
  // (§45.8/Stage G convention), so isSplit always takes the normal "Confirm & Print" path below.
  // BTC remains deferred even during resettleMode (2026-08-13, agent.md, explicit request):
  // picking BTC to correct an already-paid bill means "this was never actually collected," so it
  // must flip billStatus back to settlement_pending — the server enforces this same invariant
  // independently (patchBanquetBill's billPaymentMethod==="btc" guard).
  const isDeferred = isBtc;
  const isPostToRoom = !isSplit && method === 'room';
  // BTC and HO Advance defer payment on a fresh Make Bill pass; Post to Room defers COLLECTION
  // (not the bill's own paid status) so it's excluded only from settlementMode (collecting an
  // already-deferred bill must be real money now), not from resettleMode. HO Advance added
  // 2026-08-11. BTC is now offered as a whole-bill correction target during resettleMode too
  // (2026-08-13) — selecting it flips the bill back to Settlement Pending via isDeferred above.
  const methods = settlementMode
    ? PAYMENT_METHODS.filter((m) => !['btc', 'hoadvance', 'room'].includes(m.id))
    : PAYMENT_METHODS.filter((m) => m.id !== 'room' || hasHotelModule);

  // Split Payment totals/validation (2026-08-11) — same shape as Hotel's split-leg validation
  // (HotelBillingDialog.jsx, §45.8): balance must reconcile within ₹1, Bank Transfer/Cheque legs
  // need their reference pair, a BTC leg needs the same whole-bill company/phone fields (reused,
  // not per-leg — one pair per bill). HO Advance needs nothing extra.
  const splitTotal = splitPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const splitRemaining = balanceDue - splitTotal;
  const hasSplitBtcLeg = isSplit && splitPayments.some((p) => p.method === 'btc');
  const splitBankLegsValid = splitPayments
    .filter((p) => p.method === 'banktransfer')
    .every((p) => p.bankName?.trim() && p.utrId?.trim());
  const splitChequeLegsValid = splitPayments
    .filter((p) => p.method === 'cheque')
    .every((p) => p.chequeNo?.trim() && p.chequeDate && p.chequeBankName?.trim());
  // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
  // Transfer's always-required fields above, applied to both whole-bill and split legs.
  const splitCardLegsValid = !printConfig?.cardUpiDetailsMandatory || splitPayments
    .filter((p) => p.method === 'card')
    .every((p) => p.cardNo?.trim());
  const splitUpiLegsValid = !printConfig?.cardUpiDetailsMandatory || splitPayments
    .filter((p) => p.method === 'upi')
    .every((p) => p.upiTransactionId?.trim());

  const canConfirm = isSplit
    ? Math.abs(splitRemaining) < 1 && splitBankLegsValid && splitChequeLegsValid && splitCardLegsValid && splitUpiLegsValid
      && (!hasSplitBtcLeg || btcCompanyName.trim() !== '' || btcPhone.trim() !== '')
    : (() => {
        // Point 8 fix — a blank method (resettleMode's new no-default-selection start state)
        // must block Confirm, not silently fall through to the catch-all `true` below.
        if (!method) return false;
        if (isBtc) return btcCompanyName.trim() !== '' || btcPhone.trim() !== '';
        if (isPostToRoom) return !!selectedRoom;
        if (method === 'cash') return (parseFloat(cashReceived) || 0) >= balanceDue;
        if (method === 'cheque') return chequeNo.trim() !== '';
        if (method === 'banktransfer') return bankTransferBankName.trim() !== '' && bankTransferUtrId.trim() !== '';
        if (method === 'card') return !printConfig?.cardUpiDetailsMandatory || cardNo.trim() !== '';
        if (method === 'upi') return !printConfig?.cardUpiDetailsMandatory || upiTransactionId.trim() !== '';
        return true;
      })();

  const handleApplyDiscount = () => {
    const val = parseFloat(discountValue);
    if (!val || val <= 0) return;
    if (discountType === 'percent' && val > 100) return;
    setAppliedDiscount({ type: discountType, value: val });
    setDiscountValue('');
  };

  const buildPayload = (billStatus) => ({
    billStatus,
    // Only sent when actually correcting an existing bill and the user has the role to do so —
    // server re-validates both independently (patchBanquetBill), this just avoids sending a
    // meaningless date on a fresh first-time bill.
    ...(isBillCorrection && canEditBillDate && billDate && {
      billDate,
      ...(billDate !== originalBillDate && { billDateChangeReason: billDateReason.trim() }),
    }),
    billPaymentMethod: isSplit ? 'split' : method,
    // Split Payment (2026-08-11) — only sent when isSplit; server stores/validates it, see
    // patchBanquetBill (banquetController.js).
    billSplitPayments: isSplit
      ? splitPayments.filter((p) => (parseFloat(p.amount) || 0) > 0).map((p) => ({
          method: p.method, amount: parseFloat(p.amount) || 0,
          bankName: p.bankName, utrId: p.utrId,
          upiTransactionId: p.upiTransactionId, upiApp: p.upiApp,
          cardNo: p.cardNo, cardUtrId: p.cardUtrId,
          chequeNo: p.chequeNo, chequeDate: p.chequeDate, chequeBankName: p.chequeBankName,
        }))
      : [],
    billDiscountType: appliedDiscount?.type || 'flat',
    billDiscountAmount: discountAmount,
    billFinalAmount: balanceDue,
    // GST/hall-charge breakdown (2026-08-10) — same figures already computed above for the
    // printed invoice, now also saved so Day End Report can show Banquet's real GST and split
    // Hall Charge out under Other Sales instead of lumping it into the Banquet/F&B row.
    billGrossAmount: grossTotal,
    billTaxableValue: taxableValue,
    billCgstAmount: cgstAmount,
    billSgstAmount: sgstAmount,
    billHallChargeAmount: hallAmount,
    billChequeNo: chequeNo,
    billChequeDate: chequeDate ? chequeDate.toISOString() : null,
    billBankName: bankName,
    billCardNo: cardNo,
    billBtcCompanyName: btcCompanyName,
    billBtcPhone: btcPhone,
    billBankTransferBankName: bankTransferBankName,
    billBankTransferUtr: bankTransferUtrId,
    billCardUtr: cardUtrId,
    billUpiTransactionId: upiTransactionId,
    billUpiApp: upiApp,
    billHotelBookingId:  isPostToRoom ? (selectedRoom?.bookingId || selectedRoom?._id || '') : '',
    billHotelRoomNumber: isPostToRoom ? (selectedRoom?.room?.roomNumber || '') : '',
    billHotelGuestName:  isPostToRoom ? (selectedRoom?.guestName || '') : '',
    guaranteedGuests: billGuests,
    // Full Edit only - the server updates the reservation's own hall charge / rate per pax so the
    // saved figures, the printed bill and Day End all read the same inputs.
    ...(fullEditMode ? { hallCharges: hallAmount, ratePerPax: effRatePerPax } : {}),
    serviceItems: billServiceItems.filter((s) => s.name.trim()).map((s) => s.name.trim()),
    additionalCharges: mergedAdditionalCharges,
    // Payment Date (agent.md, 2026-10-22) — omitted for BTC/Post-to-Room (nothing collected now),
    // same absent-not-null convention as Hotel/Restaurant's identical field.
    ...((!isSplit && (isBtc || isPostToRoom)) ? {} : { paymentDate }),
  });

  // Draw the real invoice number right here — mirrors HotelBillingDialog's ensureBillNo() exactly.
  // Memoized in `billNo` state (and reservation.billNumber once persisted) so it's only ever drawn
  // once per reservation, regardless of how many times "Print Final Bill" is clicked or the dialog
  // is closed/reopened.
  const ensureBillNo = async () => {
    if (billNo) return billNo;
    if (reservation?.billNumber) { setBillNo(reservation.billNumber); return reservation.billNumber; }
    try {
      const no = await getNextBanquetBillNo();
      setBillNo(no);
      return no;
    } catch {
      return '';
    }
  };

  const handleConfirm = async (billStatus) => {
    if (!reservation?.id) return;
    if (isLockedByEinvoice) {
      setError('An e-invoice has already been generated for this bill — it can no longer be edited. Cancel the e-invoice first.');
      return;
    }
    if (isBillCorrection && canEditBillDate && billDate !== originalBillDate && !billDateReason.trim()) {
      setError('A reason is required when changing the Bill Date');
      return;
    }
    setSaving(true);
    setError('');
    try {
      // Capture the server's response (2026-09-09 fix) — it carries the freshly-assigned
      // sequential billNumber (banquetController.nextBanquetBillNo). Printing from the stale
      // `updatedReservation` closure instead (pre-save, billNumber always empty) silently fell
      // back to buildBanquetInvoiceNo's old reservationId-digit method on every single printed
      // bill, defeating the whole point of the dedicated counter — the number on the actual
      // printed/GST invoice never matched the real sequential one, even though the DB counter
      // itself was advancing correctly.
      const saved = await dispatch(patchBanquetBillEntry({ id: reservation.id, payload: buildPayload(billStatus) })).unwrap();
      if (billStatus === 'paid') {
        const w = window.open('', '_blank', 'width=900,height=700');
        if (w) {
          let html = generateBanquetBillHTML({
            reservation: saved,
            discountType: appliedDiscount?.type || 'flat',
            discountAmount,
            method: isSplit ? 'split' : method,
            payment: {
              chequeNo, chequeDate: chequeDate?.toDate?.() || chequeDate, bankName, cardNo, btcCompanyName, btcPhone,
              bankTransferBankName, bankTransferUtrId,
              cardUtrId, upiTransactionId, upiApp,
              hotelRoomNumber: selectedRoom?.room?.roomNumber || '',
              hotelGuestName:  selectedRoom?.guestName || '',
              splitPayments: isSplit ? splitPayments.filter((p) => (parseFloat(p.amount) || 0) > 0) : [],
            },
            settleNow: true,
            hotel: printConfig,
            gstRegistered,
            billDate: isBillCorrection && canEditBillDate ? billDate : null,
          });
          // Print 2 copies (2026-09-10, agent.md) — same as the "Print Final Bill" path above.
          if (printTwoCopies) html = duplicateBodyForTwoCopies(html);
          w.document.write(html);
          w.document.close();
          w.focus();
          w.print();
        }
      }
      handleClose();
    } catch (err) {
      setError(err?.message || 'Unable to save bill. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Date-only save (2026-08-13) — used by the "Update Bill Date Only" toggle on a Settlement
  // Pending bill. Deliberately built from the RAW `reservation` bill* fields (not the client
  // state above, which the payment section may never have touched in this mode) so nothing
  // about the deferred payment is altered — only billDate/billDateChangeReason change, and
  // billStatus is resent unchanged (stays 'settlement_pending').
  const buildDateOnlyPayload = () => ({
    billStatus: reservation.billStatus,
    billDate,
    billDateChangeReason: billDateReason.trim(),
    billPaymentMethod: reservation.billPaymentMethod || 'cash',
    billSplitPayments: reservation.billSplitPayments || [],
    billDiscountType: reservation.billDiscountType || 'flat',
    billDiscountAmount: reservation.billDiscountAmount || 0,
    billFinalAmount: reservation.billFinalAmount || 0,
    billGrossAmount: reservation.billGrossAmount || 0,
    billTaxableValue: reservation.billTaxableValue || 0,
    billCgstAmount: reservation.billCgstAmount || 0,
    billSgstAmount: reservation.billSgstAmount || 0,
    billHallChargeAmount: reservation.billHallChargeAmount || 0,
    billChequeNo: reservation.billChequeNo || '',
    billChequeDate: reservation.billChequeDate || null,
    billBankName: reservation.billBankName || '',
    billCardNo: reservation.billCardNo || '',
    billBtcCompanyName: reservation.billBtcCompanyName || '',
    billBtcPhone: reservation.billBtcPhone || '',
    billBankTransferBankName: reservation.billBankTransferBankName || '',
    billBankTransferUtr: reservation.billBankTransferUtr || '',
    billCardUtr: reservation.billCardUtr || '',
    billUpiTransactionId: reservation.billUpiTransactionId || '',
    billUpiApp: reservation.billUpiApp || '',
    billHotelBookingId: reservation.billHotelBookingId || '',
    billHotelRoomNumber: reservation.billHotelRoomNumber || '',
    billHotelGuestName: reservation.billHotelGuestName || '',
    guaranteedGuests: reservation.guaranteedGuests,
    serviceItems: reservation.serviceItems || [],
    additionalCharges: reservation.additionalCharges || [],
  });

  const handleConfirmDateOnly = async () => {
    if (!reservation?.id) return;
    if (isLockedByEinvoice) {
      setError('An e-invoice has already been generated for this bill — it can no longer be edited. Cancel the e-invoice first.');
      return;
    }
    if (!billDateReason.trim()) {
      setError('A reason is required when changing the Bill Date');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await dispatch(patchBanquetBillEntry({ id: reservation.id, payload: buildDateOnlyPayload() })).unwrap();
      handleClose();
    } catch (err) {
      setError(err?.message || 'Unable to save bill date. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setBillNo('');
    setDiscountType('percent');
    setDiscountValue('');
    setAppliedDiscount(null);
    setDiscountOpen(false);
    setMethod('');
    setCashReceived('');
    setCardNo('');
    setCardUtrId('');
    setChequeNo('');
    setChequeDate(null);
    setBankName('');
    setBtcCompanyName('');
    setBtcPhone('');
    setBankTransferBankName('');
    setBankTransferUtrId('');
    setUpiTransactionId('');
    setUpiApp('');
    setIsSplit(false);
    setSplitPayments([emptySplitLeg('cash'), emptySplitLeg('card')]);
    setSelectedRoom(null);
    setCheckedInRooms([]);
    setSaving(false);
    setError('');
    setBillGuests(0);
    setBillServiceItems([]);
    setBillExtraCharges([]);
    setFunctionUpdatesOpen(true);
    setDateOnlyMode(false);
    onClose();
  };

  if (!reservation) return null;

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
    <Dialog
      open={open}
      onClose={saving ? undefined : handleClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: 4, maxHeight: '95vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' } }}
    >
      {/* Header */}
      <Box sx={{ px: 3, py: 2.5, background: 'linear-gradient(135deg, #0f2b5b 0%, #1e4080 100%)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box sx={{ width: 44, height: 44, borderRadius: 3, flexShrink: 0, bgcolor: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ReceiptLongRoundedIcon sx={{ color: '#fff' }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h4" fontWeight={800} sx={{ color: '#fff', lineHeight: 1.2 }}>
            {fullEditMode ? 'Edit Bill' : settlementMode ? 'Settle Payment' : resettleMode ? 'Re-settle Bill' : 'Make Bill'}
          </Typography>
          <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>
            {reservation.reservationId} · {reservation.guestName}
          </Typography>
        </Box>
        <IconButton onClick={handleClose} disabled={saving} size="small" sx={{ color: 'rgba(255,255,255,0.6)', '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.1)' } }}>
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Box>

      <DialogContent sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
        <Stack spacing={2.5}>

          {/* Security Access point 5 (agent.md, 2026-08-28) — a filed e-invoice freezes this bill;
              the form below still renders (read-only isn't worth the complexity for a dialog this
              size) but handleConfirm/handleConfirmDateOnly both refuse to save while this is true. */}
          {isLockedByEinvoice && (
            <Alert severity="warning" sx={{ borderRadius: 2.5 }}>
              An e-invoice has already been generated for this bill — it can no longer be edited. Cancel the e-invoice first.
            </Alert>
          )}

          {/* ── "Update Bill Date Only" toggle (2026-08-13) — only offered for a Settlement
              Pending bill (settlementMode), since nothing has actually been paid yet: correcting
              the date shouldn't force staff through the whole payment-collection flow. Not
              offered for an already-PAID bill (resettleMode) — there the payment picker below
              instead prefills from the bill's own saved method (see the useEffect above), so
              Confirm already works without re-picking anything. ── */}
          {settlementMode && isBillCorrection && canEditBillDate && (
            <Stack direction="row" alignItems="center" justifyContent="space-between"
              sx={{ p: 1.25, borderRadius: 2.5, bgcolor: 'rgba(15,43,91,0.05)', border: '1px solid rgba(15,43,91,0.14)' }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>Update Bill Date Only</Typography>
                <Typography variant="caption" color="text.secondary">Correct which day this bill counts under — skip payment collection</Typography>
              </Box>
              <Switch checked={dateOnlyMode} onChange={(e) => setDateOnlyMode(e.target.checked)} color="primary" />
            </Stack>
          )}

          {!dateOnlyMode && (
          <>
          {/* ── Function Time Updates ── */}
          <Box sx={{ borderRadius: 3, border: '1px solid rgba(46,125,50,0.22)', overflow: 'hidden', bgcolor: 'rgba(46,125,50,0.02)' }}>
            <Stack
              direction="row" justifyContent="space-between" alignItems="center"
              onClick={() => setFunctionUpdatesOpen((v) => !v)}
              sx={{ px: 2, py: 1.25, cursor: 'pointer', '&:hover': { bgcolor: 'rgba(46,125,50,0.06)' } }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <GroupsRoundedIcon sx={{ color: '#2e7d32', fontSize: 18 }} />
                <Typography variant="subtitle2" fontWeight={700}>Function Time Updates</Typography>
                {billGuests !== (Number(reservation.guaranteedGuests) || 0) && (
                  <Chip size="small" label={`${billGuests} pax`}
                    sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(46,125,50,0.12)', color: '#2e7d32' }} />
                )}
                {billExtraCharges.filter((c) => c.name.trim() && Number(c.amount) > 0).length > 0 && (
                  <Chip size="small" label={`+${billExtraCharges.filter((c) => c.name.trim() && Number(c.amount) > 0).length} charge${billExtraCharges.filter((c) => c.name.trim() && Number(c.amount) > 0).length > 1 ? 's' : ''}`}
                    sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(46,125,50,0.12)', color: '#2e7d32' }} />
                )}
              </Stack>
              <IconButton size="small" sx={{ p: 0.25 }}>
                {functionUpdatesOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 18 }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />}
              </IconButton>
            </Stack>

            <Collapse in={functionUpdatesOpen}>
              <Box sx={{ p: 2, borderTop: '1px solid rgba(46,125,50,0.12)' }}>
                <Stack spacing={2}>

                  {/* Full Edit only - the reservation's own money inputs (static labels, rule 9a) */}
                  {fullEditMode && (
                    <>
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <Stack spacing={0.75}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Hall Hire Charges</Typography>
                            <TextField size="small" fullWidth type="number" value={editHallCharges}
                              onChange={(e) => setEditHallCharges(e.target.value)}
                              inputProps={{ min: 0 }}
                              InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                          </Stack>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <Stack spacing={0.75}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Rate per Pax</Typography>
                            <TextField size="small" fullWidth type="number" value={editRatePerPax}
                              onChange={(e) => setEditRatePerPax(e.target.value)}
                              inputProps={{ min: 0 }}
                              InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                          </Stack>
                        </Grid>
                      </Grid>

                      <Stack spacing={0.75}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                          Existing Additional Charges (edit or remove)
                        </Typography>
                        <Stack spacing={1}>
                          {editAdditional.length === 0 && (
                            <Typography variant="caption" color="text.disabled">None</Typography>
                          )}
                          {editAdditional.map((c, idx) => (
                            <Stack key={idx} direction="row" spacing={1} alignItems="center">
                              <TextField size="small" placeholder="Charge name" value={c.name}
                                onChange={(e) => setEditAdditional((prev) => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))}
                                sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                              <TextField size="small" type="number" placeholder="Amount" value={c.amount}
                                onChange={(e) => setEditAdditional((prev) => prev.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))}
                                InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                                sx={{ width: 130, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                              <IconButton size="small" color="error"
                                onClick={() => setEditAdditional((prev) => prev.filter((_, i) => i !== idx))}>
                                <DeleteOutlineRoundedIcon fontSize="small" />
                              </IconButton>
                            </Stack>
                          ))}
                        </Stack>
                      </Stack>
                    </>
                  )}

                  {/* Guaranteed Guests */}
                  <Stack spacing={0.75}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      Guaranteed Guests (actual at function)
                    </Typography>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <TextField
                        size="small"
                        type="number"
                        value={billGuests}
                        onChange={(e) => setBillGuests(Math.max(0, Number(e.target.value) || 0))}
                        inputProps={{ min: 0 }}
                        sx={{ width: 120, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                      />
                      {effRatePerPax > 0 && billGuests > 0 && (
                        <Typography variant="caption" color="text.secondary">
                          × {fmt(effRatePerPax)}/pax = {fmt(paxAmount)}
                        </Typography>
                      )}
                    </Stack>
                  </Stack>

                  {/* Service Items */}
                  <Stack spacing={0.75}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      Service Items
                    </Typography>
                    <Stack spacing={1}>
                      {billServiceItems.map((s, idx) => (
                        <Stack key={idx} direction="row" spacing={1} alignItems="center">
                          <TextField
                            size="small"
                            placeholder="Item name"
                            value={s.name}
                            onChange={(e) =>
                              setBillServiceItems((prev) => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))
                            }
                            sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          />
                          <TextField
                            size="small"
                            type="number"
                            placeholder="Amount"
                            value={s.amount}
                            onChange={(e) =>
                              setBillServiceItems((prev) => prev.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))
                            }
                            InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                            sx={{ width: 130, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          />
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setBillServiceItems((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      ))}
                    </Stack>
                    <Button
                      size="small"
                      startIcon={<AddRoundedIcon />}
                      onClick={() => setBillServiceItems((prev) => [...prev, { name: '', amount: '' }])}
                      sx={{ alignSelf: 'flex-start', color: '#2e7d32', fontWeight: 700 }}
                    >
                      Add Item
                    </Button>
                  </Stack>

                  {/* Extra Charges */}
                  <Stack spacing={0.75}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      Additional Charges at Function
                    </Typography>
                    <Stack spacing={1}>
                      {billExtraCharges.map((c, idx) => (
                        <Stack key={idx} direction="row" spacing={1} alignItems="center">
                          <TextField
                            size="small"
                            placeholder="Charge name"
                            value={c.name}
                            onChange={(e) =>
                              setBillExtraCharges((prev) => prev.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))
                            }
                            sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          />
                          <TextField
                            size="small"
                            type="number"
                            placeholder="Amount"
                            value={c.amount}
                            onChange={(e) =>
                              setBillExtraCharges((prev) => prev.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))
                            }
                            InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                            sx={{ width: 130, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          />
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setBillExtraCharges((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      ))}
                    </Stack>
                    <Button
                      size="small"
                      startIcon={<AddRoundedIcon />}
                      onClick={() => setBillExtraCharges((prev) => [...prev, { name: '', amount: '' }])}
                      sx={{ alignSelf: 'flex-start', color: '#2e7d32', fontWeight: 700 }}
                    >
                      Add Charge
                    </Button>
                  </Stack>

                </Stack>
              </Box>
            </Collapse>
          </Box>

          {/* ── Bill Summary ── */}
          <Box sx={{ borderRadius: 3, border: '1px solid rgba(15,43,91,0.14)', overflow: 'hidden' }}>
            <Box sx={{ px: 2, py: 1.25, bgcolor: 'rgba(15,43,91,0.05)', borderBottom: '1px solid rgba(15,43,91,0.1)' }}>
              <Typography variant="subtitle2" fontWeight={800} color="#0f2b5b">Bill Summary</Typography>
            </Box>
            <Stack spacing={0} sx={{ px: 2, py: 1.5 }}>
              {(hallAmount > 0) && (
                <Stack direction="row" justifyContent="space-between" sx={{ py: 0.6 }}>
                  <Typography variant="body2" color="text.secondary">Hall Hire Charges</Typography>
                  <Typography variant="body2" fontWeight={600}>{fmt(hallAmount)}</Typography>
                </Stack>
              )}
              {(billGuests > 0 && effRatePerPax > 0) && (
                <Stack direction="row" justifyContent="space-between" sx={{ py: 0.6 }}>
                  <Typography variant="body2" color="text.secondary">{billGuests} Pax × {fmt(effRatePerPax)}</Typography>
                  <Typography variant="body2" fontWeight={600}>{fmt(paxAmount)}</Typography>
                </Stack>
              )}
              {billServiceItems.filter((s) => s.name.trim() && Number(s.amount) > 0).map((s, i) => (
                <Stack key={`svc-${i}`} direction="row" justifyContent="space-between" sx={{ py: 0.6 }}>
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Typography variant="body2" color="text.secondary">{s.name.trim()}</Typography>
                    <Chip label="Service" size="small" sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(46,125,50,0.1)', color: '#2e7d32', '& .MuiChip-label': { px: 0.75 } }} />
                  </Stack>
                  <Typography variant="body2" fontWeight={600}>{fmt(s.amount)}</Typography>
                </Stack>
              ))}
              {baseAdditional.filter((c) => Number(c.amount) > 0).map((c, i) => (
                <Stack key={i} direction="row" justifyContent="space-between" sx={{ py: 0.6 }}>
                  <Typography variant="body2" color="text.secondary">{c.name}</Typography>
                  <Typography variant="body2" fontWeight={600}>{fmt(c.amount)}</Typography>
                </Stack>
              ))}
              {billExtraCharges.filter((c) => c.name.trim() && Number(c.amount) > 0).map((c, i) => (
                <Stack key={`new-${i}`} direction="row" justifyContent="space-between" sx={{ py: 0.6 }}>
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Typography variant="body2" color="text.secondary">{c.name.trim()}</Typography>
                    <Chip label="New" size="small" sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(46,125,50,0.12)', color: '#2e7d32', '& .MuiChip-label': { px: 0.75 } }} />
                  </Stack>
                  <Typography variant="body2" fontWeight={600}>{fmt(c.amount)}</Typography>
                </Stack>
              ))}
              <Divider sx={{ my: 0.75 }} />
              <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                <Typography variant="subtitle2" fontWeight={700}>Gross Total</Typography>
                <Typography variant="subtitle2" fontWeight={700}>{fmt(grossTotal)}</Typography>
              </Stack>
              {discountAmount > 0 && (
                <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                  <Typography variant="body2" sx={{ color: '#16a34a' }}>
                    Discount ({appliedDiscount?.type === 'percent' ? `${appliedDiscount.value}%` : 'Flat'})
                  </Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ color: '#16a34a' }}>−{fmt(discountAmount)}</Typography>
                </Stack>
              )}
              {discountAmount > 0 && (
                <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                  <Typography variant="subtitle2" fontWeight={700}>Net Total</Typography>
                  <Typography variant="subtitle2" fontWeight={700}>{fmt(netTotal)}</Typography>
                </Stack>
              )}
              {gstRegistered && (
                <>
                  <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                    <Typography variant="body2" color="text.secondary">CGST @ {GST_RATE_PERCENT}%</Typography>
                    <Typography variant="body2" fontWeight={600}>{fmt(cgstAmount)}</Typography>
                  </Stack>
                  <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                    <Typography variant="body2" color="text.secondary">SGST @ {GST_RATE_PERCENT}%</Typography>
                    <Typography variant="body2" fontWeight={600}>{fmt(sgstAmount)}</Typography>
                  </Stack>
                </>
              )}
              <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                <Typography variant="subtitle2" fontWeight={700}>Net Amount</Typography>
                <Typography variant="subtitle2" fontWeight={700}>{fmt(netAmount)}</Typography>
              </Stack>
              {advanceAmount > 0 && (
                <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                  <Typography variant="body2" sx={{ color: '#16a34a' }}>
                    Advance Paid{reservation?.advancePaymentMethod ? ` (${reservation.advancePaymentMethod.toUpperCase()})` : ''}
                  </Typography>
                  <Typography variant="body2" fontWeight={600} sx={{ color: '#16a34a' }}>−{fmt(advanceAmount)}</Typography>
                </Stack>
              )}
              <Divider sx={{ my: 0.75 }} />
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle1" fontWeight={800}>Balance Due</Typography>
                <Typography variant="h4" fontWeight={900} sx={{ color: '#0f2b5b' }}>{fmt(balanceDue)}</Typography>
              </Stack>
            </Stack>
          </Box>

          {/* ── Discount ── */}
          <Box sx={{ borderRadius: 3, border: '1px solid rgba(148,163,184,0.2)', overflow: 'hidden' }}>
            <Stack
              direction="row" justifyContent="space-between" alignItems="center"
              onClick={() => setDiscountOpen((v) => !v)}
              sx={{ px: 2, py: 1.25, cursor: 'pointer', bgcolor: 'rgba(22,163,74,0.04)', '&:hover': { bgcolor: 'rgba(22,163,74,0.08)' } }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <DiscountRoundedIcon sx={{ color: '#16a34a', fontSize: 18 }} />
                <Typography variant="subtitle2" fontWeight={700}>Discount</Typography>
                {appliedDiscount && (
                  <Chip size="small" label={`−${fmt(discountAmount)}`}
                    sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(22,163,74,0.12)', color: '#16a34a' }} />
                )}
              </Stack>
              <IconButton size="small" sx={{ p: 0.25 }}>
                {discountOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 18 }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />}
              </IconButton>
            </Stack>
            <Collapse in={discountOpen}>
              <Box sx={{ p: 2 }}>
                {appliedDiscount ? (
                  <Stack direction="row" justifyContent="space-between" alignItems="center"
                    sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.07)', border: '1px solid rgba(22,163,74,0.2)' }}>
                    <Typography variant="body2" sx={{ color: '#16a34a', fontWeight: 600 }}>
                      {appliedDiscount.type === 'percent' ? `${appliedDiscount.value}% off` : `₹${appliedDiscount.value} flat off`}
                      {' '}(−{fmt(discountAmount)})
                    </Typography>
                    <Button size="small" color="error" onClick={() => setAppliedDiscount(null)}>Remove</Button>
                  </Stack>
                ) : (
                  <Stack spacing={1.5}>
                    <Stack direction="row" spacing={1}>
                      <Button size="small" variant={discountType === 'percent' ? 'contained' : 'outlined'}
                        onClick={() => setDiscountType('percent')}
                        sx={{ borderRadius: 2, flex: 1, textTransform: 'none' }}>% Percent</Button>
                      <Button size="small" variant={discountType === 'flat' ? 'contained' : 'outlined'}
                        onClick={() => setDiscountType('flat')}
                        sx={{ borderRadius: 2, flex: 1, textTransform: 'none' }}>₹ Flat</Button>
                    </Stack>
                    <Stack direction="row" spacing={1}>
                      <TextField size="small" type="number" fullWidth
                        placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 500'}
                        value={discountValue} onChange={(e) => setDiscountValue(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleApplyDiscount()}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                      <Button variant="contained" color="success" onClick={handleApplyDiscount}
                        disabled={!discountValue || parseFloat(discountValue) <= 0}
                        sx={{ px: 3, borderRadius: 2, textTransform: 'none', flexShrink: 0 }}>Apply</Button>
                    </Stack>
                  </Stack>
                )}
              </Box>
            </Collapse>
          </Box>

          {/* ── Split Payment toggle (2026-08-11) — built from scratch, Banquet had none before. ── */}
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 1.25, borderRadius: 2.5, bgcolor: 'rgba(148,163,184,0.06)' }}>
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
              <Typography variant="caption" color="text.secondary">Settle across multiple methods</Typography>
            </Box>
            <Switch checked={isSplit} onChange={(e) => setIsSplit(e.target.checked)} color="warning" />
          </Stack>

          {isSplit && (
            <Stack spacing={1.5}>
              {splitPayments.map((sp, idx) => (
                <Box key={idx} sx={{ p: 1.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.22)' }}>
                  <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
                    <ToggleButtonGroup size="small" exclusive value={sp.method}
                      onChange={(_, val) => { if (val) updateSplitLeg(idx, 'method', val); }}
                      sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                        border: '1px solid rgba(148,163,184,0.28) !important', px: 1.2, fontWeight: 600, fontSize: 11 } }}>
                      <ToggleButton value="cash">Cash</ToggleButton>
                      <ToggleButton value="card">Card</ToggleButton>
                      <ToggleButton value="upi">UPI</ToggleButton>
                      <ToggleButton value="cheque">Cheque</ToggleButton>
                      <ToggleButton value="banktransfer">Bank Transfer</ToggleButton>
                      {/* Not offered while COLLECTING a previously-deferred bill (settlementMode)
                          — a deferred leg there would contradict the very payment this action is
                          supposed to finally collect. Deliberately IS offered during a fresh bill
                          AND during resettleMode (points 6/7/8, 2026-08-12) — a Banquet
                          re-settlement split leg is treated as a legitimate partial correction
                          ("X was actually collected in cash, the remaining Y is still owed via
                          BTC / already covered by an HO advance"). The NORMAL (whole-bill,
                          non-split) method picker's BTC option below is now ALSO offered during
                          resettleMode (2026-08-13) — selecting it flips the whole bill back to
                          Settlement Pending instead (see isDeferred above), rather than being
                          excluded outright as it was before. */}
                      {!settlementMode && <ToggleButton value="btc">BTC</ToggleButton>}
                      {!settlementMode && <ToggleButton value="hoadvance">HO Advance</ToggleButton>}
                    </ToggleButtonGroup>
                    <TextField size="small" type="number" label={`Amount ${idx + 1}`}
                      value={sp.amount} onChange={(e) => updateSplitLeg(idx, 'amount', e.target.value)}
                      InputProps={{ startAdornment: <InputAdornment position="start"><CurrencyRupeeRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                      sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                    {splitPayments.length > 2 && (
                      <IconButton size="small" onClick={() => setSplitPayments((prev) => prev.filter((_, i) => i !== idx))}>
                        <CloseRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    )}
                  </Stack>
                  {sp.method === 'banktransfer' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                      <TextField size="small" fullWidth label="Bank Name *" value={sp.bankName}
                        onChange={(e) => updateSplitLeg(idx, 'bankName', e.target.value)}
                        error={!sp.bankName.trim()}
                        sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                      <TextField size="small" fullWidth label="UTR ID *" value={sp.utrId}
                        onChange={(e) => updateSplitLeg(idx, 'utrId', e.target.value)}
                        error={!sp.utrId.trim()}
                        sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                    </Stack>
                  )}
                  {sp.method === 'cheque' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                      <TextField size="small" fullWidth label="Cheque No. *" value={sp.chequeNo}
                        onChange={(e) => updateSplitLeg(idx, 'chequeNo', e.target.value)}
                        error={!sp.chequeNo.trim()}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                      <TextField size="small" fullWidth type="date" label="Cheque Date *" InputLabelProps={{ shrink: true }} value={sp.chequeDate}
                        onChange={(e) => updateSplitLeg(idx, 'chequeDate', e.target.value)}
                        error={!sp.chequeDate}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                      <TextField size="small" fullWidth label="Bank Name *" value={sp.chequeBankName}
                        onChange={(e) => updateSplitLeg(idx, 'chequeBankName', e.target.value)}
                        error={!sp.chequeBankName.trim()}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                    </Stack>
                  )}
                  {sp.method === 'upi' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={sp.upiTransactionId}
                        onChange={(e) => updateSplitLeg(idx, 'upiTransactionId', e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()}
                        sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                      <TextField size="small" fullWidth select label="Payment App (optional)" value={sp.upiApp}
                        onChange={(e) => updateSplitLeg(idx, 'upiApp', e.target.value)}
                        sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}>
                        <MenuItem value="">—</MenuItem>
                        {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                      </TextField>
                    </Stack>
                  )}
                  {sp.method === 'card' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={sp.cardNo}
                        onChange={(e) => updateSplitLeg(idx, 'cardNo', e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !sp.cardNo?.trim()}
                        sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                      <TextField size="small" fullWidth label="UTR ID (optional)" value={sp.cardUtrId}
                        onChange={(e) => updateSplitLeg(idx, 'cardUtrId', e.target.value)}
                        sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                    </Stack>
                  )}
                </Box>
              ))}
              <Button size="small" variant="outlined"
                onClick={() => setSplitPayments((prev) => [...prev, emptySplitLeg('cash')])}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, alignSelf: 'flex-start' }}>
                + Add Split
              </Button>
              {hasSplitBtcLeg && !(btcCompanyName.trim() !== '' || btcPhone.trim() !== '') && (
                <Alert severity="warning" icon={<ScheduleRoundedIcon />} sx={{ borderRadius: 2.5 }}>
                  Company name or phone is required for the BTC split leg.
                </Alert>
              )}
              <Box sx={{ p: 1.5, borderRadius: 2.5,
                bgcolor: Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.07)' : 'rgba(255,107,53,0.07)',
                border: `1px solid ${Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.22)' : 'rgba(255,107,53,0.22)'}` }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle2">{Math.abs(splitRemaining) < 1 ? 'Balanced ✓' : 'Remaining'}</Typography>
                  <Typography variant="h4" fontWeight={800} sx={{ color: Math.abs(splitRemaining) < 1 ? '#16a34a' : '#FF6B35' }}>
                    {Math.abs(splitRemaining) < 1 ? '₹0.00' : `₹${splitRemaining.toFixed(2)}`}
                  </Typography>
                </Stack>
              </Box>
            </Stack>
          )}
          </>
          )}

          {/* ── Bill Date (correction only, SUPER_ADMIN/MANAGER only) ── */}
          {isBillCorrection && canEditBillDate && (
            <Box sx={{ mb: 2 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Bill Date — which day's reports this bill counts under
                </Typography>
                <TextField fullWidth size="small" type="date" value={billDate}
                  InputLabelProps={{ shrink: true }}
                  onChange={(e) => setBillDate(e.target.value)}
                  sx={{ maxWidth: 260, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
              {billDate !== originalBillDate && (
                <Stack spacing={0.75} sx={{ mt: 1.5 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
                    Reason for Bill Date Change *
                  </Typography>
                  <TextField fullWidth size="small" value={billDateReason}
                    placeholder="e.g. Guest paid a day late, correcting to actual date"
                    onChange={(e) => setBillDateReason(e.target.value)}
                    sx={{ maxWidth: 420, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              )}
            </Box>
          )}

          {!dateOnlyMode && (
          <>
          {/* ── Payment Method ── */}
          {!isSplit && (
          <Box>
            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.25 }}>Payment Method</Typography>
            <Grid container spacing={1}>
              {methods.map((m) => {
                const Icon = m.icon;
                const isSelected = method === m.id;
                return (
                  <Grid item xs={6} key={m.id}>
                    <Box onClick={() => setMethod(m.id)} sx={{
                      p: 1.5, borderRadius: 2.5, cursor: 'pointer',
                      border: `2px solid ${isSelected ? m.color : 'rgba(148,163,184,0.22)'}`,
                      bgcolor: isSelected ? `${m.color}12` : 'transparent',
                      display: 'flex', alignItems: 'center', gap: 1.25,
                      transition: 'all 0.15s ease',
                      '&:hover': { borderColor: m.color, bgcolor: `${m.color}08` }
                    }}>
                      <Icon sx={{ color: isSelected ? m.color : '#94a3b8', fontSize: 22 }} />
                      <Typography variant="subtitle2" fontWeight={700}
                        sx={{ color: isSelected ? m.color : '#475569', flex: 1, fontSize: '0.8rem' }}>
                        {m.label}
                      </Typography>
                      {isSelected && <CheckCircleRoundedIcon sx={{ fontSize: 16, color: m.color }} />}
                    </Box>
                  </Grid>
                );
              })}
            </Grid>
          </Box>
          )}

          {/* Payment Date — hidden for BTC (settlement pending) and Post to Room (collected at
              hotel checkout later); shown for HO Advance since that's already-collected money here,
              unlike Hotel/Restaurant's convention (see isDeferred's own comment above). */}
          {!isSplit && !isBtc && !isPostToRoom && (
            <TextField size="small" fullWidth type="date" label="Payment Date" value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          )}

          {/* ── Cash fields ── */}
          {!isSplit && method === 'cash' && (
            <Stack spacing={1.25}>
              <TextField size="small" fullWidth label="Cash Received" type="number"
                value={cashReceived} onChange={(e) => setCashReceived(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><CurrencyRupeeRoundedIcon sx={{ fontSize: 18 }} /></InputAdornment> }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {[balanceDue, Math.ceil(balanceDue / 100) * 100, Math.ceil(balanceDue / 500) * 500, Math.ceil(balanceDue / 1000) * 1000]
                  .filter((v, i, a) => a.indexOf(v) === i && v >= balanceDue)
                  .map((amt) => (
                    <Chip key={amt} size="small" label={`₹${amt}`} clickable onClick={() => setCashReceived(String(amt))}
                      sx={{ fontWeight: 600, bgcolor: parseFloat(cashReceived) === amt ? 'rgba(22,163,74,0.12)' : 'rgba(148,163,184,0.1)', color: parseFloat(cashReceived) === amt ? '#16a34a' : '#475569' }} />
                  ))}
              </Stack>
              {cashReceived && (
                <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: cashChange >= 0 ? 'rgba(22,163,74,0.07)' : 'rgba(220,38,38,0.07)', border: `1px solid ${cashChange >= 0 ? 'rgba(22,163,74,0.22)' : 'rgba(220,38,38,0.22)'}` }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="subtitle2" sx={{ color: cashChange >= 0 ? '#16a34a' : '#ef4444' }}>
                      {cashChange >= 0 ? 'Change to Return' : 'Still Remaining'}
                    </Typography>
                    <Typography variant="h4" fontWeight={800} sx={{ color: cashChange >= 0 ? '#16a34a' : '#ef4444' }}>
                      ₹{Math.abs(cashChange).toFixed(2)}
                    </Typography>
                  </Stack>
                </Box>
              )}
            </Stack>
          )}

          {/* ── Card fields ── */}
          {!isSplit && method === 'card' && (
            <Stack spacing={1.5}>
              <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. (last 4 digits) *' : 'Card No. (last 4 digits)'} value={cardNo}
                onChange={(e) => setCardNo(e.target.value)} inputProps={{ maxLength: 4 }}
                error={printConfig?.cardUpiDetailsMandatory && !cardNo.trim()}
                helperText={printConfig?.cardUpiDetailsMandatory && !cardNo.trim() ? 'Required' : ''}
                InputProps={{ startAdornment: <InputAdornment position="start"><CreditCardRoundedIcon sx={{ fontSize: 18 }} /></InputAdornment> }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
              <TextField size="small" fullWidth label="UTR ID (optional)" value={cardUtrId}
                onChange={(e) => setCardUtrId(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            </Stack>
          )}

          {/* ── UPI fields — optional ── */}
          {!isSplit && method === 'upi' && (
            <Stack spacing={1.5}>
              <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={upiTransactionId}
                onChange={(e) => setUpiTransactionId(e.target.value)}
                error={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim()}
                helperText={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim() ? 'Required' : ''}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
              <TextField size="small" fullWidth select label="Payment App (optional)" value={upiApp}
                onChange={(e) => setUpiApp(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}>
                <MenuItem value="">—</MenuItem>
                {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
              </TextField>
            </Stack>
          )}

          {/* ── Cheque fields ── */}
          {!isSplit && method === 'cheque' && (
            <Stack spacing={1.5}>
              <TextField size="small" fullWidth label="Cheque No. *" value={chequeNo}
                onChange={(e) => setChequeNo(e.target.value)}
                error={chequeNo.trim() === ''}
                helperText={chequeNo.trim() === '' ? 'Required' : ''}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
              <DatePicker label="Cheque Date" value={chequeDate}
                onChange={(v) => setChequeDate(v)}
                slotProps={{ textField: { size: 'small', fullWidth: true, sx: { '& .MuiOutlinedInput-root': { borderRadius: 2.5 } } } }} />
              <TextField size="small" fullWidth label="Bank Name" value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            </Stack>
          )}

          {/* ── Bank Transfer fields ── */}
          {!isSplit && method === 'banktransfer' && (
            <Stack spacing={1.5}>
              <TextField size="small" fullWidth label="Bank Name *" value={bankTransferBankName}
                onChange={(e) => setBankTransferBankName(e.target.value)}
                error={bankTransferBankName.trim() === ''}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
              <TextField size="small" fullWidth label="UTR ID *" value={bankTransferUtrId}
                onChange={(e) => setBankTransferUtrId(e.target.value)}
                error={bankTransferUtrId.trim() === ''}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            </Stack>
          )}

          {/* ── BTC fields — also shown in split mode when a leg is BTC (2026-08-11), same
              company/phone fields reused rather than duplicated per leg ── */}
          {((!isSplit && method === 'btc') || hasSplitBtcLeg) && (
            <Stack spacing={1.5}>
              {!isSplit && (
                <Alert severity="warning" icon={<ScheduleRoundedIcon />} sx={{ borderRadius: 2.5 }}>
                  Bill will be marked <strong>Settlement Pending</strong>. Collect payment from the company at a later date.
                </Alert>
              )}
              <TextField size="small" fullWidth label="Company Name *" value={btcCompanyName}
                onChange={(e) => setBtcCompanyName(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><BusinessRoundedIcon sx={{ fontSize: 18 }} /></InputAdornment> }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
              <TextField size="small" fullWidth label="Contact Phone" value={btcPhone}
                onChange={(e) => setBtcPhone(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><PhoneAndroidRoundedIcon sx={{ fontSize: 18 }} /></InputAdornment> }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            </Stack>
          )}

          {/* ── Post to Room — room search ── */}
          {!isSplit && isPostToRoom && (
            <Box sx={{ p: 2, borderRadius: 2.5, border: '1.5px solid #1565c0', bgcolor: 'rgba(21,101,192,0.04)' }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <HotelRoundedIcon sx={{ color: '#1565c0', fontSize: 20 }} />
                <Typography variant="subtitle2" fontWeight={700} color="#1565c0">
                  Select Hotel Room
                </Typography>
                {loadingRooms && <CircularProgress size={14} sx={{ color: '#1565c0' }} />}
              </Stack>
              <Autocomplete
                options={checkedInRooms}
                getOptionLabel={(b) => `Room ${b.room?.roomNumber || '?'} — ${b.guestName}`}
                isOptionEqualToValue={(opt, val) => opt._id === val._id}
                value={selectedRoom}
                onChange={(_, val) => setSelectedRoom(val)}
                loading={loadingRooms}
                noOptionsText="No checked-in guests found"
                renderInput={(params) => (
                  <TextField {...params} size="small" placeholder="Search by room number or guest name…"
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2.5 } }} />
                )}
                renderOption={(props, b) => (
                  <Box component="li" {...props} key={b._id}>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Box sx={{ width: 32, height: 32, borderRadius: 1.5, bgcolor: 'rgba(21,101,192,0.1)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                        <Typography sx={{ fontSize: 11, fontWeight: 800, color: '#1565c0' }}>{b.room?.roomNumber || '?'}</Typography>
                      </Box>
                      <Box>
                        <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>{b.guestName}</Typography>
                        {b.phone && <Typography sx={{ fontSize: 11, color: '#64748b' }}>{b.phone}</Typography>}
                      </Box>
                    </Stack>
                  </Box>
                )}
              />
              {selectedRoom && (
                <Alert severity="info" icon={<HotelRoundedIcon />} sx={{ borderRadius: 2, mt: 1.5, fontSize: 12 }}>
                  Bill will be posted to <strong>Room {selectedRoom.room?.roomNumber}</strong> ({selectedRoom.guestName}) — collected at hotel checkout.
                </Alert>
              )}
            </Box>
          )}
          </>
          )}

          {error && <Alert severity="error" sx={{ borderRadius: 2.5 }}>{error}</Alert>}

        </Stack>
      </DialogContent>

      {/* ── Actions ── */}
      <Box sx={{ px: 2.5, pb: 2.5, pt: 1.5, bgcolor: '#f8fafc', borderTop: '1px solid rgba(148,163,184,0.15)', flexShrink: 0 }}>
        {!dateOnlyMode && (
          <Stack direction="row" justifyContent="flex-end" sx={{ mb: 0.5 }}>
            <FormControlLabel
              sx={{ m: 0 }}
              control={<Checkbox size="small" checked={printTwoCopies} onChange={(e) => setPrintTwoCopies(e.target.checked)} />}
              label={<Typography variant="caption" color="text.secondary" fontWeight={600}>Print 2 copies</Typography>}
            />
          </Stack>
        )}
        <Stack direction="row" spacing={1.5}>
          <Button variant="outlined" onClick={handleClose} disabled={saving}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 90 }}>
            Cancel
          </Button>

          {dateOnlyMode ? (
            <Button variant="contained" fullWidth
              disabled={billDate === originalBillDate || !billDateReason.trim() || saving}
              onClick={handleConfirmDateOnly}
              startIcon={<CheckCircleRoundedIcon />}
              sx={{ borderRadius: 2.5, py: 1.25, fontWeight: 800, textTransform: 'none', fontSize: 14,
                background: billDate !== originalBillDate && billDateReason.trim() && !saving ? 'linear-gradient(135deg, #0f2b5b 0%, #1e4080 100%)' : undefined,
                boxShadow: billDate !== originalBillDate && billDateReason.trim() && !saving ? '0 6px 20px rgba(15,43,91,0.25)' : 'none' }}>
              {saving ? 'Saving…' : 'Save Bill Date'}
            </Button>
          ) : isDeferred ? (
            <Button variant="contained" fullWidth disabled={!canConfirm || saving}
              onClick={() => handleConfirm('settlement_pending')}
              startIcon={<ScheduleRoundedIcon />}
              sx={{ borderRadius: 2.5, py: 1.25, fontWeight: 800, textTransform: 'none', fontSize: 14,
                background: canConfirm && !saving ? 'linear-gradient(135deg, #f7931a 0%, #e07b10 100%)' : undefined,
                boxShadow: canConfirm && !saving ? '0 6px 20px rgba(247,147,26,0.3)' : 'none' }}>
              {saving ? 'Saving…' : `BTC — Settle Later · ${fmt(balanceDue)}`}
            </Button>
          ) : (
            <>
              {!fullEditMode && (
              <Button variant="outlined" disabled={saving}
                startIcon={<LocalPrintshopRoundedIcon />}
                onClick={async () => {
                  // "Print Final Bill" (2026-09-09, explicit request) — mirrors HotelBillingDialog's
                  // "Print Final Bill" button exactly: draws the REAL invoice number right here
                  // (ensureBillNo), before payment is collected, instead of showing a placeholder.
                  // Confirm & Print later reuses this same number rather than drawing a second one.
                  const no = await ensureBillNo();
                  const w = window.open('', '_blank', 'width=900,height=700');
                  if (!w) return;
                  let html = generateBanquetBillHTML({
                    reservation: { ...updatedReservation, billNumber: no || updatedReservation?.billNumber },
                    discountType: appliedDiscount?.type || 'flat',
                    discountAmount, method: isSplit ? 'split' : method,
                    payment: {
              chequeNo, chequeDate: chequeDate?.toDate?.() || chequeDate, bankName, cardNo, btcCompanyName, btcPhone,
              bankTransferBankName, bankTransferUtrId,
              cardUtrId, upiTransactionId, upiApp,
              hotelRoomNumber: selectedRoom?.room?.roomNumber || '',
              hotelGuestName:  selectedRoom?.guestName || '',
              splitPayments: isSplit ? splitPayments.filter((p) => (parseFloat(p.amount) || 0) > 0) : [],
            },
                    settleNow: false,
                    hotel: printConfig,
                    // Missing here meant this pre-confirm Print button always fell back to
                    // generateBanquetBillHTML's own gstRegistered=false default, silently
                    // dropping CGST/SGST and the HSN/SAC summary table (2026-08-01 fix) — the
                    // settle-time print just below already passes this correctly.
                    gstRegistered,
                    billDate: isBillCorrection && canEditBillDate ? billDate : null,
                  });
                  // Print 2 copies (2026-09-10, agent.md, revised) — duplicated INSIDE one
                  // document (printCopies.js) so "Save as PDF" produces one PDF with both copies
                  // as separate pages, not two separate print jobs/files.
                  if (printTwoCopies) html = duplicateBodyForTwoCopies(html);
                  w.document.write(html);
                  w.document.close(); w.focus(); w.print();
                  // Print here has no completion callback (raw window.open()/w.print()) — click
                  // intent is the trigger, same adaptation as HotelBillingDialog (brain.md §27).
                  if (reservation?.id) {
                    dispatch(markBanquetBillPrintedEntry({
                      id: reservation.id,
                      payload: {
                        discType: appliedDiscount?.type || 'percent',
                        discValue: appliedDiscount?.value || 0,
                        method,
                        billGuests,
                        billServiceItems,
                        billExtraCharges,
                        billNo: no,
                      },
                    }));
                  }
                }}
                sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, flexShrink: 0 }}>
                Print Final Bill
              </Button>
              )}
              <Button variant="contained" fullWidth disabled={!canConfirm || saving}
                onClick={() => handleConfirm('paid')}
                startIcon={<CheckCircleRoundedIcon />}
                sx={{ borderRadius: 2.5, py: 1.25, fontWeight: 800, textTransform: 'none', fontSize: 14,
                  background: canConfirm && !saving ? 'linear-gradient(135deg, #0f2b5b 0%, #1e4080 100%)' : undefined,
                  boxShadow: canConfirm && !saving ? '0 6px 20px rgba(15,43,91,0.25)' : 'none' }}>
                {saving ? 'Saving…' : `Confirm & Print · ${fmt(balanceDue)}`}
              </Button>
            </>
          )}
        </Stack>
      </Box>
    </Dialog>
    </LocalizationProvider>
  );
}
