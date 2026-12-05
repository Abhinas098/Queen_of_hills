import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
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

// Pink/magenta gradient — distinct from every other hotel report's color (brain.md doesn't
// mandate a specific hue for this module; picked an unused one to avoid clashing visually with
// sibling reports like Room Plan (#bf360c) or Company In-House (#283593)).
const HEADER_GRADIENT = 'linear-gradient(135deg, #ad1457 0%, #d81b60 100%)';
const ACCENT          = '#ad1457';
const PAGE_OPTIONS     = [10, 50, 100, 'ALL'];
const TYPE_PALETTE = ['#1565c0', '#00838f', '#6a1b9a', '#e65100', '#2e7d32', '#455a64'];

// Same fixed list as the booking dialogs (HotelQuickReservationDialog / HotelRoomBookingDialog /
// HotelEditBookingDialog) — kept in sync manually per this codebase's existing convention of
// duplicating small enum lists per file rather than a shared constants module.
const REQUEST_TYPES = ['Cab / Transport', 'Wake-up Call', 'Housekeeping', 'Extra Bed / Amenities', 'Food / Dietary', 'Other'];

const STATUS_LABEL = { reservation: 'Reservation', checkedIn: 'Checked In', checkedOut: 'Checked Out' };
const STATUS_COLOR = { reservation: '#1565c0', checkedIn: '#2e7d32', checkedOut: '#616161' };

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',     header: '#',            align: 'center', width: 5  },
  { key: 'guest',   header: 'Guest',        align: 'left',   width: 20 },
  { key: 'phone',   header: 'Phone',        align: 'left',   width: 14 },
  { key: 'room',    header: 'Room',         align: 'center', width: 11 },
  { key: 'type',    header: 'Request Type', align: 'left',   width: 18 },
  { key: 'details', header: 'Details',      align: 'left',   width: 28 },
  { key: 'status',  header: 'Status',       align: 'center', width: 13 },
  { key: 'arr',     header: 'Arrival',      align: 'center', width: 12 },
];

