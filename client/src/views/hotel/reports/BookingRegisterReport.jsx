import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchHotelTransactions } from '../../../store/slices/hotel';
import { gstRateEachSide } from '../../../utils/hotelGst';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';
import EditLogDialog from '../../../ui-component/EditLogDialog';

import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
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
import HotelRoomBookingDialog from '../transactions/HotelRoomBookingDialog';

const HEADER_GRADIENT = 'linear-gradient(135deg, #263238 0%, #37474f 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function money(n) {
  return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// How many nights of a period (starting fromDateStr, totalNights long) have actually elapsed as
// of asOfStr — clamped to [0, totalNights]. Used to cap an in-house (checkedIn, unbilled)
// booking's accrued Room/Plan Sales to nights that have really happened, same principle as
// DayEndReport.jsx's own accrualEntries (brain.md §35.1) — a period covering future nights that
// haven't occurred yet shouldn't show as sold/accrued revenue. `asOfStr` is the register's own
// reference date (see `cutoffDate` below) — NOT necessarily real "today" (fixed 2026-08-05, §35.5
// — using real "today" here made Booking Register drift from whatever date Day End Report was
// actually being compared against).
function elapsedNights(fromDateStr, totalNights, asOfStr) {
  if (!fromDateStr) return totalNights;
  const from  = new Date(`${fromDateStr}T00:00:00`);
  const asOf  = new Date(`${asOfStr}T00:00:00`);
  const daysSinceStart = Math.floor((asOf - from) / 86400000) + 1;
  return Math.max(0, Math.min(totalNights, daysSinceStart));
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',    header: '#',              align: 'center', width: 5  },
  { key: 'date',   header: 'Date',           align: 'center', width: 12 },
  { key: 'order',  header: 'Order No.',      align: 'left',   width: 16 },
  { key: 'room',   header: 'Room No.',       align: 'center', width: 12 },
  { key: 'arr',    header: 'Arrival',        align: 'center', width: 12 },
  { key: 'dep',    header: 'Departure',      align: 'center', width: 12 },
  { key: 'party',  header: 'Party Name',     align: 'left',   width: 18 },
  { key: 'ota',    header: 'OTA',            align: 'left',   width: 12 },
  { key: 'grp',    header: 'Stock Group',    align: 'left',   width: 14 },
  { key: 'item',   header: 'Name of Item',   align: 'left',   width: 18 },
  { key: 'sales',  header: 'Sales',          align: 'left',   width: 18 },
  { key: 'qty',    header: 'Qty.',           align: 'center', width: 7  },
  { key: 'rate',   header: 'Rate',           align: 'right',  width: 11 },
  { key: 'amount', header: 'Amount',         align: 'right',  width: 12 },
  { key: 'der',    header: 'Day End Rate',   align: 'right',  width: 13 },
  { key: 'deg',    header: 'Day End GST',    align: 'right',  width: 13 },
];


