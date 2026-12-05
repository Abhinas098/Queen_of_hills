import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchRoomCategories, fetchRooms } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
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

const HEADER_GRADIENT = 'linear-gradient(135deg, #01579b 0%, #0288d1 100%)';
const MAX_DAYS = 31; // safety cap so a huge range doesn't render hundreds of day-blocks

function toLocalDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return toLocalDateStr(dt);
}
function daysBetween(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
}
function fmtD(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function weekday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short' });
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js).
//    `date` (2026-08-22) is never actually rendered as its own column — handleExportPdf/
//    handleExportExcel below pass groupByColumnIndex/groupByKey so it becomes a full-width date
//    header row instead, matching the on-screen layout (one titled table block per date, no
//    repeated Date column) — same fix as Day End Report's Section column had. ──
const EXPORT_COLUMNS = [
  { key: 'date',     header: 'Date',              align: 'center', width: 12 },
  { key: 'sno',      header: '#',                  align: 'center', width: 5  },
  { key: 'type',     header: 'Room Type',          align: 'left',   width: 18 },
  { key: 'total',    header: 'Total Room',         align: 'center', width: 12 },
  { key: 'checkout', header: 'Today Check-out',    align: 'center', width: 14 },
  { key: 'stayback', header: 'Today Stay-back',    align: 'center', width: 14 },
  { key: 'arrival',  header: "Today's Arrival",    align: 'center', width: 13 },
  { key: 'closing',  header: "Today's Closing",    align: 'center', width: 13 },
  { key: 'vacant',   header: 'Vacant Room',        align: 'center', width: 12 },
];

