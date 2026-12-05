import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchRoomCategories, fetchRooms } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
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

const HEADER_GRADIENT = 'linear-gradient(135deg, #1a237e 0%, #3949ab 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

// Three time buckets — each gets its own accent color so the 24 metric columns
// read as three distinct visual zones instead of one flat wall of numbers.
const GROUPS = [
  { key: 'day',   label: 'FOR THE DAY',   color: '#1565c0' },
  { key: 'month', label: 'FOR THE MONTH', color: '#00838f' },
  { key: 'year',  label: 'FOR THE YEAR',  color: '#6a1b9a' },
];
const SUBCOLS = [
  { key: 'occ',    label: 'Occ',   w: 54 },
  { key: 'sgn',    label: 'Sgn',   w: 50 },
  { key: 'dbl',    label: 'Dbl',   w: 50 },
  { key: 'tpl',    label: 'Tpl',   w: 50 },
  { key: 'qd',     label: 'QD',    w: 50 },
  { key: 'pax',    label: 'Pax',   w: 54 },
  { key: 'arr',    label: 'ARR',   w: 90 },
  { key: 'occPct', label: 'Occ.%', w: 80 },
];
const FIXED_COLS = [
  { key: 'sno',      label: '#',        w: 46  },
  { key: 'type',     label: 'Type',     w: 150 },
  { key: 'dayTotal', label: 'Day Total', w: 82 },
];
const TABLE_MIN_WIDTH = FIXED_COLS.reduce((s, c) => s + c.w, 0) + GROUPS.length * SUBCOLS.reduce((s, c) => s + c.w, 0);

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}
function pct(n) {
  return `${Number(n || 0).toFixed(1)}%`;
}
// Local-date (not UTC) formatting/stepping — avoids the off-by-one shift toISOString()
// introduces in UTC+ zones (same helper pattern as HotelRoomBookingDialog.jsx).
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

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js).
//    Generated from GROUPS × SUBCOLS so the flat export headers can never drift from the
//    on-screen grouped-header table. ──
const EXPORT_COLUMNS = [
  { key: 'sno',      header: '#',         align: 'center', width: 5  },
  { key: 'type',     header: 'Type',      align: 'left',   width: 20 },
  { key: 'dayTotal', header: 'Day Total', align: 'center', width: 11 },
  ...GROUPS.flatMap((g) => SUBCOLS.map((c) => ({ key: `${g.key}_${c.key}`, header: `${g.label} - ${c.label}`, align: 'right', width: 11 }))),
];
function bucketExportCells(prefix, b) {
  return {
    [`${prefix}_occ`]: b.occ || '—', [`${prefix}_sgn`]: b.sgn || '—', [`${prefix}_dbl`]: b.dbl || '—',
    [`${prefix}_tpl`]: b.tpl || '—', [`${prefix}_qd`]: b.qd || '—', [`${prefix}_pax`]: b.pax || '—',
    [`${prefix}_arr`]: b.arr > 0 ? Math.round(b.arr) : '—', [`${prefix}_occPct`]: `${b.occPct.toFixed(1)}%`,
  };
}

