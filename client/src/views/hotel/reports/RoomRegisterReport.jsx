import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { fetchFloors, fetchRoomCategories, fetchRooms } from '../../../store/slices/hotel';
import { printReport, exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';

import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import BuildRoundedIcon from '@mui/icons-material/BuildRounded';
import CleaningServicesRoundedIcon from '@mui/icons-material/CleaningServicesRounded';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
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

// Blue, reused from Rooms.jsx master / HotelDashboard.jsx — this report is the Room master
// itself (agent.md §9b module-color-tie-in), not a new report-specific color.
const HEADER_GRADIENT = 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)';
const PAGE_OPTIONS = [10, 50, 100, 'ALL'];

// Same status → label/color map as HotelDashboard.jsx's STATUS constant — a room's status
// must read identically everywhere in the app, not get a report-specific relabeling.
const STATUS = {
  vacant:      { label: 'Vacant Clean',   color: '#2e7d32', Icon: MeetingRoomRoundedIcon },
  // Mirrors HotelDashboard.jsx's STATUS.reserved — was #2e7d32 (identical to Vacant Clean,
  // indistinguishable at a glance), changed to blue 2026-09-01, see that file's comment.
  reserved:    { label: 'Future Booking', color: '#1565c0', Icon: EventAvailableRoundedIcon },
  occupied:    { label: 'Occupied',       color: '#c62828', Icon: HotelRoundedIcon },
  // Mirrors HotelDashboard.jsx's STATUS.billPrinted exactly — see that file's comment.
  billPrinted: { label: 'Bill Printed',   color: '#f9a825', Icon: ReceiptLongRoundedIcon },
  dirty:       { label: 'Vacant Dirty',   color: '#6a1b9a', Icon: CleaningServicesRoundedIcon },
  // Mirrors HotelDashboard.jsx's STATUS.checkout — was #e65100 (too close to Bill Printed/Split
  // Bill's orange-amber family), changed to magenta 2026-09-01, see that file's comment.
  checkout:    { label: 'Due Checkout',   color: '#ad1457', Icon: LogoutRoundedIcon },
  // Split into two DISPLAY colors by `maintenanceCategory` (2026-07-12) — mirrors
  // HotelDashboard.jsx's getStatusKey()/STATUS.blocked exactly (same comment above applies: must
  // read identically everywhere). DB status value stays "maintenance" for both.
  maintenance: { label: 'Maintenance',    color: '#546e7a', Icon: BuildRoundedIcon },
  blocked:     { label: 'Blocked',        color: '#8d6e63', Icon: BlockRoundedIcon },
};

// Mirrors HotelDashboard.jsx's getStatusKey() — same split, different file (no shared constants
// module exists between hotel components in this codebase; keep both in sync manually).
function getStatusKey(room) {
  if (room.status === 'occupied' && room.billPrinted) return 'billPrinted';
  if (room.status !== 'maintenance') return room.status;
  return room.maintenanceCategory && room.maintenanceCategory !== 'Maintenance' ? 'blocked' : 'maintenance';
}

// ── Export column config — shared shape for both PDF and Excel export (utils/reportExport.js) ──
const EXPORT_COLUMNS = [
  { key: 'sno',    header: '#',            align: 'center', width: 5  },
  { key: 'room',   header: 'Room No.',     align: 'left',   width: 14 },
  { key: 'type',   header: 'Room Type',    align: 'left',   width: 18 },
  { key: 'bed',    header: 'Bed Type',     align: 'left',   width: 14 },
  { key: 'pax',    header: 'Pax Capacity', align: 'center', width: 12 },
  { key: 'floor',  header: 'Floor Name',   align: 'left',   width: 20 },
  { key: 'status', header: 'Status',       align: 'center', width: 16 },
];

const COLS = [
  { key: 'sno',     label: '#',            w: '4%',  align: 'center' },
  { key: 'room',    label: 'Room No.',      w: '12%', align: 'left'   },
  { key: 'type',    label: 'Room Type',     w: '16%', align: 'left'   },
  { key: 'bed',     label: 'Bed Type',      w: '12%', align: 'left'   },
  { key: 'pax',     label: 'Pax Capacity',  w: '10%', align: 'center' },
  { key: 'floor',   label: 'Floor Name',    w: '26%', align: 'left'   },
  { key: 'status',  label: 'Status',        w: '20%', align: 'center' },
];

