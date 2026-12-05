import { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';

import BakeryDiningRoundedIcon from '@mui/icons-material/BakeryDiningRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ShoppingBagRoundedIcon from '@mui/icons-material/ShoppingBagRounded';
import TableBarRoundedIcon from '@mui/icons-material/TableBarRounded';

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
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchCategorySale } from '../../../api/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';
import ItemSalesSummaryTable from './ItemSalesSummaryTable';
import { summariseItemSales } from './itemSalesSummary';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Bill Date display (2026-11-08, agent.md) — same businessDate-wins-over-paidAt fallback
// convention as BillingRegister.jsx's fmtBusinessDate, so an edited Bill Date is actually visible
// here (not just stored invisibly behind the unedited paidAt).
function fmtBusinessDate(row) {
  return fmt(row.businessDate ? `${row.businessDate}T00:00:00` : row.date);
}

function num(n) {
  const v = Number(n) || 0;
  return v === 0 ? '—' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const EXPORT_COLUMNS = [
  { key: 'sno',        header: 'S.No',        align: 'center', width: 6  },
  { key: 'date',       header: 'Date',        align: 'center', width: 12 },
  { key: 'billNo',     header: 'Bill No',     align: 'left',   width: 16 },
  { key: 'table',      header: 'Table',       align: 'left',   width: 12 },
  { key: 'particular', header: 'Particular',  align: 'left',   width: 24 },
  { key: 'company',    header: 'Company',     align: 'left',   width: 16 },
  { key: 'rate',       header: 'Rate (₹)',    align: 'right',  width: 12 },
  { key: 'qty',        header: 'Qty',         align: 'center', width: 8  },
  { key: 'amount',     header: 'Amount (₹)',  align: 'right',  width: 14 },
  { key: 'payment',    header: 'Payment',     align: 'center', width: 14 },
];

const ITEM_COLUMNS = [
  { key: 'sno',        header: 'S.No',         align: 'center', width: 6  },
  { key: 'particular', header: 'Item',         align: 'left',   width: 28 },
  { key: 'category',   header: 'Category',     align: 'left',   width: 18 },
  { key: 'qty',        header: 'Qty Sold',     align: 'center', width: 10 },
  { key: 'bills',      header: 'Bills',        align: 'center', width: 8  },
  { key: 'rate',       header: 'Avg Rate (₹)', align: 'right',  width: 14 },
  { key: 'amount',     header: 'Amount (₹)',   align: 'right',  width: 14 },
  { key: 'share',      header: 'Share (%)',    align: 'right',  width: 10 },
];

const PAYMENT_METHODS = [
  { value: 'all',          label: 'All Methods' },
  { value: 'cash',         label: 'Cash' },
  { value: 'card',         label: 'Card' },
  { value: 'upi',          label: 'UPI' },
  { value: 'wallet',       label: 'Wallet' },
  { value: 'split',        label: 'Split' },
  { value: 'btc',          label: 'Company (BTC)' },
  { value: 'check',        label: 'Cheque' },
  { value: 'banktransfer', label: 'Bank Transfer' },
  { value: 'room',         label: 'Room' },
];

const PM_COLORS = {
  cash: { color: '#16A34A', bg: '#F0FDF4', border: '#BBF7D0' },
  card: { color: '#2563EB', bg: '#EFF6FF', border: '#BFDBFE' },
  upi: { color: '#7C3AED', bg: '#F5F3FF', border: '#DDD6FE' },
  wallet: { color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' },
  split: { color: '#64748B', bg: '#F8FAFC', border: '#E2E8F0' },
  btc: { color: '#F97316', bg: '#FFF7ED', border: '#FFEDD5' },
};

const CATEGORY_META = {
  all: {
    label: 'All Item Sales Report',
    icon: <ShoppingBagRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: 'Every item sold across all categories, with quantity and amount',
  },
  beverage: {
    label: 'Beverage Sale Report',
    icon: <LocalBarRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: 'Item-level sales, quantities, rates & payment breakdown for beverages',
  },
  food: {
    label: 'Food Sale Report',
    icon: <RestaurantRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: 'Item-level sales, dishes, quantities & revenue breakdown for food items',
  },
  bakery: {
    label: 'Bakery Sale Report',
    icon: <BakeryDiningRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: 'Item-level sales, baked goods, quantities & revenue breakdown',
  },
  bar: {
    label: 'Bar Sale Report',
    icon: <LocalBarRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: 'Item-level liquor, spirits & bar sales analytics',
  },
  'open-item': {
    label: 'Open Item Sale Report',
    icon: <ShoppingBagRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: 'Custom open items entered manually by staff',
  },
};

// Defaults the date filter to today (2026-09-16, agent.md) — see BillingRegister.jsx's identical
// helper for the full rationale (empty dateFrom/dateTo meant "All", making every first open of a
// register a 10+ second unbounded query).
function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default function CategorySaleReport({ category = 'beverage' }) {
  const meta = CATEGORY_META[category] || {
    label: `${category.charAt(0).toUpperCase() + category.slice(1)} Sale Report`,
    icon: <RestaurantRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />,
    subtitle: `Item-level sales breakdown for ${category}`,
  };

  const [rows, setRows]                 = useState([]);
  const [loading, setLoading]           = useState(false);
  const [exporting, setExporting]       = useState(false);
  const [page, setPage]                 = useState(0);
  const [rowsPerPage, setRowsPerPage]   = useState(25);
  const [dateFrom, setDateFrom]         = useState(todayIso());
  const [dateTo, setDateTo]             = useState(todayIso());
  const [searchInput, setSearchInput]   = useState('');
  const [search, setSearch]             = useState('');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [itemNameInput, setItemNameInput] = useState('');
  const [itemName, setItemName]         = useState('');
  // The all-items report opens item by item; the bill lines are one click away.
  const [view, setView]                 = useState('items');
  const itemView = category === 'all' && view === 'items';

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const t = setTimeout(() => setItemName(itemNameInput), 350);
    return () => clearTimeout(t);
  }, [itemNameInput]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCategorySale({ category, dateFrom, dateTo, search, paymentMethod, itemName });
      setRows(Array.isArray(data) ? data : []);
      setPage(0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [category, dateFrom, dateTo, search, paymentMethod, itemName]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    const count = rows.length;
    const qty = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
    const amount = rows.reduce((s, r) => s + (Number(r.lineTotal) || 0), 0);
    const uniqueBills = new Set(rows.map((r) => r.billNo).filter(Boolean)).size;
    const avgRate = qty > 0 ? amount / qty : 0;
    return { count, qty, amount, uniqueBills, avgRate };
  }, [rows]);

  const itemRows = useMemo(() => (category === 'all' ? summariseItemSales(rows) : []), [category, rows]);
  const listRows = itemView ? itemRows : rows;

  const paginated = useMemo(() => {
    const start = page * rowsPerPage;
    return listRows.slice(start, start + rowsPerPage);
  }, [listRows, page, rowsPerPage]);

  const billRows = useMemo(() => rows.map((row, idx) => ({
    sno: idx + 1,
    date: fmtBusinessDate(row),
    billNo: row.billNo || '—',
    table: row.tableName || row.tableCode || '—',
    particular: row.particular || '—',
    company: row.companyName || '—',
    rate: Number(row.rate) || 0,
    qty: Number(row.quantity) || 1,
    amount: Number(row.lineTotal) || 0,
    payment: (row.paymentMethod || 'cash').toUpperCase(),
  })), [rows]);
  const sendRows = useMemo(() => (itemView
    ? itemRows.map((row, idx) => ({ ...row, sno: idx + 1, qty: row.quantity, rate: row.avgRate }))
    : billRows), [itemView, itemRows, billRows]);
  const exportColumns = itemView ? ITEM_COLUMNS : EXPORT_COLUMNS;
  const sendSubtitle = dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates'));

  const handleExport = async () => {
    setExporting(true);
    try {
      const exportData = sendRows;

      exportReportToExcel({
        title: meta.label,
        subtitle: dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates')),
        columns: exportColumns,
        rows: exportData,
        totalsRow: {
          particular: 'Total',
          qty: totals.qty,
          amount: totals.amount,
        },
        fileName: `${itemView ? 'all_item' : category}_Sale_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setPaymentMethod('all');
    setItemNameInput('');
    setItemName('');
    setSearchInput('');
    setSearch('');
    setPage(0);
  };

  const hasActiveFilters = Boolean(dateFrom || dateTo || paymentMethod !== 'all' || itemNameInput || searchInput);

  const statCards = [
    {
      label: 'Total Items Sold',
      value: totals.qty,
      icon: <ShoppingBagRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />,
      bg: '#FFF5F2',
      border: '#FED7CC',
    },
    {
      label: 'Total Revenue',
      value: `₹${totals.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />,
      bg: '#F0FDF4',
      border: '#BBF7D0',
    },
    {
      label: 'Invoices / Bills',
      value: `${totals.uniqueBills} Bills`,
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Avg Unit Price',
      value: `₹${totals.avgRate.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <LocalBarRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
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
                {meta.icon}
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  {meta.label}
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  {meta.subtitle}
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
              title={meta.label}
              subtitle={sendSubtitle}
              columns={exportColumns}
              rows={sendRows}
              totalsRow={{ particular: 'Total', qty: totals.qty, amount: totals.amount }}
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
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <TextField
              fullWidth
              select
              size="small"
              label="Payment Method"
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value);
                setPage(0);
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            >
              {PAYMENT_METHODS.map((pm) => (
                <MenuItem key={pm.value} value={pm.value}>{pm.label}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 2 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by Item..."
              value={itemNameInput}
              onChange={(e) => setItemNameInput(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                    </InputAdornment>
                  ),
                }
              }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 8, md: 2 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search Bill / Table..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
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

      {category === 'all' && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={view}
          onChange={(_, value) => {
            if (!value) return;
            setView(value);
            setPage(0);
          }}
          sx={{ mb: 1.5, bgcolor: '#fff', '& .MuiToggleButton-root': { px: 2, textTransform: 'none', fontWeight: 700 } }}
        >
          <ToggleButton value="items">Item Wise</ToggleButton>
          <ToggleButton value="bills">Bill Wise</ToggleButton>
        </ToggleButtonGroup>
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
        {itemView ? (
          <ItemSalesSummaryTable rows={paginated} firstNumber={page * rowsPerPage + 1} loading={loading} />
        ) : (
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5 } }}>
                <TableCell align="center" sx={{ width: 60 }}>S.No</TableCell>
                <TableCell align="center" sx={{ width: 110 }}>Date</TableCell>
                <TableCell sx={{ width: 125 }}>Bill No</TableCell>
                <TableCell sx={{ width: 110 }}>Table</TableCell>
                <TableCell>Particular</TableCell>
                <TableCell sx={{ width: 140 }}>Company</TableCell>
                <TableCell align="right" sx={{ width: 100 }}>Rate</TableCell>
                <TableCell align="center" sx={{ width: 75 }}>Qty</TableCell>
                <TableCell align="right" sx={{ width: 120 }}>Amount</TableCell>
                <TableCell align="center" sx={{ width: 120 }}>Payment</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading category sales...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                    <LocalBarRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No {category} items found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      {hasActiveFilters
                        ? 'Try adjusting your date range, payment filter or search query.'
                        : `No sales recorded for ${category} category.`}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((row, idx) => {
                  const pmKey = (row.paymentMethod || 'cash').toLowerCase();
                  const pmStyle = PM_COLORS[pmKey] || { color: '#64748B', bg: '#F8FAFC', border: '#E2E8F0' };
                  return (
                    <TableRow
                      key={`${row.txId}-${row.sl}-${idx}`}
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
                        {fmtBusinessDate(row)}
                      </TableCell>
                      <TableCell sx={{ color: BRAND, fontWeight: 700, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                        {row.billNo || '—'}
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600, color: '#1E293B' }}>
                        <Stack direction="row" alignItems="center" spacing={0.8}>
                          <TableBarRoundedIcon sx={{ fontSize: 16, color: '#94A3B8' }} />
                          <span>{row.tableName || row.tableCode || '—'}</span>
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600, color: '#0F172A', maxWidth: 220 }}>
                        <Tooltip title={row.particular || ''} arrow placement="top">
                          <Typography
                            variant="body2"
                            sx={{
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {row.particular || '—'}
                          </Typography>
                        </Tooltip>
                      </TableCell>
                      <TableCell sx={{ color: '#475569', fontSize: '0.82rem' }}>
                        {row.companyName || '—'}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 500, color: '#475569' }}>
                        {num(row.rate)}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          size="small"
                          label={row.quantity}
                          sx={{
                            fontWeight: 700,
                            fontSize: '0.72rem',
                            height: 22,
                            minWidth: 28,
                            bgcolor: '#FFF5F2',
                            color: BRAND,
                            border: '1px solid #FED7CC',
                          }}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: '#059669' }}>
                        {num(row.lineTotal)}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          size="small"
                          label={(row.paymentMethod || 'cash').toUpperCase()}
                          sx={{
                            fontSize: '0.7rem',
                            height: 20,
                            fontWeight: 700,
                            bgcolor: pmStyle.bg,
                            color: pmStyle.color,
                            border: `1px solid ${pmStyle.border}`,
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
        )}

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
            count={listRows.length}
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

CategorySaleReport.propTypes = {
  category: PropTypes.string,
};
