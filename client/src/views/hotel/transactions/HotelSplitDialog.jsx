import { useEffect, useMemo, useState } from 'react';
import { gstRateEachSide, resolveGstRate } from '../../../utils/hotelGst';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BedRoundedIcon from '@mui/icons-material/BedRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import CallSplitRoundedIcon from '@mui/icons-material/CallSplitRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCutRoundedIcon from '@mui/icons-material/ContentCutRounded';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import MiscellaneousServicesRoundedIcon from '@mui/icons-material/MiscellaneousServicesRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import ReceiptRoundedIcon from '@mui/icons-material/ReceiptRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import useAuth from '../../../hooks/useAuth';
import { useDispatch } from '../../../store';
import { fetchRooms } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';
import * as hotelApi from '../../../api/hotel';
import { generateHotelBillHTML } from './HotelBillingDialog';

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function makePayers(n, booking) {
  return Array.from({ length: n }, (_, i) => ({
    label:         i === 0 ? (booking?.guestName || 'Guest 1') : `Guest ${i + 1}`,
    phone:         i === 0 ? (booking?.phone     || '') : '',
    // Auto-fill from the booking's own company/GST when present (agent.md 2026-09-10), same
    // "auto-fill but still editable" convention as guestName/phone above — only payer 1 (the
    // primary guest) gets booking-derived defaults, same as those two fields already do.
    companyName:   i === 0 ? (booking?.companyName || '') : '',
    gstin:         i === 0 ? (booking?.gstin        || '') : '',
    amount:        '',
    paymentMethod: 'cash',
    showInfo:      false,
    // Payment reference details (2026-08-14) — same fields/convention as HotelBillingDialog's
    // own bankTransferBankName/upiTransactionId/cardNo etc.: Bank Transfer required, UPI/Card
    // optional. Previously this dialog had NONE of these — a card/UPI/bank-transfer split payer
    // was tagged with just a paymentMethod string, nothing capturing what was actually paid with.
    bankTransferBankName: '',
    bankTransferUtrId:    '',
    upiTransactionId:     '',
    upiApp:                '',
    cardNo:                '',
    cardUtrId:             '',
  }));
}

function SummaryRow({ label, value, bold, indent }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ pl: indent ? 2 : 0 }}>
      <Typography sx={{ fontSize: 12, color: bold ? 'text.primary' : 'text.secondary', fontWeight: bold ? 700 : 400 }}>
        {label}
      </Typography>
      <Typography sx={{ fontSize: 12, fontWeight: bold ? 800 : 500 }}>{value}</Typography>
    </Stack>
  );
}

const PAYMENT_METHODS = [
  { id: 'cash',         label: 'Cash' },
  { id: 'card',         label: 'Card' },
  { id: 'upi',          label: 'UPI'  },
  { id: 'banktransfer', label: 'Bank Transfer' },
  { id: 'btc',          label: 'BTC'  },
  // HO Advance (2026-08-11) — same deferred/tag-only semantics as BTC here.
  { id: 'hoadvance',    label: 'HO Advance' },
];

const GROUP_COLORS = ['#1565c0', '#7b1fa2', '#2e7d32', '#e65100', '#c62828'];

