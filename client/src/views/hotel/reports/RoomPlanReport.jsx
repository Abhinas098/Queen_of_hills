import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchFoodPlans, fetchRoomCategories, fetchRooms } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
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
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';

// Deep-orange gradient reused from FoodPlan.jsx master (agent.md §9b — ties this report
// visually to the module it reports on) rather than inventing a new unrelated color.
const HEADER_GRADIENT = 'linear-gradient(135deg, #bf360c 0%, #f4511e 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];
const PLAN_PALETTE = ['#1565c0', '#00838f', '#6a1b9a', '#e65100', '#2e7d32', '#ad1457', '#4527a0'];

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',   header: '#',              align: 'center', width: 5  },
  { key: 'room',  header: 'Room',           align: 'left',   width: 12 },
  { key: 'type',  header: 'Room Type',      align: 'left',   width: 18 },
  { key: 'guest', header: 'Guest/Company',  align: 'left',   width: 24 },
  { key: 'plan',  header: 'Food Plan',      align: 'center', width: 14 },
  { key: 'arr',   header: 'Arrival',        align: 'center', width: 12 },
  { key: 'dep',   header: 'Departure',      align: 'center', width: 12 },
  { key: 'pax',   header: 'Pax',            align: 'center', width: 8  },
  { key: 'extA',  header: 'Ext. Adult',     align: 'center', width: 11 },
  { key: 'extC',  header: 'Ext. Child',     align: 'center', width: 11 },
];