export default function BookingRegisterReport() {
  const dispatch    = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const rawTx       = useSelector((s) => s.hotel.transactions);
  const loading     = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  const today = useMemo(() => toLocalDateStr(new Date()), []);

  // Incoming drill-down filters (2026-08-24, Day End Report's "Room Sales" click) — read once on
  // mount, same URLSearchParams(location.search) convention BanquetInvoice.jsx already uses for
  // its own ?reservation= param. A lazy useState initializer (not useEffect) so this only seeds
  // the filters' STARTING value — the user's own subsequent edits to these controls are never
  // overridden, and a plain direct visit to this report (no query string) behaves exactly as
  // before, defaulting to the same empty strings.
  const location = useLocation();
  const initialFilters = useMemo(() => {
    const p = new URLSearchParams(location.search);
    return {
      itemFilter:    p.get('itemFilter')    || '',
      arrivalDate:   p.get('arrivalDate')   || '',
      arrivalUpTo:   p.get('arrivalUpTo')   || '',
      // paymentFilter (2026-10-29, Day End Report's Suspense drill-down) — same seed-once-on-mount
      // convention as the three filters above, lets a Suspense link land pre-filtered to "Bill
      // Pending" (paymentFilter==='pending') rows only, matching what Suspense itself counted.
      paymentFilter: p.get('paymentFilter') || '',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Still fetched unfiltered — the reservation/noShow exclusion happens client-side below,
    // since other consumers of state.hotel.bookings (Future Booking Report, etc.) need the full set.
    dispatch(fetchBookings({}));
    // For checked-out bookings — Room/Plan Sales must come from the REAL settled bill (see ROWS
    // below), not the pre-settlement ratePeriods projection, so this register matches Day End
    // Report's own figures (brain.md §35.4).
    dispatch(fetchHotelTransactions({}));
  }, [dispatch]);

  const [itemFilter, setItemFilter]         = useState(initialFilters.itemFilter);
  const [arrivalDate, setArrivalDate]       = useState(initialFilters.arrivalDate);
  const [arrivalUpTo, setArrivalUpTo]       = useState(initialFilters.arrivalUpTo);
  const [departureDate, setDepartureDate]   = useState('');
  const [partySearch, setPartySearch]       = useState('');
  // OTA filter (2026-09-28, agent.md) — the OTA column added 2026-09-27 had no matching filter,
  // same search-box pattern as Party Name above, matching against the same r.ota field the
  // column already displays.
  const [otaSearch, setOtaSearch]           = useState('');
  const [paymentFilter, setPaymentFilter]   = useState(initialFilters.paymentFilter);
  // Auto-open the filter panel when arriving via a drill-down link (2026-08-24) so the applied
  // itemFilter/arrivalDate/arrivalUpTo are visible, not silently narrowing the list with no
  // indication why — otherwise unchanged, still collapsed by default on a plain direct visit.
  const [filtersOpen, setFiltersOpen]       = useState(() => Boolean(initialFilters.itemFilter || initialFilters.arrivalDate || initialFilters.arrivalUpTo || initialFilters.paymentFilter));
  const [page, setPage]                     = useState(0);
  const [rpp, setRpp]                       = useState(50);

  const [editOpen, setEditOpen]             = useState(false);
  const [editBookingRaw, setEditBookingRaw] = useState(null);
  const [logOpen, setLogOpen]               = useState(false);
  const [logBooking, setLogBooking]         = useState(null);

  // The register's own "as of" reference date — reuses the Arrival Date/Arrival Up To filter when
  // set (falls back to real "today" only when no date filter is applied). Only drives the
  // `elapsedNights` accrual cap for still-open (checkedIn) stays below (§35.5) — it does NOT gate
  // which bookings are visible (§35.6 reverted that part; see the ROWS comment below for why).
  const cutoffDate = arrivalUpTo || arrivalDate || today;

  // ── Flatten every booking into one row per revenue line item (Room Sales / Plan Sales / Extra
  //    Bed Sales), per the reference "Room Booking Register" format.
  //    Extra Bed Sales (2026-09-21, agent.md, client request) — added as its own line, but only in
  //    the two branches where the source data supports it cleanly: the still-checked-in/uncapped
  //    ratePeriods projection (real per-period extraBedAmount, a pure addition — this branch never
  //    included extra bed in Room Sales at all before) and the single-tx settled branch (netted out
  //    of roomOnly, which already had it folded in, so the three lines' total is unchanged).
  //    Deliberately NOT added to the merged-bill-snapshot or multi-room/varied-period proration
  //    branches below — those only have ONE flat tx-level extraBedAmount to work with (see
  //    hotelBillingController.js's primaryExtraBedPeriod comment: it's the FIRST enabled period
  //    only, never a true multi-period sum), and guessing how to split that one figure across
  //    multiple rooms/periods would be exactly the kind of fabrication agent.md §8 warns against —
  //    those branches keep showing Room Sales blended with extra bed, same as before.
  //
  //    status: 'reservation' and 'noShow' bookings are excluded (fixed 2026-08-05) — neither has
  //    ever had a room actually assigned/checked in (markNoShow/cancelReservation server-side both
  //    only apply to status: 'reservation', releasing any held room back to vacant), so their
  //    projected ratePeriods revenue doesn't belong in a register of real, room-assigned stays.
  //    They already have dedicated views — Future Booking Report and No Show Report — a booking
  //    now only enters Booking Register once check-in ("Assign") actually happens.
  //
  //    TWO DATA SOURCES (fixed 2026-08-05, brain.md §35.4, §35.5, then reverted/rebalanced §35.6 —
  //    see §35.6 for why full Day End Report parity was abandoned in favor of comprehensiveness):
  //    - `checkedIn` (occupied, not yet billed) → projected from `ratePeriods`, capped to nights
  //      that have elapsed AS OF `cutoffDate` (`elapsedNights`) — a not-yet-billed stay shouldn't
  //      show revenue for nights that haven't happened yet relative to the date being queried, same
  //      accrual principle as DayEndReport.jsx's own accrualEntries (§35.1). This cap stayed after
  //      §35.6 — it only affects amounts for a still-open stay, never hides a row.
  //    - `checkedOut` WITH a settled `HotelTransaction` → the REAL billed roomCharges/planCharges,
  //      not the pre-settlement projection (which can differ — discounts, split/merge proration,
  //      manual adjustments at checkout aren't reflected in `ratePeriods`). Shown regardless of the
  //      bill's own paidAt date (§35.6 — §35.5 had gated this to `paidAt <= cutoffDate` for exact
  //      Day End Report parity, but that made a booking vanish from its own stay dates whenever it
  //      was billed on a different day, breaking the register's real purpose: filtering by a date
  //      should show every booking whose STAY covers it, using the most accurate data available).
  //    - `checkedOut` with NO settlement record AT ALL, ever (rare — legacy/edge-case data) falls
  //      back to the `ratePeriods` projection, uncapped (the stay has already fully happened, and
  //      there's no real bill to prefer over it).
  //    - `cancelled` bookings (still shown, unchanged — see 2026-08-05 note above) also use the
  //      uncapped `ratePeriods` projection; they're never `checkedIn` so the cap never applies. ──
  const ROWS = useMemo(() => {
    const out = [];
    const validTx = rawTx.filter((t) => t.status !== 'void');

    rawBookings.forEach((b) => {
      // 'cancelled' excluded alongside 'reservation'/'noShow' (fixed 2026-08-21) — every cancelled
      // booking visible here was, by construction, never checked in: cancelReservation
      // (hotelMasterController.js) only allows cancelling a still-'reservation' booking, and the
      // other cancel path (cancelBookingRooms) sets active:false, which getBookings already filters
      // out before this report ever sees it. So a cancelled booking's ratePeriods was only ever a
      // quoted rate, never a real room-assigned stay — same reasoning as the reservation/noShow
      // exclusion above. Previously still shown (uncapped ratePeriods projection), inflating Room
      // Sales here above Day End Report's by exactly that cancelled booking's rate — found via a
      // live Sinclairs mismatch (Booking Register 39,259.73 vs Day End 35,349.73, off by the
      // cancelled booking's ₹3,910/night rate).
      if (b.status === 'reservation' || b.status === 'noShow' || b.status === 'cancelled') return;
      // Manual internal-reconciliation backfill rows (2026-09-09 Sinclairs 3-Aug-2026 Day End
      // Report paper-tally match, see session notes) are tagged MANUAL-BACKFILL-* on
      // bookingNo/resId and "MANUAL BACKFILL..." on guestName/companyName — they exist ONLY to
      // make Day End Report's own Day/Month/Year figures reconcile (explicitly NOT real stays,
      // never went through real booking/invoice numbering) and must never surface in this
      // register, which lists real room-assigned stays (agent.md §8 — a feature/record that
      // doesn't apply to this report must be absent, not shown).
      const isManualBackfillTag = (v) => typeof v === 'string' && (v.toUpperCase().includes('MANUAL-BACKFILL') || v.toUpperCase().includes('MANUAL BACKFILL'));
      if (isManualBackfillTag(b.bookingNo) || isManualBackfillTag(b.resId) || isManualBackfillTag(b.guestName) || isManualBackfillTag(b.companyName)) return;
      const date    = b.bookingDate   ? String(b.bookingDate).slice(0, 10)   : '';
      const arrival = b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : '';
      const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : '';
      // Real, persisted, per-tenant sequential reference (server-generated at booking creation —
      // see nextBookingNo() in hotelMasterController.js), not a client-computed one (rejected —
      // not stable across additions/deletions, wrong for a register/audit report). resId (an
      // external reservation code, e.g. bulk-imported or channel-manager) still takes priority
      // when present. `_id` is the last-resort fallback for bookings created before bookingNo
      // existed (agent.md §8 — absent, not backfilled).
      const orderNo = b.resId || b.bookingNo || b._id;
      const party   = b.companyName || b.bookedVia || b.guestName || '—';
      // OTA / Booked Via (2026-09-27) — its own column, separate from Party Name above (which
      // already falls back to bookedVia only when companyName is blank, so this stays independent
      // and always shows the actual booking source regardless of what Party Name is showing).
      const ota = b.bookedVia || '—';
      const allRoomNumbers = [b.room, ...(b.linkedRooms || [])].filter(Boolean).map((r) => r.roomNumber).filter(Boolean);

      const base = { bookingId: b._id, date, arrival, departure, orderNo, party, ota, raw: b };

      // lineArrival/lineDeparture let a rate-period line report ITS OWN fromDate/toDate
      // (agent.md §20.15 — periods are date-contiguous, so a multi-period booking's later
      // periods have a real arrival/departure different from the booking's overall
      // arrivalDate/departureDate). Falls back to the booking-level dates when the period
      // doesn't carry its own (older bookings / single-period bookings) so the Arrival/
      // Departure date filters actually match what each line represents, not just the
      // booking as a whole.
      //
      // dayEndRate/dayEndGst are passed in explicitly rather than derived from `rate`/`amount` —
      // ALWAYS a single night's figure (fixed 2026-08-05, uniformly across every source as of
      // §35.7): a booking's rate is constant per night within a period/bill, so "the amount for one
      // specific Arrival Date" is always that one night's share, never the whole period/bill total.
      // This used to be special-cased to the FULL settled amount for `checkedOut` rows (§35.4/§35.6
      // reasoning: "Day End Report lumps a whole stay's revenue onto the checkout date, so match
      // that") — reverted in §35.7 once Day End Report itself stopped doing that (§35.1's follow-up
      // fix spreads settled revenue across the actual occupied nights too now), so both reports
      // agree on a genuinely per-night basis instead of Booking Register chasing Day End's old,
      // now-superseded lump-sum behavior.
      const pushLine = (roomNumber, stockGroup, gstSidePct, qty, rate, amount, dayEndRate, lineArrival, lineDeparture) => {
        if (amount <= 0) return;
        const arrival   = lineArrival   || base.arrival;
        const departure = lineDeparture || base.departure;
        // Day End GST — derived here from gstSidePct/dayEndRate, NOT passed in by each call site
        // (fixed 2026-08-19, tester report: a "ROOM SALES @ 5%" row on a ₹5,000 rate showed
        // Day End GST = 125.00, i.e. 2.5%, not the 5% its own label claims). Root cause: every call
        // site below was passing `dayEndRate * (gstSidePct / 100)` — gstSidePct is the EACH-SIDE
        // rate (2.5 or 9, from gstRateEachSide), so that formula silently computed just CGST alone,
        // half of the row's real total GST. `itemName` right above already correctly doubles it
        // (`gstSidePct * 2`) for the label — deriving dayEndGst the same way here, once, removes the
        // chance of the two ever disagreeing again.
        const dayEndGst = dayEndRate * (gstSidePct * 2 / 100);
        // coverageEnd — used ONLY by the Arrival Date filter below, kept separate from `departure`
        // (still the real checkout date shown in the Departure column / matched by the Departure
        // Date filter). A same-day walk-in (arrival === departure, e.g. HotelMergeBillDialog/
        // HotelBillingDialog same-day settle) can still carry a real billed night (qty >= 1
        // whenever pushLine actually reaches here — every call site gates `amount`/`nights` to > 0
        // first) — found 2026-08-19 while investigating a Booking Register vs Day End Report
        // mismatch (brain.md §92.2): the accrual engines (DayEndReport.jsx/ManagerReport.jsx) count
        // such a row as one real night starting at `arrival` regardless of what `departure` says,
        // but this report's own `departure > arrivalDate` coverage check (§37's half-open-interval
        // fix) silently dropped it, since arrival === departure there. Falling back to arrival+1
        // day whenever the stored departure isn't strictly after arrival restores that one night's
        // coverage without touching the half-open-interval logic for genuine multi-night stays.
        let coverageEnd = departure;
        if (arrival && (!coverageEnd || coverageEnd <= arrival)) {
          const d = new Date(`${arrival}T00:00:00`);
          d.setDate(d.getDate() + 1);
          coverageEnd = toLocalDateStr(d);
        }
        out.push({
          ...base,
          arrival, departure, coverageEnd,
          id: `${b._id}-${out.length}`,
          roomNumber: roomNumber || '—',
          stockGroup,
          itemName: `${stockGroup} @ ${gstSidePct * 2}%`,
          qty, rate, amount,
          dayEndRate, dayEndGst,
        });
      };

      // ── Settled source: a checkedOut booking with a real bill on record ──
      if (b.status === 'checkedOut') {
        // Every real settlement for this booking — shown regardless of its own paidAt date
        // (reverted 2026-08-05, §35.6). §35.5 had gated this to `paidAt <= cutoffDate` to force
        // exact parity with Day End Report's cash-basis bucketing, but that made a booking vanish
        // from Booking Register entirely whenever it arrived on the filtered date but wasn't
        // actually billed until later — breaking the register's own, more fundamental purpose: a
        // comprehensive log where filtering by a date shows EVERY booking whose stay covers it.
        // Still uses the real settled amount (not the stale ratePeriods projection) — accuracy is
        // kept, only the "must also match Day End's date bucket" requirement is dropped.
        const bookingTx = validTx.filter((t) => String(t.booking) === String(b._id));
        // Voided-bill gap (2026-11-23, agent.md) — a booking whose only bill(s) were voided also
        // has bookingTx.length === 0 (validTx already excludes status:'void'), which used to be
        // indistinguishable from the genuine "never billed, legacy" case below and wrongly fell
        // through to the ratePeriods projection, showing fake ROOM SALES revenue for a cancelled
        // bill (confirmed live: Teesta BK/26-27/479, BK/26-27/454). Checking rawTx (unfiltered)
        // tells the two apart: if ANY transaction — void or not — is linked to this booking, it
        // has real billing history and must never fall back to the projection.
        const hasAnyTx = rawTx.some((t) => String(t.booking) === String(b._id));
        if (hasAnyTx && !bookingTx.length) return; // every bill for this booking was voided — no revenue
        if (bookingTx.length) {
          bookingTx.forEach((tx) => {
            const txArrival   = tx.arrivalDate   ? String(tx.arrivalDate).slice(0, 10)   : arrival;
            const txDeparture = tx.departureDate ? String(tx.departureDate).slice(0, 10) : departure;
            if (tx.isMergedBill && tx.mergedRoomsSnapshot?.length) {
              // Only THIS booking's own room(s) — the snapshot lists every room in the merged
              // bill; another booking folded into the same merged bill (via tx.mergedBookings)
              // picks up its own share independently, matched by its own roomNumber, when it's
              // processed in its own turn through this same forEach.
              const ownRoomNumbers = new Set(allRoomNumbers);
              tx.mergedRoomsSnapshot
                .filter((snap) => ownRoomNumbers.has(snap.roomNumber))
                .forEach((snap) => {
                  const snapNights = Math.max(1, Number(snap.nights) || 1);
                  const roomAmt = Number(snap.roomCharges) || 0; // combined room+plan (same convention as top-level roomCharges)
                  const planAmt = Number(snap.planCharges) || 0;
                  const roomPerNight = roomAmt / snapNights;
                  const planPerNight = planAmt / snapNights;
                  const gstSide = gstRateEachSide((Number(snap.roomRate) || 0) + planPerNight);
                  // Day End Rate/GST = per-night (§35.7 — restored the §35.3 convention uniformly;
                  // it had been special-cased to the FULL bill for settled rows, which is what
                  // inflated Booking Register's totals far past Day End Report's for the same date).
                  pushLine(snap.roomNumber, 'ROOM SALES', gstSide, snapNights, roomPerNight, roomAmt, roomPerNight, txArrival, txDeparture);
                  pushLine(snap.roomNumber, 'PLAN SALES', gstSide, snapNights, planPerNight, planAmt, planPerNight, txArrival, txDeparture);
                });
            } else {
              const txNights = Math.max(1, Number(tx.nights) || 1);
              const roomOnly = (Number(tx.roomCharges) || 0) - (Number(tx.planCharges) || 0);
              const planOnly = Number(tx.planCharges) || 0;

              // Linked-room booking billed as ONE flat, non-merged tx (no mergedRoomsSnapshot —
              // that's a different feature, for merging separate BOOKINGS' bills together, not
              // multiple rooms within one booking) — split into a line per room using each room's
              // own quoted ratePeriods share (agent.md §20.15 room-tagged periods), scaled to the
              // real settled roomOnly/planOnly totals so the split always sums back to the actual
              // bill exactly (never drifts from a stale projection) while still showing each room's
              // own individually-quoted rate, not one blended average across all rooms. Only taken
              // when EVERY period is room-tagged — a single untagged period would silently drop
              // that room's share from every line (2026-08-22, user-reported: FBSLG/0991/24-25
              // showed one combined row for 5 rooms instead of 5 individual room rows).
              // Bug fix (2026-09-12, agent.md) — a ratePeriods entry tagged to a room that was
              // later REMOVED from this booking's room/linkedRooms (a room swap/reduction after
              // the period was created) stayed in ratePeriods forever, orphaned. Every period used
              // to be treated as still "part of this booking" regardless of whether its room was
              // still actually attached, so its whole quoted room+plan amount got folded into the
              // proration below — fabricating a phantom room-sales line for a room this booking no
              // longer has, at that room's expense of whoever's ACTUAL booking really occupies it.
              // Confirmed live (Sinclairs, SLGFOM/26/1825, "Mr Anand Rup Basu"/Tourist): an orphaned
              // Room 212 period produced a ₹2,257.60 "ROOM SALES @ 5%" line for Room 212 here, even
              // though Room 212 was never part of this guest's CURRENT booking — that room's real
              // occupant that night was a completely different guest (Urja Techniques, SLGFOM/26/1820).
              const currentRoomSet = new Set(allRoomNumbers);
              const allPeriods = (b.ratePeriods || []).filter((p) => !p.room?.roomNumber || currentRoomSet.has(p.room.roomNumber));
              const roomTaggedPeriods = (allRoomNumbers.length > 1 && allPeriods.length > 0 && allPeriods.every((p) => p.room?.roomNumber))
                ? allPeriods
                : [];

              // Single-room stay whose nightly rate actually changed mid-way (e.g. a manual rate
              // bump on day 2) — same problem as the multi-room case above, just without a `room`
              // tag on each period: flattening straight to roomOnly/txNights below produces one
              // blended average rate that matches neither night's real, individually-quoted rate
              // (2026-09-04, user-reported — a 2-night BTC stay billed ₹3,855.30 then ₹4,317
              // showed as one flat ₹4,086.15/night line in Booking Register). Only split when the
              // periods actually disagree on rate/plan/discount — a uniform-rate multi-period
              // booking (e.g. one that was simply extended a few nights at the same rate) still
              // collapses to a single line exactly as before, so this changes nothing for the
              // common case.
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
                const totals = periodsToSplit.reduce((acc, p) => {
                  const q = quoteFor(p);
                  acc.room += q.roomQuote; acc.plan += q.planQuote;
                  return acc;
                }, { room: 0, plan: 0 });

                // Extra Bed Sales (2026-11-01, agent.md) — this branch (room-tagged/multi-period
                // split, used for linked-room bookings like Sinclairs' PURPPLE ENTERPRISE) never
                // pushed an EXTRA BED SALES line at all, unlike the single-period branch below it
                // and the still-checked-in projection branch further down — the Item Wise filter
                // showed "No bookings found" for these stays even though Day End Report's own
                // Extra Bed total (DayEndReport.jsx extraBedRoomByBucket, reads tx.extraBedAmount
                // directly, unaffected by this branching) already counted the money correctly.
                // Unlike the single-tx branch (which only has tx-level tx.extraBedAmount, one
                // representative period's figure — a documented approximation), each ratePeriods
                // entry here carries its OWN extraBedEnabled/extraBedAmount (HotelBooking.js schema),
                // so the real per-period amount is used directly, no guessing. roomOnly (tx.room
                // Charges - tx.planCharges) already has every period's extra bed baked in (settled
                // at checkout), so the total across all periods is netted out of roomOnly before
                // proration — same netting convention the single-tx branch already uses.
                const totalExtraBed = periodsToSplit.reduce((s, p) => s + (p.extraBedEnabled ? (Number(p.extraBedAmount) || 0) : 0), 0);
                const roomOnlyNet = Math.max(0, roomOnly - totalExtraBed);

                periodsToSplit.forEach((p) => {
                  const { nights, roomQuote, planQuote } = quoteFor(p);
                  const roomShare = totals.room > 0 ? (roomOnlyNet * roomQuote / totals.room) : 0;
                  const planShare = totals.plan > 0 ? (planOnly * planQuote / totals.plan) : 0;
                  const roomPerNight = roomShare / nights;
                  const planPerNight = planShare / nights;
                  const gstSide = gstRateEachSide(roomPerNight + planPerNight);
                  const periodArrival   = p.fromDate ? String(p.fromDate).slice(0, 10) : txArrival;
                  const periodDeparture = p.toDate   ? String(p.toDate).slice(0, 10)   : txDeparture;
                  const roomNumber = p.room?.roomNumber || tx.roomNumber || allRoomNumbers.join(' / ');
                  pushLine(roomNumber, 'ROOM SALES', gstSide, nights, roomPerNight, roomShare, roomPerNight, periodArrival, periodDeparture);
                  pushLine(roomNumber, 'PLAN SALES', gstSide, nights, planPerNight, planShare, planPerNight, periodArrival, periodDeparture);
                  const extraBedAmt = p.extraBedEnabled ? (Number(p.extraBedAmount) || 0) : 0;
                  if (extraBedAmt > 0) {
                    const extraBedPerNight = extraBedAmt / nights;
                    pushLine(roomNumber, 'EXTRA BED SALES', gstSide, nights, extraBedPerNight, extraBedAmt, extraBedPerNight, periodArrival, periodDeparture);
                  }
                });
              } else {
                // Extra Bed Sales (2026-09-21, agent.md, client request) — roomOnly (tx.roomCharges
                // minus planCharges) already has extra bed folded in (HotelBillingDialog bakes it
                // into the settled amount), so this nets it back out into its own line rather than
                // adding a new figure — the ROOM SALES + PLAN SALES + EXTRA BED SALES total here is
                // unchanged from before. tx.extraBedAmount only ever captures ONE representative
                // period's extra bed (hotelBillingController.js's primaryExtraBedPeriod — a known,
                // documented simplification, never a true multi-period sum), so a stay where extra
                // bed varied across periods can undercount this line specifically — the leftover
                // just stays folded into ROOM SALES in that rare case, never lost, never double
                // counted. Only applied here (the single-tx, non-prorated case) — deliberately NOT
                // extended to the roomTaggedPeriods/singleRoomVariedPeriods proration branch above,
                // where attributing one flat tx-level figure across multiple rooms/periods would be
                // guesswork this report's own accuracy bar (see the Room 212 orphan-period bug
                // above) doesn't allow.
                const extraBedAmt = tx.extraBedEnabled ? (Number(tx.extraBedAmount) || 0) : 0;
                const roomOnlyNet = Math.max(0, roomOnly - extraBedAmt);
                const roomPerNight = roomOnlyNet / txNights;
                const planPerNight = planOnly / txNights;
                const gstSide  = gstRateEachSide((Number(tx.roomRate) || 0) + planPerNight);
                const roomNumber = tx.roomNumber || allRoomNumbers.join(' / ');
                pushLine(roomNumber, 'ROOM SALES', gstSide, txNights, roomPerNight, roomOnlyNet, roomPerNight, txArrival, txDeparture);
                pushLine(roomNumber, 'PLAN SALES', gstSide, txNights, planPerNight, planOnly, planPerNight, txArrival, txDeparture);
                if (extraBedAmt > 0) {
                  const extraBedPerNight = extraBedAmt / txNights;
                  pushLine(roomNumber, 'EXTRA BED SALES', gstSide, txNights, extraBedPerNight, extraBedAmt, extraBedPerNight, txArrival, txDeparture);
                }
              }
            }
          });
          return; // handled via the real settled bill(s) — skip the ratePeriods projection below
        }
        // else: checked out but NO settlement record exists for this booking at all (rare/legacy)
        // — fall through to the projection below, uncapped, since the whole stay has already fully
        // happened and there's no real bill (at any date) to prefer over the projection.
      }

      // ── Projected source: ratePeriods, capped to elapsed nights (as of cutoffDate) only while
      //    still checkedIn — uses the register's own reference date, NOT real "today" (fixed
      //    2026-08-05, §35.5), so this actually agrees with whatever date Day End Report is being
      //    compared against. ──
      const isCheckedIn = b.status === 'checkedIn';
      // Suspense fix (2026-10-29, user confirmed) — any still-checkedIn booking is unbilled
      // revenue, not just ones where a Final Bill draft has been printed (b.billDraft). Kept in
      // sync with Day End Report's suspenseByBucket (DayEndReport.jsx), which this "Pending" chip
      // and paymentFilter==='pending' drill-down were built to mirror exactly.
      if (isCheckedIn) base.paymentPending = true;
      if (b.ratePeriods?.length) {
        b.ratePeriods.forEach((p) => {
          const roomNumber = p.room?.roomNumber || allRoomNumbers.join(' / ');
          const totalNights = Math.max(1, Number(p.nights) || 1);
          const periodArrival   = p.fromDate ? String(p.fromDate).slice(0, 10) : '';
          const periodDeparture = p.toDate   ? String(p.toDate).slice(0, 10)   : '';
          const nights = isCheckedIn ? elapsedNights(periodArrival, totalNights, cutoffDate) : totalNights;
          if (nights <= 0) return; // period hasn't started yet as of cutoffDate (or a future rate change already entered)
          const discFactor = 1 - (Number(p.discount) || 0) / 100;
          // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discFactor above.
          const planDiscFactor = 1 - (Number(p.planDiscount) || 0) / 100;
          const roomRate   = (Number(p.roomRate) || 0) * discFactor;
          const planRate   = (Number(p.planCharge) || 0) * planDiscFactor;
          // Extra Bed Sales (2026-09-21, agent.md, client request) — this projection branch never
          // included extra bed in ROOM SALES at all before (unlike the settled-tx branch above,
          // where it was folded into roomCharges) — p.roomRate/p.amount here are per-night room-only
          // figures with no extra bed baked in, so this is a pure ADD, not a re-split: total revenue
          // for a not-yet-billed extra-bed stay actually increases to the correct figure, it was
          // previously undercounted. gstSide includes the extra bed per-night amount, same slab-
          // bucketing convention as HotelGuestAccountDialog/HotelBillingDialog (accommodation GST
          // slab is based on the full nightly tariff, not room rate alone).
          const extraBedPerNightRaw = p.extraBedEnabled ? (Number(p.extraBedQty) || 0) * (Number(p.extraBedRate) || 0) : 0;
          const gstSide    = gstRateEachSide((Number(p.roomRate) || 0) + (Number(p.planCharge) || 0) + extraBedPerNightRaw);
          pushLine(roomNumber, 'ROOM SALES', gstSide, nights, roomRate, roomRate * nights, roomRate, periodArrival, periodDeparture);
          pushLine(roomNumber, 'PLAN SALES', gstSide, nights, planRate, planRate * nights, planRate, periodArrival, periodDeparture);
          if (p.extraBedEnabled) {
            // Prorated to elapsed nights the same way room/plan are above (isCheckedIn caps
            // `nights` below totalNights) — p.extraBedAmount is the server-computed FULL-period
            // total (HotelBooking.js ratePeriods schema), so it's scaled down by the same
            // nights/totalNights ratio rather than reused as-is.
            const extraBedTotalPeriod = Number(p.extraBedAmount) || (extraBedPerNightRaw * totalNights * discFactor);
            const extraBedProrated = totalNights > 0 ? extraBedTotalPeriod * (nights / totalNights) : 0;
            if (extraBedProrated > 0) {
              const extraBedPerNight = extraBedProrated / nights;
              pushLine(roomNumber, 'EXTRA BED SALES', gstSide, nights, extraBedPerNight, extraBedProrated, extraBedPerNight, periodArrival, periodDeparture);
            }
          }
        });
      } else {
        const totalNights = Math.max(1, Number(b.nights) || 1);
        const nights = isCheckedIn ? elapsedNights(arrival, totalNights, cutoffDate) : totalNights;
        if (nights > 0) {
          [b.room, ...(b.linkedRooms || [])].filter(Boolean).forEach((room) => {
            const rate    = Number(room.rate) || 0;
            const gstSide = gstRateEachSide(rate);
            pushLine(room.roomNumber, 'ROOM SALES', gstSide, nights, rate, rate * nights, rate);
          });
        }
      }
    });
    return out;
  }, [rawBookings, rawTx, cutoffDate]);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (itemFilter && r.stockGroup !== itemFilter) return false;
    // Arrival Date (+ optional Arrival Up To as its range end) now matches any row whose stay
    // period COVERS the selected date(s) — arrival <= upTo && departure > arrivalDate — not just
    // rows whose arrival falls exactly on that date. A guest who checked in earlier and is still
    // in house on the selected date belongs in the register for that date too, same as a same-day
    // arrival (2026-07-19, user request — filtering for a mid-stay date used to hide bookings that
    // arrived before it). arrivalUpTo used on its own (no arrivalDate) keeps its original, narrower
    // "arrived on or before this date" meaning — unchanged, since only the arrivalDate case was
    // reported as wrong.
    //
    // departure is EXCLUSIVE (fixed 2026-08-05, tester report) — a booking's occupied range is
    // [arrival, departure), not [arrival, departure]. A stay from the 4th to the 9th occupies
    // nights 4-5-6-7-8; the 9th is checkout day, zero nights stayed. The original `departure >=
    // arrivalDate` treated departure as still "in house," so filtering Arrival Date to a booking's
    // own checkout date wrongly matched it — changed to `departure > arrivalDate` so a pure
    // checkout-day query correctly excludes a booking with no occupied night on that date.
    //
    // Uses `r.coverageEnd`, NOT `r.departure`, for this check (added 2026-08-19, brain.md §92.2) —
    // `coverageEnd` falls back to arrival+1 day for a same-day walk-in row (arrival === departure)
    // that still carries a real billed night, so it isn't dropped here the way a plain `departure`
    // check would drop it. `r.departure` itself is untouched — still the real checkout date shown
    // in the Departure column and matched by the separate Departure Date filter below.
    if (arrivalDate) {
      const upTo = arrivalUpTo || arrivalDate;
      if (!(r.arrival && r.arrival <= upTo && r.coverageEnd && r.coverageEnd > arrivalDate)) return false;
    } else if (arrivalUpTo && r.arrival && r.arrival > arrivalUpTo) {
      return false;
    }
    if (departureDate && r.departure !== departureDate) return false;
    if (partySearch && !r.party.toLowerCase().includes(partySearch.toLowerCase())) return false;
    if (otaSearch && !(r.ota || '').toLowerCase().includes(otaSearch.toLowerCase())) return false;
    if (paymentFilter === 'pending' && !r.paymentPending) return false;
    return true;
  }), [ROWS, itemFilter, arrivalDate, arrivalUpTo, departureDate, partySearch, otaSearch, paymentFilter]);

  useMemo(() => { setPage(0); }, [itemFilter, arrivalDate, arrivalUpTo, departureDate, partySearch, otaSearch, paymentFilter]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  const totals = useMemo(() => filtered.reduce((acc, r) => {
    acc.amount     += r.amount;
    acc.dayEndRate += r.dayEndRate;
    acc.dayEndGst  += r.dayEndGst;
    return acc;
  }, { amount: 0, dayEndRate: 0, dayEndGst: 0 }), [filtered]);

  function clearFilters() {
    setItemFilter(''); setArrivalDate(''); setArrivalUpTo(''); setDepartureDate(''); setPartySearch(''); setOtaSearch(''); setPaymentFilter('');
  }
  const filtersActive = itemFilter || arrivalDate || arrivalUpTo || departureDate || partySearch || otaSearch || paymentFilter;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      date: fmtD(r.date),
      order: r.orderNo,
      room: r.roomNumber,
      arr: fmtD(r.arrival),
      dep: fmtD(r.departure),
      party: r.party,
      ota: r.ota,
      grp: r.stockGroup,
      item: r.itemName,
      sales: r.itemName,
      qty: r.qty,
      rate: money(r.rate),
      amount: money(r.amount),
      der: money(r.dayEndRate),
      deg: money(r.dayEndGst),
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', date: '', order: '', room: '', arr: '', dep: '', party: 'Total', ota: '', grp: '', item: '', sales: '', qty: '',
      rate: '', amount: money(totals.amount), der: money(totals.dayEndRate), deg: money(totals.dayEndGst),
    };
  }

  function exportSubtitle() {
    const rangeLabel = [
      arrivalDate || arrivalUpTo ? `Arrival: ${fmtD(arrivalDate)} to ${fmtD(arrivalUpTo)}` : '',
      departureDate ? `Departure: ${fmtD(departureDate)}` : '',
    ].filter(Boolean).join(' | ') || 'Date Range: All';
    return `${rangeLabel} · ${filtered.length} line${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Room Booking Register',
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
        fileName: `booking-register-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Booking Register',
        title: 'Room Booking Register',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  function openEdit(row) {
    setEditBookingRaw(row.raw);
    setEditOpen(true);
  }
  function openLog(row) {
    setLogBooking(row.raw);
    setLogOpen(true);
  }

  const HDR = {
    fontWeight: 700, fontSize: '0.68rem', py: 0.9, px: 0.7,
    bgcolor: '#263238', color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.55, px: 0.7, fontSize: '0.71rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.55, px: 0.7, fontSize: '0.71rem', verticalAlign: 'top', whiteSpace: 'nowrap', textAlign: 'center' };
  const DR = { py: 0.55, px: 0.7, fontSize: '0.71rem', verticalAlign: 'top', whiteSpace: 'nowrap', textAlign: 'right' };
  // Room No. needs its own variant — a 3+ room booking's joined "304 / 303 / 307" is too long for
  // a `nowrap` cell inside this `table-layout: fixed` table and was overflowing into the Arrival
  // column instead of wrapping (2026-07-15 fix). Same wrapping as DW, but centered like DN.
  const DC = { py: 0.55, px: 0.7, fontSize: '0.71rem', verticalAlign: 'top', wordBreak: 'break-word', textAlign: 'center' };

  const COLS = [
    { key: 'sno',    label: '#',                 w: '2.5%' },
    { key: 'date',   label: 'Date',               w: '5.5%' },
    { key: 'order',  label: 'Order No.',           w: '7%'  },
    { key: 'room',   label: 'Room No.',            w: '7%'  },
    { key: 'arr',    label: 'Arrival',             w: '5.5%' },
    { key: 'dep',    label: 'Departure',           w: '5.5%' },
    { key: 'party',  label: 'Party Name',          w: '10%' },
    { key: 'ota',    label: 'OTA',                 w: '7%'  },
    { key: 'grp',    label: 'Stock Group Name',    w: '9%'  },
    { key: 'item',   label: 'Name of Item',        w: '10%' },
    { key: 'sales',  label: 'Sales',               w: '10%' },
    { key: 'qty',    label: 'Qty.',                w: '3%'  },
    { key: 'rate',   label: 'Rate',                w: '6%'  },
    { key: 'amount', label: 'Amount',              w: '7%'  },
    { key: 'der',    label: 'Day End Rate',        w: '6.5%' },
    { key: 'deg',    label: 'Day End GST',         w: '6%'  },
    { key: 'action', label: 'Action',              w: '5%'  },
  ];

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Room Booking Register"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} line${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#263238', 0.1), color: '#263238' }} />
                <ReportExportMenu
                  disabled={filtered.length === 0}
                  exporting={exporting}
                  onExportPdf={handleExportPdf}
                  onExportExcel={handleExportExcel}
                  sx={{ background: HEADER_GRADIENT }}
                />
              </Stack>
            }
          >
            <Stack spacing={2.5}>

              {/* ── Filters (collapsible — matches RoomPlanReport.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#263238', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#263238', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#263238' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#263238' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#263238' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item Wise</Typography>
                          <TextField fullWidth select size="small" value={itemFilter}
                            onChange={(e) => setItemFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Items</MenuItem>
                            <MenuItem value="ROOM SALES">Room Sales</MenuItem>
                            <MenuItem value="PLAN SALES">Plan Sales</MenuItem>
                            <MenuItem value="EXTRA BED SALES">Extra Bed Sales</MenuItem>
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Arrival Date</Typography>
                          <TextField fullWidth size="small" type="date" value={arrivalDate}
                            onChange={(e) => setArrivalDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                          {arrivalDate && (
                            <Typography variant="caption" sx={{ fontSize: 10.5, color: 'text.disabled' }}>
                              Includes stays already in house on this date
                            </Typography>
                          )}
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Arrival Up To</Typography>
                          <TextField fullWidth size="small" type="date" value={arrivalUpTo}
                            onChange={(e) => setArrivalUpTo(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Departure Date</Typography>
                          <TextField fullWidth size="small" type="date" value={departureDate}
                            onChange={(e) => setDepartureDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Party Name</Typography>
                          <TextField fullWidth size="small" placeholder="Search party / guest…" value={partySearch}
                            onChange={(e) => setPartySearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>OTA</Typography>
                          <TextField fullWidth size="small" placeholder="Search OTA / booked via…" value={otaSearch}
                            onChange={(e) => setOtaSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Bill Status</Typography>
                          <TextField fullWidth select size="small" value={paymentFilter}
                            onChange={(e) => setPaymentFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All</MenuItem>
                            <MenuItem value="pending">Bill Pending</MenuItem>
                          </TextField>
                        </Stack>
                      </Grid>
                    </Grid>

                    {filtersActive && (
                      <Box sx={{ mt: 1.5 }}>
                        <Button size="small" onClick={clearFilters} sx={{ borderRadius: 2 }}>Clear all filters</Button>
                      </Box>
                    )}
                  </Box>
                </Collapse>
              </Paper>

              {/* ── Table — contained horizontal scroll on narrow screens (agent.md §10) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 1400 }}>
                  <colgroup>
                    {COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}
                  </colgroup>

                  <TableHead>
                    <TableRow>
                      {COLS.map((c) => (
                        <TableCell key={c.key} align="center" sx={{ ...HDR, width: c.w }}>{c.label}</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {pageRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={COLS.length}>
                          <Box sx={{ py: 7, textAlign: 'center' }}>
                            <MenuBookRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading booking register…' : 'No bookings found'}
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#263238', 0.02);
                          const isRoom = r.stockGroup === 'ROOM SALES';
                          const isExtraBed = r.stockGroup === 'EXTRA BED SALES';
                          const stockGroupColor = isRoom ? '#1565c0' : isExtraBed ? '#7C3AED' : '#2e7d32';
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#263238', 0.05) } }}>
                              <TableCell sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={DN}>{fmtD(r.date)}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.orderNo}</TableCell>
                              <TableCell sx={{ ...DC, fontWeight: 700 }}>{r.roomNumber}</TableCell>
                              <TableCell sx={DN}>{fmtD(r.arrival)}</TableCell>
                              <TableCell sx={DN}>{fmtD(r.departure)}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 600 }}>
                                {r.party}
                                {r.paymentPending && (
                                  <Chip size="small" label="Pending" sx={{ ml: 0.5, height: 16, fontSize: 9, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                                )}
                              </TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.ota}</TableCell>
                              <TableCell sx={DW}>
                                <Chip size="small" label={r.stockGroup}
                                  sx={{ fontWeight: 700, fontSize: 9.5, height: 20,
                                    bgcolor: alpha(stockGroupColor, 0.1), color: stockGroupColor }} />
                              </TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.itemName}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.itemName}</TableCell>
                              <TableCell sx={DN}>{r.qty}</TableCell>
                              <TableCell sx={DR}>{money(r.rate)}</TableCell>
                              <TableCell sx={{ ...DR, fontWeight: 700 }}>{money(r.amount)}</TableCell>
                              <TableCell sx={DR}>{money(r.dayEndRate)}</TableCell>
                              <TableCell sx={DR}>{money(r.dayEndGst)}</TableCell>
                              <TableCell sx={{ ...DN, whiteSpace: 'nowrap' }}>
                                <Stack direction="row" spacing={0.25} justifyContent="center">
                                  <Tooltip title="Edit booking (Admin)" placement="top" arrow>
                                    <IconButton size="small" onClick={() => openEdit(r)}
                                      sx={{ color: '#1565c0', p: 0.4 }}>
                                      <EditRoundedIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Edit log" placement="top" arrow>
                                    <IconButton size="small" onClick={() => openLog(r)}
                                      sx={{ color: '#6a1b9a', p: 0.4 }}>
                                      <HistoryRoundedIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </Tooltip>
                                </Stack>
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row */}
                        <TableRow sx={{ bgcolor: alpha('#263238', 0.09) }}>
                          {/* colSpan fix (2026-11-01, agent.md) — was 12, one short of the 13
                              columns (#, Date, Order No., Room No., Arrival, Departure, Party
                              Name, OTA, Stock Group Name, Name of Item, Sales, Qty., Rate) that
                              actually precede "Amount" in COLS above — shifted every total one
                              column left (Amount's total rendered under Rate, Day End Rate's
                              total under Amount, Day End GST's total under Day End Rate, and
                              nothing under Day End GST/Action at all). */}
                          <TableCell colSpan={13} sx={{ py: 0.9, px: 0.7 }}>
                            <Typography sx={{ fontSize: '0.73rem', fontWeight: 700 }}>Total — {filtered.length} line{filtered.length !== 1 ? 's' : ''}</Typography>
                          </TableCell>
                          <TableCell sx={{ ...DR, fontWeight: 800 }}>{money(totals.amount)}</TableCell>
                          <TableCell sx={{ ...DR, fontWeight: 800 }}>{money(totals.dayEndRate)}</TableCell>
                          <TableCell sx={{ ...DR, fontWeight: 800 }}>{money(totals.dayEndGst)}</TableCell>
                          <TableCell />
                        </TableRow>
                      </>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* ── Pagination ── */}
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Rows per page:</Typography>
                  {PAGE_OPTIONS.map((opt) => {
                    const val    = opt === 'ALL' ? -1 : opt;
                    const active = rpp === val;
                    return (
                      <Button key={opt} size="small" variant={active ? 'contained' : 'outlined'}
                        onClick={() => { setRpp(val); setPage(0); }}
                        sx={{
                          minWidth: 44, borderRadius: 2, py: 0.3, px: 1.2, fontSize: '0.72rem', fontWeight: 700,
                          ...(active ? { background: HEADER_GRADIENT, color: '#fff' } : { borderColor: 'divider', color: 'text.secondary' }),
                        }}>
                        {opt}
                      </Button>
                    );
                  })}
                </Stack>

                {rpp !== -1 && totalPages > 1 && (
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Button size="small" variant="outlined" disabled={page === 0}
                      onClick={() => setPage(0)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>«</Button>
                    <Button size="small" variant="outlined" disabled={page === 0}
                      onClick={() => setPage((p) => p - 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>‹</Button>
                    {Array.from({ length: totalPages }, (_, idx) => idx)
                      .filter((idx) => idx === 0 || idx === totalPages - 1 || Math.abs(idx - page) <= 1)
                      .reduce((acc, idx, i, arr) => {
                        if (i > 0 && idx - arr[i - 1] > 1) acc.push('…');
                        acc.push(idx);
                        return acc;
                      }, [])
                      .map((item, i) =>
                        item === '…' ? (
                          <Typography key={`ellipsis-${i}`} sx={{ fontSize: '0.72rem', color: 'text.disabled', px: 0.5 }}>…</Typography>
                        ) : (
                          <Button key={item} size="small" variant={item === page ? 'contained' : 'outlined'}
                            onClick={() => setPage(item)}
                            sx={{
                              minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', fontWeight: 700,
                              ...(item === page ? { background: HEADER_GRADIENT, color: '#fff' } : { borderColor: 'divider', color: 'text.secondary' }),
                            }}>
                            {item + 1}
                          </Button>
                        )
                      )}
                    <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                      onClick={() => setPage((p) => p + 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>›</Button>
                    <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                      onClick={() => setPage(totalPages - 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>»</Button>
                    <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                      {page * rpp + 1}–{Math.min((page + 1) * rpp, filtered.length)} of {filtered.length}
                    </Typography>
                  </Stack>
                )}

                {rpp === -1 && (
                  <Typography variant="caption" color="text.secondary">Showing all {filtered.length} lines</Typography>
                )}
              </Stack>

            </Stack>
          </MainCard>
        </Grid>
      </Grid>

      {/* ── Edit Booking Dialog (Admin) ── */}
      <HotelRoomBookingDialog
        open={editOpen}
        booking={editBookingRaw}
        room={editBookingRaw?.room || null}
        onClose={() => setEditOpen(false)}
        onSave={() => {
          setEditOpen(false);
          dispatch(fetchBookings({}));
        }}
      />

      {/* ── Edit Log Dialog ── */}
      <EditLogDialog open={logOpen} entries={logBooking?.editLog} subtitle={logBooking?.guestName} onClose={() => setLogOpen(false)} />
    </Box>
  );
}
