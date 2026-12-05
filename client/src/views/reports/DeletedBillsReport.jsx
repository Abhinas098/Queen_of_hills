import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CancelPresentationRoundedIcon from '@mui/icons-material/CancelPresentationRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import FilterAltRoundedIcon from '@mui/icons-material/FilterAltRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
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

import { fetchDeletedBillsReport } from '../../api/restaurant';
import { exportReportToExcel } from '../../utils/reportExport';
import ReportExportSendButton from '../restaurant/components/ReportExportSendButton';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function rupee(n) {
  const v = Number(n) || 0;
  return v === 0 ? '—' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MODULE_STYLES = {
  Restaurant: { color: '#DE5A3D', bg: '#FFF5F2', border: '#FED7CC' },
  Hotel: { color: '#7C3AED', bg: '#F5F3FF', border: '#DDD6FE' },
  'Hotel — Other Services': { color: '#7C3AED', bg: '#F5F3FF', border: '#DDD6FE' },
  Banquet: { color: '#0F766E', bg: '#F0FDFA', border: '#CCFBF1' },
};

const MODULE_FILTERS = [
  { value: 'all', label: 'All Modules' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'banquet', label: 'Banquet' },
];

const EXPORT_COLUMNS = [
  { key: 'sl',              header: 'S.No',         align: 'center', width: 6  },
  { key: 'module',          header: 'Module',       align: 'left',   width: 14 },
  { key: 'billNo',          header: 'Bill No',      align: 'left',   width: 16 },
  { key: 'reference',       header: 'Reference',    align: 'left',   width: 14 },
  { key: 'guestName',       header: 'Guest Name',   align: 'left',   width: 18 },
  { key: 'billDate',        header: 'Bill Date',    align: 'center', width: 12 },
  { key: 'reason',          header: 'Void Reason',  align: 'left',   width: 22 },
  { key: 'deletedBy',       header: 'Cancelled By', align: 'left',   width: 16 },
  { key: 'deletedAtLabel',  header: 'Cancelled At', align: 'center', width: 18 },
  { key: 'amount',          header: 'Amount (₹)',   align: 'right',  width: 14 },
];

// Cancelled Bills Report (2026-08-22, agent.md; relabelled "Deleted" -> "Cancelled" 2026-09-02,
// client requirements batch, brain.md §145) — cross-module audit of every cancelled/voided bill
// across Restaurant/Hotel/Banquet. Component/function/API names deliberately kept as "Deleted*"
// (DeletedBillsReport, fetchDeletedBillsReport, getDeletedBillsReport, the /deleted-bills-report
// route, deletedBy/deletedAt fields) — those are internal identifiers with no user-facing
// visibility; only what actually renders changed.
export default function DeletedBillsReport() {
  const [rows, setRows]                 = useState([]);
  const [loading, setLoading]           = useState(false);
  const [exporting, setExporting]       = useState(false);
  const [page, setPage]                 = useState(0);
  const [rowsPerPage, setRowsPerPage]   = useState(25);
  const [dateFrom, setDateFrom]         = useState('');
  const [dateTo, setDateTo]             = useState('');
  // Deep-link module pre-filter (2026-09-09, explicit request) — Restaurant/Hotel/Banquet's own
  // menus all point at this SAME shared cross-module report (deliberately unified, one place to
  // audit everything), which used to always default to "All Modules" regardless of which menu you
  // came from. The optional :module route param (MainRoutes.jsx) lets each menu deep-link straight
  // to its own module — a route param, not a query string, so the sidebar's own exact
  // item.url === pathname active-highlight checks (NavItem/NavCollapse) keep working unmodified.
  const { module: initialModule } = useParams();
  const [moduleFilter, setModuleFilter] = useState(
    MODULE_FILTERS.includes(initialModule) ? initialModule : 'all'
  );
  const [search, setSearch]             = useState('');
  const [searchInput, setSearchInput]   = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDeletedBillsReport({ dateFrom, dateTo, module: moduleFilter, search });
      setRows(Array.isArray(data) ? data : []);
      setPage(0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, moduleFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const totals = useMemo(() => {
    const count = rows.length;
    const amount = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const modules = new Set(rows.map((r) => r.module).filter(Boolean)).size;
    const avg = count > 0 ? amount / count : 0;
    return { count, amount, modules, avg };
  }, [rows]);

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return rows.slice(start, start + rowsPerPage);
  }, [rows, page, rowsPerPage]);

  function exportSubtitle() {
    const range = dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates'));
    const mod = moduleFilter !== 'all' ? ` · Module: ${moduleFilter.toUpperCase()}` : '';
    return `Date Range: ${range}${mod} · ${rows.length} cancelled bill${rows.length !== 1 ? 's' : ''}`;
  }

  function buildExportRows() {
    return rows.map((r, idx) => ({
      sl: idx + 1,
      module: r.module || '—',
      billNo: r.billNo || '—',
      reference: r.reference || '—',
      guestName: r.guestName || '—',
      billDate: fmt(r.billDate),
      reason: r.reason || '—',
      deletedBy: r.deletedBy || '—',
      deletedAtLabel: fmtDateTime(r.deletedAt),
      amount: Number(r.amount) || 0,
    }));
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `Cancelled_Bills_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
        sheetName: 'Cancelled Bills',
        title: 'Cancelled Bills Cross-Module Report',
        subtitle: exportSubtitle(),
        columns: EXPORT_COLUMNS,
        rows: buildExportRows(),
        totalsRow: {
          reason: 'Total',
          amount: totals.amount,
        },
      });
    } finally {
      setExporting(false);
    }
  }

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setModuleFilter('all');
    setSearchInput('');
    setSearch('');
    setPage(0);
  };

  const hasActiveFilters = Boolean(dateFrom || dateTo || moduleFilter !== 'all' || searchInput);

  const statCards = [
    {
      label: 'Total Cancelled Bills',
      value: totals.count,
      icon: <CancelPresentationRoundedIcon sx={{ fontSize: 24, color: '#DC2626' }} />,
      bg: '#FEF2F2',
      border: '#FECACA',
    },
    {
      label: 'Total Cancelled Value',
      value: `₹${totals.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
    {
      label: 'Modules Impacted',
      value: `${totals.modules || 0} Modules`,
      icon: <BusinessRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Avg Cancelled Amount',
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
                <CancelPresentationRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  Cancelled Bills Report
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  Cross-module audit across Restaurant, Hotel & Banquet — track cancelled bills, reasons & staff authorization
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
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
              onClick={handleExportExcel}
              disabled={loading || exporting || rows.length === 0}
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
              title="Cancelled Bills Cross-Module Report"
              subtitle={exportSubtitle()}
              columns={EXPORT_COLUMNS}
              rows={buildExportRows()}
              totalsRow={{ reason: 'Total', amount: totals.amount }}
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
          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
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
          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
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
          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <TextField
              fullWidth
              select
              size="small"
              label="Module Filter"
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value);
                setPage(0);
              }}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <FilterAltRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            >
              {MODULE_FILTERS.map((m) => (
                <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3.5 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by Bill No, Guest, Reference, Staff..."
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
          <Grid size={{ xs: 12, sm: 12, md: 1 }}>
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
                <TableCell sx={{ width: 110 }}>Module</TableCell>
                <TableCell sx={{ width: 125 }}>Bill No</TableCell>
                <TableCell sx={{ width: 120 }}>Reference</TableCell>
                <TableCell sx={{ width: 130 }}>Guest Name</TableCell>
                <TableCell align="center" sx={{ width: 105 }}>Bill Date</TableCell>
                <TableCell>Cancellation Reason</TableCell>
                <TableCell sx={{ width: 130 }}>Cancelled By</TableCell>
                <TableCell align="center" sx={{ width: 140 }}>Cancelled At</TableCell>
                <TableCell align="right" sx={{ width: 120 }}>Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading cancelled bills...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                    <CancelPresentationRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No cancelled bills found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      {hasActiveFilters
                        ? 'Try adjusting your date range, module filter or search query.'
                        : 'No bills have been cancelled in any module.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((row, idx) => {
                  const mStyle = MODULE_STYLES[row.module] || { color: '#64748B', bg: '#F8FAFC', border: '#E2E8F0' };
                  return (
                    <TableRow
                      key={`${row.module}-${row.billNo}-${idx}`}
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
                      <TableCell>
                        <Chip
                          size="small"
                          label={row.module}
                          sx={{
                            fontSize: '0.72rem',
                            height: 22,
                            fontWeight: 700,
                            bgcolor: mStyle.bg,
                            color: mStyle.color,
                            border: `1px solid ${mStyle.border}`,
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ color: BRAND, fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                        {row.billNo || '—'}
                      </TableCell>
                      <TableCell sx={{ color: '#0F172A', fontWeight: 600, fontSize: '0.82rem' }}>
                        {row.reference || '—'}
                      </TableCell>
                      <TableCell sx={{ color: '#334155', fontWeight: 600 }}>
                        {row.guestName || '—'}
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap', fontWeight: 500, color: '#475569' }}>
                        {fmt(row.billDate)}
                      </TableCell>
                      <TableCell sx={{ maxWidth: 220 }}>
                        {row.reason ? (
                          <Tooltip title={row.reason} arrow placement="top">
                            <Typography
                              variant="body2"
                              sx={{
                                fontSize: '0.82rem',
                                color: '#DC2626',
                                fontWeight: 500,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {row.reason}
                            </Typography>
                          </Tooltip>
                        ) : (
                          <Typography variant="body2" sx={{ color: '#94A3B8' }}>—</Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ color: '#475569', fontSize: '0.82rem', fontWeight: 600 }}>
                        <Stack direction="row" alignItems="center" spacing={0.6}>
                          <PersonOutlineRoundedIcon sx={{ fontSize: 15, color: '#94A3B8' }} />
                          <span>{row.deletedBy || '—'}</span>
                        </Stack>
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap', color: '#64748B', fontSize: '0.8rem' }}>
                        {fmtDateTime(row.deletedAt)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: '#DC2626' }}>
                        {rupee(row.amount)}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Footer Pagination */}
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'flex-end',
            borderTop: '1px solid #F1ECE8',
            bgcolor: '#FAF8F6',
          }}
        >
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
    </Box>
  );
}
