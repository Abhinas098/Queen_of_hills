import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';

// Guest-account purple (agent.md §9b) — same module color as GuestReport.jsx since this is also
// fundamentally guest-profile data, grouped by phone instead of flattened one-row-per-booking.
const GRADIENT = 'linear-gradient(135deg, #6a1b9a 0%, #9c27b0 100%)';
const BRAND = '#6a1b9a';

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
function fmtD(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-');
  if (!y || !m || !d) return '—';
  return `${d}-${m}-${y.slice(2)}`;
}

// No Email column — HotelBooking does have an email field, but unlike the restaurant report this
// report's identity key is phone (agent.md §8: only include a column that is genuinely backed;
// email here is per-booking, not a stable guest identity, so it is left to Guest Report instead).
const EXPORT_COLUMNS = [
  { key: 'name',          header: 'Guest Name',       align: 'left',   width: 18 },
  { key: 'mobile',        header: 'Mobile No.',       align: 'left',   width: 14 },
  { key: 'visitCount',    header: 'No. of Visits',    align: 'center', width: 10 },
  { key: 'firstVisitLbl', header: 'First Visit',      align: 'left',   width: 14 },
  { key: 'lastVisitLbl',  header: 'Last Visit',       align: 'left',   width: 14 },
  { key: 'totalBookings', header: 'Total Bookings',   align: 'center', width: 10 },
  { key: 'totalRevenue',  header: 'Total Revenue',    align: 'right',  width: 13 },
  { key: 'avgBookingValue', header: 'Avg. Booking Value', align: 'right', width: 14 },
];

