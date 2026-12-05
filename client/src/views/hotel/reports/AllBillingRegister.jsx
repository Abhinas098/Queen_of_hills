import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from '../../../store';
import { fetchHotelTransactions, fetchWalkInTransactions, fetchBookingTypes, patchTransactionGuestInfoEntry } from '../../../store/slices/hotel';
import { fetchBillingRegisterData } from '../../../store/slices/restaurant';
import { fetchBanquetReservationsData } from '../../../store/slices/banquet';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import { normalizeRole } from '../../../utils/accessControl';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme, alpha } from '@mui/material/styles';
import { printRoomCheckoutBillHtml } from '../transactions/HotelBillingDialog';
import { buildReceiptHtml as buildWalkInReceiptHtml, UPI_APPS } from '../transactions/HotelWalkInServicesDialog';
import { buildReceiptConfig as buildRestaurantReceiptConfig } from '../../restaurant/report/BillingRegister';
import { printA4ReceiptInBrowser, withAbsoluteLogo } from '../../restaurant/tables/utils';
import { printBanquetInvoice } from '../../banquet/BanquetInvoice';
import { buildBanquetInvoiceNo } from '../../banquet/BanquetMakeBillDialog';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import { EINVOICE_FILTER_OPTIONS, matchesEinvoiceFilter } from '../../../utils/einvoiceFilter';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import MainCard from '../../../ui-component/cards/MainCard';
import GstinField from '../../../ui-component/GstinField';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DriveFileRenameOutlineRoundedIcon from '@mui/icons-material/DriveFileRenameOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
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
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

// ─── Helpers ────────────────────────────────────────────────────────────────

function toLocalISODate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-CA');
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const rupee = (n) => (n != null && Number(n) > 0)
  ? `₹${Math.round(Number(n)).toLocaleString('en-IN')}`
  : '—';

// A postToRoom/btc walkIn bill keeps paymentMethod as its origin marker forever — the method it
// was actually settled with lives in settledMethod instead. Checkout rows have no settledMethod
// field at all (settleHotelTransaction overwrites paymentMethod directly there), so this falls
// through unchanged for them — same resolution HotelBilling.jsx's effectivePaymentMethod uses.
const effectiveMethod = (tx) => (tx.settledMethod || tx.paymentMethod || '').toLowerCase();

// Card number / UTR / UPI transaction ID for a single bill row — shown in the Payment Mode cell
// on screen and exported as "Card No. / UTR". Covers whole-bill and each split leg; banquet uses
// its own field names (advanceCardDetails / billSplitPayments instead of cardDetails / splitPayments).
function getPaymentRef(raw, sourceType) {
  if (!raw) return '';
  const parts = [];
  if (sourceType === 'banquet') {
    const pm = (raw.billPaymentMethod || '').toLowerCase();
    if (pm === 'card') {
      if (raw.advanceCardDetails?.cardNo)            parts.push(raw.advanceCardDetails.cardNo);
      if (raw.advanceCardDetails?.utrId)             parts.push(raw.advanceCardDetails.utrId);
    } else if (pm === 'upi') {
      if (raw.advanceUpiDetails?.transactionId)      parts.push(raw.advanceUpiDetails.transactionId);
    } else if (pm === 'banktransfer') {
      if (raw.advanceBankTransferDetails?.utrId)     parts.push(raw.advanceBankTransferDetails.utrId);
    }
    (raw.billSplitPayments || []).forEach((leg) => {
      const m = (leg.method || '').toLowerCase();
      if (m === 'card') { if (leg.cardNo) parts.push(leg.cardNo); if (leg.cardUtrId) parts.push(leg.cardUtrId); }
      else if (m === 'upi'          && leg.upiTransactionId) parts.push(leg.upiTransactionId);
      else if (m === 'banktransfer' && leg.utrId)            parts.push(leg.utrId);
    });
    return [...new Set(parts.filter(Boolean))].join(' | ');
  }
  // checkout / walkIn / restaurant — all share the same field names
  const pm = (raw.paymentMethod || raw.settledMethod || '').toLowerCase();
  if (pm === 'card') {
    if (raw.cardDetails?.cardNo)            parts.push(raw.cardDetails.cardNo);
    if (raw.cardDetails?.utrId)             parts.push(raw.cardDetails.utrId);
  } else if (pm === 'upi') {
    if (raw.upiDetails?.transactionId)      parts.push(raw.upiDetails.transactionId);
  } else if (pm === 'banktransfer') {
    if (raw.bankTransferDetails?.utrId)     parts.push(raw.bankTransferDetails.utrId);
  }
  (raw.splitPayments || []).forEach((leg) => {
    const m = (leg.method || '').toLowerCase();
    if (m === 'card') { if (leg.cardNo) parts.push(leg.cardNo); if (leg.cardUtrId) parts.push(leg.cardUtrId); }
    else if (m === 'upi'          && leg.upiTransactionId) parts.push(leg.upiTransactionId);
    else if (m === 'banktransfer' && leg.utrId)            parts.push(leg.utrId);
  });
  return [...new Set(parts.filter(Boolean))].join(' | ');
}

