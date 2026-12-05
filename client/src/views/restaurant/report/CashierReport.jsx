import { useCallback, useEffect, useMemo, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PointOfSaleRoundedIcon from '@mui/icons-material/PointOfSaleRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import WalletRoundedIcon from '@mui/icons-material/WalletRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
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
import {
  fetchCashierReportData,
  fetchCashierCashRecordData,
  saveCashierCashRecordThunk,
  addCashierPaidOutThunk
} from '../../../store/slices/restaurant';
import { exportReportToExcel } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';
import useAuth from '../../../hooks/useAuth';

const GRADIENT = 'linear-gradient(135deg, #059669 0%, #047857 100%)';
const BRAND = '#059669';

function rupee(n) {
  if (n === null || n === undefined) return '—';
  return `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const EXPORT_COLUMNS = [
  { key: 'cashierName',       header: 'Cashier',           align: 'left',   width: 16 },
  { key: 'totalBills',        header: 'Total Bills',       align: 'center', width: 10 },
  { key: 'cancelledBills',    header: 'Cancelled Bills',   align: 'center', width: 10 },
  { key: 'discountGiven',     header: 'Discount Given',    align: 'right',  width: 12 },
  { key: 'complimentaryBills',header: 'Complimentary Bills', align: 'center', width: 12 },
  { key: 'grossSale',         header: 'Gross Sale',        align: 'right',  width: 12 },
  { key: 'gst',               header: 'GST',               align: 'right',  width: 10 },
  { key: 'netSale',           header: 'Net Sale',          align: 'right',  width: 12 },
  { key: 'cash',              header: 'Cash',              align: 'right',  width: 10 },
  { key: 'card',              header: 'Card',              align: 'right',  width: 10 },
  { key: 'upi',               header: 'UPI',               align: 'right',  width: 10 },
  { key: 'bankTransfer',      header: 'Bank Transfer',     align: 'right',  width: 10 },
  { key: 'btc',               header: 'BTC',               align: 'right',  width: 10 },
  { key: 'hoAdvance',         header: 'HO Advance',        align: 'right',  width: 10 },
  { key: 'other',             header: 'Other',             align: 'right',  width: 10 },
  { key: 'refund',            header: 'Refund',            align: 'right',  width: 10 },
  { key: 'openingCash',       header: 'Opening Cash',      align: 'right',  width: 10 },
  { key: 'cashPaidOut',       header: 'Cash Paid Out',     align: 'right',  width: 10 },
  { key: 'expectedCash',      header: 'Expected Cash',     align: 'right',  width: 12 },
  { key: 'actualCash',        header: 'Actual Cash',       align: 'right',  width: 12 },
  { key: 'cashShortExcess',   header: 'Cash Short/Excess', align: 'right',  width: 12 },
];

export default function CashierReport() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { user, printConfig } = useAuth();
  const { cashierReportRows: rows, cashierReportLoading: loading, cashierCashRecord, cashierCashRecordLoading } = useSelector((s) => s.restaurant);

  const [dateFrom, setDateFrom] = useState(todayIso());
  const [dateTo, setDateTo]     = useState(todayIso());
  const [exporting, setExporting] = useState(false);
  const [page, setPage]               = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  // Cash-drawer entry dialog — a real Opening Cash / Cash Paid Out / Actual Cash record per
  // (cashier, single business date). No shift system exists elsewhere in this app (agent.md §8 —
  // this dialog is what makes those Cashier Report columns real instead of fabricated zeros).
  const [cashDialogRow, setCashDialogRow] = useState(null);
  const [cashDate, setCashDate] = useState(todayIso());
  const [openingCashInput, setOpeningCashInput] = useState('');
  const [actualCashInput, setActualCashInput] = useState('');
  const [paidOutAmount, setPaidOutAmount] = useState('');
  const [paidOutReason, setPaidOutReason] = useState('');
  const [savingCash, setSavingCash] = useState(false);

  const [drillDown, setDrillDown] = useState({ open: false, cashierName: '', pmLabel: '', bills: [] });
  const openDrill = (r, field, label) => {
    const bills = (r.bills || []).filter((b) => b.pmField === field);
    setDrillDown({ open: true, cashierName: r.cashierName, pmLabel: label, bills });
  };
  const TYPE_LABEL = { restaurant: 'Restaurant', hotel: 'Hotel', walkin: 'Other Services' };

  const loadData = useCallback(() => {
    setPage(0);
    dispatch(fetchCashierReportData({ dateFrom, dateTo }));
  }, [dispatch, dateFrom, dateTo]);

  useEffect(() => { loadData(); }, [loadData]);

  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? rows : rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [rows, page, rowsPerPage]
  );

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        totalBills: acc.totalBills + r.totalBills,
        cancelledBills: acc.cancelledBills + r.cancelledBills,
        discountGiven: acc.discountGiven + r.discountGiven,
        complimentaryBills: acc.complimentaryBills + r.complimentaryBills,
        grossSale: acc.grossSale + r.grossSale,
        gst: acc.gst + r.gst,
        netSale: acc.netSale + r.netSale,
        refund: acc.refund + (r.refund || 0),
        cash: acc.cash + r.cash,
        card: acc.card + r.card,
        upi: acc.upi + r.upi,
        bankTransfer: acc.bankTransfer + r.bankTransfer,
        btc: acc.btc + r.btc,
        hoAdvance: acc.hoAdvance + r.hoAdvance,
        other: acc.other + r.other,
        openingCash: acc.openingCash + (r.openingCash || 0),
        cashPaidOut: acc.cashPaidOut + (r.cashPaidOut || 0),
        expectedCash: acc.expectedCash + (r.expectedCash || 0),
      }),
      { totalBills: 0, cancelledBills: 0, discountGiven: 0, complimentaryBills: 0, grossSale: 0, gst: 0, netSale: 0, refund: 0, cash: 0, card: 0, upi: 0, bankTransfer: 0, btc: 0, hoAdvance: 0, other: 0, openingCash: 0, cashPaidOut: 0, expectedCash: 0 }
    );
  }, [rows]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `Cashier_Report_${dateFrom}_to_${dateTo}.xlsx`,
        sheetName: 'Cashier Report',
        title: 'Restaurant Cashier Report',
        subtitle: `${printConfig?.name || ''} · Date Range: ${dateFrom} to ${dateTo}`,
        columns: EXPORT_COLUMNS,
        rows,
        totalsRow: { cashierName: 'Total', ...totals, actualCash: '', cashShortExcess: '' },
      });
    } finally {
      setExporting(false);
    }
  };

  const openCashDialog = (row) => {
    setCashDialogRow(row);
    setCashDate(dateTo || todayIso());
    setOpeningCashInput('');
    setActualCashInput('');
    setPaidOutAmount('');
    setPaidOutReason('');
    dispatch(fetchCashierCashRecordData({ businessDate: dateTo || todayIso(), cashier: row.cashierId || user?._id }));
  };

  useEffect(() => {
    if (!cashDialogRow) return;
    dispatch(fetchCashierCashRecordData({ businessDate: cashDate, cashier: cashDialogRow.cashierId || user?._id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cashDate]);

  useEffect(() => {
    setOpeningCashInput(cashierCashRecord?.openingCash !== undefined ? String(cashierCashRecord.openingCash ?? '') : '');
    setActualCashInput(cashierCashRecord?.actualCash !== null && cashierCashRecord?.actualCash !== undefined ? String(cashierCashRecord.actualCash) : '');
  }, [cashierCashRecord]);

  const handleSaveOpeningOrActual = async () => {
    if (!cashDialogRow) return;
    setSavingCash(true);
    try {
      await dispatch(saveCashierCashRecordThunk({
        businessDate: cashDate,
        cashier: cashDialogRow.cashierId || user?._id,
        openingCash: openingCashInput === '' ? undefined : Number(openingCashInput),
        actualCash: actualCashInput === '' ? undefined : Number(actualCashInput),
      })).unwrap();
      loadData();
    } finally {
      setSavingCash(false);
    }
  };

  const handleAddPaidOut = async () => {
    if (!cashDialogRow || !paidOutAmount || Number(paidOutAmount) <= 0) return;
    setSavingCash(true);
    try {
      await dispatch(addCashierPaidOutThunk({
        businessDate: cashDate,
        cashier: cashDialogRow.cashierId || user?._id,
        amount: Number(paidOutAmount),
        reason: paidOutReason,
      })).unwrap();
      setPaidOutAmount('');
      setPaidOutReason('');
      loadData();
    } finally {
      setSavingCash(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%' }}>
      <Box sx={{ background: GRADIENT, borderRadius: '20px', p: { xs: 2.5, md: 3 }, color: '#fff', mb: 3, boxShadow: '0 8px 32px rgba(5, 150, 105, 0.25)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <PointOfSaleRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#fff' }}>Cashier Report</Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.92)', mt: 0.3, fontWeight: 500 }}>
                Sales, GST, payment-wise collection and cash-drawer reconciliation per cashier
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Button
              variant="contained" startIcon={<DownloadRoundedIcon />} onClick={handleExport}
              disabled={loading || exporting || rows.length === 0}
              sx={{ bgcolor: '#fff', color: BRAND, fontWeight: 700, borderRadius: '12px', px: 2.5, py: 1, textTransform: 'none', '&:hover': { bgcolor: '#ecfdf5' }, '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' } }}
            >
              {exporting ? 'Exporting…' : 'Export Excel'}
            </Button>
            <ReportExportSendButton
              title="Restaurant Cashier Report"
              subtitle={`${printConfig?.name || ''} · Date Range: ${dateFrom} to ${dateTo}`}
              columns={EXPORT_COLUMNS}
              rows={rows}
              totalsRow={{ cashierName: 'Total', ...totals, actualCash: '', cashShortExcess: '' }}
            />
            <Tooltip title="Refresh Data">
              <IconButton onClick={loadData} disabled={loading} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', p: 1.2 }}>
                <RefreshRoundedIcon sx={{ animation: loading ? 'spin 1s linear infinite' : 'none', '@keyframes spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } } }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ p: 2.5, bgcolor: '#fff', borderRadius: '16px', border: '1px solid #D1FAE5', mb: 3 }}>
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
            <Typography variant="caption" sx={{ color: '#64748B' }}>
              Cash-drawer figures (Opening/Actual Cash) reflect only what has been entered via "Cash Register" below — they are blank, not ₹0, until a real entry is saved for that day.
            </Typography>
          </Grid>
        </Grid>
      </Box>

      <Box sx={{ bgcolor: '#fff', borderRadius: '16px', border: '1px solid #D1FAE5', overflow: 'hidden' }}>
        {loading ? (
          <Box sx={{ py: 10, textAlign: 'center' }}>
            <CircularProgress size={36} sx={{ color: BRAND }} />
            <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B' }}>Compiling cashier collections…</Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 1700 }}>
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#F0FDF4', color: '#065F46', fontWeight: 700, fontSize: '0.78rem', py: 1.5, whiteSpace: 'nowrap' } }}>
                  <TableCell>Cashier</TableCell>
                  <TableCell align="center">Bills</TableCell>
                  <TableCell align="center">Cancelled</TableCell>
                  <TableCell align="right">Discount</TableCell>
                  <TableCell align="center">Complimentary</TableCell>
                  <TableCell align="right">Gross Sale</TableCell>
                  <TableCell align="right">GST</TableCell>
                  <TableCell align="right">Net Sale</TableCell>
                  <TableCell align="right">Cash</TableCell>
                  <TableCell align="right">Card</TableCell>
                  <TableCell align="right">UPI</TableCell>
                  <TableCell align="right">Bank</TableCell>
                  <TableCell align="right">Refund</TableCell>
                  <TableCell align="right">Opening Cash</TableCell>
                  <TableCell align="right">Paid Out</TableCell>
                  <TableCell align="right">Expected Cash</TableCell>
                  <TableCell align="right">Actual Cash</TableCell>
                  <TableCell align="right">Short/Excess</TableCell>
                  <TableCell align="center">Cash Register</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={19} align="center" sx={{ py: 8, color: '#94A3B8' }}>No cashier activity found for the selected period</TableCell></TableRow>
                ) : displayedRows.map((r) => (
                  <TableRow key={r.cashierId || 'unassigned'} hover
                    sx={r.cashierId === 'hotel-advances' ? { bgcolor: '#FFFBEB', borderTop: '2px solid #FDE68A', borderBottom: '2px solid #FDE68A' } : undefined}>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem', whiteSpace: 'nowrap', color: r.cashierId === 'hotel-advances' ? '#92400E' : 'inherit' }}>{r.cashierName}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.totalBills}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem', color: '#DC2626' }}>{r.cancelledBills}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.discountGiven)}</TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.8rem' }}>{r.complimentaryBills}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.grossSale)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.gst)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: BRAND }}>{rupee(r.netSale)}</TableCell>
                    {[['cash','Cash'],['card','Card'],['upi','UPI'],['bankTransfer','Bank Transfer']].map(([field, label]) => (
                      <TableCell key={field} align="right" sx={{ fontSize: '0.8rem' }}>
                        {r[field] > 0
                          ? <Box component="span" onClick={() => openDrill(r, field, label)} sx={{ cursor: 'pointer', color: BRAND, fontWeight: 600, '&:hover': { textDecoration: 'underline' } }}>{rupee(r[field])}</Box>
                          : rupee(r[field])}
                      </TableCell>
                    ))}
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.refund)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.openingCash)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.cashPaidOut)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 700 }}>{rupee(r.expectedCash)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem' }}>{rupee(r.actualCash)}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 700, color: r.cashShortExcess == null ? 'inherit' : (r.cashShortExcess < 0 ? '#DC2626' : '#16A34A') }}>
                      {r.cashShortExcess == null ? '—' : rupee(r.cashShortExcess)}
                    </TableCell>
                    <TableCell align="center">
                      {r.cashierId !== 'hotel-advances' && (
                        <Tooltip title="Enter Opening / Actual Cash & Paid Out">
                          <IconButton size="small" onClick={() => openCashDialog(r)}><WalletRoundedIcon fontSize="small" sx={{ color: BRAND }} /></IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              {rows.length > 0 && (
                <TableBody>
                  <TableRow sx={{ bgcolor: '#ECFDF5', borderTop: '2px solid #A7F3D0' }}>
                    <TableCell sx={{ fontWeight: 800, color: BRAND }}>Total ({rows.length})</TableCell>
                    <TableCell align="center" sx={{ fontWeight: 800 }}>{totals.totalBills}</TableCell>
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
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.refund)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.openingCash)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.cashPaidOut)}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800 }}>{rupee(totals.expectedCash)}</TableCell>
                    <TableCell align="right" />
                    <TableCell align="right" />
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
            sx={{ borderTop: '1px solid #D1FAE5' }}
          />
        )}
      </Box>

      <Dialog open={!!cashDialogRow} onClose={() => setCashDialogRow(null)} fullWidth maxWidth="sm" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <WalletRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Cash Register</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{cashDialogRow?.cashierName}</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setCashDialogRow(null)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Business Date *</Typography>
              <TextField fullWidth size="small" type="date" value={cashDate} onChange={(e) => setCashDate(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>

            {cashierCashRecordLoading ? (
              <Box sx={{ py: 3, textAlign: 'center' }}><CircularProgress size={26} sx={{ color: BRAND }} /></Box>
            ) : (
              <>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 6 }}>
                    <Stack spacing={0.75}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Opening Cash</Typography>
                      <TextField fullWidth size="small" type="number" value={openingCashInput} onChange={(e) => setOpeningCashInput(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6 }}>
                    <Stack spacing={0.75}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Actual (Closing) Cash</Typography>
                      <TextField fullWidth size="small" type="number" value={actualCashInput} onChange={(e) => setActualCashInput(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                </Grid>
                <Button variant="contained" size="small" onClick={handleSaveOpeningOrActual} disabled={savingCash}
                  sx={{ alignSelf: 'flex-start', borderRadius: 2, background: GRADIENT, textTransform: 'none' }}>
                  Save Opening / Actual Cash
                </Button>

                <Divider />

                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Cash Paid Out</Typography>
                <Grid container spacing={2} alignItems="flex-end">
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Stack spacing={0.75}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Amount</Typography>
                      <TextField fullWidth size="small" type="number" value={paidOutAmount} onChange={(e) => setPaidOutAmount(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 9, sm: 6 }}>
                    <Stack spacing={0.75}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason</Typography>
                      <TextField fullWidth size="small" value={paidOutReason} onChange={(e) => setPaidOutReason(e.target.value)}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 3, sm: 2 }}>
                    <IconButton onClick={handleAddPaidOut} disabled={savingCash || !paidOutAmount} sx={{ bgcolor: BRAND, color: '#fff', '&:hover': { bgcolor: '#047857' } }}>
                      <AddRoundedIcon />
                    </IconButton>
                  </Grid>
                </Grid>

                <List dense sx={{ bgcolor: '#fff', borderRadius: 2, border: '1px solid #E2E8F0' }}>
                  {(cashierCashRecord?.cashPaidOutEntries || []).length === 0 ? (
                    <ListItem><ListItemText primary="No paid-out entries for this date" primaryTypographyProps={{ variant: 'caption', color: 'text.secondary' }} /></ListItem>
                  ) : cashierCashRecord.cashPaidOutEntries.map((e, idx) => (
                    <ListItem key={idx} divider={idx < cashierCashRecord.cashPaidOutEntries.length - 1}>
                      <ListItemText primary={`${rupee(e.amount)} — ${e.reason || 'No reason given'}`}
                        secondary={e.at ? new Date(e.at).toLocaleString('en-IN') : ''} />
                    </ListItem>
                  ))}
                </List>
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setCashDialogRow(null)}>Close</Button>
        </DialogActions>
      </Dialog>
      {/* Bill drill-down popup */}
      <Dialog open={drillDown.open} onClose={() => setDrillDown((p) => ({ ...p, open: false }))} fullWidth maxWidth="sm" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>{drillDown.pmLabel} — {drillDown.cashierName}</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Individual bills · {dateFrom}{dateFrom !== dateTo ? ` to ${dateTo}` : ''}</Typography>
              </Box>
              <IconButton size="small" onClick={() => setDrillDown((p) => ({ ...p, open: false }))}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: 0, bgcolor: 'grey.50' }}>
          {drillDown.bills.length === 0 ? (
            <Box sx={{ py: 6, textAlign: 'center' }}><Typography variant="body2" sx={{ color: 'text.secondary' }}>No bills found.</Typography></Box>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#F0FDF4', color: '#065F46', fontWeight: 700, fontSize: '0.75rem' } }}>
                  <TableCell>Bill No</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Guest / Table</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {drillDown.bills.map((b, i) => (
                  <TableRow key={i} hover>
                    <TableCell sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{b.billNo}</TableCell>
                    <TableCell sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>{TYPE_LABEL[b.type] || b.type}</TableCell>
                    <TableCell sx={{ fontSize: '0.78rem' }}>{b.label}</TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.8rem', fontWeight: 700 }}>{rupee(b.amount)}</TableCell>
                  </TableRow>
                ))}
                <TableRow sx={{ bgcolor: '#ECFDF5' }}>
                  <TableCell colSpan={3} sx={{ fontWeight: 800, fontSize: '0.8rem', color: BRAND }}>Total ({drillDown.bills.length} bills)</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 900, fontSize: '0.82rem', color: BRAND }}>{rupee(drillDown.bills.reduce((s, b) => s + b.amount, 0))}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" sx={{ borderRadius: 2 }} onClick={() => setDrillDown((p) => ({ ...p, open: false }))}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
