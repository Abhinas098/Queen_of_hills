import { useCallback, useEffect, useMemo, useState } from 'react';

import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LocalOfferRoundedIcon from '@mui/icons-material/LocalOfferRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TrendingDownRoundedIcon from '@mui/icons-material/TrendingDownRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableFooter from '@mui/material/TableFooter';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchDiscountReport } from '../../../api/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

const ORDER_TYPE_LABEL = {
  'dine-in': 'Dine-In',
  'take-away': 'Take-Away',
  takeaway: 'Take-Away',
  delivery: 'Delivery',
  bar: 'Bar',
  'room-service': 'Room Service',
};

const DISCOUNT_TYPE_LABEL = { general: 'General', staff: 'Staff', promotional: 'Promotional' };

// Date comes from the bill's payment date (paidAt); time comes from when the bill was really
// created (createdAt), because paidAt is stamped to 12:00 am when staff pick a Payment Date.
function fmtDateParts(row) {
  if (!row?.date) return { time: '—', date: '' };
  const date = new Date(row.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = new Date(row.createdAt || row.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  return { time, date };
}

function money(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function orderTypeLabel(t) {
  return ORDER_TYPE_LABEL[t] || t || '—';
}

// Defaults the date filter to today (IST) — same convention as every other register, so the first
// open is never an unbounded query.
function todayIso() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const EXPORT_COLUMNS = [
  { key: 'time',           header: 'Time',            align: 'left',   width: 11 },
  { key: 'date',           header: 'Date',            align: 'left',   width: 14 },
  { key: 'billNo',         header: 'Bill No',         align: 'left',   width: 18 },
  { key: 'orderType',      header: 'Order Type',      align: 'left',   width: 14 },
  { key: 'table',          header: 'Table',           align: 'left',   width: 12 },
  { key: 'customer',       header: 'Customer Name',   align: 'left',   width: 20 },
  { key: 'phone',          header: 'Phone No',        align: 'left',   width: 14 },
  { key: 'company',        header: 'Company Name',    align: 'left',   width: 22 },
  { key: 'gross',          header: 'Gross (₹)',       align: 'right',  width: 13 },
  { key: 'discountType',   header: 'Discount Type',   align: 'left',   width: 14 },
  { key: 'discountAmount', header: 'Discount (₹)',    align: 'right',  width: 13 },
  { key: 'discountPct',    header: 'Discount %',      align: 'right',  width: 11 },
  { key: 'net',            header: 'Net Bill (₹)',    align: 'right',  width: 13 },
  { key: 'discountedBy',   header: 'Discounted By',   align: 'left',   width: 18 },
  { key: 'remarks',        header: 'Remarks',         align: 'left',   width: 30 },
];

const labelSx = { fontWeight: 700, color: 'text.secondary' };
const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '10px' } };

export default function DiscountReport() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo] = useState(todayIso());
  const [discountType, setDiscountType] = useState('all');
  const [search, setSearch] = useState('');
  const [userId, setUserId] = useState('all');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDiscountReport({ dateFrom, dateTo, discountType });
      setRows(Array.isArray(data) ? data : []);
      setPage(0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, discountType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // The users who have a discounted bill in the loaded range.
  const users = useMemo(() => {
    const byId = new Map(rows.filter((r) => r.discountedById).map((r) => [r.discountedById, r.discountedBy || 'Unknown']));
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);
  // A choice with no bill in a newly loaded range falls back to All.
  const shownUserId = users.some((u) => u.id === userId) ? userId : 'all';

  const filtered = useMemo(() => {
    const byUser = shownUserId === 'all' ? rows : rows.filter((r) => r.discountedById === shownUserId);
    const q = search.trim().toLowerCase();
    if (!q) return byUser;
    return byUser.filter((r) =>
      String(r.billNo || '').toLowerCase().includes(q) ||
      String(r.table || '').toLowerCase().includes(q) ||
      String(r.custName || '').toLowerCase().includes(q) ||
      String(r.customerPhone || '').toLowerCase().includes(q) ||
      String(r.companyName || '').toLowerCase().includes(q) ||
      String(r.discountedBy || '').toLowerCase().includes(q) ||
      String(r.remarks || '').toLowerCase().includes(q)
    );
  }, [rows, search, shownUserId]);

  const totals = useMemo(() => {
    const gross = filtered.reduce((s, r) => s + (Number(r.gross) || 0), 0);
    const discount = filtered.reduce((s, r) => s + (Number(r.discountAmount) || 0), 0);
    const net = filtered.reduce((s, r) => s + (Number(r.net) || 0), 0);
    return { count: filtered.length, gross, discount, net, pct: gross > 0 ? (discount / gross) * 100 : 0 };
  }, [filtered]);

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const handleExport = () => {
    setExporting(true);
    try {
      exportReportToExcel({
        title: 'Discount Report',
        subtitle: `${dateFrom || 'All'} to ${dateTo || 'All'}${shownUserId === 'all' ? '' : ` · Discounted by ${users.find((u) => u.id === shownUserId)?.name}`}`,
        columns: EXPORT_COLUMNS,
        rows: filtered.map((r) => ({
          time: fmtDateParts(r).time,
          date: fmtDateParts(r).date || '—',
          billNo: r.billNo || '—',
          orderType: orderTypeLabel(r.orderType),
          table: r.table || '—',
          customer: r.custName || '—',
          phone: r.customerPhone || '—',
          company: r.companyName || '—',
          gross: Number(r.gross) || 0,
          discountType: DISCOUNT_TYPE_LABEL[r.discountType] || r.discountType,
          discountAmount: Number(r.discountAmount) || 0,
          discountPct: `${(Number(r.discountPct) || 0).toFixed(2)}%`,
          net: Number(r.net) || 0,
          discountedBy: r.discountedBy || '—',
          remarks: r.remarks || '—',
        })),
        totalsRow: { customer: 'Total', gross: totals.gross, discountAmount: totals.discount, net: totals.net },
        fileName: `Discount_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
      });
    } finally {
      setExporting(false);
    }
  };

  const hasActiveFilters = Boolean(search || discountType !== 'all' || shownUserId !== 'all');

  const handleClearFilters = () => {
    setSearch('');
    setDiscountType('all');
    setUserId('all');
    setPage(0);
  };

  const statCards = [
    { label: 'Discounted Bills', value: totals.count, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />, bg: '#FFF5F2', border: '#FED7CC' },
    { label: 'Total Gross', value: money(totals.gross), icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />, bg: '#EFF6FF', border: '#BFDBFE' },
    { label: 'Total Discount', value: money(totals.discount), icon: <LocalOfferRoundedIcon sx={{ fontSize: 24, color: '#DC2626' }} />, bg: '#FEF2F2', border: '#FECACA' },
    { label: 'Avg Discount %', value: `${totals.pct.toFixed(2)}%`, icon: <TrendingDownRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />, bg: '#F0FDF4', border: '#BBF7D0' },
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* Hero Banner */}
      <Box sx={{ background: GRADIENT, borderRadius: '20px', p: { xs: 2.5, md: 3 }, color: '#fff', mb: 3, boxShadow: '0 8px 32px rgba(222, 90, 61, 0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center' }}>
              <LocalOfferRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                Discount Report
              </Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                Every discounted bill — who gave it and the remark
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Tooltip title="Refresh Data">
              <IconButton
                onClick={loadData}
                disabled={loading}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' }, p: 1.2 }}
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
                bgcolor: '#fff', color: BRAND, fontWeight: 700, borderRadius: '12px', px: 2.5, py: 1, textTransform: 'none',
                '&:hover': { bgcolor: '#fdf3f0' },
                '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' },
              }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* Metric Cards */}
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        {statCards.map((c) => (
          <Grid size={{ xs: 12, sm: 6, md: 3 }} key={c.label}>
            <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: `1px solid ${c.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>{c.label}</Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1E293B', mt: 0.5 }}>{c.value}</Typography>
              </Box>
              <Box sx={{ width: 48, height: 48, borderRadius: '12px', bgcolor: c.bg, display: 'grid', placeItems: 'center' }}>{c.icon}</Box>
            </Box>
          </Grid>
        ))}
      </Grid>

      {/* Filters */}
      <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: '1px solid #F1ECE8', mb: 3 }}>
        <Grid container spacing={2} alignItems="flex-end">
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>From Date</Typography>
              <TextField fullWidth size="small" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }} sx={fieldSx} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>To Date</Typography>
              <TextField fullWidth size="small" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }} sx={fieldSx} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>Discount Type</Typography>
              <TextField select fullWidth size="small" value={discountType} onChange={(e) => setDiscountType(e.target.value)} sx={fieldSx}>
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="general">General</MenuItem>
                <MenuItem value="staff">Staff</MenuItem>
                <MenuItem value="promotional">Promotional</MenuItem>
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>Discounted By</Typography>
              <TextField
                select
                fullWidth
                size="small"
                value={shownUserId}
                onChange={(e) => { setUserId(e.target.value); setPage(0); }}
                inputProps={{ 'aria-label': 'Discounted By' }}
                sx={fieldSx}
              >
                <MenuItem value="all">All Users</MenuItem>
                {users.map((u) => (
                  <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>
                ))}
              </TextField>
            </Stack>
          </Grid>
          {/* Search gives up one column to the Clear button only while it is shown. */}
          <Grid size={{ xs: 12, sm: 12, md: hasActiveFilters ? 3 : 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>Search</Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="Bill No, table, customer, user or remark…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                slotProps={{ input: { startAdornment: (<InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 20, color: '#94A3B8' }} /></InputAdornment>) } }}
                sx={fieldSx}
              />
            </Stack>
          </Grid>
          {hasActiveFilters && (
            <Grid size={{ xs: 12, sm: 12, md: 1 }}>
              <Button fullWidth size="small" variant="outlined" color="secondary" startIcon={<ClearRoundedIcon />} onClick={handleClearFilters} sx={{ height: 40, minWidth: 0, borderRadius: '10px', textTransform: 'none', fontWeight: 600 }}>
                Clear
              </Button>
            </Grid>
          )}
        </Grid>
      </Box>

      {/* Table */}
      <Box sx={{ bgcolor: '#fff', borderRadius: '16px', border: '1px solid #F1ECE8', overflow: 'hidden' }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1000 }}>
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                <TableCell>Date &amp; Time</TableCell>
                <TableCell>Bill No</TableCell>
                <TableCell>Order / Table</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell align="right">Gross</TableCell>
                <TableCell align="right">Discount</TableCell>
                <TableCell align="right">Net Bill</TableCell>
                <TableCell>Discounted By</TableCell>
                <TableCell>Remarks</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>Loading discounted bills...</Typography>
                  </TableCell>
                </TableRow>
              ) : paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 8 }}>
                    <LocalOfferRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>No discounted bills found</Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>Try adjusting the date range or filters.</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((r) => (
                  <TableRow key={r.id} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#334155' }}>
                        {fmtDateParts(r).time}
                      </Typography>
                      <Typography variant="caption" sx={{ color: '#64748B' }}>
                        {fmtDateParts(r).date}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ color: BRAND, fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{r.billNo || '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#1E293B' }}>
                        {orderTypeLabel(r.orderType)}
                      </Typography>
                      {r.table && (
                        <Typography variant="caption" sx={{ color: '#64748B' }}>
                          {r.table}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600, color: '#1E293B' }}>{r.custName || '—'}</Typography>
                      {r.customerPhone && <Typography variant="caption" sx={{ color: '#64748B', display: 'block' }}>{r.customerPhone}</Typography>}
                      {r.companyName && (
                        <Typography variant="caption" sx={{ color: '#64748B', display: 'block', fontWeight: 600 }}>
                          {r.companyName}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(r.gross)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Typography variant="body2" sx={{ fontWeight: 800, color: '#DC2626' }}>
                        {money(r.discountAmount)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: BRAND, fontWeight: 700 }}>
                        {DISCOUNT_TYPE_LABEL[r.discountType] || r.discountType} · {(Number(r.discountPct) || 0).toFixed(2)}%
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{money(r.net)}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#334155' }}>{r.discountedBy || '—'}</TableCell>
                    <TableCell sx={{ minWidth: 180, color: '#475569' }}>{r.remarks || '—'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
            {!loading && filtered.length > 0 && (
              <TableFooter>
                <TableRow sx={{ '& td': { bgcolor: '#FAF8F6', fontWeight: 800, color: '#1E293B', borderTop: '2px solid #F1ECE8' } }}>
                  <TableCell colSpan={4}>Total ({totals.count} bills)</TableCell>
                  <TableCell align="right">{money(totals.gross)}</TableCell>
                  <TableCell align="right" sx={{ color: '#DC2626 !important' }}>
                    {money(totals.discount)}
                    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700 }}>
                      {totals.pct.toFixed(2)}%
                    </Typography>
                  </TableCell>
                  <TableCell align="right">{money(totals.net)}</TableCell>
                  <TableCell colSpan={2} />
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </TableContainer>

        <TablePagination
          component="div"
          count={filtered.length}
          page={page}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
          rowsPerPageOptions={[10, 25, 50, 100]}
          sx={{ borderTop: '1px solid #F1ECE8', bgcolor: '#FAF8F6' }}
        />
      </Box>
    </Box>
  );
}
