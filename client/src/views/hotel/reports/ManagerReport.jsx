import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchRooms, fetchBookings, fetchHotelTransactions, fetchWalkInTransactions } from '../../../store/slices/hotel';
import { fetchBillingRegister } from '../../../api/restaurant';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import { gstRateEachSide, resolveGstRate } from '../../../utils/hotelGst';
import useAuth from '../../../hooks/useAuth';

import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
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

// Teal — distinct from every other hotel-reports color used this session
// (navy=DayEnd, indigo=Occupancy, purple=Guest, orange=NoShow, blue=FutureBooking).
const HEADER_GRADIENT = 'linear-gradient(135deg, #004d40 0%, #00796b 100%)';
const BUCKETS = [
  { key: 'today', label: 'Today' },
  { key: 'ptd',   label: 'PTD' },
  { key: 'ytd',   label: 'YTD' },
];

function rupee(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function pct(n) {
  return `${Number(n || 0).toFixed(2)}%`;
}
function count(n) {
  return Number(n || 0).toLocaleString('en-IN');
}
function fmtD(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}
function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(from, to) {
  return Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000);
}
function fyStartYear(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}
const blank = () => ({ today: 0, ptd: 0, ytd: 0 });

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js).
//    No separate totals row is passed — "PMS Revenue" (the last row of the last section) is
//    already this report's own grand-total line, so the "totals at the bottom" requirement
//    (agent.md) is already satisfied by the report's existing structure. ──
const EXPORT_COLUMNS = [
  { key: 'label', header: 'Particulars', align: 'left',  width: 32 },
  { key: 'today', header: 'Today',       align: 'right', width: 16 },
  { key: 'ptd',   header: 'PTD',         align: 'right', width: 16 },
  { key: 'ytd',   header: 'YTD',         align: 'right', width: 16 },
];

