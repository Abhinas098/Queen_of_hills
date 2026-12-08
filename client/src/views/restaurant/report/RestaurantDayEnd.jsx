// Restaurant Day End Report: the hotel's Day End layout (day, month to date, year to date) for the
// restaurant and bar only. All figures come ready from the server (restaurantDayEndController.js).
import { Fragment, useCallback, useEffect, useState } from 'react';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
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
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LockOpenRoundedIcon from '@mui/icons-material/LockOpenRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';

import { lockDayEnd, unlockDayEnd } from '../../../api/businessDate';
import { fetchRestaurantDayEnd } from '../../../api/restaurant';
import useAuth from '../../../hooks/useAuth';
import { useDispatch, useSelector } from '../../../store';
import { fetchBusinessDate } from '../../../store/slices/businessDate';
import { openSnackbar } from '../../../store/slices/snackbar';
import MainCard from '../../../ui-component/cards/MainCard';
import ReportExportMenu from '../../../ui-component/ReportExportMenu';
import { normalizeRole } from '../../../utils/accessControl';
import { exportReportToExcel, printReport } from '../../../utils/reportExport';

const HEADER_GRADIENT = 'linear-gradient(135deg, #7c2d12 0%, #ea580c 100%)';
const BUCKETS = [
  ['day', 'Day'],
  ['month', 'Month'],
  ['year', 'Year']
];
const MEASURES = [
  ['amount', 'Amount'],
  ['allowance', 'Discount'],
  ['net', 'Net']
];
const EXPORT_COLUMNS = [
  { key: 'section', header: 'Section', align: 'left', width: 16 },
  { key: 'label', header: 'Description', align: 'left', width: 30 },
  ...BUCKETS.flatMap(([b, bucket]) =>
    MEASURES.map(([m, measure]) => ({ key: `${b}_${m}`, header: `${bucket} ${measure}`, align: 'right', width: 14 }))
  )
];

const money = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtD = (value) =>
  String(value || '')
    .split('-')
    .reverse()
    .join('-');
const localToday = () => new Date().toLocaleDateString('en-CA');
const errorText = (error, fallback) => error?.message || fallback;

const linesOf = (data) =>
  (data?.sections || []).flatMap((section) => [
    ...section.rows.map((row) => ({ section: section.title, ...row })),
    { section: section.title, label: section.totalLabel, cells: section.total }
  ]);

const exportRows = (data) =>
  linesOf(data).map((line) => ({
    section: line.section,
    label: line.label,
    ...Object.fromEntries(BUCKETS.flatMap(([b]) => MEASURES.map(([m]) => [`${b}_${m}`, line.cells[b][m].toFixed(2)])))
  }));

