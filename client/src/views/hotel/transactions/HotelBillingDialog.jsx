import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { gstRateEachSide, resolveGstRate } from '../../../utils/hotelGst';
import { formatINR, formatINRPlain, formatINRDecimal, formatINRPlainDecimal } from '../../../utils/currency';
import {
  settleHotelBillEntry,
  fetchInventoryItems,
  fetchInventoryStock,
  fetchCompanies,
  recordInventoryCheckoutUsageEntry,
  appendOtherServicesEntry,
  updateOtherServicesEntry,
} from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import * as hotelApi from '../../../api/hotel';
import CompanyAutocompleteField from '../../../ui-component/CompanyAutocompleteField';
import { fetchBanquetReservation } from '../../../api/banquet';
// Print Excluded Bills (2026-08-16) — reprints a "Show in bill" section's original bill(s)
// straight from this panel when that switch is off, instead of staff having to go find it in the
// Restaurant Billing Register / Other Services tab / Banquet Invoice list. Reuses each module's
// own already-tested print builder rather than inventing a new template per bill type (agent.md §3).
import { printReceiptsInBrowser, printA4ReceiptsInBrowser, withAbsoluteLogo } from '../../restaurant/tables/utils';
import { duplicateBodyForTwoCopies } from '../../../utils/printCopies';
import PrintAllSplitBillsDialog from '../../restaurant/tables/components/PrintAllSplitBillsDialog';
import { buildReceiptHtml as buildOtherServiceReceiptHtml } from './HotelWalkInServicesDialog';
import { printBanquetInvoice } from '../../banquet/BanquetInvoice';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DiscountRoundedIcon from '@mui/icons-material/DiscountRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import ReceiptRoundedIcon from '@mui/icons-material/ReceiptRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Grid from '@mui/system/Grid';
import { alpha } from '@mui/material/styles';
import { categoryColor } from '../inventoryCategoryColor';

// ─── Constants ────────────────────────────────────────────────────────────────

const HOTEL_SAC = '996311';

const PAYMENT_METHODS = [
  { id: 'cash',         label: 'Cash',           icon: LocalAtmRoundedIcon,       color: '#16a34a' },
  { id: 'card',         label: 'Card',           icon: CreditCardRoundedIcon,     color: '#2563eb' },
  { id: 'upi',          label: 'UPI',            icon: QrCodeRoundedIcon,         color: '#7c3aed' },
  { id: 'banktransfer', label: 'Bank Transfer',  icon: AccountBalanceRoundedIcon, color: '#0ea5e9' },
  { id: 'btc',          label: 'BTC — Pay Later', icon: ScheduleRoundedIcon,      color: '#f7931a' },
  // HO Advance (2026-08-11) — extended from Restaurant (Tier 3, brain.md §45), a plain
  // deferred-payment tag same as BTC, not a real ledger; same color/icon convention as
  // ProcessPaymentDialog.jsx's restaurant option.
  { id: 'hoadvance',    label: 'HO Advance',     icon: AccountBalanceWalletRoundedIcon, color: '#9333EA' },
  // Deliberately NO 'split' entry here — this array also drives the single-method picker grid
  // below (line ~2355), which is only hidden while the separate "Split Payment" Switch is ON.
  // Adding 'split' as an entry made it appear as a selectable button in that grid even when the
  // toggle was off, duplicating the real toggle with a button that didn't actually do anything
  // (picking it would set a bare 'split' method with no split legs collected). The badge label fix
  // for a real split-paid bill is handled directly in methodLabel below instead.
];

// Common UPI apps for the optional "Payment App" picker (2026-07-16) — quick-pick list only.
const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

const STEPS = ['Bill Review', 'Item Check', 'Final Bill', 'Payment'];

const fmt = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);

