import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchHotelTransactions, fetchWalkInTransactions } from '../../../store/slices/hotel';
import { fetchBanquetReservationsData } from '../../../store/slices/banquet';
import { fetchDashboardSummary, fetchBillingRegister } from '../../../api/restaurant';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import { gstRateEachSide } from '../../../utils/hotelGst';
import useAuth from '../../../hooks/useAuth';
import { normalizeRole } from '../../../utils/accessControl';
import { openSnackbar } from '../../../store/slices/snackbar';
import { lockDayEnd, unlockDayEnd } from '../../../api/businessDate';
import { fetchBusinessDate } from '../../../store/slices/businessDate';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SavingsRoundedIcon from '@mui/icons-material/SavingsRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';

// Deep navy — a "financial close" report deserves its own serious, distinct identity
// rather than borrowing a transactional-module color like the other reports this session.
const HEADER_GRADIENT = 'linear-gradient(135deg, #0d1b2a 0%, #1b3a5c 100%)';
const BUCKETS = [
  { key: 'day',   label: 'For The Day' },
  { key: 'month', label: 'For The Month' },
  { key: 'year',  label: 'For The Year' },
];

function money(n) {
  const v = Number(n) || 0;
  return v === 0 ? '—' : v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtD(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fyStartYear(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}

const blankCell = () => ({ amount: 0, allowance: 0, net: 0 });
function addLine(target, amount, allowance = 0) {
  target.amount += amount;
  target.allowance += allowance;
  target.net += amount - allowance;
}

const ADV_PM_KEYS = ['cash', 'card', 'upi', 'btc', 'banktransfer', 'cheque', 'wallet', 'hoadvance'];
const ADV_PM_LABELS = { cash: 'Future Booking Advance — Cash', card: 'Future Booking Advance — Card', upi: 'Future Booking Advance — UPI', btc: 'Future Booking Advance — BTC', banktransfer: 'Future Booking Advance — Bank Transfer', cheque: 'Future Booking Advance — Cheque', wallet: 'Future Booking Advance — Wallet', hoadvance: 'HO Office Advance' };
function normalizeAdvPm(m) {
  const s = String(m || '').toLowerCase().trim();
  if (s === 'hoadvance') return 'hoadvance';
  if (s === 'card' || s.includes('credit') || s.includes('debit')) return 'card';
  if (s === 'upi' || s.includes('upi') || s.includes('gpay') || s.includes('paytm') || s.includes('phonepe') || s.includes('phone')) return 'upi';
  if (s === 'banktransfer' || s.includes('bank') || s.includes('transfer') || s.includes('neft') || s.includes('imps') || s.includes('rtgs')) return 'banktransfer';
  if (s === 'cheque' || s === 'check') return 'cheque';
  if (s === 'wallet') return 'wallet';
  if (s === 'btc' || s.includes('btc')) return 'btc';
  return 'cash';
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js).
//    No separate totals row is passed — every row already ends in a "Total (X)" line and the
//    very last row is the grand "Total (F)", so this report's own structure already satisfies the
//    "totals at the bottom" requirement (agent.md) without a duplicate footer row.
//    `section` (2026-08-22) is never actually rendered as its own column — handleExportPdf/
//    handleExportExcel below pass groupByColumnIndex/groupByKey so it becomes a full-width
//    section header row instead, matching the on-screen table. Still declared here (not removed)
//    because buildExportRows()/EXPORT_COLUMNS still need somewhere to carry the value through to
//    those grouping options. ──
const EXPORT_COLUMNS = [
  { key: 'section',    header: 'Section',         align: 'left',  width: 16 },
  { key: 'label',      header: 'Description',     align: 'left',  width: 30 },
  { key: 'dayAmt',     header: 'Day Amount',      align: 'right', width: 13 },
  { key: 'dayAllow',   header: 'Day Allowance',   align: 'right', width: 13 },
  { key: 'dayNet',     header: 'Day NET',         align: 'right', width: 12 },
  { key: 'monthAmt',   header: 'Month Amount',    align: 'right', width: 13 },
  { key: 'monthAllow', header: 'Month Allowance', align: 'right', width: 14 },
  { key: 'monthNet',   header: 'Month NET',       align: 'right', width: 12 },
  { key: 'yearAmt',    header: 'Year Amount',     align: 'right', width: 13 },
  { key: 'yearAllow',  header: 'Year Allowance',  align: 'right', width: 13 },
  { key: 'yearNet',    header: 'Year NET',        align: 'right', width: 12 },
];

function aggregateHotelTx(txs) {
  const roomSales = blankCell();
  const planSales = blankCell();
  const otherCharges = blankCell();
  let cgst = 0, sgst = 0;
  const collections = { cash: 0, card: 0, upi: 0, wallet: 0, cheque: 0, btc: 0, banktransfer: 0, advance: 0 };

  txs.forEach((t) => {
    // roomCharges is the combined room+plan total captured at checkout; planCharges (added
    // 2026-07-05) is the food-plan slice of it, tracked separately so Room Sales below can be
    // pure room revenue. planCharges is 0 on any bill settled before this field existed, so
    // Room Sales for those older dates still shows the old blended figure — a real historical
    // gap, not a bug (the split was never captured for them).
    const plan = Number(t.planCharges) || 0;
    addLine(roomSales, (Number(t.roomCharges) || 0) - plan, Number(t.discountAmount) || 0);
    addLine(planSales, plan);
    const extra = (t.extraCharges || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
    addLine(otherCharges, extra);
    cgst += Number(t.cgstAmount) || 0;
    sgst += Number(t.sgstAmount) || 0;
    collections.advance += Number(t.advancePaid) || 0;

    if (t.splitPayments?.length) {
      t.splitPayments.forEach((sp) => {
        const m = String(sp.method || '').toLowerCase();
        if (collections[m] !== undefined) collections[m] += Number(sp.amount) || 0;
      });
    } else if (collections[t.paymentMethod] !== undefined) {
      collections[t.paymentMethod] += Number(t.totalPaid) || 0;
    }
  });

  return { roomSales, planSales, otherCharges, cgst, sgst, collections };
}

// Categories whose name signals an alcoholic/bar item — matched against both the raw category
// key and its display label, since tenants name this master field freely (agent.md — no fixed
// "isBar" flag exists on MenuItem, so this is a heuristic, not a stored classification).
const BAR_KEYWORDS = ['bar', 'liquor', 'alcohol', 'wine', 'beer'];

// Splits restaurant revenue into Food Sale / Bar Sale by menu-item category. Reads
// byCategory, including room-service orders (even ones Posted to Room) — fixed 2026-08-10.
// This used to read a byCategoryExRoomService field that excluded Post-to-Room orders on the
// assumption hotel checkout later re-counts that revenue elsewhere in this report; verified that
// assumption is false (checkout never itemizes a Post-to-Room restaurant bill into any
// HotelTransaction field, see getDashboardSummary's comment) — that field was excluding real
// revenue from Food/Bar Sale with nothing ever picking it up instead, silently losing it from the
// report entirely rather than avoiding a double-count. Any tenant with no category matching the
// bar keywords simply gets Bar Sale = 0 and everything under Food Sale — a real zero (no bar
// sales), not a fabricated split.
// Turns a { day: {cgst,sgst}, month: {...}, year: {...} } bucket object into TripleRow's
// { day: {amount,allowance,net}, ... } cell shape for one tax field — shared by every per-head
// Taxes row (2026-08-24) so each row isn't hand-building the same three-bucket object literal.
function gstRowCells(byBucket, field) {
  const cells = {};
  BUCKETS.forEach(({ key }) => {
    const v = Number(byBucket[key]?.[field]) || 0;
    cells[key] = { amount: v, allowance: 0, net: v };
  });
  return cells;
}

function foodAndBarSaleFromSummary(summary) {
  const byCat = summary?.byCategory || {};
  let food = 0, bar = 0;
  Object.entries(byCat).forEach(([key, data]) => {
    const amount = Number(data?.amount) || 0;
    const isBar = BAR_KEYWORDS.some((kw) => key.includes(kw) || String(data?.label || '').toLowerCase().includes(kw));
    if (isBar) bar += amount; else food += amount;
  });
  return { food, bar };
}

export default function DayEndReport() {
  const dispatch  = useDispatch();
  const navigate  = useNavigate();
  const { printConfig, user } = useAuth();
  const canLockDayEnd = ['super admin', 'super-admin', 'admin', 'manager'].includes(normalizeRole(user?.role));
  // Unlock (2026-10-31, agent.md) — SUPER_ADMIN only, tighter than the lock gate above (matches
  // the server route's own checkAccess([ROLES.SUPER_ADMIN])).
  const canUnlockDayEnd = ['super admin', 'super-admin'].includes(normalizeRole(user?.role));
  const [dayEndLocking, setDayEndLocking] = useState(false);
  const [dayEndUnlocking, setDayEndUnlocking] = useState(false);
  const lockedThrough = useSelector((s) => s.businessDate.lockedThrough);
  const rawTx       = useSelector((s) => s.hotel.transactions);
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const rawWalkIn   = useSelector((s) => s.hotel.walkInTransactions);
  const rawBanquet  = useSelector((s) => s.banquet.reservations);
  const txLoading   = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);
  const [drillDown, setDrillDown] = useState({ open: false, key: '', label: '' });
  const [drillRestBills, setDrillRestBills] = useState([]);
  const [drillLoading, setDrillLoading]     = useState(false);

  const today = useMemo(() => toLocalDateStr(new Date()), []);
  // Business Date (2026-08-11) — bills are now bucketed by businessDate, not the wall-clock date
  // (see `paid()` below), and businessDate can be manually advanced ahead of (or left behind) the
  // real calendar date. Day End Report exists specifically to reconcile a given business day, so
  // it must default to whatever the CURRENT business date is, not `today` — otherwise, the moment
  // staff advance the business date, the report's default view silently shows nothing under every
  // Collections/Taxes field (asOnDate no longer matches any bill's businessDate). Falls back to
  // `today` only until the businessDate slice has loaded (MainLayout fetches it app-wide on
  // mount, so this is normally already resolved by the time this page is reached).
  const businessDate = useSelector((s) => s.businessDate.date);
  const [asOnDate, setAsOnDate] = useState(businessDate || today);
  const businessDateSynced = useRef(false);
  useEffect(() => {
    if (businessDate && !businessDateSynced.current) {
      setAsOnDate(businessDate);
      businessDateSynced.current = true;
    }
  }, [businessDate]);

  useEffect(() => {
    dispatch(fetchHotelTransactions({}));
    dispatch(fetchBookings({})); // for the occupied-room accrual below — see accrualEntries
    dispatch(fetchWalkInTransactions({})); // Other Sales — individually-billed Other Services, §43.6
    dispatch(fetchBanquetReservationsData()); // Banquet Sales accrual, §43.6
  }, [dispatch]);

  // ── Bucket date ranges — Month/Year are MTD/YTD as of asOnDate, not full future periods,
  //    since this is a revenue-recognized (cash-basis) report — you can't report money
  //    collected on days that haven't happened yet. ──
  const monthStart = asOnDate.slice(0, 8) + '01';
  const fyYear     = fyStartYear(asOnDate);
  const fyStart    = `${fyYear}-04-01`;

  // Room/Plan Sales drill-down into Booking Register (2026-08-24, user request) — clicking the Day
  // or Month figure jumps to Booking Register pre-filtered to the matching stockGroup
  // (BookingRegisterReport.jsx's own "Room Sales"/"Plan Sales" dropdown values) and date range:
  // Day = that single date, Month = month-start through asOnDate (MTD, matching this report's own
  // Month bucket definition above). Year deliberately has no link yet (on hold, user's own
  // instruction) — returns null, which TripleRow treats as "not clickable" for that cell.
  const buildBookingRegisterLink = useCallback((itemFilter, bucketKey) => {
    const params = new URLSearchParams({ itemFilter });
    if (bucketKey === 'day') {
      params.set('arrivalDate', asOnDate);
    } else if (bucketKey === 'month') {
      params.set('arrivalDate', monthStart);
      params.set('arrivalUpTo', asOnDate);
    } else {
      return null;
    }
    return `/hotel/report/booking-register?${params.toString()}`;
  }, [asOnDate, monthStart]);
  const roomSalesRegisterLink = useCallback((bucketKey) => buildBookingRegisterLink('ROOM SALES', bucketKey), [buildBookingRegisterLink]);
  const planSaleRegisterLink  = useCallback((bucketKey) => buildBookingRegisterLink('PLAN SALES', bucketKey), [buildBookingRegisterLink]);
  // Extra Bed drill-down (2026-11-01, agent.md, same request as Room Sales/Plan Sales above) —
  // 'EXTRA BED SALES' matches BookingRegisterReport.jsx's own Item Wise dropdown value and
  // r.stockGroup for its Extra Bed Sales rows.
  const extraBedRegisterLink  = useCallback((bucketKey) => buildBookingRegisterLink('EXTRA BED SALES', bucketKey), [buildBookingRegisterLink]);
  // Suspense drill-down (2026-10-29, user request) — same Day/Month link shape as the two above,
  // but no itemFilter (Suspense sums Room Sales + Plan Sale + Extra Bed Sales together, so leaving
  // itemFilter blank shows every stock-group line — the "bifurcation" of the Suspense figure) and
  // with paymentFilter=pending added so Booking Register lands pre-narrowed to exactly the same
  // not-yet-billed rows Suspense itself counted (BookingRegisterReport.jsx's own Pending chip —
  // isPending = isCheckedIn, the identical condition suspenseByBucket above uses, 2026-10-29 fix).
  const suspenseRegisterLink = useCallback((bucketKey) => {
    const params = new URLSearchParams({ paymentFilter: 'pending' });
    if (bucketKey === 'day') {
      params.set('arrivalDate', asOnDate);
    } else if (bucketKey === 'month') {
      params.set('arrivalDate', monthStart);
      params.set('arrivalUpTo', asOnDate);
    } else {
      return null;
    }
    return `/hotel/report/booking-register?${params.toString()}`;
  }, [asOnDate, monthStart]);

  // Banquet drill-down into Invoice List (2026-08-24, user request) — Day only, per the user's
  // own instruction (no Month/Year link for this one). Filters by fromDate (function's own event
  // date, 2026-09-03) — same field this report's own Banquet bucket (validBanquet below) is now
  // bucketed by, so the list always shows exactly what this figure counted for that date.
  const banquetInvoiceListLink = useCallback((bucketKey) => {
    if (bucketKey !== 'day') return null;
    const params = new URLSearchParams({ dateFrom: asOnDate, dateTo: asOnDate });
    return `/banquet/invoice?${params.toString()}`;
  }, [asOnDate]);

  // Food Sale / Bar Sale drill-down into Consolidated Report (2026-08-24, user request) — both
  // route to the same source=restaurant filter (ConsolidatedBillingReport.jsx has no separate
  // food-vs-bar filter to distinguish them further, and the user didn't ask for one — just
  // "source should be restaurant"). Day = that single date, Month = month-start through asOnDate
  // (MTD, matching this report's own Month bucket), same convention as every other drill-down
  // above. Year deliberately has no link (on hold, same as every other row so far).
  const restaurantConsolidatedLink = useCallback((bucketKey) => {
    const params = new URLSearchParams({ source: 'restaurant' });
    if (bucketKey === 'day') {
      params.set('dateFrom', asOnDate);
      params.set('dateTo', asOnDate);
    } else if (bucketKey === 'month') {
      params.set('dateFrom', monthStart);
      params.set('dateTo', asOnDate);
    } else {
      return null;
    }
    return `/hotel/report/consolidated-billing?${params.toString()}`;
  }, [asOnDate, monthStart]);

  const [restSummary, setRestSummary] = useState({ day: null, month: null, year: null });
  const [restLoading, setRestLoading] = useState(false);

  const loadRestaurant = useCallback(async () => {
    setRestLoading(true);
    try {
      const [day, month, year] = await Promise.all([
        fetchDashboardSummary({ dateFrom: asOnDate,   dateTo: asOnDate,   withPaidAtCollections: true }),
        fetchDashboardSummary({ dateFrom: monthStart, dateTo: asOnDate,   withPaidAtCollections: true }),
        fetchDashboardSummary({ dateFrom: fyStart,    dateTo: asOnDate,   withPaidAtCollections: true }),
      ]);
      setRestSummary({ day, month, year });
    } catch {
      setRestSummary({ day: null, month: null, year: null });
    } finally {
      setRestLoading(false);
    }
  }, [asOnDate, monthStart, fyStart]);

  useEffect(() => { loadRestaurant(); }, [loadRestaurant]);

  // Business Date (2026-08-11) — prefer the shared operating-day label a bill was actually
  // stamped with (server/utils/businessDate.js) over paidAt's literal timestamp, so a bill rung
  // up at 12:30 AM still lands on the previous day's report if staff hadn't rolled the date yet.
  // Falls back to a paidAt-derived local date for records that predate this field (agent.md §8).
  // paidAt comes over the wire as a UTC ISO string — slicing the first 10 chars would bucket a
  // bill settled ~00:00–05:29 IST (UTC+5:30) onto the PREVIOUS calendar day (real bug, fixed
  // 2026-07-13). Must convert to the browser's local calendar date the same way `asOnDate`/
  // `today` already are (toLocalDateStr), not read UTC digits directly.
  const paid = (t) => t.businessDate || (t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : null);
  const validTx = useMemo(() => rawTx.filter((t) => t.status !== 'void'), [rawTx]);
  const validWalkIn = useMemo(() => rawWalkIn.filter((t) => t.status !== 'void'), [rawWalkIn]);

  // Other Services bills actually bundled into some hotel checkout's own settlement (2026-10-29,
  // fix follow-up — HotelWalkInTransaction has no settledViaHotel-equivalent flag the way
  // PosTransaction does, so "bundled" can only be told apart from "settled standalone at the
  // counter" by checking HotelTransaction.otherServiceBillIds directly). A bundled bill's money is
  // already inside its parent hotel transaction's own totalPaid/splitPayments (hotelCollByPaidAt
  // below sums that lump sum whole, same "lumped onto one row" convention Day End already uses for
  // bundled restaurant bills) — counting it AGAIN via settledMethod would double it. Confirmed
  // live: SLGMIS/26/583 is bundled into SLGFOM/26/2240 and was being double-counted before this.
  //
  // Maps walk-in bill id -> parent hotel transaction's own paidAt date string (2026-10-29,
  // mismatch fix). Previously a flat Set built from validTx unbounded by date — since validTx is
  // fetched with no date filter at all (fetchHotelTransactions({}), line ~219), that Set carried
  // EVERY bundling relationship ever recorded, for all time. A walk-in bill genuinely paid (and
  // thus bucketed) on day X but flagged as bundled into a parent checkout that itself paid on a
  // DIFFERENT day Y was then treated as "already counted elsewhere" on day X and silently dropped
  // from day X's totals — but its money was never actually inside day Y's lump sum either, because
  // a true bundle is one single payment event: parent and child always share the same paidAt.
  // Confirmed live: SLGMIS/26/545 (₹3,780 card) missing from Day End's 14-Oct Card total while
  // Cashier Report (whose own bundled-check is scoped to the requested date range, not global —
  // reportController.js getCashierReport) counted it correctly. Comparing the parent's paidAt date
  // against each walk-in bill's own paidAt date below (at each isBundledViaHotel call site) now
  // only treats a bill as bundled when they genuinely share a paid date.
  // Declared here (ahead of drillWalkinBills/walkinCollByPaidAt, both of which read it) — TDZ,
  // agent.md §11.
  const bundledOtherServiceParentDate = useMemo(() => {
    const map = new Map();
    validTx.forEach((t) => {
      const parentDate = t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : null;
      if (!parentDate) return;
      (t.otherServiceBillIds || []).forEach((id) => map.set(String(id), parentDate));
    });
    return map;
  }, [validTx]);

  const handleOpenDrillDown = useCallback(async (key, label) => {
    setDrillDown({ open: true, key, label });
    setDrillRestBills([]);
    setDrillLoading(true);
    try {
      const bills = await fetchBillingRegister({ dateFrom: asOnDate, dateTo: asOnDate, paymentMethod: key, dateMode: 'settlement' });
      setDrillRestBills(bills);
    } catch {
      setDrillRestBills([]);
    } finally {
      setDrillLoading(false);
    }
  }, [asOnDate]);

  // Walk-in (Other Services) bill id -> {billNo, amount} (2026-10-29, FO-bill-own-amount fix,
  // explicit user decision). A guest paying one swipe for the room + a bundled restaurant/Other
  // Services bill does not make the room bill's OWN amount equal to the whole swipe — same as
  // "FO 100 + Res 50, paid together as 150" must still show FO's own row as 100, not 150. Used
  // below to break a bundled hotel checkout back into its real component bills for display, each
  // with its own amount — total across the emitted rows is unchanged (still equals the real swipe),
  // only how it's split across rows changes.
  const walkInAmtById = useMemo(() => {
    const map = new Map();
    validWalkIn.forEach((t) => map.set(String(t._id), { billNo: t.billNo, amount: Number(t.totalAmount) || 0 }));
    return map;
  }, [validWalkIn]);

  const drillHotelBills = useMemo(() => {
    if (!drillDown.open) return [];
    const key = drillDown.key;
    return validTx
      // Bucketed by paidAt (2026-10-29 fix, same as drillWalkinBills), NOT paid()/businessDate —
      // matches hotelCollByPaidAt above, the actual source of the summary figure this drill-down
      // is supposed to explain. The two can disagree for a bill whose businessDate and paidAt land
      // on different calendar dates — invisible on a settled past day (both have converged by
      // then) but real on a still-live "today".
      .filter((t) => t.paidAt && toLocalDateStr(new Date(t.paidAt)) === asOnDate)
      .flatMap((t) => {
        if (key === 'advance') {
          const amt = Number(t.advancePaid) || 0;
          return amt > 0 ? [{ billNo: t.billNo, guestName: t.guestName, roomNumber: t.roomNumber, amount: amt, paidAt: t.paidAt }] : [];
        }
        // legAmount = however much of the full checkout this specific payment method (key) covers
        // — the whole totalPaid for a single-method bill, or just that one split leg.
        let legAmount = null;
        if (t.splitPayments?.length) {
          const sp = t.splitPayments.find((s) => String(s.method || '').toLowerCase() === key);
          legAmount = sp ? Number(sp.amount) || 0 : null;
        } else if (String(t.paymentMethod || '').toLowerCase() === key) {
          legAmount = Number(t.totalPaid) || 0;
        }
        if (legAmount === null) return [];
        // Bundled restaurant/Other-Services bills inside THIS checkout, scaled to this leg's share
        // of the whole swipe (fraction=1 for the common single-method case, so the split math below
        // is a no-op and each component keeps its own exact real amount).
        const fullTotal = Number(t.totalPaid) || Number(t.totalAmount) || 0;
        const fraction = fullTotal > 0 ? legAmount / fullTotal : 0;
        const restBills = (Array.isArray(t.restaurantBillIds) ? t.restaurantBillIds : [])
          .map((rb) => ({
            billNo: rb.billNo || '—',
            guestName: `↳ ${t.guestName || '—'} (bundled)`,
            roomNumber: t.roomNumber,
            amount: Math.round(((Number(rb.roomPostAmount) || Number(rb.totalPaid) || 0)) * fraction),
            paidAt: t.paidAt,
          }))
          .filter((r) => r.amount > 0);
        const walkinBundled = (Array.isArray(t.otherServiceBillIds) ? t.otherServiceBillIds : [])
          .map((id) => walkInAmtById.get(String(id)))
          .filter(Boolean)
          .map((w) => ({
            billNo: w.billNo || '—',
            guestName: `↳ ${t.guestName || '—'} (bundled)`,
            roomNumber: t.roomNumber,
            amount: Math.round(w.amount * fraction),
            paidAt: t.paidAt,
          }))
          .filter((r) => r.amount > 0);
        const bundledTotal = restBills.reduce((s, r) => s + r.amount, 0) + walkinBundled.reduce((s, r) => s + r.amount, 0);
        const roomOnlyAmount = Math.max(0, legAmount - bundledTotal);
        return [
          { billNo: t.billNo, guestName: t.guestName, roomNumber: t.roomNumber, amount: roomOnlyAmount, paidAt: t.paidAt },
          ...restBills,
          ...walkinBundled,
        ];
      });
  }, [drillDown.open, drillDown.key, validTx, asOnDate, walkInAmtById]); // eslint-disable-line react-hooks/exhaustive-deps

  const drillWalkinBills = useMemo(() => {
    if (!drillDown.open) return [];
    const key = drillDown.key;
    return validWalkIn
      // Bucketed by settledAt (falls back to paidAt), NOT paid()/businessDate — matches
      // walkinCollByPaidAt above, the actual source of the summary figure this drill-down is
      // supposed to explain. A bill billed one day but actually collected later must land under
      // its real collection day (2026-10-29, user-confirmed date-logic fix).
      .filter((t) => { const sd = t.settledAt || t.paidAt; return sd && toLocalDateStr(new Date(sd)) === asOnDate; })
      .flatMap((t) => {
        // Same settledMethod fallback + bundled-via-hotel exclusion as walkinCollByPaidAt above
        // (2026-10-29 fix) — this list must show exactly what that total counted, not a different,
        // narrower set that always skipped every 'room'-origin bill regardless of whether it was
        // actually (and solely) settled standalone. Bundled only counts when the parent checkout's
        // own paidAt date matches this bill's paidAt date (2026-10-29 mismatch fix, see
        // bundledOtherServiceParentDate above) — a stale/cross-day bundle flag must not make real
        // money for THIS day vanish.
        const isBundledViaHotel = bundledOtherServiceParentDate.get(String(t._id)) === asOnDate;
        const effectivePm = (t.paymentMethod === 'room' && t.settled && !isBundledViaHotel) ? (t.settledMethod || '') : t.paymentMethod;
        if (t.splitPayments?.length) {
          const sp = t.splitPayments.find((s) => String(s.method || '').toLowerCase() === key);
          return sp ? [{ billNo: t.billNo, guestName: t.guestName, amount: Number(sp.amount) || 0, paidAt: t.paidAt }] : [];
        }
        if (String(effectivePm || '').toLowerCase() === key) {
          return [{ billNo: t.billNo, guestName: t.guestName, amount: Number(t.totalPaid) || 0, paidAt: t.paidAt }];
        }
        return [];
      });
  }, [drillDown.open, drillDown.key, validWalkIn, asOnDate, bundledOtherServiceParentDate]); // eslint-disable-line react-hooks/exhaustive-deps
  // Banquet Sales (§43.6; date basis switched 2026-09-03) — bucketed by fromDate, the function's
  // own event date, NOT the date the bill was raised (billBusinessDate/updatedAt, still the
  // fallback for records missing fromDate). A function is a real sale on the day it happened,
  // even if billed weeks later — explicit user decision; Tally/Billing Register deliberately kept
  // on billBusinessDate since GST filing keys off invoice date, not event date.
  // 'settlement_pending' (BTC) is included too (fixed 2026-08-10) — a BTC banquet sale is a real,
  // recognized sale the moment it's made, same as BTC is treated everywhere else in this app
  // (Restaurant/Hotel Billing Register); it used to only appear once someone later manually
  // settled it to 'paid', which could be days later and on a different date entirely.
  const validBanquet = useMemo(
    () => rawBanquet.filter((b) => b.billStatus === 'paid' || b.billStatus === 'settlement_pending'),
    [rawBanquet]
  );

  // Bucket-membership helper — which of day/month/year (as of asOnDate) a given local date string
  // falls into. Shared by Other Sales and Banquet Sales below so both use identical MTD/YTD bounds.
  const bucketsForDate = useCallback((dateStr) => {
    const keys = [];
    if (dateStr === asOnDate) keys.push('day');
    if (dateStr >= monthStart && dateStr <= asOnDate) keys.push('month');
    if (dateStr >= fyStart && dateStr <= asOnDate) keys.push('year');
    return keys;
  }, [asOnDate, monthStart, fyStart]);

  // ── Bucket HotelTransactions client-side by paidAt (MTD/YTD as of asOnDate). Still cash-basis —
  //    used only for Other Charges (C), Taxes (D), Collections (E) below, which genuinely can't be
  //    recognized before a bill exists/cash is actually collected. Room Sales/Plan Sale (A/B) no
  //    longer read from this — see accrualEntries below (§35.7). ──
  const txByBucket = useMemo(() => ({
    day:   aggregateHotelTx(validTx.filter((t) => paid(t) === asOnDate)),
    month: aggregateHotelTx(validTx.filter((t) => { const d = paid(t); return d && d >= monthStart && d <= asOnDate; })),
    year:  aggregateHotelTx(validTx.filter((t) => { const d = paid(t); return d && d >= fyStart    && d <= asOnDate; })),
  }), [validTx, asOnDate, monthStart, fyStart]);

  // ── Other Sales (§43.6, fixed 2026-08-08) — was previously ONE lump "Other Charges (all types
  //    combined)" line sourced only from HotelTransaction.extraCharges (the legacy path — only
  //    still populated by pre-2026-07-09 bookings or the Item Check step). This now breaks the
  //    total out into one row per named charge/service type, AND folds in HotelWalkInTransaction.
  //    services[] — the current, primary path for individually-billed Other Services since the
  //    room-tied billing change (§8.10) — which Day End Report never read at all before, a real
  //    missing-revenue gap, not just a grouping cosmetic issue.
  //    Cash/sale-basis, bucketed by each source transaction's own paidAt — same convention as
  //    Other Charges/Taxes/Collections above (not the occupied-room accrual A/B use). ──

  const otherSalesByBucket = useMemo(() => {
    const buckets = { day: new Map(), month: new Map(), year: new Map() };
    // Name normalization + rate-aware grouping (2026-08-24, fixed after a live example — "Swimming
    // Pool Service" and "SWIMMING POOL SERVICE" showing as two separate rows on 11/08 purely from
    // inconsistent staff typing, both actually 18%). Casing is cosmetic and safe to fold together;
    // GST rate is NOT — a genuine 5%-vs-18% split under the same name must stay on separate rows
    // (merging would make it impossible to tell how much was taxed at which rate). Group key is
    // therefore normalized-name+rate; the display label only gets a "(X%)" suffix appended in
    // otherSalesRows below, and only when that same name genuinely spans more than one rate — so a
    // normal single-rate service still shows a plain name, nothing changes for the common case.
    const addTo = (bucketKey, groupKey, displayLabel, rate, amount) => {
      const m = buckets[bucketKey];
      if (!m.has(groupKey)) m.set(groupKey, { cell: blankCell(), label: displayLabel, rate });
      addLine(m.get(groupKey).cell, amount);
    };

    validTx.forEach((t) => {
      const d = paid(t);
      if (!d) return;
      const keys = bucketsForDate(d);
      // Extra Bed date basis (2026-09-23, explicit user request) — unlike every other Other Sales
      // charge here (genuinely one-off services billed on whatever day they were rung up), Extra
      // Bed is conceptually a room-night charge like Room Sales/Plan Sale (A/B) above, which already
      // use accrual (stay-date) bucketing, not cash-basis paidAt. User confirmed via Booking
      // Register: a bed used the night of 19/09 but billed at checkout on 20/09 must still land on
      // 19/09 in this report. Falls back to the normal paidAt-derived `keys` whenever arrivalDate is
      // missing (older records), so nothing regresses for data that predates this.
      const arrivalDateStr = t.arrivalDate ? toLocalDateStr(new Date(t.arrivalDate)) : null;
      const extraBedKeys = arrivalDateStr ? bucketsForDate(arrivalDateStr) : keys;
      if (!keys.length && !extraBedKeys.length) return;
      // Double-count fix (2026-08-20): `extraCharges` is built client-side (HotelBillingDialog.jsx/
      // HotelMergeBillDialog.jsx) as [...standalone legacy entries, ...dueOtherServiceBills-derived
      // entries] — the LATTER are copies of already-billed HotelWalkInTransaction "due"/BTC bills
      // folded into the room bill purely so the printed invoice shows them as a line item; the
      // revenue itself belongs to that walk-in transaction (counted below, via validWalkIn, once it
      // settles) — e.g. "Laundry services (SLGMIS/26/001)" here duplicates the plain "Laundry
      // services" row from the walk-in loop. `otherServiceBillIds.length` always equals the count of
      // folded-in entries (same source array, same map, saved verbatim — settleHotelBill/
      // mergeSettleHotelBill), so the trailing N charges are sliced off and skipped here to avoid
      // summing that money twice into Total (C).
      const charges = t.extraCharges || [];
      const foldedCount = (t.otherServiceBillIds || []).length;
      const standaloneCharges = foldedCount > 0 ? charges.slice(0, Math.max(0, charges.length - foldedCount)) : charges;
      standaloneCharges.forEach((e) => {
        const amount = Number(e.amount) || 0;
        if (!amount) return;
        // No per-entry GST rate stored on extraCharges (schema only has serviceName/description/
        // amount) — grouped by name only, same as before.
        const label = (String(e.serviceName || e.description || '').trim() || 'Other').toUpperCase();
        const isExtraBed = label.includes('EXTRA BED');
        const rowKeys = isExtraBed ? extraBedKeys : keys;
        rowKeys.forEach((k) => addTo(k, `${label}::N/A`, label, null, amount));
      });
    });

    validWalkIn.forEach((t) => {
      // Bill-level gate bug (2026-11-01, agent.md) — was `if (!keys.length) return;` HERE, before
      // the services loop even ran. `keys` comes from the BILL's own businessDate/paidAt (when it
      // was actually invoiced), but Extra Bed lines use their OWN `s.date` (the night it was
      // actually used) a few lines down — confirmed live, Sinclairs SLGMIS/26/591: Extra Bed used
      // the night of 30 Oct but not billed until 31 Oct (businessDate="2026-10-31"). Viewing Day
      // End for 30 Oct made `keys` empty (31 Oct is in the future relative to a 30 Oct asOnDate),
      // which killed the WHOLE bill right here — the per-line s.date override a few lines down
      // never even got a chance to run. `keys` is now only computed for the non-Extra-Bed fallback
      // path below (where it's still correctly used), and the early return is gone — every bill is
      // now examined, and each line's own date (or lack of one) decides independently.
      const d = t.businessDate || (t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : null);
      const keys = d ? bucketsForDate(d) : [];
      // Discount pro-ration (2026-08-24, fixed after a live example, SLGMIS/26/346 — ₹3,780 shown
      // instead of the real ₹3,600) — same class of bug as the Restaurant Dashboard's byCategory
      // fix (2026-08-20): summed each service's raw stored amount, never netting the bill's own
      // discountAmount. Deliberately computed as rawTotal-discountAmount here rather than trusting
      // t.subtotal directly (as the Restaurant fix does) — checked live, t.subtotal itself is
      // inconsistent across existing records (SLGMIS/26/346's subtotal correctly nets the discount,
      // but SLGMIS/26/338's doesn't — still the gross figure despite a real discount applied), so
      // recomputing from the actual line items + discountAmount is the only reliable net figure
      // for both. Falls back to the raw sum when there's no discount (net === raw), so an
      // undiscounted bill is byte-identical to before this fix.
      const services = t.services || [];
      const rawTotal = services.reduce((s, x) => s + (Number(x.amount) || 0), 0);
      const netBasis = Math.max(0, rawTotal - (Number(t.discountAmount) || 0));
      services.forEach((s) => {
        const raw = Number(s.amount) || 0;
        if (!raw) return;
        const amount = rawTotal > 0 ? (raw / rawTotal) * netBasis : 0;
        const label = (String(s.serviceName || s.description || '').trim() || 'Other').toUpperCase();
        const rate = Number.isFinite(Number(s.gstRate)) ? Number(s.gstRate) : null;
        // Extra Bed date basis (2026-09-23, corrected) — was using the linked BOOKING's overall
        // arrival date, wrongly lumping every Extra Bed charge from a multi-night stay onto the
        // guest's check-in day. Each service LINE already carries its own `date` field (the actual
        // night it was rung up — confirmed live, SLGMIS/26/469: guest checked in 20/09 but this
        // specific Extra Bed line is dated 21/09 on the printed invoice itself) — use that directly
        // instead of the booking lookup. Falls back to the transaction's own paidAt/businessDate
        // bucket for a line missing `date` (older records) or for every non-Extra-Bed service,
        // which never needed the accrual treatment in the first place.
        const rowKeys = (label.includes('EXTRA BED') && s.date)
          ? bucketsForDate(toLocalDateStr(new Date(s.date)))
          : keys;
        rowKeys.forEach((k) => addTo(k, `${label}::${rate ?? 'N/A'}`, label, rate, amount));
      });
    });

    // Hall Charge + Additional Charges (2026-08-10) — banquet's hall-charge and named
    // additional-charge line items are folded in here, under Other Sales, instead of being
    // lumped into the "Banquet" row under Food & Beverage below. Additional Charges are read
    // straight off reservation.additionalCharges — patchBanquetBill's own "function-time
    // updates" step already rewrites that array to exactly what was billed (existing charges +
    // priced Service Items + newly-added extra charges, merged) in the SAME request that sets
    // billStatus to paid/settlement_pending, so it's already effectively frozen at bill time, no
    // separate snapshot field needed (unlike hallCharges, which IS separately snapshotted since
    // it's a single live-editable number with no equivalent "rewritten every bill" behavior).
    // Hall Charge only populated for bills made after billHallChargeAmount started being saved —
    // see banquetByBucket for the matching legacy fallback on the Banquet/F&B side.
    validBanquet.forEach((b) => {
      // Bucketed by the function's own event date (fromDate, 2026-09-03 user request), NOT the
      // date the bill was raised — a function held on day X is a real sale on day X even if
      // billed weeks later. Falls back to billBusinessDate/updatedAt only for the rare record
      // missing fromDate. This intentionally diverges from Tally/Billing Register, which stay on
      // billBusinessDate by explicit user decision (statutory GST filing keys off invoice date).
      const d = (b.fromDate ? String(b.fromDate).slice(0, 10) : null)
        || b.billBusinessDate || (b.updatedAt ? toLocalDateStr(new Date(b.updatedAt)) : null);
      if (!d) return;
      const keys = bucketsForDate(d);
      if (!keys.length) return;

      const hall = Number(b.billHallChargeAmount) || 0;
      if (hall) keys.forEach((k) => addTo(k, 'HALL CHARGE::N/A', 'HALL CHARGE', null, hall));

      (b.additionalCharges || []).forEach((c) => {
        const amount = Number(c.amount) || 0;
        if (!amount) return;
        const label = (String(c.name || '').trim() || 'Other').toUpperCase();
        keys.forEach((k) => addTo(k, `${label}::N/A`, label, null, amount));
      });
    });

    return buckets;
  }, [validTx, validWalkIn, validBanquet, bucketsForDate]);

  // Extra Bed (Room) breakdown (2026-09-23, explicit user request) — HotelTransaction.extraBedAmount
  // is a DEDICATED field, separate from extraCharges[] (which otherSalesByBucket above already
  // reads), and DayEndReport never read it anywhere before this. It's baked directly into
  // tx.roomCharges at settle time, so it's already correctly folded into Room Sales (A) below via
  // accrualEntries' own arrival-date accrual logic — this is deliberately a DISPLAY-ONLY breakdown
  // of money already counted there, NOT summed into Total (C)/Total (F) again, to avoid double-
  // counting. Kept in its own bucket map (not merged into otherSalesByBucket) for exactly that
  // reason — report.C only ever iterates otherSalesByBucket's own entries.
  // Scoped to the simple, single-period case only (no isMergedBill / no per-room ratePeriods split)
  // — extraBedAmount is one flat value per transaction, not decomposed per room/period in the data
  // model, so a merged or rate-period-split bill can't be safely attributed further than "the whole
  // amount, spread across the stay's nights" without guessing. Known limitation, not a bug:
  // a merged-bill Extra Bed charge simply won't get its own breakdown row (still correctly counted
  // inside Room Sales A either way).
  // Per-night spread fix (2026-11-01, agent.md) — was crediting the WHOLE stay's extraBedAmount
  // (already qty × rate × nights) to a single bucket keyed off t.arrivalDate only. A 3-night stay
  // (e.g. 29–31 Oct) therefore showed its entire Extra Bed total on the arrival date (29th) with
  // 30th/31st showing nothing — confirmed live by the user.
  // Per-PERIOD spread fix (2026-11-01, agent.md, same session) — the first fix above still divided
  // by a single flat tx.nights for the WHOLE tx, which breaks for a linked-room booking billed as
  // one tx whose rooms have DIFFERENT night-counts (e.g. Room A: 1 night, Room B: 3 nights) —
  // confirmed live, Sinclairs PURPPLE ENTERPRISE: Room A's real ₹900/1-night extra bed got
  // stretched across all 3 of Room B's nights instead of landing only on its own single night,
  // disagreeing with Booking Register's own per-period figure (fixed the same session,
  // BookingRegisterReport.jsx's periodsToSplit branch). Each ratePeriods entry already carries its
  // OWN extraBedEnabled/extraBedAmount/nights/fromDate (HotelBooking.js schema) — spreading from
  // there directly, period by period, removes the need for any single tx-level divisor at all.
  // Orphaned periods (tagged to a room no longer on the booking) are filtered out exactly like
  // BookingRegisterReport.jsx/accrualEntries already do for Room Sales. Falls back to the old
  // flat tx-level spread only when the booking has no ratePeriods at all (older record) or can't
  // be matched, so nothing regresses for data that predates ratePeriods.
  const extraBedRoomByBucket = useMemo(() => {
    const buckets = { day: 0, month: 0, year: 0 };
    const creditPerNight = (fromStr, nights, perNight) => {
      if (!fromStr) return;
      for (let i = 0; i < nights; i += 1) {
        const d = new Date(`${fromStr}T00:00:00`);
        d.setDate(d.getDate() + i);
        const dateStr = toLocalDateStr(d);
        if (dateStr > asOnDate) continue;
        bucketsForDate(dateStr).forEach((k) => { buckets[k] += perNight; });
      }
    };
    validTx.forEach((t) => {
      if (t.isMergedBill) return;
      const booking = rawBookings.find((b) => String(b._id) === String(t.booking));
      const allRoomNumbers = booking
        ? [booking.room, ...(booking.linkedRooms || [])].filter(Boolean).map((r) => r.roomNumber).filter(Boolean)
        : [];
      const currentRoomSet = new Set(allRoomNumbers);
      const periods = (booking?.ratePeriods || []).filter((p) => !p.room?.roomNumber || currentRoomSet.has(p.room.roomNumber));
      if (periods.length) {
        periods.forEach((p) => {
          if (!p.extraBedEnabled) return;
          const amt = Number(p.extraBedAmount) || 0;
          if (!amt) return;
          const nights = Math.max(1, Number(p.nights) || 1);
          const fromStr = p.fromDate ? String(p.fromDate).slice(0, 10) : (t.arrivalDate ? String(t.arrivalDate).slice(0, 10) : null);
          creditPerNight(fromStr, nights, amt / nights);
        });
        return;
      }
      const amount = Number(t.extraBedAmount) || 0;
      if (!amount) return;
      const arrivalDateStr = t.arrivalDate ? String(t.arrivalDate).slice(0, 10) : null;
      if (!arrivalDateStr) return;
      const nights = Math.max(1, Number(t.nights) || 1);
      creditPerNight(arrivalDateStr, nights, amount / nights);
    });
    return buckets;
  }, [validTx, rawBookings, bucketsForDate, asOnDate]);

  const otherSalesRows = useMemo(() => {
    // groupKey -> {label, rate}, collected across all 3 buckets (a name/rate pair might only have
    // entries in some buckets, not others). rateCountByLabel tracks how many DISTINCT rates each
    // plain name spans, across every group that shares it — only when that count is >1 does the
    // display label get a "(X%)" suffix, so a normal single-rate service is unaffected.
    const meta = new Map();
    const rateCountByLabel = new Map();
    ['day', 'month', 'year'].forEach((k) => otherSalesByBucket[k].forEach((v, groupKey) => {
      meta.set(groupKey, v);
      if (!rateCountByLabel.has(v.label)) rateCountByLabel.set(v.label, new Set());
      rateCountByLabel.get(v.label).add(v.rate);
    }));
    const rows = Array.from(meta.entries())
      .sort((a, b) => a[1].label.localeCompare(b[1].label))
      .map(([groupKey, v]) => {
        const needsRateSuffix = v.rate != null && rateCountByLabel.get(v.label).size > 1;
        const label = needsRateSuffix ? `${v.label} (${v.rate}%)` : v.label;
        return {
          label,
          cells: {
            day:   otherSalesByBucket.day.get(groupKey)?.cell   || blankCell(),
            month: otherSalesByBucket.month.get(groupKey)?.cell || blankCell(),
            year:  otherSalesByBucket.year.get(groupKey)?.cell  || blankCell(),
          },
        };
      });

    return rows;
  }, [otherSalesByBucket]);

  // ── Banquet Sales (§43.6, fixed 2026-08-08; GST/Hall Charge split fixed 2026-08-10; date basis
  //    switched to fromDate 2026-09-03) — Banquet is billed directly on BanquetReservation itself
  //    (§11.5, no PosTransaction/HotelTransaction), bucketed by fromDate (see validBanquet above).
  //    `sale` is the Food & Beverage portion only — Hall Charge and Additional Charges are
  //    excluded here and folded into Other Sales instead (otherSalesByBucket above), leaving just
  //    the guests × rate-per-pax food/service charge. `gst` is Banquet's real CGST/SGST, merged
  //    into the Taxes section via combinedGstByBucket below — previously silently missing there.
  //    Both `billTaxableValue`/`billCgstAmount`/etc. only exist on bills made after 2026-08-10 —
  //    a reservation billed before that (billTaxableValue still 0) falls back to the old lump-sum
  //    billFinalAmount-as-Amount behavior, since its real GST/hall-charge split was never saved
  //    and can't be recovered after the fact (same documented class of historical gap as
  //    aggregateHotelTx's planCharges comment above). ──
  const banquetByBucket = useMemo(() => {
    const sale = { day: blankCell(), month: blankCell(), year: blankCell() };
    const gst = { day: { cgst: 0, sgst: 0 }, month: { cgst: 0, sgst: 0 }, year: { cgst: 0, sgst: 0 } };
    validBanquet.forEach((b) => {
      // Same fromDate-first bucketing as otherSalesByBucket's Hall Charge block above — keep both
      // in sync, they must always agree since they're the two halves of the same banquet bill.
      const d = (b.fromDate ? String(b.fromDate).slice(0, 10) : null)
        || b.billBusinessDate || (b.updatedAt ? toLocalDateStr(new Date(b.updatedAt)) : null);
      if (!d) return;
      const keys = bucketsForDate(d);
      const taxable = Number(b.billTaxableValue) || 0;

      if (taxable > 0) {
        const hall = Number(b.billHallChargeAmount) || 0;
        const additionalTotal = (b.additionalCharges || []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
        const discount = Number(b.billDiscountAmount) || 0;
        const gross = Number(b.billGrossAmount) || (taxable + discount);
        const saleAmount = Math.max(0, gross - hall - additionalTotal);
        const cgst = Number(b.billCgstAmount) || 0;
        const sgst = Number(b.billSgstAmount) || 0;
        keys.forEach((k) => {
          addLine(sale[k], saleAmount, discount);
          gst[k].cgst += cgst;
          gst[k].sgst += sgst;
        });
      } else {
        // Legacy bill, predates this fix (2026-08-10) — no GST/hall-charge split was ever saved.
        // 2026-08-24 fix: billFinalAmount IS still real data, and it's GST-INCLUSIVE (confirmed
        // against a live example, BQ-20260805-0084 — back-calculating at the flat 18% rate this
        // module has always used everywhere else (banquetController.js's e-invoice comment,
        // BanquetMakeBillDialog.jsx/hotelGst.js's splitBanquetAdvance) gave taxable=33,750, which
        // matches that exact reservation's own stored `estimatedRevenue` field exactly — not a
        // coincidence, banquet is never discounted from its rate-card estimate unless a discount
        // was explicitly applied, and this one had none). Previously this branch dumped the WHOLE
        // inclusive amount into Banquet Sales with zero tax counted anywhere — inflating the Sale
        // row by the tax amount while Total (D) silently undercounted by the exact same amount.
        // Now split the same way every non-legacy bill already is: taxable value in Sale, GST in
        // Taxes — same total, correct breakdown.
        const inclusive = Number(b.billFinalAmount) || 0;
        const taxableBack = Math.round((inclusive / 1.18) * 100) / 100;
        const cgstBack = Math.round(taxableBack * 0.09 * 100) / 100;
        const sgstBack = cgstBack;
        keys.forEach((k) => {
          addLine(sale[k], taxableBack);
          gst[k].cgst += cgstBack;
          gst[k].sgst += sgstBack;
        });
      }
    });
    return { sale, gst };
  }, [validBanquet, bucketsForDate]);

  // ── Other Services GST (2026-08-20, simplified 2026-08-24, explicit user decision) — Total (D)
  //    previously summed only accommodation GST (HotelTransaction.cgstAmount/sgstAmount, via
  //    txByBucket) plus Banquet's; the GST on individually-billed Other Services (Laundry, Spa,
  //    etc. — the exact same revenue shown in Other Sales (C) above) was never added anywhere, a
  //    real gap that undercounted Total (D) (NOT a double-count — the opposite class of bug from
  //    the Other Sales (C) fix above).
  //    2026-08-24: no dependency on any room bill's otherServiceBillIds/servicesCgst at all — every
  //    Other Service bill's tax counts on its OWN businessDate, period, same as its revenue
  //    already does (otherSalesByBucket above). A room checkout folding a due bill into its
  //    extraCharges for print purposes doesn't move that bill's tax to the checkout date.
  //    Deliberate, explicit tradeoff (user decision, 2026-08-24): a small number of PRE-walk-in-
  //    system legacy booking.otherServices[] entries carry GST only on the room bill's own
  //    servicesCgst/servicesSgst, with no separate walk-in record at all — those amounts are no
  //    longer counted anywhere in Day End (confirmed at the time of this change: 2 bills tenant-
  //    wide, SLGFOM/26/1562 + SLGFOM/26/1650, ₹149.56 combined CGST+SGST). Accepted in favor of a
  //    rule with zero cross-record dependency, rather than re-deriving a "genuine legacy portion"
  //    by reading and subtracting a folded bill's tax from the room bill's blended field. ──
  const otherServicesGstByBucket = useMemo(() => {
    const buckets = { day: { cgst: 0, sgst: 0 }, month: { cgst: 0, sgst: 0 }, year: { cgst: 0, sgst: 0 } };
    validWalkIn.forEach((t) => {
      const d = t.businessDate || (t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : null);
      if (!d) return;
      const keys = bucketsForDate(d);
      keys.forEach((k) => {
        buckets[k].cgst += Number(t.cgstAmount) || 0;
        buckets[k].sgst += Number(t.sgstAmount) || 0;
      });
    });
    return buckets;
  }, [validWalkIn, bucketsForDate]);

  // ── Restaurant GST (2026-08-20) — Total (D) never included Restaurant (Food/Bar) GST at all,
  //    confirmed via a live test bill (₹350 Food Sale, ₹17.5 taxAmount saved on the PosTransaction,
  //    zero of it reaching Total (D)). PosTransaction only stores one combined `taxAmount` field
  //    (no cgst/sgst split, no way to separate GST-taxed Food/Bakery/Beverage from VAT-taxed Bar
  //    after the fact) — so `getDashboardSummary` (reportController.js) now recomputes it from the
  //    same per-item netAmount it already builds for Food/Bar Sale, at the flat 5% restaurant rate,
  //    excluding 'bar' category (VAT, not GST — matches Bar Sale already showing "no gst" above).
  //    restSummary is already fetched per bucket (day/month/year) for Food/Bar Sale, so no new
  //    fetch needed here. ──
  const restaurantGstByBucket = useMemo(() => ({
    day:   { cgst: Number(restSummary.day?.gst?.cgst)   || 0, sgst: Number(restSummary.day?.gst?.sgst)   || 0 },
    month: { cgst: Number(restSummary.month?.gst?.cgst) || 0, sgst: Number(restSummary.month?.gst?.sgst) || 0 },
    year:  { cgst: Number(restSummary.year?.gst?.cgst)  || 0, sgst: Number(restSummary.year?.gst?.sgst)  || 0 },
  }), [restSummary]);

  // ── Combined Collections (2026-09-01) — Total (E) used to be hotel-only (txByBucket's
  //    aggregateHotelTx collections), silently missing every restaurant bill settled directly at
  //    the table (cash/card/UPI/etc, never posted to a room) — a real cash-drawer reconciliation
  //    gap, not a cosmetic one. `getDashboardSummary` (reportController.js) now returns the same
  //    per-method breakdown restSummary already carries Food/Bar Sale and GST in, added here
  //    per-method alongside the hotel side. A restaurant bill posted to a room is correctly NOT
  //    double-counted — its paymentMethod/leg is 'room', which the server-side aggregator already
  //    excludes (that revenue only lands in collections once the room bill itself settles). ──
  const COLLECTION_KEYS = ['cash', 'card', 'upi', 'wallet', 'cheque', 'btc', 'banktransfer', 'advance'];
  // Hotel transaction collections by actual paidAt date — used exclusively for Collections (E),
  // separate from txByBucket (which uses businessDate and correctly drives Other Charges C / Taxes D).
  // A bill checked out on 10th with businessDate=8th (operator hadn't advanced the date) must land
  // in 10th's Collections drawer, not 8th's.
  // settledFromPendingAt cascade (2026-11-01, agent.md, user-confirmed) — a BTC bill was
  // permanently stuck under 'btc' on its ORIGINAL paidAt date even after it got collected later:
  // settlePendingBill (hotelBillingController.js) overwrites tx.paymentMethod to the real
  // collected method (cash/card/etc.) and stamps settledFromPendingAt, but paidAt/businessDate are
  // deliberately left untouched (so Tally's Sales Voucher date doesn't move) — this bucket was
  // still keying off paidAt, so re-viewing Day End for the ORIGINAL day after settlement silently
  // reclassified that day's BTC figure as Cash/Card instead of leaving it as BTC, while the actual
  // collection day showed nothing at all. Same cascade (settled date → paidAt) walkinCollByPaidAt
  // below and PosTransaction's own btcSettledAt convention already use — a still-pending BTC bill
  // (settledFromPendingAt null) falls back to paidAt exactly as before, so nothing changes until
  // it's actually settled; once settled, the money moves entirely to its real collection date
  // under its real method, and the original billing date's BTC figure correctly drops to 0.
  const hotelCollByPaidAt = useMemo(() => {
    const blank = () => Object.fromEntries(COLLECTION_KEYS.map((k) => [k, 0]));
    const buckets = { day: blank(), month: blank(), year: blank() };
    validTx.forEach((t) => {
      const settleDate = t.settledFromPendingAt || t.paidAt;
      const d = settleDate ? toLocalDateStr(new Date(settleDate)) : null;
      if (!d) return;
      const keys = bucketsForDate(d);
      if (!keys.length) return;
      keys.forEach((k) => { buckets[k].advance += Number(t.advancePaid) || 0; });
      if (t.splitPayments?.length) {
        t.splitPayments.forEach((sp) => {
          const m = String(sp.method || '').toLowerCase();
          if (COLLECTION_KEYS.includes(m)) keys.forEach((k) => { buckets[k][m] += Number(sp.amount) || 0; });
        });
      } else if (COLLECTION_KEYS.includes(t.paymentMethod)) {
        keys.forEach((k) => { buckets[k][t.paymentMethod] += Number(t.totalPaid) || 0; });
      }
    });
    return buckets;
  }, [validTx, bucketsForDate]);

  // Walk-in transaction collections by settledAt (2026-10-29, user-confirmed date-logic fix,
  // falls back to paidAt when settledAt is unset) — a bill billed on one day but actually
  // collected later (settled:true, settledMethod set) must land under its REAL collection day,
  // not its billing day. Same cascade principle PosTransaction already uses
  // (btcSettledAt → roomSettledAt → paidAt) and AllBillingRegister.jsx already applies to this
  // exact field — previously used paidAt unconditionally here, which disagreed with Billing
  // Register whenever settledAt differs from paidAt (confirmed live: SLGMIS/26/545, paidAt=14-Oct
  // but settledAt=15-Oct card).
  const walkinCollByPaidAt = useMemo(() => {
    const blank = () => Object.fromEntries(COLLECTION_KEYS.map((k) => [k, 0]));
    const buckets = { day: blank(), month: blank(), year: blank() };
    validWalkIn.forEach((t) => {
      // Partial Receipt Collection legs (2026-11-03, agent.md) — a bill settled across several
      // Receipt Collection Register payments on different dates must have each leg counted on its
      // OWN receiptDate, mirroring restSummary's identical PosTransaction fix. Excluded from the
      // whole-amount branch below entirely (not just the money, the date too) so a bill fully paid
      // via 3 partial legs on 3 different days doesn't also get its full totalAmount dumped again
      // on whichever date settledAt/paidAt happens to carry.
      if (t.partialReceipts?.length) {
        t.partialReceipts.forEach((leg) => {
          if (!leg.amount || !leg.receiptDate) return;
          const ld = toLocalDateStr(new Date(leg.receiptDate));
          const lkeys = bucketsForDate(ld);
          if (!lkeys.length) return;
          const m = String(leg.mode || '').toLowerCase();
          if (COLLECTION_KEYS.includes(m)) lkeys.forEach((k) => { buckets[k][m] += Number(leg.amount) || 0; });
        });
        return;
      }
      const settleDate = t.settledAt || t.paidAt;
      const d = settleDate ? toLocalDateStr(new Date(settleDate)) : null;
      if (!d) return;
      const keys = bucketsForDate(d);
      if (!keys.length) return;
      // Real settled method for a room-posted bill (2026-10-29, user-reported bug) — paymentMethod
      // stays 'room' forever as an origin marker once postToRoom is set (never overwritten); the
      // real collected method lives in settledMethod the moment settled:true, for a bill settled
      // directly at the counter (settleOtherServiceBill). Only applied when settled:true AND this
      // bill is NOT bundled on this date per bundledOtherServiceParentDate above (a genuinely still-pending room-posted bill, or
      // one already counted via its parent hotel transaction's own lump sum, both correctly stay
      // excluded below, unchanged). Previously this just skipped EVERY 'room' bill outright,
      // silently dropping every directly-settled room-posted Other Services bill from Collections
      // entirely (confirmed live, SLGMIS/26/582, ₹1,365 of real card collections missing).
      // Bundled only counts when the parent checkout's own paidAt date matches this bill's own
      // paidAt date `d` (2026-10-29 mismatch fix, see bundledOtherServiceParentDate above) — a
      // stale/cross-day bundle flag must not make this bill's real money vanish from every bucket.
      const isBundledViaHotel = bundledOtherServiceParentDate.get(String(t._id)) === d;
      const effectivePm = (t.paymentMethod === 'room' && t.settled && !isBundledViaHotel) ? (t.settledMethod || '') : t.paymentMethod;
      if (t.splitPayments?.length) {
        t.splitPayments.forEach((sp) => {
          const m = String(sp.method || '').toLowerCase();
          if (m !== 'room' && COLLECTION_KEYS.includes(m)) keys.forEach((k) => { buckets[k][m] += Number(sp.amount) || 0; });
        });
      } else if (effectivePm !== 'room' && COLLECTION_KEYS.includes(effectivePm)) {
        keys.forEach((k) => { buckets[k][effectivePm] += Number(t.totalPaid) || 0; });
      }
    });
    return buckets;
  }, [validWalkIn, bucketsForDate, bundledOtherServiceParentDate]);

  // Banquet transaction collections by Receipt Collection Register leg date (2026-11-03, agent.md)
  // — Banquet previously had NO Collections bucket at all (pre-existing gap, see combinedGstByBucket
  // comment above: "Banquet's payments still aren't tracked per-method anywhere"). A banquet bill
  // settled through the standalone Receipt Collection Register now lands here, counted on the real
  // receiptDate of each leg, same treatment walkinCollByPaidAt already gives Other Services. A
  // banquet bill settled through any OTHER existing path (not this register) still isn't tracked
  // per-method anywhere — that remains the pre-existing gap, unchanged by this addition.
  const banquetCollByPaidAt = useMemo(() => {
    const blank = () => Object.fromEntries(COLLECTION_KEYS.map((k) => [k, 0]));
    const buckets = { day: blank(), month: blank(), year: blank() };
    rawBanquet.forEach((b) => {
      if (!b.billPartialReceipts?.length) return;
      b.billPartialReceipts.forEach((leg) => {
        if (!leg.amount || !leg.receiptDate) return;
        const ld = toLocalDateStr(new Date(leg.receiptDate));
        const lkeys = bucketsForDate(ld);
        if (!lkeys.length) return;
        const m = String(leg.mode || '').toLowerCase();
        if (COLLECTION_KEYS.includes(m)) lkeys.forEach((k) => { buckets[k][m] += Number(leg.amount) || 0; });
      });
    });
    return buckets;
  }, [rawBanquet, bucketsForDate]);

  const combinedCollectionsByBucket = useMemo(() => {
    const out = {};
    BUCKETS.forEach(({ key }) => {
      // Collections use paidAt-based buckets for all three sources so the amount appears on the
      // date cash was physically received, not the business date the operator had active at the time.
      const hotelCol   = hotelCollByPaidAt[key];
      const restCol    = restSummary[key]?.collectionsByPaidAt || restSummary[key]?.collections || {};
      const walkinCol  = walkinCollByPaidAt[key];
      const banquetCol = banquetCollByPaidAt[key];
      const merged = {};
      COLLECTION_KEYS.forEach((k) => { merged[k] = (Number(hotelCol[k]) || 0) + (Number(restCol[k]) || 0) + (Number(walkinCol[k]) || 0) + (Number(banquetCol[k]) || 0); });
      out[key] = merged;
    });
    return out;
  }, [hotelCollByPaidAt, restSummary, walkinCollByPaidAt, banquetCollByPaidAt]);

  // Booking advance collections — advance amounts collected at reservation/check-in time
  // (HotelBooking.advanceAmount + advancePaymentMethod), bucketed by booking createdAt date.
  // Distinct from HotelTransaction.advancePaid (the advance deducted from the final room bill at
  // checkout, shown as "HO Office Advance" above). These are new cash inflows that belong in
  // Total (E) as real money collected on that day.
  //
  // Per-entry bucketing (2026-10-31, agent.md, Guest Account Receipt Summary/Collect Payment) —
  // advanceAmount/advancePaidAt are a single running total + single "most recent edit" date;
  // bucketing the WHOLE amount by that one date was already wrong for any booking with 2+ advance
  // top-ups (a 2nd top-up on a later date silently moved the 1st top-up's money onto that later
  // date the next time this report was viewed) — previously rare, but Collect Payment's own
  // room/advance remainder makes multi-date top-ups routine now, so this needed fixing alongside
  // it. `receiptEntries[]` (HotelBooking.js) already has the correct per-entry amount+date+method
  // for any booking that's had one logged — each entry is bucketed by ITS OWN date here instead.
  // A booking with no receiptEntries at all (created before this field existed, or never topped
  // up) falls back to the old single-bucket behavior unchanged — same backward-compat convention
  // as every other "absent on pre-existing records" field in this codebase.
  const bookingAdvByBucket = useMemo(() => {
    const blank = () => Object.fromEntries(ADV_PM_KEYS.map((k) => [k, 0]));
    const buckets = { day: blank(), month: blank(), year: blank() };
    rawBookings.forEach((b) => {
      const entries = Array.isArray(b.receiptEntries) && b.receiptEntries.length
        ? b.receiptEntries
        : ((Number(b.advanceAmount) || 0) > 0
          ? [{ amount: b.advanceAmount, method: b.advancePaymentMethod, date: b.advancePaidAt || b.createdAt }]
          : []);
      entries.forEach((e) => {
        const amt = Number(e.amount) || 0;
        if (!amt) return;
        const d = e.date ? toLocalDateStr(new Date(e.date)) : null;
        if (!d) return;
        const keys = bucketsForDate(d);
        if (!keys.length) return;
        const method = normalizeAdvPm(e.method);
        keys.forEach((k) => { buckets[k][method] += amt; });
      });
    });
    return buckets;
  }, [rawBookings, bucketsForDate]);


  // ── Accrual: Room Sales/Plan Sale attributed to the night a room was actually occupied, not the
  //    date a bill happened to be settled — covers BOTH still-`checkedIn` (unbilled, projected from
  //    ratePeriods) and already-`checkedOut` (billed, using the REAL settled HotelTransaction,
  //    spread evenly across the nights it covers) bookings. Fixed 2026-08-05, §35.7 — this used to
  //    only cover `checkedIn` bookings (§35.1), with `checkedOut` bookings' revenue read from
  //    txByBucket above instead (bucketed by `paidAt`, i.e. lumped entirely onto the checkout
  //    date). That meant a booking that occupied a room on date X but wasn't billed until date Y
  //    contributed ZERO to Room Sales on date X and its ENTIRE multi-night total to date Y instead
  //    — the root cause of Booking Register (which shows a booking on every date its stay actually
  //    covered) and Day End Report disagreeing by an order of magnitude for a non-"today" date.
  //    Both branches bound to `date <= asOnDate` — you can't recognize revenue for a night that
  //    hasn't happened yet; a `checkedOut` booking's nights are inherently already in the past, so
  //    this bound only matters if asOnDate itself precedes the stay.
  //    No double-counting: a booking's `checkedIn`/`checkedOut` status is mutually exclusive at any
  //    point in time, and txByBucket (still used for C/D/E) is a completely separate section. ──
  const accrualEntries = useMemo(() => {
    const entries = [];
    // fromStr: first night's date. nights: how many. roomPerNight/roomAllowPerNight/planPerNight:
    // already-per-night figures (not totals) — callers divide once at their own call site so the
    // division happens exactly once regardless of source. cgstPerNight/sgstPerNight (2026-08-24,
    // user request/verification) travel alongside the revenue on the SAME accrual basis — Taxes
    // (D)'s Room/Plan portion used to come from txByBucket (bucketed by checkout date, cash-basis),
    // which disagreed with Room Sales (A)'s own accrual-basis figure for any stay whose checkout
    // date differs from its occupied nights (verified live against a manual reconciliation for
    // 23/08/2026 — Room Sales accrual figure matched exactly once this fix was applied by hand).
    // `pending` (Suspense, 2026-10-29, user request) — true only for the still-checkedIn/unbilled
    // branch below, false for the checkedOut/real-settlement branch. Lets suspenseByBucket (below)
    // pick out just the not-yet-billed slice of this same accrual data without a second pass over
    // rawBookings/validTx — the taxable (pre-GST) room+plan+extra-bed amount for bookings whose stay
    // covers a date but have no final bill printed yet (Room Booking Register's own "Pending" chip,
    // user confirmed: driven by status==='checkedIn' && billDraft, same condition used here).
    const pushNightly = (fromStr, nights, roomPerNight, roomAllowPerNight, planPerNight, cgstPerNight, sgstPerNight, extraBedPerNight = 0, pending = false) => {
      if (!fromStr) return;
      const n = Math.max(1, Number(nights) || 1);
      for (let i = 0; i < n; i++) {
        const d = new Date(`${fromStr}T00:00:00`);
        d.setDate(d.getDate() + i);
        const date = toLocalDateStr(d);
        if (date > asOnDate) continue;
        entries.push({ date, roomAmt: roomPerNight, roomAllow: roomAllowPerNight, planAmt: planPerNight, cgstAmt: cgstPerNight, sgstAmt: sgstPerNight, extraBedAmt: extraBedPerNight, pending });
      }
    };

    rawBookings.forEach((b) => {
      if (b.status === 'checkedIn') {
        // Suspense fix (2026-10-29, user confirmed) — any still-checkedIn booking is unbilled
        // revenue, regardless of whether a Final Bill draft has ever been printed. Previously
        // required b.billDraft (Room Booking Register's narrower "Pending" chip condition: draft
        // printed but not yet settled), which left Suspense at 0 for stays nobody had opened the
        // billing dialog for yet, even though Room Sales (A) already accrued their revenue — the
        // two sections disagreed on the exact same figure. Suspense now simply tracks "checked in,
        // not yet checked out/billed", matching Room Sales (A)'s own checkedIn branch, and drops to
        // 0 automatically once the booking is checked out (accrualEntries' checkedOut branch never
        // sets `pending: true`).
        const isPending = true;
        if (b.ratePeriods?.length) {
          b.ratePeriods.forEach((p) => {
            const nights    = Math.max(1, Number(p.nights) || 1);
            const discFactor = 1 - (Number(p.discount) || 0) / 100;
            // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discFactor above.
            const planDiscFactor = 1 - (Number(p.planDiscount) || 0) / 100;
            const roomGross = Number(p.roomRate) || 0;
            const planGross = Number(p.planCharge) || 0;
            const roomNet   = roomGross * discFactor;
            const planAmt   = planGross * planDiscFactor;
            // Same slab rule the live checkout bill will eventually apply (agent.md §20.10,
            // client/src/utils/hotelGst.js) — an unbilled stay still gets the RIGHT rate here,
            // not a guess, since the room's own declared nightly tariff already determines it.
            const gstPct = gstRateEachSide(roomGross + planGross) / 100;
            const from      = p.fromDate ? String(p.fromDate).slice(0, 10)
              : (b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null);
            // Extra Bed on a still-open (checked-in, not yet billed) booking (2026-09-26 fix) —
            // extraBedAmount (qty × rate × nights, NOT itself discounted — see extraBedAmountFor()
            // in HotelEditBookingDialog.jsx) previously wasn't read here at all, so an extra bed
            // added to an open booking was invisible in Day End (neither Room Sales nor the Extra
            // Bed breakdown row) until checkout, regardless of which business date it was added on.
            // Spread evenly across the period's nights, same convention as roomNet/planAmt above.
            // Left OUT of the cgst/sgst GST-base multiplication here deliberately — this report's
            // existing checked-in accrual tax calc already excludes extra bed from its base (a
            // pre-existing, separate scope), and GST slab/tax logic is government-compliance
            // sensitive (agent.md) — not touched by this fix.
            const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedAmount) || 0) / nights : 0;
            pushNightly(from, nights, roomNet + extraBedPerNight, roomGross - roomNet, planAmt, (roomNet + planAmt) * gstPct, (roomNet + planAmt) * gstPct, extraBedPerNight, isPending);
          });
        } else {
          // Fallback for bookings with no ratePeriods — same flat room.rate × nights pattern
          // RoomSalesReport.jsx/BookingRegisterReport.jsx already use for the same gap.
          const arrival = b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null;
          const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : arrival;
          const nights = arrival
            ? Math.max(1, Math.round((new Date(`${departure}T00:00:00`) - new Date(`${arrival}T00:00:00`)) / 86400000))
            : 1;
          [b.room, ...(b.linkedRooms || [])].filter(Boolean).forEach((room) => {
            const rate = Number(room.rate) || 0;
            const gstPct = gstRateEachSide(rate) / 100;
            pushNightly(arrival, nights, rate, 0, 0, rate * gstPct, rate * gstPct, 0, isPending);
          });
        }
      } else if (b.status === 'checkedOut') {
        const bookingTx = validTx.filter((t) => String(t.booking) === String(b._id));
        bookingTx.forEach((tx) => {
          const txArrival = tx.arrivalDate ? String(tx.arrivalDate).slice(0, 10) : null;
          // Suspense for ALREADY-billed stays (2026-10-29, user confirmed) — a stay billed at
          // checkout is only "settled" from the date the bill was actually generated onward. Viewed
          // as of an earlier date (e.g. Day End for Aug 4, when the guest didn't check out/get
          // billed until Aug 5), that revenue was still accrued-but-unbilled as of Aug 4 — the
          // classic debtors/suspense concept. tx.billGeneratedDate (added 2026-10-29, same session)
          // is the date Final Bill was first printed/settled; falls back to businessDate/paidAt for
          // older records that predate the field. asOnDate < billDate means "as of the date being
          // viewed, this bill hadn't been generated yet" — same value for every night of this tx
          // (one bill, one generated date), so computed once here, not per-night.
          const billDate = tx.billGeneratedDate || tx.businessDate || (tx.paidAt ? String(tx.paidAt).slice(0, 10) : null);
          const txPending = Boolean(billDate && asOnDate < billDate);
          if (tx.isMergedBill && tx.mergedRoomsSnapshot?.length) {
            // No per-room discount breakdown exists on mergedRoomsSnapshot (only the top-level
            // tx.discountAmount, for the whole merged bill) — allowance left at 0 for these rows,
            // same documented coarseness as Booking Register's own merged-bill handling (§35.4).
            // Tax: the bill's own already-computed cgstAmount/sgstAmount (correct slab + discount,
            // no need to re-derive) spread evenly across the bill's total nights, same coarseness
            // as the revenue split already accepted here — not per-room, but real money either way.
            const totalMergedNights = tx.mergedRoomsSnapshot.reduce((s, sn) => s + Math.max(1, Number(sn.nights) || 1), 0) || 1;
            const cgstPerNight = (Number(tx.cgstAmount) || 0) / totalMergedNights;
            const sgstPerNight = (Number(tx.sgstAmount) || 0) / totalMergedNights;
            tx.mergedRoomsSnapshot.forEach((snap) => {
              const snapNights = Math.max(1, Number(snap.nights) || 1);
              const roomTotal  = Number(snap.roomCharges) || 0; // combined room+plan
              const planTotal  = Number(snap.planCharges) || 0;
              pushNightly(txArrival, snapNights, (roomTotal - planTotal) / snapNights, 0, planTotal / snapNights, cgstPerNight, sgstPerNight, 0, txPending);
            });
          } else {
            const txNights  = Math.max(1, Number(tx.nights) || 1);
            const roomTotal = (Number(tx.roomCharges) || 0) - (Number(tx.planCharges) || 0);
            const planTotal = Number(tx.planCharges) || 0;

            // Split across nights using each night's own QUOTED rate proportions — not a flat
            // n-way average — whenever ratePeriods show real per-night variation (a rate change
            // mid-stay, or a linked-room booking billed as one flat tx). Ported verbatim from
            // BookingRegisterReport.jsx's own 2026-09-04 fix so the two reports keep agreeing on
            // any single date, not just the stay's total: a flat average attributes the SAME
            // amount to every night regardless of that night's real quoted rate, which disagrees
            // with Booking Register's per-night figure on exactly the nights where the rate
            // differs. Confirmed live (Sinclairs, 20/08/2026) — five bookings with a rate change
            // accounted for the entire ₹556 gap between the two reports' Room Sales for that date.
            const allRoomNumbers = [b.room, ...(b.linkedRooms || [])].filter(Boolean).map((r) => r.roomNumber).filter(Boolean);
            // Bug fix (2026-09-12, agent.md, mirrored from BookingRegisterReport.jsx's own fix the
            // same day) — a ratePeriods entry tagged to a room later REMOVED from this booking's
            // room/linkedRooms stayed orphaned in ratePeriods forever, and used to still be folded
            // into the proration below regardless — fabricating a phantom room-sales line for a
            // room this booking no longer has. Confirmed live (Sinclairs, SLGFOM/26/1825): same
            // orphaned Room 212 period that produced the wrong ₹2,257.60 line in Booking Register
            // would double it here too, inflating Day End's own Room Sales total by the same amount.
            const currentRoomSet = new Set(allRoomNumbers);
            const allPeriods = (b.ratePeriods || []).filter((p) => !p.room?.roomNumber || currentRoomSet.has(p.room.roomNumber));
            const roomTaggedPeriods = (allRoomNumbers.length > 1 && allPeriods.length > 0 && allPeriods.every((p) => p.room?.roomNumber))
              ? allPeriods
              : [];
            const distinctPeriodRates = new Set(allPeriods.map((p) => `${Number(p.roomRate) || 0}|${Number(p.planCharge) || 0}|${Number(p.discount) || 0}|${Number(p.planDiscount) || 0}`));
            const singleRoomVariedPeriods = (!roomTaggedPeriods.length && allPeriods.length > 1 && distinctPeriodRates.size > 1)
              ? allPeriods
              : [];
            const periodsToSplit = roomTaggedPeriods.length ? roomTaggedPeriods : singleRoomVariedPeriods;

            if (periodsToSplit.length) {
              const quoteFor = (p) => {
                const nights = Math.max(1, Number(p.nights) || 1);
                const discFactor = 1 - (Number(p.discount) || 0) / 100;
                // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discFactor.
                const planDiscFactor = 1 - (Number(p.planDiscount) || 0) / 100;
                return {
                  nights,
                  roomQuote: (Number(p.roomRate) || 0) * nights * discFactor,
                  planQuote: (Number(p.planCharge) || 0) * nights * planDiscFactor,
                };
              };
              const totalsQ = periodsToSplit.reduce((acc, p) => {
                const q = quoteFor(p);
                acc.room += q.roomQuote; acc.plan += q.planQuote;
                return acc;
              }, { room: 0, plan: 0 });
              const totalQuote = totalsQ.room + totalsQ.plan;

              // Extra Bed weighting fix (2026-11-01, agent.md, user-confirmed bug) — roomTotal
              // (tx.roomCharges - tx.planCharges) still has every period's extra bed money baked
              // in, and was being weight-distributed as-is across every room's roomShare below —
              // diluting it into rooms that have NO extra bed at all, then only correcting for it
              // afterward via the separate extraBedRoomByBucket subtraction (Total A minus the
              // Extra Bed display row). That two-step (distribute-the-whole-thing, subtract-after)
              // doesn't net out per-room the way Booking Register's direct per-room calculation
              // does, which is weight-free — confirmed live, Sinclairs FBSLG/0832/24-25 (44 rooms,
              // 3 with extra bed): Day End's Room Sales came out ₹300 lower than Booking
              // Register's for the exact same booking/date. Netting extra bed out of roomTotal
              // BEFORE weighting (same convention BookingRegisterReport.jsx's periodsToSplit branch
              // already uses) and adding each period's own extraBedPerNight back in afterward
              // removes that drift — the weights themselves are still based on roomQuote (room-rate
              // only, never included extra bed), so only the numerator being distributed changes.
              const totalExtraBed = periodsToSplit.reduce((s, p) => s + (p.extraBedEnabled ? (Number(p.extraBedAmount) || 0) : 0), 0);
              const roomTotalNet = Math.max(0, roomTotal - totalExtraBed);

              // Discount/GST have no per-period breakdown of their own to split by — spread by
              // this period's share of the bill's total quoted revenue (same weight the
              // room/plan split above uses), so Taxes (D) stays on the identical per-night basis
              // as Room Sales (A)/Plan Sale, same principle as the merged-bill branch above.
              periodsToSplit.forEach((p) => {
                const { nights, roomQuote, planQuote } = quoteFor(p);
                const roomShare = totalsQ.room > 0 ? (roomTotalNet * roomQuote / totalsQ.room) : 0;
                const planShare = totalsQ.plan > 0 ? (planTotal * planQuote / totalsQ.plan) : 0;
                const weight = totalQuote > 0 ? (roomQuote + planQuote) / totalQuote : (1 / periodsToSplit.length);
                const periodFrom = p.fromDate ? String(p.fromDate).slice(0, 10) : txArrival;
                const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedAmount) || 0) / nights : 0;
                // extraBedAmt passed to pushNightly stays 0 here (not extraBedPerNight) — the real
                // per-period extra bed is already folded into roomAmt above (same convention the
                // checked-in branch and BookingRegisterReport.jsx use), and extraBedOpenByBucket
                // (fed from this same field) is a STILL-OPEN-bookings-only breakdown; this checked-
                // out booking's extra bed is already covered separately by extraBedRoomByBucket's
                // own direct ratePeriods read — passing it here too would double-count the two.
                pushNightly(
                  periodFrom, nights, (roomShare / nights) + extraBedPerNight, ((Number(tx.discountAmount) || 0) * weight) / nights, planShare / nights,
                  ((Number(tx.cgstAmount) || 0) * weight) / nights, ((Number(tx.sgstAmount) || 0) * weight) / nights, 0, txPending
                );
              });
            } else {
              // Tax: the bill's own already-computed cgstAmount/sgstAmount (accommodation-only,
              // already correctly slab-split via accom5Total/accom18Total and discount-adjusted at
              // settle time — see hotelGst.js) spread evenly across its nights, same as the revenue.
              pushNightly(txArrival, txNights, roomTotal / txNights, (Number(tx.discountAmount) || 0) / txNights, planTotal / txNights,
                (Number(tx.cgstAmount) || 0) / txNights, (Number(tx.sgstAmount) || 0) / txNights, 0, txPending);
            }
          }
        });
      }
    });
    return entries;
  }, [rawBookings, validTx, asOnDate]);

  const accrualByBucket = useMemo(() => {
    const blank = () => ({ room: 0, roomAllow: 0, plan: 0, cgst: 0, sgst: 0 });
    const buckets = { day: blank(), month: blank(), year: blank() };
    accrualEntries.forEach((e) => {
      if (e.date === asOnDate) { buckets.day.room += e.roomAmt; buckets.day.roomAllow += e.roomAllow; buckets.day.plan += e.planAmt; buckets.day.cgst += e.cgstAmt; buckets.day.sgst += e.sgstAmt; }
      if (e.date >= monthStart && e.date <= asOnDate) { buckets.month.room += e.roomAmt; buckets.month.roomAllow += e.roomAllow; buckets.month.plan += e.planAmt; buckets.month.cgst += e.cgstAmt; buckets.month.sgst += e.sgstAmt; }
      if (e.date >= fyStart && e.date <= asOnDate) { buckets.year.room += e.roomAmt; buckets.year.roomAllow += e.roomAllow; buckets.year.plan += e.planAmt; buckets.year.cgst += e.cgstAmt; buckets.year.sgst += e.sgstAmt; }
    });
    return buckets;
  }, [accrualEntries, asOnDate, monthStart, fyStart]);

  // Extra Bed on still-open bookings (2026-09-26 fix, see accrualEntries' checked-in branch above)
  // — display-only breakdown of the extraBedAmt slice already folded into accrualByBucket.room
  // (and therefore already inside report.A/Room Sales), same non-double-counting convention as
  // extraBedRoomByBucket uses for already-billed transactions.
  const extraBedOpenByBucket = useMemo(() => {
    const buckets = { day: 0, month: 0, year: 0 };
    accrualEntries.forEach((e) => {
      const amt = e.extraBedAmt || 0;
      if (!amt) return;
      if (e.date === asOnDate) buckets.day += amt;
      if (e.date >= monthStart && e.date <= asOnDate) buckets.month += amt;
      if (e.date >= fyStart && e.date <= asOnDate) buckets.year += amt;
    });
    return buckets;
  }, [accrualEntries, asOnDate, monthStart, fyStart]);

  // ── Combined GST for the Taxes section — Room/Plan's share now comes from accrualByBucket
  //    (2026-08-24, user-verified fix) instead of txByBucket, so it's on the SAME occupied-night
  //    basis as Room Sales (A)/Plan Sale above it, not the checkout-date cash basis txByBucket
  //    still correctly uses for Collections (E). Plus banquet's (banquetByBucket.gst, previously
  //    missing entirely) plus Other Services' (otherServicesGstByBucket above, previously missing
  //    entirely too) plus Restaurant's (restaurantGstByBucket above, previously missing entirely
  //    too). Deliberately a separate variable from txByBucket/report.tx — the Collections section
  //    (E) below reads report.collections.<bucket> (combinedCollectionsByBucket, added 2026-09-01),
  //    hotel + restaurant merged per method; Banquet's payments still aren't tracked per-method
  //    anywhere (no BanquetReservation field for it — a real, separate remaining gap). ──
  const combinedGstByBucket = useMemo(() => ({
    day:   { cgst: accrualByBucket.day.cgst   + banquetByBucket.gst.day.cgst   + otherServicesGstByBucket.day.cgst   + restaurantGstByBucket.day.cgst,   sgst: accrualByBucket.day.sgst   + banquetByBucket.gst.day.sgst   + otherServicesGstByBucket.day.sgst   + restaurantGstByBucket.day.sgst },
    month: { cgst: accrualByBucket.month.cgst + banquetByBucket.gst.month.cgst + otherServicesGstByBucket.month.cgst + restaurantGstByBucket.month.cgst, sgst: accrualByBucket.month.sgst + banquetByBucket.gst.month.sgst + otherServicesGstByBucket.month.sgst + restaurantGstByBucket.month.sgst },
    year:  { cgst: accrualByBucket.year.cgst  + banquetByBucket.gst.year.cgst  + otherServicesGstByBucket.year.cgst  + restaurantGstByBucket.year.cgst,  sgst: accrualByBucket.year.sgst  + banquetByBucket.gst.year.sgst  + otherServicesGstByBucket.year.sgst  + restaurantGstByBucket.year.sgst },
  }), [accrualByBucket, banquetByBucket, otherServicesGstByBucket, restaurantGstByBucket]);

  // ── Assemble the full report: sections → rows → { day, month, year } cells ──
  const report = useMemo(() => {
    const foodSale = { day: blankCell(), month: blankCell(), year: blankCell() };
    const barSale  = { day: blankCell(), month: blankCell(), year: blankCell() };
    BUCKETS.forEach(({ key }) => {
      const { food, bar } = foodAndBarSaleFromSummary(restSummary[key]);
      addLine(foodSale[key], food);
      addLine(barSale[key], bar);
    });

    const A = {}, B = {}, C = {}, D = {}, E = {}, planSale = {}, banquetSale = {};
    BUCKETS.forEach(({ key }) => {
      const hx  = txByBucket[key]; // still used below for Taxes/Collections only
      const acc = accrualByBucket[key];
      // Room Sales (A) / Plan Sale come ENTIRELY from accrualByBucket now (§35.7) — hx.roomSales/
      // hx.planSales (settled tx bucketed by paidAt) are deliberately NOT added here anymore, since
      // accrualEntries already includes checkedOut bookings' real settled figures, spread across
      // their actual occupied nights. Adding hx's own figures too would double-count that same
      // revenue a second time, lumped onto the checkout date.
      A[key] = blankCell();
      addLine(A[key], acc.room, acc.roomAllow);
      planSale[key] = blankCell();
      addLine(planSale[key], acc.plan);
      banquetSale[key] = { ...banquetByBucket.sale[key] };
      const bLine = blankCell();
      addLine(bLine, planSale[key].amount + foodSale[key].amount + barSale[key].amount + banquetSale[key].amount,
        planSale[key].allowance + foodSale[key].allowance + barSale[key].allowance + banquetSale[key].allowance);
      B[key] = bLine;
      // Other Sales (C) — sums the same per-label breakdown otherSalesRows renders (§43.6), no
      // longer hx.otherCharges (superseded — that only ever covered the legacy extraCharges path,
      // which otherSalesByBucket already includes alongside HotelWalkInTransaction.services[] and,
      // as of 2026-08-10, Banquet's Hall Charge + Additional Charges).
      const cLine = blankCell();
      // Fixed 2026-09-09 — otherSalesByBucket[key] is a Map whose values are wrapper objects
      // ({ cell, label, rate }, see addTo()/otherSalesRows' own correct `.get(groupKey)?.cell`
      // access above), not the cell itself. Reading `.amount`/`.allowance` straight off the
      // wrapper always read undefined, so addLine(cLine, undefined, ...) turned cLine.amount into
      // NaN the moment any Other Sales row existed — Total (C) then rendered blank (NaN is falsy)
      // even though every individual Other Sales row above it displayed correctly (they read the
      // Map entries correctly, via `.cell`, unlike this line).
      otherSalesByBucket[key].forEach((entry) => addLine(cLine, entry.cell.amount, entry.cell.allowance));
      C[key] = cLine;
      // Taxes (D) — hotel's GST (hx) + Banquet's GST (combinedGstByBucket, 2026-08-10 — previously
      // missing entirely since Banquet's GST was never saved).
      const dLine = blankCell();
      addLine(dLine, combinedGstByBucket[key].cgst + combinedGstByBucket[key].sgst);
      D[key] = dLine;
      const col = combinedCollectionsByBucket[key];
      const eLine = blankCell();
      const advTotal = ADV_PM_KEYS.reduce((s, m) => s + (bookingAdvByBucket[key][m] || 0), 0);
      // Double-count fix (2026-10-14) — col.advance ("HO Office Advance", HotelTransaction.
      // advancePaid) is NOT new cash: HotelBillingDialog.jsx sets advancePaid = booking.
      // advanceAmount, i.e. it's the exact same money already counted once below via advTotal
      // (bookingAdvByBucket, the day the advance was actually collected at booking/check-in).
      // col.advance only exists here to show how much of THIS bill's total was already covered by
      // that earlier advance — including it again in Total (E) summed the same cash twice whenever
      // a booking's createdAt and its checkout paidAt both fell within the same day/month/year
      // window (the common case), matching the user-reported "double amount in day end" bug.
      // "HO Office Advance" keeps showing as its own informational row (collectionCells('advance')
      // below) — only this Total (E) formula changes.
      addLine(eLine, col.cash + col.card + col.upi + col.wallet + col.cheque + col.btc + col.banktransfer + advTotal);
      E[key] = eLine;
    });

    const F = {};
    BUCKETS.forEach(({ key }) => {
      const line = blankCell();
      [A, B, C, D, E].forEach((section) => addLine(line, section[key].amount, section[key].allowance));
      F[key] = line;
    });

    return { A, B, C, D, E, F, planSale, foodSale, barSale, banquetSale, tx: txByBucket, collections: combinedCollectionsByBucket };
  }, [txByBucket, restSummary, accrualByBucket, otherSalesByBucket, banquetByBucket, combinedGstByBucket, combinedCollectionsByBucket, bookingAdvByBucket]);

  // ── Debtor Suspense (2026-11-01, agent.md, explicit user formula) — Revenue recognized today
  //    (Rate + Food&Beverage + Other Sales + Taxes) minus money actually collected today
  //    (Collections, which already nets BTC/Credit Card/Cash/etc. in) = the net movement in money
  //    owed to the hotel for the day. Replaces the earlier "only today's still-unbilled room/plan
  //    accrual" definition (which could never go negative) — this one can, and does, whenever a
  //    day's collections (e.g. a big BTC settlement from a PAST bill) exceed today's own new
  //    revenue; that's accounted for by this formula on purpose, per the user's own working. ──
  const suspenseByBucket = useMemo(() => {
    const buckets = { day: 0, month: 0, year: 0 };
    BUCKETS.forEach(({ key }) => {
      buckets[key] = (report.A[key].net || 0) + (report.B[key].net || 0) + (report.C[key].net || 0)
        + (report.D[key].net || 0) - (report.E[key].net || 0);
    });
    return buckets;
  }, [report]);

  // Extra Bed / Room Sales split for the "Rate" section (2026-09-23, moved here from Other Sales
  // per user request) — report.A (Total (A) = Room Sales, accrual-basis) already INCLUDES the
  // extraBedAmount baked into tx.roomCharges (see extraBedRoomByBucket's own comment above), so
  // showing "Extra Bed" and "Room Sales" as two separate lines that must still sum to the
  // unchanged Total (A) requires subtracting Extra Bed back out of the Room Sales line here —
  // display-only split, Total (A) itself is untouched (still the true full figure).
  const rateSplit = useMemo(() => {
    const extraBedCells = {}, roomSalesLessExtraBedCells = {};
    BUCKETS.forEach(({ key }) => {
      // Billed (extraBedRoomByBucket) + still-open/unbilled (extraBedOpenByBucket, 2026-09-26 fix)
      // — both are already folded into report.A (Room Sales) via tx.roomCharges / accrualByBucket.room
      // respectively, so combining them here for the breakdown row still nets correctly against A.
      const extraBed = (extraBedRoomByBucket[key] || 0) + (extraBedOpenByBucket[key] || 0);
      extraBedCells[key] = { amount: extraBed, allowance: 0, net: extraBed };
      roomSalesLessExtraBedCells[key] = {
        amount: report.A[key].amount - extraBed,
        allowance: report.A[key].allowance,
        net: report.A[key].net - extraBed,
      };
    });
    return { extraBedCells, roomSalesLessExtraBedCells };
  }, [report.A, extraBedRoomByBucket, extraBedOpenByBucket]);

  // ── Export rows — mirrors the on-screen table row-for-row (agent.md §8: Export must show what
  //    you see, not a reinterpretation of it) so the CSV can be built independently of the JSX. ──
  const exportRows = useMemo(() => {
    const collectionCells = (k) => ({
      day:   { amount: report.collections.day[k],   allowance: 0, net: report.collections.day[k] },
      month: { amount: report.collections.month[k], allowance: 0, net: report.collections.month[k] },
      year:  { amount: report.collections.year[k],  allowance: 0, net: report.collections.year[k] },
    });
    const gstCells = (field) => ({
      day:   { amount: combinedGstByBucket.day[field],   allowance: 0, net: combinedGstByBucket.day[field] },
      month: { amount: combinedGstByBucket.month[field], allowance: 0, net: combinedGstByBucket.month[field] },
      year:  { amount: combinedGstByBucket.year[field],  allowance: 0, net: combinedGstByBucket.year[field] },
    });
    return [
      { section: 'Rate', label: 'Extra Bed', cells: rateSplit.extraBedCells },
      { section: 'Rate', label: 'Room Sales', cells: rateSplit.roomSalesLessExtraBedCells },
      { section: 'Rate', label: 'Total (A)', cells: report.A },

      { section: 'Food & Beverage', label: 'Banquet', cells: report.banquetSale },
      { section: 'Food & Beverage', label: 'Plan Sale', cells: report.planSale },
      { section: 'Food & Beverage', label: 'Food Sale', cells: report.foodSale },
      { section: 'Food & Beverage', label: 'Bar Sale', cells: report.barSale },
      { section: 'Food & Beverage', label: 'Total (B)', cells: report.B },

      ...(otherSalesRows.length
        ? otherSalesRows.map((r) => ({ section: 'Other Sales', label: r.label, cells: r.cells }))
        : [{ section: 'Other Sales', label: 'Other Charges', cells: report.C }]),
      { section: 'Other Sales', label: 'Total (C)', cells: report.C },

      { section: 'Taxes', label: 'Central GST', cells: gstCells('cgst') },
      { section: 'Taxes', label: 'State GST', cells: gstCells('sgst') },
      { section: 'Taxes', label: 'Total (D)', cells: report.D },

      { section: 'Collections', label: 'Cash', cells: collectionCells('cash') },
      { section: 'Collections', label: 'Credit Card', cells: collectionCells('card') },
      { section: 'Collections', label: 'Phone Pe (UPI)', cells: collectionCells('upi') },
      { section: 'Collections', label: 'Company (BTC)', cells: collectionCells('btc') },
      ...['cheque', 'wallet', 'banktransfer']
        .filter((k) => report.collections.year[k] > 0)
        .map((k) => ({
          section: 'Collections',
          label: k === 'cheque' ? 'Cheque' : k === 'wallet' ? 'Wallet' : 'Bank Transfer',
          cells: collectionCells(k),
        })),
      ...ADV_PM_KEYS
        .filter((k) => bookingAdvByBucket.year[k] > 0)
        .map((k) => ({
          section: 'Collections',
          label: ADV_PM_LABELS[k],
          cells: {
            day:   { amount: bookingAdvByBucket.day[k],   allowance: 0, net: bookingAdvByBucket.day[k] },
            month: { amount: bookingAdvByBucket.month[k], allowance: 0, net: bookingAdvByBucket.month[k] },
            year:  { amount: bookingAdvByBucket.year[k],  allowance: 0, net: bookingAdvByBucket.year[k] },
          },
        })),
      { section: 'Collections', label: 'Debtor Suspense', cells: {
        day:   { amount: suspenseByBucket.day,   allowance: 0, net: suspenseByBucket.day },
        month: { amount: suspenseByBucket.month, allowance: 0, net: suspenseByBucket.month },
        year:  { amount: suspenseByBucket.year,  allowance: 0, net: suspenseByBucket.year },
      } },
      { section: 'Collections', label: 'Total (E)', cells: report.E },

      { section: 'Summary', label: 'Rate', cells: report.A },
      { section: 'Summary', label: 'Food & Beverage', cells: report.B },
      { section: 'Summary', label: 'Other Sales', cells: report.C },
      { section: 'Summary', label: 'Taxes', cells: report.D },
      { section: 'Summary', label: 'Collection', cells: report.E },
      { section: 'Summary', label: 'Total (F)', cells: report.F },
    ];
  }, [report, otherSalesRows, combinedGstByBucket, rateSplit, bookingAdvByBucket]);

  function buildExportRows() {
    return exportRows.map((r) => (r.unavailable ? {
      section: r.section, label: r.label,
      dayAmt: 'N/A', dayAllow: 'N/A', dayNet: 'N/A',
      monthAmt: 'N/A', monthAllow: 'N/A', monthNet: 'N/A',
      yearAmt: 'N/A', yearAllow: 'N/A', yearNet: 'N/A',
    } : {
      section: r.section, label: r.label,
      dayAmt: r.cells.day.amount.toFixed(2), dayAllow: r.cells.day.allowance.toFixed(2), dayNet: r.cells.day.net.toFixed(2),
      monthAmt: r.cells.month.amount.toFixed(2), monthAllow: r.cells.month.allowance.toFixed(2), monthNet: r.cells.month.net.toFixed(2),
      yearAmt: r.cells.year.amount.toFixed(2), yearAllow: r.cells.year.allowance.toFixed(2), yearNet: r.cells.year.net.toFixed(2),
    }));
  }

  function exportSubtitle() {
    return `As on: ${fmtD(asOnDate)}`;
  }

  // Day End lock (2026-10-30, agent.md — Sinclairs Bill Date drift fix) — permanently closes
  // `asOnDate` so it can never be used as a businessDate backdate target again (chip or any
  // per-bill Bill Date correction). One-way: this never unlocks a date.
  async function handleDayEndLock() {
    if (!window.confirm(`Lock ${fmtD(asOnDate)} via Day End? This date can never be backdated to again after this.`)) return;
    setDayEndLocking(true);
    try {
      await lockDayEnd(asOnDate);
      dispatch(openSnackbar({ open: true, message: `Day End locked for ${fmtD(asOnDate)}`, variant: 'alert', alert: { color: 'success' } }));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.response?.data?.message || err?.message || 'Failed to lock Day End', variant: 'alert', alert: { color: 'error' } }));
    } finally {
      setDayEndLocking(false);
    }
  }

  // Unlock (2026-10-31, agent.md, explicit user request) — reverses a Day End lock. The cascading
  // single-cutoff model means unlocking `asOnDate` also reopens every LATER date that was locked
  // (there's no way to unlock one date in isolation while a later one stays closed) — the confirm
  // prompt spells that out explicitly using the current lockedThrough value before the user commits.
  async function handleDayEndUnlock() {
    const warning = lockedThrough && lockedThrough > asOnDate
      ? `Unlock ${fmtD(asOnDate)} via Day End? This also reopens every date from ${fmtD(asOnDate)} through ${fmtD(lockedThrough)} — not just this one.`
      : `Unlock ${fmtD(asOnDate)} via Day End?`;
    if (!window.confirm(warning)) return;
    setDayEndUnlocking(true);
    try {
      const result = await unlockDayEnd(asOnDate);
      dispatch(openSnackbar({ open: true, message: result?.message || `Day End unlocked for ${fmtD(asOnDate)}`, variant: 'alert', alert: { color: 'success' } }));
      dispatch(fetchBusinessDate());
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.response?.data?.message || err?.message || 'Failed to unlock Day End', variant: 'alert', alert: { color: 'error' } }));
    } finally {
      setDayEndUnlocking(false);
    }
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Day End Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      // Section as a full-width header row, matching the on-screen table's colored bars (2026-08-22
      // — the flat "Section" column repeated on every row read as confusing/cluttered on the PDF).
      groupByColumnIndex: 0,
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `day-end-report-${asOnDate}.xlsx`,
        sheetName: 'Day End',
        title: 'Day End Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        // Same section-header-row treatment as the PDF above, instead of a repeated column.
        groupByKey: 'section',
      });
    } finally {
      setExporting(false);
    }
  }

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = { fontWeight: 700, fontSize: '0.72rem', py: 0.8, bgcolor: '#0d1b2a', color: '#fff !important', textAlign: 'center' };
  const SUBHDR = { fontWeight: 700, fontSize: '0.68rem', py: 0.6, bgcolor: alpha('#0d1b2a', 0.8), color: '#fff !important', textAlign: 'center' };
  const cellSx = { py: 0.5, px: 0.8, fontSize: '0.74rem', textAlign: 'right', whiteSpace: 'nowrap' };
  const labelSx = { py: 0.5, px: 0.9, fontSize: '0.74rem', textAlign: 'left' };

  // A 3-cell (Amount/Allowance/NET) version for line items inside each bucket
  // linkBuilder (2026-08-24, Booking Register drill-down) — optional (bucketKey) => url|null.
  // When it returns a URL for a given Day/Month/Year cell, that cell's whole 3-column group
  // becomes clickable and navigates there; a null return (Year, on hold) leaves the cell plain.
  function TripleRow({ label, cells, bold, highlight, indent, unavailable, reason, linkBuilder, onDayClick }) {
    return (
      <TableRow sx={highlight ? { bgcolor: alpha('#f7b500', 0.35) } : bold ? { bgcolor: alpha('#0d1b2a', 0.06) } : undefined}>
        <TableCell sx={{ ...labelSx, fontWeight: bold ? 700 : 400, pl: indent ? 3 : 0.9 }}>{label}</TableCell>
        {BUCKETS.map(({ key }) => {
          if (unavailable) {
            return (
              <TableCell key={key} colSpan={3} sx={cellSx}>
                <Tooltip title={reason} arrow placement="top">
                  <Box component="span" sx={{ color: 'text.disabled', display: 'inline-flex', alignItems: 'center', gap: 0.3, justifyContent: 'flex-end', width: '100%' }}>
                    — <InfoOutlinedIcon sx={{ fontSize: 12 }} />
                  </Box>
                </Tooltip>
              </TableCell>
            );
          }
          const c = cells[key];
          const link = linkBuilder ? linkBuilder(key) : null;
          const dayClick = key === 'day' ? onDayClick : undefined;
          return (
            <TableCellGroup key={key} amount={money(c.amount)} allowance={money(c.allowance)} net={money(c.net)} bold={bold} link={link} onAmountClick={dayClick} />
          );
        })}
      </TableRow>
    );
  }
  function TableCellGroup({ amount, allowance, net, bold, link, onAmountClick }) {
    const clickableNav = link ? {
      cursor: 'pointer',
      '&:hover': { textDecoration: 'underline', bgcolor: alpha('#1565c0', 0.06) },
    } : undefined;
    const clickableAmt = onAmountClick ? {
      cursor: 'pointer',
      '&:hover': { textDecoration: 'underline', bgcolor: alpha('#1b5e20', 0.06) },
    } : undefined;
    const onClickNav = link ? () => navigate(link) : undefined;
    const onClickAmt = link ? () => navigate(link) : onAmountClick;
    const titleAmt = link ? 'View in Booking Register' : onAmountClick ? 'View individual bills' : undefined;
    return (
      <>
        <TableCell onClick={onClickAmt} sx={{ ...cellSx, fontWeight: bold ? 700 : 400, ...(link ? clickableNav : clickableAmt) }} title={titleAmt}>{amount}</TableCell>
        <TableCell onClick={onClickNav} sx={{ ...cellSx, color: 'text.secondary', ...clickableNav }}>{allowance}</TableCell>
        <TableCell onClick={onClickNav} sx={{ ...cellSx, fontWeight: bold ? 700 : 600, color: bold ? 'inherit' : '#2e7d32', ...clickableNav }}>{net}</TableCell>
      </>
    );
  }

  const loading = txLoading || restLoading;

  const KPI = [
    { label: "Today's Room Sales", value: `₹${money(report.A.day.amount)}`,       color: '#1565c0', Icon: ReceiptLongRoundedIcon },
    { label: "Today's Restaurant", value: `₹${money(report.foodSale.day.amount + report.barSale.day.amount)}`, color: '#e65100', Icon: RestaurantRoundedIcon },
    { label: "Today's Taxes",      value: `₹${money(report.D.day.amount)}`,       color: '#6a1b9a', Icon: PercentRoundedIcon },
    { label: "Today's Collection", value: `₹${money(report.E.day.amount)}`,       color: '#2e7d32', Icon: SavingsRoundedIcon },
    { label: "Today's Total (F)",  value: `₹${money(report.F.day.amount)}`,       color: '#0d1b2a', Icon: PaidRoundedIcon },
  ];

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Day End Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={fmtD(asOnDate)} size="small" sx={{ fontWeight: 700, bgcolor: alpha('#0d1b2a', 0.1), color: '#0d1b2a' }} />
                <ReportExportMenu
                  exporting={exporting}
                  onExportPdf={handleExportPdf}
                  onExportExcel={handleExportExcel}
                  sx={{ background: HEADER_GRADIENT }}
                />
              </Stack>
            }
          >
            <Stack spacing={2.5}>

              {/* ── KPI summary cards ── */}
              <Grid container spacing={1.5}>
                {KPI.map(({ label, value, color, Icon }) => (
                  <Grid key={label} size={{ xs: 6, sm: 4, md: 2.4 }}>
                    <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(color, 0.24), bgcolor: alpha(color, 0.06), display: 'flex', alignItems: 'center', gap: 1.25 }}>
                      <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha(color, 0.14), display: 'grid', placeItems: 'center' }}>
                        <Icon sx={{ fontSize: 19, color }} />
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: 15, fontWeight: 800, color, lineHeight: 1.15 }}>{value}</Typography>
                        <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>{label}</Typography>
                      </Box>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Filter — a single date, per the explicit ask ── */}
              <Grid container spacing={1.5} alignItems="flex-end">
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
                    <TextField fullWidth size="small" type="date" value={asOnDate}
                      onChange={(e) => setAsOnDate(e.target.value)} InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
                {asOnDate !== (businessDate || today) && (
                  <Grid size={{ xs: 12, sm: 6, md: 'auto' }}>
                    <Button size="small" onClick={() => setAsOnDate(businessDate || today)} sx={{ borderRadius: 2 }}>
                      Reset to Business Date
                    </Button>
                  </Grid>
                )}
                {canLockDayEnd && (
                  <Grid size={{ xs: 12, sm: 6, md: 'auto' }}>
                    <Button
                      size="small"
                      variant="contained"
                      color="warning"
                      startIcon={<LockRoundedIcon fontSize="small" />}
                      disabled={dayEndLocking}
                      onClick={handleDayEndLock}
                      sx={{ borderRadius: 2 }}
                    >
                      {dayEndLocking ? 'Locking…' : 'Day End'}
                    </Button>
                  </Grid>
                )}
                {/* Unlock (2026-10-31, agent.md) — SUPER_ADMIN only, shown only when asOnDate is
                    actually currently locked. Reopening is the riskier direction, so it's kept
                    visually distinct (outlined, not filled) from the Day End lock button above. */}
                {canUnlockDayEnd && lockedThrough && asOnDate <= lockedThrough && (
                  <Grid size={{ xs: 12, sm: 6, md: 'auto' }}>
                    <Button
                      size="small"
                      variant="outlined"
                      color="warning"
                      startIcon={<LockOpenRoundedIcon fontSize="small" />}
                      disabled={dayEndUnlocking}
                      onClick={handleDayEndUnlock}
                      sx={{ borderRadius: 2 }}
                    >
                      {dayEndUnlocking ? 'Unlocking…' : 'Unlock'}
                    </Button>
                  </Grid>
                )}
              </Grid>
              <Typography variant="caption" color="text.secondary">
                For {fmtD(asOnDate)} · Month = 1-{fmtD(monthStart).slice(3)} to {fmtD(asOnDate)} (MTD) · Year = FY {fyYear}-{String((fyYear + 1) % 100).padStart(2, '0')} to date (YTD)
              </Typography>
              <Typography variant="caption" color="text.disabled">
                Room Sales / Plan Sale are attributed to the night a room was actually occupied — including currently occupied rooms and already-billed stays alike — not the date a bill happened to be settled.
              </Typography>
              <Typography variant="caption" color="text.disabled">
                Banquet Sales is bucketed by when the bill was last saved as Paid, not a dedicated billing date (none is stored). Other Sales combines individually-billed Other Services, the room-checkout Other Charges bucket, and Banquet's Hall Charge + Additional Charges (each shown by name). Banquet's GST is included in the Taxes section below (bills made before 2026-08-10 predate this and won't have a GST/Hall Charge/Additional Charges split).
              </Typography>

              {/* ── Table — contained horizontal scroll on narrow screens (agent.md §10) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', minWidth: 980 }}>
                  <colgroup>
                    <col style={{ width: 200 }} />
                    {BUCKETS.map((g) => [
                      <col key={`${g.key}-amt`} style={{ width: 110 }} />,
                      <col key={`${g.key}-allow`} style={{ width: 90 }} />,
                      <col key={`${g.key}-net`} style={{ width: 110 }} />,
                    ])}
                  </colgroup>
                  <TableHead>
                    <TableRow>
                      <TableCell rowSpan={2} sx={HDR}>Description</TableCell>
                      {BUCKETS.map((g) => (
                        <TableCell key={g.key} colSpan={3} sx={HDR}>{g.label}</TableCell>
                      ))}
                    </TableRow>
                    <TableRow>
                      {BUCKETS.map((g) => [
                        <TableCell key={`${g.key}-amt`} sx={SUBHDR}>Amount</TableCell>,
                        <TableCell key={`${g.key}-allow`} sx={SUBHDR}>Allowance</TableCell>,
                        <TableCell key={`${g.key}-net`} sx={SUBHDR}>NET</TableCell>,
                      ])}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {/* Rate */}
                    <TableRow sx={{ bgcolor: alpha('#f7b500', 0.55) }}>
                      <TableCell colSpan={10} sx={{ ...labelSx, fontWeight: 800 }}>Rate</TableCell>
                    </TableRow>
                    <TripleRow label="Extra Bed" indent cells={rateSplit.extraBedCells} linkBuilder={extraBedRegisterLink} />
                    <TripleRow label="Room Sales" indent cells={rateSplit.roomSalesLessExtraBedCells} linkBuilder={roomSalesRegisterLink} />
                    <TripleRow label="Total (A)" bold cells={report.A} />

                    {/* Food & Beverage */}
                    <TableRow><TableCell colSpan={10} sx={{ ...labelSx, fontWeight: 700, pt: 1.5 }}>Food &amp; Beverage :-</TableCell></TableRow>
                    <TripleRow label="Banquet" indent cells={report.banquetSale} linkBuilder={banquetInvoiceListLink} />
                    <TripleRow label="Plan Sale" indent cells={report.planSale} linkBuilder={planSaleRegisterLink} />
                    <TripleRow label="Food Sale" indent cells={report.foodSale} linkBuilder={restaurantConsolidatedLink} />
                    <TripleRow label="Bar Sale" indent cells={report.barSale} linkBuilder={restaurantConsolidatedLink} />
                    <TripleRow label="Total (B)" bold cells={report.B} />

                    {/* Other Sales — one row per charge/service name (2026-08-08, §43.6) instead of
                        a single combined line; falls back to a placeholder row when there's no
                        data for this period at all, so Total (C) never sits with nothing above it. */}
                    <TableRow><TableCell colSpan={10} sx={{ ...labelSx, fontWeight: 700, pt: 1.5 }}>Other Sales :-</TableCell></TableRow>
                    {otherSalesRows.length
                      ? otherSalesRows.map((r) => (
                          <TripleRow key={r.label} label={r.label} indent cells={r.cells}
                            // Hall Charge drill-down (2026-08-24, same treatment as "Banquet" §127) —
                            // it comes from the same validBanquet source/date key (fromDate),
                            // so the exact same banquetInvoiceListLink applies unchanged. Every other
                            // Other Sales row (Additional Charges, legacy service names, etc.) stays
                            // unlinked — not asked for, and those aren't all banquet-sourced anyway.
                            linkBuilder={r.label === 'Hall Charge' ? banquetInvoiceListLink : undefined} />
                        ))
                      : <TripleRow label="Other Charges" indent cells={report.C} />}
                    <TripleRow label="Total (C)" bold cells={report.C} />

                    {/* Taxes — Central GST / State GST are each the sum of every head's real GST
                        (Room+Plan accommodation tax computed per-room at its own slab rate,
                        Other Sales/Banquet read straight off each bill's own stored cgst/sgst,
                        Restaurant via the flat-5% recompute — see combinedGstByBucket above). */}
                    <TableRow><TableCell colSpan={10} sx={{ ...labelSx, fontWeight: 700, pt: 1.5 }}>Taxes :-</TableCell></TableRow>
                    <TripleRow label="Central GST" indent cells={gstRowCells(combinedGstByBucket, 'cgst')} />
                    <TripleRow label="State GST" indent cells={gstRowCells(combinedGstByBucket, 'sgst')} />
                    <TripleRow label="Total (D)" bold cells={report.D} />

                    {/* Collections */}
                    <TableRow><TableCell colSpan={10} sx={{ ...labelSx, fontWeight: 700, pt: 1.5 }}>Collections :-</TableCell></TableRow>
                    {[
                      ['Cash', 'cash'], ['Credit Card', 'card'], ['Phone Pe (UPI)', 'upi'],
                      ['Company (BTC)', 'btc'], ['HO Office Advance', 'advance'],
                    ].map(([label, k]) => (
                      <TripleRow key={k} label={label} indent cells={{
                        day:   { amount: report.collections.day[k],   allowance: 0, net: report.collections.day[k] },
                        month: { amount: report.collections.month[k], allowance: 0, net: report.collections.month[k] },
                        year:  { amount: report.collections.year[k],  allowance: 0, net: report.collections.year[k] },
                      }} onDayClick={report.collections.day[k] > 0 ? () => handleOpenDrillDown(k, label) : undefined} />
                    ))}
                    {['cheque', 'wallet', 'banktransfer'].filter((k) => report.collections.year[k] > 0).map((k) => {
                      const lbl = k === 'cheque' ? 'Cheque' : k === 'wallet' ? 'Wallet' : 'Bank Transfer';
                      return (
                        <TripleRow key={k} label={lbl} indent cells={{
                          day:   { amount: report.collections.day[k],   allowance: 0, net: report.collections.day[k] },
                          month: { amount: report.collections.month[k], allowance: 0, net: report.collections.month[k] },
                          year:  { amount: report.collections.year[k],  allowance: 0, net: report.collections.year[k] },
                        }} onDayClick={report.collections.day[k] > 0 ? () => handleOpenDrillDown(k, lbl) : undefined} />
                      );
                    })}
                    {ADV_PM_KEYS.filter((k) => bookingAdvByBucket.year[k] > 0).map((k) => (
                      <TripleRow key={`adv-${k}`} label={ADV_PM_LABELS[k]} indent cells={{
                        day:   { amount: bookingAdvByBucket.day[k],   allowance: 0, net: bookingAdvByBucket.day[k] },
                        month: { amount: bookingAdvByBucket.month[k], allowance: 0, net: bookingAdvByBucket.month[k] },
                        year:  { amount: bookingAdvByBucket.year[k],  allowance: 0, net: bookingAdvByBucket.year[k] },
                      }} />
                    ))}
                    {/* Suspense (2026-10-29) — informational only, not folded into Total (E);
                        see suspenseByBucket above for why. */}
                    <TripleRow label="Debtor Suspense" indent cells={{
                      day:   { amount: suspenseByBucket.day,   allowance: 0, net: suspenseByBucket.day },
                      month: { amount: suspenseByBucket.month, allowance: 0, net: suspenseByBucket.month },
                      year:  { amount: suspenseByBucket.year,  allowance: 0, net: suspenseByBucket.year },
                    }} linkBuilder={suspenseRegisterLink} />
                    <TripleRow label="Total (E)" bold cells={report.E} />

                    {/* Summary */}
                    <TableRow><TableCell colSpan={10} sx={{ ...labelSx, fontWeight: 700, pt: 1.5 }}>Summary :-</TableCell></TableRow>
                    <TripleRow label="Rate" indent cells={report.A} />
                    <TripleRow label="Food & Beverage" indent cells={report.B} />
                    <TripleRow label="Other Sales" indent cells={report.C} />
                    <TripleRow label="Taxes" indent cells={report.D} />
                    <TripleRow label="Collection" indent cells={report.E} />
                    <TripleRow label="Total (F)" bold highlight cells={report.F} />
                  </TableBody>
                </Table>
              </TableContainer>

              {loading && (
                <Typography variant="caption" color="text.disabled">Refreshing…</Typography>
              )}

            </Stack>
          </MainCard>
        </Grid>
      </Grid>

      {/* ── Collection Bifurcation Dialog ── */}
      <Dialog
        open={drillDown.open}
        onClose={() => setDrillDown({ open: false, key: '', label: '' })}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #0d1b2a 0%, #1b3a5c 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>{drillDown.label} — For The Day</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Individual bills · {fmtD(asOnDate)}</Typography>
              </Box>
              <IconButton size="small" onClick={() => setDrillDown({ open: false, key: '', label: '' })}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: 0, bgcolor: 'grey.50' }}>
          {drillLoading ? (
            <Box sx={{ py: 6, textAlign: 'center' }}>
              <CircularProgress size={28} sx={{ color: '#1b3a5c' }} />
              <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.secondary' }}>Loading bills…</Typography>
            </Box>
          ) : (
            <Stack>
              {/* Hotel Bills */}
              {drillHotelBills.length > 0 && (
                <Box>
                  <Box sx={{ px: 2.5, py: 1, bgcolor: alpha('#1b3a5c', 0.08) }}>
                    <Typography sx={{ fontSize: 11, fontWeight: 700, color: '#1b3a5c', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      Hotel Bills ({drillHotelBills.length})
                    </Typography>
                  </Box>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ '& th': { fontSize: '0.72rem', fontWeight: 700, color: '#64748B', bgcolor: '#F8FAFC', py: 0.8 } }}>
                        <TableCell>Bill No</TableCell>
                        <TableCell>Guest</TableCell>
                        <TableCell>Room</TableCell>
                        <TableCell align="right">Amount</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {drillHotelBills.map((b, i) => (
                        <TableRow key={i} sx={{ '&:nth-of-type(even)': { bgcolor: '#FCFDFD' } }}>
                          <TableCell sx={{ fontSize: '0.78rem', fontWeight: 600 }}>{b.billNo || '—'}</TableCell>
                          <TableCell sx={{ fontSize: '0.78rem' }}>{b.guestName || '—'}</TableCell>
                          <TableCell sx={{ fontSize: '0.78rem' }}>{b.roomNumber || '—'}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#0d1b2a' }}>₹{money(b.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <Box sx={{ px: 2.5, py: 0.75, textAlign: 'right', borderTop: '1px solid #E2E8F0' }}>
                    <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#1b3a5c' }}>
                      Subtotal: ₹{money(drillHotelBills.reduce((s, b) => s + b.amount, 0))}
                    </Typography>
                  </Box>
                </Box>
              )}

              {/* Restaurant Bills */}
              {(drillRestBills.length > 0 || drillLoading) && <Divider />}
              {drillRestBills.length > 0 && (
                <Box>
                  <Box sx={{ px: 2.5, py: 1, bgcolor: alpha('#DE5A3D', 0.08) }}>
                    <Typography sx={{ fontSize: 11, fontWeight: 700, color: '#DE5A3D', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      Restaurant Bills ({drillRestBills.length})
                    </Typography>
                  </Box>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ '& th': { fontSize: '0.72rem', fontWeight: 700, color: '#64748B', bgcolor: '#F8FAFC', py: 0.8 } }}>
                        <TableCell>Bill No</TableCell>
                        <TableCell>Table / Guest</TableCell>
                        <TableCell align="right">Amount</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {drillRestBills.map((b, i) => {
                        const pmAmt = Number(b[drillDown.key]) || Number(b.amount) || 0;
                        return (
                          <TableRow key={i} sx={{ '&:nth-of-type(even)': { bgcolor: '#FCFDFD' } }}>
                            <TableCell sx={{ fontSize: '0.78rem', fontWeight: 600 }}>{b.billNo || b.invoiceNo || '—'}</TableCell>
                            <TableCell sx={{ fontSize: '0.78rem' }}>{b.tableName || b.tableCode || b.custName || '—'}</TableCell>
                            <TableCell align="right" sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#0d1b2a' }}>₹{money(pmAmt)}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  <Box sx={{ px: 2.5, py: 0.75, textAlign: 'right', borderTop: '1px solid #E2E8F0' }}>
                    <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#DE5A3D' }}>
                      Subtotal: ₹{money(drillRestBills.reduce((s, b) => s + (Number(b[drillDown.key]) || Number(b.amount) || 0), 0))}
                    </Typography>
                  </Box>
                </Box>
              )}

              {/* Other Services (Walk-in) Bills */}
              {drillWalkinBills.length > 0 && <Divider />}
              {drillWalkinBills.length > 0 && (
                <Box>
                  <Box sx={{ px: 2.5, py: 1, bgcolor: alpha('#16A34A', 0.08) }}>
                    <Typography sx={{ fontSize: 11, fontWeight: 700, color: '#16A34A', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      Other Services Bills ({drillWalkinBills.length})
                    </Typography>
                  </Box>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ '& th': { fontSize: '0.72rem', fontWeight: 700, color: '#64748B', bgcolor: '#F8FAFC', py: 0.8 } }}>
                        <TableCell>Bill No</TableCell>
                        <TableCell>Guest</TableCell>
                        <TableCell align="right">Amount</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {drillWalkinBills.map((b, i) => (
                        <TableRow key={i} sx={{ '&:nth-of-type(even)': { bgcolor: '#FCFDFD' } }}>
                          <TableCell sx={{ fontSize: '0.78rem', fontWeight: 600 }}>{b.billNo || '—'}</TableCell>
                          <TableCell sx={{ fontSize: '0.78rem' }}>{b.guestName || '—'}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#0d1b2a' }}>₹{money(b.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <Box sx={{ px: 2.5, py: 0.75, textAlign: 'right', borderTop: '1px solid #E2E8F0' }}>
                    <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#16A34A' }}>
                      Subtotal: ₹{money(drillWalkinBills.reduce((s, b) => s + b.amount, 0))}
                    </Typography>
                  </Box>
                </Box>
              )}

              {/* Empty state */}
              {!drillLoading && drillHotelBills.length === 0 && drillRestBills.length === 0 && drillWalkinBills.length === 0 && (
                <Box sx={{ py: 5, textAlign: 'center' }}>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>No individual bills found for this date.</Typography>
                </Box>
              )}

              {/* Grand total */}
              {(drillHotelBills.length + drillRestBills.length + drillWalkinBills.length) > 0 && (
                <Box sx={{ px: 2.5, py: 1.5, bgcolor: alpha('#0d1b2a', 0.06), borderTop: '2px solid #0d1b2a' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#0d1b2a' }}>
                      Total ({drillHotelBills.length + drillRestBills.length + drillWalkinBills.length} bills)
                    </Typography>
                    <Typography sx={{ fontSize: '0.9rem', fontWeight: 800, color: '#0d1b2a' }}>
                      ₹{money(
                        drillHotelBills.reduce((s, b) => s + b.amount, 0) +
                        drillRestBills.reduce((s, b) => s + (Number(b[drillDown.key]) || Number(b.amount) || 0), 0) +
                        drillWalkinBills.reduce((s, b) => s + b.amount, 0)
                      )}
                    </Typography>
                  </Stack>
                </Box>
              )}
            </Stack>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
