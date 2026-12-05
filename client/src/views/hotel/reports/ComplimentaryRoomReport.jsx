import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchBookings, fetchComplimentaryTransactions } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CardGiftcardRoundedIcon from '@mui/icons-material/CardGiftcardRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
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

const HEADER_GRADIENT = 'linear-gradient(135deg, #6a1b9a 0%, #ab47bc 100%)';

function fmtD(d) {
  if (!d) return '—';
  const s = typeof d === 'string' ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10);
  const dt = new Date(s + 'T00:00:00');
  return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
}
function monthKeyLabel(d) {
  if (!d) return { key: 'unknown', label: 'Unknown' };
  const dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
  return {
    key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
    label: dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
  };
}

// Pax split into Adults/Children — best-effort from additionalGuests[].type (same schema
// limitation documented in ManagerReport §15's "No. of Guests" row: this app only tracks
// guest type at the booking level, not per night, so there's no true nightly A/C split).
function paxSplit(booking) {
  const extra = Array.isArray(booking?.additionalGuests) ? booking.additionalGuests : [];
  if (!extra.length) return { adults: Number(booking?.pax) || 1, children: 0 };
  const children = extra.filter((g) => String(g.type || '').toLowerCase() === 'child').length;
  return { adults: 1 + (extra.length - children), children };
}

const HEADERS = ['S.No', 'Folio No.', 'Room No.', 'Guest', 'Arrival', 'Departure', 'Source', 'No. of Nights', 'Pax (A/C)', 'Remark'];

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',     header: 'S.No',          align: 'center', width: 6  },
  { key: 'folioNo', header: 'Folio No.',     align: 'left',   width: 14 },
  { key: 'room',    header: 'Room No.',      align: 'center', width: 12 },
  { key: 'guest',   header: 'Guest',         align: 'left',   width: 20 },
  { key: 'arr',     header: 'Arrival',       align: 'center', width: 12 },
  { key: 'dep',     header: 'Departure',     align: 'center', width: 12 },
  { key: 'source',  header: 'Source',        align: 'left',   width: 13 },
  { key: 'nights',  header: 'No. of Nights', align: 'center', width: 13 },
  { key: 'pax',     header: 'Pax (A/C)',     align: 'center', width: 11 },
  { key: 'remark',  header: 'Remark',        align: 'left',   width: 22 },
];

