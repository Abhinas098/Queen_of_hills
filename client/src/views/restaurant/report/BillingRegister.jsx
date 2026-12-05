import { useCallback, useEffect, useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HighlightOffRoundedIcon from '@mui/icons-material/HighlightOffRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DiscountsRoundedIcon from '@mui/icons-material/PercentRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import Autocomplete from '@mui/material/Autocomplete';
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
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableFooter from '@mui/material/TableFooter';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';

import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchBillingRegisterData, settleBillingEntryThunk, updateBillingRegisterEntryThunk, retagBillRoomThunk, voidBillThunk, generateEinvoiceThunk, cancelEinvoiceThunk, fetchTablesOnly } from '../../../store/slices/restaurant';
import { openSnackbar } from '../../../store/slices/snackbar';
import { fetchCheckedInBookings, fetchBookingById } from '../../../api/hotel';
import { markTransactionFinalPrinted, markTransactionBillCopyPrinted, sendBillWhatsappById, sendBillEmailById } from '../../../api/restaurant';
import useReceiptPreview from './useReceiptPreview';
import { printReceiptInBrowser, printA4ReceiptInBrowser, withAbsoluteLogo, discountTitle } from '../tables/utils';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';
import { EINVOICE_FILTER_OPTIONS, matchesEinvoiceFilter, isBarBill } from '../../../utils/einvoiceFilter';
import { getCachedEinvoiceCreds, setCachedEinvoiceCreds, clearCachedEinvoiceCreds } from '../../../utils/einvoiceGate';
import EinvoiceCredentialGateDialog from '../../../ui-component/EinvoiceCredentialGateDialog';
import EditLogDialog from '../../../ui-component/EditLogDialog';
import EditBillDiscount from './EditBillDiscount';
import { discountState, emptyDiscountForm } from './billDiscountForm';
import useAuth from '../../../hooks/useAuth';
import GstinField from '../../../ui-component/GstinField';
import { normalizeRole, hasPermission } from '../../../utils/accessControl';

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function fmtTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
// Bill Date edit (2026-08-12) — YYYY-MM-DD in the browser's local calendar day, for pre-filling
// the date picker. Distinct from fmt()'s DD/MM/YYYY display format above. 'en-CA' is the standard
// trick for this (same convention as server/utils/businessDate.js's todayIST()).
function toLocalISODate(d) {
  return new Date(d).toLocaleDateString('en-CA');
}
// Bill Date display (2026-08-13, agent.md) — the register's "Date" column, CSV export, and
// reprint must all show the editable businessDate (falls back to paidAt-derived row.date for
// bills predating the field), so a Bill Date correction is actually visible where staff look for
// it — not just stored invisibly. businessDate is a YYYY-MM-DD string (no time-of-day), so this
// is only ever used for the DATE portion; time-of-day fields (fmtTime) still read the real
// timestamp and are untouched by this.
function billDateOf(row) {
  return row.businessDate ? `${row.businessDate}T00:00:00` : row.date;
}
function rupee(n) {
  if (!n || n === 0) return '—';
  return `₹${Math.round(Number(n))}`;
}

// "Not Applicable" Hotel Room Tag option (2026-08-12) — mirrors HotelBilling.jsx's identical
// NONE_ROOM_OPTION (built 2026-08-11 for the Hotel side's own walk-in room tag), lets staff
// explicitly untag a bill mistakenly posted/tagged to a room, not just move it to a different one.
const NONE_ROOM_OPTION = { _id: '__NONE__', room: null, guestName: 'Not Applicable' };

const CUR_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: CUR_YEAR - 2022 }, (_, i) => CUR_YEAR - i);

const MONTHS = [
  { value: 1, label: 'Jan' }, { value: 2, label: 'Feb' }, { value: 3, label: 'Mar' },
  { value: 4, label: 'Apr' }, { value: 5, label: 'May' }, { value: 6, label: 'Jun' },
  { value: 7, label: 'Jul' }, { value: 8, label: 'Aug' }, { value: 9, label: 'Sep' },
  { value: 10, label: 'Oct' }, { value: 11, label: 'Nov' }, { value: 12, label: 'Dec' },
];

const SELECT_SX = {
  borderRadius: 2,
  fontSize: 13,
  height: 40,
  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(148,163,184,0.3)' },
};

const PAYMENT_MODES = [
  { value: 'all',    label: 'All',       color: '#6366f1', bg: 'rgba(99,102,241,0.12)'  },
  { value: 'cash',   label: 'Cash',      color: '#16A34A', bg: 'rgba(22,163,74,0.12)'   },
  { value: 'card',   label: 'Card',      color: '#2563EB', bg: 'rgba(37,99,235,0.12)'   },
  { value: 'upi',    label: 'UPI',       color: '#7C3AED', bg: 'rgba(124,58,237,0.12)'  },
  { value: 'online', label: 'Online',    color: '#0891B2', bg: 'rgba(8,145,178,0.12)'   },
  { value: 'check',  label: 'Cheque',    color: '#0891B2', bg: 'rgba(8,145,178,0.12)'   },
  { value: 'banktransfer', label: 'Bank Transfer', color: '#0EA5E9', bg: 'rgba(14,165,233,0.12)' },
  { value: 'split',  label: 'Split',     color: '#64748b', bg: 'rgba(100,116,139,0.12)' },
  { value: 'btc',    label: 'BTC',       color: '#F7931A', bg: 'rgba(247,147,26,0.12)'  },
  { value: 'room',   label: 'Guest A/c', color: '#1565c0', bg: 'rgba(21,101,192,0.12)'  },
];

// Common UPI apps for the optional "Payment App" picker (2026-07-16) — quick-pick list only.
const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

