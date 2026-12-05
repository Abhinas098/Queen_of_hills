import { useCallback, useEffect, useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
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
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from 'react-redux';
import { fetchRepeatCustomerReportData } from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';
import useAuth from '../../../hooks/useAuth';

const GRADIENT = 'linear-gradient(135deg, #DB2777 0%, #9D174D 100%)';
const BRAND = '#DB2777';

function rupee(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function fmtDate(d) {
  if (!d) return '—';
  const parts = String(d).split('-').map(Number);
  if (parts.length !== 3) return d;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function firstOfMonthIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return `${ist.toISOString().slice(0, 7)}-01`;
}

// No Email column — PosTransaction (the only per-guest source this app has) has no email field
// at all, and agent.md §8 rules out showing a permanently-blank fabricated one.
const EXPORT_COLUMNS = [
  { key: 'name',          header: 'Customer Name',   align: 'left',   width: 18 },
  { key: 'mobile',        header: 'Mobile No.',      align: 'left',   width: 14 },
  { key: 'visitCount',    header: 'No. of Visits',   align: 'center', width: 10 },
  { key: 'firstVisitLbl', header: 'First Visit',     align: 'left',   width: 14 },
  { key: 'lastVisitLbl',  header: 'Last Visit',      align: 'left',   width: 14 },
  { key: 'totalBills',    header: 'Total Bills',     align: 'center', width: 10 },
  { key: 'totalSales',    header: 'Total Sales',     align: 'right',  width: 12 },
  { key: 'totalDiscount', header: 'Total Discount',  align: 'right',  width: 12 },
  { key: 'avgBillValue',  header: 'Average Bill Value', align: 'right', width: 14 },
];

export default function RepeatCustomerReport() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const {
    repeatCustomerRows: rows,
    repeatCustomerSummary: summary,
    repeatCustomerLoading: loading,
  } = useSelector((s) => s.restaurant);

  const [dateFrom, setDateFrom] = useState(firstOfMonthIso());
  const [dateTo, setDateTo]     = useState(todayIso());
  const [search, setSearch]     = useState('');
  const [exporting, setExporting] = useState(false);
  const [detailCustomer, setDetailCustomer] = useState(null);
  const [page, setPage]               = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const loadData = useCallback(() => {
    setPage(0);
    dispatch(fetchRepeatCustomerReportData({ dateFrom, dateTo, search }));
  }, [dispatch, dateFrom, dateTo, search]);

  useEffect(() => { loadData(); }, [loadData]);

  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [rows, page, rowsPerPage]
  );

  const sendRows = useMemo(() => rows.map((r) => ({ ...r, firstVisitLbl: fmtDate(r.firstVisit), lastVisitLbl: fmtDate(r.lastVisit) })), [rows]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const exportRows = sendRows;
      await exportReportToExcel({
        fileName: `Repeated_Customer_Report_${dateFrom}_to_${dateTo}.xlsx`,
        sheetName: 'Repeated Customers',
        title: 'Restaurant Repeated Customer Report',
        subtitle: `${printConfig?.name || ''} · Date Range: ${dateFrom} to ${dateTo}`,
        columns: EXPORT_COLUMNS,
        rows: exportRows,
      });
    } finally {
      setExporting(false);
    }
  };

  const summaryCards = [
    { label: 'Total Unique Customers', value: summary.totalUniqueCustomers, color: '#0891B2', bg: '#ECFEFF' },
    { label: 'Repeated Customers', value: summary.repeatedCustomers, color: BRAND, bg: '#FDF2F8' },
    { label: 'Total Visits by Repeated', value: summary.totalVisitsByRepeated, color: '#7C3AED', bg: '#F5F3FF' },
    { label: 'Total Sales from Repeated', value: rupee(summary.totalSalesFromRepeated), color: '#16A34A', bg: '#F0FDF4' },
  ];

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      <Box sx={{ background: GRADIENT, borderRadius: '20px', p: { xs: 2.5, md: 3 }, color: '#fff', mb: 3, boxShadow: '0 8px 32px rgba(219, 39, 119, 0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <GroupsRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#fff' }}>Repeated Customer Report</Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.92)', mt: 0.3, fontWeight: 500 }}>
                Guest visit frequency, spend and loyalty by mobile number
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Button
              variant="contained" startIcon={<DownloadRoundedIcon />} onClick={handleExport}
              disabled={loading || exporting || rows.length === 0}
              sx={{ bgcolor: '#fff', color: BRAND, fontWeight: 700, borderRadius: '12px', px: 2.5, py: 1, textTransform: 'none', '&:hover': { bgcolor: '#fdf2f8' }, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' } }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
            <ReportExportSendButton
              title="Restaurant Repeated Customer Report"
              subtitle={`${printConfig?.name || ''} · Date Range: ${dateFrom} to ${dateTo}`}
              columns={EXPORT_COLUMNS}
              rows={sendRows}
            />
            <Tooltip title="Refresh Data">
              <IconButton onClick={loadData} disabled={loading} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', p: 1.2 }}>
                <RefreshRoundedIcon sx={{ animation: loading ? 'spin 1s linear infinite' : 'none', '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } } }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: '1px solid #FCE7F3', mb: 3 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <TextField fullWidth size="small" type="date" label="From Date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} /></InputAdornment> } }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <TextField fullWidth size="small" type="date" label="To Date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><CalendarMonthRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} /></InputAdornment> } }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 12, md: 6 }}>
            <TextField fullWidth size="small" placeholder="Search by name or mobile number…" value={search} onChange={(e) => setSearch(e.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} /></InputAdornment> } }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }} />
          </Grid>
        </Grid>
      </Box>

      <Grid container spacing={2} sx={{ mb: 3 }}>
        {summaryCards.map((c) => (
          <Grid size={{ xs: 6, sm: 6, md: 3 }} key={c.label}>
            <Box sx={{ p: 2, bgcolor: c.bg, borderRadius: '14px', border: `1px solid ${c.color}33` }}>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>{c.label}</Typography>
              <Typography variant="h6" sx={{ fontWeight: 800, color: c.color, mt: 0.3 }}>{c.value}</Typography>
            </Box>
          </Grid>
        ))}
      </Grid>

      <Box sx={{ bgcolor: '#fff', borderRadius: '16px', border: '1px solid #FCE7F3', overflow: 'hidden' }}>
        {loading ? (
          <Box sx={{ py: 10, textAlign: 'center' }}>
            <CircularProgress size={36} sx={{ color: BRAND }} />
            <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B' }}>Finding repeat guests…</Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 1100 }}>
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#FDF2F8', color: '#9D174D', fontWeight: 700, fontSize: '0.78rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                  <TableCell>Customer Name</TableCell>
                  <TableCell>Mobile No.</TableCell>
                  <TableCell align="center">No. of Visits</TableCell>
                  <TableCell>First Visit</TableCell>
                  <TableCell>Last Visit</TableCell>
                  <TableCell align="center">Total Bills</TableCell>
                  <TableCell align="right">Total Sales</TableCell>
                  <TableCell align="right">Total Discount</TableCell>
                  <TableCell align="right">Avg. Bill Value</TableCell>
                  <TableCell align="center">Visits</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={10} align="center" sx={{ py: 8, color: '#94A3B8' }}>No customers found for the selected period</TableCell></TableRow>
                ) : displayedRows.map((r) => (
                  <TableRow key={r.mobile} hover>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>{r.name}</TableCell>
                    <TableCell sx={{ fontSize: '0.82rem' }}>{r.mobile}</TableCell>
                    <TableCell align="center">
                      <Chip size="small" label={r.visitCount} sx={{ fontWeight: 700, bgcolor: r.visitCount > 1 ? '#FDF2F8' : '#F1F5F9', color: r.visitCount > 1 ? BRAND : '#64748B' }} />
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{fmtDate(r.firstVisit)}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{fmtDate(r.lastVisit)}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.totalBills}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: BRAND }}>{rupee(r.totalSales)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.totalDiscount)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.avgBillValue)}</TableCell>
                    <TableCell align="center">
                      <Tooltip title="Visit history">
                        <IconButton size="small" onClick={() => setDetailCustomer(r)}><VisibilityRoundedIcon fontSize="small" sx={{ color: BRAND }} /></IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {!loading && rows.length > 0 && (
          <TablePagination
            component="div"
            count={rows.length}
            page={page}
            onPageChange={(_, newPage) => setPage(newPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
            rowsPerPageOptions={[10, 25, 50, 100]}
            sx={{ borderTop: '1px solid #FCE7F3' }}
          />
        )}
      </Box>

      <Dialog open={!!detailCustomer} onClose={() => setDetailCustomer(null)} fullWidth maxWidth="md" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <GroupsRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{detailCustomer?.name}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{detailCustomer?.mobile} · Customer Visit Details</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setDetailCustomer(null)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: 2, bgcolor: '#fff' }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', fontWeight: 700, fontSize: '0.78rem' } }}>
                  <TableCell>Visit Date</TableCell>
                  <TableCell>Bill No.</TableCell>
                  <TableCell>Table No.</TableCell>
                  <TableCell>Waiter</TableCell>
                  <TableCell align="right">Bill Amount</TableCell>
                  <TableCell>Payment Mode</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(detailCustomer?.visits || []).length === 0 ? (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4, color: '#94A3B8' }}>No visits recorded</TableCell></TableRow>
                ) : detailCustomer.visits.map((v, idx) => (
                  <TableRow key={idx} hover>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{fmtDate(v.date)}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{v.billNo}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{v.tableNo}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{v.waiter}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 700 }}>{rupee(v.amount)}</TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', textTransform: 'capitalize' }}>{v.paymentMode}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setDetailCustomer(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