export default function OccupancyRoomReport() {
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
    dispatch(fetchBookings({}));   // no status filter — historical occupancy needs every non-cancelled stay
  }, [dispatch]);

  const today = useMemo(() => toLocalDateStr(new Date()), []);
  const [asOnDate, setAsOnDate] = useState(today);
  const [fyYear, setFyYear]     = useState(fyStartYear(today));
  const [page, setPage]         = useState(0);
  const [rpp, setRpp]           = useState(10);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const FY_OPTIONS = useMemo(() => {
    const center = fyStartYear(today);
    const years = [];
    for (let y = center - 3; y <= center + 1; y++) years.push(y);
    return years;
  }, [today]);

  // ── Room ↔ category cross-reference (rooms carries the true category per room;
  //    a booking's ratePeriods.room is only populated with roomNumber, not category) ──
  const roomCategoryById = useMemo(() => {
    const map = new Map();
    rooms.forEach((r) => map.set(String(r._id), r.roomCategory?.name || 'Unassigned'));
    return map;
  }, [rooms]);

  const categoryRoomCount = useMemo(() => {
    const map = new Map();
    rooms.forEach((r) => {
      const name = r.roomCategory?.name || 'Unassigned';
      map.set(name, (map.get(name) || 0) + 1);
    });
    return map;
  }, [rooms]);

  const categoryOrder = useMemo(() => {
    const names = roomCategories.map((c) => c.name).filter((n) => categoryRoomCount.has(n));
    categoryRoomCount.forEach((_, name) => { if (!names.includes(name)) names.push(name); });
    return names;
  }, [roomCategories, categoryRoomCount]);

  // ── Flatten every booking into individual occupied room-nights ─────────────
  // ratePeriods (agent.md §20.12) already carry 1 row per night with per-night pax/rate/plan —
  // that's the accurate path. Bookings predating that feature fall back to spreading the
  // booking-level pax evenly across its room(s) for every night of the stay.
  const occupancyEntries = useMemo(() => {
    const entries = [];
    rawBookings.forEach((b) => {
      if (b.status === 'cancelled') return;
      const arrival = b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null;
      if (!arrival) return;

      if (b.ratePeriods?.length) {
        b.ratePeriods.forEach((p) => {
          const roomId    = p.room?._id || p.room || b.room?._id;
          const category  = roomCategoryById.get(String(roomId)) || b.room?.roomCategory?.name || 'Unassigned';
          const nights    = Math.max(1, Number(p.nights) || 1);
          const pax       = Math.max(1, Number(p.pax) || 1);
          // ARR = booked ROOM amount only — excludes the food-plan charge, same room-vs-plan
          // separation as CompanyInHouseReport's Plan Rate fix (2026-07-04). p.amount is
          // (roomRate + planCharge) × nights × (1 − discount%), which would blend the plan
          // charge into "room revenue" if used directly — so this recomputes off roomRate alone.
          const revPerNight = (Number(p.roomRate) || 0) * (1 - (Number(p.discount) || 0) / 100);
          const from      = p.fromDate ? String(p.fromDate).slice(0, 10) : arrival;
          for (let i = 0; i < nights; i++) {
            const d = new Date(`${from}T00:00:00`);
            d.setDate(d.getDate() + i);
            entries.push({ date: toLocalDateStr(d), category, pax, revenue: revPerNight });
          }
        });
      } else {
        const departure = b.departureDate ? String(b.departureDate).slice(0, 10) : arrival;
        const roomList  = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
        const nights    = Math.max(1, daysBetween(arrival, departure));
        const paxPerRoom = Math.max(1, Math.round((Number(b.pax) || 1) / Math.max(1, roomList.length)));
        roomList.forEach((room) => {
          const category = room.roomCategory?.name || roomCategoryById.get(String(room._id)) || 'Unassigned';
          const rate     = Number(room.rate) || 0;
          for (let i = 0; i < nights; i++) {
            const d = new Date(`${arrival}T00:00:00`);
            d.setDate(d.getDate() + i);
            entries.push({ date: toLocalDateStr(d), category, pax: paxPerRoom, revenue: rate });
          }
        });
      }
    });
    return entries;
  }, [rawBookings, roomCategoryById]);

  // ── Bucket into Day / Month / Year and derive ARR + Occ.% ──────────────────
  // Month = 1st-of-month → asOnDate (MTD), Year = FY-start (Apr 1) → asOnDate (YTD) — bounded at
  // asOnDate, NOT the full calendar month/FY. Bug fixed 2026-07-04: this used to bucket by
  // "same YYYY-MM" / "anywhere in the FY" regardless of asOnDate, so picking e.g. 04/07/2026 for
  // a stay booked 04–07/07/2026 pulled in the 05th/06th/07th too — days that, relative to the
  // selected date, haven't happened yet. Same cash-basis reasoning as DayEndReport/ManagerReport.
  const monthStart = asOnDate.slice(0, 8) + '01';
  const fyStart    = useMemo(() => `${fyYear}-04-01`, [fyYear]);

  const rows = useMemo(() => {
    const blank = () => ({ occ: 0, sgn: 0, dbl: 0, tpl: 0, qd: 0, pax: 0, revenue: 0 });
    const agg = new Map();
    categoryOrder.forEach((name) => agg.set(name, { day: blank(), month: blank(), year: blank() }));

    occupancyEntries.forEach((e) => {
      if (!agg.has(e.category)) agg.set(e.category, { day: blank(), month: blank(), year: blank() });
      const buckets = agg.get(e.category);
      const add = (b) => {
        b.occ += 1;
        if (e.pax <= 1) b.sgn += 1;
        else if (e.pax === 2) b.dbl += 1;
        else if (e.pax === 3) b.tpl += 1;
        else b.qd += 1;
        b.pax += e.pax;
        b.revenue += e.revenue;
      };
      if (e.date === asOnDate) add(buckets.day);
      if (e.date >= monthStart && e.date <= asOnDate) add(buckets.month);
      if (e.date >= fyStart    && e.date <= asOnDate) add(buckets.year);
    });

    const monthDays = daysBetween(monthStart, asOnDate) + 1;
    const yearDays  = daysBetween(fyStart, asOnDate) + 1;

    const derive = (b, dayTotal, days) => ({
      ...b,
      arr:    b.occ > 0 ? b.revenue / b.occ : 0,
      occPct: dayTotal > 0 && days > 0 ? (b.occ / (dayTotal * days)) * 100 : 0,
    });

    return categoryOrder.map((name) => {
      const dayTotal = categoryRoomCount.get(name) || 0;
      const b = agg.get(name);
      return {
        name, dayTotal,
        day:   derive(b.day, dayTotal, 1),
        month: derive(b.month, dayTotal, monthDays),
        year:  derive(b.year, dayTotal, yearDays),
      };
    });
  }, [occupancyEntries, categoryOrder, categoryRoomCount, asOnDate, monthStart, fyStart]);

  useMemo(() => { setPage(0); }, [asOnDate, fyYear]);

  const pageRows   = rpp === -1 ? rows : rows.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(rows.length / rpp);

  // Grand total row — always summed off the FULL category set, not just the current page
  const grandTotal = useMemo(() => {
    const sumBucket = (key) => rows.reduce((acc, r) => {
      acc.occ += r[key].occ; acc.sgn += r[key].sgn; acc.dbl += r[key].dbl;
      acc.tpl += r[key].tpl; acc.qd += r[key].qd; acc.pax += r[key].pax; acc.revenue += r[key].revenue;
      return acc;
    }, { occ: 0, sgn: 0, dbl: 0, tpl: 0, qd: 0, pax: 0, revenue: 0 });
    const dayTotal = rows.reduce((s, r) => s + r.dayTotal, 0);
    const monthDays = daysBetween(monthStart, asOnDate) + 1;
    const yearDays  = daysBetween(fyStart, asOnDate) + 1;
    const derive = (b, days) => ({
      ...b,
      arr: b.occ > 0 ? b.revenue / b.occ : 0,
      occPct: dayTotal > 0 && days > 0 ? (b.occ / (dayTotal * days)) * 100 : 0,
    });
    return { dayTotal, day: derive(sumBucket('day'), 1), month: derive(sumBucket('month'), monthDays), year: derive(sumBucket('year'), yearDays) };
  }, [rows, monthStart, fyStart, asOnDate]);

  const filtersActive = asOnDate !== today || fyYear !== fyStartYear(today);
  function clearFilters() { setAsOnDate(today); setFyYear(fyStartYear(today)); }

  function buildExportRows() {
    return rows.map((r, i) => ({
      sno: i + 1, type: r.name, dayTotal: r.dayTotal,
      ...bucketExportCells('day', r.day), ...bucketExportCells('month', r.month), ...bucketExportCells('year', r.year),
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', type: 'Total', dayTotal: grandTotal.dayTotal,
      ...bucketExportCells('day', grandTotal.day), ...bucketExportCells('month', grandTotal.month), ...bucketExportCells('year', grandTotal.year),
    };
  }

  function exportSubtitle() {
    const [y, m, d] = asOnDate.split('-');
    return `As on: ${d}-${m}-${y.slice(2)} · FY ${fyYear}-${String((fyYear + 1) % 100).padStart(2, '0')}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Occupancy Analysis Report (Room)',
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
        fileName: `occupancy-room-${asOnDate}.xlsx`,
        sheetName: 'Occupancy',
        title: 'Occupancy Analysis Report (Room)',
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
    { label: 'Room Categories', value: categoryOrder.length,             color: '#1a237e', Icon: MeetingRoomRoundedIcon },
    { label: 'Total Rooms',     value: grandTotal.dayTotal,               color: '#1565c0', Icon: MeetingRoomRoundedIcon },
    { label: "Today's Occupied", value: grandTotal.day.occ,               color: '#00838f', Icon: GroupRoundedIcon },
    { label: "Today's Occ.%",   value: pct(grandTotal.day.occPct),        color: '#e65100', Icon: PercentRoundedIcon },
    { label: "Today's ARR",     value: money(grandTotal.day.arr),         color: '#2e7d32', Icon: PaidRoundedIcon },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color specifically
  // on `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` is
  // required to actually show white text on these colored header rows.
  const groupHdr = (color) => ({
    fontWeight: 800, fontSize: '0.72rem', letterSpacing: 0.4, py: 0.8,
    bgcolor: color, color: '#fff !important', textAlign: 'center',
  });
  const subHdr = (color) => ({
    fontWeight: 700, fontSize: '0.68rem', py: 0.7, px: 0.5,
    bgcolor: alpha(color, 0.85), color: '#fff !important', textAlign: 'center', whiteSpace: 'nowrap',
  });
  const fixedHdr = {
    fontWeight: 800, fontSize: '0.72rem', py: 0.8, px: 0.9,
    bgcolor: '#1a237e', color: '#fff !important',
  };
  const cellSx = { py: 0.55, px: 0.5, fontSize: '0.72rem', textAlign: 'center', whiteSpace: 'nowrap' };

  function BucketCells({ bucket, tint }) {
    return (
      <>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), fontWeight: 700 }}>{bucket.occ || '—'}</TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), color: 'text.secondary' }}>{bucket.sgn || '—'}</TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), color: 'text.secondary' }}>{bucket.dbl || '—'}</TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), color: 'text.secondary' }}>{bucket.tpl || '—'}</TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), color: 'text.secondary' }}>{bucket.qd || '—'}</TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), fontWeight: 600 }}>{bucket.pax || '—'}</TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.04), fontWeight: 700, color: '#2e7d32' }}>
          {bucket.arr > 0 ? money(bucket.arr) : '—'}
        </TableCell>
        <TableCell sx={{ ...cellSx, bgcolor: alpha(tint, 0.06), fontWeight: 700, color: tint }}>
          {pct(bucket.occPct)}
        </TableCell>
      </>
    );
  }

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Occupancy Analysis Report (Room)"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${categoryOrder.length} type${categoryOrder.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#1a237e', 0.1), color: '#1a237e' }} />
                <ReportExportMenu
                  disabled={rows.length === 0}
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

              {/* ── Filters (collapsible — matches BillingRegister.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#1a237e', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#1a237e', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#1a237e' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#1a237e' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#1a237e' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
                          <TextField fullWidth size="small" type="date" value={asOnDate}
                            onChange={(e) => setAsOnDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Financial Year</Typography>
                          <TextField fullWidth select size="small" value={fyYear}
                            onChange={(e) => setFyYear(Number(e.target.value))}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            {FY_OPTIONS.map((y) => (
                              <MenuItem key={y} value={y}>{`FY ${y}-${String((y + 1) % 100).padStart(2, '0')}`}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                    </Grid>

                    {filtersActive && (
                      <Box sx={{ mt: 1.5 }}>
                        <Button size="small" onClick={clearFilters} sx={{ borderRadius: 2 }}>Reset to today</Button>
                      </Box>
                    )}
                  </Box>
                </Collapse>
              </Paper>

              <Typography variant="caption" color="text.secondary">
                For {(() => { const [y, m, d] = asOnDate.split('-'); return `${d}-${m}-${y.slice(2)}`; })()}
                {' · '}FY {fyYear}-{String((fyYear + 1) % 100).padStart(2, '0')}
              </Typography>

              {/* ── Table — wide 27-column matrix, contained horizontal scroll on
                   narrow screens (agent.md §10 responsive rule) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', minWidth: TABLE_MIN_WIDTH }}>
                  <colgroup>
                    {FIXED_COLS.map((c) => <col key={c.key} style={{ width: c.w }} />)}
                    {GROUPS.map((g) => SUBCOLS.map((c) => <col key={`${g.key}-${c.key}`} style={{ width: c.w }} />))}
                  </colgroup>

                  <TableHead>
                    <TableRow>
                      {FIXED_COLS.map((c) => (
                        <TableCell key={c.key} rowSpan={2} sx={fixedHdr}>{c.label}</TableCell>
                      ))}
                      {GROUPS.map((g) => (
                        <TableCell key={g.key} colSpan={SUBCOLS.length} sx={groupHdr(g.color)}>{g.label}</TableCell>
                      ))}
                    </TableRow>
                    <TableRow>
                      {GROUPS.map((g) => SUBCOLS.map((c) => (
                        <TableCell key={`${g.key}-${c.key}`} sx={subHdr(g.color)}>{c.label}</TableCell>
                      )))}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {pageRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={FIXED_COLS.length + GROUPS.length * SUBCOLS.length}>
                          <Box sx={{ py: 7, textAlign: 'center' }}>
                            <BarChartRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading occupancy data…' : 'No room categories found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Create rooms under a category in Hotel Masters to see occupancy analysis here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#1a237e', 0.02);
                          return (
                            <TableRow key={r.name} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#1a237e', 0.05) } }}>
                              <TableCell sx={{ ...cellSx, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={{ ...cellSx, textAlign: 'left', fontWeight: 700, whiteSpace: 'normal', wordBreak: 'break-word' }}>{r.name}</TableCell>
                              <TableCell sx={{ ...cellSx, fontWeight: 700, color: '#1a237e' }}>{r.dayTotal}</TableCell>
                              <BucketCells bucket={r.day}   tint={GROUPS[0].color} />
                              <BucketCells bucket={r.month} tint={GROUPS[1].color} />
                              <BucketCells bucket={r.year}  tint={GROUPS[2].color} />
                            </TableRow>
                          );
                        })}

                        {/* Grand total row — always the full set, not just the current page */}
                        <TableRow sx={{ bgcolor: alpha('#1a237e', 0.09) }}>
                          <TableCell colSpan={2} sx={{ ...cellSx, textAlign: 'left', fontWeight: 800 }}>Total</TableCell>
                          <TableCell sx={{ ...cellSx, fontWeight: 800, color: '#1a237e' }}>{grandTotal.dayTotal}</TableCell>
                          <BucketCells bucket={grandTotal.day}   tint={GROUPS[0].color} />
                          <BucketCells bucket={grandTotal.month} tint={GROUPS[1].color} />
                          <BucketCells bucket={grandTotal.year}  tint={GROUPS[2].color} />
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
                      {page * rpp + 1}–{Math.min((page + 1) * rpp, rows.length)} of {rows.length}
                    </Typography>
                  </Stack>
                )}

                {rpp === -1 && (
                  <Typography variant="caption" color="text.secondary">Showing all {rows.length} room types</Typography>
                )}
              </Stack>

            </Stack>
          </MainCard>
        </Grid>
      </Grid>
    </Box>
  );
}