const PM_COLOR = {
  cash:   { color: '#16A34A', bg: '#F0FDF4', border: '#BBF7D0' },
  card:   { color: '#2563EB', bg: '#EFF6FF', border: '#BFDBFE' },
  upi:    { color: '#7C3AED', bg: '#F5F3FF', border: '#DDD6FE' },
  wallet: { color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' },
  check:  { color: '#0891B2', bg: '#ECFEFF', border: '#A5F3FC' },
  banktransfer: { color: '#0EA5E9', bg: '#F0F9FF', border: '#BAE6FD' },
  split:  { color: '#64748B', bg: '#F8FAFC', border: '#E2E8F0' },
  btc:    { color: '#F7931A', bg: '#FFF7ED', border: '#FFEDD5' },
  room:   { color: '#1565c0', bg: '#EFF6FF', border: '#BFDBFE' },
  'white-bill': { color: '#0891B2', bg: '#ECFEFF', border: '#A5F3FC' },
  // Untagged-but-still-pending (2026-10-31, agent.md) — a bill untagged from a room via Guest
  // Account keeps paymentMethod:'room' in the DB (origin marker, same convention as every other
  // "was room-posted" field elsewhere), but once hotelRoomNumber is gone it's no longer actually
  // tied to a room — showing "ROOM"/"Room Post" for it looks like it's still waiting on a room
  // that no longer exists. Displayed as plain "DUE" instead wherever paymentMethod==='room' AND
  // hotelRoomNumber is empty.
  due:    { color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' },
};

function tableDisplayName(row) {
  const primary = row.tableName || row.tableCode || '—';
  if (!row.mergedTableNames || !row.mergedTableNames.length) return primary;
  return [primary, ...row.mergedTableNames].filter(Boolean).join('+');
}

// Payment mode label for the Settlement column (Sinclairs point 44) — "Cash", "UPI", "Card",
// "BTC", "Bank Transfer", "Split: Cash + UPI"... Absent (empty string) when the row has no method.
const PM_TEXT = {
  cash: 'Cash', card: 'Card', upi: 'UPI', wallet: 'Wallet', btc: 'BTC', room: 'Post to Room',
  banktransfer: 'Bank Transfer', hoadvance: 'HO Advance', check: 'Cheque', cheque: 'Cheque',
  onaccount: 'On Account',
};
function paymentModeText(row) {
  const m = row.paymentMethod;
  if (!m) return '';
  // Printed-but-unpaid bill (provisional row): no payment mode yet — the Pending chip already says it.
  if (row.isProvisional) return '';
  if (m === 'split' && Array.isArray(row.splitPayments) && row.splitPayments.length) {
    return `Split: ${row.splitPayments.map((p) => PM_TEXT[p.method] || p.method).filter(Boolean).join(' + ')}`;
  }
  // Untagged-but-still-pending (2026-10-31, agent.md) — same reasoning as the Bill No/Mode
  // column's isUntaggedDue flag: paymentMethod stays "room" forever as an origin marker even once
  // Untag has cleared hotelRoomNumber, so "Post to Room" here would misleadingly describe a room
  // link that no longer exists.
  if (m === 'room' && !row.hotelRoomNumber) return 'Due';
  return PM_TEXT[m] || (typeof m === 'string' ? m.charAt(0).toUpperCase() + m.slice(1) : '');
}

// Non-cash payment detail line for the register row (2026-07-17) — Card No./UTR, UPI Txn/App, or
// Bank Name/UTR, shown only when at least one sub-field is actually present (agent.md §8: absent,
// not zeroed). Also checks each split-payment leg, since a split bill's card/UPI leg carries its
// own detail fields (see HotelWalkInServicesDialog's per-leg pattern this mirrors).
function paymentDetailText(row) {
  const legLine = (method, details) => {
    if (method === 'card' && (details?.cardNo || details?.utrId))
      return [details.cardNo && `Card: ${details.cardNo}`, details.utrId && `UTR: ${details.utrId}`].filter(Boolean).join(' · ');
    if (method === 'upi' && (details?.transactionId || details?.app))
      return [details.app, details.transactionId && `Txn: ${details.transactionId}`].filter(Boolean).join(' · ');
    if (method === 'banktransfer' && (details?.bankName || details?.utrId))
      return [details.bankName, details.utrId && `UTR: ${details.utrId}`].filter(Boolean).join(' · ');
    return '';
  };
  if (row.paymentMethod === 'split' && Array.isArray(row.splitPayments)) {
    return row.splitPayments
      .map((sp) => legLine(sp.method, sp.method === 'card' ? { cardNo: sp.cardNo, utrId: sp.cardUtrId }
        : sp.method === 'upi' ? { transactionId: sp.upiTransactionId, app: sp.upiApp }
        : { bankName: sp.bankName, utrId: sp.utrId }))
      .filter(Boolean)
      .join(' | ');
  }
  const details = row.paymentMethod === 'card' ? row.cardDetails
    : row.paymentMethod === 'upi' ? row.upiDetails
    : row.paymentMethod === 'banktransfer' ? row.bankTransferDetails
    : null;
  return legLine(row.paymentMethod, details);
}

// Exported (2026-08-20) so the Consolidated Billing Report (Hotel MIS) can reuse the exact same
// receipt-shape mapping for restaurant rows instead of re-deriving it a second time.
// printConfig (2026-09-22 fix) — buildThermalReceiptHtml/buildA4PageHtml (tables/utils.js) read
// reviewQrEnabled/reviewQrImage/hideHsnOnBillEnabled/kotShortNameEnabled as TOP-LEVEL config keys,
// not nested under `restaurant` — every call site here used to only pass `restaurant:
// withAbsoluteLogo(printConfig)`, so these toggles silently never took effect on any reprint/
// settle/preview print from Billing Register (the live print path, BillReceiptDialog.jsx, already
// read them correctly — this was a reprint-only gap). Grepped every buildReceiptConfig call site
// (BillingRegister.jsx ×2, ConsolidatedBillingReport.jsx ×1) — all three now pass printConfig.
export function buildReceiptConfig(row, gstRegistered = false, vatRegistered = false, printConfig = null) {
  // The platform pays the GST on a Zomato / Swiggy sale: no tax rows at all on its receipt.
  if (row.taxPaidByPlatform) {
    gstRegistered = false;
    vatRegistered = false;
  }
  const now = new Date(billDateOf(row) || Date.now());
  const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = fmtTime(row.departureTime || row.date);

  const items = row.orderItems && row.orderItems.length > 0
    ? row.orderItems
    : (() => {
        const rawParticulars = row.particulars && row.particulars !== '—' ? row.particulars : '';
        return rawParticulars
          ? rawParticulars.split(',').map((name) => ({ name: name.trim(), quantity: 1, price: 0, lineTotal: 0 }))
          : [];
      })();

  // Sum of raw item lineTotals (unitPrice × qty, pre-any-discount)
  const itemsTotal = items.reduce((s, i) => s + (Number(i.lineTotal) || 0), 0);
  // storedSubtotal = postDiscSubtotal on new bills; equals raw on old bills
  const storedSubtotal = row.subtotal || 0;
  const hasItemData    = itemsTotal > 0;
  const displaySubtotal = hasItemData ? itemsTotal : storedSubtotal;
  // Implied discount from the gap between raw items and stored subtotal
  const impliedDiscount = hasItemData ? Math.max(0, +(itemsTotal - storedSubtotal).toFixed(2)) : 0;
  // Fall back to row.discountAmount for old bills where storedSubtotal was raw (gap = 0)
  const displayDiscount = Math.max(impliedDiscount, row.discountAmount || 0);

  const scPct = row.serviceCharge > 0 && storedSubtotal > 0
    ? Math.round(row.serviceCharge / storedSubtotal * 1000) / 10  // 1-decimal %
    : 0;

  const grandTotalRounded = Math.round(row.amount || 0);
  const roundOff = +(grandTotalRounded - (row.amount || 0)).toFixed(2);
  // billingState/billingStateCode/billingPincode (2026-09-01, agent.md) — row already carries
  // these (getBillingRegister in reportController.js), but this reprint path dropped them and
  // hardcoded billingAddress to '', so a reprinted bill lost company details a first print had.
  const companyBillDetails = row.companyName && row.companyName !== '—'
    ? {
        enabled: true,
        companyName: row.companyName,
        gstin: row.gstin || '',
        billingAddress: row.billingAddress || '',
        billingState: row.billingState || '',
        billingStateCode: row.billingStateCode || '',
        billingPincode: row.billingPincode || '',
      }
    : null;

  // Room-service Bar item (agent.md 2026-09-10) — orderType stays "room-service", never "bar"
  // (single-value enum); roomServiceBillMode carries the staff's actual Dine/Bar pick.
  const isBarPrint = row.orderType === 'bar' || (row.orderType === 'room-service' && row.roomServiceBillMode === 'bar');

  return {
    tableName:         tableDisplayName(row),
    orderNoLabel:      row.orderNo || '',
    receiptLabel:      row.billNo || '',
    dateStr,
    timeStr,
    items,
    subtotal:          displaySubtotal,
    taxAmount:         row.taxAmount       || 0,
    taxLabel:          isBarPrint ? 'VAT' : 'GST',
    ...(gstRegistered && !isBarPrint && { cgstAmount: (row.taxAmount || 0) / 2, sgstAmount: (row.taxAmount || 0) / 2 }),
    ...(vatRegistered && !gstRegistered && { vatAmount: row.taxAmount || 0 }),
    gstRegistered,
    discountAmount:    displayDiscount,
    discountLabel:     discountTitle({ occasion: row.specialOfferOccasion, discountType: row.discountType }),
    serviceChargeAmt:  row.serviceCharge   || 0,
    scPct,
    grandTotal:        row.amount          || 0,
    grandTotalRounded,
    roundOff,
    // White Bill rows (2026-10-01) — reprint with the same White Bill layout the original print
    // used (WHITE BILL title/stamp, item rates against 0.00, no totals), not a "PAYMENT RECEIPT /
    // PAID" bill. Only isWhiteBill rows; NC/normal rows keep the existing values.
    ...(row.isWhiteBill ? { whiteBill: true, whiteBillShowRate: true } : {}),
    isPaid:            row.isWhiteBill ? false : row.settlementPending === 0,
    receiptType:       row.isWhiteBill ? 'bill' : (row.settlementPending > 0 ? 'due' : 'paid'),
    paymentMethod:     row.paymentMethod   || 'Cash',
    splitPayments:     row.splitPayments   || [],
    bankTransferDetails: row.bankTransferDetails || null,
    upiDetails:        row.upiDetails      || null,
    cardDetails:        row.cardDetails     || null,
    customerName:      row.custName        || '',
    customerPhone:     row.customerPhone   || '',
    companyBillDetails,
    mergedTableNames:  row.mergedTableNames || [],
    waiterName:        row.waiterName || '',
    pax:               row.pax || 0,
    // GST E-Invoice (2026-08-23) — only rendered on the A4 print template (buildA4PageHtml);
    // null/absent for a bill with no e-invoice or a cancelled one, per agent.md §8.
    einvoice: row.einvoiceStatus === 'generated'
      ? { irn: row.irn, ackNo: row.einvoiceAckNo, ackDate: row.einvoiceAckDate, qrImage: row.einvoiceQrImage }
      : null,
    hideHsnOnBillEnabled: !!(printConfig?.hideHsnOnBillEnabled),
    kotShortNameEnabled: !!(printConfig?.kotShortNameEnabled),
    reviewQrEnabled: !!(printConfig?.reviewQrEnabled),
    reviewQrImage: withAbsoluteLogo(printConfig)?.reviewQrImage || '',
    // Original/Duplicate Bill Watermark (2026-11-29, Tenant.billCopyMarkEnabled) — never on a White
    // Bill reprint (row.isWhiteBill has no PosTransaction/billCopyPrinted at all, agent.md §8).
    ...(printConfig?.billCopyMarkEnabled && !row.isWhiteBill
      ? { billCopyLabel: row.billCopyPrinted ? 'DUPLICATE' : 'ORIGINAL' }
      : {}),
  };
}

// Excel export (2026-08-22, replaced a raw CSV download — see EXPORT_COLUMNS below for why).
// columns/rows shape matches utils/reportExport.js's exportReportToExcel exactly, same convention
// every hotel report already uses.
const EXPORT_COLUMNS = [
  { key: 'sno',               header: 'S.No',               align: 'center', width: 6  },
  { key: 'billNo',            header: 'Bill No',            align: 'left',   width: 18 },
  { key: 'date',               header: 'Date',                align: 'center', width: 12 },
  { key: 'table',              header: 'Table',              align: 'left',   width: 10 },
  { key: 'room',               header: 'Room',                align: 'left',   width: 10 },
  { key: 'arrival',            header: 'Arrival',            align: 'center', width: 10 },
  { key: 'departure',          header: 'Departure',          align: 'center', width: 10 },
  { key: 'pax',                header: 'Pax',                 align: 'center', width: 6  },
  { key: 'particulars',        header: 'Particulars',        align: 'left',   width: 18 },
  { key: 'phone',              header: 'Phone',               align: 'left',   width: 14 },
  { key: 'company',            header: 'Company',            align: 'left',   width: 16 },
  { key: 'amount',             header: 'Amount',              align: 'right',  width: 11 },
  { key: 'subtotal',           header: 'Subtotal',           align: 'right',  width: 11 },
  { key: 'tax',                header: 'Tax',                  align: 'right',  width: 9  },
  { key: 'discount',           header: 'Discount',           align: 'right',  width: 10 },
  { key: 'serviceCharge',      header: 'Service Charge',     align: 'right',  width: 13 },
  { key: 'cash',               header: 'Cash',                align: 'right',  width: 9  },
  { key: 'card',               header: 'Card',                align: 'right',  width: 9  },
  { key: 'upi',                header: 'UPI',                 align: 'right',  width: 9  },
  { key: 'hoAdvance',          header: 'HO Advance',         align: 'right',  width: 12 },
  { key: 'settlementPending',  header: 'Settlement Pending', align: 'right',  width: 16 },
  { key: 'paymentMethod',      header: 'Payment Method',     align: 'left',   width: 14 },
  { key: 'paymentDetails',     header: 'Payment Details',    align: 'left',   width: 24 },
  { key: 'receivedBy',         header: 'Received By',        align: 'left',   width: 14 },
];

function buildExportRows(selectedRows) {
  return selectedRows.map((row, i) => ({
    sno: i + 1,
    billNo: row.billNo,
    date: fmt(billDateOf(row)),
    table: row.tableName || row.tableCode,
    room: row.hotelRoomNumber ? `Room ${row.hotelRoomNumber}` : '',
    arrival: fmtTime(row.arrivalTime),
    departure: fmtTime(row.departureTime),
    pax: row.pax,
    // "Particulars" shows the guest name here, matching the on-screen table's Particulars
    // column (which displays row.custName, not the item-name list) — kept consistent so the
    // export never disagrees with what's visible on screen.
    particulars: row.custName,
    // Kept as a STRING, never Number(...) — a real .xlsx (unlike a raw CSV, which has no per-cell
    // type metadata and made Excel's importer guess "number" then render it in scientific
    // notation, e.g. "9.09E+09") stores exactly the JS type it's given, so a string phone number
    // displays as plain digits with no conversion.
    phone: row.customerPhone || '',
    company: row.companyName,
    amount: Math.round(row.amount),
    subtotal: row.subtotal.toFixed(2),
    tax: row.taxAmount.toFixed(2),
    discount: row.discountAmount.toFixed(2),
    serviceCharge: row.serviceCharge.toFixed(2),
    cash: Math.round(row.cash),
    card: Math.round(row.card),
    upi: Math.round(row.upi),
    hoAdvance: Math.round(row.hoAdvance),
    settlementPending: Math.round(row.settlementPending),
    paymentMethod: row.isProvisional ? 'PENDING' : row.paymentMethod.toUpperCase(),
    paymentDetails: paymentDetailText(row),
    receivedBy: row.receivedBy || '',
  }));
}

function buildExportTotals(selectedRows) {
  const sum = (key) => selectedRows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
  return {
    company: 'TOTAL',
    amount: Math.round(sum('amount')),
    subtotal: sum('subtotal').toFixed(2),
    tax: sum('taxAmount').toFixed(2),
    discount: sum('discountAmount').toFixed(2),
    serviceCharge: sum('serviceCharge').toFixed(2),
    cash: Math.round(sum('cash')),
    card: Math.round(sum('card')),
    upi: Math.round(sum('upi')),
    hoAdvance: Math.round(sum('hoAdvance')),
    settlementPending: Math.round(sum('settlementPending')),
  };
}

// Defaults the date filter to today (2026-09-16, agent.md) — an empty dateFrom/dateTo used to
// mean "All", so every first open of this register queried the tenant's ENTIRE transaction
// history (unbounded PosTransaction.find + double populate), taking 10+ seconds on a tenant with
// real history. Mirrors DailySalesReport.jsx's existing todayIso() — staff can still widen the
// range manually via the date filters below.
function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

// Merges a Post-to-Room bill's own editLog with its linked booking's editLog (2026-11-03, user
// request — "we need each and every activity record in edit logs") — same reasoning/pattern as
// HotelBilling.jsx's own mergeBillEditLog. `row.bookingEditLog` is attached server-side
// (getBillingRegister, reportController.js), not populated onto `hotelBookingId` in place.
function mergeBillEditLog(row) {
  const billEntries    = Array.isArray(row?.editLog) ? row.editLog : [];
  const bookingEntries = Array.isArray(row?.bookingEditLog) ? row.bookingEditLog : [];
  return [...billEntries, ...bookingEntries].sort((a, b) => new Date(a.at) - new Date(b.at));
}

// Event Report / BTC Report (2026-11-19, agent.md) — both are this exact register with one filter
// permanently pinned, same "parameterize, don't duplicate" precedent CategorySaleReport.jsx already
// uses for Beverage/Food/Bakery/Bar Sale (brain.md §12.4). `fixedPaymentMethod`/`fixedIsEvent` pin
// the server-side filter and hide the now-redundant picker; `pageTitle`/`pageTag`/`pageIcon` only
// change the header text — every prop is optional and undefined-by-default, so the real
// `/report/billing-register` route (no props) renders and behaves exactly as before.
export default function BillingRegister({ fixedPaymentMethod = '', fixedIsEvent = false, pageTitle = 'Billing Register', pageTag = 'SETTLED INVOICES', pageIcon = null } = {}) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { billingRows: allRows, billingLoading: loading, billingError: error, tables } = useSelector((s) => s.restaurant);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), not the browser's local/UTC clock. Preferred
  // over this file's own todayIso() (IST-correct but still reads the client machine's clock).
  const businessDateToday = useSelector((s) => s.businessDate.date);
  const { user, printConfig, refreshUser, modules } = useAuth();
  const gstRegistered  = !!(printConfig?.gstRegistered);
  const vatRegistered  = !!(printConfig?.vatRegistered);
  const hasHotelModule = Array.isArray(modules) && modules.includes('hotel');
  // Edit action (guest/company/payment-method correction) is SUPER_ADMIN + MANAGER only —
  // mirrors the server route guard on PATCH /pos/transactions/:id/edit-info.
  // Role aliasing ('super-admin' / 'admin' all mean super admin) mirrors hasPermission() above —
  // the tenant's default admin role is stored as "super-admin" (see tenantModel.js defaultUser.role),
  // so a plain 'super admin' string match misses it.
  const normalizedUserRole = normalizeRole(user?.role);
  // Post-Print Bill Lockdown (2026-09-11, agent.md) — "Company Admin" tier, excludes manager
  // (unlike canEditBilling below) — used to gate the Operation Menu once a bill is printed.
  const isSuperAdmin = ['super admin', 'super-admin', 'admin'].includes(normalizedUserRole);
  const canEditBilling = ['super admin', 'super-admin', 'admin', 'manager'].includes(normalizedUserRole);
  // Super Admin switch; the server checks it too.
  const discountEditEnabled = Boolean(printConfig?.billDiscountEditEnabled);
  // Cancel/Void Bill — Security Access points 3/5 (agent.md, 2026-08-28). Matches the server's
  // "bill-cancel-access" permission (posRoutes.js's void route): Super Admin always passes via
  // hasPermission()'s built-in bypass, any other role needs the permission explicitly granted from
  // the Access Control admin page, or the icon would 403.
  const canVoidBilling = hasPermission(user, 'bill-cancel-access');
  // GST E-Invoice — Generate is gated on the 'e-invoice' Access Control key (Super Admin always
  // passes; other roles need the toggle enabled from the Access Control page).
  // Cancel stays Super-Admin-only (reverses a filed govt record — not configurable).
  const canGenerateEinvoice = hasPermission(user, 'e-invoice');
  const canCancelEinvoice   = canVoidBilling;

  // HO Advance (2026-08-08, simplified 2026-08-10) — plain payment method tag only, same as
  // Cash/Card/UPI. The pre-funded balance/Top-Up mechanism this used to require was removed —
  // this Billing Register's "HO Advance" column just totals whichever bills staff tagged that
  // way, with no account balance behind it to check or top up.

  const [selected, setSelected]       = useState(new Set());
  const [previewRow, setPreviewRow]   = useState(null);
  // Reprint format choice — always defaults to thermal on open (2026-07-14); A4 is a plain
  // browser popup print, same convention as BillReceiptDialog.jsx's printMode toggle.
  const [printMode, setPrintMode]     = useState('thermal');
  const [page, setPage]               = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exporting, setExporting]     = useState(false);
  const [settleRow, setSettleRow]     = useState(null);
  // No default method (2026-09-26 fix) — staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [settleMethod, setSettleMethod] = useState('');
  // Payment Date (2026-10-22, agent.md) — staff-confirmed date this BTC/room-posted bill was
  // actually collected, defaulting to today. Mirrors the Hotel equivalent settle dialogs'
  // identical field (SettlementPending.jsx/HotelBilling.jsx). Reset per setSettleRow call below.
  const [settlePaymentDate, setSettlePaymentDate] = useState(() => businessDateToday || todayIso());
  const [settling, setSettling]       = useState(false);
  const [chequeNo, setChequeNo]       = useState('');
  const [chequeDate, setChequeDate]   = useState('');
  const [bankName, setBankName]       = useState('');
  const [chequeSaved, setChequeSaved] = useState(false);
  // UPI / Card reference details at settle time (2026-07-31 fix, brain.md §8.33) — optional,
  // unlike Cheque above, matching the checkout/edit-dialog convention (no "saved" confirm step
  // needed since there's no required field to gate on).
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [upiApp, setUpiApp]                     = useState('');
  const [cardNo, setCardNo]                     = useState('');
  const [cardUtrId, setCardUtrId]               = useState('');
  // Bank Transfer reference details at settle time — required, same convention as Cheque above
  // (a BTC/room-posted bill re-settled via bank transfer had no way to record this before).
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId, setBankTransferUtrId]       = useState('');
  // Split Payment as a re-settlement option (2026-08-08) — settle a pending bill across multiple
  // methods at once instead of one. Not offered for a split bill's own room-posted leg (server
  // rejects it too, posController.settleTransaction) — that stays single-method only.
  const [isSplitSettle, setIsSplitSettle] = useState(false);
  const [splitSettleLegs, setSplitSettleLegs] = useState([
    { method: 'cash', amount: '' },
    { method: 'card', amount: '' },
  ]);

  // Edit Bill Details dialog (guest / company / payment method correction)
  const [editRow,    setEditRow]    = useState(null);
  const [editForm,   setEditForm]   = useState({ custName: '', customerPhone: '', companyName: '', gstin: '', billingAddress: '', billingState: '', billingStateCode: '', billingPincode: '', paymentMethod: 'cash', businessDate: '' });
  const [editSaving, setEditSaving] = useState(false);
  const [editDiscount, setEditDiscount] = useState(() => emptyDiscountForm(null));
  // Bill Date change reason (2026-08-13, agent.md) — mandatory only when businessDate is actually
  // being changed from what it was when the dialog opened, mirrors Cancel/Void Bill's reason gate.
  const [editOriginalBusinessDate, setEditOriginalBusinessDate] = useState('');
  const [editBusinessDateReason,   setEditBusinessDateReason]   = useState('');
  const [editChequeNo, setEditChequeNo]     = useState('');
  const [editChequeDate, setEditChequeDate] = useState('');
  const [editBankName, setEditBankName]     = useState('');
  const [editBankTransferBankName, setEditBankTransferBankName] = useState('');
  const [editBankTransferUtrId, setEditBankTransferUtrId]       = useState('');
  // UPI / Card detail capture (2026-07-16) — optional, unlike Cheque/Bank Transfer above.
  const [editUpiTransactionId, setEditUpiTransactionId] = useState('');
  const [editUpiApp, setEditUpiApp]                     = useState('');
  const [editCardNo, setEditCardNo]                     = useState('');
  const [editCardUtrId, setEditCardUtrId]               = useState('');
  // Split Payment as a correction option (2026-08-08) — BTC/HO Advance added as legs 2026-08-13
  // (no Cheque leg — its required-field shape doesn't fit a repeatable list). Per-leg bank/UPI/
  // card reference details (2026-08-13) — each leg object now carries its own detail fields,
  // mirroring PosTransaction's splitPayments schema.
  const emptyEditSplitLeg = (method) => ({ method, amount: '', bankName: '', utrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '' });
  const [isEditSplit, setIsEditSplit] = useState(false);
  const [editSplitLegs, setEditSplitLegs] = useState([
    emptyEditSplitLeg('cash'),
    emptyEditSplitLeg('card'),
  ]);
  const updateEditSplitLeg = (idx, field, value) =>
    setEditSplitLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));

  // "Change Room" (2026-07-10) — fixes a bill mistakenly posted/tagged to the wrong hotel room.
  // Separate state from the rest of the edit form since it hits its own endpoint
  // (retagBillRoomThunk), not updateBillingRegisterEntryThunk.
  const [editHotelBookings, setEditHotelBookings] = useState([]);
  const [editRoomLoading,   setEditRoomLoading]   = useState(false);
  const [editSelectedRoom,  setEditSelectedRoom]  = useState(null);

  // Post-Print Bill Lockdown (2026-09-11, agent.md) — once a bill's Final Bill is printed, Cancel
  // Bill / Generate-Cancel E-Invoice collapse into a single "Operation Menu" visible to Company
  // Admin only. One shared anchor/row state, same convention as this file's other row dialogs.
  const [opsMenuAnchorEl, setOpsMenuAnchorEl] = useState(null);
  const [opsMenuRow,      setOpsMenuRow]      = useState(null);
  const closeOpsMenu = () => { setOpsMenuAnchorEl(null); setOpsMenuRow(null); };

  // Send bill via WhatsApp / Email
  const [waBillSendingId,  setWaBillSendingId]  = useState(null);
  const [emailBillRow,     setEmailBillRow]     = useState(null);
  const [emailBillInput,   setEmailBillInput]   = useState('');
  const [emailBillSending, setEmailBillSending] = useState(false);

  // Cancel/Void Bill (2026-08-09) — separate dialog/state from the Edit dialog above, since a
  // voided bill's row disappears from this register on the next load() (server excludes
  // status:'void', same as every other billing/report query — see posController.voidTransaction).
  const [voidRow, setVoidRow]             = useState(null);
  const [logRow, setLogRow]               = useState(null);
  const [voidReason, setVoidReason]       = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);

  // HO Advance added 2026-08-13, agent.md — now a plain payment tag ([[project_hoadvance_simplified]]),
  // safe to offer as a whole-bill correction target same as Cash/Card. Whole-bill "room" still
  // excluded (would leave hotelBookingId inconsistent — use "Change Room" for that instead).
  // Whole-bill "btc" is now ALSO offered (2026-08-13, agent.md, explicit request, reversing the
  // prior exclusion) — selecting it means "this was never actually collected"; Restaurant has no
  // separate settlement-status field, so setting paymentMethod to 'btc' is itself what flips the
  // bill back to pending in every report (reportController.js's settlementPending is purely
  // paymentMethod==='btc'-driven).
  const EDITABLE_PM = ['cash', 'card', 'upi', 'wallet', 'check', 'banktransfer', 'hoadvance', 'btc'];

  const openEditDialog = (row) => {
    setEditRow(row);
    setEditForm({
      custName:       row.custName       || '',
      customerPhone:  row.customerPhone  || '',
      companyName:    row.companyName    || '',
      gstin:          row.gstin          || '',
      billingAddress: row.billingAddress || '',
      // GST auto-lookup fields (2026-08-23 — added to this dialog; existed on PosTransaction/
      // updateTransactionInfo already, just never exposed here) — required for e-invoice.
      billingState:      row.billingState      || '',
      billingStateCode:  row.billingStateCode  || '',
      billingPincode:    row.billingPincode    || '',
      // Bug fix (2026-08-13, agent.md) — used to silently fall back to 'cash' whenever the real
      // current method (e.g. 'btc'/'room'/'split') wasn't representable, which highlighted Cash
      // as if it were already selected — misleading, since hitting Save untouched would silently
      // turn the bill into "Cash". Falls back to '' (no selection) instead, forcing a deliberate
      // choice.
      paymentMethod: EDITABLE_PM.includes(row.paymentMethod) ? row.paymentMethod : '',
      // Falls back to a paidAt-derived local date for records predating businessDate — never
      // blank, since the server rejects an empty businessDate in the save payload (agent.md §8).
      businessDate: row.businessDate || (row.date ? toLocalISODate(row.date) : ''),
    });
    setEditOriginalBusinessDate(row.businessDate || (row.date ? toLocalISODate(row.date) : ''));
    setEditDiscount(emptyDiscountForm(row));
    setEditBusinessDateReason('');
    setEditChequeNo(row.chequeDetails?.chequeNo || '');
    setEditChequeDate(row.chequeDetails?.chequeDate ? String(row.chequeDetails.chequeDate).slice(0, 10) : '');
    setEditBankName(row.chequeDetails?.bankName || '');
    setEditBankTransferBankName(row.bankTransferDetails?.bankName || '');
    setEditBankTransferUtrId(row.bankTransferDetails?.utrId || '');
    setEditUpiTransactionId(row.upiDetails?.transactionId || '');
    setEditUpiApp(row.upiDetails?.app || '');
    setEditCardNo(row.cardDetails?.cardNo || '');
    setEditCardUtrId(row.cardDetails?.utrId || '');
    setIsEditSplit(false);
    setEditSplitLegs([emptyEditSplitLeg('cash'), emptyEditSplitLeg('card')]);
    // Seed the Autocomplete with the room this bill is currently tagged to, if any — a plain
    // display object, not a real fetched booking, until staff actually picks a new one.
    setEditSelectedRoom(row.hotelRoomNumber
      ? { _id: row.hotelBookingId, room: { roomNumber: row.hotelRoomNumber }, guestName: row.hotelGuestName || row.custName || '' }
      : NONE_ROOM_OPTION);
    setEditHotelBookings([NONE_ROOM_OPTION]);
    if (hasHotelModule) {
      setEditRoomLoading(true);
      fetchCheckedInBookings()
        .then((bookings) => setEditHotelBookings([NONE_ROOM_OPTION, ...bookings]))
        .catch(() => setEditHotelBookings([NONE_ROOM_OPTION]))
        .finally(() => setEditRoomLoading(false));
    }
  };

  const closeEditDialog = () => { if (!editSaving) setEditRow(null); };

  // Edit Remark popup (2026-11-24, user request) — whenever Save would actually change something,
  // a popup asks "what was changed and why" first (mandatory); doEditSave below is the original
  // save logic, now fed the typed remark. A save with nothing changed skips the popup entirely.
  const [editRemarkOpen, setEditRemarkOpen] = useState(false);
  const [editRemark,     setEditRemark]     = useState('');
  const [settleRemarkOpen, setSettleRemarkOpen] = useState(false);
  const closeRemarkPopup = () => { setEditRemarkOpen(false); setSettleRemarkOpen(false); };

  // True when the payment METHOD stays the same but its details were edited (2026-11-25) — without
  // this, corrected split legs or UPI/Card/Bank/Cheque references were never sent to the server.
  const paymentDetailsChanged = () => {
    const effective = isEditSplit ? 'split' : editForm.paymentMethod;
    if (!editRow || effective !== editRow.paymentMethod) return false;
    const diff = (a, b) => String(a ?? '').trim() !== String(b ?? '').trim();
    // Split legs start blank and are only filled in when staff switch "Split Payment" on.
    if (effective === 'split') return isEditSplit && editSplitLegs.some((p) => (parseFloat(p.amount) || 0) > 0);
    if (effective === 'upi') return diff(editUpiTransactionId, editRow.upiDetails?.transactionId) || diff(editUpiApp, editRow.upiDetails?.app);
    if (effective === 'card') return diff(editCardNo, editRow.cardDetails?.cardNo) || diff(editCardUtrId, editRow.cardDetails?.utrId);
    if (effective === 'banktransfer') {
      return diff(editBankTransferBankName, editRow.bankTransferDetails?.bankName) || diff(editBankTransferUtrId, editRow.bankTransferDetails?.utrId);
    }
    if (effective === 'check') {
      return diff(editChequeNo, editRow.chequeDetails?.chequeNo)
        || diff(editChequeDate, String(editRow.chequeDetails?.chequeDate || '').slice(0, 10))
        || diff(editBankName, editRow.chequeDetails?.bankName);
    }
    return false;
  };

  // Remark popups need both Super Admin switches: Modified Bills Report and its popup sub-switch.
  const remarkPopupOn = !!(printConfig?.modifiedBillsReportEnabled && printConfig?.billRemarkPopupEnabled);

  const handleEditSave = () => {
    if (!editRow) return;
    const prev = (v) => String(v ?? '').trim();
    const effectivePm = isEditSplit ? 'split' : editForm.paymentMethod;
    const roomChangedNow = (editSelectedRoom?._id || '') !== (editRow.hotelBookingId || '');
    const hasChanges =
      prev(editForm.custName) !== prev(editRow.custName) ||
      prev(editForm.customerPhone) !== prev(editRow.customerPhone) ||
      prev(editForm.companyName) !== prev(editRow.companyName) ||
      prev(editForm.gstin) !== prev(editRow.gstin) ||
      prev(editForm.billingAddress) !== prev(editRow.billingAddress) ||
      prev(editForm.billingState) !== prev(editRow.billingState) ||
      prev(editForm.billingStateCode) !== prev(editRow.billingStateCode) ||
      prev(editForm.billingPincode) !== prev(editRow.billingPincode) ||
      editForm.businessDate !== editOriginalBusinessDate ||
      (discountEditEnabled && discountState(editRow, editDiscount).changed) ||
      (effectivePm !== '' && effectivePm !== editRow.paymentMethod) ||
      paymentDetailsChanged() ||
      roomChangedNow;
    if (!hasChanges || !remarkPopupOn) { doEditSave(''); return; }
    setEditRemark('');
    setEditRemarkOpen(true);
  };

  const doEditSave = async (remark) => {
    if (!editRow) return;
    setEditRemarkOpen(false);
    const effectiveEditPm = isEditSplit ? 'split' : editForm.paymentMethod;
    const pmChanged = effectiveEditPm !== editRow.paymentMethod || paymentDetailsChanged();
    // Same gate as the section itself: hidden once printed, except for the Super Admin.
    const discount = discountState(editRow, editDiscount);
    const discountChanged = discountEditEnabled && discount.changed && (!editRow.finalBillPrinted || isSuperAdmin);
    if (discountChanged) {
      const needsDetails = printConfig?.discountReasonMandatory && discount.amount > 0;
      const message = discount.problem
        || (needsDetails && (!editForm.custName.trim() || !editForm.customerPhone.trim() || !editDiscount.reason.trim())
          ? 'Guest Name, Phone Number and a Reason are required when a discount is applied'
          : '')
        || (editRow.paymentMethod === 'split' && !isEditSplit
          ? 'Enter the split payment again so it matches the new total'
          : '');
      if (message) {
        dispatch(openSnackbar({ open: true, message, severity: 'error' }));
        return;
      }
    }
    if (pmChanged && effectiveEditPm === 'check' && (!editChequeNo.trim() || !editChequeDate || !editBankName.trim())) {
      dispatch(openSnackbar({ open: true, message: 'Cheque No., Date, and Bank Name are required for cheque payment', severity: 'error' }));
      return;
    }
    if (pmChanged && effectiveEditPm === 'banktransfer' && (!editBankTransferBankName.trim() || !editBankTransferUtrId.trim())) {
      dispatch(openSnackbar({ open: true, message: 'Bank Name and UTR ID are required for bank transfer payment', severity: 'error' }));
      return;
    }
    // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
    // Transfer's always-required fields above.
    if (pmChanged && printConfig?.cardUpiDetailsMandatory && effectiveEditPm === 'card' && !editCardNo.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Card No. is required for card payment', severity: 'error' }));
      return;
    }
    if (pmChanged && printConfig?.cardUpiDetailsMandatory && effectiveEditPm === 'upi' && !editUpiTransactionId.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Transaction ID is required for UPI payment', severity: 'error' }));
      return;
    }
    // Whole-bill BTC (2026-08-13) — needs a contact to actually be collectable later, same
    // requirement as a BTC split leg just below.
    if (pmChanged && effectiveEditPm === 'btc' && !editForm.custName.trim() && !editForm.companyName.trim()) {
      dispatch(openSnackbar({ open: true, message: 'Customer Name or Company Name is required for BTC', severity: 'error' }));
      return;
    }
    if (pmChanged && effectiveEditPm === 'split') {
      const legTotal = editSplitLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
      // With a new discount the legs must match the new total.
      const billTotal = discountChanged && discount.total !== null ? discount.total : Number(editRow.amount) || 0;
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
      // BTC split leg (2026-08-13) — needs a contact to actually be collectable later; reuses the
      // bill's own Customer Name/Company Name fields (already on this form), same convention as
      // the server-side check.
      if (editSplitLegs.some((p) => p.method === 'btc') && !editForm.custName.trim() && !editForm.companyName.trim()) {
        dispatch(openSnackbar({ open: true, message: 'Customer Name or Company Name is required for the BTC split leg', severity: 'error' }));
        return;
      }
    }
    const businessDateChanged = editForm.businessDate !== editOriginalBusinessDate;
    if (businessDateChanged && !editBusinessDateReason.trim()) {
      dispatch(openSnackbar({ open: true, message: 'A reason is required when changing the Bill Date', severity: 'error' }));
      return;
    }
    setEditSaving(true);
    // Post-Print Bill Lockdown bug fix (2026-09-21, agent.md — same real bug as
    // HotelBilling.jsx's identical payload, softynex demo SLGFOM/26/062): a Manager doing a
    // Payment-Method-only correction on an already-printed bill got a 403 even though Payment
    // Method corrections are explicitly meant to stay open to Manager. Root cause: this payload
    // always included custName/companyName/gstin/etc. — unchanged, just carried over from
    // editForm's prefill — and the server's assertContentEditAllowed (finalBillLock.js) blocks on
    // ANY of those KEYS being present in the request body at all, regardless of whether the value
    // actually changed. The UI already hides these fields from Manager once finalBillPrinted (see
    // the `!editRow?.finalBillPrinted || isSuperAdmin` gate elsewhere in this dialog) — the
    // payload just never matched that same gate.
    const canEditBillContent = !editRow?.finalBillPrinted || isSuperAdmin;
    const payload = {
      ...(canEditBillContent && {
        custName:       editForm.custName,
        customerPhone:  editForm.customerPhone,
        companyName:    editForm.companyName,
        gstin:          editForm.gstin,
        billingAddress: editForm.billingAddress,
        billingState:      editForm.billingState,
        billingStateCode:  editForm.billingStateCode,
        billingPincode:    editForm.billingPincode,
      }),
      businessDate:   editForm.businessDate,
      ...(discountChanged && {
        discount: { amount: discount.amount, type: editDiscount.discountType, reason: editDiscount.reason.trim() },
      }),
      ...(remark && { editRemark: remark }),
      ...(businessDateChanged && { businessDateChangeReason: editBusinessDateReason.trim() }),
      ...(pmChanged && {
        paymentMethod: effectiveEditPm,
        ...(effectiveEditPm === 'check' && {
          chequeDetails: { chequeNo: editChequeNo.trim(), chequeDate: editChequeDate, bankName: editBankName.trim() },
        }),
        ...(effectiveEditPm === 'banktransfer' && {
          bankTransferDetails: { bankName: editBankTransferBankName.trim(), utrId: editBankTransferUtrId.trim() },
        }),
        ...(effectiveEditPm === 'upi' && {
          upiDetails: { transactionId: editUpiTransactionId.trim(), app: editUpiApp },
        }),
        ...(effectiveEditPm === 'card' && {
          cardDetails: { cardNo: editCardNo.trim(), utrId: editCardUtrId.trim() },
        }),
        ...(effectiveEditPm === 'split' && {
          splitPayments: editSplitLegs.filter((p) => (parseFloat(p.amount) || 0) > 0).map((p) => ({
            method: p.method, amount: parseFloat(p.amount) || 0,
            bankName: p.bankName || '', utrId: p.utrId || '',
            upiTransactionId: p.upiTransactionId || '', upiApp: p.upiApp || '',
            cardNo: p.cardNo || '', cardUtrId: p.cardUtrId || '',
          })),
        }),
      }),
    };
    const result = await dispatch(updateBillingRegisterEntryThunk({ txId: editRow.txId, payload }));
    if (updateBillingRegisterEntryThunk.rejected.match(result)) {
      setEditSaving(false);
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to update bill details', severity: 'error' }));
      return;
    }

    // "Change Room" — separate endpoint/thunk, only submitted when the selected room actually
    // differs from what this bill is currently tagged to. "Not Applicable" (2026-08-12, mirrors
    // HotelBilling.jsx's identical walk-in feature) explicitly untags a bill mistakenly posted/
    // tagged to a room, via clearRoom — distinct from moving it to a different room.
    const roomChanged = (editSelectedRoom?._id || '') !== (editRow.hotelBookingId || '');
    const clearingRoom = editSelectedRoom?._id === NONE_ROOM_OPTION._id;
    if (roomChanged && editSelectedRoom && !clearingRoom) {
      const roomResult = await dispatch(retagBillRoomThunk({
        txId: editRow.txId,
        hotelBookingId:  editSelectedRoom._id,
        hotelRoomNumber: editSelectedRoom.room?.roomNumber || '',
        hotelGuestName:  editSelectedRoom.guestName || '',
      }));
      if (retagBillRoomThunk.rejected.match(roomResult)) {
        setEditSaving(false);
        dispatch(openSnackbar({ open: true, message: roomResult.payload?.message || 'Failed to update room', severity: 'error' }));
        return;
      }
    } else if (roomChanged && clearingRoom && editRow.hotelBookingId) {
      const roomResult = await dispatch(retagBillRoomThunk({
        txId: editRow.txId,
        hotelBookingId:  '',
        hotelRoomNumber: '',
        hotelGuestName:  '',
        clearRoom: true,
      }));
      if (retagBillRoomThunk.rejected.match(roomResult)) {
        setEditSaving(false);
        dispatch(openSnackbar({ open: true, message: roomResult.payload?.message || 'Failed to clear room tag', severity: 'error' }));
        return;
      }
    }

    setEditSaving(false);
    dispatch(openSnackbar({ open: true, message: 'Bill details updated', severity: 'success' }));
    setEditRow(null);
    // Offer to print the updated bill. A filter can leave it out of the reloaded list.
    const reloaded = await load();
    const updated = Array.isArray(reloaded?.payload) ? reloaded.payload.find((row) => row.txId === editRow.txId) : null;
    if (updated) {
      setPrintMode('thermal');
      setPreviewRow(updated);
    }
  };

  const handleVoidBill = async () => {
    if (!voidRow?.txId || !voidReason.trim()) {
      dispatch(openSnackbar({ open: true, message: 'A reason is required to cancel this bill', severity: 'error' }));
      return;
    }
    setVoidSubmitting(true);
    const result = await dispatch(voidBillThunk({ txId: voidRow.txId, reason: voidReason.trim() }));
    setVoidSubmitting(false);
    if (voidBillThunk.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to cancel bill', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({ open: true, message: 'Bill cancelled', severity: 'success' }));
    setVoidRow(null);
    setVoidReason('');
    load();
  };

  // GST E-Invoice (2026-08-23) — only one row's button is disabled while its own call is in
  // flight, tracked by txId rather than a single boolean so other rows stay usable.
  // Credential re-entry gate (2026-09-07, extended to Cancel too) — Generate/Cancel used to be
  // single, un-confirmed clicks; a misclick on Generate had no recovery, and Cancel could be
  // fired by anyone with the role permission alone. Both now require re-entering the tenant's own
  // stored e-invoice User ID/Password first (server-verified — see
  // posController.generateEinvoice/cancelEinvoice's comment), cached client-side for 1 hour via
  // utils/einvoiceGate.js so staff aren't re-prompted on every single bill. One shared dialog/cache
  // serves both actions — `einvoiceGateAction` tags which one is pending
  // ({ kind: 'generate', row } or { kind: 'cancel', row, reason }) so the confirm handler knows
  // which thunk to actually call.
  const [einvoiceGeneratingId, setEinvoiceGeneratingId] = useState(null);
  const [einvoiceCancelRow, setEinvoiceCancelRow] = useState(null);
  const [einvoiceCancelReason, setEinvoiceCancelReason] = useState('');
  const [einvoiceCancelSubmitting, setEinvoiceCancelSubmitting] = useState(false);
  const [einvoiceGateAction, setEinvoiceGateAction] = useState(null);
  const [einvoiceGateSubmitting, setEinvoiceGateSubmitting] = useState(false);
  const [einvoiceGateError, setEinvoiceGateError] = useState('');
  const [bulkEinvoiceGenerating, setBulkEinvoiceGenerating] = useState(false);

  // silent=true is the cached-credentials path (no dialog shown) — on rejection there it falls
  // back to opening the dialog fresh rather than just failing (the cache could be stale/wrong if
  // Super Admin changed the password mid-session).
  const runGenerateEinvoice = async (row, userId, password, silent = false) => {
    if (!silent) setEinvoiceGateSubmitting(true);
    setEinvoiceGeneratingId(row.txId);
    const result = await dispatch(generateEinvoiceThunk({ txId: row.txId, einvoiceUserId: userId, einvoicePassword: password }));
    setEinvoiceGeneratingId(null);
    if (generateEinvoiceThunk.rejected.match(result)) {
      clearCachedEinvoiceCreds();
      if (silent) {
        setEinvoiceGateAction({ kind: 'generate', row });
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
    dispatch(openSnackbar({ open: true, message: `E-Invoice generated — IRN ${result.payload?.irn?.slice(0, 12)}…`, severity: 'success' }));
    load();
  };

  const handleGenerateEinvoice = (row) => {
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runGenerateEinvoice(row, cached.userId, cached.password, true);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'generate', row });
    }
  };

  const runBulkGenerateEinvoice = async (eligibleRows, userId, password) => {
    setEinvoiceGateSubmitting(false);
    setEinvoiceGateAction(null);
    setEinvoiceGateError('');
    setBulkEinvoiceGenerating(true);
    let ok = 0; let fail = 0;
    for (const row of eligibleRows) {
      setEinvoiceGeneratingId(row.txId);
      const result = await dispatch(generateEinvoiceThunk({ txId: row.txId, einvoiceUserId: userId, einvoicePassword: password }));
      if (generateEinvoiceThunk.fulfilled.match(result)) { ok++; setCachedEinvoiceCreds(userId, password); }
      else { fail++; clearCachedEinvoiceCreds(); }
      setEinvoiceGeneratingId(null);
    }
    setBulkEinvoiceGenerating(false);
    const msg = fail === 0
      ? `${ok} e-invoice${ok !== 1 ? 's' : ''} generated`
      : `${ok} generated, ${fail} failed`;
    dispatch(openSnackbar({ open: true, message: msg, severity: fail === 0 ? 'success' : 'warning' }));
    load();
  };

  const handleBulkGenerateEinvoice = (eligibleRows) => {
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runBulkGenerateEinvoice(eligibleRows, cached.userId, cached.password);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'bulk-generate', rows: eligibleRows });
    }
  };

  const runCancelEinvoice = async (row, reason, userId, password, silent = false) => {
    if (!silent) setEinvoiceGateSubmitting(true);
    setEinvoiceCancelSubmitting(true);
    const result = await dispatch(cancelEinvoiceThunk({ txId: row.txId, reason, einvoiceUserId: userId, einvoicePassword: password }));
    setEinvoiceCancelSubmitting(false);
    if (cancelEinvoiceThunk.rejected.match(result)) {
      clearCachedEinvoiceCreds();
      if (silent) {
        setEinvoiceGateAction({ kind: 'cancel', row, reason });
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
    dispatch(openSnackbar({ open: true, message: 'E-Invoice cancelled', severity: 'success' }));
    setEinvoiceCancelRow(null);
    setEinvoiceCancelReason('');
    load();
  };

  const handleEinvoiceGateConfirm = (userId, password) => {
    if (!einvoiceGateAction) return;
    if (einvoiceGateAction.kind === 'generate') runGenerateEinvoice(einvoiceGateAction.row, userId, password, false);
    else if (einvoiceGateAction.kind === 'bulk-generate') runBulkGenerateEinvoice(einvoiceGateAction.rows, userId, password);
    else runCancelEinvoice(einvoiceGateAction.row, einvoiceGateAction.reason, userId, password, false);
  };
  const handleEinvoiceGateClose = () => {
    if (einvoiceGateSubmitting) return;
    setEinvoiceGateAction(null);
    setEinvoiceGateError('');
  };

  const handleCancelEinvoice = () => {
    if (!einvoiceCancelRow?.txId || !einvoiceCancelReason.trim()) {
      dispatch(openSnackbar({ open: true, message: 'A reason is required to cancel an e-invoice', severity: 'error' }));
      return;
    }
    const cached = getCachedEinvoiceCreds();
    if (cached) {
      runCancelEinvoice(einvoiceCancelRow, einvoiceCancelReason.trim(), cached.userId, cached.password, true);
    } else {
      setEinvoiceGateError('');
      setEinvoiceGateAction({ kind: 'cancel', row: einvoiceCancelRow, reason: einvoiceCancelReason.trim() });
    }
  };

  const handleSendBillWhatsapp = async (row) => {
    setWaBillSendingId(row.txId);
    try {
      await sendBillWhatsappById(row.txId);
      dispatch(openSnackbar({ open: true, message: `Bill sent to ${row.customerPhone} via WhatsApp`, severity: 'success' }));
    } catch {
      dispatch(openSnackbar({ open: true, message: 'WhatsApp send failed. Check if WhatsApp is enabled and phone number is valid.', severity: 'error' }));
    } finally {
      setWaBillSendingId(null);
    }
  };

  const handleSendBillEmail = async () => {
    if (!emailBillRow || !emailBillInput.trim()) return;
    setEmailBillSending(true);
    try {
      await sendBillEmailById(emailBillRow.txId, emailBillInput.trim());
      dispatch(openSnackbar({ open: true, message: `Bill sent to ${emailBillInput.trim()} via Email`, severity: 'success' }));
      setEmailBillRow(null);
      setEmailBillInput('');
    } catch {
      dispatch(openSnackbar({ open: true, message: 'Email send failed. Check SMTP settings.', severity: 'error' }));
    } finally {
      setEmailBillSending(false);
    }
  };

  const [dateFrom, setDateFrom]           = useState(todayIso());
  const [dateTo, setDateTo]               = useState(todayIso());
  const [yearFilter, setYearFilter]       = useState('');
  const [monthFilter, setMonthFilter]     = useState('');
  const [pmFilter, setPmFilter]           = useState(fixedPaymentMethod || 'all');
  const [orderTypeFilter, setOrderTypeFilter]     = useState('all');
  const [discountOnly, setDiscountOnly]           = useState(false);
  const [discountTypeFilter, setDiscountTypeFilter] = useState('all');
  // In-House Guest vs Walk-in (2026-07-11) — 'all' | 'in-house' | 'walk-in'
  const [guestTypeFilter, setGuestTypeFilter]     = useState('all');
  // E-Invoice filter (Sinclairs point 43) — client-side over the already-loaded rows, so totals,
  // selection and export below all follow whatever the filter shows. 'all' returns the very same
  // array, so behaviour is unchanged unless staff picks a filter.
  const [einvoiceFilter, setEinvoiceFilter]       = useState('all');
  const rows = useMemo(
    () => (einvoiceFilter === 'all'
      ? allRows
      : allRows.filter((r) => matchesEinvoiceFilter(einvoiceFilter, r, !!printConfig?.einvoiceEnabled))),
    [allRows, einvoiceFilter, printConfig?.einvoiceEnabled]
  );
  const [search, setSearch]               = useState('');
  const [searchInput, setSearchInput]     = useState('');

  const load = useCallback(() => {
    setSelected(new Set());
    setPage(0);
    return dispatch(fetchBillingRegisterData({
      dateFrom,
      dateTo,
      search,
      paymentMethod: fixedPaymentMethod || (pmFilter === 'all' ? '' : pmFilter),
      orderType:     orderTypeFilter === 'all' ? '' : orderTypeFilter,
      hasDiscount:   discountOnly,
      discountType:  discountTypeFilter === 'all' ? '' : discountTypeFilter,
      guestType:     guestTypeFilter === 'all' ? '' : guestTypeFilter,
      ...(fixedIsEvent ? { isEvent: 'true' } : {}),
    }));
  }, [dispatch, dateFrom, dateTo, pmFilter, orderTypeFilter, discountOnly, discountTypeFilter, guestTypeFilter, search, fixedPaymentMethod, fixedIsEvent]);

  useEffect(() => { load(); }, [load]);

  // Point 22 Option B (2026-09-26) — separate one-time mount fetch, not folded into load() above
  // since load() re-runs on every filter change (dateFrom/dateTo/pmFilter/etc. in its own deps);
  // the tables list this feeds doesn't need to refetch that often.
  useEffect(() => { dispatch(fetchTablesOnly()); }, [dispatch]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!previewRow) return;
    refreshUser().catch(() => {});
  }, [previewRow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hotel Guest/Stay Details header for a room-posted bill's reprint (2026-09-10, agent.md) — the
  // fresh-print path (RoomServicePendingPanel.jsx) already fetches this via fetchBookingById and
  // shows it; the register's reprint never did (hotelBookingId wasn't even sent to the client
  // before now — see reportController.js). Cleared on every previewRow change so a plain (non-
  // room) bill's preview never shows stale stay details from whatever was previewed before it.
  const [previewStayDetails, setPreviewStayDetails] = useState(null);
  useEffect(() => {
    setPreviewStayDetails(null);
    if (!previewRow?.hotelBookingId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const booking = await fetchBookingById(previewRow.hotelBookingId);
        if (cancelled || !booking) return;
        const arrival = booking.arrivalDate ? new Date(booking.arrivalDate) : null;
        const departure = booking.departureDate ? new Date(booking.departureDate) : null;
        const nights = arrival && departure ? Math.max(1, Math.round((departure - arrival) / 86400000)) : null;
        setPreviewStayDetails({
          phone: booking.phone || '',
          address: booking.address || '',
          companyName: booking.companyName || '',
          gstin: booking.gstin || '',
          arrivalDate: booking.arrivalDate || '',
          arrivalTime: booking.arrivalTime || '',
          departureDate: booking.departureDate || '',
          departureTime: booking.departureTime || '',
          nights,
          pax: booking.pax || null,
        });
      } catch {
        if (!cancelled) setPreviewStayDetails(null);
      }
    })();
    return () => { cancelled = true; };
  }, [previewRow?.hotelBookingId]);

  const handleYearChange = (val) => {
    setYearFilter(val);
    setMonthFilter('');
    if (val) {
      setDateFrom(`${val}-01-01`);
      setDateTo(`${val}-12-31`);
    } else {
      setDateFrom('');
      setDateTo('');
    }
  };

  const handleMonthChange = (val) => {
    setMonthFilter(val);
    const effectiveYear = yearFilter || CUR_YEAR;
    if (val) {
      const y = Number(effectiveYear);
      const m = Number(val);
      const lastDay = new Date(y, m, 0).getDate();
      setDateFrom(`${effectiveYear}-${String(m).padStart(2, '0')}-01`);
      setDateTo(`${effectiveYear}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
      if (!yearFilter) setYearFilter(effectiveYear);
    } else {
      if (yearFilter) {
        setDateFrom(`${yearFilter}-01-01`);
        setDateTo(`${yearFilter}-12-31`);
      } else {
        setDateFrom('');
        setDateTo('');
      }
    }
  };

  const handleDateFromChange = (val) => {
    setDateFrom(val);
    setYearFilter('');
    setMonthFilter('');
  };

  const handleDateToChange = (val) => {
    setDateTo(val);
    setYearFilter('');
    setMonthFilter('');
  };

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setYearFilter('');
    setMonthFilter('');
    setDiscountTypeFilter('all');
    setPmFilter(fixedPaymentMethod || 'all');
    setOrderTypeFilter('all');
    setDiscountOnly(false);
    setGuestTypeFilter('all');
    setEinvoiceFilter('all');
    setSearchInput('');
    setSearch('');
  };

  const hasActiveFilter = !!(dateFrom || dateTo || yearFilter || monthFilter || searchInput || (!fixedPaymentMethod && pmFilter !== 'all') || orderTypeFilter !== 'all' || discountOnly || discountTypeFilter !== 'all' || guestTypeFilter !== 'all' || einvoiceFilter !== 'all');

  // Gross Sale = total sale INCLUDING GST (subtotal + tax), before discount.
  // Net Sale (fixed 2026-08-22, per accountant/standard practice — Net Sales excludes tax
  // collected entirely, since GST is a pass-through liability to the government, not revenue;
  // this was previously `subtotal - discountAmount + taxAmount`, which was wrong on BOTH counts:
  // `subtotal` on a PosTransaction is already NET of discount — same convention
  // posController.checkoutOrder/getBillingRegister/getDashboardSummary all already rely on — so
  // subtracting discountAmount again double-counted it, AND adding taxAmount back in was never
  // correct for a "Net Sales" figure regardless. Confirmed via a live Day End Report Food Sale
  // cross-check (§107, brain.md): on a day where every bill was one category, correct Net Sale
  // exactly equals that category's Sale figure — proving `subtotal` alone, with nothing added or
  // subtracted, is the right formula) = `subtotal` alone.
  // amount ("Total Collected") = what was actually collected today across every payment
  // method (cash/card/upi/bank/etc.) — a BTC or still-pending room-post bill's invoice total
  // is NOT "collected" yet, so it's excluded via settlementPending (agent.md §8: a figure that
  // hasn't happened yet must not be counted as if it had).
  // Point 22, Option B (2026-09-26, user-approved) — "Payment Pending" rows for a table whose bill
  // was printed but not yet settled, mirrors the same feature just built for Hotel Billing
  // (HotelBilling.jsx's pendingPrintedBookings). Deliberately kept OUT of `rows`/`totals`/export
  // below — those stay sourced purely from settled PosTransaction records (`allRows`), untouched by
  // this. A table currently mid-merge (its own mergedWith non-empty, or it's listed inside ANOTHER
  // table's mergedWith) or mid-split (splitBillSession set) is excluded — same reasoning as Hotel's
  // isBookingMergeInProgress: billPrinted/billDraft belong to the plain single-bill flow and would
  // be stale/misleading once a merge or split is actually in progress.
  const pendingPrintedTables = useMemo(() => {
    const mergedAwayIds = new Set();
    (tables || []).forEach((t) => (t.mergedWith || []).forEach((id) => mergedAwayIds.add(String(id))));
    // `tables` is fetched once on mount (see fetchTablesOnly effect above) and never refreshed, so
    // a table's billPrinted/billDraft can go stale after that bill is actually settled elsewhere
    // (same tab or another device) while this page stays open — the placeholder below would then
    // sit alongside the real settled row for the same bill. Reconcile against `allRows` (unfiltered
    // by einvoiceFilter/pagination, matching how totals/export already read it) by billNo, which the
    // server carries over unchanged from billDraft into the settled PosTransaction.
    const settledBillNos = new Set((allRows || []).map((r) => r.billNo).filter(Boolean));
    return (tables || [])
      .filter((t) =>
        t.status === 'Occupied'
        && t.billPrinted
        && t.billDraft?.savedAt
        && !(t.mergedWith || []).length
        && !t.splitBillSession
        && !mergedAwayIds.has(String(t.id))
        && !(t.billDraft?.billNo && settledBillNos.has(t.billDraft.billNo))
      )
      .sort((a, b) => new Date(b.billDraft.savedAt) - new Date(a.billDraft.savedAt));
  }, [tables, allRows]);

  const totals = useMemo(() => {
    const pendingBills = rows.filter((r) => (Number(r.settlementPending) || 0) > 0);
    return {
      bills:        rows.length,
      pax:          rows.reduce((s, r) => s + (Number(r.pax) || 0), 0),
      grossSale:    rows.reduce((s, r) => s + Math.round((Number(r.subtotal) || 0) + (Number(r.taxAmount) || 0)), 0),
      discount:     rows.reduce((s, r) => s + Math.round(Number(r.discountAmount) || 0), 0),
      netSale:      rows.reduce((s, r) => s + Math.round(Number(r.subtotal) || 0), 0),
      amount:       rows.reduce((s, r) => s + Math.round((Number(r.amount) || 0) - (Number(r.settlementPending) || 0)), 0),
      cash:         rows.reduce((s, r) => s + Math.round(Number(r.cash) || 0), 0),
      card:         rows.reduce((s, r) => s + Math.round(Number(r.card) || 0), 0),
      upi:          rows.reduce((s, r) => s + Math.round(Number(r.upi) || 0) + Math.round(Number(r.wallet) || 0), 0),
      wallet:       rows.reduce((s, r) => s + Math.round(Number(r.wallet) || 0), 0),
      hoAdvance:    rows.reduce((s, r) => s + Math.round(Number(r.hoAdvance) || 0), 0),
      pending:      rows.reduce((s, r) => s + Math.round(Number(r.settlementPending) || 0), 0),
      pendingCount: pendingBills.length,
    };
  }, [rows]);

  const displayedRows = useMemo(
    () => rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [rows, page, rowsPerPage]
  );

  // Same selection scope as handleExportExcel below — the WhatsApp/Email "Export/Send" button
  // (2026-11-16) sends exactly what's currently selected, mirroring the Excel export.
  const selectedRowsForSend = useMemo(() => rows.filter((r) => selected.has(r.invoiceNo)), [rows, selected]);
  const sendRows      = useMemo(() => buildExportRows(selectedRowsForSend), [selectedRowsForSend]);
  const sendTotalsRow = useMemo(() => buildExportTotals(selectedRowsForSend), [selectedRowsForSend]);
  const sendSubtitle  = dateFrom || dateTo ? `Date Range: ${fmt(dateFrom)} to ${fmt(dateTo)}` : 'Date Range: All';

  const allSelected  = rows.length > 0 && selected.size === rows.length;
  const someSelected = selected.size > 0 && selected.size < rows.length;

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(rows.map((r) => r.invoiceNo)));
  };
  const toggleRow = (key) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const activePm = PAYMENT_MODES.find((m) => m.value === pmFilter) || PAYMENT_MODES[0];

  const handleExportExcel = async () => {
    const selectedRows = rows.filter((r) => selected.has(r.invoiceNo));
    if (!selectedRows.length) return;
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `${pageTitle.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: pageTitle,
        title: pageTitle,
        subtitle: dateFrom || dateTo ? `Date Range: ${fmt(dateFrom)} to ${fmt(dateTo)}` : 'Date Range: All',
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(selectedRows),
        totalsRow: buildExportTotals(selectedRows),
      });
    } finally {
      setExporting(false);
    }
  };

  const chequeDetailsObj = { chequeNo: chequeNo.trim(), chequeDate, bankName: bankName.trim() };
  const chequeFormFilled = chequeNo.trim() && chequeDate && bankName.trim();
  const isChequeValid    = isSplitSettle || settleMethod !== 'check' || chequeSaved;
  const upiDetailsObj    = { transactionId: upiTransactionId.trim(), app: upiApp };
  const cardDetailsObj   = { cardNo: cardNo.trim(), utrId: cardUtrId.trim() };
  const bankTransferDetailsObj = { bankName: bankTransferBankName.trim(), utrId: bankTransferUtrId.trim() };
  const isBankTransferValid    = isSplitSettle || settleMethod !== 'banktransfer' || (bankTransferBankName.trim() && bankTransferUtrId.trim());
  // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
  // Transfer's always-required fields above.
  const isCardSettleValid = isSplitSettle || settleMethod !== 'card' || !printConfig?.cardUpiDetailsMandatory || cardNo.trim() !== '';
  const isUpiSettleValid  = isSplitSettle || settleMethod !== 'upi'  || !printConfig?.cardUpiDetailsMandatory || upiTransactionId.trim() !== '';
  // Split settle — same "at most a ₹1 rounding gap" tolerance as the checkout dialog's own split
  // validation, not tied to a split bill's own room-posted leg (blocked from Split entirely, see
  // isRoomLegSettle below — the Switch is hidden then so this path can't be reached anyway).
  const isRoomLegSettle  = settleRow?.paymentMethod === 'split' && settleRow?.postToRoom;
  const splitSettleTotal = splitSettleLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const isSplitSettleValid = !isSplitSettle || (
    !isRoomLegSettle
    && splitSettleLegs.length >= 2
    && splitSettleLegs.every((p) => p.method && (parseFloat(p.amount) || 0) > 0)
    && Math.abs(splitSettleTotal - (settleRow?.settlementPending || 0)) < 1
    && (!printConfig?.cardUpiDetailsMandatory || splitSettleLegs.every((p) => (
      p.method === 'card' ? !!p.cardNo?.trim() : p.method === 'upi' ? !!p.upiTransactionId?.trim() : true
    )))
  );
  // Method must be explicitly chosen when not split (2026-09-26 fix — settleMethod no longer
  // defaults to 'cash', so an empty selection must block Confirm the same way a missing cheque/
  // bank-transfer detail already does).
  const isMethodChosen = isSplitSettle || !!settleMethod;
  const isSettleValid = isChequeValid && isBankTransferValid && isCardSettleValid && isUpiSettleValid && isSplitSettleValid && isMethodChosen;

  const handleChequeSave = () => {
    if (!chequeFormFilled) return;
    setChequeSaved(true);
  };

  const resetSettleForm = () => {
    setSettleRow(null);
    setSettleMethod('');
    setChequeNo('');
    setChequeDate('');
    setBankName('');
    setChequeSaved(false);
    setUpiTransactionId('');
    setUpiApp('');
    setCardNo('');
    setCardUtrId('');
    setBankTransferBankName('');
    setBankTransferUtrId('');
    setIsSplitSettle(false);
    setSplitSettleLegs([{ method: 'cash', amount: '' }, { method: 'card', amount: '' }]);
    setSettlePaymentDate(businessDateToday || todayIso());
  };

  const updateSplitSettleLeg = (idx, field, value) =>
    setSplitSettleLegs((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));

  // Settle remark (2026-11-25) — Settle first opens the same remark popup used by Edit Bill
  // Details; doSettle is the original settle logic, now fed the typed remark.
  const handleSettle = () => {
    const effectiveMethod = isSplitSettle ? 'split' : settleMethod;
    if (!settleRow?.txId || !effectiveMethod || !isSettleValid) return;
    if (!remarkPopupOn) { doSettle(''); return; }
    setEditRemark('');
    setSettleRemarkOpen(true);
  };

  const doSettle = async (remark) => {
    setSettleRemarkOpen(false);
    const effectiveMethod = isSplitSettle ? 'split' : settleMethod;
    if (!settleRow?.txId || !effectiveMethod || !isSettleValid) return;
    setSettling(true);
    try {
      await dispatch(settleBillingEntryThunk({
        txId: settleRow.txId,
        paymentMethod: effectiveMethod,
        chequeDetails: settleMethod === 'check' && !isSplitSettle ? chequeDetailsObj : null,
        upiDetails: settleMethod === 'upi' && !isSplitSettle ? upiDetailsObj : null,
        cardDetails: settleMethod === 'card' && !isSplitSettle ? cardDetailsObj : null,
        bankTransferDetails: settleMethod === 'banktransfer' && !isSplitSettle ? bankTransferDetailsObj : null,
        splitPayments: isSplitSettle ? splitSettleLegs.filter((p) => (parseFloat(p.amount) || 0) > 0) : undefined,
        // Payment Date (agent.md, 2026-10-22) — server only applies this for a genuine BTC/
        // split-BTC-leg settlement; harmless no-op otherwise (posController.settleTransaction).
        paymentDate: settlePaymentDate,
        editRemark: remark,
      })).unwrap();

      // Print settled receipt with overridden payment method
      const settledConfig = { ...buildReceiptConfig(settleRow, gstRegistered, vatRegistered, printConfig), paymentMethod: effectiveMethod, isPaid: true, receiptType: 'paid', restaurant: withAbsoluteLogo(printConfig) || undefined };
      printReceiptInBrowser(settledConfig);

      resetSettleForm();
      load();
    } catch {
      // settlement failed — keep dialog open
    } finally {
      setSettling(false);
    }
  };

  const previewConfig = previewRow
    ? {
        ...buildReceiptConfig(previewRow, gstRegistered, vatRegistered, printConfig),
        restaurant: withAbsoluteLogo(printConfig) || undefined,
        ...(previewStayDetails ? { stayDetails: previewStayDetails } : {}),
      }
    : null;
  const previewHtml = useReceiptPreview(previewConfig, [previewRow, previewStayDetails, printConfig]);

  // Row 1 Cards (5 cards)
  const primaryStatCards = [
    {
      label: 'Total Bills',
      value: totals.bills,
      sub: `${totals.pax} Guests / Pax`,
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 22, color: '#DE5A3D' }} />,
      color: '#1E293B',
      iconBg: '#FFF5F2',
      border: '#FED7CC',
    },
    {
      label: 'Gross Sale',
      value: `₹${totals.grossSale.toLocaleString('en-IN')}`,
      sub: `Before Discounts`,
      icon: <AccountBalanceRoundedIcon sx={{ fontSize: 22, color: '#2563EB' }} />,
      color: '#1E293B',
      iconBg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Total Discount',
      value: `₹${totals.discount.toLocaleString('en-IN')}`,
      sub: `Discounts & Offers`,
      icon: <DiscountsRoundedIcon sx={{ fontSize: 22, color: '#E11D48' }} />,
      color: '#1E293B',
      iconBg: '#FFF1F2',
      border: '#FECDD3',
    },
    {
      label: 'Net Sale',
      value: `₹${totals.netSale.toLocaleString('en-IN')}`,
      sub: `Billed Net Revenue`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 22, color: '#059669' }} />,
      color: '#1E293B',
      iconBg: '#ECFDF5',
      border: '#A7F3D0',
    },
    {
      label: 'Total Collected',
      value: `₹${totals.amount.toLocaleString('en-IN')}`,
      sub: `Cash / Card / UPI`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 22, color: '#16A34A' }} />,
      color: '#1E293B',
      iconBg: '#F0FDF4',
      border: '#BBF7D0',
    },
  ];

  // Row 2 Cards (4 cards)
  const secondaryStatCards = [
    {
      label: 'Cash Collection',
      value: `₹${totals.cash.toLocaleString('en-IN')}`,
      sub: `Direct Cash In Hand`,
      icon: <PaymentsRoundedIcon sx={{ fontSize: 22, color: '#16A34A' }} />,
      color: '#1E293B',
      iconBg: '#F0FDF4',
      border: '#BBF7D0',
    },
    {
      label: 'Card Collection',
      value: `₹${totals.card.toLocaleString('en-IN')}`,
      sub: `POS Debit / Credit`,
      icon: <CreditCardRoundedIcon sx={{ fontSize: 22, color: '#2563EB' }} />,
      color: '#1E293B',
      iconBg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'UPI / Online',
      value: `₹${totals.upi.toLocaleString('en-IN')}`,
      sub: `QR, GooglePay, PhonePe`,
      icon: <QrCodeRoundedIcon sx={{ fontSize: 22, color: '#7C3AED' }} />,
      color: '#1E293B',
      iconBg: '#F5F3FF',
      border: '#DDD6FE',
    },
    {
      label: 'Settlement Pending',
      value: `₹${totals.pending.toLocaleString('en-IN')}`,
      sub: totals.pendingCount > 0 ? `${totals.pendingCount} Bill${totals.pendingCount > 1 ? 's' : ''} Pending` : 'All Settled',
      icon: <PaymentRoundedIcon sx={{ fontSize: 22, color: '#DC2626' }} />,
      color: '#1E293B',
      iconBg: '#FEF2F2',
      border: '#FECACA',
    },
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* ── Top Hero Banner ──────────────────────────────────────────────── */}
      <Box
        sx={{
          background: GRADIENT,
          borderRadius: '20px',
          p: { xs: 2.5, md: 3 },
          color: '#fff',
          mb: 3,
          boxShadow: '0 8px 32px rgba(222, 90, 61, 0.25)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
        >
          {/* Title & Badge */}
          <Stack direction="row" spacing={2} alignItems="center">
            <Box
              sx={{
                width: 48,
                height: 48,
                borderRadius: '14px',
                bgcolor: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              {pageIcon || <ReceiptLongRoundedIcon sx={{ fontSize: 26, color: '#FFFFFF' }} />}
            </Box>
            <Box>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  {pageTitle}
                </Typography>
                <Box
                  sx={{
                    px: 1.2,
                    py: 0.25,
                    borderRadius: '12px',
                    bgcolor: 'rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em'
                  }}
                >
                  {pageTag}
                </Box>
              </Stack>
              <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                Complete payment ledger, collection breakdown, room postings, e-invoicing & bill reprint audits
              </Typography>
            </Box>
          </Stack>

          {/* Top Actions */}
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Tooltip title="Refresh Register">
              <span>
                <IconButton
                  onClick={load}
                  disabled={loading}
                  sx={{
                    color: '#fff',
                    bgcolor: 'rgba(255,255,255,0.15)',
                    backdropFilter: 'blur(8px)',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
                    p: 1.2,
                  }}
                >
                  <RefreshRoundedIcon
                    sx={{
                      fontSize: 20,
                      animation: loading ? 'spin 1s linear infinite' : 'none',
                      '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } },
                    }}
                  />
                </IconButton>
              </span>
            </Tooltip>
            {(() => {
              const bulkEligible = rows.filter((r) =>
                selected.has(r.invoiceNo) && !r.finalBillPrinted && r.gstin && r.einvoiceStatus === 'none' && !isBarBill(r)
              );
              return printConfig?.einvoiceEnabled && canGenerateEinvoice && bulkEligible.length > 0 ? (
                <Button size="small" variant="outlined" disabled={bulkEinvoiceGenerating}
                  onClick={() => handleBulkGenerateEinvoice(bulkEligible)}
                  startIcon={bulkEinvoiceGenerating ? <CircularProgress size={13} sx={{ color: '#7C3AED' }} /> : <ReceiptLongRoundedIcon sx={{ fontSize: 15 }} />}
                  sx={{ fontSize: 12, textTransform: 'none', borderRadius: 2, color: '#fff',
                    borderColor: 'rgba(255,255,255,0.5)', '&:hover': { bgcolor: 'rgba(255,255,255,0.1)', borderColor: '#fff' } }}>
                  Generate E-Invoices ({bulkEligible.length})
                </Button>
              ) : null;
            })()}
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExportExcel}
              disabled={loading || rows.length === 0 || exporting}
              sx={{
                bgcolor: '#fff',
                color: BRAND,
                fontWeight: 700,
                borderRadius: '12px',
                px: 2.5,
                py: 1,
                boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                textTransform: 'none',
                '&:hover': { bgcolor: '#fdf3f0', transform: 'translateY(-1px)' },
                '&.Mui-disabled': {
                  bgcolor: 'rgba(255,255,255,0.3)',
                  color: 'rgba(255,255,255,0.7)',
                },
              }}
            >
              {exporting ? 'Exporting…' : selected.size > 0 ? `Export Excel (${selected.size})` : 'Export Excel'}
            </Button>
            <ReportExportSendButton
              title={pageTitle}
              subtitle={sendSubtitle}
              columns={EXPORT_COLUMNS}
              rows={sendRows}
              totalsRow={sendTotalsRow}
            />
          </Stack>
        </Stack>
      </Box>

      {/* Metric summary Cards */}
      <Box sx={{ mb: 3 }}>
        {/* Row 1: Primary Overview Cards (5 cards) */}
        <Grid container spacing={2} sx={{ mb: 2 }}>
          {primaryStatCards.map((c, i) => (
            <Grid size={{ xs: 12, sm: 6, md: 4, lg: 2.4 }} key={i}>
              <Box
                sx={{
                  p: { xs: 2, sm: 2.25 },
                  bgcolor: '#FFFFFF',
                  borderRadius: '16px',
                  border: `1.2px solid ${c.border}`,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  minHeight: 88,
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  '&:hover': {
                    transform: 'translateY(-2px)',
                    boxShadow: '0 8px 20px rgba(15, 23, 42, 0.07)',
                    borderColor: c.border,
                  },
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{
                      color: '#64748B',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      display: 'block',
                      mb: 0.5,
                      letterSpacing: '-0.01em'
                    }}
                  >
                    {c.label}
                  </Typography>
                  <Typography
                    variant="h5"
                    noWrap
                    sx={{
                      fontWeight: 900,
                      color: '#0F172A',
                      fontSize: { xs: '1.25rem', sm: '1.35rem' },
                      lineHeight: 1.15,
                      letterSpacing: '-0.02em',
                      mb: 0.4
                    }}
                  >
                    {c.value}
                  </Typography>
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{
                      color: '#94A3B8',
                      fontWeight: 600,
                      fontSize: '0.72rem',
                      display: 'block'
                    }}
                  >
                    {c.sub}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '12px',
                    bgcolor: c.iconBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  {c.icon}
                </Box>
              </Box>
            </Grid>
          ))}
        </Grid>

        {/* Row 2: Payment & Settlement Breakdown Cards (4 cards) */}
        <Grid container spacing={2}>
          {secondaryStatCards.map((c, i) => (
            <Grid size={{ xs: 12, sm: 6, md: 3, lg: 3 }} key={i}>
              <Box
                sx={{
                  p: { xs: 2, sm: 2.25 },
                  bgcolor: '#FFFFFF',
                  borderRadius: '16px',
                  border: `1.2px solid ${c.border}`,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  minHeight: 88,
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  '&:hover': {
                    transform: 'translateY(-2px)',
                    boxShadow: '0 8px 20px rgba(15, 23, 42, 0.07)',
                    borderColor: c.border,
                  },
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{
                      color: '#64748B',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      display: 'block',
                      mb: 0.5,
                      letterSpacing: '-0.01em'
                    }}
                  >
                    {c.label}
                  </Typography>
                  <Typography
                    variant="h5"
                    noWrap
                    sx={{
                      fontWeight: 900,
                      color: '#0F172A',
                      fontSize: { xs: '1.25rem', sm: '1.35rem' },
                      lineHeight: 1.15,
                      letterSpacing: '-0.02em',
                      mb: 0.4
                    }}
                  >
                    {c.value}
                  </Typography>
                  <Typography
                    variant="caption"
                    noWrap
                    sx={{
                      color: '#94A3B8',
                      fontWeight: 600,
                      fontSize: '0.72rem',
                      display: 'block'
                    }}
                  >
                    {c.sub}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '12px',
                    bgcolor: c.iconBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  {c.icon}
                </Box>
              </Box>
            </Grid>
          ))}
        </Grid>
      </Box>

      {/* Filters Bar with Collapse / Minimize toggle */}
      <Box
        sx={{
          bgcolor: '#fff',
          borderRadius: '16px',
          border: '1px solid #F1ECE8',
          boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
          mb: 3,
          overflow: 'hidden',
        }}
      >
        {/* Toggle / Header Bar */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          onClick={() => setFiltersOpen((prev) => !prev)}
          sx={{
            px: 2.5,
            py: 1.5,
            cursor: 'pointer',
            bgcolor: filtersOpen ? '#FAF8F6' : '#fff',
            borderBottom: filtersOpen ? '1px solid #F1ECE8' : 'none',
            userSelect: 'none',
            transition: 'background-color 0.2s ease',
            '&:hover': { bgcolor: '#FAF8F6' },
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center">
            <TuneRoundedIcon sx={{ fontSize: 19, color: BRAND }} />
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#1E293B', fontSize: '0.88rem' }}>
              Search & Filters
            </Typography>
            {hasActiveFilter && (
              <Chip
                label="Active Filter"
                size="small"
                sx={{
                  height: 20,
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  bgcolor: '#FFF5F2',
                  color: BRAND,
                  border: '1px solid #FED7CC',
                }}
              />
            )}
          </Stack>

          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="caption" sx={{ color: '#94A3B8', fontWeight: 600 }}>
              {filtersOpen ? 'Click to Minimize' : 'Click to Expand Filters'}
            </Typography>
            <IconButton size="small" sx={{ color: '#64748B', p: 0.5 }}>
              {filtersOpen ? <ExpandLessRoundedIcon sx={{ fontSize: 20 }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 20 }} />}
            </IconButton>
          </Stack>
        </Stack>

        {/* Collapsible Filter Body */}
        <Collapse in={filtersOpen} timeout="auto" unmountOnExit>
          <Box sx={{ p: 2.5 }}>
            <Grid container spacing={2} alignItems="center">
              {/* From Date */}
              <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                <TextField
                  size="small" fullWidth type="date" label="From Date"
                  value={dateFrom} onChange={(e) => handleDateFromChange(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                        </InputAdornment>
                      )
                    }
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
                />
              </Grid>

              {/* To Date */}
              <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                <TextField
                  size="small" fullWidth type="date" label="To Date"
                  value={dateTo} onChange={(e) => handleDateToChange(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                        </InputAdornment>
                      )
                    }
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
                />
              </Grid>

              {/* Year */}
              <Grid size={{ xs: 6, sm: 4, md: 1.5 }}>
                <Select
                  size="small" fullWidth displayEmpty
                  value={yearFilter}
                  onChange={(e) => handleYearChange(e.target.value)}
                  sx={{ ...SELECT_SX, borderRadius: '10px' }}
                >
                  <MenuItem value=""><em style={{ color: '#94a3b8', fontStyle: 'normal', fontSize: 12 }}>Year</em></MenuItem>
                  {YEAR_OPTIONS.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                </Select>
              </Grid>

              {/* Month */}
              <Grid size={{ xs: 6, sm: 4, md: 1.5 }}>
                <Select
                  size="small" fullWidth displayEmpty
                  value={monthFilter}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  sx={{ ...SELECT_SX, borderRadius: '10px' }}
                >
                  <MenuItem value=""><em style={{ color: '#94a3b8', fontStyle: 'normal', fontSize: 12 }}>Month</em></MenuItem>
                  {MONTHS.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
                </Select>
              </Grid>

              {/* Search */}
              <Grid size={{ xs: 12, sm: 8, md: 4 }}>
                <TextField
                  size="small" fullWidth placeholder="Search by Bill No, Table, Guest or Room…"
                  value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchRoundedIcon sx={{ fontSize: 20, color: '#94A3B8' }} />
                        </InputAdornment>
                      )
                    }
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
                />
              </Grid>

              {/* Clear button */}
              <Grid size={{ xs: 12, sm: 4, md: 1 }}>
                {hasActiveFilter && (
                  <Button
                    fullWidth
                    size="small"
                    variant="outlined"
                    color="secondary"
                    startIcon={<ClearRoundedIcon />}
                    onClick={resetFilters}
                    sx={{
                      height: 40,
                      borderRadius: '10px',
                      textTransform: 'none',
                      fontWeight: 600,
                      borderColor: '#E2E8F0',
                      color: '#64748B',
                      '&:hover': { borderColor: '#CBD5E1', bgcolor: '#F8FAFC' }
                    }}
                  >
                    Clear
                  </Button>
                )}
              </Grid>

              {/* Payment mode filter tabs — hidden on BTC Report, where it's pinned (agent.md §8:
                  a picker that can't do anything shouldn't be shown at all). Still shown on Event
                  Report — useful to narrow event bills by how they were paid. */}
              {!fixedPaymentMethod && (
              <Grid size={{ xs: 12 }}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
                  <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, mr: 0.5 }}>
                    Payment Mode:
                  </Typography>
                  <ToggleButtonGroup
                    value={pmFilter}
                    exclusive
                    onChange={(_, v) => { if (v !== null) setPmFilter(v); }}
                    size="small"
                    sx={{
                      flexWrap: 'wrap',
                      gap: 0.75,
                      '& .MuiToggleButton-root': {
                        border: '1px solid #E2E8F0 !important',
                        borderRadius: '8px !important',
                        px: 1.5,
                        py: 0.4,
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: 'none',
                        color: '#64748B',
                      }
                    }}
                  >
                    {PAYMENT_MODES.map((m) => (
                      <ToggleButton
                        key={m.value}
                        value={m.value}
                        sx={{
                          '&.Mui-selected': {
                            color: `${m.color} !important`,
                            bgcolor: `${m.bg} !important`,
                            borderColor: `${m.color} !important`
                          }
                        }}
                      >
                        {m.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </Stack>
              </Grid>
              )}

              {/* Order Type + Discount + Guest */}
              <Grid size={{ xs: 12 }}>
                <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700 }}>
                      Order Type:
                    </Typography>
                    <ToggleButtonGroup
                      value={orderTypeFilter}
                      exclusive
                      onChange={(_, v) => { if (v !== null) setOrderTypeFilter(v); }}
                      size="small"
                      sx={{
                        flexWrap: 'wrap',
                        gap: 0.75,
                        '& .MuiToggleButton-root': {
                          border: '1px solid #E2E8F0 !important',
                          borderRadius: '8px !important',
                          px: 1.5,
                          py: 0.4,
                          fontSize: 11,
                          fontWeight: 700,
                          textTransform: 'none',
                          color: '#64748B',
                        }
                      }}
                    >
                      {[
                        { value: 'all',       label: 'All',       color: BRAND },
                        { value: 'dine-in',   label: 'Dine-In',   color: '#16A34A' },
                        { value: 'bar',       label: 'Bar',       color: '#7C3AED' },
                        { value: 'take-away', label: 'Take-away', color: '#F7931A' },
                        { value: 'delivery',  label: 'Delivery',  color: '#0891B2' },
                      ].map((t) => (
                        <ToggleButton
                          key={t.value}
                          value={t.value}
                          sx={{
                            '&.Mui-selected': {
                              color: `${t.color} !important`,
                              bgcolor: `${t.color}14 !important`,
                              borderColor: `${t.color} !important`
                            }
                          }}
                        >
                          {t.label}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Stack>

                  <ToggleButton
                    value="discount"
                    selected={discountOnly}
                    onChange={() => setDiscountOnly((v) => !v)}
                    size="small"
                    sx={{
                      border: '1px solid #E2E8F0 !important',
                      borderRadius: '8px !important',
                      px: 1.5,
                      py: 0.4,
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'none',
                      color: '#64748B',
                      '&.Mui-selected': {
                        color: '#DC2626 !important',
                        bgcolor: '#FEF2F2 !important',
                        borderColor: '#DC2626 !important'
                      },
                    }}
                  >
                    Discount Only
                  </ToggleButton>

                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700 }}>
                      Guest:
                    </Typography>
                    <ToggleButtonGroup
                      value={guestTypeFilter}
                      exclusive
                      onChange={(_, v) => { if (v !== null) setGuestTypeFilter(v); }}
                      size="small"
                      sx={{
                        flexWrap: 'wrap',
                        gap: 0.75,
                        '& .MuiToggleButton-root': {
                          border: '1px solid #E2E8F0 !important',
                          borderRadius: '8px !important',
                          px: 1.5,
                          py: 0.4,
                          fontSize: 11,
                          fontWeight: 700,
                          textTransform: 'none',
                          color: '#64748B',
                        }
                      }}
                    >
                      {[
                        { value: 'all',      label: 'All',       color: BRAND },
                        { value: 'in-house', label: 'In-House',  color: '#0D9488' },
                        { value: 'walk-in',  label: 'Walk-in',   color: '#64748B' },
                      ].map((t) => (
                        <ToggleButton
                          key={t.value}
                          value={t.value}
                          sx={{
                            '&.Mui-selected': {
                              color: `${t.color} !important`,
                              bgcolor: `${t.color}14 !important`,
                              borderColor: `${t.color} !important`
                            }
                          }}
                        >
                          {t.label}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Stack>

                  {printConfig?.einvoiceEnabled && (
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700 }}>
                        E-Invoice:
                      </Typography>
                      <ToggleButtonGroup
                        value={einvoiceFilter}
                        exclusive
                        onChange={(_, v) => { if (v !== null) { setEinvoiceFilter(v); setPage(0); setSelected(new Set()); } }}
                        size="small"
                        sx={{
                          flexWrap: 'wrap',
                          gap: 0.75,
                          '& .MuiToggleButton-root': {
                            border: '1px solid #E2E8F0 !important',
                            borderRadius: '8px !important',
                            px: 1.5,
                            py: 0.4,
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'none',
                            color: '#64748B',
                            '&.Mui-selected': {
                              color: `${BRAND} !important`,
                              bgcolor: `${BRAND}14 !important`,
                              borderColor: `${BRAND} !important`
                            }
                          }
                        }}
                      >
                        {EINVOICE_FILTER_OPTIONS.map((o) => (
                          <ToggleButton key={o.value} value={o.value}>{o.label}</ToggleButton>
                        ))}
                      </ToggleButtonGroup>
                    </Stack>
                  )}
                </Stack>
              </Grid>
            </Grid>
          </Box>
        </Collapse>
      </Box>

      {/* ── Table Container ─────────────────────────────────────────────── */}
      <Box
        sx={{
          bgcolor: '#fff',
          borderRadius: '16px',
          border: '1px solid #F1ECE8',
          boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', py: 8 }}>
            <CircularProgress size={36} sx={{ color: BRAND }} />
            <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
              Loading billing records...
            </Typography>
          </Box>
        ) : error ? (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <Typography color="error" variant="body2">{error}</Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ width: '100%', minWidth: 980 }}>
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.78rem', py: 1.25 } }}>
                  <TableCell padding="checkbox" sx={{ pl: 1.5, width: 36 }}>
                    <Checkbox
                      size="small"
                      checked={allSelected}
                      indeterminate={someSelected}
                      onChange={toggleAll}
                      sx={{ color: '#94A3B8', '&.Mui-checked': { color: BRAND }, '&.MuiCheckbox-indeterminate': { color: BRAND } }}
                    />
                  </TableCell>
                  <TableCell align="center" sx={{ width: 45 }}>S.No</TableCell>
                  <TableCell align="center" sx={{ width: 95 }}>Date & Time</TableCell>
                  <TableCell sx={{ width: 120 }}>Bill & Mode</TableCell>
                  <TableCell sx={{ width: 85 }}>Table</TableCell>
                  <TableCell sx={{ width: 80 }}>Room</TableCell>
                  <TableCell sx={{ minWidth: 120 }}>Guest & Contact</TableCell>
                  <TableCell align="right" sx={{ width: 90 }}>Amount</TableCell>
                  <TableCell align="right" sx={{ width: 80 }}>Cash</TableCell>
                  <TableCell align="right" sx={{ width: 80 }}>Card</TableCell>
                  <TableCell align="right" sx={{ width: 80 }}>UPI</TableCell>
                  <TableCell align="right" sx={{ width: 85 }}>HO Advance</TableCell>
                  <TableCell sx={{ minWidth: 130 }}>Payment Details</TableCell>
                  <TableCell align="center" sx={{ width: 110 }}>Settlement</TableCell>
                  <TableCell align="center" sx={{ width: 72 }}>Send</TableCell>
                  <TableCell align="center" sx={{ width: 105 }}>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {/* Payment Pending rows (Point 22, Option B, 2026-09-26) — shown directly in the
                    real register, same pattern as Hotel Billing. NOT part of rows/totals/export
                    (built purely from settled `allRows`) — standalone, always at the top of every
                    page. No checkbox (nothing settled yet to select/export), "Complete in
                    Dashboard"-style action instead of settle actions. */}
                {pendingPrintedTables.map((t) => (
                  <TableRow key={`pending-${t.id}`} sx={{ bgcolor: '#fff7ed' }}>
                    <TableCell padding="checkbox" sx={{ pl: 1.5 }} />
                    <TableCell align="center">
                      <ScheduleRoundedIcon sx={{ fontSize: 14, color: '#f7931a' }} />
                    </TableCell>
                    <TableCell align="center" sx={{ fontSize: 12, color: '#64748b' }}>
                      {new Date(t.billDraft.savedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.3}>
                        <Chip label={t.billDraft?.billNo || 'Draft'} size="small"
                          sx={{ fontWeight: 700, fontSize: 10, bgcolor: 'rgba(148,163,184,0.15)', color: '#64748b', height: 20 }} />
                        <Chip icon={<ScheduleRoundedIcon sx={{ fontSize: '10px !important' }} />}
                          label="Payment Pending" size="small"
                          sx={{ fontWeight: 700, fontSize: 9, height: 18, bgcolor: 'rgba(247,147,26,0.12)', color: '#f7931a' }} />
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: 12.5 }}>{t.name || t.code || '—'}</TableCell>
                    <TableCell sx={{ fontSize: 12.5, color: '#cbd5e1' }}>—</TableCell>
                    <TableCell sx={{ fontSize: 12.5 }}>
                      {t.billDraft?.customerName || '—'}
                      {t.billDraft?.customerPhone && (
                        <Typography variant="caption" display="block" color="text.secondary">{t.billDraft.customerPhone}</Typography>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: 12.5, fontWeight: 700, color: '#94a3b8' }}>
                      ≈ ₹{Math.round(Number(t.runningBill) || 0).toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                    <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                    <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                    <TableCell align="right" sx={{ color: '#cbd5e1' }}>—</TableCell>
                    <TableCell sx={{ fontSize: 11, color: '#cbd5e1' }}>—</TableCell>
                    <TableCell align="center">
                      <Chip label="NOT PAID" size="small"
                        sx={{ fontWeight: 700, fontSize: 9, height: 18, color: '#f7931a', bgcolor: 'rgba(247,147,26,0.12)', border: '1px solid rgba(247,147,26,0.3)' }} />
                    </TableCell>
                    <TableCell align="center" sx={{ color: '#cbd5e1' }}>—</TableCell>
                    <TableCell align="center">
                      <Button size="small" onClick={() => navigate('/table')}
                        sx={{ fontSize: 10.5, fontWeight: 700, textTransform: 'none', color: '#f7931a' }}>
                        Complete in POS
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {displayedRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={16} align="center" sx={{ py: 6, color: '#94a3b8' }}>
                      No billing records found for the selected period
                    </TableCell>
                  </TableRow>
                ) : (
                  displayedRows.map((row) => {
                    // Untagged-but-still-pending (2026-10-31, agent.md) — see PM_COLOR.due's comment.
                    const isUntaggedDue = row.paymentMethod === 'room' && !row.hotelRoomNumber;
                    // A provisional bill (Print Final Bill / Split Print All, not paid yet) is stored as 'btc'
                    // only as a placeholder — show it as plain Pending, not as a BTC (credit) bill.
                    const pmStyle    = row.isProvisional
                      ? { color: '#B45309', bg: 'rgba(245,158,11,0.14)' }
                      : isUntaggedDue ? PM_COLOR.due
                      : (PM_COLOR[row.paymentMethod] || PM_COLOR.split);
                    const pmDetail   = paymentDetailText(row);
                    const isSelected = selected.has(row.invoiceNo);

                    const isSplit = row.paymentMethod === 'split' && Array.isArray(row.splitPayments) && row.splitPayments.length > 0;
                    const tableName = tableDisplayName(row);
                    const isTableRoomOnly = row.hotelRoomNumber && tableName === `Room ${row.hotelRoomNumber}`;

                    // Extract per-method amounts for clean tabular breakdown
                    const rowCash = isSplit
                      ? row.splitPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + (Number(p.amount) || 0), 0)
                      : (row.cash || (row.paymentMethod === 'cash' ? row.amount : 0));

                    const rowCard = isSplit
                      ? row.splitPayments.filter((p) => p.method === 'card').reduce((s, p) => s + (Number(p.amount) || 0), 0)
                      : (row.card || (row.paymentMethod === 'card' ? row.amount : 0));

                    const rowUpi = isSplit
                      ? row.splitPayments.filter((p) => p.method === 'upi' || p.method === 'wallet').reduce((s, p) => s + (Number(p.amount) || 0), 0)
                      : ((Number(row.upi) || 0) + (Number(row.wallet) || 0) || (row.paymentMethod === 'upi' || row.paymentMethod === 'wallet' ? row.amount : 0));

                    const rowHoAdvance = isSplit
                      ? row.splitPayments.filter((p) => p.method === 'hoadvance').reduce((s, p) => s + (Number(p.amount) || 0), 0)
                      : (row.hoAdvance || (row.paymentMethod === 'hoadvance' ? row.amount : 0));

                    // Other special method (Bank Transfer, Cheque, Room Post, White Bill, BTC, etc.)
                    const otherMethodTag = (() => {
                      if (row.isProvisional) return null;
                      if (isSplit) {
                        const others = row.splitPayments.filter((p) => !['cash', 'card', 'upi', 'wallet', 'hoadvance'].includes(p.method));
                        if (others.length > 0) {
                          return others.map((o) => `${o.method.toUpperCase()}: ₹${Math.round(o.amount).toLocaleString('en-IN')}`).join(', ');
                        }
                        return null;
                      }
                      if (row.paymentMethod === 'banktransfer' || row.bankTransfer > 0) return `Bank: ₹${Math.round(row.bankTransfer || row.amount).toLocaleString('en-IN')}`;
                      if (row.paymentMethod === 'check' || row.check > 0) return `Cheque: ₹${Math.round(row.check || row.amount).toLocaleString('en-IN')}`;
                      if (row.paymentMethod === 'room') return isUntaggedDue ? `Due: ₹${Math.round(row.amount).toLocaleString('en-IN')}` : `Room Post: ₹${Math.round(row.amount).toLocaleString('en-IN')}`;
                      if (row.paymentMethod === 'white-bill') return 'White Bill';
                      if (!['cash', 'card', 'upi', 'wallet', 'hoadvance'].includes(row.paymentMethod)) {
                        return `${row.paymentMethod.toUpperCase()}: ₹${Math.round(row.amount).toLocaleString('en-IN')}`;
                      }
                      return null;
                    })();

                    return (
                      <TableRow
                        key={`${row.invoiceNo}-${row.sl}`}
                        hover
                        selected={isSelected}
                        sx={{
                          '&:last-child td': { borderBottom: 0 },
                          '&.Mui-selected':  { bgcolor: 'rgba(222,90,61,0.06)' },
                          '&.Mui-selected:hover': { bgcolor: 'rgba(222,90,61,0.1)' },
                        }}
                      >
                        {/* Checkbox */}
                        <TableCell padding="checkbox" sx={{ pl: 1.5 }}>
                          <Checkbox
                            size="small"
                            checked={isSelected}
                            onChange={() => toggleRow(row.invoiceNo)}
                            sx={{ color: 'rgba(100,116,139,0.5)', '&.Mui-checked': { color: BRAND } }}
                          />
                        </TableCell>

                        {/* S.No */}
                        <TableCell align="center" style={{ color: '#94A3B8', fontSize: 12 }}>
                          {row.sl}
                        </TableCell>

                        {/* Date & Time */}
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Typography sx={{ fontWeight: 700, fontSize: '0.78rem', color: '#1E293B' }}>
                            {fmt(billDateOf(row))}
                          </Typography>
                          {(row.arrivalTime || row.departureTime) && (
                            <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.68rem', display: 'block', mt: 0.2 }}>
                              {fmtTime(row.arrivalTime)} {row.departureTime && `→ ${fmtTime(row.departureTime)}`}
                            </Typography>
                          )}
                        </TableCell>

                        {/* Bill No & Mode */}
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <Stack spacing={0.3}>
                            <Typography sx={{ fontWeight: 700, fontSize: '0.78rem', fontFamily: 'monospace', color: '#1E293B' }}>
                              {row.billNo}
                            </Typography>
                            <Box>
                              <Chip
                                label={row.isProvisional ? 'PENDING' : isUntaggedDue ? 'DUE' : row.paymentMethod === 'white-bill' ? 'WHITE BILL' : row.paymentMethod === 'banktransfer' ? 'BANK TRF' : row.paymentMethod === 'hoadvance' ? 'HO ADV' : row.paymentMethod === 'onaccount' ? 'ON ACCT' : row.paymentMethod.toUpperCase()}
                                size="small"
                                sx={{
                                  fontWeight: 700,
                                  fontSize: '0.65rem',
                                  height: 18,
                                  bgcolor: pmStyle.bg,
                                  color: pmStyle.color,
                                  border: `1px solid ${pmStyle.border}`,
                                }}
                              />
                            </Box>
                          </Stack>
                        </TableCell>

                        {/* Table */}
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          <Stack spacing={0.2}>
                            <Typography sx={{ fontWeight: 700, fontSize: '0.78rem', color: '#0F172A' }}>
                              {isTableRoomOnly ? '—' : tableName}
                            </Typography>
                            {row.pax && (
                              <Typography variant="caption" sx={{ fontSize: '0.68rem', color: '#64748B', fontWeight: 600 }}>
                                {row.pax} Pax
                              </Typography>
                            )}
                          </Stack>
                        </TableCell>

                        {/* Room */}
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {row.hotelRoomNumber ? (
                            <Chip
                              label={`Room ${row.hotelRoomNumber}`}
                              size="small"
                              sx={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                height: 22,
                                bgcolor: 'rgba(124,58,237,0.08)',
                                color: '#7C3AED',
                                border: '1px solid rgba(124,58,237,0.2)',
                              }}
                            />
                          ) : (
                            <Typography sx={{ color: '#94A3B8', fontSize: '0.78rem' }}>—</Typography>
                          )}
                        </TableCell>

                        {/* Guest & Company */}
                        <TableCell sx={{ maxWidth: 170 }}>
                          <Stack spacing={0.1}>
                            <Typography sx={{ fontWeight: 600, fontSize: '0.78rem', color: row.custName ? '#1E293B' : '#94A3B8' }}>
                              {row.custName || '—'}
                            </Typography>
                            {(row.customerPhone || row.companyName) && (
                              <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.7rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {[row.customerPhone, row.companyName].filter(Boolean).join(' · ')}
                              </Typography>
                            )}
                          </Stack>
                        </TableCell>

                        {/* Amount */}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Typography sx={{ fontWeight: 800, color: BRAND, fontSize: '0.88rem' }}>
                            ₹{Math.round(row.amount).toLocaleString('en-IN')}
                          </Typography>
                        </TableCell>

                        {/* Cash */}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          {rowCash > 0 ? (
                            <Typography sx={{ fontWeight: 700, color: '#16A34A', fontSize: '0.8rem' }}>
                              ₹{Math.round(rowCash).toLocaleString('en-IN')}
                            </Typography>
                          ) : (
                            <Typography sx={{ color: '#CBD5E1', fontSize: '0.78rem' }}>—</Typography>
                          )}
                        </TableCell>

                        {/* Card */}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          {rowCard > 0 ? (
                            <Typography sx={{ fontWeight: 700, color: '#2563EB', fontSize: '0.8rem' }}>
                              ₹{Math.round(rowCard).toLocaleString('en-IN')}
                            </Typography>
                          ) : (
                            <Typography sx={{ color: '#CBD5E1', fontSize: '0.78rem' }}>—</Typography>
                          )}
                        </TableCell>

                        {/* UPI */}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          {rowUpi > 0 ? (
                            <Typography sx={{ fontWeight: 700, color: '#7C3AED', fontSize: '0.8rem' }}>
                              ₹{Math.round(rowUpi).toLocaleString('en-IN')}
                            </Typography>
                          ) : (
                            <Typography sx={{ color: '#CBD5E1', fontSize: '0.78rem' }}>—</Typography>
                          )}
                        </TableCell>

                        {/* HO Advance */}
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          {rowHoAdvance > 0 ? (
                            <Typography sx={{ fontWeight: 700, color: '#D97706', fontSize: '0.8rem' }}>
                              ₹{Math.round(rowHoAdvance).toLocaleString('en-IN')}
                            </Typography>
                          ) : (
                            <Typography sx={{ color: '#CBD5E1', fontSize: '0.78rem' }}>—</Typography>
                          )}
                        </TableCell>

                        {/* Payment Details */}
                        <TableCell sx={{ minWidth: 130 }}>
                          <Stack spacing={0.3}>
                            {otherMethodTag && (
                              <Chip
                                label={otherMethodTag}
                                size="small"
                                sx={{
                                  fontSize: '0.67rem',
                                  fontWeight: 700,
                                  height: 20,
                                  bgcolor: '#F8FAFC',
                                  color: '#475569',
                                  border: '1px solid #E2E8F0',
                                  maxWidth: 'fit-content'
                                }}
                              />
                            )}
                            {/* On Account — remaining wallet balance for this guest/company right
                                after this bill (2026-11-20, user request: "how many amount is
                                still in wallet"). row.onAccountBalance comes from
                                PosTransaction.onAccountDetails.balanceAfter, snapshotted at
                                checkout — not a live re-lookup, so it stays correct even if the
                                guest's balance has moved again since this particular bill. */}
                            {row.paymentMethod === 'onaccount' && row.onAccountBalance != null && (
                              <Typography variant="caption" sx={{ fontSize: '0.67rem', fontWeight: 700, color: '#B45309' }}>
                                Wallet Bal: ₹{Math.round(row.onAccountBalance).toLocaleString('en-IN')}
                              </Typography>
                            )}
                            {pmDetail ? (
                              <Tooltip title={pmDetail} placement="top" arrow>
                                <Typography variant="caption" sx={{ fontSize: '0.7rem', color: '#64748B', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {pmDetail}
                                </Typography>
                              </Tooltip>
                            ) : !otherMethodTag ? (
                              <Typography sx={{ color: '#CBD5E1', fontSize: '0.78rem' }}>—</Typography>
                            ) : null}
                          </Stack>
                        </TableCell>

                        {/* Settlement — status chip + the payment mode the bill was paid with
                            (Sinclairs point 44). Display only; reads the row's existing paymentMethod. */}
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Stack spacing={0.4} alignItems="center">
                          {row.settlementPending > 0 ? (
                            <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="center">
                              <Chip
                                label={`Pending: ₹${Math.round(row.settlementPending).toLocaleString('en-IN')}`}
                                size="small"
                                sx={{
                                  fontWeight: 700,
                                  fontSize: '0.68rem',
                                  height: 22,
                                  bgcolor: '#FEF2F2',
                                  color: '#DC2626',
                                  border: '1px solid #FECACA',
                                }}
                              />
                              {/* Guest Account gate (2026-10-31, agent.md) — a bill still
                                  actively tagged to a live room (hotelBookingId present) can no
                                  longer be settled directly here. Untag it from Guest Account
                                  first (or settle it there), which clears hotelBookingId and
                                  re-enables this button. Pure BTC-pending bills (postToRoom
                                  false) are untouched. */}
                              {row.heldByPos ? (
                                <Tooltip title="Still open on the POS. Collect the payment from the table so it gets cleared." arrow>
                                  <Button size="small" onClick={() => navigate('/table')}
                                    sx={{ fontSize: 10.5, fontWeight: 700, textTransform: 'none', color: '#f7931a' }}>
                                    Complete in POS
                                  </Button>
                                </Tooltip>
                              ) : row.postToRoom && row.hotelBookingId ? (
                                <Tooltip title="Still tagged to a room — untag it from Guest Account (or settle it there) first" arrow>
                                  <span>
                                    <IconButton size="small" disabled
                                      sx={{ color: '#9CA3AF', p: 0.4, bgcolor: '#F3F4F6', border: '1px solid #E5E7EB', borderRadius: 1.5 }}>
                                      <HotelRoundedIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                              ) : (
                                <Tooltip title="Settle Pending Amount" arrow>
                                  <IconButton
                                    size="small"
                                    onClick={() => {
                                      setSettleRow(row);
                                      setSettleMethod('');
                                      setChequeNo('');
                                      setChequeDate('');
                                      setBankName('');
                                      setChequeSaved(false);
                                      setUpiTransactionId('');
                                      setUpiApp('');
                                      setCardNo('');
                                      setCardUtrId('');
                                      setSettlePaymentDate(businessDateToday || todayIso());
                                    }}
                                    sx={{
                                      color: '#DE5A3D',
                                      p: 0.4,
                                      bgcolor: '#FFF5F2',
                                      border: '1px solid #FED7CC',
                                      borderRadius: 1.5,
                                      '&:hover': { bgcolor: '#FDECE7' }
                                    }}
                                  >
                                    <PaymentRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </Tooltip>
                              )}
                            </Stack>
                          ) : (
                            <Chip
                              label="Settled"
                              size="small"
                              sx={{
                                fontWeight: 700,
                                fontSize: '0.68rem',
                                height: 22,
                                bgcolor: '#F0FDF4',
                                color: '#16A34A',
                                border: '1px solid #BBF7D0',
                              }}
                            />
                          )}
                          {paymentModeText(row) && (
                            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B', lineHeight: 1.1 }}>
                              {paymentModeText(row)}
                            </Typography>
                          )}
                          </Stack>
                        </TableCell>

                        {/* Send bill via WhatsApp / Email */}
                        <TableCell align="center">
                          <Stack direction="row" spacing={0.4} justifyContent="center" alignItems="center">
                            <Tooltip title={row.customerPhone ? `Send to ${row.customerPhone}` : 'Send bill via WhatsApp'} arrow>
                              <span>
                                <IconButton size="small" disabled={waBillSendingId === row.txId} onClick={() => handleSendBillWhatsapp(row)}
                                  sx={{ color: '#25D366', p: 0.4, '&:hover': { bgcolor: 'rgba(37,211,102,0.1)' }, border: '1px solid rgba(37,211,102,0.3)', borderRadius: 1.5 }}>
                                  {waBillSendingId === row.txId
                                    ? <CircularProgress size={12} sx={{ color: '#25D366' }} />
                                    : <WhatsAppIcon sx={{ fontSize: 14 }} />}
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip title="Send bill by Email" arrow>
                              <IconButton size="small" onClick={() => { setEmailBillRow(row); setEmailBillInput(''); }}
                                sx={{ color: '#6366f1', p: 0.4, '&:hover': { bgcolor: 'rgba(99,102,241,0.1)' }, border: '1px solid rgba(99,102,241,0.25)', borderRadius: 1.5 }}>
                                <EmailRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        </TableCell>

                        {/* Action buttons */}
                        <TableCell align="center">
                          <Stack direction="row" spacing={0.4} justifyContent="center" alignItems="center" flexWrap="wrap" useFlexGap>
                            <Tooltip title="Preview & Print" arrow>
                              <IconButton size="small" onClick={() => { setPrintMode('thermal'); setPreviewRow(row); }}
                                sx={{ color: '#059669', p: 0.4, '&:hover': { bgcolor: 'rgba(16,185,129,0.1)' }, border: '1px solid rgba(16,185,129,0.25)', borderRadius: 1.5 }}>
                                <LocalPrintshopRoundedIcon sx={{ fontSize: 14 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-08-28) — hidden, not
                                disabled, once an e-invoice exists (agent.md §8: absent, not
                                zeroed-and-hidden). Cancel the e-invoice first. */}
                            {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — this icon is never
                                hidden; once finalBillPrinted, a non-Company-Admin still needs it to
                                reach the Resettle/"Payment Option" section (the dialog itself hides
                                the guest/company identity fields for them — see openEditDialog's
                                dialog JSX). Only the label/icon changes to reflect that. */}
                            {canEditBilling && row.einvoiceStatus !== 'generated' && (
                              <Tooltip title={row.finalBillPrinted && !isSuperAdmin ? 'Payment Option' : 'Edit Bill Details'} arrow>
                                <IconButton size="small" onClick={() => openEditDialog(row)}
                                  sx={{ color: '#6366f1', '&:hover': { bgcolor: 'rgba(99,102,241,0.1)' }, border: '1px solid rgba(99,102,241,0.25)', borderRadius: 1.5 }}>
                                  {row.finalBillPrinted && !isSuperAdmin
                                    ? <PaymentRoundedIcon sx={{ fontSize: 15 }} />
                                    : <EditRoundedIcon sx={{ fontSize: 15 }} />}
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title="Edit Log" arrow>
                              <IconButton size="small" onClick={() => setLogRow(row)}
                                sx={{ color: '#6a1b9a', '&:hover': { bgcolor: 'rgba(106,27,154,0.1)' }, border: '1px solid rgba(106,27,154,0.25)', borderRadius: 1.5 }}>
                                <HistoryRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                            {/* Security Access point 5 (agent.md, 2026-09-03) — hidden once an
                                e-invoice exists; use the Cancel E-Invoice action (green check
                                icon) below instead. Server (posController.voidTransaction) allows
                                Cancel Bill through again once the e-invoice is past NIC's 24h
                                cancel window (its own documented fallback) — this icon stays
                                hidden in that case too, same known limitation as Hotel/Banquet.
                                Post-Print Bill Lockdown (2026-09-11) — pre-print, unchanged. Once
                                printed, Cancel Bill (and e-invoice actions below) move into the
                                Operation Menu and are Company-Admin-only — Manager loses them. */}
                            {!row.finalBillPrinted ? (
                              canVoidBilling && row.einvoiceStatus !== 'generated' && (
                                <Tooltip title="Cancel Bill" arrow>
                                  <IconButton size="small" onClick={() => { setVoidRow(row); setVoidReason(''); }}
                                    sx={{ color: '#DC2626', '&:hover': { bgcolor: 'rgba(220,38,38,0.1)' }, border: '1px solid rgba(220,38,38,0.25)', borderRadius: 1.5 }}>
                                    <CancelRoundedIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            ) : (
                              isSuperAdmin && (canVoidBilling || (printConfig?.einvoiceEnabled && row.gstin)) && row.einvoiceStatus !== 'generated' && (
                                <Tooltip title="More Actions" arrow>
                                  <IconButton size="small" onClick={(e) => { setOpsMenuAnchorEl(e.currentTarget); setOpsMenuRow(row); }}
                                    sx={{ color: '#475569', '&:hover': { bgcolor: 'rgba(71,85,105,0.08)' }, border: '1px solid rgba(71,85,105,0.3)', borderRadius: 1.5 }}>
                                    <MoreVertRoundedIcon sx={{ fontSize: 15 }} />
                                  </IconButton>
                                </Tooltip>
                              )
                            )}
                            {/* GST E-Invoice (2026-08-23) — only ever shown on a bill that already has
                                a customer GSTIN (B2B); absent otherwise, not disabled (agent.md §8 —
                                a walk-in cash bill legally cannot get an IRN at all). Post-Print Bill
                                Lockdown (2026-09-11) — hidden once finalBillPrinted; Company Admin
                                reaches the same action via the Operation Menu above. */}
                            {!row.finalBillPrinted && printConfig?.einvoiceEnabled && row.gstin && row.einvoiceStatus === 'none' && !isBarBill(row) && canGenerateEinvoice && (
                              <Tooltip title="Generate E-Invoice" arrow>
                                <span>
                                  <IconButton size="small" disabled={einvoiceGeneratingId === row.txId} onClick={() => handleGenerateEinvoice(row)}
                                    sx={{ color: '#7C3AED', p: 0.4, '&:hover': { bgcolor: 'rgba(124,58,237,0.1)' }, border: '1px solid rgba(124,58,237,0.25)', borderRadius: 1.5 }}>
                                    {einvoiceGeneratingId === row.txId
                                      ? <CircularProgress size={12} sx={{ color: '#7C3AED' }} />
                                      : <ReceiptLongRoundedIcon sx={{ fontSize: 14 }} />}
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                            {row.einvoiceStatus === 'generated' && printConfig?.einvoiceEnabled && row.gstin && (
                              <Tooltip title={`E-Invoice generated — IRN ${row.irn}`} arrow>
                                <span>
                                  <IconButton size="small" disabled={!canCancelEinvoice} onClick={() => { setEinvoiceCancelRow(row); setEinvoiceCancelReason(''); }}
                                    sx={{ color: '#16A34A', p: 0.4, '&:hover': canCancelEinvoice ? { bgcolor: 'rgba(22,163,74,0.1)' } : undefined, border: '1px solid rgba(22,163,74,0.3)', borderRadius: 1.5 }}>
                                    <TaskAltRoundedIcon sx={{ fontSize: 14 }} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
              {rows.length > 0 && (
                <TableFooter sx={{ bgcolor: '#FAF8F6', borderTop: '2px solid #E2E8F0' }}>
                  <TableRow sx={{ '& td': { fontWeight: 800, fontSize: '0.78rem', color: '#1E293B', py: 1.5 } }}>
                    <TableCell colSpan={7} sx={{ pl: 2 }}>
                      TOTAL ({displayedRows.length} Bills Shown / {rows.length} Total)
                    </TableCell>
                    <TableCell align="right" sx={{ color: BRAND, fontWeight: 800 }}>
                      ₹{totals.grossSale.toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#16A34A', fontWeight: 800 }}>
                      {totals.cash > 0 ? `₹${totals.cash.toLocaleString('en-IN')}` : '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#2563EB', fontWeight: 800 }}>
                      {totals.card > 0 ? `₹${totals.card.toLocaleString('en-IN')}` : '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#7C3AED', fontWeight: 800 }}>
                      {totals.upi > 0 ? `₹${totals.upi.toLocaleString('en-IN')}` : '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#D97706', fontWeight: 800 }}>
                      {totals.hoAdvance > 0 ? `₹${totals.hoAdvance.toLocaleString('en-IN')}` : '—'}
                    </TableCell>
                    <TableCell />
                    <TableCell align="center" sx={{ color: totals.pending > 0 ? '#DC2626' : '#16A34A', fontWeight: 800 }}>
                      {totals.pending > 0 ? `Pending: ₹${totals.pending.toLocaleString('en-IN')}` : 'All Settled'}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </TableContainer>
        )}

        {!loading && !error && rows.length > 0 && (
          <TablePagination
            component="div"
            count={rows.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(Number(e.target.value)); setPage(0); }}
            rowsPerPageOptions={[10, 100, 200, { label: 'All', value: -1 }]}
            labelRowsPerPage="Show:"
            sx={{
              borderTop: '1px solid #F1ECE8',
              '& .MuiTablePagination-select': { fontWeight: 700, fontSize: 13 },
              '& .MuiTablePagination-displayedRows': { fontSize: 13 },
            }}
          />
        )}
      </Box>

      {/* Print Preview Dialog */}
      <Dialog
        open={Boolean(previewRow)}
        onClose={() => setPreviewRow(null)}
        maxWidth={false}
        PaperProps={{ sx: { borderRadius: 3, width: 380, maxHeight: '90vh', overflow: 'visible', display: 'flex', flexDirection: 'column' } }}
      >
        <Box sx={{
          px: 2.5, pt: 2, pb: 1.5, flexShrink: 0,
          background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
        }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Box>
              <Typography variant="h6" fontWeight={800} sx={{ color: '#fff', lineHeight: 1.2 }}>Print Preview</Typography>
              <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }} alignItems="center" flexWrap="wrap" useFlexGap>
                {previewRow?.billNo && (
                  <Chip label={previewRow.billNo} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.15)', color: '#fff' }} />
                )}
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>
                  {previewRow ? tableDisplayName(previewRow) : ''}
                </Typography>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.4)', fontSize: 11 }}>·</Typography>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>
                  {previewRow ? fmt(billDateOf(previewRow)) : ''}
                </Typography>
              </Stack>
            </Box>
            <IconButton size="small" onClick={() => setPreviewRow(null)}
              sx={{ color: 'rgba(255,255,255,0.7)', bgcolor: 'rgba(255,255,255,0.1)', borderRadius: 2, mt: -0.5, '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' } }}>
              <CloseRoundedIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Stack>
        </Box>

        <Box sx={{ flex: 1, overflowY: 'auto', bgcolor: '#f1f5f9', py: 2.5, px: 2, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
          <Box sx={{ bgcolor: '#fff', borderRadius: 2, overflow: 'visible', boxShadow: '0 4px 24px rgba(0,0,0,0.12)', width: 300 }}>
            <iframe
              title="receipt-preview"
              srcDoc={previewHtml}
              style={{ width: 300, height: 500, border: 'none', display: 'block' }}
              onLoad={(e) => {
                const iframe = e.target;
                requestAnimationFrame(() => {
                  try {
                    const doc = iframe.contentDocument;
                    if (doc) {
                      const h = Math.max(
                        doc.documentElement.scrollHeight,
                        doc.body?.scrollHeight || 0
                      );
                      if (h > 0) iframe.style.height = h + 'px';
                    }
                  } catch {}
                });
              }}
            />
          </Box>
        </Box>

        <Box sx={{ px: 2.5, py: 2, flexShrink: 0, borderTop: '1px solid rgba(148,163,184,0.15)' }}>
          <Stack spacing={1.5}>
            <Stack direction="row" alignItems="center" justifyContent="flex-end" spacing={1} flexWrap="wrap">
              <Typography variant="caption" color="text.secondary" fontWeight={600}>Print as:</Typography>
              <ToggleButtonGroup size="small" exclusive value={printMode}
                onChange={(_, val) => { if (val) setPrintMode(val); }}
                sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                  border: '1px solid rgba(148,163,184,0.28) !important', px: 1.5, fontWeight: 600, fontSize: 12 } }}>
                <ToggleButton value="thermal">Thermal</ToggleButton>
                <ToggleButton value="a4">A4</ToggleButton>
              </ToggleButtonGroup>
            </Stack>
            <Stack direction="row" spacing={1.5}>
              <Button
                variant="outlined"
                fullWidth
                onClick={() => setPreviewRow(null)}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, borderColor: 'rgba(148,163,184,0.4)', color: '#64748b', '&:hover': { borderColor: '#94a3b8', bgcolor: 'rgba(148,163,184,0.06)' } }}
              >
                Close
              </Button>
              <Button
                variant="contained"
                fullWidth
                startIcon={<LocalPrintshopRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={() => {
                  if (previewConfig) {
                    if (printMode === 'a4') printA4ReceiptInBrowser(previewConfig);
                    else printReceiptInBrowser(previewConfig);
                  }
                  // Post-Print Bill Lockdown (2026-09-11, agent.md) — best-effort, never blocks print.
                  if (previewRow?.txId && !previewRow.finalBillPrinted) {
                    markTransactionFinalPrinted(previewRow.txId).then(load).catch(() => {});
                  }
                  // Original/Duplicate Bill Watermark (2026-11-29) — separate one-way latch, see
                  // billCopyPrinted's own schema comment for why this can't piggyback on the call
                  // above. Best-effort, never blocks print.
                  if (previewRow?.txId && !previewRow.billCopyPrinted) {
                    markTransactionBillCopyPrinted(previewRow.txId).then(load).catch(() => {});
                  }
                  setPreviewRow(null);
                }}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, bgcolor: '#059669', boxShadow: 'none', '&:hover': { bgcolor: '#047857', boxShadow: 'none' } }}
              >
                Print
              </Button>
            </Stack>
          </Stack>
        </Box>
      </Dialog>

      {/* Settle Payment Dialog */}
      <Dialog
        open={Boolean(settleRow)}
        onClose={() => { if (settling) return; resetSettleForm(); }}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Typography variant="h6" fontWeight={800}>
            {(settleRow?.paymentMethod === 'room' && settleRow?.hotelRoomNumber) || (settleRow?.paymentMethod === 'split' && settleRow?.postToRoom)
              ? 'Settle Posted-to-Room Payment'
              : (settleRow?.paymentMethod === 'room' ? 'Settle Due Payment' // untagged — was room-posted, no longer tied to a room
              : (settleRow?.isProvisional ? 'Settle Pending Payment' : 'Settle BTC Payment'))}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {settleRow?.tableName || settleRow?.tableCode} · {settleRow?.billNo}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(247,147,26,0.06)', border: '1px solid rgba(247,147,26,0.2)', mb: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="body2" color="text.secondary">Amount to Settle</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ color: '#F7931A' }}>
                {/* settlementPending, not amount — for a split bill with one room leg, only that
                    leg's amount is still owed; amount is the whole bill's value (2026-07-10). */}
                ₹{settleRow ? Math.round(settleRow.settlementPending) : 0}
              </Typography>
            </Stack>
            {settleRow?.paymentMethod === 'split' && settleRow?.postToRoom && (
              <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.5 }}>
                Only the room-posted portion of this split bill — the rest was already collected.
              </Typography>
            )}
            {settleRow?.custName && (
              <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.5 }}>
                Customer: {settleRow.custName}
              </Typography>
            )}
          </Box>

          {/* Payment Date (2026-10-22, agent.md) — the date this BTC bill was actually collected,
              defaulting to today. Hidden for a pure room-posted settlement (settled directly at the
              counter, not a BTC bill) — the server only reads this for a genuine BTC/split-BTC-leg
              settlement (posController.settleTransaction), same gate as that endpoint's own. */}
          {!(settleRow?.paymentMethod === 'room' || isRoomLegSettle) && (
            <TextField size="small" fullWidth type="date" label="Payment Date" value={settlePaymentDate}
              onChange={(e) => setSettlePaymentDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{ mb: 1.5, '& .MuiOutlinedInput-root': { borderRadius: 2 } }} />
          )}

          {/* Split Payment as a re-settlement option (2026-08-08) — hidden entirely for a split
              bill's own room-posted leg (isRoomLegSettle), which the server also rejects for
              split-settle; that case still settles via a single method only. */}
          {!isRoomLegSettle && (
            <Stack direction="row" justifyContent="space-between" alignItems="center"
              sx={{ p: 1.25, mb: 1.5, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
                <Typography variant="caption" color="text.secondary">Settle across multiple methods</Typography>
              </Box>
              <Switch checked={isSplitSettle} onChange={(e) => setIsSplitSettle(e.target.checked)} color="warning" />
            </Stack>
          )}

          {isSplitSettle && (
            <Stack spacing={1.5} sx={{ mb: 1.5 }}>
              {splitSettleLegs.map((sp, idx) => (
                <Stack key={idx} spacing={1} sx={{ p: 1.25, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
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
                      <ToggleButton value="hoadvance">HO Adv</ToggleButton>
                    </ToggleButtonGroup>
                    <TextField
                      size="small" type="number" label={`Amount ${idx + 1}`}
                      value={sp.amount} onChange={(e) => updateSplitSettleLeg(idx, 'amount', e.target.value)}
                      sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                    />
                    {splitSettleLegs.length > 2 && (
                      <IconButton size="small" onClick={() => setSplitSettleLegs((prev) => prev.filter((_, i) => i !== idx))}>
                        <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    )}
                  </Stack>

                  {/* Per-leg UPI/Card detail capture (2026-08-10) — same optional, no-save-gate
                      convention as the whole-bill UPI/Card sections above and
                      ProcessPaymentDialog.jsx's own split leg fields; was missing here entirely. */}
                  {sp.method === 'upi' && (
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      <TextField size="small" label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} error={printConfig?.cardUpiDetailsMandatory && !sp.upiTransactionId?.trim()} value={sp.upiTransactionId || ''}
                        onChange={(e) => updateSplitSettleLeg(idx, 'upiTransactionId', e.target.value)}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" select label="Payment App (optional)" value={sp.upiApp || ''}
                        onChange={(e) => updateSplitSettleLeg(idx, 'upiApp', e.target.value)}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }}>
                        <MenuItem value="">—</MenuItem>
                        {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                      </TextField>
                    </Stack>
                  )}
                  {sp.method === 'card' && (
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      <TextField size="small" label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} error={printConfig?.cardUpiDetailsMandatory && !sp.cardNo?.trim()} value={sp.cardNo || ''}
                        onChange={(e) => updateSplitSettleLeg(idx, 'cardNo', e.target.value)}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                      <TextField size="small" label="UTR ID (optional)" value={sp.cardUtrId || ''}
                        onChange={(e) => updateSplitSettleLeg(idx, 'cardUtrId', e.target.value)}
                        sx={{ flex: 1, minWidth: 140, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }} />
                    </Stack>
                  )}
                </Stack>
              ))}
              <Button size="small" onClick={() => setSplitSettleLegs((prev) => [...prev, { method: 'cash', amount: '' }])}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, alignSelf: 'flex-start' }}>
                + Add Split
              </Button>

              {/* Auto-calculated Remaining/Balanced indicator (2026-08-10) — same prominent
                  convention as ProcessPaymentDialog.jsx's Split Payment at initial checkout; this
                  dialog previously only showed a small "₹X of ₹Y" caption. */}
              <Box sx={{
                p: 1.5, borderRadius: 2.5,
                bgcolor: Math.abs(splitSettleTotal - (settleRow?.settlementPending || 0)) < 1 ? 'rgba(22,163,74,0.07)' : 'rgba(255,107,53,0.07)',
                border: `1px solid ${Math.abs(splitSettleTotal - (settleRow?.settlementPending || 0)) < 1 ? 'rgba(22,163,74,0.22)' : 'rgba(255,107,53,0.22)'}`,
              }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle2">
                    {Math.abs(splitSettleTotal - (settleRow?.settlementPending || 0)) < 1 ? 'Balanced ✓' : 'Remaining'}
                  </Typography>
                  <Typography variant="h5" fontWeight={800}
                    sx={{ color: Math.abs(splitSettleTotal - (settleRow?.settlementPending || 0)) < 1 ? '#16A34A' : '#FF6B35' }}>
                    {Math.abs(splitSettleTotal - (settleRow?.settlementPending || 0)) < 1
                      ? '₹0.00'
                      : `₹${(( settleRow?.settlementPending || 0) - splitSettleTotal).toFixed(2)}`}
                  </Typography>
                </Stack>
              </Box>
            </Stack>
          )}

          {!isSplitSettle && (
          <>
          <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>Select Payment Method</Typography>
          <Stack spacing={1}>
            {[
              { id: 'cash',         label: 'Cash',         color: '#16A34A' },
              { id: 'card',         label: 'Card',         color: '#2563EB' },
              { id: 'upi',          label: 'UPI',          color: '#7C3AED' },
              { id: 'check',        label: 'Cheque',       color: '#0891B2' },
              { id: 'banktransfer', label: 'Bank Transfer', color: '#0EA5E9' },
              { id: 'hoadvance',    label: 'HO Advance',   color: '#9333EA' },
            ].map((m) => (
              <Box key={m.id}>
                <Box
                  onClick={() => setSettleMethod(m.id)}
                  sx={{
                    p: 1.25, borderRadius: 2, cursor: 'pointer',
                    border: `2px solid ${settleMethod === m.id ? m.color : 'rgba(148,163,184,0.25)'}`,
                    bgcolor: settleMethod === m.id ? `${m.color}12` : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    transition: 'all 0.15s',
                  }}
                >
                  <Typography variant="body2" fontWeight={700} sx={{ color: settleMethod === m.id ? m.color : '#475569' }}>
                    {m.label}
                  </Typography>
                  {settleMethod === m.id && (
                    <Chip size="small" label="Selected" sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: `${m.color}18`, color: m.color }} />
                  )}
                </Box>

                {/* Cheque details — only under the Cheque option */}
                {m.id === 'check' && (
                  <Collapse in={settleMethod === 'check'} timeout={250}>
                    <Box sx={{ mt: 1 }}>

                      {/* ── SAVED VIEW ── */}
                      <Collapse in={chequeSaved} timeout={200} unmountOnExit>
                        <Box
                          sx={{
                            p: 1.75, borderRadius: 2,
                            bgcolor: 'rgba(8,145,178,0.06)',
                            border: '1.5px solid rgba(8,145,178,0.35)',
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <TaskAltRoundedIcon sx={{ fontSize: 15, color: '#0891B2' }} />
                              <Typography variant="caption" fontWeight={800} sx={{ color: '#0891B2', textTransform: 'uppercase', fontSize: 10, letterSpacing: '0.5px' }}>
                                Cheque Details Saved
                              </Typography>
                            </Stack>
                            <Stack direction="row" spacing={0.5}>
                              <Tooltip title="Edit" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => setChequeSaved(false)}
                                  sx={{ p: 0.4, color: '#2563EB', border: '1px solid rgba(37,99,235,0.25)', borderRadius: 1.25, '&:hover': { bgcolor: 'rgba(37,99,235,0.1)' } }}
                                >
                                  <EditRoundedIcon sx={{ fontSize: 13 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Delete" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => { setChequeNo(''); setChequeDate(''); setBankName(''); setChequeSaved(false); }}
                                  sx={{ p: 0.4, color: '#ef4444', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 1.25, '&:hover': { bgcolor: 'rgba(239,68,68,0.1)' } }}
                                >
                                  <DeleteOutlineRoundedIcon sx={{ fontSize: 13 }} />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                          </Stack>

                          <Stack spacing={0.5} sx={{ mt: 1.25 }}>
                            {[
                              { label: 'Cheque No.', value: chequeNo },
                              { label: 'Date',       value: chequeDate ? new Date(chequeDate).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '' },
                              { label: 'Bank',       value: bankName },
                            ].map(({ label, value }) => (
                              <Stack key={label} direction="row" spacing={1} alignItems="center">
                                <Typography variant="caption" sx={{ color: '#64748b', fontSize: 11, minWidth: 68 }}>{label}</Typography>
                                <Typography variant="caption" fontWeight={700} sx={{ color: '#1e293b', fontSize: 12 }}>{value}</Typography>
                              </Stack>
                            ))}
                          </Stack>

                        </Box>
                      </Collapse>

                      {/* ── EDIT / FILL FORM ── */}
                      <Collapse in={!chequeSaved} timeout={200} unmountOnExit>
                        <Box
                          sx={{
                            p: 2, borderRadius: 2,
                            bgcolor: 'rgba(8,145,178,0.04)',
                            border: '1px dashed rgba(8,145,178,0.35)',
                          }}
                        >
                          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 1.5 }}>
                            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#0891B2' }} />
                            <Typography variant="caption" fontWeight={700} sx={{ color: '#0891B2', letterSpacing: '0.4px', textTransform: 'uppercase', fontSize: 10 }}>
                              Cheque Details
                            </Typography>
                          </Stack>

                          <Stack spacing={1.25}>
                            <TextField
                              size="small" fullWidth required
                              label="Cheque No."
                              placeholder="e.g. 123456"
                              value={chequeNo}
                              onChange={(e) => setChequeNo(e.target.value)}
                              sx={{
                                '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 },
                                '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#0891B2' },
                                '& .MuiInputLabel-root.Mui-focused': { color: '#0891B2' },
                              }}
                            />
                            <TextField
                              size="small" fullWidth required
                              label="Cheque Date" type="date"
                              value={chequeDate}
                              onChange={(e) => setChequeDate(e.target.value)}
                              InputLabelProps={{ shrink: true }}
                              sx={{
                                '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 },
                                '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#0891B2' },
                                '& .MuiInputLabel-root.Mui-focused': { color: '#0891B2' },
                              }}
                            />
                            <TextField
                              size="small" fullWidth required
                              label="Bank Name"
                              placeholder="e.g. State Bank of India"
                              value={bankName}
                              onChange={(e) => setBankName(e.target.value)}
                              sx={{
                                '& .MuiOutlinedInput-root': { borderRadius: 1.5, fontSize: 13 },
                                '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#0891B2' },
                                '& .MuiInputLabel-root.Mui-focused': { color: '#0891B2' },
                              }}
                            />

                          </Stack>

                          <Button
                            fullWidth
                            size="small"
                            variant="contained"
                            disabled={!chequeFormFilled}
                            startIcon={<SaveRoundedIcon sx={{ fontSize: 15 }} />}
                            onClick={handleChequeSave}
                            sx={{
                              mt: 1.75, borderRadius: 1.75, textTransform: 'none', fontWeight: 700, fontSize: 13,
                              bgcolor: '#0891B2', boxShadow: 'none',
                              '&:hover': { bgcolor: '#0e7490', boxShadow: 'none' },
                              '&.Mui-disabled': { bgcolor: 'rgba(8,145,178,0.25)', color: '#fff' },
                            }}
                          >
                            Save Cheque Details
                          </Button>
                        </Box>
                      </Collapse>

                    </Box>
                  </Collapse>
                )}

                {/* UPI details — optional, no save-gate (matches ProcessPaymentDialog/Edit
                    dialog convention — brain.md §8.33, 2026-07-31 fix) */}
                {m.id === 'upi' && (
                  <Collapse in={settleMethod === 'upi'} timeout={250}>
                    <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(124,58,237,0.04)', border: '1px dashed rgba(124,58,237,0.35)' }}>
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
                          <TextField size="small" fullWidth select value={upiApp} onChange={(e) => setUpiApp(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5, fontSize: 13 } }}>
                            <MenuItem value="">—</MenuItem>
                            {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                          </TextField>
                        </Stack>
                      </Stack>
                    </Box>
                  </Collapse>
                )}

                {/* Card details — optional, no save-gate */}
                {m.id === 'card' && (
                  <Collapse in={settleMethod === 'card'} timeout={250}>
                    <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(37,99,235,0.04)', border: '1px dashed rgba(37,99,235,0.35)' }}>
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
                )}

                {/* Bank Transfer details — required, same convention as Cheque */}
                {m.id === 'banktransfer' && (
                  <Collapse in={settleMethod === 'banktransfer'} timeout={250}>
                    <Box sx={{ mt: 1, p: 1.5, borderRadius: 2, bgcolor: 'rgba(14,165,233,0.04)', border: '1px dashed rgba(14,165,233,0.35)' }}>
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
                )}
              </Box>
            ))}
          </Stack>
          </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2.5, gap: 1 }}>
          <Button
            variant="outlined"
            disabled={settling}
            onClick={resetSettleForm}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, flex: 1 }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={settling || !isSettleValid}
            onClick={handleSettle}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1, bgcolor: '#16A34A', '&:hover': { bgcolor: '#15803d' } }}
          >
            {settling ? 'Settling…' : 'Settle Now'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Remark popup (2026-11-24) — mandatory "what was changed and why" before a real edit saves */}
      <Dialog
        open={editRemarkOpen || settleRemarkOpen}
        onClose={closeRemarkPopup}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <EditRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{settleRemarkOpen ? 'Settlement Remark' : 'What was changed?'}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Bill {(settleRemarkOpen ? settleRow?.billNo : editRow?.billNo) || ''}</Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={closeRemarkPopup}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={0.75} sx={{ mt: 1 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Remark *</Typography>
            <TextField
              fullWidth
              multiline
              minRows={3}
              autoFocus
              placeholder={settleRemarkOpen ? 'Write a remark for this settlement' : 'Why was this bill changed?'}
              value={editRemark}
              onChange={(e) => setEditRemark(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={closeRemarkPopup} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button
            variant="contained"
            disabled={!editRemark.trim()}
            onClick={() => (settleRemarkOpen ? doSettle(editRemark.trim()) : doEditSave(editRemark.trim()))}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Bill Details Dialog — guest / company / payment-method correction (SUPER_ADMIN + MANAGER only) */}
      <Dialog
        open={Boolean(editRow)}
        onClose={closeEditDialog}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <PersonRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Edit Bill Details</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editRow?.billNo} · {editRow ? tableDisplayName(editRow) : ''}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={closeEditDialog} disabled={editSaving}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          {/* Post-Print Bill Lockdown (2026-09-11, agent.md) — Guest/Company/Hotel-Tag "content"
              fields below are Company-Admin-only once finalBillPrinted; Bill Date + Payment Method
              further down stay open to any role that can reach this dialog, since those aren't
              changes to what the guest was billed. */}
          {(!editRow?.finalBillPrinted || isSuperAdmin) && (
          <>
          {discountEditEnabled && (
            <EditBillDiscount
              row={editRow}
              form={editDiscount}
              onChange={setEditDiscount}
              reasonRequired={Boolean(printConfig?.discountReasonMandatory)}
            />
          )}
          <Stack spacing={0.75} sx={{ mb: 1.5 }}>
            <Typography variant="overline" sx={{ fontWeight: 800, color: '#4f46e5', fontSize: 11, letterSpacing: '0.6px' }}>
              Guest Details
            </Typography>
          </Stack>
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest Name</Typography>
                <TextField fullWidth size="small" value={editForm.custName}
                  onChange={(e) => setEditForm((f) => ({ ...f, custName: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone</Typography>
                <TextField fullWidth size="small" value={editForm.customerPhone}
                  onChange={(e) => setEditForm((f) => ({ ...f, customerPhone: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
          </Grid>
          </>
          )}

          <Divider sx={{ my: 2.5 }} />

          <Stack spacing={0.75} sx={{ mb: 1.5 }}>
            <Typography variant="overline" sx={{ fontWeight: 800, color: '#4f46e5', fontSize: 11, letterSpacing: '0.6px' }}>
              Bill Date
            </Typography>
          </Stack>
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Business Date — which day's reports this bill counts under
                </Typography>
                <TextField fullWidth size="small" type="date" value={editForm.businessDate}
                  InputLabelProps={{ shrink: true }}
                  onChange={(e) => setEditForm((f) => ({ ...f, businessDate: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            {editForm.businessDate !== editOriginalBusinessDate && (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
                    Reason for Bill Date Change *
                  </Typography>
                  <TextField fullWidth size="small" value={editBusinessDateReason}
                    placeholder="e.g. Guest paid a day late, correcting to actual date"
                    onChange={(e) => setEditBusinessDateReason(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Stack>
              </Grid>
            )}
          </Grid>

          {(!editRow?.finalBillPrinted || isSuperAdmin) && (
          <>
          <Divider sx={{ my: 2.5 }} />

          <Stack spacing={0.75} sx={{ mb: 1.5 }}>
            <Typography variant="overline" sx={{ fontWeight: 800, color: '#4f46e5', fontSize: 11, letterSpacing: '0.6px' }}>
              Company Details
            </Typography>
          </Stack>
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company Name</Typography>
                <TextField fullWidth size="small" value={editForm.companyName}
                  onChange={(e) => setEditForm((f) => ({ ...f, companyName: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              {/* GstinField has its own floating label + checksum validation + auto-fill —
                  matches ProcessPaymentDialog.jsx's usage (no wrapping Typography caption,
                  unlike the plain TextFields around it — this is that component's own
                  established exception to the static-label convention). */}
              <GstinField
                fullWidth size="small"
                label="GSTIN"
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
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Billing Address</Typography>
                <TextField fullWidth size="small" multiline minRows={2} value={editForm.billingAddress}
                  onChange={(e) => setEditForm((f) => ({ ...f, billingAddress: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            {/* GST auto-lookup fields (2026-08-23) — auto-filled by GstinField.onAutoFill above,
                always manually editable too (same convention as ProcessPaymentDialog.jsx — a
                tenant without GST-lookup configured, or a lookup miss, still needs to type these
                in by hand; required for GST e-invoice generation). */}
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

          {hasHotelModule && (
            <>
              <Divider sx={{ my: 2.5 }} />
              <Stack spacing={0.75} sx={{ mb: 1.5 }}>
                <Typography variant="overline" sx={{ fontWeight: 800, color: '#1565c0', fontSize: 11, letterSpacing: '0.6px' }}>
                  Hotel Room Tag
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Fixes a bill mistakenly posted/tagged to the wrong room — does not change how or
                  whether it's paid.
                </Typography>
              </Stack>
              <Autocomplete
                options={editHotelBookings}
                getOptionLabel={(b) => (b._id === NONE_ROOM_OPTION._id ? 'Not Applicable' : `Room ${b.room?.roomNumber || '?'} — ${b.guestName}`)}
                isOptionEqualToValue={(opt, val) => opt._id === val._id}
                value={editSelectedRoom}
                onChange={(_, val) => setEditSelectedRoom(val)}
                loading={editRoomLoading}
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
            </>
          )}
          </>
          )}

          <Divider sx={{ my: 2.5 }} />

          <Stack spacing={0.75} sx={{ mb: 1.5 }}>
            <Typography variant="overline" sx={{ fontWeight: 800, color: '#4f46e5', fontSize: 11, letterSpacing: '0.6px' }}>
              Payment Method
            </Typography>
          </Stack>

          <Stack direction="row" justifyContent="space-between" alignItems="center"
            sx={{ p: 1.25, mb: 1.5, borderRadius: 2, border: '1px solid rgba(148,163,184,0.2)' }}>
            <Box>
              <Typography variant="subtitle2" fontWeight={700}>Split Payment</Typography>
              <Typography variant="caption" color="text.secondary">Record as multiple methods</Typography>
            </Box>
            <Switch checked={isEditSplit} onChange={(e) => setIsEditSplit(e.target.checked)} color="warning" />
          </Stack>

          {isEditSplit && (
            <Stack spacing={1.5} sx={{ mb: 1 }}>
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
                        <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    )}
                  </Stack>
                  {/* Per-leg reference details (2026-08-13) — Bank Transfer required, UPI/Card
                      optional, matching the whole-bill correction's own optionality. */}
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
              {editSplitLegs.some((p) => p.method === 'btc') && !editForm.custName.trim() && !editForm.companyName.trim() && (
                <Typography variant="caption" sx={{ color: 'error.main', fontWeight: 600 }}>
                  Customer Name or Company Name (above) is required for the BTC split leg.
                </Typography>
              )}
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Button size="small" onClick={() => setEditSplitLegs((prev) => [...prev, emptyEditSplitLeg('cash')])}
                  sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
                  + Add Split
                </Button>
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  ₹{editSplitLegs.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0).toFixed(2)} of ₹{Math.round(Number(editRow?.amount) || 0)}
                </Typography>
              </Stack>
            </Stack>
          )}

          {!isEditSplit && (
          <>
          <Grid container spacing={1}>
            {[
              { id: 'cash',   label: 'Cash',   color: '#16A34A' },
              { id: 'card',   label: 'Card',   color: '#2563EB' },
              { id: 'upi',    label: 'UPI',    color: '#7C3AED' },
              { id: 'wallet', label: 'Wallet',  color: '#D97706' },
              { id: 'check',  label: 'Cheque', color: '#0891B2' },
              { id: 'banktransfer', label: 'Bank Transfer', color: '#0EA5E9' },
              { id: 'hoadvance', label: 'HO Advance', color: '#9333EA' },
              { id: 'btc', label: 'BTC', color: '#F7931A' },
            ].map((m) => (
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

          {!isEditSplit && editForm.paymentMethod === 'check' && (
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

          {!isEditSplit && editForm.paymentMethod === 'banktransfer' && (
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

          {!isEditSplit && editForm.paymentMethod === 'upi' && (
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
                    <TextField fullWidth select size="small" value={editUpiApp} onChange={(e) => setEditUpiApp(e.target.value)}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                      <MenuItem value="">—</MenuItem>
                      {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
                    </TextField>
                  </Stack>
                </Grid>
              </Grid>
            </Collapse>
          )}

          {!isEditSplit && editForm.paymentMethod === 'card' && (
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
          </>
          )}
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" disabled={editSaving} onClick={closeEditDialog} sx={{ borderRadius: 2 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={editSaving}
            onClick={handleEditSave}
            startIcon={editSaving ? <CircularProgress size={14} sx={{ color: '#fff' }} /> : null}
            sx={{
              borderRadius: 2, px: 3,
              background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}
          >
            {editSaving ? 'Saving…' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      <EditLogDialog open={Boolean(logRow)} entries={mergeBillEditLog(logRow)} subtitle={logRow ? `Bill: ${logRow.billNo}` : null} onClose={() => setLogRow(null)} />

      {/* Cancel/Void Bill (2026-08-09) — reason mandatory, no tenant-level opt-out (unlike
          Discount Reason Mandatory, which is toggle-gated). SUPER_ADMIN + MANAGER only, same as
          Edit Bill Details / Change Room above. */}
      <Dialog open={Boolean(voidRow)} onClose={() => { if (!voidSubmitting) { setVoidRow(null); setVoidReason(''); } }}
        fullScreen={isMobile} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <CancelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Cancel Bill</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3, wordBreak: 'break-all' }}>
                    {voidRow?.billNo}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => { if (!voidSubmitting) { setVoidRow(null); setVoidReason(''); } }}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              This permanently cancels the bill — it stops counting toward collectable/pending
              totals everywhere (Guest Account, hotel checkout, reports). It does not affect the
              kitchen order itself. This cannot be undone from here.
            </Typography>
            {voidRow && (
              <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary' }}>
                  {voidRow.tableName || voidRow.tableCode}{voidRow.hotelRoomNumber ? ` · Room ${voidRow.hotelRoomNumber}` : ''}
                </Typography>
                <Typography sx={{ fontWeight: 800, color: '#DC2626' }}>₹{Math.round(voidRow.amount)}</Typography>
              </Box>
            )}
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for Cancellation *</Typography>
              <TextField fullWidth multiline minRows={2} autoFocus
                placeholder="e.g. Duplicate bill, posted to wrong room, guest cancelled order…"
                value={voidReason} onChange={(e) => setVoidReason(e.target.value)}
                error={!voidReason.trim()}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }}
            onClick={() => { if (!voidSubmitting) { setVoidRow(null); setVoidReason(''); } }}>
            Back
          </Button>
          <Button variant="contained" disabled={voidSubmitting || !voidReason.trim()} onClick={handleVoidBill}
            startIcon={voidSubmitting ? <CircularProgress size={16} color="inherit" /> : <CancelRoundedIcon />}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)',
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {voidSubmitting ? 'Cancelling…' : 'Confirm Cancellation'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Cancel E-Invoice (2026-08-23) — reason mandatory, SUPER_ADMIN only (reverses a filed GST
          record). Only reachable within NIC's 24h window; the server rejects it past that and the
          reason must be to file a Credit Note on the GST portal instead. */}
      <Dialog open={Boolean(einvoiceCancelRow) && !einvoiceGateAction} onClose={() => { if (!einvoiceCancelSubmitting) { setEinvoiceCancelRow(null); setEinvoiceCancelReason(''); } }}
        fullScreen={isMobile} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)', px: 3, py: 2.5 }}>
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
              <IconButton size="small" onClick={() => { if (!einvoiceCancelSubmitting) { setEinvoiceCancelRow(null); setEinvoiceCancelReason(''); } }}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              This cancels the IRN with the GST portal (only possible within 24 hours of
              generation). The bill itself is unaffected — this only reverses the e-invoice
              filing. This cannot be undone from here.
            </Typography>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for Cancellation *</Typography>
              <TextField fullWidth multiline minRows={2} autoFocus
                placeholder="e.g. Wrong GSTIN entered, duplicate generation…"
                value={einvoiceCancelReason} onChange={(e) => setEinvoiceCancelReason(e.target.value)}
                error={!einvoiceCancelReason.trim()}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }}
            onClick={() => { if (!einvoiceCancelSubmitting) { setEinvoiceCancelRow(null); setEinvoiceCancelReason(''); } }}>
            Back
          </Button>
          <Button variant="contained" disabled={einvoiceCancelSubmitting || !einvoiceCancelReason.trim()} onClick={handleCancelEinvoice}
            startIcon={einvoiceCancelSubmitting ? <CircularProgress size={16} color="inherit" /> : <HighlightOffRoundedIcon />}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)',
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {einvoiceCancelSubmitting ? 'Cancelling…' : 'Confirm Cancellation'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Post-Print Bill Lockdown — Operation Menu (2026-09-11, agent.md) — Company-Admin-only
          consolidation of Cancel Bill / Generate-Cancel E-Invoice once a bill's Final Bill has been
          printed; one shared Menu instance, keyed by `opsMenuRow`. */}
      <Menu
        anchorEl={opsMenuAnchorEl}
        open={Boolean(opsMenuAnchorEl)}
        onClose={closeOpsMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {opsMenuRow && canVoidBilling && opsMenuRow.einvoiceStatus !== 'generated' && (
          <MenuItem onClick={() => { const row = opsMenuRow; closeOpsMenu(); setVoidRow(row); setVoidReason(''); }}>
            <CancelRoundedIcon sx={{ fontSize: 16, mr: 1, color: '#DC2626' }} /> Cancel Bill
          </MenuItem>
        )}
        {opsMenuRow && printConfig?.einvoiceEnabled && opsMenuRow.gstin && opsMenuRow.einvoiceStatus === 'none' && !isBarBill(opsMenuRow) && canGenerateEinvoice && (
          <MenuItem disabled={einvoiceGeneratingId === opsMenuRow.txId}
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

      {/* Send Bill by Email dialog */}
      <Dialog open={!!emailBillRow} onClose={() => { setEmailBillRow(null); setEmailBillInput(''); }} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)', px: 3, py: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box sx={{ width: 38, height: 38, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <EmailRoundedIcon sx={{ fontSize: 20, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>Send Bill by Email</Typography>
                  <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.75)' }}>{emailBillRow?.billNo || ''}</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => { setEmailBillRow(null); setEmailBillInput(''); }}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Customer Email *</Typography>
            <TextField fullWidth size="small" placeholder="customer@example.com" value={emailBillInput}
              onChange={(e) => setEmailBillInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSendBillEmail(); }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => { setEmailBillRow(null); setEmailBillInput(''); }} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" disabled={!emailBillInput.trim() || emailBillSending} onClick={handleSendBillEmail}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {emailBillSending ? 'Sending…' : 'Send Email'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
