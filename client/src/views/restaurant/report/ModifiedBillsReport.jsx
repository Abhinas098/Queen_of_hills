import { useCallback, useEffect, useMemo, useState } from 'react';

import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';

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
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchModifiedBillsReport } from '../../../api/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import BillPreviewDialog from './BillPreviewDialog';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

const ORDER_TYPE_LABEL = {
  'dine-in': 'Dine-In',
  'take-away': 'Take-Away',
  takeaway: 'Take-Away',
  delivery: 'Delivery',
  bar: 'Bar',
  'room-service': 'Room Service'
};

function orderTypeLabel(t) {
  return ORDER_TYPE_LABEL[t] || t || '—';
}

function fmtParts(d) {
  if (!d) return { time: '—', date: '' };
  const dt = new Date(d);
  return {
    time: dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
    date: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  };
}

// Splits an editLog summary like "Guest Name: a → b; Billing Address: — → x" into one entry per
// changed field. Anything that doesn't fit the "Label: old → new" shape is kept as plain text.
function parseChanges(summary) {
  if (!summary) return [];
  return String(summary)
    .split(/;\s+(?=[A-Za-z][A-Za-z ./&-]*:\s)/)
    .map((part) => {
      const m = part.match(/^([^:]+):\s*(.*?)\s*→\s*(.*)$/);
      return m ? { label: m[1].trim(), before: m[2], after: m[3] } : { raw: part.trim() };
    })
    .filter((c) => c.raw || c.label);
}

function money(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Defaults the date filter to today (IST) so the first open is never an unbounded query.
function todayIso() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const EXPORT_COLUMNS = [
  { key: 'time', header: 'Time', align: 'left', width: 11 },
  { key: 'date', header: 'Date', align: 'left', width: 14 },
  { key: 'billNo', header: 'Bill No', align: 'left', width: 18 },
  { key: 'orderType', header: 'Order Type', align: 'left', width: 14 },
  { key: 'table', header: 'Table', align: 'left', width: 12 },
  { key: 'customer', header: 'Customer Name', align: 'left', width: 20 },
  { key: 'phone', header: 'Phone No', align: 'left', width: 14 },
  { key: 'billAmount', header: 'Bill Amount (₹)', align: 'right', width: 15 },
  { key: 'editedBy', header: 'Edited By', align: 'left', width: 18 },
  { key: 'whatChanged', header: 'What Changed', align: 'left', width: 50 },
  { key: 'remarks', header: 'Remarks', align: 'left', width: 30 }
];

const labelSx = { fontWeight: 700, color: 'text.secondary' };
const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '10px' } };

// "What Changed" cell — one change per block (field name, old value in red, new value in green).
// With more than one change only the first is shown, plus an arrow button that expands the rest.
function ChangesCell({ summary, currentSplit }) {
  const [open, setOpen] = useState(false);
  const changes = parseChanges(summary);
  // Old entries without logged payment details — the split currently saved on the bill.
  if (currentSplit) changes.push({ label: 'Split Details (current)', current: currentSplit });
  if (changes.length === 0) return '—';

  const visible = open ? changes : changes.slice(0, 1);
  const hiddenCount = changes.length - 1;

  return (
    <Stack direction="row" spacing={0.5} alignItems="flex-start" justifyContent="space-between">
      <Stack spacing={0.75}>
        {visible.map((c, i) =>
          c.current ? (
            <Box key={i}>
              <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: '#475569' }}>
                {c.label}
              </Typography>
              <Box component="span" sx={{ px: 0.75, py: 0.1, borderRadius: 1, bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 700, fontSize: '0.8rem' }}>
                {c.current}
              </Box>
            </Box>
          ) : c.raw ? (
            <Typography key={i} variant="body2" sx={{ fontSize: '0.82rem' }}>
              {c.raw}
            </Typography>
          ) : (
            <Box key={i}>
              <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: '#475569' }}>
                {c.label}
              </Typography>
              <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                <Box component="span" sx={{ px: 0.75, py: 0.1, borderRadius: 1, bgcolor: '#FEE2E2', color: '#B91C1C', fontSize: '0.8rem' }}>
                  {c.before || '—'}
                </Box>
                <Box component="span" sx={{ color: '#94A3B8' }}>
                  →
                </Box>
                <Box component="span" sx={{ px: 0.75, py: 0.1, borderRadius: 1, bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 700, fontSize: '0.8rem' }}>
                  {c.after || '—'}
                </Box>
              </Stack>
            </Box>
          )
        )}
      </Stack>
      {hiddenCount > 0 && (
        <Tooltip title={open ? 'Show less' : `Show ${hiddenCount} more change${hiddenCount > 1 ? 's' : ''}`}>
          <IconButton size="small" onClick={() => setOpen((v) => !v)} sx={{ color: BRAND, bgcolor: '#FFF5F2', '&:hover': { bgcolor: '#FED7CC' } }}>
            {open ? <KeyboardArrowUpRoundedIcon fontSize="small" /> : <KeyboardArrowDownRoundedIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      )}
    </Stack>
  );
}

