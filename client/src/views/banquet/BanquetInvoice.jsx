import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import GstinField from '../../ui-component/GstinField';
import EinvoiceCredentialGateDialog from '../../ui-component/EinvoiceCredentialGateDialog';
import EditLogDialog from '../../ui-component/EditLogDialog';
import { getCachedEinvoiceCreds, setCachedEinvoiceCreds, clearCachedEinvoiceCreds } from '../../utils/einvoiceGate';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import HighlightOffRoundedIcon from '@mui/icons-material/HighlightOffRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from '../../store';
import {
  fetchBanquetReservationById,
  fetchBanquetReservationsData,
  patchBanquetCustomerEntry,
  deleteBanquetBillEntry,
  generateBanquetEinvoiceEntry,
  cancelBanquetEinvoiceEntry
} from '../../store/slices/banquet';
import { openSnackbar } from '../../store/slices/snackbar';
import useAuth from '../../hooks/useAuth';
import { normalizeRole, hasPermission } from '../../utils/accessControl';
import { markBanquetFinalPrinted } from '../../api/banquet';
import { exportReportToExcel } from '../../utils/reportExport';
import { EINVOICE_FILTER_OPTIONS, matchesEinvoiceFilter } from '../../utils/einvoiceFilter';
import BanquetMakeBillDialog, { generateBanquetBillHTML, buildBanquetInvoiceNo } from './BanquetMakeBillDialog';

