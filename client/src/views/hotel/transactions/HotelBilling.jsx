import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from '../../../store';
import { fetchHotelTransactions, fetchWalkInTransactions, fetchBookingTypes, fetchBookings, settleHotelTransactionEntry, settleOtherServicesEntry, settleOtherServiceBillEntry, patchTransactionGuestInfoEntry, patchTransactionFullBillEntry, patchWalkInGuestInfoEntry, patchWalkInFullBillEntry, retagWalkInRoomEntry, voidHotelTransactionEntry, voidWalkInTransactionEntry, generateHotelEinvoiceEntry, cancelHotelEinvoiceEntry, generateWalkInEinvoiceEntry, cancelWalkInEinvoiceEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import { normalizeRole, hasPermission } from '../../../utils/accessControl';
import { getCachedEinvoiceCreds, setCachedEinvoiceCreds, clearCachedEinvoiceCreds } from '../../../utils/einvoiceGate';
import EinvoiceCredentialGateDialog from '../../../ui-component/EinvoiceCredentialGateDialog';
import EditLogDialog from '../../../ui-component/EditLogDialog';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { toWords, printRoomCheckoutBillHtml } from './HotelBillingDialog';
import HotelRoomBookingDialog from './HotelRoomBookingDialog';
import { buildReceiptHtml as buildWalkInReceiptHtml, UPI_APPS, computeWalkInBillTotals } from './HotelWalkInServicesDialog';
import * as hotelApi from '../../../api/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import { formatINR, formatINRPlain, formatINRDecimal, formatINRPlainDecimal } from '../../../utils/currency';
import { resolveGstRate, gstRateEachSide } from '../../../utils/hotelGst';
import { EINVOICE_FILTER_OPTIONS, matchesEinvoiceFilter } from '../../../utils/einvoiceFilter';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import GstinField from '../../../ui-component/GstinField';

import AccountBalanceRoundedIcon  from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import BusinessCenterRoundedIcon  from '@mui/icons-material/BusinessCenterRounded';
import CalendarMonthRoundedIcon   from '@mui/icons-material/CalendarMonthRounded';
import CheckCircleRoundedIcon     from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon           from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon      from '@mui/icons-material/CreditCardRounded';
import CancelRoundedIcon          from '@mui/icons-material/CancelRounded';
import TaskAltRoundedIcon         from '@mui/icons-material/TaskAltRounded';
import HighlightOffRoundedIcon    from '@mui/icons-material/HighlightOffRounded';
import DriveFileRenameOutlineRoundedIcon from '@mui/icons-material/DriveFileRenameOutlineRounded';
import MoreVertRoundedIcon        from '@mui/icons-material/MoreVertRounded';
import EditNoteRoundedIcon        from '@mui/icons-material/EditNoteRounded';
import ExpandLessRoundedIcon      from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon      from '@mui/icons-material/ExpandMoreRounded';
import FilterAltOffRoundedIcon    from '@mui/icons-material/FilterAltOffRounded';
import TuneRoundedIcon            from '@mui/icons-material/TuneRounded';
import HistoryRoundedIcon         from '@mui/icons-material/HistoryRounded';
import HotelRoundedIcon           from '@mui/icons-material/HotelRounded';
import LocalAtmRoundedIcon        from '@mui/icons-material/LocalAtmRounded';
import LocalPrintshopRoundedIcon  from '@mui/icons-material/LocalPrintshopRounded';
import MiscellaneousServicesRoundedIcon from '@mui/icons-material/MiscellaneousServicesRounded';
import PaymentRoundedIcon         from '@mui/icons-material/PaymentRounded';
import PersonRoundedIcon          from '@mui/icons-material/PersonRounded';
import QrCodeRoundedIcon          from '@mui/icons-material/QrCodeRounded';
import ReceiptLongRoundedIcon     from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon         from '@mui/icons-material/RefreshRounded';
import ScheduleRoundedIcon        from '@mui/icons-material/ScheduleRounded';
import SearchRoundedIcon          from '@mui/icons-material/SearchRounded';

import Alert            from '@mui/material/Alert';
import Autocomplete     from '@mui/material/Autocomplete';
import Collapse         from '@mui/material/Collapse';
import Box              from '@mui/material/Box';
import Button           from '@mui/material/Button';
import Checkbox         from '@mui/material/Checkbox';
import Chip             from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog           from '@mui/material/Dialog';
import DialogActions    from '@mui/material/DialogActions';
import DialogContent    from '@mui/material/DialogContent';
import DialogTitle      from '@mui/material/DialogTitle';
import Divider          from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton       from '@mui/material/IconButton';
import InputAdornment   from '@mui/material/InputAdornment';
import Menu             from '@mui/material/Menu';
import MenuItem         from '@mui/material/MenuItem';
import Paper            from '@mui/material/Paper';
import Stack            from '@mui/material/Stack';
import Switch           from '@mui/material/Switch';
import Table            from '@mui/material/Table';
import TableBody        from '@mui/material/TableBody';
import TableCell        from '@mui/material/TableCell';
import TableContainer   from '@mui/material/TableContainer';
import TableHead        from '@mui/material/TableHead';
import TablePagination  from '@mui/material/TablePagination';
import TableRow         from '@mui/material/TableRow';
import TextField        from '@mui/material/TextField';
import ToggleButton      from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip          from '@mui/material/Tooltip';
import Typography       from '@mui/material/Typography';
import Grid             from '@mui/system/Grid';

// ─── Constants ────────────────────────────────────────────────────────────────

const fmtDate = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

// Bill Date edit (2026-08-12) — YYYY-MM-DD in the browser's local calendar day, for pre-filling
// the date picker. Distinct from fmtDate()'s DD/MM/YYYY display format above.
const toLocalISODate = (d) => new Date(d).toLocaleDateString('en-CA');

// Bill Date display (2026-08-13, agent.md) — the register's "Date" column, CSV export, sort, and
// date-range filter, plus reprints, must all show/use the editable businessDate (falls back to
// paidAt/createdAt for bills predating the field), so a Bill Date correction is actually visible
// everywhere staff look for it, not just stored invisibly. businessDate is a YYYY-MM-DD string
// (no time-of-day) — only ever used for the DATE portion.
const billDateOf = (tx) => (tx.businessDate ? `${tx.businessDate}T00:00:00` : (tx.paidAt || tx.createdAt));

const rupee = (n) => (n != null && Number(n) > 0)
  ? `₹${Math.round(Number(n)).toLocaleString('en-IN')}`
  : '—';

// Point 22, Option B (2026-09-26, user-approved) — a "Printed – Payment Pending" row shows staff a
// bill was printed before it was actually settled, WITHOUT counting it as real revenue anywhere
// (totals/exports/Tally/Day End all still read only from settled transactions/walkIns — untouched
// by this). A booking qualifies once markHotelBillPrinted has set billDraft.savedAt and it hasn't
// been settled yet (status flips to checkedOut + billDraft cleared only at actual settlement, see
// settleHotelBill/mergeBills in hotelBillingController.js). Suppressed for a booking mid-merge
// (primary or secondary) — billDraft belongs to the single-room dialog only; markHotelMergeBillPrinted
// deliberately never touches it, so a stale pre-merge billDraft would otherwise produce a wrong
// duplicate row alongside the real merge-in-progress state.
function isBookingMergeInProgress(booking, allBookings) {
  if (booking.mergeBillSession?.billNo) return true;
  const selfId = String(booking._id);
  return (allBookings || []).some((o) =>
    String(o._id) !== selfId
    && o.mergeBillSession?.billNo
    && Array.isArray(o.mergeBillSession?.selectedIds)
    && o.mergeBillSession.selectedIds.some((id) => String(id) === selfId)
  );
}

// Rough expected total for a still-unsettled printed bill — same ratePeriods-based accrual pattern
// DayEndReport.jsx's accrualEntries uses for an occupied booking (client/src/views/hotel/reports/
// DayEndReport.jsx:718-760), simplified: display-only estimate, not the GST-exact figure the real
// settle flow will compute. Extra Bed included (qty×rate×nights, not itself discounted — matches
// HotelEditBookingDialog.jsx's own extraBedAmountFor()).
function approxPendingBillTotal(booking) {
  let total = 0;
  if (booking.ratePeriods?.length) {
    booking.ratePeriods.forEach((p) => {
      const nights = Math.max(1, Number(p.nights) || 1);
      const discFactor = 1 - (Number(p.discount) || 0) / 100;
      // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discFactor above.
      const planDiscFactor = 1 - (Number(p.planDiscount) || 0) / 100;
      const roomRate = Number(p.roomRate) || 0;
      const planCharge = Number(p.planCharge) || 0;
      const extraBed = p.extraBedEnabled ? (Number(p.extraBedAmount) || 0) : 0;
      const base = roomRate * nights * discFactor + planCharge * nights * planDiscFactor + extraBed;
      const gstPct = gstRateEachSide(roomRate + planCharge) / 100;
      total += base * (1 + 2 * gstPct);
    });
  } else {
    const arrival = booking.arrivalDate ? String(booking.arrivalDate).slice(0, 10) : null;
    const departure = booking.departureDate ? String(booking.departureDate).slice(0, 10) : arrival;
    const nights = arrival
      ? Math.max(1, Math.round((new Date(`${departure}T00:00:00`) - new Date(`${arrival}T00:00:00`)) / 86400000))
      : 1;
    [booking.room, ...(booking.linkedRooms || [])].filter(Boolean).forEach((room) => {
      const rate = Number(room.rate) || 0;
      const gstPct = gstRateEachSide(rate) / 100;
      total += rate * nights * (1 + 2 * gstPct);
    });
  }
  return total;
}

// Nights, same ratePeriods-first / arrival-departure-fallback pattern as approxPendingBillTotal
// above, for the pending row's own Nights column.
function nightsOfPendingBooking(booking) {
  if (booking.ratePeriods?.length) {
    return booking.ratePeriods.reduce((s, p) => s + Math.max(1, Number(p.nights) || 1), 0);
  }
  const arrival = booking.arrivalDate ? String(booking.arrivalDate).slice(0, 10) : null;
  const departure = booking.departureDate ? String(booking.departureDate).slice(0, 10) : arrival;
  return arrival
    ? Math.max(1, Math.round((new Date(`${departure}T00:00:00`) - new Date(`${arrival}T00:00:00`)) / 86400000))
    : 1;
}

// Non-cash payment detail line for the register row (2026-07-17) — Card No./UTR, UPI Txn/App, or
// Bank Name/UTR, shown only when at least one sub-field is actually present (agent.md §8: absent,
// not zeroed). Also checks each split-payment leg (HotelTransaction/HotelWalkInTransaction's
// splitPayments[] already carry these flat per-leg fields, unlike PosTransaction's nested shape).
function paymentDetailText(tx) {
  const legLine = (method, bankName, utrId, transactionId, app, cardNo, cardUtrId) => {
    if (method === 'card' && (cardNo || cardUtrId))
      return [cardNo && `Card: ${cardNo}`, cardUtrId && `UTR: ${cardUtrId}`].filter(Boolean).join(' · ');
    if (method === 'upi' && (transactionId || app))
      return [app, transactionId && `Txn: ${transactionId}`].filter(Boolean).join(' · ');
    if (method === 'banktransfer' && (bankName || utrId))
      return [bankName, utrId && `UTR: ${utrId}`].filter(Boolean).join(' · ');
    return '';
  };
  const pm = tx.settledMethod || tx.paymentMethod;
  if (pm === 'split' && Array.isArray(tx.splitPayments)) {
    return tx.splitPayments
      .map((sp) => legLine(sp.method, sp.bankName, sp.utrId, sp.upiTransactionId, sp.upiApp, sp.cardNo, sp.cardUtrId))
      .filter(Boolean)
      .join(' | ');
  }
  return legLine(
    pm,
    tx.bankTransferDetails?.bankName, tx.bankTransferDetails?.utrId,
    tx.upiDetails?.transactionId, tx.upiDetails?.app,
    tx.cardDetails?.cardNo, tx.cardDetails?.utrId,
  );
}

// Advance's own payment reference (2026-07-19) — separate from paymentDetailText above, which
// describes the balance payment; an advance can have been collected via a different method
// entirely. Same "absent, not zeroed" convention: returns '' when nothing applies (cash advance,
// no advance at all, or a pre-existing record from before this feature).
function advanceDetailText(tx) {
  const m = tx.advancePaymentMethod;
  if (m === 'card' && (tx.advanceCardDetails?.cardNo || tx.advanceCardDetails?.utrId))
    return [tx.advanceCardDetails.cardNo && `Card: ${tx.advanceCardDetails.cardNo}`, tx.advanceCardDetails.utrId && `UTR: ${tx.advanceCardDetails.utrId}`].filter(Boolean).join(' · ');
  if (m === 'upi' && (tx.advanceUpiDetails?.transactionId || tx.advanceUpiDetails?.app))
    return [tx.advanceUpiDetails.app, tx.advanceUpiDetails.transactionId && `Txn: ${tx.advanceUpiDetails.transactionId}`].filter(Boolean).join(' · ');
  if (m === 'banktransfer' && (tx.advanceBankTransferDetails?.bankName || tx.advanceBankTransferDetails?.utrId))
    return [tx.advanceBankTransferDetails.bankName, tx.advanceBankTransferDetails.utrId && `UTR: ${tx.advanceBankTransferDetails.utrId}`].filter(Boolean).join(' · ');
  return '';
}

// A postToRoom walkIn (Other Services) bill keeps paymentMethod === "room" forever as an origin
// marker (see settleOtherServiceBill server-side) — the real method it was actually settled with
// lives in settledMethod instead. Every display/filter/total below must resolve through this,
// or a bill settled via Cash/Card keeps showing/counting as "Room" indefinitely. Safe to call on
// any row (checkout-type rows simply have no settledMethod field, so it falls through unchanged).
const effectivePaymentMethod = (tx) => tx.settledMethod || tx.paymentMethod;

// Cash/Card/UPI breakdown (2026-08-12) — mirrors Restaurant Billing Register's exact whole-bill-
// or-split-leg computation (reportController.getBillingRegister's cash/card/upi fields), computed
// client-side here since this page already has every raw field it needs (paymentMethod/
// settledMethod, totalAmount, splitPayments) without a server round trip. Uses
// effectivePaymentMethod (not raw tx.paymentMethod) so a bill originally rung up as BTC/Room and
// later actually settled in cash/card/upi counts under the real method it was collected with —
// same resolution every other payment display on this page already goes through.
function paymentSplit(tx) {
  const pm = (effectivePaymentMethod(tx) || '').toLowerCase();
  const total = Number(tx.totalAmount) || 0;
  const legs = Array.isArray(tx.splitPayments) ? tx.splitPayments : [];
  const legAmt = (method) => Number(legs.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
  return {
    cash: pm === 'cash' ? total : legAmt('cash'),
    card: pm === 'card' ? total : legAmt('card'),
    upi:  pm === 'upi'  ? total : legAmt('upi'),
  };
}

// Subtotal/CGST/SGST/Room/Restaurant/Bar/Other Services split (2026-08-23, agent.md) — resolves
// [[project_doubt_hotel_billing_report_total]] with the option the user asked for: keep Grand
// Total/Balance Due as the full guest amount (unchanged), add the category breakdown alongside it
// instead of replacing the collectible figure. Shared by both the on-screen table and the PDF/
// Excel export so the two always agree. A walk-in Other Services bill has no accommodation/
// restaurant/bar component — those come back 0 (renders as '—' via rupee()); its own totalAmount
// IS the Other Services Total.
function billBreakdown(tx) {
  const isWalkIn = tx._type === 'walkIn';
  const subtotal = isWalkIn ? (Number(tx.subtotal) || 0) - (Number(tx.discountAmount) || 0) : (Number(tx.taxableValue) || 0);
  const cgst     = Number(tx.cgstAmount) || 0;
  const sgst     = Number(tx.sgstAmount) || 0;
  return {
    subtotal, cgst, sgst,
    roomTotal:      isWalkIn ? 0 : subtotal + cgst + sgst,
    restaurantFood: isWalkIn ? 0 : (Number(tx.restaurantFoodTotal) || 0),
    restaurantBar:  isWalkIn ? 0 : (Number(tx.restaurantBarTotal)  || 0),
    otherServices:  isWalkIn ? (Number(tx.totalAmount) || 0)
      : (Number(tx.otherServicesTotal) || 0) + (Number(tx.servicesCgst) || 0) + (Number(tx.servicesSgst) || 0),
  };
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',            header: 'S.No',             align: 'center', width: 6  },
  { key: 'date',           header: 'Date',             align: 'center', width: 12 },
  { key: 'billNo',         header: 'Bill No',          align: 'left',   width: 16 },
  { key: 'type',           header: 'Type',             align: 'left',   width: 15 },
  { key: 'room',           header: 'Room',              align: 'center', width: 8  },
  { key: 'guest',          header: 'Guest',            align: 'left',   width: 18 },
  { key: 'bookingType',    header: 'Booking Type',    align: 'left',   width: 14 },
  { key: 'phone',          header: 'Phone',            align: 'left',   width: 13 },
  { key: 'company',        header: 'Company',          align: 'left',   width: 18 },
  { key: 'gstin',          header: 'GSTIN',            align: 'left',   width: 16 },
  { key: 'nightsServices', header: 'Nights/Services',  align: 'left',   width: 16 },
  { key: 'subtotal',       header: 'Subtotal',         align: 'right',  width: 12 },
  { key: 'cgst',           header: 'CGST',             align: 'right',  width: 10 },
  { key: 'sgst',           header: 'SGST',             align: 'right',  width: 10 },
  { key: 'roomTotal',      header: 'Room Total',       align: 'right',  width: 13 },
  { key: 'restaurantTotal', header: 'Restaurant Total', align: 'right', width: 14 },
  { key: 'barTotal',       header: 'Bar Total',        align: 'right',  width: 12 },
  { key: 'otherServicesTotal', header: 'Other Services Total', align: 'right', width: 16 },
  { key: 'total',          header: 'Grand Total',     align: 'right',  width: 13 },
  { key: 'advance',        header: 'Advance Paid',    align: 'right',  width: 13 },
  { key: 'balance',        header: 'Balance Due',     align: 'right',  width: 13 },
  { key: 'cash',           header: 'Cash',             align: 'right',  width: 11 },
  { key: 'card',           header: 'Card',             align: 'right',  width: 11 },
  { key: 'upi',            header: 'UPI',              align: 'right',  width: 11 },
  { key: 'paymentMethod',  header: 'Payment Method',  align: 'left',   width: 14 },
  { key: 'paymentDetails', header: 'Payment Details', align: 'left',   width: 20 },
  { key: 'status',         header: 'Status',          align: 'left',   width: 13 },
];

const PM_COLOR = {
  cash:      { color: '#16a34a', bg: 'rgba(22,163,74,0.1)'   },
  card:      { color: '#2563eb', bg: 'rgba(37,99,235,0.1)'   },
  upi:       { color: '#7c3aed', bg: 'rgba(124,58,237,0.1)'  },
  split:     { color: '#ea580c', bg: 'rgba(234,88,12,0.1)'   },
  btc:       { color: '#f7931a', bg: 'rgba(247,147,26,0.1)'  },
  cheque:    { color: '#0891b2', bg: 'rgba(8,145,178,0.1)'   },
  // Same purple used everywhere else HO Advance appears (WALKIN_SETTLE_METHODS above,
  // ProcessPaymentDialog.jsx PAYMENT_METHODS) — without its own entry this fell back to
  // PM_COLOR.btc's orange, same color as an actual BTC bill.
  hoadvance: { color: '#9333ea', bg: 'rgba(147,51,234,0.1)' },
};

// Receipt for an Other Services amount collected AFTER the room's own bill was already settled
// (agent.md §8.7/§8.9/§8.29) — used both for the legacy lump-sum booking.otherServicesPendingAmount
// flow (settleOtherServices, no itemized breakdown available) and the individually-billed
// HotelWalkInTransaction flow (settleOtherServiceBill, which DOES have real services/GST data).
// Room Bill format (agent.md, 2026-07-28) — same house style as generateHotelBillHTML/
// HotelWalkInServicesDialog's buildReceiptHtml: A4, teal theme, section banners, item table,
// totals, Amount in Words, and Cashier/Duty Manager/Guest signatures. When `services`/`cgstAmount`/
// `sgstAmount` aren't provided (the legacy lump-sum flow has no itemized data to give), the
// SERVICES section and GST breakdown gracefully collapse to a single "amount collected" line
// instead of fabricating rows/rates that were never actually captured (agent.md §8).
function buildOtherServicesReceiptHtml({
  tx, amount, paymentMethod, settledAt, bankTransferDetails, upiDetails, cardDetails, chequeDetails, splitPayments, printConfig,
  services, subtotal, discountAmount = 0, cgstAmount, sgstAmount, roundOff = 0,
}) {
  const h = printConfig || {};
  // Cheque/Split reference lines (2026-09-05, agent.md) — added alongside the Cheque detail
  // capture / Split Payment fixes for this same settle dialog; without these the printed receipt
  // silently showed a blank Reference line for either method.
  const refLine = paymentMethod === 'banktransfer' && bankTransferDetails?.bankName
    ? `${bankTransferDetails.bankName}${bankTransferDetails.utrId ? ` · UTR: ${bankTransferDetails.utrId}` : ''}`
    : paymentMethod === 'upi' && (upiDetails?.transactionId || upiDetails?.app)
    ? `${upiDetails.app ? upiDetails.app : ''}${upiDetails.app && upiDetails.transactionId ? ' · ' : ''}${upiDetails.transactionId ? `Txn: ${upiDetails.transactionId}` : ''}`
    : paymentMethod === 'card' && (cardDetails?.cardNo || cardDetails?.utrId)
    ? `${cardDetails.cardNo ? `Card: ${cardDetails.cardNo}` : ''}${cardDetails.cardNo && cardDetails.utrId ? ' · ' : ''}${cardDetails.utrId ? `UTR: ${cardDetails.utrId}` : ''}`
    : paymentMethod === 'cheque' && chequeDetails?.chequeNo
    ? `Cheque No: ${chequeDetails.chequeNo}${chequeDetails.bankName ? ` · ${chequeDetails.bankName}` : ''}${chequeDetails.chequeDate ? ` · ${chequeDetails.chequeDate}` : ''}`
    : paymentMethod === 'split' && Array.isArray(splitPayments) && splitPayments.length > 0
    ? splitPayments.map((p) => `${p.method}: ₹${(Number(p.amount) || 0).toFixed(2)}`).join(' + ')
    : '';
  const dt      = settledAt ? new Date(settledAt) : new Date();
  const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const hasBreakdown = Array.isArray(services) && services.length > 0;

  // Per-slab GST breakdown (2026-07-31 fix) — when itemized services are available, each can
  // carry its own gstRate (5% or 18%, Service Type master), so the flat "@ 9%" label used below
  // was wrong whenever a 5%-rate service was involved (amount was already computed correctly per
  // slab server-side — only the printed label was hardcoded). Mirrors HotelWalkInServicesDialog's
  // buildReceiptHtml / HotelBillingDialog's accomCgst5/accomCgst18 conditional rows. The legacy
  // lump-sum path (hasBreakdown false, no per-item rate data ever captured) keeps the flat "@ 9%"
  // fallback below — that path always was 18% historically, before per-service GST rates existed.
  // Also gated on gstRegistered (agent.md §8, fixed 2026-08-01) — this recomputes tax fresh from
  // the raw service amounts on every settle/reprint, so it must not fabricate tax rows for a
  // non-GST-registered tenant regardless of what the itemized services carry.
  const gstRegistered = !!h.gstRegistered;
  const taxableRatio = hasBreakdown && Number(subtotal) > 0
    ? Math.max(0, Number(subtotal) - discountAmount) / Number(subtotal)
    : 1;
  const svc5Gross  = hasBreakdown && gstRegistered ? services.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((sum, s) => sum + (Number(s.amount) || 0), 0) : 0;
  const svc18Gross = hasBreakdown && gstRegistered ? services.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((sum, s) => sum + (Number(s.amount) || 0), 0) : 0;
  const cgst5  = Math.round(Math.round(svc5Gross  * taxableRatio * 100) / 100 * 0.025 * 100) / 100;
  const cgst18 = Math.round(Math.round(svc18Gross * taxableRatio * 100) / 100 * 0.09  * 100) / 100;

  // When round-off was zeroed server-side (post-to-room saves roundOff=0 but keeps a rounded
  // totalAmount), recompute the implied round-off from the gap between amount and the displayed
  // tax sum so the printed bill doesn't show a gap without explanation.
  const cgstForRound = hasBreakdown && gstRegistered ? (cgst5 + cgst18) : (Number(cgstAmount) || 0);
  const sgstForRound = hasBreakdown && gstRegistered ? (cgst5 + cgst18) : (Number(sgstAmount) || 0);
  const impliedRoundOff = Math.round(((Number(amount) || 0) - ((Number(subtotal) || 0) - discountAmount + cgstForRound + sgstForRound)) * 100) / 100;
  const displayRoundOff = Math.abs(roundOff) >= 0.005 ? roundOff : (Math.abs(impliedRoundOff) >= 0.005 ? impliedRoundOff : 0);

  const servicesTable = hasBreakdown ? `
    <table class="items">
      <thead><tr>
        <th style="width:36%">Description</th>
        <th class="cn" style="width:16%">SAC/HSN</th>
        <th class="cn" style="width:14%">Date</th>
        <th class="cn" style="width:10%">GST</th>
        <th class="cr" style="width:24%">Amount (₹)</th>
      </tr></thead>
      <tbody>${services.map((s) => {
        const label = s.serviceName || s.description || 'Service';
        const notes = s.serviceName && s.description ? ` — ${s.description}` : '';
        const rowDate = s.date ? new Date(String(s.date).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
        return `<tr><td>${label}${notes}</td><td class="cn">${s.sacCode || '—'}</td><td class="cn">${rowDate}</td><td class="cn">${resolveGstRate(s.gstRate)}%</td><td class="cr">${formatINRPlainDecimal(Number(s.amount))}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td colspan="4" class="cr">Services Subtotal</td><td class="cr">${formatINRPlainDecimal(Number(subtotal))}</td></tr></tfoot>
    </table>` : `
    <table class="items">
      <tbody><tr><td>Other Services (posted to room, collected separately)</td><td class="cr">${formatINRPlainDecimal(amount)}</td></tr></tbody>
    </table>`;

  const totalsRows = cgstAmount != null && sgstAmount != null ? `
      ${discountAmount > 0 ? `<div class="tr disc"><span>Discount</span><span>−${formatINRDecimal(discountAmount)}</span></div>` : ''}
      ${hasBreakdown ? `
      ${cgst5 > 0 ? `
      <div class="tr"><span>CGST @ 2.5% (Services @ 5%)</span><span>${formatINRDecimal(cgst5)}</span></div>
      <div class="tr"><span>SGST @ 2.5% (Services @ 5%)</span><span>${formatINRDecimal(cgst5)}</span></div>` : ''}
      ${cgst18 > 0 ? `
      <div class="tr"><span>CGST @ 9% (Services @ 18%)</span><span>${formatINRDecimal(cgst18)}</span></div>
      <div class="tr"><span>SGST @ 9% (Services @ 18%)</span><span>${formatINRDecimal(cgst18)}</span></div>` : ''}` : `
      <div class="tr"><span>CGST @ 9%</span><span>${formatINRDecimal(cgstAmount)}</span></div>
      <div class="tr"><span>SGST @ 9%</span><span>${formatINRDecimal(sgstAmount)}</span></div>`}
      ${displayRoundOff !== 0 ? `<div class="tr"><span>Round Off</span><span>${displayRoundOff > 0 ? '+' : '−'}₹${formatINRPlainDecimal(Math.abs(displayRoundOff))}</span></div>` : ''}
      <div class="tr grand"><span>Grand Total</span><span>${formatINRDecimal(amount)}</span></div>` : `
      <div class="tr grand"><span>Total Collected</span><span>${formatINRDecimal(amount)}</span></div>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>Other Services Payment — ${tx.billNo}</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:Arial,Helvetica,sans-serif; font-size:11.5px; color:#1a1a1a; background:#fff; }
    .page { width:210mm; min-height:297mm; margin:0 auto; padding:12mm 14mm 14mm; }

    .hdr { position:relative; text-align:${h.headerAlignment || 'center'}; border-bottom:2px solid #16A34A; padding-bottom:8px; margin-bottom:8px; }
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
    .tr.grand { font-weight:700; font-size:12px; background:#e0f2f1; padding:6px 12px; border-bottom:none; }

    .net-band { display:flex; justify-content:space-between; align-items:center;
      background:#16A34A; color:#fff; padding:7px 12px; font-weight:700; font-size:13px; margin-top:8px; }
    .words { padding:5px 10px; border:1px solid #ccc; border-top:none; font-size:10.5px; font-style:italic; color:#444; }

    .badge { display:inline-block; padding:3px 10px; border-radius:4px; font-size:11px; font-weight:700; margin-top:6px;
             background:#dcfce7; color:#16a34a; border:1px solid #bbf7d0; }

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
    <div class="hdr">
      ${h.a4LogoEnabled && h.logo ? `<img src="${h.logo}" alt="logo" class="hdr-logo pos-${h.a4LogoPosition === 'right' ? 'right' : h.a4LogoPosition === 'center' ? 'center' : 'left'}" />` : ''}
      <div class="hdr-name">${(h.name || 'HOTEL').toUpperCase()}</div>
      ${h.address || h.city ? `<div class="hdr-sub">${[h.address, h.city].filter(Boolean).join(', ')}</div>` : ''}
      ${h.tel   ? `<div class="hdr-sub">Tel: ${h.tel}</div>` : ''}
      ${h.email ? `<div class="hdr-sub">E-Mail: ${h.email}</div>` : ''}
      ${h.gstin ? `<div class="hdr-gstin">GSTIN: ${h.gstin}</div>` : ''}
    </div>

    <div class="inv-bar">OTHER SERVICES — PAYMENT RECEIPT</div>

    <div class="sec">BILL DETAILS</div>
    <div class="grid">
      <div class="dc"><span class="lbl">Ref. Bill No. :</span><span>${tx.billNo || '—'}</span></div>
      <div class="dc"><span class="lbl">Date &amp; Time :</span><span>${dateStr} ${timeStr}</span></div>
      ${tx.guestName ? `<div class="dc"><span class="lbl">Guest Name :</span><span>${tx.guestName}</span></div>` : ''}
      ${tx.roomNumber ? `<div class="dc"><span class="lbl">Room :</span><span>${tx.roomNumber}</span></div>` : ''}
      ${tx.phone ? `<div class="dc"><span class="lbl">Phone :</span><span>${tx.phone}</span></div>` : ''}
      ${tx.companyName ? `<div class="dc full"><span class="lbl">Company :</span><span>${tx.companyName}</span></div>` : ''}
      ${tx.gstin ? `<div class="dc full"><span class="lbl">Company GSTIN :</span><span>${tx.gstin}</span></div>` : ''}
      ${tx.billingAddress ? `<div class="dc full"><span class="lbl">Billing Address :</span><span>${tx.billingAddress}</span></div>` : ''}
      ${tx.billingState ? `<div class="dc full"><span class="lbl">State :</span><span>${tx.billingState}${tx.billingStateCode ? ` (${tx.billingStateCode})` : ''}</span></div>` : ''}
      ${tx.billingPincode ? `<div class="dc full"><span class="lbl">PIN Code :</span><span>${tx.billingPincode}</span></div>` : ''}
    </div>

    <div class="sec">SERVICES</div>
    ${servicesTable}

    <div class="totals">${totalsRows}</div>

    <div class="net-band"><span>Net Amount INR</span><span>${formatINRDecimal(amount)}</span></div>
    <div class="words">Amount in Words : INR ${toWords(Math.round(amount))} Only</div>

    <div style="text-align:center;margin-top:6px;">
      <span class="badge">PAID — ${String(paymentMethod || '').toUpperCase()}</span>
    </div>

    ${refLine ? `
    <div class="sec" style="margin-top:8px;">PAYMENT REFERENCE</div>
    <div class="totals"><div class="tr"><span>Reference</span><span>${refLine}</span></div></div>` : ''}

    ${h.tagline ? `<div style="margin-top:14px;text-align:center;color:#555;font-size:11px;">${h.tagline}</div>` : ''}

    ${tx.einvoiceStatus === 'generated' ? `
    <div class="einv-block">
      <img src="${tx.einvoiceQrImage}" alt="e-invoice QR" class="einv-qr" />
      <div class="einv-details">
        <div><span class="lbl">IRN:</span> ${tx.irn}</div>
        <div><span class="lbl">Ack No:</span> ${tx.einvoiceAckNo} &nbsp; <span class="lbl">Ack Date:</span> ${tx.einvoiceAckDate}</div>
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

const SETTLE_METHODS = [
  { id: 'cash',         label: 'Cash',          icon: LocalAtmRoundedIcon,   color: '#16a34a' },
  { id: 'card',         label: 'Card',          icon: CreditCardRoundedIcon, color: '#2563eb' },
  { id: 'upi',          label: 'UPI',           icon: QrCodeRoundedIcon,     color: '#7c3aed' },
  { id: 'cheque',       label: 'Cheque',        icon: EditNoteRoundedIcon,   color: '#0891b2' },
  { id: 'banktransfer', label: 'Bank Transfer', icon: AccountBalanceRoundedIcon, color: '#0ea5e9' },
];

// BTC / HO Advance (2026-09-04, agent.md) — ONLY for the standalone "Settle Other Services Bill"
// dialog (walkInSettleRow / settleOtherServiceBill), not the other two dialogs that also render
// SETTLE_METHODS (the whole-room BTC settle dialog and the booking-linked "Settle Other Services"
// one) — those hit different server endpoints (settleHotelTransaction / settleOtherServices) with
// their own, unextended VALID lists and different pending/settled data models; extending the
// shared SETTLE_METHODS array would have silently shown BTC/HO Advance buttons there too with no
// server support, a 400 waiting to happen. A postToRoom (or already-BTC) walk-in Other Services
// bill can be redirected to a company account or an HO advance instead of an actual payment being
// collected right now, same convention as posController.js's settleTransaction (restaurant side)
// resolving a postToRoom/BTC bill into "hoadvance". Same colors as every other BTC/HO Advance
// control in the app (ProcessPaymentDialog.jsx PAYMENT_METHODS, SettlementPending.jsx PM_COLOR).
const WALKIN_SETTLE_METHODS = [
  ...SETTLE_METHODS,
  { id: 'btc',       label: 'BTC',        icon: BusinessCenterRoundedIcon,       color: '#F7931A' },
  { id: 'hoadvance', label: 'HO Advance', icon: AccountBalanceWalletRoundedIcon, color: '#9333EA' },
];

const SUMMARY_CARDS = [
  { key: 'total',   label: 'Total Bills',       color: '#6366f1', bg: 'rgba(99,102,241,0.06)',  border: 'rgba(99,102,241,0.2)',  isCount: true  },
  { key: 'amount',  label: 'Total Amount',       color: '#00695c', bg: 'rgba(0,105,92,0.06)',    border: 'rgba(0,105,92,0.2)',    isCount: false },
  { key: 'cash',    label: 'Cash',               color: '#16a34a', bg: 'rgba(22,163,74,0.06)',   border: 'rgba(22,163,74,0.2)',   isCount: false },
  { key: 'card',    label: 'Card',               color: '#2563eb', bg: 'rgba(37,99,235,0.06)',   border: 'rgba(37,99,235,0.2)',   isCount: false },
  { key: 'upi',     label: 'UPI',                color: '#7c3aed', bg: 'rgba(124,58,237,0.06)',  border: 'rgba(124,58,237,0.2)',  isCount: false },
  { key: 'pending', label: 'Settlement Pending', color: '#ef4444', bg: 'rgba(220,38,38,0.06)',   border: 'rgba(220,38,38,0.2)',   isCount: false },
  // Room-checkout "Other Services" excluded at checkout (agent.md, 2026-07-08) — NOT the same
  // thing as the "Other Services" walk-in tab below (a separate, unrelated transaction type).
  { key: 'otherServicesPending', label: 'Room Other Svc Due', color: '#7c3aed', bg: 'rgba(124,58,237,0.06)', border: 'rgba(124,58,237,0.2)', isCount: false },
];

// Local-date convention (2026-10-29, user-reported bug) — never new Date().toISOString() (UTC,
// wrong before 5:30 AM IST); used only as a Payment Date field's fallback, for the rare case the
// Redux businessDate slice hasn't loaded yet. Same helper as HotelBillingDialog.jsx's own.
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const TYPE_TABS = [
  { id: 'all',      label: 'All' },
  { id: 'checkout', label: 'Room Checkout' },
  { id: 'walkIn',   label: 'Other Services' },
  { id: 'pending',  label: 'Settlement Pending' },
];

// "Not Applicable" room tag (2026-08-11) — reverses the earlier "no untag" decision: a mistakenly
// tagged bill previously had no way back to untagged. Sentinel _id so it can be told apart from a
// real HotelBooking id in the Autocomplete's value/options and in the retag submit branch below.
const NONE_ROOM_OPTION = { _id: '__NONE__', room: null, guestName: 'Not Applicable' };

// Merges a bill's own editLog with its linked booking's editLog (2026-11-03, user request — "I
// edit [the booking], add special instruction, also this is edit, this should show") — a guest-
// info/content correction made on the BOOKING (HotelRoomBookingDialog's Edit) was always logged
// to HotelBooking.editLog, but was invisible from the Billing Register's own Edit Log viewer,
// which only ever read the bill's own array. Both Room Checkout and Other Services rows carry it
// at `row.bookingEditLog` (attached server-side via a separate lookup, not populated onto
// `booking`/`hotelBookingId` in place — see getHotelTransactions/getWalkInTransactions' own
// comments for why). Sorted chronologically so Version numbering in EditLogDialog stays correct
// regardless of which array an entry came from.
function mergeBillEditLog(row) {
  const billEntries    = Array.isArray(row?.editLog) ? row.editLog : [];
  const bookingEntries = Array.isArray(row?.bookingEditLog) ? row.bookingEditLog : [];
  return [...billEntries, ...bookingEntries].sort((a, b) => new Date(a.at) - new Date(b.at));
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function HotelBilling() {
  const dispatch           = useDispatch();
  const navigate           = useNavigate();
  const transactions       = useSelector((s) => s.hotel.transactions);
  const walkInTransactions = useSelector((s) => s.hotel.walkInTransactions);
  const bookings           = useSelector((s) => s.hotel.bookings); // Point 22 Option B — Printed/Pending section only
  const bookingTypes       = useSelector((s) => s.hotel.bookingTypes);
  const loading            = useSelector((s) => s.hotel.loading);
  const mutating           = useSelector((s) => s.hotel.mutating);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), not the browser's local/UTC clock.
  const businessDateToday  = useSelector((s) => s.businessDate.date);
  const { printConfig, user } = useAuth();
  const gstRegistered      = !!(printConfig?.gstRegistered);
  // Cancel Bill (2026-08-22, agent.md; renamed from "Delete Bill" 2026-09-03) — Super Admin
  // only, same convention as BillingRegister.jsx's canVoidBilling.
  const isSuperAdmin       = ['super admin', 'super-admin', 'admin'].includes(normalizeRole(user?.role));
  // Cancel Bill — Security Access points 3/5 (agent.md, 2026-08-28). Matches the server's
  // "bill-cancel-access" permission (hotelMasterRoutes.js's billCancelAccess): Super Admin always
  // passes via hasPermission()'s built-in bypass, any other role needs the permission explicitly
  // granted from the Access Control admin page. Deliberately NOT reused for canCancelEinvoice
  // below — cancelling the IRN itself stays on the stricter, untouched isSuperAdmin tier.
  const canCancelBill      = hasPermission(user, 'bill-cancel-access');
  // GST E-Invoice — Generate is gated on the 'e-invoice' Access Control key (Super Admin always
  // passes; other roles need the toggle enabled from the Access Control page).
  // Cancel stays Super-Admin-only (reverses a filed govt record — not configurable).
  const canGenerateEinvoice = hasPermission(user, 'e-invoice');
  const canCancelEinvoice   = isSuperAdmin;
  const theme              = useTheme();
  const isMobile           = useMediaQuery(theme.breakpoints.down('sm'));
  const [exporting, setExporting] = useState(false);

  // type tab
  const [typeFilter, setTypeFilter] = useState('all');

  // filters
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [dateFrom,    setDateFrom]    = useState('');
  const [dateTo,      setDateTo]      = useState('');
  const [search,      setSearch]      = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [pmFilter,    setPmFilter]    = useState('all');
  const [bookingTypeFilter, setBookingTypeFilter] = useState('');
  // "Due only" — Other Services bills posted to room, not yet collected (2026-07-10). A filter-
  // panel toggle rather than a type tab, since Due is a status within the walkIn type, not a
  // separate transaction type.
  const [dueFilter,   setDueFilter]   = useState(false);
  // E-Invoice filter (Sinclairs point 43) — 'all' | 'related' | 'generated' | 'pending', see
  // utils/einvoiceFilter.js. Display filter only.
  const [einvoiceFilter, setEinvoiceFilter] = useState('all');

  // table
  const [page,        setPage]        = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  // selection
  const [selectedIds, setSelectedIds] = useState(new Set());

  // settle dialog
  const [settleRow,    setSettleRow]    = useState(null);
  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [settleMethod, setSettleMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — mirrors SettlementPending.jsx's identical addition for
  // the exact same settleHotelTransaction endpoint. Reset whenever a new row is opened.
  const [settlePaymentDate, setSettlePaymentDate] = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [settling,     setSettling]     = useState(false);
  // UPI/Card/Bank Transfer reference capture (2026-07-17) — mirrors the same optional/required
  // convention as HotelBillingDialog/HotelOtherServicesDialog: Bank Transfer's pair is required,
  // UPI/Card are optional. Reset whenever a new row is opened for settlement (see setSettleRow calls).
  const [settleBankName, setSettleBankName] = useState('');
  const [settleBankUtrId, setSettleBankUtrId] = useState('');
  const [settleUpiApp, setSettleUpiApp] = useState('');
  const [settleUpiTxnId, setSettleUpiTxnId] = useState('');
  const [settleCardNo, setSettleCardNo] = useState('');
  const [settleCardUtrId, setSettleCardUtrId] = useState('');
  // Split Payment (2026-08-13, agent.md) — this dialog (a room-checkout BTC bill settled directly
  // from Hotel Billing) was missing Split Payment entirely, unlike SettlementPending.jsx's own
  // settle dialog for the exact same bills/endpoint (settleHotelTransaction, which has accepted
  // splitPayments since 2026-08-08) — brought to parity, copying that implementation exactly.
  const [isSplitSettle, setIsSplitSettle] = useState(false);
  const emptySplitSettleLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '' });
  const [splitSettleLegs, setSplitSettleLegs] = useState([
    emptySplitSettleLeg('cash'),
    emptySplitSettleLeg('card'),
  ]);
  const updateSplitSettleLeg = (idx, field, value) =>
    setSplitSettleLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  const splitSettleTotal = splitSettleLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const isSplitSettleValid = !isSplitSettle || (
    splitSettleLegs.length >= 2
    && splitSettleLegs.every((p) => p.method && (parseFloat(p.amount) || 0) > 0)
    && splitSettleLegs.every((p) => p.method !== 'banktransfer' || (p.bankName.trim() && p.utrId.trim()))
    && splitSettleLegs.every((p) => !printConfig?.cardUpiDetailsMandatory || p.method !== 'card' || p.cardNo?.trim())
    && splitSettleLegs.every((p) => !printConfig?.cardUpiDetailsMandatory || p.method !== 'upi'  || p.upiTransactionId?.trim())
    && Math.abs(splitSettleTotal - Number(settleRow?.balanceDue || settleRow?.totalAmount || 0)) < 1
  );
  const effectiveSettleMethod = isSplitSettle ? 'split' : settleMethod;

  // Reprint Options (2026-08-11) — ad hoc include/exclude for Restaurant Food/Bar/Other Services
  // on a room-checkout reprint only (walk-in receipts have no such sections). Defaults reflect
  // what's actually on the bill, recomputed each time the dialog opens (see openReprintOptions).
  const [reprintOptionsRow, setReprintOptionsRow] = useState(null);
  // Whether this options-dialog print call is a reprint of an already-Paid bill (isPaid=true) or
  // the pre-settlement "Print BTC Bill" print for a still-Pending bill (isPaid=false) — the same
  // include/exclude dialog now serves both entry points below, per user request 2026-08-11.
  const [reprintIsPaid, setReprintIsPaid] = useState(true);
  const [reprintShowFood, setReprintShowFood] = useState(true);
  const [reprintShowBar, setReprintShowBar] = useState(true);
  const [reprintShowOtherServices, setReprintShowOtherServices] = useState(true);
  // Split Room Rate & Meal Plan (2026-08-23, agent.md) — same planSeparate switch already offered
  // live in HotelBillingDialog.jsx's own Make Bill screen; reprint never had it. Defaults false to
  // match that same dialog's default.
  const [reprintPlanSeparate, setReprintPlanSeparate] = useState(false);

  // Other Services settle dialog — separate from the BTC settle dialog above (orthogonal state:
  // a checkout bill can be fully paid via cash with only its room-level Other Services excluded).
  const [otherServicesSettleRow,    setOtherServicesSettleRow]    = useState(null);
  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [otherServicesSettleMethod, setOtherServicesSettleMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — same field/reasoning as the other settle dialogs.
  const [otherServicesSettlePaymentDate, setOtherServicesSettlePaymentDate] = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [otherServicesSettling,     setOtherServicesSettling]     = useState(false);
  // Same UPI/Card/Bank Transfer reference capture as the BTC settle dialog above (2026-07-17).
  const [osBankName, setOsBankName] = useState('');
  const [osBankUtrId, setOsBankUtrId] = useState('');
  const [osUpiApp, setOsUpiApp] = useState('');
  const [osUpiTxnId, setOsUpiTxnId] = useState('');
  const [osCardNo, setOsCardNo] = useState('');
  const [osCardUtrId, setOsCardUtrId] = useState('');

  // Settle dialog for an individually-billed Other Services entry (2026-07-09) — a room-tied
  // HotelWalkInTransaction created with postToRoom=true. Independent of the lump-sum dialog above,
  // which settles the older per-checkout otherServicesPendingAmount field.
  const [walkInSettleRow,    setWalkInSettleRow]    = useState(null);
  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [walkInSettleMethod, setWalkInSettleMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — same field/reasoning as the other settle dialogs.
  const [walkInSettlePaymentDate, setWalkInSettlePaymentDate] = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [walkInSettling,     setWalkInSettling]     = useState(false);
  // Same UPI/Card/Bank Transfer reference capture as the other two settle dialogs above
  // (2026-08-12) — this one had never had it, so a bill collected via bank transfer/UPI/card had
  // nowhere to record the reference even though the field already existed on the schema.
  const [wisBankName, setWisBankName] = useState('');
  const [wisBankUtrId, setWisBankUtrId] = useState('');
  const [wisUpiApp, setWisUpiApp] = useState('');
  const [wisUpiTxnId, setWisUpiTxnId] = useState('');
  const [wisCardNo, setWisCardNo] = useState('');
  const [wisCardUtrId, setWisCardUtrId] = useState('');
  // Cheque detail capture (2026-09-05, agent.md) — "Cheque" has been selectable in
  // WALKIN_SETTLE_METHODS since 2026-08-13 but never actually asked for the reference, unlike its
  // Bank Transfer/UPI/Card siblings right above.
  const [wisChequeNo, setWisChequeNo] = useState('');
  const [wisChequeDate, setWisChequeDate] = useState('');
  const [wisChequeBankName, setWisChequeBankName] = useState('');
  // Split Payment (2026-09-05, agent.md) — brought to parity with the room-checkout BTC settle
  // dialog's own Split Payment (isSplitSettle above), copying that implementation exactly.
  const [isWisSplit, setIsWisSplit] = useState(false);
  const emptyWisSplitLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '' });
  const [wisSplitLegs, setWisSplitLegs] = useState([
    emptyWisSplitLeg('cash'),
    emptyWisSplitLeg('card'),
  ]);
  const updateWisSplitLeg = (idx, field, value) =>
    setWisSplitLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  const wisSplitTotal = wisSplitLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const isWisSplitValid = !isWisSplit || (
    wisSplitLegs.length >= 2
    && wisSplitLegs.every((p) => p.method && (parseFloat(p.amount) || 0) > 0)
    && wisSplitLegs.every((p) => p.method !== 'banktransfer' || (p.bankName.trim() && p.utrId.trim()))
    && wisSplitLegs.every((p) => !printConfig?.cardUpiDetailsMandatory || p.method !== 'card' || p.cardNo?.trim())
    && wisSplitLegs.every((p) => !printConfig?.cardUpiDetailsMandatory || p.method !== 'upi'  || p.upiTransactionId?.trim())
    && Math.abs(wisSplitTotal - Number(walkInSettleRow?.totalAmount || 0)) < 1
  );
  const effectiveWalkInSettleMethod = isWisSplit ? 'split' : walkInSettleMethod;

  // edit guest/company info dialog — also carries the "Re-Settle" payment-method correction
  // (2026-07-14) for already-settled bills, SUPER_ADMIN + MANAGER only (route-level guard already
  // restricts the whole /hotel router to those two roles). HO Advance added 2026-08-13, agent.md —
  // a whole-bill correction meaning "this was actually covered by an HO advance," not a new
  // deferral (status stays 'paid'), same as Banquet's already-built resettleMode design. Whole-bill
  // BTC is now ALSO offered (2026-08-13, agent.md, explicit request, reversing the prior
  // exclusion) — selecting it means "this was never actually collected," so it flips the bill back
  // to unsettled/pending server-side (updateTransactionGuestInfo sets status back to
  // "settlement_pending"; updateWalkInGuestInfo sets settled back to false) instead of leaving it
  // as a completed correction like every other method here.
  const RESETTLE_PM = [
    { id: 'cash',         label: 'Cash',          color: '#16A34A' },
    { id: 'card',         label: 'Card',          color: '#2563EB' },
    { id: 'upi',          label: 'UPI',           color: '#7C3AED' },
    { id: 'cheque',       label: 'Cheque',        color: '#0891B2' },
    { id: 'banktransfer', label: 'Bank Transfer', color: '#0EA5E9' },
    { id: 'hoadvance',    label: 'HO Advance',    color: '#9333EA' },
    { id: 'btc',          label: 'BTC',           color: '#F7931A' },
  ];
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — once a bill's Final Bill is printed, Cancel
  // Bill / Generate-Cancel E-Invoice collapse into a single "Operation Menu" visible to Company
  // Admin only (Manager loses these entirely at that point — see the plan's confirmed design).
  // One shared anchor/row state for all three register branches (Pending/Walk-in-Due/Paid), same
  // convention as every other single-row dialog state in this file (editRow/voidRow/etc.).
  const [opsMenuAnchorEl, setOpsMenuAnchorEl] = useState(null);
  const [opsMenuRow,      setOpsMenuRow]      = useState(null);
  const closeOpsMenu = () => { setOpsMenuAnchorEl(null); setOpsMenuRow(null); };
  // Cancel Bill (2026-08-22, agent.md) — mirrors BillingRegister.jsx's void dialog state shape.
  const [voidRow, setVoidRow]           = useState(null);
  const [voidReason, setVoidReason]     = useState('');
  // Edit Log (2026-11-02, user request) — reads HotelTransaction.editLog/HotelWalkInTransaction.editLog
  // (already recorded server-side; HotelWalkInTransaction's field just added alongside this viewer —
  // see hotelBillingController.js's pushEditLog). One dialog, both tx types, since both share the
  // same { at, by, source, summary } shape.
  const [logRow, setLogRow] = useState(null);
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [editRow,  setEditRow]  = useState(null);
  const [editForm, setEditForm] = useState({ guestName: '', phone: '', companyName: '', gstin: '', billingAddress: '', billingState: '', billingStateCode: '', billingPincode: '', isCompanyGuest: false, paymentMethod: 'cash', businessDate: '' });
  // Full Edit (2026-09-11, agent.md — "full edit access... not a portion") — opens the SAME
  // comprehensive check-in/booking form (HotelRoomBookingDialog) used to create the stay, covering
  // every field it was booked with, not just a hand-picked financial subset. `fullBookingRecord`
  // holds the fetched HotelBooking while that dialog is open.
  const [fullBookingOpen, setFullBookingOpen] = useState(false);
  const [fullBookingRecord, setFullBookingRecord] = useState(null);
  const [fullBookingLoading, setFullBookingLoading] = useState(false);
  // Bill Date change reason (2026-08-13, agent.md) — mandatory only when businessDate is actually
  // being changed from what it was when the dialog opened, mirrors Restaurant Billing Register's
  // identical gate.
  const [editOriginalBusinessDate, setEditOriginalBusinessDate] = useState('');
  const [editBusinessDateReason,   setEditBusinessDateReason]   = useState('');
  const [editChequeNo, setEditChequeNo]     = useState('');
  const [editChequeDate, setEditChequeDate] = useState('');
  const [editBankName, setEditBankName]     = useState('');
  const [editBankTransferBankName, setEditBankTransferBankName] = useState('');
  const [editBankTransferUtrId, setEditBankTransferUtrId]       = useState('');
  // UPI / Card reference details for the Re-Settle correction (2026-08-08 fix) — the server
  // (updateTransactionGuestInfo/updateWalkInGuestInfo) already accepted these since 2026-07-16;
  // this dialog just never collected them, unlike restaurant's equivalent Edit Bill Details dialog
  // which already had them. Mirrors that dialog's field naming.
  const [editUpiTransactionId, setEditUpiTransactionId] = useState('');
  const [editUpiApp, setEditUpiApp]                     = useState('');
  const [editCardNo, setEditCardNo]                     = useState('');
  const [editCardUtrId, setEditCardUtrId]               = useState('');
  // Split Payment as a correction option (2026-08-08) — "actually part was card, part was cash."
  // BTC/HO Advance added as split legs 2026-08-13, agent.md — a SPLIT leg (unlike a whole-bill
  // method) is a legitimate partial correction ("X was actually cash, the remaining Y is still
  // owed via BTC / already covered by an HO advance"), not a self-contradictory full-bill defer —
  // status stays 'paid' regardless of leg composition, same convention Banquet's resettleMode
  // split legs already established. No Cheque leg either (its required multi-field "saved"
  // confirmation step doesn't fit a repeatable multi-leg list — unchanged reasoning).
  // Per-leg bank/UPI/card reference details (2026-08-13, agent.md) — closes the KNOWN GAP noted
  // here previously; each leg object now carries its own detail fields, same shape as
  // HotelTransaction/HotelWalkInTransaction's splitPayments schema.
  const emptyEditSplitLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '' });
  const [isEditSplit, setIsEditSplit] = useState(false);
  const [editSplitLegs, setEditSplitLegs] = useState([
    emptyEditSplitLeg('cash'),
    emptyEditSplitLeg('card'),
  ]);
  const updateEditSplitLeg = (idx, field, value) =>
    setEditSplitLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  // BTC split-leg contact info (2026-08-13) — captured once per correction, same convention as
  // Banquet's billBtcCompanyName/billBtcPhone: reused for whichever leg is 'btc', not per-leg.
  const [editBtcCompanyName, setEditBtcCompanyName] = useState('');
  const [editBtcPhone,       setEditBtcPhone]       = useState('');

  // "Change Room" (2026-07-10) — fixes an Other Services bill mistakenly posted/tagged to the
  // wrong room. Only offered for walkIn-type rows (individually-billed Other Services); a
  // room-checkout row's "room" IS the whole transaction and moving that is a much bigger,
  // unrelated operation, not what this is for.
  const [editHotelBookings, setEditHotelBookings] = useState([]);
  const [editRoomLoading,   setEditRoomLoading]   = useState(false);
  const [editSelectedRoom,  setEditSelectedRoom]  = useState(null);

  // Full Edit — Services (2026-09-19, agent.md, explicit request: Other Services bills had no way
  // to correct actual service line items after creation, unlike Room Bills' Full Edit). Super
  // Admin only, server-enforced. Separate dialog (not inline in the quick edit above) — same
  // "opens its own focused editor" pattern as openFullBookingEditor, since editing a services list
  // (add/remove rows, per-row GST rate) needs real table UI, not a couple of fields.
  const [servicesEditOpen, setServicesEditOpen] = useState(false);
  const [servicesEditRows, setServicesEditRows] = useState([]);
  const [servicesEditSaving, setServicesEditSaving] = useState(false);
  const openServicesEditor = () => {
    setServicesEditRows((editRow?.services || []).map((s) => ({
      id: Math.random(),
      serviceName: s.serviceName || '',
      description: s.description || '',
      amount: String(s.amount ?? ''),
      date: s.date ? String(s.date).slice(0, 10) : '',
      gstRate: Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : 18,
      sacCode: s.sacCode || '',
    })));
    setServicesEditOpen(true);
  };
  const addServicesEditRow = () => setServicesEditRows((prev) => [...prev, {
    id: Math.random(), serviceName: '', description: '', amount: '', date: toLocalISODate(new Date()), gstRate: 18, sacCode: '',
  }]);
  const updateServicesEditRow = (id, field, value) =>
    setServicesEditRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  const removeServicesEditRow = (id) => setServicesEditRows((prev) => prev.filter((r) => r.id !== id));
  const servicesEditTotals = computeWalkInBillTotals(servicesEditRows, {
    appliedDiscount: editRow?.discountAmount > 0 ? { type: 'flat', value: editRow.discountAmount } : null,
    gstRegistered,
    isPostToRoom: !!editRow?.postToRoom,
  });
  const handleSaveServicesEdit = async () => {
    if (!editRow) return;
    const cleanRows = servicesEditRows.filter((r) => r.serviceName.trim() && (parseFloat(r.amount) || 0) > 0);
    if (!cleanRows.length) {
      dispatch(openSnackbar({ open: true, message: 'At least one service with a name and amount is required', severity: 'error' }));
      return;
    }
    setServicesEditSaving(true);
    const result = await dispatch(patchWalkInFullBillEntry({
      id: editRow._id,
      payload: {
        services: cleanRows.map((r) => ({
          serviceName: r.serviceName.trim(), description: r.description.trim(),
          amount: Number(r.amount) || 0, date: r.date || null,
          gstRate: r.gstRate, sacCode: r.sacCode || '',
        })),
        subtotal: servicesEditTotals.subtotal,
        discountAmount: servicesEditTotals.discountAmount,
        roundOff: servicesEditTotals.roundOff,
        cgstAmount: servicesEditTotals.cgstAmount,
        sgstAmount: servicesEditTotals.sgstAmount,
        totalAmount: servicesEditTotals.totalAmount,
        // Bill total changed — carry the same delta onto totalPaid so an already-collected bill's
        // paid amount tracks the correction, same "delta approach" convention as Room Bill's Full
        // Edit (computeFinancialsFromBooking).
        totalPaid: Math.max(0, (Number(editRow.totalPaid) || 0) + (servicesEditTotals.totalAmount - (Number(editRow.totalAmount) || 0))),
      },
    }));
    setServicesEditSaving(false);
    if (patchWalkInFullBillEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to update services', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: 'Services and bill amount updated', severity: 'success' }));
    setServicesEditOpen(false);
    setEditRow((r) => (r ? { ...r, ...result.payload } : r));
  };

  // Re-Settle eligibility + "true" current payment method for a bill row. A Room Bill still
  // awaiting BTC settlement, or an Other Service Bill still posted-to-room-or-btc and unpaid, has
  // nothing to re-settle yet — that's what the dedicated Settle actions are for. For an
  // already-settled postToRoom/btc walkIn bill, the real method lives in `settledMethod`
  // (`paymentMethod` stays "room"/"btc" as an origin marker — see settleOtherServiceBill
  // server-side). btc case added 2026-08-12, brain.md §68.
  function resettleInfo(tx) {
    const isWalkIn = tx._type === 'walkIn';
    const isWalkInDeferred = tx.postToRoom || tx.paymentMethod === 'btc';
    const canResettle = isWalkIn ? !(isWalkInDeferred && !tx.settled) : tx.status !== 'settlement_pending';
    const currentPm = isWalkIn && isWalkInDeferred && tx.settled
      ? (tx.settledMethod || 'cash')
      : (tx.paymentMethod || 'cash');
    // Bug fix (2026-08-13, agent.md) — used to silently fall back to 'cash' whenever the real
    // current method (e.g. 'btc', 'room', 'split') wasn't one of the correction picker's own
    // options, which highlighted Cash as if it were already selected. That's misleading — staff
    // could hit Save without touching anything and the bill would silently become "Cash". Falls
    // back to '' (no selection) instead, forcing a deliberate choice, same fix already applied to
    // Banquet's resettleMode (brain.md, points 6/7/8, 2026-08-12).
    return { canResettle, currentPm: RESETTLE_PM.some((m) => m.id === currentPm) ? currentPm : '' };
  }

  // Cancel Bill (2026-08-22, agent.md) — flags a warning when this bill bundles other modules'
  // bills (merged/split checkout), since cancelling it doesn't touch those bundled records' own
  // settlement state (see plan's "merged-bill risk" note).
  const voidBundledWarning = (tx) => {
    if (!tx) return null;
    const counts = [
      tx.restaurantBillIds?.length ? `${tx.restaurantBillIds.length} restaurant bill(s)` : null,
      tx.banquetBillIds?.length ? `${tx.banquetBillIds.length} banquet bill(s)` : null,
      tx.otherServiceBillIds?.length ? `${tx.otherServiceBillIds.length} other-service bill(s)` : null,
    ].filter(Boolean);
    if (tx.isMergedBill || counts.length) {
      return `This is a ${tx.isMergedBill ? 'merged ' : ''}bill bundling ${counts.join(', ') || 'other charges'} — deleting it will NOT change those bundled bills' own settlement status.`;
    }
    return null;
  };

  const submitVoidBill = async () => {
    if (!voidRow || !voidReason.trim()) return;
    setVoidSubmitting(true);
    const isWalkIn = voidRow._type === 'walkIn';
    const thunk = isWalkIn ? voidWalkInTransactionEntry : voidHotelTransactionEntry;
    const result = await dispatch(thunk({ id: voidRow._id, reason: voidReason.trim() }));
    setVoidSubmitting(false);
    if (thunk.fulfilled.match(result)) {
      dispatch(openSnackbar({ open: true, message: 'Bill deleted successfully', variant: 'alert', alert: { color: 'success' } }));
      setVoidRow(null);
      setVoidReason('');
    } else {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to delete bill', variant: 'alert', alert: { color: 'error' } }));
    }
  };

  // GST E-Invoice (2026-08-23) — mirrors submitVoidBill's shape above; only the clicked row's icon
  // disables while its own call is in flight. Cancel needs a mandatory reason, same as Cancel Bill.
  // Credential re-entry gate (2026-09-07, extended to Cancel too) — Generate/Cancel used to be
  // single, un-confirmed clicks; a misclick on Generate had no recovery, and Cancel could be
  // fired by anyone with the role permission alone. Both now require re-entering the tenant's own
  // stored e-invoice User ID/Password first (server-verified — see
  // posController.generateEinvoice/cancelEinvoice's comment), cached client-side for 1 hour via
  // utils/einvoiceGate.js so staff aren't re-prompted on every single bill. One shared dialog/cache
  // serves both actions — `einvoiceGateAction` tags which one is pending
  // ({ kind: 'generate', tx } or { kind: 'cancel', tx, reason }) so the confirm handler knows
  // which thunk to actually call.
  const [einvoiceGeneratingId, setEinvoiceGeneratingId] = useState(null);
  const [einvoiceCancelRow, setEinvoiceCancelRow] = useState(null);
  const [einvoiceCancelReason, setEinvoiceCancelReason] = useState('');
  const [einvoiceCancelSubmitting, setEinvoiceCancelSubmitting] = useState(false);
  const [einvoiceGateAction, setEinvoiceGateAction] = useState(null);
  const [einvoiceGateSubmitting, setEinvoiceGateSubmitting] = useState(false);
  const [einvoiceGateError, setEinvoiceGateError] = useState('');
  const [bulkEinvoiceGenerating, setBulkEinvoiceGenerating] = useState(false);

  // Generate/Cancel are shared across both bill types (2026-08-23) — accommodation
  // (HotelTransaction) and Other Services (HotelWalkInTransaction) each have their own
  // controller/route/thunk (Other Services builds one ItemList line per service using its own
  // SAC code, rather than accommodation's per-GST-slab aggregate), but the dialog/state here is
  // one shared surface, branching on tx._type the same way the Edit dialog above already does.
  // silent=true is the cached-credentials path (no dialog shown) — on rejection there it falls
  // back to opening the dialog fresh rather than just failing (the cache could be stale/wrong if
  // Super Admin changed the password mid-session).
  const runGenerateEinvoice = async (tx, userId, password, silent = false) => {
    if (!silent) setEinvoiceGateSubmitting(true);
    setEinvoiceGeneratingId(tx._id);
    const thunk = tx._type === 'walkIn' ? generateWalkInEinvoiceEntry : generateHotelEinvoiceEntry;
    const result = await dispatch(thunk({ id: tx._id, einvoiceUserId: userId, einvoicePassword: password }));
    setEinvoiceGeneratingId(null);
    if (thunk.rejected.match(result)) {
      clearCachedEinvoiceCreds();
      if (silent) {
        setEinvoiceGateAction({ kind: 'generate', tx });
        setEinvoiceGateError('');
        return;
      }
      setEinvoiceGateSubmitting(false);
      setEinvoiceGateError(result.payload?.message || 'Failed to generate e-invoice');
      return;
    }
    setCachedEinvoiceCreds(userId, password);
    if (!silent) {
      setEinvoiceGateSubmitting(false);
      setEinvoiceGateAction(null);
      setEinvoiceGateError('');
    }
    dispatch(openSnackbar({ open: true, message: `E-Invoice generated — IRN ${result.payload?.irn?.slice(0, 12)}…`, variant: 'alert', alert: { color: 'success' } }));
  };

  const handleGenerateEinvoice = (tx) => {
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runGenerateEinvoice(tx, cached.userId, cached.password, true);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'generate', tx });
    }
  };

  const runCancelEinvoice = async (tx, reason, userId, password, silent = false) => {
    if (!silent) setEinvoiceGateSubmitting(true);
    setEinvoiceCancelSubmitting(true);
    const thunk = tx._type === 'walkIn' ? cancelWalkInEinvoiceEntry : cancelHotelEinvoiceEntry;
    const result = await dispatch(thunk({ id: tx._id, reason, einvoiceUserId: userId, einvoicePassword: password }));
    setEinvoiceCancelSubmitting(false);
    if (thunk.rejected.match(result)) {
      clearCachedEinvoiceCreds();
      if (silent) {
        setEinvoiceGateAction({ kind: 'cancel', tx, reason });
        setEinvoiceGateError('');
        return;
      }
      setEinvoiceGateSubmitting(false);
      setEinvoiceGateError(result.payload?.message || 'Failed to cancel e-invoice');
      return;
    }
    setCachedEinvoiceCreds(userId, password);
    if (!silent) {
      setEinvoiceGateSubmitting(false);
      setEinvoiceGateAction(null);
      setEinvoiceGateError('');
    }
    dispatch(openSnackbar({ open: true, message: 'E-Invoice cancelled', variant: 'alert', alert: { color: 'success' } }));
    setEinvoiceCancelRow(null);
    setEinvoiceCancelReason('');
  };

  const runBulkGenerateEinvoice = async (txns, userId, password) => {
    setEinvoiceGateSubmitting(false);
    setEinvoiceGateAction(null);
    setEinvoiceGateError('');
    setBulkEinvoiceGenerating(true);
    let ok = 0; let fail = 0;
    for (const tx of txns) {
      setEinvoiceGeneratingId(tx._id);
      const thunk = tx._type === 'walkIn' ? generateWalkInEinvoiceEntry : generateHotelEinvoiceEntry;
      const result = await dispatch(thunk({ id: tx._id, einvoiceUserId: userId, einvoicePassword: password }));
      if (thunk.fulfilled.match(result)) { ok++; setCachedEinvoiceCreds(userId, password); }
      else { fail++; clearCachedEinvoiceCreds(); }
      setEinvoiceGeneratingId(null);
    }
    setBulkEinvoiceGenerating(false);
    const msg = fail === 0
      ? `${ok} e-invoice${ok !== 1 ? 's' : ''} generated`
      : `${ok} generated, ${fail} failed`;
    dispatch(openSnackbar({ open: true, message: msg, variant: 'alert', alert: { color: fail === 0 ? 'success' : 'warning' } }));
  };

  const handleBulkGenerateEinvoice = (eligibleTxns) => {
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runBulkGenerateEinvoice(eligibleTxns, cached.userId, cached.password);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'bulk-generate', txns: eligibleTxns });
    }
  };

  const handleEinvoiceGateConfirm = (userId, password) => {
    if (!einvoiceGateAction) return;
    if (einvoiceGateAction.kind === 'generate') runGenerateEinvoice(einvoiceGateAction.tx, userId, password, false);
    else if (einvoiceGateAction.kind === 'bulk-generate') runBulkGenerateEinvoice(einvoiceGateAction.txns, userId, password);
    else runCancelEinvoice(einvoiceGateAction.tx, einvoiceGateAction.reason, userId, password, false);
  };
  const handleEinvoiceGateClose = () => {
    if (einvoiceGateSubmitting) return;
    setEinvoiceGateAction(null);
    setEinvoiceGateError('');
  };

  const submitCancelEinvoice = () => {
    if (!einvoiceCancelRow || !einvoiceCancelReason.trim()) return;
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runCancelEinvoice(einvoiceCancelRow, einvoiceCancelReason.trim(), cached.userId, cached.password, true);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'cancel', tx: einvoiceCancelRow, reason: einvoiceCancelReason.trim() });
    }
  };

  const openEditDialog = (tx) => {
    setEditRow(tx);
    const { currentPm } = resettleInfo(tx);
    setEditForm({
      guestName:      tx.guestName      || '',
      phone:          tx.phone          || '',
      companyName:    tx.companyName    || '',
      gstin:          tx.gstin          || '',
      billingAddress: tx.billingAddress || '',
      billingState:     tx.billingState     || '',
      billingStateCode: tx.billingStateCode || '',
      billingPincode:   tx.billingPincode   || '',
      isCompanyGuest: !!(tx.isCompanyGuest),
      paymentMethod:  currentPm,
      // Falls back to a paidAt-derived local date for records predating businessDate — never
      // blank, since the server rejects an empty businessDate in the save payload (agent.md §8).
      businessDate: tx.businessDate || toLocalISODate(tx.paidAt || tx.createdAt),
    });
    setEditOriginalBusinessDate(tx.businessDate || toLocalISODate(tx.paidAt || tx.createdAt));
    setEditBusinessDateReason('');
    setFullBookingOpen(false);
    setFullBookingRecord(null);
    setEditChequeNo(tx.chequeDetails?.chequeNo || '');
    setEditChequeDate(tx.chequeDetails?.chequeDate ? String(tx.chequeDetails.chequeDate).slice(0, 10) : '');
    setEditBankName(tx.chequeDetails?.bankName || '');
    setEditBankTransferBankName(tx.bankTransferDetails?.bankName || '');
    setEditBankTransferUtrId(tx.bankTransferDetails?.utrId || '');
    setEditUpiTransactionId(tx.upiDetails?.transactionId || '');
    setEditUpiApp(tx.upiDetails?.app || '');
    setEditCardNo(tx.cardDetails?.cardNo || '');
    setEditCardUtrId(tx.cardDetails?.utrId || '');
    setIsEditSplit(false);
    setEditSplitLegs([emptyEditSplitLeg('cash'), emptyEditSplitLeg('card')]);
    setEditBtcCompanyName('');
    setEditBtcPhone('');
    setEditHotelBookings([NONE_ROOM_OPTION]);
    setEditSelectedRoom(tx._type === 'walkIn' && tx.hotelRoomNumber
      ? { _id: tx.hotelBookingId, room: { roomNumber: tx.hotelRoomNumber }, guestName: tx.guestName || '' }
      : NONE_ROOM_OPTION);
    if (tx._type === 'walkIn') {
      setEditRoomLoading(true);
      hotelApi.fetchCheckedInBookings()
        .then((bookings) => setEditHotelBookings([NONE_ROOM_OPTION, ...bookings]))
        .catch(() => setEditHotelBookings([NONE_ROOM_OPTION]))
        .finally(() => setEditRoomLoading(false));
    }
  };

  // Full Edit — recompute from the saved booking (2026-09-11, agent.md — "full edit access...
  // not a portion"). After HotelRoomBookingDialog saves EVERY check-in-time field (guest identity,
  // stay dates, rate periods, food plan, extra bed, pax, company/GST, etc.) via the existing
  // updateBooking endpoint, this bill's own room-charge/GST snapshot is re-derived from the saved
  // ratePeriods using the exact same per-period GST-slab bucketing HotelBillingDialog uses for a
  // fresh checkout (accommodationUnits) — not a single flat bucket — so a stay whose rate changed
  // mid-way (multiple periods, possibly crossing the ₹7500 slab) is taxed correctly. Only the
  // room-charge/tax portion is re-derived; Other Services/Banquet amounts already bundled into this
  // bill are left untouched and the change in room charges/tax is added on top (delta approach),
  // matching the accepted tradeoff that already-exported reports may now disagree.
  const computeFinancialsFromBooking = (tx, booking) => {
    if (!tx || !booking) return null;
    const periods = Array.isArray(booking.ratePeriods) && booking.ratePeriods.length
      ? booking.ratePeriods
      : [{ roomRate: 0, planCharge: 0, nights: Number(booking.nights) || 1, discount: 0 }];

    const units = periods.map((p) => {
      const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0;
      const extraBedTotal = Number(p.extraBedAmount) || (extraBedPerNight * (Number(p.nights) || 0));
      // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount above.
      return {
        nightlyRate: (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + extraBedPerNight,
        charges: (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100)
          + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100)
          + extraBedTotal,
      };
    });

    const newRoomCharges = Math.round(units.reduce((s, u) => s + u.charges, 0) * 100) / 100;
    const accom5Gross  = gstRegistered ? units.filter((u) => gstRateEachSide(u.nightlyRate) === 2.5).reduce((s, u) => s + u.charges, 0) : 0;
    const accom18Gross = gstRegistered ? units.filter((u) => gstRateEachSide(u.nightlyRate) === 9).reduce((s, u) => s + u.charges, 0)   : 0;
    const newAccom5Total  = Math.round(accom5Gross  * 100) / 100;
    const newAccom18Total = Math.round(accom18Gross * 100) / 100;
    const newAccomCgst5   = Math.round(newAccom5Total  * 0.025 * 100) / 100;
    const newAccomCgst18  = Math.round(newAccom18Total * 0.09  * 100) / 100;
    const newCgstAmount = newAccomCgst5 + newAccomCgst18;
    const newSgstAmount = newCgstAmount;
    const newTaxAmount  = newCgstAmount + newSgstAmount;

    const oldRoomCharges = Number(tx.roomCharges) || 0;
    const oldTaxAmount   = Number(tx.taxAmount) || 0;
    const roomChargesDelta = newRoomCharges - oldRoomCharges;
    const taxDelta = newTaxAmount - oldTaxAmount;

    const newSubtotal    = Math.max(0, (Number(tx.subtotal) || 0) + roomChargesDelta);
    const newTotalAmount = Math.max(0, (Number(tx.totalAmount) || 0) + roomChargesDelta + taxDelta);
    const newTotalPaid   = Math.max(0, (Number(tx.totalPaid) || 0) + roomChargesDelta + taxDelta);

    // Display-only summary fields for a multi-period stay — the money above is always exact
    // (bucketed per period); these are a best-effort single-figure representation for print/UI.
    const totalNights = periods.reduce((s, p) => s + (Number(p.nights) || 0), 0) || (Number(booking.nights) || 1);
    const roomOnlyTotal = periods.reduce((s, p) => s + (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100), 0);
    // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount above.
    const planOnlyTotal = periods.reduce((s, p) => s + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100), 0);
    const primaryExtraBed = periods.find((p) => p.extraBedEnabled) || periods[0] || {};

    return {
      roomRate: totalNights > 0 ? Math.round((roomOnlyTotal / totalNights) * 100) / 100 : 0,
      nights: totalNights,
      planCharges: Math.round(planOnlyTotal * 100) / 100,
      foodPlanName: booking.foodPlan?.code || tx.foodPlanName || '',
      pax: Math.max(1, Number(booking.pax) || 1),
      extraBedEnabled: !!primaryExtraBed.extraBedEnabled,
      extraBedQty: Number(primaryExtraBed.extraBedQty) || 0,
      extraBedRate: Number(primaryExtraBed.extraBedRate) || 0,
      extraBedAmount: Number(primaryExtraBed.extraBedAmount) || 0,
      arrivalDate: booking.arrivalDate || tx.arrivalDate,
      departureDate: booking.departureDate || tx.departureDate,
      roomCharges: newRoomCharges,
      taxableValue: newRoomCharges,
      accom5Total: newAccom5Total, accom18Total: newAccom18Total,
      accomCgst5: newAccomCgst5, accomCgst18: newAccomCgst18,
      cgstAmount: newCgstAmount, sgstAmount: newSgstAmount, taxAmount: newTaxAmount,
      subtotal: newSubtotal, totalAmount: newTotalAmount, totalPaid: newTotalPaid,
      // Guest/company identity mirrored from the booking onto this bill's own snapshot fields
      // (HotelTransaction's naming — billingAddress/State/StateCode/Pincode, not the booking's own
      // companyAddress/companyState/… — see updateTransactionGuestInfo) so the Billing
      // Register/printed bill reflect the same correction, not just the booking record.
      guestName: booking.guestName || tx.guestName,
      phone: booking.phone || tx.phone,
      companyName: booking.companyName || '',
      gstin: booking.gstin || '',
      billingAddress: booking.companyAddress || '',
      billingState: booking.companyState || '',
      billingStateCode: booking.companyStateCode || '',
      billingPincode: booking.companyPincode || '',
    };
  };

  const openFullBookingEditor = async () => {
    if (!editRow?.booking) {
      dispatch(openSnackbar({ open: true, message: 'No linked booking found for this bill', severity: 'error' }));
      return;
    }
    setFullBookingLoading(true);
    try {
      const booking = await hotelApi.fetchBookingById(editRow.booking);
      setFullBookingRecord(booking);
      setFullBookingOpen(true);
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Failed to load booking details', severity: 'error' }));
    } finally {
      setFullBookingLoading(false);
    }
  };

  const handleFullBookingSaved = async (savedBooking) => {
    setFullBookingOpen(false);
    setFullBookingRecord(null);
    if (!savedBooking || !editRow) return;
    const payload = computeFinancialsFromBooking(editRow, savedBooking);
    if (!payload) return;
    const result = await dispatch(patchTransactionFullBillEntry({ id: editRow._id, payload }));
    if (patchTransactionFullBillEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Booking saved, but the bill amount could not be synced — check it manually', severity: 'warning' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: 'Booking and bill updated', severity: 'success' }));
  };

  const handleEditSave = async () => {
    if (!editRow) return;
    const isWalkIn = editRow._type === 'walkIn';
    const { canResettle, currentPm } = resettleInfo(editRow);
    const effectivePm = isEditSplit ? 'split' : editForm.paymentMethod;
    const pmChanged = canResettle && effectivePm !== currentPm;

    if (pmChanged && effectivePm === 'cheque' && (!editChequeNo.trim() || !editChequeDate || !editBankName.trim())) {
      dispatch(openSnackbar({ open: true, message: 'Cheque No., Date, and Bank Name are required for cheque payment', severity: 'error' }));
      return;
    }
    if (pmChanged && effectivePm === 'banktransfer' && (!editBankTransferBankName.trim() || !editBankTransferUtrId.trim())) {
      dispatch(openSnackbar({ open: true, message: 'Bank Name and UTR ID are required for bank transfer payment', severity: 'error' }));
      return;
    }
    // Whole-bill BTC (2026-08-13) — needs a contact to actually be collectable later, same
    // requirement as a BTC split leg just below.
    if (pmChanged && effectivePm === 'btc' && !editBtcCompanyName.trim() && !editBtcPhone.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Company name or phone is required for BTC', severity: 'error' }));
      return;
    }
    if (pmChanged && effectivePm === 'split') {
      const legTotal = editSplitLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      const billTotal = Number(editRow.totalAmount) || 0;
      if (editSplitLegs.length < 2 || editSplitLegs.some((p) => !p.method || (parseFloat(p.amount) || 0) <= 0)) {
        dispatch(openSnackbar({ open: true, message: 'Add at least 2 valid split payment legs', severity: 'error' }));
        return;
      }
      if (Math.abs(legTotal - billTotal) > 1) {
        dispatch(openSnackbar({ open: true, message: `Split amounts (₹${legTotal.toFixed(2)}) must add up to the bill total (₹${billTotal.toFixed(2)})`, severity: 'error' }));
        return;
      }
      if (editSplitLegs.some((p) => p.method === 'banktransfer' && (!p.bankName?.trim() || !p.utrId?.trim()))) {
        dispatch(openSnackbar({ open: true, message: 'Bank Name and UTR ID are required for a Bank Transfer split leg', severity: 'error' }));
        return;
      }
      // BTC split leg (2026-08-13) — needs *some* contact info to actually be collectable later,
      // same requirement Banquet's own split-leg BTC validation already enforces.
      if (editSplitLegs.some((p) => p.method === 'btc') && !editBtcCompanyName.trim() && !editBtcPhone.trim()) {
        dispatch(openSnackbar({ open: true, message: 'Company name or phone is required for the BTC split leg', severity: 'error' }));
        return;
      }
    }

    const resettlePayload = pmChanged ? {
      paymentMethod: effectivePm,
      ...(effectivePm === 'cheque' && {
        chequeDetails: { chequeNo: editChequeNo.trim(), chequeDate: editChequeDate, bankName: editBankName.trim() },
      }),
      ...(effectivePm === 'banktransfer' && {
        bankTransferDetails: { bankName: editBankTransferBankName.trim(), utrId: editBankTransferUtrId.trim() },
      }),
      ...(effectivePm === 'upi' && (editUpiTransactionId.trim() || editUpiApp) && {
        upiDetails: { transactionId: editUpiTransactionId.trim(), app: editUpiApp },
      }),
      ...(effectivePm === 'card' && (editCardNo.trim() || editCardUtrId.trim()) && {
        cardDetails: { cardNo: editCardNo.trim(), utrId: editCardUtrId.trim() },
      }),
      // Whole-bill BTC (2026-08-13) — same btcDetails object/fields the split-leg case below
      // already sends, just always included here since it's required (validated above), not
      // conditional on being non-empty.
      ...(effectivePm === 'btc' && {
        btcDetails: { companyName: editBtcCompanyName.trim(), phone: editBtcPhone.trim() },
      }),
      ...(effectivePm === 'split' && {
        splitPayments: editSplitLegs.filter((p) => (parseFloat(p.amount) || 0) > 0).map((p) => ({
          method: p.method, amount: parseFloat(p.amount) || 0,
          bankName: p.bankName || '', utrId: p.utrId || '',
          upiTransactionId: p.upiTransactionId || '', upiApp: p.upiApp || '',
          cardNo: p.cardNo || '', cardUtrId: p.cardUtrId || '',
        })),
        // Whole-transaction btcDetails, reused for whichever leg is 'btc' — same convention as
        // Banquet's billBtcCompanyName/billBtcPhone. Only sent when actually present.
        ...((editBtcCompanyName.trim() || editBtcPhone.trim()) && {
          btcDetails: { companyName: editBtcCompanyName.trim(), phone: editBtcPhone.trim() },
        }),
      }),
    } : {};

    const businessDateChanged = editForm.businessDate !== editOriginalBusinessDate;
    if (businessDateChanged && !editBusinessDateReason.trim()) {
      dispatch(openSnackbar({ open: true, message: 'A reason is required when changing the Bill Date', severity: 'error' }));
      return;
    }
    const businessDateReasonPayload = businessDateChanged ? { businessDateChangeReason: editBusinessDateReason.trim() } : {};

    // Post-Print Bill Lockdown bug fix (2026-09-21, agent.md — real bug, softynex demo
    // SLGFOM/26/062): a Manager doing a Payment-Method-only correction on an already-printed bill
    // got a 403 "only a Company Admin can edit its details now" even though Payment Method
    // corrections are explicitly meant to stay open to Manager. Root cause: this payload always
    // included guestName/companyName/gstin/etc. — unchanged, just carried over from editForm's
    // prefill — and the server's assertContentEditAllowed (finalBillLock.js) blocks on ANY of
    // those KEYS being present in the request body at all, regardless of whether the value
    // actually changed. The UI already hides these fields from Manager once finalBillPrinted (see
    // the `!editRow?.finalBillPrinted || isSuperAdmin` gate on the identity fields below in this
    // dialog) — the payload just never matched that same gate. Now it does: those keys are simply
    // omitted from the request body when Manager can't edit them, so a resettle-only PATCH stays
    // resettle-only.
    const canEditBillContent = !editRow?.finalBillPrinted || isSuperAdmin;
    const identityPayload = canEditBillContent
      ? { guestName: editForm.guestName, phone: editForm.phone, companyName: editForm.companyName, gstin: editForm.gstin, billingAddress: editForm.billingAddress, billingState: editForm.billingState, billingStateCode: editForm.billingStateCode, billingPincode: editForm.billingPincode }
      : {};

    const payload  = isWalkIn
      ? { ...identityPayload, ...(canEditBillContent ? { isCompanyGuest: editForm.isCompanyGuest } : {}), businessDate: editForm.businessDate, ...businessDateReasonPayload, ...resettlePayload }
      // billingAddress/billingState/billingStateCode/billingPincode (2026-08-23, agent.md) — now
      // saved for an accommodation bill too, same fields HotelTransaction gained so e-invoice
      // generation can read them directly off the bill instead of requiring the (possibly
      // already-checked-out, unreachable) booking's own copy.
      : { ...identityPayload, businessDate: editForm.businessDate, ...businessDateReasonPayload, ...resettlePayload };

    const thunk  = isWalkIn ? patchWalkInGuestInfoEntry : patchTransactionGuestInfoEntry;
    const result = await dispatch(thunk({ id: editRow._id, payload }));
    if (thunk.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to update', severity: 'error' }));
      return;
    }

    // Separate endpoint/thunk, only submitted for walkIn rows when the selected room actually
    // differs from what this bill is currently tagged to.
    if (isWalkIn) {
      const roomChanged = (editSelectedRoom?._id || '') !== (editRow.hotelBookingId || '');
      const clearingRoom = editSelectedRoom?._id === NONE_ROOM_OPTION._id;
      if (roomChanged && editSelectedRoom && !clearingRoom) {
        const roomResult = await dispatch(retagWalkInRoomEntry({
          id: editRow._id,
          hotelBookingId:  editSelectedRoom._id,
          hotelRoomNumber: editSelectedRoom.room?.roomNumber || '',
          guestName:       editSelectedRoom.guestName || '',
        }));
        if (retagWalkInRoomEntry.rejected.match(roomResult)) {
          dispatch(openSnackbar({ open: true, message: roomResult.payload?.message || 'Failed to update room', severity: 'error' }));
          return;
        }
      } else if (roomChanged && clearingRoom && editRow.hotelBookingId) {
        // "Not Applicable" (2026-08-11) — explicit untag, for a bill mistakenly tagged to a room.
        const roomResult = await dispatch(retagWalkInRoomEntry({
          id: editRow._id,
          hotelBookingId:  '',
          hotelRoomNumber: '',
          guestName:       editForm.guestName || '',
          clearRoom:       true,
        }));
        if (retagWalkInRoomEntry.rejected.match(roomResult)) {
          dispatch(openSnackbar({ open: true, message: roomResult.payload?.message || 'Failed to clear room tag', severity: 'error' }));
          return;
        }
      }
    }

    dispatch(openSnackbar({ open: true, message: pmChanged ? 'Bill details updated and payment re-settled' : 'Guest information updated', severity: 'success' }));
    setEditRow(null);
  };

  // search debounce
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(() => {
    dispatch(fetchHotelTransactions());
    dispatch(fetchWalkInTransactions());
    dispatch(fetchBookingTypes());
    dispatch(fetchBookings({})); // Point 22 Option B — Printed/Pending section
  }, [dispatch]);

  useEffect(() => { load(); }, [load]);

  // ── Combine + normalise ───────────────────────────────────────────────────
  const combined = useMemo(() => {
    const checkouts = (transactions || []).map((t) => ({ ...t, _type: 'checkout' }));
    const walkIns   = (walkInTransactions || []).map((t) => ({ ...t, _type: 'walkIn' }));
    return [...checkouts, ...walkIns].sort(
      (a, b) => new Date(billDateOf(b)) - new Date(billDateOf(a))
    );
  }, [transactions, walkInTransactions]);

  // ── Type tab counts ───────────────────────────────────────────────────────
  const typeCounts = useMemo(() => ({
    all:      combined.length,
    checkout: combined.filter((t) => t._type === 'checkout').length,
    walkIn:   combined.filter((t) => t._type === 'walkIn').length,
    pending:  combined.filter((t) => t.status === 'settlement_pending').length,
  }), [combined]);

  // ── Client-side filter ────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return combined.filter((tx) => {
      // type tab
      if (typeFilter === 'checkout' && tx._type !== 'checkout') return false;
      if (typeFilter === 'walkIn'   && tx._type !== 'walkIn')   return false;
      if (typeFilter === 'pending'  && tx.status !== 'settlement_pending') return false;

      // Other Services Due — a filter-panel option (2026-07-10), not a type tab, since it's
      // a status within the walkIn type, not a separate transaction type. btc-tagged unsettled
      // bills count as Due too, same as postToRoom (2026-08-12, brain.md §68).
      if (dueFilter && !(tx._type === 'walkIn' && (tx.postToRoom || tx.paymentMethod === 'btc') && !tx.settled)) return false;

      // payment method
      if (pmFilter !== 'all' && effectivePaymentMethod(tx) !== pmFilter) return false;

      // booking type (OTA/Direct/Corporate/etc., HotelBookingType master — 2026-08-15, agent.md)
      if (bookingTypeFilter && (tx.bookingTypeName || '') !== bookingTypeFilter) return false;

      // e-invoice (generated / applicable)
      if (!matchesEinvoiceFilter(einvoiceFilter, tx, !!printConfig?.einvoiceEnabled)) return false;

      // date range — dateFrom/dateTo are plain "YYYY-MM-DD" strings from a date picker. A
      // date-only string parses as UTC midnight (per JS spec), not local midnight — in IST
      // (UTC+5:30) that shifts the cutoff to 5:30 AM local, so a same-day filter (From = To)
      // wrongly excluded that whole day's bills. Appending an explicit local time-of-day (like
      // billDateOf() above already does) forces local-timezone parsing instead.
      const d = new Date(billDateOf(tx));
      if (dateFrom && d < new Date(`${dateFrom}T00:00:00`)) return false;
      if (dateTo)  { if (d > new Date(`${dateTo}T23:59:59.999`)) return false; }

      // search
      if (search) {
        const q = search.toLowerCase();
        if (
          !String(tx.billNo        || tx.invoiceNumber || '').toLowerCase().includes(q) &&
          !String(tx.guestName     || '').toLowerCase().includes(q) &&
          !String(tx.roomNumber    || '').toLowerCase().includes(q) &&
          !String(tx.companyName   || '').toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });
  }, [combined, typeFilter, pmFilter, bookingTypeFilter, dueFilter, einvoiceFilter, printConfig?.einvoiceEnabled, dateFrom, dateTo, search]);

  // ── Point 22, Option B (2026-09-26, user-approved) ──────────────────────────
  // "Printed – Payment Pending" — display-only, deliberately kept OUT of `combined`/`filtered`/
  // `totals` above (which stay sourced purely from settled transactions/walkIns, untouched by this)
  // so nothing here can ever inflate revenue/GST/Tally figures before a bill is actually settled.
  const pendingPrintedBookings = useMemo(
    () => (bookings || [])
      .filter((b) => b.status === 'checkedIn' && b.billDraft?.savedAt && !isBookingMergeInProgress(b, bookings))
      .sort((a, b) => new Date(b.billDraft.savedAt) - new Date(a.billDraft.savedAt)),
    [bookings]
  );

  // ── Summary totals ────────────────────────────────────────────────────────
  const totals = useMemo(() => ({
    total:   filtered.length,
    amount:  filtered.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    cash:    filtered.filter((r) => effectivePaymentMethod(r) === 'cash').reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    card:    filtered.filter((r) => effectivePaymentMethod(r) === 'card').reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    upi:     filtered.filter((r) => effectivePaymentMethod(r) === 'upi').reduce((s, r) =>  s + (Number(r.totalAmount) || 0), 0),
    pending: filtered.filter((r) => r.status === 'settlement_pending').reduce((s, r) => s + (Number(r.balanceDue || r.totalAmount) || 0), 0),
    otherServicesPending: filtered
      .filter((r) => r._type !== 'walkIn' && r.otherServicesPendingAmount > 0 && !r.otherServicesSettled)
      .reduce((s, r) => s + (Number(r.otherServicesPendingAmount) || 0), 0),
  }), [filtered]);

  const displayed = useMemo(
    () => rowsPerPage === -1 ? filtered : filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filtered, page, rowsPerPage]
  );

  const hasFilter = !!(dateFrom || dateTo || searchInput || pmFilter !== 'all' || bookingTypeFilter || dueFilter || einvoiceFilter !== 'all');

  const resetFilters = () => {
    setDateFrom(''); setDateTo('');
    setSearchInput(''); setSearch('');
    setPmFilter('all');
    setBookingTypeFilter('');
    setDueFilter(false);
    setEinvoiceFilter('all');
  };

  // ── Selection helpers ─────────────────────────────────────────────────────
  // Clear selection when filters change so stale IDs don't carry over
  useEffect(() => { setSelectedIds(new Set()); }, [typeFilter, pmFilter, bookingTypeFilter, dueFilter, einvoiceFilter, dateFrom, dateTo, search]);

  // Selects/deselects every row matching the current filter (all pages), not just the page on
  // screen — matches BillingRegister.jsx's toggleAll. The old page-only version silently capped a
  // "select all" to whatever rowsPerPage happened to be, so a full month's worth of bills (e.g.
  // 500) only ever got partially selected (and therefore exported) unless staff repeated the
  // checkbox on every page and remembered to stop at the last one.
  const allPageSelected = filtered.length > 0 && selectedIds.size === filtered.length;
  const somePageSelected = selectedIds.size > 0 && selectedIds.size < filtered.length;

  const toggleRow = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAllPage = () => {
    setSelectedIds(allPageSelected ? new Set() : new Set(filtered.map((r) => r._id)));
  };

  // ── Export ─────────────────────────────────────────────────────────────────
  // Report name + selected date range at the top, and column totals at the bottom (agent.md —
  // every exported report must carry these), matching what the on-screen summary cards already
  // show above the table.
  function exportSourceRows() {
    return selectedIds.size > 0 ? filtered.filter((r) => selectedIds.has(r._id)) : filtered;
  }

  function buildExportRows() {
    return exportSourceRows().map((tx, i) => {
      const isWalkIn = tx._type === 'walkIn';
      const split = paymentSplit(tx);
      const bd = billBreakdown(tx);
      return {
        sno: i + 1,
        date: fmtDate(billDateOf(tx)),
        billNo: tx.billNo || tx.invoiceNumber || '',
        type: isWalkIn ? 'Other Services' : 'Room Checkout',
        room: isWalkIn ? '—' : (tx.roomNumber || ''),
        guest: tx.guestName || '',
        bookingType: tx.bookingTypeName || '',
        phone: tx.phone || '',
        company: tx.companyName || '',
        gstin: tx.gstin || '',
        nightsServices: isWalkIn ? `${(tx.services || []).length} services` : (tx.nights || ''),
        subtotal: bd.subtotal.toFixed(2),
        cgst: bd.cgst.toFixed(2),
        sgst: bd.sgst.toFixed(2),
        roomTotal: bd.roomTotal ? bd.roomTotal.toFixed(2) : '',
        restaurantTotal: bd.restaurantFood ? bd.restaurantFood.toFixed(2) : '',
        barTotal: bd.restaurantBar ? bd.restaurantBar.toFixed(2) : '',
        otherServicesTotal: bd.otherServices ? bd.otherServices.toFixed(2) : '',
        total: (Number(tx.totalAmount) || 0).toFixed(2),
        advance: isWalkIn ? '' : (Number(tx.advancePaid) || 0).toFixed(2),
        balance: isWalkIn ? '' : (Number(tx.balanceDue) || 0).toFixed(2),
        cash: split.cash ? split.cash.toFixed(2) : '',
        card: split.card ? split.card.toFixed(2) : '',
        upi:  split.upi  ? split.upi.toFixed(2)  : '',
        paymentMethod: (effectivePaymentMethod(tx) || '').toUpperCase(),
        paymentDetails: tx.status === 'settlement_pending' ? '' : paymentDetailText(tx),
        status: tx.status === 'settlement_pending' ? 'BTC Pending' : 'Paid',
      };
    });
  }

  function buildExportTotals() {
    const rows = exportSourceRows();
    const colTotals = rows.reduce((acc, tx) => {
      const isWalkIn = tx._type === 'walkIn';
      const split = paymentSplit(tx);
      const bd = billBreakdown(tx);
      acc.subtotal         += bd.subtotal;
      acc.cgst             += bd.cgst;
      acc.sgst              += bd.sgst;
      acc.roomTotal         += bd.roomTotal;
      acc.restaurantTotal   += bd.restaurantFood;
      acc.barTotal           += bd.restaurantBar;
      acc.otherServicesTotal += bd.otherServices;
      acc.total    += Number(tx.totalAmount) || 0;
      acc.advance  += isWalkIn ? 0 : (Number(tx.advancePaid) || 0);
      acc.balance  += isWalkIn ? 0 : (Number(tx.balanceDue)  || 0);
      acc.cash     += split.cash;
      acc.card     += split.card;
      acc.upi      += split.upi;
      return acc;
    }, { subtotal: 0, cgst: 0, sgst: 0, roomTotal: 0, restaurantTotal: 0, barTotal: 0, otherServicesTotal: 0, total: 0, advance: 0, balance: 0, cash: 0, card: 0, upi: 0 });
    return {
      sno: '', date: '', billNo: 'Total', type: '', room: '', guest: '', bookingType: '', phone: '', company: '', gstin: '', nightsServices: '',
      subtotal: colTotals.subtotal.toFixed(2), cgst: colTotals.cgst.toFixed(2), sgst: colTotals.sgst.toFixed(2),
      roomTotal: colTotals.roomTotal.toFixed(2), restaurantTotal: colTotals.restaurantTotal.toFixed(2),
      barTotal: colTotals.barTotal.toFixed(2), otherServicesTotal: colTotals.otherServicesTotal.toFixed(2),
      total: colTotals.total.toFixed(2), advance: colTotals.advance.toFixed(2), balance: colTotals.balance.toFixed(2),
      cash: colTotals.cash.toFixed(2), card: colTotals.card.toFixed(2), upi: colTotals.upi.toFixed(2),
      paymentMethod: '', paymentDetails: '', status: '',
    };
  }

  function exportSubtitle() {
    const rangeLabel = dateFrom || dateTo
      ? `Date Range: ${dateFrom || '—'} to ${dateTo || '—'}`
      : 'Date Range: All';
    const rows = exportSourceRows();
    return `${rangeLabel} · ${rows.length} bill${rows.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Hotel Billing Register',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `hotel-billing-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Hotel Billing',
        title: 'Hotel Billing Register',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  // ── Settle handler ────────────────────────────────────────────────────────
  const handleSettle = async () => {
    if (!settleRow || !effectiveSettleMethod || !isSplitSettleValid) return;
    setSettling(true);
    const result = await dispatch(settleHotelTransactionEntry({
      id: settleRow._id, paymentMethod: effectiveSettleMethod,
      bankTransferDetails: settleMethod === 'banktransfer' && !isSplitSettle ? { bankName: settleBankName.trim(), utrId: settleBankUtrId.trim() } : undefined,
      upiDetails:  settleMethod === 'upi'  && !isSplitSettle ? { transactionId: settleUpiTxnId.trim(), app: settleUpiApp } : undefined,
      cardDetails: settleMethod === 'card' && !isSplitSettle ? { cardNo: settleCardNo.trim(), utrId: settleCardUtrId.trim() } : undefined,
      splitPayments: isSplitSettle ? splitSettleLegs.filter((p) => (parseFloat(p.amount) || 0) > 0) : undefined,
      // Payment Date (agent.md, 2026-10-22) — the actual collection date for this settlement.
      paymentDate: settlePaymentDate,
    }));
    setSettling(false);
    if (settleHotelTransactionEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to settle', severity: 'error' }));
      return;
    }
    const settled = result.payload;
    await printRoomCheckoutBill({ ...settled, paymentMethod: effectiveSettleMethod }, true);
    dispatch(openSnackbar({ open: true, message: `Bill ${settled.billNo} settled successfully`, severity: 'success' }));
    setSettleRow(null);
  };

  // ── Settle Other Services handler ─────────────────────────────────────────
  const handleSettleOtherServices = async () => {
    if (!otherServicesSettleRow || !otherServicesSettleMethod) return;
    setOtherServicesSettling(true);
    const result = await dispatch(settleOtherServicesEntry({
      id: otherServicesSettleRow._id, paymentMethod: otherServicesSettleMethod,
      bankTransferDetails: otherServicesSettleMethod === 'banktransfer' ? { bankName: osBankName.trim(), utrId: osBankUtrId.trim() } : undefined,
      upiDetails:  otherServicesSettleMethod === 'upi'  ? { transactionId: osUpiTxnId.trim(), app: osUpiApp } : undefined,
      cardDetails: otherServicesSettleMethod === 'card' ? { cardNo: osCardNo.trim(), utrId: osCardUtrId.trim() } : undefined,
      // Payment Date (agent.md, 2026-10-22) — the actual collection date for this settlement.
      paymentDate: otherServicesSettlePaymentDate,
    }));
    setOtherServicesSettling(false);
    if (settleOtherServicesEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to settle Other Services', severity: 'error' }));
      return;
    }
    const settled = result.payload;
    const w = window.open('', '_blank', 'width=900,height=700');
    if (w) {
      w.document.write(buildOtherServicesReceiptHtml({
        tx: settled,
        amount: Number(settled.otherServicesPendingAmount) || 0,
        paymentMethod: settled.otherServicesSettledMethod || otherServicesSettleMethod,
        settledAt: settled.otherServicesSettledAt,
        bankTransferDetails: settled.otherServicesSettledBankTransferDetails,
        upiDetails: settled.otherServicesSettledUpiDetails,
        cardDetails: settled.otherServicesSettledCardDetails,
        printConfig,
      }));
      w.document.close();
      setTimeout(() => w.print(), 300);
    }
    dispatch(openSnackbar({ open: true, message: `Other Services for bill ${otherServicesSettleRow.billNo} settled successfully`, severity: 'success' }));
    setOtherServicesSettleRow(null);
  };

  // ── Settle an individually-billed Other Services entry (postToRoom bill) ──────────────────
  const handleSettleWalkInBill = async () => {
    if (!walkInSettleRow || !effectiveWalkInSettleMethod || !isWisSplitValid) return;
    setWalkInSettling(true);
    const result = await dispatch(settleOtherServiceBillEntry({
      id: walkInSettleRow._id, paymentMethod: effectiveWalkInSettleMethod,
      bankTransferDetails: walkInSettleMethod === 'banktransfer' && !isWisSplit ? { bankName: wisBankName.trim(), utrId: wisBankUtrId.trim() } : undefined,
      upiDetails:  walkInSettleMethod === 'upi'  && !isWisSplit ? { transactionId: wisUpiTxnId.trim(), app: wisUpiApp } : undefined,
      cardDetails: walkInSettleMethod === 'card' && !isWisSplit ? { cardNo: wisCardNo.trim(), utrId: wisCardUtrId.trim() } : undefined,
      chequeDetails: walkInSettleMethod === 'cheque' && !isWisSplit ? { chequeNo: wisChequeNo.trim(), chequeDate: wisChequeDate, bankName: wisChequeBankName.trim() } : undefined,
      splitPayments: isWisSplit ? wisSplitLegs.filter((p) => (parseFloat(p.amount) || 0) > 0) : undefined,
      // Payment Date (agent.md, 2026-10-22) — the actual collection date for this settlement.
      paymentDate: walkInSettlePaymentDate,
    }));
    setWalkInSettling(false);
    if (settleOtherServiceBillEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to settle bill', severity: 'error' }));
      return;
    }
    const settled = result.payload;
    // BTC/HO Advance (2026-09-04, agent.md) — this is a reclassification, not a real payment
    // (settleOtherServiceBill deliberately leaves it unsettled server-side, see its own comment) —
    // printing "payment receipt" here would falsely tell the guest/company their bill was paid.
    const isDeferredChoice = effectiveWalkInSettleMethod === 'btc' || effectiveWalkInSettleMethod === 'hoadvance';
    if (!isDeferredChoice) {
      const w = window.open('', '_blank', 'width=900,height=700');
      if (w) {
        // Framed as a payment receipt (like §8.9's buildOtherServicesReceiptHtml), not the original
        // itemized bill — this bill was already issued when posted to the room; what's happening
        // now is collecting the amount that was left due, so the printout should say so.
        w.document.write(buildOtherServicesReceiptHtml({
          tx: {
            billNo: settled.billNo || settled.invoiceNumber, guestName: settled.guestName,
            roomNumber: settled.hotelRoomNumber, phone: settled.phone, companyName: settled.companyName,
            gstin: settled.gstin, billingAddress: settled.billingAddress,
            billingState: settled.billingState, billingStateCode: settled.billingStateCode, billingPincode: settled.billingPincode,
            // Same fix as the Reprint button below (2026-09-16, agent.md) — kept consistent even
            // though an e-invoice can't exist yet at the moment this settle-print fires.
            einvoiceStatus: settled.einvoiceStatus, irn: settled.irn,
            einvoiceAckNo: settled.einvoiceAckNo, einvoiceAckDate: settled.einvoiceAckDate,
            einvoiceQrImage: settled.einvoiceQrImage,
          },
          amount: Number(settled.totalAmount) || 0,
          paymentMethod: settled.settledMethod || effectiveWalkInSettleMethod,
          settledAt: settled.settledAt,
          bankTransferDetails: settled.bankTransferDetails,
          upiDetails: settled.upiDetails,
          cardDetails: settled.cardDetails,
          chequeDetails: settled.chequeDetails,
          splitPayments: settled.splitPayments,
          services: settled.services, subtotal: Number(settled.subtotal) || 0,
          discountAmount: Number(settled.discountAmount) || 0,
          cgstAmount: Number(settled.cgstAmount) || 0, sgstAmount: Number(settled.sgstAmount) || 0,
          roundOff: Number(settled.roundOff) || 0,
          printConfig,
        }));
        w.document.close();
      }
    }
    dispatch(openSnackbar({
      open: true,
      message: isDeferredChoice
        ? `Bill ${walkInSettleRow.billNo} moved to ${effectiveWalkInSettleMethod === 'btc' ? 'BTC' : 'HO Advance'} — no payment collected yet`
        : `Bill ${walkInSettleRow.billNo} settled successfully`,
      severity: 'success',
    }));
    setWalkInSettleRow(null);
  };

  // Reprint an already-settled Other Services receipt — a guest asking for another copy later
  // must still be answerable, so this reuses the stored settlement details instead of only ever
  // printing once at the moment of settling.
  const handleReprintOtherServicesReceipt = (tx) => {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(buildOtherServicesReceiptHtml({
      tx,
      amount: Number(tx.otherServicesPendingAmount) || 0,
      paymentMethod: tx.otherServicesSettledMethod,
      settledAt: tx.otherServicesSettledAt,
      bankTransferDetails: tx.otherServicesSettledBankTransferDetails,
      upiDetails: tx.otherServicesSettledUpiDetails,
      cardDetails: tx.otherServicesSettledCardDetails,
      printConfig,
    }));
    w.document.close();
    setTimeout(() => w.print(), 300);
  };

  // Print/reprint a room-checkout bill (`HotelTransaction`) with its Restaurant (Food/Bar) and
  // Banquet sections restored — those bills live independently on PosTransaction/
  // BanquetReservation, not snapshotted onto the transaction itself, so a plain reconstruction
  // from `tx` alone (as this used to do) always printed an empty Restaurant/Banquet section
  // regardless of what was actually included at checkout. Re-fetches the booking's bills and
  // keeps only the ones flagged settled via this hotel checkout (settledViaHotel/
  // billSettledViaHotel) — those are exactly the ones that were switched on and charged;
  // anything excluded at checkout was deliberately left unsettled and must not reappear here.
  // Also fixes Floor/Bed Type always showing "—" on reprint — HotelTransaction never stored
  // those, so `tx.room` (populated server-side, see getHotelTransactions) is used instead.
  // Reprint Options (2026-08-11) — an ad hoc "hide this section from THIS printout" control, on
  // top of (not instead of) what was actually settled. `overrides` only affects the HTML this one
  // print call renders — it never touches the stored HotelTransaction, so the actual settlement
  // (and every other report/reprint) is unaffected. Defaults to true/true/true (today's existing
  // "always show everything actually charged" behavior) whenever no override is given, so the
  // "Print BTC Bill" pre-settlement call site below is unaffected.
  // Extracted to HotelBillingDialog.jsx (2026-09-17, agent.md) so ConsolidatedBillingReport.jsx's
  // reprint shares this exact logic instead of maintaining its own copy that silently drifts —
  // see that function's comment for the history of fixes this consolidates.
  const printRoomCheckoutBill = (tx, isPaid, overrides = {}) =>
    printRoomCheckoutBillHtml(tx, { isPaid, overrides, printConfig, gstRegistered });

  const openReprintOptions = (tx, isPaid = true) => {
    setReprintOptionsRow(tx);
    setReprintIsPaid(isPaid);
    setReprintShowFood(true);
    setReprintShowBar(true);
    setReprintShowOtherServices(true);
    setReprintPlanSeparate(false);
  };

  const handleConfirmReprint = async () => {
    if (!reprintOptionsRow) return;
    await printRoomCheckoutBill(reprintOptionsRow, reprintIsPaid, {
      showRestaurantFood: reprintShowFood,
      showRestaurantBar: reprintShowBar,
      showOtherServices: reprintShowOtherServices,
      planSeparate: reprintPlanSeparate,
    });
    // Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort, never blocks the print itself.
    // Covers both the pre-settlement "Print BTC Bill" call site and the settled "Reprint" one, since
    // both funnel through this same confirm step.
    if (!reprintOptionsRow.finalBillPrinted) {
      hotelApi.markTransactionFinalPrinted(reprintOptionsRow._id)
        .then(() => dispatch(fetchHotelTransactions()))
        .catch(() => {});
    }
    setReprintOptionsRow(null);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Box>
      {/* Page header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2.5 }}>
        <Box>
          <Typography variant="h3" fontWeight={800}>Hotel Billing</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Room checkouts · Other services · Settlement pending
          </Typography>
        </Box>
        <Tooltip title="Refresh">
          <IconButton onClick={load} disabled={loading} size="small"
            sx={{ border: '1px solid rgba(148,163,184,0.3)', borderRadius: 2 }}>
            <RefreshRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      </Stack>

      {/* Summary cards */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {SUMMARY_CARDS.map((card) => {
          const val     = totals[card.key];
          const display = card.isCount ? val : `₹${Math.round(Number(val)).toLocaleString('en-IN')}`;
          return (
            <Grid key={card.key} size={{ xs: 6, sm: 4, md: 2 }}>
              <Paper sx={{ p: 1.75, borderRadius: 3, border: `1px solid ${card.border}`, bgcolor: card.bg }} elevation={0}>
                <Typography variant="caption" color="text.secondary" display="block">{card.label}</Typography>
                <Typography variant="h4" fontWeight={800} sx={{ mt: 0.5, color: card.color }}>{display}</Typography>
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      {/* Type filter tabs */}
      <Stack direction="row" spacing={0.75} sx={{ mb: 2, flexWrap: 'wrap' }} useFlexGap>
        {TYPE_TABS.map((tab) => {
          const active    = typeFilter === tab.id;
          const isPending = tab.id === 'pending';
          const count     = typeCounts[tab.id];
          return (
            <Chip key={tab.id}
              label={`${tab.label}${count > 0 ? ` (${count})` : ''}`}
              onClick={() => { setTypeFilter(tab.id); setPage(0); }}
              variant={active ? 'filled' : 'outlined'}
              color={active ? (isPending ? 'warning' : 'primary') : 'default'}
              sx={{ fontWeight: 700, fontSize: 12, cursor: 'pointer',
                ...(active && isPending && { bgcolor: '#f7931a', color: '#fff', borderColor: '#f7931a' }) }} />
          );
        })}
      </Stack>

      {/* Filters */}
      <Paper elevation={0} sx={{ mb: 2, borderRadius: 3, border: '1px solid rgba(148,163,184,0.18)', overflow: 'hidden' }}>
        {/* Toggle header */}
        <Stack direction="row" justifyContent="space-between" alignItems="center"
          onClick={() => setFiltersOpen((p) => !p)}
          sx={{
            px: 2, py: 1, cursor: 'pointer',
            bgcolor: filtersOpen ? '#f8fafc' : '#fff',
            borderBottom: filtersOpen ? '1px solid rgba(148,163,184,0.18)' : 'none',
            transition: 'background 0.15s',
            '&:hover': { bgcolor: 'rgba(99,102,241,0.04)' },
          }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TuneRoundedIcon sx={{ fontSize: 15, color: '#64748b' }} />
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: '#475569' }}>Filters</Typography>
            {hasFilter && (
              <Box sx={{
                minWidth: 18, height: 18, px: 0.5, borderRadius: 1,
                bgcolor: '#6366f1', display: 'grid', placeItems: 'center',
              }}>
                <Typography sx={{ fontSize: 10, fontWeight: 800, color: '#fff', lineHeight: 1 }}>
                  {(dateFrom ? 1 : 0) + (dateTo ? 1 : 0) + (searchInput ? 1 : 0) + (pmFilter !== 'all' ? 1 : 0) + (bookingTypeFilter ? 1 : 0) + (dueFilter ? 1 : 0)}
                </Typography>
              </Box>
            )}
          </Stack>
          {filtersOpen
            ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
            : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} />}
        </Stack>

        {/* Collapsible content */}
        <Collapse in={filtersOpen}>
          <Box sx={{ p: 2 }}>
            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
                <TextField size="small" fullWidth type="date" label="From Date"
                  value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(0); }}
                  InputLabelProps={{ shrink: true }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
                <TextField size="small" fullWidth type="date" label="To Date"
                  value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(0); }}
                  InputLabelProps={{ shrink: true }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" fullWidth placeholder="Search bill no, guest, room, company…"
                  value={searchInput} onChange={(e) => { setSearchInput(e.target.value); setPage(0); }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
                <TextField size="small" fullWidth select label="Booking Type" value={bookingTypeFilter}
                  onChange={(e) => { setBookingTypeFilter(e.target.value); setPage(0); }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}>
                  <MenuItem value="">All Booking Types</MenuItem>
                  {bookingTypes.map((t) => (
                    <MenuItem key={t._id} value={t.name}>{t.name}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {[{ id: 'all', label: 'All', color: '#6366f1' }, ...SETTLE_METHODS, { id: 'btc', label: 'BTC', color: '#f7931a' }].map((m) => (
                    <Chip key={m.id} size="small" label={m.label} clickable
                      onClick={() => { setPmFilter(m.id); setPage(0); }}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26,
                        border: `1.5px solid ${pmFilter === m.id ? m.color : 'rgba(148,163,184,0.3)'}`,
                        color:  pmFilter === m.id ? m.color : '#64748b',
                        bgcolor: pmFilter === m.id ? `${m.color}12` : 'transparent' }} />
                  ))}
                  <Chip size="small" label="Due only" clickable
                    onClick={() => { setDueFilter((v) => !v); setPage(0); }}
                    sx={{ fontWeight: 700, fontSize: 11, height: 26,
                      border: `1.5px solid ${dueFilter ? '#d97706' : 'rgba(148,163,184,0.3)'}`,
                      color:  dueFilter ? '#d97706' : '#64748b',
                      bgcolor: dueFilter ? 'rgba(217,119,6,0.1)' : 'transparent' }} />
                  {printConfig?.einvoiceEnabled && EINVOICE_FILTER_OPTIONS.filter((o) => o.value !== 'all').map((o) => (
                    <Chip key={o.value} size="small" label={o.label.replace(' (Generated + Applicable)', '')} clickable
                      onClick={() => { setEinvoiceFilter((v) => (v === o.value ? 'all' : o.value)); setPage(0); }}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26,
                        border: `1.5px solid ${einvoiceFilter === o.value ? '#0ea5e9' : 'rgba(148,163,184,0.3)'}`,
                        color:  einvoiceFilter === o.value ? '#0ea5e9' : '#64748b',
                        bgcolor: einvoiceFilter === o.value ? 'rgba(14,165,233,0.1)' : 'transparent' }} />
                  ))}
                  {hasFilter && (
                    <Chip size="small" label="Reset" clickable onClick={resetFilters}
                      icon={<FilterAltOffRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#ef4444',
                        borderColor: 'rgba(239,68,68,0.4)', bgcolor: 'rgba(239,68,68,0.06)', border: '1.5px solid' }} />
                  )}
                </Stack>
              </Grid>
            </Grid>
          </Box>
        </Collapse>
      </Paper>

      {/* Selection + export toolbar — only visible when rows are checked */}
      {selectedIds.size > 0 && (() => {
        const bulkEligible = filtered.filter((tx) =>
          selectedIds.has(tx._id) && !tx.finalBillPrinted && tx.gstin && tx.einvoiceStatus === 'none'
        );
        return (
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}
            sx={{ mb: 1, px: 2, py: 1, borderRadius: 2,
              bgcolor: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.2)' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Chip label={`${selectedIds.size} row${selectedIds.size !== 1 ? 's' : ''} selected`} size="small"
                sx={{ fontWeight: 700, fontSize: 12, bgcolor: 'rgba(99,102,241,0.12)', color: '#6366f1',
                  border: '1.5px solid rgba(99,102,241,0.3)' }} />
              <Button size="small" variant="text"
                onClick={() => setSelectedIds(new Set())}
                sx={{ fontSize: 12, color: '#94a3b8', textTransform: 'none', p: '2px 8px', minWidth: 0 }}>
                Clear
              </Button>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              {printConfig?.einvoiceEnabled && canGenerateEinvoice && bulkEligible.length > 0 && (
                <Button size="small" variant="outlined" disabled={bulkEinvoiceGenerating}
                  onClick={() => handleBulkGenerateEinvoice(bulkEligible)}
                  startIcon={bulkEinvoiceGenerating ? <CircularProgress size={13} sx={{ color: '#7C3AED' }} /> : <ReceiptLongRoundedIcon sx={{ fontSize: 15 }} />}
                  sx={{ fontSize: 12, textTransform: 'none', borderRadius: 2, color: '#7C3AED',
                    borderColor: 'rgba(124,58,237,0.4)', '&:hover': { bgcolor: 'rgba(124,58,237,0.06)', borderColor: '#7C3AED' } }}>
                  Generate E-Invoices ({bulkEligible.length})
                </Button>
              )}
              <ReportExportMenu
                label={`Export ${selectedIds.size} row${selectedIds.size !== 1 ? 's' : ''}`}
                exporting={exporting}
                onExportPdf={handleExportPdf}
                onExportExcel={handleExportExcel}
                sx={{ bgcolor: '#00695c', '&:hover': { bgcolor: '#004d40' } }}
              />
            </Stack>
          </Stack>
        );
      })()}

      {/* Table */}
      <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.18)' }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
            <CircularProgress size={36} thickness={4} />
          </Box>
        ) : (
          <TableContainer sx={{ maxHeight: '70vh', overflow: 'auto',
            // Thicker, always-visible scrollbar (both axes) — the browser-default thin scrollbar
            // was hard to grab/drag on a wide table like this one. height = horizontal scrollbar
            // thickness, width = vertical scrollbar thickness.
            '&::-webkit-scrollbar': { height: 14, width: 14 },
            '&::-webkit-scrollbar-track': { bgcolor: 'rgba(148,163,184,0.12)' },
            '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(0,105,92,0.45)', borderRadius: 7,
              border: '3px solid transparent', backgroundClip: 'padding-box',
              '&:hover': { bgcolor: 'rgba(0,105,92,0.65)' } },
            '&::-webkit-scrollbar-corner': { bgcolor: 'transparent' },
            // Firefox — no thumb-hover support, but same thickness/color intent
            scrollbarWidth: 'auto', scrollbarColor: 'rgba(0,105,92,0.45) rgba(148,163,184,0.12)' }}>
            <Table size="small" stickyHeader sx={{ tableLayout: 'fixed', width: '100%', minWidth: 2010 }}>
              <colgroup>
                <col style={{ width: 40  }} />
                <col style={{ width: 70  }} /> {/* S.No */}
                <col style={{ width: 90  }} />
                <col style={{ width: 160 }} /> {/* Bill No */}
                <col style={{ width: 90  }} /> {/* Room */}
                <col style={{ width: 130 }} /> {/* Guest */}
                <col style={{ width: 110 }} /> {/* Booking Type */}
                <col style={{ width: 85  }} /> {/* Nights */}
                <col style={{ width: 95  }} /> {/* Room Total */}
                <col style={{ width: 105 }} /> {/* Restaurant Total */}
                <col style={{ width: 90  }} /> {/* Bar Total */}
                <col style={{ width: 115 }} /> {/* Other Services Total */}
                <col style={{ width: 100 }} /> {/* Grand Total */}
                <col style={{ width: 100 }} /> {/* Advance Paid */}
                <col style={{ width: 100 }} /> {/* Balance Due */}
                <col style={{ width: 90  }} /> {/* Payment */}
                <col style={{ width: 85  }} /> {/* Cash */}
                <col style={{ width: 85  }} /> {/* Card */}
                <col style={{ width: 85  }} /> {/* UPI */}
                <col style={{ width: 150 }} /> {/* Payment Details */}
                <col style={{ width: 230 }} /> {/* Settlement / Action — widened 2026-11-02 to fit the added Edit Log icon without overlapping Received By */}
                <col style={{ width: 130 }} /> {/* Received By */}
              </colgroup>
              <TableHead>
                <TableRow sx={{ bgcolor: '#004d40' }}>
                  {/* Frozen columns are DESKTOP-ONLY (agent.md §10) — on a ~375px mobile screen,
                      pinning 360px of columns (checkbox+S.No+Date+Bill No) would leave almost no
                      width for the rest of the table to scroll into, making it unusable. Mobile
                      falls back to a plain horizontally-scrolling table, same as before this
                      feature — still gets the bounded-height container/sticky-header/thicker
                      scrollbar below, just without the left-pinning. */}
                  <TableCell padding="checkbox" sx={{ borderBottom: 'none', pl: 1,
                    bgcolor: '#004d40', ...(!isMobile && { position: 'sticky', left: 0, zIndex: 3 }) }}>
                    <Tooltip title={`Select all ${filtered.length} row${filtered.length !== 1 ? 's' : ''} matching current filters (all pages)`} arrow>
                      <Checkbox size="small"
                        checked={allPageSelected}
                        indeterminate={!allPageSelected && somePageSelected}
                        onChange={toggleAllPage}
                        sx={{ color: 'rgba(255,255,255,0.6)', '&.Mui-checked': { color: '#fff' },
                          '&.MuiCheckbox-indeterminate': { color: '#fff' }, p: 0.5 }} />
                    </Tooltip>
                  </TableCell>
                  {[
                    // First 3 columns pinned (frozen) so row identity (date + bill no.) stays
                    // visible while scrolling right through the payment columns — stickyLeft is
                    // each column's cumulative left offset, matching the colgroup widths above
                    // (checkbox 40 + S.No 70 + Date 90 = 200, where Bill No starts).
                    { label: 'S.No',                align: 'left',   stickyLeft: 40  },
                    { label: 'Date',                align: 'left',   stickyLeft: 110 },
                    { label: 'Bill No',             align: 'left',   stickyLeft: 200 },
                    { label: 'Room',                align: 'left'   },
                    { label: 'Guest',               align: 'left'   },
                    { label: 'Booking Type',        align: 'left'   },
                    { label: 'Nights',              align: 'center' },
                    { label: 'Room Total',          align: 'right'  },
                    { label: 'Restaurant Total',    align: 'right'  },
                    { label: 'Bar Total',           align: 'right'  },
                    { label: 'Other Services Total', align: 'right'  },
                    { label: 'Grand Total',         align: 'right'  },
                    { label: 'Advance Paid',        align: 'right'  },
                    { label: 'Balance Due',         align: 'right'  },
                    { label: 'Payment',             align: 'left'   },
                    { label: 'Cash',                align: 'right'  },
                    { label: 'Card',                align: 'right'  },
                    { label: 'UPI',                 align: 'right'  },
                    { label: 'Payment Details',     align: 'left'   },
                    { label: 'Settlement / Action', align: 'left'   },
                    { label: 'Received By',         align: 'left'   },
                  ].map(({ label, align, stickyLeft }) => (
                    <TableCell key={label} align={align}
                      sx={{ borderBottom: 'none', color: '#fff !important', fontWeight: 700,
                        fontSize: 12, letterSpacing: '0.4px', py: 1.25, whiteSpace: 'nowrap',
                        overflow: 'hidden', textOverflow: 'ellipsis',
                        // Table's stickyHeader prop injects its own background (theme paper/white)
                        // on every header cell so content doesn't show through while stuck — must
                        // override it back to the teal header color here, not just on the pinned
                        // (stickyLeft) columns, or the rest of the header row turns white on scroll.
                        bgcolor: '#004d40',
                        ...(stickyLeft != null && !isMobile && { position: 'sticky', left: stickyLeft, zIndex: 3 }),
                        ...(label === 'Bill No' && !isMobile && { boxShadow: '2px 0 4px rgba(0,0,0,0.08)' }) }}>
                      <Tooltip title={label} placement="top" arrow disableInteractive>
                        <span>{label}</span>
                      </Tooltip>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>

              <TableBody>
                {/* Printed – Payment Pending (Point 22, Option B, 2026-09-26) — shown directly in
                    the real register per user request (was a separate section above; user found
                    that confusing/inconsistent and wanted it "in our actual billing"). Deliberately
                    NOT part of `displayed`/`filtered`/`totals` (built purely from settled
                    transactions/walkIns) — these rows are rendered here standalone, so nothing
                    about totals/export/Tally/pagination COUNT changes; they just visually sit at
                    the top of every page. Same 22-column layout/sticky-column offsets as a real row
                    below so horizontal scroll still lines up. No checkbox (not selectable/exportable
                    — nothing settled yet to export), no settle actions (use Hotel Dashboard). */}
                {pendingPrintedBookings.map((b) => {
                  const expected = approxPendingBillTotal(b);
                  const advance = Number(b.advanceAmount) || 0;
                  const balance = Math.max(0, expected - advance);
                  const rowBg = '#fff7ed';
                  return (
                    <TableRow key={`pending-${b._id}`} sx={{ bgcolor: rowBg }}>
                      <TableCell padding="checkbox" sx={{ pl: 1, ...(!isMobile ? { position: 'sticky', left: 0, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }} />
                      <TableCell sx={{ color: '#94a3b8', fontSize: 12, ...(!isMobile ? { position: 'sticky', left: 40, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>
                        <ScheduleRoundedIcon sx={{ fontSize: 14, color: '#f7931a' }} />
                      </TableCell>
                      <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap', ...(!isMobile ? { position: 'sticky', left: 110, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>
                        {fmtDate(b.billDraft.savedAt)}
                      </TableCell>
                      <TableCell sx={{ ...(!isMobile ? { position: 'sticky', left: 200, zIndex: 1, bgcolor: rowBg, boxShadow: '2px 0 4px rgba(0,0,0,0.08)' } : { bgcolor: 'inherit' }) }}>
                        <Stack spacing={0.3}>
                          <Chip label={b.billDraft?.billNo || 'Draft'} size="small"
                            sx={{ fontWeight: 700, fontSize: 10, bgcolor: 'rgba(0,105,92,0.1)', color: '#00695c', height: 20, maxWidth: '100%' }} />
                          <Chip icon={<ScheduleRoundedIcon sx={{ fontSize: '10px !important' }} />}
                            label="Payment Pending" size="small"
                            sx={{ fontWeight: 700, fontSize: 9, height: 18, bgcolor: 'rgba(247,147,26,0.12)', color: '#f7931a', maxWidth: '100%' }} />
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 12.5 }}>{b.room?.roomNumber || '—'}</TableCell>
                      <TableCell sx={{ fontSize: 12.5 }} noWrap>{b.guestName || '—'}</TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{b.bookingType?.name || '—'}</TableCell>
                      <TableCell sx={{ fontSize: 12.5 }}>{nightsOfPendingBooking(b)}</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, color: '#94a3b8' }}>{rupee(expected)}</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, color: '#cbd5e1' }}>—</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, color: '#cbd5e1' }}>—</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, color: '#cbd5e1' }}>—</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 700, color: '#94a3b8' }}>≈ {rupee(expected)}</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, color: advance > 0 ? '#16a34a' : '#cbd5e1' }}>{rupee(advance)}</TableCell>
                      <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 700, color: '#f7931a' }}>≈ {rupee(balance)}</TableCell>
                      <TableCell>
                        <Chip label="NOT PAID" size="small"
                          sx={{ fontWeight: 700, fontSize: 9, height: 18, color: '#f7931a', bgcolor: 'rgba(247,147,26,0.12)', border: '1px solid rgba(247,147,26,0.3)' }} />
                      </TableCell>
                      <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                      <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                      <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                      <TableCell sx={{ fontSize: 11, color: '#cbd5e1' }}>—</TableCell>
                      <TableCell>
                        <Button size="small" onClick={() => navigate('/hotel/dashboard')}
                          sx={{ fontSize: 11, fontWeight: 700, textTransform: 'none', color: '#f7931a' }}>
                          Complete in Dashboard
                        </Button>
                      </TableCell>
                      <TableCell sx={{ color: '#cbd5e1' }}>—</TableCell>
                    </TableRow>
                  );
                })}
                {displayed.length === 0 && !pendingPrintedBookings.length ? (
                  <TableRow>
                    <TableCell colSpan={22} align="center" sx={{ py: 8, color: '#94a3b8' }}>
                      <ReceiptLongRoundedIcon sx={{ fontSize: 44, mb: 1.5, display: 'block', mx: 'auto', opacity: 0.35 }} />
                      No billing records found
                    </TableCell>
                  </TableRow>
                ) : displayed.map((tx, idx) => {
                  const pmStyle   = PM_COLOR[effectivePaymentMethod(tx)] || PM_COLOR.btc;
                  const pmDetail  = paymentDetailText(tx);
                  const isPending = tx.status === 'settlement_pending';
                  const isWalkIn  = tx._type === 'walkIn';
                  // btc-tagged unsettled bills are Due too, same as postToRoom (2026-08-12, brain.md §68).
                  // hoadvance added (2026-09-04, agent.md) — a bill redirected to HO Advance via
                  // the settle dialog (settleOtherServiceBill) is still unsettled and must stay
                  // visible/re-settleable here, same as btc, or it would silently vanish from
                  // every "Due" list with no way to ever collect the real payment for it later.
                  const isWalkInDue = isWalkIn && (tx.postToRoom || tx.paymentMethod === 'btc' || tx.paymentMethod === 'hoadvance') && !tx.settled;
                  const billNo    = tx.billNo || tx.invoiceNumber || '—';
                  const svcCount  = isWalkIn ? (tx.services || []).length : null;
                  const split     = paymentSplit(tx);
                  const bd        = billBreakdown(tx);

                  const isSelected = selectedIds.has(tx._id);
                  // Must be a genuinely OPAQUE color, never a low-alpha rgba() — the pinned
                  // checkbox/S.No/Date/Bill No cells below paint this same color explicitly so
                  // they fully occlude the non-pinned cells (Room/Guest/etc.) sliding underneath
                  // them on horizontal scroll. The previous rgba(...,0.04-0.06) tints (and the
                  // 90%-alpha odd-row stripe) let that text bleed through and visually overlap the
                  // pinned columns.
                  const rowBg = isSelected ? '#f0f0fd' : (isPending ? '#fff7ed' : (idx % 2 === 0 ? '#fff' : '#f8fafc'));
                  return (
                    <TableRow key={tx._id} hover selected={isSelected}
                      sx={{ '&:last-child td': { borderBottom: 0 }, bgcolor: rowBg, cursor: 'pointer' }}
                      onClick={() => toggleRow(tx._id)}>

                      {/* Checkbox — pinned (frozen) column on desktop only (agent.md §10 — see
                          the matching mobile-skip comment on the header row above). bgcolor set
                          explicitly to this row's own resolved rowBg (not 'inherit') so it stays
                          fully opaque regardless of how the parent TableRow's background resolves. */}
                      <TableCell padding="checkbox" sx={{ pl: 1, ...(!isMobile ? { position: 'sticky', left: 0, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }} onClick={(e) => e.stopPropagation()}>
                        <Checkbox size="small" checked={isSelected} onChange={() => toggleRow(tx._id)}
                          sx={{ p: 0.5, color: '#94a3b8', '&.Mui-checked': { color: '#6366f1' } }} />
                      </TableCell>

                      {/* S.No — pinned on desktop only */}
                      <TableCell sx={{ color: '#94a3b8', fontSize: 12, ...(!isMobile ? { position: 'sticky', left: 40, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>
                        {page * rowsPerPage + idx + 1}
                      </TableCell>

                      {/* Date — pinned on desktop only */}
                      <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap', ...(!isMobile ? { position: 'sticky', left: 110, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>
                        {fmtDate(billDateOf(tx))}
                      </TableCell>

                      {/* Bill No + type chip — pinned on desktop only, rightmost frozen column so
                          it gets the drop-shadow marking the edge of the frozen pane (matches header's) */}
                      <TableCell sx={{ ...(!isMobile ? { position: 'sticky', left: 200, zIndex: 1, bgcolor: rowBg, boxShadow: '2px 0 4px rgba(0,0,0,0.08)' } : { bgcolor: 'inherit' }) }}>
                        <Stack spacing={0.3}>
                          <Chip label={billNo} size="small"
                            sx={{ fontWeight: 700, fontSize: 10, bgcolor: 'rgba(0,105,92,0.1)', color: '#00695c', height: 20, maxWidth: '100%' }} />
                          {isWalkIn
                            ? <Chip icon={<MiscellaneousServicesRoundedIcon sx={{ fontSize: '10px !important' }} />}
                                label="Other Services" size="small"
                                sx={{ fontWeight: 700, fontSize: 9, height: 18, bgcolor: 'rgba(46,125,50,0.1)', color: '#2e7d32', maxWidth: '100%' }} />
                            : <Chip icon={<HotelRoundedIcon sx={{ fontSize: '10px !important' }} />}
                                label={(tx.paymentMethod || '').toUpperCase()} size="small"
                                sx={{ fontWeight: 700, fontSize: 9, height: 18, bgcolor: pmStyle.bg, color: pmStyle.color, maxWidth: '100%' }} />
                          }
                        </Stack>
                      </TableCell>

                      {/* Room */}
                      <TableCell sx={{ fontWeight: 600, fontSize: 13 }}>
                        {isWalkIn
                          ? (tx.hotelRoomNumber
                              ? <Typography sx={{ fontSize: 13, fontWeight: 600 }}>{tx.hotelRoomNumber}</Typography>
                              : <Typography sx={{ fontSize: 11, color: '#64748b' }}>—</Typography>)
                          : tx.roomNumber || '—'
                        }
                      </TableCell>

                      {/* Guest */}
                      <TableCell sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <Typography sx={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {tx.guestName || '—'}
                        </Typography>
                        {tx.companyName && (
                          <Typography sx={{ fontSize: 10, color: '#2563eb', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {tx.companyName}
                          </Typography>
                        )}
                      </TableCell>

                      {/* Booking Type (Direct/OTA/Corporate/etc., HotelBookingType master —
                          2026-08-15, agent.md) — looked up live from the source booking server-
                          side; blank for a true walk-in with no room/booking to look one up from. */}
                      <TableCell sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {tx.bookingTypeName
                          ? <Chip label={tx.bookingTypeName} size="small"
                              sx={{ fontWeight: 700, fontSize: 10, height: 20, bgcolor: 'rgba(124,58,237,0.1)', color: '#7c3aed', maxWidth: '100%' }} />
                          : <Typography sx={{ fontSize: 11, color: '#94a3b8' }}>—</Typography>}
                      </TableCell>

                      {/* Nights / Services */}
                      <TableCell align="center" sx={{ fontWeight: 600, fontSize: 13 }}>
                        {isWalkIn
                          ? <Typography sx={{ fontSize: 10, color: '#64748b' }}>{svcCount} svc</Typography>
                          : (tx.nights || '—')
                        }
                      </TableCell>

                      {/* Room Total */}
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: 12.5 }}>
                        {rupee(bd.roomTotal)}
                      </TableCell>

                      {/* Restaurant Total */}
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: 12.5, color: '#2e7d32' }}>
                        {rupee(bd.restaurantFood)}
                      </TableCell>

                      {/* Bar Total */}
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: 12.5, color: '#7c3aed' }}>
                        {rupee(bd.restaurantBar)}
                      </TableCell>

                      {/* Other Services Total */}
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: 12.5, color: '#F57C00' }}>
                        {rupee(bd.otherServices)}
                      </TableCell>

                      {/* Grand Total */}
                      <TableCell align="right"
                        sx={{ fontWeight: 800, color: '#00695c', whiteSpace: 'nowrap' }}>
                        {rupee(tx.totalAmount)}
                      </TableCell>

                      {/* Advance Paid */}
                      <TableCell align="right"
                        sx={{ color: '#16a34a', fontWeight: tx.advancePaid > 0 ? 700 : 400 }}>
                        {isWalkIn ? '—' : (
                          tx.advancePaid > 0 && tx.advancePaymentMethod ? (
                            <Tooltip title={[tx.advancePaymentMethod.toUpperCase(), advanceDetailText(tx)].filter(Boolean).join(' · ')} placement="top" arrow disableInteractive>
                              <span>{rupee(tx.advancePaid)}</span>
                            </Tooltip>
                          ) : rupee(tx.advancePaid)
                        )}
                      </TableCell>

                      {/* Balance Due — shows an explicit ₹0 rather than rupee()'s usual "—" for
                          zero (2026-08-24, user request): after the balanceDue accuracy fix, a
                          genuinely-zero balance needs to read as "confirmed zero", not blend in
                          with a walk-in row's unrelated blank "—". */}
                      <TableCell align="right"
                        sx={{ fontWeight: 700, color: isPending ? '#f7931a' : '#64748b' }}>
                        {isWalkIn ? '—' : `₹${Math.round(Number(tx.balanceDue) || 0).toLocaleString('en-IN')}`}
                      </TableCell>

                      {/* Payment chip */}
                      <TableCell>
                        <Chip
                          label={isPending ? 'BTC Pending' : (effectivePaymentMethod(tx) || '—').toUpperCase()}
                          size="small"
                          sx={{ fontWeight: 700, fontSize: 10, height: 22,
                            bgcolor: isPending ? 'rgba(247,147,26,0.1)' : (pmStyle.bg || 'rgba(22,163,74,0.1)'),
                            color:   isPending ? '#f7931a'              : (pmStyle.color || '#16a34a'),
                            border:  `1px solid ${isPending ? 'rgba(247,147,26,0.3)' : 'rgba(148,163,184,0.3)'}` }} />
                      </TableCell>

                      {/* Cash / Card / UPI — whole-bill-or-split-leg breakdown, mirrors Restaurant Billing Register */}
                      <TableCell align="right" sx={{ color: split.cash > 0 ? '#16a34a' : '#cbd5e1', fontWeight: split.cash > 0 ? 700 : 400 }}>
                        {rupee(split.cash)}
                      </TableCell>
                      <TableCell align="right" sx={{ color: split.card > 0 ? '#2563eb' : '#cbd5e1', fontWeight: split.card > 0 ? 700 : 400 }}>
                        {rupee(split.card)}
                      </TableCell>
                      <TableCell align="right" sx={{ color: split.upi > 0 ? '#7c3aed' : '#cbd5e1', fontWeight: split.upi > 0 ? 700 : 400 }}>
                        {rupee(split.upi)}
                      </TableCell>

                      {/* Payment Details — Card No./UTR, UPI Txn/App, or Bank Name/UTR; '—' when not applicable */}
                      <TableCell sx={{ maxWidth: 0 }}>
                        {!isPending && pmDetail ? (
                          <Tooltip title={pmDetail} placement="top" arrow disableInteractive>
                            <Typography variant="caption" sx={{ fontSize: 11, color: '#475569', fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {pmDetail}
                            </Typography>
                          </Tooltip>
                        ) : (
                          <Typography variant="caption" sx={{ fontSize: 11, color: '#cbd5e1' }}>—</Typography>
                        )}
                      </TableCell>

                      {/* Settlement / Action */}
                      <TableCell>
                        <Stack spacing={0.5}>
                        {isPending && !isWalkIn ? (
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Chip label="Pending" size="small"
                              sx={{ fontWeight: 700, fontSize: 10, height: 22,
                                bgcolor: 'rgba(247,147,26,0.1)', color: '#f7931a',
                                border: '1px solid rgba(247,147,26,0.3)' }} />
                            <Tooltip title="Settle Payment" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); setSettleRow(tx); setSettleMethod('');
                                  setSettleBankName(''); setSettleBankUtrId(''); setSettleUpiApp(''); setSettleUpiTxnId(''); setSettleCardNo(''); setSettleCardUtrId('');
                                  setIsSplitSettle(false); setSplitSettleLegs([emptySplitSettleLeg('cash'), emptySplitSettleLeg('card')]);
                                  setSettlePaymentDate(businessDateToday || toLocalDateStr(new Date())); }}
                                sx={{ color: '#f7931a', p: 0.4, border: '1px solid rgba(247,147,26,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(247,147,26,0.1)' } }}>
                                <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Print BTC Bill" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); openReprintOptions(tx, false); }}
                                sx={{ color: '#059669', p: 0.4, border: '1px solid rgba(5,150,105,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(5,150,105,0.1)' } }}>
                                <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden, not
                                disabled, once an e-invoice exists (agent.md §8: absent, not
                                zeroed-and-hidden). Cancel the e-invoice first. */}
                            {tx.einvoiceStatus !== 'generated' && (
                              // Post-Print Bill Lockdown (2026-09-11, agent.md) — this icon is never
                              // hidden; once finalBillPrinted, a non-Company-Admin still needs it to
                              // reach the Resettle/"Payment Option" section (the dialog itself hides
                              // the guest/company identity fields for them — see openEditDialog's
                              // dialog JSX). Only the label/icon changes to reflect that.
                              <Tooltip title={tx.finalBillPrinted && !isSuperAdmin ? 'Payment Option' : 'Edit Guest / Company Info'} arrow>
                                <IconButton size="small"
                                  onClick={(e) => { e.stopPropagation(); openEditDialog(tx); }}
                                  sx={{ color: '#7c3aed', p: 0.4, border: '1px solid rgba(124,58,237,0.3)',
                                    borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.08)' } }}>
                                  {tx.finalBillPrinted && !isSuperAdmin
                                    ? <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                                    : <DriveFileRenameOutlineRoundedIcon sx={{ fontSize: 14 }} />}
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title="Edit Log" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); setLogRow(tx); }}
                                sx={{ color: '#6a1b9a', p: 0.4, border: '1px solid rgba(106,27,154,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(106,27,154,0.08)' } }}>
                                <HistoryRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden once an
                                e-invoice exists; use the Cancel E-Invoice action (green check
                                icon) below instead. The server (voidHotelTransaction/
                                voidWalkInTransaction) allows Cancel Bill through again once the
                                e-invoice is past NIC's 24h cancel window (its own documented
                                fallback, since cancelling isn't possible past that window
                                either) — this icon stays hidden in that case too, client-side has
                                no cheap way to know the real generation timestamp
                                (EinvoiceRecord.generatedAt, not this row's own fields), so a
                                >24h-old e-invoiced bill currently needs a support/DB action to
                                delete. */}
                            {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — pre-print, Cancel
                                Bill stays exactly as it was (individual icon, any role with
                                bill-cancel-access). Once printed, it moves into the Operation Menu
                                and is Company-Admin-only — Manager loses it entirely at that point. */}
                            {!tx.finalBillPrinted ? (
                              canCancelBill && tx.einvoiceStatus !== 'generated' && (
                                <Tooltip title="Cancel Bill" arrow>
                                  <IconButton size="small"
                                    onClick={(e) => { e.stopPropagation(); setVoidRow(tx); setVoidReason(''); }}
                                    sx={{ color: '#DC2626', p: 0.4, border: '1px solid rgba(220,38,38,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(220,38,38,0.1)' } }}>
                                    <CancelRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            ) : (
                              isSuperAdmin && canCancelBill && tx.einvoiceStatus !== 'generated' && (
                                <Tooltip title="More Actions" arrow>
                                  <IconButton size="small"
                                    onClick={(e) => { e.stopPropagation(); setOpsMenuAnchorEl(e.currentTarget); setOpsMenuRow(tx); }}
                                    sx={{ color: '#475569', p: 0.4, border: '1px solid rgba(71,85,105,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(71,85,105,0.08)' } }}>
                                    <MoreVertRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            )}
                          </Stack>
                        ) : isWalkInDue ? (
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Chip label="Due" size="small"
                              sx={{ fontWeight: 700, fontSize: 10, height: 22,
                                bgcolor: 'rgba(217,119,6,0.1)', color: '#d97706',
                                border: '1px solid rgba(217,119,6,0.3)' }} />
                            <Tooltip title={tx.postToRoom ? 'Print Bill (unpaid — posted to room)' : 'Print Bill (unpaid — BTC)'} arrow>
                              <IconButton size="small"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const w = window.open('', '_blank', 'width=900,height=700');
                                  if (!w) return;
                                  w.document.write(buildWalkInReceiptHtml({
                                    invoiceNumber:  tx.billNo || tx.invoiceNumber,
                                    roomNumber:     tx.hotelRoomNumber,
                                    guestName:      tx.guestName,
                                    phone:          tx.phone,
                                    isCompanyGuest: tx.isCompanyGuest,
                                    companyName:    tx.companyName,
                                    gstin:          tx.gstin,
                                    billingAddress: tx.billingAddress,
                                    billingState:     tx.billingState,
                                    billingStateCode: tx.billingStateCode,
                                    billingPincode:   tx.billingPincode,
                                    services:       tx.services || [],
                                    subtotal:       Number(tx.subtotal)       || 0,
                                    discountAmount: Number(tx.discountAmount) || 0,
                                    cgstAmount:     Number(tx.cgstAmount)     || 0,
                                    sgstAmount:     Number(tx.sgstAmount)     || 0,
                                    roundOff:       Number(tx.roundOff)       || 0,
                                    totalAmount:    Number(tx.totalAmount)    || 0,
                                    paymentMethod:  tx.paymentMethod,
                                    splitPayments:  [],
                                    printConfig,
                                    billDate: tx.businessDate || null,
                                    einvoice: tx.einvoiceStatus === 'generated'
                                      ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
                                      : null,
                                  }));
                                  w.document.close();
                                  setTimeout(() => w.print(), 300);
                                  // Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort.
                                  if (!tx.finalBillPrinted) {
                                    hotelApi.markWalkInTransactionFinalPrinted(tx._id)
                                      .then(() => dispatch(fetchWalkInTransactions()))
                                      .catch(() => {});
                                  }
                                }}
                                sx={{ color: '#059669', p: 0.4, border: '1px solid rgba(5,150,105,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(5,150,105,0.1)' } }}>
                                <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Guest Account gate (2026-10-31, agent.md) — a bill still actively
                                tagged to a live room (hotelBookingId present) can no longer be
                                settled directly here; mirrors the Restaurant Billing Register's
                                identical gate. Untag it from Guest Account first (or settle it
                                there), which clears hotelBookingId and re-enables this button. */}
                            {tx.postToRoom && tx.hotelBookingId ? (
                              <Tooltip title="Still tagged to a room — untag it from Guest Account (or settle it there) first" arrow>
                                <span>
                                  <IconButton size="small" disabled
                                    sx={{ color: '#9CA3AF', p: 0.4, border: '1px solid #E5E7EB', borderRadius: 1.5 }}>
                                    <HotelRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            ) : (
                              <Tooltip title="Settle Payment" arrow>
                                <IconButton size="small"
                                  onClick={(e) => { e.stopPropagation(); setWalkInSettleRow(tx); setWalkInSettleMethod('');
                                    setWisBankName(''); setWisBankUtrId(''); setWisUpiApp(''); setWisUpiTxnId(''); setWisCardNo(''); setWisCardUtrId('');
                                    setWisChequeNo(''); setWisChequeDate(''); setWisChequeBankName('');
                                    setIsWisSplit(false); setWisSplitLegs([emptyWisSplitLeg('cash'), emptyWisSplitLeg('card')]);
                                    setWalkInSettlePaymentDate(businessDateToday || toLocalDateStr(new Date())); }}
                                  sx={{ color: '#d97706', p: 0.4, border: '1px solid rgba(217,119,6,0.3)',
                                    borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(217,119,6,0.1)' } }}>
                                  <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden, not
                                disabled, once an e-invoice exists (agent.md §8: absent, not
                                zeroed-and-hidden). Cancel the e-invoice first. */}
                            {tx.einvoiceStatus !== 'generated' && (
                              // Post-Print Bill Lockdown (2026-09-11, agent.md) — this icon is never
                              // hidden; once finalBillPrinted, a non-Company-Admin still needs it to
                              // reach the Resettle/"Payment Option" section (the dialog itself hides
                              // the guest/company identity fields for them — see openEditDialog's
                              // dialog JSX). Only the label/icon changes to reflect that.
                              <Tooltip title={tx.finalBillPrinted && !isSuperAdmin ? 'Payment Option' : 'Edit Guest / Company Info'} arrow>
                                <IconButton size="small"
                                  onClick={(e) => { e.stopPropagation(); openEditDialog(tx); }}
                                  sx={{ color: '#7c3aed', p: 0.4, border: '1px solid rgba(124,58,237,0.3)',
                                    borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.08)' } }}>
                                  {tx.finalBillPrinted && !isSuperAdmin
                                    ? <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                                    : <DriveFileRenameOutlineRoundedIcon sx={{ fontSize: 14 }} />}
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title="Edit Log" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); setLogRow(tx); }}
                                sx={{ color: '#6a1b9a', p: 0.4, border: '1px solid rgba(106,27,154,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(106,27,154,0.08)' } }}>
                                <HistoryRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden once an
                                e-invoice exists; use the Cancel E-Invoice action (green check
                                icon) below instead. The server (voidHotelTransaction/
                                voidWalkInTransaction) allows Cancel Bill through again once the
                                e-invoice is past NIC's 24h cancel window (its own documented
                                fallback, since cancelling isn't possible past that window
                                either) — this icon stays hidden in that case too, client-side has
                                no cheap way to know the real generation timestamp
                                (EinvoiceRecord.generatedAt, not this row's own fields), so a
                                >24h-old e-invoiced bill currently needs a support/DB action to
                                delete. */}
                            {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — pre-print, Cancel
                                Bill stays exactly as it was (individual icon, any role with
                                bill-cancel-access). Once printed, it moves into the Operation Menu
                                and is Company-Admin-only — Manager loses it entirely at that point. */}
                            {!tx.finalBillPrinted ? (
                              canCancelBill && tx.einvoiceStatus !== 'generated' && (
                                <Tooltip title="Cancel Bill" arrow>
                                  <IconButton size="small"
                                    onClick={(e) => { e.stopPropagation(); setVoidRow(tx); setVoidReason(''); }}
                                    sx={{ color: '#DC2626', p: 0.4, border: '1px solid rgba(220,38,38,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(220,38,38,0.1)' } }}>
                                    <CancelRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            ) : (
                              isSuperAdmin && canCancelBill && tx.einvoiceStatus !== 'generated' && (
                                <Tooltip title="More Actions" arrow>
                                  <IconButton size="small"
                                    onClick={(e) => { e.stopPropagation(); setOpsMenuAnchorEl(e.currentTarget); setOpsMenuRow(tx); }}
                                    sx={{ color: '#475569', p: 0.4, border: '1px solid rgba(71,85,105,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(71,85,105,0.08)' } }}>
                                    <MoreVertRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            )}
                            {/* GST E-Invoice on a Due (BTC/posted-to-room) bill (2026-09-16 fix,
                                agent.md) — a BTC bill can legitimately have an e-invoice generated
                                against it before it's ever collected/settled (invoiced now,
                                collected later is the whole point of BTC — see today's roundOff
                                fix). This Due branch never had these two icons at all, so once an
                                e-invoice WAS generated on a Due bill, "More Actions" hid itself
                                (its own condition requires einvoiceStatus !== 'generated', same as
                                the Paid branch) with nothing to replace it — leaving no way to
                                reach Cancel E-Invoice at all. Same icons/conditions as the Paid
                                branch below, copied for consistency. */}
                            {!tx.finalBillPrinted && printConfig?.einvoiceEnabled && tx.gstin && tx.einvoiceStatus === 'none' && canGenerateEinvoice && (
                              <Tooltip title="Generate E-Invoice" arrow>
                                <span>
                                  <IconButton size="small" disabled={einvoiceGeneratingId === tx._id}
                                    onClick={(e) => { e.stopPropagation(); handleGenerateEinvoice(tx); }}
                                    sx={{ color: '#7C3AED', p: 0.4, border: '1px solid rgba(124,58,237,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.1)' } }}>
                                    {einvoiceGeneratingId === tx._id
                                      ? <CircularProgress size={12} sx={{ color: '#7C3AED' }} />
                                      : <ReceiptLongRoundedIcon sx={{ fontSize: 14 }} />}
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                            {tx.einvoiceStatus === 'generated' && printConfig?.einvoiceEnabled && tx.gstin && (
                              <Tooltip title={`E-Invoice generated — IRN ${tx.irn}`} arrow>
                                <IconButton size="small" disabled={!canCancelEinvoice}
                                  onClick={(e) => { e.stopPropagation(); setEinvoiceCancelRow(tx); setEinvoiceCancelReason(''); }}
                                  sx={{ color: '#16A34A', p: 0.4, border: '1px solid rgba(22,163,74,0.3)',
                                    borderRadius: 1.5, '&:hover': canCancelEinvoice ? { bgcolor: 'rgba(22,163,74,0.1)' } : undefined }}>
                                  <TaskAltRoundedIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Stack>
                        ) : (
                          <Stack direction="row" spacing={0.5} alignItems="center">
                            <Chip label="Paid" size="small"
                              sx={{ fontWeight: 700, fontSize: 10, height: 22,
                                bgcolor: 'rgba(22,163,74,0.1)', color: '#16a34a',
                                border: '1px solid rgba(22,163,74,0.3)' }} />
                            <Tooltip title="Reprint" arrow>
                              <IconButton size="small"
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  if (isWalkIn && (tx.postToRoom || tx.paymentMethod === 'btc')) {
                                    // Was Due, settled later — reprint the payment receipt, not
                                    // the original itemized bill (matches handleSettleWalkInBill).
                                    const w = window.open('', '_blank', 'width=900,height=700');
                                    if (!w) return;
                                    w.document.write(buildOtherServicesReceiptHtml({
                                      tx: {
                                        billNo: tx.billNo || tx.invoiceNumber, guestName: tx.guestName,
                                        roomNumber: tx.hotelRoomNumber, phone: tx.phone, companyName: tx.companyName,
                                        gstin: tx.gstin, billingAddress: tx.billingAddress,
                                        billingState: tx.billingState, billingStateCode: tx.billingStateCode, billingPincode: tx.billingPincode,
                                        // GST E-Invoice (2026-09-16 fix, agent.md) — this inner tx
                                        // object was missing these 5 fields entirely, so the
                                        // template's own `tx.einvoiceStatus === 'generated'` check
                                        // (further down in buildOtherServicesReceiptHtml) was always
                                        // false here even for an already-e-invoiced bill, silently
                                        // dropping the QR/IRN/Ack block on reprint. Confirmed live:
                                        // Sinclairs bill SLGMIS/26/434.
                                        einvoiceStatus: tx.einvoiceStatus, irn: tx.irn,
                                        einvoiceAckNo: tx.einvoiceAckNo, einvoiceAckDate: tx.einvoiceAckDate,
                                        einvoiceQrImage: tx.einvoiceQrImage,
                                      },
                                      amount: Number(tx.totalAmount) || 0,
                                      paymentMethod: tx.settledMethod || tx.paymentMethod,
                                      settledAt: tx.settledAt,
                                      services: tx.services, subtotal: Number(tx.subtotal) || 0,
                                      discountAmount: Number(tx.discountAmount) || 0,
                                      cgstAmount: Number(tx.cgstAmount) || 0, sgstAmount: Number(tx.sgstAmount) || 0,
                                      roundOff: Number(tx.roundOff) || 0,
                                      printConfig,
                                    }));
                                    w.document.close();
                                    setTimeout(() => w.print(), 300);
                                    // Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort.
                                    if (!tx.finalBillPrinted) {
                                      hotelApi.markWalkInTransactionFinalPrinted(tx._id)
                                        .then(() => dispatch(fetchWalkInTransactions()))
                                        .catch(() => {});
                                    }
                                  } else if (isWalkIn) {
                                    const w = window.open('', '_blank', 'width=900,height=700');
                                    if (!w) return;
                                    w.document.write(buildWalkInReceiptHtml({
                                      invoiceNumber:  tx.billNo || tx.invoiceNumber,
                                      roomNumber:     tx.hotelRoomNumber,
                                      guestName:      tx.guestName,
                                      phone:          tx.phone,
                                      isCompanyGuest: tx.isCompanyGuest,
                                      companyName:    tx.companyName,
                                      gstin:          tx.gstin,
                                      billingAddress: tx.billingAddress,
                                      billingState:     tx.billingState,
                                      billingStateCode: tx.billingStateCode,
                                      billingPincode:   tx.billingPincode,
                                      services:       tx.services || [],
                                      subtotal:       Number(tx.subtotal)       || 0,
                                      discountAmount: Number(tx.discountAmount) || 0,
                                      cgstAmount:     Number(tx.cgstAmount)     || 0,
                                      sgstAmount:     Number(tx.sgstAmount)     || 0,
                                      roundOff:       Number(tx.roundOff)       || 0,
                                      totalAmount:    Number(tx.totalAmount)    || 0,
                                      paymentMethod:  tx.paymentMethod,
                                      splitPayments:  tx.splitPayments || [],
                                      printConfig,
                                      billDate: tx.businessDate || null,
                                      einvoice: tx.einvoiceStatus === 'generated'
                                        ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
                                        : null,
                                    }));
                                    w.document.close();
                                    setTimeout(() => w.print(), 300);
                                    // Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort.
                                    if (!tx.finalBillPrinted) {
                                      hotelApi.markWalkInTransactionFinalPrinted(tx._id)
                                        .then(() => dispatch(fetchWalkInTransactions()))
                                        .catch(() => {});
                                    }
                                  } else {
                                    // Reprint Options (2026-08-11) — room-checkout bills can have
                                    // Restaurant/Bar/Other Services sections, so offer the
                                    // include/exclude dialog instead of printing immediately; the
                                    // two branches above (walk-in receipts) have no such sections.
                                    openReprintOptions(tx);
                                  }
                                }}
                                sx={{ color: '#059669', p: 0.4, border: '1px solid rgba(5,150,105,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(5,150,105,0.1)' } }}>
                                <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden, not
                                disabled, once an e-invoice exists (agent.md §8: absent, not
                                zeroed-and-hidden). Cancel the e-invoice first. */}
                            {tx.einvoiceStatus !== 'generated' && (
                              // Post-Print Bill Lockdown (2026-09-11, agent.md) — this icon is never
                              // hidden; once finalBillPrinted, a non-Company-Admin still needs it to
                              // reach the Resettle/"Payment Option" section (the dialog itself hides
                              // the guest/company identity fields for them — see openEditDialog's
                              // dialog JSX). Only the label/icon changes to reflect that.
                              <Tooltip title={tx.finalBillPrinted && !isSuperAdmin ? 'Payment Option' : 'Edit Guest / Company Info'} arrow>
                                <IconButton size="small"
                                  onClick={(e) => { e.stopPropagation(); openEditDialog(tx); }}
                                  sx={{ color: '#7c3aed', p: 0.4, border: '1px solid rgba(124,58,237,0.3)',
                                    borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.08)' } }}>
                                  {tx.finalBillPrinted && !isSuperAdmin
                                    ? <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                                    : <DriveFileRenameOutlineRoundedIcon sx={{ fontSize: 14 }} />}
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title="Edit Log" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); setLogRow(tx); }}
                                sx={{ color: '#6a1b9a', p: 0.4, border: '1px solid rgba(106,27,154,0.3)',
                                  borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(106,27,154,0.08)' } }}>
                                <HistoryRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden once an
                                e-invoice exists; use the Cancel E-Invoice action (green check
                                icon) below instead. The server (voidHotelTransaction/
                                voidWalkInTransaction) allows Cancel Bill through again once the
                                e-invoice is past NIC's 24h cancel window (its own documented
                                fallback, since cancelling isn't possible past that window
                                either) — this icon stays hidden in that case too, client-side has
                                no cheap way to know the real generation timestamp
                                (EinvoiceRecord.generatedAt, not this row's own fields), so a
                                >24h-old e-invoiced bill currently needs a support/DB action to
                                delete. */}
                            {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — pre-print, Cancel
                                Bill stays exactly as it was (individual icon, any role with
                                bill-cancel-access). Once printed, it moves into the Operation Menu
                                and is Company-Admin-only — Manager loses it entirely at that point. */}
                            {!tx.finalBillPrinted ? (
                              canCancelBill && tx.einvoiceStatus !== 'generated' && (
                                <Tooltip title="Cancel Bill" arrow>
                                  <IconButton size="small"
                                    onClick={(e) => { e.stopPropagation(); setVoidRow(tx); setVoidReason(''); }}
                                    sx={{ color: '#DC2626', p: 0.4, border: '1px solid rgba(220,38,38,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(220,38,38,0.1)' } }}>
                                    <CancelRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            ) : (
                              // Post-Print Bill Lockdown — this trigger also covers the e-invoice
                              // actions below (moved into the same menu once printed), so it must
                              // show whenever EITHER Cancel Bill OR an e-invoice action would apply.
                              isSuperAdmin && (canCancelBill || (printConfig?.einvoiceEnabled && tx.gstin)) && tx.einvoiceStatus !== 'generated' && (
                                <Tooltip title="More Actions" arrow>
                                  <IconButton size="small"
                                    onClick={(e) => { e.stopPropagation(); setOpsMenuAnchorEl(e.currentTarget); setOpsMenuRow(tx); }}
                                    sx={{ color: '#475569', p: 0.4, border: '1px solid rgba(71,85,105,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(71,85,105,0.08)' } }}>
                                    <MoreVertRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            )}
                            {/* GST E-Invoice (2026-08-23) — only ever shown on a bill that already
                                has a customer GSTIN (B2B); absent otherwise, never disabled
                                (agent.md §8 — a non-GSTIN bill legally cannot get an IRN).
                                Post-Print Bill Lockdown (2026-09-11) — hidden once finalBillPrinted;
                                Company Admin reaches the same actions via the Operation Menu above,
                                Manager loses them entirely at that point (cancelling an IRN when the
                                bill printed is unaffected — that stays gated on isSuperAdmin either
                                way, so cancelEinvoice's condition below is intentionally untouched). */}
                            {!tx.finalBillPrinted && printConfig?.einvoiceEnabled && tx.gstin && tx.einvoiceStatus === 'none' && canGenerateEinvoice && (
                              <Tooltip title="Generate E-Invoice" arrow>
                                <span>
                                  <IconButton size="small" disabled={einvoiceGeneratingId === tx._id}
                                    onClick={(e) => { e.stopPropagation(); handleGenerateEinvoice(tx); }}
                                    sx={{ color: '#7C3AED', p: 0.4, border: '1px solid rgba(124,58,237,0.3)',
                                      borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.1)' } }}>
                                    {einvoiceGeneratingId === tx._id
                                      ? <CircularProgress size={12} sx={{ color: '#7C3AED' }} />
                                      : <ReceiptLongRoundedIcon sx={{ fontSize: 14 }} />}
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                            {tx.einvoiceStatus === 'generated' && printConfig?.einvoiceEnabled && tx.gstin && (
                              <Tooltip title={`E-Invoice generated — IRN ${tx.irn}`} arrow>
                                <IconButton size="small" disabled={!canCancelEinvoice}
                                  onClick={(e) => { e.stopPropagation(); setEinvoiceCancelRow(tx); setEinvoiceCancelReason(''); }}
                                  sx={{ color: '#16A34A', p: 0.4, border: '1px solid rgba(22,163,74,0.3)',
                                    borderRadius: 1.5, '&:hover': canCancelEinvoice ? { bgcolor: 'rgba(22,163,74,0.1)' } : undefined }}>
                                  <TaskAltRoundedIcon sx={{ fontSize: 14 }} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Stack>
                        )}
                        {!isWalkIn && tx.otherServicesPendingAmount > 0 && !tx.otherServicesSettled && (
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Chip label={`Other Svc: ${rupee(tx.otherServicesPendingAmount)}`} size="small"
                              sx={{ fontWeight: 700, fontSize: 9, height: 20, bgcolor: 'rgba(124,58,237,0.1)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.3)' }} />
                            <Tooltip title="Settle Other Services (excluded at checkout)" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); setOtherServicesSettleRow(tx); setOtherServicesSettleMethod('');
                                  setOsBankName(''); setOsBankUtrId(''); setOsUpiApp(''); setOsUpiTxnId(''); setOsCardNo(''); setOsCardUtrId('');
                                  setOtherServicesSettlePaymentDate(businessDateToday || toLocalDateStr(new Date())); }}
                                sx={{ color: '#7c3aed', p: 0.4, border: '1px solid rgba(124,58,237,0.3)', borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.1)' } }}>
                                <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        )}
                        {/* Stays visible after settling too — a guest asking for the receipt
                            again later must still be answerable, so the record + reprint action
                            don't disappear once collected. */}
                        {!isWalkIn && tx.otherServicesPendingAmount > 0 && tx.otherServicesSettled && (
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Chip label={`Other Svc: Settled (${rupee(tx.otherServicesPendingAmount)})`} size="small"
                              sx={{ fontWeight: 700, fontSize: 9, height: 20, bgcolor: 'rgba(124,58,237,0.08)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.2)' }} />
                            <Tooltip title="Reprint Other Services Receipt" arrow>
                              <IconButton size="small"
                                onClick={(e) => { e.stopPropagation(); handleReprintOtherServicesReceipt(tx); }}
                                sx={{ color: '#7c3aed', p: 0.4, border: '1px solid rgba(124,58,237,0.2)', borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(124,58,237,0.08)' } }}>
                                <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        )}
                        </Stack>
                      </TableCell>

                      {/* Received By — whoever's session last touched settledBy: the original
                          checkout staff, or whoever later collected a BTC/due bill via
                          settleHotelTransaction/settleOtherServiceBill. */}
                      <TableCell sx={{ fontSize: 11.5, color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {tx.settledBy?.name || '—'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {!loading && filtered.length > 0 && (
          <TablePagination
            component="div"
            count={filtered.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(Number(e.target.value)); setPage(0); }}
            rowsPerPageOptions={[25, 100, 200, { label: 'All', value: -1 }]}
            labelRowsPerPage="Show:"
            sx={{ borderTop: '1px solid rgba(148,163,184,0.15)', '& .MuiTablePagination-select': { fontWeight: 700 } }}
          />
        )}
      </Paper>

      {/* ── Edit Guest / Company Info Dialog ── */}
      <Dialog
        open={Boolean(editRow)}
        onClose={() => { if (mutating) return; setEditRow(null); }}
        maxWidth="xs" fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <PersonRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Edit Bill Details</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editRow?.billNo || editRow?.invoiceNumber} · guest / GST / payment
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setEditRow(null)} disabled={mutating}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2,
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — every "content" field below
                (identity/company/rate) is Company-Admin-only once finalBillPrinted; Business
                Date + Re-Settle Payment further down stay open to any role that can reach this
                dialog, since those aren't changes to what the guest was billed. */}
            {(!editRow?.finalBillPrinted || isSuperAdmin) && (
              <>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest Name</Typography>
                  <TextField fullWidth size="small" value={editForm.guestName}
                    onChange={(e) => setEditForm((f) => ({ ...f, guestName: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone</Typography>
                  <TextField fullWidth size="small" value={editForm.phone}
                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </>
            )}
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                Business Date — which day's reports this bill counts under
              </Typography>
              <TextField fullWidth size="small" type="date" value={editForm.businessDate}
                InputLabelProps={{ shrink: true }}
                onChange={(e) => setEditForm((f) => ({ ...f, businessDate: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
            {editForm.businessDate !== editOriginalBusinessDate && (
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
                  Reason for Bill Date Change *
                </Typography>
                <TextField fullWidth size="small" value={editBusinessDateReason}
                  placeholder="e.g. Guest paid a day late, correcting to actual date"
                  onChange={(e) => setEditBusinessDateReason(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            )}

            {(!editRow?.finalBillPrinted || isSuperAdmin) && (
            <>
            <Divider />

            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company Name</Typography>
              <TextField fullWidth size="small" value={editForm.companyName}
                onChange={(e) => setEditForm((f) => ({ ...f, companyName: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
            {/* GstinField has its own floating label + checksum validation + auto-fill (2026-08-23,
                agent.md — matches BillingRegister.jsx's identical fix). onAutoFill only actually
                lands on the save payload for a walkIn row (the non-walkIn/accommodation payload
                below never includes billingAddress/billingState/etc — those come from the
                booking's own edit dialog instead), but wiring it unconditionally is harmless and
                gives free company-name auto-fill on accommodation edits too. */}
            <GstinField fullWidth size="small" label="GSTIN"
              value={editForm.gstin}
              onChange={(e) => setEditForm((f) => ({ ...f, gstin: e.target.value }))}
              onAutoFill={(data) => setEditForm((f) => ({
                ...f,
                companyName:      data.tradeName || data.legalName || f.companyName,
                billingAddress:   data.address   || f.billingAddress,
                billingState:     data.state     || f.billingState,
                billingStateCode: data.stateCode || f.billingStateCode,
                billingPincode:   data.pincode   || f.billingPincode,
              }))}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />

            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Billing Address</Typography>
              <TextField fullWidth size="small" multiline rows={2} value={editForm.billingAddress}
                onChange={(e) => setEditForm((f) => ({ ...f, billingAddress: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
            {/* State/State Code/PIN (2026-08-23, agent.md) — required for GST e-invoice
                generation. Previously only shown for a walk-in ("Other Services") bill; a regular
                room/accommodation bill had no way to enter these at all from this dialog (they
                used to only live on the booking's own pre-checkout edit dialog, unreachable once
                checked out) — HotelTransaction gained its own billingAddress/billingState/
                billingStateCode/billingPincode fields so both bill types can be corrected here. */}
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12, sm: 5 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>State</Typography>
                  <TextField fullWidth size="small" value={editForm.billingState}
                    onChange={(e) => setEditForm((f) => ({ ...f, billingState: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>State Code</Typography>
                  <TextField fullWidth size="small" value={editForm.billingStateCode}
                    onChange={(e) => setEditForm((f) => ({ ...f, billingStateCode: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>PIN Code</Typography>
                  <TextField fullWidth size="small" value={editForm.billingPincode}
                    onChange={(e) => setEditForm((f) => ({ ...f, billingPincode: e.target.value }))}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>

            {/* Full Edit — entire booking (2026-09-11, agent.md — explicit "full edit access...
                which should be when we book room you know full edit access, not a portion")
                — opens the SAME comprehensive form used to create/check-in the booking
                (HotelRoomBookingDialog): guest identity, foreigner/passport/visa, stay dates, room
                rate periods, food plan, extra bed, pax, company/GST, advance payment, special
                instructions/requests, additional guests, documents, complimentary — everything the
                stay was originally booked with. Saves through the existing updateBooking endpoint
                (its own field-level editLog); this bill's room-charge/GST/total snapshot is then
                re-derived from the saved rate periods and synced onto the transaction so the
                Billing Register reflects the same correction. Not offered for a walkIn (Other
                Services) row — those aren't tied to a room stay. */}
            {editRow && editRow._type !== 'walkIn' && (
              <>
                <Divider />
                <Stack spacing={1} sx={{ px: 2, py: 1.5, borderRadius: 2, bgcolor: '#f3e8fd', border: '1px solid #d8b4fe' }}>
                  <Typography variant="overline" sx={{ fontWeight: 800, color: '#6a1b9a', fontSize: 11, letterSpacing: '0.6px' }}>
                    Full Edit — Guest, Stay &amp; Rate Details (Super Admin)
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Opens the full check-in form for this stay — guest details, dates, room rate, food plan, extra bed, company/GST, advance payment and more. This bill's amount and GST are recomputed from what you save there.
                  </Typography>
                  <Button variant="contained" size="small" disabled={fullBookingLoading} onClick={openFullBookingEditor}
                    startIcon={fullBookingLoading ? <CircularProgress size={14} color="inherit" /> : <DriveFileRenameOutlineRoundedIcon fontSize="small" />}
                    sx={{ alignSelf: 'flex-start', borderRadius: 2, background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)' }}>
                    {fullBookingLoading ? 'Loading…' : 'Open Full Edit'}
                  </Button>
                </Stack>
              </>
            )}

            {editRow?._type === 'walkIn' && (
              <>
                {/* Full Edit — Services (2026-09-19, agent.md, explicit request) — Super Admin
                    only, unconditionally (not gated on finalBillPrinted like the identity fields
                    above; this is a separate, stricter restriction the user asked for by name). */}
                {isSuperAdmin && (
                  <Stack spacing={1} sx={{ px: 2, py: 1.5, borderRadius: 2, bgcolor: '#f3e8fd', border: '1px solid #d8b4fe' }}>
                    <Typography variant="overline" sx={{ fontWeight: 800, color: '#6a1b9a', fontSize: 11, letterSpacing: '0.6px' }}>
                      Full Edit — Services (Super Admin)
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Correct the actual service line items on this bill — add, remove, or change name/amount/GST rate. Recomputes the bill total.
                    </Typography>
                    <Button variant="contained" size="small" onClick={openServicesEditor}
                      startIcon={<DriveFileRenameOutlineRoundedIcon fontSize="small" />}
                      sx={{ alignSelf: 'flex-start', borderRadius: 2, background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)' }}>
                      Open Full Edit — Services
                    </Button>
                  </Stack>
                )}
                <FormControlLabel
                  control={<Switch checked={editForm.isCompanyGuest} size="small"
                    onChange={(e) => setEditForm((f) => ({ ...f, isCompanyGuest: e.target.checked }))} />}
                  label={<Typography variant="caption" sx={{ fontWeight: 700 }}>Company Billing</Typography>} />

                {/* "Change Room" (2026-07-10) — fixes a bill mistakenly posted/tagged to the
                    wrong room. Does not change how or whether it's paid. */}
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#1565c0' }}>Hotel Room Tag</Typography>
                  <Autocomplete
                    options={editHotelBookings}
                    getOptionLabel={(b) => (b._id === NONE_ROOM_OPTION._id ? 'Not Applicable' : `Room ${b.room?.roomNumber || '?'} — ${b.guestName}`)}
                    isOptionEqualToValue={(opt, val) => opt._id === val._id}
                    value={editSelectedRoom}
                    onChange={(_, val) => setEditSelectedRoom(val)}
                    loading={editRoomLoading}
                    disableClearable
                    noOptionsText="No checked-in guests found"
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        size="small"
                        placeholder="Search by room number or guest name…"
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                      />
                    )}
                  />
                </Stack>
              </>
            )}
            </>
            )}

            {/* Re-Settle (2026-07-14) — correct how an already-settled bill was actually paid.
                Hidden for a bill with nothing settled yet (BTC still pending / Other Services
                still Due) — those go through the dedicated Settle actions instead. */}
            {editRow && resettleInfo(editRow).canResettle && (
              <>
                <Divider />
                <Stack spacing={0.75}>
                  <Typography variant="overline" sx={{ fontWeight: 800, color: '#6a1b9a', fontSize: 11, letterSpacing: '0.6px' }}>
                    Re-Settle Payment
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                    Corrects how this bill was paid — amounts are never changed.
                  </Typography>
                </Stack>

                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ p: 1.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
                    <Typography variant="caption" color="text.secondary">Record as multiple methods</Typography>
                  </Box>
                  <Switch checked={isEditSplit} onChange={(e) => setIsEditSplit(e.target.checked)} color="warning" />
                </Stack>

                {isEditSplit && (
                  <Stack spacing={1.5}>
                    {editSplitLegs.map((sp, idx) => (
                      <Box key={idx} sx={{ p: 1, borderRadius: 2, border: '1px solid rgba(148,163,184,0.18)' }}>
                        <Stack direction="row" spacing={1.5} alignItems="center">
                          <ToggleButtonGroup
                            size="small" exclusive value={sp.method}
                            onChange={(_, val) => { if (val) updateEditSplitLeg(idx, 'method', val); }}
                            sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                              border: '1px solid rgba(148,163,184,0.28) !important', px: 1.2, fontWeight: 600, fontSize: 11 } }}
                          >
                            <ToggleButton value="cash">Cash</ToggleButton>
                            <ToggleButton value="card">Card</ToggleButton>
                            <ToggleButton value="upi">UPI</ToggleButton>
                            <ToggleButton value="banktransfer">Bank</ToggleButton>
                            <ToggleButton value="btc">BTC</ToggleButton>
                            <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                          </ToggleButtonGroup>
                          <TextField
                            size="small" type="number" label={`Amount ${idx + 1}`}
                            value={sp.amount} onChange={(e) => updateEditSplitLeg(idx, 'amount', e.target.value)}
                            sx={{ flex: 1, minWidth: 120, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                          />
                          {editSplitLegs.length > 2 && (
                            <IconButton size="small" onClick={() => setEditSplitLegs((prev) => prev.filter((_, i) => i !== idx))}>
                              <CloseRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          )}
                        </Stack>
                        {/* Per-leg reference details (2026-08-13) — Bank Transfer required,
                            UPI/Card optional, matching the whole-bill correction's own optionality. */}
                        {sp.method === 'banktransfer' && (
                          <Stack direction="row" spacing={1.5} sx={{ mt: 1 }}>
                            <TextField size="small" label="Bank Name *" value={sp.bankName}
                              onChange={(e) => updateEditSplitLeg(idx, 'bankName', e.target.value)}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                            <TextField size="small" label="UTR ID *" value={sp.utrId}
                              onChange={(e) => updateEditSplitLeg(idx, 'utrId', e.target.value)}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                          </Stack>
                        )}
                        {sp.method === 'upi' && (
                          <Stack direction="row" spacing={1.5} sx={{ mt: 1 }}>
                            <TextField size="small" label="UPI Transaction ID" value={sp.upiTransactionId}
                              onChange={(e) => updateEditSplitLeg(idx, 'upiTransactionId', e.target.value)}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                            <TextField size="small" label="UPI App" value={sp.upiApp}
                              onChange={(e) => updateEditSplitLeg(idx, 'upiApp', e.target.value)}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                          </Stack>
                        )}
                        {sp.method === 'card' && (
                          <Stack direction="row" spacing={1.5} sx={{ mt: 1 }}>
                            <TextField size="small" label="Card No." value={sp.cardNo}
                              onChange={(e) => updateEditSplitLeg(idx, 'cardNo', e.target.value)}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                            <TextField size="small" label="Card UTR ID" value={sp.cardUtrId}
                              onChange={(e) => updateEditSplitLeg(idx, 'cardUtrId', e.target.value)}
                              sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
                          </Stack>
                        )}
                      </Box>
                    ))}
                    {editSplitLegs.some((p) => p.method === 'btc') && (
                      <Stack direction="row" spacing={1.5}>
                        <TextField size="small" label="BTC Company Name" value={editBtcCompanyName}
                          onChange={(e) => setEditBtcCompanyName(e.target.value)}
                          sx={{ flex: 1, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        <TextField size="small" label="BTC Phone" value={editBtcPhone}
                          onChange={(e) => setEditBtcPhone(e.target.value)}
                          sx={{ flex: 1, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                      </Stack>
                    )}
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Button size="small" onClick={() => setEditSplitLegs((prev) => [...prev, emptyEditSplitLeg('cash')])}
                        sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
                        + Add Split
                      </Button>
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        ₹{editSplitLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0).toFixed(2)} of ₹{Math.round(Number(editRow.totalAmount) || 0)}
                      </Typography>
                    </Stack>
                  </Stack>
                )}

                {!isEditSplit && (
                <>
                <Grid container spacing={1}>
                  {RESETTLE_PM.map((m) => (
                    <Grid key={m.id} size={{ xs: 6, sm: 4 }}>
                      <Box
                        onClick={() => setEditForm((f) => ({ ...f, paymentMethod: m.id }))}
                        sx={{
                          p: 1.25, borderRadius: 2, cursor: 'pointer', textAlign: 'center',
                          border: `2px solid ${editForm.paymentMethod === m.id ? m.color : 'rgba(148,163,184,0.25)'}`,
                          bgcolor: editForm.paymentMethod === m.id ? `${m.color}12` : '#fff',
                          transition: 'all 0.15s',
                        }}
                      >
                        <Typography variant="body2" fontWeight={700} sx={{ color: editForm.paymentMethod === m.id ? m.color : '#475569' }}>
                          {m.label}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>

                {editForm.paymentMethod === 'cheque' && editForm.paymentMethod !== resettleInfo(editRow).currentPm && (
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque No. *</Typography>
                          <TextField fullWidth size="small" value={editChequeNo} onChange={(e) => setEditChequeNo(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque Date *</Typography>
                          <TextField fullWidth size="small" type="date" value={editChequeDate} onChange={(e) => setEditChequeDate(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                          <TextField fullWidth size="small" value={editBankName} onChange={(e) => setEditBankName(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                    </Grid>
                  </Collapse>
                )}

                {editForm.paymentMethod === 'banktransfer' && editForm.paymentMethod !== resettleInfo(editRow).currentPm && (
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                          <TextField fullWidth size="small" value={editBankTransferBankName} onChange={(e) => setEditBankTransferBankName(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                          <TextField fullWidth size="small" value={editBankTransferUtrId} onChange={(e) => setEditBankTransferUtrId(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                    </Grid>
                  </Collapse>
                )}

                {/* UPI / Card reference — optional (2026-08-08 fix, server already supported these) */}
                {editForm.paymentMethod === 'upi' && (
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Transaction ID (optional)</Typography>
                          <TextField fullWidth size="small" value={editUpiTransactionId} onChange={(e) => setEditUpiTransactionId(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment App (optional)</Typography>
                          <TextField select fullWidth size="small" value={editUpiApp} onChange={(e) => setEditUpiApp(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">—</MenuItem>
                            {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                          </TextField>
                        </Stack>
                      </Grid>
                    </Grid>
                  </Collapse>
                )}

                {editForm.paymentMethod === 'card' && (
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Card No. (optional)</Typography>
                          <TextField fullWidth size="small" value={editCardNo} onChange={(e) => setEditCardNo(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID (optional)</Typography>
                          <TextField fullWidth size="small" value={editCardUtrId} onChange={(e) => setEditCardUtrId(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                    </Grid>
                  </Collapse>
                )}

                {/* Whole-bill BTC (2026-08-13) — flips the bill back to unsettled/pending; needs a
                    contact to actually be collectable later, same fields the split-leg BTC case
                    reuses. */}
                {editForm.paymentMethod === 'btc' && editForm.paymentMethod !== resettleInfo(editRow).currentPm && (
                  <Collapse in timeout={250}>
                    <Alert severity="warning" icon={<ScheduleRoundedIcon fontSize="small" />} sx={{ borderRadius: 2, mt: 0.5 }}>
                      This will mark the bill as Settlement Pending again — it will show as still owed until it's settled.
                    </Alert>
                    <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>BTC Company Name</Typography>
                          <TextField fullWidth size="small" value={editBtcCompanyName} onChange={(e) => setEditBtcCompanyName(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>BTC Phone</Typography>
                          <TextField fullWidth size="small" value={editBtcPhone} onChange={(e) => setEditBtcPhone(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                    </Grid>
                  </Collapse>
                )}
                </>
                )}
              </>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ width: '100%', flexWrap: 'wrap' }}>
            <Button color="secondary" disabled={mutating} onClick={() => setEditRow(null)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}>
              Cancel
            </Button>
            <Button variant="contained" disabled={mutating} onClick={handleEditSave}
              startIcon={mutating ? <CircularProgress size={15} color="inherit" /> : <DriveFileRenameOutlineRoundedIcon />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, px: 3,
                background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
              {mutating ? 'Saving…' : 'Save Changes'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* ── Full Edit — Services (2026-09-19, agent.md, explicit request) — Super Admin only. ── */}
      <Dialog
        open={servicesEditOpen}
        onClose={() => { if (servicesEditSaving) return; setServicesEditOpen(false); }}
        maxWidth="sm" fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <DriveFileRenameOutlineRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Full Edit — Services</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editRow?.billNo || editRow?.invoiceNumber} · Super Admin
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setServicesEditOpen(false)} disabled={servicesEditSaving}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2,
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            {servicesEditRows.map((r) => (
              <Box key={r.id} sx={{ p: 1.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.25)', bgcolor: '#fff' }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1}>
                    <TextField size="small" label="Service Name" value={r.serviceName}
                      onChange={(e) => updateServicesEditRow(r.id, 'serviceName', e.target.value)}
                      sx={{ flex: 2 }} />
                    <TextField size="small" type="number" label="Amount" value={r.amount}
                      onChange={(e) => updateServicesEditRow(r.id, 'amount', e.target.value)}
                      sx={{ flex: 1 }} />
                    <IconButton size="small" onClick={() => removeServicesEditRow(r.id)} sx={{ alignSelf: 'center' }}>
                      <CloseRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <TextField size="small" label="Description (optional)" value={r.description}
                      onChange={(e) => updateServicesEditRow(r.id, 'description', e.target.value)}
                      sx={{ flex: 2 }} />
                    <TextField size="small" type="date" label="Date" value={r.date}
                      InputLabelProps={{ shrink: true }}
                      onChange={(e) => updateServicesEditRow(r.id, 'date', e.target.value)}
                      sx={{ flex: 1 }} />
                  </Stack>
                  <ToggleButtonGroup size="small" exclusive value={r.gstRate}
                    onChange={(_, val) => { if (val !== null) updateServicesEditRow(r.id, 'gstRate', val); }}
                    sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                      border: '1px solid rgba(148,163,184,0.28) !important', px: 1.2, fontWeight: 600, fontSize: 11 } }}>
                    <ToggleButton value={0}>0% GST</ToggleButton>
                    <ToggleButton value={5}>5% GST</ToggleButton>
                    <ToggleButton value={18}>18% GST</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
              </Box>
            ))}
            <Button size="small" onClick={addServicesEditRow} sx={{ alignSelf: 'flex-start', borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
              + Add Service
            </Button>
            <Divider />
            <Stack spacing={0.5}>
              <Stack direction="row" justifyContent="space-between"><Typography variant="body2">Subtotal</Typography><Typography variant="body2">₹{servicesEditTotals.subtotal.toFixed(2)}</Typography></Stack>
              {servicesEditTotals.discountAmount > 0 && (
                <Stack direction="row" justifyContent="space-between"><Typography variant="body2">Discount</Typography><Typography variant="body2">−₹{servicesEditTotals.discountAmount.toFixed(2)}</Typography></Stack>
              )}
              {gstRegistered && (
                <Stack direction="row" justifyContent="space-between"><Typography variant="body2">CGST + SGST</Typography><Typography variant="body2">₹{(servicesEditTotals.cgstAmount + servicesEditTotals.sgstAmount).toFixed(2)}</Typography></Stack>
              )}
              {servicesEditTotals.roundOff !== 0 && (
                <Stack direction="row" justifyContent="space-between"><Typography variant="body2">Round Off</Typography><Typography variant="body2">₹{servicesEditTotals.roundOff.toFixed(2)}</Typography></Stack>
              )}
              <Stack direction="row" justifyContent="space-between"><Typography variant="subtitle2" fontWeight={800}>New Total</Typography><Typography variant="subtitle2" fontWeight={800}>₹{servicesEditTotals.totalAmount.toFixed(2)}</Typography></Stack>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ width: '100%', flexWrap: 'wrap' }}>
            <Button color="secondary" disabled={servicesEditSaving} onClick={() => setServicesEditOpen(false)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}>
              Cancel
            </Button>
            <Button variant="contained" disabled={servicesEditSaving} onClick={handleSaveServicesEdit}
              startIcon={servicesEditSaving ? <CircularProgress size={15} color="inherit" /> : <DriveFileRenameOutlineRoundedIcon />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, px: 3,
                background: 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
              {servicesEditSaving ? 'Saving…' : 'Save Services'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      <EditLogDialog open={Boolean(logRow)} entries={mergeBillEditLog(logRow)} subtitle={logRow?.guestName} onClose={() => setLogRow(null)} />

      {/* ── Cancel Bill Dialog (2026-08-22, agent.md; renamed from "Delete Bill" 2026-09-03 —
          this has always been a soft void (active:false + mandatory reason), never a real
          delete, so "Cancel" is the accurate term; matches Restaurant BillingRegister's own
          "Cancel Bill" naming, which this dialog otherwise mirrors) ── */}
      <Dialog
        open={Boolean(voidRow)}
        onClose={() => { if (voidSubmitting) return; setVoidRow(null); }}
        maxWidth="xs" fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <CancelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Cancel Bill</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {voidRow?.billNo || voidRow?.invoiceNumber || voidRow?.orderNo}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setVoidRow(null)} disabled={voidSubmitting}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2,
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              This hides the bill from all live views and reports — the data itself is kept, not
              erased, and this action is fully logged (who, when, why). This cannot be undone from
              the UI.
            </Alert>
            {voidBundledWarning(voidRow) && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>{voidBundledWarning(voidRow)}</Alert>
            )}
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
                Reason for Cancellation *
              </Typography>
              <TextField fullWidth multiline minRows={2} value={voidReason}
                placeholder="e.g. Duplicate bill created by mistake"
                onChange={(e) => setVoidReason(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ width: '100%', flexWrap: 'wrap' }}>
            <Button color="secondary" disabled={voidSubmitting} onClick={() => setVoidRow(null)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}>
              Back
            </Button>
            <Button variant="contained" disabled={voidSubmitting || !voidReason.trim()} onClick={submitVoidBill}
              startIcon={voidSubmitting ? <CircularProgress size={15} color="inherit" /> : <CancelRoundedIcon />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, px: 3,
                background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
              {voidSubmitting ? 'Cancelling…' : 'Confirm Cancellation'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* ── Cancel E-Invoice Dialog (2026-08-23) — reason mandatory, Super Admin only (reverses a
          filed GST record). Only reachable within NIC's 24h window; the server rejects it past
          that and the reason must be to file a Credit Note on the GST portal instead. ── */}
      <Dialog
        open={Boolean(einvoiceCancelRow) && !einvoiceGateAction}
        onClose={() => { if (einvoiceCancelSubmitting) return; setEinvoiceCancelRow(null); }}
        maxWidth="xs" fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <HighlightOffRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Cancel E-Invoice</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3, wordBreak: 'break-all' }}>
                    {einvoiceCancelRow?.billNo} · IRN {einvoiceCancelRow?.irn?.slice(0, 16)}…
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setEinvoiceCancelRow(null)} disabled={einvoiceCancelSubmitting}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2,
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              This cancels the IRN with the GST portal (only possible within 24 hours of
              generation). The bill itself is unaffected — this only reverses the e-invoice
              filing. This cannot be undone from here.
            </Alert>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
                Reason for Cancellation *
              </Typography>
              <TextField fullWidth multiline minRows={2} value={einvoiceCancelReason}
                placeholder="e.g. Wrong GSTIN entered, duplicate generation…"
                onChange={(e) => setEinvoiceCancelReason(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ width: '100%', flexWrap: 'wrap' }}>
            <Button color="secondary" disabled={einvoiceCancelSubmitting} onClick={() => setEinvoiceCancelRow(null)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}>
              Back
            </Button>
            <Button variant="contained" disabled={einvoiceCancelSubmitting || !einvoiceCancelReason.trim()} onClick={submitCancelEinvoice}
              startIcon={einvoiceCancelSubmitting ? <CircularProgress size={15} color="inherit" /> : <HighlightOffRoundedIcon />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, px: 3,
                background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
              {einvoiceCancelSubmitting ? 'Cancelling…' : 'Confirm Cancellation'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* Full Edit — entire booking (2026-09-11, agent.md) — reuses the exact same dialog used to
          create/check-in the booking, so every field it was booked with is editable here too. */}
      <HotelRoomBookingDialog
        open={fullBookingOpen}
        room={null}
        booking={fullBookingRecord}
        onClose={() => { setFullBookingOpen(false); setFullBookingRecord(null); }}
        onSave={handleFullBookingSaved}
      />

      {/* Post-Print Bill Lockdown — Operation Menu (2026-09-11, agent.md) — Company-Admin-only
          consolidation of Cancel Bill / Generate-Cancel E-Invoice once a bill's Final Bill has been
          printed; one shared Menu instance for all three register branches (Pending/Walk-in-
          Due/Paid), keyed by `opsMenuRow`, same convention as this file's other single-row dialogs. */}
      <Menu
        anchorEl={opsMenuAnchorEl}
        open={Boolean(opsMenuAnchorEl)}
        onClose={closeOpsMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {opsMenuRow && canCancelBill && opsMenuRow.einvoiceStatus !== 'generated' && (
          <MenuItem onClick={() => { const row = opsMenuRow; closeOpsMenu(); setVoidRow(row); setVoidReason(''); }}>
            <CancelRoundedIcon sx={{ fontSize: 16, mr: 1, color: '#DC2626' }} /> Cancel Bill
          </MenuItem>
        )}
        {opsMenuRow && printConfig?.einvoiceEnabled && opsMenuRow.gstin && opsMenuRow.einvoiceStatus === 'none' && canGenerateEinvoice && (
          <MenuItem disabled={einvoiceGeneratingId === opsMenuRow._id}
            onClick={() => { const row = opsMenuRow; closeOpsMenu(); handleGenerateEinvoice(row); }}>
            <ReceiptLongRoundedIcon sx={{ fontSize: 16, mr: 1, color: '#7C3AED' }} /> Generate E-Invoice
          </MenuItem>
        )}
        {opsMenuRow && printConfig?.einvoiceEnabled && opsMenuRow.gstin && opsMenuRow.einvoiceStatus === 'generated' && canCancelEinvoice && (
          <MenuItem onClick={() => { const row = opsMenuRow; closeOpsMenu(); setEinvoiceCancelRow(row); setEinvoiceCancelReason(''); }}>
            <TaskAltRoundedIcon sx={{ fontSize: 16, mr: 1, color: '#16A34A' }} /> Cancel E-Invoice
          </MenuItem>
        )}
      </Menu>

      <EinvoiceCredentialGateDialog
        open={Boolean(einvoiceGateAction)}
        onClose={handleEinvoiceGateClose}
        onConfirm={handleEinvoiceGateConfirm}
        submitting={einvoiceGateSubmitting}
        error={einvoiceGateError}
      />

      {/* ── Reprint Options Dialog (2026-08-11) — ad hoc include/exclude for this printout only,
          never touches the stored settlement ── */}
      <Dialog open={Boolean(reprintOptionsRow)} onClose={() => setReprintOptionsRow(null)}
        fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #059669 0%, #047857 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <LocalPrintshopRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Reprint Options</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {reprintOptionsRow?.billNo || reprintOptionsRow?.invoiceNumber}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setReprintOptionsRow(null)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={1.5} sx={{ mt: 0.5 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Choose what to include on this printout. This does not change what was actually
              charged or settled — only what appears on this particular copy.
            </Typography>
            <FormControlLabel
              control={<Switch checked={reprintShowFood} onChange={(e) => setReprintShowFood(e.target.checked)} />}
              label="Include Restaurant (Food)" />
            <FormControlLabel
              control={<Switch checked={reprintShowBar} onChange={(e) => setReprintShowBar(e.target.checked)} />}
              label="Include Restaurant (Bar)" />
            <FormControlLabel
              control={<Switch checked={reprintShowOtherServices} onChange={(e) => setReprintShowOtherServices(e.target.checked)} />}
              label="Include Other Services" />
            <Divider sx={{ my: 0.5 }} />
            {/* Split Room Rate & Meal Plan (2026-08-23, agent.md) — no effect on a single-room,
                no-plan booking; for a linked-room booking each room now always prints on its own
                line (room number shown), this switch only controls whether that room's plan
                charge (if any) shows as its own sub-line or stays blended into the room rate. */}
            <FormControlLabel
              control={<Switch checked={reprintPlanSeparate} onChange={(e) => setReprintPlanSeparate(e.target.checked)} />}
              label="Split Room Rate & Meal Plan" />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setReprintOptionsRow(null)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleConfirmReprint} startIcon={<LocalPrintshopRoundedIcon />}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #059669 0%, #047857 100%)', filter: 'brightness(1.08)' } }}>
            Print
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Settle Dialog ── */}
      <Dialog open={Boolean(settleRow)} onClose={() => { if (settling) return; setSettleRow(null); }}
        maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>

        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.12)',
              display: 'grid', placeItems: 'center' }}>
              <ScheduleRoundedIcon sx={{ color: '#f7931a' }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800}>Settle BTC Payment</Typography>
              <Typography variant="caption" color="text.secondary">
                {settleRow?.guestName} · Room {settleRow?.roomNumber} · {settleRow?.billNo}
              </Typography>
            </Box>
            <IconButton size="small" onClick={() => setSettleRow(null)} sx={{ ml: 'auto' }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent sx={{ pt: 1 }}>
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.06)',
            border: '1px solid rgba(247,147,26,0.2)', mb: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="body2" color="text.secondary">Amount to Settle</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ color: '#f7931a' }}>
                ₹{settleRow ? Math.round(Number(settleRow.balanceDue || settleRow.totalAmount)).toLocaleString('en-IN') : 0}
              </Typography>
            </Stack>
            {settleRow?.companyName && (
              <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.5 }}>
                Company: {settleRow.companyName}
              </Typography>
            )}
          </Box>

          {/* Payment Date (2026-10-22, agent.md) — mirrors SettlementPending.jsx's identical field
              for the same endpoint/dialog. */}
          <TextField size="small" fullWidth type="date" label="Payment Date" value={settlePaymentDate}
            onChange={(e) => setSettlePaymentDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />

          {/* Split Payment (2026-08-13) — brought to parity with SettlementPending.jsx's own
              settle dialog for the same bills/endpoint. */}
          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ p: 1.25, mb: 1.5, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
              <Typography variant="caption" color="text.secondary">Settle across multiple methods</Typography>
            </Box>
            <Switch checked={isSplitSettle} onChange={(e) => setIsSplitSettle(e.target.checked)} color="warning" />
          </Stack>

          {isSplitSettle && (
            <Stack spacing={1.5} sx={{ mb: 2 }}>
              {splitSettleLegs.map((sp, idx) => (
                <Box key={idx} sx={{ p: 1.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <ToggleButtonGroup
                      size="small" exclusive value={sp.method}
                      onChange={(_, val) => { if (val) updateSplitSettleLeg(idx, 'method', val); }}
                      sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                        border: '1px solid rgba(148,163,184,0.28) !important', px: 1.2, fontWeight: 600, fontSize: 11 } }}
                    >
                      <ToggleButton value="cash">Cash</ToggleButton>
                      <ToggleButton value="card">Card</ToggleButton>
                      <ToggleButton value="upi">UPI</ToggleButton>
                      <ToggleButton value="banktransfer">Bank</ToggleButton>
                      {/* BTC/HO Advance legs (2026-08-13, agent.md) — this bill is already
                          btc/hoadvance-tagged from checkout (that's why it's in this dialog at
                          all), so "part of it is still owed via BTC / still an HO advance draw" is
                          a legitimate partial settlement, not a contradiction (unlike a whole-bill
                          re-settle correction). No extra contact-info fields needed for a BTC leg
                          here — tx.btcDetails was already captured at the original checkout. */}
                      <ToggleButton value="btc">BTC</ToggleButton>
                      <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                    </ToggleButtonGroup>
                    <TextField
                      size="small" type="number" label={`Amount ${idx + 1}`}
                      value={sp.amount} onChange={(e) => updateSplitSettleLeg(idx, 'amount', e.target.value)}
                      sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    {splitSettleLegs.length > 2 && (
                      <IconButton size="small" onClick={() => setSplitSettleLegs((prev) => prev.filter((_, i) => i !== idx))}>
                        <CloseRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    )}
                  </Stack>
                  {sp.method === 'upi' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'}
                        value={sp.upiTransactionId} onChange={(e) => updateSplitSettleLeg(idx, 'upiTransactionId', e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" fullWidth label="Payment App (optional)"
                        value={sp.upiApp} onChange={(e) => updateSplitSettleLeg(idx, 'upiApp', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                  {sp.method === 'card' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'}
                        value={sp.cardNo} onChange={(e) => updateSplitSettleLeg(idx, 'cardNo', e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !sp.cardNo?.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" fullWidth label="UTR ID (optional)"
                        value={sp.cardUtrId} onChange={(e) => updateSplitSettleLeg(idx, 'cardUtrId', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                  {sp.method === 'banktransfer' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }}>
                      <TextField size="small" fullWidth label="Bank Name *" error={!sp.bankName.trim()}
                        value={sp.bankName} onChange={(e) => updateSplitSettleLeg(idx, 'bankName', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" fullWidth label="UTR ID *" error={!sp.utrId.trim()}
                        value={sp.utrId} onChange={(e) => updateSplitSettleLeg(idx, 'utrId', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                </Box>
              ))}
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Button size="small" onClick={() => setSplitSettleLegs((prev) => [...prev, emptySplitSettleLeg('cash')])}
                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
                  + Add Split
                </Button>
                <Typography variant="caption" sx={{ fontWeight: 700, color: isSplitSettleValid ? '#16a34a' : '#ef4444' }}>
                  ₹{splitSettleTotal.toFixed(2)} of ₹{settleRow ? Math.round(Number(settleRow.balanceDue || settleRow.totalAmount)) : 0}
                </Typography>
              </Stack>
            </Stack>
          )}

          {!isSplitSettle && (
          <>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Select Payment Method</Typography>
          <Stack spacing={1}>
            {SETTLE_METHODS.map((m) => {
              const Icon = m.icon;
              const sel  = settleMethod === m.id;
              return (
                <Box key={m.id} onClick={() => setSettleMethod(m.id)}
                  sx={{ p: 1.5, borderRadius: 2, cursor: 'pointer',
                    border: `2px solid ${sel ? m.color : 'rgba(148,163,184,0.25)'}`,
                    bgcolor: sel ? `${m.color}12` : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    transition: 'all 0.15s' }}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Icon sx={{ color: sel ? m.color : '#94a3b8', fontSize: 22 }} />
                    <Typography variant="body2" fontWeight={700} sx={{ color: sel ? m.color : '#475569' }}>
                      {m.label}
                    </Typography>
                  </Stack>
                  {sel && <CheckCircleRoundedIcon sx={{ fontSize: 18, color: m.color }} />}
                </Box>
              );
            })}
          </Stack>

          {/* Payment reference capture (2026-07-17) — Bank Transfer required, UPI/Card optional,
              mirrors HotelOtherServicesDialog's convention so the value shows up in the Billing
              Register's "Payment Details" column afterwards. */}
          {settleMethod === 'banktransfer' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                  <TextField fullWidth size="small" value={settleBankName} onChange={(e) => setSettleBankName(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                  <TextField fullWidth size="small" value={settleBankUtrId} onChange={(e) => setSettleBankUtrId(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {settleMethod === 'upi' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment App</Typography>
                  <TextField select fullWidth size="small" value={settleUpiApp} onChange={(e) => setSettleUpiApp(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                    <MenuItem value="">—</MenuItem>
                    {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                  </TextField>
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}</Typography>
                  <TextField fullWidth size="small" value={settleUpiTxnId} onChange={(e) => setSettleUpiTxnId(e.target.value)}
                    error={printConfig?.cardUpiDetailsMandatory && !settleUpiTxnId.trim()}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {settleMethod === 'card' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Card No. (last 4) *' : 'Card No. (last 4)'}</Typography>
                  <TextField fullWidth size="small" value={settleCardNo} onChange={(e) => setSettleCardNo(e.target.value)}
                    error={printConfig?.cardUpiDetailsMandatory && !settleCardNo.trim()}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID</Typography>
                  <TextField fullWidth size="small" value={settleCardUtrId} onChange={(e) => setSettleCardUtrId(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          </>
          )}

          <Alert severity="info" sx={{ mt: 2, borderRadius: 2 }}>
            After settlement the bill will be marked <strong>Paid</strong> and a receipt will print automatically.
          </Alert>
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" disabled={settling} onClick={() => setSettleRow(null)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}>
            Cancel
          </Button>
          <Button variant="contained"
            disabled={settling || !isSplitSettleValid || (!isSplitSettle && !settleMethod) || (!isSplitSettle && settleMethod === 'banktransfer' && (!settleBankName.trim() || !settleBankUtrId.trim())) || (!isSplitSettle && printConfig?.cardUpiDetailsMandatory && settleMethod === 'card' && !settleCardNo.trim()) || (!isSplitSettle && printConfig?.cardUpiDetailsMandatory && settleMethod === 'upi' && !settleUpiTxnId.trim())}
            onClick={handleSettle}
            startIcon={settling ? <CircularProgress size={15} color="inherit" /> : <CheckCircleRoundedIcon />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1,
              bgcolor: '#16a34a', '&:hover': { bgcolor: '#15803d' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {settling ? 'Settling…' : 'Settle Now'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Settle Other Services Dialog ── */}
      <Dialog open={Boolean(otherServicesSettleRow)} onClose={() => { if (otherServicesSettling) return; setOtherServicesSettleRow(null); }}
        maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>

        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(124,58,237,0.12)',
              display: 'grid', placeItems: 'center' }}>
              <PaymentRoundedIcon sx={{ color: '#7c3aed' }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800}>Settle Other Services</Typography>
              <Typography variant="caption" color="text.secondary">
                {otherServicesSettleRow?.guestName} · Room {otherServicesSettleRow?.roomNumber} · {otherServicesSettleRow?.billNo}
              </Typography>
            </Box>
            <IconButton size="small" onClick={() => setOtherServicesSettleRow(null)} sx={{ ml: 'auto' }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent sx={{ pt: 1 }}>
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(124,58,237,0.06)',
            border: '1px solid rgba(124,58,237,0.2)', mb: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="body2" color="text.secondary">Amount to Settle</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ color: '#7c3aed' }}>
                ₹{otherServicesSettleRow ? Math.round(Number(otherServicesSettleRow.otherServicesPendingAmount)).toLocaleString('en-IN') : 0}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.5 }}>
              This bill's room charges were already settled — this collects only the Other Services
              amount that was excluded at checkout.
            </Typography>
          </Box>

          {/* Payment Date (2026-10-22, agent.md) — the date this amount was actually collected. */}
          <TextField size="small" fullWidth type="date" label="Payment Date" value={otherServicesSettlePaymentDate}
            onChange={(e) => setOtherServicesSettlePaymentDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />

          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Select Payment Method</Typography>
          <Stack spacing={1}>
            {SETTLE_METHODS.map((m) => {
              const Icon = m.icon;
              const sel  = otherServicesSettleMethod === m.id;
              return (
                <Box key={m.id} onClick={() => setOtherServicesSettleMethod(m.id)}
                  sx={{ p: 1.5, borderRadius: 2, cursor: 'pointer',
                    border: `2px solid ${sel ? m.color : 'rgba(148,163,184,0.25)'}`,
                    bgcolor: sel ? `${m.color}12` : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    transition: 'all 0.15s' }}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Icon sx={{ color: sel ? m.color : '#94a3b8', fontSize: 22 }} />
                    <Typography variant="body2" fontWeight={700} sx={{ color: sel ? m.color : '#475569' }}>
                      {m.label}
                    </Typography>
                  </Stack>
                  {sel && <CheckCircleRoundedIcon sx={{ fontSize: 18, color: m.color }} />}
                </Box>
              );
            })}
          </Stack>

          {/* Payment reference capture (2026-07-17) — same convention as the BTC settle dialog above. */}
          {otherServicesSettleMethod === 'banktransfer' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                  <TextField fullWidth size="small" value={osBankName} onChange={(e) => setOsBankName(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                  <TextField fullWidth size="small" value={osBankUtrId} onChange={(e) => setOsBankUtrId(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {otherServicesSettleMethod === 'upi' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment App</Typography>
                  <TextField select fullWidth size="small" value={osUpiApp} onChange={(e) => setOsUpiApp(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                    <MenuItem value="">—</MenuItem>
                    {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                  </TextField>
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}</Typography>
                  <TextField fullWidth size="small" value={osUpiTxnId} onChange={(e) => setOsUpiTxnId(e.target.value)}
                    error={printConfig?.cardUpiDetailsMandatory && !osUpiTxnId.trim()}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {otherServicesSettleMethod === 'card' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Card No. (last 4) *' : 'Card No. (last 4)'}</Typography>
                  <TextField fullWidth size="small" value={osCardNo} onChange={(e) => setOsCardNo(e.target.value)}
                    error={printConfig?.cardUpiDetailsMandatory && !osCardNo.trim()}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID</Typography>
                  <TextField fullWidth size="small" value={osCardUtrId} onChange={(e) => setOsCardUtrId(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" disabled={otherServicesSettling} onClick={() => setOtherServicesSettleRow(null)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}>
            Cancel
          </Button>
          <Button variant="contained"
            disabled={otherServicesSettling || !otherServicesSettleMethod || (otherServicesSettleMethod === 'banktransfer' && (!osBankName.trim() || !osBankUtrId.trim())) || (printConfig?.cardUpiDetailsMandatory && otherServicesSettleMethod === 'card' && !osCardNo.trim()) || (printConfig?.cardUpiDetailsMandatory && otherServicesSettleMethod === 'upi' && !osUpiTxnId.trim())}
            onClick={handleSettleOtherServices}
            startIcon={otherServicesSettling ? <CircularProgress size={15} color="inherit" /> : <CheckCircleRoundedIcon />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1,
              bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {otherServicesSettling ? 'Settling…' : 'Settle Now'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Settle individually-billed Other Services entry (postToRoom bill) ── */}
      <Dialog open={Boolean(walkInSettleRow)} onClose={() => { if (walkInSettling) return; setWalkInSettleRow(null); }}
        maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>

        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(217,119,6,0.12)',
              display: 'grid', placeItems: 'center' }}>
              <PaymentRoundedIcon sx={{ color: '#d97706' }} />
            </Box>
            <Box>
              <Typography variant="h6" fontWeight={800}>Settle Other Services Bill</Typography>
              <Typography variant="caption" color="text.secondary">
                {[walkInSettleRow?.guestName, walkInSettleRow?.hotelRoomNumber ? `Room ${walkInSettleRow.hotelRoomNumber}` : null, walkInSettleRow?.billNo].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
            <IconButton size="small" onClick={() => setWalkInSettleRow(null)} sx={{ ml: 'auto' }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent sx={{ pt: 1 }}>
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(217,119,6,0.06)',
            border: '1px solid rgba(217,119,6,0.2)', mb: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="body2" color="text.secondary">Amount to Settle</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ color: '#d97706' }}>
                ₹{walkInSettleRow ? Math.round(Number(walkInSettleRow.totalAmount)).toLocaleString('en-IN') : 0}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.5 }}>
              {walkInSettleRow?.postToRoom
                ? "This service was posted to the room and left uncollected — this records payment for it directly, independent of the room's own checkout."
                : 'This bill was tagged BTC (Bill To Company) and left uncollected — this records the actual payment now received for it.'}
            </Typography>
          </Box>

          {/* Payment Date (2026-10-22, agent.md) — the date this bill was actually collected,
              defaulting to today. */}
          <TextField size="small" fullWidth type="date" label="Payment Date" value={walkInSettlePaymentDate}
            onChange={(e) => setWalkInSettlePaymentDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />

          {/* Split Payment (2026-09-05) — brought to parity with the room-checkout BTC settle
              dialog's own Split Payment. */}
          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ p: 1.25, mb: 1.5, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
              <Typography variant="caption" color="text.secondary">Settle across multiple methods</Typography>
            </Box>
            <Switch checked={isWisSplit} onChange={(e) => setIsWisSplit(e.target.checked)} color="warning" />
          </Stack>

          {isWisSplit && (
            <Stack spacing={1.5} sx={{ mb: 2 }}>
              {wisSplitLegs.map((sp, idx) => (
                <Box key={idx} sx={{ p: 1.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <ToggleButtonGroup
                      size="small" exclusive value={sp.method}
                      onChange={(_, val) => { if (val) updateWisSplitLeg(idx, 'method', val); }}
                      sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                        border: '1px solid rgba(148,163,184,0.28) !important', px: 1.2, fontWeight: 600, fontSize: 11 } }}
                    >
                      <ToggleButton value="cash">Cash</ToggleButton>
                      <ToggleButton value="card">Card</ToggleButton>
                      <ToggleButton value="upi">UPI</ToggleButton>
                      <ToggleButton value="banktransfer">Bank</ToggleButton>
                      <ToggleButton value="btc">BTC</ToggleButton>
                      <ToggleButton value="hoadvance">HO Advance</ToggleButton>
                    </ToggleButtonGroup>
                    <TextField
                      size="small" type="number" label={`Amount ${idx + 1}`}
                      value={sp.amount} onChange={(e) => updateWisSplitLeg(idx, 'amount', e.target.value)}
                      sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    {wisSplitLegs.length > 2 && (
                      <IconButton size="small" onClick={() => setWisSplitLegs((prev) => prev.filter((_, i) => i !== idx))}>
                        <CloseRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    )}
                  </Stack>
                  {sp.method === 'upi' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'}
                        value={sp.upiTransactionId} onChange={(e) => updateWisSplitLeg(idx, 'upiTransactionId', e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" fullWidth label="Payment App (optional)"
                        value={sp.upiApp} onChange={(e) => updateWisSplitLeg(idx, 'upiApp', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                  {sp.method === 'card' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'}
                        value={sp.cardNo} onChange={(e) => updateWisSplitLeg(idx, 'cardNo', e.target.value)}
                        error={printConfig?.cardUpiDetailsMandatory && !sp.cardNo?.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" fullWidth label="UTR ID (optional)"
                        value={sp.cardUtrId} onChange={(e) => updateWisSplitLeg(idx, 'cardUtrId', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                  {sp.method === 'banktransfer' && (
                    <Stack direction="row" spacing={1.25} sx={{ mt: 1 }}>
                      <TextField size="small" fullWidth label="Bank Name *" error={!sp.bankName.trim()}
                        value={sp.bankName} onChange={(e) => updateWisSplitLeg(idx, 'bankName', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" fullWidth label="UTR ID *" error={!sp.utrId.trim()}
                        value={sp.utrId} onChange={(e) => updateWisSplitLeg(idx, 'utrId', e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                </Box>
              ))}
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Button size="small" onClick={() => setWisSplitLegs((prev) => [...prev, emptyWisSplitLeg('cash')])}
                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
                  + Add Split
                </Button>
                <Typography variant="caption" sx={{ fontWeight: 700, color: isWisSplitValid ? '#16a34a' : '#ef4444' }}>
                  ₹{wisSplitTotal.toFixed(2)} of ₹{walkInSettleRow ? Math.round(Number(walkInSettleRow.totalAmount)) : 0}
                </Typography>
              </Stack>
            </Stack>
          )}

          {!isWisSplit && (
          <>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Select Payment Method</Typography>
          <Stack spacing={1}>
            {WALKIN_SETTLE_METHODS.map((m) => {
              const Icon = m.icon;
              const sel  = walkInSettleMethod === m.id;
              return (
                <Box key={m.id} onClick={() => setWalkInSettleMethod(m.id)}
                  sx={{ p: 1.5, borderRadius: 2, cursor: 'pointer',
                    border: `2px solid ${sel ? m.color : 'rgba(148,163,184,0.25)'}`,
                    bgcolor: sel ? `${m.color}12` : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    transition: 'all 0.15s' }}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Icon sx={{ color: sel ? m.color : '#94a3b8', fontSize: 22 }} />
                    <Typography variant="body2" fontWeight={700} sx={{ color: sel ? m.color : '#475569' }}>
                      {m.label}
                    </Typography>
                  </Stack>
                  {sel && <CheckCircleRoundedIcon sx={{ fontSize: 18, color: m.color }} />}
                </Box>
              );
            })}
          </Stack>

          {/* Payment reference capture (2026-08-12) — same convention as the other two settle dialogs. */}
          {walkInSettleMethod === 'banktransfer' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                  <TextField fullWidth size="small" value={wisBankName} onChange={(e) => setWisBankName(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                  <TextField fullWidth size="small" value={wisBankUtrId} onChange={(e) => setWisBankUtrId(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {walkInSettleMethod === 'upi' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment App</Typography>
                  <TextField select fullWidth size="small" value={wisUpiApp} onChange={(e) => setWisUpiApp(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                    <MenuItem value="">—</MenuItem>
                    {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                  </TextField>
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID'}</Typography>
                  <TextField fullWidth size="small" value={wisUpiTxnId} onChange={(e) => setWisUpiTxnId(e.target.value)}
                    error={printConfig?.cardUpiDetailsMandatory && !wisUpiTxnId.trim()}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {walkInSettleMethod === 'card' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Card No. (last 4) *' : 'Card No. (last 4)'}</Typography>
                  <TextField fullWidth size="small" value={wisCardNo} onChange={(e) => setWisCardNo(e.target.value)}
                    error={printConfig?.cardUpiDetailsMandatory && !wisCardNo.trim()}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID</Typography>
                  <TextField fullWidth size="small" value={wisCardUtrId} onChange={(e) => setWisCardUtrId(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          {walkInSettleMethod === 'cheque' && (
            <Grid container spacing={1.5} sx={{ mt: 1.5 }}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque No. *</Typography>
                  <TextField fullWidth size="small" value={wisChequeNo} onChange={(e) => setWisChequeNo(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Cheque Date *</Typography>
                  <TextField fullWidth size="small" type="date" value={wisChequeDate} onChange={(e) => setWisChequeDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                  <TextField fullWidth size="small" value={wisChequeBankName} onChange={(e) => setWisChequeBankName(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            </Grid>
          )}
          </>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" disabled={walkInSettling} onClick={() => setWalkInSettleRow(null)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}>
            Cancel
          </Button>
          <Button variant="contained"
            disabled={walkInSettling || !isWisSplitValid
              || (!isWisSplit && !walkInSettleMethod)
              || (!isWisSplit && walkInSettleMethod === 'banktransfer' && (!wisBankName.trim() || !wisBankUtrId.trim()))
              || (!isWisSplit && walkInSettleMethod === 'cheque' && (!wisChequeNo.trim() || !wisChequeDate || !wisChequeBankName.trim()))
              || (!isWisSplit && printConfig?.cardUpiDetailsMandatory && walkInSettleMethod === 'card' && !wisCardNo.trim())
              || (!isWisSplit && printConfig?.cardUpiDetailsMandatory && walkInSettleMethod === 'upi' && !wisUpiTxnId.trim())}
            onClick={handleSettleWalkInBill}
            startIcon={walkInSettling ? <CircularProgress size={15} color="inherit" /> : <CheckCircleRoundedIcon />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1,
              bgcolor: '#d97706', '&:hover': { bgcolor: '#b45309' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {walkInSettling ? 'Settling…' : 'Settle Now'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