export default function RoomPlanReport() {
  const dispatch       = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings    = useSelector((s) => s.hotel.bookings);
  const roomCategories = useSelector((s) => s.hotel.roomCategories);
  const foodPlans      = useSelector((s) => s.hotel.foodPlans);
  const loading        = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchRooms());
    dispatch(fetchRoomCategories());
    dispatch(fetchFoodPlans());
    // Fetches every booking regardless of status — the ROWS filter below (and its own comment)
    // decides which statuses are eligible; asOnDate's date-overlap check decides visibility.
    dispatch(fetchBookings({}));
  }, [dispatch]);

  const today = new Date().toISOString().split('T')[0];

  const planColor = useMemo(() => {
    const map = new Map();
    foodPlans.forEach((p, i) => map.set(p.code, PLAN_PALETTE[i % PLAN_PALETTE.length]));
    return (code) => map.get(code) || '#546e7a';
  }, [foodPlans]);

  // ── Filters ──────────────────────────────────────────────────────────────
  // Declared before ROWS below — the Food Plan shown per row depends on which date is being
  // filtered (see the ROWS comment), so ROWS itself needs asOnDate as a dependency.
  const [asOnDate, setAsOnDate]             = useState(today);
  const [roomSearch, setRoomSearch]         = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [guestSearch, setGuestSearch]       = useState('');
  const [planFilter, setPlanFilter]         = useState('');
  const [page, setPage]                     = useState(0);
  const [rpp, setRpp]                       = useState(10);
  const [filtersOpen, setFiltersOpen]       = useState(false);

  // ── Flatten bookings into report rows — one row PER ROOM, not one row per
  //    booking with rooms comma-joined. A linked-room booking (e.g. rooms 101, 104, 601)
  //    now produces 3 separate rows, each showing that single room's number/type, so a
  //    Room No. search finds the exact room instead of matching a merged string.
  //    Guest-level fields (pax/ext. adult/ext. child) are duplicated across every room-row
  //    of the same booking so each row reads correctly on its own — KPI/footer totals below
  //    de-duplicate by bookingId so a 3-room booking still only counts once.
  //
  //    Food Plan is DATE-DEPENDENT, not a fixed booking-level value (2026-07-13) — a booking can
  //    carry different food plans across its stay via per-night ratePeriods (agent.md §20.15,
  //    e.g. AP from 12/07 then CP from 14/07). The row's Food Plan must reflect whichever plan is
  //    active ON THE FILTERED "As On Date", not always the first period — same "active period
  //    covering a target date" pattern already established in CompanyInHouseReport.jsx (there it's
  //    always `today`; here it's the report's own `asOnDate` filter, so it recomputes as the user
  //    changes dates). Falls back to the first period, then the booking-level `foodPlan`, if no
  //    period actually covers asOnDate (e.g. asOnDate outside the stay — can still happen since
  //    the room-level filter below is inclusive of the whole stay range). ──
  const ROWS = useMemo(() => {
    const out = [];
    rawBookings
      // checkedOut included (2026-08-12 fix) — this used to only admit 'reservation'/'checkedIn',
      // so once a room was billed and checked out, its booking vanished from the report for EVERY
      // asOnDate, including past dates squarely inside its arrivalDate–departureDate range (which
      // persists unchanged after checkout — see hotelBillingController's checkout handlers). The
      // date-overlap filter below (asOnDate between arrival/departure) is what actually decides
      // whether a row shows for a given date — this status gate should only exclude bookings that
      // never really occupied a room at all (cancelled/noShow), not ones that did and left.
      .filter((b) => b.status === 'reservation' || b.status === 'checkedIn' || b.status === 'checkedOut')
      .forEach((b) => {
        const rooms = [b.room, ...(b.linkedRooms || [])].filter(Boolean);

        // Rate periods are date-contiguous (agent.md §20.15) — one period's toDate equals the
        // next period's fromDate on the handover day (e.g. AP 14/07→15/07, then CP 15/07→17/07).
        // A plain "f <= asOnDate <= t" .find() matches BOTH periods on that boundary date and
        // always returns the FIRST (older) one — asOnDate=15/07 above would wrongly show AP
        // instead of CP. Fixed by picking the period with the LATEST fromDate that has already
        // started by asOnDate — the boundary date belongs to the period beginning on it, not the
        // one ending on it (same "night belongs to its start date" convention used everywhere
        // else nights/rates are computed in this codebase).
        let activePeriod = null;
        (b.ratePeriods || []).forEach((p) => {
          const f = p.fromDate ? String(p.fromDate).slice(0, 10) : null;
          if (f && f <= asOnDate && (!activePeriod || f > String(activePeriod.fromDate).slice(0, 10))) {
            activePeriod = p;
          }
        });
        activePeriod = activePeriod || b.ratePeriods?.[0] || null;

        // A booking's plan for the active period — bookings whose linked rooms carry a
        // *different* plan per room (linkedRoomFoodPlans[]) still get bucketed by this one
        // plan; splitting per-room-plan would turn this into a per-room-night report instead
        // of the one-row-per-guest list the reference layout shows.
        const plan = activePeriod?.foodPlan || b.foodPlan || null;
        const planCode = plan?.code || 'NP';
        const planName = plan?.name || 'No Plan';

        const childCount = (b.additionalGuests || []).filter((g) => String(g.type).toLowerCase() === 'child').length;
        const adultCount = (b.additionalGuests || []).filter((g) => String(g.type).toLowerCase() !== 'child').length;

        const base = {
          bookingId: b._id,
          guest: b.guestName || '', company: b.companyName || '',
          arrival:   b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : '',
          departure: b.departureDate ? String(b.departureDate).slice(0, 10) : '',
          pax: Number(b.pax) || 1,
          extAdult: adultCount, extChild: childCount,
          planCode, planName,
        };

        const roomList = rooms.length ? rooms : [null];
        roomList.forEach((r, idx) => {
          out.push({
            ...base,
            id: `${b._id}-${idx}`,
            roomNumber: r?.roomNumber || '—',
            roomType:   r?.roomCategory?.name || '—',
          });
        });
      });
    return out;
  }, [rawBookings, asOnDate]);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (asOnDate && !(r.arrival && r.departure && r.arrival <= asOnDate && asOnDate <= r.departure)) return false;
    if (roomSearch && !r.roomNumber.toLowerCase().includes(roomSearch.toLowerCase())) return false;
    if (roomTypeFilter && r.roomType !== roomTypeFilter) return false;
    if (planFilter && r.planCode !== planFilter) return false;
    if (guestSearch) {
      const q = guestSearch.toLowerCase();
      if (!r.guest.toLowerCase().includes(q) && !r.company.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [ROWS, asOnDate, roomSearch, roomTypeFilter, guestSearch, planFilter]);

  useMemo(() => { setPage(0); }, [asOnDate, roomSearch, roomTypeFilter, guestSearch, planFilter]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() {
    setAsOnDate(today); setRoomSearch(''); setRoomTypeFilter(''); setGuestSearch(''); setPlanFilter('');
  }
  const filtersActive = roomSearch || roomTypeFilter || guestSearch || planFilter || asOnDate !== today;

  // Distinct bookings represented in the filtered (room-level) rows — a 3-room booking
  // must still count as ONE guest/pax entry in the KPIs and footer totals below.
  const uniqueBookings = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => { if (!map.has(r.bookingId)) map.set(r.bookingId, r); });
    return Array.from(map.values());
  }, [filtered]);

  // ── Plan-wise summary (mirrors the reference screenshot's little AP/CP/EP/MAP
  //    legend table) — every active master plan shown, even with 0 current guests ──
  const planSummary = useMemo(() => {
    const map = new Map();
    foodPlans.forEach((p) => map.set(p.code, { code: p.code, name: p.name, guests: 0, pax: 0 }));
    uniqueBookings.forEach((r) => {
      if (!map.has(r.planCode)) map.set(r.planCode, { code: r.planCode, name: r.planName, guests: 0, pax: 0 });
      const s = map.get(r.planCode);
      s.guests += 1; s.pax += r.pax;
    });
    return Array.from(map.values());
  }, [foodPlans, uniqueBookings]);

  const totalPax      = uniqueBookings.reduce((s, r) => s + r.pax, 0);
  const totalExtAdult = uniqueBookings.reduce((s, r) => s + r.extAdult, 0);
  const totalExtChild = uniqueBookings.reduce((s, r) => s + r.extChild, 0);
  const totalRooms    = filtered.filter((r) => r.roomNumber !== '—').length;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      room: r.roomNumber,
      type: r.roomType,
      guest: r.company ? `${r.guest} / ${r.company}` : r.guest,
      plan: r.planName,
      arr: fmtD(r.arrival),
      dep: fmtD(r.departure),
      pax: r.pax,
      extA: r.extAdult || '—',
      extC: r.extChild || '—',
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', room: '', type: '', guest: '', plan: 'Total', arr: '', dep: '',
      pax: totalPax, extA: totalExtAdult || '—', extC: totalExtChild || '—',
    };
  }

  function exportSubtitle() {
    return `As on: ${fmtD(asOnDate)} · ${uniqueBookings.length} guest${uniqueBookings.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Room Plan Report',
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
        fileName: `room-plan-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Room Plan',
        title: 'Room Plan Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const KPI = [
    { label: 'Guests',      value: uniqueBookings.length, color: '#bf360c', Icon: GroupRoundedIcon },
    { label: 'Rooms',       value: totalRooms,       color: '#1565c0', Icon: MeetingRoomRoundedIcon },
    { label: 'Total Pax',   value: totalPax,         color: '#00838f', Icon: GroupRoundedIcon },
    { label: 'Ext. Adults', value: totalExtAdult,    color: '#6a1b9a', Icon: PersonAddAlt1RoundedIcon },
    { label: 'Ext. Children', value: totalExtChild,  color: '#2e7d32', Icon: PersonAddAlt1RoundedIcon },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.72rem', py: 1, px: 0.9,
    bgcolor: '#bf360c', color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', whiteSpace: 'nowrap', overflow: 'hidden', textAlign: 'center' };

  const COLS = [
    { key: 'sno',     label: '#',              w: '4%'  },
    { key: 'room',    label: 'Room',            w: '9%'  },
    { key: 'type',    label: 'Room Type',       w: '13%' },
    { key: 'guest',   label: 'Guest / Company', w: '20%' },
    { key: 'plan',    label: 'Food Plan',        w: '13%' },
    { key: 'arr',     label: 'Arrival',          w: '10%' },
    { key: 'dep',     label: 'Departure',        w: '10%' },
    { key: 'pax',     label: 'Pax',              w: '7%'  },
    { key: 'extA',    label: 'Ext. Adult',       w: '7%'  },
    { key: 'extC',    label: 'Ext. Child',       w: '7%'  },
  ];

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Room Plan Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${uniqueBookings.length} guest${uniqueBookings.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#bf360c', 0.1), color: '#bf360c' }} />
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

              {/* ── KPI summary cards ── */}
              <Grid container spacing={1.5}>
                {KPI.map(({ label, value, color, Icon }) => (
                  <Grid key={label} size={{ xs: 6, sm: 4, md: 2.4 }}>
                    <Box sx={{
                      p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(color, 0.24),
                      bgcolor: alpha(color, 0.06), display: 'flex', alignItems: 'center', gap: 1.25,
                    }}>
                      <Box sx={{ width: 36, height: 36, borderRadius: 2, flexShrink: 0, bgcolor: alpha(color, 0.14), display: 'grid', placeItems: 'center' }}>
                        <Icon sx={{ fontSize: 19, color }} />
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: 17, fontWeight: 800, color, lineHeight: 1.15 }}>{value}</Typography>
                        <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>{label}</Typography>
                      </Box>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Plan-wise summary strip (mirrors the reference's AP/CP/EP/MAP legend) ── */}
              {planSummary.length > 0 && (
                <Stack direction="row" spacing={1} flexWrap="wrap" gap={1}>
                  <RestaurantMenuRoundedIcon sx={{ fontSize: 18, color: 'text.disabled', alignSelf: 'center' }} />
                  {planSummary.map((p) => (
                    <Chip
                      key={p.code}
                      label={`${p.code} · ${p.guests} guest${p.guests !== 1 ? 's' : ''} · ${p.pax} pax`}
                      size="small"
                      sx={{
                        fontWeight: 700, fontSize: 11, height: 26,
                        bgcolor: alpha(planColor(p.code), p.guests > 0 ? 0.12 : 0.05),
                        color: p.guests > 0 ? planColor(p.code) : 'text.disabled',
                      }}
                    />
                  ))}
                </Stack>
              )}

              {/* ── Filters (collapsible — matches BillingRegister.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#bf360c', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#bf360c', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#bf360c' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#bf360c' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#bf360c' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>As On Date</Typography>
                          <TextField fullWidth size="small" type="date" value={asOnDate}
                            onChange={(e) => setAsOnDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room No.</Typography>
                          <TextField fullWidth size="small" placeholder="Search room…" value={roomSearch}
                            onChange={(e) => setRoomSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><MeetingRoomRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room Type</Typography>
                          <TextField fullWidth select size="small" value={roomTypeFilter}
                            onChange={(e) => setRoomTypeFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Types</MenuItem>
                            {roomCategories.map((c) => (
                              <MenuItem key={c._id} value={c.name}>{c.name}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Food Plan</Typography>
                          <TextField fullWidth select size="small" value={planFilter}
                            onChange={(e) => setPlanFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Plans</MenuItem>
                            {foodPlans.map((p) => (
                              <MenuItem key={p._id} value={p.code}>{p.code} — {p.name}</MenuItem>
                            ))}
                            {!foodPlans.some((p) => p.code === 'NP') && (
                              <MenuItem value="NP">NP — No Plan</MenuItem>
                            )}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest / Company</Typography>
                          <TextField fullWidth size="small" placeholder="Search guest or company…" value={guestSearch}
                            onChange={(e) => setGuestSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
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
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 900 }}>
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
                            <RestaurantMenuRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading room plan data…' : 'No bookings found for this date'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Reserved, checked-in, and checked-out guests occupying a room on the selected date will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#bf360c', 0.025);
                          const pc = planColor(r.planCode);
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#bf360c', 0.06) } }}>
                              <TableCell sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.roomNumber}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.roomType}</TableCell>
                              <TableCell sx={DW}>
                                <Typography sx={{ fontSize: '0.74rem', fontWeight: 600 }}>{r.guest}</Typography>
                                {r.company && (
                                  <Typography sx={{ fontSize: '0.68rem', color: 'text.secondary' }}>{r.company}</Typography>
                                )}
                              </TableCell>
                              <TableCell sx={DN}>
                                <Chip size="small" label={r.planCode}
                                  sx={{ fontWeight: 700, fontSize: 10.5, height: 22, bgcolor: alpha(pc, 0.12), color: pc }} />
                              </TableCell>
                              <TableCell sx={DN}>{fmtD(r.arrival)}</TableCell>
                              <TableCell sx={DN}>{fmtD(r.departure)}</TableCell>
                              <TableCell sx={{ ...DN, fontWeight: 700 }}>{r.pax}</TableCell>
                              <TableCell sx={DN}>{r.extAdult || '—'}</TableCell>
                              <TableCell sx={DN}>{r.extChild || '—'}</TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row — always the full filtered set, not just the current page */}
                        <TableRow sx={{ bgcolor: alpha('#bf360c', 0.09) }}>
                          <TableCell colSpan={7} sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {uniqueBookings.length} guest{uniqueBookings.length !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="center" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{totalPax}</Typography>
                          </TableCell>
                          <TableCell align="center" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{totalExtAdult || '—'}</Typography>
                          </TableCell>
                          <TableCell align="center" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{totalExtChild || '—'}</Typography>
                          </TableCell>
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
                    {Array.from({ length: totalPages }, (_, idx) => idx).map((item) => (
                      <Button key={item} size="small" variant={item === page ? 'contained' : 'outlined'}
                        onClick={() => setPage(item)}
                        sx={{
                          minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', fontWeight: 700,
                          ...(item === page ? { background: HEADER_GRADIENT, color: '#fff' } : { borderColor: 'divider', color: 'text.secondary' }),
                        }}>
                        {item + 1}
                      </Button>
                    ))}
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
                  <Typography variant="caption" color="text.secondary">Showing all {filtered.length} records</Typography>
                )}
              </Stack>

            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