function formatCurrency(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Payment Mode column + export (Sinclairs points 45/46) — display-only mapping of the reservation's
// already-stored billPaymentMethod/billSplitPayments and per-method detail fields; nothing here
// writes or recomputes an amount.
// MUI's TableCell padding="checkbox" renders a fixed-width cell (48px content + 8px right padding =
// 56px total) — used to offset the sticky Invoice No. column so it starts right after the sticky
// checkbox column instead of overlapping it.
const CHECKBOX_COL_WIDTH = 56;

const BANQUET_PM_LABELS = {
  cash: 'Cash', card: 'Card', upi: 'UPI', cheque: 'Cheque', btc: 'BTC',
  banktransfer: 'Bank Transfer', hoadvance: 'HO Advance', room: 'Post to Room', split: 'Split',
};
// Same colors as HotelBilling.jsx's PM_COLOR (2026-09-26, matching that reference UI per user
// request) — banquet has no dedicated per-method columns to reuse like Hotel Billing's Cash/Card/
// UPI cells, so a split payment's per-leg amount breakdown is stacked inside the one Payment Mode
// cell instead (below), colored consistently with every other billing screen in the app.
const BANQUET_PM_COLOR = {
  cash:      '#16a34a',
  card:      '#2563eb',
  upi:       '#7c3aed',
  split:     '#ea580c',
  btc:       '#f7931a',
  cheque:    '#0891b2',
  hoadvance: '#9333ea',
  banktransfer: '#0f766e',
  room:      '#64748b',
};

// Cash/Card/UPI whole-bill-or-split-leg breakdown (2026-09-26, mirrors HotelBilling.jsx's own
// paymentSplit() exactly, per user request to match that screen's layout) — dedicated columns for
// these three methods; BTC/Cheque/Bank Transfer/HO Advance stay chip-only, same as Hotel Billing.
function banquetPaymentSplit(item) {
  const pm = item.billPaymentMethod || '';
  const total = Number(item.billFinalAmount) || 0;
  const legs = pm === 'split' ? (item.billSplitPayments || []) : [];
  const legAmt = (method) => legs.reduce((s, l) => s + (l.method === method ? (Number(l.amount) || 0) : 0), 0);
  return {
    cash: pm === 'cash' ? total : legAmt('cash'),
    card: pm === 'card' ? total : legAmt('card'),
    upi:  pm === 'upi'  ? total : legAmt('upi'),
  };
}

function banquetPaymentModeLabel(item) {
  const m = item.billPaymentMethod;
  if (!m) return '';
  if (m === 'split') {
    const legs = (item.billSplitPayments || []).map((l) => BANQUET_PM_LABELS[l.method] || l.method).filter(Boolean);
    return legs.length ? `Split: ${legs.join(' + ')}` : 'Split';
  }
  return BANQUET_PM_LABELS[m] || m;
}

// Card No./UTR, UPI Txn/App, Bank Name/UTR — only when at least one sub-field is present (absent,
// not blank). Split bills list each leg's own details.
function banquetPaymentDetailText(item) {
  const line = (method, d) => {
    if (method === 'card' && (d.cardNo || d.utr))
      return [d.cardNo && `Card: ${d.cardNo}`, d.utr && `UTR: ${d.utr}`].filter(Boolean).join(' · ');
    if (method === 'upi' && (d.upiApp || d.upiTxn))
      return [d.upiApp, d.upiTxn && `Txn: ${d.upiTxn}`].filter(Boolean).join(' · ');
    if (method === 'banktransfer' && (d.bankName || d.utr))
      return [d.bankName, d.utr && `UTR: ${d.utr}`].filter(Boolean).join(' · ');
    return '';
  };
  if (item.billPaymentMethod === 'split') {
    return (item.billSplitPayments || []).map((l) => line(l.method, {
      cardNo: l.cardNo, utr: l.method === 'card' ? l.cardUtrId : l.utrId, upiApp: l.upiApp, upiTxn: l.upiTransactionId, bankName: l.bankName,
    })).filter(Boolean).join(' | ');
  }
  return line(item.billPaymentMethod, {
    cardNo: item.billCardNo, utr: item.billPaymentMethod === 'card' ? item.billCardUtr : item.billBankTransferUtr,
    upiApp: item.billUpiApp, upiTxn: item.billUpiTransactionId, bankName: item.billBankTransferBankName,
  });
}

// Exported (2026-08-16) so HotelBillingDialog.jsx can reprint a room-posted banquet function's
// bill from the hotel Make Bill panel without duplicating this reprint logic — same reasoning as
// buildFilledReservationFormHtml's cross-module export from HotelQuickReservationDialog.jsx.
export function printBanquetInvoice(raw, printConfig) {
  if (!raw) return;
  const discAmt = Number(raw.billDiscountAmount) || 0;
  const method = raw.billPaymentMethod || 'cash';
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  w.document.write(generateBanquetBillHTML({
    reservation: raw,
    discountType: raw.billDiscountType || 'flat',
    discountAmount: discAmt,
    method,
    payment: {
      chequeNo: raw.billChequeNo || '',
      chequeDate: raw.billChequeDate || null,
      bankName: raw.billBankName || '',
      cardNo: raw.billCardNo || '',
      cardUtrId: raw.billCardUtr || '',
      bankTransferBankName: raw.billBankTransferBankName || '',
      bankTransferUtrId: raw.billBankTransferUtr || '',
      upiTransactionId: raw.billUpiTransactionId || '',
      upiApp: raw.billUpiApp || '',
      btcCompanyName: raw.billBtcCompanyName || '',
      btcPhone: raw.billBtcPhone || '',
      // Split Payment (2026-08-11) — reprint must reconstruct the same leg listing the
      // confirm-time print showed, same convention as every other bill* field above.
      splitPayments: raw.billSplitPayments || []
    },
    settleNow: raw.billStatus === 'paid',
    hotel: printConfig,
    // Missing here meant reprint always fell back to generateBanquetBillHTML's own
    // gstRegistered=false default — CGST/SGST rows and the HSN/SAC summary table silently
    // disappeared on every reprint even for a GST-registered tenant (2026-08-01 fix).
    gstRegistered: !!printConfig?.gstRegistered,
    // billDate (2026-08-13, agent.md §70/§71 follow-up) — this is a THIRD call site of
    // generateBanquetBillHTML, separate from the two inside BanquetMakeBillDialog.jsx that
    // already got this fix; missing here meant the Banquet Invoice list's own "Print Invoice"
    // action always fell back to live today's date, even after a Bill Date correction was saved.
    billDate: raw.billBusinessDate || null
  }));
  w.document.close();
  w.focus();
  w.print();
}

export default function BanquetInvoice() {
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const { reservations, loading, error, mutating } = useSelector((state) => state.banquet);
  const { printConfig, user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isSuperAdmin = ['super admin', 'super-admin', 'admin'].includes(normalizeRole(user?.role));
  // Cancel Bill (renamed from "Delete Bill" 2026-09-03) — Security Access points 3/5 (agent.md,
  // 2026-08-28). Matches the server's "bill-cancel-access" permission (banquetRoutes.js's
  // delete-bill route — internal route name unchanged, this is a soft void, not a real delete):
  // Super Admin always passes via hasPermission()'s built-in bypass, any other role needs the
  // permission explicitly granted from the Access Control admin page. Deliberately NOT reused for
  // canCancelEinvoice below — cancelling the IRN itself stays on the stricter, untouched
  // isSuperAdmin tier.
  const canCancelBill      = hasPermission(user, 'bill-cancel-access');
  // GST E-Invoice — Generate is gated on the 'e-invoice' Access Control key (Super Admin always
  // passes; other roles need the toggle enabled from the Access Control page).
  // Cancel stays Super-Admin-only (reverses a filed govt record — not configurable).
  const canGenerateEinvoice = hasPermission(user, 'e-invoice');
  const canCancelEinvoice   = isSuperAdmin;
  const reservationId = useMemo(() => new URLSearchParams(location.search).get('reservation'), [location.search]);

  const [settleTarget, setSettleTarget] = useState(null);
  // Edit Bill (Sinclairs point 14) - full re-edit + recalculation of an already-billed reservation.
  const [fullEditTarget, setFullEditTarget] = useState(null);
  const [logTarget, setLogTarget] = useState(null);

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — once a bill's Final Bill is printed, Cancel
  // Bill / Generate-Cancel E-Invoice collapse into a single "Operation Menu" visible to Company
  // Admin only. One shared anchor/row state, same convention as Hotel/Restaurant's equivalent.
  const [opsMenuAnchorEl, setOpsMenuAnchorEl] = useState(null);
  const [opsMenuRow,      setOpsMenuRow]      = useState(null);
  const closeOpsMenu = () => { setOpsMenuAnchorEl(null); setOpsMenuRow(null); };

  // Cancel Bill dialog
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);

  // Customer edit dialog
  const [editTarget, setEditTarget] = useState(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editGstin, setEditGstin] = useState('');
  // Company Name/address/state/stateCode/pincode (2026-08-23, agent.md) — required for GST
  // e-invoice generation on a B2B bill; this dialog previously had no way to add/correct them
  // for a reservation that was created without a company on file.
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editState, setEditState] = useState('');
  const [editStateCode, setEditStateCode] = useState('');
  const [editPincode, setEditPincode] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Incoming drill-down date (2026-08-24, Day End Report's "Banquet" Day click) — read once on
  // mount via the same URLSearchParams(location.search) convention `reservationId` above already
  // uses. Only seeds the filters' STARTING value; a plain direct visit (no query string) behaves
  // exactly as before (empty defaults).
  const initialDateFilters = useMemo(() => {
    const p = new URLSearchParams(location.search);
    return { dateFrom: p.get('dateFrom') || '', dateTo: p.get('dateTo') || '' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filters (2026-07-31) — same Date From/To + search + status-chip convention every other
  // billing register/report in this app already uses (e.g. hotel/reports/SettlementPending.jsx).
  const [dateFrom, setDateFrom] = useState(initialDateFilters.dateFrom);
  const [dateTo, setDateTo] = useState(initialDateFilters.dateTo);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  // E-Invoice filter (Sinclairs point 43) — see utils/einvoiceFilter.js. Display filter only.
  const [einvoiceFilter, setEinvoiceFilter] = useState('all');
  const [exporting, setExporting] = useState(false);
  // Pagination (2026-09-26, replaces DataGrid's own paging after the plain-<table> rewrite below —
  // see the table's own comment for why: MUI DataGrid Community has no working column-pinning
  // implementation, tried CSS position:sticky and initialState.pinnedColumns first, both dead ends).
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  // Row selection (2026-09-26, restored per user request) — the old DataGrid's checkboxSelection
  // was decorative (nothing ever read the selected rows); now actually wired to Export, so staff
  // can export just the rows they tick instead of always exporting the whole filtered list.
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const toggleSelected = (id) => setSelectedIds((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    dispatch(fetchBanquetReservationsData());
  }, [dispatch]);

  useEffect(() => {
    if (!reservationId) return;
    if (reservations.some((item) => item.id === reservationId)) return;
    dispatch(fetchBanquetReservationById(reservationId));
  }, [dispatch, reservationId, reservations]);

  const handleSelectReservation = (reservation) => {
    if (!reservation?.id) return;
    navigate(`/banquet/invoice?reservation=${reservation.id}`, { replace: true });
  };

  const openEditDialog = (raw) => {
    setEditTarget(raw);
    setEditName(raw.guestName || '');
    setEditPhone(raw.mobileNumber || '');
    setEditGstin(raw.gstinUin || '');
    setEditCompanyName(raw.companyName || '');
    setEditAddress(raw.address || '');
    setEditState(raw.state || '');
    setEditStateCode(raw.stateCode || '');
    setEditPincode(raw.pincode || '');
    setEditError('');
  };

  const closeEditDialog = () => {
    if (editSaving) return;
    setEditTarget(null);
    setEditName('');
    setEditPhone('');
    setEditGstin('');
    setEditCompanyName('');
    setEditAddress('');
    setEditState('');
    setEditStateCode('');
    setEditPincode('');
    setEditError('');
  };

  // Cancel Bill (2026-08-22, agent.md) — mirrors HotelBilling.jsx's void dialog handler.
  const openVoidDialog = (raw) => {
    setVoidTarget(raw);
    setVoidReason('');
  };

  const submitVoidBill = async () => {
    if (!voidTarget?.id || !voidReason.trim()) return;
    setVoidSubmitting(true);
    const result = await dispatch(deleteBanquetBillEntry({ id: voidTarget.id, reason: voidReason.trim() }));
    setVoidSubmitting(false);
    if (deleteBanquetBillEntry.fulfilled.match(result)) {
      dispatch(openSnackbar({ open: true, message: 'Bill deleted successfully', variant: 'alert', alert: { color: 'success' } }));
      setVoidTarget(null);
      setVoidReason('');
    } else {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to delete bill', variant: 'alert', alert: { color: 'error' } }));
    }
  };

  // GST E-Invoice (2026-08-23) — mirrors submitVoidBill's shape above; only the clicked row's icon
  // disables while its own call is in flight.
  // Credential re-entry gate (2026-09-07, extended to Cancel too) — Generate/Cancel used to be
  // single, un-confirmed clicks; a misclick on Generate had no recovery, and Cancel could be
  // fired by anyone with the role permission alone. Both now require re-entering the tenant's own
  // stored e-invoice User ID/Password first (server-verified — see
  // posController.generateEinvoice/cancelEinvoice's comment), cached client-side for 1 hour via
  // utils/einvoiceGate.js so staff aren't re-prompted on every single bill. One shared dialog/cache
  // serves both actions — `einvoiceGateAction` tags which one is pending
  // ({ kind: 'generate', raw } or { kind: 'cancel', raw, reason }) so the confirm handler knows
  // which thunk to actually call.
  const [einvoiceGeneratingId, setEinvoiceGeneratingId] = useState(null);
  const [einvoiceCancelTarget, setEinvoiceCancelTarget] = useState(null);
  const [einvoiceCancelReason, setEinvoiceCancelReason] = useState('');
  const [einvoiceCancelSubmitting, setEinvoiceCancelSubmitting] = useState(false);
  const [einvoiceGateAction, setEinvoiceGateAction] = useState(null);
  const [einvoiceGateSubmitting, setEinvoiceGateSubmitting] = useState(false);
  const [einvoiceGateError, setEinvoiceGateError] = useState('');
  const [bulkEinvoiceGenerating, setBulkEinvoiceGenerating] = useState(false);

  // silent=true is the cached-credentials path (no dialog shown) — on rejection there it falls
  // back to opening the dialog fresh rather than just failing (the cache could be stale/wrong if
  // Super Admin changed the password mid-session).
  const runGenerateEinvoice = async (raw, userId, password, silent = false) => {
    if (!silent) setEinvoiceGateSubmitting(true);
    setEinvoiceGeneratingId(raw.id);
    const result = await dispatch(generateBanquetEinvoiceEntry({ id: raw.id, einvoiceUserId: userId, einvoicePassword: password }));
    setEinvoiceGeneratingId(null);
    if (generateBanquetEinvoiceEntry.rejected.match(result)) {
      clearCachedEinvoiceCreds();
      if (silent) {
        setEinvoiceGateAction({ kind: 'generate', raw });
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

  const handleGenerateEinvoice = (raw) => {
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runGenerateEinvoice(raw, cached.userId, cached.password, true);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'generate', raw });
    }
  };

  const runBulkGenerateEinvoice = async (eligibleRaws, userId, password) => {
    setEinvoiceGateSubmitting(false);
    setEinvoiceGateAction(null);
    setEinvoiceGateError('');
    setBulkEinvoiceGenerating(true);
    let ok = 0; let fail = 0;
    for (const raw of eligibleRaws) {
      setEinvoiceGeneratingId(raw.id);
      const result = await dispatch(generateBanquetEinvoiceEntry({ id: raw.id, einvoiceUserId: userId, einvoicePassword: password }));
      if (generateBanquetEinvoiceEntry.fulfilled.match(result)) { ok++; setCachedEinvoiceCreds(userId, password); }
      else { fail++; clearCachedEinvoiceCreds(); }
      setEinvoiceGeneratingId(null);
    }
    setBulkEinvoiceGenerating(false);
    const msg = fail === 0
      ? `${ok} e-invoice${ok !== 1 ? 's' : ''} generated`
      : `${ok} generated, ${fail} failed`;
    dispatch(openSnackbar({ open: true, message: msg, variant: 'alert', alert: { color: fail === 0 ? 'success' : 'warning' } }));
  };

  const handleBulkGenerateEinvoice = (eligibleRaws) => {
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runBulkGenerateEinvoice(eligibleRaws, cached.userId, cached.password);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'bulk-generate', raws: eligibleRaws });
    }
  };

  const runCancelEinvoice = async (raw, reason, userId, password, silent = false) => {
    if (!silent) setEinvoiceGateSubmitting(true);
    setEinvoiceCancelSubmitting(true);
    const result = await dispatch(cancelBanquetEinvoiceEntry({ id: raw.id, reason, einvoiceUserId: userId, einvoicePassword: password }));
    setEinvoiceCancelSubmitting(false);
    if (cancelBanquetEinvoiceEntry.rejected.match(result)) {
      clearCachedEinvoiceCreds();
      if (silent) {
        setEinvoiceGateAction({ kind: 'cancel', raw, reason });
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
    setEinvoiceCancelTarget(null);
    setEinvoiceCancelReason('');
  };

  const handleEinvoiceGateConfirm = (userId, password) => {
    if (!einvoiceGateAction) return;
    if (einvoiceGateAction.kind === 'generate') runGenerateEinvoice(einvoiceGateAction.raw, userId, password, false);
    else if (einvoiceGateAction.kind === 'bulk-generate') runBulkGenerateEinvoice(einvoiceGateAction.raws, userId, password);
    else runCancelEinvoice(einvoiceGateAction.raw, einvoiceGateAction.reason, userId, password, false);
  };
  const handleEinvoiceGateClose = () => {
    if (einvoiceGateSubmitting) return;
    setEinvoiceGateAction(null);
    setEinvoiceGateError('');
  };

  const submitCancelEinvoice = () => {
    if (!einvoiceCancelTarget?.id || !einvoiceCancelReason.trim()) return;
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runCancelEinvoice(einvoiceCancelTarget, einvoiceCancelReason.trim(), cached.userId, cached.password, true);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'cancel', raw: einvoiceCancelTarget, reason: einvoiceCancelReason.trim() });
    }
  };

  const handleSaveCustomer = async () => {
    if (!editTarget?.id) return;
    if (!editName.trim() || !editPhone.trim()) {
      setEditError('Guest name and phone number are required.');
      return;
    }
    setEditSaving(true);
    setEditError('');
    try {
      await dispatch(patchBanquetCustomerEntry({
        id: editTarget.id,
        payload: {
          guestName: editName.trim(), mobileNumber: editPhone.trim(), gstinUin: editGstin.trim(),
          companyName: editCompanyName.trim(), address: editAddress.trim(),
          state: editState.trim(), stateCode: editStateCode.trim(), pincode: editPincode.trim(),
        }
      })).unwrap();
      closeEditDialog();
    } catch (err) {
      setEditError(err?.message || 'Unable to save changes.');
    } finally {
      setEditSaving(false);
    }
  };

  const invoiceRows = useMemo(() => {
    // Cancelled reservations belong exclusively in the Cancelled Bills Report (2026-09-09, explicit
    // request) — a reservation cancelled via "Cancel Booking" stays isActive:true and its billStatus
    // resets back to "unbilled" (agent.md §8), which otherwise made it show up here too, under "Not
    // Billed", duplicating the exact same entry the Cancelled Bills Report already surfaces. Mirrors
    // how a voided restaurant bill (PosTransaction.status:"void") is already excluded from the
    // normal Billing Register — cancelled/voided records live in their own audit view, not both.
    return reservations.filter((item) => item.status !== 'cancelled').map((item) => {
      const subtotal = Number(item.estimatedRevenue) || 0;
      // Advance column (fixed 2026-08-24, user request) — used to only show the pre-event
      // advanceAmount, missing any HO Advance actually collected AT BILLING time (whole-bill or a
      // split leg) — e.g. SLGBQT/26/0108 (₹87,000 HO Advance + ₹47,520 BTC split) showed ₹0
      // Advance despite ₹87,000 genuinely being an advance payment. HO Advance is always an
      // advance by definition, regardless of when it was collected, so it's added in here — same
      // leg-reading logic as balanceDue's btcDue below, just for the hoadvance method instead.
      const hoAdvanceCollected = item.billPaymentMethod === 'split'
        ? (item.billSplitPayments || []).reduce((s, leg) => s + (leg.method === 'hoadvance' ? (Number(leg.amount) || 0) : 0), 0)
        : item.billPaymentMethod === 'hoadvance'
          ? (Number(item.billFinalAmount) || 0)
          : 0;
      const advancePaid = (Number(item.advanceAmount) || 0) + hoAdvanceCollected;
      const discountAmount = Number(item.billDiscountAmount) || 0;
      const netTotal = Math.max(0, subtotal - discountAmount);
      // "Is this actually billed" — billStatus, not billFinalAmount != null. billFinalAmount
      // defaults to 0 (not missing/null) on a plain unbilled reservation, so `!= null` was always
      // true and always took the "billed" branch even before any bill existed — harmless today
      // only because no currently-unbilled reservation happens to carry an advance payment yet
      // (checked live, 2026-08-24). Matches the same billStatus check the invoiceNo/Payment column
      // below already uses, instead of a second, different "is billed" test in the same component.
      const isBilled = item.billStatus === 'paid' || item.billStatus === 'settlement_pending';
      // Balance Due (fixed 2026-08-24) — used to just dump the WHOLE billFinalAmount back in for
      // any billed reservation, regardless of how much was actually collected (Cash/UPI/HO Advance
      // all "paid" the bill just as much as leaving nothing outstanding, but this showed the full
      // amount as due for every one of them). Real due = only whatever's genuinely still
      // uncollected. BTC is this module's one true deferred-payment method (patchBanquetBill
      // enforces billPaymentMethod:"btc" ⇒ billStatus:"settlement_pending"); HO Advance is a plain
      // already-collected payment tag here (same tier as Cash/Card/UPI — see
      // [[project_hoadvance_simplified]] and patchBanquetBill's own "money already held/advanced,
      // not a future promise" comment), so it never contributes to Due, whole-bill or as a split
      // leg. A split payment's own billStatus can read "paid" even while one of its legs is BTC
      // (confirmed live, e.g. a hoadvance+btc split) — so Due for a split bill is read from the
      // actual leg composition, not from billStatus.
      const btcDue = item.billPaymentMethod === 'split'
        ? (item.billSplitPayments || []).reduce((s, leg) => s + (leg.method === 'btc' ? (Number(leg.amount) || 0) : 0), 0)
        : item.billPaymentMethod === 'btc'
          ? Number(item.billFinalAmount) || 0
          : 0;
      const balanceDue = isBilled
        ? btcDue
        : Math.max(0, netTotal - advancePaid);
      // A real invoice number only exists once a bill has actually been raised (paid or BTC
      // settlement-pending) — a plain reservation that was never billed must NOT show a fake
      // number here (agent.md §8: absent, not zeroed/faked). Matches the same billStatus check
      // the "Payment" column below already uses.
      const invoiceNo = isBilled ? buildBanquetInvoiceNo(item, printConfig) : '';

      return {
        id: item.id,
        invoiceNo,
        reservationId: item.reservationId,
        guestName: item.guestName,
        companyName: item.companyName || '—',
        invoiceDate: formatDate(item.fromDate),
        subtotal,
        discountAmount,
        advancePaid,
        balanceDue,
        billStatus: item.billStatus || 'unbilled',
        // Payment Mode (Sinclairs point 46) — only for a real bill (absent for unbilled).
        paymentMode: isBilled ? banquetPaymentModeLabel(item) : '',
        paymentDetail: isBilled ? banquetPaymentDetailText(item) : '',
        // Cash/Card/UPI columns (2026-09-26) — see banquetPaymentSplit's own comment above.
        ...(isBilled ? banquetPaymentSplit(item) : { cash: 0, card: 0, upi: 0 }),
        raw: item
      };
    });
  }, [reservations, printConfig]);

  const STATUS_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'unbilled', label: 'Not Billed', color: '#64748b' },
    { id: 'settlement_pending', label: 'Settle Now (BTC)', color: '#f7931a' },
    { id: 'paid', label: 'Completed', color: '#16a34a' }
  ];

  const filteredRows = useMemo(() => {
    return invoiceRows.filter((row) => {
      if (statusFilter !== 'all' && row.billStatus !== statusFilter) return false;
      if (!matchesEinvoiceFilter(einvoiceFilter, { einvoiceStatus: row.raw?.einvoiceStatus, gstin: row.raw?.gstinUin }, !!printConfig?.einvoiceEnabled)) return false;
      if (dateFrom || dateTo) {
        // Function's own event date (fromDate, 2026-09-03), NOT bill date — this filter must
        // match what Day End Report's Banquet figure actually counts for a given date, which is
        // now bucketed by this exact same fromDate-first fallback (DayEndReport.jsx's
        // validBanquet). Also matches the "Date" column shown in this very table (line ~353).
        const fd = row.raw?.fromDate ? String(row.raw.fromDate).slice(0, 10) : null;
        const bd = row.raw?.billBusinessDate;
        const d = fd ? new Date(`${fd}T00:00:00`)
          : bd ? new Date(`${bd}T00:00:00`) : (row.raw?.updatedAt ? new Date(row.raw.updatedAt) : null);
        if (!d || Number.isNaN(d.getTime())) return false;
        // dateFrom/dateTo are plain "YYYY-MM-DD" strings — a date-only string parses as UTC
        // midnight (not local), which in IST shifts the cutoff to 5:30 AM local and wrongly
        // excludes that whole day on a same-day (From = To) filter. Appending an explicit local
        // time-of-day forces local-timezone parsing instead.
        if (dateFrom && d < new Date(`${dateFrom}T00:00:00`)) return false;
        if (dateTo && d > new Date(`${dateTo}T23:59:59.999`)) return false;
      }
      if (search) {
        const q = search.toLowerCase();
        if (
          !String(row.reservationId || '').toLowerCase().includes(q) &&
          !String(row.guestName || '').toLowerCase().includes(q) &&
          !String(row.companyName || '').toLowerCase().includes(q) &&
          !String(row.invoiceNo || '').toLowerCase().includes(q)
        ) return false;
      }
      return true;
    });
  }, [invoiceRows, statusFilter, einvoiceFilter, printConfig?.einvoiceEnabled, dateFrom, dateTo, search]);

  // Reset to page 0 whenever the filtered set changes size/composition — otherwise a filter/search
  // change can land the user on a now-out-of-range page showing nothing.
  useEffect(() => { setPage(0); }, [filteredRows.length]);

  const pagedRows = useMemo(
    () => filteredRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filteredRows, page, rowsPerPage]
  );

  const hasFilter = !!(dateFrom || dateTo || searchInput || statusFilter !== 'all' || einvoiceFilter !== 'all');

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setSearch('');
    setStatusFilter('all');
    setEinvoiceFilter('all');
  };

  // Export (Sinclairs point 45) — exports exactly what the register is currently showing (i.e.
  // after every filter above), same bordered .xlsx utility the Restaurant/Hotel registers use.
  // Selection-aware (2026-09-26 fix, user request) — when one or more rows are ticked, export ONLY
  // those; otherwise export the full filtered list, same as before selection existed.
  const handleExport = async () => {
    const sourceRows = selectedIds.size ? filteredRows.filter((r) => selectedIds.has(r.id)) : filteredRows;
    if (!sourceRows.length) return;
    setExporting(true);
    try {
      const einvoiceOn = !!printConfig?.einvoiceEnabled;
      const columns = [
        { key: 'invoiceNo',     header: 'Invoice No.',    align: 'left',  width: 20 },
        { key: 'reservationId', header: 'Reservation ID', align: 'left',  width: 20 },
        { key: 'guestName',     header: 'Guest Name',     align: 'left',  width: 22 },
        { key: 'companyName',   header: 'Company',        align: 'left',  width: 22 },
        { key: 'invoiceDate',   header: 'Date',           align: 'left',  width: 14 },
        { key: 'subtotal',      header: 'Gross Total',    align: 'right', width: 14 },
        { key: 'discountAmount', header: 'Discount',      align: 'right', width: 12 },
        { key: 'advancePaid',   header: 'Advance',        align: 'right', width: 12 },
        { key: 'balanceDue',    header: 'Balance Due',    align: 'right', width: 14 },
        { key: 'status',        header: 'Status',         align: 'left',  width: 14 },
        { key: 'paymentMode',   header: 'Payment Mode',   align: 'left',  width: 18 },
        { key: 'paymentDetail', header: 'Payment Details', align: 'left', width: 30 },
        ...(einvoiceOn ? [{ key: 'einvoice', header: 'E-Invoice', align: 'left', width: 14 }] : []),
      ];
      const statusLabel = { unbilled: 'Not Billed', settlement_pending: 'Settle Now (BTC)', paid: 'Completed' };
      const rows = sourceRows.map((r) => ({
        invoiceNo: r.invoiceNo || 'Not billed',
        reservationId: r.reservationId || '',
        guestName: r.guestName || '',
        companyName: r.companyName === '—' ? '' : r.companyName,
        invoiceDate: r.invoiceDate === '—' ? '' : r.invoiceDate,
        subtotal: Number(r.subtotal) || 0,
        discountAmount: Number(r.discountAmount) || 0,
        advancePaid: Number(r.advancePaid) || 0,
        balanceDue: Number(r.balanceDue) || 0,
        status: statusLabel[r.billStatus] || r.billStatus,
        paymentMode: r.paymentMode || '',
        paymentDetail: r.paymentDetail || '',
        einvoice: r.raw?.einvoiceStatus === 'generated' ? 'Generated' : r.raw?.einvoiceStatus === 'cancelled' ? 'Cancelled' : '',
      }));
      const sum = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
      await exportReportToExcel({
        fileName: `banquet-invoice-register-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Banquet Invoices',
        title: 'Banquet Invoice Register',
        subtitle: dateFrom || dateTo ? `Date Range: ${dateFrom || 'Start'} to ${dateTo || 'Today'}` : 'Date Range: All',
        columns,
        rows,
        totalsRow: { invoiceNo: `TOTAL (${rows.length})`, subtotal: sum('subtotal'), discountAmount: sum('discountAmount'), advancePaid: sum('advancePaid'), balanceDue: sum('balanceDue') },
      });
    } finally {
      setExporting(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        field: 'invoiceNo',
        headerName: 'Invoice No.',
        minWidth: 190,
        flex: 1,
        renderCell: ({ value, row }) => {
          // Point 22, Option B (2026-09-26) — Final Bill printed but not yet settled (billStatus
          // stays 'unbilled' until patchBanquetBill's actual Confirm & Print/BTC-Settle-Later
          // commit — billPrinted/billDraft are set separately, at print time, per
          // markBanquetBillPrinted, banquetController.js). Shows the draft bill number (if one was
          // already reserved) instead of the plain "Not billed" placeholder, so a genuinely pending
          // bill is distinguishable from a reservation that was never billed at all. Amount/totals
          // untouched — deliberately not computed differently for this subset.
          const isPendingPrint = !value && row.raw?.billPrinted && row.raw?.billDraft?.savedAt;
          return (
            <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
              {value ? (
                <Chip label={value} size="small"
                  sx={{ fontWeight: 700, fontSize: '0.72rem', color: '#0f2b5b', bgcolor: 'rgba(15,43,91,0.08)', border: '1px solid rgba(15,43,91,0.2)' }} />
              ) : isPendingPrint ? (
                <Chip label={row.raw?.billNumber || 'Draft'} size="small"
                  sx={{ fontWeight: 700, fontSize: '0.72rem', color: '#f7931a', bgcolor: 'rgba(247,147,26,0.1)', border: '1px solid rgba(247,147,26,0.3)' }} />
              ) : (
                <Typography variant="caption" color="text.disabled">Not billed</Typography>
              )}
            </Box>
          );
        }
      },
      { field: 'reservationId', headerName: 'Reservation ID', minWidth: 160, flex: 0.9 },
      { field: 'guestName', headerName: 'Guest Name', minWidth: 180, flex: 1 },
      { field: 'companyName', headerName: 'Company', minWidth: 180, flex: 1 },
      { field: 'invoiceDate', headerName: 'Date', minWidth: 130, flex: 0.75 },
      {
        field: 'subtotal',
        headerName: 'Gross Total',
        minWidth: 130,
        flex: 0.8,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        valueFormatter: (value) => formatCurrency(value)
      },
      {
        field: 'discountAmount',
        headerName: 'Discount',
        minWidth: 120,
        flex: 0.7,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        renderCell: ({ value }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', height: '100%' }}>
            <Typography sx={{ fontWeight: 600, color: value > 0 ? '#16a34a' : 'text.secondary', fontSize: '0.85rem' }}>
              {value > 0 ? `−${formatCurrency(value)}` : '—'}
            </Typography>
          </Box>
        )
      },
      {
        field: 'advancePaid',
        headerName: 'Advance',
        minWidth: 120,
        flex: 0.7,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        renderCell: ({ value, row }) => {
          const cell = (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', height: '100%' }}>
              <Typography sx={{ fontSize: '0.85rem' }}>{formatCurrency(value)}</Typography>
            </Box>
          );
          return value > 0 && row.raw?.advancePaymentMethod
            ? <Tooltip title={`Paid via ${row.raw.advancePaymentMethod.toUpperCase()}`} placement="bottom" arrow disableInteractive>{cell}</Tooltip>
            : cell;
        }
      },
      {
        field: 'balanceDue',
        headerName: 'Balance Due',
        minWidth: 140,
        flex: 0.8,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        renderCell: ({ value }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', height: '100%' }}>
            <Typography sx={{ fontWeight: 700, color: '#d9485f' }}>{formatCurrency(value)}</Typography>
          </Box>
        )
      },
      // Payment Mode / Cash / Card / UPI / Payment Details (2026-09-26, replaces the earlier
      // single stacked-cell version) — five separate columns, mirroring HotelBilling.jsx's table
      // exactly (chip L2201-2210 + Cash/Card/UPI amount cells L2212-2221 + detail tooltip
      // L2223-2234), per explicit user request to match that screen's layout rather than a
      // single-cell breakdown.
      {
        field: 'paymentMode',
        headerName: 'Payment Mode',
        minWidth: 120,
        flex: 0.6,
        sortable: false,
        renderCell: ({ row }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
            {row.paymentMode ? (
              <Chip
                label={(row.raw?.billPaymentMethod || '').toUpperCase()}
                size="small"
                sx={{ fontWeight: 700, fontSize: 10, height: 22,
                  bgcolor: `${BANQUET_PM_COLOR[row.raw?.billPaymentMethod] || '#64748b'}1a`,
                  color: BANQUET_PM_COLOR[row.raw?.billPaymentMethod] || '#64748b',
                  border: `1px solid ${BANQUET_PM_COLOR[row.raw?.billPaymentMethod] || '#64748b'}4d` }} />
            ) : (
              <Typography variant="caption" color="text.disabled">—</Typography>
            )}
          </Box>
        )
      },
      {
        field: 'cash',
        headerName: 'Cash',
        minWidth: 100,
        flex: 0.5,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        sortable: false,
        renderCell: ({ value }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', height: '100%' }}>
            <Typography sx={{ fontSize: '0.8rem', fontWeight: value > 0 ? 700 : 400, color: value > 0 ? BANQUET_PM_COLOR.cash : '#cbd5e1' }}>
              {value > 0 ? formatCurrency(value) : '—'}
            </Typography>
          </Box>
        )
      },
      {
        field: 'card',
        headerName: 'Card',
        minWidth: 100,
        flex: 0.5,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        sortable: false,
        renderCell: ({ value }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', height: '100%' }}>
            <Typography sx={{ fontSize: '0.8rem', fontWeight: value > 0 ? 700 : 400, color: value > 0 ? BANQUET_PM_COLOR.card : '#cbd5e1' }}>
              {value > 0 ? formatCurrency(value) : '—'}
            </Typography>
          </Box>
        )
      },
      {
        field: 'upi',
        headerName: 'UPI',
        minWidth: 100,
        flex: 0.5,
        type: 'number',
        align: 'right',
        headerAlign: 'right',
        sortable: false,
        renderCell: ({ value }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '100%', height: '100%' }}>
            <Typography sx={{ fontSize: '0.8rem', fontWeight: value > 0 ? 700 : 400, color: value > 0 ? BANQUET_PM_COLOR.upi : '#cbd5e1' }}>
              {value > 0 ? formatCurrency(value) : '—'}
            </Typography>
          </Box>
        )
      },
      {
        field: 'paymentDetail',
        headerName: 'Payment Details',
        minWidth: 180,
        flex: 1,
        sortable: false,
        renderCell: ({ row }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', height: '100%', width: '100%', minWidth: 0 }}>
            {row.paymentDetail ? (
              <Tooltip title={row.paymentDetail} placement="top" arrow disableInteractive>
                <Typography variant="caption" sx={{ fontSize: 11, color: '#475569', fontWeight: 600, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                  {row.paymentDetail}
                </Typography>
              </Tooltip>
            ) : (
              <Typography variant="caption" sx={{ fontSize: 11, color: '#cbd5e1' }}>—</Typography>
            )}
          </Box>
        )
      },
      {
        field: 'billStatus',
        headerName: 'Payment',
        minWidth: 150,
        flex: 0.8,
        sortable: false,
        renderCell: ({ row }) => {
          const bs = row.raw?.billStatus || 'unbilled';
          if (bs === 'settlement_pending') {
            return (
              <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
                <Chip
                  icon={<ScheduleRoundedIcon sx={{ fontSize: '14px !important' }} />}
                  label="Settle Now"
                  size="small"
                  onClick={(e) => { e.stopPropagation(); setSettleTarget(row.raw); }}
                  sx={{
                    cursor: 'pointer', fontWeight: 700, fontSize: '0.72rem',
                    color: '#f7931a', bgcolor: 'rgba(247,147,26,0.12)',
                    border: '1px solid rgba(247,147,26,0.3)',
                    '&:hover': { bgcolor: 'rgba(247,147,26,0.2)' }
                  }}
                />
              </Box>
            );
          }
          if (bs === 'paid') {
            // Re-settlement (2026-08-13, agent.md) — a paid bill's chip previously had no click
            // handler at all, so there was no way to correct its payment method from this list
            // (BanquetReservationsList.jsx already had this via its own billTarget/resettleMode
            // wiring — this list never got the equivalent). setSettleTarget(row.raw) reuses the
            // exact same dialog instance below; only the mode props needed to become conditional.
            return (
              <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
                <Tooltip title="Re-settle Payment" placement="top" arrow>
                  <Chip label="Completed" size="small" icon={<EditRoundedIcon sx={{ fontSize: '13px !important' }} />}
                    onClick={(e) => { e.stopPropagation(); setSettleTarget(row.raw); }}
                    sx={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.72rem', color: '#16a34a',
                      bgcolor: 'rgba(22,163,74,0.10)', border: '1px solid rgba(22,163,74,0.25)',
                      '&:hover': { bgcolor: 'rgba(22,163,74,0.18)' } }} />
                </Tooltip>
              </Box>
            );
          }
          // Point 22, Option B (2026-09-26) — Final Bill printed but not yet settled. Same amber
          // "Payment Pending" convention as Hotel Billing/Restaurant Billing Register; distinguishes
          // this from a reservation that was never billed at all (plain grey "Unpaid" below).
          if (bs === 'unbilled' && row.raw?.billPrinted && row.raw?.billDraft?.savedAt) {
            return (
              <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
                <Chip icon={<ScheduleRoundedIcon sx={{ fontSize: '13px !important' }} />}
                  label="Payment Pending" size="small"
                  sx={{ fontWeight: 700, fontSize: '0.72rem', color: '#f7931a',
                    bgcolor: 'rgba(247,147,26,0.12)', border: '1px solid rgba(247,147,26,0.3)' }} />
              </Box>
            );
          }
          return (
            <Box sx={{ display: 'flex', alignItems: 'center', height: '100%' }}>
              <Chip label="Unpaid" size="small"
                sx={{ fontWeight: 700, fontSize: '0.72rem', color: '#64748b', bgcolor: 'rgba(148,163,184,0.12)', border: '1px solid rgba(148,163,184,0.25)' }} />
            </Box>
          );
        }
      },
      {
        field: 'actions',
        headerName: 'Actions',
        minWidth: 200,
        flex: 0.6,
        align: 'center',
        headerAlign: 'center',
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
            <Stack direction="row" spacing={0.5}>
              {/* Security Access point 5 (agent.md, 2026-08-28) — hidden once an e-invoice exists;
                  this dialog edits company/GSTIN/address, the exact fields the e-invoice was filed
                  with (agent.md §8: absent, not zeroed-and-hidden). Cancel the e-invoice first.
                  Post-Print Bill Lockdown (2026-09-11) — also hidden once finalBillPrinted for a
                  non-Company-Admin; unlike Hotel/Restaurant there's no reduced "Payment Option"
                  fallback view needed here since Re-settle Payment is its own always-available
                  chip (Completed status column) — Manager still reaches that unrestricted. */}
              {row.raw?.einvoiceStatus !== 'generated' && (!row.raw?.finalBillPrinted || isSuperAdmin) && (
                <Tooltip title="Edit Customer" placement="top" arrow>
                  <IconButton
                    size="small"
                    onClick={(e) => { e.stopPropagation(); openEditDialog(row.raw); }}
                    sx={{ color: '#2563eb', '&:hover': { bgcolor: 'rgba(37,99,235,0.10)' } }}
                  >
                    <EditRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
              {/* Edit Bill (Sinclairs point 14) - Hall Charges, Rate per Pax, Guests, Additional
                  Charges, Service Items, Discount and Payment; the bill is recalculated with the
                  dialog's existing totals and saved via patchBanquetBill. Absent (not disabled) once
                  an e-invoice exists, and for a non-Company-Admin once the Final Bill is printed -
                  the server enforces both again independently. */}
              {['paid', 'settlement_pending'].includes(row.raw?.billStatus)
                && row.raw?.einvoiceStatus !== 'generated'
                && (!row.raw?.finalBillPrinted || isSuperAdmin) && (
                <Tooltip title="Edit Bill" placement="top" arrow>
                  <IconButton
                    size="small"
                    onClick={(e) => { e.stopPropagation(); setFullEditTarget(row.raw); }}
                    sx={{ color: '#7c3aed', '&:hover': { bgcolor: 'rgba(124,58,237,0.10)' } }}
                  >
                    <EditNoteRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title="Edit Log" placement="top" arrow>
                <IconButton
                  size="small"
                  onClick={(e) => { e.stopPropagation(); setLogTarget(row.raw); }}
                  sx={{ color: '#6a1b9a', '&:hover': { bgcolor: 'rgba(106,27,154,0.10)' } }}
                >
                  <HistoryRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Print Invoice" placement="top" arrow>
                <IconButton
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    printBanquetInvoice(row.raw, printConfig);
                    // Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort, never blocks print.
                    if (row.raw?.id && !row.raw?.finalBillPrinted) {
                      markBanquetFinalPrinted(row.raw.id).then(() => dispatch(fetchBanquetReservationsData())).catch(() => {});
                    }
                  }}
                  sx={{ color: '#0f9f6e', '&:hover': { bgcolor: 'rgba(16,185,129,0.10)' } }}
                >
                  <PrintRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              {/* Security Access point 5 (agent.md, 2026-08-28) — hidden once an e-invoice
                  exists; use the Cancel E-Invoice action (green check icon) below instead. The
                  server (banquetController.deleteBanquetBill) allows Cancel Bill through again
                  once the e-invoice is past NIC's 24h cancel window (its own documented
                  fallback, since cancelling isn't possible past that window either) — this icon
                  stays hidden in that case too, client-side has no cheap way to know the real
                  generation timestamp (EinvoiceRecord.generatedAt, not the row's own fields), so
                  a >24h-old e-invoiced bill currently needs a support/DB action to cancel.
                  Post-Print Bill Lockdown (2026-09-11) — pre-print, unchanged. Once printed,
                  Cancel Bill (and e-invoice actions below) move into the Operation Menu and are
                  Company-Admin-only — Manager loses them entirely at that point. */}
              {!row.raw?.finalBillPrinted ? (
                canCancelBill && row.raw?.einvoiceStatus !== 'generated' && ['paid', 'settlement_pending'].includes(row.raw?.billStatus) && (
                  <Tooltip title="Cancel Bill" placement="top" arrow>
                    <IconButton
                      size="small"
                      onClick={(e) => { e.stopPropagation(); openVoidDialog(row.raw); }}
                      sx={{ color: '#DC2626', '&:hover': { bgcolor: 'rgba(220,38,38,0.10)' } }}
                    >
                      <CancelRoundedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )
              ) : (
                isSuperAdmin && (canCancelBill || (printConfig?.einvoiceEnabled && row.raw?.gstinUin)) && row.raw?.einvoiceStatus !== 'generated'
                  && ['paid', 'settlement_pending'].includes(row.raw?.billStatus) && (
                  <Tooltip title="More Actions" placement="top" arrow>
                    <IconButton
                      size="small"
                      onClick={(e) => { e.stopPropagation(); setOpsMenuAnchorEl(e.currentTarget); setOpsMenuRow(row.raw); }}
                      sx={{ color: '#475569', '&:hover': { bgcolor: 'rgba(71,85,105,0.08)' } }}
                    >
                      <MoreVertRoundedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                )
              )}
              {/* GST E-Invoice (2026-08-23) — only ever shown on a bill that already has a
                  customer GSTIN (B2B); absent otherwise, never disabled (agent.md §8 — a
                  non-GSTIN bill legally cannot get an IRN). Post-Print Bill Lockdown (2026-09-11)
                  — hidden once finalBillPrinted; Company Admin reaches the same actions via the
                  Operation Menu above. */}
              {!row.raw?.finalBillPrinted && printConfig?.einvoiceEnabled && row.raw?.gstinUin && row.raw?.einvoiceStatus === 'none' && canGenerateEinvoice && (
                <Tooltip title="Generate E-Invoice" placement="top" arrow>
                  <span>
                    <IconButton
                      size="small"
                      disabled={einvoiceGeneratingId === row.raw?.id}
                      onClick={(e) => { e.stopPropagation(); handleGenerateEinvoice(row.raw); }}
                      sx={{ color: '#7C3AED', '&:hover': { bgcolor: 'rgba(124,58,237,0.10)' } }}
                    >
                      {einvoiceGeneratingId === row.raw?.id
                        ? <CircularProgress size={13} sx={{ color: '#7C3AED' }} />
                        : <ReceiptLongRoundedIcon fontSize="small" />}
                    </IconButton>
                  </span>
                </Tooltip>
              )}
              {row.raw?.einvoiceStatus === 'generated' && printConfig?.einvoiceEnabled && row.raw?.gstinUin && (
                <Tooltip title={`E-Invoice generated — IRN ${row.raw?.irn}`} placement="top" arrow>
                  <IconButton
                    size="small"
                    disabled={!canCancelEinvoice}
                    onClick={(e) => { e.stopPropagation(); setEinvoiceCancelTarget(row.raw); setEinvoiceCancelReason(''); }}
                    sx={{ color: '#16A34A', '&:hover': canCancelEinvoice ? { bgcolor: 'rgba(22,163,74,0.10)' } : undefined }}
                  >
                    <TaskAltRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </Stack>
          </Box>
        )
      }
    ],
    [navigate, printConfig, canCancelBill]
  );

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, minHeight: '100%', background: 'linear-gradient(180deg, #f4f7fb 0%, #eef3f9 100%)' }}>
      <Stack spacing={3}>
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', lg: 'center' }}
          spacing={2}
        >
          <Box>
            <Typography variant="h2" sx={{ fontWeight: 800, color: '#0f2b5b' }}>
              Invoice Register
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Banquet billing overview — settle BTC payments or print invoices.
            </Typography>
          </Box>
        </Stack>

        {!loading && !error && reservations.length > 0 && (
          <Paper sx={{ p: 2, borderRadius: 3, border: '1px solid rgba(148,163,184,0.18)' }} elevation={0}>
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
              <Grid size={{ xs: 12, sm: 6, md: 3.5 }}>
                <TextField size="small" fullWidth placeholder="Search invoice no, guest, company, reservation…"
                  value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
                  InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3.5 }}>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {STATUS_FILTERS.map((m) => (
                    <Chip key={m.id} size="small" label={m.label} clickable
                      onClick={() => setStatusFilter(m.id)}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26,
                        border: `1.5px solid ${statusFilter === m.id ? (m.color || '#0f2b5b') : 'rgba(148,163,184,0.3)'}`,
                        color: statusFilter === m.id ? (m.color || '#0f2b5b') : '#64748b',
                        bgcolor: statusFilter === m.id ? `${m.color || '#0f2b5b'}12` : 'transparent' }} />
                  ))}
                  {printConfig?.einvoiceEnabled && EINVOICE_FILTER_OPTIONS.filter((o) => o.value !== 'all').map((o) => (
                    <Chip key={o.value} size="small" label={o.label.replace(' (Generated + Applicable)', '')} clickable
                      onClick={() => setEinvoiceFilter((v) => (v === o.value ? 'all' : o.value))}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26,
                        border: `1.5px solid ${einvoiceFilter === o.value ? '#0ea5e9' : 'rgba(148,163,184,0.3)'}`,
                        color: einvoiceFilter === o.value ? '#0ea5e9' : '#64748b',
                        bgcolor: einvoiceFilter === o.value ? 'rgba(14,165,233,0.1)' : 'transparent' }} />
                  ))}
                  <Chip size="small"
                    label={exporting ? 'Exporting…' : selectedIds.size ? `Export Selected (${selectedIds.size})` : `Export (${filteredRows.length})`}
                    clickable
                    disabled={exporting || !filteredRows.length} onClick={handleExport}
                    icon={<FileDownloadRoundedIcon sx={{ fontSize: 14 }} />}
                    sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#0f2b5b', border: '1.5px solid rgba(15,43,91,0.3)', bgcolor: 'rgba(15,43,91,0.05)' }} />
                  {selectedIds.size > 0 && (
                    <Chip size="small" label={`Clear Selection (${selectedIds.size})`} clickable
                      onClick={() => setSelectedIds(new Set())}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#7c3aed', border: '1.5px solid rgba(124,58,237,0.35)', bgcolor: 'rgba(124,58,237,0.06)' }} />
                  )}
                  {(() => {
                    const bulkEligible = filteredRows.filter((r) =>
                      selectedIds.has(r.id) && !r.raw?.finalBillPrinted && r.raw?.gstinUin && r.raw?.einvoiceStatus === 'none'
                    );
                    return printConfig?.einvoiceEnabled && canGenerateEinvoice && bulkEligible.length > 0 ? (
                      <Chip size="small"
                        label={bulkEinvoiceGenerating ? 'Generating…' : `Generate E-Invoices (${bulkEligible.length})`}
                        clickable
                        disabled={bulkEinvoiceGenerating}
                        onClick={() => handleBulkGenerateEinvoice(bulkEligible.map((r) => r.raw))}
                        icon={bulkEinvoiceGenerating
                          ? <CircularProgress size={11} sx={{ color: '#7c3aed' }} />
                          : <ReceiptLongRoundedIcon sx={{ fontSize: 14 }} />}
                        sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#7c3aed', border: '1.5px solid rgba(124,58,237,0.35)', bgcolor: 'rgba(124,58,237,0.06)' }} />
                    ) : null;
                  })()}
                  {hasFilter && (
                    <Chip size="small" label="Reset" clickable onClick={resetFilters}
                      icon={<FilterAltOffRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{ fontWeight: 700, fontSize: 11, height: 26, color: '#ef4444', borderColor: 'rgba(239,68,68,0.4)', bgcolor: 'rgba(239,68,68,0.06)', border: '1.5px solid' }} />
                  )}
                </Stack>
              </Grid>
            </Grid>
          </Paper>
        )}

        {loading ? (
          <Stack alignItems="center" justifyContent="center" sx={{ py: 12 }}>
            <CircularProgress />
          </Stack>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : !reservations.length ? (
          <Alert severity="info">No banquet reservations found.</Alert>
        ) : (
          <Card sx={{ borderRadius: 4, boxShadow: '0 16px 42px rgba(15,23,42,0.06)', border: '1px solid rgba(148,163,184,0.16)' }}>
            <CardContent sx={{ p: { xs: 2, md: 3 } }}>
              <Stack spacing={2.5}>
                <Autocomplete
                  options={reservations}
                  value={reservations.find((item) => item.id === reservationId) || null}
                  isOptionEqualToValue={(option, value) => option.id === value?.id}
                  onChange={(_, value) => { if (value) handleSelectReservation(value); }}
                  getOptionLabel={(option) => `${option.reservationId} — ${option.guestName}`}
                  renderInput={(params) => <TextField {...params} label="Search / Select Reservation" size="small" />}
                />
                {/* Plain <table> (2026-09-26, replaces MUI DataGrid) — user needs Invoice No. to
                    stay visible while scrolling right through Payment Mode/Cash/Card/UPI/etc.
                    Tried CSS `position: sticky` directly on DataGrid cells first (broke: DataGrid
                    positions cells via its own internal layout engine, not normal document flow,
                    so sticky couldn't attach correctly — header text overlapped). Tried the
                    DataGrid's own `initialState.pinnedColumns` next (confirmed by reading the
                    installed package's source directly — the state TYPE is shared with the paid
                    Pro edition for cross-compatibility, but the hook that actually implements
                    pinning is Pro-only and simply absent from this Community install, so the prop
                    silently did nothing). A plain table's cells ARE in normal flow inside a
                    genuinely horizontally-scrolling container, so `position: sticky` works exactly
                    like it already does on HotelBilling.jsx's own Bill No. column — same pattern,
                    reused here. Column defs (`columns` above) are unchanged and reused as-is via
                    renderCell — only the container changed from DataGrid to <Table>, so every
                    existing cell's logic (Actions, Payment Mode/Cash/Card/UPI, e-invoice icons,
                    Settle/Edit Bill triggers, etc.) is untouched. Sticky pin is desktop-only
                    (agent.md §10) — on mobile there's no room to freeze a column and still leave
                    the rest of a 13-column table usable, same convention HotelBilling.jsx follows. */}
                <TableContainer sx={{ borderRadius: 2, border: '1px solid rgba(148,163,184,0.16)' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: 'rgba(15,43,91,0.04)' }}>
                        {/* Checkbox column (2026-09-26, restored per user request — now actually
                            wired to Export, unlike the old DataGrid's decorative checkboxSelection).
                            Sticky alongside Invoice No. — CHECKBOX_COL_WIDTH is that column's own
                            width, so invoiceNo's sticky `left` starts right after it, same paired-
                            sticky-columns pattern as HotelBilling.jsx's checkbox+Bill No. */}
                        <TableCell padding="checkbox" sx={{
                          borderBottom: '1px solid rgba(148,163,184,0.16)',
                          ...(!isMobile && { position: 'sticky', left: 0, zIndex: 3, bgcolor: '#eef1f6' }),
                        }}>
                          <Checkbox size="small"
                            checked={pagedRows.length > 0 && pagedRows.every((r) => selectedIds.has(r.id))}
                            indeterminate={pagedRows.some((r) => selectedIds.has(r.id)) && !pagedRows.every((r) => selectedIds.has(r.id))}
                            onChange={(e) => setSelectedIds((prev) => {
                              const next = new Set(prev);
                              pagedRows.forEach((r) => e.target.checked ? next.add(r.id) : next.delete(r.id));
                              return next;
                            })}
                            sx={{ color: '#0f2b5b', '&.Mui-checked': { color: '#0f2b5b' } }} />
                        </TableCell>
                        {columns.map((col) => (
                          <TableCell key={col.field}
                            align={col.headerAlign || col.align || 'left'}
                            sx={{
                              fontWeight: 700, whiteSpace: 'nowrap',
                              borderBottom: '1px solid rgba(148,163,184,0.16)',
                              // Solid opaque background (2026-09-26 fix) — was the header row's own
                              // near-transparent rgba(15,43,91,0.04) tint, so "Reservation ID"
                              // scrolling underneath was visible right through the sticky "Invoice
                              // No." cell, overlapping the two labels. The body's sticky cell used a
                              // solid #fff and had no such issue — matching that here.
                              ...(col.field === 'invoiceNo' && !isMobile && {
                                position: 'sticky', left: CHECKBOX_COL_WIDTH, zIndex: 3, bgcolor: '#eef1f6',
                                boxShadow: '2px 0 6px rgba(15,23,42,0.08)',
                              }),
                            }}>
                            {col.headerName}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {pagedRows.map((row) => {
                        // Point 22, Option B (2026-09-26) — amber row tint for Final-Bill-printed-
                        // but-not-yet-settled, same convention as Hotel Billing/Restaurant Billing
                        // Register's own pending rows.
                        const isPendingPrint = row.billStatus === 'unbilled' && row.raw?.billPrinted && row.raw?.billDraft?.savedAt;
                        const rowBg = isPendingPrint ? '#fff7ed' : '#fff';
                        return (
                        <TableRow key={row.id} hover onClick={() => handleSelectReservation(row.raw)}
                          sx={{ cursor: 'pointer', bgcolor: rowBg, '&:last-child td': { borderBottom: 0 } }}>
                          <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()} sx={{
                            borderBottom: '1px solid rgba(148,163,184,0.08)',
                            ...(!isMobile && { position: 'sticky', left: 0, zIndex: 1, bgcolor: rowBg }),
                          }}>
                            <Checkbox size="small" checked={selectedIds.has(row.id)}
                              onChange={() => toggleSelected(row.id)}
                              sx={{ color: '#94a3b8', '&.Mui-checked': { color: '#0f2b5b' } }} />
                          </TableCell>
                          {columns.map((col) => {
                            const value = row[col.field];
                            const content = col.renderCell ? col.renderCell({ value, row })
                              : col.valueFormatter ? col.valueFormatter(value)
                              : value;
                            return (
                              <TableCell key={col.field}
                                align={col.align || 'left'}
                                sx={{
                                  borderBottom: '1px solid rgba(148,163,184,0.08)', py: 1,
                                  ...(col.field === 'invoiceNo' && !isMobile && {
                                    position: 'sticky', left: CHECKBOX_COL_WIDTH, zIndex: 1, bgcolor: rowBg,
                                    boxShadow: '2px 0 6px rgba(15,23,42,0.08)',
                                  }),
                                }}>
                                {content}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
                <TablePagination
                  component="div"
                  count={filteredRows.length}
                  page={page}
                  onPageChange={(_, newPage) => setPage(newPage)}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
                  rowsPerPageOptions={[10, 25, 50]}
                  sx={{ '& .MuiTablePagination-select': { fontWeight: 700 } }}
                />
              </Stack>
            </CardContent>
          </Card>
        )}
      </Stack>

      {/* ── Settle / Re-settle Payment Dialog ── */}
      {/* settlementMode/resettleMode (2026-08-13, agent.md) — was hardcoded settlementMode,
          correct only for the 'Settle Now' (settlement_pending) trigger above; the 'Completed'
          chip's re-settle trigger needs resettleMode instead, same distinction
          BanquetReservationsList.jsx's own billTarget dialog already makes. */}
      <BanquetMakeBillDialog
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        reservation={settleTarget}
        settlementMode={settleTarget?.billStatus === 'settlement_pending'}
        resettleMode={settleTarget?.billStatus === 'paid'}
      />

      {/* ── Edit Bill (full edit + recalculation) ── */}
      <BanquetMakeBillDialog
        open={Boolean(fullEditTarget)}
        onClose={() => setFullEditTarget(null)}
        reservation={fullEditTarget}
        resettleMode
        fullEditMode
      />

      <EditLogDialog open={Boolean(logTarget)} entries={logTarget?.editLog} subtitle={logTarget?.guestName} onClose={() => setLogTarget(null)} />

      {/* ── Customer Edit Dialog ── */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={closeEditDialog}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
      >
        <Box sx={{ px: 3, py: 2.25, background: 'linear-gradient(135deg, #0f2b5b 0%, #1e4080 100%)', display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,0.14)' }}>
            <EditRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
          </Box>
          <Box>
            <Typography variant="h4" sx={{ color: '#fff', fontWeight: 700, lineHeight: 1.2 }}>Edit Customer</Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>{editTarget?.reservationId}</Typography>
          </Box>
        </Box>

        <DialogContent sx={{ pt: 3, pb: 1 }}>
          <Stack spacing={2}>
            <TextField
              size="small"
              fullWidth
              label="Guest Name *"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              error={editName.trim() === ''}
              helperText={editName.trim() === '' ? 'Required' : ''}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
            <TextField
              size="small"
              fullWidth
              label="Phone Number *"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              error={editPhone.trim() === ''}
              helperText={editPhone.trim() === '' ? 'Required' : ''}
              InputProps={{
                startAdornment: <InputAdornment position="start"><ReceiptLongRoundedIcon sx={{ fontSize: 16, color: '#94a3b8' }} /></InputAdornment>
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
            <TextField
              size="small"
              fullWidth
              label="Company Name"
              value={editCompanyName}
              onChange={(e) => setEditCompanyName(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
            {/* GstinField has its own floating label + checksum validation + auto-fill — same
                established exception to this dialog's plain-label TextFields as
                BanquetReservation.jsx's identical "GSTIN/UIN No." field. */}
            <GstinField
              size="small"
              fullWidth
              label="GSTIN / UIN"
              value={editGstin}
              onChange={(e) => setEditGstin(e.target.value)}
              onAutoFill={(data) => {
                setEditCompanyName((p) => data.tradeName || data.legalName || p);
                setEditAddress((p) => data.address || p);
                setEditState((p) => data.state || p);
                setEditStateCode((p) => data.stateCode || p);
                setEditPincode((p) => data.pincode || p);
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
            <TextField
              size="small"
              fullWidth
              multiline
              minRows={2}
              label="Billing Address"
              value={editAddress}
              onChange={(e) => setEditAddress(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
            />
            {/* State/State Code/PIN (2026-08-23, agent.md) — required for GST e-invoice
                generation on a B2B bill. */}
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12, sm: 5 }}>
                <TextField
                  size="small" fullWidth label="State"
                  value={editState}
                  onChange={(e) => setEditState(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  size="small" fullWidth label="State Code"
                  value={editStateCode}
                  onChange={(e) => setEditStateCode(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Grid>
              <Grid size={{ xs: 6, sm: 4 }}>
                <TextField
                  size="small" fullWidth label="PIN Code"
                  value={editPincode}
                  onChange={(e) => setEditPincode(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}
                />
              </Grid>
            </Grid>
            {editError && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>{editError}</Alert>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" color="secondary" disabled={editSaving} onClick={closeEditDialog} sx={{ flex: 1 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={editSaving || !editName.trim() || !editPhone.trim()}
            onClick={handleSaveCustomer}
            sx={{
              flex: 1,
              background: 'linear-gradient(135deg, #0f2b5b 0%, #1e4080 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #0a1f45 0%, #163060 100%)' }
            }}
          >
            {editSaving ? 'Saving…' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Cancel Bill Dialog (2026-08-22, agent.md; renamed from "Delete Bill" 2026-09-03 —
          this has always been a soft void, not a real delete) — Super Admin only, soft-void via
          isActive:false + mandatory reason, mirrors Hotel Billing's Cancel Bill dialog ── */}
      <Dialog
        open={Boolean(voidTarget)}
        onClose={() => { if (voidSubmitting) return; setVoidTarget(null); }}
        maxWidth="xs"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <Box sx={{ px: 3, py: 2.25, background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)', display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,0.14)' }}>
            <CancelRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
          </Box>
          <Box>
            <Typography variant="h4" sx={{ color: '#fff', fontWeight: 700, lineHeight: 1.2 }}>Cancel Bill</Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>{voidTarget?.reservationId}</Typography>
          </Box>
        </Box>

        <DialogContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              This hides the reservation and its bill from all live views and reports — the data
              itself is kept, not erased, and this action is fully logged (who, when, why). This
              cannot be undone from the UI.
            </Alert>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
                Reason for Cancellation *
              </Typography>
              <TextField fullWidth multiline minRows={2} value={voidReason}
                placeholder="e.g. Duplicate bill created by mistake"
                onChange={(e) => setVoidReason(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" color="secondary" disabled={voidSubmitting} onClick={() => setVoidTarget(null)} sx={{ flex: 1 }}>
            Back
          </Button>
          <Button
            variant="contained"
            disabled={voidSubmitting || !voidReason.trim()}
            onClick={submitVoidBill}
            startIcon={voidSubmitting ? <CircularProgress size={15} color="inherit" /> : <CancelRoundedIcon />}
            sx={{
              flex: 1,
              background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 100%)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {voidSubmitting ? 'Cancelling…' : 'Confirm Cancellation'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Cancel E-Invoice Dialog (2026-08-23) — reason mandatory, Super Admin only (reverses a
          filed GST record). Only reachable within NIC's 24h window; the server rejects it past
          that and the reason must be to file a Credit Note on the GST portal instead. ── */}
      <Dialog
        open={Boolean(einvoiceCancelTarget) && !einvoiceGateAction}
        onClose={() => { if (einvoiceCancelSubmitting) return; setEinvoiceCancelTarget(null); }}
        maxWidth="xs"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <Box sx={{ px: 3, py: 2.25, background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)', display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ width: 38, height: 38, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,0.14)' }}>
            <HighlightOffRoundedIcon sx={{ color: '#fff', fontSize: 20 }} />
          </Box>
          <Box>
            <Typography variant="h4" sx={{ color: '#fff', fontWeight: 700, lineHeight: 1.2 }}>Cancel E-Invoice</Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)' }}>
              {einvoiceCancelTarget?.reservationId} · IRN {einvoiceCancelTarget?.irn?.slice(0, 16)}…
            </Typography>
          </Box>
        </Box>

        <DialogContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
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
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: 2.5, gap: 1 }}>
          <Button variant="outlined" color="secondary" disabled={einvoiceCancelSubmitting} onClick={() => setEinvoiceCancelTarget(null)} sx={{ flex: 1 }}>
            Back
          </Button>
          <Button
            variant="contained"
            disabled={einvoiceCancelSubmitting || !einvoiceCancelReason.trim()}
            onClick={submitCancelEinvoice}
            startIcon={einvoiceCancelSubmitting ? <CircularProgress size={15} color="inherit" /> : <HighlightOffRoundedIcon />}
            sx={{
              flex: 1,
              background: 'linear-gradient(135deg, #991b1b 0%, #DC2626 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #7f1d1d 0%, #b91c1c 100%)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {einvoiceCancelSubmitting ? 'Cancelling…' : 'Confirm Cancellation'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Post-Print Bill Lockdown — Operation Menu (2026-09-11, agent.md) — Company-Admin-only
          consolidation of Cancel Bill / Generate-Cancel E-Invoice once a bill's Final Bill has
          been printed; one shared Menu instance, keyed by `opsMenuRow`. */}
      <Menu
        anchorEl={opsMenuAnchorEl}
        open={Boolean(opsMenuAnchorEl)}
        onClose={closeOpsMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {opsMenuRow && canCancelBill && opsMenuRow.einvoiceStatus !== 'generated' && (
          <MenuItem onClick={() => { const row = opsMenuRow; closeOpsMenu(); openVoidDialog(row); }}>
            <CancelRoundedIcon sx={{ fontSize: 16, mr: 1, color: '#DC2626' }} /> Cancel Bill
          </MenuItem>
        )}
        {opsMenuRow && printConfig?.einvoiceEnabled && opsMenuRow.gstinUin && opsMenuRow.einvoiceStatus === 'none' && canGenerateEinvoice && (
          <MenuItem disabled={einvoiceGeneratingId === opsMenuRow.id}
            onClick={() => { const row = opsMenuRow; closeOpsMenu(); handleGenerateEinvoice(row); }}>
            <ReceiptLongRoundedIcon sx={{ fontSize: 16, mr: 1, color: '#7C3AED' }} /> Generate E-Invoice
          </MenuItem>
        )}
        {opsMenuRow && printConfig?.einvoiceEnabled && opsMenuRow.gstinUin && opsMenuRow.einvoiceStatus === 'generated' && canCancelEinvoice && (
          <MenuItem onClick={() => { const row = opsMenuRow; closeOpsMenu(); setEinvoiceCancelTarget(row); setEinvoiceCancelReason(''); }}>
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
    </Box>
  );
}
