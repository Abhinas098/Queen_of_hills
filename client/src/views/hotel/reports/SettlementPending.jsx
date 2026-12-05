import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchHotelTransactions, settleHotelTransactionEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import { generateHotelBillHTML } from '../transactions/HotelBillingDialog';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import * as hotelApi from '../../../api/hotel';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtDate = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const rupee = (n) => (n != null && Number(n) > 0) ? `₹${Math.round(Number(n)).toLocaleString('en-IN')}` : '—';

const PM_COLOR = {
  cash:  { color: '#16a34a', bg: 'rgba(22,163,74,0.1)'   },
  card:  { color: '#2563eb', bg: 'rgba(37,99,235,0.1)'   },
  upi:   { color: '#7c3aed', bg: 'rgba(124,58,237,0.1)'  },
  btc:   { color: '#f7931a', bg: 'rgba(247,147,26,0.1)'  },
};

const SETTLE_METHODS = [
  { id: 'cash',   label: 'Cash',   icon: LocalAtmRoundedIcon,   color: '#16a34a' },
  { id: 'card',   label: 'Card',   icon: CreditCardRoundedIcon, color: '#2563eb' },
  { id: 'upi',    label: 'UPI',    icon: QrCodeRoundedIcon,     color: '#7c3aed' },
  { id: 'cheque', label: 'Cheque', icon: EditNoteRoundedIcon,   color: '#0891b2' },
  { id: 'banktransfer', label: 'Bank Transfer', icon: AccountBalanceRoundedIcon, color: '#0ea5e9' },
];

const EXPORT_COLUMNS = [
  { key: 'sno',     header: 'S.No',    align: 'center', width: 6  },
  { key: 'date',    header: 'Date',    align: 'center', width: 12 },
  { key: 'billNo',  header: 'Bill No', align: 'left',   width: 14 },
  { key: 'room',    header: 'Room',    align: 'center', width: 10 },
  { key: 'guest',   header: 'Guest',   align: 'left',   width: 20 },
  { key: 'nights',  header: 'Nights',  align: 'center', width: 9  },
  { key: 'total',   header: 'Total',   align: 'right',  width: 13 },
  { key: 'advance', header: 'Advance', align: 'right',  width: 13 },
  { key: 'balance', header: 'Balance', align: 'right',  width: 13 },
  { key: 'payment', header: 'Payment', align: 'left',   width: 11 },
  { key: 'status',  header: 'Status',  align: 'left',   width: 14 },
];

