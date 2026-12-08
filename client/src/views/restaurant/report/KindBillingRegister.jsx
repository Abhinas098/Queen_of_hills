// Food Billing Register and Liquor Billing Register (Tenant.separateBarBillEnabled). Read-only views
// of the Billing Register; settling, editing and reprinting stay in the Billing Register.
import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';

import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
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
import { Link } from 'react-router-dom';

import { fetchBillingRegister } from '../../../api/restaurant';
import useAuth from '../../../hooks/useAuth';
import { exportReportToExcel } from '../../../utils/reportExport';
import { dateText, errorText, Field, timeText } from './ticketShared';

const KINDS = {
  food: { title: 'Food Billing Register', Icon: RestaurantRoundedIcon, color: '#d9531e', file: 'food-billing-register' },
  bar: { title: 'Liquor Billing Register', Icon: LocalBarRoundedIcon, color: '#7c3aed', file: 'liquor-billing-register' }
};
const MODES = [
  ['', 'All'],
  ['cash', 'Cash'],
  ['card', 'Card'],
  ['upi', 'UPI'],
  ['split', 'Split'],
  ['btc', 'BTC'],
  ['room', 'Room']
];

const todayIso = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const money = (value) => Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const total = (rows, key) => rows.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);
const modeText = (row) => (row.isProvisional ? 'PENDING' : String(row.paymentMethod || '').toUpperCase());
const dayText = (row) => (row.businessDate ? row.businessDate.split('-').reverse().join('/') : dateText(row.date));