// Cash/Card/UPI/Bank Transfer/BTC/HO Advance breakdown for a Hotel Checkout or Walk-in/Other
// Service row — mirrors HotelBilling.jsx's paymentSplit() (whole-bill-or-split-leg), extended to
// all 6 methods the spec sheet asks for as their own columns.
function hotelPaymentSplit(tx) {
  const pm = effectiveMethod(tx);
  const total = Number(tx.totalAmount) || 0;
  const legs = Array.isArray(tx.splitPayments) ? tx.splitPayments : [];
  const legAmt = (method) => Number(legs.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
  return {
    cash: pm === 'cash' ? total : legAmt('cash'),
    card: pm === 'card' ? total : legAmt('card'),
    upi: pm === 'upi' ? total : legAmt('upi'),
    bankTransfer: pm === 'banktransfer' ? total : legAmt('banktransfer'),
    btc: pm === 'btc' ? total : legAmt('btc'),
    hoAdvance: pm === 'hoadvance' ? total : legAmt('hoadvance'),
  };
}

// Room Stay + any extra service names, same "Nights/Services" convention HotelBilling.jsx's own
// export already uses for a checkout row, spelled out here as a real item description.
function checkoutItemName(t) {
  const parts = [`Room Stay (${Number(t.nights) || 1}N)`];
  (t.extraCharges || []).forEach((c) => { if (c.serviceName) parts.push(c.serviceName); });
  return parts.join(', ');
}

const PM_COLOR = {
  cash: '#16a34a', card: '#2563eb', upi: '#7c3aed', banktransfer: '#0284c7',
  btc: '#f7931a', hoadvance: '#9333ea', split: '#ea580c', room: '#64748b',
  cheque: '#0891b2', wallet: '#0891b2', 'white-bill': '#94a3b8',
};

const SOURCE_META = {
  checkout: { label: 'Room Checkout', color: '#00695c', bg: 'rgba(0,105,92,0.08)' },
  walkIn: { label: 'Other Service', color: '#7c3aed', bg: 'rgba(124,58,237,0.08)' },
  restaurant: { label: 'Restaurant', color: '#e65100', bg: 'rgba(230,81,0,0.08)' },
  banquet: { label: 'Banquet', color: '#b45309', bg: 'rgba(180,83,9,0.08)' },
};

// Cash/Card/UPI/Bank Transfer/BTC/HO Advance breakdown for a Banquet bill — mirrors
// hotelPaymentSplit() above, applied to BanquetReservation's bill* fields instead of
// HotelTransaction's. HO Advance is a plain already-collected payment tag here too (banquet
// never treats it as a future promise — see BanquetInvoice.jsx's own comment), so only BTC
// ever contributes to a pending/due amount (banquetPending below).
function banquetPaymentSplit(b) {
  const pm = (b.billPaymentMethod || '').toLowerCase();
  const total = Number(b.billFinalAmount) || 0;
  const legs = pm === 'split' ? (b.billSplitPayments || []) : [];
  const legAmt = (method) => legs.reduce((s, l) => s + ((l.method || '').toLowerCase() === method ? (Number(l.amount) || 0) : 0), 0);
  return {
    cash: pm === 'cash' ? total : legAmt('cash'),
    card: pm === 'card' ? total : legAmt('card'),
    upi: pm === 'upi' ? total : legAmt('upi'),
    bankTransfer: pm === 'banktransfer' ? total : legAmt('banktransfer'),
    btc: pm === 'btc' ? total : legAmt('btc'),
    hoAdvance: pm === 'hoadvance' ? total : legAmt('hoadvance'),
  };
}

// Same btcDue reasoning as BanquetInvoice.jsx's own balanceDue — BTC is banquet's one true
// deferred-payment method; a split bill's due reads from the actual leg composition.
function banquetPending(b) {
  const pm = (b.billPaymentMethod || '').toLowerCase();
  if (pm === 'split') {
    return (b.billSplitPayments || []).reduce((s, l) => s + ((l.method || '').toLowerCase() === 'btc' ? (Number(l.amount) || 0) : 0), 0);
  }
  return pm === 'btc' ? (Number(b.billFinalAmount) || 0) : 0;
}

const SUMMARY_CARDS = [
  { key: 'cashTotal', label: 'Cash Total', color: '#16a34a', bg: 'rgba(22,163,74,0.06)', border: 'rgba(22,163,74,0.2)' },
  { key: 'cardTotal', label: 'Card Total', color: '#2563eb', bg: 'rgba(37,99,235,0.06)', border: 'rgba(37,99,235,0.2)' },
  { key: 'upiTotal', label: 'UPI Total', color: '#7c3aed', bg: 'rgba(124,58,237,0.06)', border: 'rgba(124,58,237,0.2)' },
  { key: 'bankTransferTotal', label: 'Bank Transfer Total', color: '#0284c7', bg: 'rgba(2,132,199,0.06)', border: 'rgba(2,132,199,0.2)' },
  { key: 'btcTotal', label: 'BTC Total', color: '#f7931a', bg: 'rgba(247,147,26,0.06)', border: 'rgba(247,147,26,0.2)' },
  { key: 'hoAdvanceTotal', label: 'HO Advance Total', color: '#9333ea', bg: 'rgba(147,51,234,0.06)', border: 'rgba(147,51,234,0.2)' },
  { key: 'pendingTotal', label: 'Pending Total', color: '#ef4444', bg: 'rgba(239,68,68,0.06)', border: 'rgba(239,68,68,0.2)' },
];

// Payment Mode filter → split-leg column (2026-10-14 fix) — picking "Cash" was only ever matching
// r.paymentMode === 'cash' (a bill paid ENTIRELY in cash), so a bill split cash+card never showed
// up under "Cash" even though part of it genuinely was cash — it only ever appeared under the
// separate "Split" option. Each row already carries the correct per-method leg amount regardless
// of whether the bill was whole-method or split (hotelPaymentSplit/restaurant's own split columns
// above), so matching on that amount being > 0 picks up the split leg too. "Split"/"all" keep their
// existing exact-match behaviour — this only widens the 6 individual-method filters.
const PM_FILTER_LEG_FIELD = { cash: 'cash', card: 'card', upi: 'upi', banktransfer: 'bankTransfer', btc: 'btc', hoadvance: 'hoAdvance' };

const PAGE_OPTIONS = [25, 50, 100, 'ALL'];

const EXPORT_COLUMNS = [
  { key: 'sno', header: '#', align: 'center', width: 5 },
  // Bill Date (renamed 2026-11-13, agent.md, explicit user request) — always shows the bill's own
  // businessDate, regardless of Date Filter Mode. Previously labeled just "Date" and silently
  // swapped to settlementDateStr when Date Filter Mode was "Settlement Date", which looked
  // identical to the separate "Settlement Date" column and confused users (e.g. SLGBAR/26/590:
  // bill date 12 Nov, settled 13 Nov — both columns showed 13 Nov under that mode).
  { key: 'date', header: 'Bill Date', align: 'center', width: 11 },
  { key: 'billNo', header: 'Bill No', align: 'left', width: 15 },
  // Settlement Date (2026-11-01, agent.md, explicit user request) — shown as its own ALWAYS-VISIBLE
  // column. r.settlementDateStr is already computed per row for every source type (see the
  // settlementDateStr assignments above).
  { key: 'settlementDate', header: 'Settlement Date', align: 'center', width: 11 },
  { key: 'source', header: 'Source', align: 'left', width: 12 },
  { key: 'room', header: 'Room No', align: 'center', width: 8 },
  { key: 'guest', header: 'Guest Name', align: 'left', width: 16 },
  { key: 'company', header: 'Company Name', align: 'left', width: 16 },
  { key: 'item', header: 'Item Name', align: 'left', width: 20 },
  { key: 'pax', header: 'Pax', align: 'center', width: 6 },
  { key: 'bookingType', header: 'Booking Type', align: 'left', width: 12 },
  { key: 'taxable', header: 'Taxable Amount', align: 'right', width: 13 },
  { key: 'total', header: 'Total Amount', align: 'right', width: 12 },
  { key: 'paymentMode', header: 'Payment Mode', align: 'left', width: 12 },
  { key: 'paymentRef', header: 'Card No. / UTR', align: 'left', width: 20 },
  { key: 'cash', header: 'Cash', align: 'right', width: 10 },
  { key: 'card', header: 'Card', align: 'right', width: 10 },
  { key: 'upi', header: 'UPI', align: 'right', width: 10 },
  { key: 'bankTransfer', header: 'Bank Transfer', align: 'right', width: 11 },
  { key: 'btc', header: 'BTC', align: 'right', width: 10 },
  { key: 'hoAdvance', header: 'HO Advance', align: 'right', width: 11 },
  { key: 'pending', header: 'Settlement Pending', align: 'right', width: 12 },
];

const today = new Date().toISOString().split('T')[0];
const firstOfMonth = today.slice(0, 8) + '01';

// ─── Component ────────────────────────────────────────────────────────────────

export default function AllBillingRegister() {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { printConfig, user } = useAuth();
  const gstRegistered = !!(printConfig?.gstRegistered);
  const vatRegistered = !!(printConfig?.vatRegistered);
  const isSuperAdmin = ['super admin', 'super-admin', 'admin'].includes(normalizeRole(user?.role));
  const mutating = useSelector((s) => s.hotel.mutating);

  const checkoutTx = useSelector((s) => s.hotel.transactions);
  const walkInTx = useSelector((s) => s.hotel.walkInTransactions);
  const bookingTypes = useSelector((s) => s.hotel.bookingTypes);
  const hotelLoading = useSelector((s) => s.hotel.loading);
  const restaurantRows = useSelector((s) => s.restaurant.billingRows);
  const restaurantLoading = useSelector((s) => s.restaurant.billingLoading);
  const banquetReservations = useSelector((s) => s.banquet.reservations);
  const banquetLoading = useSelector((s) => s.banquet.loading);

  // Incoming drill-down filters (2026-08-24, Day End Report's Food Sale/Bar Sale click) — read
  // once on mount via the same URLSearchParams(location.search) convention every other drill-down
  // this session uses. Only seeds the STARTING value of dateFrom/dateTo/sourceFilter — falls back
  // to this page's own existing defaults (month-to-date, "all" sources) on a plain direct visit,
  // and the user's own later edits to these controls are never overridden.
  const location = useLocation();
  const initialFilters = useMemo(() => {
    const p = new URLSearchParams(location.search);
    return {
      dateFrom: p.get('dateFrom') || firstOfMonth,
      dateTo:   p.get('dateTo')   || today,
      source:   p.get('source')   || 'all',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [dateFrom, setDateFrom] = useState(initialFilters.dateFrom);
  const [dateTo, setDateTo] = useState(initialFilters.dateTo);
  // Settlement Date mode (2026-10-23, agent.md, Sinclairs request) — 'bill' (default, filters by
  // businessDate — when the bill was CREATED) or 'settlement' (filters by when the money was
  // actually COLLECTED: settledFromPendingAt/settledAt/btcSettledAt/billPaidAt, falling back to
  // the bill's own paidAt for a direct-pay bill that was collected at billing time).
  const [dateMode, setDateMode] = useState('bill');
  const [sourceFilter, setSourceFilter] = useState(initialFilters.source);
  const [bookingTypeFilter, setBookingTypeFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [itemFilter, setItemFilter] = useState('');
  const [pmFilter, setPmFilter] = useState('all');
  // E-Invoice filter (Sinclairs point 43) — see utils/einvoiceFilter.js. Display filter only.
  const [einvoiceFilter, setEinvoiceFilter] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(50); // -1 = ALL, matches BookingRegisterReport.jsx's own convention
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  useEffect(() => {
    dispatch(fetchHotelTransactions());
    dispatch(fetchWalkInTransactions());
    dispatch(fetchBookingTypes());
    dispatch(fetchBanquetReservationsData());
  }, [dispatch]);

  // Restaurant bills are NOT capped server-side (unlike the two hotel endpoints, which cap at
  // 200) — the date range must always be sent so this fetch stays bounded.
  useEffect(() => {
    dispatch(fetchBillingRegisterData({ dateFrom, dateTo, dateMode }));
  }, [dispatch, dateFrom, dateTo, dateMode]);

  const loading = hotelLoading || restaurantLoading || banquetLoading;

  // ── Normalise all three sources into one row shape ───────────────────────
  const rows = useMemo(() => {
    // walkIn amount lookup — used below to subtract posted walkIn bills from SLGFOM total
    const walkInAmtById = new Map();
    (walkInTx || []).forEach((t) => walkInAmtById.set(String(t._id), Number(t.totalAmount) || 0));

    const checkoutRows = (checkoutTx || []).map((t) => {
      // Room-only amount: subtract restaurant and walkIn bills already shown as their own rows.
      // restaurantFoodTotal/restaurantBarTotal are pre-computed by getHotelTransactions from
      // the populated restaurantBillIds. otherServiceBillIds are raw ObjectIds — looked up in
      // walkInAmtById above. For BTC checkouts restaurantBillIds is empty so nothing is subtracted.
      const restaurantPostedTotal = (Number(t.restaurantFoodTotal) || 0) + (Number(t.restaurantBarTotal) || 0);
      const walkInPostedTotal = (Array.isArray(t.otherServiceBillIds) ? t.otherServiceBillIds : [])
        .reduce((s, id) => s + (walkInAmtById.get(String(id)) || 0), 0);
      const fullTotal = Number(t.totalAmount) || 0;
      const roomOnlyTotal = Math.max(0, fullTotal - restaurantPostedTotal - walkInPostedTotal);
      const pm = effectiveMethod(t);
      const legs = Array.isArray(t.splitPayments) ? t.splitPayments : [];
      const legAmt = (method) => Number(legs.find((p) => (p.method || '').toLowerCase() === method)?.amount) || 0;
      // Room-only split allocation (2026-10-29, Cash/Card gap fix, v2) — getHotelTransactions
      // (hotelBillingController.js) now attaches this bill's OWN authoritative room-only cash/
      // card/etc split, computed server-side via the same FIFO allocation from the FULL bundled-
      // bill set (not whatever subset of restaurantRows happens to be in the client's current
      // date-filtered fetch — a prior client-side "subtract what's currently visible" attempt was
      // found to undercount and overstate the room's share whenever the bundled bills' own date
      // filter excluded some of them, confirmed live: SLGFOM/26/2237 showing Cash+Card > Total
      // Amount). Falls back to the old proportional fraction only when this field is absent
      // (single-method bills never need it — pm already matches one method below; walkIn-only
      // bundling with no restaurant split has no server allocation computed for it yet).
      const hasRoomAllocation = t.paymentMethod === 'split' && t.roomSplitAllocation && typeof t.roomSplitAllocation === 'object';
      const fraction = fullTotal > 0 ? roomOnlyTotal / fullTotal : 1;
      const legScaled = (method) => hasRoomAllocation
        ? Math.round((Number(t.roomSplitAllocation[method]) || 0) * 100) / 100
        : Math.round(legAmt(method) * fraction);
      const roomSplit = {
        cash:        pm === 'cash'        ? roomOnlyTotal : legScaled('cash'),
        card:        pm === 'card'        ? roomOnlyTotal : legScaled('card'),
        upi:         pm === 'upi'         ? roomOnlyTotal : legScaled('upi'),
        bankTransfer:pm === 'banktransfer'? roomOnlyTotal : legScaled('banktransfer'),
        btc:         pm === 'btc'         ? roomOnlyTotal : legScaled('btc'),
        hoAdvance:   pm === 'hoadvance'   ? roomOnlyTotal : legScaled('hoadvance'),
      };
      const fullPending = t.status === 'settlement_pending' ? (Number(t.balanceDue) || Math.max(0, fullTotal - (Number(t.totalPaid) || 0))) : 0;
      return {
        key: `hc_${t._id}`,
        sourceType: 'checkout',
        paymentRef: getPaymentRef(t, 'checkout'),
        date: t.businessDate ? `${t.businessDate}T00:00:00` : (t.paidAt || t.createdAt),
        businessDateStr: t.businessDate || toLocalISODate(t.paidAt || t.createdAt),
        // Settlement Date — settledFromPendingAt if this was a BTC bill settled later, else paidAt
        // (2026-10-29 fix — this used to fall back to businessDate, the operating-day LABEL, which
        // contradicts this very field's own stated purpose above it: "when the money was actually
        // COLLECTED". businessDate and paidAt usually land on the same calendar date for a settled
        // past day, but can genuinely diverge on a still-live "today" — a bill's businessDate can be
        // set before midnight while its real paidAt timestamp crosses into the next day, or vice
        // versa. Falling back to businessDate there disagreed with Day End Report's own Collections
        // total, which has always bucketed by paidAt for exactly this reason — confirmed live,
        // SLGFOM/26/2247, counted under 29-Oct here but under a different date in Day End/Cashier
        // Report before this fix).
        settlementDateStr: t.settledFromPendingAt
          ? toLocalISODate(t.settledFromPendingAt)
          : toLocalISODate(t.paidAt || t.createdAt),
        billNo: t.billNo || t.invoiceNumber || '—',
        room: t.roomNumber || '',
        guest: t.guestName || '',
        company: t.companyName || '',
        gstin: t.gstin || '',
        item: checkoutItemName(t),
        pax: t.pax || '',
        bookingType: t.bookingTypeName || '',
        taxable: Number(t.taxableValue) || 0,
        total: roomOnlyTotal,
        paymentMode: pm,
        ...roomSplit,
        pending: Math.round(fullPending * fraction),
        _raw: t,
      };
    });

    const walkInRows = (walkInTx || []).map((t) => {
      const split = hotelPaymentSplit(t);
      return {
        key: `wi_${t._id}`,
        sourceType: 'walkIn',
        paymentRef: getPaymentRef(t, 'walkIn'),
        date: t.businessDate ? `${t.businessDate}T00:00:00` : (t.paidAt || t.createdAt),
        businessDateStr: t.businessDate || toLocalISODate(t.paidAt || t.createdAt),
        // Settlement Date — settledAt if this was a Due/postToRoom bill settled later, else paidAt
        // (2026-10-29 fix, same reasoning as checkoutRows' identical fix above — falling back to
        // businessDate here contradicted this field's own "when money was actually collected"
        // purpose and disagreed with Day End Report's paidAt-based Collections total).
        settlementDateStr: t.settledAt
          ? toLocalISODate(t.settledAt)
          : toLocalISODate(t.paidAt || t.createdAt),
        billNo: t.billNo || t.invoiceNumber || '—',
        room: t.hotelRoomNumber || '',
        guest: t.guestName || '',
        company: t.companyName || '',
        gstin: t.gstin || '',
        item: (t.services || []).map((s) => s.serviceName).filter(Boolean).join(', ') || '—',
        pax: t.pax || '',
        bookingType: t.bookingTypeName || '',
        // No stored taxableValue field on this model (unlike HotelTransaction) — same
        // subtotal-minus-discount definition the schema's own comment documents.
        taxable: (Number(t.subtotal) || 0) - (Number(t.discountAmount) || 0),
        total: Number(t.totalAmount) || 0,
        paymentMode: effectiveMethod(t),
        ...split,
        pending: !t.settled ? (Number(t.totalAmount) || 0) : 0,
        _raw: t,
      };
    });

    const restaurantNormalised = (restaurantRows || []).map((row) => ({
      key: `pt_${row.txId}`,
      sourceType: 'restaurant',
      date: row.businessDate ? `${row.businessDate}T00:00:00` : row.date,
      businessDateStr: row.businessDate || toLocalISODate(row.date),
      // Settlement Date — btcSettledAt for BTC; roomSettledAt for any room-posted bill
      // (hotel checkout or counter); paidAt (row.date) for direct-pay counter bills.
      // businessDate is the bill generation date — never the payment date.
      settlementDateStr: row.btcSettledAt
        ? toLocalISODate(row.btcSettledAt)
        : row.roomSettledAt
          ? toLocalISODate(row.roomSettledAt)
          : toLocalISODate(row.date),
      billNo: row.billNo || '—',
      room: row.hotelRoomNumber || '',
      guest: row.custName || row.hotelGuestName || '',
      company: row.companyName || '',
      gstin: row.gstin || '',
      item: row.particulars || '—',
      pax: row.pax || '',
      bookingType: '',
      // Bug fix (2026-08-24, agent.md) — row.subtotal (getBillingRegister's pass-through of
      // PosTransaction.subtotal) is ALREADY net of discount for a real checkout (the live client,
      // ProcessPaymentDialog.jsx, always sends its own already-discounted postDiscSubtotal, same
      // finding as §124's Tally fix) — subtracting discountAmount again here double-discounted
      // every restaurant row, understating Taxable Amount by the discount a second time. Confirmed
      // live: SLGRES/26/007, subtotal 300 (already net) minus discountAmount 20 wrongly showed
      // 280 instead of the correct 300 (300 + 5% GST = 315, matching the row's own Total Amount).
      // Does NOT apply to the walkIn source below — HotelWalkInTransaction.subtotal is genuinely
      // pre-discount there (its own schema comment documents this), a different convention.
      taxable: Number(row.subtotal) || 0,
      total: Number(row.amount) || 0,
      paymentMode: (row.paymentMethod || '').toLowerCase(),
      cash: row.cash || 0,
      card: row.card || 0,
      upi: row.upi || 0,
      bankTransfer: row.bankTransfer || 0,
      btc: row.btc || 0,
      hoAdvance: row.hoAdvance || 0,
      pending: row.settlementPending || 0,
      paymentRef: getPaymentRef(row, 'restaurant'),
      _raw: row,
    }));

    // Banquet — direct-pay bills only (billHotelBookingId: null); a room-posted one is bundled into
    // Hotel Checkout above instead (same double-count guard reportController.getReceiptRegister's
    // own section 4 comment documents). Cancelled reservations are excluded, same convention
    // BanquetInvoice.jsx's own invoiceRows uses — they belong in the Cancelled Bills Report, not here.
    const banquetRows = (banquetReservations || [])
      .filter((b) => b.status !== 'cancelled' && (b.billStatus === 'paid' || b.billStatus === 'settlement_pending') && !b.billHotelBookingId)
      .map((b) => {
        const split = banquetPaymentSplit(b);
        return {
          key: `bq_${b.id}`,
          sourceType: 'banquet',
          date: b.billBusinessDate ? `${b.billBusinessDate}T00:00:00` : (b.billSettledFromPendingAt || b.updatedAt),
          businessDateStr: b.billBusinessDate || toLocalISODate(b.billSettledFromPendingAt || b.updatedAt),
          // Settlement Date — billSettledFromPendingAt if settled later, else billPaidAt/updatedAt
          // (2026-10-29 fix, same reasoning as checkoutRows/walkInRows above — billBusinessDate is
          // the operating-day LABEL, not when money was actually collected).
          settlementDateStr: b.billSettledFromPendingAt
            ? toLocalISODate(b.billSettledFromPendingAt)
            : toLocalISODate(b.billPaidAt || b.updatedAt),
          billNo: buildBanquetInvoiceNo(b, printConfig) || '—',
          room: '',
          guest: b.guestName || '',
          company: b.companyName || '',
          gstin: b.gstinUin || '',
          item: b.functionRoom || b.eventType || '—',
          pax: b.billDraft?.billGuests || '',
          bookingType: '',
          taxable: Number(b.billTaxableValue) || 0,
          total: Number(b.billFinalAmount) || 0,
          paymentMode: (b.billPaymentMethod || '').toLowerCase(),
          ...split,
          pending: banquetPending(b),
          paymentRef: getPaymentRef(b, 'banquet'),
          _raw: b,
        };
      });

    return [...checkoutRows, ...walkInRows, ...restaurantNormalised, ...banquetRows]
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [checkoutTx, walkInTx, restaurantRows, banquetReservations, printConfig]);

  const hasFilter = !!(sourceFilter !== 'all' || bookingTypeFilter || companyFilter || itemFilter || pmFilter !== 'all' || einvoiceFilter !== 'all');

  const resetFilters = () => {
    setSourceFilter('all'); setBookingTypeFilter(''); setCompanyFilter(''); setItemFilter(''); setPmFilter('all'); setEinvoiceFilter('all'); setPage(0);
  };

  const filtered = useMemo(() => rows.filter((r) => {
    // Settlement Date mode (2026-10-23, agent.md) — compares against settlementDateStr instead
    // of businessDateStr when active; the restaurant fetch itself is already server-filtered on
    // the matching field (reportController.getBillingRegister's dateMode), this just makes the
    // other 3 sources (fetched unbounded) agree.
    const dateStr = dateMode === 'settlement' ? r.settlementDateStr : r.businessDateStr;
    if (dateFrom && dateStr && dateStr < dateFrom) return false;
    if (dateTo && dateStr && dateStr > dateTo) return false;
    if (sourceFilter !== 'all' && r.sourceType !== sourceFilter) return false;
    if (bookingTypeFilter && r.bookingType !== bookingTypeFilter) return false;
    if (pmFilter !== 'all' && pmFilter !== 'split' && r.paymentMode !== pmFilter) {
      const legField = PM_FILTER_LEG_FIELD[pmFilter];
      const hasSplitLeg = legField && r.paymentMode === 'split' && Number(r[legField]) > 0;
      if (!hasSplitLeg) return false;
    } else if (pmFilter === 'split' && r.paymentMode !== 'split') {
      return false;
    }
    if (!matchesEinvoiceFilter(einvoiceFilter, { einvoiceStatus: r._raw?.einvoiceStatus, gstin: r._raw?.gstin || r.gstin, orderType: r._raw?.orderType, roomServiceBillMode: r._raw?.roomServiceBillMode }, !!printConfig?.einvoiceEnabled)) return false;
    if (companyFilter) {
      const needle = companyFilter.trim().toLowerCase();
      const hay = `${r.company} ${r.gstin}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (itemFilter) {
      if (!r.item.toLowerCase().includes(itemFilter.trim().toLowerCase())) return false;
    }
    return true;
  }), [rows, dateFrom, dateTo, dateMode, sourceFilter, bookingTypeFilter, pmFilter, einvoiceFilter, printConfig?.einvoiceEnabled, companyFilter, itemFilter]);

  const summary = useMemo(() => filtered.reduce((acc, r) => {
    acc.cashTotal += r.cash || 0;
    acc.cardTotal += r.card || 0;
    acc.upiTotal += r.upi || 0;
    acc.bankTransferTotal += r.bankTransfer || 0;
    acc.btcTotal += r.btc || 0;
    acc.hoAdvanceTotal += r.hoAdvance || 0;
    acc.pendingTotal += r.pending || 0;
    return acc;
  }, { cashTotal: 0, cardTotal: 0, upiTotal: 0, bankTransferTotal: 0, btcTotal: 0, hoAdvanceTotal: 0, pendingTotal: 0 }), [filtered]);

  const overallTotal = useMemo(() => filtered.reduce((s, r) => s + (r.total || 0), 0), [filtered]);
  const overallTaxable = useMemo(() => filtered.reduce((s, r) => s + (r.taxable || 0), 0), [filtered]);

  const totalPages = rpp === -1 ? 1 : Math.max(1, Math.ceil(filtered.length / rpp));
  const displayed = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);

  // ── Selection (checkbox column) — mirrors HotelBilling.jsx's own convention exactly ─────────
  useEffect(() => { setSelectedIds(new Set()); }, [dateFrom, dateTo, dateMode, sourceFilter, bookingTypeFilter, pmFilter, einvoiceFilter, companyFilter, itemFilter]);

  const allPageSelected = displayed.length > 0 && displayed.every((r) => selectedIds.has(r.key));
  const somePageSelected = displayed.some((r) => selectedIds.has(r.key));

  const toggleRow = (key) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const toggleAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      displayed.forEach((r) => (allPageSelected ? next.delete(r.key) : next.add(r.key)));
      return next;
    });
  };

  // Selected rows if any are checked, otherwise every filtered row — same fallback both the
  // top-level Export button and the selection toolbar's "Export N selected" button read from.
  const exportSourceRows = () => (selectedIds.size > 0 ? filtered.filter((r) => selectedIds.has(r.key)) : filtered);

  // ── Edit (2026-09-17, agent.md) — this report had Reprint but no Edit at all for its checkout
  // rows, even though they're the same HotelTransaction shape HotelBilling.jsx already edits.
  // Scoped to guest/company/GST/address + payment re-settle only (the same fields as
  // HotelBilling.jsx's "Edit Bill Details" quick edit) — deliberately NOT porting that dialog's
  // "Full Edit — entire booking" (opens the full HotelRoomBookingDialog check-in form) or its
  // walk-in-only Company Billing/Room Tag fields, since this report only ever shows
  // sourceType==='checkout' (room bill) rows, never walk-ins, and Full Edit is its own
  // materially larger feature already reachable from HotelBilling.jsx. Same Post-Print Bill
  // Lockdown rule as HotelBilling.jsx: identity/company/GST fields are Company-Admin-only once
  // finalBillPrinted; Business Date + Re-Settle Payment stay open to any role that can reach this
  // dialog, since those aren't changes to what the guest was billed.
  const RESETTLE_PM = [
    { id: 'cash',         label: 'Cash',          color: '#16A34A' },
    { id: 'card',         label: 'Card',          color: '#2563EB' },
    { id: 'upi',          label: 'UPI',           color: '#7C3AED' },
    { id: 'cheque',       label: 'Cheque',        color: '#0891B2' },
    { id: 'banktransfer', label: 'Bank Transfer', color: '#0EA5E9' },
    { id: 'hoadvance',    label: 'HO Advance',    color: '#9333EA' },
    { id: 'btc',          label: 'BTC',           color: '#F7931A' },
  ];
  const [editRow, setEditRow] = useState(null);
  const [editForm, setEditForm] = useState({ guestName: '', phone: '', companyName: '', gstin: '', billingAddress: '', billingState: '', billingStateCode: '', billingPincode: '', paymentMethod: 'cash', businessDate: '' });
  const [editOriginalBusinessDate, setEditOriginalBusinessDate] = useState('');
  const [editBusinessDateReason, setEditBusinessDateReason] = useState('');
  const [editChequeNo, setEditChequeNo] = useState('');
  const [editChequeDate, setEditChequeDate] = useState('');
  const [editBankName, setEditBankName] = useState('');
  const [editBankTransferBankName, setEditBankTransferBankName] = useState('');
  const [editBankTransferUtrId, setEditBankTransferUtrId] = useState('');
  const [editUpiTransactionId, setEditUpiTransactionId] = useState('');
  const [editUpiApp, setEditUpiApp] = useState('');
  const [editCardNo, setEditCardNo] = useState('');
  const [editCardUtrId, setEditCardUtrId] = useState('');
  const emptyEditSplitLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '' });
  const [isEditSplit, setIsEditSplit] = useState(false);
  const [editSplitLegs, setEditSplitLegs] = useState([emptyEditSplitLeg('cash'), emptyEditSplitLeg('card')]);
  const updateEditSplitLeg = (idx, field, value) =>
    setEditSplitLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  const [editBtcCompanyName, setEditBtcCompanyName] = useState('');
  const [editBtcPhone, setEditBtcPhone] = useState('');

  // Same eligibility rule as HotelBilling.jsx's resettleInfo — a bill still awaiting BTC
  // settlement has nothing to re-settle yet.
  function resettleInfo(tx) {
    const canResettle = tx.status !== 'settlement_pending';
    const currentPm = tx.paymentMethod || 'cash';
    return { canResettle, currentPm: RESETTLE_PM.some((m) => m.id === currentPm) ? currentPm : '' };
  }

  const openEditDialog = (tx) => {
    setEditRow(tx);
    const { currentPm } = resettleInfo(tx);
    setEditForm({
      guestName: tx.guestName || '', phone: tx.phone || '', companyName: tx.companyName || '',
      gstin: tx.gstin || '', billingAddress: tx.billingAddress || '',
      billingState: tx.billingState || '', billingStateCode: tx.billingStateCode || '', billingPincode: tx.billingPincode || '',
      paymentMethod: currentPm,
      businessDate: tx.businessDate || toLocalISODate(tx.paidAt || tx.createdAt),
    });
    setEditOriginalBusinessDate(tx.businessDate || toLocalISODate(tx.paidAt || tx.createdAt));
    setEditBusinessDateReason('');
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
  };

  const handleEditSave = async () => {
    if (!editRow) return;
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
    // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
    // Transfer's always-required fields above.
    if (pmChanged && printConfig?.cardUpiDetailsMandatory && effectivePm === 'card' && !editCardNo.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Card No. is required for card payment', severity: 'error' }));
      return;
    }
    if (pmChanged && printConfig?.cardUpiDetailsMandatory && effectivePm === 'upi' && !editUpiTransactionId.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Transaction ID is required for UPI payment', severity: 'error' }));
      return;
    }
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
      if (printConfig?.cardUpiDetailsMandatory && editSplitLegs.some((p) => p.method === 'card' && !p.cardNo?.trim())) {
        dispatch(openSnackbar({ open: true, message: 'Card No. is required for a Card split leg', severity: 'error' }));
        return;
      }
      if (printConfig?.cardUpiDetailsMandatory && editSplitLegs.some((p) => p.method === 'upi' && !p.upiTransactionId?.trim())) {
        dispatch(openSnackbar({ open: true, message: 'Transaction ID is required for a UPI split leg', severity: 'error' }));
        return;
      }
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

    // Post-Print Bill Lockdown bug fix (2026-09-21, agent.md — same real bug as
    // HotelBilling.jsx's identical payload, softynex demo SLGFOM/26/062): a Manager doing a
    // Payment-Method-only correction on an already-printed bill got a 403 even though Payment
    // Method corrections are explicitly meant to stay open to Manager. This payload always
    // included guestName/companyName/gstin/etc. — unchanged, just carried over from editForm's
    // prefill — tripping the server's key-presence check even with no actual content change
    // (server hardened separately, finalBillLock.js, to compare values — this client-side fix is
    // belt-and-suspenders, matching the `!editRow?.finalBillPrinted || isSuperAdmin` gate already
    // used elsewhere in this dialog to hide these same fields).
    const canEditBillContent = !editRow?.finalBillPrinted || isSuperAdmin;
    const payload = {
      ...(canEditBillContent && {
        guestName: editForm.guestName, phone: editForm.phone, companyName: editForm.companyName, gstin: editForm.gstin,
        billingAddress: editForm.billingAddress, billingState: editForm.billingState, billingStateCode: editForm.billingStateCode, billingPincode: editForm.billingPincode,
      }),
      businessDate: editForm.businessDate, ...businessDateReasonPayload, ...resettlePayload,
    };

    const result = await dispatch(patchTransactionGuestInfoEntry({ id: editRow._id, payload }));
    if (patchTransactionGuestInfoEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to update', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: pmChanged ? 'Bill details updated and payment re-settled' : 'Guest information updated', severity: 'success' }));
    setEditRow(null);
  };

  // ── Reprint ────────────────────────────────────────────────────────────────
  // Delegates to the same builder HotelBilling.jsx's own Reprint uses (2026-09-17, agent.md) —
  // this used to be a separate hand-copy that silently fell behind every fix landed over there
  // (Extra Bed, linked-room breakdown, food plan suffix, restaurantBillIds/banquetBillIds
  // matching), producing a reprint here that visibly differed from a fresh print of the same
  // bill. No "Reprint Options" step here (unlike HotelBilling.jsx) — uses the builder's own
  // show-everything defaults, which is the correct default reprint behavior.
  const reprintCheckout = (row) =>
    printRoomCheckoutBillHtml(row._raw, {
      isPaid: row._raw.status !== 'settlement_pending',
      printConfig, gstRegistered,
    });

  const reprintWalkIn = (row) => {
    const tx = row._raw;
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(buildWalkInReceiptHtml({
      invoiceNumber: tx.billNo || tx.invoiceNumber,
      roomNumber: tx.hotelRoomNumber,
      guestName: tx.guestName,
      phone: tx.phone,
      isCompanyGuest: tx.isCompanyGuest,
      companyName: tx.companyName,
      gstin: tx.gstin,
      billingAddress: tx.billingAddress,
      billingState: tx.billingState,
      billingStateCode: tx.billingStateCode,
      billingPincode: tx.billingPincode,
      services: tx.services || [],
      subtotal: Number(tx.subtotal) || 0,
      discountAmount: Number(tx.discountAmount) || 0,
      cgstAmount: Number(tx.cgstAmount) || 0,
      sgstAmount: Number(tx.sgstAmount) || 0,
      roundOff: Number(tx.roundOff) || 0,
      totalAmount: Number(tx.totalAmount) || 0,
      paymentMethod: tx.settledMethod || tx.paymentMethod,
      splitPayments: tx.splitPayments || [],
      printConfig,
      billDate: tx.businessDate || null,
      einvoice: tx.einvoiceStatus === 'generated'
        ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
        : null,
    }));
    w.document.close();
    setTimeout(() => w.print(), 300);
  };

  const reprintRestaurant = (row) => {
    const config = { ...buildRestaurantReceiptConfig(row._raw, gstRegistered, vatRegistered, printConfig), restaurant: withAbsoluteLogo(printConfig) || undefined };
    printA4ReceiptInBrowser(config);
  };

  const reprintBanquet = (row) => printBanquetInvoice(row._raw, printConfig);

  const handleReprint = (row) => {
    if (row.sourceType === 'checkout') return reprintCheckout(row);
    if (row.sourceType === 'walkIn') return reprintWalkIn(row);
    if (row.sourceType === 'banquet') return reprintBanquet(row);
    return reprintRestaurant(row);
  };

  // ── Export ─────────────────────────────────────────────────────────────────
  const buildExportRows = () => exportSourceRows().map((r, idx) => ({
    sno: idx + 1,
    // Bill Date column always shows the bill's own businessDate (2026-11-13, reverted the
    // 2026-10-29 "follows filter mode" behavior — that made this column show the same value as
    // the separate "Settlement Date" column under Settlement Date mode, which read as a bug).
    // dateMode still controls which field the From/To range filters against (see dateStr above).
    date: fmtDate(r.businessDateStr),
    billNo: r.billNo,
    settlementDate: fmtDate(r.settlementDateStr),
    source: SOURCE_META[r.sourceType]?.label || r.sourceType,
    room: r.room || '—',
    guest: r.guest || '—',
    company: r.company || '—',
    item: r.item || '—',
    pax: r.pax || '—',
    bookingType: r.bookingType || '—',
    taxable: (r.taxable || 0).toFixed(2),
    total: (r.total || 0).toFixed(2),
    paymentMode: r.paymentMode || '—',
    paymentRef: r.paymentRef || '',
    cash: (r.cash || 0).toFixed(2),
    card: (r.card || 0).toFixed(2),
    upi: (r.upi || 0).toFixed(2),
    bankTransfer: (r.bankTransfer || 0).toFixed(2),
    btc: (r.btc || 0).toFixed(2),
    hoAdvance: (r.hoAdvance || 0).toFixed(2),
    pending: (r.pending || 0).toFixed(2),
  }));

  // Totals over whatever's actually being exported (selection-or-filtered), not always the full
  // filtered set's summary cards — agent.md §"export must show what you see".
  const buildExportTotals = () => {
    const src = exportSourceRows();
    const t = src.reduce((acc, r) => {
      acc.taxable += r.taxable || 0;
      acc.total += r.total || 0;
      acc.cash += r.cash || 0;
      acc.card += r.card || 0;
      acc.upi += r.upi || 0;
      acc.bankTransfer += r.bankTransfer || 0;
      acc.btc += r.btc || 0;
      acc.hoAdvance += r.hoAdvance || 0;
      acc.pending += r.pending || 0;
      return acc;
    }, { taxable: 0, total: 0, cash: 0, card: 0, upi: 0, bankTransfer: 0, btc: 0, hoAdvance: 0, pending: 0 });
    return {
      sno: '', date: '', billNo: 'Total', settlementDate: '', source: '', room: '', guest: '', company: '', item: '', pax: '', bookingType: '',
      taxable: t.taxable.toFixed(2),
      total: t.total.toFixed(2),
      paymentMode: '', paymentRef: '',
      cash: t.cash.toFixed(2),
      card: t.card.toFixed(2),
      upi: t.upi.toFixed(2),
      bankTransfer: t.bankTransfer.toFixed(2),
      btc: t.btc.toFixed(2),
      hoAdvance: t.hoAdvance.toFixed(2),
      pending: t.pending.toFixed(2),
    };
  };

  const exportSubtitle = () => `${dateMode === 'settlement' ? 'Settlement' : 'Bill'} Date Range: ${fmtDate(dateFrom)} to ${fmtDate(dateTo)} · ${exportSourceRows().length} bill${exportSourceRows().length !== 1 ? 's' : ''}`;

  const handleExportPdf = () => {
    printReport({
      printConfig, title: 'All Billing Register', subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
    });
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `all-billing-register-${today}.xlsx`,
        sheetName: 'All Billing',
        title: 'All Billing Register',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="All Billing Register"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} bill${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#00695c', 0.1), color: '#00695c' }} />
                <ReportExportMenu
                  disabled={filtered.length === 0}
                  exporting={exporting}
                  onExportPdf={handleExportPdf}
                  onExportExcel={handleExportExcel}
                  sx={{ background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' }}
                />
              </Stack>
            }
          >
            <Stack spacing={2.5}>
              <Typography variant="body2" color="text.secondary">
                Every Hotel bill (Room Checkout + Other Services), every Restaurant bill, and every direct-pay Banquet bill in one register.
              </Typography>

              {/* Summary cards */}
              <Grid container spacing={2}>
                {SUMMARY_CARDS.map((card) => (
                  <Grid key={card.key} size={{ xs: 6, sm: 4, md: 2 }}>
                    <Paper sx={{ p: 1.75, borderRadius: 3, border: `1px solid ${card.border}`, bgcolor: card.bg }} elevation={0}>
                      <Typography variant="caption" color="text.secondary" display="block" noWrap>{card.label}</Typography>
                      <Typography variant="h5" fontWeight={800} sx={{ mt: 0.5, color: card.color }}>{rupee(summary[card.key])}</Typography>
                    </Paper>
                  </Grid>
                ))}
              </Grid>

              {/* Filters */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#00695c', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#00695c', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {hasFilter && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                          <TextField fullWidth size="small" type="date" value={dateFrom}
                            onChange={(e) => { setDateFrom(e.target.value); setPage(0); }}
                            InputLabelProps={{ shrink: true }}
                            InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                          <TextField fullWidth size="small" type="date" value={dateTo}
                            onChange={(e) => { setDateTo(e.target.value); setPage(0); }}
                            InputLabelProps={{ shrink: true }}
                            InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date Filter Mode</Typography>
                          <TextField fullWidth select size="small" value={dateMode}
                            onChange={(e) => { setDateMode(e.target.value); setPage(0); }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="bill">Bill Date</MenuItem>
                            <MenuItem value="settlement">Settlement Date</MenuItem>
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Source</Typography>
                          <TextField fullWidth select size="small" value={sourceFilter}
                            onChange={(e) => { setSourceFilter(e.target.value); setPage(0); }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="all">All Sources</MenuItem>
                            {Object.entries(SOURCE_META).map(([key, meta]) => (
                              <MenuItem key={key} value={key}>{meta.label}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Booking Type</Typography>
                          <TextField fullWidth select size="small" value={bookingTypeFilter}
                            onChange={(e) => { setBookingTypeFilter(e.target.value); setPage(0); }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Booking Types</MenuItem>
                            {bookingTypes.map((t) => (
                              <MenuItem key={t._id} value={t.name}>{t.name}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment Mode</Typography>
                          <TextField fullWidth select size="small" value={pmFilter}
                            onChange={(e) => { setPmFilter(e.target.value); setPage(0); }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="all">All Payment Modes</MenuItem>
                            <MenuItem value="cash">Cash</MenuItem>
                            <MenuItem value="card">Card</MenuItem>
                            <MenuItem value="upi">UPI</MenuItem>
                            <MenuItem value="banktransfer">Bank Transfer</MenuItem>
                            <MenuItem value="btc">BTC</MenuItem>
                            <MenuItem value="hoadvance">HO Advance</MenuItem>
                            <MenuItem value="split">Split</MenuItem>
                          </TextField>
                        </Stack>
                      </Grid>
                      {printConfig?.einvoiceEnabled && (
                        <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                          <Stack spacing={0.5}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>E-Invoice</Typography>
                            <TextField fullWidth select size="small" value={einvoiceFilter}
                              onChange={(e) => { setEinvoiceFilter(e.target.value); setPage(0); }}
                              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                              {EINVOICE_FILTER_OPTIONS.map((o) => (
                                <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                              ))}
                            </TextField>
                          </Stack>
                        </Grid>
                      )}
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company / GST No.</Typography>
                          <TextField fullWidth size="small" placeholder="Search company or GSTIN…" value={companyFilter}
                            onChange={(e) => { setCompanyFilter(e.target.value); setPage(0); }}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item Name</Typography>
                          <TextField fullWidth size="small" placeholder="Search item / service…" value={itemFilter}
                            onChange={(e) => { setItemFilter(e.target.value); setPage(0); }}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      {hasFilter && (
                        <Grid size={{ xs: 12 }}>
                          <Chip size="small" label="Reset Filters" clickable onClick={resetFilters}
                            icon={<FilterAltOffRoundedIcon sx={{ fontSize: 14 }} />}
                            sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#ef4444',
                              borderColor: 'rgba(239,68,68,0.4)', bgcolor: 'rgba(239,68,68,0.06)', border: '1.5px solid' }} />
                        </Grid>
                      )}
                    </Grid>
                  </Box>
                </Collapse>
              </Paper>

              {/* Selection + export toolbar — only visible when rows are checked */}
              {selectedIds.size > 0 && (
                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}
                  sx={{ px: 2, py: 1, borderRadius: 2, bgcolor: 'rgba(0,105,92,0.07)', border: '1px solid rgba(0,105,92,0.2)' }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip label={`${selectedIds.size} row${selectedIds.size !== 1 ? 's' : ''} selected`} size="small"
                      sx={{ fontWeight: 700, fontSize: 12, bgcolor: 'rgba(0,105,92,0.12)', color: '#00695c',
                        border: '1.5px solid rgba(0,105,92,0.3)' }} />
                    <Chip size="small" label="Clear" clickable onClick={() => setSelectedIds(new Set())}
                      sx={{ fontSize: 12, color: 'text.secondary' }} />
                  </Stack>
                  <ReportExportMenu
                    label={`Export ${selectedIds.size} row${selectedIds.size !== 1 ? 's' : ''}`}
                    exporting={exporting}
                    onExportPdf={handleExportPdf}
                    onExportExcel={handleExportExcel}
                    sx={{ background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' }}
                  />
                </Stack>
              )}

              {/* Table */}
              <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.18)' }}>
                {loading ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                    <CircularProgress size={36} thickness={4} />
                  </Box>
                ) : (
                  <TableContainer sx={{ maxHeight: '70vh', overflow: 'auto',
                    // Thicker, always-visible scrollbar (both axes) — the browser-default thin
                    // scrollbar is hard to grab/drag on a wide table like this one.
                    '&::-webkit-scrollbar': { height: 14, width: 14 },
                    '&::-webkit-scrollbar-track': { bgcolor: 'rgba(148,163,184,0.12)' },
                    '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(0,105,92,0.45)', borderRadius: 7,
                      border: '3px solid transparent', backgroundClip: 'padding-box',
                      '&:hover': { bgcolor: 'rgba(0,105,92,0.65)' } },
                    '&::-webkit-scrollbar-corner': { bgcolor: 'transparent' },
                    scrollbarWidth: 'auto', scrollbarColor: 'rgba(0,105,92,0.45) rgba(148,163,184,0.12)' }}>
                    <Table size="small" stickyHeader sx={{ tableLayout: 'fixed', width: '100%', minWidth: 2005 }}>
                      <colgroup>
                        <col style={{ width: 40 }} />
                        <col style={{ width: 55 }} />
                        <col style={{ width: 90 }} />
                        <col style={{ width: 140 }} />
                        <col style={{ width: 110 }} />
                        <col style={{ width: 110 }} />
                        <col style={{ width: 80 }} />
                        <col style={{ width: 130 }} />
                        <col style={{ width: 140 }} />
                        <col style={{ width: 160 }} />
                        <col style={{ width: 55 }} />
                        <col style={{ width: 105 }} />
                        <col style={{ width: 100 }} />
                        <col style={{ width: 95 }} />
                        <col style={{ width: 95 }} />
                        <col style={{ width: 85 }} />
                        <col style={{ width: 85 }} />
                        <col style={{ width: 85 }} />
                        <col style={{ width: 95 }} />
                        <col style={{ width: 85 }} />
                        <col style={{ width: 95 }} />
                        <col style={{ width: 100 }} />
                        <col style={{ width: 70 }} />
                      </colgroup>
                      <TableHead>
                        <TableRow sx={{ bgcolor: '#004d40' }}>
                          {/* Frozen columns are DESKTOP-ONLY (agent.md §10) — pinning ~225px of
                              columns would leave almost no width on a phone-width viewport. Mobile
                              falls back to a plain horizontally-scrolling table, same as
                              HotelBilling.jsx's own §54.1 pattern. */}
                          <TableCell padding="checkbox" sx={{ borderBottom: 'none', pl: 1,
                            bgcolor: '#004d40', ...(!isMobile && { position: 'sticky', left: 0, zIndex: 3 }) }}>
                            <Checkbox size="small"
                              checked={allPageSelected}
                              indeterminate={!allPageSelected && somePageSelected}
                              onChange={toggleAllPage}
                              sx={{ color: 'rgba(255,255,255,0.6)', '&.Mui-checked': { color: '#fff' },
                                '&.MuiCheckbox-indeterminate': { color: '#fff' }, p: 0.5 }} />
                          </TableCell>
                          {[
                            { label: '#', align: 'center', stickyLeft: 40 },
                            { label: 'Bill Date', align: 'center', stickyLeft: 95 },
                            { label: 'Bill No', align: 'left', stickyLeft: 185 },
                            { label: 'Settlement Date', align: 'center' },
                            { label: 'Source', align: 'left' },
                            { label: 'Room No', align: 'center' },
                            { label: 'Guest Name', align: 'left' },
                            { label: 'Company Name', align: 'left' },
                            { label: 'Item Name', align: 'left' },
                            { label: 'Pax', align: 'center' },
                            { label: 'Booking Type', align: 'left' },
                            { label: 'Taxable Amount', align: 'right' },
                            { label: 'Total Amount', align: 'right' },
                            { label: 'Payment Mode', align: 'left' },
                            { label: 'Cash', align: 'right' },
                            { label: 'Card', align: 'right' },
                            { label: 'UPI', align: 'right' },
                            { label: 'Bank Transfer', align: 'right' },
                            { label: 'BTC', align: 'right' },
                            { label: 'HO Advance', align: 'right' },
                            { label: 'Settlement Pending', align: 'right' },
                            { label: 'Action', align: 'center' },
                          ].map(({ label, align, stickyLeft }) => (
                            <TableCell key={label} align={align}
                              sx={{ borderBottom: 'none', color: '#fff !important', fontWeight: 700,
                                fontSize: 11.5, letterSpacing: '0.3px', py: 1.25, whiteSpace: 'nowrap',
                                overflow: 'hidden', textOverflow: 'ellipsis',
                                // Table's stickyHeader prop injects its own (paper/white) background
                                // on every header cell — must override back to the teal header color
                                // here, not just on the pinned columns, or the rest of the header row
                                // turns white on scroll.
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
                        {displayed.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={23} align="center" sx={{ py: 8, color: '#94a3b8' }}>
                              <ReceiptLongRoundedIcon sx={{ fontSize: 40, mb: 1, opacity: 0.4 }} />
                              <Typography variant="body2">No bills found for the selected filters</Typography>
                            </TableCell>
                          </TableRow>
                        ) : displayed.map((r, idx) => {
                          const src = SOURCE_META[r.sourceType];
                          const pmColor = PM_COLOR[r.paymentMode] || '#64748b';
                          const isSelected = selectedIds.has(r.key);
                          // Must be a genuinely OPAQUE color, never 'transparent' or a low-alpha
                          // rgba() — the sticky cells below paint this same color explicitly so they
                          // fully occlude the non-sticky cells sliding underneath them on horizontal
                          // scroll. A translucent/transparent row background let the Room/Guest/etc.
                          // text scrolling behind show through and visually overlap the pinned
                          // checkbox/#/Date/Bill No columns.
                          const rowBg = r.pending > 0 ? '#fff7ed' : (isSelected ? '#e6f4f1' : (idx % 2 ? '#f8fafc' : '#ffffff'));
                          return (
                            <TableRow key={r.key} hover selected={isSelected} sx={{ bgcolor: rowBg }}>
                              <TableCell padding="checkbox" sx={{ pl: 1, ...(!isMobile ? { position: 'sticky', left: 0, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>
                                <Checkbox size="small" checked={isSelected} onChange={() => toggleRow(r.key)} sx={{ p: 0.5 }} />
                              </TableCell>
                              <TableCell sx={{ fontSize: 12, ...(!isMobile ? { position: 'sticky', left: 40, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>{(rpp === -1 ? 0 : page * rpp) + idx + 1}</TableCell>
                              {/* Bill Date column always shows businessDate (2026-11-13) — see buildExportRows' matching comment above for why. */}
                              <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap', ...(!isMobile ? { position: 'sticky', left: 95, zIndex: 1, bgcolor: rowBg } : { bgcolor: 'inherit' }) }}>{fmtDate(r.businessDateStr)}</TableCell>
                              <TableCell sx={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis',
                                ...(!isMobile ? { position: 'sticky', left: 185, zIndex: 1, bgcolor: rowBg, boxShadow: '2px 0 4px rgba(0,0,0,0.06)' } : { bgcolor: 'inherit' }) }}>{r.billNo}</TableCell>
                              <TableCell align="center" sx={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(r.settlementDateStr)}</TableCell>
                              <TableCell>
                                <Tooltip title={src?.label || r.sourceType} placement="top" arrow disableInteractive>
                                  <Chip label={src?.label || r.sourceType} size="small"
                                    sx={{ fontWeight: 700, fontSize: 9.5, height: 20, bgcolor: src?.bg, color: src?.color, maxWidth: '100%' }} />
                                </Tooltip>
                              </TableCell>
                              <TableCell align="center" sx={{ fontSize: 12 }}>{r.room || '—'}</TableCell>
                              <TableCell sx={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <Tooltip title={r.guest || '—'} placement="top" arrow disableInteractive>
                                  <span>{r.guest || '—'}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell sx={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <Tooltip title={r.company || '—'} placement="top" arrow disableInteractive>
                                  <span>{r.company || '—'}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell>
                                <Tooltip title={r.item} placement="top" arrow disableInteractive>
                                  <Typography sx={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.item}</Typography>
                                </Tooltip>
                              </TableCell>
                              <TableCell align="center" sx={{ fontSize: 12 }}>{r.pax || '—'}</TableCell>
                              <TableCell sx={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <Tooltip title={r.bookingType || '—'} placement="top" arrow disableInteractive>
                                  <span>{r.bookingType || '—'}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.taxable)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12, fontWeight: 700 }}>{rupee(r.total)}</TableCell>
                              <TableCell>
                                <Stack spacing={0.25}>
                                  <Chip label={r.paymentMode || '—'} size="small"
                                    sx={{ fontWeight: 700, fontSize: 9.5, height: 20, textTransform: 'capitalize',
                                      bgcolor: `${pmColor}1a`, color: pmColor, maxWidth: '100%' }} />
                                  {r.paymentRef && (
                                    <Tooltip title={r.paymentRef} arrow disableInteractive>
                                      <Typography sx={{ fontSize: 10, color: 'text.secondary', fontFamily: 'monospace',
                                        lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 110 }}>
                                        {r.paymentRef}
                                      </Typography>
                                    </Tooltip>
                                  )}
                                </Stack>
                              </TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.cash)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.card)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.upi)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.bankTransfer)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.btc)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12 }}>{rupee(r.hoAdvance)}</TableCell>
                              <TableCell align="right" sx={{ fontSize: 12, fontWeight: 700, color: r.pending > 0 ? '#f7931a' : 'inherit' }}>{rupee(r.pending)}</TableCell>
                              <TableCell align="center">
                                <Stack direction="row" spacing={0.5} justifyContent="center">
                                  {r.sourceType === 'checkout' && (
                                    <Tooltip title={r._raw?.finalBillPrinted && !isSuperAdmin ? 'Payment Option' : 'Edit Guest / Company Info'} arrow>
                                      <IconButton size="small" onClick={() => openEditDialog(r._raw)}
                                        sx={{ color: '#6a1b9a', p: 0.4, border: '1px solid rgba(106,27,154,0.3)',
                                          borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(106,27,154,0.1)' } }}>
                                        <EditRoundedIcon sx={{ fontSize: 14 }} />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                  <Tooltip title="Reprint" arrow>
                                    <IconButton size="small" onClick={() => handleReprint(r)}
                                      sx={{ color: '#00695c', p: 0.4, border: '1px solid rgba(0,105,92,0.3)',
                                        borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(0,105,92,0.1)' } }}>
                                      <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </Tooltip>
                                </Stack>
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals — mirrors the 7 summary cards above (always the full FILTERED
                            set, not just the current page), same colSpan-then-per-column-total
                            convention BookingRegisterReport.jsx already uses. colSpan sum (12,
                            covering Checkbox..Booking Type) + the 11 individual cells that follow
                            (Taxable Amount..Action) = 23, matching the header/colgroup column
                            count exactly (agent.md colgroup-sync gotcha). Was colSpan={11} until
                            2026-11-13, which shifted every total one column left (e.g. the orange
                            Pending total rendered under HO Advance instead of Settlement Pending). */}
                        {filtered.length > 0 && (
                          <TableRow sx={{ bgcolor: '#e2e8f0' }}>
                            <TableCell colSpan={12} sx={{ fontSize: 12.5, fontWeight: 700, py: 1 }}>
                              Total — {filtered.length} bill{filtered.length !== 1 ? 's' : ''}
                            </TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(overallTaxable)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(overallTotal)}</TableCell>
                            <TableCell />
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(summary.cashTotal)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(summary.cardTotal)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(summary.upiTotal)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(summary.bankTransferTotal)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(summary.btcTotal)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800 }}>{rupee(summary.hoAdvanceTotal)}</TableCell>
                            <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 800, color: '#f7931a' }}>{rupee(summary.pendingTotal)}</TableCell>
                            <TableCell />
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
                {!loading && filtered.length > 0 && (
                  <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}
                    sx={{ borderTop: '1px solid rgba(148,163,184,0.15)', px: 2, py: 1 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Rows per page:</Typography>
                      {PAGE_OPTIONS.map((opt) => {
                        const val = opt === 'ALL' ? -1 : opt;
                        const active = rpp === val;
                        return (
                          <Chip key={opt} size="small" label={opt} clickable
                            onClick={() => { setRpp(val); setPage(0); }}
                            sx={{ fontWeight: 700, fontSize: 11, height: 24,
                              ...(active
                                ? { bgcolor: '#00695c', color: '#fff' }
                                : { bgcolor: 'transparent', color: 'text.secondary', border: '1px solid', borderColor: 'divider' }) }} />
                        );
                      })}
                    </Stack>
                    {rpp !== -1 && totalPages > 1 && (
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <IconButton size="small" disabled={page === 0} onClick={() => setPage((p) => p - 1)}
                          sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                          <ExpandLessRoundedIcon sx={{ fontSize: 16, transform: 'rotate(-90deg)' }} />
                        </IconButton>
                        <Typography variant="caption" sx={{ fontWeight: 600 }}>Page {page + 1} of {totalPages}</Typography>
                        <IconButton size="small" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}
                          sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                          <ExpandLessRoundedIcon sx={{ fontSize: 16, transform: 'rotate(90deg)' }} />
                        </IconButton>
                      </Stack>
                    )}
                  </Stack>
                )}
              </Paper>
            </Stack>
          </MainCard>
        </Grid>
      </Grid>

      {/* ── Edit Bill Details (2026-09-17, agent.md) — same dialog/fields as HotelBilling.jsx's
          quick edit, ported here since this report previously had no Edit at all for its
          checkout rows. See openEditDialog/handleEditSave above for exact scope. */}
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
            {/* Post-Print Bill Lockdown (2026-09-11, agent.md, same rule as HotelBilling.jsx) —
                identity/company/GST fields below are Company-Admin-only once finalBillPrinted;
                Business Date + Re-Settle Payment further down stay open to any role that can
                reach this dialog. */}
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
            </>
            )}

            {/* Re-Settle (same as HotelBilling.jsx) — correct how an already-settled bill was
                actually paid. Hidden for a bill with nothing settled yet. */}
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

                {editForm.paymentMethod === 'upi' && (
                  <Collapse in timeout={250}>
                    <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <Stack spacing={0.75}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'}</Typography>
                          <TextField fullWidth size="small" value={editUpiTransactionId} onChange={(e) => setEditUpiTransactionId(e.target.value)}
                            error={printConfig?.cardUpiDetailsMandatory && !editUpiTransactionId.trim()}
                            helperText={printConfig?.cardUpiDetailsMandatory && !editUpiTransactionId.trim() ? 'Required' : ''}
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
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'}</Typography>
                          <TextField fullWidth size="small" value={editCardNo} onChange={(e) => setEditCardNo(e.target.value)}
                            error={printConfig?.cardUpiDetailsMandatory && !editCardNo.trim()}
                            helperText={printConfig?.cardUpiDetailsMandatory && !editCardNo.trim() ? 'Required' : ''}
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
    </Box>
  );
}
