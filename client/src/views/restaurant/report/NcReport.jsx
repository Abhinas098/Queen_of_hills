import { useCallback, useEffect, useMemo, useState } from 'react';

import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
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
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchNcReport } from '../../../api/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';
import EditLogDialog from '../../../ui-component/EditLogDialog';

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
  { key: 'time',        header: 'Time',        align: 'center', width: 10 },
  // Order No column commented out (2026-12-08, client requirement): only the Bill No shows.
  // { key: 'orderNo',     header: 'Order No',    align: 'left',   width: 14 },
  { key: 'billNo',      header: 'Bill No',     align: 'left',   width: 16 },
  { key: 'type',        header: 'Type',        align: 'left',   width: 12 },
  { key: 'table',       header: 'Table',       align: 'left',   width: 12 },
  { key: 'waiter',      header: 'Waiter',      align: 'left',   width: 14 },
  { key: 'generatedBy', header: 'Billed By',   align: 'left',   width: 16 },
  { key: 'particulars', header: 'Particulars', align: 'left',   width: 24 },
  { key: 'ncReason',    header: 'Reason',      align: 'left',   width: 18 },
  { key: 'pax',         header: 'Pax',         align: 'center', width: 6  },
  { key: 'value',       header: 'Value (₹)',   align: 'right',  width: 13 },
];