export default function RestaurantDayEnd() {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const { printConfig, user } = useAuth();
  const businessDate = useSelector((s) => s.businessDate.date);
  const lockedThrough = useSelector((s) => s.businessDate.lockedThrough);
  const role = normalizeRole(user?.role);
  const canLock = ['super admin', 'super-admin', 'admin', 'manager'].includes(role);
  const canUnlock = ['super admin', 'super-admin'].includes(role);

  // The business date until another is picked.
  const [picked, setPicked] = useState('');
  const date = picked || businessDate || localToday();
  const [result, setResult] = useState({ date: '', data: null, error: '' });
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [phoneBucket, setPhoneBucket] = useState('day');
  const [drill, setDrill] = useState(null);

  useEffect(() => {
    let stale = false;
    fetchRestaurantDayEnd(date)
      .then((data) => !stale && setResult({ date, data, error: '' }))
      .catch((error) => !stale && setResult({ date, data: null, error: errorText(error, 'The report could not be loaded') }));
    return () => {
      stale = true;
    };
  }, [date, tick]);

  const loading = result.date !== date;
  const data = loading ? null : result.data;
  const shownBuckets = isMobile ? BUCKETS.filter(([key]) => key === phoneBucket) : BUCKETS;
  const totalOf = useCallback((key) => data?.sections.find((s) => s.key === key)?.total.day.net || 0, [data]);

  const notify = (message, color) => dispatch(openSnackbar({ open: true, message, variant: 'alert', alert: { color } }));

  const runLock = async (action, question, done) => {
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await action(date);
      dispatch(fetchBusinessDate());
      notify(done, 'success');
    } catch (error) {
      notify(errorText(error, 'Day End could not be changed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = () =>
    printReport({
      printConfig,
      title: 'Restaurant Day End Report',
      subtitle: `As on: ${fmtD(date)}`,
      columns: EXPORT_COLUMNS.map((c) => ({ header: c.header, align: c.align })),
      rows: exportRows(data).map((row) => EXPORT_COLUMNS.map((c) => row[c.key])),
      groupByColumnIndex: 0
    });

  const exportExcel = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `restaurant-day-end-${date}.xlsx`,
        sheetName: 'Day End',
        title: 'Restaurant Day End Report',
        subtitle: `As on: ${fmtD(date)}`,
        columns: EXPORT_COLUMNS,
        rows: exportRows(data),
        groupByKey: 'section'
      });
    } catch (error) {
      notify(errorText(error, 'Export failed'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const cards = data
    ? [
        ["Day's Sales", totalOf('sales'), '#ea580c'],
        ["Day's Taxes", totalOf('taxes'), '#7c3aed'],
        ["Day's Billed", totalOf('summary'), '#0f172a'],
        ["Day's Collection", totalOf('collections'), '#15803d']
      ]
    : [];
  const drillRows = drill ? (data?.receipts || []).filter((r) => r.method === drill.method) : [];
  const numberSx = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', px: 1 };

  return (
    <Box sx={{ mx: { xs: -2, sm: -3 }, px: { xs: 1, sm: 1.5, md: 2 } }}>
      <MainCard
        border
        boxShadow
        title="Restaurant Day End Report"
        secondary={
          <ReportExportMenu
            disabled={!data}
            exporting={exporting}
            onExportPdf={exportPdf}
            onExportExcel={exportExcel}
            sx={{ background: HEADER_GRADIENT }}
          />
        }
      >
        <Stack spacing={2}>
          <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1.5} alignItems="flex-end">
            <Stack spacing={0.5} sx={{ width: { xs: '100%', sm: 220 } }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                Date
              </Typography>
              <TextField
                fullWidth
                size="small"
                type="date"
                value={date}
                onChange={(e) => setPicked(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>
            <Button
              variant="outlined"
              onClick={() => {
                setResult({ date: '', data: null, error: '' });
                setTick((t) => t + 1);
              }}
              sx={{ borderRadius: 2 }}
            >
              Refresh
            </Button>
            {picked && picked !== businessDate && (
              <Button onClick={() => setPicked('')} sx={{ borderRadius: 2 }}>
                Back to Business Date
              </Button>
            )}
            {canLock && (
              <Button
                variant="contained"
                color="warning"
                startIcon={<LockRoundedIcon fontSize="small" />}
                disabled={busy}
                onClick={() =>
                  runLock(
                    lockDayEnd,
                    `Lock ${fmtD(date)} via Day End? This date can never be backdated to again after this.`,
                    `Day End locked for ${fmtD(date)}`
                  )
                }
                sx={{ borderRadius: 2 }}
              >
                Day End
              </Button>
            )}
            {canUnlock && lockedThrough && date <= lockedThrough && (
              <Button
                variant="outlined"
                color="warning"
                startIcon={<LockOpenRoundedIcon fontSize="small" />}
                disabled={busy}
                onClick={() =>
                  runLock(
                    unlockDayEnd,
                    `Unlock ${fmtD(date)}? Every locked date from ${fmtD(date)} through ${fmtD(lockedThrough)} reopens.`,
                    `Day End unlocked for ${fmtD(date)}`
                  )
                }
                sx={{ borderRadius: 2 }}
              >
                Unlock
              </Button>
            )}
          </Stack>

          {!loading && result.error && <Alert severity="error">{result.error}</Alert>}
          {loading && (
            <Stack alignItems="center" sx={{ py: 6 }}>
              <CircularProgress />
            </Stack>
          )}

          {data && (
            <>
              <Grid container spacing={1.5}>
                {cards.map(([label, value, color]) => (
                  <Grid key={label} size={{ xs: 6, md: 3 }}>
                    <Box
                      sx={{ p: 1.5, borderRadius: 2.5, border: '1px solid', borderColor: alpha(color, 0.25), bgcolor: alpha(color, 0.05) }}
                    >
                      <Typography sx={{ fontSize: 17, fontWeight: 800, color }}>₹{money(value)}</Typography>
                      <Typography sx={{ fontSize: 11.5, fontWeight: 600, color: 'text.secondary' }}>{label}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>
              <Typography variant="caption" color="text.secondary">
                Bills: {data.billCount.day} today, {data.billCount.month} this month, {data.billCount.year} in FY {data.fyYear}-
                {String((data.fyYear + 1) % 100).padStart(2, '0')}.{' '}
                {data.voids.day.count > 0 && `Void today: ${data.voids.day.count} (₹${money(data.voids.day.amount)}). `}
                Click a collection row to see the day&apos;s receipts.
              </Typography>
              {isMobile && (
                <ToggleButtonGroup
                  exclusive
                  fullWidth
                  size="small"
                  value={phoneBucket}
                  onChange={(_, value) => value && setPhoneBucket(value)}
                >
                  {BUCKETS.map(([key, label]) => (
                    <ToggleButton key={key} value={key}>
                      {label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              )}
              <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: isMobile ? 0 : 920 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell rowSpan={2} sx={{ fontWeight: 800 }}>
                        Description
                      </TableCell>
                      {shownBuckets.map(([key, label]) => (
                        <TableCell
                          key={key}
                          colSpan={3}
                          align="center"
                          sx={{ fontWeight: 800, borderLeft: '1px solid', borderColor: 'divider' }}
                        >
                          {label}
                        </TableCell>
                      ))}
                    </TableRow>
                    <TableRow>
                      {shownBuckets.flatMap(([key]) =>
                        MEASURES.map(([m, label]) => (
                          <TableCell key={`${key}${m}`} sx={{ ...numberSx, fontWeight: 700, fontSize: 11 }}>
                            {label}
                          </TableCell>
                        ))
                      )}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.sections.map((section) => (
                      <Fragment key={section.key}>
                        <TableRow>
                          <TableCell
                            colSpan={1 + shownBuckets.length * 3}
                            sx={{ background: HEADER_GRADIENT, color: '#fff', fontWeight: 800, py: 0.75 }}
                          >
                            {section.title}
                          </TableCell>
                        </TableRow>
                        {[...section.rows, { label: section.totalLabel, cells: section.total, isTotal: true }].map((row) => {
                          const clickable = Boolean(row.method);
                          return (
                            <TableRow
                              key={row.label}
                              hover={clickable}
                              onClick={clickable ? () => setDrill(row) : undefined}
                              sx={{ cursor: clickable ? 'pointer' : 'default', bgcolor: row.isTotal ? alpha('#ea580c', 0.08) : undefined }}
                            >
                              <TableCell sx={{ fontWeight: row.isTotal ? 800 : 500 }}>{row.label}</TableCell>
                              {shownBuckets.flatMap(([key]) =>
                                MEASURES.map(([m]) => (
                                  <TableCell
                                    key={`${key}${m}`}
                                    sx={{
                                      ...numberSx,
                                      fontWeight: row.isTotal || m === 'net' ? 700 : 400,
                                      color: m === 'allowance' ? 'text.secondary' : undefined
                                    }}
                                  >
                                    {money(row.cells[key][m])}
                                  </TableCell>
                                ))
                              )}
                            </TableRow>
                          );
                        })}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          )}
        </Stack>
      </MainCard>

      <Dialog
        open={Boolean(drill)}
        onClose={() => setDrill(null)}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ background: HEADER_GRADIENT, px: 3, py: 2.5 }}>
            <Box>
              <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{drill?.label} receipts</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>{fmtD(date)}</Typography>
            </Box>
            <IconButton
              aria-label="Close"
              size="small"
              onClick={() => setDrill(null)}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)' }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 } }}>
          {drillRows.length === 0 ? (
            <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
              Nothing was received this way on this day.
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Bill No</TableCell>
                  <TableCell>Time</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {drillRows.map((receipt, index) => (
                  <TableRow key={`${receipt.billNo}-${index}`}>
                    <TableCell>{receipt.billNo || '—'}</TableCell>
                    <TableCell>{new Date(receipt.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</TableCell>
                    <TableCell align="right">₹{money(receipt.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