const fmtDate = (d) => {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// "HH:mm" (24h, as stored on HotelBooking.arrivalTime/departureTime) → "hh:mm AM/PM". Same
// convention as HotelPrintReceiptDialog.jsx's own fmtTime.
const fmtTime = (t) => {
  if (!t) return '';
  try {
    const [h, m] = t.split(':');
    const hr = parseInt(h, 10);
    const suffix = hr >= 12 ? 'PM' : 'AM';
    const hr12 = hr % 12 || 12;
    return `${String(hr12).padStart(2, '0')}:${m || '00'} ${suffix}`;
  } catch { return ''; }
};

// Date + time together for a stay-detail cell — omits the time entirely (rather than a
// fabricated "—") when arrivalTime/departureTime was never captured (agent.md §8).
const fmtDateTime = (d, t) => {
  const date = fmtDate(d);
  const time = fmtTime(t);
  return time ? `${date}, ${time}` : date;
};

// ─── Number to words ──────────────────────────────────────────────────────────
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

export function toWords(n) {
  n = Math.round(Number(n) || 0);
  if (n === 0) return 'Zero';
  const three = (x) => {
    if (x === 0) return '';
    if (x < 20) return ONES[x];
    if (x < 100) return `${TENS[Math.floor(x / 10)]}${x % 10 ? ` ${ONES[x % 10]}` : ''}`;
    return `${ONES[Math.floor(x / 100)]} Hundred${x % 100 ? ` ${three(x % 100)}` : ''}`;
  };
  const cr = Math.floor(n / 10000000); n %= 10000000;
  const lk = Math.floor(n / 100000);  n %= 100000;
  const th = Math.floor(n / 1000);    n %= 1000;
  let w = '';
  if (cr) w += `${three(cr)} Crore `;
  if (lk) w += `${three(lk)} Lakh `;
  if (th) w += `${three(th)} Thousand `;
  if (n)  w += three(n);
  return w.trim();
}

// WBTDCL Bill Format (2026-09-28, agent.md) — West Bengal Tourism Development Corp. Ltd
// properties (Shantobitan/Balutot etc.) use their own government-style running ledger bill
// instead of this app's standard TAX INVOICE layout: Date/Ref No./Description/SAC No./Debit/
// Credit/Disc/Balance rows, grouped into per-day Day Totals, then Bill Summary Details/Advance
// Receipt/Net Total/Declaration/Signatures. Built dynamically from whatever charge categories
// actually exist on this bill (Room, Restaurant, Other Services, Banquet) rather than as two
// separate hardcoded templates for the two reference properties — both references share the
// exact same structure, they only differ in which charge rows are present, so one data-driven
// template naturally reproduces either (and any future WBTDCL property's own charge mix) without
// needing a new template per property. Reuses the SAME billData shape generateHotelBillHTML
// already receives (buildBillData() in this file) — no separate data-prep path.
//
// Known simplifications, deliberately not chased further per explicit go-ahead ("we will
// integrate [exact field mapping] later, format needs to be same to same" — the ask was the
// visual structure, not perfect per-night/per-item ledger fidelity from day one):
//   - Room Sales is ONE row for the whole stay (billData.taxableValue), not one row per night/
//     rate-period — this app's existing billData doesn't expose a clean per-night breakdown that
//     already accounts for shift-history/linked-rooms/multi-period bookings uniformly.
//   - Restaurant/Banquet/Other Service amounts are already GST-inclusive gross totals in this
//     app (not a stored taxable base), so their base/CGST/SGST split (see splitGst()) is BACKED
//     OUT using the same overall rate the room itself is taxed at, not a rate looked up per
//     category — this app doesn't track a distinct GST rate for a restaurant/other-service line
//     the way it does for the room, and both reference bills also use one uniform rate across
//     every category, so this is the closest faithful match without inventing per-item rate data.
//   - "Extra Person"/"Dormitory Bed"-style charges have no dedicated field in this schema yet —
//     they surface automatically as their own row/summary line whenever staff enters them as an
//     Other Service with that name (billData.extraCharges), since that's already free-text.
//   - SAC No. is only ever populated for the Room Sales row (this app's one tracked SAC,
//     HOTEL_SAC); every other row shows "—" rather than inventing an SAC.
export function generateWbtdclLedgerBillHTML({ booking, room, billData, printConfig, isEstimate = false, billDate = null }) {
  const h = printConfig || {};
  const today = (billDate ? new Date(`${billDate}T00:00:00`) : new Date())
    .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const todayIso = (billDate || new Date().toISOString().slice(0, 10));
  const {
    extraCharges = [], cgstAmount = 0, sgstAmount = 0, totalAmount = 0, advancePaid = 0,
    billNo = '', roundOff = 0, restaurantBills = [], banquetBills = [], serviceChargeAmt = 0,
    // "Show in bill" toggles (2026-09-28 fix) — this template was including Restaurant/Other
    // Services/Banquet rows unconditionally, ignoring these switches that generateHotelBillHTML
    // (and every caller building billData) already respects. Same field names, same defaults.
    showRestaurantAndServices = true, showOtherServices = true,
    showRestaurantFood = true, showRestaurantBar = true, showBanquet = true,
  } = billData;
  // Same Food-vs-Bar distinguishing rule generateHotelBillHTML's own isBarBillPrint uses
  // (duplicated locally, agent.md §3 — small per-function helpers, not a shared import, is this
  // codebase's established convention).
  const isBarBillPrintWbtdcl = (tx) => tx.order?.orderType === 'bar' || (tx.order?.orderType === 'room-service' && tx.order?.roomServiceBillMode === 'bar');
  const taxableVal = Number(billData.taxableValue) || Number(billData.subtotal) || 0;
  const gstSidePct = taxableVal > 0 ? Math.round((cgstAmount / taxableVal) * 1000) / 10 : 0;
  const totalGstPct = gstSidePct * 2;
  const fmt = (n) => formatINRPlainDecimal(Number(n) || 0);
  const toDateStr = (d) => (d ? new Date(d).toISOString().slice(0, 10) : todayIso);
  const toDateLabel = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : today);
  // Every charge category shows its own "@X%" base row + separate CGST/SGST rows (2026-09-28
  // fix, per reference bills — Extra Person/Dormitory Bed each get their own tax split, not just
  // Room Sales). Restaurant/Banquet/Other Service totals are already GST-inclusive gross in this
  // app (see the class comment above), so back the base out of the gross using the SAME overall
  // rate the room itself is taxed at — both reference bills use one uniform rate (5%) across
  // every category, and this app doesn't track a distinct GST rate per restaurant/other-service
  // line either, so this is the closest faithful match without inventing per-item rate data.
  // (g - base)/2, not base*(pct/200), so base+cgst+sgst always reconciles exactly to the
  // original gross — the ledger's running Balance/Day Total must still add up to the real total.
  const splitGst = (gross) => {
    const g = Number(gross) || 0;
    if (totalGstPct <= 0 || g <= 0) return { base: g, cgst: 0, sgst: 0 };
    const base = Math.round((g / (1 + totalGstPct / 100)) * 100) / 100;
    const halfTax = Math.round(((g - base) / 2) * 100) / 100;
    return { base, cgst: halfTax, sgst: halfTax };
  };

  // Build the flat list of debit rows, each dated by whatever this charge's own natural date is
  // (room -> arrival date; restaurant/banquet -> their own bill date; other service -> its own
  // service date), then grouped into Day Totals below in date order.
  const entries = [];
  const pushTaxedEntry = (date, refNo, label, sac, gross) => {
    const { base, cgst, sgst } = splitGst(gross);
    if (base <= 0) return;
    entries.push({ date, refNo, description: `${label} @ ${totalGstPct}%`, sac, debit: base });
    if (cgst > 0) entries.push({ date, refNo: '', description: 'CGST', sac: '', debit: cgst });
    if (sgst > 0) entries.push({ date, refNo: '', description: 'SGST', sac: '', debit: sgst });
  };
  if (taxableVal > 0) pushTaxedEntry(toDateStr(booking?.arrivalDate), billNo, 'ROOM SALES', HOTEL_SAC, taxableVal + cgstAmount + sgstAmount);
  if (showRestaurantAndServices) {
    restaurantBills.forEach((tx) => {
      const isBar = isBarBillPrintWbtdcl(tx);
      if (isBar ? !showRestaurantBar : !showRestaurantFood) return;
      const amt = Number(tx.roomPostAmount) || Number(tx.totalPaid) || 0;
      pushTaxedEntry(toDateStr(tx.paidAt), tx.billNo || tx.invoiceNumber || '', 'RESTAURANT', '', amt);
    });
  }
  if (showBanquet) {
    banquetBills.forEach((b) => {
      pushTaxedEntry(toDateStr(b.updatedAt), b.reservationId || '', 'BANQUET', '', Number(b.billFinalAmount) || 0);
    });
  }
  (showOtherServices ? extraCharges : []).forEach((c) => {
    // Ref. No. (2026-09-28 fix) — this Other Service's OWN bill number (c.refBillNo) when it has
    // one (a separately-billed service like "Extra Bed"/"Laundry" with its own PosTransaction),
    // not the room's — matching how Restaurant rows above already use their own bill number, not
    // the room's. Falls back to the room's billNo only for a legacy booking.otherServices[] entry
    // that was never billed separately and has no bill number of its own.
    // Description: strip the trailing "(BILLNO)" that serviceName already carries for the
    // standard template's own convention — it would otherwise show twice (once in the
    // description text, once in the Ref. No. column) now that Ref. No. shows it on its own.
    const otherServiceLabel = String(c.serviceName || c.description || 'OTHER SERVICE').replace(/\s*\([^)]*\)\s*$/, '').toUpperCase();
    pushTaxedEntry(toDateStr(c.serviceDate), c.refBillNo || billNo, otherServiceLabel, '', Number(c.amount) || 0);
  });
  if (Number(serviceChargeAmt) > 0) entries.push({ date: todayIso, refNo: billNo, description: 'SERVICE CHARGES', sac: '', debit: Number(serviceChargeAmt) });
  if (Number(roundOff) !== 0) entries.push({ date: todayIso, refNo: '', description: 'ROUND OFF', sac: '', debit: Number(roundOff) });

  entries.sort((a, b) => a.date.localeCompare(b.date));

  // Group into per-day blocks, running balance carried across every row (not reset per day —
  // matches the reference's continuous ledger, where a later day's balance keeps accumulating
  // from where the previous day's Day Total left off).
  const dayGroups = [];
  let runningBalance = 0;
  entries.forEach((e) => {
    let grp = dayGroups[dayGroups.length - 1];
    if (!grp || grp.date !== e.date) { grp = { date: e.date, rows: [], dayTotal: 0 }; dayGroups.push(grp); }
    runningBalance += e.debit;
    grp.rows.push({ ...e, balance: runningBalance });
    grp.dayTotal += e.debit;
  });

  // Bill Summary Details — one row per distinct charge category, dynamically labelled so a
  // future WBTDCL property's own charge mix (whatever staff actually enters as Other Services)
  // shows up correctly without template changes. Amounts shown here are the same BASE (pre-tax)
  // figures used in the ledger above (via splitGst) — not the gross — so Central/State GST below
  // correctly cover every category's tax, matching the CGST/SGST rows already itemized per
  // category above instead of only the room's.
  const summaryRows = [];
  let summaryCgst = 0, summarySgst = 0;
  const addSummaryRow = (label, gross) => {
    const { base, cgst, sgst } = splitGst(gross);
    if (base <= 0) return;
    summaryRows.push({ label, amount: base });
    summaryCgst += cgst; summarySgst += sgst;
  };
  if (taxableVal > 0) addSummaryRow('Tariff', taxableVal + cgstAmount + sgstAmount);
  // "Show in bill" toggles applied here too (2026-09-28 fix), mirroring the ledger rows above —
  // Bill Summary must never show a category the ledger itself just hid.
  const restaurantSum = showRestaurantAndServices
    ? restaurantBills.reduce((s, tx) => {
        const isBar = isBarBillPrintWbtdcl(tx);
        if (isBar ? !showRestaurantBar : !showRestaurantFood) return s;
        return s + (Number(tx.roomPostAmount) || Number(tx.totalPaid) || 0);
      }, 0)
    : 0;
  addSummaryRow('RESTAURANT', restaurantSum);
  const banquetSum = showBanquet ? banquetBills.reduce((s, b) => s + (Number(b.billFinalAmount) || 0), 0) : 0;
  addSummaryRow('Banquet', banquetSum);
  // Grouped by the base service name (bill number stripped, same as the ledger rows above) — two
  // separately-billed "Extra Bed" charges on different dates should sum into ONE "Extra Bed"
  // summary line, not fragment into one row per bill number.
  const otherByName = new Map();
  (showOtherServices ? extraCharges : []).forEach((c) => {
    const amt = Number(c.amount) || 0;
    if (amt <= 0) return;
    const label = String(c.serviceName || c.description || 'Other Sales').replace(/\s*\([^)]*\)\s*$/, '');
    otherByName.set(label, (otherByName.get(label) || 0) + amt);
  });
  otherByName.forEach((amount, label) => addSummaryRow(label, amount));
  if (Number(serviceChargeAmt) > 0) summaryRows.push({ label: 'Service Charges', amount: Number(serviceChargeAmt) });

  const netTotal = Math.max(0, totalAmount - advancePaid);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${isEstimate ? 'Estimate' : 'Invoice'} — ${booking?.guestName || 'Guest'}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,Helvetica,sans-serif; font-size:11px; color:#000; background:#fff; }
  /* Flex column (2026-09-28, agent.md UI feedback) — a short, single-day bill left a large empty
     gap BELOW the signature footer, at the very bottom of the printed/previewed A4 page, instead
     of matching the reference bills' own layout: the blank space belongs BETWEEN the ledger table
     and Bill Summary Details, with Bill Summary/Declaration/Signatures anchored near the bottom
     of the page. .bottom-block (wrapping everything from "Amount in Words" down) gets
     margin-top:auto so it's pushed to the bottom of this flex column, and the blank space
     naturally lands above it instead of below everything.  */
  .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; display:flex; flex-direction:column; }
  .bottom-block { margin-top:auto; }
  .hdr-logo { max-height:60px; max-width:220px; object-fit:contain; }
  .hdr-name { font-size:17px; font-weight:700; margin-top:6px; }
  .hdr-line { font-size:11px; margin-top:2px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; border:1px solid #333; margin-top:10px; }
  .dc { padding:3px 8px; font-size:11px; display:flex; gap:5px; border-bottom:1px solid #ccc; }
  .dc:nth-child(odd) { border-right:1px solid #333; }
  .lbl { min-width:120px; flex-shrink:0; }
  table.ledger { width:100%; border-collapse:collapse; border:1px solid #333; border-top:none; margin-top:0; }
  table.ledger th { border-bottom:1px solid #333; padding:4px 6px; font-size:10.5px; text-align:left; }
  table.ledger td { padding:2px 6px; font-size:10.5px; }
  table.ledger th.cr, table.ledger td.cr { text-align:right; }
  table.ledger tr.daytotal td { font-weight:700; border-top:1px solid #333; border-bottom:1px solid #333; }
  .grand { display:flex; justify-content:flex-end; gap:20px; padding:6px 6px; border:1px solid #333; border-top:none; font-weight:700; }
  .words { padding:4px 0; font-size:11px; }
  .summary-title { font-weight:700; margin-top:6px; }
  table.summary { border-collapse:collapse; margin-top:2px; }
  table.summary td { padding:2px 30px 2px 0; font-size:11px; }
  table.summary td.amt { text-align:right; padding-right:0; }
  table.summary tr.total td, table.summary tr.net td { font-weight:700; border-top:1px solid #333; }
  .footer { margin-top:30px; display:grid; grid-template-columns:1fr 1fr; }
  .sig-line { border-top:1px solid #333; padding-top:4px; font-size:10.5px; text-align:center; width:60mm; margin-top:24px; }
  @media print { @page { size:A4 portrait; margin:8mm; } }
</style>
</head>
<body>
<div class="page">
  ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo" />` : ''}
  <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
  ${h.tagline ? `<div class="hdr-line">( ${h.tagline} )</div>` : ''}
  ${h.address || h.city ? `<div class="hdr-line">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
  ${h.gstin ? `<div class="hdr-line">GSTIN/UIN: ${h.gstin}</div>` : ''}
  ${h.stateName ? `<div class="hdr-line">State Name : ${h.stateName}${h.stateCode ? `, Code : ${h.stateCode}` : ''}</div>` : ''}
  ${h.cin ? `<div class="hdr-line">CIN: ${h.cin}</div>` : ''}
  ${h.email ? `<div class="hdr-line">E-Mail : ${h.email}</div>` : ''}

  <div class="grid">
    <div class="dc"><span class="lbl">Guest Name</span><span>: ${booking?.guestName || '—'}</span></div>
    <div class="dc"><span class="lbl">Invoice Number</span><span>: ${billNo || '—'}</span></div>
    <div class="dc"><span class="lbl">Address</span><span>: ${booking?.address || '—'}</span></div>
    <div class="dc"><span class="lbl">Invoice Date</span><span>: ${today}</span></div>
    <div class="dc"><span class="lbl">Phone No.</span><span>: ${booking?.phone || '—'}</span></div>
    <div class="dc"><span class="lbl">Res Number</span><span>: ${booking?.resId || booking?.bookingNo || '—'}</span></div>
    <div class="dc"><span class="lbl">Company Name</span><span>: ${booking?.companyName || 'Tourist'}</span></div>
    <div class="dc"><span class="lbl">Room Type</span><span>: ${room?.roomCategory?.name || '—'}</span></div>
    <div class="dc"><span class="lbl">E-Mail ID</span><span>: ${booking?.email || '—'}</span></div>
    <div class="dc"><span class="lbl">Arrival</span><span>: ${fmtDateTime(booking?.arrivalDate, booking?.arrivalTime)}</span></div>
    <div class="dc"><span class="lbl">GST No.</span><span>: ${booking?.gstin || ''}</span></div>
    <div class="dc"><span class="lbl">Departure</span><span>: ${fmtDateTime(booking?.departureDate, booking?.departureTime)}</span></div>
    <div class="dc"><span class="lbl">Room No.</span><span>: ${room?.roomNumber || '—'}</span></div>
    <div class="dc"><span class="lbl">Billing Instructions</span><span>: ${booking?.billingInstructions || 'Direct'}</span></div>
    <div class="dc"><span class="lbl"></span><span></span></div>
    <div class="dc"><span class="lbl">Pax</span><span>: ${booking?.pax || 1}</span></div>
  </div>

  <table class="ledger">
    <thead><tr>
      <th>Date</th><th>Ref. No.</th><th>Description</th><th>SAC No.</th>
      <th class="cr">Debit</th><th class="cr">Credit</th><th class="cr">Disc</th><th class="cr">Balance</th>
    </tr></thead>
    <tbody>
      ${dayGroups.map((grp) => `
        ${grp.rows.map((r) => `<tr><td>${toDateLabel(r.date)}</td><td>${r.refNo}</td><td>${r.description}</td><td>${r.sac || '—'}</td><td class="cr">${fmt(r.debit)}</td><td class="cr"></td><td class="cr"></td><td class="cr">${fmt(r.balance)}</td></tr>`).join('')}
        <tr class="daytotal"><td colspan="4">Day Total :</td><td class="cr">${fmt(grp.dayTotal)}</td><td class="cr"></td><td class="cr"></td><td class="cr">${fmt(grp.rows[grp.rows.length - 1].balance)}</td></tr>
      `).join('')}
    </tbody>
  </table>
  <div class="grand"><span>Grand Total INR</span><span>${fmt(totalAmount)}</span></div>

  <div class="bottom-block">
    <div class="words">Amount in Words : INR ${toWords(netTotal)} Only.</div>

    <div class="summary-title">Bill Summary Details</div>
    <table class="summary">
      <tr><td>Description</td><td class="amt">Amount</td></tr>
      ${summaryRows.map((r) => `<tr><td>${r.label}</td><td class="amt">${fmt(r.amount)}</td></tr>`).join('')}
      <tr><td>Central GST</td><td class="amt">${fmt(summaryCgst)}</td></tr>
      <tr><td>State GST</td><td class="amt">${fmt(summarySgst)}</td></tr>
      <tr class="total"><td>Total</td><td class="amt">${fmt(totalAmount)}</td></tr>
      <tr><td>Less Advance Receipt</td><td class="amt">${fmt(advancePaid)}</td></tr>
      <tr class="net"><td>Net Total</td><td class="amt">${fmt(netTotal)}</td></tr>
    </table>

    <div style="margin-top:14px; font-weight:700;">Declaration</div>
    <div style="font-size:10.5px;">We declare that this invoice shows the actual price of the goods described and that all particulars are
      true and correct.${Number(serviceChargeAmt) > 0 ? ' "Service Charge is optional".' : ''}</div>

    <div class="footer">
      <div class="sig-line">Cashier</div>
      <div class="sig-line" style="justify-self:end;">Guest Signature</div>
    </div>
  </div>
</div>
</body>
</html>`;
}

// ─── Print HTML ───────────────────────────────────────────────────────────────
export function generateHotelBillHTML({ booking, room, billData, printConfig, gstRegistered, isEstimate = false, isPaid = false, isSplit = false, billDate = null }) {
  // WBTDCL Bill Format (2026-09-28) — tenant-level switch (Super Admin, EditCompanyDialog.jsx's
  // Feature Configuration). Single integration point: every caller of generateHotelBillHTML
  // (live checkout print AND every reprint path — printRoomCheckoutBillHtml, HotelBilling.jsx,
  // HotelGuestAccountDialog.jsx, Billing Register, etc.) gets the ledger format automatically
  // for a tenant that has this on, with zero changes needed at any of those call sites.
  if (printConfig?.wbtdclBillFormatEnabled) {
    return generateWbtdclLedgerBillHTML({ booking, room, billData, printConfig, isEstimate, billDate });
  }
  const h = printConfig || {};
  // Additional Guest Names on Final Bill (2026-09-01, agent.md §8) — per-tenant opt-in switch.
  // booking.additionalGuests[] (double/multi-occupancy guests) already existed but was never
  // printed anywhere on the Final Bill; when the tenant switch is off, omit the row entirely
  // rather than showing it empty. Only the name is shown — user explicitly asked for names only,
  // not the full per-guest details (mobile/ID/passport) that additionalGuests also carries.
  const additionalGuestNames = h.additionalGuestNamesOnBillEnabled
    ? (booking?.additionalGuests || []).map((g) => (g?.name || '').trim()).filter(Boolean)
    : [];
  // billDate (2026-08-13, agent.md) — when reprinting an already-saved bill, the caller passes
  // its businessDate (YYYY-MM-DD) so a Bill Date correction actually shows on the printed
  // receipt. Falls back to live "today" for the normal at-settlement print, which has no saved
  // businessDate to reprint yet — that IS today's date.
  const today = (billDate ? new Date(`${billDate}T00:00:00`) : new Date())
    .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const {
    extraCharges = [], discountAmount = 0, cgstAmount = 0, sgstAmount = 0,
    totalAmount = 0, advancePaid = 0, balanceDue = 0,
    // Advance's own payment method/reference (2026-07-19) — separate from paymentMethod/
    // bankTransferDetails/upiDetails/cardDetails below, which describe the balance payment.
    advancePaymentMethod = '', advanceBankTransferDetails = {}, advanceUpiDetails = {}, advanceCardDetails = {},
    paymentMethod = 'cash', btcDetails = {}, bankTransferDetails = {}, upiDetails = {}, cardDetails = {},
    // Split Payment (2026-08-12) — was never destructured here at all, so a split-paid bill's
    // printout showed only the "SPLIT" badge with zero per-leg breakdown, even on callers that
    // WERE already passing it through in billData. See the SPLIT PAYMENT DETAILS block below.
    splitPayments = [],
    billNo = '', notes = '', roundOff = 0,
    restaurantTotal = 0, restaurantBills = [],
    // Only HotelMergeBillDialog passes this explicitly (its "Show in bill" toggle) — every
    // other caller keeps the existing always-show behavior.
    showRestaurantAndServices = true,
    // HotelBillingDialog's independent "Other Services — Show in bill" toggle. Defaults to
    // true so every other caller (Merge/Split/HotelBilling/SettlementPending) is unaffected.
    showOtherServices = true,
    // HotelBillingDialog's independent Restaurant F&B "Show in bill" toggle — gates ONLY the
    // Restaurant (F&B) summary row below (kept separate from showRestaurantAndServices so
    // toggling Restaurant off does not also hide Other Services, and vice versa). Split into
    // Food/Bar 2026-07-05 (replaces the single combined showRestaurantSummary toggle) — each
    // gates only its own bucket's table/summary row.
    showRestaurantFood = true,
    showRestaurantBar = true,
    // Banquet functions posted to this room (agent.md — mirrors the Restaurant F&B pattern
    // above). 2026-07-08: totalAmount already excludes this when showBanquet is off (gated at
    // the source in the dialogs' own total calc) — showBanquet here only gates the printed row.
    banquetTotal = 0, banquetBills = [],
    showBanquet = true,
    // Other Services' Grand Total gap (fixed 2026-08-21) — unlike Food/Bar (below),
    // `otherServicesTotal` is sent RAW to the server even on the LIVE call (buildBillData spreads
    // it unfiltered into both the print payload AND the save payload; only the separate
    // `includedOtherServicesTotal` baked into `totalAmount` is actually gated there) — so
    // subtracting `otherServicesTotalPrint` from Grand Total whenever the row is hidden would be
    // safe on a reprint but would DOUBLE-subtract on the live Make Bill screen, where `totalAmount`
    // has already excluded it. Rather than risk that, reprint call sites opt in explicitly with
    // this flag; the live call site never sets it, so it defaults off there and this whole
    // adjustment is a guaranteed no-op on the live screen.
    otherServicesGrandTotalAdjustable = false,
    // GST E-Invoice (2026-08-23) — { irn, ackNo, ackDate, qrImage } or null/absent. Populated by
    // whichever caller builds billData from a saved HotelTransaction (HotelBilling.jsx's reprint).
    einvoice = null,
  } = billData;
  // Food vs Bar split — the only distinguishing field is Order.orderType === "bar" (populated
  // server-side in getRestaurantBillsByBooking since 2026-07-05). Every other order type
  // (dine-in/take-away/delivery/room-service) counts as Food, EXCEPT a room-service order whose
  // roomServiceBillMode is "bar" (agent.md 2026-09-10) — orderType can never be "bar" for
  // room-service (single-value enum), so that field alone silently misses Bar items ordered
  // via Room Service.
  const isBarBillPrint = (tx) => tx.order?.orderType === 'bar' || (tx.order?.orderType === 'room-service' && tx.order?.roomServiceBillMode === 'bar');
  // Amount actually owed from this bill at hotel checkout — roomPostAmount (2026-07-10) for a
  // split bill where only one leg was posted to the room, falling back to the whole totalPaid
  // for a traditional whole-bill Post to Room (and for records predating this field).
  // Minus whatever's already been collected on this specific bill via the standalone Receipt
  // Collection Register (2026-11-03, agent.md) — same deduction the live checkout dialog applies.
  const roomAmtPrint = (tx) => Math.max(0, (Number(tx.roomPostAmount) || Number(tx.totalPaid) || 0) - (tx.partialReceipts || []).reduce((s, l) => s + (Number(l.amount) || 0), 0));
  const restaurantFoodBills = restaurantBills.filter((tx) => !isBarBillPrint(tx));
  const restaurantBarBills  = restaurantBills.filter(isBarBillPrint);
  const restaurantFoodTotal = restaurantFoodBills.reduce((s, tx) => s + roomAmtPrint(tx), 0);
  const restaurantBarTotal  = restaurantBarBills.reduce((s, tx) => s + roomAmtPrint(tx), 0);
  const otherServicesTotalPrint = Number(billData.otherServicesTotal) || 0;
  const servicesCgstPrint = Number(billData.servicesCgst) || 0;
  const servicesSgstPrint = Number(billData.servicesSgst) || 0;
  const svc5TotalPrint    = Number(billData.svc5Total)    || 0;
  const svc18TotalPrint   = Number(billData.svc18Total)   || 0;
  const svcCgst5Print     = Number(billData.svcCgst5)     || 0;
  const svcCgst18Print    = Number(billData.svcCgst18)    || 0;
  // Tax-inclusive Other Services total (moved up from the BILL SUMMARY block further down, agent.md
  // 2026-08-24) — needed earlier now so the itemized OTHER SERVICES table below can show each row's
  // own inclusive Amount, same "Amount already has tax folded in" convention the RESTAURANT (FOOD)/
  // (BAR)/BANQUET tables already use (their roomAmtPrint/billFinalAmount figures are collected
  // totals, not taxable bases). A blended factor (not a per-row GST lookup) — otherServicesTotal/
  // svcCgst5/svcCgst18 etc. are the only figures that survive onto EVERY reprint path unchanged
  // (persisted on HotelTransaction), unlike per-row gstRate which only the legacy booking.otherServices[]
  // entries carry and a due-bill-derived row never did — a per-row lookup would show inclusive
  // amounts on the live pre-save print but silently fall back to raw on every later reprint,
  // inconsistent with itself. The blended factor works identically everywhere and the row SUM
  // still reconciles exactly to this total either way.
  const otherServicesInclusive = otherServicesTotalPrint + servicesCgstPrint + servicesSgstPrint + (Number(billData.dueBillsRoundOff) || 0);
  const otherServicesInclusiveFactor = otherServicesTotalPrint > 0 ? (otherServicesInclusive / otherServicesTotalPrint) : 1;
  // Accommodation GST bucketed by each room/period's OWN declared tariff (agent.md §20.10) —
  // a stay mixing an under-₹7,500 room with an over-₹7,500 room must show BOTH slabs, not
  // one blended rate applied to the combined total.
  const accom5TotalPrint  = Number(billData.accom5Total)  || 0;
  const accom18TotalPrint = Number(billData.accom18Total) || 0;
  const accomCgst5Print   = Number(billData.accomCgst5)   || 0;
  const accomCgst18Print  = Number(billData.accomCgst18)  || 0;

  // Grand Total must actually subtract whatever the Food/Bar rows above it are hiding (fixed
  // 2026-08-21) — this used to always print the raw `totalAmount`, even when showRestaurantFood/
  // showRestaurantBar hid those rows for THIS printout only (HotelBilling.jsx's ad hoc Reprint
  // Options, 2026-08-11). Result: a reprint with Food hidden still showed the SAME grand total as
  // one showing it, breaking the printed page's own arithmetic (line items no longer summed to the
  // total shown) — live example: SLGFOM/26/1631, Food hidden but Grand Total still 5,696 instead of
  // 5,696 − 1,767 = 3,929. Safe for the live (not-yet-settled) Make Bill call too: there,
  // `restaurantBills` is already pre-filtered to the switched-ON subset (HotelBillingDialog's
  // `includedRestaurantBills`), so `restaurantFoodTotal`/`restaurantBarTotal` are already 0 whenever
  // their switch is off — subtracting 0 is a no-op, `totalAmount` (already correctly netted at that
  // call site) is unaffected. Other Services gets the same treatment ONLY when the caller opts in
  // via `otherServicesGrandTotalAdjustable` (see that flag's own comment above) — reprint call
  // sites set it; the live call site doesn't, so `otherServicesRowShown` being false there never
  // triggers a subtraction.
  const foodRowShown = showRestaurantAndServices && showRestaurantFood;
  const barRowShown  = showRestaurantAndServices && showRestaurantBar;
  const otherServicesRowShown = showRestaurantAndServices && showOtherServices;
  // Bug fix (2026-08-24) — this used to subtract only `otherServicesTotalPrint` (the taxable
  // value) when the row is hidden, leaving its CGST+SGST still baked into `totalAmount`. A hidden
  // Other Services section left its own tax as invisible phantom money in Grand Total — live
  // example: SLGFOM/26/001, Other Services (₹1,000 + ₹25 CGST + ₹25 SGST) excluded from the
  // printed sections, Grand Total still ₹50 too high (₹2,791 instead of ₹2,741). Must subtract
  // the full inclusive amount, matching `otherServicesInclusive` below.
  const grandTotalPrint = Number(totalAmount)
    - (foodRowShown ? 0 : Number(restaurantFoodTotal))
    - (barRowShown  ? 0 : Number(restaurantBarTotal))
    - (!otherServicesRowShown && otherServicesGrandTotalAdjustable ? (otherServicesTotalPrint + servicesCgstPrint + servicesSgstPrint) : 0);

  const roundOffAmount = Number(roundOff) || 0;
  // Fixed (2026-08-24, agent.md §3 — should have checked the Restaurant print builder's already-
  // correct convention, `restaurant/tables/utils.js`'s buildReceiptHtml, before writing this) — this
  // used to whole-rupee-round the round-off figure ITSELF via formatINR, so a real ₹0.50 delta
  // printed as "+₹1", which doesn't reconcile against the line items above it (Taxable Value + CGST
  // + SGST + "+₹1" ≠ Total shown). Round-off is inherently a sub-rupee figure by definition — needs
  // 2-decimal precision, not whole-rupee rounding.
  const roundOffDisplay = roundOffAmount !== 0
    ? `${roundOffAmount > 0 ? '+' : '-'}₹${formatINRPlainDecimal(Math.abs(roundOffAmount))}`
    : '';

  const roomRate    = Number(billData.roomRate)     || 0;
  const nights      = Number(billData.nights)       || 1;
  const roomCharges = Number(billData.roomCharges)  || roomRate * nights;
  const subtotal    = Number(billData.subtotal)     || 0;
  const taxableVal  = Number(billData.taxableValue) || subtotal;
  const pax         = Number(booking?.pax)          || 1;
  // HSN/SAC SUMMARY now folds in Other Services' own CGST/SGST (2026-08-24, agent.md — user
  // feedback: the OTHER SERVICES section's own Taxable Value/CGST/SGST/Total recap was redundant
  // now that its Amount column already shows the tax-inclusive figure per row, but removing it
  // outright would silently drop the only place its tax rate/amount was disclosed on the invoice).
  // Every OTHER SERVICES row already prints HOTEL_SAC (996311) same as accommodation — no separate
  // SAC is tracked on this consolidated print's ad hoc extraCharges array — so grouping its tax by
  // the SAME SAC+rate here is the textbook-correct way to summarize it (a GSTR-1-style HSN summary
  // groups by SAC+rate, not by internal business bucket), not just a display convenience.
  const hsn5Taxable  = accom5TotalPrint  + svc5TotalPrint;
  const hsn5Cgst     = accomCgst5Print   + svcCgst5Print;
  const hsn18Taxable = accom18TotalPrint + svc18TotalPrint;
  const hsn18Cgst    = accomCgst18Print  + svcCgst18Print;
  // hasAccomGst just gates whether the CGST/SGST/HSN sections render at all.
  const hasAccomGst = gstRegistered && (hsn5Cgst > 0 || hsn18Cgst > 0);
  // 'split' is intentionally NOT in PAYMENT_METHODS (see its own comment — that array also drives
  // the single-method picker UI), so it's special-cased here instead of relying on the array.
  const methodLabel = paymentMethod === 'split'
    ? 'Split Payment'
    : PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.label || paymentMethod;
  const isBtc       = paymentMethod === 'btc';
  // HO Advance (2026-08-11) — same "nothing actually collected yet" semantics as BTC for print
  // purposes (badge + balance-due display below); kept as its own flag rather than folding into
  // isBtc so the two remain individually greppable/labeled.
  const isHoAdvance = paymentMethod === 'hoadvance';
  const isBankTransfer = paymentMethod === 'banktransfer';
  const isUpiPrint  = paymentMethod === 'upi';
  const isCardPrint = paymentMethod === 'card';

  const planSeparate      = billData.planSeparate || false;
  const primaryFoodPlanHtml = billData.primaryFoodPlan || null;

  // Build room rows — multi-segment for shift history, linked rooms, rate periods, or single room
  const roomSegments      = billData.roomSegments || null;
  const linkedRoomBilling = billData.linkedRoomBilling || null;
  const ratePeriodsList   = billData.ratePeriods || null;

  let roomRows;
  if (roomSegments) {
    // Shift history: one row per segment with per-segment plan charge
    roomRows = roomSegments.flatMap((seg) => {
      const pc = Number(seg.planCharge) || 0;
      const rows = [];
      if (pc > 0 && planSeparate) {
        rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation (${seg.nights} Night${seg.nights !== 1 ? 's' : ''})</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(Number(seg.rate))}</td><td class="cr">${formatINRPlainDecimal(Number(seg.roomCharges || seg.rate * seg.nights))}</td></tr>`);
        rows.push(`<tr><td style="padding-left:16px;color:#555;">Food Plan</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(pc)}</td><td class="cr">${formatINRPlainDecimal(Number(seg.planCharges || pc * seg.nights))}</td></tr>`);
      } else if (pc > 0) {
        rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation incl. ${seg.planCode} (${seg.nights} Night${seg.nights !== 1 ? 's' : ''}) — ${pax} pax</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal((Number(seg.rate) + pc))}</td><td class="cr">${formatINRPlainDecimal(Number(seg.charges))}</td></tr>`);
      } else {
        rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation (${seg.nights} Night${seg.nights !== 1 ? 's' : ''})</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(Number(seg.rate))}</td><td class="cr">${formatINRPlainDecimal(Number(seg.charges))}</td></tr>`);
      }
      return rows;
    }).join('');
    // Fallback: when no segment carries per-period plan data but a primary food plan exists
    const segsHavePlan = roomSegments.some((s) => s.planCharge > 0);
    if (!segsHavePlan && primaryFoodPlanHtml?.extraCharge > 0) {
      const pc = Number(primaryFoodPlanHtml.extraCharge) * pax;
      roomRows += `<tr><td style="padding-left:16px;color:#555;">Food Plan</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights}</td><td class="cr">${formatINRPlainDecimal(pc)}</td><td class="cr">${formatINRPlainDecimal((pc * nights))}</td></tr>`;
    }
  } else if (linkedRoomBilling) {
    roomRows = linkedRoomBilling.flatMap((seg) => {
      // Room has its own date-wise rate periods — one row block per period, pax shown explicitly
      if (seg.periods?.length) {
        return seg.periods.flatMap((p) => {
          const rows = [];
          const discInfo  = Number(p.discount) > 0 ? ` (−${p.discount}%)` : '';
          const dateRange = ` [${fmtDate(p.fromDate)} → ${fmtDate(p.toDate)}]`;
          const roomAmt   = p.roomCharges;
          if (p.planCharge > 0 && planSeparate) {
            rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation (${p.nights} Night${p.nights !== 1 ? 's' : ''})${dateRange}${discInfo}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${p.nights}</td><td class="cr">${formatINRPlainDecimal(Number(p.roomRate))}</td><td class="cr">${formatINRPlainDecimal(roomAmt)}</td></tr>`);
            rows.push(`<tr><td style="padding-left:16px;color:#555;">Food Plan</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${p.nights}</td><td class="cr">${formatINRPlainDecimal(Number(p.planCharge))}</td><td class="cr">${formatINRPlainDecimal(p.planCharges)}</td></tr>`);
          } else if (p.planCharge > 0) {
            const blended = Number(p.roomRate) + Number(p.planCharge);
            // Extra Bed double-count fix (2026-11-01, agent.md) — p.amount already has extraBedTotal
            // folded in (set at the periods map above, `+ extraBedTotal`), and the Extra Bed row
            // pushed just below shows that same money again — net it out here so the two rows add
            // up to p.amount, not p.amount + extraBedTotal twice over.
            const roomLineAmt = Number(p.amount) - (Number(p.extraBedTotal) || 0);
            rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation incl. ${p.planCode} (${p.nights} Night${p.nights !== 1 ? 's' : ''})${dateRange}${discInfo} — ${p.pax} pax</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${p.nights}</td><td class="cr">${formatINRPlainDecimal(blended)}</td><td class="cr">${formatINRPlainDecimal(roomLineAmt)}</td></tr>`);
          } else {
            // Same Extra Bed double-count fix as above.
            const roomLineAmt = Number(p.amount) - (Number(p.extraBedTotal) || 0);
            rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation (${p.nights} Night${p.nights !== 1 ? 's' : ''})${dateRange}${discInfo}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${p.nights}</td><td class="cr">${formatINRPlainDecimal(Number(p.roomRate))}</td><td class="cr">${formatINRPlainDecimal(roomLineAmt)}</td></tr>`);
          }
          // Extra Bed (2026-09-10, agent.md) — shown as its own line so the guest can see what
          // they're being charged for, not silently folded into the Room Accommodation amount.
          if (Number(p.extraBedTotal) > 0) {
            rows.push(`<tr><td style="padding-left:16px;color:#555;">Extra Bed — Room ${seg.roomNumber}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${p.nights}</td><td class="cr">${formatINRPlainDecimal(Number(p.extraBedPerNight) || 0)}</td><td class="cr">${formatINRPlainDecimal(Number(p.extraBedTotal) || 0)}</td></tr>`);
          }
          return rows;
        });
      }
      const rows = [];
      const paxInfo = `${seg.pax || pax} pax`;
      if (seg.hasPlan && planSeparate) {
        rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation (${seg.nights} Night${seg.nights !== 1 ? 's' : ''})</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(Number(seg.rate))}</td><td class="cr">${formatINRPlainDecimal(Number(seg.roomCharges))}</td></tr>`);
        rows.push(`<tr><td style="padding-left:16px;color:#555;">Food Plan</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(Number(seg.planCharge))}</td><td class="cr">${formatINRPlainDecimal(Number(seg.planCharges))}</td></tr>`);
      } else if (seg.hasPlan) {
        const blended = Number(seg.rate) + Number(seg.planCharge);
        rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation incl. ${seg.planCode} (${seg.nights} Night${seg.nights !== 1 ? 's' : ''}) — ${paxInfo}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(blended)}</td><td class="cr">${formatINRPlainDecimal(Number(seg.charges))}</td></tr>`);
      } else {
        rows.push(`<tr><td>Room ${seg.roomNumber} — Accommodation (${seg.nights} Night${seg.nights !== 1 ? 's' : ''})</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${seg.nights}</td><td class="cr">${formatINRPlainDecimal(Number(seg.rate))}</td><td class="cr">${formatINRPlainDecimal(Number(seg.charges))}</td></tr>`);
      }
      return rows;
    }).join('');
  } else if (ratePeriodsList?.length) {
    const catName = room?.roomCategory?.name || 'Room';
    roomRows = ratePeriodsList.flatMap((p) => {
      const pc = Number(p.planCharge) || 0;
      const rr = Number(p.roomRate) || 0;
      const n = Number(p.nights) || 1;
      const factor = 1 - (Number(p.discount) || 0) / 100;
      const discInfo = Number(p.discount) > 0 ? ` (−${p.discount}%)` : '';
      // Plan Discount % (2026-09-27, agent.md) — separate from the room's own `factor`/discInfo above.
      const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
      const planDiscInfo = Number(p.planDiscount) > 0 ? ` (−${p.planDiscount}%)` : '';
      if (pc > 0 && planSeparate) {
        const rows = [
          `<tr><td>Room Accommodation — ${catName}${discInfo}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${n}</td><td class="cr">${formatINRPlainDecimal(rr)}</td><td class="cr">${formatINRPlainDecimal((rr * n * factor))}</td></tr>`,
          `<tr><td style="padding-left:16px;color:#555;">Food Plan${planDiscInfo}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${n}</td><td class="cr">${formatINRPlainDecimal(pc)}</td><td class="cr">${formatINRPlainDecimal((pc * n * planFactor))}</td></tr>`,
        ];
        if (p.extraBedEnabled && Number(p.extraBedQty) > 0) {
          rows.push(`<tr><td style="padding-left:16px;color:#555;">Extra Bed × ${Number(p.extraBedQty)}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${n}</td><td class="cr">${formatINRPlainDecimal(Number(p.extraBedRate) || 0)}</td><td class="cr">${formatINRPlainDecimal(Number(p.extraBedAmount) || 0)}</td></tr>`);
        }
        return rows;
      }
      const blendedRate = rr + pc;
      const planInfo = pc > 0 ? ` + ${p.foodPlan?.code} (${Number(p.pax) || 1} pax)` : '';
      // Extra Bed double-count fix (2026-11-01, agent.md) — p.amount is the raw HotelBooking.
      // ratePeriods entry's own `amount` field, which the schema itself documents as already
      // including extraBedAmount (HotelBooking.js: "extraBedAmount ... included in `amount`
      // above"). The Extra Bed row pushed just below shows that same money again — net it out
      // here so the two rows add up to p.amount, not p.amount + extraBedAmount twice over.
      const extraBedBaked = (p.extraBedEnabled && Number(p.extraBedQty) > 0) ? (Number(p.extraBedAmount) || 0) : 0;
      const roomLineAmt = Number(p.amount || 0) - extraBedBaked;
      const rows = [`<tr><td>Room Accommodation — ${catName}${planInfo}${discInfo}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${n}</td><td class="cr">${formatINRPlainDecimal(blendedRate)}</td><td class="cr">${formatINRPlainDecimal(roomLineAmt)}</td></tr>`];
      // Extra Bed (2026-09-10, agent.md) — shown as its own line so the guest can see what
      // they're being charged for, not silently folded into the Room Accommodation amount.
      if (p.extraBedEnabled && Number(p.extraBedQty) > 0) {
        rows.push(`<tr><td style="padding-left:16px;color:#555;">Extra Bed × ${Number(p.extraBedQty)}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${n}</td><td class="cr">${formatINRPlainDecimal(Number(p.extraBedRate) || 0)}</td><td class="cr">${formatINRPlainDecimal(Number(p.extraBedAmount) || 0)}</td></tr>`);
      }
      return rows;
    }).join('');
  } else if (primaryFoodPlanHtml?.extraCharge > 0 && planSeparate) {
    const pc = Number(primaryFoodPlanHtml.extraCharge) * pax;
    roomRows = `<tr><td>Room Accommodation — ${room?.roomCategory?.name || 'Room'}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights} Night${nights > 1 ? 's' : ''}</td><td class="cr">${formatINRPlainDecimal(roomRate)}</td><td class="cr">${formatINRPlainDecimal((roomRate * nights))}</td></tr>`
      + `<tr><td style="padding-left:16px;color:#555;">Food Plan</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights}</td><td class="cr">${formatINRPlainDecimal(pc)}</td><td class="cr">${formatINRPlainDecimal((pc * nights))}</td></tr>`;
  } else if (primaryFoodPlanHtml?.extraCharge > 0) {
    const blended = roomRate + Number(primaryFoodPlanHtml.extraCharge) * pax;
    roomRows = `<tr><td>Room Accommodation incl. ${primaryFoodPlanHtml.code} — ${room?.roomCategory?.name || 'Room'} — ${pax} pax</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights} Night${nights > 1 ? 's' : ''}</td><td class="cr">${formatINRPlainDecimal(blended)}</td><td class="cr">${formatINRPlainDecimal((blended * nights))}</td></tr>`;
  } else if (Number(billData.splitFoodPlanTotal) > 0 && planSeparate) {
    // Split Billing per-payer print (HotelSplitDialog) — their proportional share of the
    // combined room charges, split into a room-only row and a food-plan row.
    const planTotal     = Number(billData.splitFoodPlanTotal);
    const roomOnlyTotal = Math.max(0, roomCharges - planTotal);
    roomRows = `<tr><td>Room Accommodation — ${room?.roomCategory?.name || 'Room'} (Your Share)</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights} Night${nights > 1 ? 's' : ''}</td><td class="cr">${formatINRPlainDecimal((roomOnlyTotal / nights))}</td><td class="cr">${formatINRPlainDecimal(roomOnlyTotal)}</td></tr>`
      + `<tr><td style="padding-left:16px;color:#555;">Food Plan (Your Share)</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights}</td><td class="cr">${formatINRPlainDecimal((planTotal / nights))}</td><td class="cr">${formatINRPlainDecimal(planTotal)}</td></tr>`;
  } else {
    // Extra Bed (2026-09-11, agent.md — real bug: a reprint of a bill with Extra Bed showed only
    // one blended "Room Accommodation" line, with no way to see the Extra Bed charge at all).
    // roomCharges is the FULL taxable room total, already including Extra Bed folded in (see
    // calcAmount, HotelRoomBookingDialog.jsx — a period's amount is room+plan+extraBed merged) —
    // billData.extraBedAmount is a separately-stored SUBSET of that same total (the flat,
    // whole-stay snapshot settleHotelBill now saves), so it must be SUBTRACTED from the room row
    // here, not added on top, or the printed rows would sum to more than the actual charge.
    const flatExtraBedAmount = Number(billData.extraBedAmount) || 0;
    const roomOnlyCharges = Math.max(0, roomCharges - flatExtraBedAmount);
    // Rate is DERIVED from the actual charged total (roomCharges / nights), not the separately
    // stored billData.roomRate — that field is only ever a flat snapshot of the room's LIVE
    // master tariff taken at settlement time (HotelBillingDialog's top-level `roomRate`), which
    // drifts once the room's tariff is later revised. Reprints (HotelBilling.jsx's
    // printRoomCheckoutBill, SettlementPending.jsx) rebuild this billData purely from the frozen
    // HotelTransaction fields with no ratePeriods breakdown, so trusting the stored roomRate
    // showed the CURRENT master rate next to the historically-correct roomCharges total —
    // deriving it from roomCharges instead keeps Rate × Nights == Amount always, for old and new
    // bills alike, without needing to touch what gets saved at settlement.
    const effectiveRate = nights > 0 ? roomOnlyCharges / nights : roomRate;
    roomRows = `<tr><td>Room Accommodation — ${room?.roomCategory?.name || 'Room'}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights} Night${nights > 1 ? 's' : ''}</td><td class="cr">${formatINRPlainDecimal(effectiveRate)}</td><td class="cr">${formatINRPlainDecimal(roomOnlyCharges)}</td></tr>`;
    if (flatExtraBedAmount > 0) {
      roomRows += `<tr><td style="padding-left:16px;color:#555;">Extra Bed${Number(billData.extraBedQty) > 1 ? ` × ${Number(billData.extraBedQty)}` : ''}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">${nights}</td><td class="cr">${formatINRPlainDecimal(Number(billData.extraBedRate) || 0)}</td><td class="cr">${formatINRPlainDecimal(flatExtraBedAmount)}</td></tr>`;
    }
  }

  // Room display: journey string for shift/transfer, comma-list for linked, plain for simple stays
  const roomJourneyDisplay = linkedRoomBilling
    ? linkedRoomBilling.map((s) => 'Room ' + s.roomNumber).join(', ')
    : (billData.roomJourney || room?.roomNumber || '—');

  const stayRoomCells = linkedRoomBilling
    ? '<div class="dc full"><span class="lbl">Room No. :</span><span>' + roomJourneyDisplay + '</span></div>'
        + '<div class="dc"><span class="lbl">Floor :</span><span>' + (room?.floor?.floorName || '—') + '</span></div>'
        + '<div class="dc"><span class="lbl">Room Type :</span><span>' + (room?.roomCategory?.name || '—') + '</span></div>'
    : '<div class="dc"><span class="lbl">Room No. :</span><span>' + roomJourneyDisplay + '</span></div>'
        + '<div class="dc"><span class="lbl">Room Type :</span><span>' + (room?.roomCategory?.name || '—') + '</span></div>'
        + '<div class="dc"><span class="lbl">Floor :</span><span>' + (room?.floor?.floorName || '—') + '</span></div>'
        + '<div class="dc"><span class="lbl">Bed Type :</span><span>' + (room?.bedType?.name || '—') + '</span></div>';

  // Bug fix (2026-08-16): extraRows used to render regardless of showOtherServices — Food/Bar each
  // have their own dedicated table fully wrapped in their own showRestaurantFood/showRestaurantBar
  // check (below), but Other Services' items live inside the always-present CHARGES table with no
  // such gate, so switching "Other Services" off on a reprint (HotelBilling.jsx's Reprint Options
  // dialog) hid the summary recap line further down but left the itemized row printing anyway. Now
  // gated the same way Food/Bar already are.
  const includeOtherServicesInPrint = showRestaurantAndServices && showOtherServices;
  // S.No + Bill No columns (2026-08-23, agent.md) — matches the S.No/Bill No style every other
  // itemized section (RESTAURANT FOOD/BAR, BANQUET) already uses, "so all format will be same".
  // A due-bill-derived entry's serviceName was built as "Name (BILLNO)" (see buildBillData above,
  // dueOtherServiceBills.map) — parsed back out into its own column instead of staying buried in
  // the Description text. Legacy plain otherServices[] items (no source bill) have no such suffix
  // and correctly show '—' for Bill No (agent.md §8 — absent, not zeroed/guessed).
  const BILL_NO_SUFFIX = /^(.*)\s\(([^()]+)\)$/;
  const extraRows = includeOtherServicesInPrint
    ? extraCharges
        .filter((e) => Number(e.amount) > 0)
        // Fallback 'Service' (not '—') matches this app's own established convention for a
        // nameless charge — HotelGuestAccountDialog.jsx/HotelSplitDialog.jsx/HotelMergeBillDialog.jsx
        // all already use 'Service' here; this print builder was the one outlier still showing a
        // bare dash on the printed Tax Invoice whenever an Other Services entry had no
        // serviceName/description set (e.g. older pre-Item-Check-redesign data).
        .map((e, i) => {
          const label = e.serviceName || e.description || 'Service';
          const m = label.match(BILL_NO_SUFFIX);
          const desc   = m ? m[1] : label;
          const billNo = m ? m[2] : '—';
          // Amount column shows tax-inclusive (2026-08-24, agent.md) — matches the RESTAURANT
          // (FOOD)/(BAR)/BANQUET tables' own "Amount already includes tax" convention just below.
          // Rate stays the base per-unit figure (Qty is always 1 here) so Rate × Qty still reads as
          // the taxable base even though it no longer equals the Amount cell — same trade-off the
          // CHARGES table above already accepts (its own Amount column is taxable-only, tax is a
          // separate summary line), just inverted here to match Restaurant's inclusive convention.
          const rawAmount = Number(e.amount) || 0;
          const inclusiveAmount = gstRegistered ? rawAmount * otherServicesInclusiveFactor : rawAmount;
          // Date column (2026-09-11, agent.md bug fix) — matches RESTAURANT (FOOD)/(BAR)'s own
          // per-row date; absent (not guessed) for a legacy otherServices[] entry or a pre-fix
          // record with no serviceDate stored, agent.md §8.
          const dateCell = e.serviceDate ? new Date(e.serviceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
          return `<tr><td class="cn">${i + 1}</td><td>${billNo}</td><td>${dateCell}</td><td>${desc}</td><td class="cn">${HOTEL_SAC}</td><td class="cr">1</td><td class="cr">${formatINRPlainDecimal(rawAmount)}</td><td class="cr">${formatINRPlainDecimal(Math.round(inclusiveAmount))}</td></tr>`;
        })
        .join('')
    : '';

  let statusBadgeClass, statusBadgeText;
  // Plain "TAX INVOICE" duplicates the .inv-bar banner already printed at the top of the page —
  // no footer badge needed for that case. Estimate/Settlement Pending/Paid badges carry real,
  // distinguishing information (this is a draft / still owed / how it was paid), so those stay.
  if (isEstimate)   { statusBadgeClass = 'estimate';  statusBadgeText = 'ESTIMATE — NOT A FINAL BILL'; }
  else if (!isPaid) { statusBadgeClass = 'finalbill'; statusBadgeText = ''; }
  else if (isBtc || isHoAdvance) { statusBadgeClass = 'btc'; statusBadgeText = 'SETTLEMENT PENDING'; }
  else               { statusBadgeClass = 'paid';      statusBadgeText = 'PAID — ' + methodLabel.toUpperCase(); }

  // A fully paid (non-BTC/HO-Advance) bill has nothing left owing, regardless of what balanceDue
  // the caller computed pre-payment (every openPrintWindow() call site reuses the same
  // finalTotal-advancePaid value whether or not settlement already happened) — enforce the
  // zero-balance invariant here, the one place all 5 consumers of this function route through,
  // rather than at each call site.
  // Reprint with Food/Bar/Other Services hidden (fixed 2026-10-01): grandTotalPrint already drops
  // those sections, but the caller's balanceDue is the full stored folio balance, so Balance Due/
  // Net Amount INR printed higher than the Grand Total right above them (₹17,110 vs ₹15,405.40).
  // Remove the same hidden amount from the balance so it stays consistent with what's printed.
  const hiddenSectionsAmount = Number(totalAmount) - grandTotalPrint;
  const displayBalanceDue = (isPaid && !isBtc && !isHoAdvance)
    ? 0
    : Math.max(0, Number(balanceDue) - Math.max(0, hiddenSectionsAmount));

  // BILL SUMMARY restructure (2026-08-23, agent.md) — Room/Restaurant/Bar/Other Services are each
  // treated as their own separate "bill" at this summary level, mirroring how they're already
  // separate underlying bill records (HotelTransaction/PosTransaction/HotelWalkInTransaction).
  // BILL SUMMARY always shows (Room Tariff is unconditional); Room Tariff/Restaurant/Other Services
  // each print one *inclusive of all taxes* line (their own CGST/SGST is itemized in Room's own
  // detailed box above / already went to their own bill's own invoice, not repeated here) — Bar
  // gets no such note since Bar/liquor sits outside GST entirely (state excise, no CGST/SGST to
  // fold in). otherServicesTotalPrint/svcCgst*Print are the TAXABLE value and tax separately
  // (unlike Restaurant/Bar/Banquet's totals below, which are already gross/collected amounts), so
  // Other Services needs the tax folded back in here to actually be "inclusive".
  const accommodationTotal = taxableVal + accomCgst5Print * 2 + accomCgst18Print * 2;
  // CHARGES box's own Round Off (2026-08-24, agent.md, user feedback) — accommodationTotal is
  // routinely a fraction (e.g. ₹2,740.50) but its "Total" row prints via formatINR, which silently
  // whole-rupee-rounds for display (₹2,741) with no line showing where that extra ₹0.50 came from
  // — the printed math (Taxable Value + CGST + SGST) didn't visibly add up to the Total shown right
  // below it. This is a SEPARATE figure from the whole-bill `roundOff` (§135.1) — that one reconciles
  // the FINAL Grand Total (which also folds in Restaurant/Banquet/Other Services), this one is local
  // to the Accommodation-only subtotal shown in THIS box, same "declare a Round Off line matching
  // formatINR's own rounding" convention already used for the Grand Total further down.
  const accommodationRoundOff = parseFloat((Math.round(accommodationTotal) - accommodationTotal).toFixed(2));
  const showFoodSummaryRow  = foodRowShown && restaurantFoodTotal > 0;
  const showBarSummaryRow   = barRowShown && restaurantBarTotal > 0;
  const showOtherSummaryRow = otherServicesRowShown && otherServicesTotalPrint > 0;
  const showBanquetSummaryRow = showBanquet && banquetTotal > 0;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${isEstimate ? 'Estimate' : 'Hotel Bill'} — ${booking?.guestName || 'Guest'}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
  .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; position:relative; }

  .hdr { position:relative; text-align:${printConfig?.headerAlignment || 'center'}; border-bottom:2px solid #16A34A; padding-bottom:8px; margin-bottom:8px; }
  .hdr-name { font-size:18px; font-weight:700; letter-spacing:1px; color:#16A34A; }
  .hdr-sub  { font-size:10px; color:#555; margin-top:2px; line-height:1.6; }
  .hdr-gstin{ font-size:10px; font-weight:600; color:#333; margin-top:3px; }
  .hdr-logo { max-height:80px; max-width:220px; object-fit:contain; }
  .hdr-logo.pos-left  { position:absolute; left:0; top:0; }
  .hdr-logo.pos-right { position:absolute; right:0; top:0; }
  .hdr-logo.pos-center{ display:block; margin:0 auto 6px; }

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
  .tr.grand { font-weight:700; font-size:12px; background:#e0f2f1; padding:6px 12px; }
  .tr.adv   { color:#16a34a; font-weight:600; }
  .tr.bal   { font-weight:700; font-size:13px; background:#fff8e1; padding:7px 12px; border-bottom:none; }

  .net-band { display:flex; justify-content:space-between; align-items:center;
    background:#16A34A; color:#fff; padding:7px 12px; font-weight:700; font-size:13px; margin-top:8px; }
  .words { padding:5px 10px; border:1px solid #ccc; border-top:none; font-size:10.5px; font-style:italic; color:#444; }

  table.gst { width:100%; border-collapse:collapse; border:1px solid #ccc; border-top:none; }
  table.gst th, table.gst td { padding:4px 8px; border:1px solid #eee; font-size:10.5px; text-align:center; }
  table.gst th { background:#e0f2f1; }

  .badge { display:inline-block; padding:3px 10px; border-radius:4px; font-size:11px; font-weight:700; margin-top:6px; }
  .badge.paid      { background:#dcfce7; color:#16a34a; border:1px solid #bbf7d0; }
  .badge.btc       { background:#fff3e0; color:#f7931a; border:1px solid #fed7aa; }
  .badge.estimate  { background:#fef9c3; color:#854d0e; border:1px solid #fde047; }
  .badge.finalbill { background:#e3f2fd; color:#1565c0; border:1px solid #bbdefb; }
  .badge.splitbill { background:#ede9fe; color:#6d28d9; border:1px solid #c4b5fd; }

  .est-watermark { position:fixed; top:38%; left:50%; transform:translate(-50%,-50%) rotate(-35deg);
    font-size:80px; font-weight:900; color:rgba(0,0,0,0.055); white-space:nowrap; pointer-events:none; z-index:0; letter-spacing:6px; }

  .footer { margin-top:28px; display:grid; grid-template-columns:1fr 1fr; gap:10mm; }
  .sig { text-align:center; }
  .sig-line { border-top:1px solid #555; padding-top:5px; font-size:10px; color:#666; margin-top:18px; }

  /* GST E-Invoice (2026-08-23) — same convention as the Restaurant A4 template's .einv-block. */
  .einv-block { display:flex; align-items:center; gap:10px; border:1px solid #ccc; padding:8px 10px; margin-top:10px; }
  .einv-qr { width:70px; height:70px; flex-shrink:0; }
  .einv-details { font-size:9.5px; color:#333; line-height:1.6; word-break:break-all; }
  .einv-details .lbl { font-weight:700; }

  /* Page-break handling (2026-08-24, agent.md; narrowed same day after a real blank-trailing-page
     report) — a multi-page A4 bill (linked rooms/Restaurant/Banquet/Other Services can easily push
     a stay's invoice past one page) used to break wherever the browser's default reflow happened
     to land — mid-table-row, right under a section header with no rows below it, etc. These keep
     each logical block intact and repeat the items table's column headers on the continuation page
     instead. Only applied to .grid/.totals — the two BIG structured info blocks where a mid-split
     would visibly break a label from its value. Deliberately NOT applied to the small trailing
     blocks (.net-band, .words, table.gst, .footer, .einv-block): when one of those doesn't quite
     fit in whatever's left at the bottom of page 1, "avoid" relocated the WHOLE small block to page
     2 instead of just letting it flow — leaving page 1 with a chunk of blank space at the bottom
     and page 2 looking almost entirely empty (all it had was a 2-line signature footer, or similar).
     None of these are multi-row tables that need row-level protection (table.items tr still has
     that below) — a plain-text bar or a two-cell signature row splitting across the fold is a far
     smaller visual problem than an entire spurious near-blank page. */
  .grid, .totals { page-break-inside:avoid; break-inside:avoid; }
  .sec { page-break-after:avoid; break-after:avoid; }
  table.items { page-break-inside:auto; }
  table.items thead { display:table-header-group; }
  table.items tr { page-break-inside:avoid; break-inside:avoid; }

  @media print {
    body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .page { padding:8mm 10mm 14mm; }
    @page { size:A4 portrait; margin:5mm; }
  }
</style>
</head>
<body>
<div class="page">
  ${isEstimate ? '<div class="est-watermark">ESTIMATE</div>' : ''}

  <div class="hdr">
    ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
    ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
    ${h.stateName ? `<div class="hdr-sub">State: ${h.stateName}</div>` : ''}
    ${h.tel   ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
    ${h.email ? `<div class="hdr-sub">E-Mail: ${h.email}</div>` : ''}
    ${h.gstin ? `<div class="hdr-gstin">GSTIN: ${h.gstin}</div>` : ''}
  </div>

  <div class="inv-bar">${isEstimate ? 'ESTIMATE BILL (DRAFT)' : 'TAX INVOICE'}</div>

  <div class="sec">GUEST DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Guest Name :</span><span>${booking?.guestName || '—'}</span></div>
    <div class="dc"><span class="lbl">Bill No. :</span><span>${billNo || '—'}</span></div>
    <div class="dc"><span class="lbl">Phone :</span><span>${booking?.phone || '—'}</span></div>
    <div class="dc"><span class="lbl">Bill Date :</span><span>${today}</span></div>
    ${(booking?.resId || booking?.bookingNo) ? `<div class="dc"><span class="lbl">Reservation ID :</span><span>${booking.resId || booking.bookingNo}</span></div>` : ''}
    ${additionalGuestNames.length ? `<div class="dc full"><span class="lbl">Other Guest(s) :</span><span>${additionalGuestNames.join(', ')}</span></div>` : ''}
    ${booking?.address ? `<div class="dc full"><span class="lbl">Guest Address :</span><span>${booking.address}</span></div>` : ''}
    ${booking?.companyName ? `<div class="dc full"><span class="lbl">Company :</span><span>${booking.companyName}</span></div>` : ''}
    ${booking?.gstin ? `<div class="dc full"><span class="lbl">Company GSTIN :</span><span>${booking.gstin}</span></div>` : ''}
    ${booking?.companyAddress ? `<div class="dc full"><span class="lbl">Company Address :</span><span>${booking.companyAddress}</span></div>` : ''}
    ${booking?.billingInstructions ? `<div class="dc full"><span class="lbl">Billing Instructions :</span><span>${booking.billingInstructions}</span></div>` : ''}
    ${booking?.specialInstructions ? `<div class="dc full"><span class="lbl">Special Instructions :</span><span>${booking.specialInstructions}</span></div>` : ''}
  </div>

  <div class="sec">STAY DETAILS</div>
  <div class="grid">
    ${stayRoomCells}
    <div class="dc"><span class="lbl">Arrival :</span><span>${fmtDateTime(booking?.arrivalDate, booking?.arrivalTime)}</span></div>
    <div class="dc"><span class="lbl">Departure :</span><span>${fmtDateTime(booking?.departureDate, booking?.departureTime)}</span></div>
    <div class="dc"><span class="lbl">Nights :</span><span>${nights}</span></div>
    <div class="dc"><span class="lbl">Pax :</span><span>${booking?.pax || 1}</span></div>
  </div>

  <div class="sec">CHARGES</div>
  <table class="items">
    <thead>
      <tr>
        <th style="width:40%">Description</th>
        <th class="cn" style="width:13%">SAC Code</th>
        <th class="cr" style="width:8%">Qty</th>
        <th class="cr" style="width:14%">Rate (₹)</th>
        <th class="cr" style="width:14%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${roomRows}
    </tbody>
  </table>

  <div class="totals">
    ${discountAmount > 0 ? `<div class="tr disc"><span>Discount (on Accommodation)</span><span>−${formatINRDecimal(Number(discountAmount))}</span></div>` : ''}
    <div class="tr"><span>Taxable Value</span><span>${formatINRDecimal(taxableVal)}</span></div>
    ${gstRegistered && accomCgst5Print > 0 ? `
    <div class="tr"><span>CGST @ 2.5%</span><span>${formatINRDecimal(accomCgst5Print)}</span></div>
    <div class="tr"><span>SGST @ 2.5%</span><span>${formatINRDecimal(accomCgst5Print)}</span></div>` : ''}
    ${gstRegistered && accomCgst18Print > 0 ? `
    <div class="tr"><span>CGST @ 9%</span><span>${formatINRDecimal(accomCgst18Print)}</span></div>
    <div class="tr"><span>SGST @ 9%</span><span>${formatINRDecimal(accomCgst18Print)}</span></div>` : ''}
    ${accommodationRoundOff !== 0 ? `<div class="tr"><span>Round Off</span><span>${accommodationRoundOff > 0 ? '+' : '-'}₹${formatINRPlainDecimal(Math.abs(accommodationRoundOff))}</span></div>` : ''}
    <div class="tr" style="font-weight:700;border-top:1px solid #ddd;padding-top:4px;"><span>Total</span><span>${formatINRDecimal(accommodationTotal + accommodationRoundOff)}</span></div>
  </div>

  ${restaurantFoodBills.length > 0 && showRestaurantAndServices && showRestaurantFood ? `
  <div class="sec" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
    <span>RESTAURANT (FOOD)</span><span style="font-size:9px;font-weight:400;opacity:0.85;">*Inclusive of all taxes</span>
  </div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="width:6%">S.No</th>
        <th style="width:42%">Bill No</th>
        <th style="width:30%">Date</th>
        <th class="cr" style="width:22%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${restaurantFoodBills.map((tx, i) => `<tr><td class="cn">${i + 1}</td><td>${tx.billNo || tx.invoiceNumber || 'Restaurant Bill'}</td><td>${fmtDate(tx.businessDate || tx.paidAt)}</td><td class="cr">${formatINRDecimal(roomAmtPrint(tx))}</td></tr>`).join('')}
    </tbody>
    <tfoot><tr><td colspan="3" class="cr">Restaurant Food Total</td><td class="cr">${formatINRDecimal(Number(restaurantFoodTotal))}</td></tr></tfoot>
  </table>` : ''}
  ${restaurantBarBills.length > 0 && showRestaurantAndServices && showRestaurantBar ? `
  <div class="sec" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
    <span>RESTAURANT (BAR)</span><span style="font-size:9px;font-weight:400;opacity:0.85;">*Inclusive of all taxes</span>
  </div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="width:6%">S.No</th>
        <th style="width:42%">Bill No</th>
        <th style="width:30%">Date</th>
        <th class="cr" style="width:22%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${restaurantBarBills.map((tx, i) => `<tr><td class="cn">${i + 1}</td><td>${tx.billNo || tx.invoiceNumber || 'Restaurant Bill'}</td><td>${fmtDate(tx.businessDate || tx.paidAt)}</td><td class="cr">${formatINRDecimal(roomAmtPrint(tx))}</td></tr>`).join('')}
    </tbody>
    <tfoot><tr><td colspan="3" class="cr">Restaurant Bar Total</td><td class="cr">${formatINRDecimal(Number(restaurantBarTotal))}</td></tr></tfoot>
  </table>` : ''}
  ${extraRows ? `
  <div class="sec" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
    <span>OTHER SERVICES</span>${gstRegistered ? '<span style="font-size:9px;font-weight:400;opacity:0.85;">*Inclusive of all taxes</span>' : ''}
  </div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="width:5%">S.No</th>
        <th style="width:14%">Bill No</th>
        <th style="width:14%">Date</th>
        <th style="width:24%">Description</th>
        <th class="cn" style="width:11%">SAC Code</th>
        <th class="cr" style="width:7%">Qty</th>
        <th class="cr" style="width:12%">Rate (₹)</th>
        <th class="cr" style="width:13%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${extraRows}
    </tbody>
    <!-- Taxable Value/CGST/SGST breakdown removed here (2026-08-24, user feedback) — redundant
         once Amount above already shows the tax-inclusive figure per row; its own tax rate/amount
         is still disclosed, folded into the HSN/SAC SUMMARY table below (same SAC 996311, same
         rate slabs as Accommodation) instead of a second, separately-labeled recap here. Matches
         the RESTAURANT (FOOD)/(BAR)/BANQUET tables' own tfoot-only convention exactly. -->
    <tfoot><tr><td colspan="7" class="cr">Other Services Total</td><td class="cr">${formatINRDecimal(otherServicesInclusive)}</td></tr></tfoot>
  </table>` : ''}
  ${banquetBills.length > 0 && showBanquet ? `
  <div class="sec" style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;">
    <span>BANQUET</span><span style="font-size:9px;font-weight:400;opacity:0.85;">*Inclusive of all taxes</span>
  </div>
  <table class="items">
    <thead>
      <tr>
        <th class="cn" style="width:6%">S.No</th>
        <th style="width:42%">Bill No</th>
        <th style="width:30%">Date</th>
        <th class="cr" style="width:22%">Amount (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${banquetBills.map((b, i) => `<tr><td class="cn">${i + 1}</td><td>${b.reservationId || '—'}</td><td>${b.updatedAt ? new Date(b.updatedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td><td class="cr">${formatINRDecimal(Number(b.billFinalAmount) || 0)}</td></tr>`).join('')}
    </tbody>
    <tfoot><tr><td colspan="3" class="cr">Banquet Total</td><td class="cr">${formatINRDecimal(Number(banquetTotal))}</td></tr></tfoot>
  </table>` : ''}

  <div class="sec" style="margin-top:8px;">BILL SUMMARY</div>
  <div class="totals">
    <div class="tr"><span>Room Tariff <span style="font-size:9px;color:#888;">(*inclusive of all taxes)</span></span><span>${formatINRDecimal(accommodationTotal + accommodationRoundOff)}</span></div>
    ${showFoodSummaryRow ? `<div class="tr"><span>Restaurant <span style="font-size:9px;color:#888;">(*inclusive of all taxes)</span></span><span>${formatINRDecimal(restaurantFoodTotal)}</span></div>` : ''}
    ${showBarSummaryRow ? `<div class="tr"><span>Bar</span><span>${formatINRDecimal(restaurantBarTotal)}</span></div>` : ''}
    ${showOtherSummaryRow ? `<div class="tr"><span>Other Services <span style="font-size:9px;color:#888;">(*inclusive of all taxes)</span></span><span>${formatINRDecimal(otherServicesInclusive)}</span></div>` : ''}
    ${showBanquetSummaryRow ? `<div class="tr"><span>Banquet${banquetBills.length > 1 ? ` (${banquetBills.length})` : ''} <span style="font-size:9px;color:#888;">(*inclusive of all taxes)</span></span><span>${formatINRDecimal(Number(banquetTotal))}</span></div>` : ''}
  </div>

  <div class="totals">
    ${roundOffAmount !== 0 ? `<div class="tr"><span>Round Off</span><span>${roundOffDisplay}</span></div>` : ''}
    <div class="tr grand"><span>Grand Total</span><span>${formatINRDecimal(grandTotalPrint)}</span></div>
    ${advancePaid > 0 ? `<div class="tr adv"><span>Advance Paid${advancePaymentMethod ? ` (${advancePaymentMethod.toUpperCase()})` : ''}</span><span>−${formatINRDecimal(Number(advancePaid))}</span></div>` : ''}
    ${advancePaid > 0 && advancePaymentMethod === 'banktransfer' && advanceBankTransferDetails.bankName
      ? `<div class="tr adv" style="font-size:10px;color:#666;"><span>&nbsp;&nbsp;${advanceBankTransferDetails.bankName}${advanceBankTransferDetails.utrId ? ` · UTR: ${advanceBankTransferDetails.utrId}` : ''}</span><span></span></div>` : ''}
    ${advancePaid > 0 && advancePaymentMethod === 'upi' && (advanceUpiDetails.transactionId || advanceUpiDetails.app)
      ? `<div class="tr adv" style="font-size:10px;color:#666;"><span>&nbsp;&nbsp;${advanceUpiDetails.app || ''}${advanceUpiDetails.app && advanceUpiDetails.transactionId ? ' · ' : ''}${advanceUpiDetails.transactionId ? `Txn: ${advanceUpiDetails.transactionId}` : ''}</span><span></span></div>` : ''}
    ${advancePaid > 0 && advancePaymentMethod === 'card' && (advanceCardDetails.cardNo || advanceCardDetails.utrId)
      ? `<div class="tr adv" style="font-size:10px;color:#666;"><span>&nbsp;&nbsp;${advanceCardDetails.cardNo ? `Card: ${advanceCardDetails.cardNo}` : ''}${advanceCardDetails.cardNo && advanceCardDetails.utrId ? ' · ' : ''}${advanceCardDetails.utrId ? `UTR: ${advanceCardDetails.utrId}` : ''}</span><span></span></div>` : ''}
    <div class="tr bal"><span>Balance Due</span><span>${formatINRDecimal(Number(displayBalanceDue))}</span></div>
  </div>

  <div class="net-band"><span>Net Amount INR</span><span>${formatINRDecimal(Number(displayBalanceDue))}</span></div>
  <div class="words">Amount in Words : INR ${toWords(Math.round(displayBalanceDue))} Only</div>

  <div style="text-align:center;margin-top:6px;">
    ${statusBadgeText ? `<span class="badge ${statusBadgeClass}">${statusBadgeText}</span>` : ''}${isSplit ? ' <span class="badge splitbill">SPLIT BILL</span>' : ''}
  </div>

  ${hasAccomGst ? `
  <div class="sec" style="margin-top:8px;">HSN / SAC SUMMARY</div>
  <table class="gst">
    <thead>
      <tr><th rowspan="2">SAC</th><th rowspan="2">Taxable Value</th>
          <th colspan="2">CGST</th><th colspan="2">SGST / UTGST</th><th rowspan="2">Total Tax</th></tr>
      <tr><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></tr>
    </thead>
    <tbody>
      ${hsn5Cgst > 0 ? `
      <tr>
        <td>${HOTEL_SAC}</td><td>${formatINRDecimal(hsn5Taxable)}</td>
        <td>2.5%</td><td>${formatINRDecimal(hsn5Cgst)}</td>
        <td>2.5%</td><td>${formatINRDecimal(hsn5Cgst)}</td>
        <td>${formatINRDecimal((hsn5Cgst * 2))}</td>
      </tr>` : ''}
      ${hsn18Cgst > 0 ? `
      <tr>
        <td>${HOTEL_SAC}</td><td>${formatINRDecimal(hsn18Taxable)}</td>
        <td>9%</td><td>${formatINRDecimal(hsn18Cgst)}</td>
        <td>9%</td><td>${formatINRDecimal(hsn18Cgst)}</td>
        <td>${formatINRDecimal((hsn18Cgst * 2))}</td>
      </tr>` : ''}
    </tbody>
  </table>` : ''}

  ${!isEstimate && isBtc ? `
  <div class="sec" style="margin-top:8px;">BTC DETAILS</div>
  <div class="totals">
    ${btcDetails.companyName ? `<div class="tr"><span>Company</span><span>${btcDetails.companyName}</span></div>` : ''}
    ${btcDetails.phone       ? `<div class="tr"><span>Contact</span><span>${btcDetails.phone}</span></div>` : ''}
    <div class="tr"><span>Settlement Status</span><span style="color:#f7931a;font-weight:700;">Pending</span></div>
  </div>` : ''}

  ${!isEstimate && paymentMethod === 'split' && Array.isArray(splitPayments) && splitPayments.length > 0 ? `
  <div class="sec" style="margin-top:8px;">SPLIT PAYMENT DETAILS</div>
  <div class="totals">
    ${splitPayments.map((p) => {
      const legMethod = String(p.method || '').toUpperCase();
      const refParts = [];
      if (p.method === 'banktransfer') {
        if (p.bankName) refParts.push(`Bank: ${p.bankName}`);
        if (p.utrId)    refParts.push(`UTR: ${p.utrId}`);
      } else if (p.method === 'upi') {
        if (p.upiApp)           refParts.push(p.upiApp);
        if (p.upiTransactionId) refParts.push(`Txn: ${p.upiTransactionId}`);
      } else if (p.method === 'card') {
        if (p.cardNo)    refParts.push(`Card: ${p.cardNo}`);
        if (p.cardUtrId) refParts.push(`UTR: ${p.cardUtrId}`);
      }
      const refLine = refParts.length ? ` (${refParts.join(' &middot; ')})` : '';
      return `<div class="tr"><span>${legMethod}${refLine}</span><span>${formatINRDecimal(Number(p.amount) || 0)}</span></div>`;
    }).join('')}
  </div>` : ''}

  ${!isEstimate && isBankTransfer ? `
  <div class="sec" style="margin-top:8px;">BANK TRANSFER DETAILS</div>
  <div class="totals">
    ${bankTransferDetails.bankName ? `<div class="tr"><span>Bank Name</span><span>${bankTransferDetails.bankName}</span></div>` : ''}
    ${bankTransferDetails.utrId    ? `<div class="tr"><span>UTR ID</span><span>${bankTransferDetails.utrId}</span></div>` : ''}
  </div>` : ''}

  ${!isEstimate && isUpiPrint && (upiDetails.transactionId || upiDetails.app) ? `
  <div class="sec" style="margin-top:8px;">UPI DETAILS</div>
  <div class="totals">
    ${upiDetails.app           ? `<div class="tr"><span>Payment App</span><span>${upiDetails.app}</span></div>` : ''}
    ${upiDetails.transactionId ? `<div class="tr"><span>Transaction ID</span><span>${upiDetails.transactionId}</span></div>` : ''}
  </div>` : ''}

  ${!isEstimate && isCardPrint && (cardDetails.cardNo || cardDetails.utrId) ? `
  <div class="sec" style="margin-top:8px;">CARD DETAILS</div>
  <div class="totals">
    ${cardDetails.cardNo ? `<div class="tr"><span>Card No.</span><span>${cardDetails.cardNo}</span></div>` : ''}
    ${cardDetails.utrId  ? `<div class="tr"><span>UTR ID</span><span>${cardDetails.utrId}</span></div>` : ''}
  </div>` : ''}

  ${einvoice ? `
  <div class="einv-block">
    <img src="${einvoice.qrImage}" alt="e-invoice QR" class="einv-qr" />
    <div class="einv-details">
      <div><span class="lbl">IRN:</span> ${einvoice.irn}</div>
      <div><span class="lbl">Ack No:</span> ${einvoice.ackNo} &nbsp; <span class="lbl">Ack Date:</span> ${einvoice.ackDate}</div>
    </div>
  </div>` : ''}

  <div class="footer">
    <div class="sig"><div class="sig-line">Receptionist Signature</div></div>
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
  </div>
</div>
</body>
</html>`;
}

// ─── Room segment builder (for bookings with shift history) ──────────────────
// Pure local Y/M/D arithmetic — deliberately never round-trips through toISOString(), which
// converts to UTC and silently shifts the date backward in any timezone ahead of UTC (IST +5:30:
// local midnight Aug 5 becomes "2026-08-04T18:30:00.000Z", i.e. Aug 4 after slicing) — that bug,
// caught in testing before it ever shipped, made the night-by-night loop below never advance
// (infinite loop). Same safe local-date convention already used elsewhere in this codebase
// (DayEndReport.jsx/ForecastReport.jsx's toLocalDateStr).
function addDaysStr(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

// Same local-date convention as addDaysStr above (2026-10-29, user-reported bug) — used only as
// the Payment Date field's fallback, for the rare case the Redux businessDate slice hasn't
// loaded yet when this dialog opens; the real default is businessDateToday (state.businessDate.date).
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// roomRate rebuild (2026-08-22, second pass) — the first attempt at this fix (per-segment
// enrichFromPeriods, exact fromDate/toDate match against a shift-segment's own boundaries) turned
// out NOT to actually work: ratePeriods is set once at booking/check-in time — usually ONE period
// spanning the whole stay, or a few periods split by explicit staff rate changes — and its date
// boundaries essentially never line up with WHEN a room shift later happened, since those are
// recorded independently. Traced by hand against 3 real Sinclairs bookings after the first "fix"
// shipped: all 3 still fell back to the room's own master rate, because no ratePeriods entry ever
// exactly matched a shift-segment's own date range. Confirmed this affects even the ORIGINAL
// booking (FBSLG/26/015) the first fix was written against — the exact-match check never actually
// fired for it either.
//
// This rebuild decouples the two things a "segment" used to conflate: WHICH ROOM the guest was in
// on a given night (from roomTransferHistory, in order) is a completely separate question from
// WHAT RATE applied that night (from ratePeriods, by which period's date range actually CONTAINS
// that night — not an exact match against a shift boundary). Walks the stay night by night,
// looking up (room, rate) independently for each night, then groups consecutive nights that share
// the same (room, rate, planCharge, discount) into one displayed segment — so a normal shift mid-
// stay with one flat ratePeriods entry for the whole stay still correctly produces one rate-wise
// segment (even though it's two room-wise segments), and the segment's own rate now always traces
// back to what was actually quoted for that night, never silently substituting the room's flat
// master rate unless truly nothing was ever quoted for it.
function buildRoomSegments(booking, currentRoom) {
  const history = (booking?.roomTransferHistory || []).filter((h) => h.type === 'shift');
  if (history.length === 0) return null;

  const sorted = [...history].sort((a, b) => new Date(a.date) - new Date(b.date));
  const periods = booking?.ratePeriods || [];

  // Which physical room covered a given night — independent of rate.
  const roomTimeline = [];
  let segStart = String(booking.arrivalDate).slice(0, 10);
  for (const entry of sorted) {
    const to = String(entry.date).slice(0, 10);
    roomTimeline.push({ roomNumber: entry.fromRoom?.roomNumber || '?', masterRate: Number(entry.prevRoomRate) || Number(entry.fromRoom?.rate) || 0, from: segStart, to });
    segStart = to;
  }
  const depDate = String(booking.departureDate).slice(0, 10);
  roomTimeline.push({ roomNumber: currentRoom?.roomNumber || '?', masterRate: Number(currentRoom?.rate) || 0, from: segStart, to: depDate });

  // Which quoted rate covered a given night — a period "contains" a night when
  // fromDate <= night < toDate, NOT an exact boundary match against any shift.
  const rateForNight = (nightStr) => {
    const p = periods.find((rp) => {
      const from = String(rp.fromDate || '').slice(0, 10);
      const to   = String(rp.toDate   || '').slice(0, 10);
      return from && to && nightStr >= from && nightStr < to;
    });
    return p
      ? { roomRate: Number(p.roomRate) || 0, planCharge: Number(p.planCharge) || 0, discount: Number(p.discount) || 0, planDiscount: Number(p.planDiscount) || 0, planCode: p.foodPlan?.code || '' }
      : null;
  };

  const arrivalStr = String(booking.arrivalDate).slice(0, 10);
  const segments = [];
  for (let n = arrivalStr; n < depDate; n = addDaysStr(n, 1)) {
    const room = roomTimeline.find((rt) => n >= rt.from && n < rt.to);
    const quote = rateForNight(n);
    const rate = quote ? quote.roomRate : (room?.masterRate || 0);
    const planCharge = quote ? quote.planCharge : 0;
    const discount = quote ? quote.discount : 0;
    // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount above.
    const planDiscount = quote ? quote.planDiscount : 0;
    const planCode = quote ? quote.planCode : '';
    const last = segments[segments.length - 1];
    if (last && last.roomNumber === room?.roomNumber && last.rate === rate && last.planCharge === planCharge && last.discount === discount && last.planDiscount === planDiscount) {
      last.nights += 1;
      last.departureDate = addDaysStr(n, 1);
    } else {
      segments.push({ roomNumber: room?.roomNumber || '?', rate, planCode, planCharge, discount, planDiscount, arrivalDate: n, departureDate: addDaysStr(n, 1), nights: 1 });
    }
  }

  return segments.map((seg) => {
    const factor = 1 - (seg.discount || 0) / 100;
    const planFactor = 1 - (seg.planDiscount || 0) / 100;
    const roomCharges = seg.rate * seg.nights * factor;
    const planCharges = seg.planCharge * seg.nights * planFactor;
    return { ...seg, roomCharges, planCharges, charges: roomCharges + planCharges };
  });
}

// ─── Linked room billing builder (for bookings with multiple simultaneous rooms) ─
// When the booking's date-wise ratePeriods are tagged with a `room` (agent.md §20.12
// per-room rate plans), that room's own periods are authoritative — each period already
// bakes in its own rate/discount/pax/food-plan combination. Rooms without any tagged
// period fall back to the flat rate × nights + linkedRoomFoodPlans calculation.
// Exported (2026-08-23, agent.md) — HotelBilling.jsx's reprint flow reuses this to rebuild the
// same per-room breakdown from the original booking, since a reprint previously never passed
// linkedRoomBilling at all and always fell through to generateHotelBillHTML's single-blended-row
// fallback, even for a genuinely multi-room booking.
export function buildLinkedRoomBilling(booking, nights, pax = 1) {
  const linkedRooms = booking?.linkedRooms || [];
  if (!linkedRooms.length || linkedRooms[0]?.roomNumber == null) return null;
  const primaryRoom = booking?.room;
  if (!primaryRoom?.roomNumber) return null;
  const n = Math.max(1, nights || 1);
  return [primaryRoom, ...linkedRooms].map((r, i) => {
    const roomPeriods = (booking?.ratePeriods || []).filter(
      (p) => p.room && String(p.room?._id || p.room) === String(r._id)
    );

    if (roomPeriods.length) {
      const periods = roomPeriods.map((p) => {
        const pNights = Number(p.nights) || 0;
        const factor  = 1 - (Number(p.discount) || 0) / 100;
        // Plan Discount % (2026-09-27, agent.md) — separate from the room's own `factor` above.
        const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
        // Extra Bed (2026-09-10, agent.md) — per-night equivalent folded into the blended `rate`
        // below (used for GST slab) and its total added to `charges`/`amount`.
        const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0;
        const extraBedTotal = Number(p.extraBedAmount) || (extraBedPerNight * pNights);
        return {
          fromDate: p.fromDate, toDate: p.toDate, nights: pNights,
          roomRate: Number(p.roomRate) || 0, planCharge: Number(p.planCharge) || 0,
          discount: Number(p.discount) || 0, planDiscount: Number(p.planDiscount) || 0, pax: Number(p.pax) || 1,
          planCode: p.foodPlan?.code || '', planName: p.foodPlan?.name || '',
          roomCharges: (Number(p.roomRate) || 0) * pNights * factor,
          planCharges: (Number(p.planCharge) || 0) * pNights * planFactor,
          extraBedPerNight, extraBedTotal,
          amount: (Number(p.amount) || 0) || ((Number(p.roomRate) || 0) * factor + (Number(p.planCharge) || 0) * planFactor) * pNights + extraBedTotal,
        };
      });
      const roomCharges = periods.reduce((s, p) => s + p.roomCharges, 0);
      const planCharges = periods.reduce((s, p) => s + p.planCharges, 0);
      const extraBedCharges = periods.reduce((s, p) => s + p.extraBedTotal, 0);
      const charges     = periods.reduce((s, p) => s + p.amount, 0);
      const planPeriod  = periods.find((p) => p.planCharge > 0);
      return {
        roomNumber:  r.roomNumber || '?',
        // effective blended nightly rate — used for GST slab; extra bed folded in per-night so a
        // room under ₹7500 alone can still cross into the 18% slab once the bed charge is added.
        rate:        (roomCharges + extraBedCharges) / n,
        planCharge:  planCharges / n,
        planCode:    planPeriod?.planCode || '',
        planName:    planPeriod?.planName || '',
        hasPlan:     planCharges > 0,
        nights:      n,
        roomCharges, planCharges, charges,
        isPrimary:   i === 0,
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
      planName:    fp?.name    || '',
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

// ─── Shared checkout-bill print/reprint builder (2026-09-17, agent.md) — HotelBilling.jsx's
// own Reprint button and ConsolidatedBillingReport.jsx's "Billing Register" reprint used to be
// two separately hand-maintained copies of this exact logic, so a fix landed in one (Extra Bed,
// linked-room breakdown, food plan suffix, restaurantBillIds/banquetBillIds matching) never
// reached the other — a reprint from Consolidated Billing Report silently showed stale/incorrect
// data even though the fresh print (and HotelBilling.jsx's own reprint) was correct. Extracted
// here so both callers share one implementation that can't drift again.
export async function printRoomCheckoutBillHtml(tx, { isPaid, overrides = {}, printConfig, gstRegistered } = {}) {
  const {
    showRestaurantFood: showFoodOverride = true,
    showRestaurantBar: showBarOverride = true,
    showOtherServices: showOtherServicesOverride = true,
    planSeparate: planSeparateOverride = false,
  } = overrides;
  // Per-room breakdown for a linked-room booking (2026-08-23, agent.md) — a reprint never
  // passed linkedRoomBilling at all (only the minimal booking:{guestName,phone,...} object
  // below, missing linkedRooms/ratePeriods entirely), so it always fell through to
  // generateHotelBillHTML's single-blended-row fallback even for a genuinely multi-room booking
  // — confirmed live on Sinclairs' SLGFOM/26/1644 (rooms 315+316 printed as one "9,000" line).
  // getBookingByRoom can't be reused here (filters to CURRENT bookings only); fetchBookingById
  // fetches the same original booking regardless of checkout status. Harmless no-op (returns
  // null) for an ordinary single-room booking.
  let fullBooking = null;
  if (tx.booking) {
    try { fullBooking = await hotelApi.fetchBookingById(tx.booking); } catch { /* best-effort */ }
  }
  const linkedRoomBilling = fullBooking
    ? buildLinkedRoomBilling(fullBooking, Number(tx.nights) || 1, Number(fullBooking?.pax) || 1)
    : null;
  // Per-rate-period breakdown for a SINGLE room whose rate changed mid-stay (2026-09-19,
  // agent.md — real bug reported live: a 2-period stay, each period with its own Extra Bed rate,
  // printed correctly fresh (HotelBillingDialog's live settlement passes booking.ratePeriods
  // straight through) but collapsed into one blended "9 Nights" row with a single wrong Extra Bed
  // rate on reprint). This is a DIFFERENT scenario from linkedRoomBilling above (which is for
  // multiple physical ROOMS via booking.linkedRooms) — buildLinkedRoomBilling correctly returns
  // null here since there's only one room, so this reprint fell through all the way to
  // generateHotelBillHTML's flat single-row fallback, which only has one whole-stay
  // extraBedAmount/Qty/Rate to show. Mirrors the exact condition HotelBillingDialog's own fresh
  // print uses (`!hasShiftHistory && !hasLinkedRooms && ratePeriodTotal !== null`), simplified
  // since a reprint never has shift-history rendering to begin with.
  const ratePeriods = (!linkedRoomBilling && Array.isArray(fullBooking?.ratePeriods) && fullBooking.ratePeriods.length)
    ? fullBooking.ratePeriods
    : null;
  // A merged-room checkout's restaurant/banquet bills can belong to any of the merged
  // bookings, not just the primary (`tx.booking`) — fetch per booking id and flatten, same
  // pattern HotelMergeBillDialog.jsx itself uses.
  const bookingIds = [tx.booking, ...(Array.isArray(tx.mergedBookings) ? tx.mergedBookings : [])].filter(Boolean);
  let restaurantBills = [];
  let banquetBills = [];
  if (bookingIds.length) {
    const [restResults, banqResults] = await Promise.all([
      Promise.all(bookingIds.map((id) => hotelApi.fetchRestaurantBillsByBooking(id, true).catch(() => []))),
      Promise.all(bookingIds.map((id) => hotelApi.fetchBanquetBillsByBooking(id, true).catch(() => []))),
    ]);
    // A BTC/HO-Advance bill's own room-posted restaurant/banquet charges are deliberately left
    // settledViaHotel:false at checkout (nothing collected yet, brain.md §79) — but they WERE
    // already folded into this bill's own totalAmount at the time it was rung up, so the guest/
    // company still needs to see them itemized on the invoice they're being asked to pay,
    // regardless of whether our internal "settled" bookkeeping flag has flipped yet. Matching
    // against tx.pendingRestaurantBillIds/pendingBanquetBillIds (populated at checkout
    // specifically for this) keeps a genuinely-excluded bill (never included at all) correctly
    // absent, while a pending-but-included one now still prints.
    const pendingRestaurantIds = new Set((tx.pendingRestaurantBillIds || []).map(String));
    const pendingBanquetIds    = new Set((tx.pendingBanquetBillIds    || []).map(String));
    // settledViaHotel alone is NOT proof this bill's money is actually part of THIS room's
    // totalAmount (fixed 2026-08-21) — posController.settleTransaction also sets it true when a
    // room-posted bill gets collected DIRECTLY at the restaurant counter instead (cash/card/split),
    // by design, so it stops showing "Pending" in Restaurant Billing Register (see that file's
    // 2026-07-08 comment). That left this reprint showing a Restaurant (Food)/(Bar) row + amount
    // for money the guest already paid separately, never reflected in totalAmount — found via a
    // live Sinclairs bill (SLGFOM/26/1632) where Grand Total (3,900) silently excluded a shown
    // ₹1,143 Restaurant row. 'room' surviving as the actual paymentMethod (or a splitPayments leg,
    // for a room-post split bill) is the one signal that's never touched by a direct-settle —
    // direct settlement always overwrites it away to whatever was actually collected instead.
    const paidViaRoom = (b) => b.paymentMethod === 'room' || (Array.isArray(b.splitPayments) && b.splitPayments.some((p) => p.method === 'room'));
    // Bug fix (2026-09-11, agent.md) — a reprint used to re-derive "what's on this bill" from
    // live restaurant/banquet bill state via the heuristic below, instead of the authoritative
    // restaurantBillIds/banquetBillIds this exact transaction persisted at settlement time. That
    // silently diverged from the original print whenever a bundled bill's own payment
    // method/settledViaHotel flag was later corrected, or the booking picked up unrelated
    // bills afterward — producing a missing/wrong RESTAURANT (FOOD)/(BAR)/BANQUET breakdown on
    // reprint. Trust the persisted ids (restaurantBillIds is populated with {_id,...} objects by
    // getHotelTransactions; banquetBillIds stays raw ObjectIds) when present; fall back to the
    // old heuristic only for a pre-existing transaction saved before these fields were recorded
    // (Array.isArray is false there, since Mongoose doesn't backfill defaults on read).
    const restaurantIdSet = Array.isArray(tx.restaurantBillIds) ? new Set(tx.restaurantBillIds.map((b) => String(b?._id ?? b))) : null;
    const banquetIdSet    = Array.isArray(tx.banquetBillIds)    ? new Set(tx.banquetBillIds.map((b) => String(b?._id ?? b))) : null;
    restaurantBills = restaurantIdSet
      ? restResults.flat().filter((b) => restaurantIdSet.has(String(b._id)))
      : restResults.flat().filter((b) => (b.settledViaHotel === true && paidViaRoom(b)) || pendingRestaurantIds.has(String(b._id)));
    banquetBills = banquetIdSet
      ? banqResults.flat().filter((b) => banquetIdSet.has(String(b._id)))
      : banqResults.flat().filter((b) => b.billSettledViaHotel === true || pendingBanquetIds.has(String(b._id)));
  }
  const banquetTotal = banquetBills.reduce((s, b) => s + (Number(b.billFinalAmount) || 0), 0);

  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  w.document.write(generateHotelBillHTML({
    // companyAddress/specialInstructions (2026-08-25, agent.md) — generateHotelBillHTML reads
    // these two off `booking`, but this reprint's booking object never carried them at all, so
    // both silently vanished from every reprint regardless of whether they'd ever been set.
    // companyAddress prefers tx.billingAddress (the post-checkout Edit → Address correction,
    // added 2026-08-23 specifically so a wrong address could be fixed after settlement) over
    // fullBooking's original at-checkout snapshot, since the correction is the whole point of
    // that field existing; specialInstructions has no such correction path, so it's read
    // straight off fullBooking (already fetched above for linkedRoomBilling).
    booking: { guestName: tx.guestName, phone: tx.phone, companyName: tx.companyName, gstin: tx.gstin, companyAddress: tx.billingAddress || fullBooking?.companyAddress || '', specialInstructions: fullBooking?.specialInstructions || '', billingInstructions: fullBooking?.billingInstructions || '', resId: fullBooking?.resId || '', bookingNo: fullBooking?.bookingNo || '', arrivalDate: tx.arrivalDate, departureDate: tx.departureDate, pax: fullBooking?.pax },
    room: {
      roomNumber: tx.roomNumber,
      roomCategory: { name: tx.roomCategory },
      floor:   { floorName: tx.room?.floor?.floorName || '' },
      bedType: { name: tx.room?.bedType?.name || '' },
    },
    billData: {
      billNo: tx.billNo, roomRate: tx.roomRate, nights: tx.nights,
      roomCharges: tx.roomCharges, extraCharges: tx.extraCharges || [],
      // Extra Bed (2026-09-11, agent.md — real bug: reprint showed one blended "Room
      // Accommodation" line, Extra Bed nowhere) — settleHotelBill now snapshots these flat onto
      // the HotelTransaction at checkout (see that controller's own comment); read straight off
      // `tx` here, same as every other money field on this reprint. Renders via
      // generateHotelBillHTML's flat-snapshot fallback branch, which subtracts this from the
      // room line so nothing is double-counted. Zero/absent for a bill settled before this fix
      // (or a linked-room/ratePeriods booking, which already shows it per-period elsewhere).
      extraBedAmount: tx.extraBedAmount || 0, extraBedQty: tx.extraBedQty || 0, extraBedRate: tx.extraBedRate || 0,
      // Per-room breakdown + Split Room Rate & Meal Plan switch (2026-08-23, agent.md) — see
      // fullBooking/linkedRoomBilling comment above. Absent (not null-rendered) when this isn't
      // a linked-room booking, agent.md §8.
      ...(linkedRoomBilling && { linkedRoomBilling }),
      // Per-rate-period breakdown for a single room whose rate changed mid-stay (2026-09-19,
      // agent.md — see ratePeriods comment above). Mutually exclusive with linkedRoomBilling by
      // construction (ratePeriods is only computed when linkedRoomBilling is null).
      ...(ratePeriods && { ratePeriods }),
      // Food Plan (2026-09-11, agent.md bug fix) — was never passed on reprint at all, so the
      // room description line silently lost its "+ CP"/"+ MAP" suffix (and the Plan Separate
      // switch had nothing to actually separate) even though the ORIGINAL print always read this
      // off the live booking (HotelBillingDialog.jsx's own primaryFoodPlan). fullBooking is
      // already fetched above for linkedRoomBilling; its foodPlan ref (populated code/
      // name/extraCharge by getBookings) is the same source the first print used. Suppressed for
      // a linked-room booking, matching that original convention — per-room breakdown handles
      // plan display differently there (see linkedRoomBilling).
      ...((!linkedRoomBilling && fullBooking?.foodPlan) && { primaryFoodPlan: fullBooking.foodPlan }),
      planSeparate: planSeparateOverride,
      subtotal: tx.subtotal, discountAmount: tx.discountAmount,
      taxableValue: tx.taxableValue, cgstAmount: tx.cgstAmount,
      sgstAmount: tx.sgstAmount, totalAmount: tx.totalAmount,
      // GST-slab bucketing + Other Services breakdown (2026-07-30) — generateHotelBillHTML's
      // GST/HSN section and Other Services row are gated on these bucketed fields (not the flat
      // cgstAmount/sgstAmount above), so without them a reprint silently showed neither, even
      // though the original bill had both. Persisted on HotelTransaction at checkout — see
      // settleHotelBill/mergeBills/splitSettle.
      accom5Total: tx.accom5Total, accom18Total: tx.accom18Total,
      accomCgst5: tx.accomCgst5, accomCgst18: tx.accomCgst18,
      otherServicesTotal: tx.otherServicesTotal,
      // Grand Total now subtracts Other Services when its Reprint Options switch is off, same
      // as Food/Bar (fixed 2026-08-21) — safe here since this is a reprint of an already-settled
      // bill, not the live Make Bill screen (see generateHotelBillHTML's own comment on this flag).
      otherServicesGrandTotalAdjustable: true,
      servicesCgst: tx.servicesCgst, servicesSgst: tx.servicesSgst,
      svc5Total: tx.svc5Total, svc18Total: tx.svc18Total,
      svcCgst5: tx.svcCgst5, svcCgst18: tx.svcCgst18,
      advancePaid: tx.advancePaid, balanceDue: tx.balanceDue,
      paymentMethod: tx.paymentMethod, btcDetails: tx.btcDetails || {},
      bankTransferDetails: tx.bankTransferDetails || {},
      upiDetails: tx.upiDetails || {}, cardDetails: tx.cardDetails || {},
      splitPayments: tx.splitPayments || [],
      notes: tx.notes || '',
      restaurantBills, showRestaurantFood: showFoodOverride, showRestaurantBar: showBarOverride,
      showOtherServices: showOtherServicesOverride,
      banquetBills, banquetTotal, showBanquet: true,
      // GST E-Invoice (2026-08-23) — null/absent for a bill with no e-invoice or a cancelled
      // one, per agent.md §8.
      einvoice: tx.einvoiceStatus === 'generated'
        ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
        : null,
    },
    printConfig, gstRegistered, isEstimate: false, isPaid, billDate: tx.businessDate || null,
  }));
  w.document.close();
  setTimeout(() => w.print(), 300);
}

// ─── Complimentary Room print (price-less — no rate/amount/tax/total anywhere) ─
// Outward label is "Complimentary Room" (renamed 2026-07-13, was "White Bill" — reverses an
// earlier explicit decision to keep the restaurant-borrowed "White Bill" wording on the hotel
// side; see brain.md). Function/field names below (isWhiteBill, whiteBillRemark,
// generateHotelWhiteBillHTML, doWhiteBillSettle) deliberately kept as-is — same
// rename-the-label-not-the-code convention as "Block Room" (agent.md, HotelDashboard.jsx).
// Deliberately a separate, much simpler template rather than reusing generateHotelBillHTML
// with amounts stripped out — that function's row-building branches (shift history, linked
// rooms, rate periods, restaurant bills, GST slabs) all bake amounts directly into the HTML
// strings, so "hide the numbers" would mean touching every branch. A Complimentary Room bill
// only ever needs guest/stay/reason — matching the restaurant module's white bill, which is
// also a fundamentally simpler layout (names + qty only), not a priced document with numbers hidden.
export function generateHotelWhiteBillHTML({ booking, room, billNo, remark, printConfig }) {
  const h = printConfig || {};
  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Complimentary Room — ${booking?.guestName || 'Guest'}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
  .page { width:210mm; min-height:140mm; margin:0 auto; padding:12mm 14mm; }
  .hdr { position:relative; text-align:${printConfig?.headerAlignment || 'center'}; border-bottom:2px solid #16A34A; padding-bottom:8px; margin-bottom:8px; }
  .hdr-name { font-size:18px; font-weight:700; letter-spacing:1px; color:#16A34A; }
  .hdr-sub  { font-size:10px; color:#555; margin-top:2px; line-height:1.6; }
  .hdr-logo { max-height:80px; max-width:220px; object-fit:contain; }
  .hdr-logo.pos-left  { position:absolute; left:0; top:0; }
  .hdr-logo.pos-right { position:absolute; right:0; top:0; }
  .hdr-logo.pos-center{ display:block; margin:0 auto 6px; }
  .inv-bar { background:#16A34A; color:#fff; text-align:center; font-weight:700; font-size:13px; padding:5px 0; letter-spacing:1.5px; margin:8px 0; }
  .badge { display:inline-block; padding:3px 10px; border-radius:4px; font-size:11px; font-weight:700; margin-top:6px; background:#e0f7fa; color:#16A34A; border:1px solid #80deea; }
  .sec { background:#16A34A; color:#fff; padding:3.5px 10px; font-weight:700; font-size:10.5px; margin-top:8px; letter-spacing:0.3px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; border:1px solid #ccc; border-top:none; }
  .dc   { padding:4px 10px; border-bottom:1px solid #eee; font-size:10.5px; display:flex; gap:5px; }
  .dc:nth-child(odd) { border-right:1px solid #eee; }
  .lbl { font-weight:600; min-width:110px; color:#555; flex-shrink:0; }
  .remark-box { margin-top:10px; padding:8px 10px; border:1px dashed #16A34A; border-radius:4px; font-size:11px; }
  .footer { margin-top:28px; display:grid; grid-template-columns:1fr 1fr 1fr; gap:10mm; }
  .sig { text-align:center; }
  .sig-line { border-top:1px solid #555; padding-top:5px; font-size:10px; color:#666; margin-top:18px; }
  @media print {
    body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .page { padding:8mm 10mm; }
    @page { size:A4 portrait; margin:5mm; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="hdr">
    ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
    <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
    ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
    ${h.tel ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
    <span class="badge">COMPLIMENTARY ROOM — NO CHARGE</span>
  </div>
  <div class="inv-bar">COMPLIMENTARY ROOM BILL</div>
  <div class="sec">GUEST &amp; STAY DETAILS</div>
  <div class="grid">
    <div class="dc"><span class="lbl">Guest Name :</span><span>${booking?.guestName || '—'}</span></div>
    <div class="dc"><span class="lbl">Bill No. :</span><span>${billNo || '—'}</span></div>
    <div class="dc"><span class="lbl">Room No. :</span><span>${room?.roomNumber || '—'}</span></div>
    <div class="dc"><span class="lbl">Date :</span><span>${today}</span></div>
    <div class="dc"><span class="lbl">Check-in :</span><span>${fmtDateTime(booking?.arrivalDate, booking?.arrivalTime)}</span></div>
    <div class="dc"><span class="lbl">Check-out :</span><span>${fmtDateTime(booking?.departureDate, booking?.departureTime)}</span></div>
    <div class="dc"><span class="lbl">Pax :</span><span>${booking?.pax || 1}</span></div>
  </div>
  <div class="remark-box"><strong>Reason for Complimentary Room:</strong> ${remark || '—'}</div>
  <div class="footer">
    <div class="sig"><div class="sig-line">Guest Signature</div></div>
    <div class="sig"><div class="sig-line">Prepared By</div></div>
    <div class="sig"><div class="sig-line">Authorized Signatory</div></div>
  </div>
</div>
</body>
</html>`;
}

// ─── Small bill row helper ────────────────────────────────────────────────────
function BillRow({ label, value, highlight }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body2" color={highlight ? '#16a34a' : 'text.secondary'}>{label}</Typography>
      <Typography variant="body2" fontWeight={600} color={highlight ? '#16a34a' : 'text.primary'}>{value}</Typography>
    </Stack>
  );
}

// ─── Dialog ───────────────────────────────────────────────────────────────────
export default function HotelBillingDialog({
  open, onClose, room, booking,
  // Resume support (brain.md §27): when this booking already had its Final Bill printed
  // (booking.billDraft, set via markHotelBillPrinted) before the dialog was closed with X, the
  // parent re-opens it straight on the Payment step with the resume snapshot instead of
  // restarting the whole wizard — critically, WITHOUT re-running Item Check (step 1), which
  // performs a real, non-idempotent inventory deduction on the server.
  initialStep = 0,
  initialBillDraft = null,
  onFinalBillPrinted = null,
}) {
  const dispatch = useDispatch();
  const { printConfig, user } = useAuth();
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — once a bill's Final Bill has been printed
  // (this dialog resumed via initialBillDraft, not opened fresh), a non-Company-Admin can only
  // print/collect payment here, not navigate backward into steps that could change what was
  // already billed. Computed once at open, not live, since a resumed dialog's whole point is that
  // this was already true before it opened.
  const isSuperAdminForBilling = ['super admin', 'super-admin', 'admin'].includes(String(user?.role || '').trim().toLowerCase());
  const lockedForManagerPostPrint = !isSuperAdminForBilling && !!initialBillDraft?.savedAt;
  // Manager exception (2026-09-21, agent.md, client request) — mirrors the same exception built
  // for the Restaurant Payment dialog. Manager role alone may reopen Bill Review (step 0) from a
  // locked/reprint state to use ONLY the Discount widget and the four "Show in bill" (Include
  // Food/Bar/Other Services/Banquet) toggles there — jumping straight to step 0/2, deliberately
  // skipping Item Check (step 1) entirely, since that step has no lock-awareness of its own
  // (quantity/consumed controls render fully live) and would be an unintended extra editable
  // surface. Everything else on Bill Review (rate periods, item totals, plan-separate display,
  // service renames) is explicitly disabled below even when this exception is active. Super Admin
  // already bypasses lockedForManagerPostPrint entirely via isSuperAdminForBilling above.
  const managerLockedEditException = lockedForManagerPostPrint && String(user?.role || '').trim().toLowerCase().includes('manager');
  const gstRegistered = !!(printConfig?.gstRegistered);
  const whiteBillEnabled = !!(printConfig?.whiteBillEnabled);
  // Complimentary Room (2026-07-13) — flagged on the booking at reservation time (see
  // HotelRoomBookingDialog/HotelQuickReservationDialog/HotelEditBookingDialog). When set, Make
  // Bill auto-applies the same no-charge checkout the manual "Complimentary Room" button below
  // triggers, using the reservation-time remark — no second manual toggle/remark needed here.
  const autoComplimentary = whiteBillEnabled && !!booking?.isComplimentary;
  const contentRef = useRef(null);
  const inventoryItems = useSelector((s) => s.hotel.inventoryItems);
  const inventoryStock = useSelector((s) => s.hotel.inventoryStock);
  const companies      = useSelector((s) => s.hotel.companies);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), NOT new Date().toISOString() (UTC, wrong
  // before 5:30 AM IST) and NOT the browser's local clock at all (untrustworthy — a client machine
  // can have the wrong system date). See the paymentDate useState below.
  const businessDateToday = useSelector((s) => s.businessDate.date);

  // ── State ──────────────────────────────────────────────────────────────────
  const [step,      setStep]      = useState(0);
  const [billNo,    setBillNo]    = useState('');
  const [saving,    setSaving]    = useState(false);
  const [done,      setDone]      = useState(false);
  const [error,     setError]     = useState('');
  const [whiteBillRemarkOpen, setWhiteBillRemarkOpen] = useState(false);
  const [whiteBillRemark,     setWhiteBillRemark]     = useState('');

  // (Extra charges removed — use Other Services from booking instead)

  // Discount
  const [discOpen,        setDiscOpen]        = useState(false);
  const [discType,        setDiscType]        = useState('percent');
  const [discValue,       setDiscValue]       = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(null);

  // Payment
  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [method,        setMethod]        = useState('');
  // Payment Date (2026-10-22, agent.md) — staff-confirmed date money was ACTUALLY collected,
  // separate from paidAt's bill-creation timestamp (the two can differ — bill cut on one day,
  // guest actually settles a few days later). Defaults to today, the common case. Fed through to
  // the server as `paymentDate`, which becomes `paidAt` for direct-pay methods and is what
  // tallyHotelController.js's mapHotelSale reports to Tally as `paymentDate`. Not shown/sent for
  // BTC — nothing is actually collected now, Tally's receipt date for a BTC bill comes later from
  // settledFromPendingAt when it's genuinely settled, not from this field.
  const [paymentDate,   setPaymentDate]    = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [cashReceived,  setCashReceived]  = useState('');
  const [btcCompany,    setBtcCompany]    = useState('');
  const [btcPhone,      setBtcPhone]      = useState('');
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId,    setBankTransferUtrId]    = useState('');
  // Print 2 copies (2026-09-10, agent.md) — same convention as Restaurant's BillReceiptDialog.
  const [printTwoCopies, setPrintTwoCopies] = useState(false);
  // UPI / Card detail capture (2026-07-16) — optional, unlike Bank Transfer's required pair.
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [upiApp,           setUpiApp]           = useState('');
  const [cardNo,           setCardNo]           = useState('');
  const [cardUtrId,        setCardUtrId]        = useState('');
  const [notes,         setNotes]         = useState('');
  const [btcConfOpen,   setBtcConfOpen]   = useState(false);
  const [isSplit,       setIsSplit]       = useState(false);
  const [splitPayments, setSplitPayments] = useState([{ method: 'cash', amount: '' }, { method: 'upi', amount: '' }]);

  // Food plan print mode
  const [planSeparate, setPlanSeparate] = useState(false);

  // Restaurant F&B — split into Food/Bar "Show in bill" toggles 2026-07-05 (was one combined
  // includeRestaurant switch). 2026-07-08: switching a category OFF now also EXCLUDES its amount
  // from totalAmount and leaves those PosTransactions unsettled (settledViaHotel stays false),
  // so the guest is not charged for it here — it remains collectable later from the Restaurant
  // Billing Register instead. See includedRestaurantTotal/includedRestaurantBills below.
  const [restaurantBills, setRestaurantBills] = useState([]);
  const [includeFood,     setIncludeFood]     = useState(false);
  const [includeBar,      setIncludeBar]      = useState(false);

  // Banquet functions posted to this room — same convention as Restaurant F&B above: OFF means
  // excluded from the total AND left unsettled (billSettledViaHotel stays false), collectable
  // later by re-opening that function's own bill in the Banquet module.
  const [banquetBills,   setBanquetBills]   = useState([]);
  const [includeBanquet, setIncludeBanquet] = useState(false);

  // Other Services — defaults to true (matches today's always-shown behavior).
  // Two sources feed this same toggle (2026-07-10): the legacy `booking.otherServices[]` line
  // items (no independent record — excluding them defers the amount into
  // `otherServicesPendingAmount` on this checkout, see buildBillData below) and individually-
  // billed `HotelWalkInTransaction` rows created via HotelOtherServicesDialog.jsx/Post-to-Room,
  // which already have their own record — excluding those simply leaves them Due, still
  // collectable later from Master/Billing's Other Services tab (no waiver, no pending-amount
  // tracking needed since they track themselves).
  const [includeOtherServices, setIncludeOtherServices] = useState(true);
  const [otherServiceBills,    setOtherServiceBills]    = useState([]);

  // Print Excluded Bills (2026-08-16) — lets staff reprint a "Show in bill" section's own
  // original bill(s) straight from this panel while that switch is off (the amount is excluded
  // from this checkout and stays collectable from its home module — this button never changes
  // that, it only reprints what's already there). excludedPrintCategory drives the Thermal/A4
  // confirm dialog, which only Restaurant Food/Bar offer — Other Services and Banquet bills have
  // no thermal template anywhere in this app, so those print straight to A4 like they already do
  // from their own dialogs.
  const [excludedPrintCategory, setExcludedPrintCategory] = useState(null); // 'food' | 'bar' | null
  const [excludedPrinting,      setExcludedPrinting]      = useState(false);
  const [otherServicesPrinting, setOtherServicesPrinting] = useState(false);
  const [banquetPrintingId,     setBanquetPrintingId]     = useState(null);

  // Rename a legacy Other Services line item (2026-08-17) — some existing bookings carry
  // booking.otherServices[] entries with no serviceName/description at all (predates the current
  // Item Check flow, which always sets both — see hotelInventoryController.js's
  // recordCheckoutUsage), so the bill printed 'Service' with no way to tell what was actually
  // charged. This lets staff fix the name right here in Bill Review, before the bill prints,
  // instead of needing DB access. Keyed by the subdocument's own Mongo _id (stable across
  // svcFiltered's amount-filtered view, which the array's own index isn't).
  const [editingServiceId,   setEditingServiceId]   = useState(null);
  const [editingServiceName, setEditingServiceName] = useState('');
  const [savingServiceName,  setSavingServiceName]  = useState(false);

  // Item Check — single checkout-time step replacing the old mid-stay Issue Items +
  // post-checkout dirty-room Inspection flow. qty per item + a Consumed switch (default
  // consumed) per item; not-consumed items with a price get appended as Other Services.
  const [checkQtys,          setCheckQtys]          = useState({});
  const [checkConsumed,      setCheckConsumed]      = useState({});
  const [itemCheckSubmitted, setItemCheckSubmitted] = useState(false);
  const [itemCheckBusy,      setItemCheckBusy]      = useState(false);
  // Bumped on every dialog-open below; lets each open's Restaurant/Banquet/Other-Services fetches
  // recognize when they've been superseded by a later open, see the effect's own comment.
  const activeRequestId = useRef(0);

  // ── Reset on open ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    setStep(initialStep || 0);
    setError('');
    setDone(false);
    setAppliedDiscount(
      initialBillDraft?.discValue > 0
        ? { type: initialBillDraft.discType || 'percent', value: initialBillDraft.discValue }
        : null
    );
    setDiscOpen(false);
    setDiscType(initialBillDraft?.discType || 'percent');
    setDiscValue('');
    setMethod(initialBillDraft?.method || '');
    setCashReceived('');
    // Auto-fill from the booking when present (agent.md 2026-09-10) — this BTC form only has
    // Company Name + Contact Phone fields (no GSTIN field here), so Contact Phone falls back to
    // the guest's own booking phone (no separate company-contact phone exists on HotelBooking).
    // Staff can still overwrite before confirming — this only changes the starting value, same
    // "auto-fill but still editable" convention as BookedVia's defaultCharge.
    setBtcCompany(booking?.companyName || '');
    setBtcPhone(booking?.phone || '');
    setPrintTwoCopies(false);
    setNotes(initialBillDraft?.notes || '');
    setBtcConfOpen(false);
    setIsSplit(false);
    setSplitPayments([{ method: 'cash', amount: '' }, { method: 'upi', amount: '' }]);
    setPlanSeparate(initialBillDraft?.planSeparate || false);
    setIncludeFood(initialBillDraft?.includeFood || false);
    setIncludeBar(initialBillDraft?.includeBar || false);
    setRestaurantBills([]);
    setIncludeBanquet(initialBillDraft?.includeBanquet || false);
    setBanquetBills([]);
    setIncludeOtherServices(initialBillDraft ? initialBillDraft.includeOtherServices !== false : true);
    setOtherServiceBills([]);
    setCheckQtys({});
    setCheckConsumed({});
    // Item Check (step 1) performs a real, non-idempotent server mutation (inventory deduction +
    // Other Services append) — MUST restore this as-is on resume so the dialog never re-runs it.
    setItemCheckSubmitted(!!initialBillDraft?.itemCheckSubmitted);
    setItemCheckBusy(false);
    // Resume the bill number already assigned this booking's checkout (Print Final Bill/White
    // Bill/Payment already reached at least once) — otherwise leave it empty. Deliberately does
    // NOT draw a fresh one here: drawing on dialog-open would number bills in whatever order
    // staff happened to open this dialog across rooms, not the order rooms actually finish and
    // bill — see ensureBillNo below, the only place a fresh number is ever drawn (mirrors the
    // Restaurant fix, brain.md §26.7/§27.5).
    setBillNo(initialBillDraft?.billNo || '');
    // Stale-fetch guard (2026-09-04) — this effect only depends on `open`, so if the dialog is
    // closed and reopened again (same room or a different one) before a previous booking's fetch
    // resolves, that late response used to land via `.then(setXxx)` unconditionally and overwrite
    // the CURRENT booking's state with the WRONG (previous) booking's bills — corrupting the
    // Other Services total right at print/settle time. Confirmed as the root cause of a live
    // Sinclairs Room 317 incident (wrong Other Services total on first print, correct on a later
    // reprint once the race wasn't hit) — same failure class as the Room 214 stale-read incident,
    // brain.md §151. Each fetch below now checks `requestId === activeRequestId.current` before
    // applying its result, so only the MOST RECENT open's fetches are ever allowed to set state.
    activeRequestId.current += 1;
    const requestId = activeRequestId.current;
    if (booking?._id) {
      hotelApi.fetchRestaurantBillsByBooking(booking._id)
        .then((bills) => { if (requestId === activeRequestId.current) setRestaurantBills(bills); })
        .catch(() => { if (requestId === activeRequestId.current) setRestaurantBills([]); });
      hotelApi.fetchBanquetBillsByBooking(booking._id)
        .then((bills) => { if (requestId === activeRequestId.current) setBanquetBills(bills); })
        .catch(() => { if (requestId === activeRequestId.current) setBanquetBills([]); });
      hotelApi.fetchOtherServiceBillsByBooking(booking._id)
        .then((bills) => { if (requestId === activeRequestId.current) setOtherServiceBills(bills); })
        .catch(() => { if (requestId === activeRequestId.current) setOtherServiceBills([]); });
    }
    dispatch(fetchInventoryItems());
    dispatch(fetchInventoryStock());
    dispatch(fetchCompanies());
  }, [open]);

  // Prefill Item Check quantities with each item's default qty/room once items load
  useEffect(() => {
    if (inventoryItems.length > 0) {
      setCheckQtys((prev) => {
        const next = { ...prev };
        inventoryItems.forEach((item) => {
          if (next[String(item._id)] === undefined) next[String(item._id)] = String(item.defaultQtyPerRoom ?? 1);
        });
        return next;
      });
    }
  }, [inventoryItems]);

  // ── Calculations ───────────────────────────────────────────────────────────
  const roomRate = Number(room?.rate) || 0;

  // Primary room food plan
  const primaryFoodPlan   = booking?.foodPlan || null;
  const pax               = Number(booking?.pax) || 1;
  const primaryPlanCharge = (Number(primaryFoodPlan?.extraCharge) || 0) * pax;

  const nights = useMemo(() => {
    if (!booking?.arrivalDate || !booking?.departureDate) return booking?.nights || 1;
    const a = new Date(String(booking.arrivalDate).slice(0, 10));
    const d = new Date(String(booking.departureDate).slice(0, 10));
    return Math.max(1, Math.round((d - a) / 86400000));
  }, [booking]);

  // Shift history: if guest was moved between rooms, billing is split per segment
  const roomSegments = useMemo(() => buildRoomSegments(booking, room), [booking, room]);

  // Linked rooms: if booking spans multiple simultaneous rooms, billing covers all
  const linkedRoomBilling = useMemo(() => buildLinkedRoomBilling(booking, nights, pax), [booking, nights, pax]);
  const hasLinkedRooms    = linkedRoomBilling !== null;

  // hasShiftHistory is true ONLY for a simple single-room stay — buildRoomSegments has zero
  // awareness of linkedRooms (it only reads `room`/`roomTransferHistory`), so if the booking
  // currently has linked rooms too, using shift-segment billing instead of linkedRoomBilling
  // silently drops every linked room's charges from the whole bill. Confirmed production
  // incident (2026-08-14): Sinclairs booking 318+320 (Mrs. Panchali Banerjee) — an earlier
  // same-day shift from Room 319→318 left roomTransferHistory non-empty, and Room 320 vanished
  // from Make Bill entirely (Estimated Bill showed only Room 318's ₹4,548.60, silently omitting
  // Room 320's ₹4,548.50). hasLinkedRooms must win whenever both are true.
  const hasShiftHistory = roomSegments !== null && !hasLinkedRooms;

  // Date-wise rate periods (set at booking time — each period already has per-night discount baked in)
  const ratePeriodTotal = (booking?.ratePeriods?.length)
    ? booking.ratePeriods.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    : null;
  // Room-only and plan-only portions of the rate-period total, each with that period's own
  // discount applied — kept separate (rather than folding plan into roomChargesBase and
  // zeroing foodPlanChargesTotal) so the "Show separately on bill" switch has a real plan
  // amount to work with for period-based bookings, not just the flat/linked-room paths.
  const ratePeriodRoomOnly = ratePeriodTotal !== null
    ? booking.ratePeriods.reduce((s, p) => s + (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100), 0)
    : null;
  // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount used above.
  const ratePeriodPlanOnly = ratePeriodTotal !== null
    ? booking.ratePeriods.reduce((s, p) => s + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100), 0)
    : null;
  // Extra Bed (2026-09-10, agent.md) — tracked as its own total, separate from ratePeriodRoomOnly/
  // ratePeriodPlanOnly above (neither of which include it), then folded into roomCharges/subtotal
  // below so the guest is actually charged for it, not just taxed at the right slab.
  const ratePeriodExtraBedOnly = ratePeriodTotal !== null
    ? booking.ratePeriods.reduce((s, p) => {
        if (!p.extraBedEnabled) return s;
        const total = Number(p.extraBedAmount) || ((Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) * (Number(p.nights) || 0));
        return s + total;
      }, 0)
    : null;

  // Room-only charges (plan excluded so foodPlanChargesTotal can be tracked separately)
  // Linked-room billing takes priority over ratePeriodTotal because ratePeriods only
  // covers the primary room — using it for multi-room stays yields a wildly wrong total.
  const roomChargesBase = hasShiftHistory
    ? roomSegments.reduce((s, seg) => s + seg.roomCharges, 0)
    : hasLinkedRooms
      ? linkedRoomBilling.reduce((s, seg) => s + seg.roomCharges, 0)
      : ratePeriodTotal !== null
        ? ratePeriodRoomOnly
        : roomRate * nights;

  // Food plan charges per path
  const foodPlanChargesTotal = hasShiftHistory
    ? (() => {
        const fromSegs = roomSegments.reduce((s, seg) => s + seg.planCharges, 0);
        // Fall back to primary plan × total nights when segments lack per-period plan data
        return fromSegs > 0 ? fromSegs : primaryPlanCharge * nights;
      })()
    : hasLinkedRooms
      ? linkedRoomBilling.reduce((s, seg) => s + seg.planCharges, 0)
      : ratePeriodTotal !== null
        ? ratePeriodPlanOnly
        : primaryPlanCharge * nights;

  // Extra Bed (2026-09-10, agent.md) — same path-selection as roomChargesBase/foodPlanChargesTotal
  // above; the hasShiftHistory (roomSegments) path is a known gap, left at 0 for now (roomSegments
  // doesn't carry extra-bed data yet — a narrower mid-stay-room-change scenario).
  const extraBedChargesTotal = hasShiftHistory
    ? 0
    : hasLinkedRooms
      ? linkedRoomBilling.reduce((s, seg) => s + (seg.periods || []).reduce((s2, p) => s2 + (Number(p.extraBedTotal) || 0), 0), 0)
      : ratePeriodTotal !== null
        ? ratePeriodExtraBedOnly
        : 0;

  const roomCharges = roomChargesBase + foodPlanChargesTotal + extraBedChargesTotal;
  const subtotal    = roomCharges;

  const discountAmount = useMemo(() => {
    if (!appliedDiscount) return 0;
    if (appliedDiscount.type === 'percent')
      return Math.round(subtotal * Math.min(appliedDiscount.value, 100) / 100 * 100) / 100;
    return Math.min(Number(appliedDiscount.value), subtotal);
  }, [appliedDiscount, subtotal]);

  const taxableValue = Math.max(0, subtotal - discountAmount);

  // Accommodation GST is bucketed by each room/period's OWN declared tariff per night
  // (agent.md §20.10) — a stay mixing an under-₹7,500 room with an over-₹7,500 room must
  // be taxed at BOTH slabs, not one blended rate (e.g. the higher room's) applied to the
  // combined total.
  const accommodationUnits = hasShiftHistory
    ? roomSegments.map((seg) => ({
        nightlyRate: (Number(seg.rate) || 0) + (Number(seg.planCharge) || 0),
        charges: Number(seg.charges) || 0,
      }))
    : hasLinkedRooms
      ? linkedRoomBilling.flatMap((seg) =>
          seg.periods?.length
            // charges from p.roomCharges + p.planCharges (both already derived fresh from
            // roomRate/planCharge/nights/discount just above, buildLinkedRoomBilling:1037-1038)
            // — NOT p.amount, which is a separately-stored ratePeriod field that can go stale
            // relative to a later planCharge edit (real production bug, 2026-09-03: a TA
            // booking's planCharge was set for billing without recalculating amount, so GST
            // was computed on the room-only portion while the guest was charged room+plan).
            // Extra Bed (2026-09-10, agent.md) folded in here too (2026-10-12 fix) — was missing
            // from this hasLinkedRooms branch even though HotelSplitDialog's equivalent branch
            // and the single-room ratePeriodTotal branch below both already include it, so a
            // 2+-linked-room booking's Extra Bed was in the Taxable Value but excluded from GST.
            ? seg.periods.map((p) => ({
                nightlyRate: (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + (Number(p.extraBedPerNight) || 0),
                charges: (Number(p.roomCharges) || 0) + (Number(p.planCharges) || 0) + (Number(p.extraBedTotal) || 0),
              }))
            : [{ nightlyRate: (Number(seg.rate) || 0) + (Number(seg.planCharge) || 0), charges: Number(seg.charges) || 0 }]
        )
      : ratePeriodTotal !== null
        // Same fix as the hasLinkedRooms branch above — derive charges fresh from
        // roomRate+planCharge×nights×discount (identical formula to ratePeriodRoomOnly/
        // ratePeriodPlanOnly below, which is what subtotal is actually built from), not from
        // the potentially-stale p.amount field.
        ? booking.ratePeriods.map((p) => {
            // Extra Bed (2026-09-10, agent.md) — per-night equivalent folded into nightlyRate so
            // it can push a period into the 18% slab; its charge total added to `charges` so it's
            // taxed at that same (possibly-elevated) slab, not left out of the taxable bucket.
            const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0;
            const extraBedTotal = Number(p.extraBedAmount) || (extraBedPerNight * (Number(p.nights) || 0));
            // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount above.
            return {
              nightlyRate: (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + extraBedPerNight,
              charges: (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100)
                + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100)
                + extraBedTotal,
            };
          })
        : [{ nightlyRate: roomRate + primaryPlanCharge, charges: roomCharges }];

  // GST must be entirely absent — not computed then zeroed downstream — when the tenant isn't
  // GST-registered (agent.md §8), matching the gating HotelSplitDialog/HotelMergeBillDialog/
  // HotelGuestAccountDialog already use. accom5Gross/18Gross feed only the tax bucket + HSN
  // summary, never the actual room charge (taxableValue/subtotal above stay unconditional).
  const accom5Gross  = gstRegistered ? accommodationUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 2.5).reduce((s, u) => s + u.charges, 0) : 0;
  const accom18Gross = gstRegistered ? accommodationUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 9).reduce((s, u) => s + u.charges, 0)   : 0;
  // Proportionally spread any manual discount across both buckets so they still sum to taxableValue
  const taxableRatio  = subtotal > 0 ? taxableValue / subtotal : 1;
  const accom5Total    = Math.round(accom5Gross  * taxableRatio * 100) / 100;
  const accom18Total   = Math.round(accom18Gross * taxableRatio * 100) / 100;
  const accomCgst5     = Math.round(accom5Total  * 0.025 * 100) / 100;
  const accomCgst18    = Math.round(accom18Total * 0.09  * 100) / 100;
  const cgstAmount   = accomCgst5 + accomCgst18;
  const sgstAmount   = cgstAmount;

  // Other services — each uses its own GST rate (0%/5%/18%, agent.md 2026-08-15). svc5Total/
  // svc18Total feed ONLY the tax buckets below — the actual amount charged (otherServicesTotal)
  // is summed unconditionally from ALL services regardless of rate, so a 0%-rate service's amount
  // is never silently dropped just because it doesn't belong to either taxed bucket.
  const otherServices = booking?.otherServices || [];
  const svcFiltered   = otherServices.filter((s) => Number(s.amount) > 0);
  const svcAllTotal   = svcFiltered.reduce((s, v) => s + Number(v.amount), 0);
  const svc5Total     = svcFiltered.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0);
  const svc18Total    = svcFiltered.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0);
  const svcCgst5      = gstRegistered ? Math.round(svc5Total  * 0.025 * 100) / 100 : 0;
  const svcCgst18     = gstRegistered ? Math.round(svc18Total * 0.09  * 100) / 100 : 0;

  // updateOtherServicesEntry (PATCH /bookings/:id/other-services, no `append`) REPLACES the whole
  // otherServices[] array server-side, mapping each entry through a fixed field list — so every
  // OTHER entry's full field set must be resent untouched, not just the one being renamed, or the
  // server-side mapping silently drops whatever field isn't included (hotelMasterController.js's
  // updateOtherServices).
  async function handleSaveServiceName(serviceId) {
    const name = editingServiceName.trim();
    if (!name || !booking?._id || savingServiceName) return;
    setSavingServiceName(true);
    try {
      const corrected = otherServices.map((s) => (
        String(s._id) === String(serviceId) ? { ...s, serviceName: name } : s
      ));
      await dispatch(updateOtherServicesEntry({ bookingId: booking._id, services: corrected })).unwrap();
      setEditingServiceId(null);
      setEditingServiceName('');
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to rename service', severity: 'error' }));
    } finally {
      setSavingServiceName(false);
    }
  }

  // Individually-billed Other Services (2026-07-10) posted to this room and still Due — each
  // already carries its own subtotal/cgst/sgst computed at creation, so those are summed as-is
  // rather than re-bucketed by GST rate like the legacy line items above.
  // btc-tagged unsettled bills are Due too, same as postToRoom (2026-08-12, brain.md §68) — a
  // room-tied Other Services bill left as BTC must still count toward what the guest owes at
  // checkout, not be silently excluded.
  const dueOtherServiceBills = otherServiceBills.filter((tx) => (tx.postToRoom || tx.paymentMethod === 'btc') && !tx.settled);
  const dueBillsSubtotal     = dueOtherServiceBills.reduce((s, tx) => s + (Number(tx.subtotal)   || 0), 0);
  const dueBillsCgst         = dueOtherServiceBills.reduce((s, tx) => s + (Number(tx.cgstAmount) || 0), 0);
  const dueBillsSgst         = dueOtherServiceBills.reduce((s, tx) => s + (Number(tx.sgstAmount) || 0), 0);
  // Round-off gap: post-to-room bills store roundOff=0 but totalAmount is rounded — the difference
  // is the actual round-off that must be folded into the BILL SUMMARY "Other Services" display total.
  const dueBillsRoundOff     = dueOtherServiceBills.reduce((s, tx) => s + Math.round(((Number(tx.totalAmount) || 0) - (Number(tx.subtotal) || 0) - (Number(tx.cgstAmount) || 0) - (Number(tx.sgstAmount) || 0)) * 100) / 100, 0);

  // Receipt Collection Register — Partial Payment (2026-11-03, agent.md) — sum already collected
  // on a bundled bill via the standalone partial-receipt screen, so the folio checkout only asks
  // for what's genuinely still outstanding instead of the bill's original full amount again.
  const partialCollected = (tx, legsField = 'partialReceipts') =>
    (tx?.[legsField] || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const dueBillsPartialCollected = dueOtherServiceBills.reduce((s, tx) => s + partialCollected(tx), 0);

  const otherServicesTotal = svcAllTotal + dueBillsSubtotal - dueBillsPartialCollected;
  const servicesCgst       = svcCgst5 + svcCgst18 + dueBillsCgst;
  const servicesSgst       = svcCgst5 + svcCgst18 + dueBillsSgst;

  // Food vs Bar split by Order.orderType === "bar" (populated server-side since 2026-07-05), plus
  // roomServiceBillMode === "bar" for a Bar item ordered via Room Service (agent.md 2026-09-10) —
  // orderType can never be "bar" for room-service since it's a single-value enum.
  const isBarBill = (tx) => tx.order?.orderType === 'bar' || (tx.order?.orderType === 'room-service' && tx.order?.roomServiceBillMode === 'bar');
  // Amount actually owed at this checkout — roomPostAmount (2026-07-10) for a split bill where
  // only one leg was posted to the room, falling back to the whole totalPaid otherwise, minus
  // whatever's already been collected on this specific bill via the Receipt Collection Register.
  const roomAmt = (tx) => Math.max(0, (Number(tx.roomPostAmount) || Number(tx.totalPaid) || 0) - partialCollected(tx));
  const foodBills = restaurantBills.filter((tx) => !isBarBill(tx));
  const barBills  = restaurantBills.filter(isBarBill);
  const foodTotal = foodBills.reduce((s, tx) => s + roomAmt(tx), 0);
  const barTotal  = barBills.reduce((s, tx) => s + roomAmt(tx), 0);
  const restaurantTotal = foodTotal + barTotal;

  // Banquet functions posted to this room, minus whatever's already been collected on each via
  // the Receipt Collection Register.
  const banquetTotal = banquetBills.reduce((s, b) => s + Math.max(0, (Number(b.billFinalAmount) || 0) - partialCollected(b, 'billPartialReceipts')), 0);

  // Default the F&B/Banquet "include" switches ON whenever there are pending bills for this
  // room — the switch now controls what's actually charged (2026-07-08 fix below), so a guest
  // with a real pending restaurant/bar/banquet bill must be charged for it by default; staff can
  // still consciously flip a switch off to defer that amount instead of losing it silently.
  // Runs once per fetch (keyed on the bill arrays themselves), so it never fights a staff
  // member's manual toggle mid-review.
  useEffect(() => {
    if (foodBills.length > 0) setIncludeFood(true);
    if (barBills.length  > 0) setIncludeBar(true);
  }, [restaurantBills]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (banquetBills.length > 0) setIncludeBanquet(true);
  }, [banquetBills]); // eslint-disable-line react-hooks/exhaustive-deps

  // 2026-07-08 fix: a switched-OFF category must not count toward what's collected here — it
  // used to (the raw totals above were always added in regardless of switch state, even though
  // the switch already hid the row from the printed bill). The raw totals stay as-is above since
  // they're still needed for other display math; only the amount that actually gets ADDED TO
  // THE BILL is now gated. Excluded restaurant/bar/banquet bills are deliberately left unsettled
  // (see restaurantBillIds/banquetBillIds below) so they remain collectable later — Other
  // Services has no equivalent "collect later" record, so excluding it here is a genuine waiver.
  const includedOtherServicesTotal = includeOtherServices ? otherServicesTotal : 0;
  const includedServicesCgst       = includeOtherServices ? servicesCgst : 0;
  const includedServicesSgst       = includeOtherServices ? servicesSgst : 0;
  const includedRestaurantTotal    = (includeFood ? foodTotal : 0) + (includeBar ? barTotal : 0);
  const includedBanquetTotal       = includeBanquet ? banquetTotal : 0;
  // Only the switched-ON bills may be marked settled at checkout — an excluded bill must stay
  // collectable (settledViaHotel/billSettledViaHotel stays false) so it can still be settled
  // later from the Restaurant Billing Register.
  const includedRestaurantBills = [...(includeFood ? foodBills : []), ...(includeBar ? barBills : [])];
  const includedBanquetBills    = includeBanquet ? banquetBills : [];

  const totalAmount    = taxableValue + cgstAmount + sgstAmount + includedOtherServicesTotal + includedServicesCgst + includedServicesSgst + includedRestaurantTotal + includedBanquetTotal;
  const roundOffValue  = parseFloat((Math.round(totalAmount) - totalAmount).toFixed(2));
  const finalTotal     = Math.round(totalAmount);
  const advancePaid    = Number(booking?.advanceAmount) || 0;
  const balanceDue     = Math.max(0, finalTotal - advancePaid);
  const cashChange     = (parseFloat(cashReceived) || 0) - balanceDue;

  const splitTotal     = splitPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const splitRemaining = balanceDue - splitTotal;

  const isBtcMode = method === 'btc' && !isSplit;
  const isBankTransferMode = method === 'banktransfer' && !isSplit;
  const isUpiMode  = method === 'upi'  && !isSplit;
  const isCardMode = method === 'card' && !isSplit;

  const updateSplit = (idx, key, val) => {
    setSplitPayments((prev) => {
      const updated = prev.map((p, i) => i === idx ? { ...p, [key]: val } : p);
      // Auto-fill the last row with remaining balance whenever a non-last row's amount changes
      if (key === 'amount' && updated.length > 1 && idx < updated.length - 1) {
        const sumExceptLast = updated.slice(0, -1).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
        const remaining = balanceDue - sumExceptLast;
        const lastIdx = updated.length - 1;
        return updated.map((p, i) =>
          i === lastIdx ? { ...p, amount: remaining >= 0 ? String(remaining.toFixed(2)) : '' } : p
        );
      }
      return updated;
    });
  };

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
  const cardValid = !printConfig?.cardUpiDetailsMandatory || !isCardMode || cardNo.trim() !== '';
  const upiValid  = !printConfig?.cardUpiDetailsMandatory || !isUpiMode  || upiTransactionId.trim() !== '';
  // BTC/HO Advance as split legs (2026-08-11) — same pattern Restaurant's ProcessPaymentDialog.jsx
  // already uses (hasSplitBtcLeg): a BTC leg still needs to know who to bill later, reusing the
  // same btcCompany/btcPhone fields the whole-bill BTC mode collects (not per-leg — one company/
  // phone pair per settlement). HO Advance needs no extra info, matching §45.7's convention.
  const hasSplitBtcLeg = isSplit && splitPayments.some((p) => p.method === 'btc');

  const canConfirm = isSplit
    ? Math.abs(splitRemaining) < 1 && splitBankLegsValid && splitCardLegsValid && splitUpiLegsValid && (!hasSplitBtcLeg || btcCompany.trim() !== '' || btcPhone.trim() !== '')
    : isBtcMode
      ? btcCompany.trim() !== '' || btcPhone.trim() !== ''
      : isBankTransferMode
        ? bankTransferBankName.trim() !== '' && bankTransferUtrId.trim() !== ''
        : isCardMode
          ? cardValid
          : isUpiMode
            ? upiValid
            : method === 'cash'
              ? (parseFloat(cashReceived) || 0) >= balanceDue
              : !!method;

  // ── Print Excluded Bills (2026-08-16) ───────────────────────────────────────
  // Restaurant Food/Bar — builds a printable config straight from the raw PosTransaction records
  // already sitting in restaurantBills, reusing the exact same render functions Restaurant's own
  // Billing Register/Split Bill use, instead of inventing a new template. HSN is deliberately left
  // off each item — getRestaurantBillsByBooking (hotelBillingController.js) doesn't populate
  // items.menuItem the way reportController.js's own billing-register endpoints do — but every
  // money figure below (subtotal/taxAmount/discount/totalPaid) is read straight off the stored
  // transaction, not recomputed from items, so the printed totals are exactly correct either way.
  const buildRestaurantBillReprintConfig = (tx) => {
    // Room-service Bar item (agent.md 2026-09-10) — orderType stays "room-service", never "bar".
    const isBar = tx.order?.orderType === 'bar' || (tx.order?.orderType === 'room-service' && tx.order?.roomServiceBillMode === 'bar');
    const items = (tx.order?.items || []).map((it) => ({
      name: it.name,
      quantity: it.quantity,
      price: Number(it.unitPrice) || 0,
      lineTotal: (Number(it.unitPrice) || 0) * (Number(it.quantity) || 0),
      ...(it.selectedUom && { selectedUom: it.selectedUom }),
    }));
    const paidAtDate = tx.paidAt ? new Date(tx.paidAt) : null;
    const taxAmt = Number(tx.taxAmount) || 0;
    return {
      // Every bill reprinted here is by definition room-posted (that's what the excluded
      // "Show in bill" toggle means), so the ROOM SERVICE banner + room number always apply,
      // regardless of the order's own literal orderType (dine-in/room-service/take-away/bar).
      orderTypeLabel: 'ROOM SERVICE',
      roomNumber: tx.hotelRoomNumber || room?.roomNumber || '',
      orderNoLabel: tx.orderNo || '',
      receiptLabel: tx.billNo || tx.invoiceNumber || '',
      dateStr: paidAtDate ? paidAtDate.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '',
      timeStr: paidAtDate ? paidAtDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '',
      items,
      subtotal: Number(tx.subtotal) || 0,
      taxAmount: taxAmt,
      taxLabel: isBar ? 'VAT' : 'GST',
      ...(isBar ? { vatAmount: taxAmt } : (gstRegistered && { cgstAmount: taxAmt / 2, sgstAmount: taxAmt / 2 })),
      gstRegistered,
      discountAmount: Number(tx.discountAmount) || 0,
      serviceChargeAmt: Number(tx.serviceCharge) || 0,
      grandTotal: Number(tx.totalPaid) || 0,
      grandTotalRounded: Math.round(Number(tx.totalPaid) || 0),
      roundOff: Number(tx.roundOff) || 0,
      isPaid: true,
      receiptType: 'bill',
      paymentMethod: tx.paymentMethod || '',
      bankTransferDetails: tx.bankTransferDetails || null,
      upiDetails: tx.upiDetails || null,
      cardDetails: tx.cardDetails || null,
      customerName: tx.custName || booking?.guestName || '',
      customerPhone: tx.customerPhone || booking?.phone || '',
      companyBillDetails: tx.companyName ? {
        enabled: true, companyName: tx.companyName, gstin: tx.gstin || '',
        billingAddress: tx.billingAddress || '', billingState: tx.billingState || '',
        billingStateCode: tx.billingStateCode || '', billingPincode: tx.billingPincode || '',
      } : null,
      mergedTableNames: tx.mergedTableNames || [],
      restaurant: withAbsoluteLogo(printConfig) || undefined,
    };
  };

  // Fired from the Thermal/A4 confirm dialog below — both formats merge every bill in this
  // category into one print job (printReceiptsInBrowser / printA4ReceiptsInBrowser), same as
  // Split Bill's Print All.
  const printExcludedRestaurantBills = async (bills, format) => {
    if (!bills.length) return;
    setExcludedPrinting(true);
    try {
      const configs = bills.map(buildRestaurantBillReprintConfig);
      if (format === 'a4') {
        printA4ReceiptsInBrowser(configs);
      } else {
        // One browser print job for every bill (one per page) — separate popups would be blocked.
        await printReceiptsInBrowser(configs);
      }
    } finally {
      setExcludedPrinting(false);
      setExcludedPrintCategory(null);
    }
  };

  // Other Services — HotelWalkInTransaction already carries every field buildReceiptHtml needs
  // (same shape HotelWalkInServicesDialog.jsx itself saves and immediately prints from), so this
  // is a direct reuse, not a reshaped adapter. No thermal option (agent.md — Other Services bills
  // have never printed on a thermal printer anywhere in this app); one popup per bill, same as
  // clicking Print from that dialog itself.
  const printExcludedOtherServiceBills = (bills) => {
    if (!bills.length) return;
    setOtherServicesPrinting(true);
    try {
      bills.forEach((tx) => {
        const html = buildOtherServiceReceiptHtml({
          invoiceNumber: tx.billNo || tx.invoiceNumber || '—',
          roomNumber: tx.hotelRoomNumber || room?.roomNumber || '',
          guestName: tx.guestName || booking?.guestName || '',
          phone: tx.phone || booking?.phone || '',
          isCompanyGuest: tx.isCompanyGuest,
          companyName: tx.companyName || '',
          gstin: tx.gstin || '',
          billingAddress: tx.billingAddress || '',
          billingState: tx.billingState || '',
          billingStateCode: tx.billingStateCode || '',
          billingPincode: tx.billingPincode || '',
          services: tx.services || [],
          subtotal: tx.subtotal || 0,
          discountAmount: tx.discountAmount || 0,
          cgstAmount: tx.cgstAmount || 0,
          sgstAmount: tx.sgstAmount || 0,
          roundOff: tx.roundOff || 0,
          totalAmount: tx.totalAmount || 0,
          paymentMethod: tx.paymentMethod || '',
          splitPayments: tx.splitPayments || [],
          bankTransferDetails: tx.bankTransferDetails || {},
          upiDetails: tx.upiDetails || {},
          cardDetails: tx.cardDetails || {},
          printConfig,
          einvoice: tx.einvoiceStatus === 'generated'
            ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
            : null,
        });
        const win = window.open('', '_blank', 'width=600,height=800');
        if (win) { win.document.write(html); win.document.close(); }
      });
    } finally {
      setOtherServicesPrinting(false);
    }
  };

  // Banquet — getBanquetBillsByBooking only returns a minimal projection (just enough to show the
  // toggle's amount/count), not the full menu/package breakdown a real itemized invoice needs, so
  // each bill's full BanquetReservation doc is fetched on demand (same fetchBanquetReservation
  // BanquetInvoice.jsx's own list already uses) right before reprinting it — no new endpoint, no
  // new template, just the existing single-record fetch + printBanquetInvoice reused as-is.
  const printExcludedBanquetBills = async (bills) => {
    for (const b of bills) {
      setBanquetPrintingId(b._id);
      try {
        const raw = await fetchBanquetReservation(b._id);
        printBanquetInvoice(raw, printConfig);
      } catch (_) {
        dispatch(openSnackbar({ open: true, message: `Could not print bill for ${b.reservationId || 'this function'}`, severity: 'error' }));
      }
    }
    setBanquetPrintingId(null);
  };

  // ── Bill data object (shared for print and settle) ─────────────────────────
  // billNoOverride: use the just-resolved value from ensureBillNo() directly instead of reading
  // `billNo` state, which may not have flushed yet in the same tick a caller awaited it in.
  const buildBillData = (billNoOverride) => {
    // Build room journey string: "201 → 202" for shift/transfer, null for simple stays. Uses the
    // RAW shift-history presence (not the hasShiftHistory billing flag, which is deliberately
    // false whenever the booking also has linked rooms — see that variable's own comment) so this
    // purely-informational journey text still shows even for a shifted + linked-rooms booking.
    let roomJourney = null;
    const rawShiftHistory = (booking?.roomTransferHistory || []).filter((h) => h.type === 'shift');
    if (rawShiftHistory.length > 0) {
      // Use raw history so 0-night rooms (same-day shifts) still appear in the journey
      const sorted = [...rawShiftHistory].sort((a, b) => new Date(a.date) - new Date(b.date));
      const allRooms = [...sorted.map((e) => e.fromRoom?.roomNumber).filter(Boolean), room?.roomNumber].filter(Boolean);
      if (allRooms.length > 1) roomJourney = allRooms.join(' → ');
    } else {
      const xfers = (booking?.roomTransferHistory || []).filter((h) => h.type !== 'shift');
      if (xfers.length > 0) {
        const sorted = [...xfers].sort((a, b) => new Date(a.date) - new Date(b.date));
        const fromNo = sorted[0].fromRoom?.roomNumber || null;
        if (fromNo && room?.roomNumber && fromNo !== room.roomNumber) {
          roomJourney = `${fromNo} → ${room.roomNumber}`;
        }
      }
    }

    return {
      billNo: billNoOverride ?? billNo, roomRate, nights,
      roomCharges,
      roomChargesBase,
      foodPlanChargesTotal,
      planSeparate,
      primaryFoodPlan: hasLinkedRooms ? null : primaryFoodPlan,
      ...(hasShiftHistory && { roomSegments }),
      ...(!hasShiftHistory && hasLinkedRooms && { linkedRoomBilling }),
      ...(!hasShiftHistory && !hasLinkedRooms && ratePeriodTotal !== null && { ratePeriods: booking.ratePeriods }),
      otherServices:    includeOtherServices ? otherServices.filter((s) => Number(s.amount) > 0) : [],
      // Due bills are folded into the itemized invoice rows too (not just the summary total)
      // so the printed GST invoice's line items actually reconcile with its shown total.
      extraCharges: includeOtherServices
        ? [
            ...otherServices.filter((s) => Number(s.amount) > 0),
            // serviceDate (2026-09-11, agent.md bug fix) — the itemized Other Services table never
            // showed a Date column at all, unlike Restaurant Food/Bar's own date-per-row (which
            // read straight off each bundled PosTransaction's paidAt); this is the equivalent for
            // an Other Services bill. tx.createdAt is always populated (Mongoose timestamps),
            // unlike settledAt which stays null for a bill still pending.
            ...dueOtherServiceBills.map((tx) => ({
              serviceName: `${tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'} (${tx.billNo || tx.invoiceNumber})`,
              amount: Number(tx.subtotal) || 0,
              serviceDate: tx.createdAt || null,
              // refBillNo (2026-09-28, agent.md) — this bill's OWN number, separate from
              // serviceName above (which already embeds it in the display text for the standard
              // template's existing "Service Name (BILLNO)" convention). The WBTDCL ledger's own
              // Ref. No. column needs it as a raw value, not parsed back out of that string.
              refBillNo: tx.billNo || tx.invoiceNumber || '',
            })),
          ]
        : [],
      showOtherServices: includeOtherServices,
      // Excluded legacy Other Services stays collectable later (Settlement Pending report) instead
      // of being silently waived — see HotelTransaction.otherServicesPendingAmount. Only the
      // legacy-array portion is tracked this way; individually-billed due bills already track
      // themselves (see otherServiceBillIds below) so they're deliberately excluded from this sum.
      otherServicesPendingAmount: includeOtherServices ? 0 : (svcAllTotal + svcCgst5 + svcCgst18),
      otherServicesTotal, servicesCgst, servicesSgst, svcCgst5, svcCgst18, svc5Total, svc18Total, dueBillsRoundOff,
      // Only switched-ON due bills get marked settled server-side — an excluded one stays Due,
      // collectable later from Master/Billing's Other Services tab (same convention as
      // restaurantBillIds/banquetBillIds below).
      otherServiceBillIds: includeOtherServices ? dueOtherServiceBills.map((tx) => tx._id) : [],
      subtotal, discountAmount, taxableValue, cgstAmount, sgstAmount,
      accom5Total, accom18Total, accomCgst5, accomCgst18,
      roundOff: roundOffValue,
      totalAmount: finalTotal,
      advancePaid,
      // Stored balanceDue (fixed 2026-08-24) — `balanceDue` above is deliberately the PRE-payment
      // "how much needs collecting right now" figure, used throughout this dialog for cash-change/
      // split-remaining math and the Confirm button's own amount — that must stay untouched. But
      // this exact same value used to also get saved VERBATIM as the record's permanent
      // `balanceDue` field, so a fully-paid card/cash/UPI bill was saved with the ENTIRE amount
      // still marked "due" forever (confirmed live: SLGFOM/26/1677, paid by card, saved with
      // balanceDue=totalPaid=4146 — Billing Register reads this stored field directly, so it kept
      // showing as owed). The print function already had this right for DISPLAY only
      // (displayBalanceDue above) — this brings the SAVED record in line with it. Same deferred
      // set as this room-checkout's own status logic (hotelBillingController.js: btc AND hoadvance
      // both count as not-yet-collected here — a Hotel-specific convention, NOT the same as
      // Banquet's, where HO Advance counts as already-collected; don't conflate the two modules).
      // For a split payment, only the btc/hoadvance LEGS are still-due — the rest of the split was
      // genuinely collected, same class of gap as BanquetInvoice.jsx's balanceDue fix.
      balanceDue: isSplit
        ? splitPayments.reduce((s, p) => s + (['btc', 'hoadvance'].includes(p.method) ? (parseFloat(p.amount) || 0) : 0), 0)
        : (['btc', 'hoadvance'].includes(method) ? balanceDue : 0),
      // Advance's own payment method/reference (2026-07-19) — carried forward from the booking
      // as-captured at booking time, separate from `paymentMethod`/`bankTransferDetails`/etc.
      // below (which describe how the *remaining balance* is being paid right now).
      advancePaymentMethod: booking?.advancePaymentMethod || '',
      advanceBankTransferDetails: booking?.advanceBankTransferDetails || {},
      advanceUpiDetails: booking?.advanceUpiDetails || {},
      advanceCardDetails: booking?.advanceCardDetails || {},
      paymentMethod: isSplit ? 'split' : method,
      splitPayments: isSplit ? splitPayments.filter((p) => parseFloat(p.amount) > 0) : undefined,
      btcDetails: { companyName: btcCompany, phone: btcPhone },
      bankTransferDetails: { bankName: bankTransferBankName, utrId: bankTransferUtrId },
      upiDetails: { transactionId: upiTransactionId, app: upiApp },
      cardDetails: { cardNo, utrId: cardUtrId },
      notes,
      restaurantTotal,
      // Only the switched-ON bills get marked settled server-side — an excluded bill must stay
      // collectable later (see includedRestaurantBills above).
      restaurantBillIds: includedRestaurantBills.map((tx) => tx._id),
      restaurantBills:   includedRestaurantBills,
      showRestaurantFood: includeFood,
      showRestaurantBar: includeBar,
      banquetTotal,
      banquetBillIds: includedBanquetBills.map((b) => b._id),
      banquetBills:   includedBanquetBills,
      showBanquet: includeBanquet,
      roomJourney,
    };
  };

  // ── Print helpers ──────────────────────────────────────────────────────────
  const openPrintWindow = (isEstimate, isPaid = false, billNoOverride) => {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    let html = generateHotelBillHTML({ booking, room, billData: buildBillData(billNoOverride), printConfig, gstRegistered, isEstimate, isPaid });
    // Print 2 copies (2026-09-10, agent.md, revised) — duplicated INSIDE one document (see
    // printCopies.js) so "Save as PDF" produces one PDF with both copies as separate pages, not
    // two separate print jobs/files.
    if (printTwoCopies) html = duplicateBodyForTwoCopies(html);
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  // Draws a bill number off the shared sequence the FIRST time a real bill is about to be
  // generated for this booking's checkout — i.e. only from the four settle/print entry points
  // below, never from the dialog-open effect. Drawing on open would number bills in whatever
  // order staff happened to open this dialog across rooms, not the order rooms actually finish
  // and bill (mirrors the Restaurant fix, brain.md §26.7/§27.5). Reuses `billNo` state if a
  // number was already drawn this checkout (resumed via initialBillDraft, or drawn earlier this
  // same session) instead of drawing again. Returns the resolved number directly (rather than
  // relying on callers to read `billNo` state, which may not have flushed yet) so every caller
  // builds its payload/print HTML from a value that's actually correct.
  // Returns null (and shows an error) when no number could be obtained — callers must stop, never
  // print or settle a bill without a number (2026-10-23: a silent '' here let Sinclairs Room 309
  // settle with no bill number on a network drop).
  const ensureBillNo = async () => {
    if (billNo) return billNo;
    try {
      const no = await hotelApi.getNextHotelBillNo();
      if (!no) throw new Error('empty bill number');
      setBillNo(no);
      return no;
    } catch {
      setError('Could not get a bill number — check the internet connection and try again.');
      return null;
    }
  };

  // ── Settle ─────────────────────────────────────────────────────────────────
  const doSettle = async (billNoOverride) => {
    setSaving(true);
    setError('');
    const payload = {
      bookingId: booking?._id,
      roomId:    room?._id,
      ...buildBillData(billNoOverride),
      taxAmount:     cgstAmount + sgstAmount,
      totalPaid:     balanceDue,
      guestName:     booking?.guestName,
      phone:         booking?.phone,
      companyName:   booking?.companyName,
      gstin:         booking?.gstin,
      roomNumber:    room?.roomNumber,
      roomCategory:  room?.roomCategory?.name,
      arrivalDate:   booking?.arrivalDate,
      departureDate: booking?.departureDate,
      chequeDetails: {},
      // Payment Date (agent.md, 2026-10-22) — absent for BTC (agent.md §8: nothing collected yet,
      // nothing to date), present otherwise so the server can stamp paidAt with the date staff
      // actually confirmed, not just "now".
      ...(isBtcMode ? {} : { paymentDate }),
    };
    const result = await dispatch(settleHotelBillEntry(payload));
    setSaving(false);
    if (settleHotelBillEntry.rejected.match(result)) {
      setError(result.payload?.message || 'Failed to settle bill');
      return;
    }
    setDone(true);
    dispatch(openSnackbar({ open: true, message: `Bill settled — Room ${room?.roomNumber} marked Vacant Dirty`, severity: 'success' }));
    openPrintWindow(false, true, billNoOverride);
    setTimeout(() => { onClose(); setDone(false); }, 1200);
  };

  // White Bill — no payment step at all. Server forces every money field to 0 regardless of
  // what buildBillData() computed, so the descriptive fields (dates/nights/room) are all that
  // actually matter here.
  const openWhiteBillPrintWindow = (remark, billNoOverride) => {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(generateHotelWhiteBillHTML({ booking, room, billNo: billNoOverride ?? billNo, remark, printConfig }));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  const doWhiteBillSettle = async (remark, billNoOverride) => {
    setSaving(true);
    setError('');
    const payload = {
      bookingId: booking?._id,
      roomId:    room?._id,
      ...buildBillData(billNoOverride),
      guestName:     booking?.guestName,
      phone:         booking?.phone,
      companyName:   booking?.companyName,
      gstin:         booking?.gstin,
      roomNumber:    room?.roomNumber,
      roomCategory:  room?.roomCategory?.name,
      arrivalDate:   booking?.arrivalDate,
      departureDate: booking?.departureDate,
      chequeDetails: {},
      isWhiteBill: true,
      whiteBillRemark: remark,
    };
    const result = await dispatch(settleHotelBillEntry(payload));
    setSaving(false);
    if (settleHotelBillEntry.rejected.match(result)) {
      // Step 2 (Final Bill) has no inline error Alert like the Payment step does — a snackbar
      // is the only way this failure (e.g. tenant toggle disabled mid-session) is ever seen.
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to settle bill', severity: 'error' }));
      return;
    }
    setDone(true);
    dispatch(openSnackbar({ open: true, message: `Room ${room?.roomNumber} checked out — Complimentary Room bill printed`, severity: 'success' }));
    openWhiteBillPrintWindow(remark, billNoOverride);
    setTimeout(() => { onClose(); setDone(false); }, 1200);
  };

  const handleWhiteBillClick = () => { setWhiteBillRemark(''); setWhiteBillRemarkOpen(true); };
  // Auto-applied path (2026-07-13) — booking was already flagged Complimentary at reservation
  // time, so the reason is already on file; no need to re-prompt for it here.
  const handleAutoComplimentaryConfirm = async () => {
    const no = await ensureBillNo();
    if (!no) return;
    doWhiteBillSettle(booking?.complimentaryRemark || '', no);
  };
  const handleConfirmWhiteBillRemark = async () => {
    const trimmed = whiteBillRemark.trim();
    if (!trimmed) return;
    const no = await ensureBillNo();
    setWhiteBillRemarkOpen(false);
    if (!no) return;
    doWhiteBillSettle(trimmed, no);
  };

  const handleConfirm = async () => {
    const no = await ensureBillNo();
    if (!no) return;
    if (isBtcMode) { setBtcConfOpen(true); return; }
    doSettle(no);
  };

  // ── Extra charge helpers ───────────────────────────────────────────────────

  const applyDiscount = () => {
    const val = parseFloat(discValue);
    if (!val || val <= 0) return;
    if (discType === 'percent' && val > 100) return;
    setAppliedDiscount({ type: discType, value: val });
    setDiscValue('');
    setDiscOpen(false);
  };

  // ── Item Check (Step 1) ─────────────────────────────────────────────────────
  const inventoryStockMap = {};
  inventoryStock.forEach((row) => { inventoryStockMap[String(row.inventoryItem._id || row.inventoryItem)] = row.currentStock; });

  const handleItemCheckNext = async () => {
    if (itemCheckSubmitted) { setStep(2); return; }

    const itemsToCheck = inventoryItems
      .map((item) => ({
        inventoryItemId: String(item._id),
        itemName:        item.name,
        qty:              Number(checkQtys[String(item._id)]) || 0,
        consumed:         checkConsumed[String(item._id)] !== false,
      }))
      .filter((it) => it.qty > 0);

    if (itemsToCheck.length === 0) {
      setItemCheckSubmitted(true);
      setStep(2);
      // Persist even the nothing-to-check case (2026-08-12, brain.md §65 follow-up) so a
      // close/refresh right after still resumes at step 2 instead of re-showing Item Check.
      hotelApi.markItemCheckSubmitted(booking?._id).catch(() => {});
      return;
    }

    setItemCheckBusy(true);
    try {
      const { charges } = await dispatch(recordInventoryCheckoutUsageEntry({
        bookingId:  booking?._id,
        roomId:     room?._id,
        roomNumber: room?.roomNumber || '',
        guestName:  booking?.guestName || '',
        checkedBy:  user?.name || user?.username || 'Staff',
        items:      itemsToCheck,
      })).unwrap();

      if (Array.isArray(charges) && charges.length > 0) {
        await dispatch(appendOtherServicesEntry({ bookingId: booking?._id, services: charges })).unwrap();
      }
      setItemCheckSubmitted(true);
      setStep(2);
      // Persist immediately (2026-08-12, brain.md §65 follow-up) — the mutations above are real
      // and non-idempotent (inventory deducted, Other Services appended); this used to only be
      // saved once "Print Final Bill" was later clicked, so closing/refreshing in between reset
      // itemCheckSubmitted to false and could cause this step to be silently redone on reopen,
      // double-deducting inventory / double-appending services.
      hotelApi.markItemCheckSubmitted(booking?._id).catch(() => {});
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to record item check', severity: 'error' }));
    } finally {
      setItemCheckBusy(false);
    }
  };

  if (!room || !booking) return null;

  // ── Step renderers ─────────────────────────────────────────────────────────

  const renderBillReview = () => (
    <Stack spacing={2.5}>
      {/* Stay Summary */}
      <Box sx={{ borderRadius: 3, border: '1px solid rgba(0,105,92,0.18)', overflow: 'hidden' }}>
        <Box sx={{ px: 2, py: 1.25, bgcolor: 'rgba(0,105,92,0.06)', borderBottom: '1px solid rgba(0,105,92,0.12)' }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <HotelRoundedIcon sx={{ fontSize: 15, color: '#00695c' }} />
            <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#00695c', letterSpacing: 0.5, textTransform: 'uppercase' }}>
              Stay Summary
            </Typography>
            {hasShiftHistory && (
              <Chip label="Room Shifted" size="small"
                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(191,54,12,0.12)', color: '#bf360c', ml: 'auto !important' }} />
            )}
            {!hasShiftHistory && hasLinkedRooms && (
              <Chip label="Multiple Rooms" size="small"
                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(21,101,192,0.12)', color: '#1565c0', ml: 'auto !important' }} />
            )}
          </Stack>
        </Box>
        <Grid container>
          {[
            ['Check-in',   fmtDateTime(booking.arrivalDate, booking.arrivalTime)],
            ['Check-out',  fmtDateTime(booking.departureDate, booking.departureTime)],
            ['Total Nights', `${nights} Night${nights > 1 ? 's' : ''}`],
            ['Pax',        `${booking.pax || 1}`],
            ...((hasShiftHistory || hasLinkedRooms) ? [] : [
              ['Room No.',  room.roomNumber],
              ['Category', room.roomCategory?.name || '—'],
              ['Floor',    room.floor?.floorName || '—'],
              ['Tariff',   ratePeriodTotal !== null
                ? `Rate Plan${otherServicesTotal > 0 ? ' + Services' : ''} (${fmt(ratePeriodTotal + otherServicesTotal)} total)`
                : otherServicesTotal > 0
                  ? `${fmt(roomRate)}/night + Services (${fmt(roomRate * nights + otherServicesTotal)} total)`
                  : `${fmt(roomRate)} / night`],
            ]),
          ].map(([label, value]) => (
            <Grid key={label} size={{ xs: 6 }}>
              <Box sx={{ px: 2, py: 0.75, borderBottom: '1px solid', borderRight: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 9.5, fontWeight: 700, color: 'text.disabled', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Typography>
                <Typography sx={{ fontSize: 12, fontWeight: 600, mt: 0.2 }}>{value}</Typography>
              </Box>
            </Grid>
          ))}
        </Grid>

        {/* Per-room segment summary (shift mode) */}
        {hasShiftHistory && (
          <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
            {roomSegments.map((seg, i) => (
              <Stack key={i} direction="row" sx={{ borderBottom: '1px solid', borderColor: 'divider', bgcolor: i % 2 === 0 ? '#fff' : 'grey.50' }}>
                <Box sx={{ width: '44%', px: 2, py: 0.75, borderRight: '1px solid', borderColor: 'divider', bgcolor: i === roomSegments.length - 1 ? 'rgba(0,105,92,0.04)' : 'rgba(191,54,12,0.04)' }}>
                  <Typography sx={{ fontSize: 9.5, fontWeight: 700, color: i === roomSegments.length - 1 ? '#00695c' : '#bf360c', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                    {i === roomSegments.length - 1 ? 'Current Room' : `Previous Room`}
                  </Typography>
                  <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Room {seg.roomNumber}</Typography>
                </Box>
                <Box sx={{ flex: 1, px: 2, py: 0.75 }}>
                  <Typography sx={{ fontSize: 10, color: 'text.disabled' }}>
                    {fmtDate(String(seg.arrivalDate).slice(0, 10))} → {fmtDate(String(seg.departureDate).slice(0, 10))}
                  </Typography>
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>
                    {seg.nights}N × {fmt(seg.rate + (seg.planCharge || 0))} = {fmt(seg.charges)}
                  </Typography>
                  {seg.planCode && (
                    <Typography sx={{ fontSize: 10, color: '#bf360c', fontWeight: 600 }}>
                      + {seg.planCode} (₹{seg.planCharge}/night)
                    </Typography>
                  )}
                </Box>
              </Stack>
            ))}
          </Box>
        )}

        {/* Per-room breakdown (linked rooms mode) */}
        {!hasShiftHistory && hasLinkedRooms && (
          <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
            {linkedRoomBilling.map((seg, i) => (
              <Stack key={i} direction="row" sx={{ borderBottom: '1px solid', borderColor: 'divider', bgcolor: i % 2 === 0 ? '#fff' : 'grey.50' }}>
                <Box sx={{ width: '44%', px: 2, py: 0.75, borderRight: '1px solid', borderColor: 'divider',
                  bgcolor: seg.isPrimary ? 'rgba(0,105,92,0.04)' : 'rgba(21,101,192,0.04)' }}>
                  <Typography sx={{ fontSize: 9.5, fontWeight: 700, color: seg.isPrimary ? '#00695c' : '#1565c0', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                    {seg.isPrimary ? 'Primary Room' : 'Linked Room'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Room {seg.roomNumber}</Typography>
                  {seg.hasPlan && (
                    <Typography sx={{ fontSize: 9.5, color: '#bf360c', fontWeight: 600 }}>
                      {seg.planCode} +{fmt(seg.planCharge)}/night
                    </Typography>
                  )}
                </Box>
                <Box sx={{ flex: 1, px: 2, py: 0.75 }}>
                  {seg.periods?.length ? (
                    seg.periods.map((p, pi) => (
                      <Typography key={pi} sx={{ fontSize: 10.5, fontWeight: 600 }}>
                        {fmtDate(p.fromDate)} → {fmtDate(p.toDate)}: {p.nights}N × {fmt(p.roomRate + p.planCharge)}
                        {p.planCharge > 0 ? ` (${p.pax} pax)` : ''} = {fmt(p.amount)}
                      </Typography>
                    ))
                  ) : (
                    <>
                      <Typography sx={{ fontSize: 10, color: 'text.disabled' }}>
                        {fmtDate(booking.arrivalDate)} → {fmtDate(booking.departureDate)}
                      </Typography>
                      <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>
                        {seg.nights}N × {fmt(seg.rate + seg.planCharge)}{seg.hasPlan ? ` (${seg.pax || pax} pax)` : ''} = {fmt(seg.charges)}
                      </Typography>
                    </>
                  )}
                </Box>
              </Stack>
            ))}
          </Box>
        )}
      </Box>

      {/* Bill summary */}
      <Box sx={{ p: 2, borderRadius: 2.5, background: 'linear-gradient(135deg, rgba(0,105,92,0.06) 0%, rgba(0,137,123,0.04) 100%)', border: '1px solid rgba(0,105,92,0.15)' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <ReceiptRoundedIcon sx={{ color: '#00695c', fontSize: 18 }} />
            <Typography variant="subtitle2" fontWeight={700} color="#00695c">Estimated Bill</Typography>
            {billNo && <Chip label={billNo} size="small" sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(0,105,92,0.1)', color: '#00695c' }} />}
          </Stack>
          <Button size="small" variant="outlined" startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => openPrintWindow(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, fontSize: 12, py: 0.5, borderColor: 'rgba(0,105,92,0.35)', color: '#00695c' }}>
            Print Estimate
          </Button>
        </Stack>
        {/* Food plan print toggle — shown only when plan charges exist */}
        {foodPlanChargesTotal > 0 && (
          <Box sx={{ px: 2, py: 1.25, bgcolor: 'rgba(191,54,12,0.04)', borderBottom: '1px solid rgba(191,54,12,0.12)' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={1} alignItems="center">
                <RestaurantMenuRoundedIcon sx={{ fontSize: 15, color: '#bf360c' }} />
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#bf360c' }}>Food Plan</Typography>
                <Chip label={fmt(foodPlanChargesTotal)} size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(191,54,12,0.1)', color: '#bf360c' }} />
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show separately on bill</Typography>
                <Switch checked={planSeparate} onChange={(e) => setPlanSeparate(e.target.checked)} size="small"
                  disabled={managerLockedEditException} />
              </Stack>
            </Stack>
          </Box>
        )}

        <Stack spacing={0.75}>
          {/* Accommodation line items */}
          {hasShiftHistory
            ? roomSegments.flatMap((seg, i) => {
                const hasPlan = seg.planCharge > 0;
                if (hasPlan && planSeparate) return [
                  <BillRow key={`r-${i}`} label={`Room ${seg.roomNumber} × ${seg.nights}N @ ${fmt(seg.rate)}`} value={fmt(seg.roomCharges)} />,
                  <BillRow key={`p-${i}`} label={`  ↳ ${seg.planCode} × ${seg.nights}N @ ${fmt(seg.planCharge)}`} value={fmt(seg.planCharges)} />,
                ];
                if (hasPlan) return [
                  <BillRow key={i} label={`Room ${seg.roomNumber} × ${seg.nights}N @ ${fmt(seg.rate + seg.planCharge)} (incl. ${seg.planCode})`} value={fmt(seg.charges)} />,
                ];
                return [
                  <BillRow key={i} label={`Room ${seg.roomNumber} × ${seg.nights} night${seg.nights !== 1 ? 's' : ''} @ ${fmt(seg.rate)}`} value={fmt(seg.charges)} />,
                ];
              })
            : hasLinkedRooms
              ? linkedRoomBilling.flatMap((seg, i) => {
                  if (seg.periods?.length) {
                    return seg.periods.map((p, pi) => {
                      const discInfo = Number(p.discount) > 0 ? ` −${p.discount}%` : '';
                      const planInfo = p.planCharge > 0 ? ` + ${p.planCode} (${p.pax} pax)` : '';
                      return (
                        <BillRow key={`p-${i}-${pi}`}
                          label={`Room ${seg.roomNumber} × ${p.nights}N @ ${fmt(p.roomRate + p.planCharge)}${planInfo}${discInfo}`}
                          value={fmt(p.amount)} />
                      );
                    });
                  }
                  const rows = [];
                  if (planSeparate && seg.hasPlan) {
                    rows.push(<BillRow key={`r-${i}`} label={`Room ${seg.roomNumber} × ${seg.nights}N @ ${fmt(seg.rate)}`} value={fmt(seg.roomCharges)} />);
                    rows.push(<BillRow key={`p-${i}`} label={`  ↳ ${seg.planCode} × ${seg.nights}N @ ${fmt(seg.planCharge)} (${seg.pax || pax} pax)`} value={fmt(seg.planCharges)} />);
                  } else if (seg.hasPlan) {
                    rows.push(<BillRow key={`r-${i}`} label={`Room ${seg.roomNumber} × ${seg.nights}N @ ${fmt(seg.rate + seg.planCharge)} (incl. ${seg.planCode}, ${seg.pax || pax} pax)`} value={fmt(seg.charges)} />);
                  } else {
                    rows.push(<BillRow key={`r-${i}`} label={`Room ${seg.roomNumber} × ${seg.nights}N @ ${fmt(seg.rate)}`} value={fmt(seg.charges)} />);
                  }
                  return rows;
                })
              : ratePeriodTotal !== null
                ? booking.ratePeriods.flatMap((p, i) => {
                    const pc = Number(p.planCharge) || 0;
                    const rr = Number(p.roomRate) || 0;
                    const n = Number(p.nights) || 1;
                    const factor = 1 - (Number(p.discount) || 0) / 100;
                    const discInfo = Number(p.discount) > 0 ? ` −${p.discount}%` : '';
                    // Plan Discount % (2026-09-27, agent.md) — separate from the room's own factor above.
                    const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
                    const planDiscInfo = Number(p.planDiscount) > 0 ? ` −${p.planDiscount}%` : '';
                    if (pc > 0 && planSeparate) {
                      return [
                        <BillRow key={`r-${i}`} label={`Room × ${n}N @ ${fmt(rr)}${discInfo}`} value={fmt(rr * n * factor)} />,
                        <BillRow key={`p-${i}`} label={`  ↳ ${p.foodPlan?.code} × ${n}N @ ${fmt(pc)} (${Number(p.pax) || 1} pax)${planDiscInfo}`} value={fmt(pc * n * planFactor)} />,
                      ];
                    }
                    const planInfo = pc > 0 ? ` + ${p.foodPlan?.code} (${Number(p.pax) || 1} pax)` : '';
                    return [
                      <BillRow key={i}
                        label={`Room × ${n}N @ ${fmt(rr + pc)}${planInfo}${discInfo}`}
                        value={fmt(Number(p.amount) || 0)} />,
                    ];
                  })
                : primaryPlanCharge > 0
                  ? planSeparate
                    ? [
                        <BillRow key="r" label={`Room × ${nights}N @ ${fmt(roomRate)}`} value={fmt(roomChargesBase)} />,
                        <BillRow key="p" label={`  ↳ ${primaryFoodPlan?.code} × ${nights}N @ ${fmt(primaryPlanCharge)} (${pax} pax)`} value={fmt(foodPlanChargesTotal)} />,
                      ]
                    : <BillRow label={`Room × ${nights}N @ ${fmt(roomRate + primaryPlanCharge)} (incl. ${primaryFoodPlan?.code}, ${pax} pax)`} value={fmt(roomCharges)} />
                  : <BillRow label={`Room × ${nights} nights @ ${fmt(roomRate)}`} value={fmt(roomCharges)} />
          }
          {foodPlanChargesTotal > 0 && hasShiftHistory && !roomSegments.some((s) => s.planCharge > 0) && (
            <BillRow label={`Food Plan (${primaryFoodPlan?.code}) × ${nights}N @ ${fmt(primaryPlanCharge)} (${pax} pax)`} value={fmt(foodPlanChargesTotal)} />
          )}
          {/* Accommodation subtotal — placed before services so the combined tariff is clear */}
          <Divider sx={{ my: 0.5 }} />
          <BillRow label="Accommodation" value={fmt(subtotal)} />
          {/* Other services listed after accommodation subtotal — hidden entirely when the
              "Show in bill" switch below is off, matching what prints */}
          {includeOtherServices && otherServices.filter((s) => Number(s.amount) > 0).map((s, i) => (
            <BillRow key={`legacy-${i}`} label={s.serviceName || s.description || 'Service'} value={fmt(Number(s.amount))} />
          ))}
          {includeOtherServices && dueOtherServiceBills.map((tx) => (
            <BillRow key={tx._id}
              label={`${tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'} · ${tx.billNo || tx.invoiceNumber}`}
              value={fmt(Number(tx.subtotal))} />
          ))}
          {/* Total Tariff = accommodation + services (shown only when services exist and visible) */}
          {includeOtherServices && otherServicesTotal > 0 && (
            <>
              <Divider sx={{ my: 0.5 }} />
              <BillRow label="Total Tariff" value={fmt(subtotal + otherServicesTotal)} />
            </>
          )}
          {discountAmount > 0 && <BillRow label={`Discount (${appliedDiscount?.type === 'percent' ? appliedDiscount.value + '%' : 'Flat'})`} value={`−${fmt(discountAmount)}`} highlight />}
          {accomCgst5 > 0 && (
            <>
              <BillRow label="CGST @ 2.5%" value={fmt(accomCgst5)} />
              <BillRow label="SGST @ 2.5%" value={fmt(accomCgst5)} />
            </>
          )}
          {accomCgst18 > 0 && (
            <>
              <BillRow label="CGST @ 9%" value={fmt(accomCgst18)} />
              <BillRow label="SGST @ 9%" value={fmt(accomCgst18)} />
            </>
          )}
          {includeOtherServices && otherServicesTotal > 0 && servicesCgst > 0 && (
            <>
              <BillRow label={`CGST (Services)`} value={fmt(servicesCgst)} />
              <BillRow label={`SGST (Services)`} value={fmt(servicesSgst)} />
            </>
          )}
          {includeFood && foodTotal > 0 && <BillRow label="Restaurant (Food)" value={fmt(foodTotal)} />}
          {includeBar && barTotal > 0 && <BillRow label="Restaurant (Bar)" value={fmt(barTotal)} />}
          {includeBanquet && banquetTotal > 0 && <BillRow label="Banquet Functions" value={fmt(banquetTotal)} />}
          <Divider sx={{ my: 0.5 }} />
          {roundOffValue !== 0 && (
            <BillRow label="Round Off"
              value={roundOffValue > 0 ? `+${fmt(roundOffValue)}` : fmt(roundOffValue)} />
          )}
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle1" fontWeight={800}>Grand Total</Typography>
            <Typography variant="h4" fontWeight={900} sx={{ color: '#00695c' }}>{fmt(finalTotal)}</Typography>
          </Stack>
          {advancePaid > 0 && <BillRow label="Advance Paid" value={`−${fmt(advancePaid)}`} highlight />}
          {advancePaid > 0 && (
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle2" fontWeight={700}>Balance Due</Typography>
              <Typography variant="h4" fontWeight={800} sx={{ color: '#00695c' }}>{fmt(balanceDue)}</Typography>
            </Stack>
          )}
        </Stack>
      </Box>

      {/* Discount */}
      <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.2)', overflow: 'hidden' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center"
          onClick={() => setDiscOpen((v) => !v)}
          sx={{ px: 2, py: 1.25, cursor: 'pointer', bgcolor: 'rgba(22,163,74,0.04)', '&:hover': { bgcolor: 'rgba(22,163,74,0.08)' } }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <DiscountRoundedIcon sx={{ color: '#16a34a', fontSize: 18 }} />
            <Typography variant="subtitle2" fontWeight={700}>Discount</Typography>
            {appliedDiscount && (
              <Chip size="small" label={`−${fmt(discountAmount)}`}
                sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(22,163,74,0.12)', color: '#16a34a' }} />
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
                sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(22,163,74,0.07)', border: '1px solid rgba(22,163,74,0.2)' }}>
                <Typography variant="body2" sx={{ color: '#16a34a', fontWeight: 600 }}>
                  {appliedDiscount.type === 'percent' ? `${appliedDiscount.value}% off` : `₹${appliedDiscount.value} flat off`} (−{fmt(discountAmount)})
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
                    placeholder={discType === 'percent' ? 'e.g. 10' : 'e.g. 500'}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                  <Button variant="contained" color="success" onClick={applyDiscount}
                    disabled={!discValue || parseFloat(discValue) <= 0}
                    sx={{ px: 3, borderRadius: 2, textTransform: 'none', flexShrink: 0 }}>Apply</Button>
                </Stack>
              </Stack>
            )}
          </Box>
        </Collapse>
      </Box>

      {/* Other Services — legacy line items (no bill no.) + individually-billed Due bills */}
      {(svcFiltered.length > 0 || dueOtherServiceBills.length > 0) && (
        <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(106,27,154,0.22)', overflow: 'hidden' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ px: 2, py: 1.25, bgcolor: 'rgba(106,27,154,0.05)', borderBottom: '1px solid rgba(106,27,154,0.12)' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <RoomServiceRoundedIcon sx={{ fontSize: 15, color: '#6a1b9a' }} />
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#6a1b9a', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                Other Services
              </Typography>
              <Chip label={`${svcFiltered.length + dueOtherServiceBills.length} item${(svcFiltered.length + dueOtherServiceBills.length) > 1 ? 's' : ''}`} size="small"
                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(106,27,154,0.12)', color: '#6a1b9a' }} />
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
              <Switch checked={includeOtherServices} onChange={(e) => setIncludeOtherServices(e.target.checked)} size="small" />
            </Stack>
          </Stack>
          <Box sx={{ px: 2, py: 1, opacity: includeOtherServices ? 1 : 0.45, transition: 'opacity 0.2s' }}>
            {svcFiltered.map((s, i) => {
              const isEditing = editingServiceId && String(editingServiceId) === String(s._id);
              return (
                <Stack key={s._id || `legacy-${i}`} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.6, gap: 1 }}>
                  {isEditing ? (
                    <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flex: 1 }}>
                      <TextField
                        autoFocus size="small" placeholder="e.g. Laundry Service"
                        value={editingServiceName}
                        onChange={(e) => setEditingServiceName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleSaveServiceName(s._id); if (e.key === 'Escape') setEditingServiceId(null); }}
                        sx={{ flex: 1, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 12.5 } }}
                      />
                      <IconButton size="small" disabled={!editingServiceName.trim() || savingServiceName}
                        onClick={() => handleSaveServiceName(s._id)} sx={{ color: '#2e7d32' }}>
                        {savingServiceName ? <CircularProgress size={14} color="inherit" /> : <CheckCircleRoundedIcon fontSize="small" />}
                      </IconButton>
                      <IconButton size="small" disabled={savingServiceName} onClick={() => setEditingServiceId(null)} sx={{ color: 'text.disabled' }}>
                        <CloseRoundedIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  ) : (
                    <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>{s.serviceName || s.description || 'Service'}</Typography>
                      {/* Rename (2026-08-17) — some legacy entries predate Item Check always
                          setting a real name, so staff can fix the label here before it prints
                          instead of it showing a bare 'Service' on the guest's bill. */}
                      {!managerLockedEditException && (
                        <IconButton size="small"
                          onClick={() => { setEditingServiceId(s._id); setEditingServiceName(s.serviceName || s.description || ''); }}
                          sx={{ color: 'text.disabled', p: 0.25, '&:hover': { color: '#6a1b9a' } }}>
                          <EditRoundedIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                      )}
                    </Stack>
                  )}
                  {!isEditing && <Typography sx={{ fontSize: 11.5, fontWeight: 700, flexShrink: 0 }}>{fmt(Number(s.amount))}</Typography>}
                </Stack>
              );
            })}
            {dueOtherServiceBills.map((tx) => (
              <Stack key={tx._id} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.6 }}>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                  {tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'}
                  {' · '}{tx.billNo || tx.invoiceNumber}
                </Typography>
                <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>{fmt(Number(tx.subtotal))}</Typography>
              </Stack>
            ))}
            {includeOtherServices && (
              <Stack direction="row" justifyContent="flex-end" sx={{ pt: 0.75, mt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#6a1b9a' }}>Total: {fmt(otherServicesTotal)}</Typography>
              </Stack>
            )}
          </Box>
        </Box>
      )}

      {/* Restaurant (Food) — split from the old combined "Restaurant F&B" panel 2026-07-05 */}
      {foodBills.length > 0 && (
        <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(46,125,50,0.22)', overflow: 'hidden' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ px: 2, py: 1.25, bgcolor: 'rgba(46,125,50,0.05)', borderBottom: '1px solid rgba(46,125,50,0.12)' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <RestaurantRoundedIcon sx={{ fontSize: 15, color: '#2e7d32' }} />
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#2e7d32', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                Restaurant (Food)
              </Typography>
              <Chip label={`${foodBills.length} bill${foodBills.length > 1 ? 's' : ''}`} size="small"
                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(46,125,50,0.12)', color: '#2e7d32' }} />
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
              <Switch checked={includeFood} onChange={(e) => setIncludeFood(e.target.checked)} color="success" size="small" />
            </Stack>
          </Stack>
          <Box sx={{ px: 2, py: 1, opacity: includeFood ? 1 : 0.45, transition: 'opacity 0.2s' }}>
            {foodBills.map((tx, i) => (
              <Stack key={i} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.6 }}>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                  {tx.billNo || tx.invoiceNumber || `Bill #${i + 1}`}
                  {tx.paidAt && ` · ${new Date(tx.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`}
                </Typography>
                <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>{fmt(roomAmt(tx))}</Typography>
              </Stack>
            ))}
            {includeFood && (
              <Stack direction="row" justifyContent="flex-end" sx={{ pt: 0.75, mt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#2e7d32' }}>Total: {fmt(foodTotal)}</Typography>
              </Stack>
            )}
          </Box>
        </Box>
      )}

      {/* Restaurant (Bar) */}
      {barBills.length > 0 && (
        <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(124,58,237,0.25)', overflow: 'hidden' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ px: 2, py: 1.25, bgcolor: 'rgba(124,58,237,0.05)', borderBottom: '1px solid rgba(124,58,237,0.12)' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <LocalBarRoundedIcon sx={{ fontSize: 15, color: '#7C3AED' }} />
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#7C3AED', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                Restaurant (Bar)
              </Typography>
              <Chip label={`${barBills.length} bill${barBills.length > 1 ? 's' : ''}`} size="small"
                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(124,58,237,0.12)', color: '#7C3AED' }} />
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
              <Switch checked={includeBar} onChange={(e) => setIncludeBar(e.target.checked)} sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: '#7C3AED' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#7C3AED' } }} size="small" />
            </Stack>
          </Stack>
          <Box sx={{ px: 2, py: 1, opacity: includeBar ? 1 : 0.45, transition: 'opacity 0.2s' }}>
            {barBills.map((tx, i) => (
              <Stack key={i} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.6 }}>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                  {tx.billNo || tx.invoiceNumber || `Bill #${i + 1}`}
                  {tx.paidAt && ` · ${new Date(tx.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`}
                </Typography>
                <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>{fmt(roomAmt(tx))}</Typography>
              </Stack>
            ))}
            {includeBar && (
              <Stack direction="row" justifyContent="flex-end" sx={{ pt: 0.75, mt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#7C3AED' }}>Total: {fmt(barTotal)}</Typography>
              </Stack>
            )}
          </Box>
        </Box>
      )}

      {/* Banquet Functions — mirrors the Restaurant Food/Bar panels above */}
      {banquetBills.length > 0 && (
        <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(21,101,192,0.25)', overflow: 'hidden' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ px: 2, py: 1.25, bgcolor: 'rgba(21,101,192,0.05)', borderBottom: '1px solid rgba(21,101,192,0.12)' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <EventRoundedIcon sx={{ fontSize: 15, color: '#1565c0' }} />
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#1565c0', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                Banquet Functions
              </Typography>
              <Chip label={`${banquetBills.length} function${banquetBills.length > 1 ? 's' : ''}`} size="small"
                sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(21,101,192,0.12)', color: '#1565c0' }} />
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
              <Switch checked={includeBanquet} onChange={(e) => setIncludeBanquet(e.target.checked)}
                sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: '#1565c0' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#1565c0' } }} size="small" />
            </Stack>
          </Stack>
          <Box sx={{ px: 2, py: 1, opacity: includeBanquet ? 1 : 0.45, transition: 'opacity 0.2s' }}>
            {banquetBills.map((b, i) => (
              <Stack key={b._id || i} direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 0.6 }}>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
                  {b.reservationId || `Function #${i + 1}`}{b.functionRoom && ` · ${b.functionRoom}`}
                  {b.fromDate && ` · ${new Date(b.fromDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`}
                </Typography>
                <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>{fmt(b.billFinalAmount)}</Typography>
              </Stack>
            ))}
            {includeBanquet && (
              <Stack direction="row" justifyContent="flex-end" sx={{ pt: 0.75, mt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#1565c0' }}>Total: {fmt(banquetTotal)}</Typography>
              </Stack>
            )}
          </Box>
        </Box>
      )}

      {/* Special Instructions — visible while reviewing/modifying the bill */}
      {booking?.specialInstructions?.trim() && (
        <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.22)', borderLeft: '3px solid #f59e0b' }}>
          <Typography sx={{ fontSize: 10, fontWeight: 800, color: '#b45309', textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.5 }}>
            Special Instructions
          </Typography>
          <Typography variant="body2" sx={{ color: '#78350f', lineHeight: 1.6 }}>
            {booking.specialInstructions}
          </Typography>
        </Box>
      )}
    </Stack>
  );

  const renderItemCheck = () => {
    const grouped = inventoryItems.reduce((acc, item) => {
      const cat = item.category || 'Other';
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(item);
      return acc;
    }, {});

    return (
      <Stack spacing={2.5}>
        <Box sx={{ p: 1.5, bgcolor: 'rgba(0,105,92,0.06)', borderRadius: 2.5, border: '1px solid rgba(0,105,92,0.15)' }}>
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#00695c' }}>
            Record what was used in Room {room.roomNumber} before settling
          </Typography>
          <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.3 }}>
            Consumed items are deducted from stock at no charge. Switch an item to "Not Consumed" (taken/damaged) to
            deduct it from stock and add its price to this bill — leave the switch on for normal amenity use.
          </Typography>
        </Box>

        {inventoryItems.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 5 }}>
            <Inventory2RoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
            <Typography color="text.secondary">No inventory items configured.</Typography>
            <Typography variant="caption" color="text.disabled">Nothing to record — you can continue.</Typography>
          </Box>
        ) : (
          Object.entries(grouped).map(([cat, items]) => {
            const color = categoryColor(cat);
            return (
              <Box key={cat}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
                  <Box sx={{ width: 4, height: 16, borderRadius: 4, bgcolor: color }} />
                  <Typography sx={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 1, color, textTransform: 'uppercase' }}>{cat}</Typography>
                  <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
                </Stack>
                <Stack spacing={1}>
                  {items.map((item) => {
                    const itemId    = String(item._id);
                    const qty       = Number(checkQtys[itemId]) || 0;
                    const consumed  = checkConsumed[itemId] !== false;
                    const inStock   = inventoryStockMap[itemId] ?? 0;
                    const charge    = !consumed && item.price > 0 ? Math.round(qty * item.price * 100) / 100 : 0;
                    return (
                      <Box key={itemId} sx={{ p: 1.25, bgcolor: '#fff', borderRadius: 2, border: '1px solid', borderColor: qty > 0 ? alpha(color, 0.3) : 'divider' }}>
                        <Stack direction="row" alignItems="center" spacing={1.5}>
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography sx={{ fontSize: 12.5, fontWeight: 600 }}>{item.name}</Typography>
                            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.3 }}>
                              <Typography sx={{ fontSize: 10.5, color: 'text.disabled' }}>{item.unit}</Typography>
                              <Box sx={{ width: 3, height: 3, borderRadius: '50%', bgcolor: 'text.disabled' }} />
                              <Typography sx={{ fontSize: 10.5, color: inStock < 5 ? '#c62828' : 'text.secondary', fontWeight: 600 }}>Stock: {inStock}</Typography>
                            </Stack>
                          </Box>
                          <Stack direction="row" alignItems="center" spacing={0.5}>
                            <IconButton size="small" onClick={() => setCheckQtys((p) => ({ ...p, [itemId]: String(Math.max(0, qty - 1)) }))}
                              sx={{ width: 26, height: 26, bgcolor: alpha(color, 0.1), borderRadius: 1.5 }}>
                              <ExpandLessRoundedIcon sx={{ fontSize: 14, color, transform: 'rotate(-90deg)' }} />
                            </IconButton>
                            <TextField type="number" size="small" value={checkQtys[itemId] ?? '0'}
                              onChange={(e) => setCheckQtys((p) => ({ ...p, [itemId]: e.target.value }))}
                              inputProps={{ min: 0, style: { fontSize: 13, fontWeight: 700, textAlign: 'center', padding: '4px 0', width: 32 } }}
                              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }} />
                            <IconButton size="small" onClick={() => setCheckQtys((p) => ({ ...p, [itemId]: String(qty + 1) }))}
                              sx={{ width: 26, height: 26, bgcolor: alpha(color, 0.1), borderRadius: 1.5 }}>
                              <ExpandLessRoundedIcon sx={{ fontSize: 14, color, transform: 'rotate(90deg)' }} />
                            </IconButton>
                          </Stack>
                          <Stack alignItems="center" spacing={0.25} sx={{ minWidth: 76 }}>
                            <Stack direction="row" spacing={0.5} alignItems="center">
                              <Typography sx={{ fontSize: 9.5, fontWeight: 700, color: consumed ? '#2e7d32' : '#c62828' }}>
                                {consumed ? 'Consumed' : 'Not Consumed'}
                              </Typography>
                              <Switch size="small" checked={consumed}
                                onChange={(e) => setCheckConsumed((p) => ({ ...p, [itemId]: e.target.checked }))} />
                            </Stack>
                            {charge > 0 && (
                              <Chip label={`+${fmt(charge)}`} size="small"
                                sx={{ height: 16, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(198,40,40,0.1)', color: '#c62828' }} />
                            )}
                          </Stack>
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
              </Box>
            );
          })
        )}
      </Stack>
    );
  };

  const renderFinalBill = () => (
    <Stack spacing={2.5}>
      {/* Bill number */}
      <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 0.5 }}>
        <ReceiptRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>Bill No.</Typography>
        {billNo
          ? <Chip label={billNo} size="small" sx={{ fontWeight: 700, letterSpacing: 1, bgcolor: 'rgba(0,105,92,0.08)', color: '#00695c' }} />
          : <Typography variant="body2" sx={{ color: '#94a3b8', fontStyle: 'italic' }}>Fetching…</Typography>
        }
      </Stack>

      {/* Guest info (read-only from booking) */}
      <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(0,105,92,0.04)', border: '1px solid rgba(0,105,92,0.12)' }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <HotelRoundedIcon sx={{ color: '#00695c', fontSize: 20 }} />
          <Typography variant="subtitle2" fontWeight={700} color="#00695c">Guest Info</Typography>
        </Stack>
        <Grid container spacing={2}>
          {[
            ['Guest Name', booking?.guestName || '—'],
            ['Phone',      booking?.phone || '—'],
            ['Check-in',   fmtDateTime(booking?.arrivalDate, booking?.arrivalTime)],
            ['Check-out',  fmtDateTime(booking?.departureDate, booking?.departureTime)],
          ].map(([label, value]) => (
            <Grid key={label} size={{ xs: 6 }}>
              <Box>
                <Typography sx={{ fontSize: 10, fontWeight: 700, color: 'text.disabled', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Typography>
                <Typography sx={{ fontSize: 13, fontWeight: 600, mt: 0.3 }}>{value}</Typography>
              </Box>
            </Grid>
          ))}
        </Grid>
        {booking?.companyName && (
          <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography sx={{ fontSize: 10, fontWeight: 700, color: 'text.disabled', textTransform: 'uppercase', letterSpacing: 0.5 }}>Company</Typography>
            <Typography sx={{ fontSize: 13, fontWeight: 600, mt: 0.3 }}>{booking.companyName}</Typography>
          </Box>
        )}
      </Box>

      {/* Notes — disabled in reprint-only mode (2026-09-11, agent.md), same reasoning as
          Complimentary Room above: this is a content edit, not part of printing. */}
      <TextField size="small" fullWidth label="Notes (optional)" value={notes} disabled={lockedForManagerPostPrint}
        onChange={(e) => setNotes(e.target.value)} multiline rows={2}
        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />

      {/* Print Final Bill — OR, when the booking was flagged Complimentary at reservation time,
          an auto-applied Complimentary Room panel instead (2026-07-13): no payment method choice,
          no separate manual toggle, the reservation-time remark carries straight through. */}
      {autoComplimentary ? (
        <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: alpha('#6a1b9a', 0.06), border: `1px solid ${alpha('#6a1b9a', 0.28)}` }}>
          <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ mb: 1.5 }}>
            <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha('#6a1b9a', 0.14), display: 'grid', placeItems: 'center' }}>
              <LocalPrintshopRoundedIcon sx={{ fontSize: 18, color: '#6a1b9a' }} />
            </Box>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#6a1b9a' }}>Complimentary Room</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                Flagged at reservation — this checkout will not collect any payment.
              </Typography>
              {billNo && <Typography variant="caption" sx={{ display: 'block', color: '#6a1b9a', fontWeight: 700, mt: 0.25 }}>Bill No: {billNo}</Typography>}
              <Typography variant="caption" sx={{ display: 'block', mt: 0.75, fontStyle: 'italic', color: 'text.secondary' }}>
                Reason: {booking?.complimentaryRemark || '—'}
              </Typography>
            </Box>
          </Stack>
          <Button variant="contained" fullWidth disabled={saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={handleAutoComplimentaryConfirm}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 800,
              background: 'linear-gradient(135deg, #6a1b9a 0%, #8e24aa 100%)', boxShadow: '0 4px 10px rgba(106,27,154,0.3)' }}>
            {saving ? 'Processing…' : 'Confirm & Print Complimentary Bill'}
          </Button>
        </Box>
      ) : (
        <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(0,105,92,0.04)', border: '1px solid rgba(0,105,92,0.18)' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#00695c' }}>Final Bill</Typography>
              <Typography variant="caption" color="text.secondary">Print bill with all charges before collecting payment</Typography>
              {billNo && <Typography variant="caption" sx={{ display: 'block', color: '#00695c', fontWeight: 700, mt: 0.25 }}>Bill No: {billNo}</Typography>}
              <FormControlLabel
                sx={{ m: 0, mt: 0.5 }}
                control={<Checkbox size="small" checked={printTwoCopies} onChange={(e) => setPrintTwoCopies(e.target.checked)} />}
                label={<Typography variant="caption" color="text.secondary" fontWeight={600}>Print 2 copies</Typography>}
              />
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
              {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — "Complimentary Room" flips this
                  bill's own payment status, a content edit, not a print action — hidden here for a
                  non-Company-Admin reprinting an already-printed bill. */}
              {whiteBillEnabled && !lockedForManagerPostPrint && (
                <Button variant="outlined" size="small" startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={handleWhiteBillClick}
                  sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, fontSize: 12,
                    borderColor: '#6a1b9a', color: '#6a1b9a', '&:hover': { bgcolor: 'rgba(106,27,154,0.06)', borderColor: '#6a1b9a' } }}>
                  Complimentary Room
                </Button>
              )}
              <Button variant="contained" size="small" startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={async () => {
                  // Draw the bill number right here — the first real "generate a bill" action for
                  // this checkout — not on dialog-open (brain.md §27.5).
                  const no = await ensureBillNo();
                  if (!no) return;
                  openPrintWindow(false, false, no);
                  // Print here is a raw window.open()/w.print() with no completion callback
                  // (unlike restaurant's BillReceiptDialog), so click intent is the trigger —
                  // see brain.md §27.
                  onFinalBillPrinted?.({
                    billNo: no,
                    itemCheckSubmitted,
                    discType: appliedDiscount?.type || 'percent',
                    discValue: appliedDiscount?.value || 0,
                    method,
                    notes,
                    includeFood,
                    includeBar,
                    includeBanquet,
                    includeOtherServices,
                    planSeparate,
                  });
                }}
                sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, fontSize: 12,
                  background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', boxShadow: '0 4px 10px rgba(0,105,92,0.3)' }}>
                {lockedForManagerPostPrint ? 'Reprint Final Bill' : 'Print Final Bill'}
              </Button>
            </Stack>
          </Stack>
        </Box>
      )}

      {/* Print Excluded Bills (2026-08-16) — a "Show in bill" section switched off on the Bill
          Review step is excluded from THIS checkout (unchanged — nothing here touches that), but
          its own original bill can still be reprinted right from this panel instead of staff
          having to go find it in Restaurant Billing Register / Other Services / Banquet Invoice. */}
      {(() => {
        const excludedSections = [
          foodBills.length > 0 && !includeFood && {
            key: 'food', label: 'Restaurant Food Bill', count: foodBills.length, amount: foodTotal, color: '#2e7d32',
          },
          barBills.length > 0 && !includeBar && {
            key: 'bar', label: 'Restaurant Bar Bill', count: barBills.length, amount: barTotal, color: '#7C3AED',
          },
          dueOtherServiceBills.length > 0 && !includeOtherServices && {
            key: 'other', label: 'Other Services Bill', count: dueOtherServiceBills.length,
            // Real payable total per bill (subtotal + GST) — dueBillsSubtotal above is pre-tax,
            // used for the checkout's own taxable-value math, not the guest-facing bill amount.
            amount: dueOtherServiceBills.reduce((s, tx) => s + (Number(tx.totalAmount) || Number(tx.subtotal) || 0), 0),
            color: '#6a1b9a',
          },
          banquetBills.length > 0 && !includeBanquet && {
            key: 'banquet', label: 'Banquet Function Bill', count: banquetBills.length, amount: banquetTotal, color: '#1565c0',
          },
        ].filter(Boolean);

        if (!excludedSections.length) return null;

        const anyPrinting = excludedPrinting || otherServicesPrinting || !!banquetPrintingId;

        return (
          <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(0,0,0,0.02)', border: '1px dashed rgba(0,0,0,0.16)' }}>
            <Typography sx={{ fontSize: 11, fontWeight: 800, color: 'text.secondary', letterSpacing: 0.5, textTransform: 'uppercase', mb: 0.5 }}>
              Print Excluded Bills
            </Typography>
            <Typography sx={{ fontSize: 11, color: 'text.secondary', mb: 1.5 }}>
              These sections are switched off on Bill Review — not part of this checkout. Print them separately here, or turn the switch back on to include them.
            </Typography>
            <Stack spacing={1}>
              {excludedSections.map((sec) => (
                <Stack key={sec.key} direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}
                  sx={{ p: 1.25, borderRadius: 2, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                  <Box>
                    <Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>{sec.label}</Typography>
                    <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                      {sec.count} bill{sec.count > 1 ? 's' : ''} · {fmt(sec.amount)}
                    </Typography>
                  </Box>
                  <Button size="small" variant="outlined"
                    startIcon={
                      (sec.key === 'other' && otherServicesPrinting) || (sec.key === 'banquet' && banquetPrintingId)
                        ? <CircularProgress size={13} sx={{ color: sec.color }} />
                        : <LocalPrintshopRoundedIcon sx={{ fontSize: 15 }} />
                    }
                    disabled={anyPrinting}
                    onClick={() => {
                      if (sec.key === 'food' || sec.key === 'bar') setExcludedPrintCategory(sec.key);
                      else if (sec.key === 'other') printExcludedOtherServiceBills(dueOtherServiceBills);
                      else if (sec.key === 'banquet') printExcludedBanquetBills(banquetBills);
                    }}
                    sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, fontSize: 11.5,
                      borderColor: sec.color, color: sec.color, '&:hover': { borderColor: sec.color, bgcolor: alpha(sec.color, 0.06) } }}>
                    Print
                  </Button>
                </Stack>
              ))}
            </Stack>
          </Box>
        );
      })()}
    </Stack>
  );

  const renderPayment = () => (
    <Stack spacing={2.5}>
      {/* Bill summary card */}
      <Box sx={{ p: 2, borderRadius: 2.5, background: 'linear-gradient(135deg, rgba(0,105,92,0.07) 0%, rgba(0,137,123,0.05) 100%)', border: '1px solid rgba(0,105,92,0.15)' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Typography variant="subtitle2" fontWeight={700}>Bill Summary</Typography>
          {billNo && <Chip label={billNo} size="small" sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(0,105,92,0.12)', color: '#00695c' }} />}
        </Stack>
        <Stack spacing={0.75}>
          <BillRow label="Accommodation" value={fmt(subtotal)} />
          {discountAmount > 0 && <BillRow label="Discount" value={`−${fmt(discountAmount)}`} highlight />}
          {accomCgst5 > 0 && (
            <>
              <BillRow label="CGST @ 2.5%" value={fmt(accomCgst5)} />
              <BillRow label="SGST @ 2.5%" value={fmt(accomCgst5)} />
            </>
          )}
          {accomCgst18 > 0 && (
            <>
              <BillRow label="CGST @ 9%" value={fmt(accomCgst18)} />
              <BillRow label="SGST @ 9%" value={fmt(accomCgst18)} />
            </>
          )}
          {includeOtherServices && otherServicesTotal > 0 && (
            <>
              <Divider sx={{ my: 0.25 }} />
              {otherServices.filter((s) => Number(s.amount) > 0).map((s, i) => (
                <BillRow key={`legacy-${i}`} label={s.serviceName || s.description || 'Service'} value={fmt(Number(s.amount))} />
              ))}
              {dueOtherServiceBills.map((tx) => (
                <BillRow key={tx._id}
                  label={`${tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'} · ${tx.billNo || tx.invoiceNumber}`}
                  value={fmt(Number(tx.subtotal))} />
              ))}
              {svc5Total > 0 && <BillRow label="CGST on Services @ 2.5%" value={fmt(svcCgst5)} />}
              {svc5Total > 0 && <BillRow label="SGST on Services @ 2.5%" value={fmt(svcCgst5)} />}
              {svc18Total > 0 && <BillRow label="CGST on Services @ 9%" value={fmt(svcCgst18)} />}
              {svc18Total > 0 && <BillRow label="SGST on Services @ 9%" value={fmt(svcCgst18)} />}
              {dueBillsCgst > 0 && <BillRow label="CGST on Services (Due Bills)" value={fmt(dueBillsCgst)} />}
              {dueBillsSgst > 0 && <BillRow label="SGST on Services (Due Bills)" value={fmt(dueBillsSgst)} />}
            </>
          )}
          {(includeFood && foodTotal > 0) || (includeBar && barTotal > 0) || (includeBanquet && banquetTotal > 0) ? (
            <>
              <Divider sx={{ my: 0.25 }} />
              {includeFood && foodTotal > 0 && <BillRow label="Restaurant (Food)" value={fmt(foodTotal)} />}
              {includeBar && barTotal > 0 && <BillRow label="Restaurant (Bar)" value={fmt(barTotal)} />}
              {includeBanquet && banquetTotal > 0 && <BillRow label="Banquet Functions" value={fmt(banquetTotal)} />}
            </>
          ) : null}
          {roundOffValue !== 0 && (
            <BillRow
              label={`Round Off (${roundOffValue > 0 ? '+' : ''}${roundOffValue.toFixed(2)})`}
              value={fmt(roundOffValue)} />
          )}
          <Divider sx={{ my: 0.5 }} />
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle1" fontWeight={800}>Grand Total</Typography>
            <Typography variant="h4" fontWeight={900} sx={{ color: '#00695c' }}>{fmt(finalTotal)}</Typography>
          </Stack>
          {advancePaid > 0 && <BillRow label="Advance Paid" value={`−${fmt(advancePaid)}`} highlight />}
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle2" fontWeight={700}>Balance Due</Typography>
            <Typography variant="h4" fontWeight={800} sx={{ color: '#00695c' }}>{fmt(balanceDue)}</Typography>
          </Stack>
        </Stack>
      </Box>

      {/* BTC warning */}
      {!isSplit && isBtcMode && !canConfirm && (
        <Alert severity="warning" icon={<ScheduleRoundedIcon />}
          action={!lockedForManagerPostPrint && <Button size="small" color="warning" onClick={() => setStep(2)}>Add Details</Button>}
          sx={{ borderRadius: 2.5 }}>
          Company name or phone is required for BTC (Pay Later).
        </Alert>
      )}
      {!isSplit && isBtcMode && canConfirm && (
        <Alert severity="info" icon={<ScheduleRoundedIcon />} sx={{ borderRadius: 2.5 }}>
          This bill will be marked as <strong>Settlement Pending</strong>. Room is cleared now; payment collected later.
        </Alert>
      )}

      {/* Payment method — hidden in split mode */}
      {!isSplit && (
        <Box>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Payment Method</Typography>
          <Grid container spacing={1}>
            {PAYMENT_METHODS.map((pm) => {
              const Icon = pm.icon;
              const sel  = method === pm.id;
              return (
                <Grid key={pm.id} size={{ xs: 6 }}>
                  <Box onClick={() => setMethod(pm.id)} sx={{
                    p: 1.5, borderRadius: 2.5, cursor: 'pointer',
                    border: `2px solid ${sel ? pm.color : 'rgba(148,163,184,0.22)'}`,
                    bgcolor: sel ? `${pm.color}12` : 'transparent',
                    display: 'flex', alignItems: 'center', gap: 1.5, transition: 'all 0.15s',
                    '&:hover': { borderColor: pm.color, bgcolor: `${pm.color}08` },
                  }}>
                    <Icon sx={{ color: sel ? pm.color : '#94a3b8', fontSize: 22 }} />
                    <Typography variant="subtitle2" fontWeight={700} sx={{ color: sel ? pm.color : '#475569', flex: 1 }}>
                      {pm.label}
                    </Typography>
                    {sel && <CheckCircleRoundedIcon sx={{ fontSize: 17, color: pm.color }} />}
                  </Box>
                </Grid>
              );
            })}
          </Grid>
        </Box>
      )}

      {/* Payment Date — hidden for BTC (Pay Later), nothing is actually collected yet */}
      {!isBtcMode && (
        <TextField size="small" fullWidth type="date" label="Payment Date" value={paymentDate}
          onChange={(e) => { if (!printConfig?.lockPaymentDate) setPaymentDate(e.target.value); }}
          InputLabelProps={{ shrink: true }}
          InputProps={{ readOnly: !!printConfig?.lockPaymentDate }}
          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5, ...(printConfig?.lockPaymentDate && { bgcolor: 'grey.100' }) } }} />
      )}

      {/* Split Payment toggle */}
      <Stack direction="row" justifyContent="space-between" alignItems="center"
        sx={{ p: 1.5, borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.2)' }}>
        <Box>
          <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
          <Typography variant="caption" color="text.secondary">Collect from multiple methods</Typography>
        </Box>
        <Switch checked={isSplit} onChange={(e) => setIsSplit(e.target.checked)} color="warning" />
      </Stack>

      {/* Split rows */}
      {isSplit && (
        <Stack spacing={1.5}>
          {splitPayments.map((sp, idx) => (
            <Stack key={idx} spacing={1}>
              <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
                <ToggleButtonGroup size="small" exclusive value={sp.method}
                  onChange={(_, val) => { if (val) updateSplit(idx, 'method', val); }}
                  sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                    border: '1px solid rgba(148,163,184,0.28) !important', px: 1.5, fontWeight: 600, fontSize: 12 } }}>
                  <ToggleButton value="cash">Cash</ToggleButton>
                  <ToggleButton value="card">Card</ToggleButton>
                  <ToggleButton value="upi">UPI</ToggleButton>
                  <ToggleButton value="banktransfer">Bank Transfer</ToggleButton>
                  {/* BTC/HO Advance as split legs (2026-08-11) — same "part collected now, part
                      deferred" idiom Restaurant's split payment already supports. */}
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
            </Stack>
          ))}
          <Button size="small" variant="outlined"
            onClick={() => setSplitPayments((prev) => [...prev, { method: 'cash', amount: '' }])}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, alignSelf: 'flex-start' }}>
            + Add Split
          </Button>
          {hasSplitBtcLeg && !(btcCompany.trim() !== '' || btcPhone.trim() !== '') && (
            <Alert severity="warning" icon={<ScheduleRoundedIcon />}
              action={!lockedForManagerPostPrint && <Button size="small" color="warning" onClick={() => setStep(2)}>Add Details</Button>}
              sx={{ borderRadius: 2.5 }}>
              Company name or phone is required for the BTC split leg.
            </Alert>
          )}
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

      {/* Cash fields */}
      {!isSplit && method === 'cash' && (
        <Stack spacing={1.5}>
          <TextField size="small" fullWidth label="Cash Received" type="number"
            value={cashReceived} onChange={(e) => setCashReceived(e.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start"><CurrencyRupeeRoundedIcon sx={{ fontSize: 18 }} /></InputAdornment> }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {[balanceDue, Math.ceil(balanceDue / 100) * 100, Math.ceil(balanceDue / 500) * 500, Math.ceil(balanceDue / 1000) * 1000]
              .filter((v, i, a) => a.indexOf(v) === i && v >= balanceDue)
              .map((amt) => (
                <Chip key={amt} size="small" label={`₹${amt}`} clickable onClick={() => setCashReceived(String(amt))}
                  sx={{ fontWeight: 600, bgcolor: parseFloat(cashReceived) === amt ? 'rgba(0,105,92,0.12)' : 'rgba(148,163,184,0.1)', color: parseFloat(cashReceived) === amt ? '#00695c' : '#475569' }} />
              ))}
          </Stack>
          {cashReceived && (
            <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: cashChange >= 0 ? 'rgba(22,163,74,0.07)' : 'rgba(220,38,38,0.07)', border: `1px solid ${cashChange >= 0 ? 'rgba(22,163,74,0.22)' : 'rgba(220,38,38,0.22)'}` }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle2" sx={{ color: cashChange >= 0 ? '#16a34a' : '#ef4444' }}>
                  {cashChange >= 0 ? 'Change to Return' : 'Remaining'}
                </Typography>
                <Typography variant="h4" fontWeight={800} sx={{ color: cashChange >= 0 ? '#16a34a' : '#ef4444' }}>
                  ₹{Math.abs(cashChange).toFixed(2)}
                </Typography>
              </Stack>
            </Box>
          )}
        </Stack>
      )}

      {/* BTC extra fields */}
      {isBtcMode && (
        <Stack spacing={1.5}>
          <CompanyAutocompleteField size="small" fullWidth label="Company Name *" value={btcCompany}
            companies={companies}
            restrictToMaster={!!printConfig?.enforceCompanyMaster}
            onChange={(e) => setBtcCompany(e.target.value)}
            onSelectCompany={(c) => setBtcCompany(c.name || '')}
            error={!btcCompany.trim() && !btcPhone.trim()}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          <TextField size="small" fullWidth label="Contact Phone" value={btcPhone}
            onChange={(e) => setBtcPhone(e.target.value)}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
        </Stack>
      )}

      {/* Bank Transfer extra fields */}
      {isBankTransferMode && (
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
      {isUpiMode && (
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
      {isCardMode && (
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

      {error && <Alert severity="error" sx={{ borderRadius: 2.5 }}>{error}</Alert>}
    </Stack>
  );

  // ── Action bar per step ────────────────────────────────────────────────────
  const renderActions = () => {
    // Manager exception (2026-09-21, agent.md) — reopened straight onto step 0 from step 2's own
    // "Edit Discount / Services" button below; jumps directly back to step 2, deliberately
    // skipping Item Check (step 1) since itemCheckSubmitted is already true and nothing there
    // needs (or safely allows) re-touching.
    if (step === 0 && managerLockedEditException) return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" onClick={onClose} sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 80 }}>Close</Button>
        <Button variant="contained" fullWidth endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep(2)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 800,
            background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', boxShadow: '0 4px 14px rgba(0,105,92,0.3)' }}>
          Done — Back to Bill
        </Button>
      </Stack>
    );

    if (step === 0) return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" onClick={onClose} sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 80 }}>Cancel</Button>
        <Button variant="contained" fullWidth endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep(1)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 800,
            background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', boxShadow: '0 4px 14px rgba(0,105,92,0.3)' }}>
          Next — Item Check
        </Button>
      </Stack>
    );

    if (step === 1) return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(0)} disabled={itemCheckBusy}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 90 }}>Back</Button>
        <Button variant="contained" fullWidth endIcon={itemCheckBusy ? <CircularProgress size={16} color="inherit" /> : <ArrowForwardRoundedIcon />}
          onClick={handleItemCheckNext} disabled={itemCheckBusy}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 800,
            background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', boxShadow: '0 4px 14px rgba(0,105,92,0.3)' }}>
          {itemCheckBusy ? 'Saving…' : 'Next — Final Bill'}
        </Button>
      </Stack>
    );

    // Complimentary Room (pre-flagged) skips the Payment step entirely — the body's own
    // "Confirm & Print Complimentary Bill" button handles checkout, so "Next — Payment" would be
    // misleading (there's nothing to pay) and is deliberately not offered here.
    if (step === 2 && autoComplimentary) return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(1)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 90 }}>Back</Button>
      </Stack>
    );

    // Post-Print Bill Lockdown (2026-09-11, agent.md) — "Reprint Final Bill" resumes straight to
    // this step for a non-Company-Admin; no Back (into Item Check) and no Next (into Payment) —
    // the Print button inside the step body above is the only thing that should work here.
    // Manager exception (2026-09-21) adds one more escape hatch straight to Bill Review (step 0)
    // for Discount/Include-toggle edits only — see managerLockedEditException's own comment above.
    if (step === 2 && lockedForManagerPostPrint) return (
      <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
        {managerLockedEditException && (
          <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(0)}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700 }}>Edit Discount / Services</Button>
        )}
        <Button variant="outlined" onClick={onClose}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 90 }}>Close</Button>
      </Stack>
    );

    if (step === 2) return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(1)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 90 }}>Back</Button>
        <Button variant="contained" fullWidth endIcon={<ArrowForwardRoundedIcon />} onClick={() => setStep(3)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 800,
            background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)', boxShadow: '0 4px 14px rgba(0,105,92,0.3)' }}>
          Next — Payment
        </Button>
      </Stack>
    );

    // Post-Print Bill Lockdown (2026-09-11, agent.md) — Payment step: a non-Company-Admin can
    // still complete payment normally, but Back is removed so they can't return to Final Bill
    // (Item Check/rate/discount/etc.) and change what was already printed and billed.
    return (
      <Stack direction="row" spacing={1.5}>
        {!lockedForManagerPostPrint && (
          <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(2)}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 100 }}>Back</Button>
        )}
        {done ? (
          <Alert severity="success" icon={<CheckCircleRoundedIcon />} sx={{ borderRadius: 2.5, flex: 1 }}>
            {isBtcMode ? 'BTC bill saved! Settlement pending.' : 'Payment confirmed! Printing receipt…'}
          </Alert>
        ) : isBtcMode ? (
          <Button variant="contained" fullWidth disabled={!canConfirm || saving}
            onClick={handleConfirm} startIcon={<ScheduleRoundedIcon />}
            sx={{ borderRadius: 2.5, py: 1.5, fontWeight: 800, fontSize: 15, textTransform: 'none',
              background: canConfirm && !saving ? 'linear-gradient(135deg, #f7931a 0%, #e07b10 100%)' : undefined,
              boxShadow: canConfirm && !saving ? '0 6px 20px rgba(247,147,26,0.35)' : 'none' }}>
            BTC — Pay Later · {fmt(balanceDue)}
          </Button>
        ) : (
          <Button variant="contained" fullWidth disabled={!canConfirm || saving}
            onClick={handleConfirm} startIcon={<PaymentRoundedIcon />}
            sx={{ borderRadius: 2.5, py: 1.5, fontWeight: 800, fontSize: 15, textTransform: 'none',
              background: canConfirm && !saving ? 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' : undefined,
              boxShadow: canConfirm && !saving ? '0 6px 20px rgba(0,105,92,0.3)' : 'none' }}>
            {saving ? 'Processing…' : `Confirm Payment · ${fmt(balanceDue)}`}
          </Button>
        )}
      </Stack>
    );
  };

  return (
    <>
      <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 4, maxHeight: '95vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' } }}>

        {/* Header */}
        <Box sx={{ px: 3, py: 2.5, background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)',
                   flexShrink: 0, display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ width: 44, height: 44, borderRadius: 3, flexShrink: 0, bgcolor: 'rgba(255,255,255,0.14)', display: 'grid', placeItems: 'center' }}>
            <ReceiptLongRoundedIcon sx={{ color: '#fff', fontSize: 24 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
              Make Bill — Room {room.roomNumber}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.25 }}>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>
                {booking.guestName} · {nights} Night{nights > 1 ? 's' : ''}
              </Typography>
              {billNo && <Chip label={`Bill: ${billNo}`} size="small" sx={{ height: 18, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.18)', color: '#fff' }} />}
            </Stack>
          </Box>
          <IconButton onClick={onClose} disabled={saving} size="small"
            sx={{ color: 'rgba(255,255,255,0.7)', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Stepper */}
        <Box sx={{ px: 3, py: 1.5, bgcolor: '#f8fafc', borderBottom: '1px solid rgba(148,163,184,0.15)', flexShrink: 0 }}>
          <Stepper activeStep={step} alternativeLabel>
            {STEPS.map((label) => (
              <Step key={label}><StepLabel>{label}</StepLabel></Step>
            ))}
          </Stepper>
        </Box>

        {/* Content */}
        <DialogContent ref={contentRef} sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
          {step === 0 && renderBillReview()}
          {step === 1 && renderItemCheck()}
          {step === 2 && renderFinalBill()}
          {step === 3 && renderPayment()}
        </DialogContent>

        {/* Action bar */}
        <Box sx={{ px: 2.5, pb: 2.5, pt: 1.5, bgcolor: '#f8fafc', borderTop: '1px solid rgba(148,163,184,0.15)', flexShrink: 0 }}>
          {renderActions()}
        </Box>
      </Dialog>

      {/* BTC Confirmation Dialog */}
      <Dialog open={btcConfOpen} onClose={() => setBtcConfOpen(false)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.12)', display: 'grid', placeItems: 'center' }}>
              <ScheduleRoundedIcon sx={{ color: '#f7931a' }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800}>Confirm BTC Payment</Typography>
              <Typography variant="caption" color="text.secondary">Bill will be settled later</Typography>
            </Box>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 0 }}>
          <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.06)', border: '1px solid rgba(247,147,26,0.2)', mb: 1.5 }}>
            <Stack spacing={0.5}>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">Amount</Typography>
                <Typography variant="body2" fontWeight={800} sx={{ color: '#f7931a' }}>{fmt(balanceDue)}</Typography>
              </Stack>
              {btcCompany && (
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">Company</Typography>
                  <Typography variant="body2" fontWeight={600}>{btcCompany}</Typography>
                </Stack>
              )}
              {btcPhone && (
                <Stack direction="row" justifyContent="space-between">
                  <Typography variant="body2" color="text.secondary">Phone</Typography>
                  <Typography variant="body2" fontWeight={600}>{btcPhone}</Typography>
                </Stack>
              )}
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">Guest</Typography>
                <Typography variant="body2" fontWeight={600}>{booking?.guestName}</Typography>
              </Stack>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">Room</Typography>
                <Typography variant="body2" fontWeight={600}>{room?.roomNumber}</Typography>
              </Stack>
            </Stack>
          </Box>
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            Room will be cleared now. This amount must be collected from the company later.
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" onClick={() => setBtcConfOpen(false)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}>Cancel</Button>
          <Button variant="contained" onClick={() => { setBtcConfOpen(false); doSettle(); }}
            disabled={saving}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1, bgcolor: '#f7931a', '&:hover': { bgcolor: '#e07b10' } }}>
            {saving ? 'Processing…' : 'Confirm — Pay Later'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Complimentary Room — mandatory reason, no payment collected (manual/ad-hoc path — the
          booking wasn't pre-flagged Complimentary at reservation time; see autoComplimentary
          above for the pre-flagged path, which skips this dialog entirely). */}
      <Dialog open={whiteBillRemarkOpen} onClose={() => setWhiteBillRemarkOpen(false)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(106,27,154,0.12)', display: 'grid', placeItems: 'center' }}>
              <LocalPrintshopRoundedIcon sx={{ color: '#6a1b9a' }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800}>Complimentary Room</Typography>
              <Typography variant="caption" color="text.secondary">Reason required — no payment will be collected</Typography>
            </Box>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 0 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for Complimentary Room *</Typography>
          <TextField
            fullWidth
            multiline
            minRows={2}
            autoFocus
            placeholder="e.g. VIP guest, familiarization visit, staff room…"
            value={whiteBillRemark}
            onChange={(e) => setWhiteBillRemark(e.target.value)}
            sx={{ mt: 0.75, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" onClick={() => setWhiteBillRemarkOpen(false)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}>Cancel</Button>
          <Button variant="contained" onClick={handleConfirmWhiteBillRemark}
            disabled={saving || !whiteBillRemark.trim()}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1, bgcolor: '#6a1b9a', '&:hover': { bgcolor: '#4a148c' } }}>
            {saving ? 'Processing…' : 'Confirm & Print Complimentary Bill'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Print Excluded Bills — Thermal/A4 choice (2026-08-16). Restaurant Food/Bar only; Other
          Services/Banquet print straight to A4 from their own "Print" buttons (renderFinalBill),
          matching how they already print from their home dialogs everywhere else in this app. */}
      <PrintAllSplitBillsDialog
        open={!!excludedPrintCategory}
        onClose={() => setExcludedPrintCategory(null)}
        pendingBills={
          (excludedPrintCategory === 'food' ? foodBills : excludedPrintCategory === 'bar' ? barBills : [])
            .map((tx, i) => ({ index: i, label: tx.billNo || tx.invoiceNumber || `Bill ${i + 1}`, amount: roomAmt(tx) }))
        }
        onConfirm={(format) => printExcludedRestaurantBills(excludedPrintCategory === 'food' ? foodBills : barBills, format)}
        printing={excludedPrinting}
      />
    </>
  );
}
