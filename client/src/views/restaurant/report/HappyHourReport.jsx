import PropTypes from 'prop-types';
import { useCallback, useEffect, useMemo, useState } from 'react';

import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import { fetchHappyHourReport } from '../../../api/happyHour';
import { exportReportToExcel } from '../../../utils/reportExport';
import { GRADIENT } from '../happyHourConstants';
import HappyHourReportTable from './HappyHourReportTable';
import groupBillRows from './happyHourReportRows';

const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (value) => (value ? value.split('-').reverse().join('/') : '—');
const EMPTY = { rows: [], offers: [], totals: { quantity: 0, normalAmount: 0, amount: 0, saved: 0 } };

const COLUMNS = [
  { key: 'businessDate', header: 'Date', width: 13, format: formatDate },
  { key: 'billNo', header: 'Bill No', width: 18 },
  { key: 'item', header: 'Item', width: 28 },
  { key: 'offer', header: 'Offer', width: 26 },
  { key: 'quantity', header: 'Qty', width: 8, align: 'right' },
  { key: 'normalRate', header: 'Normal Rate', width: 13, align: 'right', format: money },
  { key: 'rate', header: 'Offer Rate', width: 13, align: 'right', format: money },
  { key: 'amount', header: 'Sale Amount', width: 14, align: 'right', format: money },
  { key: 'saved', header: 'Discount Given', width: 15, align: 'right', format: money }
];

const qtyText = (n) => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

// "Morning Offer (Grace)" becomes the name with a small Grace tag under it.
function OfferName({ name }) {
  const grace = name.includes(' (Grace)');
  return (
    <Stack direction="row" spacing={0.75} alignItems="center">
      <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
        {name.replaceAll(' (Grace)', '')}
      </Typography>
      {grace && (
        <Box component="span" sx={{ px: 0.75, borderRadius: 1, bgcolor: '#FEF3C7', color: '#92400E', fontSize: 11, fontWeight: 800 }}>
          Grace
        </Box>
      )}
    </Stack>
  );
}

OfferName.propTypes = { name: PropTypes.string.isRequired };

const savedCell = (row) =>
  row.saved > 0 ? (
    <Box component="span" sx={{ px: 1, py: 0.25, borderRadius: 1.5, bgcolor: '#DCFCE7', color: '#166534', fontWeight: 800 }}>
      {money(row.saved)}
    </Box>
  ) : (
    money(row.saved)
  );

const SUMMARY_COLUMNS = [
  { key: 'offer', header: 'Offer', render: (r) => <OfferName name={r.offer} /> },
  { key: 'quantity', header: 'Qty', align: 'right', render: (r) => qtyText(r.quantity) },
  { key: 'normalAmount', header: 'Normal Amount', align: 'right', render: (r) => money(r.normalAmount) },
  { key: 'saved', header: 'Discount Given', align: 'right', render: savedCell },
  { key: 'amount', header: 'Sale Amount', align: 'right', render: (r) => <b>{money(r.amount)}</b> }
];

const BILL_COLUMNS = [
  {
    key: 'billNo',
    header: 'Bill',
    render: (r) => (
      <>
        <Typography variant="body2" sx={{ fontWeight: 800, color: '#1E293B' }}>
          {r.billNo || '—'}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {formatDate(r.businessDate)}
        </Typography>
      </>
    )
  },
  {
    key: 'item',
    header: 'Item',
    render: (r) => (
      <>
        <Typography variant="body2" sx={{ fontWeight: 700, color: '#1E293B' }}>
          {r.item}
        </Typography>
        <OfferName name={r.offer} />
      </>
    )
  },
  {
    key: 'quantity',
    header: 'Qty',
    align: 'right',
    render: (r) => (
      <>
        <b>{qtyText(r.quantity)}</b>
        {r.freeQuantity > 0 && (
          <Typography variant="caption" sx={{ display: 'block', color: '#15803D', fontWeight: 800 }}>
            {r.quantity > r.freeQuantity ? `${qtyText(r.quantity - r.freeQuantity)} paid + ` : ''}
            {qtyText(r.freeQuantity)} free
          </Typography>
        )}
      </>
    )
  },
  { key: 'normalRate', header: 'Normal Rate', align: 'right', render: (r) => money(r.normalRate) },
  {
    key: 'rate',
    header: 'Offer Rate',
    align: 'right',
    // The free units are named under Qty; this is what each of the others cost.
    render: (r) => {
      const paid = r.rates.filter((rate) => rate > 0);
      return paid.length ? paid.map(money).join(' / ') : 'Free';
    }
  },
  { key: 'normalAmount', header: 'Normal Amount', align: 'right', render: (r) => money(r.normalAmount) },
  { key: 'saved', header: 'Discount Given', align: 'right', render: savedCell },
  { key: 'amount', header: 'Sale Amount', align: 'right', render: (r) => <b>{money(r.amount)}</b> }
];