export default function KindBillingRegister({ kind }) {
  const { printConfig } = useAuth();
  const { title, Icon, color, file } = KINDS[kind];
  const [filters, setFilters] = useState(() => ({ dateFrom: todayIso(), dateTo: todayIso(), paymentMethod: '', search: '' }));
  const [searchInput, setSearchInput] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const requestRef = useRef(0);

  // Tax columns follow the registration: a column for a tax the business does not charge is left out.
  const gst = printConfig?.gstRegistered === true;
  const vat = printConfig?.vatRegistered === true;
  const columns = [
    { key: 'subtotal', header: 'Net Amount' },
    { key: 'discountAmount', header: 'Discount' },
    ...(gst && (kind === 'food' || !vat) ? [{ key: 'gstTax', header: 'GST' }] : []),
    ...(vat && (kind === 'bar' || !gst) ? [{ key: 'vatTax', header: 'VAT' }] : []),
    { key: 'serviceCharge', header: 'Service Chg' },
    { key: 'amount', header: 'Amount' }
  ];

  const load = useCallback(async () => {
    requestRef.current += 1;
    const request = requestRef.current;
    setLoading(true);
    try {
      const data = await fetchBillingRegister({ ...filters, billKind: kind });
      if (request !== requestRef.current) return;
      setRows(data);
      setError('');
    } catch (err) {
      if (request === requestRef.current) {
        setRows([]);
        setError(errorText(err, 'The register could not be loaded.'));
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [filters, kind]);

  useEffect(() => {
    setPage(0);
    load();
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => setFilters((prev) => (prev.search === searchInput ? prev : { ...prev, search: searchInput })), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const setFilter = (key) => (event) => setFilters((prev) => ({ ...prev, [key]: event.target.value }));
  const shown = rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);
  const inputSx = { width: '100%', '& .MuiOutlinedInput-root': { bgcolor: 'background.paper', borderRadius: 2 } };

  const exportExcel = () =>
    exportReportToExcel({
      fileName: `${file}_${filters.dateFrom || 'all'}_${filters.dateTo || 'all'}.xlsx`,
      sheetName: title.slice(0, 31),
      title,
      subtitle: `${filters.dateFrom || 'start'} to ${filters.dateTo || 'today'}`,
      columns: [
        { key: 'sl', header: 'S.No', align: 'center', width: 6 },
        { key: 'billNo', header: 'Bill No', align: 'left', width: 18 },
        { key: 'date', header: 'Date', align: 'center', width: 12 },
        { key: 'table', header: 'Table / Room', align: 'left', width: 14 },
        { key: 'guest', header: 'Guest', align: 'left', width: 18 },
        { key: 'particulars', header: 'Items', align: 'left', width: 40 },
        ...columns.map((c) => ({ ...c, align: 'right', width: 13 })),
        { key: 'mode', header: 'Payment', align: 'left', width: 12 }
      ],
      rows: rows.map((row, index) => ({
        sl: index + 1,
        billNo: row.billNo,
        date: dayText(row),
        table: row.tableName,
        guest: row.custName,
        particulars: row.particulars,
        ...Object.fromEntries(columns.map((c) => [c.key, money(row[c.key])])),
        mode: modeText(row)
      })),
      totalsRow: { guest: 'TOTAL', ...Object.fromEntries(columns.map((c) => [c.key, money(total(rows, c.key))])) }
    });

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={1.5}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Box sx={{ width: 44, height: 44, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: `${color}1a`, color }}>
            <Icon />
          </Box>
          <Box>
            <Typography variant="h3">{title}</Typography>
            <Typography variant="body2" color="text.secondary">
              {rows.length} bills · ₹{money(total(rows, 'amount'))}
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button component={Link} to="/report/billing-register" color="secondary">
            All Billing Register
          </Button>
          <Button variant="outlined" startIcon={<DownloadRoundedIcon />} onClick={exportExcel} disabled={!rows.length}>
            Excel
          </Button>
          <Button variant="outlined" startIcon={<RefreshRoundedIcon />} onClick={load}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'minmax(0, 1fr) minmax(0, 1fr)', md: '170px 170px 170px minmax(0, 1fr)' }, '& > *': { minWidth: 0 } }}>
          <Field label="From">
            <TextField type="date" size="small" value={filters.dateFrom} onChange={setFilter('dateFrom')} InputLabelProps={{ shrink: true }} sx={inputSx} />
          </Field>
          <Field label="To">
            <TextField type="date" size="small" value={filters.dateTo} onChange={setFilter('dateTo')} InputLabelProps={{ shrink: true }} sx={inputSx} />
          </Field>
          <Field label="Payment" sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
            <TextField select size="small" value={filters.paymentMethod} onChange={setFilter('paymentMethod')} SelectProps={{ displayEmpty: true }} sx={inputSx}>
              {MODES.map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </Field>
          <Field label="Search" sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
            <TextField size="small" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Bill no, order or table" sx={inputSx} />
          </Field>
        </Box>
      </Paper>

      {error && (
        <Alert severity="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      {loading && <LinearProgress />}

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        {!loading && !rows.length ? (
          <Typography variant="body2" color="text.secondary" sx={{ p: 4, textAlign: 'center' }}>
            No {kind === 'bar' ? 'liquor' : 'food'} bills for these filters.
          </Typography>
        ) : (
          <TableContainer>
            <Table size="small" sx={{ minWidth: 900 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Bill</TableCell>
                  <TableCell>Table</TableCell>
                  <TableCell>Items</TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.key} align="right">
                      {c.header}
                    </TableCell>
                  ))}
                  <TableCell align="center">Payment</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((row) => (
                  <TableRow key={row.txId} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 13 }}>{row.billNo}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {dayText(row)} {timeText(row.createdAt || row.date)}
                      </Typography>
                      {row.shared && (
                        <Box>
                          <Chip size="small" variant="outlined" label={`Part of ₹${money(row.billAmount)}`} sx={{ mt: 0.5 }} />
                        </Box>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ fontSize: 13 }}>{row.tableName}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {row.custName}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 280, fontSize: 12.5 }}>{row.particulars}</TableCell>
                    {columns.map((c) => (
                      <TableCell key={c.key} align="right" sx={{ whiteSpace: 'nowrap', fontWeight: c.key === 'amount' ? 700 : 400 }}>
                        {money(row[c.key])}
                      </TableCell>
                    ))}
                    <TableCell align="center">
                      <Chip size="small" color={row.isProvisional ? 'warning' : 'default'} label={modeText(row)} />
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell colSpan={3} sx={{ fontWeight: 800 }}>
                    Total
                  </TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.key} align="right" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                      {money(total(rows, c.key))}
                    </TableCell>
                  ))}
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {rows.length > 0 && (
          <TablePagination
            component="div"
            count={rows.length}
            page={Math.min(page, Math.floor((rows.length - 1) / rowsPerPage))}
            onPageChange={(_, value) => setPage(value)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(Number(e.target.value));
              setPage(0);
            }}
            rowsPerPageOptions={[25, 50, 100]}
          />
        )}
      </Paper>
    </Stack>
  );
}

KindBillingRegister.propTypes = { kind: PropTypes.oneOf(['food', 'bar']).isRequired };
