import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchRoomCancellations } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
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
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';

// Room Cancellation Register (2026-09-19, agent.md, explicit request — client feedback item #31).
// Red/crimson, matching HotelCancelRoomDialog.jsx's own "Cancel Room" gradient — a cancellation
// report should read as the same action, not a generic hotel-blue report.
const HEADER_GRADIENT = 'linear-gradient(135deg, #b71c1c 0%, #e53935 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

const EXPORT_COLUMNS = [
  { key: 'sno',        header: '#',              align: 'center', width: 5  },
  { key: 'room',       header: 'Room No.',       align: 'left',   width: 12 },
  { key: 'guest',      header: 'Guest Name',     align: 'left',   width: 20 },
  { key: 'phone',      header: 'Phone',          align: 'left',   width: 14 },
  { key: 'scope',      header: 'Scope',          align: 'center', width: 14 },
  { key: 'reason',     header: 'Reason',         align: 'left',   width: 30 },
  { key: 'cancelledBy', header: 'Cancelled By',  align: 'left',   width: 18 },
  { key: 'cancelledAt', header: 'Cancelled At',  align: 'left',   width: 18 },
];

const COLS = [
  { key: 'sno',        label: '#',            w: '4%',  align: 'center' },
  { key: 'room',       label: 'Room No.',     w: '9%',  align: 'left'   },
  { key: 'guest',      label: 'Guest Name',   w: '16%', align: 'left'   },
  { key: 'phone',      label: 'Phone',        w: '11%', align: 'left'   },
  { key: 'scope',      label: 'Scope',        w: '11%', align: 'center' },
  { key: 'reason',     label: 'Reason',       w: '27%', align: 'left'   },
  { key: 'cancelledBy', label: 'Cancelled By', w: '13%', align: 'left'  },
  { key: 'cancelledAt', label: 'Cancelled At', w: '13%', align: 'left'  },
];

function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function RoomCancellationRegister() {
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const cancellations = useSelector((s) => s.hotel.roomCancellations);
  const loading = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  // Default range — current month, same convention BookingRegisterReport.jsx uses.
  const today = new Date();
  const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const [dateFrom, setDateFrom] = useState(firstOfMonth.toLocaleDateString('en-CA'));
  const [dateTo, setDateTo] = useState(today.toLocaleDateString('en-CA'));
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rpp, setRpp] = useState(10);

  useEffect(() => {
    dispatch(fetchRoomCancellations({ from: dateFrom, to: dateTo }));
  }, [dispatch, dateFrom, dateTo]);

  const ROWS = useMemo(() => (cancellations || []).map((c) => ({
    id: c._id,
    room: c.roomNumber || '—',
    guest: c.guestName || '—',
    phone: c.phone || '—',
    wasEntireBooking: !!c.wasEntireBooking,
    reason: c.reason || '—',
    cancelledBy: c.cancelledByName || '—',
    cancelledAt: c.cancelledAt,
  })), [cancellations]);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return r.room.toLowerCase().includes(q) || r.guest.toLowerCase().includes(q) || r.phone.includes(q);
  }), [ROWS, search]);

  useMemo(() => { setPage(0); }, [search, dateFrom, dateTo]);

  const pageRows = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1, room: r.room, guest: r.guest, phone: r.phone,
      scope: r.wasEntireBooking ? 'Entire Booking' : 'Single Room',
      reason: r.reason, cancelledBy: r.cancelledBy, cancelledAt: fmtDateTime(r.cancelledAt),
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', room: 'Total', guest: `${filtered.length} cancellation${filtered.length !== 1 ? 's' : ''}`,
      phone: '', scope: '', reason: '', cancelledBy: '', cancelledAt: '',
    };
  }

  function exportSubtitle() {
    return `Date Range: ${dateFrom} to ${dateTo} · ${filtered.length} cancellation${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig, title: 'Room Cancellation Register', subtitle: exportSubtitle(),
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: buildExportRows().map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
      totalsRow: EXPORT_COLUMNS.map((c) => buildExportTotals()[c.key]),
    });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `room-cancellation-register-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Room Cancellations',
        title: 'Room Cancellation Register',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const HDR = {
    fontWeight: 700, fontSize: '0.72rem', py: 1, px: 0.9,
    bgcolor: '#c62828', color: '#fff !important', lineHeight: 1.25,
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
            title="Room Cancellation Register"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} cancellation${filtered.length !== 1 ? 's' : ''}`}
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

              {/* ── Filters ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', p: 2 }}>
                <Grid container spacing={1.5} alignItems="flex-end">
                  <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From</Typography>
                      <TextField fullWidth size="small" type="date" value={dateFrom}
                        InputLabelProps={{ shrink: true }}
                        onChange={(e) => setDateFrom(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To</Typography>
                      <TextField fullWidth size="small" type="date" value={dateTo}
                        InputLabelProps={{ shrink: true }}
                        onChange={(e) => setDateTo(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 12, md: 6 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Search</Typography>
                      <TextField fullWidth size="small" placeholder="Search by room, guest name, or phone…" value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                </Grid>
              </Paper>

              {/* ── Table — contained horizontal scroll on narrow screens (agent.md §10) ── */}
              <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 960 }}>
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
                            <CancelRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading…' : 'No cancellations in this range'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Rooms cancelled from a booking will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      pageRows.map((r, i) => {
                        const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                        const rowBg = i % 2 === 0 ? '#fff' : alpha('#c62828', 0.02);
                        return (
                          <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#c62828', 0.06) } }}>
                            <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                            <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.room}</TableCell>
                            <TableCell sx={DW}>{r.guest}</TableCell>
                            <TableCell sx={DN}>{r.phone}</TableCell>
                            <TableCell align="center" sx={DN}>
                              <Chip size="small" label={r.wasEntireBooking ? 'Entire Booking' : 'Single Room'}
                                sx={{ fontWeight: 700, fontSize: 10, height: 22,
                                  bgcolor: r.wasEntireBooking ? alpha('#c62828', 0.1) : alpha('#1565c0', 0.1),
                                  color: r.wasEntireBooking ? '#c62828' : '#1565c0' }} />
                            </TableCell>
                            <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.reason}</TableCell>
                            <TableCell sx={DW}>{r.cancelledBy}</TableCell>
                            <TableCell sx={DN}>{fmtDateTime(r.cancelledAt)}</TableCell>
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
                    const val = opt === 'ALL' ? -1 : opt;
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
                      onClick={() => setPage((p) => p - 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>‹</Button>
                    <Typography variant="caption" sx={{ fontWeight: 700, px: 1 }}>Page {page + 1} of {totalPages}</Typography>
                    <Button size="small" variant="outlined" disabled={page >= totalPages - 1}
                      onClick={() => setPage((p) => p + 1)}
                      sx={{ minWidth: 32, borderRadius: 2, py: 0.3, px: 0.8, fontSize: '0.72rem', borderColor: 'divider', color: 'text.secondary' }}>›</Button>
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