export default function RoomRegisterReport() {
  const dispatch       = useDispatch();
  const { printConfig } = useAuth();
  const rooms          = useSelector((s) => s.hotel.rooms);
  const roomCategories = useSelector((s) => s.hotel.roomCategories);
  const floors         = useSelector((s) => s.hotel.floors);
  const loading        = useSelector((s) => s.hotel.loading);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    dispatch(fetchRooms());
    dispatch(fetchRoomCategories());
    dispatch(fetchFloors());
  }, [dispatch]);

  // ── Flatten rooms into report rows ──────────────────────────────────────────
  const ROWS = useMemo(() => rooms.map((r) => ({
    id: r._id,
    roomNumber: r.roomNumber || r.roomName || '—',
    roomType: r.roomCategory?.name || '—',
    bedType: r.bedType?.name || '—',
    capacity: r.capacity || '',
    floorName: r.floor ? `${r.floor.floorNo}.${r.floor.floorName}` : '—',
    floorRaw: r.floor?.floorName || '',
    status: r.status || 'vacant',
    statusKey: getStatusKey(r),
  })), [rooms]);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [roomSearch, setRoomSearch]         = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('');
  const [floorFilter, setFloorFilter]       = useState('');
  const [statusFilter, setStatusFilter]     = useState('');
  const [page, setPage]                     = useState(0);
  const [rpp, setRpp]                       = useState(10);
  const [filtersOpen, setFiltersOpen]       = useState(false);

  const filtered = useMemo(() => ROWS.filter((r) => {
    if (roomSearch && !r.roomNumber.toLowerCase().includes(roomSearch.toLowerCase())) return false;
    if (roomTypeFilter && r.roomType !== roomTypeFilter) return false;
    if (floorFilter && r.floorRaw !== floorFilter) return false;
    if (statusFilter && r.statusKey !== statusFilter) return false;
    return true;
  }), [ROWS, roomSearch, roomTypeFilter, floorFilter, statusFilter]);

  useMemo(() => { setPage(0); }, [roomSearch, roomTypeFilter, floorFilter, statusFilter]);

  const pageRows   = rpp === -1 ? filtered : filtered.slice(page * rpp, page * rpp + rpp);
  const totalPages = rpp === -1 ? 1 : Math.ceil(filtered.length / rpp);

  function clearFilters() { setRoomSearch(''); setRoomTypeFilter(''); setFloorFilter(''); setStatusFilter(''); }
  const filtersActive = roomSearch || roomTypeFilter || floorFilter || statusFilter;

  function buildExportRows() {
    return filtered.map((r, i) => ({
      sno: i + 1,
      room: r.roomNumber,
      type: r.roomType,
      bed: r.bedType,
      pax: r.capacity || '—',
      floor: r.floorName,
      status: STATUS[r.statusKey]?.label || r.status,
    }));
  }

  function buildExportTotals() {
    return {
      sno: '', room: 'Total', type: `${filtered.length} room${filtered.length !== 1 ? 's' : ''}`,
      bed: '', pax: '', floor: '', status: '',
    };
  }

  function exportSubtitle() {
    return `As on: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · ${filtered.length} room${filtered.length !== 1 ? 's' : ''}`;
  }

  function handleExportPdf() {
    printReport({
      printConfig,
      title: 'Room Register',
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
        fileName: `room-register-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Room Register',
        title: 'Room Register',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: buildExportTotals(),
      });
    } finally {
      setExporting(false);
    }
  }

  // ── Room-type summary (mirrors the reference's little "Room Type / Room No." count table) ──
  const typeSummary = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => map.set(r.roomType, (map.get(r.roomType) || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  const statusCounts = useMemo(() => {
    const map = new Map();
    filtered.forEach((r) => map.set(r.status, (map.get(r.status) || 0) + 1));
    return map;
  }, [filtered]);

  const KPI = [
    { label: 'Total Rooms',   value: filtered.length,                          color: '#1565c0' },
    { label: 'Vacant',        value: statusCounts.get('vacant') || 0,          color: '#2e7d32' },
    { label: 'Occupied',      value: statusCounts.get('occupied') || 0,        color: '#c62828' },
    { label: 'Dirty',         value: statusCounts.get('dirty') || 0,           color: '#6a1b9a' },
    { label: 'Due Checkout',  value: statusCounts.get('checkout') || 0,        color: '#ad1457' },
  ];

  // theme's global MuiTableCell override (compStyleOverride.jsx) forces a dark color on
  // `.MuiTableCell-head` with higher specificity than a plain sx color — `!important` required.
  const HDR = {
    fontWeight: 700, fontSize: '0.72rem', py: 1, px: 0.9,
    bgcolor: '#1565c0', color: '#fff !important', lineHeight: 1.25,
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
            title="Room Register"
            secondary={
              <Stack direction="row" spacing={1} alignItems="center">
                <Chip label={`${filtered.length} room${filtered.length !== 1 ? 's' : ''}`}
                  size="small" sx={{ fontWeight: 700, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0' }} />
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
                {KPI.map(({ label, value, color }) => (
                  <Grid key={label} size={{ xs: 6, sm: 4, md: 2.4 }}>
                    <Box sx={{ p: 1.5, borderRadius: 2.5, border: '1.5px solid', borderColor: alpha(color, 0.24), bgcolor: alpha(color, 0.06), textAlign: 'center' }}>
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color, lineHeight: 1.15 }}>{value}</Typography>
                      <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', whiteSpace: 'nowrap' }}>{label}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              {/* ── Room-type summary strip (mirrors the reference's Room Type / Room No. count table) ── */}
              {typeSummary.length > 0 && (
                <Stack direction="row" spacing={1} flexWrap="wrap" gap={1}>
                  {typeSummary.map(([type, count]) => (
                    <Chip key={type} label={`${type} · ${count}`} size="small"
                      sx={{ fontWeight: 700, fontSize: 11, height: 26, bgcolor: alpha('#1565c0', 0.08), color: '#1565c0' }} />
                  ))}
                </Stack>
              )}

              {/* ── Filters (collapsible — matches BillingRegister.jsx pattern) ── */}
              <Paper elevation={0} sx={{ borderRadius: 2.5, border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  onClick={() => setFiltersOpen((v) => !v)}
                  sx={{
                    px: 2, py: 1.25, cursor: 'pointer', userSelect: 'none',
                    bgcolor: filtersOpen ? alpha('#1565c0', 0.05) : 'transparent',
                    borderBottom: filtersOpen ? '1px solid' : 'none', borderColor: 'divider',
                    '&:hover': { bgcolor: alpha('#1565c0', 0.08) },
                  }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TuneRoundedIcon sx={{ fontSize: 18, color: '#1565c0' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Filters</Typography>
                    {filtersActive && (
                      <Chip label="Active" size="small"
                        sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: alpha('#e65100', 0.1), color: '#e65100' }} />
                    )}
                  </Stack>
                  <IconButton size="small" sx={{ p: 0.25, pointerEvents: 'none' }}>
                    {filtersOpen
                      ? <ExpandLessRoundedIcon sx={{ fontSize: 18, color: '#1565c0' }} />
                      : <ExpandMoreRoundedIcon sx={{ fontSize: 18, color: '#1565c0' }} />}
                  </IconButton>
                </Stack>

                <Collapse in={filtersOpen}>
                  <Box sx={{ p: 2 }}>
                    <Grid container spacing={1.5} alignItems="flex-end">
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room No.</Typography>
                          <TextField fullWidth size="small" placeholder="Search room…" value={roomSearch}
                            onChange={(e) => setRoomSearch(e.target.value)}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" sx={{ color: 'text.disabled' }} /></InputAdornment> }}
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
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Floor</Typography>
                          <TextField fullWidth select size="small" value={floorFilter}
                            onChange={(e) => setFloorFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Floors</MenuItem>
                            {floors.map((f) => (
                              <MenuItem key={f._id} value={f.floorName}>{f.floorNo}.{f.floorName}</MenuItem>
                            ))}
                          </TextField>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Status</Typography>
                          <TextField fullWidth select size="small" value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                            <MenuItem value="">All Statuses</MenuItem>
                            {Object.entries(STATUS).map(([key, meta]) => (
                              <MenuItem key={key} value={key}>{meta.label}</MenuItem>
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
                <Table size="small" sx={{ tableLayout: 'fixed', width: '100%', minWidth: 860 }}>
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
                            <MeetingRoomRoundedIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="h5" color="text.secondary">
                              {loading ? 'Loading rooms…' : 'No rooms found'}
                            </Typography>
                            <Typography variant="body2" color="text.disabled">
                              Rooms created in Hotel Masters will appear here.
                            </Typography>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ) : (
                      <>
                        {pageRows.map((r, i) => {
                          const globalIdx = rpp === -1 ? i + 1 : page * rpp + i + 1;
                          const rowBg = i % 2 === 0 ? '#fff' : alpha('#1565c0', 0.02);
                          const meta = STATUS[r.statusKey] || { label: r.status, color: '#546e7a' };
                          return (
                            <TableRow key={r.id} sx={{ bgcolor: rowBg, '&:hover': { bgcolor: alpha('#1565c0', 0.06) } }}>
                              <TableCell align="center" sx={{ ...DN, color: 'text.disabled' }}>{globalIdx}</TableCell>
                              <TableCell sx={{ ...DW, fontWeight: 700 }}>{r.roomNumber}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.roomType}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.bedType}</TableCell>
                              <TableCell align="center" sx={DN}>{r.capacity || '—'}</TableCell>
                              <TableCell sx={{ ...DW, color: 'text.secondary' }}>{r.floorName}</TableCell>
                              <TableCell align="center" sx={DN}>
                                <Chip size="small" label={meta.label}
                                  sx={{ fontWeight: 700, fontSize: 10.5, height: 22, bgcolor: alpha(meta.color, 0.1), color: meta.color }} />
                              </TableCell>
                            </TableRow>
                          );
                        })}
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