// Local-date convention (2026-10-29, user-reported bug) — never new Date().toISOString() (UTC,
// wrong before 5:30 AM IST); used only as the Payment Date field's fallback, for the rare case the
// Redux businessDate slice hasn't loaded yet. Same helper as HotelBillingDialog.jsx's own.
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SUMMARY_CARDS = [
  { key: 'total',   label: 'Total Bills',       color: '#6366f1', bg: 'rgba(99,102,241,0.06)',  border: 'rgba(99,102,241,0.2)',  isCount: true  },
  { key: 'amount',  label: 'Total Amount',       color: '#00695c', bg: 'rgba(0,105,92,0.06)',    border: 'rgba(0,105,92,0.2)',    isCount: false },
  { key: 'cash',    label: 'Cash',               color: '#16a34a', bg: 'rgba(22,163,74,0.06)',   border: 'rgba(22,163,74,0.2)',   isCount: false },
  { key: 'card',    label: 'Card',               color: '#2563eb', bg: 'rgba(37,99,235,0.06)',   border: 'rgba(37,99,235,0.2)',   isCount: false },
  { key: 'upi',     label: 'UPI',                color: '#7c3aed', bg: 'rgba(124,58,237,0.06)',  border: 'rgba(124,58,237,0.2)',  isCount: false },
  { key: 'pending', label: 'Settlement Pending', color: '#ef4444', bg: 'rgba(220,38,38,0.06)',   border: 'rgba(220,38,38,0.2)',   isCount: false },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function SettlementPending() {
  const dispatch     = useDispatch();
  const transactions = useSelector((s) => s.hotel.transactions);
  const loading      = useSelector((s) => s.hotel.loading);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), not the browser's local/UTC clock.
  const businessDateToday = useSelector((s) => s.businessDate.date);
  const { printConfig } = useAuth();
  const gstRegistered   = !!(printConfig?.gstRegistered);

  // filters
  const [dateFrom,    setDateFrom]    = useState('');
  const [dateTo,      setDateTo]      = useState('');
  const [search,      setSearch]      = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [pmFilter,    setPmFilter]    = useState('all');

  // table
  const [page,        setPage]        = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  // settle dialog
  const [settleRow,    setSettleRow]    = useState(null);
  // No default (2026-08-11) — staff must explicitly pick a method each time, not inherit a
  // silently-preselected Cash that could be submitted without a conscious choice.
  const [settleMethod, setSettleMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — staff-confirmed date this BTC bill was actually
  // collected, defaulting to today. Reset whenever a new row is opened for settlement (see the
  // setSettleRow-adjacent reset effect below).
  const [settlePaymentDate, setSettlePaymentDate] = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [settling,     setSettling]     = useState(false);
  const [exporting,    setExporting]    = useState(false);
  // Payment reference details at settle time — server already supports these (bankTransferDetails
  // required, upiDetails/cardDetails optional); this dialog just never collected them before.
  const [upiTransactionId, setUpiTransactionId]       = useState('');
  const [upiApp, setUpiApp]                           = useState('');
  const [cardNo, setCardNo]                           = useState('');
  const [cardUtrId, setCardUtrId]                     = useState('');
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId, setBankTransferUtrId]       = useState('');
  // Split Payment as a re-settlement option (2026-08-08) — no HO Advance/BTC leg here. Checked
  // 2026-08-11 before assuming symmetry with the original settlement's split picker: this action
  // (Settle Payment) always ends by marking the transaction status "paid" — `settleHotelTransaction`
  // has no per-leg/partial status concept — so a BTC/HO-Advance leg here would silently mark that
  // portion "paid" even though nothing was actually collected for it, re-defer it into permanent
  // (incorrect) full-paid status. The original settlement's split picker doesn't have this problem
  // since a fresh settlement's `status` is legitimately derived from `isBtc` there (§45.7); this
  // re-settlement path was deliberately left as its original narrower method set.
  const [isSplitSettle, setIsSplitSettle] = useState(false);
  // Per-leg reference detail fields (2026-08-11) — the server (settleHotelTransaction,
  // hotelBillingController.js) already accepted bankName/utrId/upiTransactionId/upiApp/cardNo/
  // cardUtrId per split leg; this UI just never collected them, unlike the single-method picker
  // below (which always has). Field names match the server payload exactly, no mapping needed.
  const emptySplitLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '' });
  const [splitSettleLegs, setSplitSettleLegs] = useState([
    emptySplitLeg('cash'),
    emptySplitLeg('card'),
  ]);

  // Reprint Options (2026-08-11) — parity with HotelBilling.jsx's own reprint: fetch the
  // booking's Restaurant/Banquet bills (this file previously reconstructed the print purely from
  // `tx` fields, so a reprint from here never showed Restaurant/Bar/Banquet sections at all even
  // when they were actually charged) and offer the same ad hoc include/exclude toggle.
  const [reprintOptionsRow, setReprintOptionsRow] = useState(null);
  const [reprintShowFood, setReprintShowFood] = useState(true);
  const [reprintShowBar, setReprintShowBar] = useState(true);
  const [reprintShowOtherServices, setReprintShowOtherServices] = useState(true);

  const resetSettleDetails = () => {
    setUpiTransactionId(''); setUpiApp(''); setCardNo(''); setCardUtrId('');
    setBankTransferBankName(''); setBankTransferUtrId('');
    setIsSplitSettle(false);
    setSplitSettleLegs([emptySplitLeg('cash'), emptySplitLeg('card')]);
    setSettlePaymentDate(businessDateToday || toLocalDateStr(new Date()));
  };
  const isBankTransferValid = isSplitSettle || settleMethod !== 'banktransfer' || (bankTransferBankName.trim() && bankTransferUtrId.trim());
  // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
  // Transfer's always-required fields above.
  const isCardSettleValid = isSplitSettle || settleMethod !== 'card' || !printConfig?.cardUpiDetailsMandatory || cardNo.trim() !== '';
  const isUpiSettleValid  = isSplitSettle || settleMethod !== 'upi'  || !printConfig?.cardUpiDetailsMandatory || upiTransactionId.trim() !== '';
  const splitSettleTotal = splitSettleLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const isSplitSettleValid = !isSplitSettle || (
    splitSettleLegs.length >= 2
    && splitSettleLegs.every((p) => p.method && (parseFloat(p.amount) || 0) > 0)
    // Bank Transfer leg needs its reference pair, same as the single-method picker requires
    // (isBankTransferValid above) — UPI/Card stay optional per leg too, same convention.
    && splitSettleLegs.every((p) => p.method !== 'banktransfer' || (p.bankName.trim() && p.utrId.trim()))
    && splitSettleLegs.every((p) => !printConfig?.cardUpiDetailsMandatory || p.method !== 'card' || p.cardNo?.trim())
    && splitSettleLegs.every((p) => !printConfig?.cardUpiDetailsMandatory || p.method !== 'upi'  || p.upiTransactionId?.trim())
    && Math.abs(splitSettleTotal - Number(settleRow?.balanceDue || settleRow?.totalAmount || 0)) < 1
  );
  const updateSplitSettleLeg = (idx, field, value) =>
    setSplitSettleLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  // No default (2026-08-11) — Confirm must stay disabled until a method is explicitly chosen.
  const effectiveSettleMethod = isSplitSettle ? 'split' : settleMethod;

  // search debounce
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(() => {
    dispatch(fetchHotelTransactions());
  }, [dispatch]);

  useEffect(() => { load(); }, [load]);

  // ── Client-side filter ────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return transactions.filter((tx) => {
      if (pmFilter !== 'all' && tx.paymentMethod !== pmFilter) return false;
      // dateFrom/dateTo are plain "YYYY-MM-DD" strings — a date-only string parses as UTC
      // midnight (not local), which in IST shifts the cutoff to 5:30 AM local and wrongly
      // excludes that whole day on a same-day (From = To) filter. Appending an explicit local
      // time-of-day forces local-timezone parsing instead.
      if (dateFrom) {
        const d = new Date(tx.paidAt || tx.createdAt);
        if (d < new Date(`${dateFrom}T00:00:00`)) return false;
      }
      if (dateTo) {
        const d = new Date(tx.paidAt || tx.createdAt);
        if (d > new Date(`${dateTo}T23:59:59.999`)) return false;
      }
      if (search) {
        const q = search.toLowerCase();
        if (
          !String(tx.billNo || '').toLowerCase().includes(q) &&
          !String(tx.guestName || '').toLowerCase().includes(q) &&
          !String(tx.roomNumber || '').toLowerCase().includes(q) &&
          !String(tx.companyName || '').toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });
  }, [transactions, pmFilter, dateFrom, dateTo, search]);

  const totals = useMemo(() => ({
    total:   filtered.length,
    amount:  filtered.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    cash:    filtered.filter((r) => r.paymentMethod === 'cash').reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    card:    filtered.filter((r) => r.paymentMethod === 'card').reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    upi:     filtered.filter((r) => r.paymentMethod === 'upi').reduce((s, r) => s + (Number(r.totalAmount) || 0), 0),
    pending: filtered.filter((r) => r.status === 'settlement_pending').reduce((s, r) => s + (Number(r.balanceDue) || 0), 0),
  }), [filtered]);

  const displayed = useMemo(
    () => rowsPerPage === -1 ? filtered : filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filtered, page, rowsPerPage]
  );

  const hasFilter = !!(dateFrom || dateTo || searchInput || pmFilter !== 'all');

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setSearch('');
    setPmFilter('all');
  };

  function buildExportRows() {
    return filtered.map((tx, i) => ({
      sno: i + 1,
      date: fmtDate(tx.paidAt || tx.createdAt),
      billNo: tx.billNo || '—',
      room: tx.roomNumber || '—',
      guest: tx.guestName || '—',
      nights: tx.nights || '—',
      total: rupee(tx.totalAmount),
      advance: rupee(tx.advancePaid),
      balance: rupee(tx.balanceDue),
      payment: (tx.paymentMethod || '').toUpperCase(),
      status: tx.status === 'settlement_pending' ? 'BTC Pending' : 'Paid',
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', date: '', billNo: '', room: '', guest: 'Total', nights: '',
      total: `₹${Math.round(totals.amount).toLocaleString('en-IN')}`,
      advance: '', balance: `₹${Math.round(totals.pending).toLocaleString('en-IN')}`, payment: '', status: '',
    };
  }

  function exportSubtitle() {
    const rangeLabel = dateFrom || dateTo ? `Date Range: ${dateFrom || '—'} to ${dateTo || '—'}` : 'Date Range: All';
    return `${rangeLabel} · ${filtered.length} bill${filtered.length !== 1 ? 's' : ''}`;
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
        fileName: `hotel-billing-register-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Billing Register',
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
    if (!settleRow || !effectiveSettleMethod || !isBankTransferValid || !isCardSettleValid || !isUpiSettleValid || !isSplitSettleValid) return;
    setSettling(true);
    const result = await dispatch(settleHotelTransactionEntry({
      id: settleRow._id,
      paymentMethod: effectiveSettleMethod,
      bankTransferDetails: settleMethod === 'banktransfer' && !isSplitSettle ? { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() } : undefined,
      upiDetails: settleMethod === 'upi' && !isSplitSettle ? { transactionId: upiTransactionId.trim(), app: upiApp.trim() } : undefined,
      cardDetails: settleMethod === 'card' && !isSplitSettle ? { cardNo: cardNo.trim(), utrId: cardUtrId.trim() } : undefined,
      splitPayments: isSplitSettle ? splitSettleLegs.filter((p) => (parseFloat(p.amount) || 0) > 0) : undefined,
      // Payment Date (agent.md, 2026-10-22) — the actual collection date for this settlement.
      paymentDate: settlePaymentDate,
    }));
    setSettling(false);
    if (settleHotelTransactionEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to settle', severity: 'error' }));
      return;
    }
    // Print settled receipt
    const settled = result.payload;
    // Restaurant/Banquet bills (backported 2026-09-17, same fix as printReprintableBill below and
    // HotelBillingDialog.jsx's printRoomCheckoutBillHtml) — this settle-print never fetched these
    // at all, so a bill settled from this screen could never show its Restaurant/Banquet sections
    // even when genuinely charged.
    const settledBookingIds = [settled.booking, ...(Array.isArray(settled.mergedBookings) ? settled.mergedBookings : [])].filter(Boolean);
    let settledRestaurantBills = [];
    let settledBanquetBills = [];
    if (settledBookingIds.length) {
      const [restResults, banqResults] = await Promise.all([
        Promise.all(settledBookingIds.map((id) => hotelApi.fetchRestaurantBillsByBooking(id, true).catch(() => []))),
        Promise.all(settledBookingIds.map((id) => hotelApi.fetchBanquetBillsByBooking(id, true).catch(() => []))),
      ]);
      const pendingRestaurantIds = new Set((settled.pendingRestaurantBillIds || []).map(String));
      const pendingBanquetIds    = new Set((settled.pendingBanquetBillIds    || []).map(String));
      const paidViaRoom = (b) => b.paymentMethod === 'room' || (Array.isArray(b.splitPayments) && b.splitPayments.some((p) => p.method === 'room'));
      const restaurantIdSet = Array.isArray(settled.restaurantBillIds) ? new Set(settled.restaurantBillIds.map((b) => String(b?._id ?? b))) : null;
      const banquetIdSet    = Array.isArray(settled.banquetBillIds)    ? new Set(settled.banquetBillIds.map((b) => String(b?._id ?? b))) : null;
      settledRestaurantBills = restaurantIdSet
        ? restResults.flat().filter((b) => restaurantIdSet.has(String(b._id)))
        : restResults.flat().filter((b) => (b.settledViaHotel === true && paidViaRoom(b)) || pendingRestaurantIds.has(String(b._id)));
      settledBanquetBills = banquetIdSet
        ? banqResults.flat().filter((b) => banquetIdSet.has(String(b._id)))
        : banqResults.flat().filter((b) => b.billSettledViaHotel === true || pendingBanquetIds.has(String(b._id)));
    }
    const settledBanquetTotal = settledBanquetBills.reduce((s, b) => s + (Number(b.billFinalAmount) || 0), 0);
    // companyAddress/specialInstructions (2026-08-25, agent.md — same gap as the other reprint call
    // sites in this file/HotelBilling.jsx). companyAddress is cheap here (settled.billingAddress is
    // already on the just-settled tx); specialInstructions needs the original booking fetched.
    // Fetched here (moved up 2026-09-19) so it's also available below for the per-rate-period
    // Extra Bed breakdown.
    let settledFullBooking = null;
    if (settled.booking) {
      try { settledFullBooking = await hotelApi.fetchBookingById(settled.booking); } catch { /* best-effort */ }
    }
    const settledIsMerged = settled.isMergedBill && Array.isArray(settled.mergedRoomsSnapshot) && settled.mergedRoomsSnapshot.length > 0;
    // Per-rate-period breakdown for a single room whose rate changed mid-stay (2026-09-19, same
    // fix as HotelBillingDialog.jsx's printRoomCheckoutBillHtml — see that function's comment).
    const settledRatePeriods = (!settledIsMerged && Array.isArray(settledFullBooking?.ratePeriods) && settledFullBooking.ratePeriods.length)
      ? settledFullBooking.ratePeriods
      : null;
    const billData = {
      billNo: settled.billNo,
      ...(settledIsMerged
        ? {
            linkedRoomBilling: settled.mergedRoomsSnapshot.map((r) => ({
              roomNumber: r.roomNumber, nights: r.nights, rate: r.roomRate, charges: r.roomCharges,
            })),
          }
        : {
            roomRate:    settled.roomRate,
            nights:      settled.nights,
            roomCharges: settled.roomCharges,
            // Extra Bed (backported 2026-09-17, same fix as HotelBillingDialog.jsx's
            // printRoomCheckoutBillHtml). Not applicable to a genuinely merged bill, which has its
            // own per-room snapshot shape above.
            extraBedAmount: settled.extraBedAmount || 0, extraBedQty: settled.extraBedQty || 0, extraBedRate: settled.extraBedRate || 0,
            ...(settledRatePeriods && { ratePeriods: settledRatePeriods }),
          }
      ),
      restaurantBills: settledRestaurantBills, showRestaurantFood: true, showRestaurantBar: true, showOtherServices: true,
      banquetBills: settledBanquetBills, banquetTotal: settledBanquetTotal, showBanquet: true,
      extraCharges:   settled.extraCharges || [],
      subtotal:       settled.subtotal,
      discountAmount: settled.discountAmount,
      taxableValue:   settled.taxableValue,
      cgstAmount:     settled.cgstAmount,
      sgstAmount:     settled.sgstAmount,
      accom5Total: settled.accom5Total, accom18Total: settled.accom18Total,
      accomCgst5: settled.accomCgst5, accomCgst18: settled.accomCgst18,
      otherServicesTotal: settled.otherServicesTotal,
      // Grand Total now subtracts Other Services when its Reprint Options switch is off, same
      // as Food/Bar (fixed 2026-08-21) — safe here since this prints an already-settled record,
      // not the live Make Bill screen (see generateHotelBillHTML's own comment on this flag).
      otherServicesGrandTotalAdjustable: true,
      servicesCgst: settled.servicesCgst, servicesSgst: settled.servicesSgst,
      svc5Total: settled.svc5Total, svc18Total: settled.svc18Total,
      svcCgst5: settled.svcCgst5, svcCgst18: settled.svcCgst18,
      totalAmount:    settled.totalAmount,
      roundOff:       Number(settled.roundOff) || 0,
      advancePaid:    settled.advancePaid,
      balanceDue:     settled.balanceDue,
      // Was settleMethod (the raw picker state, still whatever was last selected before Split was
      // toggled on) — for a split settle this must be effectiveSettleMethod ('split'), or the
      // print's paymentMethod === 'split' branch never fires and the bill silently prints under
      // the stale single-method value instead (agent.md §8: wrong data on the printed bill).
      paymentMethod:  effectiveSettleMethod,
      btcDetails:     {},
      splitPayments:  settled.splitPayments || [],
      notes:          settled.notes || '',
    };
    const fakeBooking = {
      guestName:     settled.guestName,
      phone:         settled.phone,
      companyName:   settled.companyName,
      gstin:         settled.gstin,
      companyAddress: settled.billingAddress || settledFullBooking?.companyAddress || '',
      specialInstructions: settledFullBooking?.specialInstructions || '',
      billingInstructions: settledFullBooking?.billingInstructions || '',
      resId:         settledFullBooking?.resId || '',
      bookingNo:     settledFullBooking?.bookingNo || '',
      arrivalDate:   settled.arrivalDate,
      departureDate: settled.departureDate,
      pax:           settled.pax,
    };
    const fakeRoom = {
      roomNumber:    settled.roomNumber,
      roomCategory:  { name: settled.roomCategory },
      floor:         { floorName: settled.room?.floor?.floorName || '' },
      bedType:       { name: settled.room?.bedType?.name || '' },
    };
    const w = window.open('', '_blank', 'width=900,height=700');
    if (w) {
      w.document.write(generateHotelBillHTML({ booking: fakeBooking, room: fakeRoom, billData, printConfig, gstRegistered, isEstimate: false }));
      w.document.close();
      setTimeout(() => w.print(), 300);
    }
    dispatch(openSnackbar({ open: true, message: `Bill ${settled.billNo} settled successfully`, severity: 'success' }));
    setSettleRow(null);
    resetSettleDetails();
  };

  // Reprint (2026-08-11) — brought up to parity with HotelBilling.jsx's own printRoomCheckoutBill:
  // fetches the booking's Restaurant/Banquet bills (previously never fetched here at all, so a
  // reprint from this screen could never show those sections even when actually charged) and
  // accepts the same ad hoc show/hide overrides from the Reprint Options dialog below. Keeps this
  // file's own merged-room billData shape (linkedRoomBilling/mergedRoomsSnapshot) unchanged.
  const printReprintableBill = async (tx, overrides = {}) => {
    const {
      showRestaurantFood: showFoodOverride = true,
      showRestaurantBar: showBarOverride = true,
      showOtherServices: showOtherServicesOverride = true,
    } = overrides;

    const bookingIds = [tx.booking, ...(Array.isArray(tx.mergedBookings) ? tx.mergedBookings : [])].filter(Boolean);
    let restaurantBills = [];
    let banquetBills = [];
    if (bookingIds.length) {
      const [restResults, banqResults] = await Promise.all([
        Promise.all(bookingIds.map((id) => hotelApi.fetchRestaurantBillsByBooking(id, true).catch(() => []))),
        Promise.all(bookingIds.map((id) => hotelApi.fetchBanquetBillsByBooking(id, true).catch(() => []))),
      ]);
      const pendingRestaurantIds = new Set((tx.pendingRestaurantBillIds || []).map(String));
      const pendingBanquetIds    = new Set((tx.pendingBanquetBillIds    || []).map(String));
      // settledViaHotel alone is NOT proof this bill's money is actually part of THIS room's
      // totalAmount (fixed 2026-08-21) — see HotelBilling.jsx's printRoomCheckoutBill for the full
      // explanation (posController.settleTransaction also sets settledViaHotel:true when a bill is
      // collected directly at the counter instead of via room checkout). Same fix, same file-pair
      // duplication as that one.
      const paidViaRoom = (b) => b.paymentMethod === 'room' || (Array.isArray(b.splitPayments) && b.splitPayments.some((p) => p.method === 'room'));
      // Authoritative restaurantBillIds/banquetBillIds matching (2026-09-11 fix, backported here
      // 2026-09-17) — same reasoning as HotelBillingDialog.jsx's printRoomCheckoutBillHtml: trust
      // the ids this transaction persisted at creation when present, falling back to the live-state
      // heuristic only for a transaction saved before these fields existed.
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

    // companyAddress/specialInstructions (2026-08-25, agent.md — same fix as HotelBilling.jsx's
    // printRoomCheckoutBill) — this reprint's booking object never carried either field, so both
    // silently vanished regardless of edits. companyAddress prefers tx.billingAddress (the
    // post-checkout Edit → Address correction) over the booking's original snapshot. Fetched here
    // (moved up 2026-09-17) so it's also available below for the Food Plan suffix.
    let fullBooking = null;
    if (tx.booking) {
      try { fullBooking = await hotelApi.fetchBookingById(tx.booking); } catch { /* best-effort */ }
    }

    const isMerged = tx.isMergedBill && Array.isArray(tx.mergedRoomsSnapshot) && tx.mergedRoomsSnapshot.length > 0;
    // Per-rate-period breakdown for a single room whose rate changed mid-stay (backported
    // 2026-09-19, same fix as HotelBillingDialog.jsx's printRoomCheckoutBillHtml — see that
    // function's comment for the full explanation). Without this, a reprint of a multi-period
    // stay collapsed into one blended row with a single wrong Extra Bed rate.
    const ratePeriods = (!isMerged && Array.isArray(fullBooking?.ratePeriods) && fullBooking.ratePeriods.length)
      ? fullBooking.ratePeriods
      : null;
    const billData = {
      billNo: tx.billNo,
      ...(isMerged
        ? {
            linkedRoomBilling: tx.mergedRoomsSnapshot.map((r) => ({
              roomNumber: r.roomNumber, nights: r.nights, rate: r.roomRate, charges: r.roomCharges,
            })),
          }
        : {
            roomRate: tx.roomRate, nights: tx.nights, roomCharges: tx.roomCharges,
            // Extra Bed (backported 2026-09-17, same fix as HotelBillingDialog.jsx's
            // printRoomCheckoutBillHtml — see that function's comment). Not applicable to a
            // genuinely merged (isMerged) bill, which has its own per-room snapshot shape above.
            extraBedAmount: tx.extraBedAmount || 0, extraBedQty: tx.extraBedQty || 0, extraBedRate: tx.extraBedRate || 0,
            ...(ratePeriods && { ratePeriods }),
          }
      ),
      // Food Plan suffix (backported 2026-09-17, same fix as HotelBillingDialog.jsx's
      // printRoomCheckoutBillHtml). Suppressed for a merged bill, matching that same convention —
      // per-room breakdown handles plan display differently there.
      ...((!isMerged && fullBooking?.foodPlan) && { primaryFoodPlan: fullBooking.foodPlan }),
      extraCharges: tx.extraCharges || [],
      subtotal: tx.subtotal, discountAmount: tx.discountAmount,
      taxableValue: tx.taxableValue, cgstAmount: tx.cgstAmount,
      sgstAmount: tx.sgstAmount, totalAmount: tx.totalAmount,
      roundOff: Number(tx.roundOff) || 0,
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
      splitPayments: tx.splitPayments || [], notes: tx.notes || '',
      restaurantBills, showRestaurantFood: showFoodOverride, showRestaurantBar: showBarOverride,
      showOtherServices: showOtherServicesOverride,
      banquetBills, banquetTotal, showBanquet: true,
      // GST E-Invoice (backported 2026-09-17, same fix as HotelBillingDialog.jsx's
      // printRoomCheckoutBillHtml). Null/absent for a bill with no e-invoice or a cancelled one.
      einvoice: tx.einvoiceStatus === 'generated'
        ? { irn: tx.irn, ackNo: tx.einvoiceAckNo, ackDate: tx.einvoiceAckDate, qrImage: tx.einvoiceQrImage }
        : null,
    };

    const w = window.open('', '_blank', 'width=900,height=700');
    if (w) {
      w.document.write(generateHotelBillHTML({
        booking: { guestName: tx.guestName, phone: tx.phone, companyName: tx.companyName, gstin: tx.gstin, companyAddress: tx.billingAddress || fullBooking?.companyAddress || '', specialInstructions: fullBooking?.specialInstructions || '', billingInstructions: fullBooking?.billingInstructions || '', resId: fullBooking?.resId || '', bookingNo: fullBooking?.bookingNo || '', arrivalDate: tx.arrivalDate, departureDate: tx.departureDate },
        room:    { roomNumber: tx.roomNumber, roomCategory: { name: tx.roomCategory },
          floor: { floorName: tx.room?.floor?.floorName || '' }, bedType: { name: tx.room?.bedType?.name || '' } },
        billData, printConfig, gstRegistered, isEstimate: false,
      }));
      w.document.close();
      setTimeout(() => w.print(), 300);
    }
  };

  const openReprintOptions = (tx) => {
    setReprintOptionsRow(tx);
    setReprintShowFood(true);
    setReprintShowBar(true);
    setReprintShowOtherServices(true);
  };

  const handleConfirmReprint = async () => {
    if (!reprintOptionsRow) return;
    await printReprintableBill(reprintOptionsRow, {
      showRestaurantFood: reprintShowFood,
      showRestaurantBar: reprintShowBar,
      showOtherServices: reprintShowOtherServices,
    });
    setReprintOptionsRow(null);
  };

  return (
    <Box>
      {/* Page header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h3" fontWeight={800}>Hotel Billing Register</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            All hotel bills — settle BTC payments from here
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <ReportExportMenu
            disabled={filtered.length === 0}
            exporting={exporting}
            onExportPdf={handleExportPdf}
            onExportExcel={handleExportExcel}
          />
          <Tooltip title="Refresh">
            <IconButton onClick={load} disabled={loading} size="small"
              sx={{ border: '1px solid rgba(148,163,184,0.3)', borderRadius: 2 }}>
              <RefreshRoundedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>

      {/* Summary cards */}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        {SUMMARY_CARDS.map((card) => {
          const val = totals[card.key];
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

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 2, borderRadius: 3, border: '1px solid rgba(148,163,184,0.18)' }} elevation={0}>
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <TextField size="small" fullWidth type="date" label="From Date"
              value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <TextField size="small" fullWidth type="date" label="To Date"
              value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <TextField size="small" fullWidth placeholder="Search bill no, guest, room, company…"
              value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
              {[{ id: 'all', label: 'All', color: '#6366f1' }, ...SETTLE_METHODS, { id: 'btc', label: 'BTC', color: '#f7931a' }].map((m) => (
                <Chip key={m.id} size="small" label={m.label} clickable
                  onClick={() => setPmFilter(m.id)}
                  sx={{ fontWeight: 700, fontSize: 11, height: 26,
                    border: `1.5px solid ${pmFilter === m.id ? m.color : 'rgba(148,163,184,0.3)'}`,
                    color: pmFilter === m.id ? m.color : '#64748b',
                    bgcolor: pmFilter === m.id ? `${m.color}12` : 'transparent' }} />
              ))}
              {hasFilter && (
                <Chip size="small" label="Reset" clickable onClick={resetFilters}
                  icon={<FilterAltOffRoundedIcon sx={{ fontSize: 14 }} />}
                  sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#ef4444', borderColor: 'rgba(239,68,68,0.4)', bgcolor: 'rgba(239,68,68,0.06)', border: '1.5px solid' }} />
              )}
            </Stack>
          </Grid>
        </Grid>
      </Paper>

      {/* Table */}
      <Paper elevation={0} sx={{ borderRadius: 2, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.18)' }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress size={36} thickness={4} /></Box>
        ) : (
          <TableContainer>
            <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
              <colgroup>
                <col style={{ width: '4%'  }} />
                <col style={{ width: '9%'  }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '6%'  }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '5%'  }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '9%'  }} />
                <col style={{ width: '12%' }} />
              </colgroup>
              <TableHead>
                <TableRow sx={{ bgcolor: '#004d40' }}>
                  {[
                    { label: 'S.No',                align: 'left'   },
                    { label: 'Date',                align: 'left'   },
                    { label: 'Bill No',             align: 'left'   },
                    { label: 'Room',                align: 'left'   },
                    { label: 'Guest',               align: 'left'   },
                    { label: 'Nights',              align: 'center' },
                    { label: 'Total',               align: 'right'  },
                    { label: 'Advance',             align: 'right'  },
                    { label: 'Balance',             align: 'right'  },
                    { label: 'Payment',             align: 'left'   },
                    { label: 'Settlement / Action', align: 'left'   },
                  ].map(({ label, align }) => (
                    <TableCell key={label} align={align}
                      sx={{ borderBottom: 'none', color: '#fff !important', fontWeight: 700, fontSize: 12, letterSpacing: '0.4px', py: 1.25, whiteSpace: 'nowrap' }}>
                      {label}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {displayed.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} align="center" sx={{ py: 8, color: '#94a3b8' }}>
                      <ReceiptLongRoundedIcon sx={{ fontSize: 44, mb: 1.5, display: 'block', mx: 'auto', opacity: 0.35 }} />
                      No billing records found
                    </TableCell>
                  </TableRow>
                ) : displayed.map((tx, idx) => {
                  const pmStyle  = PM_COLOR[tx.paymentMethod] || PM_COLOR.btc;
                  const isPending = tx.status === 'settlement_pending';
                  return (
                    <TableRow key={tx._id} hover
                      sx={{ '&:last-child td': { borderBottom: 0 }, bgcolor: idx % 2 === 0 ? '#fff' : 'rgba(248,250,252,0.9)' }}>
                      <TableCell sx={{ color: '#94a3b8', fontSize: 12 }}>{page * rowsPerPage + idx + 1}</TableCell>
                      <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDate(tx.paidAt || tx.createdAt)}</TableCell>
                      <TableCell>
                        <Stack spacing={0.3}>
                          <Chip label={tx.billNo || '—'} size="small"
                            sx={{ fontWeight: 700, fontSize: 10, bgcolor: 'rgba(0,105,92,0.1)', color: '#00695c', height: 20, maxWidth: '100%' }} />
                          <Chip label={(tx.paymentMethod || '').toUpperCase()} size="small"
                            sx={{ fontWeight: 700, fontSize: 9, height: 18, bgcolor: pmStyle.bg, color: pmStyle.color, maxWidth: '100%' }} />
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{tx.roomNumber || '—'}</TableCell>
                      <TableCell sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <Typography sx={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{tx.guestName || '—'}</Typography>
                        {tx.companyName && <Typography sx={{ fontSize: 10, color: '#2563eb', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tx.companyName}</Typography>}
                      </TableCell>
                      <TableCell align="center" sx={{ fontWeight: 600 }}>{tx.nights || '—'}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: '#00695c', whiteSpace: 'nowrap' }}>{rupee(tx.totalAmount)}</TableCell>
                      <TableCell align="right" sx={{ color: '#16a34a', fontWeight: tx.advancePaid > 0 ? 700 : 400 }}>
                        {tx.advancePaid > 0 && tx.advancePaymentMethod ? (
                          <Tooltip title={`Paid via ${tx.advancePaymentMethod.toUpperCase()}`} placement="bottom" arrow disableInteractive>
                            <span>{rupee(tx.advancePaid)}</span>
                          </Tooltip>
                        ) : rupee(tx.advancePaid)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, color: isPending ? '#f7931a' : '#64748b' }}>{rupee(tx.balanceDue)}</TableCell>
                      <TableCell>
                        <Chip label={isPending ? 'BTC Pending' : 'Paid'}
                          size="small"
                          sx={{ fontWeight: 700, fontSize: 10, height: 22,
                            bgcolor: isPending ? 'rgba(247,147,26,0.1)' : 'rgba(22,163,74,0.1)',
                            color: isPending ? '#f7931a' : '#16a34a',
                            border: `1px solid ${isPending ? 'rgba(247,147,26,0.3)' : 'rgba(22,163,74,0.3)'}` }} />
                      </TableCell>
                      <TableCell>
                        {isPending ? (
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Chip label="Pending" size="small"
                              sx={{ fontWeight: 700, fontSize: 10, height: 22, bgcolor: 'rgba(247,147,26,0.1)', color: '#f7931a', border: '1px solid rgba(247,147,26,0.3)' }} />
                            <Tooltip title="Settle Payment" arrow>
                              <IconButton size="small"
                                onClick={() => { setSettleRow(tx); setSettleMethod(''); resetSettleDetails(); }}
                                sx={{ color: '#f7931a', p: 0.4, border: '1px solid rgba(247,147,26,0.3)', borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(247,147,26,0.1)' } }}>
                                <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        ) : (
                          <Tooltip title="Reprint" arrow>
                            <IconButton size="small"
                              onClick={() => openReprintOptions(tx)}
                              sx={{ color: '#059669', p: 0.4, border: '1px solid rgba(5,150,105,0.3)', borderRadius: 1.5, '&:hover': { bgcolor: 'rgba(5,150,105,0.1)' } }}>
                              <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                            </IconButton>
                          </Tooltip>
                        )}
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

      {/* ── Settle Dialog ── */}
      <Dialog open={Boolean(settleRow)} onClose={() => { if (settling) return; setSettleRow(null); }}
        maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>

        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.12)', display: 'grid', placeItems: 'center' }}>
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
          {/* Amount box */}
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.06)', border: '1px solid rgba(247,147,26,0.2)', mb: 2 }}>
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

          {/* Payment Date (2026-10-22, agent.md) — the date this BTC bill was ACTUALLY collected,
              defaulting to today. Always shown here (unlike the original checkout dialogs) — this
              whole dialog only exists for a genuine, real-money collection event, there's no
              deferred sub-case within it. */}
          <TextField size="small" fullWidth type="date" label="Payment Date" value={settlePaymentDate}
            onChange={(e) => setSettlePaymentDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />

          {/* Split Payment as a re-settlement option (2026-08-08) */}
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
                          btc/hoadvance-tagged from checkout (that's why it's in this Settlement
                          Pending list at all), so "part of it is still owed via BTC / still an HO
                          advance draw" is a legitimate partial settlement. No extra contact-info
                          fields needed for a BTC leg — tx.btcDetails was already captured at
                          checkout. Mirrors the identical addition in HotelBilling.jsx's own copy
                          of this dialog. */}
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
                  {/* Per-leg reference details (2026-08-11) — same fields/required-ness as the
                      single-method picker below, server already accepted these per leg. */}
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
                <Button size="small" onClick={() => setSplitSettleLegs((prev) => [...prev, emptySplitLeg('cash')])}
                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
                  + Add Split
                </Button>
                <Typography variant="caption" sx={{ fontWeight: 700, color: isSplitSettleValid ? '#16a34a' : '#ef4444' }}>
                  ₹{splitSettleTotal.toFixed(2)} of ₹{settleRow ? Math.round(Number(settleRow.balanceDue || settleRow.totalAmount)) : 0}
                </Typography>
              </Stack>
            </Stack>
          )}

          {/* Payment method picker */}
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
                    <Typography variant="body2" fontWeight={700} sx={{ color: sel ? m.color : '#475569' }}>{m.label}</Typography>
                  </Stack>
                  {sel && <CheckCircleRoundedIcon sx={{ fontSize: 18, color: m.color }} />}
                </Box>
              );
            })}

            {/* UPI reference — optional */}
            <Collapse in={settleMethod === 'upi'} timeout={250}>
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(124,58,237,0.04)', border: '1px dashed rgba(124,58,237,0.35)' }}>
                <Stack spacing={1.25}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'}</Typography>
                    <TextField size="small" fullWidth value={upiTransactionId} onChange={(e) => setUpiTransactionId(e.target.value)}
                      error={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim()}
                      helperText={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim() ? 'Required' : ''}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                  </Stack>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Payment App (optional)</Typography>
                    <TextField size="small" fullWidth value={upiApp} onChange={(e) => setUpiApp(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                  </Stack>
                </Stack>
              </Box>
            </Collapse>

            {/* Card reference — optional */}
            <Collapse in={settleMethod === 'card'} timeout={250}>
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(37,99,235,0.04)', border: '1px dashed rgba(37,99,235,0.35)' }}>
                <Stack spacing={1.25}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>{printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'}</Typography>
                    <TextField size="small" fullWidth value={cardNo} onChange={(e) => setCardNo(e.target.value)}
                      error={printConfig?.cardUpiDetailsMandatory && !cardNo.trim()}
                      helperText={printConfig?.cardUpiDetailsMandatory && !cardNo.trim() ? 'Required' : ''}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                  </Stack>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID (optional)</Typography>
                    <TextField size="small" fullWidth value={cardUtrId} onChange={(e) => setCardUtrId(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                  </Stack>
                </Stack>
              </Box>
            </Collapse>

            {/* Bank Transfer reference — required (server-enforced) */}
            <Collapse in={settleMethod === 'banktransfer'} timeout={250}>
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(14,165,233,0.04)', border: '1px dashed rgba(14,165,233,0.35)' }}>
                <Stack spacing={1.25}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bank Name *</Typography>
                    <TextField size="small" fullWidth value={bankTransferBankName} onChange={(e) => setBankTransferBankName(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                  </Stack>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>UTR ID *</Typography>
                    <TextField size="small" fullWidth value={bankTransferUtrId} onChange={(e) => setBankTransferUtrId(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                  </Stack>
                </Stack>
              </Box>
            </Collapse>
          </Stack>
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
          <Button variant="contained" disabled={settling || !effectiveSettleMethod || !isBankTransferValid || !isCardSettleValid || !isUpiSettleValid || !isSplitSettleValid} onClick={handleSettle}
            startIcon={settling ? <CircularProgress size={15} color="inherit" /> : <CheckCircleRoundedIcon />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1, bgcolor: '#16a34a', '&:hover': { bgcolor: '#15803d' } }}>
            {settling ? 'Settling…' : 'Settle Now'}
          </Button>
        </DialogActions>
      </Dialog>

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
                    {reprintOptionsRow?.billNo}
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
    </Box>
  );
}
