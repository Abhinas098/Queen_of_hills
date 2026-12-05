import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchRooms, fetchBookings } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import AssignmentReturnRoundedIcon from '@mui/icons-material/AssignmentReturnRounded';
import EventBusyRoundedIcon from '@mui/icons-material/EventBusyRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TrendingDownRoundedIcon from '@mui/icons-material/TrendingDownRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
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
import AssignRoomDialog from './AssignRoomDialog';

// No-show orange — ties to the "No Show" action icon color in Future Booking Report (agent.md §9b).
const HEADER_GRADIENT = 'linear-gradient(135deg, #e65100 0%, #f57c00 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const s = String(dateStr).slice(0, 10);
  const [y, m, d] = s.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function fmtDT(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',      header: '#',              align: 'center', width: 5  },
  { key: 'resId',    header: 'Res. No',        align: 'center', width: 14 },
  { key: 'guest',    header: 'Guest Name',     align: 'left',   width: 20 },
  { key: 'arr',      header: 'Arrival',        align: 'center', width: 12 },
  { key: 'dep',      header: 'Depart.',        align: 'center', width: 12 },
  { key: 'folioNo',  header: 'Folio No',       align: 'center', width: 12 },
  { key: 'nsrev',    header: 'No Show Revenue', align: 'right', width: 15 },
  { key: 'charges',  header: 'Charges',        align: 'right',  width: 13 },
  { key: 'paid',     header: 'Paid (Adv.)',    align: 'right',  width: 13 },
  { key: 'balance',  header: 'Balance',        align: 'right',  width: 13 },
  { key: 'source',   header: 'Source',         align: 'center', width: 12 },
  { key: 'nsby',     header: 'No Show By',     align: 'left',   width: 16 },
  { key: 'nsat',     header: 'No Show Date',   align: 'left',   width: 16 },
  { key: 'remark',   header: 'Remark',         align: 'left',   width: 20 },
];

// Fixed PIXEL widths, not percentages — with horizontal scroll enabled, columns each just need
// to be wide enough for their own header text; the container scrolls for the rest (agent.md
// §10, same lesson learned fixing BillingRegister.jsx's header-clipping bug 2026-07-08).
const COLS = [
  { key: 'sno',      label: '#',                w: 32,  align: 'center' },
  { key: 'resId',    label: 'Res. No',           w: 65,  align: 'center' },
  { key: 'guest',    label: 'Guest Name',        w: 130, align: 'left'   },
  { key: 'arr',      label: 'Arrival',           w: 70,  align: 'center' },
  { key: 'dep',      label: 'Depart.',           w: 70,  align: 'center' },
  { key: 'folioNo',  label: 'Folio No',          w: 80,  align: 'center' },
  { key: 'nsrev',    label: 'No Show Revenue',   w: 110, align: 'right'  },
  { key: 'charges',  label: 'Charges',           w: 90,  align: 'right'  },
  { key: 'paid',     label: 'Paid (Adv.)',       w: 90,  align: 'right'  },
  { key: 'balance',  label: 'Balance',           w: 90,  align: 'right'  },
  { key: 'source',   label: 'Source',            w: 80,  align: 'center' },
  { key: 'nsby',     label: 'No Show By / Dt.',  w: 130, align: 'left'   },
  { key: 'remark',   label: 'Remark',            w: 120, align: 'left'   },
  { key: 'action',   label: 'Action',            w: 60,  align: 'center' },
];
// Floor, not a fixed size — used as minWidth alongside width:'100%' on the <Table> below, so it
// stretches to fill wide containers (no dead space) but won't shrink narrower than this on small
// screens (no header clipping either). Using it as an exact `width` instead of `minWidth` was the
// first attempt and left visible empty space on wide screens — fixed same day.
const TABLE_WIDTH = COLS.reduce((s, c) => s + c.w, 0);