export default function HappyHourReport() {
  const [dateFrom, setDateFrom] = useState(todayIST);
  const [dateTo, setDateTo] = useState(todayIST);
  const [report, setReport] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const billRows = useMemo(() => groupBillRows(report.rows), [report.rows]);

  const load = useCallback(async () => {
    if (!dateFrom || !dateTo) return;
    setLoading(true);
    setError('');
    try {
      setReport((await fetchHappyHourReport({ dateFrom, dateTo })) || EMPTY);
    } catch (e) {
      setReport(EMPTY);
      setError(e?.message || 'Could not load the report');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        title: 'Happy Hour Report',
        subtitle: `${formatDate(dateFrom)} to ${formatDate(dateTo)}`,
        columns: COLUMNS.map(({ format, ...column }) => column),
        rows: report.rows.map((r) => ({ ...r, businessDate: formatDate(r.businessDate) })),
        totalsRow: { offer: 'Total', quantity: report.totals.quantity, amount: report.totals.amount, saved: report.totals.saved },
        fileName: `Happy_Hour_Report_${dateFrom}_${dateTo}.xlsx`
      });
    } catch (e) {
      setError(e?.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const cards = [
    ['Items Sold', report.totals.quantity],
    ['Sale Amount', money(report.totals.amount)],
    ['Discount Given', money(report.totals.saved)]
  ];

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: GRADIENT }}>
        <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff' }}>Happy Hour Report</Typography>
        <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)' }}>What was sold on Happy Hour offers</Typography>
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'flex-end' }}>
        {[
          ['From', dateFrom, setDateFrom],
          ['To', dateTo, setDateTo]
        ].map(([label, value, setValue]) => (
          <Stack key={label} spacing={0.5}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              {label}
            </Typography>
            <TextField
              size="small"
              type="date"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              inputProps={{ 'aria-label': label }}
            />
          </Stack>
        ))}
        <Button variant="outlined" startIcon={<RefreshRoundedIcon />} onClick={load} disabled={loading}>
          Refresh
        </Button>
        <Button
          variant="contained"
          startIcon={<DownloadRoundedIcon />}
          onClick={handleExport}
          disabled={loading || exporting || !report.rows.length}
        >
          Excel
        </Button>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      <Grid container spacing={2}>
        {cards.map(([label, value]) => (
          <Grid key={label} size={{ xs: 12, sm: 4 }}>
            <Paper variant="outlined" sx={{ borderRadius: 3, p: 2 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700}>
                {label}
              </Typography>
              <Typography variant="h3">{value}</Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {loading ? (
        <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}>
          <CircularProgress />
        </Box>
      ) : report.rows.length === 0 ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, py: 6, textAlign: 'center' }}>
          <Typography color="text.secondary">No Happy Hour sales in these dates.</Typography>
        </Paper>
      ) : (
        <>
          <HappyHourReportTable
            title="By Offer"
            subtitle="What each offer sold"
            columns={SUMMARY_COLUMNS}
            rows={report.offers}
            rowKey="offer"
            totals={{
              quantity: qtyText(report.totals.quantity),
              normalAmount: money(report.totals.normalAmount),
              saved: money(report.totals.saved),
              amount: money(report.totals.amount)
            }}
          />
          <HappyHourReportTable
            title="Bill Details"
            subtitle="One line for each item of a bill; paid and free units are counted together"
            columns={BILL_COLUMNS}
            rows={billRows}
            rowKey="id"
            totals={{
              quantity: qtyText(report.totals.quantity),
              normalAmount: money(report.totals.normalAmount),
              saved: money(report.totals.saved),
              amount: money(report.totals.amount)
            }}
          />
        </>
      )}
    </Stack>
  );
}