export default function ManagerReport() {
  const dispatch    = useDispatch();
  const { printConfig } = useAuth();
  // Same source HotelBillingDialog.jsx/HotelSplitDialog.jsx/etc. use to gate accommodation GST
  // (agent.md §3/§7) — needed below to estimate tax on still-unbilled checked-in rooms.
  const gstRegistered = !!(printConfig?.gstRegistered);
  const rooms       = useSelector((s) => s.hotel.rooms);
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const rawTx       = useSelector((s) => s.hotel.transactions);
  const walkInTransactions = useSelector((s) => s.hotel.walkInTransactions);
  const loading     = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  const today = useMemo(() => toLocalDateStr(new Date()), []);
  // Business Date (2026-08-11) — same fix/rationale as DayEndReport.jsx: txAgg buckets by
  // businessDate (not the wall-clock date), which can be manually advanced ahead of the real
  // calendar date, so this report must default to the CURRENT business date, not `today`, or its
  // default view silently shows zero figures the moment staff advance the business date.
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
    dispatch(fetchRooms());
    dispatch(fetchBookings({}));       // no status filter — needs reservation/checkedIn/checkedOut/noShow all
    dispatch(fetchHotelTransactions({}));
    dispatch(fetchWalkInTransactions({}));
  }, [dispatch]);

  // ── Bucket ranges — PTD (period/month-to-date) and YTD (financial-year-to-date, Apr 1),
  //    both bounded at asOnDate (cash-basis: can't report on days that haven't happened yet) ──
  const monthStart = asOnDate.slice(0, 8) + '01';
  const fyYear     = fyStartYear(asOnDate);
  const fyStart    = `${fyYear}-04-01`;
  const ptdDays    = daysBetween(monthStart, asOnDate) + 1;
  const ytdDays    = daysBetween(fyStart, asOnDate) + 1;

  // ── Restaurant bills posted to a room (POS → PMS), fetched once for the whole YTD window
  //    and sliced client-side into Today/PTD/YTD (same bounded-fetch-then-slice pattern as
  //    every other report this session, rather than 3 separate network calls) ──
  const [posToRoomTx, setPosToRoomTx] = useState([]);
  const [posLoading, setPosLoading]   = useState(false);
  const loadPosToRoom = useCallback(async () => {
    setPosLoading(true);
    try {
      const rows = await fetchBillingRegister({ dateFrom: fyStart, dateTo: asOnDate });
      setPosToRoomTx(rows.filter((r) => r.postToRoom && r.status !== 'void'));
    } catch {
      setPosToRoomTx([]);
    } finally {
      setPosLoading(false);
    }
  }, [fyStart, asOnDate]);
  useEffect(() => { loadPosToRoom(); }, [loadPosToRoom]);

  // ── Flatten every non-cancelled booking into individual occupied room-nights (pax + revenue) —
  //    same per-night logic as OccupancyRoomReport.jsx, without the per-category breakdown ──
  const occupancyEntries = useMemo(() => {
    const entries = [];
    rawBookings.forEach((b) => {
      if (b.status === 'cancelled' || b.status === 'noShow') return;
      const arrival = b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null;
      if (!arrival) return;

      if (b.ratePeriods?.length) {
        b.ratePeriods.forEach((p) => {
          const nights = Math.max(1, Number(p.nights) || 1);
          const pax    = Math.max(1, Number(p.pax) || 1);
          // Room tariff only — excludes the food-plan charge (same fix as OccupancyRoomReport/
          // RoomSalesReport, 2026-07-04). Not currently rendered anywhere in this report — ADR/
          // RevPAR use `roomRevenue` (accrualByBucket.room, added 2026-08-19) instead, a fuller
          // accrual computation of the same room-tariff-only figure (§92.1).
          const revPerNight = (Number(p.roomRate) || 0) * (1 - (Number(p.discount) || 0) / 100);
          const from = p.fromDate ? String(p.fromDate).slice(0, 10) : arrival;
          for (let i = 0; i < nights; i++) {
            const d = new Date(`${from}T00:00:00`);
            d.setDate(d.getDate() + i);
            entries.push({ date: toLocalDateStr(d), pax, revenue: revPerNight });
          }
        });
      } else {
        const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : arrival;
        const roomList  = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
        const nights    = Math.max(1, daysBetween(arrival, departure));
        const paxPerRoom = Math.max(1, Math.round((Number(b.pax) || 1) / Math.max(1, roomList.length)));
        roomList.forEach((room) => {
          const rate = Number(room.rate) || 0;
          for (let i = 0; i < nights; i++) {
            const d = new Date(`${arrival}T00:00:00`);
            d.setDate(d.getDate() + i);
            entries.push({ date: toLocalDateStr(d), pax: paxPerRoom, revenue: rate });
          }
        });
      }
    });
    return entries;
  }, [rawBookings]);

  const inBucket = useCallback((date) => ({
    today: date === asOnDate,
    ptd:   date >= monthStart && date <= asOnDate,
    ytd:   date >= fyStart    && date <= asOnDate,
  }), [asOnDate, monthStart, fyStart]);

  const occ = useMemo(() => {
    const b = { today: { occ: 0, pax: 0, revenue: 0 }, ptd: { occ: 0, pax: 0, revenue: 0 }, ytd: { occ: 0, pax: 0, revenue: 0 } };
    occupancyEntries.forEach((e) => {
      const m = inBucket(e.date);
      BUCKETS.forEach(({ key }) => {
        if (m[key]) { b[key].occ += 1; b[key].pax += e.pax; b[key].revenue += e.revenue; }
      });
    });
    return b;
  }, [occupancyEntries, inBucket]);

  const validTx = useMemo(() => rawTx.filter((t) => t.status !== 'void'), [rawTx]);

  // ── Room Charges / Plan Charges — accrued to the night a room was actually occupied, not the
  //    date a bill happened to be settled. Same mechanism as DayEndReport.jsx's `accrualEntries`
  //    (§38): covers BOTH still-`checkedIn` (unbilled, projected from ratePeriods) and already-
  //    `checkedOut` (billed, using the REAL settled HotelTransaction, spread evenly across the
  //    nights it covers) bookings. Added 2026-08-19 — Manager Report previously only counted
  //    settled (checked-out) bills bucketed by bill date, so a room booked/occupied TODAY
  //    contributed nothing to Room/Plan Charges until checkout, unlike Day End Report. Bound to
  //    `date <= asOnDate` — can't recognize revenue for a night that hasn't happened yet. ──
  const accrualEntries = useMemo(() => {
    const entries = [];
    // `source` (2026-08-22) — tags which branch below produced an entry, so a later step
    // (`estimatedGstByBucket`) can tell a still-unbilled `checkedIn` night (no real tax collected
    // yet, needs an ESTIMATE) apart from an already-`checkedOut`/settled one (real tax already
    // counted via `txAgg`'s cash-basis cgst/sgst — must NOT be estimated again here, or it'd be
    // double-counted). Doesn't affect `accrualByBucket` (room/plan revenue) below, which already
    // correctly sums both sources together regardless of source.
    const pushNightly = (fromStr, nights, roomPerNight, planPerNight, source) => {
      if (!fromStr) return;
      const n = Math.max(1, Number(nights) || 1);
      for (let i = 0; i < n; i++) {
        const d = new Date(`${fromStr}T00:00:00`);
        d.setDate(d.getDate() + i);
        const date = toLocalDateStr(d);
        if (date > asOnDate) continue;
        entries.push({ date, roomAmt: roomPerNight, planAmt: planPerNight, source });
      }
    };

    rawBookings.forEach((b) => {
      if (b.status === 'checkedIn') {
        if (b.ratePeriods?.length) {
          b.ratePeriods.forEach((p) => {
            const nights     = Math.max(1, Number(p.nights) || 1);
            const discFactor = 1 - (Number(p.discount) || 0) / 100;
            // Plan Discount % (2026-09-27, agent.md) — separate from the room's own discFactor above.
            const planDiscFactor = 1 - (Number(p.planDiscount) || 0) / 100;
            const roomNet    = (Number(p.roomRate) || 0) * discFactor;
            const planAmt    = (Number(p.planCharge) || 0) * planDiscFactor;
            const from       = p.fromDate ? String(p.fromDate).slice(0, 10)
              : (b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null);
            pushNightly(from, nights, roomNet, planAmt, 'checkedIn');
          });
        } else {
          // Fallback for bookings with no ratePeriods — same flat room.rate × nights pattern
          // DayEndReport.jsx/RoomSalesReport.jsx already use for the same gap. No food-plan
          // figure exists without ratePeriods.
          const arrival = b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null;
          const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : arrival;
          const nights = arrival
            ? Math.max(1, Math.round((new Date(`${departure}T00:00:00`) - new Date(`${arrival}T00:00:00`)) / 86400000))
            : 1;
          [b.room, ...(b.linkedRooms || [])].filter(Boolean).forEach((room) => {
            pushNightly(arrival, nights, Number(room.rate) || 0, 0, 'checkedIn');
          });
        }
      } else if (b.status === 'checkedOut') {
        const bookingTx = validTx.filter((t) => String(t.booking) === String(b._id));
        bookingTx.forEach((tx) => {
          const txArrival = tx.arrivalDate ? String(tx.arrivalDate).slice(0, 10) : null;
          if (tx.isMergedBill && tx.mergedRoomsSnapshot?.length) {
            // mergeBills never sets the top-level roomCharges field (only mergedRoomsSnapshot[]
            // per merged room) — same gap already documented/fixed once for the cash-basis path
            // below; the accrual path must read the same per-room source from the start.
            tx.mergedRoomsSnapshot.forEach((snap) => {
              const snapNights = Math.max(1, Number(snap.nights) || 1);
              const roomTotal  = Number(snap.roomCharges) || 0;
              const planTotal  = Number(snap.planCharges) || 0;
              pushNightly(txArrival, snapNights, (roomTotal - planTotal) / snapNights, planTotal / snapNights, 'checkedOut');
            });
          } else {
            const txNights  = Math.max(1, Number(tx.nights) || 1);
            const roomTotal = (Number(tx.roomCharges) || 0) - (Number(tx.planCharges) || 0);
            const planTotal = Number(tx.planCharges) || 0;

            // Split across nights using each night's own QUOTED rate proportions — not a flat
            // n-way average — whenever ratePeriods show real per-night variation (a rate change
            // mid-stay, or a linked-room booking billed as one flat tx). Ported verbatim from
            // BookingRegisterReport.jsx's 2026-09-04 fix, mirrored into DayEndReport.jsx the same
            // day this report's own accrual was found drifting from it — kept in sync here too so
            // Manager Report doesn't silently disagree with Day End Report on the exact dates a
            // rate changed, even though "same mechanism as Day End Report" is this section's own
            // stated design goal (comment above, 2026-08-19).
            const allRoomNumbers = [b.room, ...(b.linkedRooms || [])].filter(Boolean).map((r) => r.roomNumber).filter(Boolean);
            // Bug fix (2026-09-12, agent.md, mirrored from BookingRegisterReport.jsx/DayEndReport.jsx's
            // own fix the same day) — an orphaned ratePeriods entry (room later removed from this
            // booking's room/linkedRooms) used to still be folded into the proration below regardless,
            // fabricating a phantom room-sales line for a room this booking no longer has. Confirmed
            // live (Sinclairs, SLGFOM/26/1825): same orphaned Room 212 period as the other two reports.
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

              periodsToSplit.forEach((p) => {
                const { nights, roomQuote, planQuote } = quoteFor(p);
                const roomShare = totalsQ.room > 0 ? (roomTotal * roomQuote / totalsQ.room) : 0;
                const planShare = totalsQ.plan > 0 ? (planTotal * planQuote / totalsQ.plan) : 0;
                const periodFrom = p.fromDate ? String(p.fromDate).slice(0, 10) : txArrival;
                pushNightly(periodFrom, nights, roomShare / nights, planShare / nights, 'checkedOut');
              });
            } else {
              pushNightly(txArrival, txNights, roomTotal / txNights, planTotal / txNights, 'checkedOut');
            }
          }
        });
      }
    });
    return entries;
  }, [rawBookings, validTx, asOnDate]);

  const accrualByBucket = useMemo(() => {
    const b = { today: { room: 0, plan: 0 }, ptd: { room: 0, plan: 0 }, ytd: { room: 0, plan: 0 } };
    accrualEntries.forEach((e) => {
      const m = inBucket(e.date);
      BUCKETS.forEach(({ key }) => { if (m[key]) { b[key].room += e.roomAmt; b[key].plan += e.planAmt; } });
    });
    return b;
  }, [accrualEntries, inBucket]);

  // ── Estimated GST on still-`checkedIn` (unbilled) nights, 2026-08-22 explicit user ask — Room/
  //    Plan Revenue already counts a currently-occupied room's projected accrual TODAY (§92.1), but
  //    tax stayed purely cash-basis (only from a real settled bill), so "Total Revenue with Tax"
  //    could equal "Total Revenue without Tax" on a day whose entire revenue was still-unbilled
  //    (looked like GST vanished). This estimates what that room's own eventual bill WILL charge —
  //    same per-night slab lookup (`gstRateEachSide`, ≤₹7,500/night → 5%, else 18%) the real
  //    settlement flow uses (HotelBillingDialog.jsx) — using ONLY `source: 'checkedIn'` entries, so
  //    an already-`checkedOut` night's REAL tax (already in `txAgg.cgst/sgst` below) is never
  //    estimated a second time. Absent entirely when the tenant isn't GST-registered (agent.md §8),
  //    matching every other GST computation in this app. ──
  const estimatedGstByBucket = useMemo(() => {
    const b = blank();
    if (!gstRegistered) return b;
    accrualEntries.forEach((e) => {
      if (e.source !== 'checkedIn') return;
      const nightly = e.roomAmt + e.planAmt;
      if (nightly <= 0) return;
      const eachSidePct = gstRateEachSide(nightly);
      const m = inBucket(e.date);
      BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += Math.round(nightly * (eachSidePct * 2) / 100 * 100) / 100; });
    });
    return b;
  }, [accrualEntries, inBucket, gstRegistered]);

  // ── Taxes — deliberately still cash-basis (bucketed by paidAt/businessDate, NOT accrued), same
  //    as DayEndReport.jsx's own C/D/E sections. Only Room/Plan Charges above switched to accrual —
  //    matching Day End Report's own mechanism exactly, not going further.
  //    Extra Revenue used to be summed here too, from HotelTransaction.extraCharges — removed
  //    2026-08-22: extraCharges is only a snapshot copy, written into the settled bill ONLY when
  //    HotelBillingDialog's "include Other Services" toggle was on at checkout, of data that
  //    already lives (and is always populated, toggle or not) in booking.otherServices[] /
  //    HotelWalkInTransaction — i.e. exactly what `transferAgg` below already sums correctly.
  //    Reading extraCharges made "Extra Revenue" show ₹0.00 whenever that toggle was off (the
  //    common case). See `extraRevenue` below for the fixed source — deliberately still NOT folded
  //    into "Total Revenue"/"PMS Revenue" (explicit user choice, §100.1): only the row's own
  //    displayed value was broken, not the Total's scope. ──
  const txAgg = useMemo(() => {
    const b = { today: { cgst: 0, sgst: 0 }, ptd: { cgst: 0, sgst: 0 }, ytd: { cgst: 0, sgst: 0 } };
    validTx.forEach((t) => {
      // Business Date (2026-08-11) — prefer the shared operating-day label a bill was stamped
      // with over paidAt's literal timestamp (server/utils/businessDate.js), same convention as
      // DayEndReport.jsx. paidAt is a UTC ISO string over the wire — must convert to local
      // calendar date the same way inBucket's own boundaries are (toLocalDateStr), not slice raw
      // UTC digits, or a bill settled ~00:00–05:29 IST lands one day early (2026-07-13 fix) —
      // still relevant as the fallback for records that predate businessDate (agent.md §8).
      const date = t.businessDate || (t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : null);
      if (!date) return;
      const m = inBucket(date);
      BUCKETS.forEach(({ key }) => {
        if (m[key]) {
          b[key].cgst += Number(t.cgstAmount) || 0;
          b[key].sgst += Number(t.sgstAmount) || 0;
        }
      });
    });
    return b;
  }, [validTx, inBucket]);

  // ── Restaurant bills posted to a room (POS → PMS), bucketed by their bill date ──
  const posAgg = useMemo(() => {
    const b = blank();
    posToRoomTx.forEach((t) => {
      // Business Date preference (fixed 2026-08-22) — this used to slice `t.date` (= paidAt, a raw
      // UTC timestamp from getBillingRegister) directly, unlike every other bucket in this file
      // (txAgg/complimentaryRoomCount below). A bill posted to a room between 00:00–05:29 IST
      // landed one calendar day EARLY (UTC is 5:30 behind IST), so it silently fell out of today's
      // bucket into yesterday's — exactly the 2026-07-13 timezone bug already fixed elsewhere in
      // this file, just missed here. Same fix: prefer businessDate, fall back to a local-timezone
      // conversion of paidAt for records that predate businessDate.
      const date = t.businessDate || (t.date ? toLocalDateStr(new Date(t.date)) : null);
      if (!date) return;
      const m = inBucket(date);
      // Taxable value, not `t.amount` (fixed 2026-08-22, explicit user ask) — `t.amount` is
      // getBillingRegister's `total` (= tx.totalPaid), which is GST-INCLUSIVE. This row displays
      // alongside "Total Revenue without Tax" above, so it should read the same way — the amount
      // actually posted to the PMS ledger before tax. Bug fix (2026-08-24, agent.md) — this used
      // to also subtract discountAmount, copied from the same double-discount bug fixed the same
      // day in ConsolidatedBillingReport.jsx: `t.subtotal` (getBillingRegister's pass-through of
      // PosTransaction.subtotal) is ALREADY net of discount for a real checkout, so subtracting it
      // again understated this bucket by the discount a second time.
      const taxable = Number(t.subtotal) || 0;
      BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += taxable; });
    });
    return b;
  }, [posToRoomTx, inBucket]);

  // Restaurant GST on POS-to-Room bills (2026-09-01, explicit user ask) — was a deliberate,
  // documented gap (see posAgg above, pre-2026-09-01): "Total Revenue with Tax" only ever summed
  // hotel + banquet GST (txAgg/estimatedGstByBucket), never the restaurant GST already stored on
  // each posted bill (getBillingRegister's `taxAmount`, combined CGST+SGST/VAT, no split needed
  // since taxTotal below is a single blended figure too). Same date-bucketing as posAgg.
  const posGstAgg = useMemo(() => {
    const b = blank();
    if (!gstRegistered) return b;
    posToRoomTx.forEach((t) => {
      const date = t.businessDate || (t.date ? toLocalDateStr(new Date(t.date)) : null);
      if (!date) return;
      const m = inBucket(date);
      const gst = Number(t.taxAmount) || 0;
      BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += gst; });
    });
    return b;
  }, [posToRoomTx, inBucket, gstRegistered]);

  // ── Other Services posted directly to a guest's ledger during their stay ──
  // Two sources, additive (no overlap): legacy bk.otherServices[] (bookings predating individual
  // billing, 2026-07-09) bucketed by addedAt, plus room-tied HotelWalkInTransaction bills
  // (hotelBookingId set) bucketed by createdAt. New bookings only ever populate the latter, since
  // otherServices[] is no longer written to going forward — see HotelOtherServicesDialog.jsx.
  const transferAgg = useMemo(() => {
    const b = blank();
    rawBookings.forEach((bk) => {
      (bk.otherServices || []).forEach((svc) => {
        // No businessDate field exists on this legacy sub-array (schema has only `addedAt`) — still
        // converted through local-timezone, not a raw UTC slice, same reasoning as posAgg's fix
        // above (fixed 2026-08-22).
        const date = svc.addedAt ? toLocalDateStr(new Date(svc.addedAt)) : null;
        if (!date) return;
        const m = inBucket(date);
        BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += Number(svc.amount) || 0; });
      });
    });
    (walkInTransactions || []).forEach((tx) => {
      if (!tx.hotelBookingId) return; // true walk-ins aren't a room's guest-ledger transfer
      // Business Date preference (fixed 2026-08-22) — same fix as posAgg above; HotelWalkInTransaction
      // does carry businessDate, unlike the legacy otherServices[] sub-array just above.
      const date = tx.businessDate || (tx.createdAt ? toLocalDateStr(new Date(tx.createdAt)) : null);
      if (!date) return;
      const m = inBucket(date);
      BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += Number(tx.subtotal) || 0; });
    });
    return b;
  }, [rawBookings, walkInTransactions, inBucket]);

  // GST on Other Services posted to a guest's ledger (2026-09-01, explicit user ask, same
  // reasoning/scope as posGstAgg above) — same two sources as transferAgg. The legacy
  // otherServices[] sub-array only stores a per-row gstRate + a GST-EXCLUSIVE `amount` (see
  // HotelBillingDialog.jsx's svc5Total/svc18Total, which group this same field the same way), so
  // GST is computed here rather than read off a stored field; HotelWalkInTransaction already has
  // its own computed `taxAmount`, same as posGstAgg reads off PosTransaction.
  const otherGstAgg = useMemo(() => {
    const b = blank();
    if (!gstRegistered) return b;
    rawBookings.forEach((bk) => {
      (bk.otherServices || []).forEach((svc) => {
        const date = svc.addedAt ? toLocalDateStr(new Date(svc.addedAt)) : null;
        if (!date) return;
        const m = inBucket(date);
        const gst = (Number(svc.amount) || 0) * resolveGstRate(svc.gstRate) / 100;
        BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += gst; });
      });
    });
    (walkInTransactions || []).forEach((tx) => {
      if (!tx.hotelBookingId) return;
      const date = tx.businessDate || (tx.createdAt ? toLocalDateStr(new Date(tx.createdAt)) : null);
      if (!date) return;
      const m = inBucket(date);
      const gst = Number(tx.taxAmount) || 0;
      BUCKETS.forEach(({ key }) => { if (m[key]) b[key] += gst; });
    });
    return b;
  }, [rawBookings, walkInTransactions, inBucket, gstRegistered]);

  // ── Reservation / walk-in / no-show counts, each bucketed by its own relevant date ──
  const bookingCounts = useMemo(() => {
    const confirm = blank(), walkin = blank(), noShow = blank();
    rawBookings.forEach((bk) => {
      const bookedDate = bk.bookingDate ? String(bk.bookingDate).slice(0, 10) : null;
      if (bookedDate) {
        const m = inBucket(bookedDate);
        BUCKETS.forEach(({ key }) => {
          if (!m[key]) return;
          if (bk.mode === 'reservation') confirm[key] += 1;
          else if (bk.mode === 'direct') walkin[key] += 1;
        });
      }
      if (bk.status === 'noShow' && bk.noShowAt) {
        const nsDate = String(bk.noShowAt).slice(0, 10);
        const m = inBucket(nsDate);
        BUCKETS.forEach(({ key }) => { if (m[key]) noShow[key] += 1; });
      }
    });
    return { confirm, walkin, noShow };
  }, [rawBookings, inBucket]);

  // ── Live room-master snapshot (not period-scaled — a room count as of right now) ──
  const totalRoomCount = useMemo(() => rooms.filter((r) => r.active !== false).length, [rooms]);
  const blockRoomCount = useMemo(() => rooms.filter((r) => r.status === 'maintenance').length, [rooms]);

  // Complimentary/White Bill checkouts (added 2026-07-06 alongside the feature itself),
  // bucketed by paidAt same as txAgg above.
  const complimentaryRoomCount = useMemo(() => {
    const c = blank();
    rawTx.filter((t) => t.isWhiteBill).forEach((t) => {
      // Same Business Date preference + UTC/local timezone fallback as txAgg above.
      const date = t.businessDate || (t.paidAt ? toLocalDateStr(new Date(t.paidAt)) : null);
      if (!date) return;
      const m = inBucket(date);
      BUCKETS.forEach(({ key }) => { if (m[key]) c[key] += 1; });
    });
    return c;
  }, [rawTx, inBucket]);

  const roomNights = { today: totalRoomCount * 1, ptd: totalRoomCount * ptdDays, ytd: totalRoomCount * ytdDays };

  // Room Charges / Plan Charges — from accrualByBucket (see above), NOT txAgg: a currently
  // `checkedIn` room now contributes its projected revenue today, same as DayEndReport.jsx.
  // Kept as two separate values (ADR/RevPAR must stay pure room rate, no plan blended in), but
  // folded back together into every revenue TOTAL below — same convention as Day End Report's
  // Total (F) = A+B+C+D+E, which sums Room Sales AND Plan Sale together.
  const roomRevenue  = { today: accrualByBucket.today.room, ptd: accrualByBucket.ptd.room, ytd: accrualByBucket.ytd.room };
  const planRevenue  = { today: accrualByBucket.today.plan, ptd: accrualByBucket.ptd.plan, ytd: accrualByBucket.ytd.plan };
  // "Extra Revenue" = Other Services revenue, same figure as the "Other Charges" row above
  // (transferAgg) — see the removal note on txAgg above for why extraCharges was dropped as the
  // source.
  const extraRevenue = transferAgg;
  // "Total" (Room Charges section subtotal, right above "Total Revenue without Tax") stays scoped
  // to Room + Plan + Cancellation Revenue only — it's this section's own subtotal, not the wider
  // PMS figure. Unaffected by the pmsRevenue change below.
  const roomChargesTotal = blank(); BUCKETS.forEach(({ key }) => { roomChargesTotal[key] = roomRevenue[key] + planRevenue[key]; }); // + Cancellation Revenue, always 0
  // pmsRevenue now also folds in POS to PMS Posting (posAgg) and Other Charges (transferAgg)
  // (2026-09-01, explicit user ask, reverses the 2026-08-22 §100.1 decision to keep them as
  // informational-only rows) — "Total Revenue without Tax"/"PMS Revenue" must include every charge
  // actually posted to the guest's PMS ledger, not just Room + Plan.
  const pmsRevenue   = blank(); BUCKETS.forEach(({ key }) => { pmsRevenue[key] = roomRevenue[key] + planRevenue[key] + posAgg[key] + transferAgg[key]; });
  // Real (cash-basis, settled) hotel tax + estimated tax on still-unbilled checked-in nights, plus
  // restaurant GST on POS-to-Room bills (posGstAgg) and GST on Other Services posted to the ledger
  // (otherGstAgg) — both added 2026-09-01 alongside the pmsRevenue change above, same reasoning:
  // "Total Revenue with Tax" must reflect tax on every charge now counted in pmsRevenue.
  const taxTotal     = blank(); BUCKETS.forEach(({ key }) => { taxTotal[key] = txAgg[key].cgst + txAgg[key].sgst + estimatedGstByBucket[key] + posGstAgg[key] + otherGstAgg[key]; });
  const revWithTax   = blank(); BUCKETS.forEach(({ key }) => { revWithTax[key] = pmsRevenue[key] + taxTotal[key]; });

  const occRate = blank(); BUCKETS.forEach(({ key }) => { occRate[key] = roomNights[key] > 0 ? (occ[key].occ / roomNights[key]) * 100 : 0; });
  const adr     = blank(); BUCKETS.forEach(({ key }) => { adr[key]     = occ[key].occ > 0 ? roomRevenue[key] / occ[key].occ : 0; });
  const revPar  = blank(); BUCKETS.forEach(({ key }) => { revPar[key]  = roomNights[key] > 0 ? roomRevenue[key] / roomNights[key] : 0; });
  const avgGuestPerRoom = blank(); BUCKETS.forEach(({ key }) => { avgGuestPerRoom[key] = occ[key].occ > 0 ? occ[key].pax / occ[key].occ : 0; });

  // Not wrapped in useMemo — its own inputs (roomNights/roomRevenue/etc.) are plain objects
  // rebuilt fresh every render, so memoizing this would never actually skip work.
  const sections = [
    {
      title: 'Room Charges',
      color: '#004d40',
      rows: [
        { label: 'Room Charges', raw: roomRevenue },
        { label: 'Plan Charges', raw: planRevenue,
          tooltip: 'Food-plan charge split out of the settled bill total (HotelTransaction.planCharges) — same Room Sales/Plan Sale split Day End Report uses.' },
        { label: 'Cancellation Revenue', unavailable: true,
          reason: 'This app has no cancellation-fee mechanism for ordinary cancellations — only reservations marked No Show can carry a penalty, tracked separately in No Show Report.' },
        { label: 'Total', bold: true, raw: roomChargesTotal },
        { label: 'Total Revenue without Tax', bold: true, raw: pmsRevenue },
        { label: 'Total Revenue with Tax', bold: true, raw: revWithTax },
        { label: 'POS to PMS Posting', raw: posAgg,
          tooltip: 'Restaurant bills posted to a room via "Post to Room" payment, by bill date.' },
        { label: 'Other Charges', raw: transferAgg,
          tooltip: 'Other Services posted directly to a guest\'s room ledger, by the date each charge was added.' },
      ],
    },
    {
      title: 'Room Summary',
      color: '#00695c',
      isCount: true,
      rows: [
        { label: 'Total Room', raw: { today: totalRoomCount, ptd: totalRoomCount, ytd: totalRoomCount },
          tooltip: 'Live room-master count, as of now — not scaled per period.' },
        { label: 'Block Room', raw: { today: blockRoomCount, ptd: blockRoomCount, ytd: blockRoomCount },
          tooltip: 'Rooms currently Blocked — Maintenance, Renovation, VIP Hold, Inspection, Security, or Other (out of saleable inventory).' },
        { label: 'No. of Guests', raw: { today: occ.today.pax, ptd: occ.ptd.pax, ytd: occ.ytd.pax },
          tooltip: 'Guest-nights across occupied rooms. This schema tracks Adult/Child breakdown per booking, not per night, so it isn\'t split here.' },
        { label: 'Total Available Room Nights', raw: roomNights },
        { label: 'Sold Room', raw: { today: occ.today.occ, ptd: occ.ptd.occ, ytd: occ.ytd.occ } },
        { label: 'Day Use Room', unavailable: true, reason: 'No day-use / short-stay concept exists in this booking schema.' },
        { label: 'Complimentary Room', raw: complimentaryRoomCount, tooltip: 'Checkouts settled as Complimentary Room, by bill date (see Complimentary Room Report).' },
        { label: 'No Show Rooms', raw: bookingCounts.noShow, tooltip: 'Reservations marked No Show, by the date they were marked (see No Show Report).' },
        { label: 'Average Guest Per Room', raw: avgGuestPerRoom, decimals: 2 },
        { label: 'No of Reservations (Confirm)', raw: bookingCounts.confirm, tooltip: 'Bookings made in "Reservation" mode, by booking date.' },
        { label: 'No of Reservations (Unconfirm)', unavailable: true, reason: 'This app has no tentative/unconfirmed booking state — every reservation is immediately confirmed.' },
        { label: 'No of Walkins', raw: bookingCounts.walkin, tooltip: 'Bookings made in "Direct" (walk-in) mode, by booking date.' },
      ],
    },
    {
      title: 'Statistics',
      color: '#e65100',
      rows: [
        { label: 'Occupancy Rate (%)', raw: occRate, isPct: true },
        { label: 'Average Daily Rate (ADR)', raw: adr },
        { label: 'Revenue Per Available Room (RevPAR)', raw: revPar },
      ],
    },
    {
      title: 'Revenue Summary (without tax)',
      color: '#2e7d32',
      rows: [
        { label: 'Room Revenue', raw: roomRevenue },
        { label: 'Plan Revenue', raw: planRevenue },
        { label: 'POS to PMS Posting', raw: posAgg,
          tooltip: 'Restaurant bills posted to a room via "Post to Room" payment — same figure as "POS to PMS Posting" above.' },
        { label: 'Extra Revenue', raw: extraRevenue,
          tooltip: 'Other Services posted directly to a guest\'s room ledger — same figure as "Other Charges" above.' },
        { label: 'PMS Revenue', bold: true, raw: pmsRevenue,
          tooltip: 'Room + Plan + POS to PMS Posting + Extra Revenue (2026-09-01) — ties out to the sum of the rows above.' },
      ],
    },
  ];

  const isFetching = loading || posLoading;

  const KPI = [
    { label: "Today's Occupancy", value: pct(occRate.today), color: '#004d40', Icon: MeetingRoomRoundedIcon },
    { label: "Today's ADR", value: rupee(adr.today), color: '#00796b', Icon: PaidRoundedIcon },
    { label: "Today's RevPAR", value: rupee(revPar.today), color: '#e65100', Icon: PercentRoundedIcon },
    { label: "Today's Guests", value: count(occ.today.pax), color: '#6a1b9a', Icon: GroupRoundedIcon },
    { label: "Today's Revenue", value: rupee(revWithTax.today), color: '#2e7d32', Icon: PaidRoundedIcon },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = { fontWeight: 700, fontSize: '0.72rem', py: 0.8, bgcolor: '#004d40', color: '#fff !important', textAlign: 'center' };
  const sectionHdr = (color) => ({ fontWeight: 800, fontSize: '0.74rem', py: 0.7, px: 1, bgcolor: alpha(color, 0.12), color });
  const labelSx = { py: 0.5, px: 1, fontSize: '0.74rem', textAlign: 'left' };
  const cellSx  = { py: 0.5, px: 1, fontSize: '0.74rem', textAlign: 'right', whiteSpace: 'nowrap' };

  // section is optional (defaults undefined) so any other future call site that only has a row in
  // scope still works — section.isCount is the only source that actually gets set today (on the
  // "Room Summary" section object, not per-row; row.isCount is kept as a per-row override for a
  // future section that mixes counts with currency). decimals is checked before isCount so a
  // count-section row that still needs a non-integer figure (e.g. "Average Guest Per Room") isn't
  // wrongly rounded to a whole number.
  function formatVal(row, key, section) {
    const v = row.raw[key];
    if (row.isPct) return pct(v);
    if (row.decimals != null) return v.toFixed(row.decimals);
    if (row.isCount || section?.isCount) return count(Math.round(v));
    return rupee(v);
  }

  function buildExportRows() {
    const out = [];
    sections.forEach((section) => {
      out.push({ label: section.title, today: '', ptd: '', ytd: '' });
      section.rows.forEach((row) => {
        out.push({
          label: row.label,
          today: row.unavailable ? 'N/A' : formatVal(row, 'today', section),
          ptd:   row.unavailable ? 'N/A' : formatVal(row, 'ptd', section),
          ytd:   row.unavailable ? 'N/A' : formatVal(row, 'ytd', section),
        });
      });
    });
    return out;
  }

  function exportSubtitle() {
    return `As on: ${fmtD(asOnDate)}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Manager Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `manager-report-${asOnDate}.xlsx`,
        sheetName: 'Manager Report',
        title: 'Manager Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Manager Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={fmtD(asOnDate)} size="small" sx={{ fontWeight: 700, bgcolor: alpha('#004d40', 0.1), color: '#004d40' }} />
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

              {/* ── Filter — a single "as on" date drives all three buckets ── */}
              <Grid container spacing={1.5} alignItems="flex-end">
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>As on Date</Typography>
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
              </Grid>
              <Typography variant="caption" color="text.secondary">
                As on Date {fmtD(asOnDate)} · PTD {fmtD(monthStart)} · YTD {fmtD(fyStart)}
              </Typography>

              {/* ── Table — contained horizontal scroll on narrow screens (agent.md §10) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', minWidth: 640 }}>
                  <colgroup>
                    <col style={{ width: 280 }} />
                    {BUCKETS.map((b) => <col key={b.key} style={{ width: 130 }} />)}
                  </colgroup>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={HDR}>Particulars</TableCell>
                      {BUCKETS.map((b) => <TableCell key={b.key} sx={HDR}>{b.label} (Rs)</TableCell>)}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {sections.map((section) => (
                      <Fragment key={section.title}>
                        <TableRow>
                          <TableCell colSpan={4} sx={sectionHdr(section.color)}>{section.title}</TableCell>
                        </TableRow>
                        {section.rows.map((row) => (
                          <TableRow key={row.label} sx={row.bold ? { bgcolor: alpha(section.color, 0.05) } : undefined}>
                            <TableCell sx={{ ...labelSx, fontWeight: row.bold ? 700 : 400 }}>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                <span>{row.label}</span>
                                {row.tooltip && (
                                  <Tooltip title={row.tooltip} arrow placement="top">
                                    <InfoOutlinedIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
                                  </Tooltip>
                                )}
                              </Stack>
                            </TableCell>
                            {row.unavailable ? (
                              <TableCell colSpan={3} sx={cellSx}>
                                <Tooltip title={row.reason} arrow placement="top">
                                  <Box component="span" sx={{ color: 'text.disabled', display: 'inline-flex', alignItems: 'center', gap: 0.3, justifyContent: 'flex-end', width: '100%' }}>
                                    — <InfoOutlinedIcon sx={{ fontSize: 12 }} />
                                  </Box>
                                </Tooltip>
                              </TableCell>
                            ) : (
                              BUCKETS.map((b) => (
                                <TableCell key={b.key} sx={{ ...cellSx, fontWeight: row.bold ? 700 : 400 }}>
                                  {formatVal(row, b.key, section)}
                                </TableCell>
                              ))
                            )}
                          </TableRow>
                        ))}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              {isFetching && (
                <Typography variant="caption" color="text.disabled">Refreshing…</Typography>
              )}

            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