export default function NoShowReport() {
  const dispatch    = useDispatch();
  const { printConfig } = useAuth();
  const allRooms    = useSelector((s) => s.hotel.rooms);
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const loading     = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchRooms());
    dispatch(fetchBookings({ status: 'noShow' }));
  }, [dispatch]);

  const today        = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  // ── Flatten bookings into report rows ───────────────────────────────────────
  // This report's column layout is FIXED to exactly 4 money columns (No Show Revenue, Charges,
  // Paid, Balance) — matching an external reference format the user cannot change (2026-07-12).
  // Room Charges and Third Party Charges are both real, separate figures (captured as two
  // separate fields in Mark No Show), but there's no room for a 5th column, so they're mapped
  // onto the 4 fixed slots like this instead of adding one:
  //   No Show Revenue = Charges       = Room Charges only, shown POSITIVE
  //   Charges          = Room Charges  = the penalty retained from the guest's own advance, POSITIVE
  //   Paid             = advanceAmount = shown NEGATIVE (presentation only, 2026-07-09)
  //   Balance          = Third Party Charges = shown NEGATIVE (repurposed 2026-07-12 — this
  //     column no longer means "refund owed to guest"; it now carries the third-party charge,
  //     since that's the only fixed-format slot left for it. `noShowThirdPartyCharges` is
  //     unrelated money from an unrelated party, never combined with Room Charges into one figure.)
  // Folio No: a No Show guest never checks in or gets billed, so no HotelTransaction (the only
  // source of a real folio number anywhere in this app) is ever created for these bookings —
  // always shown as "—", not fabricated.
  const ROWS = useMemo(() => rawBookings
    .filter((b) => b.status === 'noShow')
    .map((b) => {
      const charges           = Number(b.noShowCharges) || 0;
      const thirdPartyCharges = Number(b.noShowThirdPartyCharges) || 0;
      const paid               = Number(b.advanceAmount) || 0;

      return {
        raw: b,
        id: b._id,
        // External reference (bulk import) → internal standard-format booking number
        // (nextBookingNo(), e.g. "BK/25-26/001") → truncated Mongo id as an absolute last
        // resort. Same priority chain as BookingRegisterReport.jsx's orderNo.
        resId: b.resId || b.bookingNo || String(b._id).slice(-6).toUpperCase(),
        guest: b.guestName || '',
        bookingDate: b.bookingDate ? String(b.bookingDate).slice(0, 10) : '',
        arrival:     b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : '',
        departure:   b.departureDate ? String(b.departureDate).slice(0, 10) : '',
        folioNo: '—',
        noShowRevenue: charges,
        charges,
        paid,
        balance: thirdPartyCharges,
        source: b.bookedVia || '—',
        noShowBy: b.noShowBy || '—',
        noShowAt: b.noShowAt || null,
        remark: b.noShowRemark || 'No Show',
        rooms: b.roomCount || 1,
        pax: b.pax || 0,
      };
    }), [rawBookings]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [fromDate, setFromDate]     = useState(firstOfMonth);
  const [toDate, setToDate]         = useState(today);
  const [guestSearch, setGuestSearch] = useState('');
  const [page, setPage]             = useState(0);
  const [rpp, setRpp]               = useState(10);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [reassignOpen, setReassignOpen]           = useState(false);
  const [reassignBooking, setReassignBooking]     = useState(null);
  const [reassignRawBooking, setReassignRawBooking] = useState(null);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (fromDate && r.bookingDate && r.bookingDate < fromDate) return false;
    if (toDate   && r.bookingDate && r.bookingDate > toDate)   return false;
    if (guestSearch && !r.guest.toLowerCase().includes(guestSearch.toLowerCase())) return false;
    return true;
  }), [ROWS, fromDate, toDate, guestSearch]);

  useMemo(() => { setPage(0); }, [fromDate, toDate, guestSearch]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() {
    setFromDate(firstOfMonth); setToDate(today); setGuestSearch('');
  }
  const filtersActive = guestSearch || fromDate !== firstOfMonth || toDate !== today;

  const totalRooms   = filtered.reduce((s, r) => s + r.rooms, 0);
  const totalCharges = filtered.reduce((s, r) => s + r.charges, 0);
  const totalPaid    = filtered.reduce((s, r) => s + r.paid, 0);
  // totalBalance = total Third Party Charges (the Balance column's repurposed meaning, 2026-07-12).
  const totalBalance = filtered.reduce((s, r) => s + r.balance, 0);

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      resId: r.resId,
      guest: r.guest,
      arr: fmtD(r.arrival),
      dep: fmtD(r.departure),
      folioNo: r.folioNo,
      nsrev: r.noShowRevenue > 0 ? money(r.noShowRevenue) : '—',
      charges: r.charges > 0 ? money(r.charges) : '—',
      paid: r.paid > 0 ? `-${money(r.paid)}` : '—',
      balance: r.balance > 0 ? `-${money(r.balance)}` : '—',
      source: r.source,
      nsby: r.noShowBy,
      nsat: fmtDT(r.noShowAt),
      remark: r.remark,
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', resId: '', guest: 'Total', arr: '', dep: '', folioNo: '',
      nsrev: money(totalCharges), charges: money(totalCharges),
      paid: totalPaid > 0 ? `-${money(totalPaid)}` : money(0),
      balance: totalBalance > 0 ? `-${money(totalBalance)}` : money(0),
      source: '', nsby: '', nsat: '', remark: '',
    };
  }

  function exportSubtitle() {
    return `Date Range: ${fmtD(fromDate)} to ${fmtD(toDate)} · ${filtered.length} no-show${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'No Show Report',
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
        fileName: `no-show-report-${today}.xlsx`,
        sheetName: 'No Show',
        title: 'No Show Report',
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
    { label: 'No Shows',        value: filtered.length,    color: '#e65100', Icon: EventBusyRoundedIcon },
    { label: 'Rooms Released',  value: totalRooms,          color: '#1565c0', Icon: MeetingRoomRoundedIcon },
    { label: 'Advance Held',    value: money(totalPaid),    color: '#2e7d32', Icon: PaidRoundedIcon },
    { label: 'No Show Revenue', value: money(totalCharges), color: '#c62828', Icon: TrendingDownRoundedIcon },
    { label: 'Net Balance',     value: money(totalBalance), color: '#00838f', Icon: PaymentsRoundedIcon },
  ];

  function openReassign(r) {
    setReassignBooking({ guest: r.guest, arrival: r.arrival, departure: r.departure, rooms: r.rooms, pax: r.pax, advance: r.paid });
    // Force Case B (fresh vacant-room selection) — a No Show's original room was already
    // released back to vacant and may no longer be available.
    setReassignRawBooking({ ...r.raw, room: null, linkedRooms: [] });
    setReassignOpen(true);
  }

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 0.8,
    bgcolor: '#e65100', color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.6, px: 0.8, fontSize: '0.72rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.6, px: 0.8, fontSize: '0.72rem', verticalAlign: 'top', whiteSpace: 'nowrap', overflow: 'hidden' };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="No Show Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} no-show${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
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

              {/* ── Filters (collapsible — matches GuestReport.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#e65100', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#e65100', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#e65100' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#e65100' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#e65100' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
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
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest</Typography>
                          <TextField fullWidth size="small" placeholder="Search guest…" value={guestSearch}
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
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: TABLE_WIDTH }}>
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
                            <EventBusyRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading no-show data…' : 'No no-shows found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Reservations marked No Show from Future Booking Report will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#e65100', 0.02);
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#e65100', 0.06) } }}>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled', fontFamily: 'monospace' }}>
                                <Tooltip title="Shortened system reference (this booking has no sequential reservation number)" arrow placement="top">
                                  <span>{r.resId}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.guest}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.arrival)}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.departure)}</TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>
                                <Tooltip title="No folio exists — a No Show guest never checks in or gets billed" arrow placement="top">
                                  <span>{r.folioNo}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: r.noShowRevenue > 0 ? '#c62828' : 'text.disabled' }}>
                                {r.noShowRevenue > 0 ? money(r.noShowRevenue) : '—'}
                              </TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: r.charges > 0 ? '#c62828' : 'text.disabled' }}>
                                <Tooltip title="No-show penalty retained from the advance paid" arrow placement="top">
                                  <span>{r.charges > 0 ? money(r.charges) : '—'}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: r.paid > 0 ? '#2e7d32' : 'text.disabled' }}>
                                {/* Shown negative — presentation only (2026-07-09). */}
                                {r.paid > 0 && r.raw?.advancePaymentMethod ? (
                                  <Tooltip title={`Paid via ${r.raw.advancePaymentMethod.toUpperCase()}`} arrow placement="bottom">
                                    <span>-{money(r.paid)}</span>
                                  </Tooltip>
                                ) : (r.paid > 0 ? `-${money(r.paid)}` : '—')}
                              </TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: r.balance > 0 ? '#c62828' : 'text.disabled' }}>
                                {/* Balance carries Third Party Charges (owed to/by the booking
                                    channel, separate from the guest's advance) — shown negative,
                                    presentation only, same convention as Paid (2026-07-12). */}
                                <Tooltip title="Third party charge — owed to/by the booking channel" arrow placement="top">
                                  <span>{r.balance > 0 ? `-${money(r.balance)}` : '—'}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.secondary' }}>{r.source}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>
                                {r.noShowBy}<br />
                                <Typography component="span" sx={{ fontSize: '0.66rem', color: 'text.disabled' }}>{fmtDT(r.noShowAt)}</Typography>
                              </TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.remark}</TableCell>
                              <TableCell align="center" sx={DN}>
                                <Tooltip title="Guest arrived late — assign a room and check in" placement="top" arrow>
                                  <IconButton size="small" onClick={() => openReassign(r)}
                                    sx={{ color: '#2e7d32', p: 0.5, '&:hover': { bgcolor: alpha('#2e7d32', 0.1) } }}>
                                    <AssignmentReturnRoundedIcon sx={{ fontSize: 16 }} />
                                  </IconButton>
                                </Tooltip>
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row — always the full filtered set, not just the current page */}
                        <TableRow sx={{ bgcolor: alpha('#e65100', 0.09) }}>
                          <TableCell colSpan={6} sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {filtered.length} no-show{filtered.length !== 1 ? 's' : ''} · {totalRooms} room{totalRooms !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{money(totalCharges)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{money(totalCharges)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'success.dark' }}>
                              {totalPaid > 0 ? `-${money(totalPaid)}` : money(0)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: totalBalance > 0 ? '#c62828' : 'success.dark' }}>
                              {totalBalance > 0 ? `-${money(totalBalance)}` : money(0)}
                            </Typography>
                          </TableCell>
                          <TableCell colSpan={4} />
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

      {/* ── Reassign Room Dialog — shared with Future Booking Report's Assign flow ── */}
      <AssignRoomDialog
        open={reassignOpen}
        booking={reassignBooking}
        rawBooking={reassignRawBooking}
        allRooms={allRooms}
        onClose={() => setReassignOpen(false)}
        onCheckedIn={() => {
          setReassignOpen(false);
          dispatch(fetchRooms());
          dispatch(fetchBookings({ status: 'noShow' }));
        }}
      />
    </Box>
  );
}
