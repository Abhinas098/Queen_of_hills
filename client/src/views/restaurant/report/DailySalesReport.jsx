import { useCallback, useEffect, useMemo, useState } from 'react';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LiquorRoundedIcon from '@mui/icons-material/LiquorRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
import EmailRoundedIcon from '@mui/icons-material/EmailRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import TrendingDownRoundedIcon from '@mui/icons-material/TrendingDownRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { fetchDailySalesReport, sendDailySalesWhatsapp, sendDailySalesEmail, fetchWhatsappRecipients, addWhatsappRecipient, toggleWhatsappRecipient, deleteWhatsappRecipient, fetchWhatsappAutoConfig, updateWhatsappAutoConfig } from '../../../api/restaurant';
import { exportReportToExcel, printReport } from '../../../utils/reportExport';
import { printDailySalesReport, withAbsoluteLogo } from '../tables/utils';
import useAuth from '../../../hooks/useAuth';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

function fmtDate(d) {
  if (!d) return '—';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function rupee(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

const EXPORT_COLUMNS = [
  { key: 'date',         header: 'Date',          align: 'left',   width: 14 },
  { key: 'foodSale',     header: 'Food Sale',     align: 'right',  width: 14 },
  { key: 'beverageSale', header: 'Beverage Sale', align: 'right',  width: 14 },
  { key: 'liquorSale',   header: 'Liquor Sale',   align: 'right',  width: 14 },
  { key: 'netSale',      header: 'Net Sale',      align: 'right',  width: 14 },
  { key: 'tax',          header: 'Tax',           align: 'right',  width: 12 },
  { key: 'grossSale',    header: 'Gross Sale',    align: 'right',  width: 14 },
  { key: 'cash',         header: 'Cash',          align: 'right',  width: 12 },
  { key: 'card',         header: 'Card',          align: 'right',  width: 12 },
  { key: 'upi',          header: 'UPI',           align: 'right',  width: 12 },
  { key: 'btc',          header: 'BTC',           align: 'right',  width: 12 },
  { key: 'apc',          header: 'APC',           align: 'right',  width: 12 },
  { key: 'pax',          header: 'Pax',           align: 'center', width: 8  },
];

function todayIso() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default function DailySalesReport() {
  const { printConfig } = useAuth();
  const whatsappEnabled = printConfig?.whatsappReportEnabled === true;
  const emailEnabled    = printConfig?.emailReportEnabled    === true;
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [rows, setRows]           = useState([]);
  const [mtd, setMtd]             = useState(0);
  const [mtdPrevMonth, setMtdPrevMonth] = useState(0);
  const [apd, setApd]             = useState(0);
  const [loading, setLoading]     = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dateFrom, setDateFrom]   = useState(todayIso());
  const [dateTo, setDateTo]       = useState(todayIso());

  // Export / Send dialog state
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportFormat, setExportFormat]         = useState('pdf');
  const [sendWa, setSendWa]                     = useState(true);
  const [waSending, setWaSending]               = useState(false);
  const [waSnackbar, setWaSnackbar]             = useState({ open: false, severity: 'success', msg: '' });

  // Recipient management state
  const [recipients, setRecipients]         = useState([]);
  const [recipLoading, setRecipLoading]     = useState(false);
  const [addName, setAddName]               = useState('');
  const [addPhone, setAddPhone]             = useState('');
  const [addEmail, setAddEmail]             = useState('');
  const [addOpen, setAddOpen]               = useState(false);
  const [addSaving, setAddSaving]           = useState(false);

  // Email send state
  const [sendEmail, setSendEmail]           = useState(false);
  const [emailSending, setEmailSending]     = useState(false);

  // Auto-send config state
  const [autoSendPdfEnabled, setAutoSendPdfEnabled]     = useState(false);
  const [autoSendPdfTime, setAutoSendPdfTime]           = useState('22:00');
  const [autoSendExcelEnabled, setAutoSendExcelEnabled] = useState(false);
  const [autoSendExcelTime, setAutoSendExcelTime]       = useState('22:30');
  const [autoSaving, setAutoSaving]         = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchDailySalesReport({ dateFrom, dateTo });
      setRows(result?.rows || []);
      setMtd(result?.mtd || 0);
      setMtdPrevMonth(result?.mtdPrevMonth || 0);
      setApd(result?.apd || 0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    const sums = rows.reduce(
      (acc, r) => ({
        foodSale:     acc.foodSale     + (Number(r.foodSale)     || 0),
        beverageSale: acc.beverageSale + (Number(r.beverageSale) || 0),
        liquorSale:   acc.liquorSale   + (Number(r.liquorSale)   || 0),
        netSale:      acc.netSale      + (Number(r.netSale)      || 0),
        tax:          acc.tax          + (Number(r.tax)          || 0),
        grossSale:    acc.grossSale    + (Number(r.grossSale)    || 0),
        cash:         acc.cash         + (Number(r.cash)         || 0),
        card:         acc.card         + (Number(r.card)         || 0),
        upi:          acc.upi          + (Number(r.upi)          || 0),
        btc:          acc.btc          + (Number(r.btc)          || 0),
        pax:          acc.pax          + (Number(r.pax)          || 0),
      }),
      { foodSale: 0, beverageSale: 0, liquorSale: 0, netSale: 0, tax: 0, grossSale: 0, cash: 0, card: 0, upi: 0, btc: 0, pax: 0 }
    );
    const apc = sums.pax > 0 ? Math.round((sums.grossSale / sums.pax) * 100) / 100 : 0;
    return { ...sums, apc };
  }, [rows]);

  // MTD vs MTD (Last Month) trend arrow (2026-11-18) — up/green when this month's MTD is higher
  // than last month's same-date MTD, down/red when lower; null (no arrow) when exactly equal.
  const mtdTrend = useMemo(() => {
    if (mtd === mtdPrevMonth) return null;
    const isUp = mtd > mtdPrevMonth;
    const pct  = mtdPrevMonth > 0 ? Math.abs(((mtd - mtdPrevMonth) / mtdPrevMonth) * 100) : 0;
    return { isUp, pct };
  }, [mtd, mtdPrevMonth]);

  const quickPresets = [
    {
      label: 'Today',
      fn: () => {
        const d = todayIso();
        setDateFrom(d);
        setDateTo(d);
      },
    },
    {
      label: 'Yesterday',
      fn: () => {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        const ds = d.toISOString().slice(0, 10);
        setDateFrom(ds);
        setDateTo(ds);
      },
    },
    {
      label: 'This Month',
      fn: () => {
        const d = new Date();
        d.setDate(1);
        setDateFrom(d.toISOString().slice(0, 10));
        setDateTo(todayIso());
      },
    },
    {
      label: 'Last 30 Days',
      fn: () => {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        setDateFrom(d.toISOString().slice(0, 10));
        setDateTo(todayIso());
      },
    },
  ];

  const handleExport = async () => {
    setExporting(true);
    try {
      const exportRows = rows.map((r) => ({
        date: fmtDate(r.date),
        foodSale: Number(r.foodSale) || 0,
        beverageSale: Number(r.beverageSale) || 0,
        liquorSale: Number(r.liquorSale) || 0,
        netSale: Number(r.netSale) || 0,
        tax: Number(r.tax) || 0,
        grossSale: Number(r.grossSale) || 0,
        cash: Number(r.cash) || 0,
        card: Number(r.card) || 0,
        upi: Number(r.upi) || 0,
        btc: Number(r.btc) || 0,
        apc: Number(r.apc) || 0,
        pax: r.pax,
      }));

      await exportReportToExcel({
        fileName: `Daily_Sales_Report_${dateFrom}_to_${dateTo}.xlsx`,
        sheetName: 'Daily Sales',
        title: 'Daily Sales & Revenue Report',
        subtitle: `Date Range: ${fmtDate(dateFrom)} to ${fmtDate(dateTo)} · MTD: ${rupee(mtd)} · APD: ${rupee(apd)}`,
        columns: EXPORT_COLUMNS,
        rows: exportRows,
        totalsRow: {
          date: 'Total',
          foodSale: totals.foodSale,
          beverageSale: totals.beverageSale,
          liquorSale: totals.liquorSale,
          netSale: totals.netSale,
          tax: totals.tax,
          grossSale: totals.grossSale,
          cash: totals.cash,
          card: totals.card,
          upi: totals.upi,
          btc: totals.btc,
          apc: totals.apc,
          pax: totals.pax,
        },
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePrintThermal = () => {
    printDailySalesReport({
      dateRangeLabel: `${fmtDate(dateFrom)} to ${fmtDate(dateTo)}`,
      rows: rows.map((r) => ({ ...r, dateLabel: fmtDate(r.date) })),
      totals,
      mtd,
      apd,
      restaurant: withAbsoluteLogo(printConfig),
    });
  };

  const handleExportPdf = () => {
    const printRows = rows.map((r) => [
      fmtDate(r.date),
      rupee(r.foodSale),
      rupee(r.beverageSale),
      rupee(r.liquorSale),
      rupee(r.netSale),
      rupee(r.tax),
      rupee(r.grossSale),
      rupee(r.cash),
      rupee(r.card),
      rupee(r.upi),
      rupee(r.btc),
      rupee(r.apc),
      r.pax,
    ]);
    const totalsRow = [
      `Total (${rows.length} Days)`,
      rupee(totals.foodSale),
      rupee(totals.beverageSale),
      rupee(totals.liquorSale),
      rupee(totals.netSale),
      rupee(totals.tax),
      rupee(totals.grossSale),
      rupee(totals.cash),
      rupee(totals.card),
      rupee(totals.upi),
      rupee(totals.btc),
      rupee(totals.apc),
      totals.pax,
    ];
    printReport({
      title: 'Daily Sales Report',
      subtitle: `${fmtDate(dateFrom)} to ${fmtDate(dateTo)} · MTD: ${rupee(mtd)} · APD: ${rupee(apd)}`,
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: printRows,
      totalsRow,
      orientation: 'landscape',
      accent: '#DE5A3D',
    });
  };

  const handleExportAndSend = async () => {
    setExportDialogOpen(false);
    if (exportFormat === 'excel') handleExport();
    if (exportFormat === 'pdf')   handleExportPdf();

    // Day-wise breakdown (2026-11-17) — send the same per-day rows the on-screen table already
    // has in state; the summary `totals` alone previously left the WhatsApp/email PDF/Excel with
    // no day-by-day bifurcation. No change to how `rows`/`totals` are fetched or computed.
    const sendRows = rows.map((r) => ({
      date: r.date,
      foodSale: Number(r.foodSale) || 0,
      beverageSale: Number(r.beverageSale) || 0,
      liquorSale: Number(r.liquorSale) || 0,
      netSale: Number(r.netSale) || 0,
      tax: Number(r.tax) || 0,
      grossSale: Number(r.grossSale) || 0,
      cash: Number(r.cash) || 0,
      card: Number(r.card) || 0,
      upi: Number(r.upi) || 0,
      btc: Number(r.btc) || 0,
      apc: Number(r.apc) || 0,
      pax: Number(r.pax) || 0,
    }));

    if (sendWa) {
      setWaSending(true);
      try {
        await sendDailySalesWhatsapp({ dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd, rowCount: rows.length, rows: sendRows, format: exportFormat });
        setWaSnackbar({ open: true, severity: 'success', msg: 'Report sent via WhatsApp!' });
      } catch {
        setWaSnackbar({ open: true, severity: 'error', msg: 'WhatsApp send failed. Check connection.' });
      } finally {
        setWaSending(false);
      }
    }

    if (sendEmail) {
      setEmailSending(true);
      try {
        await sendDailySalesEmail({ dateFrom, dateTo, totals, mtd, mtdPrevMonth, apd, rowCount: rows.length, rows: sendRows, format: exportFormat });
        setWaSnackbar({ open: true, severity: 'success', msg: 'Report sent via Email!' });
      } catch {
        setWaSnackbar({ open: true, severity: 'error', msg: 'Email send failed. Check SMTP settings.' });
      } finally {
        setEmailSending(false);
      }
    }
  };

  const loadRecipients = async () => {
    setRecipLoading(true);
    try {
      const [recips, autoConfig] = await Promise.all([fetchWhatsappRecipients(), fetchWhatsappAutoConfig()]);
      setRecipients(recips);
      setAutoSendPdfEnabled(autoConfig.autoSendPdf?.enabled ?? false);
      setAutoSendPdfTime(autoConfig.autoSendPdf?.time ?? '22:00');
      setAutoSendExcelEnabled(autoConfig.autoSendExcel?.enabled ?? false);
      setAutoSendExcelTime(autoConfig.autoSendExcel?.time ?? '22:30');
    } catch { /* ignore */ }
    finally { setRecipLoading(false); }
  };

  const handleSaveAutoConfig = async () => {
    setAutoSaving(true);
    try {
      await updateWhatsappAutoConfig({
        autoSendPdf:   { enabled: autoSendPdfEnabled, time: autoSendPdfTime },
        autoSendExcel: { enabled: autoSendExcelEnabled, time: autoSendExcelTime },
      });
      setWaSnackbar({ open: true, severity: 'success', msg: 'Auto-send settings saved' });
    } catch {
      setWaSnackbar({ open: true, severity: 'error', msg: 'Failed to save auto-send settings' });
    } finally {
      setAutoSaving(false);
    }
  };

  const handleOpenExportDialog = () => {
    setExportDialogOpen(true);
    loadRecipients();
  };

  const handleAddRecipient = async () => {
    if (!addName.trim() || !addPhone.trim()) return;
    setAddSaving(true);
    try {
      const updated = await addWhatsappRecipient({ name: addName.trim(), phone: addPhone.trim(), email: addEmail.trim() });
      setRecipients(updated);
      setAddName('');
      setAddPhone('');
      setAddEmail('');
      setAddOpen(false);
    } catch {
      setWaSnackbar({ open: true, severity: 'error', msg: 'Failed to add recipient' });
    } finally {
      setAddSaving(false);
    }
  };

  const handleToggleRecipient = async (id, current) => {
    try {
      const updated = await toggleWhatsappRecipient(id, !current);
      setRecipients(updated);
    } catch {
      setWaSnackbar({ open: true, severity: 'error', msg: 'Failed to update recipient' });
    }
  };

  const handleDeleteRecipient = async (id) => {
    try {
      const updated = await deleteWhatsappRecipient(id);
      setRecipients(updated);
    } catch {
      setWaSnackbar({ open: true, severity: 'error', msg: 'Failed to remove recipient' });
    }
  };

  const topMetricCards = [
    {
      label: 'Food Sale',
      value: rupee(totals.foodSale),
      icon: <RestaurantRoundedIcon sx={{ fontSize: 22, color: '#16A34A' }} />,
      bg: '#F0FDF4',
      border: '#BBF7D0',
    },
    {
      label: 'Beverage Sale',
      value: rupee(totals.beverageSale),
      icon: <LocalBarRoundedIcon sx={{ fontSize: 22, color: '#0891B2' }} />,
      bg: '#ECFEFF',
      border: '#A5F3FC',
    },
    {
      label: 'Liquor Sale',
      value: rupee(totals.liquorSale),
      icon: <LiquorRoundedIcon sx={{ fontSize: 22, color: '#9333EA' }} />,
      bg: '#FAF5FF',
      border: '#E9D5FF',
    },
    {
      label: 'Net Sale',
      value: rupee(totals.netSale),
      icon: <TrendingUpRoundedIcon sx={{ fontSize: 22, color: '#2563EB' }} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      label: 'GST Tax',
      value: rupee(totals.tax),
      icon: <ReceiptLongRoundedIcon sx={{ fontSize: 22, color: '#D97706' }} />,
      bg: '#FFFBEB',
      border: '#FDE68A',
    },
    {
      label: 'Gross Revenue',
      value: rupee(totals.grossSale),
      icon: <TrendingUpRoundedIcon sx={{ fontSize: 22, color: '#DE5A3D' }} />,
      bg: '#FFF5F2',
      border: '#FED7CC',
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
                <TrendingUpRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5, color: '#FFFFFF' }}>
                  Daily Sales Report
                </Typography>
                <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.92)', mt: 0.3, fontWeight: 500 }}>
                  Day-by-day food, beverage, tax, payment modes and guest cover analysis
                </Typography>
              </Box>
            </Stack>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Button
              variant="outlined"
              size="small"
              startIcon={<LocalPrintshopRoundedIcon />}
              onClick={handlePrintThermal}
              disabled={rows.length === 0}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 700,
                color: '#fff',
                borderColor: 'rgba(255,255,255,0.5)',
                px: 2,
                py: 0.9,
                '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.15)' },
              }}
            >
              Print Receipt
            </Button>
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
            {whatsappEnabled && (
            <Button
              variant="contained"
              startIcon={waSending ? <CircularProgress size={16} sx={{ color: BRAND }} /> : <WhatsAppIcon />}
              onClick={handleOpenExportDialog}
              disabled={loading || rows.length === 0 || waSending}
              sx={{
                bgcolor: '#25D366',
                color: '#fff',
                fontWeight: 700,
                borderRadius: '12px',
                px: 2.5,
                py: 1,
                boxShadow: '0 4px 14px rgba(37,211,102,0.3)',
                textTransform: 'none',
                '&:hover': { bgcolor: '#1EBE5B', transform: 'translateY(-1px)' },
                '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.3)', color: 'rgba(255,255,255,0.7)' },
              }}
            >
              {waSending ? 'Sending…' : 'Export / Send'}
            </Button>
            )}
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
          </Stack>
        </Stack>
      </Box>

      {/* Date Filter Bar */}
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
              onChange={(e) => setDateFrom(e.target.value)}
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
              onChange={(e) => setDateTo(e.target.value)}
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
          <Grid size={{ xs: 12, sm: 12, md: 6 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, textTransform: 'uppercase', mr: 0.5 }}>
                Quick Presets:
              </Typography>
              {quickPresets.map((p) => (
                <Chip
                  key={p.label}
                  label={p.label}
                  onClick={p.fn}
                  clickable
                  sx={{
                    fontWeight: 600,
                    fontSize: '0.75rem',
                    bgcolor: '#FAF8F6',
                    color: '#334155',
                    border: '1px solid #E2E8F0',
                    '&:hover': { bgcolor: '#FFF5F2', borderColor: '#FED7CC', color: BRAND },
                  }}
                />
              ))}
            </Stack>
          </Grid>
        </Grid>
      </Box>

      {/* Main Breakdown Cards */}
      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        {topMetricCards.map((c, i) => (
          // 6 cards, one row at md+ (2026-11-29, user request: 6 up top, 7 below) — 12/6 = 2.
          <Grid size={{ xs: 12, sm: 6, md: 2 }} key={i}>
            <Box
              sx={{
                p: 2,
                bgcolor: '#fff',
                borderRadius: '14px',
                border: `1px solid ${c.border}`,
                boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Box>
                <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>
                  {c.label}
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 800, color: '#1E293B', mt: 0.3 }}>
                  {c.value}
                </Typography>
              </Box>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '10px',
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

      {/* Performance & Cover Analytics Cards */}
      {/* 7 cards, one row at md+ (2026-11-29, user request: 6 up top, 7 below) — 12/7. */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Cash Collection</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: '#16A34A', mt: 0.3 }}>{rupee(totals.cash)}</Typography>
          </Box>
        </Grid>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>Card Collection</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: '#2563EB', mt: 0.3 }}>{rupee(totals.card)}</Typography>
          </Box>
        </Grid>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>UPI Collection</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: '#7C3AED', mt: 0.3 }}>{rupee(totals.upi)}</Typography>
          </Box>
        </Grid>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600 }}>APC (Avg / Cover)</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: '#0F172A', mt: 0.3 }}>{rupee(totals.apc)}</Typography>
          </Box>
        </Grid>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: BRAND, fontWeight: 700 }}>MTD (This Month)</Typography>
            <Stack direction="row" alignItems="center" spacing={0.6} sx={{ mt: 0.3 }}>
              <Typography variant="body1" sx={{ fontWeight: 800, color: BRAND }}>{rupee(mtd)}</Typography>
              {mtdTrend && (
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.2,
                    bgcolor: mtdTrend.isUp ? '#DCFCE7' : '#FEE2E2',
                    borderRadius: '8px',
                    px: 0.5,
                    py: 0.1,
                  }}
                >
                  {mtdTrend.isUp
                    ? <TrendingUpRoundedIcon sx={{ fontSize: 15, color: '#16A34A' }} />
                    : <TrendingDownRoundedIcon sx={{ fontSize: 15, color: '#DC2626' }} />}
                  <Typography sx={{ fontSize: 11, fontWeight: 700, color: mtdTrend.isUp ? '#16A34A' : '#DC2626' }}>
                    {mtdTrend.pct.toFixed(1)}%
                  </Typography>
                </Box>
              )}
            </Stack>
          </Box>
        </Grid>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: '#475569', fontWeight: 700 }}>MTD (Last Month)</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: '#475569', mt: 0.3 }}>{rupee(mtdPrevMonth)}</Typography>
          </Box>
        </Grid>
        <Grid size={{ xs: 6, sm: 4, md: 12 / 7 }}>
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: '14px', border: '1px solid #E2E8F0' }}>
            <Typography variant="caption" sx={{ color: '#16A34A', fontWeight: 700 }}>APD (Avg / Day)</Typography>
            <Typography variant="body1" sx={{ fontWeight: 800, color: '#16A34A', mt: 0.3 }}>{rupee(apd)}</Typography>
          </Box>
        </Grid>
      </Grid>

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
        {loading ? (
          <Box sx={{ py: 10, textAlign: 'center' }}>
            <CircularProgress size={36} sx={{ color: BRAND }} />
            <Typography variant="body2" sx={{ mt: 1.5, color: '#64748B', fontWeight: 500 }}>
              Compiling daily sales metrics...
            </Typography>
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ '& th': { bgcolor: '#FAF8F6', color: '#475569', fontWeight: 700, fontSize: '0.8rem', py: 1.5 } }}>
                  <TableCell>Date</TableCell>
                  <TableCell align="right">Food Sale</TableCell>
                  <TableCell align="right">Beverage Sale</TableCell>
                  <TableCell align="right">Liquor Sale</TableCell>
                  <TableCell align="right">Net Sale</TableCell>
                  <TableCell align="right">Tax</TableCell>
                  <TableCell align="right">Gross Sale</TableCell>
                  <TableCell align="right">Cash</TableCell>
                  <TableCell align="right">Card</TableCell>
                  <TableCell align="right">UPI</TableCell>
                  <TableCell align="right">BTC</TableCell>
                  <TableCell align="right">APC</TableCell>
                  <TableCell align="center">Pax</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={13} align="center" sx={{ py: 8 }}>
                      <TrendingUpRoundedIcon sx={{ fontSize: 44, color: '#CBD5E1', mb: 1 }} />
                      <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#475569' }}>
                        No sales found for the selected period
                      </Typography>
                      <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                        Try selecting a different date range or checking your active orders.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((r) => (
                    <TableRow
                      key={r.date}
                      hover
                      sx={{
                        '&:nth-of-type(even)': { bgcolor: '#FCFDFD' },
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      <TableCell sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                        {fmtDate(r.date)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#16A34A', fontWeight: 600 }}>
                        {rupee(r.foodSale)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#0891B2', fontWeight: 600 }}>
                        {rupee(r.beverageSale)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#9333EA', fontWeight: 600 }}>
                        {rupee(r.liquorSale)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#059669', fontWeight: 700 }}>
                        {rupee(r.netSale)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#D97706', fontWeight: 600 }}>
                        {rupee(r.tax)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: BRAND }}>
                        {rupee(r.grossSale)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#475569' }}>
                        {rupee(r.cash)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#475569' }}>
                        {rupee(r.card)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#475569' }}>
                        {rupee(r.upi)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', color: '#475569' }}>
                        {rupee(r.btc)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#2563EB' }}>
                        {rupee(r.apc)}
                      </TableCell>
                      <TableCell align="center" sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>
                        <Chip
                          size="small"
                          label={r.pax}
                          sx={{
                            height: 22,
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            bgcolor: '#F8FAFC',
                            border: '1px solid #E2E8F0',
                          }}
                        />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {rows.length > 0 && (
                <TableBody>
                  <TableRow sx={{ bgcolor: '#FFF5F2', borderTop: '2px solid #FED7CC' }}>
                    <TableCell sx={{ fontSize: '0.85rem', fontWeight: 800, color: BRAND }}>
                      Total ({rows.length} Days)
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#16A34A' }}>
                      {rupee(totals.foodSale)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#0891B2' }}>
                      {rupee(totals.beverageSale)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#9333EA' }}>
                      {rupee(totals.liquorSale)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#059669' }}>
                      {rupee(totals.netSale)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#D97706' }}>
                      {rupee(totals.tax)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.88rem', fontWeight: 900, color: BRAND }}>
                      {rupee(totals.grossSale)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#475569' }}>
                      {rupee(totals.cash)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#475569' }}>
                      {rupee(totals.card)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#475569' }}>
                      {rupee(totals.upi)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#475569' }}>
                      {rupee(totals.btc)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#2563EB' }}>
                      {rupee(totals.apc)}
                    </TableCell>
                    <TableCell align="center" sx={{ fontSize: '0.84rem', fontWeight: 800, color: '#1E293B' }}>
                      {totals.pax}
                    </TableCell>
                  </TableRow>
                </TableBody>
              )}
            </Table>
          </TableContainer>
        )}
      </Box>

      {/* Export / Send Dialog */}
      <Dialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        fullScreen={isMobile}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <SendRoundedIcon sx={{ fontSize: 22, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>Export / Send Report</Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Choose format and delivery</Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setExportDialogOpen(false)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2.5}>

            {/* Format picker */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', mb: 1, display: 'block' }}>Format</Typography>
              <ToggleButtonGroup
                value={exportFormat}
                exclusive
                onChange={(_, v) => { if (v) setExportFormat(v); }}
                fullWidth
                size="small"
                sx={{ '& .MuiToggleButton-root': { borderRadius: '10px !important', fontWeight: 700, textTransform: 'none' } }}
              >
                <ToggleButton value="pdf">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <LocalPrintshopRoundedIcon sx={{ fontSize: 18 }} />
                    <span>PDF (Print)</span>
                  </Stack>
                </ToggleButton>
                <ToggleButton value="excel">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <DownloadRoundedIcon sx={{ fontSize: 18 }} />
                    <span>Excel</span>
                  </Stack>
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>

            <Divider />

            {/* WhatsApp section */}
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={sendWa}
                    onChange={(e) => setSendWa(e.target.checked)}
                    sx={{ color: '#25D366', '&.Mui-checked': { color: '#25D366' } }}
                  />
                }
                label={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <WhatsAppIcon sx={{ color: '#25D366', fontSize: 20 }} />
                    <Typography sx={{ fontWeight: 700, fontSize: 14 }}>Send via WhatsApp</Typography>
                  </Stack>
                }
              />

              {/* Recipients list — shown when checkbox is checked */}
              {sendWa && (
                <Box sx={{ mt: 1.5, p: 1.5, bgcolor: '#fff', borderRadius: 2, border: '1px solid #E2E8F0' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      RECIPIENTS ({recipients.filter(r => r.active).length} active)
                    </Typography>
                    <Button size="small" onClick={() => setAddOpen((v) => !v)}
                      sx={{ fontSize: 11, fontWeight: 700, color: '#25D366', minWidth: 0, textTransform: 'none' }}>
                      + Add
                    </Button>
                  </Stack>

                  {/* Add recipient inline form */}
                  {addOpen && (
                    <Box sx={{ mb: 1.5, p: 1.5, bgcolor: '#F0FFF4', borderRadius: 1.5, border: '1px solid #BBF7D0' }}>
                      <Stack spacing={1}>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Name *</Typography>
                          <TextField size="small" fullWidth placeholder="Rajeev Sir" value={addName} onChange={(e) => setAddName(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5 } }} />
                        </Stack>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Phone (with country code) *</Typography>
                          <TextField size="small" fullWidth placeholder="+919876543210" value={addPhone} onChange={(e) => setAddPhone(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5 } }} />
                        </Stack>
                        <Stack spacing={0.5}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Email (optional)</Typography>
                          <TextField size="small" fullWidth placeholder="rajeev@example.com" value={addEmail} onChange={(e) => setAddEmail(e.target.value)}
                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 1.5 } }} />
                        </Stack>
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          <Button size="small" onClick={() => { setAddOpen(false); setAddName(''); setAddPhone(''); }}
                            sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 12 }}>Cancel</Button>
                          <Button size="small" variant="contained" onClick={handleAddRecipient}
                            disabled={addSaving || !addName.trim() || !addPhone.trim()}
                            sx={{ borderRadius: 1.5, textTransform: 'none', fontSize: 12, bgcolor: '#25D366', '&:hover': { bgcolor: '#1EBE5B' } }}>
                            {addSaving ? 'Saving…' : 'Add'}
                          </Button>
                        </Stack>
                      </Stack>
                    </Box>
                  )}

                  {/* Recipient rows */}
                  {recipLoading ? (
                    <Box sx={{ textAlign: 'center', py: 1 }}><CircularProgress size={18} sx={{ color: '#25D366' }} /></Box>
                  ) : recipients.length === 0 ? (
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', py: 0.5 }}>
                      No recipients yet. Click + Add above.
                    </Typography>
                  ) : (
                    <Stack spacing={0.5}>
                      {recipients.map((r) => (
                        <Stack key={r._id} direction="row" alignItems="center" spacing={1}
                          sx={{ py: 0.5, px: 1, borderRadius: 1.5, bgcolor: r.active ? '#F0FFF4' : '#F8FAFC',
                            border: '1px solid', borderColor: r.active ? '#BBF7D0' : '#E2E8F0' }}>
                          <Checkbox size="small" checked={r.active}
                            onChange={() => handleToggleRecipient(r._id, r.active)}
                            sx={{ p: 0.3, color: '#25D366', '&.Mui-checked': { color: '#25D366' } }} />
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography sx={{ fontSize: 13, fontWeight: 700, color: r.active ? '#1E293B' : '#94A3B8', lineHeight: 1.2 }}>
                              {r.name}
                            </Typography>
                            <Typography sx={{ fontSize: 11, color: '#64748B' }}>{r.phone}</Typography>
                            {r.email && <Typography sx={{ fontSize: 11, color: '#7C3AED' }}>{r.email}</Typography>}
                          </Box>
                          <IconButton size="small" onClick={() => handleDeleteRecipient(r._id)}
                            sx={{ color: '#CBD5E1', '&:hover': { color: '#EF4444' }, p: 0.3 }}>
                            <CloseRoundedIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Stack>
                      ))}
                    </Stack>
                  )}
                </Box>
              )}
            </Box>

            {emailEnabled && <Divider />}

            {/* Email section */}
            {emailEnabled && <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                    sx={{ color: '#7C3AED', '&.Mui-checked': { color: '#7C3AED' } }}
                  />
                }
                label={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <EmailRoundedIcon sx={{ color: '#7C3AED', fontSize: 20 }} />
                    <Typography sx={{ fontWeight: 700, fontSize: 14 }}>Send via Email</Typography>
                  </Stack>
                }
              />
              {sendEmail && (
                <Box sx={{ mt: 1, p: 1.5, bgcolor: '#FAF5FF', borderRadius: 2, border: '1px solid #E9D5FF' }}>
                  {recipients.filter((r) => r.active && r.email).length === 0 ? (
                    <Typography variant="caption" sx={{ color: '#7C3AED' }}>
                      No active recipients have an email address. Add one using the form above.
                    </Typography>
                  ) : (
                    <Stack spacing={0.5}>
                      {recipients.filter((r) => r.active && r.email).map((r) => (
                        <Stack key={r._id} direction="row" alignItems="center" spacing={1}
                          sx={{ py: 0.5, px: 1, borderRadius: 1.5, bgcolor: '#F5F3FF', border: '1px solid #E9D5FF' }}>
                          <EmailRoundedIcon sx={{ fontSize: 14, color: '#7C3AED' }} />
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#1E293B', lineHeight: 1.2 }}>{r.name}</Typography>
                            <Typography sx={{ fontSize: 11, color: '#7C3AED' }}>{r.email}</Typography>
                          </Box>
                        </Stack>
                      ))}
                    </Stack>
                  )}
                </Box>
              )}
            </Box>}

            {/* ── Auto-send config — PDF and Excel each have their own independent daily schedule ── */}
            <Box sx={{ mt: 2, p: 2, borderRadius: 2, bgcolor: '#F8FAFC', border: '1px solid', borderColor: 'divider' }}>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 1.5 }}>🕐 Auto-send Daily</Typography>

              <Stack spacing={2}>
                {/* PDF schedule */}
                <Stack spacing={1}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>PDF — send automatically at a set time every day</Typography>
                    <Checkbox
                      size="small"
                      checked={autoSendPdfEnabled}
                      onChange={(e) => setAutoSendPdfEnabled(e.target.checked)}
                      sx={{ color: '#25D366', '&.Mui-checked': { color: '#25D366' } }}
                    />
                  </Stack>
                  {autoSendPdfEnabled && (
                    <Stack spacing={0.5} sx={{ maxWidth: 200 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Send Time (IST)</Typography>
                      <TextField
                        type="time"
                        size="small"
                        value={autoSendPdfTime}
                        onChange={(e) => setAutoSendPdfTime(e.target.value)}
                        InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                      />
                    </Stack>
                  )}
                </Stack>

                {/* Excel schedule */}
                <Stack spacing={1}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Excel — send automatically at a set time every day</Typography>
                    <Checkbox
                      size="small"
                      checked={autoSendExcelEnabled}
                      onChange={(e) => setAutoSendExcelEnabled(e.target.checked)}
                      sx={{ color: '#25D366', '&.Mui-checked': { color: '#25D366' } }}
                    />
                  </Stack>
                  {autoSendExcelEnabled && (
                    <Stack spacing={0.5} sx={{ maxWidth: 200 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Send Time (IST)</Typography>
                      <TextField
                        type="time"
                        size="small"
                        value={autoSendExcelTime}
                        onChange={(e) => setAutoSendExcelTime(e.target.value)}
                        InputLabelProps={{ shrink: true }}
                        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                      />
                    </Stack>
                  )}
                </Stack>

                <Button
                  size="small"
                  variant="contained"
                  onClick={handleSaveAutoConfig}
                  disabled={autoSaving}
                  sx={{ alignSelf: 'flex-end', borderRadius: 2, px: 2, bgcolor: '#25D366', '&:hover': { bgcolor: '#1EBE5B' }, textTransform: 'none', fontWeight: 700 }}
                >
                  {autoSaving ? 'Saving…' : 'Save Auto-send'}
                </Button>
              </Stack>
            </Box>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
            <Button onClick={() => setExportDialogOpen(false)} color="secondary" sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button
              variant="contained"
              onClick={handleExportAndSend}
              disabled={
                waSending || emailSending ||
                (sendWa && recipients.filter(r => r.active).length === 0) ||
                (sendEmail && recipients.filter(r => r.active && r.email).length === 0)
              }
              sx={{
                borderRadius: 2, px: 3,
                background: 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {(waSending || emailSending)
                ? 'Sending…'
                : (sendWa || sendEmail)
                  ? `Export & Send`
                  : 'Export'}
            </Button>
          </Stack>
        </DialogActions>
      </Dialog>

      {/* WhatsApp send result snackbar */}
      <Snackbar
        open={waSnackbar.open}
        autoHideDuration={4000}
        onClose={() => setWaSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={waSnackbar.severity} onClose={() => setWaSnackbar((s) => ({ ...s, open: false }))} sx={{ borderRadius: 2 }}>
          {waSnackbar.msg}
        </Alert>
      </Snackbar>
    </Box>
  );
}