// Defaults the date filter to today (2026-09-16, agent.md) — see BillingRegister.jsx's identical
// helper for the full rationale (empty dateFrom/dateTo meant "All", making every first open of a
// register a 10+ second unbounded query).
function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default function NcReport() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo] = useState(todayIso());
  const [search, setSearch] = useState('');
  // 'all' | 'nc' | 'white-bill' — White Bills (price-less bills, nothing collected) are listed here
  // too as their own view; rows from a server that predates this carry no `type` and are NC.
  const [typeFilter, setTypeFilter] = useState('all');
  const [logRow, setLogRow] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchNcReport({ dateFrom, dateTo, includeWhiteBill: true });
      setRows(Array.isArray(data) ? data : []);
      setPage(0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byType = typeFilter === 'all' ? rows : rows.filter((r) => (r.type || 'nc') === typeFilter);
    if (!q) return byType;
    return byType.filter((r) =>
      String(r.orderNo || '').toLowerCase().includes(q) ||
      String(r.billNo || '').toLowerCase().includes(q) ||
      String(r.tableName || '').toLowerCase().includes(q) ||
      String(r.waiterName || '').toLowerCase().includes(q) ||
      String(r.generatedBy || '').toLowerCase().includes(q) ||
      String(r.ncReason || '').toLowerCase().includes(q) ||
      String(r.particulars || '').toLowerCase().includes(q)
    );
  }, [rows, search, typeFilter]);

  // Wording follows the selected view so "NC Orders" never counts White Bills (or vice versa).
  const noun = typeFilter === 'nc' ? 'NC Orders' : typeFilter === 'white-bill' ? 'White Bills' : 'NC & White Bills';

  const totals = useMemo(() => {
    const count = filtered.length;
    const amount = filtered.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const pax = filtered.reduce((s, r) => s + (Number(r.pax) || 0), 0);
    const avg = count > 0 ? amount / count : 0;
    return { count, amount, pax, avg };
  }, [filtered]);

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const sendTitle = typeFilter === 'white-bill' ? 'White Bills Report' : typeFilter === 'nc' ? 'NC – Non-Chargeable Orders Report' : 'NC & White Bills Report';
  const sendSubtitle = dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates'));
  const sendRows = useMemo(() => filtered.map((r, idx) => ({
    sno: idx + 1,
    date: fmt(r.date),
    time: fmtTime(r.date),
    orderNo: r.orderNo || '—',
    billNo: r.billNo || '—',
    type: (r.type || 'nc') === 'white-bill' ? 'White Bill' : 'NC',
    table: r.tableName || '—',
    waiter: r.waiterName || '—',
    generatedBy: r.generatedBy || '—',
    particulars: r.particulars || '—',
    ncReason: r.ncReason || '—',
    pax: r.pax ?? 1,
    value: Number(r.amount) || 0,
  })), [filtered]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const exportData = sendRows;

      exportReportToExcel({
        title: typeFilter === 'white-bill' ? 'White Bills Report' : typeFilter === 'nc' ? 'NC – Non-Chargeable Orders Report' : 'NC & White Bills Report',
        subtitle: dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates')),
        columns: EXPORT_COLUMNS,
        rows: exportData,
        totalsRow: {
          particulars: 'Total',
          pax: totals.pax,
          value: totals.amount,
        },
        fileName: `NC_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setTypeFilter('all');
    setPage(0);
  };

  const hasActiveFilters = Boolean(dateFrom || dateTo || search || typeFilter !== 'all');

  const statCards = [
    {
      label: `Total ${noun}`,
      value: totals.count,
      icon: <BlockRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />,
      bg: '#FFF5F2',
      border: '#FED7CC',
    },
    {
      label: `Total ${typeFilter === 'white-bill' ? 'White Bill' : typeFilter === 'nc' ? 'NC' : 'NC & White Bill'} Value`,
      value: `₹${totals.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
    {
      label: 'Total Guests (Pax)',
      value: totals.pax,
      icon: <PeopleAltRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Avg Value / Order',
      value: `₹${totals.avg.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />,
      bg: '#F0FDF4',
      border: '#BBF7D0',
    },
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* Hero Banner */}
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
                <BlockRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  NC – Non-Chargeable Report
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  Audit log of complimentary, staff meals and management non-chargeable orders, plus White Bills
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Tooltip title="Refresh Data">
              <IconButton
                onClick={loadData}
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
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExport}
              disabled={loading || exporting || filtered.length === 0}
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
              title={sendTitle}
              subtitle={sendSubtitle}
              columns={EXPORT_COLUMNS}
              rows={sendRows}
              totalsRow={{ particulars: 'Total', pax: totals.pax, value: totals.amount }}
            />
          </Stack>
        </Stack>
      </Box>

      {/* Metric Cards */}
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
          <Grid size={{ xs: 12 }}>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={typeFilter}
              onChange={(_, v) => {
                if (v) { setTypeFilter(v); setPage(0); }
              }}
              sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, px: 2, borderRadius: '10px' } }}
            >
              <ToggleButton value="all">All</ToggleButton>
              <ToggleButton value="nc">NC Orders</ToggleButton>
              <ToggleButton value="white-bill">White Bills</ToggleButton>
            </ToggleButtonGroup>
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="From Date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(0);
              }}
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
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(0);
              }}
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
              placeholder="Search by Order No, Bill No, Table, Waiter, User, or Reason..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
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
                <TableCell align="center" sx={{ width: 85 }}>Time</TableCell>
                {/* Order No column commented out (2026-12-08)
                <TableCell sx={{ width: 120 }}>Order No</TableCell> */}
                <TableCell sx={{ width: 120 }}>Bill No</TableCell>
                <TableCell sx={{ width: 110 }}>Type</TableCell>
                <TableCell sx={{ width: 120 }}>Table</TableCell>
                <TableCell sx={{ width: 130 }}>Waiter</TableCell>
                <TableCell sx={{ width: 130 }}>Billed By</TableCell>
                <TableCell>Particular</TableCell>
                <TableCell sx={{ width: 140 }}>Reason</TableCell>
                <TableCell align="center" sx={{ width: 65 }}>Pax</TableCell>
                <TableCell align="right" sx={{ width: 120 }}>Value</TableCell>
                <TableCell align="center" sx={{ width: 80 }}>Edit Log</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={13} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading NC orders...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={13} align="center" sx={{ py: 8 }}>
                    <BlockRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No {noun} found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      {hasActiveFilters
                        ? 'Try adjusting your date range, search query or type.'
                        : 'No non-chargeable orders or White Bills recorded.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((row, idx) => (
                  <TableRow
                    key={row.sl || row.orderNo || idx}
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
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap', color: '#64748B', fontSize: '0.8rem' }}>
                      {fmtTime(row.date)}
                    </TableCell>
                    {/* Order No cell commented out (2026-12-08)
                    <TableCell sx={{ color: '#0F172A', fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                      {row.orderNo || '—'}
                    </TableCell> */}
                    <TableCell sx={{ color: BRAND, fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                      {row.billNo || '—'}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={(row.type || 'nc') === 'white-bill' ? 'White Bill' : 'NC'}
                        sx={(row.type || 'nc') === 'white-bill'
                          ? { bgcolor: '#ECFEFF', color: '#0891B2', border: '1px solid #A5F3FC', fontWeight: 700, fontSize: '0.72rem' }
                          : { bgcolor: '#FFF5F2', color: BRAND, border: '1px solid #FED7CC', fontWeight: 700, fontSize: '0.72rem' }}
                      />
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#1E293B' }}>
                      <Stack direction="row" alignItems="center" spacing={0.8}>
                        <TableBarRoundedIcon sx={{ fontSize: 16, color: '#94A3B8' }} />
                        <span>{row.tableName || '—'}</span>
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ color: '#475569', fontWeight: 500 }}>
                      {row.waiterName || '—'}
                    </TableCell>
                    <TableCell sx={{ color: '#0F172A', fontWeight: 600 }}>
                      {row.generatedBy || '—'}
                    </TableCell>
                    <TableCell sx={{ color: '#334155', maxWidth: 260, fontSize: '0.82rem' }}>
                      <Tooltip title={row.particulars || ''} arrow placement="top">
                        <Typography
                          variant="body2"
                          sx={{
                            fontSize: '0.82rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {row.particulars || '—'}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      {row.ncReason ? (
                        <Chip
                          size="small"
                          label={row.ncReason}
                          sx={{
                            bgcolor: '#FFF5F2',
                            color: BRAND,
                            fontWeight: 700,
                            fontSize: '0.72rem',
                            border: '1px solid #FED7CC',
                          }}
                        />
                      ) : (
                        <Typography variant="body2" sx={{ color: '#94A3B8' }}>—</Typography>
                      )}
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: 600, color: '#475569' }}>
                      {row.pax ?? 1}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, color: '#DC2626' }}>
                      {num(row.amount)}
                    </TableCell>
                    <TableCell align="center">
                      <Tooltip title="Edit Log" arrow>
                        <IconButton size="small" onClick={() => setLogRow(row)} sx={{ color: BRAND }}>
                          <HistoryRoundedIcon sx={{ fontSize: 18 }} />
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
                Total {noun}:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
                {totals.count}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Total Pax:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#2563EB' }}>
                {totals.pax}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Total Value:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 800, color: '#DC2626' }}>
                ₹{totals.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Typography>
            </Box>
          </Stack>

          <TablePagination
            component="div"
            count={filtered.length}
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

      <EditLogDialog
        open={Boolean(logRow)}
        entries={logRow?.editLog || []}
        subtitle={logRow ? `Order: ${logRow.orderNo || '—'}${logRow.billNo ? ` · Bill: ${logRow.billNo}` : ''}` : null}
        onClose={() => setLogRow(null)}
      />
    </Box>
  );
}
