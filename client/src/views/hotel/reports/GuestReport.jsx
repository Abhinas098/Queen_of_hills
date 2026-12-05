import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchBookingTypes } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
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

// Guest-account purple, reused from HotelGuestAccountDialog.jsx — this report is fundamentally
// guest-profile data, so ties to that same module color (agent.md §9b) rather than a new one.
const HEADER_GRADIENT = 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}
function computeAge(dobStr) {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age >= 0 ? age : null;
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',     header: '#',              align: 'center', width: 5  },
  { key: 'guest',   header: 'Guest Name',     align: 'left',   width: 20 },
  { key: 'company', header: 'Company Name',   align: 'left',   width: 18 },
  { key: 'resId',   header: 'Reservation Id', align: 'center', width: 14 },
  { key: 'bt',      header: 'Booking Type',   align: 'left',   width: 16 },
  { key: 'room',    header: 'Room No.',       align: 'left',   width: 12 },
  { key: 'arr',     header: 'Arrival',        align: 'center', width: 12 },
  { key: 'dep',     header: 'Departure',      align: 'center', width: 12 },
  { key: 'gender',  header: 'Gender',         align: 'center', width: 9  },
  { key: 'age',     header: 'Age',            align: 'center', width: 7  },
  { key: 'phone',   header: 'Phone No.',      align: 'left',   width: 14 },
  { key: 'address', header: 'Address',        align: 'left',   width: 22 },
  { key: 'email',   header: 'E-Mail',         align: 'left',   width: 20 },
  { key: 'amount',  header: 'Amount',         align: 'right',  width: 13 },
];

const COLS = [
  { key: 'sno',     label: '#',              w: '3%',  align: 'center' },
  { key: 'guest',   label: 'Guest Name',      w: '10%', align: 'left'   },
  { key: 'company', label: 'Company Name',    w: '9%',  align: 'left'   },
  { key: 'resId',   label: 'Reservation Id',  w: '6%',  align: 'center' },
  { key: 'bt',      label: 'Booking Type',    w: '9%',  align: 'left'   },
  { key: 'room',    label: 'Room No.',        w: '8%',  align: 'left'   },
  { key: 'arr',     label: 'Arrival',         w: '6%',  align: 'center' },
  { key: 'dep',     label: 'Departure',       w: '6%',  align: 'center' },
  { key: 'gender',  label: 'Gender',          w: '5%',  align: 'center' },
  { key: 'age',     label: 'Age',             w: '4%',  align: 'center' },
  { key: 'phone',   label: 'Phone No.',       w: '8%',  align: 'left'   },
  { key: 'address', label: 'Address',         w: '10%', align: 'left'  },
  { key: 'email',   label: 'E-Mail',          w: '8%',  align: 'left'  },
  { key: 'amount',  label: 'Amount',          w: '8%',  align: 'right' },
];