export default function ForecastReport() {
  const dispatch       = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings    = useSelector((s) => s.hotel.bookings);
  const rooms          = useSelector((s) => s.hotel.rooms);
  const roomCategories = useSelector((s) => s.hotel.roomCategories);
  const loading        = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchRooms());
    dispatch(fetchRoomCategories());
    dispatch(fetchBookings({}));   // no status filter — a forecast needs reservations too, not just checked-in
  }, [dispatch]);

  const today = useMemo(() => toLocalDateStr(new Date()), []);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate]     = useState(() => addDays(today, 6));
  const [roomTypeFilter, setRoomTypeFilter] = useState('');

  const categoryRoomCount = useMemo(() => {
    const map = new Map();
    rooms.forEach((r) => {
      // A Blocked room (status "maintenance" — covers Maintenance/Renovation/VIP Hold/
      // Inspection/Security/Other, 2026-07-09) isn't sellable inventory today — excluded from
      // Total Room (and therefore Vacant Room = Total − Closing) until it's unblocked.
      if (r.status === 'maintenance') return;
      if (r.active === false) return;
      const name = r.roomCategory?.name || 'Unassigned';
      map.set(name, (map.get(name) || 0) + 1);
    });
    return map;
  }, [rooms]);

  const categoryOrder = useMemo(() => {
    const names = roomCategories.map((c) => c.name).filter((n) => categoryRoomCount.has(n));
    categoryRoomCount.forEach((_, name) => { if (!names.includes(name)) names.push(name); });
    return roomTypeFilter ? names.filter((n) => n === roomTypeFilter) : names;
  }, [roomCategories, categoryRoomCount, roomTypeFilter]);

  // ── Flatten every non-cancelled booking into individual room stay-windows ──
  // Reservations can be made by room TYPE only (categorySelections), with a physical room
  // assigned later via AssignRoomDialog — those have no b.room/linkedRooms yet but still
  // represent a real committed room-stay, so they must count here too (not just assigned ones).
  const roomStays = useMemo(() => {
    const stays = [];
    rawBookings.forEach((b) => {
      if (b.status === 'cancelled') return;
      const arrival   = b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : null;
      const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : null;
      if (!arrival || !departure) return;
      const roomList = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
      if (roomList.length) {
        roomList.forEach((room) => {
          stays.push({ category: room.roomCategory?.name || 'Unassigned', arrival, departure });
        });
      } else if (b.categorySelections?.length) {
        b.categorySelections.forEach((cs) => {
          const name  = cs.roomCategory?.name || 'Unassigned';
          const count = Math.max(1, Number(cs.count) || 1);
          for (let i = 0; i < count; i++) stays.push({ category: name, arrival, departure });
        });
      } else if (b.roomCategory?.name) {
        const count = Math.max(1, Number(b.roomCount) || 1);
        for (let i = 0; i < count; i++) stays.push({ category: b.roomCategory.name, arrival, departure });
      }
    });
    return stays;
  }, [rawBookings]);

  const rangeDays = Math.max(0, daysBetween(fromDate, toDate)) + 1;
  const cappedDays = Math.min(rangeDays, MAX_DAYS);
  const dateList = useMemo(
    () => Array.from({ length: cappedDays }, (_, i) => addDays(fromDate, i)),
    [fromDate, cappedDays]
  );

  // ── Per-date, per-category forecast rows ────────────────────────────────────
  const forecastByDate = useMemo(() => dateList.map((date) => {
    const rows = categoryOrder.map((name) => {
      const total = categoryRoomCount.get(name) || 0;
      let checkout = 0, arrival = 0, stayback = 0;
      roomStays.forEach((s) => {
        if (s.category !== name) return;
        if (s.departure === date) checkout++;
        else if (s.arrival === date) arrival++;
        else if (s.arrival < date && s.departure > date) stayback++;
      });
      const closing = stayback + arrival;
      return { name, total, checkout, arrival, stayback, closing, vacant: total - closing };
    });
    const total = rows.reduce((acc, r) => ({
      total: acc.total + r.total, checkout: acc.checkout + r.checkout, arrival: acc.arrival + r.arrival,
      stayback: acc.stayback + r.stayback, closing: acc.closing + r.closing, vacant: acc.vacant + r.vacant,
    }), { total: 0, checkout: 0, arrival: 0, stayback: 0, closing: 0, vacant: 0 });
    return { date, rows, total };
  }), [dateList, categoryOrder, categoryRoomCount, roomStays]);

  // ── KPI summary across the whole selected range ─────────────────────────────
  const totalRoomsOverall = Array.from(categoryRoomCount.values()).reduce((s, n) => s + n, 0);
  const rangeArrivals   = forecastByDate.reduce((s, d) => s + d.total.arrival, 0);
  const rangeCheckouts  = forecastByDate.reduce((s, d) => s + d.total.checkout, 0);
  const avgVacant       = forecastByDate.length ? forecastByDate.reduce((s, d) => s + d.total.vacant, 0) / forecastByDate.length : 0;

  const KPI = [
    { label: 'Total Rooms',       value: totalRoomsOverall,        color: '#01579b', Icon: MeetingRoomRoundedIcon },
    { label: 'Days in Forecast',  value: dateList.length,          color: '#00838f', Icon: CalendarMonthRoundedIcon },
    { label: 'Arrivals in Range', value: rangeArrivals,            color: '#2e7d32', Icon: EventAvailableRoundedIcon },
    { label: 'Check-outs in Range', value: rangeCheckouts,         color: '#e65100', Icon: LogoutRoundedIcon },
    { label: 'Avg. Vacant / Day', value: Math.round(avgVacant),    color: '#6a1b9a', Icon: MeetingRoomRoundedIcon },
  ];

  function buildExportRows() {
    const out = [];
    forecastByDate.forEach(({ date, rows, total }) => {
      // Date + weekday (2026-08-22) — matches the on-screen block title (`{fmtD(date)}
      // ({weekday(date)})`) exactly, since this value becomes the group header row's text.
      const dateLabel = `${fmtD(date)} (${weekday(date)})`;
      rows.forEach((r, i) => {
        out.push({ date: dateLabel, sno: i + 1, type: r.name, total: r.total, checkout: r.checkout || '—', stayback: r.stayback || '—', arrival: r.arrival || '—', closing: r.closing || '—', vacant: r.vacant });
      });
      out.push({ date: dateLabel, sno: '', type: 'Total', total: total.total, checkout: total.checkout, stayback: total.stayback, arrival: total.arrival, closing: total.closing, vacant: total.vacant });
    });
    return out;
  }

  function buildExportTotals() {
    const grand = { total: 0, checkout: 0, stayback: 0, arrival: 0, closing: 0, vacant: 0 };
    forecastByDate.forEach(({ total }) => {
      grand.total += Number(total.total) || 0; grand.checkout += Number(total.checkout) || 0;
      grand.stayback += Number(total.stayback) || 0; grand.arrival += Number(total.arrival) || 0;
      grand.closing += Number(total.closing) || 0; grand.vacant += Number(total.vacant) || 0;
    });
    return { date: '', sno: '', type: 'Grand Total', ...grand };
  }

  function exportSubtitle() {
    return `Date Range: ${fmtD(fromDate)} to ${fmtD(toDate)} · ${dateList.length} day${dateList.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Forecast Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
      // Date as a full-width header row, matching the on-screen per-date table blocks — see the
      // EXPORT_COLUMNS comment above.
      groupByColumnIndex: 0,
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `forecast-report-${fromDate}_to_${toDate}.xlsx`,
        sheetName: 'Forecast',
        title: 'Forecast Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
        groupByKey: 'date',
      });
    } finally {
      setExporting(false);
    }
  }

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = { fontWeight: 700, fontSize: '0.72rem', py: 0.9, px: 0.9, bgcolor: '#01579b', color: '#fff !important', textAlign: 'center' };
  const cellSx = { py: 0.55, px: 0.9, fontSize: '0.74rem', textAlign: 'center', whiteSpace: 'nowrap' };

  const COLS = [
    { key: 'sno',      label: '#',                w: '4%'  },
    { key: 'type',     label: 'Room Type',         w: '20%' },
    { key: 'total',    label: 'Total Room',        w: '13%' },
    { key: 'checkout', label: 'Today Check-out',   w: '13%' },
    { key: 'stayback', label: 'Today Stay-back',   w: '13%' },
    { key: 'arrival',  label: "Today's Arrival",   w: '13%' },
    { key: 'closing',  label: "Today's Closing",   w: '12%' },
    { key: 'vacant',   label: 'Vacant Room',        w: '12%' },
  ];

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Forecast Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${dateList.length} day${dateList.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#01579b', 0.1), color: '#01579b' }} />
                <ReportExportMenu
                  disabled={dateList.length === 0}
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
                        <Typography sx={{ fontSize: 17, fontWeight: 800, color, lineHeight: 1.15 }}>{value}</Typography>
                        <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>{label}</Typography>
                      </Box>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Filters ── */}
              <Grid container spacing={1.5} alignItems="flex-end">
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                    <TextField fullWidth size="small" type="date" value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)} InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                    <TextField fullWidth size="small" type="date" value={toDate}
                      onChange={(e) => setToDate(e.target.value)} InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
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
              </Grid>

              {rangeDays > MAX_DAYS && (
                <Typography variant="caption" color="warning.main">
                  Range is {rangeDays} days — showing the first {MAX_DAYS} to keep the page readable. Narrow the date range to see the rest.
                </Typography>
              )}

              {/* ── One block per date ── */}
              <Stack spacing={2.5}>
                {forecastByDate.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', py: 4 }}>
                    {loading ? 'Loading forecast…' : 'Pick a valid date range to see the forecast.'}
                  </Typography>
                ) : forecastByDate.map(({ date, rows, total }) => (
                  <Box key={date}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                      <Box sx={{ width: 3, height: 16, borderRadius: 4, bgcolor: '#01579b' }} />
                      <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#01579b' }}>
                        {fmtD(date)} ({weekday(date)})
                      </Typography>
                      {date === today && (
                        <Chip label="Today" size="small" sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#2e7d32', 0.1), color: '#2e7d32' }} />
                      )}
                    </Stack>

                    <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                      <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 760 }}>
                        <colgroup>{COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}</colgroup>
                        <TableHead>
                          <TableRow>{COLS.map((c) => <TableCell key={c.key} sx={HDR}>{c.label}</TableCell>)}</TableRow>
                        </TableHead>
                        <TableBody>
                          {rows.length === 0 ? (
                            <TableRow><TableCell colSpan={COLS.length} sx={{ ...cellSx, py: 2, color: 'text.disabled' }}>No room categories found</TableCell></TableRow>
                          ) : (
                            <>
                              {rows.map((r, i) => (
                                <TableRow key={r.name} sx={{ bgcolor: i % 2 === 0 ? '#fff' : alpha('#01579b', 0.025) }}>
                                  <TableCell sx={{ ...cellSx, color: 'text.disabled' }}>{i + 1}</TableCell>
                                  <TableCell sx={{ ...cellSx, textAlign: 'left', fontWeight: 700 }}>{r.name}</TableCell>
                                  <TableCell sx={{ ...cellSx, fontWeight: 700, color: '#01579b' }}>{r.total}</TableCell>
                                  <TableCell sx={cellSx}>{r.checkout || '—'}</TableCell>
                                  <TableCell sx={cellSx}>{r.stayback || '—'}</TableCell>
                                  <TableCell sx={cellSx}>{r.arrival || '—'}</TableCell>
                                  <TableCell sx={{ ...cellSx, fontWeight: 700 }}>{r.closing || '—'}</TableCell>
                                  <TableCell sx={{ ...cellSx, fontWeight: 700, color: r.vacant > 0 ? '#2e7d32' : '#c62828' }}>{r.vacant}</TableCell>
                                </TableRow>
                              ))}
                              <TableRow sx={{ bgcolor: alpha('#01579b', 0.09) }}>
                                <TableCell colSpan={2} sx={{ ...cellSx, textAlign: 'left', fontWeight: 800 }}>Total</TableCell>
                                <TableCell sx={{ ...cellSx, fontWeight: 800 }}>{total.total}</TableCell>
                                <TableCell sx={{ ...cellSx, fontWeight: 800 }}>{total.checkout}</TableCell>
                                <TableCell sx={{ ...cellSx, fontWeight: 800 }}>{total.stayback}</TableCell>
                                <TableCell sx={{ ...cellSx, fontWeight: 800 }}>{total.arrival}</TableCell>
                                <TableCell sx={{ ...cellSx, fontWeight: 800 }}>{total.closing}</TableCell>
                                <TableCell sx={{ ...cellSx, fontWeight: 800, color: '#2e7d32' }}>{total.vacant}</TableCell>
                              </TableRow>
                            </>
                          )}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Box>
                ))}
              </Stack>

            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