export default function ModifiedBillsReport() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo] = useState(todayIso());
  const [userFilter, setUserFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [previewBill, setPreviewBill] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchModifiedBillsReport({ dateFrom, dateTo });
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

  const userOptions = useMemo(() => Array.from(new Set(rows.map((r) => r.editedBy).filter(Boolean))).sort(), [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (userFilter !== 'all' && r.editedBy !== userFilter) return false;
      if (!q) return true;
      return (
        String(r.billNo || '').toLowerCase().includes(q) ||
        String(r.table || '').toLowerCase().includes(q) ||
        String(r.custName || '').toLowerCase().includes(q) ||
        String(r.customerPhone || '').toLowerCase().includes(q) ||
        String(r.editedBy || '').toLowerCase().includes(q) ||
        String(r.whatChanged || '').toLowerCase().includes(q) ||
        String(r.remarks || '').toLowerCase().includes(q)
      );
    });
  }, [rows, search, userFilter]);

  const totals = useMemo(() => {
    const bills = new Set(filtered.map((r) => r.billNo || r.id)).size;
    const users = new Set(filtered.map((r) => r.editedBy).filter(Boolean)).size;
    return { edits: filtered.length, bills, users };
  }, [filtered]);

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const handleExport = () => {
    setExporting(true);
    try {
      exportReportToExcel({
        title: 'Modified Bills Report',
        subtitle: `${dateFrom || 'All'} to ${dateTo || 'All'}`,
        columns: EXPORT_COLUMNS,
        rows: filtered.map((r) => {
          const p = fmtParts(r.editedAt);
          return {
            time: p.time,
            date: p.date || '—',
            billNo: r.billNo || '—',
            orderType: orderTypeLabel(r.orderType),
            table: r.table || '—',
            customer: r.custName || '—',
            phone: r.customerPhone || '—',
            billAmount: Number(r.billAmount) || 0,
            editedBy: r.editedBy || '—',
            whatChanged: [r.whatChanged, r.currentSplit && `Split Details (current): ${r.currentSplit}`].filter(Boolean).join('; ') || '—',
            remarks: r.remarks || '—'
          };
        }),
        fileName: `Modified_Bills_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`
      });
    } finally {
      setExporting(false);
    }
  };

  const hasActiveFilters = Boolean(search || userFilter !== 'all');

  const handleClearFilters = () => {
    setSearch('');
    setUserFilter('all');
    setPage(0);
  };

  const statCards = [
    { label: 'Total Edits', value: totals.edits, icon: <EditNoteRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />, bg: '#FFF5F2', border: '#FED7CC' },
    { label: 'Bills Modified', value: totals.bills, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />, bg: '#EFF6FF', border: '#BFDBFE' },
    { label: 'Users Who Edited', value: totals.users, icon: <PeopleAltRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />, bg: '#F0FDF4', border: '#BBF7D0' }
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      {/* Hero Banner */}
      <Box sx={{ background: GRADIENT, borderRadius: '20px', p: { xs: 2.5, md: 3 }, color: '#fff', mb: 3, boxShadow: '0 8px 32px rgba(222, 90, 61, 0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center' }}>
              <EditNoteRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                Modified Bills Report
              </Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                Every manual bill edit — who changed it and what changed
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
                    '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } }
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
                textTransform: 'none',
                '&:hover': { bgcolor: '#fdf3f0' },
                '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' }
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
          <Grid size={{ xs: 12, sm: 4 }} key={c.label}>
            <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: `1px solid ${c.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                  {c.label}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1E293B', mt: 0.5 }}>
                  {c.value}
                </Typography>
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
              <Typography variant="caption" sx={labelSx}>
                From Date
              </Typography>
              <TextField fullWidth size="small" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} InputLabelProps={{ shrink: true }} sx={fieldSx} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                To Date
              </Typography>
              <TextField fullWidth size="small" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} InputLabelProps={{ shrink: true }} sx={fieldSx} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                Edited By
              </Typography>
              <TextField
                select
                fullWidth
                size="small"
                value={userFilter}
                onChange={(e) => {
                  setUserFilter(e.target.value);
                  setPage(0);
                }}
                sx={fieldSx}
              >
                <MenuItem value="all">All Users</MenuItem>
                {userOptions.map((u) => (
                  <MenuItem key={u} value={u}>
                    {u}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={labelSx}>
                Search
              </Typography>
              <TextField
                fullWidth
                size="small"
                placeholder="Bill No, table, customer, user or change…"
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
                    )
                  }
                }}
                sx={fieldSx}
              />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 12, md: 2 }}>
            {hasActiveFilters && (
              <Button
                fullWidth
                size="small"
                variant="outlined"
                color="secondary"
                startIcon={<ClearRoundedIcon />}
                onClick={handleClearFilters}
                sx={{ height: 40, borderRadius: '10px', textTransform: 'none', fontWeight: 600 }}
              >
                Clear
              </Button>
            )}
          </Grid>
        </Grid>
      </Box>

      {/* Table */}
      <Box sx={{ bgcolor: '#fff', borderRadius: '16px', border: '1px solid #F1ECE8', overflow: 'hidden' }}>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1000 }}>
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                <TableCell>Edited At</TableCell>
                <TableCell>Bill No</TableCell>
                <TableCell>Order / Table</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell align="right">Bill Amount</TableCell>
                <TableCell>Edited By</TableCell>
                <TableCell>What Changed</TableCell>
                <TableCell>Remarks</TableCell>
                <TableCell align="center">Bill Preview</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading modified bills...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 8 }}>
                    <CurrencyRupeeRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No modified bills found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      Try adjusting the date range or filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((r) => {
                  const p = fmtParts(r.editedAt);
                  return (
                    <TableRow key={r.id} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#334155' }}>
                          {p.time}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748B' }}>
                          {p.date}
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
                        <Typography variant="body2" sx={{ fontWeight: 600, color: '#1E293B' }}>
                          {r.custName || '—'}
                        </Typography>
                        {r.customerPhone && (
                          <Typography variant="caption" sx={{ color: '#64748B' }}>
                            {r.customerPhone}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
                        {money(r.billAmount)}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#334155' }}>{r.editedBy || '—'}</TableCell>
                      <TableCell sx={{ minWidth: 300, color: '#334155', fontSize: '0.82rem' }}>
                        <ChangesCell summary={r.whatChanged} currentSplit={r.currentSplit} />
                      </TableCell>
                      <TableCell sx={{ minWidth: 160, color: '#475569' }}>{r.remarks || '—'}</TableCell>
                      <TableCell align="center">
                        <Tooltip title="Bill Preview">
                          <IconButton
                            size="small"
                            onClick={() => setPreviewBill({ txId: r.txId, billNo: r.billNo })}
                            sx={{ color: BRAND, bgcolor: '#FFF5F2', border: '1px solid #FED7CC', borderRadius: 2, '&:hover': { bgcolor: '#FED7CC' } }}
                          >
                            <VisibilityRoundedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <BillPreviewDialog bill={previewBill} onClose={() => setPreviewBill(null)} />

        <TablePagination
          component="div"
          count={filtered.length}
          page={page}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[10, 25, 50, 100]}
          sx={{ borderTop: '1px solid #F1ECE8', bgcolor: '#FAF8F6' }}
        />
      </Box>
    </Box>
  );
}
