import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchRooms, fetchBookings } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import NightsStayRoundedIcon from '@mui/icons-material/NightsStayRounded';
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

// Same "urgent departure" red used on the Early Checkout dialog/action.
const HEADER_GRADIENT = 'linear-gradient(135deg, #c62828 0%, #e53935 100%)';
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
function nightsBetween(a, b) {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000));
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',     header: '#',              align: 'center', width: 5  },
  { key: 'resId',   header: 'Res. No',        align: 'center', width: 14 },
  { key: 'rooms',   header: 'Room(s)',        align: 'center', width: 12 },
  { key: 'guest',   header: 'Guest Name',     align: 'left',   width: 20 },
  { key: 'arr',     header: 'Arrival',        align: 'center', width: 12 },
  { key: 'origDep', header: 'Booked Depart.', align: 'center', width: 13 },
  { key: 'actDep',  header: 'Actual Depart.', align: 'center', width: 13 },
  { key: 'saved',   header: 'Nights Saved',   align: 'center', width: 12 },
  { key: 'charges', header: 'Charges',        align: 'right',  width: 12 },
  { key: 'by',      header: 'Marked By',      align: 'left',   width: 18 },
  { key: 'at',      header: 'Date/Time',      align: 'left',   width: 16 },
  { key: 'remark',  header: 'Remark',         align: 'left',   width: 22 },
];

const COLS = [
  { key: 'sno',     label: '#',                  w: '3%',   align: 'center' },
  { key: 'resId',   label: 'Res. No',             w: '7%',   align: 'center' },
  { key: 'rooms',   label: 'Room(s)',             w: '8%',   align: 'center' },
  { key: 'guest',   label: 'Guest Name',          w: '13%',  align: 'left'   },
  { key: 'arr',     label: 'Arrival',             w: '8%',   align: 'center' },
  { key: 'origDep', label: 'Booked Depart.',      w: '9%',   align: 'center' },
  { key: 'actDep',  label: 'Actual Depart.',      w: '9%',   align: 'center' },
  { key: 'saved',   label: 'Nights Saved',        w: '8%',   align: 'center' },
  { key: 'charges', label: 'Charges',             w: '9%',   align: 'right'  },
  { key: 'by',      label: 'Marked By / Dt.',     w: '13%',  align: 'left'   },
  { key: 'remark',  label: 'Remark',              w: '13%',  align: 'left'   },
];

