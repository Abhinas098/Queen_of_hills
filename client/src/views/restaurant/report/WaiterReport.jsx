import { useCallback, useEffect, useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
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
import { fetchWaiterReportData } from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';
import useAuth from '../../../hooks/useAuth';

const GRADIENT = 'linear-gradient(135deg, #7C3AED 0%, #5B21B6 100%)';
const BRAND = '#7C3AED';

function rupee(n) {
  return `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const EXPORT_COLUMNS = [
  { key: 'waiterName',         header: 'Waiter Name',       align: 'left',   width: 16 },
  { key: 'totalKot',           header: 'Total KOT',         align: 'center', width: 10 },
  { key: 'totalItems',         header: 'Total Items',       align: 'center', width: 10 },
  { key: 'totalBills',         header: 'Total Bills',       align: 'center', width: 10 },
  { key: 'cancelledKot',       header: 'Cancelled KOT',     align: 'center', width: 10 },
  { key: 'cancelledBills',     header: 'Cancelled Bills',   align: 'center', width: 10 },
  { key: 'discountGiven',      header: 'Discount Given',    align: 'right',  width: 12 },
  { key: 'complimentaryBills', header: 'Complimentary Bills', align: 'center', width: 12 },
  { key: 'grossSale',          header: 'Gross Sale',        align: 'right',  width: 12 },
  { key: 'gst',                header: 'GST',               align: 'right',  width: 10 },
  { key: 'netSale',            header: 'Total Sales (Net)', align: 'right',  width: 12 },
  { key: 'cash',               header: 'Cash',              align: 'right',  width: 10 },
  { key: 'card',               header: 'Card',              align: 'right',  width: 10 },
  { key: 'upi',                header: 'UPI',               align: 'right',  width: 10 },
  { key: 'bankTransfer',       header: 'Bank Transfer',     align: 'right',  width: 10 },
  { key: 'btc',                header: 'BTC',               align: 'right',  width: 10 },
  { key: 'hoAdvance',          header: 'HO Advance',        align: 'right',  width: 10 },
  { key: 'other',              header: 'Other',             align: 'right',  width: 10 },
];

export default function WaiterReport() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const { waiterReportRows: rows, waiterReportLoading: loading } = useSelector((s) => s.restaurant);

  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo]     = useState(todayIso());
  const [search, setSearch]     = useState('');
  const [exporting, setExporting] = useState(false);
  const [detailWaiter, setDetailWaiter] = useState(null);
  const [page, setPage]               = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const loadData = useCallback(() => {
    setPage(0);
    dispatch(fetchWaiterReportData({ dateFrom, dateTo, search }));
  }, [dispatch, dateFrom, dateTo, search]);

  useEffect(() => { loadData(); }, [loadData]);

  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [rows, page, rowsPerPage]
  );

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        totalKot: acc.totalKot + r.totalKot,
        totalItems: acc.totalItems + r.totalItems,
        totalBills: acc.totalBills + r.totalBills,
        cancelledKot: acc.cancelledKot + r.cancelledKot,
        cancelledBills: acc.cancelledBills + r.cancelledBills,
        discountGiven: acc.discountGiven + r.discountGiven,
        complimentaryBills: acc.complimentaryBills + r.complimentaryBills,
        grossSale: acc.grossSale + r.grossSale,
        gst: acc.gst + r.gst,
        netSale: acc.netSale + r.netSale,
        cash: acc.cash + r.cash,
        card: acc.card + r.card,
        upi: acc.upi + r.upi,
        bankTransfer: acc.bankTransfer + r.bankTransfer,
        btc: acc.btc + r.btc,
        hoAdvance: acc.hoAdvance + r.hoAdvance,
        other: acc.other + r.other,
      }),
      { totalKot: 0, totalItems: 0, totalBills: 0, cancelledKot: 0, cancelledBills: 0, discountGiven: 0, complimentaryBills: 0, grossSale: 0, gst: 0, netSale: 0, cash: 0, card: 0, upi: 0, bankTransfer: 0, btc: 0, hoAdvance: 0, other: 0 }
    );
  }, [rows]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `Waiter_Report_${dateFrom}_to_${dateTo}.xlsx`,
        sheetName: 'Waiter Report',
        title: 'Restaurant Waiter Report',
        subtitle: `${printConfig?.name || ''} · Date Range: ${dateFrom} to ${dateTo}`,
        columns: EXPORT_COLUMNS,
        rows,
        totalsRow: { waiterName: 'Total', ...totals },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      <Box sx={{ background: GRADIENT, borderRadius: '20px', p: { xs: 2.5, md: 3 }, color: '#fff', mb: 3, boxShadow: '0 8px 32px rgba(124, 58, 237, 0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <PersonRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#fff' }}>Waiter Report</Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.92)', mt: 0.3, fontWeight: 500 }}>
                KOT, bill, discount, GST, payment-wise and item-wise performance per waiter
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Button
              variant="contained" startIcon={<DownloadRoundedIcon />} onClick={handleExport}
              disabled={loading || exporting || rows.length === 0}
              sx={{ bgcolor: '#fff', color: BRAND, fontWeight: 700, borderRadius: '12px', px: 2.5, py: 1, textTransform: 'none', '&:hover': { bgcolor: '#f5f3ff' }, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' } }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
            <ReportExportSendButton
              title="Restaurant Waiter Report"
              subtitle={`${printConfig?.name || ''} · Date Range: ${dateFrom} to ${dateTo}`}
              columns={EXPORT_COLUMNS}
              rows={rows}
              totalsRow={{ waiterName: 'Total', ...totals }}
            />
            <Tooltip title="Refresh Data">
              <IconButton onClick={loadData} disabled={loading} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', p: 1.2 }}>
                <RefreshRoundedIcon sx={{ animation: loading ? 'spin 1s linear infinite' : 'none', '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } } }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: '1px solid #EDE9FE', mb: 3 }}>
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
            <TextField fullWidth size="small" placeholder="Search waiter name…" value={search} onChange={(e) => setSearch(e.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 18, color: '#94A3B8' }} /></InputAdornment> } }}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }} />
          </Grid>
        </Grid>
      </Box>

      <Box sx={{ bgcolor: '#fff', borderRadius: '16px', border: '1px solid #EDE9FE', overflow: 'hidden' }}>
        {loading ? (
          <Box sx={{ py: 10, textAlign: 'center' }}>
            <CircularProgress size={36} sx={{ color: BRAND }} />
            <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B' }}>Compiling waiter performance…</Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 1500 }}>
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.78rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                  <TableCell>Waiter</TableCell>
                  <TableCell align="center">Total KOT</TableCell>
                  <TableCell align="center">Items</TableCell>
                  <TableCell align="center">Bills</TableCell>
                  <TableCell align="center">Cancelled KOT</TableCell>
                  <TableCell align="center">Cancelled Bills</TableCell>
                  <TableCell align="right">Discount</TableCell>
                  <TableCell align="center">Complimentary</TableCell>
                  <TableCell align="right">Gross Sale</TableCell>
                  <TableCell align="right">GST</TableCell>
                  <TableCell align="right">Net Sale</TableCell>
                  <TableCell align="right">Cash</TableCell>
                  <TableCell align="right">Card</TableCell>
                  <TableCell align="right">UPI</TableCell>
                  <TableCell align="right">Bank</TableCell>
                  <TableCell align="right">BTC</TableCell>
                  <TableCell align="center">Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={17} align="center" sx={{ py: 8, color: '#94A3B8' }}>No waiter activity found for the selected period</TableCell></TableRow>
                ) : displayedRows.map((r) => (
                  <TableRow key={r.waiterName} hover>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{r.waiterName}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.totalKot}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.totalItems}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.totalBills}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem', color: '#DC2626' }}>{r.cancelledKot}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem', color: '#DC2626' }}>{r.cancelledBills}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.discountGiven)}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.complimentaryBills}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.grossSale)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.gst)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: BRAND }}>{rupee(r.netSale)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.cash)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.card)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.upi)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.bankTransfer)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.btc)}</TableCell>
                    <TableCell align="center">
                      <Tooltip title="Item-wise details">
                        <IconButton size="small" onClick={() => setDetailWaiter(r)}><VisibilityRoundedIcon fontSize="small" sx={{ color: BRAND }} /></IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {rows.length > 0 && (
                <TableBody>
                  <TableRow sx={{ bgcolor: '#F5F3FF', borderTop: '2px solid #DDD6FE' }}>
                    <TableCell sx={{ fontWeight: 800, color: BRAND }}>Total ({rows.length})</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800 }}>{totals.totalKot}</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800 }}>{totals.totalItems}</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800 }}>{totals.totalBills}</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800, color: '#DC2626' }}>{totals.cancelledKot}</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800, color: '#DC2626' }}>{totals.cancelledBills}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.discountGiven)}</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800 }}>{totals.complimentaryBills}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.grossSale)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.gst)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 900, color: BRAND }}>{rupee(totals.netSale)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.cash)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.card)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.upi)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.bankTransfer)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.btc)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              )}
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
            sx={{ borderTop: '1px solid #EDE9FE' }}
          />
        )}
      </Box>

      <Dialog open={!!detailWaiter} onClose={() => setDetailWaiter(null)} fullWidth maxWidth="md" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <PersonRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{detailWaiter?.waiterName}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{dateFrom} to {dateTo} · Item-wise Sale Breakdown</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setDetailWaiter(null)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mb: 2 }} useFlexGap>
            <Chip size="small" label={`Total Net Sales: ${rupee(detailWaiter?.netSale)}`} sx={{ fontWeight: 700, bgcolor: '#F5F3FF', color: BRAND }} />
            <Chip size="small" label={`Total Collection: ${rupee((detailWaiter?.cash || 0) + (detailWaiter?.card || 0) + (detailWaiter?.upi || 0) + (detailWaiter?.bankTransfer || 0) + (detailWaiter?.btc || 0) + (detailWaiter?.hoAdvance || 0) + (detailWaiter?.other || 0))}`} sx={{ fontWeight: 700, bgcolor: '#F0FDF4', color: '#16A34A' }} />
          </Stack>
          <TableContainer sx={{ border: '1px solid #E2E8F0', borderRadius: 2, bgcolor: '#fff' }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', fontWeight: 700, fontSize: '0.78rem' } }}>
                  <TableCell>Item Name</TableCell>
                  <TableCell align="center">Qty</TableCell>
                  <TableCell align="right">Rate</TableCell>
                  <TableCell align="right">Gross Amount</TableCell>
                  <TableCell align="right">Discount</TableCell>
                  <TableCell align="right">Net Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(detailWaiter?.itemWise || []).length === 0 ? (
                  <TableRow><TableCell colSpan={6} align="center" sx={{ py: 4, color: '#94A3B8' }}>No items sold</TableCell></TableRow>
                ) : detailWaiter.itemWise.map((i) => (
                  <TableRow key={i.name} hover>
                    <TableCell sx={{ fontSize: '0.8rem' }}>{i.name}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{i.qty}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(i.rate)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(i.gross)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(i.discount)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 700 }}>{rupee(i.net)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setDetailWaiter(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
