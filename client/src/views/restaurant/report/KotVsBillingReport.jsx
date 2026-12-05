import { useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import Box from '@mui/material/Box';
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
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { useSelector } from 'store';
import useAuth from '../../../hooks/useAuth';
import { computeRestaurantTax } from '../tables/restaurantTax';

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export default function KotVsBillingReport() {
  const { orders, kitchenTickets, tables, menuItems } = useSelector((s) => s.restaurant);
  const { printConfig } = useAuth();
  const gstRegistered = !!(printConfig?.gstRegistered);
  const vatRegistered = !!(printConfig?.vatRegistered);
  // itemId -> MenuItem (for category/stockGroup lookup — same trust-boundary reasoning as
  // restaurantBillItems.js's batchMenuData: an order's own item.category is blanked server-side
  // for every real catalog item, so Bar/Stock-Group classification must come from the live menu
  // catalog, not the order as stored).
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');

  // Group all KOT orders by table
  const confirmedOrderIds = useMemo(() => {
    const ids = new Set();
    kitchenTickets.forEach((t) => {
      if (t.order) ids.add(typeof t.order === 'object' ? (t.order._id || t.order.id) : t.order);
    });
    return ids;
  }, [kitchenTickets]);

  // Build table-level summary rows: one row per table session
  const rows = useMemo(() => {
    // Group confirmed orders by tableId
    const byTable = new Map();
    orders
      .filter((o) => confirmedOrderIds.has(o.id || o._id))
      .forEach((o) => {
        const tid = o.tableId || o.table || 'unknown';
        if (!byTable.has(tid)) byTable.set(tid, []);
        byTable.get(tid).push(o);
      });

    const result = [];
    byTable.forEach((tableOrders, tid) => {
      const table = tables.find((t) => t.id === tid);

      tableOrders.forEach((o) => {
        // dateFrom is a plain "YYYY-MM-DD" string — a date-only string parses as UTC midnight
        // (not local), which in IST shifts the cutoff to 5:30 AM local and wrongly excludes that
        // whole day on a same-day (From = To) filter. Appending an explicit local time-of-day
        // (as dateTo below already does) forces local-timezone parsing instead.
        const date = o.startedAt || o.createdAt;
        if (dateFrom && new Date(date) < new Date(dateFrom + 'T00:00:00')) return;
        if (dateTo   && new Date(date) > new Date(dateTo + 'T23:59:59.999')) return;

        const kotNo = o.orderNo || `KOT/${String(o.id || o._id).slice(-4).toUpperCase()}`;
        if (search.trim()) {
          const q = search.toLowerCase();
          if (!kotNo.toLowerCase().includes(q) && !(table?.name || '').toLowerCase().includes(q)) return;
        }

        const kotAmt = (o.items || []).reduce((s, i) => s + (i.unitPrice || i.price || 0) * (i.quantity || 1), 0);
        const tax = computeRestaurantTax(
          (o.items || []).map((i) => ({
            itemId: i.itemId || i.menuItem?._id || i.menuItem,
            category: i.category,
            amount: (Number(i.unitPrice || i.price) || 0) * (Number(i.quantity) || 1)
          })),
          undefined,
          menuItems,
          gstRegistered,
          vatRegistered
        ).tax;
        const discount = Number(o.discountAmount || 0);
        const billAmt  = Math.round(kotAmt + tax - discount);
        const diff     = billAmt - kotAmt;

        result.push({
          date: fmt(date),
          kotNo,
          table:   table?.name || '—',
          type:    o.orderType || o.type || 'dine-in',
          kotAmt,
          tax,
          discount,
          billAmt,
          diff,
          diffPct: kotAmt > 0 ? ((diff / kotAmt) * 100).toFixed(1) : '0.0'
        });
      });
    });

    return result.map((r, i) => ({ ...r, sl: i + 1 }));
  }, [orders, confirmedOrderIds, tables, kitchenTickets, dateFrom, dateTo, search, menuItems, gstRegistered, vatRegistered]);

  const totals = useMemo(() => ({
    kotAmt:   rows.reduce((s, r) => s + r.kotAmt, 0),
    tax:      rows.reduce((s, r) => s + r.tax, 0),
    discount: rows.reduce((s, r) => s + r.discount, 0),
    billAmt:  rows.reduce((s, r) => s + r.billAmt, 0),
    diff:     rows.reduce((s, r) => s + r.diff, 0)
  }), [rows]);

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      {/* Header */}
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h3" fontWeight={800}>KOT Vs Billing Report</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Compare KOT order value against final billed amount with tax and discounts
          </Typography>
        </Box>
        <Chip
          icon={<DownloadRoundedIcon sx={{ fontSize: 16 }} />}
          label="Export"
          variant="outlined"
          clickable
          sx={{ fontWeight: 700 }}
        />
      </Stack>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 2.5, borderRadius: 3, border: '1px solid rgba(148,163,184,0.18)' }} elevation={0}>
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              size="small" fullWidth type="date" label="From Date"
              value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <TextField
              size="small" fullWidth type="date" label="To Date"
              value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              InputProps={{ startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 4 }}>
            <TextField
              size="small" fullWidth placeholder="Search KOT No or Table…"
              value={search} onChange={(e) => setSearch(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
            />
          </Grid>
        </Grid>
      </Paper>

      {/* Summary chips */}
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <Chip label={`Records: ${rows.length}`}                         sx={{ fontWeight: 700, bgcolor: 'rgba(99,102,241,0.1)', color: '#6366f1' }} />
        <Chip label={`KOT Total: ₹${totals.kotAmt.toFixed(2)}`}        sx={{ fontWeight: 700, bgcolor: 'rgba(248,250,252,1)', color: '#475569' }} />
        <Chip label={`Bill Total: ₹${totals.billAmt.toFixed(2)}`}      sx={{ fontWeight: 700, bgcolor: 'rgba(255,107,53,0.1)', color: '#FF6B35' }} />
        <Chip label={`Difference: ₹${totals.diff.toFixed(2)}`}         sx={{ fontWeight: 700, bgcolor: totals.diff >= 0 ? 'rgba(22,163,74,0.1)' : 'rgba(220,38,38,0.1)', color: totals.diff >= 0 ? '#16A34A' : '#ef4444' }} />
      </Stack>

      {/* Table */}
      <Paper sx={{ borderRadius: 3, overflow: 'hidden', border: '1px solid rgba(148,163,184,0.18)' }} elevation={0}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: '#1e293b' }}>
                {['S.No', 'Date', 'KOT No', 'Table', 'Type', 'KOT Amt', 'Tax', 'Discount', 'Bill Amt', 'Diff', 'Diff %'].map((h) => (
                  <TableCell key={h} sx={{ color: '#94a3b8', fontWeight: 700, borderBottom: 'none', whiteSpace: 'nowrap' }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={11} align="center" sx={{ py: 6, color: '#94a3b8' }}>
                    No records found for the selected period
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={`${row.kotNo}-${row.sl}`} hover sx={{ '&:last-child td': { borderBottom: 0 } }}>
                    <TableCell sx={{ color: '#94a3b8', fontSize: 12 }}>{row.sl}</TableCell>
                    <TableCell sx={{ fontWeight: 500 }}>{row.date}</TableCell>
                    <TableCell>
                      <Chip label={row.kotNo} size="small" sx={{ fontWeight: 700, fontSize: 11, bgcolor: 'rgba(99,102,241,0.1)', color: '#6366f1' }} />
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>{row.table}</TableCell>
                    <TableCell>
                      <Chip
                        label={row.type.replace('-', ' ').toUpperCase()}
                        size="small"
                        sx={{ fontSize: 10, fontWeight: 700,
                          bgcolor: row.type === 'bar' ? 'rgba(124,58,237,0.1)' : 'rgba(16,185,129,0.1)',
                          color: row.type === 'bar' ? '#7c3aed' : '#059669'
                        }}
                      />
                    </TableCell>
                    <TableCell align="right">₹{row.kotAmt.toFixed(2)}</TableCell>
                    <TableCell align="right" sx={{ color: '#d97706' }}>₹{row.tax.toFixed(2)}</TableCell>
                    <TableCell align="right" sx={{ color: '#16A34A' }}>{row.discount > 0 ? `−₹${row.discount.toFixed(2)}` : '—'}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>₹{row.billAmt.toFixed(2)}</TableCell>
                    <Tooltip title={`${row.diff >= 0 ? '+' : ''}₹${row.diff.toFixed(2)}`} arrow>
                      <TableCell align="right" sx={{ fontWeight: 700, color: row.diff >= 0 ? '#16A34A' : '#ef4444' }}>
                        {row.diff >= 0 ? '+' : ''}₹{row.diff.toFixed(2)}
                      </TableCell>
                    </Tooltip>
                    <TableCell align="right">
                      <Chip
                        label={`${row.diff >= 0 ? '+' : ''}${row.diffPct}%`}
                        size="small"
                        sx={{ fontSize: 10, fontWeight: 700,
                          bgcolor: row.diff >= 0 ? 'rgba(22,163,74,0.1)' : 'rgba(220,38,38,0.1)',
                          color: row.diff >= 0 ? '#16A34A' : '#ef4444'
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {rows.length > 0 && (
          <Box sx={{ px: 2, py: 1.5, bgcolor: 'rgba(30,41,59,0.04)', borderTop: '1px solid rgba(148,163,184,0.15)' }}>
            <Stack direction="row" spacing={3} justifyContent="flex-end">
              <Typography variant="caption" color="text.secondary">KOT: <b>₹{totals.kotAmt.toFixed(2)}</b></Typography>
              <Typography variant="caption" color="text.secondary">Tax: <b>₹{totals.tax.toFixed(2)}</b></Typography>
              <Typography variant="caption" color="text.secondary">Bill: <b>₹{totals.billAmt.toFixed(2)}</b></Typography>
              <Typography variant="subtitle2" fontWeight={800} sx={{ color: totals.diff >= 0 ? '#16A34A' : '#ef4444' }}>
                Diff: {totals.diff >= 0 ? '+' : ''}₹{totals.diff.toFixed(2)}
              </Typography>
            </Stack>
          </Box>
        )}
      </Paper>
    </Box>
  );
}
