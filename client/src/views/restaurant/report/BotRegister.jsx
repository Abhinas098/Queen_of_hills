// BOT Register (Tenant.botEnabled): the KOT Register's layout for bar tickets, one row per numbered
// BOT, with reprint and print history. No status column: bar items are served directly.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TableBarRoundedIcon from '@mui/icons-material/TableBarRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';

import Alert from '@mui/material/Alert';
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

import { fetchBotRegister } from '../../../api/tickets';
import useAuth from '../../../hooks/useAuth';
import { normalizeRole } from '../../../utils/accessControl';
import { exportReportToExcel } from '../../../utils/reportExport';
import EditLogDialog from '../../../ui-component/EditLogDialog';
import ReportExportSendButton from '../components/ReportExportSendButton';
import { BeverageCategoriesDialog, errorText, orderTypeText, PrintHistoryDialog, useTicketReprint } from './ticketShared';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';
const REFRESH_MS = 15 * 1000;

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
  { key: 'botNo',       header: 'BOT No',      align: 'left',   width: 18 },
  { key: 'table',       header: 'Table',       align: 'left',   width: 12 },
  { key: 'area',        header: 'Area',        align: 'left',   width: 12 },
  { key: 'arrival',     header: 'Arrival',     align: 'center', width: 10 },
  { key: 'departure',   header: 'Departure',   align: 'center', width: 10 },
  { key: 'particulars', header: 'Particulars', align: 'left',   width: 24 },
  { key: 'pax',         header: 'Pax',         align: 'center', width: 6  },
  { key: 'amount',      header: 'Amount',      align: 'right',  width: 12 },
  { key: 'advance',     header: 'Advance',     align: 'right',  width: 12 },
];


