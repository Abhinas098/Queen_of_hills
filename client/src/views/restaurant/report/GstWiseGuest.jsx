import { useCallback, useEffect, useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CurrencyRupeeRoundedIcon from '@mui/icons-material/CurrencyRupeeRounded';
import BusinessRoundedIcon from '@mui/icons-material/BusinessRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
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
import { fetchGstWiseGuestData } from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function fmt(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function num(n) {
  const v = Number(n) || 0;
  return v === 0 ? '—' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const EXPORT_COLUMNS = [
  { key: 'sno',      header: 'S.No',            align: 'center', width: 6  },
  { key: 'date',     header: 'Date',            align: 'center', width: 12 },
  { key: 'guest',    header: 'Guest Name',      align: 'left',   width: 20 },
  { key: 'company',  header: 'Company Name',    align: 'left',   width: 20 },
  { key: 'vchNo',    header: 'Vch No.',         align: 'left',   width: 16 },
  { key: 'taxable',  header: 'Taxable Value',   align: 'right',  width: 14 },
  { key: 'tax',      header: 'Tax Value',       align: 'right',  width: 12 },
  { key: 'invoice',  header: 'Invoice Value',   align: 'right',  width: 13 },
  { key: 'gstin',    header: 'Party GSTIN No.', align: 'left',   width: 18 },
];

// Defaults the date filter to today (2026-09-16, agent.md) — see BillingRegister.jsx's identical
// helper for the full rationale (empty dateFrom/dateTo meant "All", making every first open of a
// register a 10+ second unbounded query).
function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default function GstWiseGuest() {
  const dispatch = useDispatch();
  const { gstRows: rows = [], gstLoading: loading = false, gstError: error } = useSelector((s) => s.restaurant || {});

  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo] = useState(todayIso());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const loadData = useCallback(() => {
    dispatch(fetchGstWiseGuestData({ dateFrom, dateTo, search }));
  }, [dispatch, dateFrom, dateTo, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const rawRows = useMemo(() => {
    if (!Array.isArray(rows)) return [];
    return rows.map((r, i) => {
      const taxable = r.subtotal != null 
        ? Math.max(0, Number(r.subtotal) - Number(r.discountAmount || 0)) 
        : Math.max(0, Number(r.amount || r.totalPaid || 0) - Number(r.taxAmount || 0));
      const tax = Number(r.taxAmount ?? r.taxValue ?? 0);
      const invoice = Number(r.amount ?? r.totalPaid ?? (taxable + tax));

      return {
        _id: r.txId || r._id || i,
        date: r.businessDate ? `${r.businessDate}T00:00:00` : (r.date || r.paidAt || r.createdAt || ''),
        guest: r.custName || r.hotelGuestName || r.guestName || r.guest || '—',
        company: r.companyName || r.company || '—',
        // billNo first (2026-09-16 fix, agent.md) — bc076f3 flipped this to prefer r.invoiceNo,
        // which is tx.invoiceNumber (an e-invoice-system field, often an auto-generated
        // "INV-<timestamp>-<seq>" placeholder, not the tenant's actual printed bill number). This
        // column is meant to show the real Voucher/Bill No. staff and guests recognize, same as
        // every other report's Bill No. column — restored the original priority.
        vchNo: r.billNo || r.invoiceNo || r.orderNo || r.vchNo || '—',
        taxable,
        tax,
        invoice,
        gstin: r.gstin || r.partyGstin || r.gstNo || '—',
      };
    });
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rawRows;
    return rawRows.filter((r) =>
      r.guest.toLowerCase().includes(q) ||
      r.company.toLowerCase().includes(q) ||
      r.vchNo.toLowerCase().includes(q) ||
      r.gstin.toLowerCase().includes(q)
    );
  }, [rawRows, search]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => {
        acc.taxable += r.taxable;
        acc.tax += r.tax;
        acc.invoice += r.invoice;
        return acc;
      },
      { taxable: 0, tax: 0, invoice: 0 }
    );
  }, [filtered]);

  const paged = useMemo(() => {
    const start = page * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const sendRows = useMemo(() => filtered.map((r, i) => ({
    sno: i + 1,
    date: fmt(r.date),
    guest: r.guest,
    company: r.company,
    vchNo: r.vchNo,
    taxable: r.taxable,
    tax: r.tax,
    invoice: r.invoice,
    gstin: r.gstin,
  })), [filtered]);
  const sendSubtitle = dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates'));

  const handleExport = () => {
    const exportData = filtered.map((r, i) => ({
      sno: i + 1,
      date: fmt(r.date),
      guest: r.guest,
      company: r.company,
      vchNo: r.vchNo,
      taxable: r.taxable,
      tax: r.tax,
      invoice: r.invoice,
      gstin: r.gstin,
    }));

    exportReportToExcel({
      title: 'Guest Wise GST Report',
      subtitle: dateFrom && dateTo ? `${fmt(dateFrom)} to ${fmt(dateTo)}` : (dateFrom ? `From ${fmt(dateFrom)}` : (dateTo ? `Up to ${fmt(dateTo)}` : 'All Dates')),
      columns: EXPORT_COLUMNS,
      rows: exportData,
      totalsRow: {
        guest: 'Total',
        taxable: totals.taxable,
        tax: totals.tax,
        invoice: totals.invoice,
      },
      fileName: `Guest_Wise_GST_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`,
    });
  };

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(0);
  };

  const hasActiveFilters = Boolean(dateFrom || dateTo || search);

  const statCards = [
    {
      label: 'Total Invoices',
      value: filtered.length,
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 24, color: '#DE5A3D' }} />,
      bg: '#FFF5F2',
      border: '#FED7CC',
    },
    {
      label: 'Taxable Amount',
      value: `₹${totals.taxable.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <AccountBalanceRoundedIcon sx={{ fontSize: 24, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'Total GST Tax',
      value: `₹${totals.tax.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <CurrencyRupeeRoundedIcon sx={{ fontSize: 24, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
    {
      label: 'Total Invoice Value',
      value: `₹${totals.invoice.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
      icon: <BusinessRoundedIcon sx={{ fontSize: 24, color: '#16A34A' }} />,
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
                <AccountBalanceRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  Guest Wise GST Report
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  Comprehensive tax breakup, GSTIN validation & billing totals per guest
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Tooltip title="Refresh Data">
              <span>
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
              </span>
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExport}
              disabled={loading || filtered.length === 0}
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
              Export Excel
            </Button>
            <ReportExportSendButton
              title="Guest Wise GST Report"
              subtitle={sendSubtitle}
              columns={EXPORT_COLUMNS}
              rows={sendRows}
              totalsRow={{ guest: 'Total', taxable: totals.taxable, tax: totals.tax, invoice: totals.invoice }}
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
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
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
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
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
              placeholder="Search by Guest, Company, Voucher No, or GSTIN..."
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
                <TableCell>Guest Name</TableCell>
                <TableCell>Company Name</TableCell>
                <TableCell>Vch No.</TableCell>
                <TableCell align="right">Taxable Value</TableCell>
                <TableCell align="right">Tax Value</TableCell>
                <TableCell align="right">Invoice Value</TableCell>
                <TableCell>Party GSTIN No.</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 8 }}>
                    <CircularProgress size={36} sx={{ color: BRAND }} />
                    <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
                      Loading GST records...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : paged.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 8 }}>
                    <ReceiptLongRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                      No GST records found
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                      {hasActiveFilters ? 'Try selecting a different date range or adjusting your search query.' : 'There are currently no bills with GST and GSTIN details registered.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paged.map((row, idx) => (
                  <TableRow
                    key={row._id || idx}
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
                    <TableCell sx={{ fontWeight: 600, color: '#1E293B' }}>{row.guest}</TableCell>
                    <TableCell sx={{ color: '#475569' }}>{row.company}</TableCell>
                    <TableCell sx={{ color: '#0F172A', fontWeight: 600, fontFamily: 'monospace', fontSize: '0.82rem' }}>
                      {row.vchNo}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#334155' }}>
                      {num(row.taxable)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, color: '#D97706' }}>
                      {num(row.tax)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, color: BRAND }}>
                      {num(row.invoice)}
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem', color: row.gstin === '—' ? '#94A3B8' : '#047857', fontWeight: 600 }}>
                      {row.gstin}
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
                Total Taxable:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
                ₹{totals.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Total Tax:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#D97706' }}>
                ₹{totals.tax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                Grand Total:
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 800, color: BRAND }}>
                ₹{totals.invoice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
    </Box>
  );
}