export default function ComplimentaryRoomReport() {
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const transactions = useSelector((s) => s.hotel.complimentaryTransactions);
  const bookings     = useSelector((s) => s.hotel.bookings);
  const loading      = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo]     = useState('');

  const load = useCallback(() => {
    dispatch(fetchComplimentaryTransactions({}));
    dispatch(fetchBookings({}));
  }, [dispatch]);

  useEffect(() => { load(); }, [load]);

  const bookingsById = useMemo(() => {
    const map = new Map();
    bookings.forEach((b) => map.set(String(b._id), b));
    return map;
  }, [bookings]);

  // HotelTransaction is the source of truth (Res No / Folio No / Room / Guest / Nights /
  // Remark all live there — including for merged bills, where roomNumber is already the
  // combined "301, 304" string). Source and Pax split need the linked booking.
  const rows = useMemo(() => {
    const filtered = (transactions || []).filter((tx) => tx.isWhiteBill);
    return filtered
      .filter((tx) => {
        if (!dateFrom && !dateTo) return true;
        const arr = tx.arrivalDate ? String(tx.arrivalDate).slice(0, 10) : '';
        if (dateFrom && arr < dateFrom) return false;
        if (dateTo && arr > dateTo) return false;
        return true;
      })
      .sort((a, b) => new Date(a.arrivalDate || 0) - new Date(b.arrivalDate || 0))
      .map((tx, idx) => {
        const booking = bookingsById.get(String(tx.booking));
        const { adults, children } = paxSplit(booking);
        return {
          sno: idx + 1,
          folioNo: tx.billNo || '—',
          roomNumber: tx.roomNumber || '—',
          guestName: tx.guestName || '—',
          arrivalDate: tx.arrivalDate,
          departureDate: tx.departureDate,
          source: booking?.bookedVia || '—',
          nights: Number(tx.nights) || 1,
          adults, children,
          remark: tx.whiteBillRemark || '—',
          monthKey: monthKeyLabel(tx.arrivalDate).key,
          monthLabel: monthKeyLabel(tx.arrivalDate).label,
        };
      });
  }, [transactions, bookingsById, dateFrom, dateTo]);

  const monthGroups = useMemo(() => {
    const map = new Map();
    rows.forEach((r) => {
      if (!map.has(r.monthKey)) map.set(r.monthKey, { label: r.monthLabel, rows: [] });
      map.get(r.monthKey).rows.push(r);
    });
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  }, [rows]);

  const totalNights = rows.reduce((s, r) => s + r.nights, 0);

  function buildExportRows() {
    const out = [];
    monthGroups.forEach(({ label, rows: mRows }) => {
      out.push({ sno: `Month ${label}`, folioNo: '', room: '', guest: '', arr: '', dep: '', source: '', nights: '', pax: '', remark: '' });
      mRows.forEach((r) => {
        out.push({
          sno: r.sno, folioNo: r.folioNo, room: r.roomNumber, guest: r.guestName,
          arr: fmtD(r.arrivalDate), dep: fmtD(r.departureDate), source: r.source,
          nights: r.nights, pax: `${r.adults}/${r.children}`, remark: r.remark,
        });
      });
    });
    return out;
  }

  function buildExportTotals() {
    return { sno: '', folioNo: '', room: '', guest: '', arr: '', dep: '', source: 'Total', nights: totalNights, pax: '', remark: '' };
  }

  function exportSubtitle() {
    return (dateFrom || dateTo ? `Date Range: ${fmtD(dateFrom)} to ${fmtD(dateTo)}` : 'Date Range: All') + ` · ${rows.length} room${rows.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Complimentary Room Report',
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
        fileName: `complimentary-room-report${dateFrom ? `-${dateFrom}` : ''}${dateTo ? `_to_${dateTo}` : ''}.xlsx`,
        sheetName: 'Complimentary Room',
        title: 'Complimentary Room Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  const HDR = { fontWeight: 700, fontSize: '0.72rem', py: 0.9, px: 0.9, bgcolor: '#6a1b9a', color: '#fff !important', textAlign: 'center', whiteSpace: 'nowrap' };
  const cellSx = { py: 0.55, px: 0.9, fontSize: '0.76rem', textAlign: 'center', whiteSpace: 'nowrap' };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3, md: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <Grid container spacing={2}>
        <Grid size={12}>
          <MainCard
            border boxShadow
            title="Complimentary Room Report"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${rows.length} room${rows.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#6a1b9a', 0.1), color: '#6a1b9a' }} />
                <IconButton size="small" onClick={load} disabled={loading}
                  sx={{ border: '1px solid rgba(148,163,184,0.3)', borderRadius: 2 }}>
                  {loading ? <CircularProgress size={16} /> : <RefreshRoundedIcon sx={{ fontSize: 18 }} />}
                </IconButton>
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

              {/* KPI summary */}
              <Grid container spacing={1.5}>
                {[
                  { label: 'Complimentary Rooms', value: rows.length,   color: '#6a1b9a', Icon: CardGiftcardRoundedIcon },
                  { label: 'Total Nights',        value: totalNights,   color: '#00838f', Icon: CalendarMonthRoundedIcon },
                ].map(({ label, value, color, Icon }) => (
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

              {/* Filters */}
              <Grid container spacing={1.5} alignItems="flex-end">
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Date</Typography>
                    <TextField fullWidth size="small" type="date" value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Date</Typography>
                    <TextField fullWidth size="small" type="date" value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                  </Stack>
                </Grid>
              </Grid>

              {/* One block per month */}
              <Stack spacing={2.5}>
                {monthGroups.length === 0 ? (
                  <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', py: 4 }}>
                    {loading ? 'Loading…' : 'No complimentary rooms found for the selected period.'}
                  </Typography>
                ) : monthGroups.map(({ label, rows: mRows }) => (
                  <Box key={label}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                      <Box sx={{ width: 3, height: 16, borderRadius: 4, bgcolor: '#6a1b9a' }} />
                      <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#6a1b9a' }}>Month {label}</Typography>
                      <Chip label="Nights By: Whole Stay" size="small" sx={{ height: 18, fontSize: 9.5, fontWeight: 700, bgcolor: alpha('#6a1b9a', 0.08), color: '#6a1b9a' }} />
                    </Stack>
                    <TableContainer sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', overflowX: 'auto' }}>
                      <Table size="small" sx={{ minWidth: 760 }}>
                        <TableHead>
                          <TableRow>{HEADERS.map((h) => <TableCell key={h} sx={HDR}>{h}</TableCell>)}</TableRow>
                        </TableHead>
                        <TableBody>
                          {mRows.map((r) => (
                            <TableRow key={`${r.folioNo}-${r.sno}`} hover>
                              <TableCell sx={{ ...cellSx, color: 'text.disabled' }}>{r.sno}</TableCell>
                              <TableCell sx={{ ...cellSx, fontWeight: 700, color: '#6a1b9a' }}>{r.folioNo}</TableCell>
                              <TableCell sx={{ ...cellSx, fontWeight: 700 }}>{r.roomNumber}</TableCell>
                              <TableCell sx={{ ...cellSx, textAlign: 'left', fontWeight: 600 }}>{r.guestName}</TableCell>
                              <TableCell sx={cellSx}>{fmtD(r.arrivalDate)}</TableCell>
                              <TableCell sx={cellSx}>{fmtD(r.departureDate)}</TableCell>
                              <TableCell sx={cellSx}>{r.source}</TableCell>
                              <TableCell sx={{ ...cellSx, fontWeight: 700 }}>{r.nights}</TableCell>
                              <TableCell sx={cellSx}>{r.adults}/{r.children}</TableCell>
                              <TableCell sx={{ ...cellSx, textAlign: 'left', whiteSpace: 'normal', maxWidth: 220 }}>{r.remark}</TableCell>
                            </TableRow>
                          ))}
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
