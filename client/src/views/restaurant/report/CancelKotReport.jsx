import { useCallback, useEffect, useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CancelPresentationRoundedIcon from '@mui/icons-material/CancelPresentationRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TableBarRoundedIcon from '@mui/icons-material/TableBarRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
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
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from 'react-redux';
import { fetchCancelKotReportData } from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import useAuth from '../../../hooks/useAuth';
import EditLogDialog from '../../../ui-component/EditLogDialog';
import ReportExportSendButton from '../components/ReportExportSendButton';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function num(n) {
  const v = Number(n) || 0;
  return v === 0 ? '—' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const EXPORT_COLUMNS = [
  { key: 'sno',         header: 'S.No',        align: 'center', width: 6  },
  { key: 'date',        header: 'Date',        align: 'center', width: 12 },
  { key: 'kotNo',       header: 'Order No',    align: 'left',   width: 14 },
  { key: 'table',       header: 'Table',       align: 'left',   width: 12 },
  { key: 'area',        header: 'Area',        align: 'left',   width: 12 },
  { key: 'arrival',     header: 'Arrival',     align: 'center', width: 10 },
  { key: 'departure',   header: 'Departure',   align: 'center', width: 10 },
  { key: 'particulars', header: 'Particulars', align: 'left',   width: 24 },
  { key: 'pax',         header: 'Pax',         align: 'center', width: 6  },
  { key: 'amount',      header: 'Amount',      align: 'right',  width: 12 },
  { key: 'status',      header: 'Status',      align: 'center', width: 12 },
  { key: 'remark',      header: 'Remark',      align: 'left',   width: 22 },
];

// Defaults the date filter to today (2026-09-16, agent.md) — see BillingRegister.jsx's identical
// helper for the full rationale (empty dateFrom/dateTo meant "All", making every first open of a
// register a 10+ second unbounded query).
function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

// Added only with separate KOT / BOT.
const KIND_COLUMNS = [
  { key: 'kinds',   header: 'KOT / BOT',  align: 'center', width: 10 },
  { key: 'tickets', header: 'Ticket No',  align: 'left',   width: 18 },
];
const KIND_FILTERS = ['All', 'KOT', 'BOT'];
const KIND_STYLE = { KOT: { bgcolor: '#FFF7ED', color: '#C2410C' }, BOT: { bgcolor: '#EEF2FF', color: '#4338CA' } };

export default function CancelKotReport() {
  const { printConfig } = useAuth();
  const botEnabled = Boolean(printConfig?.botEnabled);
  const [kind, setKind] = useState('All');
  const dispatch = useDispatch();
  const { cancelKotRows: allRows = [], cancelKotLoading: loading = false, cancelKotError: error } = useSelector((s) => s.restaurant || {});
  const rows = useMemo(
    () => (botEnabled && kind !== 'All' ? allRows.filter((row) => row.kinds?.includes(kind)) : allRows),
    [allRows, botEnabled, kind]
  );
  const columns = useMemo(
    () => (botEnabled ? [...EXPORT_COLUMNS.slice(0, 3), ...KIND_COLUMNS, ...EXPORT_COLUMNS.slice(3)] : EXPORT_COLUMNS),
    [botEnabled]
  );
  const columnCount = botEnabled ? 12 : 11;

  const [page, setPage]               = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [exporting, setExporting]     = useState(false);

  const [dateFrom, setDateFrom]       = useState(todayIso());
  const [dateTo, setDateTo]           = useState(todayIso());
  const [search, setSearch]           = useState('');
  const [searchInput, setSearchInput] = useState('');

  const [logOpen, setLogOpen] = useState(false);
  const [logRow, setLogRow]   = useState(null);
  const openLog = (row) => { setLogRow(row); setLogOpen(true); };

  const load = useCallback(() => {
    setPage(0);
    dispatch(fetchCancelKotReportData({ dateFrom, dateTo, search }));
  }, [dispatch, dateFrom, dateTo, search]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const totals = useMemo(() => ({
    count:  rows.length,
    pax:    rows.reduce((s, r) => s + (Number(r.pax) || 0), 0),
    amount: rows.reduce((s, r) => s + (Number(r.amount) || 0), 0),
    avg:    rows.length > 0 ? (rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) / rows.length) : 0,
  }), [rows]);

  const displayedRows = useMemo(
    () => rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [rows, page, rowsPerPage]
  );

  const sendRows = useMemo(() => rows.map((row, idx) => ({
    sno: idx + 1,
    date: fmt(row.date),
    kotNo: row.kotNo || '—',
    kinds: row.kinds?.join(' + ') || '—',
    tickets: row.tickets?.join(', ') || '—',
    table: row.tableName || '—',
    area: row.area || '—',
    arrival: fmtTime(row.arrivalTime),
    departure: fmtTime(row.departureTime),
    particulars: row.particulars || '—',
    pax: row.pax ?? 1,
    amount: Number(row.amount) || 0,
    status: 'Cancelled',
    remark: row.remark || '—',
  })), [rows]);
  const sendSubtitle = dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates'));

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `Cancel_Order_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
        sheetName: 'Cancel Order',
        title: 'Cancelled Orders Report',
        subtitle: dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates')),
        columns,
        rows: sendRows,
        totalsRow: {
          particulars: 'Total',
          pax: totals.pax,
          amount: totals.amount,
        },
      });
    } finally {
      setExporting(false);
    }
  };

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSearchInput('');
    setSearch('');
    setPage(0);
  };

  const hasActiveFilters = Boolean(dateFrom || dateTo || searchInput);

  const statCards = [
    {
      label: 'Cancelled Orders',
      value: `${totals.count} Void Orders`,
      icon: <CancelPresentationRoundedIcon sx={{ fontSize: 24, color: '#DC2626' }} />,
      bg: '#FEF2F2',
      border: '#FECACA',
    },
    {
      label: 'Cancelled Guest Covers',
      value: `${totals.pax} Guests`,
      icon: <PeopleAltRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Cancelled Order Value',
      value: `₹${totals.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
    {
      label: 'Avg Void Order Value',
      value: `₹${totals.avg.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />,
      bg: '#F0FDF4',
      border: '#BBF7D0',
    },
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* Top Action / Hero Banner */}
      <Box
        sx={{
          background: GRADIENT,
          borderRadius: '20px',
          p: { xs: 2.5, md: 3 },
          color: '#fff',
          mb: 3,
          boxShadow: '0 8px 32px rgba(222, 90, 61, 0.25)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={2}
        >
          <Box>
            <Stack direction="row" alignItems="center" spacing={1.5}>
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: '12px',
                  bgcolor: 'rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <CancelPresentationRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  Cancel Order Report
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  {botEnabled ? 'Cancelled kitchen (KOT) and bar (BOT) orders, staff remarks & value impact' : 'Cancelled orders, staff remarks & value impact'}
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Tooltip title="Refresh Report">
              <span>
                <IconButton
                  onClick={load}
                  disabled={loading}
                  sx={{
                    color: '#fff',
                    bgcolor: 'rgba(255,255,255,0.15)',
                    backdropFilter: 'blur(8px)',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' },
                    p: 1.2,
                  }}
                >
                  <RefreshRoundedIcon
                    sx={{
                      animation: loading ? 'spin 1s linear infinite' : 'none',
                      '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } },
                    }}
                  />
                </IconButton>
              </span>
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExport}
              disabled={rows.length === 0 || exporting}
              sx={{
                bgcolor: '#fff',
                color: BRAND,
                fontWeight: 700,
                borderRadius: '12px',
                px: 2.5,
                py: 1,
                boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                textTransform: 'none',
                '&:hover': { bgcolor: '#fdf3f0', transform: 'translateY(-1px)' },
                '&.Mui-disabled': {
                  bgcolor: 'rgba(255,255,255,0.3)',
                  color: 'rgba(255,255,255,0.7)',
                },
              }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
            <ReportExportSendButton
              title="Cancelled Orders Report"
              subtitle={sendSubtitle}
              columns={columns}
              rows={sendRows}
              totalsRow={{ particulars: 'Total', pax: totals.pax, amount: totals.amount }}
            />
          </Stack>
        </Stack>
      </Box>

      {/* Metric summary Cards */}
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        {statCards.map((c, i) => (
          <Grid size={{ xs: 12, sm: 6, md: 3 }} key={i}>
            <Box
              sx={{
                p: 2.5,
                bgcolor: '#fff',
                borderRadius: '16px',
                border: `1px solid ${c.border}`,
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                transition: 'all 0.2s ease',
                '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 6px 20px rgba(0,0,0,0.06)' },
              }}
            >
              <Box>
                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, letterSpacing: 0.2 }}>
                  {c.label}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1E293B', mt: 0.5 }}>
                  {c.value}
                </Typography>
              </Box>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: '12px',
                  bgcolor: c.bg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {c.icon}
              </Box>
            </Box>
          </Grid>
        ))}
      </Grid>

      {/* Filter / Search Bar */}
      <Box
        sx={{
          p: 2.5,
          bgcolor: '#fff',
          borderRadius: '16px',
          border: '1px solid #F1ECE8',
          boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
          mb: 3,
        }}
      >
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="From Date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="To Date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 8, md: 5 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by order number or table..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon sx={{ fontSize: 20, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 1 }}>
            {hasActiveFilters && (
              <Button
                fullWidth
                size="small"
                variant="outlined"
                color="secondary"
                startIcon={<ClearRoundedIcon />}
                onClick={handleClearFilters}
                sx={{
                  height: 40,
                  borderRadius: '10px',
                  textTransform: 'none',
                  fontWeight: 600,
                  borderColor: '#E2E8F0',
                  color: '#64748B',
                  '&:hover': { borderColor: '#CBD5E1', bgcolor: '#F8FAFC' }
                }}
              >
                Clear
              </Button>
            )}
          </Grid>
        </Grid>
        {botEnabled && (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
            {KIND_FILTERS.map((option) => (
              <Chip
                key={option}
                label={option}
                color={kind === option ? 'primary' : 'default'}
                variant={kind === option ? 'filled' : 'outlined'}
                onClick={() => {
                  setKind(option);
                  setPage(0);
                }}
                sx={{ fontWeight: 700 }}
              />
            ))}
          </Stack>
        )}
      </Box>

      {/* Table Container */}
      <Box
        sx={{
          bgcolor: '#fff',
          borderRadius: '16px',
          border: '1px solid #F1ECE8',
          boxShadow: '0 2px 12px rgba(0,0,0,0.03)',
          overflow: 'hidden',
        }}
      >
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5 } }}>
                <TableCell align="center" sx={{ width: 60 }}>S.No</TableCell>
                <TableCell align="center" sx={{ width: 110 }}>Date</TableCell>
                <TableCell sx={{ width: 130 }}>Order No</TableCell>
                {botEnabled && <TableCell sx={{ width: 150 }}>KOT / BOT</TableCell>}
                <TableCell sx={{ width: 130 }}>Table & Area</TableCell>
                <TableCell sx={{ width: 150 }}>Arrival / Depart</TableCell>
                <TableCell>Particular</TableCell>
                <TableCell align="center" sx={{ width: 65 }}>Pax</TableCell>
                <TableCell align="right" sx={{ width: 110 }}>Amount</TableCell>
                <TableCell align="center" sx={{ width: 100 }}>Status</TableCell>
                <TableCell sx={{ width: 160 }}>Cancellation Remark</TableCell>
                <TableCell align="center" sx={{ width: 65 }}>Log</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={columnCount} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading cancelled orders...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : displayedRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columnCount} align="center" sx={{ py: 8 }}>
                    <CancelPresentationRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No cancelled orders found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      {hasActiveFilters
                        ? 'Try selecting a different date range or adjusting your search query.'
                        : 'No cancelled orders for this period.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((row, idx) => (
                  <TableRow
                    key={`${row.kotNo}-${row.sl}-${idx}`}
                    hover
                    sx={{
                      '&:nth-of-type(even)': { bgcolor: '#FCFDFD' },
                      '&:last-child td, &:last-child th': { border: 0 },
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    <TableCell align="center" sx={{ color: '#64748B', fontWeight: 500 }}>
                      {page * rowsPerPage + idx + 1}
                    </TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap', fontWeight: 500, color: '#334155' }}>
                      {fmt(row.date)}
                    </TableCell>
                    <TableCell sx={{ color: '#DC2626', fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                      {row.kotNo}
                    </TableCell>
                    {botEnabled && (
                      <TableCell>
                        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                          {(row.kinds || []).map((name) => (
                            <Chip key={name} size="small" label={name} sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800, ...KIND_STYLE[name] }} />
                          ))}
                        </Stack>
                        <Typography variant="caption" sx={{ color: '#64748B' }}>
                          {row.tickets?.join(', ') || '—'}
                        </Typography>
                      </TableCell>
                    )}
                    <TableCell sx={{ fontWeight: 600, color: '#1E293B' }}>
                      <Stack direction="row" alignItems="center" spacing={0.8}>
                        <TableBarRoundedIcon sx={{ fontSize: 16, color: '#94A3B8' }} />
                        <Box>
                          <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.82rem', color: '#1E293B' }}>
                            {row.tableName}
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#94A3B8', fontSize: '0.72rem' }}>
                            {row.area || 'Dine-in'}
                          </Typography>
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ color: '#475569', fontSize: '0.8rem' }}>
                      <Typography variant="body2" sx={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>
                        {fmtTime(row.arrivalTime)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: '#94A3B8', fontSize: '0.72rem' }}>
                        to {fmtTime(row.departureTime)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 240 }}>
                      {row.particulars ? (
                        <Tooltip title={row.particulars} arrow placement="top">
                          <Typography
                            variant="body2"
                            sx={{
                              fontSize: '0.82rem',
                              color: '#1E293B',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {row.particulars}
                          </Typography>
                        </Tooltip>
                      ) : (
                        <Typography variant="body2" sx={{ color: '#94A3B8' }}>—</Typography>
                      )}
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: 600, color: '#475569' }}>
                      {row.pax}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, color: '#DC2626' }}>
                      {num(row.amount)}
                    </TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={row.cancelType === 'Item Cancel' ? 'Item Void' : 'Cancelled'}
                        sx={{
                          height: 20,
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          bgcolor: row.cancelType === 'Item Cancel' ? '#FFF7ED' : '#FEF2F2',
                          color: row.cancelType === 'Item Cancel' ? '#EA580C' : '#DC2626',
                          border: row.cancelType === 'Item Cancel' ? '1px solid #FFEDD5' : '1px solid #FECACA',
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ maxWidth: 180 }}>
                      {row.remark ? (
                        <Tooltip title={row.remark} arrow placement="top">
                          <Typography
                            variant="body2"
                            sx={{
                              fontSize: '0.8rem',
                              color: '#64748B',
                              fontStyle: 'italic',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {row.remark}
                          </Typography>
                        </Tooltip>
                      ) : (
                        <Typography variant="body2" sx={{ color: '#94A3B8' }}>—</Typography>
                      )}
                    </TableCell>
                    <TableCell align="center">
                      <Tooltip title="View Edit & Audit History">
                        <IconButton
                          size="small"
                          onClick={() => openLog(row)}
                          sx={{
                            width: 30,
                            height: 30,
                            borderRadius: '8px',
                            color: BRAND,
                            bgcolor: '#FFF5F2',
                            border: '1px solid #FED7CC',
                            '&:hover': { bgcolor: '#FDEEE9' },
                          }}
                        >
                          <HistoryRoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Footer Totals & Pagination */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'stretch', md: 'center' },
            p: 2,
            borderTop: '1px solid #F1ECE8',
            bgcolor: '#FAF8F6',
            gap: 2,
          }}
        >
          <Stack direction="row" spacing={3} sx={{ overflowX: 'auto', py: 0.5 }}>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Total Cancelled:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
                {rows.length} Orders
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Cancelled Pax:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#2563EB' }}>
                {totals.pax} Guests
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Void Order Value:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 800, color: '#DC2626' }}>
                ₹{totals.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Typography>
            </Box>
          </Stack>

          <TablePagination
            component="div"
            count={rows.length}
            page={page}
            onPageChange={(_, newPage) => setPage(newPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 25, 50, 100]}
            sx={{ border: 0 }}
          />
        </Box>
      </Box>

      {/* Edit Log Modal */}
      <EditLogDialog
        open={logOpen}
        entries={logRow?.editLog}
        title="Order Cancellation & Audit Log"
        subtitle={logRow ? `Order: ${logRow.kotNo} (${logRow.tableName || 'Table'})` : null}
        gradient={GRADIENT}
        onClose={() => setLogOpen(false)}
      />
    </Box>
  );
}
