import { useCallback, useEffect, useMemo, useState } from 'react';

import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Grid from '@mui/material/Grid';
import InputAdornment from '@mui/material/InputAdornment';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { fetchSpecialOfferReport } from '../../../api/specialCustomers';
import { exportReportToExcel } from '../../../utils/reportExport';
import { Field, GRADIENT, SelectField, fieldSx } from '../specialCustomerParts';

const OCCASION_LABEL = { birthday: 'Birthday', anniversary: 'Anniversary' };
const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const showDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const showTime = (value) => (value ? new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '');

// The current month in India, from its first day to today.
const monthSoFar = () => {
  const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { from: `${today.slice(0, 8)}01`, to: today };
};

const EXPORT_COLUMNS = [
  { key: 'date', header: 'Bill Date', align: 'left', width: 13 },
  { key: 'time', header: 'Time', align: 'left', width: 11 },
  { key: 'billNo', header: 'Bill No', align: 'left', width: 18 },
  { key: 'customer', header: 'Customer', align: 'left', width: 22 },
  { key: 'phone', header: 'Phone', align: 'left', width: 14 },
  { key: 'occasion', header: 'Occasion', align: 'left', width: 13 },
  { key: 'gross', header: 'Before Discount (₹)', align: 'right', width: 18 },
  { key: 'discount', header: 'Discount (₹)', align: 'right', width: 13 },
  { key: 'billTotal', header: 'Bill Total (₹)', align: 'right', width: 14 },
  { key: 'settledBy', header: 'Billed By', align: 'left', width: 18 }
];

