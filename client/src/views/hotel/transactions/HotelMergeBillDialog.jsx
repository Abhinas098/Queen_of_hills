import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchRooms, fetchCompanies } from '../../../store/slices/hotel';
import CompanyAutocompleteField from '../../../ui-component/CompanyAutocompleteField';
import { gstRateEachSide, resolveGstRate } from '../../../utils/hotelGst';
import { openSnackbar } from '../../../store/slices/snackbar';
import useAuth from '../../../hooks/useAuth';
import * as hotelApi from '../../../api/hotel';
import { mergeSettleHotelBills } from '../../../api/hotel';
import { generateHotelBillHTML, generateHotelWhiteBillHTML } from './HotelBillingDialog';

import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CallMergeRoundedIcon from '@mui/icons-material/CallMergeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CheckBoxRoundedIcon from '@mui/icons-material/CheckBoxRounded';
import CheckBoxOutlineBlankRoundedIcon from '@mui/icons-material/CheckBoxOutlineBlankRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import InputAdornment from '@mui/material/InputAdornment';
import LocalAtmRoundedIcon from '@mui/icons-material/LocalAtmRounded';
import MergeRoundedIcon from '@mui/icons-material/MergeRounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import QrCodeRoundedIcon from '@mui/icons-material/QrCodeRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

// ─── Constants ────────────────────────────────────────────────────────────────

const STEPS = ['Select Rooms', 'Bill & Payment'];

const PAYMENT_METHODS = [
  { id: 'cash',         label: 'Cash',            icon: LocalAtmRoundedIcon,       color: '#16a34a' },
  { id: 'card',         label: 'Card',            icon: CreditCardRoundedIcon,     color: '#2563eb' },
  { id: 'upi',          label: 'UPI',             icon: QrCodeRoundedIcon,         color: '#7c3aed' },
  { id: 'banktransfer', label: 'Bank Transfer',   icon: AccountBalanceRoundedIcon, color: '#0ea5e9' },
  { id: 'btc',          label: 'BTC — Pay Later', icon: ScheduleRoundedIcon,       color: '#f7931a' },
];

// Common UPI apps for the optional "Payment App" picker (2026-07-16) — quick-pick list only.
const UPI_APPS = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

const fmt = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);

const fmtDate = (d) => {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  return new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

function nightsBetween(a, d) {
  if (!a || !d) return 1;
  return Math.max(1, Math.round((new Date(String(d).slice(0, 10)) - new Date(String(a).slice(0, 10))) / 86400000));
}

function computeRoomBill(booking, roomObj, gstRegistered) {
  const rate        = Number(roomObj?.rate) || 0;
  const pax         = Number(booking?.pax) || 1;
  const planCharge  = (Number(booking?.foodPlan?.extraCharge) || 0) * pax;
  const planCode    = booking?.foodPlan?.code || '';
  const nights      = nightsBetween(booking?.arrivalDate, booking?.departureDate) || booking?.nights || 1;
  // Use this room's own date-wise rate periods when present. An untagged period belongs to
  // the primary room (backward compat) — computeRoomBill is always called with the booking's
  // own primary room, so untagged periods are this room's periods too.
  const roomPeriods = (booking?.ratePeriods || []).filter(
    (p) => !p.room || String(p.room?._id || p.room) === String(roomObj?._id)
  );
  const hasRatePeriods    = roomPeriods.length > 0;
  const rpHasPlanCharge   = hasRatePeriods && roomPeriods.some((p) => (p.planCharge || 0) > 0);
  // Derived fresh from roomRate+planCharge×nights×discount per period, NOT p.amount — a
  // separately-stored ratePeriod field that can go stale relative to a later planCharge edit
  // (real production bug, 2026-09-03: a TA booking's planCharge was set for billing without
  // recalculating amount, so both the guest-facing total and its GST were computed on the
  // room-only portion instead of room+plan).
  // Extra Bed (2026-09-10, agent.md) — per period, per-night equivalent for the GST-slab
  // decision, total added to roomCharges so the guest is actually charged for it.
  const extraBedFor = (p) => (p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0);
  const extraBedTotalFor = (p) => Number(p.extraBedAmount) || (extraBedFor(p) * (Number(p.nights) || 0));
  const extraBedCharges = hasRatePeriods ? roomPeriods.reduce((s, p) => s + extraBedTotalFor(p), 0) : 0;
  // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount, applied only
  // to that period's planCharge portion.
  const roomCharges = (hasRatePeriods
    ? roomPeriods.reduce((s, p) => s
        + (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100)
        + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100), 0)
    : rate * nights) + extraBedCharges;
  const planCharges = rpHasPlanCharge ? 0 : planCharge * nights;
  const taxableBase = roomCharges + planCharges;
  // GST is bucketed by each period's OWN declared tariff per night (agent.md §20.10) — a
  // room whose periods straddle ₹7,500 (e.g. one night under, one over) owes both slabs,
  // not one blended rate applied to the whole stay.
  const gstUnits = hasRatePeriods
    ? roomPeriods.map((p) => ({
        nightlyRate: (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + extraBedFor(p),
        charges: (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100)
          + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100)
          + extraBedTotalFor(p),
      }))
    : [{ nightlyRate: rate + planCharge, charges: taxableBase }];
  const g5  = gstUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 2.5).reduce((s, u) => s + u.charges, 0);
  const g18 = gstUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 9).reduce((s, u) => s + u.charges, 0);
  const cgst5 = gstRegistered ? Math.round(g5  * 0.025 * 100) / 100 : 0;
  const cgst18 = gstRegistered ? Math.round(g18 * 0.09  * 100) / 100 : 0;
  const cgst        = cgst5 + cgst18;
  const sgst        = cgst;
  const services      = (booking?.otherServices || []).filter((s) => Number(s.amount) > 0);
  const servicesTotal = services.reduce((s, v) => s + (Number(v.amount) || 0), 0);
  const svc5m  = gstRegistered ? services.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0)  : 0;
  const svc18m = gstRegistered ? services.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0) : 0;
  const servicesCgst  = Math.round(svc5m * 0.025 * 100) / 100 + Math.round(svc18m * 0.09 * 100) / 100;
  const servicesSgst  = servicesCgst;
  const subtotal    = taxableBase + servicesTotal;
  const tax         = cgst + sgst + servicesCgst + servicesSgst;
  const total       = subtotal + tax;
  const ratePeriods = hasRatePeriods ? roomPeriods : null;
  return { rate, planCharge, planCode, planCharges, nights, roomCharges, accom5: g5, accom18: g18, cgst5, cgst18, cgst, sgst, services, servicesTotal, servicesCgst, servicesSgst, subtotal, tax, total, hasRatePeriods, ratePeriods, pax };
}

function computeLinkedRoomBill(booking, lr, gstRegistered, foodPlan) {
  const pax    = Number(booking?.pax) || 1;
  const nights = nightsBetween(booking?.arrivalDate, booking?.departureDate) || booking?.nights || 1;

  // This linked room's own date-wise rate periods take priority when tagged (agent.md §20.12)
  const roomPeriods = (booking?.ratePeriods || []).filter(
    (p) => p.room && String(p.room?._id || p.room) === String(lr?._id)
  );

  // Extra Bed (2026-09-10, agent.md) — per period, per-night equivalent for the GST-slab
  // decision, total added to roomCharges/rate so the guest is actually charged for it.
  const extraBedFor = (p) => (p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0);
  const extraBedTotalFor = (p) => Number(p.extraBedAmount) || (extraBedFor(p) * (Number(p.nights) || 0));

  let rate, planCharge, planCode, roomCharges, planCharges, hasRatePeriods, ratePeriods;
  if (roomPeriods.length) {
    hasRatePeriods = true;
    ratePeriods    = roomPeriods;
    const extraBedCharges = roomPeriods.reduce((s, p) => s + extraBedTotalFor(p), 0);
    roomCharges = roomPeriods.reduce((s, p) => s + (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100), 0) + extraBedCharges;
    // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount above.
    planCharges = roomPeriods.reduce((s, p) => s + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100), 0);
    const planPeriod = roomPeriods.find((p) => (p.planCharge || 0) > 0);
    planCode   = planPeriod?.foodPlan?.code || '';
    rate       = roomCharges / nights;       // effective blended nightly rate — used for GST slab
    planCharge = planCharges / nights;
  } else {
    hasRatePeriods = false;
    ratePeriods    = null;
    rate        = Number(lr?.rate) || 0;
    planCharge  = (Number(foodPlan?.extraCharge) || 0) * pax;
    planCode    = foodPlan?.code || '';
    roomCharges = rate * nights;
    planCharges = planCharge * nights;
  }

  const taxableBase = roomCharges + planCharges;
  // GST is bucketed by each period's OWN declared tariff per night (agent.md §20.10) — a
  // room whose periods straddle ₹7,500 owes both slabs, not one blended rate.
  // Charges derived fresh, same as computeRoomBill above — not p.amount, which can go stale
  // relative to a later planCharge edit (2026-09-03 bugfix).
  // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discount above.
  const gstUnits = hasRatePeriods
    ? roomPeriods.map((p) => ({
        nightlyRate: (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + extraBedFor(p),
        charges: (Number(p.roomRate) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.discount) || 0) / 100)
          + (Number(p.planCharge) || 0) * (Number(p.nights) || 0) * (1 - (Number(p.planDiscount) || 0) / 100)
          + extraBedTotalFor(p),
      }))
    : [{ nightlyRate: rate + planCharge, charges: taxableBase }];
  const g5  = gstUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 2.5).reduce((s, u) => s + u.charges, 0);
  const g18 = gstUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 9).reduce((s, u) => s + u.charges, 0);
  const cgst5 = gstRegistered ? Math.round(g5  * 0.025 * 100) / 100 : 0;
  const cgst18 = gstRegistered ? Math.round(g18 * 0.09  * 100) / 100 : 0;
  const cgst        = cgst5 + cgst18;
  const sgst        = cgst;
  const subtotal    = taxableBase;
  const tax         = cgst + sgst;
  const total       = subtotal + tax;
  return { rate, planCharge, planCode, planCharges, nights, roomCharges, accom5: g5, accom18: g18, cgst5, cgst18, cgst, sgst, services: [], servicesTotal: 0, servicesCgst: 0, servicesSgst: 0, subtotal, tax, total, hasRatePeriods, ratePeriods, pax };
}

function BillRow({ label, value, bold }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body2" color="text.secondary" fontWeight={bold ? 700 : 400}>{label}</Typography>
      <Typography variant="body2" fontWeight={bold ? 800 : 600}>{value}</Typography>
    </Stack>
  );
}