export default function EarlyCheckoutReport() {
  const dispatch    = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const loading     = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchRooms());
    dispatch(fetchBookings({ earlyCheckout: true }));
  }, [dispatch]);

  const today        = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  // ── Flatten bookings into report rows ───────────────────────────────────────
  const ROWS = useMemo(() => rawBookings
    .filter((b) => !!b.earlyCheckoutAt)
    .map((b) => {
      const rooms      = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
      const roomNumbers = rooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—';

      const arrival          = b.arrivalDate            ? String(b.arrivalDate).slice(0, 10)            : '';
      const departure        = b.departureDate          ? String(b.departureDate).slice(0, 10)          : '';
      const originalDeparture = b.originalDepartureDate  ? String(b.originalDepartureDate).slice(0, 10)  : departure;
      const nightsSaved = nightsBetween(departure, originalDeparture);

      return {
        raw: b,
        id: b._id,
        // External reference (bulk import) → internal standard-format booking number
        // (nextBookingNo(), e.g. "BK/25-26/001") → truncated Mongo id as an absolute last
        // resort. Same priority chain as BookingRegisterReport.jsx's orderNo.
        resId: b.resId || b.bookingNo || String(b._id).slice(-6).toUpperCase(),
        rooms: roomNumbers,
        guest: b.guestName || '',
        markedDate: b.earlyCheckoutAt ? String(b.earlyCheckoutAt).slice(0, 10) : '',
        arrival, departure, originalDeparture, nightsSaved,
        charges: Number(b.earlyCheckoutCharges) || 0,
        by: b.earlyCheckoutBy || '—',
        at: b.earlyCheckoutAt || null,
        remark: b.earlyCheckoutRemark || '—',
      };
    }), [rawBookings]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [fromDate, setFromDate]     = useState(firstOfMonth);
  const [toDate, setToDate]         = useState(today);
  const [guestSearch, setGuestSearch] = useState('');
  const [page, setPage]             = useState(0);
  const [rpp, setRpp]               = useState(10);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (fromDate && r.markedDate && r.markedDate < fromDate) return false;
    if (toDate   && r.markedDate && r.markedDate > toDate)   return false;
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

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      resId: r.resId,
      rooms: r.rooms,
      guest: r.guest,
      arr: fmtD(r.arrival),
      origDep: fmtD(r.originalDeparture),
      actDep: fmtD(r.departure),
      saved: r.nightsSaved,
      charges: r.charges > 0 ? money(r.charges) : '—',
      by: r.by,
      at: fmtDT(r.at),
      remark: r.remark,
    }));
  }

  function buildExportTotals(nightsSavedTotal, chargesTotal) {
    return {
      sno: '', resId: '', rooms: '', guest: 'Total', arr: '', origDep: '', actDep: '',
      saved: nightsSavedTotal, charges: money(chargesTotal), by: '', at: '', remark: '',
    };
  }

  function exportSubtitle() {
    return `Date Range: ${fmtD(fromDate)} to ${fmtD(toDate)} · ${filtered.length} early checkout${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Early Checkout Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals(totalNightsSaved, totalCharges)[c.key]),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `early-checkout-report-${today}.xlsx`,
        sheetName: 'Early Checkout',
        title: 'Early Checkout Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(totalNightsSaved, totalCharges),
      });
    } finally {
      setExporting(false);
    }
  }

  const totalNightsSaved = filtered.reduce((s, r) => s + r.nightsSaved, 0);
  const totalCharges     = filtered.reduce((s, r) => s + r.charges, 0);

  const KPI = [
    { label: 'Early Checkouts', value: filtered.length,        color: '#c62828', Icon: LogoutRoundedIcon },
    { label: 'Nights Saved',    value: totalNightsSaved,       color: '#1565c0', Icon: NightsStayRoundedIcon },
    { label: 'Charges Noted',   value: money(totalCharges),    color: '#e65100', Icon: PaymentsRoundedIcon },
    { label: 'Avg. Nights Saved', value: filtered.length ? (totalNightsSaved / filtered.length).toFixed(1) : '0', color: '#00838f', Icon: TrendingDownRoundedIcon },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 0.8,
    bgcolor: '#c62828', color: '#fff !important', lineHeight: 1.25,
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
            title="Early Checkout Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} early checkout${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#c62828', 0.1), color: '#c62828' }} />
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
                  <Grid key={label} size={{ xs: 6, sm: 4, md: 3 }}>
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

              {/* ── Filters (collapsible — matches NoShowReport.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#c62828', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#c62828', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#c62828' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#c62828', 0.1), color: '#c62828' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#c62828' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#c62828' }} />}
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
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 1100 }}>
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
                            <LogoutRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading early checkout data…' : 'No early checkouts found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Stays shortened via Room Operations → Billing → Early Checkout will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#c62828', 0.02);
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#c62828', 0.06) } }}>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled', fontFamily: 'monospace' }}>
                                <Tooltip title="Shortened system reference (this booking has no sequential reservation number)" arrow placement="top">
                                  <span>{r.resId}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell align="center" sx={DN}>{r.rooms}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.guest}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.arrival)}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.originalDeparture)}</TableCell>
                              <TableCell align="center" sx={{ ...DN, fontWeight: 700 }}>{fmtD(r.departure)}</TableCell>
                              <TableCell align="center" sx={{ ...DN, fontWeight: 700, color: '#1565c0' }}>{r.nightsSaved}</TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: r.charges > 0 ? '#e65100' : 'text.disabled' }}>
                                {r.charges > 0 ? money(r.charges) : '—'}
                              </TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>
                                {r.by}<br />
                                <Typography component="span" sx={{ fontSize: '0.66rem', color: 'text.disabled' }}>{fmtDT(r.at)}</Typography>
                              </TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.remark}</TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row — always the full filtered set, not just the current page */}
                        <TableRow sx={{ bgcolor: alpha('#c62828', 0.09) }}>
                          <TableCell colSpan={7} sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {filtered.length} early checkout{filtered.length !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="center" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#1565c0' }}>{totalNightsSaved}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{money(totalCharges)}</Typography>
                          </TableCell>
                          <TableCell colSpan={2} />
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