// ─── Component ────────────────────────────────────────────────────────────────
export default function HotelSplitDialog({ open, onClose, onApply, room, booking }) {
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { printConfig } = useAuth();
  const gstRegistered = !!(printConfig?.gstRegistered);
  const dispatch = useDispatch();

  // 'billing' = Split Billing  |  'room' = Order Split by Room
  const [mode, setMode] = useState('billing');

  // ─── Split Billing state ──────────────────────────────────────────────────
  const [payers, setPayers] = useState(() => makePayers(2, booking));

  // Reset payers when dialog opens (picks up fresh booking data) — UNLESS a saved split session
  // exists on this booking (2026-08-12, brain.md §65 follow-up): previously payers/splitBillNos
  // were wiped unconditionally here every time the dialog opened, so printing one payer's Final
  // Bill (a real bill number, physically handed to a guest) and then closing/refreshing before
  // finishing the rest silently lost it — the next print drew a brand-new number. No staleness
  // key needed here (unlike Restaurant's table-reused-across-orders case): a HotelBooking
  // document is never reused across stays, and this field is cleared server-side the moment the
  // booking actually checks out (splitSettle/mergeBills/settleHotelBill), so any session found
  // here can only belong to the current, still-active stay.
  useEffect(() => {
    if (!open) return;
    const savedSession = booking?.splitBillSession;
    const isResuming = !!(savedSession && Array.isArray(savedSession.payers) && savedSession.payers.length);
    setPayers(isResuming ? savedSession.payers : makePayers(2, booking));
    setMode('billing');
    // Initialise one payer slot per room so guest info is ready when mode=room
    const linked       = Array.isArray(booking?.linkedRooms) ? booking.linkedRooms : [];
    const hasPopulated = linked.length > 0 && linked[0]?.roomNumber != null;
    const rooms = room
      ? [{ ...room, _isPrimary: true }, ...(hasPopulated ? linked : [])]
      : (hasPopulated ? linked : []);
    const rp = rooms.map((r, i) => ({
      roomId:     String(r._id || i),
      roomNumber: r.roomNumber || String(i + 1),
      rate:       Number(r?.rate) || 0,
      roomObj:    r,
      _isPrimary: !!r._isPrimary,
    }));
    setRoomPayers(rp);
    const defaultMap = {};
    rp.forEach((r) => { defaultMap[r.roomId] = 0; });
    setRoomGroupMap(defaultMap);
    setNumGroups(1);
    setGroupInfo([{ guestName: booking?.guestName || '', phone: booking?.phone || '', companyName: '', gstin: '', address: '', email: '', paymentMethod: 'cash', showInfo: false }]);
    setSplitBillNos(isResuming && Array.isArray(savedSession.splitBillNos) ? savedSession.splitBillNos : []);
    setSaving(false);
    setDone(false);
    setError('');
    setPlanSeparate(isResuming ? !!savedSession.planSeparate : false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ─── Settlement state ────────────────────────────────────────────────────
  const [splitBillNos, setSplitBillNos] = useState([]);
  const [saving, setSaving] = useState(false);
  const [done,   setDone]   = useState(false);
  const [error,  setError]  = useState('');

  // Food plan print mode — show food plan as a separate line item on the bill, or blended into the room rate
  const [planSeparate, setPlanSeparate] = useState(false);

  // Persist the "Split Billing Within Room" session to the booking as it progresses (2026-08-12,
  // brain.md §65 follow-up). Split into TWO effects — Effect A (immediate) for splitBillNos,
  // Effect B (debounced) for payer field edits — NOT one debounced effect for everything: a
  // pending debounce timer gets silently cancelled by this effect's own cleanup the moment the
  // dialog closes (deps change), so a staff member who draws/prints numbers and closes quickly
  // right after could close before the save ever fired, losing exactly the number that most
  // needed saving. Confirmed in production 2026-08-12 (brain.md §65 follow-up #2, same bug
  // fixed in Restaurant Split Bill's equivalent effect). mode === 'room' is unaffected — that
  // path (handleConfirmRoomIsolation) commits immediately with no pre-drawn bill number to lose.
  useEffect(() => {
    if (!open || mode !== 'billing' || splitBillNos.length === 0) return;
    const bookingId = booking?._id;
    if (!bookingId) return;
    hotelApi.saveHotelSplitBillSession(bookingId, { payers, splitBillNos, planSeparate }).catch(() => {});
  }, [open, mode, booking?._id, splitBillNos]);

  useEffect(() => {
    if (!open || mode !== 'billing' || splitBillNos.length === 0) return;
    const bookingId = booking?._id;
    if (!bookingId) return;
    const timer = setTimeout(() => {
      hotelApi.saveHotelSplitBillSession(bookingId, { payers, splitBillNos, planSeparate }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [open, mode, booking?._id, payers, planSeparate]);

  // ─── Order Split by Room state ────────────────────────────────────────────
  const [roomPayers,    setRoomPayers]    = useState([]);
  const [numGroups,     setNumGroups]     = useState(1);
  const [roomGroupMap,  setRoomGroupMap]  = useState({});   // roomId → groupIdx (0-based)
  const [groupInfo,     setGroupInfo]     = useState([]);   // array indexed by groupIdx

  // ─── Bill computation (mirrors HotelBillingDialog logic exactly) ──────────
  const roomRate          = Number(room?.rate) || 0;
  const primaryFoodPlan   = booking?.foodPlan || null;
  const pax               = Number(booking?.pax) || 1;
  const primaryPlanCharge = (Number(primaryFoodPlan?.extraCharge) || 0) * pax;

  const nights = useMemo(() => {
    if (!booking?.arrivalDate || !booking?.departureDate) return booking?.nights || 1;
    const a = new Date(String(booking.arrivalDate).slice(0, 10));
    const d = new Date(String(booking.departureDate).slice(0, 10));
    return Math.max(1, Math.round((d - a) / 86400000));
  }, [booking]);

  // Linked rooms must be resolved BEFORE charges so combined rate is used.
  // linkedRooms[0]?.roomNumber check confirms they are populated objects, not bare IDs.
  const linkedRooms    = Array.isArray(booking?.linkedRooms) ? booking.linkedRooms : [];
  const hasLinkedRooms = linkedRooms.length > 0 && linkedRooms[0]?.roomNumber != null;
  const allRooms       = room ? [{ ...room, _isPrimary: true }, ...linkedRooms] : linkedRooms;

  // Only count periods that still belong to a room CURRENTLY on this booking. A room shifted OUT
  // of the booking (e.g. 319→318) leaves its old ratePeriod entry behind uncleaned — summing
  // every period unconditionally silently overcharges by that stale room's amount (confirmed
  // production incident, 2026-08-14, Sinclairs booking 318+320 — the guest's own booking had a
  // leftover Room 319 period from before a same-day shift). Untagged periods (single-room
  // bookings that predate per-room tagging) always count — there's no other room to compare
  // against.
  const currentRoomIds = new Set(allRooms.map((r) => String(r._id)));
  const relevantRatePeriods = (booking?.ratePeriods || []).filter(
    (p) => !p.room || currentRoomIds.has(String(p.room?._id || p.room))
  );
  const ratePeriodTotal = relevantRatePeriods.length
    ? relevantRatePeriods.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    : null;

  // ratePeriodTotal already sums every CURRENT-room period regardless of which one it's tagged
  // to (agent.md §20.12), so it's the correct total for both simple stays and linked rooms.
  const roomCharges = ratePeriodTotal !== null
    ? ratePeriodTotal
    : hasLinkedRooms
      ? allRooms.reduce((s, r) => s + (Number(r?.rate) || 0) * nights, 0)
      : roomRate * nights;


  // Per-room bill rows for display — uses each room's own tagged rate periods when present
  // (agent.md §20.15), falling back to flat rate × nights + linkedRoomFoodPlans otherwise.
  const roomBillRows = useMemo(() => {
    const n = Math.max(1, nights || 1);
    const rooms = hasLinkedRooms ? allRooms : (room ? [{ ...room, _isPrimary: true }] : []);
    return rooms.map((r, i) => {
      const roomPeriods = (booking?.ratePeriods || []).filter((p) =>
        p.room ? String(p.room?._id || p.room) === String(r._id) : (i === 0 && !hasLinkedRooms)
      );
      if (roomPeriods.length) {
        const periods = roomPeriods.map((p) => {
          const pNights = Number(p.nights) || 0;
          const factor  = 1 - (Number(p.discount) || 0) / 100;
          // Plan Discount % (2026-09-27, agent.md) — separate from the room's own factor above.
          const planFactor = 1 - (Number(p.planDiscount) || 0) / 100;
          // Extra Bed (2026-09-10, agent.md) — per-night equivalent folds into the GST-slab
          // decision below; its total is added to `amount`/`charges`.
          const extraBedPerNight = p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0;
          const extraBedTotal = Number(p.extraBedAmount) || (extraBedPerNight * pNights);
          return {
            nights: pNights, roomRate: Number(p.roomRate) || 0, planCharge: Number(p.planCharge) || 0,
            discount: Number(p.discount) || 0, planDiscount: Number(p.planDiscount) || 0, pax: Number(p.pax) || 1, planCode: p.foodPlan?.code || '',
            roomCharges: (Number(p.roomRate) || 0) * pNights * factor,
            planCharges: (Number(p.planCharge) || 0) * pNights * planFactor,
            extraBedPerNight, extraBedTotal,
            amount: (Number(p.amount) || 0) || ((Number(p.roomRate) || 0) * factor + (Number(p.planCharge) || 0) * planFactor) * pNights + extraBedTotal,
          };
        });
        return {
          roomNumber: r.roomNumber || '?', isPrimary: !!r._isPrimary, periods,
          roomCharges: periods.reduce((s, p) => s + p.roomCharges, 0),
          planCharges: periods.reduce((s, p) => s + p.planCharges, 0),
          charges:     periods.reduce((s, p) => s + p.amount, 0),
        };
      }
      const rRate = Number(r?.rate) || 0;
      const fp = i === 0
        ? primaryFoodPlan
        : (booking?.linkedRoomFoodPlans || []).find((lfp) => String(lfp.room?._id || lfp.room) === String(r._id))?.foodPlan || null;
      const planCharge = (Number(fp?.extraCharge) || 0) * pax;
      return {
        roomNumber: r.roomNumber || '?', isPrimary: !!r._isPrimary, periods: null,
        rate: rRate, planCharge, planCode: fp?.code || '', hasPlan: planCharge > 0, pax,
        nights: n, roomCharges: rRate * n, planCharges: planCharge * n, charges: (rRate + planCharge) * n,
      };
    });
  }, [hasLinkedRooms, allRooms, room, booking?.ratePeriods, booking?.linkedRoomFoodPlans, primaryFoodPlan, pax, nights]);

  const totalPlanCharges = roomBillRows.reduce((s, r) => s + (r.planCharges || 0), 0);
  // First plan code found across rooms/periods — used as a label on split-payer prints
  // (a payer's proportional share can't be attributed to one specific room's plan).
  const anyPlanCode = roomBillRows
    .map((r) => (r.periods?.length ? r.periods.find((p) => p.planCharge > 0)?.planCode : (r.hasPlan ? r.planCode : null)))
    .find(Boolean) || '';

  const otherServices = useMemo(
    () => (booking?.otherServices || []).filter((s) => Number(s.amount) > 0),
    [booking]
  );
  const otherServicesTotal = otherServices.reduce((s, sv) => s + Number(sv.amount), 0);

  // Accommodation GST is bucketed by each room/period's OWN nightly rate (agent.md §20.10) —
  // a stay mixing an under-₹7,500 room with an over-₹7,500 room must be taxed at BOTH slabs,
  // not one blended rate (e.g. the highest room's) applied to the combined total.
  const accommodationUnits = roomBillRows.flatMap((r) =>
    r.periods?.length
      // charges from p.roomCharges + p.planCharges (already derived fresh from roomRate/
      // planCharge/nights/discount just above), not p.amount — see HotelBillingDialog.jsx's
      // matching comment for why (a scctale-amount bug found 2026-09-03).
      ? r.periods.map((p) => ({ nightlyRate: (Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + (Number(p.extraBedPerNight) || 0), charges: (Number(p.roomCharges) || 0) + (Number(p.planCharges) || 0) + (Number(p.extraBedTotal) || 0) }))
      : [{ nightlyRate: (Number(r.rate) || 0) + (Number(r.planCharge) || 0), charges: Number(r.charges) || 0 }]
  );
  const accom5Total  = gstRegistered ? accommodationUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 2.5).reduce((s, u) => s + u.charges, 0) : 0;
  const accom18Total = gstRegistered ? accommodationUnits.filter((u) => gstRateEachSide(u.nightlyRate) === 9).reduce((s, u) => s + u.charges, 0)   : 0;
  const accomCgst5   = Math.round(accom5Total  * 0.025 * 100) / 100;
  const accomCgst18  = Math.round(accom18Total * 0.09  * 100) / 100;
  const cgstAmount   = accomCgst5 + accomCgst18;
  const sgstAmount   = cgstAmount;
  const svc5sp  = gstRegistered ? otherServices.filter((s) => resolveGstRate(s.gstRate) === 5).reduce((s, v) => s + Number(v.amount), 0)  : 0;
  const svc18sp = gstRegistered ? otherServices.filter((s) => resolveGstRate(s.gstRate) === 18).reduce((s, v) => s + Number(v.amount), 0) : 0;
  const servicesCgst = Math.round(svc5sp * 0.025 * 100) / 100 + Math.round(svc18sp * 0.09 * 100) / 100;
  const servicesSgst = servicesCgst;

  const grandTotal  = roomCharges + cgstAmount + sgstAmount + otherServicesTotal + servicesCgst + servicesSgst;
  const finalTotal  = Math.round(grandTotal);
  const advancePaid = Number(booking?.advanceAmount) || 0;
  const balanceDue  = Math.max(0, finalTotal - advancePaid);

  // The amount to split is balance due (if any advance paid) else the full total
  const splitBasis = balanceDue > 0 ? balanceDue : finalTotal;

  // ─── Split Billing payer helpers ─────────────────────────────────────────
  function setPayerField(idx, field, val) {
    setPayers((prev) => prev.map((p, i) => i === idx ? { ...p, [field]: val } : p));
  }

  function handlePayerAmount(idx, val) {
    // Auto-fill last payer with remainder whenever a non-last payer changes
    if (idx >= payers.length - 1) {
      setPayerField(idx, 'amount', val);
      return;
    }
    setPayers((prev) => {
      const updated  = prev.map((p, i) => i === idx ? { ...p, amount: val } : p);
      const nonLast  = updated.slice(0, -1);
      const allEmpty = nonLast.every((p) => !p.amount);
      const lastAmt  = allEmpty
        ? ''
        : String(Math.max(0, splitBasis - nonLast.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0)).toFixed(2));
      updated[updated.length - 1] = { ...updated[updated.length - 1], amount: lastAmt };
      return updated;
    });
  }

  function addPayer() {
    setPayers((prev) => [...prev, {
      label: `Guest ${prev.length + 1}`, phone: '', companyName: '', gstin: '', address: '', email: '', amount: '', paymentMethod: 'cash', showInfo: false,
      bankTransferBankName: '', bankTransferUtrId: '', upiTransactionId: '', upiApp: '', cardNo: '', cardUtrId: '',
    }]);
  }

  function removePayer(idx) {
    if (payers.length <= 2) return;
    setPayers((prev) => prev.filter((_, i) => i !== idx));
  }

  function splitEqually() {
    if (splitBasis <= 0) return;
    const eachFx = parseFloat((splitBasis / payers.length).toFixed(2));
    setPayers((prev) =>
      prev.map((p, i) => ({
        ...p,
        amount: i === prev.length - 1
          ? String((splitBasis - eachFx * (prev.length - 1)).toFixed(2))
          : String(eachFx),
      }))
    );
  }

  const payerSum  = payers.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const remaining = splitBasis - payerSum;
  const balanced  = Math.abs(remaining) < 0.01;
  // Bank Transfer reference required before settling (2026-08-14) — matches HotelBillingDialog's
  // own required-field convention for the same payment method. Card/UPI stay optional there too.
  const paymentDetailsValid = payers.every((p) =>
    (p.paymentMethod !== 'banktransfer' || (p.bankTransferBankName?.trim() && p.bankTransferUtrId?.trim()))
    // Card/UPI Details Mandatory (2026-11-13) — opt-in tenant switch, same treatment as Bank
    // Transfer's always-required fields above.
    && (!printConfig?.cardUpiDetailsMandatory || p.paymentMethod !== 'card' || p.cardNo?.trim())
    && (!printConfig?.cardUpiDetailsMandatory || p.paymentMethod !== 'upi'  || p.upiTransactionId?.trim())
  );

  // ─── Order Split by Room helpers ──────────────────────────────────────────
  // Derived: all group indices
  const groupIndices = Array.from({ length: numGroups }, (_, i) => i);

  // Rooms assigned to a given group
  const getGroupRooms = (gi) => roomPayers.filter((rp) => roomGroupMap[rp.roomId] === gi);

  // Independent GST per billing group — each room in the group is taxed at its OWN slab
  // (agent.md §20.10), not one blended rate for the group's combined charges.
  function getGroupBilling(gi) {
    const rooms   = getGroupRooms(gi);
    const charges = rooms.reduce((s, rp) => s + rp.rate * nights, 0);
    const g5      = rooms.filter((rp) => gstRateEachSide(rp.rate + primaryPlanCharge) === 2.5).reduce((s, rp) => s + rp.rate * nights, 0);
    const g18     = rooms.filter((rp) => gstRateEachSide(rp.rate + primaryPlanCharge) === 9).reduce((s, rp) => s + rp.rate * nights, 0);
    const cgst5   = gstRegistered ? Math.round(g5  * 0.025 * 100) / 100 : 0;
    const cgst18  = gstRegistered ? Math.round(g18 * 0.09  * 100) / 100 : 0;
    const cgst    = cgst5 + cgst18;
    return { charges, cgst5, cgst18, cgst, sgst: cgst, total: Math.round(charges + cgst * 2) };
  }

  function setGroupInfoField(gi, field, val) {
    setGroupInfo((prev) => {
      const next = [...prev];
      next[gi] = { ...next[gi], [field]: val };
      return next;
    });
  }

  function addGroup() {
    if (numGroups >= roomPayers.length) return;
    setNumGroups((n) => n + 1);
    setGroupInfo((prev) => [...prev, { guestName: '', phone: '', companyName: '', gstin: '', address: '', email: '', paymentMethod: 'cash', showInfo: false }]);
  }

  function removeGroup(gi) {
    if (numGroups <= 1) return;
    // Rooms in this group move to group 0; groups above gi shift down by 1
    setRoomGroupMap((prev) => {
      const next = { ...prev };
      Object.entries(next).forEach(([roomId, g]) => {
        if (g === gi) next[roomId] = 0;
        else if (g > gi) next[roomId] = g - 1;
      });
      return next;
    });
    setGroupInfo((prev) => prev.filter((_, i) => i !== gi));
    setNumGroups((n) => n - 1);
  }

  function moveRoomToGroup(roomId, newGi) {
    setRoomGroupMap((prev) => ({ ...prev, [roomId]: newGi }));
  }

  function isolateRoom(roomId) {
    if (numGroups >= roomPayers.length) return;
    const newGi = numGroups;
    setNumGroups((n) => n + 1);
    setGroupInfo((prev) => [...prev, { guestName: '', phone: '', companyName: '', gstin: '', address: '', email: '', paymentMethod: 'cash', showInfo: false }]);
    setRoomGroupMap((prev) => ({ ...prev, [roomId]: newGi }));
  }


  // Draws one bill number per payer off the shared sequence, reusing any already drawn this
  // session (from an earlier preview or settle) instead of drawing again — called from the Final
  // Bill preview AND from handleApplySplit directly, so settling without ever previewing first
  // still gets real numbers instead of blanks (brain.md §27.5).
  async function ensureSplitBillNos() {
    if (splitBillNos.length >= payers.length) return splitBillNos;
    const needed = payers.length - splitBillNos.length;
    const fetched = [];
    for (let i = 0; i < needed; i++) {
      fetched.push(await hotelApi.getNextHotelBillNo().catch(() => ''));
    }
    const billNos = [...splitBillNos, ...fetched];
    setSplitBillNos(billNos);
    return billNos;
  }

  async function handlePrintSplitPreview(isEstimate) {
    // Estimate never consumes a real bill number — only a genuine Final Bill preview/settle does.
    const billNos = isEstimate ? splitBillNos : await ensureSplitBillNos();

    // Combine all linked-room numbers so the bill shows e.g. "101, 103"
    const allRoomNumbers = hasLinkedRooms
      ? allRooms.map((r) => r.roomNumber).filter(Boolean).join(', ')
      : room?.roomNumber || '';
    const printRoom = { ...(room || {}), roomNumber: allRoomNumbers };

    const parser = new DOMParser();
    const perPageHtmls = payers.map((p, i) => {
      const amount     = parseFloat(p.amount) || 0;
      const proportion = finalTotal > 0 && amount > 0 ? amount / finalTotal : 1 / payers.length;
      const payerRoomCharges = Math.round(roomCharges * proportion * 100) / 100;
      const payerAccom5Total  = Math.round(accom5Total  * proportion * 100) / 100;
      const payerAccom18Total = Math.round(accom18Total * proportion * 100) / 100;
      const payerAccomCgst5   = gstRegistered ? Math.round(accomCgst5  * proportion * 100) / 100 : 0;
      const payerAccomCgst18  = gstRegistered ? Math.round(accomCgst18 * proportion * 100) / 100 : 0;
      const payerCgst = payerAccomCgst5 + payerAccomCgst18;
      const payerSgst = payerCgst;
      const payerPlanCharges = totalPlanCharges > 0 ? Math.round(totalPlanCharges * proportion * 100) / 100 : 0;
      const billData = {
        billNo: isEstimate ? '' : (billNos[i] || ''),
        roomRate, nights,
        roomCharges: payerRoomCharges, subtotal: payerRoomCharges,
        discountAmount: 0, taxableValue: payerRoomCharges,
        cgstAmount: payerCgst, sgstAmount: payerSgst,
        accom5Total: payerAccom5Total, accom18Total: payerAccom18Total,
        accomCgst5: payerAccomCgst5, accomCgst18: payerAccomCgst18,
        totalAmount: amount || Math.round(splitBasis / payers.length),
        advancePaid: 0,
        balanceDue:  amount || Math.round(splitBasis / payers.length),
        roundOff: 0,
        paymentMethod: p.paymentMethod,
        btcDetails: p.paymentMethod === 'btc' ? { companyName: p.companyName, phone: p.phone } : {},
        bankTransferDetails: p.paymentMethod === 'banktransfer' ? { bankName: p.bankTransferBankName, utrId: p.bankTransferUtrId } : {},
        upiDetails: p.paymentMethod === 'upi' ? { transactionId: p.upiTransactionId, app: p.upiApp } : {},
        cardDetails: p.paymentMethod === 'card' ? { cardNo: p.cardNo, utrId: p.cardUtrId } : {},
        notes: '', restaurantTotal: 0, restaurantBills: [],
        planSeparate,
        splitFoodPlanTotal: payerPlanCharges,
        splitFoodPlanCode:  anyPlanCode,
      };
      const payerBooking = {
        ...booking,
        guestName:   p.label       || booking?.guestName || '',
        phone:       p.phone       || booking?.phone     || '',
        companyName: p.companyName || '',
        gstin:       p.gstin       || '',
      };
      return generateHotelBillHTML({ booking: payerBooking, room: printRoom, billData, printConfig, gstRegistered, isEstimate, isPaid: false, isSplit: true });
    });
    if (!perPageHtmls.length) return;
    const styleHtml = (() => {
      const doc = parser.parseFromString(perPageHtmls[0], 'text/html');
      return Array.from(doc.querySelectorAll('style')).map((s) => s.outerHTML).join('\n');
    })();
    const bodyPages = perPageHtmls.map((html) => {
      const doc = parser.parseFromString(html, 'text/html');
      return doc.body.innerHTML;
    });
    const combinedHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${isEstimate ? 'Estimate' : 'Tax Invoice'} — Split Bill</title>${styleHtml}<style>.split-page{page-break-after:always;break-after:page}.split-page:last-child{page-break-after:avoid;break-after:avoid}</style></head><body>${bodyPages.map((b) => `<div class="split-page">${b}</div>`).join('\n')}<script>window.onload=function(){setTimeout(window.print,350)}<\/script></body></html>`;
    const w = window.open('', '_blank', 'width=900,height=700');
    if (w) { w.document.write(combinedHtml); w.document.close(); w.focus(); }
  }

  async function handleConfirmRoomIsolation() {
    const activeGroups = groupIndices.filter((gi) => getGroupRooms(gi).length > 0);
    if (activeGroups.length < 2) {
      setError('Isolate at least one room into its own group before confirming.');
      return;
    }
    const groups = activeGroups.map((gi) => ({
      roomIds: getGroupRooms(gi).map((rp) => rp.roomId),
    }));
    setSaving(true);
    setError('');
    try {
      await hotelApi.isolateRooms({ bookingId: booking._id, groups });
      setDone(true);
      dispatch(openSnackbar({ open: true, message: `Rooms split into ${groups.length} independent billing units`, severity: 'success' }));
      dispatch(fetchRooms());
      setTimeout(() => { onApply && onApply({ mode: 'room' }); onClose(); }, 1200);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to isolate rooms');
    } finally {
      setSaving(false);
    }
  }

  function handleModeChange(_, v) {
    if (!v) return;
    setMode(v);
    setPayers(makePayers(2, booking));
    setError('');
  }

  // ─── Settlement ───────────────────────────────────────────────────────────
  async function handleApplySplit() {
    if (!balanced || splitBasis <= 0) return;
    setSaving(true);
    setError('');
    try {
      // Settling directly without ever opening the Final Bill preview must still carry real
      // bill numbers, not blanks — reuses any already drawn from a preview instead of redrawing.
      const billNos = await ensureSplitBillNos();
      const transactions = await hotelApi.splitSettleHotelBill({
        bookingId:    booking._id,
        roomId:       room._id,
        payers: payers.map((p, i) => ({
          guestName:     p.label,
          phone:         p.phone,
          companyName:   p.companyName,
          gstin:         p.gstin,
          amount:        parseFloat(p.amount) || 0,
          paymentMethod: p.paymentMethod,
          billNo:        billNos[i] || '',
          bankTransferDetails: p.paymentMethod === 'banktransfer' ? { bankName: p.bankTransferBankName, utrId: p.bankTransferUtrId } : {},
          upiDetails: p.paymentMethod === 'upi' ? { transactionId: p.upiTransactionId, app: p.upiApp } : {},
          cardDetails: p.paymentMethod === 'card' ? { cardNo: p.cardNo, utrId: p.cardUtrId } : {},
        })),
        // Shared billing data
        roomRate, nights, roomCharges,
        planCharges:   totalPlanCharges,
        subtotal:      roomCharges,
        discountAmount: 0,
        taxableValue:  roomCharges,
        cgstAmount,
        sgstAmount,
        accom5Total, accom18Total, accomCgst5, accomCgst18,
        otherServicesTotal,
        // Safe no-op here (checked 2026-08-21): this dialog has no Other Services show/hide
        // toggle at all — `otherServicesTotal` above is unconditionally included in `grandTotal`
        // and `showOtherServices` is never passed (defaults true), so the row this would ever
        // subtract for never gets hidden. Added only for consistency with HotelBilling.jsx/
        // ConsolidatedBillingReport.jsx/SettlementPending.jsx's reprint screens.
        otherServicesGrandTotalAdjustable: true,
        servicesCgst, servicesSgst,
        svc5Total: svc5sp, svc18Total: svc18sp,
        svcCgst5:  Math.round(svc5sp  * 0.025 * 100) / 100,
        svcCgst18: Math.round(svc18sp * 0.09  * 100) / 100,
        totalAmount:   finalTotal,
        advancePaid,
        arrivalDate:   booking.arrivalDate,
        departureDate: booking.departureDate,
        roomNumber:    room.roomNumber,
        roomCategory:  room.roomCategory?.name || '',
        notes: '',
      });

      setDone(true);
      dispatch(openSnackbar({ open: true, message: `Split bill created — ${transactions.length} bills generated`, severity: 'success' }));
      dispatch(fetchRooms());

      // Build one HTML per payer bill, then print all together in a single window
      // (each bill on its own A4 page with a page-break between them)
      const perPageHtmls = transactions.map((tx, i) => {
        const payer = payers[i] || {};
        const txProportion = roomCharges > 0 ? (Number(tx.roomCharges) || 0) / roomCharges : 1 / transactions.length;
        const billData = {
          billNo:         tx.billNo,
          roomRate,
          nights,
          roomCharges:    tx.roomCharges,
          subtotal:       tx.subtotal,
          discountAmount: 0,
          taxableValue:   tx.taxableValue,
          cgstAmount:     tx.cgstAmount,
          sgstAmount:     tx.sgstAmount,
          accom5Total:  Math.round(accom5Total  * txProportion * 100) / 100,
          accom18Total: Math.round(accom18Total * txProportion * 100) / 100,
          accomCgst5:   gstRegistered ? Math.round(accomCgst5  * txProportion * 100) / 100 : 0,
          accomCgst18:  gstRegistered ? Math.round(accomCgst18 * txProportion * 100) / 100 : 0,
          totalAmount:    tx.totalAmount,
          advancePaid:    0,
          balanceDue:     0,
          roundOff:       0,
          paymentMethod:  tx.paymentMethod,
          btcDetails:     tx.paymentMethod === 'btc' ? { companyName: payer.companyName, phone: payer.phone } : {},
          bankTransferDetails: tx.bankTransferDetails || {},
          upiDetails:     tx.upiDetails  || {},
          cardDetails:    tx.cardDetails || {},
          notes:          '',
          restaurantTotal: 0,
          restaurantBills: [],
          planSeparate,
          splitFoodPlanTotal: totalPlanCharges > 0 ? Math.round(totalPlanCharges * txProportion * 100) / 100 : 0,
          splitFoodPlanCode:  anyPlanCode,
        };
        const payerBooking = {
          ...booking,
          guestName:   payer.label       || booking.guestName,
          phone:       payer.phone       || booking.phone,
          companyName: payer.companyName || booking.companyName || '',
          gstin:       payer.gstin       || booking.gstin       || '',
        };
        const allRoomNumbers = hasLinkedRooms
          ? allRooms.map((r) => r.roomNumber).filter(Boolean).join(', ')
          : room?.roomNumber || '';
        const printRoom = { ...(room || {}), roomNumber: allRoomNumbers };
        return generateHotelBillHTML({
          booking:      payerBooking,
          room:         printRoom,
          billData,
          printConfig,
          gstRegistered,
          isEstimate:   false,
          isPaid:       tx.paymentMethod !== 'btc' && tx.paymentMethod !== 'hoadvance',
          isSplit:      true,
        });
      });

      // Extract <style> from first bill and <body> content from each, combine into one document
      const parser = new DOMParser();
      const styleHtml = (() => {
        const doc = parser.parseFromString(perPageHtmls[0], 'text/html');
        return Array.from(doc.querySelectorAll('style')).map((s) => s.outerHTML).join('\n');
      })();
      const bodyPages = perPageHtmls.map((html) => {
        const doc = parser.parseFromString(html, 'text/html');
        return doc.body.innerHTML;
      });

      const combinedHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Split Bill — Room ${room?.roomNumber}</title>
${styleHtml}
<style>
  .split-page { page-break-after: always; break-after: page; }
  .split-page:last-child { page-break-after: avoid; break-after: avoid; }
</style>
</head>
<body>
${bodyPages.map((b) => `<div class="split-page">${b}</div>`).join('\n')}
<script>window.onload = function(){ setTimeout(window.print, 350); }<\/script>
</body>
</html>`;

      const w = window.open('', '_blank', 'width=900,height=700');
      if (w) {
        w.document.write(combinedHtml);
        w.document.close();
        w.focus();
      }

      setTimeout(() => { onApply && onApply({ mode: 'billing', transactions }); }, 1000);
    } catch (err) {
      setError(err?.message || 'Failed to create split bills');
    } finally {
      setSaving(false);
    }
  }

  // ─── Shared balance indicator ─────────────────────────────────────────────
  function BalanceBar({ ok, remain, anyFilled }) {
    if (!anyFilled) return null;
    return (
      <Box sx={{
        p: 1.5, borderRadius: 2,
        bgcolor: ok ? alpha('#2e7d32', 0.07) : alpha('#e65100', 0.07),
        border: '1px solid',
        borderColor: ok ? alpha('#2e7d32', 0.25) : alpha('#e65100', 0.25),
      }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: ok ? '#2e7d32' : '#e65100' }}>
            {ok ? 'Fully allocated' : remain > 0 ? 'Remaining to assign' : 'Over-allocated'}
          </Typography>
          <Typography sx={{ fontSize: 13, fontWeight: 800, color: ok ? '#2e7d32' : '#e65100' }}>
            {ok ? '✓' : `₹${fmt(Math.abs(remain))}`}
          </Typography>
        </Stack>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 0.4 }}>
          <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>
            {balanceDue > 0 ? 'Balance due' : 'Total bill'}
          </Typography>
          <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary' }}>
            ₹{fmt(splitBasis)}
          </Typography>
        </Stack>
      </Box>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <CallSplitRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Split</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Room {room?.roomNumber} · {nights} night{nights !== 1 ? 's' : ''}
                  {finalTotal > 0 && ` · ₹${fmt(finalTotal)}`}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose} disabled={saving}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {/* ── Mode toggle ── */}
          <ToggleButtonGroup
            value={mode}
            exclusive
            onChange={handleModeChange}
            fullWidth
            size="small"
            sx={{ bgcolor: '#fff', borderRadius: 2, overflow: 'hidden', border: '1.5px solid', borderColor: 'divider' }}
          >
            <ToggleButton value="billing"
              sx={{
                flex: 1, py: 1.1, gap: 0.75,
                fontWeight: 700, fontSize: 12.5, textTransform: 'none', border: 'none',
                '&.Mui-selected': { bgcolor: alpha('#2e7d32', 0.1), color: '#2e7d32' },
              }}
            >
              <ContentCutRoundedIcon sx={{ fontSize: 17 }} />
              Split Billing Within Room
            </ToggleButton>
            <Divider orientation="vertical" flexItem />
            <ToggleButton value="room"
              sx={{
                flex: 1, py: 1.1, gap: 0.75,
                fontWeight: 700, fontSize: 12.5, textTransform: 'none', border: 'none',
                '&.Mui-selected': { bgcolor: alpha('#1565c0', 0.1), color: '#1565c0' },
              }}
            >
              <CallSplitRoundedIcon sx={{ fontSize: 17 }} />
              Split Bill Multiple Rooms
            </ToggleButton>
          </ToggleButtonGroup>

          {/* ── Food plan print toggle — shown only when plan charges exist ── */}
          {totalPlanCharges > 0 && (
            <Box sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: 'rgba(191,54,12,0.04)', border: '1px solid rgba(191,54,12,0.12)' }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap>
                <Stack direction="row" spacing={1} alignItems="center">
                  <RestaurantMenuRoundedIcon sx={{ fontSize: 15, color: '#bf360c' }} />
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#bf360c' }}>Food Plan</Typography>
                  <Chip label={`₹${fmt(totalPlanCharges)}`} size="small"
                    sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(191,54,12,0.1)', color: '#bf360c' }} />
                </Stack>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>Show separately on bill</Typography>
                  <Switch checked={planSeparate} onChange={(e) => setPlanSeparate(e.target.checked)} size="small" />
                </Stack>
              </Stack>
            </Box>
          )}

          {/* ── Bill Summary card (shared for both modes) ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
            <Box sx={{ px: 2, py: 1.1, bgcolor: alpha('#2e7d32', 0.06), borderBottom: '1px solid', borderColor: alpha('#2e7d32', 0.15) }}>
              <Typography sx={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.8, color: '#2e7d32', textTransform: 'uppercase' }}>
                Bill Summary
              </Typography>
            </Box>
            <Stack spacing={0.85} sx={{ px: 2, py: 1.5 }}>
              {roomBillRows.flatMap((r, i) => {
                const roomLabel = hasLinkedRooms ? `Room ${r.roomNumber} ` : 'Room Rent ';
                if (r.periods?.length) {
                  return r.periods.flatMap((p, pi) => {
                    const di = Number(p.discount) > 0 ? ` −${p.discount}%` : '';
                    if (p.planCharge > 0 && planSeparate) {
                      return [
                        <Stack key={`r-${i}-${pi}`} direction="row" justifyContent="space-between" alignItems="center">
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <BedRoundedIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                            <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{roomLabel}× {p.nights}N @ ₹{fmt(p.roomRate)}{di}</Typography>
                          </Stack>
                          <Typography sx={{ fontSize: 12, fontWeight: 600 }}>₹{fmt(p.roomCharges)}</Typography>
                        </Stack>,
                        <Stack key={`p-${i}-${pi}`} direction="row" justifyContent="space-between" alignItems="center" sx={{ pl: 2.5 }}>
                          <Typography sx={{ fontSize: 11.5, color: '#bf360c' }}>↳ {p.planCode} × {p.nights}N @ ₹{fmt(p.planCharge)} ({p.pax} pax)</Typography>
                          <Typography sx={{ fontSize: 12, fontWeight: 600 }}>₹{fmt(p.planCharges)}</Typography>
                        </Stack>,
                      ];
                    }
                    const planInfo = p.planCharge > 0 ? ` + ${p.planCode} (${p.pax} pax)` : '';
                    return [
                      <Stack key={`r-${i}-${pi}`} direction="row" justifyContent="space-between" alignItems="center">
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <BedRoundedIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                          <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{roomLabel}× {p.nights}N @ ₹{fmt(p.roomRate + p.planCharge)}{planInfo}{di}</Typography>
                        </Stack>
                        <Typography sx={{ fontSize: 12, fontWeight: 600 }}>₹{fmt(p.amount)}</Typography>
                      </Stack>,
                    ];
                  });
                }
                if (r.hasPlan && planSeparate) {
                  return [
                    <Stack key={`r-${i}`} direction="row" justifyContent="space-between" alignItems="center">
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <BedRoundedIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                        <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{roomLabel}× {r.nights}N @ ₹{fmt(r.rate)}</Typography>
                      </Stack>
                      <Typography sx={{ fontSize: 12, fontWeight: 600 }}>₹{fmt(r.roomCharges)}</Typography>
                    </Stack>,
                    <Stack key={`p-${i}`} direction="row" justifyContent="space-between" alignItems="center" sx={{ pl: 2.5 }}>
                      <Typography sx={{ fontSize: 11.5, color: '#bf360c' }}>↳ {r.planCode} × {r.nights}N @ ₹{fmt(r.planCharge)} ({r.pax} pax)</Typography>
                      <Typography sx={{ fontSize: 12, fontWeight: 600 }}>₹{fmt(r.planCharges)}</Typography>
                    </Stack>,
                  ];
                }
                const planInfo = r.hasPlan ? ` + ${r.planCode} (${r.pax} pax)` : '';
                return [
                  <Stack key={`r-${i}`} direction="row" justifyContent="space-between" alignItems="center">
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <BedRoundedIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                      <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>{roomLabel}× {r.nights}N @ ₹{fmt(r.rate + r.planCharge)}{planInfo}</Typography>
                    </Stack>
                    <Typography sx={{ fontSize: 12, fontWeight: 600 }}>₹{fmt(r.charges)}</Typography>
                  </Stack>,
                ];
              })}
              {gstRegistered && accomCgst5 > 0 && (
                <>
                  <SummaryRow label="CGST (2.5%)" value={`₹${fmt(accomCgst5)}`} indent />
                  <SummaryRow label="SGST (2.5%)" value={`₹${fmt(accomCgst5)}`} indent />
                </>
              )}
              {gstRegistered && accomCgst18 > 0 && (
                <>
                  <SummaryRow label="CGST (9%)" value={`₹${fmt(accomCgst18)}`} indent />
                  <SummaryRow label="SGST (9%)" value={`₹${fmt(accomCgst18)}`} indent />
                </>
              )}
              {otherServices.length > 0 && (
                <>
                  <Divider sx={{ my: 0.25 }} />
                  <Stack direction="row" spacing={0.75} alignItems="center">
                    <MiscellaneousServicesRoundedIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                    <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 600 }}>Other Services</Typography>
                  </Stack>
                  {otherServices.map((s, i) => (
                    <SummaryRow key={i} label={s.serviceName || s.description || 'Service'} value={`₹${fmt(Number(s.amount))}`} indent />
                  ))}
                  {gstRegistered && svc5sp > 0 && (
                    <>
                      <SummaryRow label="CGST @ 2.5% (5%)" value={`₹${fmt(Math.round(svc5sp * 0.025 * 100) / 100)}`} indent />
                      <SummaryRow label="SGST @ 2.5% (5%)" value={`₹${fmt(Math.round(svc5sp * 0.025 * 100) / 100)}`} indent />
                    </>
                  )}
                  {gstRegistered && svc18sp > 0 && (
                    <>
                      <SummaryRow label="CGST @ 9% (18%)" value={`₹${fmt(Math.round(svc18sp * 0.09 * 100) / 100)}`} indent />
                      <SummaryRow label="SGST @ 9% (18%)" value={`₹${fmt(Math.round(svc18sp * 0.09 * 100) / 100)}`} indent />
                    </>
                  )}
                </>
              )}
              <Divider sx={{ my: 0.25 }} />
              <SummaryRow label="Grand Total" value={`₹${fmt(finalTotal)}`} bold />
              {advancePaid > 0 && (
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography sx={{ fontSize: 12, color: 'text.secondary' }}>
                    Advance Paid{booking?.advancePaymentMethod ? ` (${booking.advancePaymentMethod.toUpperCase()})` : ''}
                  </Typography>
                  <Typography sx={{ fontSize: 12, fontWeight: 600, color: '#c62828' }}>− ₹{fmt(advancePaid)}</Typography>
                </Stack>
              )}
              <Box sx={{ mt: 0.5, p: 1.25, borderRadius: 1.5, bgcolor: alpha('#2e7d32', 0.07), border: '1px solid', borderColor: alpha('#2e7d32', 0.18) }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#2e7d32' }}>
                    {balanceDue > 0 ? 'Balance Due' : 'Total'}
                  </Typography>
                  <Typography sx={{ fontSize: 15, fontWeight: 800, color: '#2e7d32' }}>
                    ₹{fmt(splitBasis)}
                  </Typography>
                </Stack>
                <Typography sx={{ fontSize: 10.5, color: alpha('#2e7d32', 0.75), mt: 0.25 }}>
                  This amount will be split
                </Typography>
              </Box>
            </Stack>
          </Box>

          {/* ── Mode description ── */}
          {mode === 'billing' ? (
            <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: alpha('#2e7d32', 0.05), border: '1px solid', borderColor: alpha('#2e7d32', 0.18) }}>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <GroupRoundedIcon sx={{ fontSize: 18, color: '#2e7d32', flexShrink: 0 }} />
                <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.6 }}>
                  <strong style={{ color: '#2e7d32' }}>Split Billing Within Room</strong> — each payer gets their own bill with a separate bill number. Enter guest details and amounts below.
                </Typography>
              </Stack>
            </Box>
          ) : (
            <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: alpha('#1565c0', 0.05), border: '1px solid', borderColor: alpha('#1565c0', 0.18) }}>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <MeetingRoomRoundedIcon sx={{ fontSize: 18, color: '#1565c0', flexShrink: 0 }} />
                <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.6 }}>
                  <strong style={{ color: '#1565c0' }}>Split Bill Multiple Rooms</strong> — group linked rooms into separate bills. Each bill can cover one or more rooms. Enter guest info per bill group and apply.
                </Typography>
              </Stack>
            </Box>
          )}

          {/* ════════════════════════════════════════════════════════════════
              SPLIT BILLING PANEL
          ════════════════════════════════════════════════════════════════ */}
          {mode === 'billing' && (
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'text.secondary' }}>
                  {payers.length} bill{payers.length !== 1 ? 's' : ''} will be created
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={splitEqually}
                  disabled={splitBasis <= 0 || saving}
                  sx={{ fontSize: 11, fontWeight: 700, borderRadius: 1.5, textTransform: 'none', py: 0.4, px: 1.5 }}
                >
                  Split Equally
                </Button>
              </Stack>

              <Divider />

              {payers.map((p, idx) => (
                <Box key={idx} sx={{ bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                  {/* Payer header row */}
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 1.5, pb: 1 }}>
                    <Box sx={{ width: 30, height: 30, borderRadius: 2, flexShrink: 0, bgcolor: alpha('#2e7d32', 0.1), display: 'grid', placeItems: 'center' }}>
                      <PersonRoundedIcon sx={{ fontSize: 17, color: '#2e7d32' }} />
                    </Box>
                    <TextField
                      size="small"
                      value={p.label}
                      onChange={(e) => setPayerField(idx, 'label', e.target.value)}
                      placeholder="Guest name"
                      disabled={saving}
                      sx={{ flex: 1, '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }}
                    />
                    <TextField
                      size="small"
                      type="number"
                      value={p.amount}
                      onChange={(e) => handlePayerAmount(idx, e.target.value)}
                      placeholder="0.00"
                      disabled={saving}
                      InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                      sx={{ width: 130, '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }}
                    />
                    <IconButton
                      size="small"
                      onClick={() => removePayer(idx)}
                      disabled={payers.length <= 2 || saving}
                      sx={{ color: 'error.main', opacity: payers.length <= 2 ? 0.28 : 1, flexShrink: 0 }}
                    >
                      <RemoveRoundedIcon fontSize="small" />
                    </IconButton>
                  </Stack>

                  {/* Payment method row */}
                  <Stack direction="row" spacing={0.75} alignItems="center" sx={{ px: 1.5, pb: 1 }}>
                    <Typography sx={{ fontSize: 11, color: 'text.disabled', mr: 0.5, flexShrink: 0 }}>Pay via:</Typography>
                    {PAYMENT_METHODS.map((pm) => (
                      <Chip
                        key={pm.id}
                        label={pm.label}
                        size="small"
                        clickable
                        disabled={saving}
                        onClick={() => setPayerField(idx, 'paymentMethod', pm.id)}
                        sx={{
                          fontSize: 11, fontWeight: 700, height: 22,
                          bgcolor: p.paymentMethod === pm.id ? alpha('#2e7d32', 0.12) : 'grey.100',
                          color:   p.paymentMethod === pm.id ? '#2e7d32' : 'text.secondary',
                          border: '1px solid',
                          borderColor: p.paymentMethod === pm.id ? alpha('#2e7d32', 0.35) : 'transparent',
                        }}
                      />
                    ))}
                  </Stack>

                  {/* Payment reference details (2026-08-14) — same fields/required-vs-optional
                      convention as HotelBillingDialog: Bank Transfer required, UPI/Card optional. */}
                  {p.paymentMethod === 'banktransfer' && (
                    <Stack direction="row" spacing={1} sx={{ px: 1.5, pb: 1.25 }}>
                      <TextField size="small" fullWidth label="Bank Name *" value={p.bankTransferBankName}
                        onChange={(e) => setPayerField(idx, 'bankTransferBankName', e.target.value)}
                        error={!p.bankTransferBankName?.trim()} disabled={saving}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }} />
                      <TextField size="small" fullWidth label="UTR ID *" value={p.bankTransferUtrId}
                        onChange={(e) => setPayerField(idx, 'bankTransferUtrId', e.target.value)}
                        error={!p.bankTransferUtrId?.trim()} disabled={saving}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }} />
                    </Stack>
                  )}
                  {p.paymentMethod === 'upi' && (
                    <Stack direction="row" spacing={1} sx={{ px: 1.5, pb: 1.25 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'} value={p.upiTransactionId}
                        onChange={(e) => setPayerField(idx, 'upiTransactionId', e.target.value)} disabled={saving}
                        error={printConfig?.cardUpiDetailsMandatory && !p.upiTransactionId?.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }} />
                      <TextField size="small" fullWidth label="Payment App (optional)" value={p.upiApp}
                        onChange={(e) => setPayerField(idx, 'upiApp', e.target.value)} disabled={saving}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }} />
                    </Stack>
                  )}
                  {p.paymentMethod === 'card' && (
                    <Stack direction="row" spacing={1} sx={{ px: 1.5, pb: 1.25 }}>
                      <TextField size="small" fullWidth label={printConfig?.cardUpiDetailsMandatory ? 'Card No. *' : 'Card No. (optional)'} value={p.cardNo}
                        onChange={(e) => setPayerField(idx, 'cardNo', e.target.value)} disabled={saving}
                        error={printConfig?.cardUpiDetailsMandatory && !p.cardNo?.trim()}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }} />
                      <TextField size="small" fullWidth label="UTR ID (optional)" value={p.cardUtrId}
                        onChange={(e) => setPayerField(idx, 'cardUtrId', e.target.value)} disabled={saving}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fafafa', borderRadius: 2 } }} />
                    </Stack>
                  )}

                  {/* Company / additional guest info toggle */}
                  <Box
                    onClick={() => !saving && setPayerField(idx, 'showInfo', !p.showInfo)}
                    sx={{
                      px: 1.5, py: 0.75, cursor: saving ? 'default' : 'pointer',
                      bgcolor: p.showInfo ? alpha('#1565c0', 0.04) : 'grey.50',
                      borderTop: '1px solid', borderColor: 'divider',
                      '&:hover': { bgcolor: saving ? undefined : alpha('#1565c0', 0.06) },
                    }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <BusinessRoundedIcon sx={{ fontSize: 14, color: '#1565c0' }} />
                        <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#1565c0' }}>
                          {p.companyName ? p.companyName : 'Add Company / Guest Details'}
                        </Typography>
                        {(p.companyName || p.gstin) && (
                          <Chip label="Company Bill" size="small"
                            sx={{ height: 16, fontSize: 9.5, fontWeight: 700, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0' }} />
                        )}
                      </Stack>
                      {p.showInfo ? <ExpandLessRoundedIcon sx={{ fontSize: 16, color: '#1565c0' }} /> : <ExpandMoreRoundedIcon sx={{ fontSize: 16, color: '#1565c0' }} />}
                    </Stack>
                  </Box>

                  <Collapse in={p.showInfo}>
                    <Stack spacing={1.25} sx={{ p: 1.5, pt: 1, bgcolor: alpha('#1565c0', 0.02) }}>
                      {/* Row 1: Phone | Email */}
                      <Stack direction="row" spacing={1}>
                        <Stack spacing={0.5} sx={{ flex: 1 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone No.</Typography>
                          <TextField
                            size="small" fullWidth
                            value={p.phone}
                            onChange={(e) => setPayerField(idx, 'phone', e.target.value)}
                            placeholder="Phone number"
                            disabled={saving}
                            InputProps={{ startAdornment: <InputAdornment position="start"><PhoneRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                          />
                        </Stack>
                        <Stack spacing={0.5} sx={{ flex: 1 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Email</Typography>
                          <TextField
                            size="small" fullWidth
                            value={p.email || ''}
                            onChange={(e) => setPayerField(idx, 'email', e.target.value)}
                            placeholder="Email address"
                            disabled={saving}
                            InputProps={{ startAdornment: <InputAdornment position="start"><EmailRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                          />
                        </Stack>
                      </Stack>
                      {/* Row 2: Address (full width) */}
                      <Stack spacing={0.5}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Address</Typography>
                        <TextField
                          size="small" fullWidth
                          value={p.address || ''}
                          onChange={(e) => setPayerField(idx, 'address', e.target.value)}
                          placeholder="Guest / company address"
                          disabled={saving}
                          InputProps={{ startAdornment: <InputAdornment position="start"><LocationOnRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                          sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                        />
                      </Stack>
                      {/* Row 3: Company Name | GSTIN */}
                      <Stack direction="row" spacing={1}>
                        <Stack spacing={0.5} sx={{ flex: 1 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company Name</Typography>
                          <TextField
                            size="small" fullWidth
                            value={p.companyName}
                            onChange={(e) => setPayerField(idx, 'companyName', e.target.value)}
                            placeholder="Company name"
                            disabled={saving}
                            InputProps={{ startAdornment: <InputAdornment position="start"><BusinessRoundedIcon sx={{ fontSize: 16 }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                          />
                        </Stack>
                        <Stack spacing={0.5} sx={{ flex: 1 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>GSTIN / UIN</Typography>
                          <TextField
                            size="small" fullWidth
                            value={p.gstin}
                            onChange={(e) => setPayerField(idx, 'gstin', e.target.value.toUpperCase())}
                            placeholder="GSTIN (optional)"
                            disabled={saving}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                          />
                        </Stack>
                      </Stack>
                    </Stack>
                  </Collapse>
                </Box>
              ))}

              <Button
                size="small"
                startIcon={<AddRoundedIcon />}
                onClick={addPayer}
                disabled={saving}
                variant="outlined"
                sx={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 700, borderRadius: 2, textTransform: 'none', borderStyle: 'dashed' }}
              >
                Add Payer
              </Button>

              <BalanceBar ok={balanced} remain={remaining} anyFilled={payers.some((p) => p.amount !== '')} />

              {/* Print Before Payment */}
              <Box sx={{ p: 1.75, borderRadius: 2, bgcolor: alpha('#00695c', 0.05), border: '1px solid', borderColor: alpha('#00695c', 0.2) }}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
                  <LocalPrintshopRoundedIcon sx={{ fontSize: 16, color: '#00695c' }} />
                  <Typography sx={{ fontSize: 12, fontWeight: 700, color: '#00695c' }}>Print Before Payment</Typography>
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small" fullWidth variant="outlined"
                    startIcon={<ReceiptRoundedIcon />}
                    onClick={() => handlePrintSplitPreview(true)}
                    sx={{ fontSize: 11.5, fontWeight: 700, borderRadius: 2, textTransform: 'none',
                      borderColor: alpha('#00695c', 0.4), color: '#00695c',
                      '&:hover': { borderColor: '#00695c', bgcolor: alpha('#00695c', 0.05) } }}>
                    Estimate Bill{payers.length > 1 ? 's' : ''}
                  </Button>
                  <Button
                    size="small" fullWidth variant="outlined"
                    startIcon={<LocalPrintshopRoundedIcon />}
                    onClick={() => handlePrintSplitPreview(false)}
                    sx={{ fontSize: 11.5, fontWeight: 700, borderRadius: 2, textTransform: 'none',
                      borderColor: alpha('#00695c', 0.4), color: '#00695c',
                      '&:hover': { borderColor: '#00695c', bgcolor: alpha('#00695c', 0.05) } }}>
                    Final Bill{payers.length > 1 ? 's' : ''}
                  </Button>
                </Stack>
              </Box>

              {error && <Alert severity="error" sx={{ borderRadius: 2 }}>{error}</Alert>}
              {done && (
                <Alert severity="success" icon={<CheckCircleRoundedIcon />} sx={{ borderRadius: 2 }}>
                  {payers.length} separate bills created and sent to print.
                </Alert>
              )}
            </Stack>
          )}

          {/* ════════════════════════════════════════════════════════════════
              ORDER SPLIT BY ROOM PANEL
          ════════════════════════════════════════════════════════════════ */}
          {mode === 'room' && (
            <Stack spacing={2}>
              {roomPayers.length <= 1 ? (
                <Box sx={{ p: 3.5, borderRadius: 2.5, bgcolor: '#fff', border: '1.5px dashed', borderColor: alpha('#1565c0', 0.3), textAlign: 'center' }}>
                  <Box sx={{ width: 52, height: 52, borderRadius: 3, bgcolor: alpha('#1565c0', 0.08), display: 'grid', placeItems: 'center', mx: 'auto', mb: 1.5 }}>
                    <MeetingRoomRoundedIcon sx={{ fontSize: 28, color: '#1565c0' }} />
                  </Box>
                  <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: 'text.primary', mb: 0.6 }}>No linked rooms</Typography>
                  <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.7, maxWidth: 320, mx: 'auto' }}>
                    To create per-room bills, first add linked rooms via <strong>Add / Link Room</strong>, then come back here.
                  </Typography>
                </Box>
              ) : (
                <Stack spacing={2.5}>
                  {/* ── Room Assignment Grid ── */}
                  <Box>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }}>
                      <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'text.secondary' }}>
                        {roomPayers.length} room{roomPayers.length !== 1 ? 's' : ''} → {numGroups} bill{numGroups !== 1 ? 's' : ''}
                      </Typography>
                      <Typography sx={{ fontSize: 11, color: 'text.disabled' }}>Click a bill badge to reassign · Isolate = own bill</Typography>
                    </Stack>
                    <Stack spacing={0.85}>
                      {roomPayers.map((rp) => {
                        const currentGi = roomGroupMap[rp.roomId] ?? 0;
                        const gc        = GROUP_COLORS[currentGi] || '#1565c0';
                        const aloneInGroup = getGroupRooms(currentGi).length === 1;
                        return (
                          <Box key={rp.roomId} sx={{ p: 1.25, borderRadius: 2, border: `2px solid ${alpha(gc, 0.3)}`, bgcolor: alpha(gc, 0.03), display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Box sx={{ width: 34, height: 34, borderRadius: 1.5, bgcolor: alpha(gc, 0.12), display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                              <MeetingRoomRoundedIcon sx={{ fontSize: 17, color: gc }} />
                            </Box>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Stack direction="row" spacing={0.75} alignItems="center">
                                <Typography sx={{ fontSize: 13, fontWeight: 800 }}>Room {rp.roomNumber}</Typography>
                                {rp._isPrimary && <Chip label="Primary" size="small" sx={{ height: 15, fontSize: 8.5, fontWeight: 700, bgcolor: alpha(gc, 0.12), color: gc }} />}
                              </Stack>
                              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>₹{fmt(rp.rate)} × {nights}N = ₹{fmt(rp.rate * nights)}</Typography>
                            </Box>
                            <Stack direction="row" spacing={0.5} alignItems="center" flexShrink={0} flexWrap="wrap">
                              {groupIndices.map((gi) => (
                                <Chip key={gi} label={`B${gi + 1}`} size="small" clickable
                                  onClick={() => !saving && moveRoomToGroup(rp.roomId, gi)}
                                  sx={{
                                    height: 22, fontSize: 10.5, fontWeight: 700,
                                    bgcolor: currentGi === gi ? GROUP_COLORS[gi] || gc : alpha(GROUP_COLORS[gi] || '#94a3b8', 0.1),
                                    color: currentGi === gi ? '#fff' : GROUP_COLORS[gi] || '#64748b',
                                    border: `1.5px solid ${currentGi === gi ? (GROUP_COLORS[gi] || gc) : 'transparent'}`,
                                    cursor: saving ? 'default' : 'pointer',
                                  }}
                                />
                              ))}
                              {numGroups < roomPayers.length && (
                                <Chip label="Isolate" size="small" clickable
                                  onClick={() => !saving && !aloneInGroup && isolateRoom(rp.roomId)}
                                  disabled={saving || aloneInGroup}
                                  sx={{
                                    height: 22, fontSize: 10, fontWeight: 700,
                                    bgcolor: aloneInGroup ? 'grey.100' : '#fff3e0',
                                    color: aloneInGroup ? 'text.disabled' : '#e65100',
                                    border: `1.5px dashed ${aloneInGroup ? 'transparent' : '#e65100'}`,
                                  }}
                                />
                              )}
                            </Stack>
                          </Box>
                        );
                      })}
                    </Stack>
                  </Box>

                  <Divider />

                  {/* ── Bill Group Summary Cards (read-only — billing happens via Make Bill after isolation) ── */}
                  <Stack spacing={1.5}>
                  {groupIndices.map((gi) => {
                    const gRooms  = getGroupRooms(gi);
                    const billing = getGroupBilling(gi);
                    const gc      = GROUP_COLORS[gi] || '#1565c0';
                    return (
                      <Box key={gi} sx={{ bgcolor: '#fff', borderRadius: 2.5, border: `1.5px solid ${alpha(gc, 0.3)}`, overflow: 'hidden' }}>

                        {/* Bill header */}
                        <Box sx={{ px: 1.75, py: 1, bgcolor: alpha(gc, 0.06), borderBottom: '1px solid', borderColor: alpha(gc, 0.12) }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Stack direction="row" spacing={1} alignItems="center">
                              <ReceiptRoundedIcon sx={{ fontSize: 16, color: gc }} />
                              <Typography sx={{ fontSize: 13, fontWeight: 800, color: gc }}>Bill {gi + 1}</Typography>
                              <Chip
                                label={gRooms.length === 0 ? 'No rooms assigned' : gRooms.map((r) => `Rm ${r.roomNumber}`).join(', ')}
                                size="small"
                                sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha(gc, 0.1), color: gc }}
                              />
                            </Stack>
                            {numGroups > 1 && (
                              <IconButton
                                size="small"
                                onClick={() => removeGroup(gi)}
                                disabled={saving}
                                title="Merge this group back into Bill 1"
                                sx={{ color: 'error.main', p: 0.25, '&:hover': { bgcolor: alpha('#c62828', 0.08) } }}
                              >
                                <CloseRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            )}
                          </Stack>
                        </Box>

                        {/* Rooms list */}
                        {gRooms.length === 0 ? (
                          <Box sx={{ px: 1.75, py: 1.25, bgcolor: 'grey.50' }}>
                            <Typography sx={{ fontSize: 11.5, color: 'text.disabled', fontStyle: 'italic' }}>
                              No rooms — use Isolate or B# buttons above
                            </Typography>
                          </Box>
                        ) : (
                          <Box sx={{ px: 1.75, py: 1 }}>
                            <Stack spacing={0.5}>
                              {gRooms.map((rp) => (
                                <Stack key={rp.roomId} direction="row" justifyContent="space-between" alignItems="center">
                                  <Stack direction="row" spacing={0.75} alignItems="center">
                                    <MeetingRoomRoundedIcon sx={{ fontSize: 13, color: gc }} />
                                    <Typography sx={{ fontSize: 12, fontWeight: 600 }}>Room {rp.roomNumber}</Typography>
                                    {rp._isPrimary && <Chip label="Primary" size="small" sx={{ height: 14, fontSize: 9, fontWeight: 700, bgcolor: alpha(gc, 0.1), color: gc }} />}
                                  </Stack>
                                  <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>₹{fmt(rp.rate)} × {nights}N = ₹{fmt(rp.rate * nights)}</Typography>
                                </Stack>
                              ))}
                            </Stack>
                          </Box>
                        )}

                        {/* Billing total (estimate) */}
                        {gRooms.length > 0 && (
                          <Box sx={{ px: 1.75, py: 0.85, bgcolor: alpha(gc, 0.04), borderTop: `1px solid ${alpha(gc, 0.12)}` }}>
                            <Stack direction="row" justifyContent="space-between">
                              <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Estimated Bill</Typography>
                              <Typography sx={{ fontSize: 12, fontWeight: 800, color: gc }}>₹{fmt(billing.total)}</Typography>
                            </Stack>
                            {gstRegistered && billing.cgst > 0 && (
                              <Typography sx={{ fontSize: 10.5, color: 'text.secondary' }}>incl. GST ₹{fmt(billing.cgst * 2)}</Typography>
                            )}
                          </Box>
                        )}
                      </Box>
                    );
                  })}
                  </Stack>

                  <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha('#1565c0', 0.04), border: '1px solid', borderColor: alpha('#1565c0', 0.15) }}>
                    <Typography sx={{ fontSize: 11.5, color: '#1565c0', lineHeight: 1.7 }}>
                      After confirming, each bill group becomes an independent booking. Go to the dashboard and click <strong>Make Bill</strong> on each room to settle individually.
                    </Typography>
                  </Box>

                  {error && <Alert severity="error" sx={{ borderRadius: 2 }}>{error}</Alert>}
                  {done && (
                    <Alert severity="success" icon={<CheckCircleRoundedIcon />} sx={{ borderRadius: 2 }}>
                      Rooms isolated into {groupIndices.filter((gi) => getGroupRooms(gi).length > 0).length} independent billing units.
                    </Alert>
                  )}
                </Stack>
              )}
            </Stack>
          )}

        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" justifyContent="flex-end" spacing={1.5} sx={{ width: '100%', flexWrap: 'wrap' }}>
          <Button color="secondary" onClick={onClose} disabled={saving} sx={{ borderRadius: 2 }}>Cancel</Button>
          {mode === 'billing' ? (
            <Button
              variant="contained"
              disabled={!balanced || splitBasis <= 0 || !paymentDetailsValid || saving || done}
              onClick={handleApplySplit}
              sx={{
                borderRadius: 2, px: 3,
                background: 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {saving ? 'Creating Bills…' : done ? 'Bills Created ✓' : `Apply Split & Make Bill (${payers.length} bills)`}
            </Button>
          ) : (
            <Button
              variant="contained"
              disabled={saving || done || groupIndices.filter((gi) => getGroupRooms(gi).length > 0).length < 2}
              onClick={handleConfirmRoomIsolation}
              sx={{
                borderRadius: 2, px: 3,
                background: 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {saving ? 'Isolating Rooms…' : done ? 'Rooms Isolated ✓'
                : `Confirm Isolation (${groupIndices.filter((gi) => getGroupRooms(gi).length > 0).length} groups)`}
            </Button>
          )}
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
