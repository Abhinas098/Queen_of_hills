import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchRoomCategories } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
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

const HEADER_GRADIENT = 'linear-gradient(135deg, #283593 0%, #3f51b5 100%)';
const IN_HOUSE_COLOR  = '#2e7d32';   // matches HotelDashboard "Vacant Clean" calm-green tone
const DUE_OUT_COLOR   = '#ad1457';   // matches HotelDashboard "Due Checkout" magenta tone (2026-09-01)
const PAGE_OPTIONS     = [10, 50, 100, 'ALL'];

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',     header: '#',            align: 'center', width: 5  },
  { key: 'room',    header: 'Room',         align: 'left',   width: 12 },
  { key: 'type',    header: 'Room Type',    align: 'left',   width: 18 },
  { key: 'guest',   header: 'Guest Name',   align: 'left',   width: 20 },
  { key: 'company', header: 'Company',      align: 'left',   width: 18 },
  { key: 'adt',     header: 'Adt',          align: 'center', width: 6  },
  { key: 'chd',     header: 'Chd',          align: 'center', width: 6  },
  { key: 'arr',     header: 'Arrival',      align: 'center', width: 12 },
  { key: 'dep',     header: 'Departure',    align: 'center', width: 12 },
  { key: 'status',  header: 'Status',       align: 'center', width: 14 },
  { key: 'plan',    header: 'Plan Code',    align: 'center', width: 10 },
  { key: 'rate',    header: 'Plan Rate',    align: 'right',  width: 12 },
  { key: 'amount',  header: 'Plan Amount',  align: 'right',  width: 13 },
];

// ── Column config — % widths sum to 100 (agent.md §17 full-width table pattern) ──
const COLS = [
  { key: 'sno',     label: '#',            w: '3%',    align: 'center' },
  { key: 'room',    label: 'Room',          w: '8%',   align: 'left'   },
  { key: 'type',    label: 'Room Type',     w: '11%',  align: 'left'   },
  { key: 'guest',   label: 'Guest Name',    w: '15%',  align: 'left'   },
  { key: 'company', label: 'Company',       w: '10%',  align: 'left'   },
  { key: 'adt',     label: 'Adt',           w: '4%',   align: 'center' },
  { key: 'chd',     label: 'Chd',           w: '4%',   align: 'center' },
  { key: 'arr',     label: 'Arrival',       w: '7%',   align: 'center' },
  { key: 'dep',     label: 'Departure',     w: '7%',   align: 'center' },
  { key: 'status',  label: 'Status',        w: '9%',   align: 'center' },
  { key: 'plan',    label: 'Plan Code',     w: '7%',   align: 'center' },
  { key: 'rate',    label: 'Plan Rate',     w: '7.5%', align: 'right'  },
  { key: 'amount',  label: 'Plan Amount',   w: '7.5%', align: 'right'  },
];