export default function SpecialOfferReport() {
  const [dateFrom, setDateFrom] = useState(() => monthSoFar().from);
  const [dateTo, setDateTo] = useState(() => monthSoFar().to);
  const [occasion, setOccasion] = useState('all');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows(await fetchSpecialOfferReport({ dateFrom, dateTo, occasion }));
      setPage(0);
    } catch (e) {
      setRows([]);
      setError(e?.message || 'Could not load the report');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, occasion]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((r) => [r.customer, r.phone, r.billNo].some((v) => String(v || '').toLowerCase().includes(query)));
  }, [rows, search]);

  const totals = useMemo(() => {
    const sum = (key) => shown.reduce((total, row) => total + (Number(row[key]) || 0), 0);
    return {
      bills: shown.length,
      customers: new Set(shown.map((r) => r.phone || r.customer)).size,
      gross: sum('gross'),
      discount: sum('discount'),
      billTotal: sum('billTotal')
    };
  }, [shown]);

  const cards = [
    { label: 'Offer Bills', value: totals.bills },
    { label: 'Customers', value: totals.customers },
    { label: 'Discount Given', value: money(totals.discount) },
    { label: 'Bill Total', value: money(totals.billTotal) }
  ];

  const handleExport = () =>
    exportReportToExcel({
      title: 'Special Offer Report',
      subtitle: `${showDate(dateFrom)} to ${showDate(dateTo)}${occasion === 'all' ? '' : ` · ${OCCASION_LABEL[occasion]}`}`,
      columns: EXPORT_COLUMNS,
      rows: shown.map((r) => ({
        ...r,
        date: showDate(r.businessDate),
        time: showTime(r.time),
        occasion: OCCASION_LABEL[r.occasion] || r.occasion
      })),
      totalsRow: { customer: 'Total', gross: totals.gross, discount: totals.discount, billTotal: totals.billTotal },
      fileName: `Special_Offer_Report_${dateFrom || 'all'}_${dateTo || 'all'}.xlsx`
    });

  const pageRows = shown.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
  const dateInput = (value, onChange, label) => (
    <TextField fullWidth size="small" type="date" value={value} onChange={(e) => onChange(e.target.value)} inputProps={{ 'aria-label': label }} sx={fieldSx} />
  );

  return (
    <Stack spacing={2.5}>
      <Box sx={{ background: GRADIENT, borderRadius: 4, p: { xs: 2, sm: 3 }, color: '#fff' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <CakeRoundedIcon sx={{ fontSize: 32 }} />
            <Box>
              <Typography variant="h3" sx={{ color: '#fff', fontWeight: 800 }}>
                Special Offer Report
              </Typography>
              <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
                Bills that used a birthday or anniversary offer
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button variant="outlined" startIcon={<RefreshRoundedIcon />} onClick={load} disabled={loading} sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.5)' }}>
              Refresh
            </Button>
            <Button
              variant="contained"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExport}
              disabled={loading || !shown.length}
              sx={{ bgcolor: '#fff', color: '#831843', '&:hover': { bgcolor: '#FCE7F3' } }}
            >
              Export Excel
            </Button>
          </Stack>
        </Stack>
      </Box>

      <Grid container spacing={1.5}>
        <Field label="From Date" size={{ xs: 6, md: 3 }}>
          {dateInput(dateFrom, setDateFrom, 'From date')}
        </Field>
        <Field label="To Date" size={{ xs: 6, md: 3 }}>
          {dateInput(dateTo, setDateTo, 'To date')}
        </Field>
        <Field label="Occasion" size={{ xs: 12, sm: 4, md: 2 }}>
          <SelectField
            value={occasion}
            onChange={setOccasion}
            options={[
              { value: 'all', label: 'All' },
              { value: 'birthday', label: 'Birthday' },
              { value: 'anniversary', label: 'Anniversary' }
            ]}
          />
        </Field>
        <Field label="Search" size={{ xs: 12, sm: 8, md: 4 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Customer, phone or bill no"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon fontSize="small" />
                </InputAdornment>
              )
            }}
            sx={fieldSx}
          />
        </Field>
      </Grid>

      <Grid container spacing={1.5}>
        {cards.map((card) => (
          <Grid key={card.label} size={{ xs: 6, md: 3 }}>
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, height: '100%' }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                {card.label}
              </Typography>
              <Typography variant="h3" sx={{ fontWeight: 800, color: '#831843', wordBreak: 'break-word' }}>
                {card.value}
              </Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {error && <Alert severity="error">{error}</Alert>}

      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: 'grey.50' }}>
                {EXPORT_COLUMNS.filter((c) => c.key !== 'time').map((column) => (
                  <TableCell key={column.key} align={column.align} sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                    {column.header.replace(' (₹)', '')}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {(loading || !pageRows.length) && (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 5 }}>
                    {loading ? <CircularProgress size={28} /> : <Typography color="text.secondary">No offer was used in these dates.</Typography>}
                  </TableCell>
                </TableRow>
              )}
              {!loading &&
                pageRows.map((row) => (
                  <TableRow key={row.id} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {showDate(row.businessDate)}
                      <Typography variant="caption" display="block" color="text.secondary">
                        {showTime(row.time)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{row.billNo || '—'}</TableCell>
                    <TableCell>{row.customer || '—'}</TableCell>
                    <TableCell>{row.phone || '—'}</TableCell>
                    <TableCell>
                      <Chip size="small" label={OCCASION_LABEL[row.occasion] || row.occasion} sx={{ bgcolor: '#FCE7F3', color: '#831843', fontWeight: 700 }} />
                    </TableCell>
                    <TableCell align="right">{money(row.gross)}</TableCell>
                    <TableCell align="right" sx={{ color: '#15803D', fontWeight: 700 }}>
                      {money(row.discount)}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>
                      {money(row.billTotal)}
                    </TableCell>
                    <TableCell>{row.settledBy || '—'}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={shown.length}
          page={page}
          onPageChange={(e, next) => setPage(next)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(Number(e.target.value));
            setPage(0);
          }}
          rowsPerPageOptions={[25, 50, 100]}
        />
      </Paper>
    </Stack>
  );
}
