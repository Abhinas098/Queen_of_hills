import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { settleWalkInBillEntry, fetchServiceTypes } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import { fetchCheckedInBookings } from '../../../api/hotel';
import { toWords } from './HotelBillingDialog';
import { formatINR, formatINRPlain, formatINRDecimal, formatINRPlainDecimal } from '../../../utils/currency';
import { resolveGstRate } from '../../../utils/hotelGst';
import useAuth from '../../../hooks/useAuth';
import GstinField from '../../../ui-component/GstinField';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme, alpha } from '@mui/material/styles';

import { IconCashEdit } from '@tabler/icons-react';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DiscountRoundedIcon from '@mui/icons-material/DiscountRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import MiscellaneousServicesRoundedIcon from '@mui/icons-material/MiscellaneousServicesRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

const GRADIENT = 'linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)';
const ACCENT   = '#2e7d32';
// 0% added 2026-08-15, agent.md — neutral grey so it doesn't visually read as "low"/"high" tax
// like the green/red used for 5%/18%, matching ServiceType.jsx master's own color choice.
const GST_RATE_COLOR = { 0: '#616161', 5: '#2e7d32', 18: '#c62828' };

export const PAYMENT_METHODS = [
  { id: 'cash',          label: 'Cash',          icon: LocalAtmRoundedIcon,       color: '#16a34a' },
  { id: 'card',          label: 'Card',          icon: CreditCardRoundedIcon,     color: '#2563eb' },
  { id: 'upi',           label: 'UPI',           icon: QrCodeRoundedIcon,         color: '#7c3aed' },
  { id: 'banktransfer',  label: 'Bank Transfer', icon: AccountBalanceRoundedIcon, color: '#0ea5e9' },
  { id: 'btc',           label: 'BTC',           icon: IconCashEdit,              color: '#f7931a' },
  // HO Advance (2026-09-10, agent.md) — same not-yet-collected treatment as BTC, matching
  // HotelBillingDialog.jsx's Hotel-module convention (Banquet's HO Advance counts as already-
  // collected, a deliberately different convention — don't conflate the two).
  { id: 'hoadvance',     label: 'HO Advance',    icon: AccountBalanceWalletRoundedIcon, color: '#9333EA' },
  { id: 'post-to-room',  label: 'Post to Room',  icon: HotelRoundedIcon,          color: '#1565c0' },
];

function makeRow() {
  return { id: Date.now() + Math.random(), serviceName: '', description: '', amount: '', date: new Date().toISOString().slice(0, 10), gstRate: 18, sacCode: '' };
}

// Local-date convention (2026-10-29, user-reported bug) — never new Date().toISOString() (UTC,
// wrong before 5:30 AM IST); used only as the Payment Date field's fallback, for the rare case the
// Redux businessDate slice hasn't loaded yet. Same helper as HotelBillingDialog.jsx's own.
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round2(n) { return Math.round(n * 100) / 100; }

// Extracted (2026-09-19, agent.md) — the exact per-service-GST-rate calc this dialog already used
// inline for a fresh bill, now also reused by HotelBilling.jsx's "Full Edit — Services" (Super
// Admin only) so an existing bill's line items can be corrected using IDENTICAL tax math, not a
// second hand-copy of it — see this session's other 3 bugs, all caused by exactly that kind of
// duplication drifting apart. Pure function, no component state — same inputs, same outputs.
export function computeWalkInBillTotals(rows, { appliedDiscount = null, gstRegistered = false, isPostToRoom = false } = {}) {
  const subtotal = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const discountAmount = (() => {
    if (!appliedDiscount) return 0;
    if (appliedDiscount.type === 'percent')
      return round2(subtotal * Math.min(appliedDiscount.value, 100) / 100);
    return Math.min(Number(appliedDiscount.value), subtotal);
  })();
  const taxableValue = Math.max(0, subtotal - discountAmount);
  const taxableRatio = subtotal > 0 ? taxableValue / subtotal : 1;
  const svc5Gross   = gstRegistered ? rows.filter((r) => resolveGstRate(r.gstRate) === 5).reduce((s, r) => s + (Number(r.amount) || 0), 0)  : 0;
  const svc18Gross  = gstRegistered ? rows.filter((r) => resolveGstRate(r.gstRate) === 18).reduce((s, r) => s + (Number(r.amount) || 0), 0) : 0;
  const svc5Total   = round2(svc5Gross  * taxableRatio);
  const svc18Total  = round2(svc18Gross * taxableRatio);
  const cgst5       = round2(svc5Total  * 0.025);
  const cgst18      = round2(svc18Total * 0.09);
  const cgstAmount  = round2(cgst5 + cgst18);
  const sgstAmount  = cgstAmount;
  const taxAmount   = cgstAmount + sgstAmount;
  const preRoundTotal = round2(taxableValue + taxAmount);
  const roundOff    = isPostToRoom ? 0 : round2(Math.round(preRoundTotal) - preRoundTotal);
  const totalAmount = Math.round(preRoundTotal);
  return { subtotal, discountAmount, taxableValue, svc5Total, svc18Total, cgst5, cgst18, cgstAmount, sgstAmount, taxAmount, roundOff, totalAmount };
}

// Common UPI apps for the optional "Payment App" picker (2026-07-16) — quick-pick list only,
// "Other" covers anything not listed.
export const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