export default function CompanyInHouseReport() {
  const dispatch       = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings    = useSelector((s) => s.hotel.bookings);
  const roomCategories = useSelector((s) => s.hotel.roomCategories);
  const loading        = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchBookings({ status: 'checkedIn' }));
    dispatch(fetchRoomCategories());
  }, [dispatch]);

  const today = new Date().toISOString().split('T')[0];

  // ── Flatten raw bookings into report rows ──────────────────────────────────
  const ROWS = useMemo(() => rawBookings.map((b) => {
    const rooms       = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
    const roomNumbers = rooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—';
    const roomTypes   = rooms.map((r) => r.roomCategory?.name).filter(Boolean).join(', ') || '—';

    const arrival   = b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : '';
    const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : '';
    const isDueOut  = departure === today;

    // Active rate period = the one covering today, else the first period (agent.md §20.15).
    // Periods are date-contiguous — one period's toDate equals the next's fromDate on the
    // handover day, so a plain "f <= today <= t" .find() matches BOTH periods on that boundary
    // and always returns the FIRST (older) one (same bug as RoomPlanReport.jsx's asOnDate
    // version — fixed there 2026-07-15). Fixed the same way: pick the period with the LATEST
    // fromDate that has already started by today — the boundary date belongs to the period
    // beginning on it, not the one ending on it.
    let activePeriod = null;
    (b.ratePeriods || []).forEach((p) => {
      const f = p.fromDate ? String(p.fromDate).slice(0, 10) : null;
      if (f && f <= today && (!activePeriod || f > String(activePeriod.fromDate).slice(0, 10))) {
        activePeriod = p;
      }
    });
    activePeriod = activePeriod || b.ratePeriods?.[0] || null;

    // Pax must come from the SAME active period as everything else in this row — ratePeriods
    // carry their own per-night pax (agent.md §20.15, "Room-Tagged Rate Periods"; e.g. edited via
    // the per-period guest-count field in HotelRoomBookingDialog/HotelEditBookingDialog), which is
    // the authoritative current occupancy. Reading the top-level booking.pax instead (as this used
    // to) shows a stale/default count whenever a period's pax was edited independently — this was
    // the actual remaining bug behind the wrong Adt/Chd figures.
    const periodPax  = activePeriod ? Number(activePeriod.pax) || 1 : Number(b.pax) || 1;
    const childCount = (b.additionalGuests || []).filter((g) => String(g.type).toLowerCase() === 'child').length;
    const adultCount = Math.max(periodPax - childCount, 1);

    const planCode = activePeriod?.foodPlan?.code || b.foodPlan?.code || '—';

    // Plan Rate = the food PLAN's own per-night surcharge alone (planCharge) — deliberately
    // excluding the room's own rate. Two earlier attempts combined roomRate + planCharge here,
    // matching how other dialogs show a blended "nightly rate" line on an invoice — but the user
    // explicitly clarified this column means the plan's own charge only (e.g. ₹300/night for AP),
    // not the room tariff. A period with no food plan shows "—" (0), not a fallback to room rate.
    const planRate = activePeriod
      ? Number(activePeriod.planCharge) || 0
      : Number(b.foodPlan?.extraCharge) || 0;

    // Plan Amount stays the active period's full computed total — (roomRate + planCharge) ×
    // nights × (1 − discount%) — a deliberately DIFFERENT, larger figure than Plan Rate now that
    // Plan Rate is plan-only; this is what keeps the "Total Tariff" KPI/grand-total row meaningful
    // (it sums this same field, and must still represent the real total tariff, not just the sum
    // of meal-plan surcharges).
    const planAmount = activePeriod
      ? Number(activePeriod.amount) || 0
      : (Number(b.room?.rate) || 0) * (Number(b.nights) || 1);

    return {
      id: b._id,
      roomNumbers, roomTypes,
      roomCount: rooms.length,
      guest: b.guestName || '',
      company: b.companyName || '',
      adults: adultCount,
      children: childCount,
      arrival, departure, isDueOut,
      planCode, planRate, planAmount,
    };
  }), [rawBookings, today]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [asOnDate, setAsOnDate]           = useState(today);
  const [roomSearch, setRoomSearch]       = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [guestSearch, setGuestSearch]     = useState('');
  const [arrivalFilter, setArrivalFilter] = useState('');
  const [page, setPage]                   = useState(0);
  const [rpp, setRpp]                     = useState(10);
  const [filtersOpen, setFiltersOpen]     = useState(false);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (asOnDate && !(r.arrival && r.departure && r.arrival <= asOnDate && asOnDate <= r.departure)) return false;
    if (roomSearch && !r.roomNumbers.toLowerCase().includes(roomSearch.toLowerCase())) return false;
    if (roomTypeFilter && !r.roomTypes.toLowerCase().includes(roomTypeFilter.toLowerCase())) return false;
    if (guestSearch && !r.guest.toLowerCase().includes(guestSearch.toLowerCase())) return false;
    if (arrivalFilter && r.arrival !== arrivalFilter) return false;
    return true;
  }), [ROWS, asOnDate, roomSearch, roomTypeFilter, guestSearch, arrivalFilter]);

  useMemo(() => { setPage(0); }, [asOnDate, roomSearch, roomTypeFilter, guestSearch, arrivalFilter]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() {
    setAsOnDate(today); setRoomSearch(''); setRoomTypeFilter(''); setGuestSearch(''); setArrivalFilter('');
  }
  const filtersActive = roomSearch || roomTypeFilter || guestSearch || arrivalFilter || asOnDate !== today;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      room: r.roomNumbers,
      type: r.roomTypes,
      guest: r.guest,
      company: r.company || '—',
      adt: r.adults,
      chd: r.children || '—',
      arr: fmtD(r.arrival),
      dep: fmtD(r.departure),
      status: r.isDueOut ? 'Due Out Today' : 'In House',
      plan: r.planCode,
      rate: r.planRate > 0 ? money(r.planRate) : '—',
      amount: r.planAmount > 0 ? money(r.planAmount) : '—',
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', room: '', type: '', guest: '', company: '', adt: totalAdults, chd: totalChildren || '—',
      arr: '', dep: '', status: '', plan: 'Total', rate: '', amount: money(totalTariff),
    };
  }

  function exportSubtitle() {
    return `As on: ${fmtD(asOnDate)} · ${filtered.length} guest${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Company In-House Report',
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
        fileName: `company-in-house-report-${today}.xlsx`,
        sheetName: 'Company In-House',
        title: 'Company In-House Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  // ── KPI summary (real numbers off the filtered set — not fabricated) ──────
  const totalRoomsOccupied = filtered.reduce((s, r) => s + r.roomCount, 0);
  const totalAdults        = filtered.reduce((s, r) => s + r.adults, 0);
  const totalChildren      = filtered.reduce((s, r) => s + r.children, 0);
  const dueOutToday        = filtered.filter((r) => r.isDueOut).length;
  const totalTariff        = filtered.reduce((s, r) => s + r.planAmount, 0);

  const KPI = [
    { label: 'In-House Guests',   value: filtered.length,        color: '#283593', Icon: HotelRoundedIcon },
    { label: 'Rooms Occupied',    value: totalRoomsOccupied,     color: '#1565c0', Icon: MeetingRoomRoundedIcon },
    { label: 'Adults / Children', value: `${totalAdults} / ${totalChildren}`, color: '#00838f', Icon: GroupRoundedIcon },
    { label: 'Due Out Today',     value: dueOutToday,            color: DUE_OUT_COLOR, Icon: LogoutRoundedIcon },
    { label: 'Total Tariff',      value: money(totalTariff),     color: '#2e7d32', Icon: EventAvailableRoundedIcon },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark grey
  // color specifically on `.MuiTableCell-head` with higher specificity than a plain
  // sx color — `!important` is required to actually win against that theme rule.
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 0.9,
    bgcolor: '#283593', color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', whiteSpace: 'nowrap', overflow: 'hidden' };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Company In-House Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} guest${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#283593', 0.1), color: '#283593' }} />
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
                      <Box sx={{
                        width: 36, height: 36, borderRadius: 2, flexShrink: 0,
                        bgcolor: alpha(color, 0.14), display: 'grid', placeItems: 'center',
                      }}>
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

              {/* ── Filters (collapsible — matches BillingRegister.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#283593', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#283593', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#283593' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#283593' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#283593' }} />}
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
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest Name</Typography>
                          <TextField fullWidth size="small" placeholder="Search guest…" value={guestSearch}
                            onChange={(e) => setGuestSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2.4 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Arrival Date</Typography>
                          <TextField fullWidth size="small" type="date" value={arrivalFilter}
                            onChange={(e) => setArrivalFilter(e.target.value)} InputLabelProps={{ shrink: true }}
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

              {/* ── Table — contained horizontal scroll on narrow screens instead of
                   squishing 13 columns unreadably (agent.md §10 responsive rule) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 980 }}>
                  <colgroup>
                    {COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}
                  </colgroup>

                  <TableHead>
                    <TableRow>
                      {COLS.map((c) => (
                        <TableCell key={c.key} align={c.align} sx={{ ...HDR, width: c.w }}>{c.label}</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {pageRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={COLS.length}>
                          <Box sx={{ py: 7, textAlign: 'center' }}>
                            <HotelRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading in-house guests…' : 'No in-house guests found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Guests currently checked in will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = r.isDueOut
                            ? alpha(DUE_OUT_COLOR, 0.055)
                            : i % 2 === 0 ? '#fff' : alpha('#283593', 0.025);

                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#283593', 0.07) } }}>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.roomNumbers}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.roomTypes}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 600 }}>{r.guest}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.company || '—'}</TableCell>
                              <TableCell align="center" sx={DN}>{r.adults}</TableCell>
                              <TableCell align="center" sx={DN}>{r.children || '—'}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.arrival)}</TableCell>
                              <TableCell align="center" sx={{ ...DN, fontWeight: r.isDueOut ? 700 : 'inherit', color: r.isDueOut ? DUE_OUT_COLOR : 'inherit' }}>
                                {fmtD(r.departure)}
                              </TableCell>
                              <TableCell align="center" sx={DN}>
                                <Chip
                                  size="small"
                                  label={r.isDueOut ? 'Due Out Today' : 'In House'}
                                  sx={{
                                    fontWeight: 700, fontSize: 10, height: 22,
                                    bgcolor: alpha(r.isDueOut ? DUE_OUT_COLOR : IN_HOUSE_COLOR, 0.1),
                                    color: r.isDueOut ? DUE_OUT_COLOR : IN_HOUSE_COLOR,
                                  }}
                                />
                              </TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.secondary' }}>{r.planCode}</TableCell>
                              <TableCell align="right" sx={DN}>{r.planRate > 0 ? money(r.planRate) : '—'}</TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: '#2e7d32' }}>
                                {r.planAmount > 0 ? money(r.planAmount) : '—'}
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row */}
                        <TableRow sx={{ bgcolor: alpha('#283593', 0.09) }}>
                          <TableCell colSpan={5} sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {filtered.length} guest{filtered.length !== 1 ? 's' : ''} · {totalRoomsOccupied} room{totalRoomsOccupied !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="center" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{totalAdults}</Typography>
                          </TableCell>
                          <TableCell align="center" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{totalChildren || '—'}</Typography>
                          </TableCell>
                          <TableCell colSpan={3} />
                          <TableCell />
                          <TableCell />
                          <TableCell align="right" sx={{ py: 1, px: 0.9 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'success.dark', whiteSpace: 'nowrap' }}>
                              {money(totalTariff)}
                            </Typography>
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