export default function HotelRepeatCustomerReport() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const rawBookings = useSelector((s) => s.hotel.bookings);
  const loading     = useSelector((s) => s.hotel.loading);

  useEffect(() => { dispatch(fetchBookings({})); }, [dispatch]);

  const today        = new Date().toISOString().split('T')[0];
  const firstOfMonth = today.slice(0, 8) + '01';

  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo, setDateTo]     = useState(today);
  const [search, setSearch]     = useState('');
  const [exporting, setExporting] = useState(false);
  const [detailCustomer, setDetailCustomer] = useState(null);
  const [page, setPage]               = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  // ── Group bookings by phone within the selected arrival-date range ─────────
  const { customers, summary } = useMemo(() => {
    const round2 = (n) => Math.round(n * 100) / 100;
    const byPhone = {};

    rawBookings
      .filter((b) => b.status !== 'cancelled')
      .filter((b) => String(b.phone || '').trim()) // no phone → not trackable as a repeat guest (agent.md §8)
      .filter((b) => {
        const arr = b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : '';
        if (dateFrom && arr && arr < dateFrom) return false;
        if (dateTo   && arr && arr > dateTo)   return false;
        return true;
      })
      .forEach((b) => {
        const phone = String(b.phone).trim();
        if (!byPhone[phone]) byPhone[phone] = { phone, name: b.guestName || '', visits: [], totalRevenue: 0 };
        const c = byPhone[phone];
        if (!c.name && b.guestName) c.name = b.guestName;

        const rooms       = [b.room, ...(b.linkedRooms || [])].filter(Boolean);
        const roomNumbers = rooms.map((r) => r.roomNumber).filter(Boolean).join(', ') || '—';
        const rpTotal = b.ratePeriods?.length
          ? b.ratePeriods.reduce((s, p) => s + (Number(p.amount) || 0), 0)
          : null;
        const amount = rpTotal !== null ? rpTotal : (Number(b.room?.rate) || 0) * (Number(b.nights) || 1);

        c.visits.push({
          arrival: b.arrivalDate ? String(b.arrivalDate).slice(0, 10) : null,
          departure: b.departureDate ? String(b.departureDate).slice(0, 10) : null,
          resId: b.resId || b.bookingNo || String(b._id).slice(-6).toUpperCase(),
          room: roomNumbers,
          bookingType: b.bookingType?.name || b.bookingType?.code || '—',
          company: b.companyName || '',
          amount,
        });
        c.totalRevenue += amount;
      });

    let list = Object.values(byPhone).map((c) => {
      const visitsSorted = [...c.visits].sort((a, b) => String(a.arrival).localeCompare(String(b.arrival)));
      return {
        name: c.name || 'Guest',
        mobile: c.phone,
        visitCount: c.visits.length,
        firstVisit: visitsSorted[0]?.arrival || null,
        lastVisit: visitsSorted[visitsSorted.length - 1]?.arrival || null,
        totalBookings: c.visits.length,
        totalRevenue: round2(c.totalRevenue),
        avgBookingValue: c.visits.length ? round2(c.totalRevenue / c.visits.length) : 0,
        visits: visitsSorted,
      };
    });

    if (search.trim()) {
      const s = search.trim().toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(s) || c.mobile.includes(s));
    }
    list.sort((a, b) => b.visitCount - a.visitCount);

    const repeated = list.filter((c) => c.visitCount > 1);
    return {
      customers: list,
      summary: {
        totalUniqueGuests: list.length,
        repeatedGuests: repeated.length,
        totalVisitsByRepeated: repeated.reduce((s, c) => s + c.visitCount, 0),
        totalRevenueFromRepeated: round2(repeated.reduce((s, c) => s + c.totalRevenue, 0)),
      },
    };
  }, [rawBookings, dateFrom, dateTo, search]);

  useMemo(() => { setPage(0); }, [dateFrom, dateTo, search]);

  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? customers : customers.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [customers, page, rowsPerPage]
  );

  const exportRows = useMemo(() => customers.map((r) => ({
    name: r.name, mobile: r.mobile, visitCount: r.visitCount,
    firstVisitLbl: fmtD(r.firstVisit), lastVisitLbl: fmtD(r.lastVisit),
    totalBookings: r.totalBookings, totalRevenue: money(r.totalRevenue), avgBookingValue: money(r.avgBookingValue),
  })), [customers]);

  function exportSubtitle() {
    return `${printConfig?.name || ''} · Date Range: ${fmtD(dateFrom)} to ${fmtD(dateTo)} · ${customers.length} guest${customers.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Hotel Repeated Customer Report',
      subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: exportRows.map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `hotel-repeated-customer-report-${today}.xlsx`,
        sheetName: 'Repeated Customers',
        title: 'Hotel Repeated Customer Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: exportRows,
      });
    } finally {
      setExporting(false);
    }
  }

  const summaryCards = [
    { label: 'Total Unique Guests', value: summary.totalUniqueGuests, color: '#0891B2', bg: '#ECFEFF' },
    { label: 'Repeated Guests', value: summary.repeatedGuests, color: BRAND, bg: '#F5F0FA' },
    { label: 'Total Visits by Repeated', value: summary.totalVisitsByRepeated, color: '#7C3AED', bg: '#F5F3FF' },
    { label: 'Total Revenue from Repeated', value: money(summary.totalRevenueFromRepeated), color: '#16A34A', bg: '#F0FDF4' },
  ];

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Hotel Repeated Customer Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${customers.length} guest${customers.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha(BRAND, 0.1), color: BRAND }} />
                <ReportExportMenu
                  disabled={customers.length === 0}
                  exporting={exporting}
                  onExportPdf={handleExportPdf}
                  onExportExcel={handleExportExcel}
                  sx={{ background: GRADIENT }}
                />
              </Stack>
            }
          >
            <Stack spacing={2.5}>
              {/* ── Filters ── */}
              <Grid container spacing={1.5} alignItems="center">
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <TextField fullWidth size="small" type="date" label="From Date" value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <TextField fullWidth size="small" type="date" label="To Date" value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Grid>
                <Grid size={{ xs: 12, sm: 12, md: 6 }}>
                  <TextField fullWidth size="small" placeholder="Search by name or mobile number…" value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} /></InputAdornment> } }}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                </Grid>
              </Grid>

              {/* ── Summary cards ── */}
              <Grid container spacing={1.5}>
                {summaryCards.map((c) => (
                  <Grid size={{ xs: 6, sm: 6, md: 3 }} key={c.label}>
                    <Box sx={{ p: 1.75, bgcolor: c.bg, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(c.color, 0.22) }}>
                      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{c.label}</Typography>
                      <Typography variant="h6" sx={{ fontWeight: 800, color: c.color, mt: 0.3 }}>{c.value}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Table ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 1100 }}>
                  <TableHead>
                    <TableRow sx={{ '& th': { bgcolor: alpha(BRAND, 0.08), color: BRAND, fontWeight: 700, fontSize: '0.78rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                      <TableCell>Guest Name</TableCell>
                      <TableCell>Mobile No.</TableCell>
                      <TableCell align="center">No. of Visits</TableCell>
                      <TableCell>First Visit</TableCell>
                      <TableCell>Last Visit</TableCell>
                      <TableCell align="center">Total Bookings</TableCell>
                      <TableCell align="right">Total Revenue</TableCell>
                      <TableCell align="right">Avg. Booking Value</TableCell>
                      <TableCell align="center">Visits</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {customers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9}>
                          <Box sx={{ py: 7, textAlign: 'center' }}>
                            <GroupsRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading guest data…' : 'No guests found for the selected period'}
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : displayedRows.map((r) => (
                      <TableRow key={r.mobile} hover>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>{r.name}</TableCell>
                        <TableCell sx={{ fontSize: '0.82rem' }}>{r.mobile}</TableCell>
                        <TableCell align="center">
                          <Chip size="small" label={r.visitCount} sx={{ fontWeight: 700, bgcolor: r.visitCount > 1 ? alpha(BRAND, 0.1) : 'grey.100', color: r.visitCount > 1 ? BRAND : 'text.secondary' }} />
                        </TableCell>
                        <TableCell sx={{ fontSize: '0.8rem' }}>{fmtD(r.firstVisit)}</TableCell>
                        <TableCell sx={{ fontSize: '0.8rem' }}>{fmtD(r.lastVisit)}</TableCell>
                        <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.totalBookings}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: BRAND }}>{money(r.totalRevenue)}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{money(r.avgBookingValue)}</TableCell>
                        <TableCell align="center">
                          <Tooltip title="Visit history">
                            <IconButton size="small" onClick={() => setDetailCustomer(r)}><VisibilityRoundedIcon fontSize="small" sx={{ color: BRAND }} /></IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              {customers.length > 0 && (
                <TablePagination
                  component="div"
                  count={customers.length}
                  page={page}
                  onPageChange={(_, newPage) => setPage(newPage)}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
                  rowsPerPageOptions={[10, 25, 50, 100]}
                />
              )}
            </Stack>
          </MainCard>
        </Grid>
      </Grid>

      {/* ── Visit history dialog (agent.md §9b / §10) ── */}
      <Dialog open={!!detailCustomer} onClose={() => setDetailCustomer(null)} fullWidth maxWidth="md" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <GroupsRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{detailCustomer?.name}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{detailCustomer?.mobile} · Visit History</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setDetailCustomer(null)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: '#fff', overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 680 }}>
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: 'grey.50', fontWeight: 700, fontSize: '0.78rem' } }}>
                  <TableCell>Arrival</TableCell>
                  <TableCell>Departure</TableCell>
                  <TableCell>Reservation Id</TableCell>
                  <TableCell>Room No.</TableCell>
                  <TableCell>Booking Type</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(detailCustomer?.visits || []).length === 0 ? (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.disabled' }}>No visits recorded</TableCell></TableRow>
                ) : detailCustomer.visits.map((v, idx) => (
                  <TableRow key={idx} hover>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{fmtD(v.arrival)}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{fmtD(v.departure)}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', fontFamily: 'monospace' }}>{v.resId}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{v.room}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{v.bookingType}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 700 }}>{v.amount > 0 ? money(v.amount) : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setDetailCustomer(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