export default function GuestSpecialRequestsReport() {
  const dispatch    = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const loading     = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    // No status filter — a "for easy reference" register should surface requests recorded
    // against reservations, checked-in guests, and checked-out (historical) stays alike.
    dispatch(fetchBookings({}));
  }, [dispatch]);

  const typeColor = useMemo(() => {
    const map = new Map();
    REQUEST_TYPES.forEach((t, i) => map.set(t, TYPE_PALETTE[i % TYPE_PALETTE.length]));
    return (t) => map.get(t) || '#546e7a';
  }, []);

  // ── Flatten bookings → one row per special-request entry ──────────────────
  const ROWS = useMemo(() => {
    const out = [];
    rawBookings
      .filter((b) => b.status !== 'cancelled' && b.status !== 'noShow')
      .forEach((b) => {
        const requests = (b.specialRequests || []).filter((r) => r.requestType || r.details);
        if (!requests.length) return;
        const rooms = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
        const roomNumbers = rooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—';
        requests.forEach((r, idx) => {
          out.push({
            id: `${b._id}-${idx}`,
            bookingId: b._id,
            guest: b.guestName || '',
            phone: b.phone || '',
            company: b.companyName || '',
            roomNumbers,
            requestType: r.requestType || 'Other',
            details: r.details || '',
            status: b.status,
            arrival: b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : '',
            departure: b.departureDate ? String(b.departureDate).slice(0, 10) : '',
          });
        });
      });
    return out.sort((a, b) => (a.arrival < b.arrival ? 1 : a.arrival > b.arrival ? -1 : 0));
  }, [rawBookings]);

  // ── Filters ──────────────────────────────────────────────────────────────
  // fromDate/toDate default to firstOfMonth→today, same convention as GuestReport.jsx/
  // NoShowReport.jsx — filters against r.arrival (arrivalDate), not bookingDate, since this
  // report's existing sort/display is already arrival-anchored.
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const firstOfMonth = useMemo(() => today.slice(0, 8) + '01', [today]);

  const [typeFilter, setTypeFilter]   = useState('');
  const [guestSearch, setGuestSearch] = useState('');
  const [roomSearch, setRoomSearch]   = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate]       = useState(firstOfMonth);
  const [toDate, setToDate]           = useState(today);
  const [page, setPage]               = useState(0);
  const [rpp, setRpp]                 = useState(10);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (typeFilter && r.requestType !== typeFilter) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (roomSearch && !r.roomNumbers.toLowerCase().includes(roomSearch.toLowerCase())) return false;
    if (fromDate && r.arrival && r.arrival < fromDate) return false;
    if (toDate   && r.arrival && r.arrival > toDate)   return false;
    if (guestSearch) {
      const q = guestSearch.toLowerCase();
      if (!r.guest.toLowerCase().includes(q) && !r.phone.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [ROWS, typeFilter, statusFilter, roomSearch, guestSearch, fromDate, toDate]);

  useMemo(() => { setPage(0); }, [typeFilter, statusFilter, roomSearch, guestSearch, fromDate, toDate]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() {
    setTypeFilter(''); setStatusFilter(''); setRoomSearch(''); setGuestSearch('');
    setFromDate(firstOfMonth); setToDate(today);
  }
  const filtersActive = typeFilter || statusFilter || roomSearch || guestSearch || fromDate !== firstOfMonth || toDate !== today;

  const uniqueGuests = useMemo(() => new Set(filtered.map((r) => r.bookingId)).size, [filtered]);

  // ── Type-wise summary strip (mirrors RoomPlanReport's plan-summary chips) ──
  const typeSummary = useMemo(() => {
    const map = new Map();
    REQUEST_TYPES.forEach((t) => map.set(t, { type: t, count: 0 }));
    filtered.forEach((r) => {
      if (!map.has(r.requestType)) map.set(r.requestType, { type: r.requestType, count: 0 });
      map.get(r.requestType).count += 1;
    });
    return Array.from(map.values());
  }, [filtered]);

  const KPI = [
    { label: 'Total Requests', value: filtered.length, color: ACCENT, Icon: RoomServiceRoundedIcon },
    { label: 'Guests with Requests', value: uniqueGuests, color: '#1565c0', Icon: MeetingRoomRoundedIcon },
  ];

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      guest: r.guest,
      phone: r.phone || '—',
      room: r.roomNumbers,
      type: r.requestType,
      details: r.details || '—',
      status: STATUS_LABEL[r.status] || r.status,
      arr: fmtD(r.arrival),
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', guest: '', phone: '', room: '', type: 'Total',
      details: `${filtered.length} request${filtered.length !== 1 ? 's' : ''}`, status: '', arr: '',
    };
  }

  function exportSubtitle() {
    return `Date Range: ${fmtD(fromDate)} to ${fmtD(toDate)} · ${filtered.length} request${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Guest Special Requests',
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
        fileName: `guest-special-requests-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Special Requests',
        title: 'Guest Special Requests',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.72rem', py: 1, px: 0.9,
    bgcolor: ACCENT, color: '#fff !important', lineHeight: 1.25,
    whiteSpace: 'normal', wordBreak: 'break-word',
  };
  const DW = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', wordBreak: 'break-word' };
  const DN = { py: 0.65, px: 0.9, fontSize: '0.74rem', verticalAlign: 'top', whiteSpace: 'nowrap', overflow: 'hidden', textAlign: 'center' };

  const COLS = [
    { key: 'sno',    label: '#',              w: '4%'  },
    { key: 'guest',  label: 'Guest',           w: '16%' },
    { key: 'phone',  label: 'Phone',           w: '11%' },
    { key: 'room',   label: 'Room',            w: '9%'  },
    { key: 'type',   label: 'Request Type',    w: '14%' },
    { key: 'details',label: 'Details',         w: '26%' },
    { key: 'status', label: 'Status',          w: '10%' },
    { key: 'arr',    label: 'Arrival',         w: '10%' },
  ];

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Guest Special Requests"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} request${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha(ACCENT, 0.1), color: ACCENT }} />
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

              {/* ── Request-type summary strip ── */}
              {typeSummary.length > 0 && (
                <Stack direction="row" spacing={1} flexWrap="wrap" gap={1}>
                  <RoomServiceRoundedIcon sx={{ fontSize: 18, color: 'text.disabled', alignSelf: 'center' }} />
                  {typeSummary.map((t) => (
                    <Chip
                      key={t.type}
                      label={`${t.type} · ${t.count}`}
                      size="small"
                      sx={{
                        fontWeight: 700, fontSize: 11, height: 26,
                        bgcolor: alpha(typeColor(t.type), t.count > 0 ? 0.12 : 0.05),
                        color: t.count > 0 ? typeColor(t.type) : 'text.disabled',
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
                    bgcolor: filtersOpen ? alpha(ACCENT, 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha(ACCENT, 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: ACCENT }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                          <TextField fullWidth size="small" type="date" value={fromDate}
                            onChange={(e) => setFromDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                          <TextField fullWidth size="small" type="date" value={toDate}
                            onChange={(e) => setToDate(e.target.value)} InputLabelProps={{ shrink: true }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Request Type</Typography>
                          <TextField fullWidth select size="small" value={typeFilter}
                            onChange={(e) => setTypeFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Types</MenuItem>
                            {REQUEST_TYPES.map((t) => (
                              <MenuItem key={t} value={t}>{t}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Status</Typography>
                          <TextField fullWidth select size="small" value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All</MenuItem>
                            {Object.entries(STATUS_LABEL).map(([k, v]) => (
                              <MenuItem key={k} value={k}>{v}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room No.</Typography>
                          <TextField fullWidth size="small" placeholder="Search room…" value={roomSearch}
                            onChange={(e) => setRoomSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><MeetingRoomRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest / Phone</Typography>
                          <TextField fullWidth size="small" placeholder="Search guest or phone…" value={guestSearch}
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
                            <RoomServiceRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading special requests…' : 'No special requests recorded'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Requests added during reservation or booking edit will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      pageRows.map((r, i) => {
                        const rowBg = i % 2 === 0 ? '#fff' : alpha(ACCENT, 0.025);
                        const tc = typeColor(r.requestType);
                        const sc = STATUS_COLOR[r.status] || '#616161';
                        const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                        return (
                          <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha(ACCENT, 0.06) } }}>
                            <TableCell sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                            <TableCell sx={DW}>
                              <Typography sx={{ fontSize: '0.74rem', fontWeight: 600 }}>{r.guest}</Typography>
                              {r.company && (
                                <Typography sx={{ fontSize: '0.68rem', color: 'text.secondary' }}>{r.company}</Typography>
                              )}
                            </TableCell>
                            <TableCell sx={DN}>{r.phone || '—'}</TableCell>
                            <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.roomNumbers}</TableCell>
                            <TableCell sx={DN}>
                              <Chip size="small" label={r.requestType}
                                sx={{ fontWeight: 700, fontSize: 10, height: 22, bgcolor: alpha(tc, 0.12), color: tc }} />
                            </TableCell>
                            <TableCell sx={DW}>{r.details || '—'}</TableCell>
                            <TableCell sx={DN}>
                              <Chip size="small" label={STATUS_LABEL[r.status] || r.status}
                                sx={{ fontWeight: 700, fontSize: 10, height: 22, bgcolor: alpha(sc, 0.12), color: sc }} />
                            </TableCell>
                            <TableCell sx={DN}>{fmtD(r.arrival)}</TableCell>
                          </TableRow>
                        );
                      })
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