export default function GuestReport() {
  const dispatch    = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const bookingTypes = useSelector((s) => s.hotel.bookingTypes);
  const loading     = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchBookingTypes());
    dispatch(fetchBookings({}));   // no status filter — excludes only cancelled, client-side below
  }, [dispatch]);

  const today        = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  // ── Flatten bookings into report rows ───────────────────────────────────────
  const ROWS = useMemo(() => rawBookings
    .filter((b) => b.status !== 'cancelled')
    .map((b) => {
      const rooms       = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
      const roomNumbers = rooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—';

      const rpTotal = b.ratePeriods?.length
        ? b.ratePeriods.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : null;
      const amount = rpTotal !== null ? rpTotal : (Number(b.room?.rate) || 0) * (Number(b.nights) || 1);

      return {
        id: b._id,
        // External reference (bulk import) → internal standard-format booking number
        // (nextBookingNo(), e.g. "BK/25-26/001") → truncated Mongo id as an absolute last
        // resort. Same priority chain as BookingRegisterReport.jsx's orderNo.
        resId: b.resId || b.bookingNo || String(b._id).slice(-6).toUpperCase(),
        guest: b.guestName || '',
        company: b.companyName || '',
        bookingType: b.bookingType?.name || b.bookingType?.code || '—',
        roomNumbers,
        bookingDate: b.bookingDate   ? String(b.bookingDate).slice(0, 10)   : '',
        arrival:     b.arrivalDate   ? String(b.arrivalDate).slice(0, 10)   : '',
        departure:   b.departureDate ? String(b.departureDate).slice(0, 10) : '',
        gender: b.gender || '',
        age: computeAge(b.dob),
        phone: b.phone || '',
        address: b.address || '',
        email: b.email || '',
        isForeigner: !!b.isForeigner,
        amount,
      };
    }), [rawBookings]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [fromDate, setFromDate]             = useState(firstOfMonth);
  const [toDate, setToDate]                 = useState(today);
  const [guestSearch, setGuestSearch]       = useState('');
  const [companySearch, setCompanySearch]   = useState('');
  const [roomSearch, setRoomSearch]         = useState('');
  const [bookingTypeFilter, setBookingTypeFilter] = useState('');
  const [page, setPage]                     = useState(0);
  const [rpp, setRpp]                       = useState(10);
  const [filtersOpen, setFiltersOpen]       = useState(false);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (fromDate && r.bookingDate && r.bookingDate < fromDate) return false;
    if (toDate   && r.bookingDate && r.bookingDate > toDate)   return false;
    if (guestSearch   && !r.guest.toLowerCase().includes(guestSearch.toLowerCase()))     return false;
    if (companySearch && !r.company.toLowerCase().includes(companySearch.toLowerCase())) return false;
    if (roomSearch     && !r.roomNumbers.toLowerCase().includes(roomSearch.toLowerCase())) return false;
    if (bookingTypeFilter && r.bookingType !== bookingTypeFilter) return false;
    return true;
  }), [ROWS, fromDate, toDate, guestSearch, companySearch, roomSearch, bookingTypeFilter]);

  useMemo(() => { setPage(0); }, [fromDate, toDate, guestSearch, companySearch, roomSearch, bookingTypeFilter]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() {
    setFromDate(firstOfMonth); setToDate(today);
    setGuestSearch(''); setCompanySearch(''); setRoomSearch(''); setBookingTypeFilter('');
  }
  const filtersActive = guestSearch || companySearch || roomSearch || bookingTypeFilter || fromDate !== firstOfMonth || toDate !== today;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      guest: r.guest,
      company: r.company || '—',
      resId: r.resId,
      bt: r.bookingType,
      room: r.roomNumbers,
      arr: fmtD(r.arrival),
      dep: fmtD(r.departure),
      gender: r.gender || '—',
      age: r.age ?? '—',
      phone: r.phone || '—',
      address: r.address || '—',
      email: r.email || '—',
      amount: r.amount > 0 ? money(r.amount) : '—',
    }));
  }

  function buildExportTotals(totalAmt) {
    return {
      sno: '', guest: 'Total', company: '', resId: '', bt: '', room: '', arr: '', dep: '',
      gender: '', age: '', phone: '', address: '', email: '', amount: money(totalAmt),
    };
  }

  function exportSubtitle() {
    return `Date Range: ${fmtD(fromDate)} to ${fmtD(toDate)} · ${filtered.length} guest${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Guest Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals(totalAmount)[c.key]),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `guest-report-${today}.xlsx`,
        sheetName: 'Guest Report',
        title: 'Guest Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(totalAmount),
      });
    } finally {
      setExporting(false);
    }
  }

  const totalRooms   = filtered.reduce((s, r) => s + (r.roomNumbers === '—' ? 0 : r.roomNumbers.split(',').length), 0);
  const totalAmount  = filtered.reduce((s, r) => s + r.amount, 0);
  const foreignCount = filtered.filter((r) => r.isForeigner).length;
  const avgAmount     = filtered.length > 0 ? totalAmount / filtered.length : 0;

  const KPI = [
    { label: 'Guests',        value: filtered.length,   color: '#6a1b9a', Icon: GroupRoundedIcon },
    { label: 'Rooms Booked',  value: totalRooms,         color: '#1565c0', Icon: MeetingRoomRoundedIcon },
    { label: 'Total Amount',  value: money(totalAmount), color: '#2e7d32', Icon: PaidRoundedIcon },
    { label: 'Avg. / Guest',  value: money(avgAmount),   color: '#00838f', Icon: PersonRoundedIcon },
    { label: 'Foreign Guests', value: foreignCount,      color: '#e65100', Icon: PublicRoundedIcon },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.7rem', py: 1, px: 0.8,
    bgcolor: '#6a1b9a', color: '#fff !important', lineHeight: 1.25,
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
            title="Guest Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} guest${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#6a1b9a', 0.1), color: '#6a1b9a' }} />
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

              {/* ── Filters (collapsible — matches BillingRegister.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#6a1b9a', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#6a1b9a', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#6a1b9a' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#6a1b9a' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#6a1b9a' }} />}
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
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Guest</Typography>
                          <TextField fullWidth size="small" placeholder="Search guest…" value={guestSearch}
                            onChange={(e) => setGuestSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Company</Typography>
                          <TextField fullWidth size="small" placeholder="Search company…" value={companySearch}
                            onChange={(e) => setCompanySearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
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
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Booking Type</Typography>
                          <TextField fullWidth select size="small" value={bookingTypeFilter}
                            onChange={(e) => setBookingTypeFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Types</MenuItem>
                            {bookingTypes.map((t) => (
                              <MenuItem key={t._id} value={t.name}>{t.name}</MenuItem>
                            ))}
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
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 1200 }}>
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
                            <GroupRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading guest data…' : 'No guests found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Guests booked within the selected range will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#6a1b9a', 0.02);
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#6a1b9a', 0.06) } }}>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.guest}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.company || '—'}</TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled', fontFamily: 'monospace' }}>
                                <Tooltip title="Shortened system reference (this booking has no sequential reservation number)" arrow placement="top">
                                  <span>{r.resId}</span>
                                </Tooltip>
                              </TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.bookingType}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 600 }}>{r.roomNumbers}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.arrival)}</TableCell>
                              <TableCell align="center" sx={DN}>{fmtD(r.departure)}</TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.secondary' }}>{r.gender || '—'}</TableCell>
                              <TableCell align="center" sx={{ ...DN, color: 'text.secondary' }}>{r.age ?? '—'}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.phone || '—'}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.address || '—'}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.email || '—'}</TableCell>
                              <TableCell align="right" sx={{ ...DN, fontWeight: 700, color: '#2e7d32' }}>
                                {r.amount > 0 ? money(r.amount) : '—'}
                              </TableCell>
                            </TableRow>
                          );
                        })}

                        {/* Totals row — always the full filtered set, not just the current page */}
                        <TableRow sx={{ bgcolor: alpha('#6a1b9a', 0.09) }}>
                          <TableCell colSpan={13} sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                              Total — {filtered.length} guest{filtered.length !== 1 ? 's' : ''} · {totalRooms} room{totalRooms !== 1 ? 's' : ''}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1, px: 0.8 }}>
                            <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'success.dark', whiteSpace: 'nowrap' }}>
                              {money(totalAmount)}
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