// Local-date convention (2026-10-29, user-reported bug) — never new Date().toISOString() (UTC,
// wrong before 5:30 AM IST); used only as the Payment Date field's fallback, for the rare case the
// Redux businessDate slice hasn't loaded yet. Same helper as HotelBillingDialog.jsx's own.
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ─── Dialog ───────────────────────────────────────────────────────────────────

export default function HotelMergeBillDialog({ open, onClose, room, booking, displayRoom }) {
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const companies = useSelector((s) => s.hotel.companies);
  // Payment Date default source (2026-10-29, user-reported bug) — the server's own business date
  // (verified store path, same as DayEndReport.jsx), not the browser's local/UTC clock.
  const businessDateToday = useSelector((s) => s.businessDate.date);
  const gstRegistered  = !!(printConfig?.gstRegistered);
  const whiteBillEnabled = !!(printConfig?.whiteBillEnabled);
  const theme          = useTheme();
  const isMobile       = useMediaQuery(theme.breakpoints.down('sm'));

  // ── State ──────────────────────────────────────────────────────────────────
  const [step,         setStep]         = useState(0);
  const [allBookings,  setAllBookings]  = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [selectedIds,  setSelectedIds]  = useState(new Set());

  // Payment — no default method (2026-09-26 fix): staff must explicitly pick one, was previously
  // pre-selected to Cash so a bill could be settled without a conscious choice.
  const [method,        setMethod]        = useState('');
  // Payment Date (2026-10-22, agent.md) — same as HotelBillingDialog.jsx's identical field.
  const [paymentDate,   setPaymentDate]    = useState(() => businessDateToday || toLocalDateStr(new Date()));
  const [cashReceived,  setCashReceived]  = useState('');
  const [btcCompany,    setBtcCompany]    = useState('');
  const [btcPhone,      setBtcPhone]      = useState('');
  const [bankTransferBankName, setBankTransferBankName] = useState('');
  const [bankTransferUtrId,    setBankTransferUtrId]    = useState('');
  // UPI / Card detail capture (2026-07-16) — optional, unlike Bank Transfer's required pair.
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [upiApp,           setUpiApp]           = useState('');
  const [cardNo,           setCardNo]           = useState('');
  const [cardUtrId,        setCardUtrId]        = useState('');
  const [isSplit,       setIsSplit]       = useState(false);
  const [splitPayments, setSplitPayments] = useState([{ method: 'cash', amount: '' }, { method: 'upi', amount: '' }]);

  const [billNo, setBillNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [done,   setDone]   = useState(false);
  const [error,  setError]  = useState('');
  const [whiteBillRemarkOpen, setWhiteBillRemarkOpen] = useState(false);
  const [whiteBillRemark,     setWhiteBillRemark]     = useState('');

  // Food plan print mode — show food plan as a separate line item on the bill, or blended into the room rate
  const [planSeparate, setPlanSeparate] = useState(false);

  // Restaurant (F&B) bills, keyed by bookingId — pending, postToRoom bills for the primary
  // booking plus every booking selected to be merged in, so they follow their room into the
  // combined invoice the same way Room Charges and Other Services already do.
  const [restaurantBillsByBooking, setRestaurantBillsByBooking] = useState({});

  // Restaurant (F&B) print mode — split into Food/Bar "Show in bill" toggles 2026-07-05 (was one
  // combined switch), same pattern as the single-room HotelBillingDialog: when off, that bucket's
  // bills are still charged (folded into Room Total / Grand Total and still settled), just not
  // itemized on the printed document.
  const [includeFood, setIncludeFood] = useState(false);
  const [includeBar,  setIncludeBar]  = useState(false);

  // Banquet functions posted to any of the involved rooms, keyed by bookingId — same
  // fetch-per-booking + flatten pattern as restaurantBillsByBooking above.
  const [banquetBillsByBooking, setBanquetBillsByBooking] = useState({});
  const [includeBanquet, setIncludeBanquet] = useState(false);

  // Other Services print mode — independent "Show in bill" toggle, same pattern as
  // HotelBillingDialog. Default true (Other Services were always shown before this toggle
  // existed, so defaulting on preserves existing behavior for staff who never touch it).
  const [includeOtherServices, setIncludeOtherServices] = useState(true);

  // Individually-billed Other Services (2026-07-10), keyed by bookingId — same fetch-per-booking
  // + flatten pattern as restaurantBillsByBooking/banquetBillsByBooking above.
  const [otherServiceBillsByBooking, setOtherServiceBillsByBooking] = useState({});

  // ── Reset on open ──────────────────────────────────────────────────────────
  // Resume (2026-08-12, brain.md §65 follow-up) — this dialog used to have NO resume concept at
  // all "by design" (see the old comment on the billNo reset below, now superseded): closing
  // mid-merge after a real bill number had already been drawn/printed lost the whole
  // room-selection + payment setup, and the next Final Bill print drew a brand-new number.
  // Resumed scope deliberately mirrors HotelBillingDialog's own billDraft boundary — which rooms
  // are selected, the drawn bill number, and settings up to Final Bill (method/toggles/step) —
  // NOT Payment-step-only reference fields (cashReceived/btc/bank/upi/card/split), typed after
  // that point, same "point of no return" the other dialog already draws its own line at.
  useEffect(() => {
    if (!open) return;
    const savedSession = booking?.mergeBillSession;
    const isResuming = !!(savedSession && Array.isArray(savedSession.selectedIds) && savedSession.selectedIds.length && savedSession.billNo);
    setStep(isResuming ? (savedSession.step || 0) : 0);
    setSelectedIds(new Set(isResuming ? savedSession.selectedIds : []));
    setMethod(isResuming ? (savedSession.method || '') : '');
    setPaymentDate(businessDateToday || toLocalDateStr(new Date()));
    dispatch(fetchCompanies());
    setCashReceived('');
    setBtcCompany('');
    setBtcPhone('');
    setIsSplit(false);
    setSplitPayments([{ method: 'cash', amount: '' }, { method: 'upi', amount: '' }]);
    setPlanSeparate(isResuming ? !!savedSession.planSeparate : false);
    setIncludeFood(isResuming ? !!savedSession.includeFood : false);
    setIncludeBar(isResuming ? !!savedSession.includeBar : false);
    setIncludeBanquet(isResuming ? !!savedSession.includeBanquet : false);
    setIncludeOtherServices(isResuming ? savedSession.includeOtherServices !== false : true);
    setSaving(false);
    setDone(false);
    setError('');
    setBillNo(isResuming ? savedSession.billNo : '');
    setRestaurantBillsByBooking({});
    setBanquetBillsByBooking({});
    setOtherServiceBillsByBooking({});

    setLoadingRooms(true);
    hotelApi.fetchCheckedInBookingsFull()
      .then((bks) => setAllBookings(bks.filter((b) => b._id !== booking?._id)))
      .catch(() => setAllBookings([]))
      .finally(() => setLoadingRooms(false));
  // Intentionally re-runs only on open/booking-id change, not on every booking.* field
  // (mergeBillSession included) — same established convention this effect already followed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, booking?._id]);

  // Persists the merge session as it progresses, only once a bill number has actually been drawn
  // (matches ensureBillNo's own "first real bill" point of no return above; before that, closing
  // just discards an unstarted merge, nothing worth resuming yet). Split into TWO effects —
  // Effect A (immediate) for billNo/selectedIds, Effect B (debounced) for the lower-stakes toggle/
  // method fields — NOT one debounced effect for everything: a pending debounce timer gets
  // silently cancelled by this effect's own cleanup the moment the dialog closes (deps change),
  // so staff who draw a bill number and close quickly right after could close before the save
  // ever fired, losing exactly the number and room selection that most needed saving. Confirmed
  // in production 2026-08-12 (brain.md §65 follow-up #2, same bug fixed in Restaurant Split
  // Bill's/Hotel Split Dialog's equivalent effects).
  useEffect(() => {
    if (!open || !billNo) return;
    const bookingId = booking?._id;
    if (!bookingId) return;
    hotelApi.saveHotelMergeBillSession(bookingId, {
      selectedIds: Array.from(selectedIds),
      billNo, method, planSeparate,
      includeFood, includeBar, includeBanquet, includeOtherServices,
      step,
    }).catch(() => {});
  }, [open, booking?._id, selectedIds, billNo]);

  useEffect(() => {
    if (!open || !billNo) return;
    const bookingId = booking?._id;
    if (!bookingId) return;
    const timer = setTimeout(() => {
      hotelApi.saveHotelMergeBillSession(bookingId, {
        selectedIds: Array.from(selectedIds),
        billNo, method, planSeparate,
        includeFood, includeBar, includeBanquet, includeOtherServices,
        step,
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [open, booking?._id, method, planSeparate, includeFood, includeBar, includeBanquet, includeOtherServices, step]);

  const srcRoom = displayRoom || room;
  // The dialog can be opened by clicking either the booking's actual primary room or one of
  // its linked rooms (both room tiles are clickable on the dashboard). Always anchor the
  // "Primary" bill/display on the booking's own `room` (the true primary per the booking
  // document) — never on whichever room happened to be clicked. Using `srcRoom` here meant
  // opening from a linked room (e.g. 104, when the booking's actual primary is 101) rendered
  // that same linked room twice ("Room 104" labeled both Primary and Linked) while silently
  // dropping the real primary room (101) from the merge entirely.
  const primaryRoom = booking?.room || srcRoom;

  // ── Fetch restaurant bills for the primary booking + every currently-selected merged
  // booking — re-runs whenever the merge selection changes so newly-added rooms bring
  // their own pending restaurant bills into the combined total.
  useEffect(() => {
    if (!open || !booking?._id) return;
    const bookingIds = [booking._id, ...Array.from(selectedIds)];
    Promise.all(bookingIds.map((id) =>
      hotelApi.fetchRestaurantBillsByBooking(id).then((bills) => [id, bills]).catch(() => [id, []])
    )).then((pairs) => {
      setRestaurantBillsByBooking(Object.fromEntries(pairs));
    });
    Promise.all(bookingIds.map((id) =>
      hotelApi.fetchBanquetBillsByBooking(id).then((bills) => [id, bills]).catch(() => [id, []])
    )).then((pairs) => {
      setBanquetBillsByBooking(Object.fromEntries(pairs));
    });
    Promise.all(bookingIds.map((id) =>
      hotelApi.fetchOtherServiceBillsByBooking(id).then((bills) => [id, bills]).catch(() => [id, []])
    )).then((pairs) => {
      setOtherServiceBillsByBooking(Object.fromEntries(pairs));
    });
  }, [open, booking?._id, selectedIds]);

  const restaurantBillsFlat = useMemo(
    () => Object.values(restaurantBillsByBooking).flat(),
    [restaurantBillsByBooking]
  );
  // Amount actually owed at this checkout — roomPostAmount (2026-07-10) for a split restaurant
  // bill where only one leg was posted to the room, falling back to totalPaid/subtotal+tax+SC
  // otherwise (whole-bill Post to Room, or records predating this field).
  const txAmt = (tx) => Number(tx.roomPostAmount) || Number(tx.totalPaid) || (Number(tx.subtotal) + Number(tx.taxAmount) + Number(tx.serviceCharge));
  // Food vs Bar split — Order.orderType === "bar" (populated server-side since 2026-07-05), plus
  // roomServiceBillMode === "bar" for a Bar item ordered via Room Service (agent.md 2026-09-10) —
  // orderType stays "room-service", never "bar".
  const isBarBill = (tx) => tx.order?.orderType === 'bar' || (tx.order?.orderType === 'room-service' && tx.order?.roomServiceBillMode === 'bar');
  const foodBillsFlat = restaurantBillsFlat.filter((tx) => !isBarBill(tx));
  const barBillsFlat  = restaurantBillsFlat.filter(isBarBill);
  const foodTotal = foodBillsFlat.reduce((s, tx) => s + txAmt(tx), 0);
  const barTotal  = barBillsFlat.reduce((s, tx) => s + txAmt(tx), 0);
  const restaurantTotal = foodTotal + barTotal;

  const banquetBillsFlat = useMemo(
    () => Object.values(banquetBillsByBooking).flat(),
    [banquetBillsByBooking]
  );
  const banquetTotal = banquetBillsFlat.reduce((s, b) => s + (Number(b.billFinalAmount) || 0), 0);

  const otherServiceBillsFlat = useMemo(
    () => Object.values(otherServiceBillsByBooking).flat(),
    [otherServiceBillsByBooking]
  );
  // btc-tagged unsettled bills are Due too, same as postToRoom (2026-08-12, brain.md §68).
  const dueOtherServiceBillsFlat = otherServiceBillsFlat.filter((tx) => (tx.postToRoom || tx.paymentMethod === 'btc') && !tx.settled);
  const dueOtherServiceBillsSubtotal = dueOtherServiceBillsFlat.reduce((s, tx) => s + (Number(tx.subtotal)   || 0), 0);
  const dueOtherServiceBillsCgst     = dueOtherServiceBillsFlat.reduce((s, tx) => s + (Number(tx.cgstAmount) || 0), 0);
  const dueOtherServiceBillsSgst     = dueOtherServiceBillsFlat.reduce((s, tx) => s + (Number(tx.sgstAmount) || 0), 0);

  // Default the F&B/Banquet "include" switches ON whenever there are pending bills across the
  // merged rooms — same rationale as HotelBillingDialog's identical effect. Also re-fires when
  // the merge selection changes (restaurantBillsFlat/banquetBillsFlat get a new reference each
  // time a room is added/removed), so a newly merged-in room's own pending bill isn't silently
  // dropped from the total just because an earlier, smaller selection had nothing to include.
  useEffect(() => {
    if (foodBillsFlat.length > 0) setIncludeFood(true);
    if (barBillsFlat.length  > 0) setIncludeBar(true);
  }, [restaurantBillsFlat]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (banquetBillsFlat.length > 0) setIncludeBanquet(true);
  }, [banquetBillsFlat]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Primary booking bill ───────────────────────────────────────────────────
  const primaryBill = useMemo(
    () => computeRoomBill(booking, primaryRoom, gstRegistered),
    [booking, primaryRoom, gstRegistered]
  );

  // Bills for the primary booking's own linked rooms (e.g. 201+202 — 202 must appear in the merge breakdown)
  const primaryLinkedEntries = useMemo(
    () => (booking?.linkedRooms || []).map((lr) => {
      const lrFoodPlan = (booking?.linkedRoomFoodPlans || []).find(
        (f) => String(f.room?._id || f.room) === String(lr._id)
      )?.foodPlan;
      return {
        roomNumber: lr.roomNumber || '—',
        guestName:  booking?.guestName,
        bill: computeLinkedRoomBill(booking, lr, gstRegistered, lrFoodPlan),
      };
    }),
    [booking, gstRegistered]
  );

  // ── Selected merged bookings + their bills ─────────────────────────────────
  const mergedBookings = useMemo(
    () => allBookings.filter((b) => selectedIds.has(b._id)),
    [allBookings, selectedIds]
  );

  // Expand each merged booking into its primary room + all linked rooms individually
  const flatMergedRoomEntries = useMemo(
    () => mergedBookings.flatMap((b) => {
      const primaryEntry = {
        roomNumber: b.room?.roomNumber || '—',
        guestName:  b.guestName,
        bill: computeRoomBill(b, b.room, gstRegistered),
      };
      const linkedEntries = (b.linkedRooms || []).map((lr) => {
        const lrFoodPlan = (b.linkedRoomFoodPlans || []).find(
          (f) => String(f.room?._id || f.room) === String(lr._id)
        )?.foodPlan;
        return {
          roomNumber: lr.roomNumber || '—',
          guestName:  b.guestName,
          bill: computeLinkedRoomBill(b, lr, gstRegistered, lrFoodPlan),
        };
      });
      return [primaryEntry, ...linkedEntries];
    }),
    [mergedBookings, gstRegistered]
  );

  // Expand allBookings to individual rooms for the selection list in Step 0
  const flatAllBookingRooms = useMemo(
    () => allBookings.flatMap((b) => [
      {
        bookingId:    b._id,
        roomNumber:   b.room?.roomNumber || '—',
        guestName:    b.guestName,
        arrivalDate:  b.arrivalDate,
        departureDate: b.departureDate,
        bill:         computeRoomBill(b, b.room, gstRegistered),
      },
      ...(b.linkedRooms || []).map((lr) => {
        const lrFoodPlan = (b.linkedRoomFoodPlans || []).find(
          (f) => String(f.room?._id || f.room) === String(lr._id)
        )?.foodPlan;
        return {
          bookingId:    b._id,
          roomNumber:   lr.roomNumber || '—',
          guestName:    b.guestName,
          arrivalDate:  b.arrivalDate,
          departureDate: b.departureDate,
          bill:         computeLinkedRoomBill(b, lr, gstRegistered, lrFoodPlan),
        };
      }),
    ]),
    [allBookings, gstRegistered]
  );

  // ── Combined totals ────────────────────────────────────────────────────────
  const allBills    = [primaryBill, ...primaryLinkedEntries.map((e) => e.bill), ...flatMergedRoomEntries.map((e) => e.bill)];
  const otherServicesTotal = allBills.reduce((s, b) => s + b.servicesTotal, 0);
  const otherServicesCgst  = allBills.reduce((s, b) => s + b.servicesCgst, 0);
  const otherServicesSgst  = allBills.reduce((s, b) => s + b.servicesSgst, 0);
  // Room/accommodation portion only — each bill's `.total` bakes its own Other Services in
  // (see computeRoomBill), so it has to be backed out here before re-adding it conditionally.
  const accomOnlyTotal = allBills.reduce((s, b) => s + (b.total - b.servicesTotal - b.servicesCgst - b.servicesSgst), 0);
  // 2026-07-08 fix: a switched-OFF category must not count toward what's collected here — this
  // used to always add every category's total regardless of switch state (same bug as the
  // single-room HotelBillingDialog; see its fix for the full rationale). The legacy
  // booking.otherServices[] portion has no "collect later" record, so excluding it here is a
  // genuine waiver (deferred instead into otherServicesPendingAmount below). Individually-billed
  // due bills (2026-07-10) already track themselves independently — excluding them just leaves
  // them Due, still collectable later from Master/Billing's Other Services tab. Restaurant/
  // Banquet bills excluded here stay unsettled (see includedRestaurantBills/includedBanquetBills
  // below) so they remain collectable later from the Restaurant Billing Register / Banquet module.
  const includedOtherServicesTotal = includeOtherServices ? (otherServicesTotal + dueOtherServiceBillsSubtotal) : 0;
  const includedOtherServicesCgst  = includeOtherServices ? (otherServicesCgst + dueOtherServiceBillsCgst) : 0;
  const includedOtherServicesSgst  = includeOtherServices ? (otherServicesSgst + dueOtherServiceBillsSgst) : 0;
  const includedRestaurantTotal    = (includeFood ? foodTotal : 0) + (includeBar ? barTotal : 0);
  const includedBanquetTotal       = includeBanquet ? banquetTotal : 0;
  const includedRestaurantBills    = [...(includeFood ? foodBillsFlat : []), ...(includeBar ? barBillsFlat : [])];
  const includedBanquetBills       = includeBanquet ? banquetBillsFlat : [];
  const grandTotal  = accomOnlyTotal + includedOtherServicesTotal + includedOtherServicesCgst + includedOtherServicesSgst + includedRestaurantTotal + includedBanquetTotal;
  // Round Off (2026-08-24, agent.md) — same delta HotelBillingDialog's own single-room checkout
  // already tracks (Math.round(rawTotal) - rawTotal); this dialog only ever sent the pre-rounded
  // totalAmount with no separate figure, so a merged bill's printed "Round Off" line and Tally's
  // Room Sales Voucher round-off both silently showed nothing even when a real rounding occurred.
  const roundOffValue = parseFloat((Math.round(grandTotal) - grandTotal).toFixed(2));
  const totalAdvance= [Number(booking?.advanceAmount) || 0, ...mergedBookings.map((b) => Number(b.advanceAmount) || 0)].reduce((s, a) => s + a, 0);
  const balanceDue  = Math.max(0, Math.round(grandTotal) - totalAdvance);
  // Advance payment method/reference (2026-07-19) — a merged bill can combine bookings that took
  // their advance via different methods, so there's no single correct "the" method to report.
  // Only forwarded when every booking that actually took an advance used the SAME method —
  // otherwise left blank (agent.md §8: absent, not a fabricated/misleading single value).
  const advanceBookingsWithAmount = [booking, ...mergedBookings].filter((b) => (Number(b?.advanceAmount) || 0) > 0);
  const advanceMethodsUsed = [...new Set(advanceBookingsWithAmount.map((b) => b?.advancePaymentMethod).filter(Boolean))];
  const mergedAdvancePaymentMethod = advanceMethodsUsed.length === 1 ? advanceMethodsUsed[0] : '';
  const mergedAdvanceSourceBooking = mergedAdvancePaymentMethod ? advanceBookingsWithAmount[0] : null;

  // ── Payment helpers ────────────────────────────────────────────────────────
  const splitTotal     = splitPayments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const splitRemaining = balanceDue - splitTotal;
  const cashChange     = (parseFloat(cashReceived) || 0) - balanceDue;
  const isBtcMode      = method === 'btc' && !isSplit;
  const isBankTransferMode = method === 'banktransfer' && !isSplit;
  const isUpiMode  = method === 'upi'  && !isSplit;
  const isCardMode = method === 'card' && !isSplit;

  const updateSplit = (idx, key, val) => {
    setSplitPayments((prev) => {
      const updated = prev.map((p, i) => (i === idx ? { ...p, [key]: val } : p));
      if (key === 'amount' && idx < updated.length - 1) {
        const sumExceptLast = updated.slice(0, -1).reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
        const rem = balanceDue - sumExceptLast;
        return updated.map((p, i) => i === updated.length - 1 ? { ...p, amount: rem >= 0 ? String(rem.toFixed(2)) : '' } : p);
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

  const canConfirm = isSplit
    ? Math.abs(splitRemaining) < 1 && splitBankLegsValid && splitCardLegsValid && splitUpiLegsValid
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

  // ── Toggle selection ───────────────────────────────────────────────────────
  const toggleId = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  // ── Print (estimate or final, before or after settlement) ─────────────────
  const handlePrintBill = (isEstimate, overrideBillNo = '', isSettled = false) => {
    const mergedRoomsSnap = [
      { roomNumber: primaryRoom?.roomNumber, guestName: booking?.guestName, nights: primaryBill.nights, roomRate: primaryBill.rate, roomCharges: primaryBill.roomCharges, planCharge: primaryBill.planCharge, planCode: primaryBill.planCode, planCharges: primaryBill.planCharges, ratePeriods: primaryBill.ratePeriods },
      ...primaryLinkedEntries.map((e) => ({
        roomNumber:  e.roomNumber,
        guestName:   e.guestName,
        nights:      e.bill.nights,
        roomRate:    e.bill.rate,
        roomCharges: e.bill.roomCharges,
        planCharge:  e.bill.planCharge,
        planCode:    e.bill.planCode,
        planCharges: e.bill.planCharges,
        ratePeriods: e.bill.ratePeriods,
      })),
      ...flatMergedRoomEntries.map((e) => ({
        roomNumber:  e.roomNumber,
        guestName:   e.guestName,
        nights:      e.bill.nights,
        roomRate:    e.bill.rate,
        roomCharges: e.bill.roomCharges,
        planCharge:  e.bill.planCharge,
        planCode:    e.bill.planCode,
        planCharges: e.bill.planCharges,
        ratePeriods: e.bill.ratePeriods,
      })),
    ];
    // Gated the same way as grandTotal above — accommodation tax always counts, Other Services
    // tax only counts when includeOtherServices is on.
    const allCgst = allBills.reduce((s, b) => s + b.cgst, 0) + includedOtherServicesCgst;
    const allSgst = allBills.reduce((s, b) => s + b.sgst, 0) + includedOtherServicesSgst;
    const allSub  = allBills.reduce((s, b) => s + (b.subtotal - b.servicesTotal), 0) + includedOtherServicesTotal;
    const allRoomNumbers = mergedRoomsSnap.map((r) => r.roomNumber).join(', ');
    const allAccom5Total  = allBills.reduce((s, b) => s + (b.accom5 || 0), 0);
    const allAccom18Total = allBills.reduce((s, b) => s + (b.accom18 || 0), 0);
    const allAccomCgst5   = allBills.reduce((s, b) => s + (b.cgst5 || 0), 0);
    const allAccomCgst18  = allBills.reduce((s, b) => s + (b.cgst18 || 0), 0);
    // Other Services GST, bucketed the same way computeRoomBill buckets it internally —
    // re-derived here from the flattened service list so the print's Services CGST/SGST
    // rows and Total Charges line reflect every merged booking's services, not just one.
    const allServices      = allBills.flatMap((b) => b.services || []);
    // Individually-billed due bills (2026-07-10) bucketed by their own gstRate the same way as
    // legacy line items, so the printed Services CGST/SGST rows reconcile with the grand total.
    const dueSvc5Total  = gstRegistered ? dueOtherServiceBillsFlat.filter((tx) => resolveGstRate(tx.services?.[0]?.gstRate) === 5).reduce((s, tx) => s + (Number(tx.subtotal) || 0), 0)  : 0;
    const dueSvc18Total = gstRegistered ? dueOtherServiceBillsFlat.filter((tx) => resolveGstRate(tx.services?.[0]?.gstRate) === 18).reduce((s, tx) => s + (Number(tx.subtotal) || 0), 0) : 0;
    const allServicesTotal = allServices.reduce((s, v) => s + (Number(v.amount) || 0), 0) + dueOtherServiceBillsSubtotal;
    const allSvc5Total     = (gstRegistered ? allServices.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0)  : 0) + dueSvc5Total;
    const allSvc18Total    = (gstRegistered ? allServices.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0) : 0) + dueSvc18Total;
    const allSvcCgst5      = Math.round(allSvc5Total  * 0.025 * 100) / 100;
    const allSvcCgst18     = Math.round(allSvc18Total * 0.09  * 100) / 100;

    const billData = {
      billNo:    overrideBillNo,
      nights:    primaryBill.nights,
      roomRate:  primaryBill.rate + primaryBill.planCharge,
      accom5Total: allAccom5Total, accom18Total: allAccom18Total,
      accomCgst5: allAccomCgst5, accomCgst18: allAccomCgst18,
      linkedRoomBilling: mergedRoomsSnap.map((r) => ({
        roomNumber:  r.roomNumber,
        nights:      r.nights,
        rate:        r.roomRate,
        roomCharges: r.roomCharges,
        planCharge:  r.planCharge || 0,
        planCode:    r.planCode   || '',
        planName:    '',
        planCharges: r.planCharges || 0,
        hasPlan:     (r.planCharge || 0) > 0,
        charges:     r.roomCharges + (r.planCharges || 0),
        // Room's own tagged rate periods (agent.md §20.15) — each one printed as its own
        // row so multiple food plans on the same room (e.g. CP one night, AP the next)
        // don't get silently collapsed into a single blended average.
        periods: (r.ratePeriods || []).map((p) => {
          const pNights = Number(p.nights) || 0;
          const factor  = 1 - (Number(p.discount) || 0) / 100;
          // Plan Discount % (2026-09-27, agent.md) — separate from the room's own factor above.
          const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
          return {
            fromDate: p.fromDate, toDate: p.toDate, nights: pNights,
            roomRate: Number(p.roomRate) || 0, planCharge: Number(p.planCharge) || 0,
            discount: Number(p.discount) || 0, planDiscount: Number(p.planDiscount) || 0, pax: Number(p.pax) || 1,
            planCode: p.foodPlan?.code || '',
            roomCharges: (Number(p.roomRate) || 0) * pNights * factor,
            planCharges: (Number(p.planCharge) || 0) * pNights * planFactor,
            amount: Number(p.amount) || 0,
          };
        }),
      })),
      // Other Services from every merged booking, itemized (each already carries its own
      // roomNumber tag from computeRoomBill's source data) instead of only appearing as a
      // lump sum in the Combined Summary. Gated by its own independent "Show in bill" toggle —
      // the aggregate otherServicesTotal/GST rows below stay unconditional (still charged
      // either way), only the itemized per-service list is hidden when off.
      extraCharges: includeOtherServices
        ? [
            ...allBills.flatMap((b) => b.services || []),
            ...dueOtherServiceBillsFlat.map((tx) => ({
              serviceName: `${tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'} (${tx.billNo || tx.invoiceNumber})`,
              amount: Number(tx.subtotal) || 0,
            })),
          ]
        : [],
      otherServicesTotal: allServicesTotal,
      svc5Total: allSvc5Total, svc18Total: allSvc18Total,
      svcCgst5: allSvcCgst5, svcCgst18: allSvcCgst18,
      servicesCgst: allSvcCgst5 + allSvcCgst18, servicesSgst: allSvcCgst5 + allSvcCgst18,
      subtotal:      allSub,
      cgstAmount:    gstRegistered ? allCgst : 0,
      sgstAmount:    gstRegistered ? allSgst : 0,
      totalAmount:   Math.round(grandTotal),
      roundOff:      roundOffValue,
      advancePaid:   totalAdvance,
      balanceDue,
      advancePaymentMethod: mergedAdvancePaymentMethod,
      advanceBankTransferDetails: mergedAdvanceSourceBooking?.advanceBankTransferDetails || {},
      advanceUpiDetails: mergedAdvanceSourceBooking?.advanceUpiDetails || {},
      advanceCardDetails: mergedAdvanceSourceBooking?.advanceCardDetails || {},
      // Was isSplit ? (splitPayments[0]?.method || 'cash') : method — mislabeled a split-paid
      // preview under just its first leg's method, so generateHotelBillHTML's `paymentMethod ===
      // 'split'` branch never fired and the SPLIT PAYMENT DETAILS section never printed here.
      paymentMethod: isSplit ? 'split' : method,
      splitPayments: isSplit ? splitPayments.filter((p) => parseFloat(p.amount) > 0) : [],
      btcDetails:    { companyName: btcCompany, phone: btcPhone },
      bankTransferDetails: { bankName: bankTransferBankName, utrId: bankTransferUtrId },
      upiDetails:    { transactionId: upiTransactionId, app: upiApp },
      cardDetails:   { cardNo, utrId: cardUtrId },
      notes:         '',
      planSeparate,
      restaurantTotal,
      restaurantBills: includedRestaurantBills,
      showRestaurantFood: includeFood,
      showRestaurantBar: includeBar,
      banquetTotal,
      banquetBills: includedBanquetBills,
      showBanquet: includeBanquet,
      showOtherServices: includeOtherServices,
    };
    const fakeBooking = {
      guestName:     booking?.guestName,
      phone:         booking?.phone,
      address:       booking?.address || '',
      companyName:   booking?.companyName || '',
      gstin:         booking?.gstin || '',
      companyAddress: booking?.companyAddress || '',
      // specialInstructions (2026-08-25, agent.md) — was missing here even though this object
      // already correctly carries companyAddress from the same source; same gap as HotelBilling.jsx's
      // printRoomCheckoutBill.
      specialInstructions: booking?.specialInstructions || '',
      billingInstructions: booking?.billingInstructions || '',
      resId:         booking?.resId || '',
      bookingNo:     booking?.bookingNo || '',
      arrivalDate:   booking?.arrivalDate,
      departureDate: booking?.departureDate,
      arrivalTime:   booking?.arrivalTime,
      departureTime: booking?.departureTime,
      pax:           booking?.pax || 1,
    };
    const allFloors = [...new Set([
      primaryRoom?.floor?.floorName,
      ...(booking?.linkedRooms || []).map((lr) => lr?.floor?.floorName),
      ...mergedBookings.flatMap((b) => [
        b.room?.floor?.floorName,
        ...(b.linkedRooms || []).map((lr) => lr?.floor?.floorName),
      ]),
    ].filter(Boolean))].join(', ');
    const allCategories = [...new Set([
      primaryRoom?.roomCategory?.name,
      ...(booking?.linkedRooms || []).map((lr) => lr?.roomCategory?.name),
      ...mergedBookings.flatMap((b) => [
        b.room?.roomCategory?.name,
        ...(b.linkedRooms || []).map((lr) => lr?.roomCategory?.name),
      ]),
    ].filter(Boolean))].join(', ');
    const fakeRoom = {
      roomNumber:   allRoomNumbers,
      roomCategory: { name: allCategories || '' },
      floor:        { floorName: allFloors || '' },
      bedType:      {},
    };
    const w = window.open('', '_blank', 'width=900,height=700');
    if (w) {
      w.document.write(generateHotelBillHTML({
        booking: fakeBooking,
        room:    fakeRoom,
        billData,
        printConfig,
        gstRegistered,
        isEstimate,
        isPaid: isSettled,
      }));
      w.document.close();
      setTimeout(() => w.print(), 300);
    }
  };

  // Draws a bill number off the shared sequence the FIRST time a real bill is about to be
  // generated for this merge — i.e. only from the Final Bill print button or Settle/White Bill
  // confirm, never from dialog-open (this dialog has no resume snapshot to abandon into, so an
  // eagerly-drawn number would just be wasted the moment staff closes without merging — brain.md
  // §27.5). Reuses `billNo` state if already drawn this session. Returns the resolved value
  // directly so callers don't rely on `billNo` state having flushed yet.
  // Returns null (and shows an error) when no number could be obtained — same guard as
  // HotelBillingDialog's ensureBillNo (2026-10-23): never print a Final Bill without a number.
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
  // whiteBillRemark set (non-null) → White Bill checkout: server forces every money field
  // in the created transaction(s) to 0 regardless of what's computed below, so the numbers
  // here only matter for the (price-less, in that case) print.
  const doSettle = async (whiteBillRemark = null, billNoOverride) => {
    setSaving(true);
    setError('');
    try {
      const mergedRoomsSnapshot = [
        { roomNumber: primaryRoom?.roomNumber, guestName: booking?.guestName, nights: primaryBill.nights, roomRate: primaryBill.rate, roomCharges: primaryBill.roomCharges, planCharge: primaryBill.planCharge, planCode: primaryBill.planCode, planCharges: primaryBill.planCharges },
        ...primaryLinkedEntries.map((e) => ({
          roomNumber:  e.roomNumber,
          guestName:   e.guestName,
          nights:      e.bill.nights,
          roomRate:    e.bill.rate,
          roomCharges: e.bill.roomCharges,
          planCharge:  e.bill.planCharge,
          planCode:    e.bill.planCode,
          planCharges: e.bill.planCharges,
        })),
        ...flatMergedRoomEntries.map((e) => ({
          roomNumber:  e.roomNumber,
          guestName:   e.guestName,
          nights:      e.bill.nights,
          roomRate:    e.bill.rate,
          roomCharges: e.bill.roomCharges,
          planCharge:  e.bill.planCharge,
          planCode:    e.bill.planCode,
          planCharges: e.bill.planCharges,
        })),
      ];

      // Gated the same way as grandTotal above.
      const allCgst = allBills.reduce((s, b) => s + b.cgst, 0) + includedOtherServicesCgst;
      const allSgst = allBills.reduce((s, b) => s + b.sgst, 0) + includedOtherServicesSgst;
      const allSub  = allBills.reduce((s, b) => s + (b.subtotal - b.servicesTotal), 0) + includedOtherServicesTotal;

      // GST-slab bucketing + Other Services breakdown — persisted onto the created HotelTransaction
      // (2026-07-30) so a later reprint from HotelBilling.jsx can reconstruct the same GST/HSN and
      // Other Services sections the live print shows here; see the identical calc in the print
      // handler above (allAccom5Total etc.) for the full rationale.
      const settleAccom5Total  = allBills.reduce((s, b) => s + (b.accom5 || 0), 0);
      const settleAccom18Total = allBills.reduce((s, b) => s + (b.accom18 || 0), 0);
      const settleAccomCgst5   = allBills.reduce((s, b) => s + (b.cgst5 || 0), 0);
      const settleAccomCgst18  = allBills.reduce((s, b) => s + (b.cgst18 || 0), 0);
      const settleAllServices     = allBills.flatMap((b) => b.services || []);
      const settleAllServicesTotal = settleAllServices.reduce((s, v) => s + (Number(v.amount) || 0), 0) + dueOtherServiceBillsSubtotal;
      const settleDueSvc5Total  = gstRegistered ? dueOtherServiceBillsFlat.filter((tx) => resolveGstRate(tx.services?.[0]?.gstRate) === 5).reduce((s, tx) => s + (Number(tx.subtotal) || 0), 0)  : 0;
      const settleDueSvc18Total = gstRegistered ? dueOtherServiceBillsFlat.filter((tx) => resolveGstRate(tx.services?.[0]?.gstRate) === 18).reduce((s, tx) => s + (Number(tx.subtotal) || 0), 0) : 0;
      const settleSvc5Total   = (gstRegistered ? settleAllServices.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0)  : 0) + settleDueSvc5Total;
      const settleSvc18Total  = (gstRegistered ? settleAllServices.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0) : 0) + settleDueSvc18Total;
      const settleSvcCgst5    = Math.round(settleSvc5Total  * 0.025 * 100) / 100;
      const settleSvcCgst18   = Math.round(settleSvc18Total * 0.09  * 100) / 100;

      // Combine all room numbers so the print shows "301, 304"
      const allRoomNumbers = mergedRoomsSnapshot.map((r) => r.roomNumber).join(', ');
      const settleAllCategories = [...new Set([
        primaryRoom?.roomCategory?.name,
        ...(booking?.linkedRooms || []).map((lr) => lr?.roomCategory?.name),
        ...mergedBookings.flatMap((b) => [
          b.room?.roomCategory?.name,
          ...(b.linkedRooms || []).map((lr) => lr?.roomCategory?.name),
        ]),
      ].filter(Boolean))].join(', ');

      const payload = {
        primaryBookingId: booking?._id,
        mergeBookingIds:  mergedBookings.map((b) => b._id),
        billNo:       billNoOverride ?? billNo,
        guestName:    booking?.guestName,
        phone:        booking?.phone,
        companyName:  booking?.companyName || '',
        gstin:        booking?.gstin || '',
        roomNumber:   allRoomNumbers,
        roomCategory: settleAllCategories || '',
        subtotal:     allSub,
        cgstAmount:   gstRegistered ? allCgst : 0,
        sgstAmount:   gstRegistered ? allSgst : 0,
        taxAmount:    gstRegistered ? allCgst + allSgst : 0,
        accom5Total:  settleAccom5Total, accom18Total: settleAccom18Total,
        accomCgst5:   gstRegistered ? settleAccomCgst5 : 0,
        accomCgst18:  gstRegistered ? settleAccomCgst18 : 0,
        otherServicesTotal: settleAllServicesTotal,
        servicesCgst: gstRegistered ? settleSvcCgst5 + settleSvcCgst18 : 0,
        servicesSgst: gstRegistered ? settleSvcCgst5 + settleSvcCgst18 : 0,
        svc5Total:    settleSvc5Total, svc18Total: settleSvc18Total,
        svcCgst5:     gstRegistered ? settleSvcCgst5 : 0,
        svcCgst18:    gstRegistered ? settleSvcCgst18 : 0,
        totalAmount:  Math.round(grandTotal),
        roundOff:     roundOffValue,
        advancePaid:  totalAdvance,
        // Stored balanceDue (fixed 2026-08-24, same gap as HotelBillingDialog.jsx's identical
        // fix) — `balanceDue` above is the PRE-payment "amount to collect" figure, used throughout
        // this dialog for cash-change/split-remaining math and stays untouched for that. But it
        // used to also get saved VERBATIM as the record's permanent balanceDue, so a fully-paid
        // merged bill kept showing its ENTIRE amount as still due in Billing Register forever.
        // Same deferred set as this checkout's own status logic (btc AND hoadvance both count as
        // not-yet-collected for Hotel — see HotelBillingDialog.jsx's identical fix comment for why
        // this differs from Banquet's convention). Split legs: only btc/hoadvance amounts are
        // still-due, the rest was genuinely collected.
        balanceDue: isSplit
          ? splitPayments.reduce((s, p) => s + (['btc', 'hoadvance'].includes(p.method) ? (parseFloat(p.amount) || 0) : 0), 0)
          : (['btc', 'hoadvance'].includes(method) ? balanceDue : 0),
        advancePaymentMethod: mergedAdvancePaymentMethod,
        advanceBankTransferDetails: mergedAdvanceSourceBooking?.advanceBankTransferDetails || {},
        advanceUpiDetails: mergedAdvanceSourceBooking?.advanceUpiDetails || {},
        advanceCardDetails: mergedAdvanceSourceBooking?.advanceCardDetails || {},
        totalPaid:    balanceDue,
        // Was isSplit ? 'cash' : method — hardcoded 'cash' regardless of what the split legs
        // actually were, silently mislabeling every split-paid merged bill's STORED paymentMethod
        // (not just the print) as a plain cash payment. Corrupted Billing Register's Cash/Card/UPI
        // columns for these bills (everything landed under Cash) and meant the print's
        // paymentMethod === 'split' branch could never fire either.
        paymentMethod: isSplit ? 'split' : method,
        splitPayments: isSplit ? splitPayments.filter((p) => parseFloat(p.amount) > 0) : [],
        btcDetails:   { companyName: btcCompany, phone: btcPhone },
        bankTransferDetails: { bankName: bankTransferBankName, utrId: bankTransferUtrId },
        upiDetails:   { transactionId: upiTransactionId, app: upiApp },
        cardDetails:  { cardNo, utrId: cardUtrId },
        mergedRoomsSnapshot,
        planCharges:  mergedRoomsSnapshot.reduce((s, r) => s + (Number(r.planCharges) || 0), 0),
        // Only the switched-ON bills get marked settled server-side — an excluded bill must
        // stay collectable later (see includedRestaurantBills/includedBanquetBills above).
        restaurantBillIds: includedRestaurantBills.map((tx) => tx._id),
        banquetBillIds: includedBanquetBills.map((b) => b._id),
        // Excluded legacy Other Services stays collectable later (Settlement Pending report)
        // instead of being silently waived — see HotelTransaction.otherServicesPendingAmount.
        // Individually-billed due bills track themselves (otherServiceBillIds below), so they're
        // deliberately excluded from this lump sum.
        otherServicesPendingAmount: includeOtherServices ? 0 : (otherServicesTotal + otherServicesCgst + otherServicesSgst),
        // Only switched-ON due bills get marked settled server-side — an excluded one stays Due.
        otherServiceBillIds: includeOtherServices ? dueOtherServiceBillsFlat.map((tx) => tx._id) : [],
        ...(whiteBillRemark ? { isWhiteBill: true, whiteBillRemark } : {}),
        // Payment Date (agent.md, 2026-10-22) — same convention as HotelBillingDialog.jsx: absent
        // for BTC (nothing collected yet).
        ...(isBtcMode ? {} : { paymentDate }),
      };

      const transaction = await mergeSettleHotelBills(payload);
      await dispatch(fetchRooms()).unwrap();
      dispatch(openSnackbar({
        open: true,
        message: whiteBillRemark
          ? `${mergedRoomsSnapshot.length} room(s) checked out — Complimentary Room bill printed`
          : `Merged bill settled — ${mergedRoomsSnapshot.length} room(s) marked Dirty`,
        severity: 'success',
      }));

      if (whiteBillRemark) {
        // Price-less print — separate from handlePrintBill below, which renders the computed
        // (non-zero) amounts client-side against a stored transaction that's actually ₹0.
        const w = window.open('', '_blank', 'width=900,height=700');
        if (w) {
          w.document.write(generateHotelWhiteBillHTML({
            booking, room: { roomNumber: allRoomNumbers },
            billNo: transaction.billNo || billNoOverride || billNo, remark: whiteBillRemark, printConfig,
          }));
          w.document.close();
          setTimeout(() => w.print(), 300);
        }
      } else {
        handlePrintBill(false, transaction.billNo || '', true);
      }

      setDone(true);
      setTimeout(() => { onClose(); setDone(false); }, 1200);
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || 'Failed to settle merged bill');
    } finally {
      setSaving(false);
    }
  };

  if (!room || !booking) return null;

  // ── Step 0: Room selection ─────────────────────────────────────────────────
  const renderSelectRooms = () => (
    <Stack spacing={2.5}>
      {/* Primary room (locked) */}
      <Stack spacing={0.75}>
        <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(0,105,92,0.06)', border: '2px solid rgba(0,105,92,0.3)' }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: 'rgba(0,105,92,0.12)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <HotelRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />
            </Box>
            <Box sx={{ flex: 1 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="subtitle2" fontWeight={800}>Room {primaryRoom.roomNumber}</Typography>
                <Chip label="Primary" size="small" sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(0,105,92,0.12)', color: '#00695c' }} />
              </Stack>
              <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.2 }}>
                {booking.guestName} · {primaryBill.nights} Night{primaryBill.nights > 1 ? 's' : ''} · {fmt(primaryBill.total)}
              </Typography>
            </Box>
            <CheckBoxRoundedIcon sx={{ color: '#00695c', fontSize: 22 }} />
          </Stack>
        </Box>
        {primaryLinkedEntries.map((e, idx) => (
          <Box key={idx} sx={{ p: 2, borderRadius: 2.5, bgcolor: 'rgba(0,105,92,0.03)', border: '2px solid rgba(0,105,92,0.2)' }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: 'rgba(0,105,92,0.08)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <HotelRoundedIcon sx={{ fontSize: 18, color: '#00695c' }} />
              </Box>
              <Box sx={{ flex: 1 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="subtitle2" fontWeight={800}>Room {e.roomNumber}</Typography>
                  <Chip label="Linked" size="small" sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: 'rgba(0,105,92,0.08)', color: '#00695c' }} />
                </Stack>
                <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.2 }}>
                  {e.guestName} · {e.bill.nights} Night{e.bill.nights > 1 ? 's' : ''} · {fmt(e.bill.total)}
                </Typography>
              </Box>
              <CheckBoxRoundedIcon sx={{ color: '#00695c', fontSize: 22 }} />
            </Stack>
          </Box>
        ))}
      </Stack>

      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        Select Rooms to Merge
      </Typography>

      {loadingRooms ? (
        <Stack alignItems="center" py={3}><CircularProgress size={28} sx={{ color: '#00695c' }} /></Stack>
      ) : allBookings.length === 0 ? (
        <Box sx={{ p: 2.5, borderRadius: 2.5, bgcolor: 'rgba(148,163,184,0.06)', border: '1px solid rgba(148,163,184,0.2)', textAlign: 'center' }}>
          <Typography color="text.secondary" variant="body2">No other checked-in rooms available.</Typography>
        </Box>
      ) : (
        <Stack spacing={1}>
          {flatAllBookingRooms.map((entry, idx) => {
            const sel = selectedIds.has(entry.bookingId);
            return (
              <Box key={`${entry.bookingId}-${idx}`} onClick={() => toggleId(entry.bookingId)} sx={{
                p: 2, borderRadius: 2.5, cursor: 'pointer',
                border: `2px solid ${sel ? 'rgba(0,105,92,0.4)' : 'rgba(148,163,184,0.2)'}`,
                bgcolor: sel ? 'rgba(0,105,92,0.05)' : '#fff',
                transition: 'all 0.15s',
                '&:hover': { borderColor: 'rgba(0,105,92,0.3)', bgcolor: 'rgba(0,105,92,0.03)' },
              }}>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  {sel
                    ? <CheckBoxRoundedIcon sx={{ color: '#00695c', fontSize: 22, flexShrink: 0 }} />
                    : <CheckBoxOutlineBlankRoundedIcon sx={{ color: '#94a3b8', fontSize: 22, flexShrink: 0 }} />
                  }
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700}>Room {entry.roomNumber}</Typography>
                    <Typography sx={{ fontSize: 11.5, color: 'text.secondary', mt: 0.2 }}>
                      {entry.guestName} · {entry.bill.nights} Night{entry.bill.nights > 1 ? 's' : ''} · {fmtDate(entry.arrivalDate)} – {fmtDate(entry.departureDate)}
                    </Typography>
                  </Box>
                  <Typography variant="subtitle2" fontWeight={800} sx={{ color: sel ? '#00695c' : 'text.primary', flexShrink: 0 }}>
                    {fmt(entry.bill.total)}
                  </Typography>
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}

      {selectedIds.size > 0 && (
        <Box sx={{ p: 1.75, borderRadius: 2.5, bgcolor: 'rgba(0,105,92,0.06)', border: '1px solid rgba(0,105,92,0.18)' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="body2" color="text.secondary">
              {1 + primaryLinkedEntries.length + flatMergedRoomEntries.length} room{(primaryLinkedEntries.length + flatMergedRoomEntries.length) > 0 ? 's' : ''} · Combined Bill
            </Typography>
            <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#00695c' }}>{fmt(grandTotal)}</Typography>
          </Stack>
        </Box>
      )}
    </Stack>
  );

  // ── Step 1: Bill breakdown + payment ───────────────────────────────────────
  const renderBillAndPayment = () => {
    const allRooms = [
      { roomNumber: primaryRoom.roomNumber, guestName: booking.guestName, bill: primaryBill, isPrimary: true },
      ...primaryLinkedEntries.map((e) => ({
        roomNumber: e.roomNumber,
        guestName:  e.guestName,
        bill:       e.bill,
        isPrimary:  false,
      })),
      ...flatMergedRoomEntries.map((e) => ({
        roomNumber: e.roomNumber,
        guestName:  e.guestName,
        bill:       e.bill,
        isPrimary:  false,
      })),
    ];

    const totalPlanCharges = allRooms.reduce(
      (s, { bill }) => s + (bill.hasRatePeriods
        ? bill.ratePeriods.reduce((ps, p) => ps + (Number(p.planCharge) || 0), 0)
        : (Number(bill.planCharge) || 0)),
      0
    );

    return (
      <Stack spacing={2.5}>
        {/* Food plan print toggle — shown only when plan charges exist */}
        {totalPlanCharges > 0 && (
          <Box sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: 'rgba(191,54,12,0.04)', border: '1px solid rgba(191,54,12,0.12)' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={1} alignItems="center">
                <RestaurantMenuRoundedIcon sx={{ fontSize: 15, color: '#bf360c' }} />
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#bf360c' }}>Food Plan</Typography>
                <Chip label={fmt(totalPlanCharges)} size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(191,54,12,0.1)', color: '#bf360c' }} />
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show separately on bill</Typography>
                <Switch checked={planSeparate} onChange={(e) => setPlanSeparate(e.target.checked)} size="small" />
              </Stack>
            </Stack>
          </Box>
        )}

        {/* Restaurant Food / Bar print toggles — split 2026-07-05 (was one combined "Restaurant
            (F&B)" switch), same pattern as the single-room HotelBillingDialog. Restaurant bills
            are always charged (folded into Room Total / Grand Total and still settled) regardless
            of these toggles — they only control whether each bucket is itemized on the printed
            bill / on-screen breakdown. */}
        {foodTotal > 0 && (
          <Box sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: 'rgba(46,125,50,0.04)', border: '1px solid rgba(46,125,50,0.12)' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={1} alignItems="center">
                <RestaurantRoundedIcon sx={{ fontSize: 15, color: '#2e7d32' }} />
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#2e7d32' }}>Restaurant (Food)</Typography>
                <Chip label={fmt(foodTotal)} size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(46,125,50,0.1)', color: '#2e7d32' }} />
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
                <Switch checked={includeFood} onChange={(e) => setIncludeFood(e.target.checked)} color="success" size="small" />
              </Stack>
            </Stack>
          </Box>
        )}

        {barTotal > 0 && (
          <Box sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: 'rgba(124,58,237,0.04)', border: '1px solid rgba(124,58,237,0.12)' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={1} alignItems="center">
                <LocalBarRoundedIcon sx={{ fontSize: 15, color: '#7C3AED' }} />
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#7C3AED' }}>Restaurant (Bar)</Typography>
                <Chip label={fmt(barTotal)} size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(124,58,237,0.1)', color: '#7C3AED' }} />
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
                <Switch checked={includeBar} onChange={(e) => setIncludeBar(e.target.checked)} sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: '#7C3AED' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#7C3AED' } }} size="small" />
              </Stack>
            </Stack>
          </Box>
        )}

        {/* Banquet Functions print toggle — same "always charged, toggle only itemizes" pattern
            as Restaurant Food/Bar above. */}
        {banquetTotal > 0 && (
          <Box sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: 'rgba(21,101,192,0.04)', border: '1px solid rgba(21,101,192,0.12)' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={1} alignItems="center">
                <EventRoundedIcon sx={{ fontSize: 15, color: '#1565c0' }} />
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#1565c0' }}>Banquet Functions</Typography>
                <Chip label={fmt(banquetTotal)} size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(21,101,192,0.1)', color: '#1565c0' }} />
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
                <Switch checked={includeBanquet} onChange={(e) => setIncludeBanquet(e.target.checked)}
                  sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: '#1565c0' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#1565c0' } }} size="small" />
              </Stack>
            </Stack>
          </Box>
        )}

        {/* Other Services print toggle — independent "Show in bill" switch, same pattern as
            HotelBillingDialog. Legacy Other Services are always charged (folded into Room Total /
            Grand Total) regardless of this toggle — individually-billed due bills (2026-07-10)
            are only charged/settled when this is on, same convention as Restaurant/Banquet. */}
        {(otherServicesTotal > 0 || dueOtherServiceBillsFlat.length > 0) && (
          <Box sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: 'rgba(106,27,154,0.04)', border: '1px solid rgba(106,27,154,0.12)' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={1} alignItems="center">
                <RoomServiceRoundedIcon sx={{ fontSize: 15, color: '#6a1b9a' }} />
                <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#6a1b9a' }}>Other Services</Typography>
                <Chip label={fmt(otherServicesTotal + dueOtherServiceBillsSubtotal)} size="small"
                  sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(106,27,154,0.1)', color: '#6a1b9a' }} />
              </Stack>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show in bill</Typography>
                <Switch checked={includeOtherServices} onChange={(e) => setIncludeOtherServices(e.target.checked)} size="small" />
              </Stack>
            </Stack>
            {dueOtherServiceBillsFlat.length > 0 && (
              <Stack spacing={0.4} sx={{ mt: 1, opacity: includeOtherServices ? 1 : 0.45 }}>
                {dueOtherServiceBillsFlat.map((tx) => (
                  <Stack key={tx._id} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                      {tx.hotelRoomNumber ? `Room ${tx.hotelRoomNumber} · ` : ''}
                      {tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'} · {tx.billNo || tx.invoiceNumber}
                    </Typography>
                    <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{fmt(Number(tx.subtotal))}</Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </Box>
        )}

        {/* Per-room breakdown */}
        <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(0,105,92,0.18)', overflow: 'hidden' }}>
          <Box sx={{ px: 2, py: 1.25, bgcolor: 'rgba(0,105,92,0.06)', borderBottom: '1px solid rgba(0,105,92,0.12)' }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <MergeRoundedIcon sx={{ fontSize: 15, color: '#00695c' }} />
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: '#00695c', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                Merged Rooms Breakdown
              </Typography>
            </Stack>
          </Box>
          {allRooms.map(({ roomNumber, guestName, bill, isPrimary }, idx) => {
            const roomRestaurantBills = restaurantBillsFlat.filter((tx) => tx.hotelRoomNumber === roomNumber);
            const roomFoodBills  = roomRestaurantBills.filter((tx) => !isBarBill(tx));
            const roomBarBills   = roomRestaurantBills.filter(isBarBill);
            const roomFoodTotal  = roomFoodBills.reduce((s, tx) => s + txAmt(tx), 0);
            const roomBarTotal   = roomBarBills.reduce((s, tx) => s + txAmt(tx), 0);
            const roomRestaurantTotal = roomFoodTotal + roomBarTotal;
            const roomBanquetBills = banquetBillsFlat.filter((b) => b.billHotelRoomNumber === roomNumber);
            const roomBanquetTotal = roomBanquetBills.reduce((s, b) => s + (Number(b.billFinalAmount) || 0), 0);
            return (
            <Box key={idx} sx={{ p: 2, borderBottom: idx < allRooms.length - 1 ? '1px solid' : 'none', borderColor: 'divider',
              bgcolor: isPrimary ? 'rgba(0,105,92,0.03)' : idx % 2 === 0 ? '#fff' : 'grey.50' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography sx={{ fontSize: 13, fontWeight: 800 }}>Room {roomNumber}</Typography>
                  {isPrimary && <Chip label="Primary" size="small" sx={{ height: 17, fontSize: 9, fontWeight: 700, bgcolor: 'rgba(0,105,92,0.1)', color: '#00695c' }} />}
                </Stack>
                <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{guestName}</Typography>
              </Stack>
              <Stack spacing={0.5}>
                {bill.hasRatePeriods
                  ? bill.ratePeriods.flatMap((p, i) => {
                      const pc = Number(p.planCharge) || 0;
                      const rr = Number(p.roomRate) || 0;
                      const n  = Number(p.nights) || 1;
                      const factor = 1 - (Number(p.discount) || 0) / 100;
                      const di = Number(p.discount) > 0 ? ` −${p.discount}%` : '';
                      // Plan Discount % (2026-09-27, agent.md) — separate from the room's own factor above.
                      const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
                      const pdi = Number(p.planDiscount) > 0 ? ` −${p.planDiscount}%` : '';
                      if (pc > 0 && planSeparate) {
                        const roomAmt = rr * n * factor;
                        const planAmt = pc * n * planFactor;
                        return [
                          <BillRow key={`r-${i}`} label={`Room × ${n}N @ ${fmt(rr)}${di}`} value={fmt(roomAmt)} />,
                          <BillRow key={`p-${i}`} label={`  ↳ ${p.foodPlan?.code} × ${n}N @ ${fmt(pc)} (${Number(p.pax) || 1} pax)${pdi}`} value={fmt(planAmt)} />,
                        ];
                      }
                      const pi = p.foodPlan?.code ? ` + ${p.foodPlan.code} (${Number(p.pax) || 1} pax)` : '';
                      return [<BillRow key={i} label={`Room × ${n}N @ ${fmt(rr + pc)}${pi}${di}`} value={fmt(Number(p.amount) || 0)} />];
                    })
                  : planSeparate || !(bill.planCharge > 0)
                    ? <>
                        <BillRow label={`Room × ${bill.nights}N @ ${fmt(bill.rate)}`} value={fmt(bill.roomCharges)} />
                        {bill.planCharge > 0 && (
                          <BillRow label={`Food Plan (${bill.planCode}) × ${bill.nights}N @ ${fmt(bill.planCharge)} (${bill.pax || 1} pax)`} value={fmt(bill.planCharges)} />
                        )}
                      </>
                    : <BillRow label={`Room × ${bill.nights}N @ ${fmt(bill.rate + bill.planCharge)} (incl. ${bill.planCode}, ${bill.pax || 1} pax)`} value={fmt(bill.roomCharges + bill.planCharges)} />
                }
                {bill.services.length > 0 && (
                  <Box sx={{ opacity: includeOtherServices ? 1 : 0.45, transition: 'opacity 0.2s' }}>
                    <Divider sx={{ my: 0.25 }} />
                    {bill.services.map((s, i) => <BillRow key={i} label={s.serviceName || s.description || 'Service'} value={fmt(Number(s.amount))} />)}
                  </Box>
                )}
                {dueOtherServiceBillsFlat.filter((tx) => tx.hotelRoomNumber === roomNumber).length > 0 && (
                  <Box sx={{ opacity: includeOtherServices ? 1 : 0.45, transition: 'opacity 0.2s' }}>
                    <Divider sx={{ my: 0.25 }} />
                    {dueOtherServiceBillsFlat.filter((tx) => tx.hotelRoomNumber === roomNumber).map((tx) => (
                      <BillRow key={tx._id}
                        label={`${tx.services?.[0]?.serviceName || tx.services?.[0]?.description || 'Service'} · ${tx.billNo || tx.invoiceNumber}`}
                        value={fmt(Number(tx.subtotal))} />
                    ))}
                  </Box>
                )}
                {(bill.cgst5 > 0 || bill.cgst18 > 0) && <Divider sx={{ my: 0.25 }} />}
                {gstRegistered && bill.cgst5 > 0 && (
                  <>
                    <BillRow label="CGST @ 2.5%" value={fmt(bill.cgst5)} />
                    <BillRow label="SGST @ 2.5%" value={fmt(bill.cgst5)} />
                  </>
                )}
                {gstRegistered && bill.cgst18 > 0 && (
                  <>
                    <BillRow label="CGST @ 9%" value={fmt(bill.cgst18)} />
                    <BillRow label="SGST @ 9%" value={fmt(bill.cgst18)} />
                  </>
                )}
                {gstRegistered && bill.servicesCgst > 0 && (
                  <BillRow label="Services GST (incl.)" value={fmt(bill.servicesCgst * 2)} />
                )}
                {roomFoodBills.length > 0 && (
                  <Box sx={{ opacity: includeFood ? 1 : 0.45, transition: 'opacity 0.2s' }}>
                    <Divider sx={{ my: 0.25 }} />
                    {roomFoodBills.map((tx) => (
                      <BillRow key={tx._id} label={`Restaurant Food — ${tx.billNo || tx.invoiceNumber || 'Bill'}`} value={fmt(txAmt(tx))} />
                    ))}
                    <BillRow label="Restaurant Food Subtotal" value={fmt(roomFoodTotal)} />
                  </Box>
                )}
                {roomBarBills.length > 0 && (
                  <Box sx={{ opacity: includeBar ? 1 : 0.45, transition: 'opacity 0.2s' }}>
                    <Divider sx={{ my: 0.25 }} />
                    {roomBarBills.map((tx) => (
                      <BillRow key={tx._id} label={`Restaurant Bar — ${tx.billNo || tx.invoiceNumber || 'Bill'}`} value={fmt(txAmt(tx))} />
                    ))}
                    <BillRow label="Restaurant Bar Subtotal" value={fmt(roomBarTotal)} />
                  </Box>
                )}
                {roomBanquetBills.length > 0 && (
                  <Box sx={{ opacity: includeBanquet ? 1 : 0.45, transition: 'opacity 0.2s' }}>
                    <Divider sx={{ my: 0.25 }} />
                    {roomBanquetBills.map((b) => (
                      <BillRow key={b._id} label={`Banquet — ${b.reservationId || 'Function'}`} value={fmt(Number(b.billFinalAmount) || 0)} />
                    ))}
                    <BillRow label="Banquet Subtotal" value={fmt(roomBanquetTotal)} />
                  </Box>
                )}
                <Divider sx={{ my: 0.25 }} />
                <BillRow label="Room Total" value={fmt(bill.total + roomRestaurantTotal + roomBanquetTotal)} bold />
              </Stack>
            </Box>
            );
          })}
        </Box>

        {/* Combined summary */}
        <Box sx={{ p: 2, borderRadius: 2.5, background: 'linear-gradient(135deg, rgba(0,105,92,0.07) 0%, rgba(0,137,123,0.05) 100%)', border: '1px solid rgba(0,105,92,0.15)' }}>
          <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1.25, color: '#00695c' }}>Combined Summary</Typography>
          <Stack spacing={0.75}>
            <BillRow label="Total Room Charges" value={fmt(allBills.reduce((s, b) => s + b.roomCharges, 0))} />
            {includeOtherServices && (otherServicesTotal + dueOtherServiceBillsSubtotal) > 0 && (
              <BillRow label="Total Other Services" value={fmt(otherServicesTotal + dueOtherServiceBillsSubtotal)} />
            )}
            {includeFood && foodTotal > 0 && (
              <BillRow label="Total Restaurant (Food)" value={fmt(foodTotal)} />
            )}
            {includeBar && barTotal > 0 && (
              <BillRow label="Total Restaurant (Bar)" value={fmt(barTotal)} />
            )}
            {includeBanquet && banquetTotal > 0 && (
              <BillRow label="Total Banquet Functions" value={fmt(banquetTotal)} />
            )}
            {gstRegistered && (
              <>
                <BillRow label="Total CGST" value={fmt(allBills.reduce((s, b) => s + b.cgst + b.servicesCgst, 0))} />
                <BillRow label="Total SGST" value={fmt(allBills.reduce((s, b) => s + b.sgst + b.servicesSgst, 0))} />
              </>
            )}
            <Divider sx={{ my: 0.5 }} />
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle1" fontWeight={800}>Grand Total</Typography>
              <Typography variant="h4" fontWeight={900} sx={{ color: '#00695c' }}>{fmt(Math.round(grandTotal))}</Typography>
            </Stack>
            {totalAdvance > 0 && (
              <BillRow
                label={`Total Advance Paid${mergedAdvancePaymentMethod ? ` (${mergedAdvancePaymentMethod.toUpperCase()})` : ''}`}
                value={`−${fmt(totalAdvance)}`} />
            )}
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle2" fontWeight={700}>Balance Due</Typography>
              <Typography variant="h4" fontWeight={800} sx={{ color: '#00695c' }}>{fmt(balanceDue)}</Typography>
            </Stack>
          </Stack>
        </Box>

        {/* Print Estimate / Final Bill */}
        <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f8fafc', border: '1px solid rgba(148,163,184,0.2)' }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', mb: 1.25 }}>
            Print Before Payment
          </Typography>
          <Stack direction="row" spacing={1.5}>
            <Button fullWidth variant="outlined" startIcon={<ReceiptLongRoundedIcon />}
              onClick={() => handlePrintBill(true)}
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, py: 1.1,
                borderColor: 'rgba(0,105,92,0.35)', color: '#00695c',
                '&:hover': { borderColor: '#00695c', bgcolor: 'rgba(0,105,92,0.05)' } }}>
              Estimate Bill
            </Button>
            <Button fullWidth variant="outlined" startIcon={<ReceiptLongRoundedIcon />}
              onClick={async () => {
                const no = await ensureBillNo();
                if (!no) return;
                handlePrintBill(false, no);
                // Sinclairs point 35 — mark every involved room "Bill Printed" (best-effort: a
                // failure here must never block or undo the print that already happened).
                try {
                  await hotelApi.markHotelMergeBillPrinted([booking._id, ...Array.from(selectedIds)]);
                  dispatch(fetchRooms());
                } catch { /* room-tile flag only; print already done */ }
              }}
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, py: 1.1,
                borderColor: 'rgba(0,105,92,0.35)', color: '#00695c',
                '&:hover': { borderColor: '#00695c', bgcolor: 'rgba(0,105,92,0.05)' } }}>
              Final Bill
            </Button>
          </Stack>
        </Box>

        {/* Payment method */}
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
            onChange={(e) => setPaymentDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
        )}

        {/* Split payment toggle */}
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
                  </ToggleButtonGroup>
                  <TextField size="small" type="number" placeholder={`Amount ${idx + 1}`}
                    value={sp.amount} onChange={(e) => updateSplit(idx, 'amount', e.target.value)}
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
            <Box sx={{ p: 1.5, borderRadius: 2.5,
              bgcolor:  Math.abs(splitRemaining) < 1 ? 'rgba(22,163,74,0.07)'  : 'rgba(255,107,53,0.07)',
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

        {/* Cash received */}
        {!isSplit && method === 'cash' && (
          <Stack spacing={1.5}>
            <TextField size="small" fullWidth type="number" placeholder="Cash Received"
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

        {/* BTC fields */}
        {isBtcMode && (
          <Stack spacing={1.5}>
            <Alert severity="info" icon={<ScheduleRoundedIcon />} sx={{ borderRadius: 2.5 }}>
              This bill will be marked <strong>Settlement Pending</strong>. All rooms clear now; payment collected later.
            </Alert>
            <CompanyAutocompleteField size="small" fullWidth placeholder="Company Name *" value={btcCompany}
              companies={companies}
              restrictToMaster={!!printConfig?.enforceCompanyMaster}
              onChange={(e) => setBtcCompany(e.target.value)}
              onSelectCompany={(c) => setBtcCompany(c.name || '')}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            <TextField size="small" fullWidth placeholder="Contact Phone" value={btcPhone}
              onChange={(e) => setBtcPhone(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          </Stack>
        )}

        {/* Bank Transfer fields */}
        {isBankTransferMode && (
          <Stack spacing={1.5}>
            <TextField size="small" fullWidth placeholder="Bank Name *" value={bankTransferBankName}
              onChange={(e) => setBankTransferBankName(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            <TextField size="small" fullWidth placeholder="UTR ID *" value={bankTransferUtrId}
              onChange={(e) => setBankTransferUtrId(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          </Stack>
        )}

        {/* UPI fields — optional */}
        {isUpiMode && (
          <Stack spacing={1.5}>
            <TextField size="small" fullWidth placeholder={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={upiTransactionId}
              onChange={(e) => setUpiTransactionId(e.target.value)}
              error={printConfig?.cardUpiDetailsMandatory && !upiTransactionId.trim()}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            <TextField size="small" fullWidth select label="Payment App (optional)" value={upiApp}
              onChange={(e) => setUpiApp(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }}>
              <MenuItem value="">—</MenuItem>
              {UPI_APPS.map((app) => <MenuItem key={app} value={app}>{app}</MenuItem>)}
            </TextField>
          </Stack>
        )}

        {/* Card fields — optional */}
        {isCardMode && (
          <Stack spacing={1.5}>
            <TextField size="small" fullWidth placeholder={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={cardNo}
              onChange={(e) => setCardNo(e.target.value)}
              error={printConfig?.cardUpiDetailsMandatory && !cardNo.trim()}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
            <TextField size="small" fullWidth placeholder="UTR ID (optional)" value={cardUtrId}
              onChange={(e) => setCardUtrId(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2.5 } }} />
          </Stack>
        )}

        {error && <Alert severity="error" sx={{ borderRadius: 2.5 }}>{error}</Alert>}
      </Stack>
    );
  };

  // ── Action bar ─────────────────────────────────────────────────────────────
  const renderActions = () => {
    if (step === 0) return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" onClick={onClose} sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 80 }}>Cancel</Button>
        <Button variant="contained" fullWidth endIcon={<ArrowForwardRoundedIcon />}
          disabled={selectedIds.size === 0}
          onClick={() => setStep(1)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 800,
            background: selectedIds.size > 0 ? 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' : undefined,
            boxShadow: selectedIds.size > 0 ? '0 4px 14px rgba(0,105,92,0.3)' : 'none' }}>
          View Combined Bill ({1 + selectedIds.size} Room{selectedIds.size > 0 ? 's' : ''})
        </Button>
      </Stack>
    );

    return (
      <Stack direction="row" spacing={1.5}>
        <Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} onClick={() => setStep(0)}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 90 }}>Back</Button>
        {done ? (
          <Alert severity="success" icon={<CheckCircleRoundedIcon />} sx={{ borderRadius: 2.5, flex: 1 }}>
            Merged bill settled! All rooms marked Dirty.
          </Alert>
        ) : (
          <Button variant="contained" fullWidth disabled={!canConfirm || saving}
            onClick={async () => { const no = await ensureBillNo(); if (no) doSettle(null, no); }}
            startIcon={saving ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <PaymentRoundedIcon />}
            sx={{ borderRadius: 2.5, py: 1.5, fontWeight: 800, fontSize: 15, textTransform: 'none',
              background: canConfirm && !saving ? 'linear-gradient(135deg, #00695c 0%, #00897b 100%)' : undefined,
              boxShadow: canConfirm && !saving ? '0 6px 20px rgba(0,105,92,0.3)' : 'none' }}>
            {saving ? 'Processing…' : `Settle Merged Bill · ${fmt(balanceDue)}`}
          </Button>
        )}
        {whiteBillEnabled && !done && (
          <Button variant="outlined" onClick={() => { setWhiteBillRemark(''); setWhiteBillRemarkOpen(true); }}
            disabled={saving}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 700, minWidth: 130,
              borderColor: '#6a1b9a', color: '#6a1b9a', '&:hover': { bgcolor: 'rgba(106,27,154,0.06)', borderColor: '#6a1b9a' } }}>
            Complimentary Room
          </Button>
        )}
      </Stack>
    );
  };

  return (
    <>
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, maxHeight: '95vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' } }}>

      {/* Header */}
      <Box sx={{ px: 3, py: 2.5, background: 'linear-gradient(135deg, #00695c 0%, #00897b 100%)',
                 flexShrink: 0, display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box sx={{ width: 44, height: 44, borderRadius: 3, flexShrink: 0, bgcolor: 'rgba(255,255,255,0.14)', display: 'grid', placeItems: 'center' }}>
          <CallMergeRoundedIcon sx={{ color: '#fff', fontSize: 24 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
            Merge Bill — Room {primaryRoom.roomNumber}
          </Typography>
          <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.25 }}>
            {booking.guestName} · Combine multiple rooms into one invoice
          </Typography>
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
      <DialogContent sx={{ flex: 1, overflowY: 'auto', p: { xs: 2, sm: 2.5 } }}>
        {step === 0 && renderSelectRooms()}
        {step === 1 && renderBillAndPayment()}
      </DialogContent>

      {/* Actions */}
      <Box sx={{ px: { xs: 2, sm: 2.5 }, pb: { xs: 2, sm: 2.5 }, pt: 1.5, bgcolor: '#f8fafc', borderTop: '1px solid rgba(148,163,184,0.15)', flexShrink: 0 }}>
        {renderActions()}
      </Box>
    </Dialog>

    {/* Complimentary Room — mandatory reason, no payment collected */}
    <Dialog open={whiteBillRemarkOpen} onClose={() => setWhiteBillRemarkOpen(false)} maxWidth="xs" fullWidth
      PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ pb: 1 }}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box sx={{ width: 40, height: 40, borderRadius: 2.5, bgcolor: 'rgba(106,27,154,0.12)', display: 'grid', placeItems: 'center' }}>
            <ReceiptLongRoundedIcon sx={{ color: '#6a1b9a' }} />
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
        <Button variant="contained"
          onClick={async () => { const r = whiteBillRemark.trim(); if (!r) return; const no = await ensureBillNo(); setWhiteBillRemarkOpen(false); if (no) doSettle(r, no); }}
          disabled={saving || !whiteBillRemark.trim()}
          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, flex: 1, bgcolor: '#6a1b9a', '&:hover': { bgcolor: '#4a148c' } }}>
          {saving ? 'Processing…' : 'Confirm & Print Complimentary Bill'}
        </Button>
      </DialogActions>
    </Dialog>
    </>
  );
}