// Defaults the date filter to today (2026-09-16, agent.md) — see BillingRegister.jsx's identical
// helper for the full rationale (empty dateFrom/dateTo meant "All", making every first open of a
// register a 10+ second unbounded query).
function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default function BotRegister() {
  const { user } = useAuth();
  const canSetUp = ['super admin', 'super-admin', 'super_admin', 'admin', 'manager'].includes(normalizeRole(user?.role));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [historyOf, setHistoryOf] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const requestRef = useRef(0);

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

  const load = useCallback(
    async (quiet = false) => {
      requestRef.current += 1;
      const request = requestRef.current;
      if (!quiet) setLoading(true);
      try {
        const data = await fetchBotRegister({ dateFrom, dateTo, search });
        // An answer for filters that have since changed is dropped.
        if (request !== requestRef.current) return;
        setRows(data);
        setError('');
      } catch (err) {
        if (request === requestRef.current) setError(errorText(err, 'Failed to load BOT Register'));
      } finally {
        if (request === requestRef.current) setLoading(false);
      }
    },
    [dateFrom, dateTo, search]
  );

  useEffect(() => {
    setPage(0);
    load();
    const timer = window.setInterval(() => !document.hidden && load(true), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const replaceTicket = (ticket) => {
    setRows((prev) => prev.map((row) => (row.ticket._id === ticket._id ? { ...row, status: ticket.status, ticket } : row)));
    setBusyId('');
  };

  const reprint = useTicketReprint({
    onStart: (ticket) => setBusyId(ticket._id),
    onSaved: replaceTicket,
    onError: setError,
    onEnd: () => setBusyId('')
  });

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  // A cancelled BOT stays listed but counts for nothing. Several tickets of one order seat the same
  // guests, so covers are counted once per order.
  const totals = useMemo(() => {
    const counted = rows.filter((r) => r.status !== 'cancelled');
    const covers = new Map(counted.map((r) => [r.ticket.order || r.ticket._id, Number(r.pax) || 0]));
    const amount = counted.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    return {
      count: counted.length,
      pax: [...covers.values()].reduce((s, n) => s + n, 0),
      amount,
      avg: counted.length ? amount / counted.length : 0
    };
  }, [rows]);

  const displayedRows = useMemo(
    () => rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [rows, page, rowsPerPage]
  );

  // Same shape as handleExport's Excel payload below — reused by the WhatsApp/Email "Export/Send"
  // button (2026-11-16) so both exports stay in sync automatically.
  const sendRows = useMemo(() => rows.map((row, idx) => ({
    sno: idx + 1,
    date: fmt(row.date),
    botNo: row.status === 'cancelled' ? `${row.botNo} (Cancelled)` : row.botNo,
    table: row.tableName || '—',
    area: row.area || orderTypeText(row.ticket.orderType),
    arrival: fmtTime(row.arrivalTime),
    departure: fmtTime(row.departureTime),
    particulars: row.particulars || '—',
    pax: row.pax ?? 1,
    amount: Number(row.amount) || 0,
    advance: row.hoAdvance > 0 ? Number(row.hoAdvance) : '',
  })), [rows]);
  const sendSubtitle = dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates'));

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `BOT_Register_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
        sheetName: 'BOT Register',
        title: 'Bar Order Ticket (BOT) Register',
        subtitle: dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates')),
        columns: EXPORT_COLUMNS,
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
      label: 'Total BOTs Raised',
      value: `${totals.count} BOTs`,
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />,
      bg: '#FFF5F2',
      border: '#FED7CC',
    },
    {
      label: 'Total Guest Covers',
      value: `${totals.pax} Guests`,
      icon: <PeopleAltRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Gross BOT Value',
      value: `₹${totals.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
    {
      label: 'Avg Value / BOT',
      value: `₹${totals.avg.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <LocalBarRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />,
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
                <LocalBarRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  BOT Register
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  Comprehensive log of Bar Order Tickets, dining turnaround, drink breakdowns & modification histories
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            {canSetUp && (
              <Button
                startIcon={<TuneRoundedIcon />}
                onClick={() => setSetupOpen(true)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', borderRadius: '12px', textTransform: 'none', fontWeight: 700, '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' } }}
              >
                Drink categories
              </Button>
            )}
            <Tooltip title="Refresh Register">
              <span>
                <IconButton
                  onClick={() => load()}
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
              title="Bar Order Ticket (BOT) Register"
              subtitle={sendSubtitle}
              columns={EXPORT_COLUMNS}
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
              placeholder="Search by BOT number, table name, or drink..."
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
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError('')} sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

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
                <TableCell sx={{ width: 160 }}>BOT No</TableCell>
                <TableCell sx={{ width: 140 }}>Table & Area</TableCell>
                <TableCell sx={{ width: 160 }}>Arrival / Depart</TableCell>
                <TableCell>Particular</TableCell>
                <TableCell align="center" sx={{ width: 70 }}>Pax</TableCell>
                <TableCell align="right" sx={{ width: 110 }}>Amount</TableCell>
                <TableCell align="right" sx={{ width: 110 }}>Advance</TableCell>
                <TableCell align="center" sx={{ width: 150 }}>Print / Log</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading BOT register...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : displayedRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                    <LocalBarRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No BOT records found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      {hasActiveFilters
                        ? 'Try selecting a different date range or adjusting your search query.'
                        : 'No Bar Order Tickets registered for this period.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((row, idx) => (
                  <TableRow
                    key={row.ticket._id}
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
                    <TableCell sx={{ color: BRAND, fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                      {row.botNo}
                      {row.status === 'cancelled' && <Chip size="small" color="error" label="Cancelled" sx={{ display: 'flex', width: 'fit-content', mt: 0.5 }} />}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#1E293B' }}>
                      <Stack direction="row" alignItems="center" spacing={0.8}>
                        <TableBarRoundedIcon sx={{ fontSize: 16, color: '#94A3B8' }} />
                        <Box>
                          <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.82rem', color: '#1E293B' }}>
                            {row.tableName}
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#94A3B8', fontSize: '0.72rem' }}>
                            {row.area || orderTypeText(row.ticket.orderType)}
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
                    <TableCell sx={{ maxWidth: 260 }}>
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
                    <TableCell align="right" sx={{ fontWeight: 800, color: '#0F172A' }}>
                      {num(row.amount)}
                    </TableCell>
                    <TableCell align="right" sx={{ color: '#64748B', fontWeight: 500 }}>
                      {row.hoAdvance > 0 ? num(row.hoAdvance) : '—'}
                    </TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="Reprint BOT">
                        <span>
                          <IconButton size="small" aria-label="Reprint BOT" disabled={busyId === row.ticket._id || row.status === 'cancelled'} onClick={() => reprint(row.ticket)}>
                            <LocalPrintshopRoundedIcon sx={{ fontSize: 18 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Print history">
                        <Button size="small" color="secondary" sx={{ minWidth: 0, px: 0.75 }} onClick={() => setHistoryOf(row.ticket)}>
                          ×{row.ticket.prints.length}
                        </Button>
                      </Tooltip>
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
                Total BOTs:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
                {totals.count} BOTs
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Total Pax:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#2563EB' }}>
                {totals.pax} Guests
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Gross Value:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 800, color: BRAND }}>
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
        title="BOT Audit & Edit Log"
        subtitle={logRow ? `Ticket: ${logRow.botNo} (${logRow.tableName || 'Table'})` : null}
        gradient={GRADIENT}
        onClose={() => setLogOpen(false)}
      />
      {historyOf && <PrintHistoryDialog ticket={historyOf} onClose={() => setHistoryOf(null)} />}
      {setupOpen && <BeverageCategoriesDialog onClose={() => { setSetupOpen(false); load(true); }} />}
    </Box>
  );
}