// Room Bill format (agent.md, 2026-07-28) — same page size, header, section-banner/table/totals
// styling and Cashier/Duty Manager/Guest signature footer as generateHotelBillHTML in
// HotelBillingDialog.jsx, so the two printed documents read as one consistent house style.
export function buildReceiptHtml({ invoiceNumber, roomNumber = '', guestName, phone, isCompanyGuest, companyName, gstin, billingAddress, billingState = '', billingStateCode = '', billingPincode = '', services, subtotal, discountAmount = 0, cgstAmount, sgstAmount, roundOff = 0, totalAmount, paymentMethod, splitPayments, bankTransferDetails, upiDetails, cardDetails, printConfig, isEstimate = false, billDate = null, einvoice = null }) {
  const h       = printConfig || {};
  const now     = new Date();
  // billDate (2026-08-13, agent.md) — when reprinting an already-saved bill, the caller passes
  // its businessDate (YYYY-MM-DD) so a Bill Date correction actually shows on the printed
  // receipt. Falls back to live "today"/now for the normal at-settlement print, which has no
  // saved businessDate to reprint yet. Time-of-day always stays the live clock (businessDate has
  // no time component) — only the date portion is overridden.
  const dateStr = (billDate ? new Date(`${billDate}T00:00:00`) : now)
    .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const pmLabel = paymentMethod === 'split'
    ? splitPayments.map((s) => `${s.method.toUpperCase()} ${formatINRDecimal(Number(s.amount))}`).join(' + ')
    : paymentMethod === 'banktransfer'
      ? 'BANK TRANSFER'
      : paymentMethod.toUpperCase();

  // Bank/UTR detail for any bank-transfer leg inside a split (non-split case is handled below).
  const splitBankLines = paymentMethod === 'split'
    ? splitPayments
        .filter((s) => s.method === 'banktransfer' && s.bankName)
        .map((s) => `<div class="tr" style="font-size:10px;color:#666;"><span>&nbsp;&nbsp;Bank Transfer (${formatINRDecimal(Number(s.amount))})</span><span>${s.bankName}${s.utrId ? ` · UTR: ${s.utrId}` : ''}</span></div>`)
        .join('')
    : '';

  // Per-slab GST breakdown (2026-07-31 fix) — services can each carry their own gstRate (5% or
  // 18%, set from the Service Type master, agent.md §3's "use established patterns" — same
  // svc5/svc18 bucketing HotelBillingDialog.jsx already uses for accom5Total/accom18Total). The
  // caller's flat cgstAmount/sgstAmount total was already computed correctly across both buckets
  // — only the printed LABEL was wrong, hardcoded to "@ 9%" regardless of which rate(s) were
  // actually involved (e.g. an all-5% bill printed "CGST @ 9%" while the amount was really 2.5%).
  // Gated on gstRegistered (agent.md §8) — otherwise a reprint recomputed tax from the raw
  // service amounts regardless of whether GST was ever actually charged on this bill.
  const gstRegistered = !!h.gstRegistered;
  const taxableRatio = subtotal > 0 ? Math.max(0, subtotal - discountAmount) / subtotal : 1;
  const svc5Gross  = gstRegistered ? services.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((sum, s) => sum + (Number(s.amount) || 0), 0)  : 0;
  const svc18Gross = gstRegistered ? services.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((sum, s) => sum + (Number(s.amount) || 0), 0) : 0;
  // Per-rate taxable Subtotal (2026-09-11, agent.md) — shown as its own line above each rate's
  // CGST/SGST so a mixed 5%/18% bill never leaves staff/guest to reverse-engineer which amount
  // the tax was computed on; same taxableRatio-prorated figure the CGST/SGST below are derived from.
  const svc5Total  = round2(svc5Gross  * taxableRatio);
  const svc18Total = round2(svc18Gross * taxableRatio);
  const cgst5  = round2(svc5Total  * 0.025);
  const cgst18 = round2(svc18Total * 0.09);

  const serviceRows = services.map((s) => {
    const label = s.serviceName || s.description || 'Service';
    const notes = s.serviceName && s.description ? ` — ${s.description}` : '';
    // s.date may be a plain "YYYY-MM-DD" (freshly typed, unsaved) or a full ISO datetime string
    // (round-tripped through the server, which stores it as a Date) — normalize to 10 chars
    // before parsing, or appending "T00:00:00" to an already-full ISO string yields Invalid Date.
    const rowDate = s.date ? new Date(String(s.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
    return `<tr><td>${label}${notes}</td><td class="cn">${s.sacCode || '—'}</td><td class="cn">${rowDate}</td><td class="cn">${resolveGstRate(s.gstRate)}%</td><td class="cr">${formatINRPlainDecimal(Number(s.amount))}</td></tr>`;
  }).join('');

  // paymentMethod === 'room' reaching here means the bill is still unsettled — it's the
  // permanent origin marker a postToRoom HotelWalkInTransaction keeps until actually settled at
  // checkout (see effectivePaymentMethod in HotelBilling.jsx / this dialog's own caller comment).
  // Once settled, the caller resolves paymentMethod to the real settledMethod before calling
  // here, so 'room' can never mean "genuinely paid" — showing "PAID — ROOM" for it was wrong
  // (agent.md — posted-but-uncollected must not read as paid).
  const isPostedUnsettled = !isEstimate && paymentMethod === 'room';
  const statusBadgeClass = isEstimate ? 'estimate' : isPostedUnsettled ? 'room' : 'paid';
  const statusBadgeText  = isEstimate
    ? 'ESTIMATE — NOT A FINAL BILL'
    : isPostedUnsettled
      ? 'POSTED TO ROOM — DUE AT CHECKOUT'
      : `PAID — ${pmLabel}`;

  const billedToRows = isCompanyGuest && companyName ? `
    <div class="dc full"><span class="lbl">Company :</span><span>${companyName}</span></div>
    ${gstin          ? `<div class="dc full"><span class="lbl">Company GSTIN :</span><span>${gstin}</span></div>` : ''}
    ${billingAddress ? `<div class="dc full"><span class="lbl">Billing Address :</span><span>${billingAddress}</span></div>` : ''}
    ${billingState   ? `<div class="dc full"><span class="lbl">State :</span><span>${billingState}${billingStateCode ? ` (${billingStateCode})` : ''}</span></div>` : ''}
    ${billingPincode ? `<div class="dc full"><span class="lbl">PIN Code :</span><span>${billingPincode}</span></div>` : ''}
    ${guestName      ? `<div class="dc"><span class="lbl">Attn :</span><span>${guestName}</span></div>` : ''}
    ${phone          ? `<div class="dc"><span class="lbl">Phone :</span><span>${phone}</span></div>` : ''}
  ` : `
    ${guestName ? `<div class="dc"><span class="lbl">Guest Name :</span><span>${guestName}</span></div>` : ''}
    ${phone     ? `<div class="dc"><span class="lbl">Phone :</span><span>${phone}</span></div>` : ''}
  `;

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>${isEstimate ? 'Services Estimate' : 'Other Services Bill'} — ${invoiceNumber}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
    .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; }

    .hdr { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #16A34A; padding-bottom:8px; margin-bottom:8px; }
    .hdr-name { font-size:18px; font-weight:700; letter-spacing:1px; color:#16A34A; }
    .hdr-logo { max-height:80px; max-width:220px; object-fit:contain; }
    .hdr-logo.pos-left  { position:absolute; left:0; top:0; }
    .hdr-logo.pos-right { position:absolute; right:0; top:0; }
    .hdr-logo.pos-center{ display:block; margin:0 auto 6px; }
    .hdr-sub  { font-size:10px; color:#555; margin-top:2px; line-height:1.6; }
    .hdr-gstin{ font-size:10px; font-weight:600; color:#333; margin-top:3px; }

    .inv-bar { background:#16A34A; color:#fff; text-align:center; font-weight:700;
               font-size:13px; padding:5px 0; letter-spacing:1.5px; margin:8px 0; }

    .sec { background:#16A34A; color:#fff; padding:3.5px 10px; font-weight:700; font-size:10.5px;
           margin-top:8px; letter-spacing:0.3px; }

    .grid { display:grid; grid-template-columns:1fr 1fr; border:1px solid #ccc; border-top:none; }
    .dc   { padding:4px 10px; border-bottom:1px solid #eee; font-size:10.5px; display:flex; gap:5px; }
    .dc:nth-child(odd) { border-right:1px solid #eee; }
    .dc.full { grid-column:1 / -1; }
    .lbl { font-weight:600; min-width:130px; color:#555; flex-shrink:0; }

    table.items { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
    table.items thead th { background:#e0f2f1; padding:5px 8px; text-align:left; border-bottom:1px solid #b2dfdb; font-size:10.5px; }
    table.items th.cr, table.items td.cr { text-align:right; }
    table.items th.cn, table.items td.cn { text-align:center; }
    table.items td { padding:4px 8px; border-bottom:1px solid #f0f0f0; font-size:11px; }
    table.items tfoot td { font-weight:700; background:#f5f5f5; padding:5px 8px; font-size:11px; }

    .totals { border:1px solid #ccc; border-top:none; }
    .tr     { display:flex; justify-content:space-between; padding:4.5px 12px; border-bottom:1px solid #eee; font-size:11px; }
    .tr.disc  { color:#16a34a; }
    .tr.grand { font-weight:700; font-size:12px; background:#e0f2f1; padding:6px 12px; border-bottom:none; }

    .net-band { display:flex; justify-content:space-between; align-items:center;
      background:#16A34A; color:#fff; padding:7px 12px; font-weight:700; font-size:13px; margin-top:8px; }
    .words { padding:5px 10px; border:1px solid #ccc; border-top:none; font-size:10.5px; font-style:italic; color:#444; }

    .badge { display:inline-block; padding:3px 10px; border-radius:4px; font-size:11px; font-weight:700; margin-top:6px; }
    .badge.paid     { background:#dcfce7; color:#16a34a; border:1px solid #bbf7d0; }
    .badge.estimate { background:#fef9c3; color:#854d0e; border:1px solid #fde047; }
    .badge.room     { background:#e0f2fe; color:#1565c0; border:1px solid #93c5fd; }

    .est-watermark { position:fixed; top:38%; left:50%; transform:translate(-50%,-50%) rotate(-35deg);
      font-size:80px; font-weight:900; color:rgba(0,0,0,0.055); white-space:nowrap; pointer-events:none; z-index:0; letter-spacing:6px; }

    .footer { margin-top:28px; display:grid; grid-template-columns:1fr 1fr 1fr; gap:10mm; }
    .sig { text-align:center; }
    .sig-line { border-top:1px solid #555; padding-top:5px; font-size:10px; color:#666; margin-top:18px; }

    /* GST E-Invoice (2026-08-23) — same convention as the other two modules' A4 templates. */
    .einv-block { display:flex; align-items:center; gap:10px; border:1px solid #ccc; padding:8px 10px; margin-top:10px; }
    .einv-qr { width:70px; height:70px; flex-shrink:0; }
    .einv-details { font-size:9.5px; color:#333; line-height:1.6; word-break:break-all; }
    .einv-details .lbl { font-weight:700; }

    @media print {
      body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      .page { padding:8mm 10mm 10mm; }
      @page { size:A4 portrait; margin:5mm; }
    }
  </style>
  <script>window.onload=()=>setTimeout(window.print,350);</script>
  </head><body>
  <div class="page">
    ${isEstimate ? '<div class="est-watermark">ESTIMATE</div>' : ''}

    <div class="hdr">
      ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
      <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
      ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
      ${h.tel   ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
      ${h.email ? `<div class="hdr-sub">E-Mail: ${h.email}</div>` : ''}
      ${h.gstin ? `<div class="hdr-gstin">GSTIN: ${h.gstin}</div>` : ''}
    </div>

    <div class="inv-bar">${isEstimate ? 'OTHER SERVICES — ESTIMATE (DRAFT)' : 'TAX INVOICE'}</div>

    <div class="sec">BILL DETAILS</div>
    <div class="grid">
      <div class="dc"><span class="lbl">Invoice No. :</span><span>${invoiceNumber}</span></div>
      <div class="dc"><span class="lbl">Date &amp; Time :</span><span>${dateStr} ${timeStr}</span></div>
      ${roomNumber ? `<div class="dc"><span class="lbl">Room No. :</span><span>${roomNumber}</span></div>` : ''}
      ${billedToRows}
    </div>

    <div class="sec">SERVICES</div>
    <table class="items">
      <thead><tr>
        <th style="width:36%">Description</th>
        <th class="cn" style="width:16%">SAC/HSN</th>
        <th class="cn" style="width:14%">Date</th>
        <th class="cn" style="width:10%">GST</th>
        <th class="cr" style="width:24%">Amount (₹)</th>
      </tr></thead>
      <tbody>${serviceRows}</tbody>
      <tfoot><tr><td colspan="4" class="cr">Services Subtotal</td><td class="cr">${formatINRPlainDecimal(subtotal)}</td></tr></tfoot>
    </table>

    <div class="totals">
      ${discountAmount > 0 ? `<div class="tr disc"><span>Discount</span><span>−${formatINRDecimal(discountAmount)}</span></div>` : ''}
      ${cgst5 > 0 ? `
      <div class="tr"><span>Services @ 5% Subtotal</span><span>${formatINRDecimal(svc5Total)}</span></div>
      <div class="tr"><span>CGST @ 2.5% (Services @ 5%)</span><span>${formatINRDecimal(cgst5)}</span></div>
      <div class="tr"><span>SGST @ 2.5% (Services @ 5%)</span><span>${formatINRDecimal(cgst5)}</span></div>` : ''}
      ${cgst18 > 0 ? `
      <div class="tr"><span>Services @ 18% Subtotal</span><span>${formatINRDecimal(svc18Total)}</span></div>
      <div class="tr"><span>CGST @ 9% (Services @ 18%)</span><span>${formatINRDecimal(cgst18)}</span></div>
      <div class="tr"><span>SGST @ 9% (Services @ 18%)</span><span>${formatINRDecimal(cgst18)}</span></div>` : ''}
      ${roundOff !== 0 ? `<div class="tr"><span>Round Off</span><span>${roundOff > 0 ? '+' : '−'}₹${formatINRPlainDecimal(Math.abs(roundOff))}</span></div>` : ''}
      <div class="tr grand"><span>Grand Total</span><span>${formatINRDecimal(totalAmount)}</span></div>
    </div>

    <div class="net-band"><span>Net Amount INR</span><span>${formatINRDecimal(totalAmount)}</span></div>
    <div class="words">Amount in Words : INR ${toWords(Math.round(totalAmount))} Only</div>

    <div style="text-align:center;margin-top:6px;">
      <span class="badge ${statusBadgeClass}">${statusBadgeText}</span>
    </div>

    ${!isEstimate && paymentMethod === 'banktransfer' && bankTransferDetails?.bankName ? `
    <div class="sec" style="margin-top:8px;">BANK TRANSFER DETAILS</div>
    <div class="totals">
      <div class="tr"><span>Bank Name</span><span>${bankTransferDetails.bankName}</span></div>
      ${bankTransferDetails.utrId ? `<div class="tr"><span>UTR ID</span><span>${bankTransferDetails.utrId}</span></div>` : ''}
    </div>` : ''}

    ${!isEstimate && paymentMethod === 'upi' && (upiDetails?.transactionId || upiDetails?.app) ? `
    <div class="sec" style="margin-top:8px;">UPI DETAILS</div>
    <div class="totals">
      ${upiDetails.app           ? `<div class="tr"><span>Payment App</span><span>${upiDetails.app}</span></div>` : ''}
      ${upiDetails.transactionId ? `<div class="tr"><span>Transaction ID</span><span>${upiDetails.transactionId}</span></div>` : ''}
    </div>` : ''}

    ${!isEstimate && paymentMethod === 'card' && (cardDetails?.cardNo || cardDetails?.utrId) ? `
    <div class="sec" style="margin-top:8px;">CARD DETAILS</div>
    <div class="totals">
      ${cardDetails.cardNo ? `<div class="tr"><span>Card No.</span><span>${cardDetails.cardNo}</span></div>` : ''}
      ${cardDetails.utrId  ? `<div class="tr"><span>UTR ID</span><span>${cardDetails.utrId}</span></div>` : ''}
    </div>` : ''}

    ${!isEstimate && paymentMethod === 'split' && splitBankLines ? `
    <div class="sec" style="margin-top:8px;">BANK TRANSFER DETAILS</div>
    <div class="totals">${splitBankLines}</div>` : ''}

    ${h.tagline ? `<div style="margin-top:14px;text-align:center;color:#555;font-size:11px;">${h.tagline}</div>` : ''}

    ${einvoice ? `
    <div class="einv-block">
      <img src="${einvoice.qrImage}" alt="e-invoice QR" class="einv-qr" />
      <div class="einv-details">
        <div><span class="lbl">IRN:</span> ${einvoice.irn}</div>
        <div><span class="lbl">Ack No:</span> ${einvoice.ackNo} &nbsp; <span class="lbl">Ack Date:</span> ${einvoice.ackDate}</div>
      </div>
    </div>` : ''}

    <div class="footer">
      <div class="sig"><div class="sig-line">Cashier Signature</div></div>
      <div class="sig"><div class="sig-line">Duty Manager</div></div>
      <div class="sig"><div class="sig-line">Guest Signature</div></div>
    </div>
  </div>
  </body></html>`;
}

export default function HotelWalkInServicesDialog({ open, onClose, onSaved }) {
  const dispatch     = useDispatch();
  const mutating     = useSelector((s) => s.hotel.mutating);
  const serviceTypes = useSelector((s) => s.hotel.serviceTypes);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), not the browser's local/UTC clock.
  const businessDateToday = useSelector((s) => s.businessDate.date);
  const { printConfig } = useAuth();
  const gstRegistered = !!(printConfig?.gstRegistered);
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // ── Guest info ──────────────────────────────────────────────────────
  const [guestName,       setGuestName]       = useState('');
  const [phone,           setPhone]           = useState('');
  const [isCompanyGuest,  setIsCompanyGuest]  = useState(false);
  const [companyName,     setCompanyName]     = useState('');
  const [gstin,           setGstin]           = useState('');
  const [billingAddress,  setBillingAddress]  = useState('');
  // State/State Code/PIN (2026-08-23, agent.md) — required for GST e-invoice generation on a
  // B2B "Other Services" bill; previously no way to capture these at all for this bill type.
  const [billingState,     setBillingState]     = useState('');
  const [billingStateCode, setBillingStateCode] = useState('');
  const [billingPincode,   setBillingPincode]   = useState('');

  // ── Service rows ────────────────────────────────────────────────────
  const [rows,           setRows]           = useState([]);
  const [adding,         setAdding]         = useState(false);
  const [newRow,         setNewRow]         = useState(makeRow());
  const [selectedTypeId, setSelectedTypeId] = useState('');

  // ── Discount — not available for Post to Room (see agent notes: each row there becomes
  //    its own separately-posted bill, so a single whole-bill discount can't be prorated
  //    across them without splitting one discount into multiple bills' numbers) ──────────
  const [discOpen,        setDiscOpen]        = useState(false);
  const [discType,        setDiscType]        = useState('percent');
  const [discValue,       setDiscValue]       = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);

  // ── Payment ─────────────────────────────────────────────────────────
  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [method,        setMethod]        = useState('');
  // Payment Date (2026-10-22, agent.md) — same field/reasoning as Hotel/Restaurant/Banquet's
  // identical addition. Hidden for Post to Room/BTC/HO Advance — nothing collected now.
  const [paymentDate,   setPaymentDate]    = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [isSplit,       setIsSplit]       = useState(false);
  const [splitPayments, setSplitPayments] = useState([{ method: 'cash', amount: '' }, { method: 'upi', amount: '' }]);
  const [cashReceived,  setCashReceived]  = useState('');
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId,    setBankTransferUtrId]    = useState('');
  // UPI / Card detail capture (2026-07-16) — optional, unlike Bank Transfer's required pair.
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [upiApp,           setUpiApp]           = useState('');
  const [cardNo,           setCardNo]           = useState('');
  const [cardUtrId,        setCardUtrId]        = useState('');

  // ── Post to Room ────────────────────────────────────────────────────
  const [hotelBookings, setHotelBookings] = useState([]);
  const [loadingRooms,  setLoadingRooms]  = useState(false);
  const [selectedRoom,  setSelectedRoom]  = useState(null);
  const [roomSearch,    setRoomSearch]    = useState('');

  // ── Room Guest (2026-09-11, agent.md) — a checked-in guest paying immediately (cash/card/UPI)
  // for an Other Services item, NOT posted to their room ledger. Previously staff had to hand-type
  // Guest Name/Phone, which could drift from the room's actual guest and left the bill untagged to
  // any booking. This picker fetches the same checked-in-bookings list as Post to Room, auto-fills
  // guestName/phone from the real booking, and tags hotelBookingId/hotelRoomNumber on the bill
  // (server/controller/hotelBillingController.js settleWalkInBill already accepts these fields
  // for ANY payment method, not just postToRoom — this was previously unreachable from the UI).
  const [isRoomGuest,      setIsRoomGuest]      = useState(false);
  const [roomGuestBooking, setRoomGuestBooking] = useState(null);
  const [roomGuestSearch,  setRoomGuestSearch]  = useState('');

  useEffect(() => { dispatch(fetchServiceTypes()); }, [dispatch]);

  useEffect(() => {
    if (open) {
      setGuestName(''); setPhone('');
      setIsCompanyGuest(false); setCompanyName(''); setGstin(''); setBillingAddress('');
      setBillingState(''); setBillingStateCode(''); setBillingPincode('');
      setRows([]); setAdding(false); setNewRow(makeRow()); setSelectedTypeId('');
      setDiscOpen(false); setDiscType('percent'); setDiscValue(''); setAppliedDiscount(null);
      setMethod(''); setIsSplit(false);
      setSplitPayments([{ method: 'cash', amount: '' }, { method: 'upi', amount: '' }]);
      setCashReceived('');
      setBankTransferBankName(''); setBankTransferUtrId('');
      setUpiTransactionId(''); setUpiApp(''); setCardNo(''); setCardUtrId('');
      setSelectedRoom(null); setRoomSearch(''); setHotelBookings([]);
      setIsRoomGuest(false); setRoomGuestBooking(null); setRoomGuestSearch('');
    }
  }, [open]);

  // Fetch checked-in bookings when Post to Room OR Room Guest is active — both need the same
  // checked-in list, so a single fetch/effect serves both pickers.
  useEffect(() => {
    if (method !== 'post-to-room' && !isRoomGuest) { setSelectedRoom(null); return; }
    setLoadingRooms(true);
    fetchCheckedInBookings()
      .then(setHotelBookings)
      .catch(() => setHotelBookings([]))
      .finally(() => setLoadingRooms(false));
  }, [method, isRoomGuest]);

  // BTC ("Bill To Company") inherently means billing a company — auto-enable Company Guest so
  // GSTIN is captured up front. Without this, staff could save a BTC bill with no GSTIN, and
  // HotelBilling.jsx's Generate E-Invoice action (gated on tx.gstin) would silently never show,
  // even though the bill was billed to a company (tester report, 2026-09-15).
  useEffect(() => {
    if (method === 'btc') setIsCompanyGuest(true);
  }, [method]);

  function toggleRoomGuest(checked) {
    setIsRoomGuest(checked);
    setRoomGuestBooking(null);
    setRoomGuestSearch('');
    setGuestName('');
    setPhone('');
    applyRoomCompanyDetails(null);
  }

  // Company/GST auto-fill from the picked room's own booking (2026-09-11, agent.md) — same
  // "booking wins" precedent ProcessPaymentDialog.jsx already established for Restaurant Post to
  // Room (getCheckedInBookings already selects gstin/companyAddress/companyState/
  // companyStateCode/companyPincode for exactly this reuse). Without this, an Other Services bill
  // for a company-billed room guest carried no GST/company details at all unless staff also
  // manually re-typed them via the separate Company Guest toggle. Passing `null` (room
  // deselected) clears back to a blank/non-company state.
  function applyRoomCompanyDetails(b) {
    const hasGstin = !!b?.gstin;
    setIsCompanyGuest(hasGstin);
    setCompanyName(hasGstin ? (b.companyName || '') : '');
    setGstin(hasGstin ? b.gstin : '');
    setBillingAddress(hasGstin ? (b.companyAddress || '') : '');
    setBillingState(hasGstin ? (b.companyState || '') : '');
    setBillingStateCode(hasGstin ? (b.companyStateCode || '') : '');
    setBillingPincode(hasGstin ? (b.companyPincode || '') : '');
  }

  function selectRoomGuestBooking(b) {
    const isSame = roomGuestBooking?._id === b._id;
    const picked = isSame ? null : b;
    setRoomGuestBooking(picked);
    setGuestName(picked?.guestName || '');
    setPhone(picked?.phone || '');
    applyRoomCompanyDetails(picked);
    if (isSame) setRoomGuestSearch('');
  }

  // ── Calculations — per-service GST rate (2026-09-19: extracted to computeWalkInBillTotals
  // above so HotelBilling.jsx's "Full Edit — Services" can reuse the exact same tax math) ──────
  const isPostToRoomMethod = method === 'post-to-room';
  const { subtotal, discountAmount, taxableValue, svc5Total, svc18Total, cgst5, cgst18, cgstAmount, sgstAmount, taxAmount, roundOff: roundOffValue, totalAmount } =
    useMemo(
      () => computeWalkInBillTotals(rows, { appliedDiscount, gstRegistered, isPostToRoom: isPostToRoomMethod }),
      [rows, appliedDiscount, gstRegistered, isPostToRoomMethod]
    );

  const applyDiscount = () => {
    const val = parseFloat(discValue);
    if (!val || val <= 0) return;
    if (discType === 'percent' && val > 100) return;
    setAppliedDiscount({ type: discType, value: val });
    setDiscValue('');
  };

  const splitTotal     = splitPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const splitRemaining = totalAmount - splitTotal;

  const cashChange = method === 'cash' && !isSplit
    ? Math.max(0, (parseFloat(cashReceived) || 0) - totalAmount)
    : 0;

  const isPostToRoom = method === 'post-to-room' && !isSplit;
  const isBtc        = method === 'btc'          && !isSplit;
  // HO Advance (2026-09-10, agent.md) — same "nothing collected yet" treatment as BTC.
  const isHoAdvance  = method === 'hoadvance'     && !isSplit;
  const isBankTransfer = method === 'banktransfer' && !isSplit;
  const isUpi  = method === 'upi'  && !isSplit;
  const isCard = method === 'card' && !isSplit;

  // BTC split legs need a contact to actually be collectable later (2026-09-19, agent.md) — same
  // requirement whole-bill BTC already enforces (companyName/gstin below), reusing the top-level
  // Company Name/Phone fields rather than a separate btcDetails object (no such field exists on
  // this schema, unlike Room Bill's split-edit dialog).
  const splitBtcLegsValid = !splitPayments.some((p) => p.method === 'btc')
    || companyName.trim() !== '' || phone.trim() !== '';

  const splitBankLegsValid = splitPayments
    .filter((p) => p.method === 'banktransfer')
    .every((p) => p.bankName?.trim() && p.utrId?.trim());
  // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
  // Transfer's always-required fields above, applied to both whole-bill and split legs.
  const splitCardLegsValid = !printConfig?.cardUpiDetailsMandatory || splitPayments
    .filter((p) => p.method === 'card')
    .every((p) => p.cardNo?.trim());
  const splitUpiLegsValid = !printConfig?.cardUpiDetailsMandatory || splitPayments
    .filter((p) => p.method === 'upi')
    .every((p) => p.upiTransactionId?.trim());
  const cardValid = !printConfig?.cardUpiDetailsMandatory || !isCard || cardNo.trim() !== '';
  const upiValid  = !printConfig?.cardUpiDetailsMandatory || !isUpi  || upiTransactionId.trim() !== '';

  // BTC ("Bill To Company") must carry Company Name + GSTIN — without it, HotelBilling.jsx's
  // Generate E-Invoice action (gated on tx.gstin) would never show for a bill that is, by
  // definition, billed to a company (tester report, 2026-09-15).
  const canConfirm = rows.length > 0 && (!isRoomGuest || !!roomGuestBooking)
    && (!isBtc || (companyName.trim() !== '' && gstin.trim() !== '')) && (
    isPostToRoom
      ? !!selectedRoom
      : isSplit
        ? Math.abs(splitRemaining) < 1 && splitBankLegsValid && splitCardLegsValid && splitUpiLegsValid && splitBtcLegsValid
        : isBankTransfer
          ? bankTransferBankName.trim() !== '' && bankTransferUtrId.trim() !== ''
          : isCard
            ? cardValid
            : isUpi
              ? upiValid
              : method === 'cash'
                ? (parseFloat(cashReceived) || 0) >= totalAmount
                : !!method
  );

  const updateSplit = (idx, key, val) =>
    setSplitPayments((prev) => prev.map((p, i) => i === idx ? { ...p, [key]: val } : p));

  function handleTypeSelect(typeId) {
    setSelectedTypeId(typeId);
    if (!typeId) { setNewRow((p) => ({ ...p, serviceName: '', gstRate: 18, sacCode: '' })); return; }
    const st = serviceTypes.find((s) => s._id === typeId);
    if (!st) return;
    setNewRow((p) => ({ ...p, serviceName: st.name, gstRate: resolveGstRate(st.gstRate), sacCode: st.sacCode || '' }));
  }

  function handleServiceNameChange(val) {
    if (selectedTypeId) setSelectedTypeId('');
    setNewRow((p) => ({ ...p, serviceName: val, sacCode: '' }));
  }

  function resetNewRow() { setNewRow(makeRow()); setSelectedTypeId(''); }

  function confirmAdd() {
    if (!newRow.serviceName.trim() || !Number(newRow.amount)) return;
    setRows((prev) => [...prev, { ...newRow, amount: String(Number(newRow.amount)) }]);
    setAdding(false);
    resetNewRow();
  }

  function openEstimateWindow() {
    const printRows = rows.filter((r) => r.serviceName.trim() && Number(r.amount) > 0);
    if (!printRows.length) return;
    const html = buildReceiptHtml({
      invoiceNumber: 'ESTIMATE',
      roomNumber: selectedRoom?.room?.roomNumber || (isRoomGuest && roomGuestBooking ? roomGuestBooking.room?.roomNumber : '') || '',
      guestName, phone, isCompanyGuest, companyName, gstin, billingAddress,
      billingState, billingStateCode, billingPincode,
      services: printRows, subtotal, discountAmount, cgstAmount, sgstAmount, roundOff: roundOffValue, totalAmount,
      paymentMethod: method, splitPayments: [], printConfig, isEstimate: true,
    });
    try {
      const win = window.open('', '_blank', 'width=600,height=800');
      if (win) { win.document.write(html); win.document.close(); }
    } catch (_) { /* popup blocked */ }
  }

  const filteredBookings = hotelBookings.filter((b) => {
    const q = roomSearch.toLowerCase();
    return !q
      || (b.room?.roomNumber || '').toLowerCase().includes(q)
      || (b.guestName || '').toLowerCase().includes(q)
      || (b.phone || '').includes(q);
  });

  const filteredRoomGuestBookings = hotelBookings.filter((b) => {
    const q = roomGuestSearch.toLowerCase();
    return !q
      || (b.room?.roomNumber || '').toLowerCase().includes(q)
      || (b.guestName || '').toLowerCase().includes(q)
      || (b.phone || '').includes(q);
  });

  async function handleConfirm() {
    if (!canConfirm || mutating) return;

    // ── Post to Room flow ─────────────────────────────────────────────
    // One combined bill for the whole session's services (2026-09-11, agent.md) — previously this
    // looped per row, creating a SEPARATE bill number for every service added in one sitting (2
    // services posted together became 2 unrelated Due bills). Cash/Card/UPI below already always
    // billed all rows as one invoice; Post to Room now matches that via the exact same
    // settleWalkInBillEntry call (createOtherServiceBillEntry hit the identical endpoint anyway —
    // both are settleWalkInBill server-side), just with postToRoom:true + the picked room's info.
    if (isPostToRoom && selectedRoom) {
      const result = await dispatch(settleWalkInBillEntry({
        guestName: selectedRoom.guestName || '',
        phone:     selectedRoom.phone || '',
        isCompanyGuest,
        companyName:    isCompanyGuest ? companyName.trim()    : '',
        gstin:          isCompanyGuest ? gstin.trim()          : '',
        billingAddress: isCompanyGuest ? billingAddress.trim() : '',
        billingState:     isCompanyGuest ? billingState.trim()     : '',
        billingStateCode: isCompanyGuest ? billingStateCode.trim() : '',
        billingPincode:   isCompanyGuest ? billingPincode.trim()   : '',
        services: rows.map((r) => ({ serviceName: r.serviceName.trim(), description: r.description.trim(), amount: Number(r.amount), date: r.date || null, gstRate: resolveGstRate(r.gstRate), sacCode: r.sacCode || '' })),
        subtotal, discountAmount, cgstAmount, sgstAmount, taxAmount, roundOff: 0, totalAmount,
        totalPaid: 0,
        hotelBookingId:  selectedRoom.bookingId || selectedRoom._id,
        hotelRoomNumber: selectedRoom.room?.roomNumber || '',
        postToRoom: true,
      }));
      if (settleWalkInBillEntry.rejected.match(result)) {
        dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to post services', severity: 'error' }));
        return;
      }
      const tx = result.payload;
      dispatch(openSnackbar({
        open: true,
        message: `Bill ${tx.invoiceNumber || tx.billNo} (${rows.length} service${rows.length > 1 ? 's' : ''}) posted to Room ${selectedRoom.room?.roomNumber} — ${selectedRoom.guestName} (due at checkout)`,
        severity: 'success',
      }));
      onSaved?.();
      onClose();
      return;
    }

    // ── BTC / Pay Later flow ─────────────────────────────────────────
    const paymentMethod = isSplit ? 'split' : method;
    const splitPaymentsFiltered = isSplit ? splitPayments.filter((p) => parseFloat(p.amount) > 0) : [];

    const payload = {
      guestName: guestName.trim(),
      phone:     phone.trim(),
      isCompanyGuest,
      companyName:    isCompanyGuest ? companyName.trim()    : '',
      gstin:          isCompanyGuest ? gstin.trim()          : '',
      billingAddress: isCompanyGuest ? billingAddress.trim() : '',
      billingState:     isCompanyGuest ? billingState.trim()     : '',
      billingStateCode: isCompanyGuest ? billingStateCode.trim() : '',
      billingPincode:   isCompanyGuest ? billingPincode.trim()   : '',
      services:  rows.map((r) => ({ serviceName: r.serviceName.trim(), description: r.description.trim(), amount: Number(r.amount), date: r.date || null, gstRate: resolveGstRate(r.gstRate), sacCode: r.sacCode || '' })),
      subtotal, discountAmount, cgstAmount, sgstAmount, taxAmount, roundOff: roundOffValue, totalAmount,
      totalPaid: totalAmount,
      paymentMethod,
      // Room Guest (2026-09-11) — tags this immediately-settled bill back to the real checked-in
      // booking/room, same fields settleWalkInBill already accepts for postToRoom bills.
      hotelBookingId:  isRoomGuest && roomGuestBooking ? (roomGuestBooking.bookingId || roomGuestBooking._id) : null,
      hotelRoomNumber: isRoomGuest && roomGuestBooking ? (roomGuestBooking.room?.roomNumber || '') : '',
      splitPayments: splitPaymentsFiltered,
      bankTransferDetails: isBankTransfer
        ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() }
        : {},
      upiDetails: isUpi && (upiTransactionId.trim() || upiApp)
        ? { transactionId: upiTransactionId.trim(), app: upiApp }
        : {},
      cardDetails: isCard && (cardNo.trim() || cardUtrId.trim())
        ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() }
        : {},
      // Payment Date (agent.md, 2026-10-22) — omitted for BTC/HO Advance (nothing collected now).
      ...((isBtc || isHoAdvance) ? {} : { paymentDate }),
    };

    const result = await dispatch(settleWalkInBillEntry(payload));
    if (settleWalkInBillEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to save bill', severity: 'error' }));
      return;
    }

    const tx = result.payload;

    // BTC / HO Advance: no receipt — bill is pending collection
    if (isBtc || isHoAdvance) {
      dispatch(openSnackbar({ open: true, message: `${isHoAdvance ? 'HO Advance' : 'BTC'} bill saved — ${tx.invoiceNumber || tx.billNo} — collect later`, severity: 'success' }));
      onSaved?.();
      onClose();
      return;
    }

    // Cash / Card / UPI: print receipt
    const html = buildReceiptHtml({
      invoiceNumber: tx.invoiceNumber || tx.billNo || '—',
      roomNumber: isRoomGuest && roomGuestBooking ? (roomGuestBooking.room?.roomNumber || '') : '',
      guestName: guestName.trim(), phone: phone.trim(),
      isCompanyGuest, companyName: companyName.trim(), gstin: gstin.trim(), billingAddress: billingAddress.trim(),
      billingState: billingState.trim(), billingStateCode: billingStateCode.trim(), billingPincode: billingPincode.trim(),
      services: rows,
      subtotal, discountAmount, cgstAmount, sgstAmount, roundOff: roundOffValue, totalAmount,
      paymentMethod,
      splitPayments: splitPaymentsFiltered,
      bankTransferDetails: isBankTransfer ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() } : {},
      upiDetails: isUpi ? { transactionId: upiTransactionId.trim(), app: upiApp } : {},
      cardDetails: isCard ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() } : {},
      printConfig,
    });

    try {
      const win = window.open('', '_blank', 'width=600,height=800');
      if (win) { win.document.write(html); win.document.close(); }
      else {
        const blob = new Blob([html], { type: 'text/html' });
        window.open(URL.createObjectURL(blob), '_blank');
      }
    } catch (_) { /* popup blocked */ }

    dispatch(openSnackbar({ open: true, message: `Bill settled — ${tx.invoiceNumber || tx.billNo}`, severity: 'success' }));
    onSaved?.();
    onClose();
  }

  const FIELD_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

  function SectionLabel({ children }) {
    return (
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {children}
        </Typography>
        <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
      </Stack>
    );
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <MiscellaneousServicesRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>Other Services</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Laundry, car, transfers &amp; miscellaneous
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

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {/* ── Guest Info (hidden in Post to Room mode) ── */}
          {!isPostToRoom && (
            <Box>
              <SectionLabel>Guest Info (Optional)</SectionLabel>
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ p: 1.5, borderRadius: 2.5, border: `1.5px solid ${isRoomGuest ? alpha('#1565c0', 0.4) : 'rgba(148,163,184,0.2)'}`,
                    bgcolor: isRoomGuest ? alpha('#1565c0', 0.04) : 'transparent', transition: 'all 0.15s' }}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>Room Guest</Typography>
                    <Typography variant="caption" color="text.secondary">Fetch name &amp; phone from a checked-in room</Typography>
                  </Box>
                  <Switch checked={isRoomGuest} onChange={(e) => toggleRoomGuest(e.target.checked)}
                    sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: '#1565c0' },
                          '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#1565c0' } }} />
                </Stack>

                {isRoomGuest ? (
                  <Stack spacing={1.25}>
                    {roomGuestBooking ? (
                      // Selected — collapse the search box and list down to just the picked
                      // guest, with a Change action to reopen the picker (2026-09-11: previously
                      // the full search field + scrollable list stayed visible below the
                      // selection, which read as if another room still needed picking).
                      <Stack direction="row" alignItems="center" spacing={1.5}
                        sx={{ p: 1.5, borderRadius: 2, border: '2px solid #1565c0', bgcolor: alpha('#1565c0', 0.06) }}>
                        <Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: '#1565c0',
                          display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                          <Typography sx={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
                            {roomGuestBooking.room?.roomNumber || '—'}
                          </Typography>
                        </Box>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1565c0' }}>
                            {roomGuestBooking.guestName || 'Guest'}
                          </Typography>
                          {roomGuestBooking.phone && (
                            <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>{roomGuestBooking.phone}</Typography>
                          )}
                        </Box>
                        <Button size="small" onClick={() => selectRoomGuestBooking(roomGuestBooking)}
                          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#1565c0', flexShrink: 0 }}>
                          Change
                        </Button>
                      </Stack>
                    ) : (
                      <>
                        <TextField size="small" fullWidth placeholder="Search by room no. or guest name…"
                          value={roomGuestSearch} onChange={(e) => setRoomGuestSearch(e.target.value)}
                          InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> }}
                          sx={FIELD_SX} />

                        {loadingRooms ? (
                          <Box sx={{ py: 3, display: 'flex', justifyContent: 'center' }}>
                            <CircularProgress size={24} />
                          </Box>
                        ) : filteredRoomGuestBookings.length === 0 ? (
                          <Box sx={{ py: 3, textAlign: 'center', bgcolor: '#fff', borderRadius: 2, border: '1px dashed', borderColor: 'divider' }}>
                            <HotelRoundedIcon sx={{ fontSize: 32, color: 'text.disabled', mb: 0.5 }} />
                            <Typography variant="caption" color="text.secondary" display="block">
                              No checked-in guests found
                            </Typography>
                          </Box>
                        ) : (
                          <Stack spacing={0.75} sx={{ maxHeight: 240, overflowY: 'auto' }}>
                            {filteredRoomGuestBookings.map((b) => (
                              <Stack key={b._id} direction="row" alignItems="center" spacing={1.5}
                                onClick={() => selectRoomGuestBooking(b)}
                                sx={{
                                  p: 1.5, borderRadius: 2, cursor: 'pointer',
                                  border: '2px solid', borderColor: 'divider',
                                  bgcolor: '#fff',
                                  transition: 'all 0.12s',
                                  '&:hover': { borderColor: '#1565c0', bgcolor: alpha('#1565c0', 0.04) },
                                }}>
                                <Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: '#e3f2fd',
                                  display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                                  <Typography sx={{ fontSize: 14, fontWeight: 800, color: '#1565c0' }}>
                                    {b.room?.roomNumber || '—'}
                                  </Typography>
                                </Box>
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                                    {b.guestName || 'Guest'}
                                  </Typography>
                                  {b.phone && (
                                    <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>{b.phone}</Typography>
                                  )}
                                </Box>
                              </Stack>
                            ))}
                          </Stack>
                        )}
                      </>
                    )}
                  </Stack>
                ) : (
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 12, sm: 7 }}>
                      <Stack spacing={0.75}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest Name</Typography>
                        <TextField fullWidth size="small" placeholder="Guest name"
                          value={guestName} onChange={(e) => setGuestName(e.target.value)} sx={FIELD_SX} />
                      </Stack>
                    </Grid>
                    <Grid size={{ xs: 12, sm: 5 }}>
                      <Stack spacing={0.75}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone</Typography>
                        <TextField fullWidth size="small" placeholder="10-digit number"
                          value={phone} onChange={(e) => setPhone(e.target.value)} sx={FIELD_SX} />
                      </Stack>
                    </Grid>
                  </Grid>
                )}

                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ p: 1.5, borderRadius: 2.5, border: `1.5px solid ${isCompanyGuest ? alpha(ACCENT, 0.4) : 'rgba(148,163,184,0.2)'}`,
                    bgcolor: isCompanyGuest ? alpha(ACCENT, 0.04) : 'transparent', transition: 'all 0.15s' }}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>Company Guest</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {isBtc ? 'Required for BTC — bill in company name with GSTIN' : 'Bill in company name with GSTIN'}
                    </Typography>
                  </Box>
                  <Switch checked={isCompanyGuest} disabled={isBtc} onChange={(e) => setIsCompanyGuest(e.target.checked)}
                    sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: ACCENT },
                          '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: ACCENT } }} />
                </Stack>

                {isCompanyGuest && (
                  <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: alpha(ACCENT, 0.04), border: `1px solid ${alpha(ACCENT, 0.2)}` }}>
                    <Stack spacing={1.5}>
                      <Stack spacing={0.75}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company Name *</Typography>
                        <TextField fullWidth size="small" placeholder="e.g. Sunrise Travels Pvt. Ltd."
                          value={companyName} onChange={(e) => setCompanyName(e.target.value)} sx={FIELD_SX} />
                      </Stack>
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          {/* GstinField has its own floating label + checksum validation +
                              auto-fill (2026-08-23, agent.md) — established exception to this
                              dialog's own Typography-caption-above convention, same as every
                              other GstinField usage in the app. */}
                          <GstinField fullWidth size="small" label="GSTIN"
                            value={gstin} onChange={(e) => setGstin(e.target.value)}
                            onAutoFill={(data) => {
                              setCompanyName((p) => data.tradeName || data.legalName || p);
                              setBillingAddress((p) => data.address || p);
                              setBillingState((p) => data.state || p);
                              setBillingStateCode((p) => data.stateCode || p);
                              setBillingPincode((p) => data.pincode || p);
                            }}
                            sx={FIELD_SX} />
                        </Grid>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <Stack spacing={0.75}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Billing Address</Typography>
                            <TextField fullWidth size="small" placeholder="City / State"
                              value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} sx={FIELD_SX} />
                          </Stack>
                        </Grid>
                      </Grid>
                      {/* State/State Code/PIN (2026-08-23, agent.md) — required for GST
                          e-invoice generation on a B2B "Other Services" bill. */}
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 12, sm: 5 }}>
                          <Stack spacing={0.75}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>State</Typography>
                            <TextField fullWidth size="small"
                              value={billingState} onChange={(e) => setBillingState(e.target.value)} sx={FIELD_SX} />
                          </Stack>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <Stack spacing={0.75}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>State Code</Typography>
                            <TextField fullWidth size="small"
                              value={billingStateCode} onChange={(e) => setBillingStateCode(e.target.value)} sx={FIELD_SX} />
                          </Stack>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 4 }}>
                          <Stack spacing={0.75}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>PIN Code</Typography>
                            <TextField fullWidth size="small"
                              value={billingPincode} onChange={(e) => setBillingPincode(e.target.value)} sx={FIELD_SX} />
                          </Stack>
                        </Grid>
                      </Grid>
                    </Stack>
                  </Box>
                )}
              </Stack>
            </Box>
          )}

          {/* ── Services ── */}
          <Box>
            <SectionLabel>Services</SectionLabel>
            <Stack spacing={1}>

              {rows.length === 0 && !adding && (
                <Box sx={{ py: 3, textAlign: 'center', bgcolor: '#fff', borderRadius: 2, border: '1px dashed', borderColor: 'divider' }}>
                  <MiscellaneousServicesRoundedIcon sx={{ fontSize: 32, color: 'text.disabled', mb: 0.5 }} />
                  <Typography variant="caption" color="text.secondary" display="block">
                    No services added yet
                  </Typography>
                </Box>
              )}

              {rows.map((r) => (
                <Stack key={r.id} direction="row" spacing={1} alignItems="flex-start"
                  sx={{ p: 1.5, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                      <Typography sx={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{r.serviceName}</Typography>
                      <Chip
                        label={`GST ${resolveGstRate(r.gstRate)}%`}
                        size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700,
                          bgcolor: alpha(GST_RATE_COLOR[resolveGstRate(r.gstRate)], 0.1),
                          color:   GST_RATE_COLOR[resolveGstRate(r.gstRate)] }}
                      />
                    </Stack>
                    {r.description ? (
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.2 }}>{r.description}</Typography>
                    ) : null}
                    {r.date && (
                      <Typography sx={{ fontSize: 11, color: 'text.disabled', mt: 0.25 }}>
                        {new Date(String(r.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}
                      </Typography>
                    )}
                  </Box>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: ACCENT, minWidth: 80, textAlign: 'right', flexShrink: 0, pt: 0.25 }}>
                    ₹{Number(r.amount).toLocaleString('en-IN')}
                  </Typography>
                  <IconButton size="small" onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}
                    sx={{ color: 'text.disabled', '&:hover': { color: 'error.main' }, flexShrink: 0 }}>
                    <DeleteOutlineRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>
              ))}

              {adding && (
                <Box sx={{ p: 2, bgcolor: alpha(ACCENT, 0.04), borderRadius: 2, border: `1.5px dashed ${alpha(ACCENT, 0.35)}` }}>
                  <Stack spacing={1.5}>

                    {/* Service Type — dropdown select */}
                    <Box>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                        Service Type
                        <Typography component="span" variant="caption" sx={{ fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
                          (select to auto-fill name &amp; GST)
                        </Typography>
                      </Typography>
                      <Select
                        size="small" fullWidth displayEmpty
                        value={selectedTypeId}
                        onChange={(e) => handleTypeSelect(e.target.value)}
                        disabled={!selectedTypeId && !!newRow.serviceName}
                        sx={{ bgcolor: '#fff', borderRadius: 2, fontSize: 13 }}
                      >
                        <MenuItem value=""><em style={{ color: '#aaa' }}>— Select a service type —</em></MenuItem>
                        {serviceTypes.map((st) => (
                          <MenuItem key={st._id} value={st._id}>
                            {st.name}
                            <Chip
                              label={`${resolveGstRate(st.gstRate)}% GST`}
                              size="small"
                              sx={{ ml: 1, height: 17, fontSize: 10, fontWeight: 700,
                                bgcolor: alpha(GST_RATE_COLOR[resolveGstRate(st.gstRate)], 0.12),
                                color:   GST_RATE_COLOR[resolveGstRate(st.gstRate)] }}
                            />
                          </MenuItem>
                        ))}
                        {serviceTypes.length === 0 && (
                          <MenuItem disabled>
                            <Typography variant="caption" color="text.disabled" sx={{ fontStyle: 'italic' }}>
                              No service types — add them in Hotel Masters
                            </Typography>
                          </MenuItem>
                        )}
                      </Select>
                      {!selectedTypeId && !!newRow.serviceName && (
                        <Typography variant="caption" sx={{ color: 'text.disabled', mt: 0.5, display: 'block' }}>
                          Clear the service name below to use the dropdown
                        </Typography>
                      )}
                    </Box>

                    {/* GST rate selector — disabled when a service type is selected */}
                    <Box>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 0.75, display: 'block' }}>
                        GST Rate *
                        {selectedTypeId && (
                          <Typography component="span" variant="caption" sx={{ fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
                            (set by service type)
                          </Typography>
                        )}
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        {[0, 5, 18].map((rate) => (
                          <Chip
                            key={rate}
                            label={`${rate}% GST`}
                            size="small"
                            onClick={() => { if (!selectedTypeId) setNewRow((p) => ({ ...p, gstRate: rate })); }}
                            sx={{
                              fontSize: 11.5, fontWeight: 700,
                              cursor:  selectedTypeId ? 'default' : 'pointer',
                              opacity: selectedTypeId && newRow.gstRate !== rate ? 0.38 : 1,
                              bgcolor: newRow.gstRate === rate ? GST_RATE_COLOR[rate] : '#fff',
                              color:   newRow.gstRate === rate ? '#fff' : 'text.primary',
                              border:  `1px solid ${newRow.gstRate === rate ? GST_RATE_COLOR[rate] : 'rgba(0,0,0,0.18)'}`,
                              '&:hover': { opacity: selectedTypeId ? undefined : 0.88 },
                            }}
                          />
                        ))}
                      </Stack>
                    </Box>

                    <Divider sx={{ my: 0.25 }} />

                    {/* Service Name + Date */}
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                      <Stack spacing={0.75} sx={{ flex: 1 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                          Service Name *
                          {selectedTypeId && (
                            <Typography component="span" variant="caption" sx={{ fontWeight: 400, color: 'text.disabled', ml: 0.75 }}>
                              (type to use custom name)
                            </Typography>
                          )}
                        </Typography>
                        <TextField
                          autoFocus size="small" placeholder="e.g. Car / Transfer"
                          value={newRow.serviceName}
                          onChange={(e) => handleServiceNameChange(e.target.value)}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                        />
                      </Stack>
                      <Stack spacing={0.75}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
                        <TextField
                          size="small" type="date"
                          value={newRow.date}
                          onChange={(e) => setNewRow((p) => ({ ...p, date: e.target.value }))}
                          InputLabelProps={{ shrink: true }}
                          sx={{ width: { xs: '100%', sm: 150 }, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                        />
                      </Stack>
                    </Stack>

                    {/* Description + Amount + actions */}
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-end">
                      <Stack spacing={0.75} sx={{ flex: 1 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Description / Notes</Typography>
                        <TextField
                          size="small" placeholder="e.g. Airport pickup 08:00"
                          value={newRow.description}
                          onChange={(e) => setNewRow((p) => ({ ...p, description: e.target.value }))}
                          onKeyDown={(e) => e.key === 'Enter' && confirmAdd()}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                        />
                      </Stack>
                      <Stack spacing={0.75} sx={{ minWidth: 130 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Amount *</Typography>
                        <TextField
                          size="small" placeholder="0.00" type="number"
                          value={newRow.amount}
                          onChange={(e) => setNewRow((p) => ({ ...p, amount: e.target.value }))}
                          onKeyDown={(e) => e.key === 'Enter' && confirmAdd()}
                          InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                        />
                      </Stack>
                      <Stack direction="row" spacing={0.75} pb={0.125}>
                        <IconButton size="small" onClick={confirmAdd}
                          disabled={!newRow.serviceName.trim() || !Number(newRow.amount)}
                          sx={{ color: '#fff', bgcolor: ACCENT, borderRadius: 2,
                            '&:hover': { bgcolor: '#1b5e20' },
                            '&.Mui-disabled': { bgcolor: 'action.disabledBackground' } }}>
                          <CheckRoundedIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" onClick={() => { setAdding(false); resetNewRow(); }}
                          sx={{ color: 'text.disabled', borderRadius: 2 }}>
                          <CloseRoundedIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>

                  </Stack>
                </Box>
              )}

              <Button startIcon={<AddRoundedIcon />}
                onClick={() => { setAdding(true); resetNewRow(); }}
                disabled={adding}
                sx={{ alignSelf: 'flex-start', borderRadius: 2, textTransform: 'none', fontWeight: 700,
                  color: ACCENT, '&:hover': { bgcolor: alpha(ACCENT, 0.07) } }}>
                Add Service
              </Button>
            </Stack>
          </Box>

          {/* ── Bill Summary — shown for Post to Room too (2026-08-11) so staff can see/apply
              a discount before posting; the room picker below shows where it gets charged. ── */}
          {rows.length > 0 && (
            <Box>
              <SectionLabel>Bill Summary</SectionLabel>
              <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack sx={{ p: 2 }} spacing={0.75}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="text.secondary">Services Total</Typography>
                    <Typography variant="body2" fontWeight={600}>₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Typography>
                  </Stack>
                  {discountAmount > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="body2" sx={{ color: '#16a34a' }}>
                        Discount ({appliedDiscount?.type === 'percent' ? `${appliedDiscount.value}%` : 'Flat'})
                      </Typography>
                      <Typography variant="body2" fontWeight={600} sx={{ color: '#16a34a' }}>
                        −₹{discountAmount.toFixed(2)}
                      </Typography>
                    </Stack>
                  )}
                  {/* Split by actual rate (2026-07-31 fix) — services can be 5% or 18% (Service
                      Type master), so a flat "@ 9%" label was wrong whenever a 5%-rate service
                      was involved; the amount was always computed correctly per-slab, only the
                      label was hardcoded. Mirrors HotelBillingDialog's accomCgst5/accomCgst18
                      conditional rows. */}
                  {cgst5 > 0 && (
                    <>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">Services @ 5% Subtotal</Typography>
                        <Typography variant="body2" fontWeight={600}>₹{svc5Total.toFixed(2)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">CGST @ 2.5% (Services @ 5%)</Typography>
                        <Typography variant="body2">₹{cgst5.toFixed(2)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">SGST @ 2.5% (Services @ 5%)</Typography>
                        <Typography variant="body2">₹{cgst5.toFixed(2)}</Typography>
                      </Stack>
                    </>
                  )}
                  {cgst18 > 0 && (
                    <>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">Services @ 18% Subtotal</Typography>
                        <Typography variant="body2" fontWeight={600}>₹{svc18Total.toFixed(2)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">CGST @ 9% (Services @ 18%)</Typography>
                        <Typography variant="body2">₹{cgst18.toFixed(2)}</Typography>
                      </Stack>
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="body2" color="text.secondary">SGST @ 9% (Services @ 18%)</Typography>
                        <Typography variant="body2">₹{cgst18.toFixed(2)}</Typography>
                      </Stack>
                    </>
                  )}
                  {roundOffValue !== 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="body2" color="text.secondary">Round Off</Typography>
                      <Typography variant="body2">
                        {roundOffValue > 0 ? '+' : '−'}₹{Math.abs(roundOffValue).toFixed(2)}
                      </Typography>
                    </Stack>
                  )}
                </Stack>
                <Divider />
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ px: 2, py: 1.5, bgcolor: alpha(ACCENT, 0.05) }}>
                  <Typography fontWeight={700}>Grand Total</Typography>
                  <Typography variant="h5" fontWeight={800} sx={{ color: ACCENT }}>
                    ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Stack>
              </Box>

              {/* ── Discount ── */}
              <Box sx={{ mt: 1.25, borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.2)', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setDiscOpen((v) => !v)}
                  sx={{ px: 2, py: 1.25, cursor: 'pointer', bgcolor: alpha(ACCENT, 0.04), '&:hover': { bgcolor: alpha(ACCENT, 0.08) } }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <DiscountRoundedIcon sx={{ color: ACCENT, fontSize: 18 }} />
                    <Typography variant="subtitle2" fontWeight={700}>Discount</Typography>
                    {appliedDiscount && (
                      <Chip size="small" label={`−₹${discountAmount.toFixed(2)}`}
                        sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: alpha(ACCENT, 0.12), color: ACCENT }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25 }}>
                    {discOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 18 }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />}
                  </IconButton>
                </Stack>
                <Collapse in={discOpen}>
                  <Box sx={{ p: 2 }}>
                    {appliedDiscount ? (
                      <Stack direction="row" justifyContent="space-between" alignItems="center"
                        sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha(ACCENT, 0.07), border: `1px solid ${alpha(ACCENT, 0.2)}` }}>
                        <Typography variant="body2" sx={{ color: ACCENT, fontWeight: 600 }}>
                          {appliedDiscount.type === 'percent' ? `${appliedDiscount.value}% off` : `₹${appliedDiscount.value} flat off`} (−₹{discountAmount.toFixed(2)})
                        </Typography>
                        <Button size="small" color="error" onClick={() => setAppliedDiscount(null)}>Remove</Button>
                      </Stack>
                    ) : (
                      <Stack spacing={1.5}>
                        <Stack direction="row" spacing={1}>
                          <Button size="small" variant={discType === 'percent' ? 'contained' : 'outlined'}
                            onClick={() => setDiscType('percent')} sx={{ borderRadius: 2, flex: 1, textTransform: 'none' }}>% Percent</Button>
                          <Button size="small" variant={discType === 'flat' ? 'contained' : 'outlined'}
                            onClick={() => setDiscType('flat')} sx={{ borderRadius: 2, flex: 1, textTransform: 'none' }}>₹ Flat</Button>
                        </Stack>
                        <Stack direction="row" spacing={1}>
                          <TextField size="small" type="number" fullWidth value={discValue}
                            onChange={(e) => setDiscValue(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && applyDiscount()}
                            placeholder={discType === 'percent' ? 'e.g. 10' : 'e.g. 100'}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                          <Button variant="contained" onClick={applyDiscount}
                            disabled={!discValue || parseFloat(discValue) <= 0}
                            sx={{ px: 3, borderRadius: 2, textTransform: 'none', flexShrink: 0, bgcolor: ACCENT, '&:hover': { bgcolor: '#1b5e20' } }}>
                            Apply
                          </Button>
                        </Stack>
                      </Stack>
                    )}
                  </Box>
                </Collapse>
              </Box>

              {/* Print Estimate — before staff selects payment mode. The real final bill (with
                  its actual bill number) auto-prints right after Confirm below; there used to be
                  a second "Print Final Bill" preview button here that printed a fake 'FINAL'
                  placeholder instead of a real bill number before anything was actually saved —
                  removed 2026-07-10, this Estimate button already covers the pre-payment preview
                  need without pretending to be a real invoice. */}
              <Stack direction="row" spacing={1} sx={{ mt: 1.25 }} flexWrap="wrap">
                <Button
                  size="small" variant="outlined"
                  startIcon={<PrintRoundedIcon sx={{ fontSize: 15 }} />}
                  onClick={openEstimateWindow}
                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, fontSize: 12,
                    borderColor: alpha(ACCENT, 0.45), color: ACCENT,
                    '&:hover': { borderColor: ACCENT, bgcolor: alpha(ACCENT, 0.05) } }}>
                  Print Estimate
                </Button>
              </Stack>
            </Box>
          )}

          {/* ── Post to Room — room picker ── */}
          {rows.length > 0 && isPostToRoom && (
            <Box>
              <SectionLabel>Select Room to Post</SectionLabel>
              <Stack spacing={1.25}>
                {selectedRoom ? (
                  // Selected — collapse straight to the picked room (2026-09-11, agent.md), same
                  // pattern as the Room Guest picker above: a room carried in from Room Guest (or
                  // just picked here) shouldn't leave the full search + list sitting open below it.
                  <Stack direction="row" alignItems="center" spacing={1.5}
                    sx={{ p: 1.5, borderRadius: 2, border: '2px solid #1565c0', bgcolor: alpha('#1565c0', 0.06) }}>
                    <Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: '#1565c0',
                      display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <Typography sx={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
                        {selectedRoom.room?.roomNumber || '—'}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1565c0' }}>
                        {selectedRoom.guestName || 'Guest'}
                      </Typography>
                      {selectedRoom.phone && (
                        <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>{selectedRoom.phone}</Typography>
                      )}
                    </Box>
                    <Button size="small" onClick={() => { setSelectedRoom(null); applyRoomCompanyDetails(null); }}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#1565c0', flexShrink: 0 }}>
                      Change
                    </Button>
                  </Stack>
                ) : (
                  <>
                    <TextField size="small" fullWidth placeholder="Search by room no. or guest name…"
                      value={roomSearch} onChange={(e) => setRoomSearch(e.target.value)}
                      InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> }}
                      sx={FIELD_SX} />

                    {loadingRooms ? (
                      <Box sx={{ py: 3, display: 'flex', justifyContent: 'center' }}>
                        <CircularProgress size={24} />
                      </Box>
                    ) : filteredBookings.length === 0 ? (
                      <Box sx={{ py: 3, textAlign: 'center', bgcolor: '#fff', borderRadius: 2, border: '1px dashed', borderColor: 'divider' }}>
                        <HotelRoundedIcon sx={{ fontSize: 32, color: 'text.disabled', mb: 0.5 }} />
                        <Typography variant="caption" color="text.secondary" display="block">
                          No checked-in guests found
                        </Typography>
                      </Box>
                    ) : (
                      <Stack spacing={0.75} sx={{ maxHeight: 240, overflowY: 'auto' }}>
                        {filteredBookings.map((b) => (
                          <Stack key={b._id} direction="row" alignItems="center" spacing={1.5}
                            onClick={() => { setSelectedRoom(b); applyRoomCompanyDetails(b); }}
                            sx={{
                              p: 1.5, borderRadius: 2, cursor: 'pointer',
                              border: '2px solid', borderColor: 'divider',
                              bgcolor: '#fff',
                              transition: 'all 0.12s',
                              '&:hover': { borderColor: '#1565c0', bgcolor: alpha('#1565c0', 0.04) },
                            }}>
                            <Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: '#e3f2fd',
                              display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                              <Typography sx={{ fontSize: 14, fontWeight: 800, color: '#1565c0' }}>
                                {b.room?.roomNumber || '—'}
                              </Typography>
                            </Box>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography sx={{ fontSize: 13, fontWeight: 700 }}>
                                {b.guestName || 'Guest'}
                              </Typography>
                              {b.phone && (
                                <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>{b.phone}</Typography>
                              )}
                            </Box>
                          </Stack>
                        ))}
                      </Stack>
                    )}
                  </>
                )}

                {selectedRoom && (
                  <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha('#1565c0', 0.06), border: `1px solid ${alpha('#1565c0', 0.25)}` }}>
                    <Typography sx={{ fontSize: 12, color: '#1565c0', fontWeight: 600 }}>
                      ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} will be posted to Room {selectedRoom.room?.roomNumber} — {selectedRoom.guestName} and settled at checkout.
                    </Typography>
                  </Box>
                )}
              </Stack>
            </Box>
          )}

          {/* ── Payment ── */}
          {rows.length > 0 && (
            <Box>
              <SectionLabel>Payment</SectionLabel>
              <Stack spacing={1.5}>

                {/* Method tiles */}
                {!isSplit && (
                  <Grid container spacing={1}>
                    {PAYMENT_METHODS.map((pm) => {
                      const Icon = pm.icon;
                      const sel  = method === pm.id;
                      return (
                        <Grid key={pm.id} size={{ xs: 4 }}>
                          <Box onClick={() => {
                            setMethod(pm.id); setCashReceived('');
                            // Room Guest already picked one (2026-09-11, agent.md) — carry it
                            // straight into Post to Room's own picker instead of making staff
                            // find/select the same room twice.
                            setSelectedRoom(pm.id === 'post-to-room' && isRoomGuest && roomGuestBooking ? roomGuestBooking : null);
                          }} sx={{
                            p: 1.25, borderRadius: 2.5, cursor: 'pointer',
                            border: `2px solid ${sel ? pm.color : 'rgba(148,163,184,0.22)'}`,
                            bgcolor: sel ? `${pm.color}12` : 'transparent',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5,
                            transition: 'all 0.15s',
                            '&:hover': { borderColor: pm.color, bgcolor: `${pm.color}08` },
                          }}>
                            <Icon sx={{ color: sel ? pm.color : '#94a3b8', fontSize: 20 }} />
                            <Typography variant="caption" fontWeight={700} sx={{ color: sel ? pm.color : '#475569', textAlign: 'center', fontSize: 10, lineHeight: 1.3 }}>
                              {pm.label}
                            </Typography>
                            {sel && <CheckCircleRoundedIcon sx={{ fontSize: 13, color: pm.color }} />}
                          </Box>
                        </Grid>
                      );
                    })}
                  </Grid>
                )}

                {/* Bank Transfer extra fields */}
                {isBankTransfer && (
                  <Stack spacing={1.5}>
                    <TextField size="small" fullWidth label="Bank Name *" value={bankTransferBankName}
                      onChange={(e) => setBankTransferBankName(e.target.value)} error={!bankTransferBankName.trim()}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                    <TextField size="small" fullWidth label="UTR ID *" value={bankTransferUtrId}
                      onChange={(e) => setBankTransferUtrId(e.target.value)} error={!bankTransferUtrId.trim()}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                  </Stack>
                )}

                {/* UPI extra fields — Transaction ID mandatory only when tenant has Card/UPI Details Mandatory on */}
                {isUpi && (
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

                {/* Card extra fields — Card No. mandatory only when tenant has Card/UPI Details Mandatory on */}
                {isCard && (
                  <Stack spacing={1.5}>
                    <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={cardNo}
                      onChange={(e) => setCardNo(e.target.value)}
                      error={printConfig?.cardUpiDetailsMandatory && !cardNo.trim()}
                      helperText={printConfig?.cardUpiDetailsMandatory && !cardNo.trim() ? 'Required' : ''}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                    <TextField size="small" fullWidth label="UTR ID (optional)" value={cardUtrId}
                      onChange={(e) => setCardUtrId(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                  </Stack>
                )}

                {/* Payment Date — not available for Post to Room, BTC, or HO Advance (nothing
                    actually collected now) */}
                {!isPostToRoom && !isBtc && !isHoAdvance && (
                  <TextField size="small" fullWidth type="date" label="Payment Date" value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                )}

                {/* Split toggle — not available for Post to Room, BTC, or HO Advance */}
                {!isPostToRoom && !isBtc && !isHoAdvance && (
                  <Stack direction="row" justifyContent="space-between" alignItems="center"
                    sx={{ p: 1.5, borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.2)' }}>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
                      <Typography variant="caption" color="text.secondary">Collect from multiple methods</Typography>
                    </Box>
                    <Switch checked={isSplit} onChange={(e) => setIsSplit(e.target.checked)} color="warning" />
                  </Stack>
                )}

                {/* Split rows */}
                {isSplit && (
                  <Stack spacing={1.5}>
                    {splitPayments.map((sp, idx) => (
                      <Stack key={idx} spacing={1}>
                        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
                          <ToggleButtonGroup size="small" exclusive value={sp.method}
                            onChange={(_, val) => { if (val) updateSplit(idx, 'method', val); }}
                            sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                              border: '1px solid rgba(148,163,184,0.28) !important', px: 1.5, fontWeight: 600, fontSize: 12 } }}>
                            <ToggleButton value="cash">Cash</ToggleButton>
                            <ToggleButton value="card">Card</ToggleButton>
                            <ToggleButton value="upi">UPI</ToggleButton>
                            <ToggleButton value="banktransfer">Bank Transfer</ToggleButton>
                            {/* BTC/HO Advance as split legs (2026-09-19, agent.md, explicit request) —
                                same fields already required for a whole-bill BTC (companyName/phone),
                                reused here rather than a separate btcDetails object, since this
                                schema has never had one — see canConfirm's splitBtcLegsValid check. */}
                            <ToggleButton value="btc">BTC</ToggleButton>
                            <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                          </ToggleButtonGroup>
                          <TextField size="small" type="number" placeholder={`Amount ${idx + 1}`}
                            value={sp.amount}
                            onChange={(e) => updateSplit(idx, 'amount', e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><CurrencyRupeeRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                            sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                        </Stack>
                        {sp.method === 'banktransfer' && (
                          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                            <TextField size="small" fullWidth label="Bank Name *" value={sp.bankName || ''}
                              onChange={(e) => updateSplit(idx, 'bankName', e.target.value)}
                              error={!sp.bankName?.trim()}
                              sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                            <TextField size="small" fullWidth label="UTR ID *" value={sp.utrId || ''}
                              onChange={(e) => updateSplit(idx, 'utrId', e.target.value)}
                              error={!sp.utrId?.trim()}
                              sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                          </Stack>
                        )}
                        {sp.method === 'upi' && (
                          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                            <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={sp.upiTransactionId || ''}
                              onChange={(e) => updateSplit(idx, 'upiTransactionId', e.target.value)}
                              error={printConfig?.cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()}
                              sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                            <TextField size="small" fullWidth select label="Payment App (optional)" value={sp.upiApp || ''}
                              onChange={(e) => updateSplit(idx, 'upiApp', e.target.value)}
                              sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}>
                              <MenuItem value="">—</MenuItem>
                              {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                            </TextField>
                          </Stack>
                        )}
                        {sp.method === 'card' && (
                          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                            <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={sp.cardNo || ''}
                              onChange={(e) => updateSplit(idx, 'cardNo', e.target.value)}
                              error={printConfig?.cardUpiDetailsMandatory && !sp.cardNo?.trim()}
                              sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                            <TextField size="small" fullWidth label="UTR ID (optional)" value={sp.cardUtrId || ''}
                              onChange={(e) => updateSplit(idx, 'cardUtrId', e.target.value)}
                              sx={{ flex: 1, minWidth: 160, '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
                          </Stack>
                        )}
                        {(sp.method === 'btc' || sp.method === 'hoadvance') && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                            This portion (₹{parseFloat(sp.amount) || 0}) is collected later — {sp.method === 'btc' ? 'billed to the company' : 'against HO Advance'}. Company Name and Phone above are used as the contact.
                          </Typography>
                        )}
                      </Stack>
                    ))}
                    <Button size="small" variant="outlined"
                      onClick={() => setSplitPayments((prev) => [...prev, { method: 'cash', amount: '' }])}
                      sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, alignSelf: 'flex-start' }}>
                      + Add Split
                    </Button>
                    <Box sx={{ p: 1.5, borderRadius: 2.5,
                      bgcolor:  Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.07)'  : 'rgba(255,107,53,0.07)',
                      border: `1px solid ${Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.22)' : 'rgba(255,107,53,0.22)'}` }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="subtitle2">
                          {Math.abs(splitRemaining) < 1 ? 'Balanced ✓' : 'Remaining'}
                        </Typography>
                        <Typography variant="h4" fontWeight={800}
                          sx={{ color: Math.abs(splitRemaining) < 1 ? '#16a34a' : '#FF6B35' }}>
                          {Math.abs(splitRemaining) < 1 ? '₹0.00' : `₹${splitRemaining.toFixed(2)}`}
                        </Typography>
                      </Stack>
                    </Box>
                  </Stack>
                )}

                {/* Cash received */}
                {method === 'cash' && !isSplit && (
                  <Stack spacing={1.5}>
                    <Stack spacing={0.75}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cash Received</Typography>
                      <TextField size="small" fullWidth type="number" placeholder="Enter cash amount"
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        InputProps={{ startAdornment: <InputAdornment position="start"><CurrencyRupeeRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2.5 } }} />
                    </Stack>
                    {cashChange > 0 && (
                      <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: 'rgba(22,163,74,0.07)', border: '1px solid rgba(22,163,74,0.22)' }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Typography variant="subtitle2">Change to return</Typography>
                          <Typography variant="h5" fontWeight={800} sx={{ color: '#16a34a' }}>
                            ₹{cashChange.toFixed(2)}
                          </Typography>
                        </Stack>
                      </Box>
                    )}
                  </Stack>
                )}

              </Stack>
            </Box>
          )}

        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button onClick={onClose} color="secondary" sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleConfirm}
          disabled={!canConfirm || mutating}
          startIcon={mutating
            ? <CircularProgress size={16} color="inherit" />
            : isPostToRoom ? <HotelRoundedIcon /> : (isBtc || isHoAdvance) ? <IconCashEdit /> : <PrintRoundedIcon />}
          sx={{
            borderRadius: 2, px: 3,
            background: isPostToRoom
              ? 'linear-gradient(135deg, #1565c0 0%, #1976d2 100%)'
              : isBtc
              ? 'linear-gradient(135deg, #b45309 0%, #f7931a 100%)'
              : isHoAdvance
              ? 'linear-gradient(135deg, #7e22ce 0%, #9333ea 100%)'
              : GRADIENT,
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
          }}
        >
          {mutating ? 'Processing…' : isPostToRoom ? 'Post to Room' : isBtc ? 'Save as BTC' : isHoAdvance ? 'Save as HO Advance' : 'Print & Collect'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
