import { useCallback, useEffect, useMemo, useState } from 'react';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Grid from '@mui/system/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TwoWheelerRoundedIcon from '@mui/icons-material/TwoWheelerRounded';

import useAuth from '../../../hooks/useAuth';
import { describeLoadError, fetchOnlineOrdersReport } from '../../../api/onlineOrders';
import { exportReportToExcel, printReport } from '../../../utils/reportExport';
import ReportExportSendButton from '../components/ReportExportSendButton';

// ==============================|| ONLINE ORDERS REPORT ||============================== //
// How the restaurant did on Zomato and Swiggy, by the day the order arrived. Money comes from the bills, so it
// matches the Billing Register; counts come from the orders, so orders that were rejected, not answered in time or
// cancelled by the platform are in too. Export Excel, Print / PDF and Email (to the report recipients) are the same
// ones every other restaurant report uses.
//
// Layout: a slim header, one filter row and one strip of numbers, so the orders table is on screen straight away.
// The breakdowns (by source, by day, payments, top items, reject reasons) are on a second tab.

const GRADIENT = 'linear-gradient(135deg, #E11D48 0%, #F97316 100%)';
const rupees = (value) => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const isoDay = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const shiftDays = (date, days) => new Date(date.getTime() + days * 86400000);
const seconds = (value) => (value >= 60 ? `${Math.floor(value / 60)} min ${value % 60} s` : `${value} s`);
const prettyDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const prettyRange = (from, to) => (from === to ? prettyDay(from) : `${prettyDay(from)} – ${prettyDay(to)}`);
const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const PAYMENT_LABEL = { banktransfer: 'Platform payout (bank transfer)', cash: 'Cash', upi: 'UPI', card: 'Card' };
const PLATFORMS = ['Zomato', 'Swiggy'];

const OUTCOMES = {
  billed: { label: 'Billed', bg: '#DCFCE7', color: '#15803D' },
  'in progress': { label: 'In progress', bg: '#DBEAFE', color: '#1D4ED8' },
  waiting: { label: 'Waiting', bg: '#FEF9C3', color: '#A16207' },
  rejected: { label: 'Rejected', bg: '#FEE2E2', color: '#B91C1C' },
  expired: { label: 'Not answered', bg: '#FFEDD5', color: '#C2410C' },
  'cancelled by platform': { label: 'Cancelled by platform', bg: '#F3E8FF', color: '#7E22CE' },
  'cancelled after accept': { label: 'Cancelled after accept', bg: '#E5E7EB', color: '#374151' }
};
const SOURCE_STYLE = { zomato: { bg: '#FDE8EA', color: '#CB202D' }, swiggy: { bg: '#FFF1E3', color: '#C2410C' } };
const sourceStyle = (name) => SOURCE_STYLE[String(name || '').toLowerCase()] || { bg: '#EEF2FF', color: '#3730A3' };

const EXPORT_COLUMNS = [
  { key: 'sno', header: 'S.No', align: 'center', width: 6 },
  { key: 'received', header: 'Received', align: 'center', width: 18 },
  { key: 'orderNo', header: 'Order No', width: 12 },
  { key: 'source', header: 'Source', width: 12 },
  { key: 'externalId', header: 'Platform Order Id', width: 18 },
  { key: 'outcome', header: 'Outcome', width: 22 },
  { key: 'customer', header: 'Customer', width: 18 },
  { key: 'items', header: 'Items', align: 'center', width: 7 },
  { key: 'orderValue', header: 'Order Value', align: 'right', width: 13 },
  { key: 'billNo', header: 'Bill No', width: 16 },
  { key: 'billTotal', header: 'Bill Total', align: 'right', width: 13 },
  { key: 'payment', header: 'Payment', width: 18 },
  { key: 'answered', header: 'Answered In (s)', align: 'center', width: 12 },
  { key: 'note', header: 'Note', width: 28 }
];

// One number in the strip: small label over a bold value.
function Stat({ label, value, tone = '#111827', hint }) {
  return (
    <Box sx={{ px: 1.5, py: 0.75, minWidth: 0 }}>
      <Typography
        variant="caption"
        sx={{ display: 'block', fontWeight: 700, color: 'text.secondary', lineHeight: 1.2, whiteSpace: 'nowrap' }}
      >
        {label}
      </Typography>
      <Typography sx={{ fontWeight: 900, fontSize: 18, lineHeight: 1.25, color: tone, whiteSpace: 'nowrap' }}>{value}</Typography>
      {hint ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.1, whiteSpace: 'nowrap' }}>
          {hint}
        </Typography>
      ) : null}
    </Box>
  );
}

function Panel({ title, subtitle, children }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, height: '100%', borderColor: '#E5E7EB' }}>
      <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
      {subtitle ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          {subtitle}
        </Typography>
      ) : (
        <Box sx={{ mb: 1 }} />
      )}
      {children}
    </Paper>
  );
}

function Line({ label, value, bold }) {
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      spacing={1}
      sx={{ py: 0.5, borderBottom: '1px dashed #EEF2F7', '&:last-of-type': { borderBottom: 0 } }}
    >
      <Typography variant="body2" sx={{ minWidth: 0, wordBreak: 'break-word' }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: bold ? 800 : 700, whiteSpace: 'nowrap' }}>
        {value}
      </Typography>
    </Stack>
  );
}

const Empty = ({ text }) => (
  <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
    {text}
  </Typography>
);

const headerButtonSx = {
  bgcolor: '#fff',
  color: '#E11D48',
  fontWeight: 700,
  borderRadius: 2.5,
  textTransform: 'none',
  py: 0.6,
  '&:hover': { bgcolor: '#FFF1F2' },
  '&.Mui-disabled': { bgcolor: 'rgba(255,255,255,0.35)', color: 'rgba(255,255,255,0.8)' }
};

export default function OnlineOrdersReport() {
  const { printConfig } = useAuth();
  const today = useMemo(() => new Date(), []);
  const [dateFrom, setDateFrom] = useState(isoDay(shiftDays(today, -6)));
  const [dateTo, setDateTo] = useState(isoDay(today));
  const [source, setSource] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('orders');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim().toLowerCase()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchOnlineOrdersReport({ dateFrom, dateTo, source }));
    } catch (err) {
      setData(null);
      setError(describeLoadError(err, 'the online orders report'));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, source]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(0);
  }, [outcome, search, dateFrom, dateTo, source]);

  const presets = useMemo(() => {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    return [
      ['Today', isoDay(today), isoDay(today)],
      ['Yesterday', isoDay(shiftDays(today, -1)), isoDay(shiftDays(today, -1))],
      ['7 days', isoDay(shiftDays(today, -6)), isoDay(today)],
      ['This month', isoDay(first), isoDay(today)],
      [
        'Last month',
        isoDay(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
        isoDay(new Date(today.getFullYear(), today.getMonth(), 0))
      ]
    ];
  }, [today]);

  const rows = useMemo(() => {
    const all = data?.rows || [];
    return all.filter((row) => {
      if (outcome !== 'all' && row.outcome !== outcome) return false;
      if (!search) return true;
      return [row.orderNo, row.externalId, row.customer, row.source, row.billNo, row.reason].some((value) =>
        String(value || '')
          .toLowerCase()
          .includes(search)
      );
    });
  }, [data, outcome, search]);

  const exportRows = useMemo(
    () =>
      rows.map((row, index) => ({
        sno: index + 1,
        received: new Date(row.receivedAt).toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }),
        orderNo: row.orderNo,
        source: row.source,
        externalId: row.externalId || '—',
        outcome: OUTCOMES[row.outcome]?.label || row.outcome,
        customer: row.customer || '—',
        items: row.itemCount,
        orderValue: Number(row.total) || 0,
        billNo: row.billNo || '—',
        // empty (not 0) for an order that has no bill, so a sheet does not show a bill of ₹0
        billTotal: row.billTotal != null ? Number(row.billTotal) : '',
        payment: PAYMENT_LABEL[row.paymentMethod] || row.paymentMethod || '—',
        answered: row.responseSeconds != null ? row.responseSeconds : '—',
        note: row.reason || ''
      })),
    [rows]
  );
  const totalsRow = useMemo(
    () => ({
      customer: 'Total',
      items: exportRows.reduce((s, r) => s + (Number(r.items) || 0), 0),
      orderValue: exportRows.reduce((s, r) => s + r.orderValue, 0),
      billTotal: exportRows.reduce((s, r) => s + (Number(r.billTotal) || 0), 0)
    }),
    [exportRows]
  );
  const title = 'Online Orders Report';
  const subtitle = `${prettyRange(dateFrom, dateTo)}${source !== 'all' ? ` · ${source}` : ''}${outcome !== 'all' ? ` · ${OUTCOMES[outcome]?.label || outcome}` : ''}`;

  const handleExcel = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `Online_Orders_${dateFrom}_to_${dateTo}.xlsx`,
        sheetName: 'Online Orders',
        title,
        subtitle,
        columns: EXPORT_COLUMNS,
        rows: exportRows,
        totalsRow
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () =>
    printReport({
      printConfig,
      title,
      subtitle,
      columns: EXPORT_COLUMNS.map((column) => ({ header: column.header, align: column.align })),
      rows: exportRows.map((row) =>
        EXPORT_COLUMNS.map((column) =>
          column.key === 'orderValue' || column.key === 'billTotal'
            ? row[column.key] === ''
              ? '—'
              : rupees(row[column.key])
            : row[column.key]
        )
      ),
      totalsRow: EXPORT_COLUMNS.map((column) =>
        column.key === 'customer'
          ? 'Total'
          : column.key === 'items'
            ? totalsRow.items
            : column.key === 'orderValue' || column.key === 'billTotal'
              ? rupees(totalsRow[column.key])
              : ''
      ),
      accent: '#E11D48'
    });

  const summary = data?.summary;
  const maxDay = Math.max(1, ...(data?.byDay || []).map((day) => day.received));
  const pageRows = rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);
  const filtered = source !== 'all' || outcome !== 'all' || search;
  const notGood = summary ? summary.rejected + summary.expired + summary.cancelledByPlatform : 0;

  return (
    <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
      {/* slim header */}
      <Box sx={{ background: GRADIENT, borderRadius: 3, px: { xs: 1.5, md: 2.5 }, py: 1.25, mb: 1.5, color: '#fff' }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={1.25}
        >
          <Stack direction="row" spacing={1.25} alignItems="center">
            <Box sx={{ width: 36, height: 36, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center' }}>
              <TwoWheelerRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: 19, lineHeight: 1.2 }}>Online Orders Report</Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.92)' }}>
                Zomato and Swiggy · {prettyRange(dateFrom, dateTo)}
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Tooltip title="Refresh">
              <span>
                <IconButton
                  size="small"
                  onClick={load}
                  disabled={loading}
                  aria-label="Refresh"
                  sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.18)', '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' } }}
                >
                  <RefreshRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Button
              variant="contained"
              size="small"
              startIcon={<DownloadRoundedIcon />}
              onClick={handleExcel}
              disabled={!rows.length || exporting}
              sx={headerButtonSx}
            >
              {exporting ? 'Exporting…' : 'Excel'}
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<LocalPrintshopRoundedIcon />}
              onClick={handlePrint}
              disabled={!rows.length}
              sx={headerButtonSx}
            >
              Print / PDF
            </Button>
            {rows.length ? (
              <ReportExportSendButton
                title={title}
                subtitle={subtitle}
                columns={EXPORT_COLUMNS}
                rows={exportRows}
                totalsRow={totalsRow}
                emailOnly
              />
            ) : null}
          </Stack>
        </Stack>
      </Box>

      {/* one filter row */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 3, mb: 1.5, borderColor: '#E5E7EB' }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          {presets.map(([label, from, to]) => {
            const active = dateFrom === from && dateTo === to;
            return (
              <Chip
                key={label}
                label={label}
                size="small"
                onClick={() => {
                  setDateFrom(from);
                  setDateTo(to);
                }}
                variant={active ? 'filled' : 'outlined'}
                sx={{
                  fontWeight: 700,
                  ...(active ? { bgcolor: '#111827', color: '#fff', '&:hover': { bgcolor: '#111827' } } : { bgcolor: '#fff' })
                }}
              />
            );
          })}
          <TextField
            type="date"
            size="small"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
            inputProps={{ 'aria-label': 'From date' }}
            sx={{ ...fieldSx, width: 150 }}
          />
          <Typography variant="caption" color="text.secondary">
            to
          </Typography>
          <TextField
            type="date"
            size="small"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
            inputProps={{ 'aria-label': 'To date' }}
            sx={{ ...fieldSx, width: 150 }}
          />
          <TextField
            select
            size="small"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            sx={{ ...fieldSx, minWidth: 130 }}
            SelectProps={{ displayEmpty: true }}
            inputProps={{ 'aria-label': 'Source' }}
          >
            <MenuItem value="all">All sources</MenuItem>
            {PLATFORMS.map((name) => (
              <MenuItem key={name} value={name}>
                {name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            value={outcome}
            onChange={(event) => setOutcome(event.target.value)}
            sx={{ ...fieldSx, minWidth: 160 }}
            inputProps={{ 'aria-label': 'Outcome' }}
          >
            <MenuItem value="all">All outcomes</MenuItem>
            {Object.entries(OUTCOMES).map(([value, meta]) => (
              <MenuItem key={value} value={value}>
                {meta.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search order, bill…"
            sx={{ ...fieldSx, flex: 1, minWidth: 170 }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: searchInput ? (
                  <InputAdornment position="end">
                    <IconButton size="small" aria-label="Clear search" onClick={() => setSearchInput('')}>
                      <CloseRoundedIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : null
              }
            }}
          />
          {filtered ? (
            <Button
              size="small"
              onClick={() => {
                setSource('all');
                setOutcome('all');
                setSearchInput('');
              }}
              sx={{ fontWeight: 700 }}
            >
              Clear
            </Button>
          ) : null}
        </Stack>
      </Paper>

      {loading ? <LinearProgress sx={{ mb: 1.5, borderRadius: 2 }} /> : null}
      {error ? (
        <Alert
          severity="error"
          sx={{ mb: 1.5 }}
          action={
            <Button color="inherit" size="small" onClick={load} sx={{ fontWeight: 800 }}>
              Retry
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}
      {data?.truncated ? (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          More than 5,000 orders matched, so the figures cover the latest 5,000. Choose fewer days.
        </Alert>
      ) : null}
      {data?.rowsTruncated ? (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          The list and exports show the latest 2,000 orders. The figures cover all of them.
        </Alert>
      ) : null}

      {/* one strip of numbers */}
      {summary ? (
        <Paper variant="outlined" sx={{ borderRadius: 3, mb: 1.5, borderColor: '#E5E7EB', overflow: 'hidden' }}>
          <Stack direction="row" sx={{ flexWrap: 'wrap', '& > *': { borderRight: '1px solid #EEF2F7' } }}>
            <Stat label="Received" value={summary.received} />
            <Stat label="Accepted" value={summary.accepted} hint={`${summary.acceptanceRate}%`} tone="#15803D" />
            <Stat
              label="Rejected · not answered · cancelled"
              value={`${summary.rejected} · ${summary.expired} · ${summary.cancelledByPlatform}`}
              tone={notGood ? '#B91C1C' : '#111827'}
            />
            <Stat label="Avg. answer time" value={summary.avgResponseSeconds ? seconds(summary.avgResponseSeconds) : '—'} />
            <Stat label="Billed orders" value={summary.billed} hint={`${summary.inProgress} in progress`} />
            <Stat label="Billed total" value={rupees(summary.billedTotal)} tone="#15803D" />
            <Stat label="Items value" value={rupees(summary.itemsValue)} />
            <Stat label="Tax on bills" value={rupees(summary.taxCollected)} hint="tax paid by Zomato / Swiggy not counted" />
          </Stack>
        </Paper>
      ) : null}

      {summary ? (
        <>
          <Tabs
            value={tab}
            onChange={(event, value) => setTab(value)}
            sx={{ minHeight: 36, mb: 1, '& .MuiTab-root': { minHeight: 36, py: 0.5, fontWeight: 700, textTransform: 'none' } }}
          >
            <Tab
              value="orders"
              label={`Orders (${rows.length}${filtered && data.rows.length !== rows.length ? ` of ${data.rows.length}` : ''})`}
            />
            <Tab value="summary" label="Summary" />
          </Tabs>

          {tab === 'orders' ? (
            <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden', borderColor: '#E5E7EB' }}>
              <TableContainer sx={{ maxHeight: 'calc(100vh - 330px)', minHeight: 280 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      {['Received', 'Order', 'Source', 'Outcome', 'Items', 'Order value', 'Bill', 'Bill total', 'Answered in', 'Note'].map(
                        (h) => (
                          <TableCell key={h} sx={{ fontWeight: 800, whiteSpace: 'nowrap', bgcolor: '#F8FAFC' }}>
                            {h}
                          </TableCell>
                        )
                      )}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pageRows.map((row) => {
                      const meta = OUTCOMES[row.outcome] || { label: row.outcome, bg: '#E5E7EB', color: '#374151' };
                      const style = sourceStyle(row.source);
                      return (
                        <TableRow key={row.id} hover>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            {new Date(row.receivedAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{row.orderNo}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Chip
                              size="small"
                              label={row.source}
                              sx={{ bgcolor: style.bg, color: style.color, fontWeight: 800, height: 22 }}
                            />
                            {row.externalId ? (
                              <Typography variant="caption" color="text.secondary" sx={{ ml: 0.75 }}>
                                {row.externalId}
                              </Typography>
                            ) : null}
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Chip
                              size="small"
                              label={meta.label}
                              sx={{ bgcolor: meta.bg, color: meta.color, fontWeight: 800, height: 22 }}
                            />
                          </TableCell>
                          <TableCell>{row.itemCount}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>{rupees(row.total)}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>{row.billNo || '—'}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
                            {row.billTotal != null ? rupees(row.billTotal) : '—'}
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            {row.responseSeconds != null ? seconds(row.responseSeconds) : '—'}
                          </TableCell>
                          <TableCell sx={{ minWidth: 140, color: 'text.secondary' }}>{row.reason || ''}</TableCell>
                        </TableRow>
                      );
                    })}
                    {!pageRows.length ? (
                      <TableRow>
                        <TableCell colSpan={10} sx={{ textAlign: 'center', py: 4, color: 'text.secondary' }}>
                          {filtered ? 'No orders match these filters.' : 'No online orders in this period.'}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </TableContainer>
              <TablePagination
                component="div"
                count={rows.length}
                page={page}
                onPageChange={(event, next) => setPage(next)}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(event) => {
                  setRowsPerPage(Number(event.target.value));
                  setPage(0);
                }}
                rowsPerPageOptions={[25, 50, 100]}
                sx={{ borderTop: '1px solid #EEF2F7' }}
              />
            </Paper>
          ) : (
            <>
              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid size={{ xs: 12, lg: 7 }}>
                  <Panel title="By source" subtitle="Each app in this period">
                    {data.bySource.length ? (
                      <Stack spacing={1.25}>
                        {data.bySource.map((row) => {
                          const style = sourceStyle(row.source);
                          return (
                            <Box key={row.source} sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#F8FAFC' }}>
                              <Stack direction="row" alignItems="center" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
                                <Chip size="small" label={row.source} sx={{ bgcolor: style.bg, color: style.color, fontWeight: 800 }} />
                                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                  {row.received} orders
                                </Typography>
                                <Box sx={{ flex: 1 }} />
                                <Typography sx={{ fontWeight: 900 }}>{rupees(row.billedTotal)}</Typography>
                              </Stack>
                              <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1 }}>
                                <LinearProgress
                                  variant="determinate"
                                  value={Math.min(100, row.acceptanceRate)}
                                  sx={{
                                    flex: 1,
                                    height: 6,
                                    borderRadius: 3,
                                    bgcolor: '#E5E7EB',
                                    '& .MuiLinearProgress-bar': { bgcolor: style.color }
                                  }}
                                />
                                <Typography variant="caption" sx={{ fontWeight: 800 }}>
                                  {row.acceptanceRate}% accepted
                                </Typography>
                              </Stack>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                                Accepted {row.accepted} · Rejected {row.rejected} · Not answered {row.expired} · Cancelled by platform{' '}
                                {row.cancelledByPlatform} · Cancelled after accept {row.cancelledAfterAccept} · Billed {row.billed}
                                {row.avgResponseSeconds ? ` · Answered in ${seconds(row.avgResponseSeconds)}` : ''}
                                {row.avgPrepMinutes ? ` · Ready in ${row.avgPrepMinutes} min` : ''}
                              </Typography>
                            </Box>
                          );
                        })}
                      </Stack>
                    ) : (
                      <Empty text="No online orders in this period." />
                    )}
                  </Panel>
                </Grid>
                <Grid size={{ xs: 12, lg: 5 }}>
                  <Panel title="By day" subtitle="Orders received each day">
                    {data.byDay.length ? (
                      <Stack spacing={0.75} sx={{ maxHeight: 300, overflowY: 'auto', pr: 0.5 }}>
                        {data.byDay.map((day) => (
                          <Stack key={day.date} direction="row" alignItems="center" spacing={1}>
                            <Typography variant="caption" sx={{ width: 50, fontWeight: 700 }}>
                              {prettyDay(day.date)}
                            </Typography>
                            <Box sx={{ flex: 1, height: 14, borderRadius: 1, bgcolor: '#F1F5F9', overflow: 'hidden' }}>
                              <Box sx={{ width: `${(day.received / maxDay) * 100}%`, height: '100%', background: GRADIENT }} />
                            </Box>
                            <Typography variant="caption" sx={{ width: 24, textAlign: 'right', fontWeight: 800 }}>
                              {day.received}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ width: 78, textAlign: 'right' }}>
                              {rupees(day.billedTotal)}
                            </Typography>
                          </Stack>
                        ))}
                      </Stack>
                    ) : (
                      <Empty text="No online orders in this period." />
                    )}
                  </Panel>
                </Grid>
              </Grid>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 4 }}>
                  <Panel title="Payments">
                    {Object.keys(data.payments).length ? (
                      Object.entries(data.payments).map(([method, amount]) => (
                        <Line key={method} label={PAYMENT_LABEL[method] || method} value={rupees(amount)} bold />
                      ))
                    ) : (
                      <Empty text="No bills in this period." />
                    )}
                  </Panel>
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <Panel title="Top items">
                    {data.topItems.length ? (
                      data.topItems.map((item) => (
                        <Line key={item.name} label={`${item.quantity}× ${item.name}`} value={rupees(item.value)} />
                      ))
                    ) : (
                      <Empty text="No accepted orders in this period." />
                    )}
                  </Panel>
                </Grid>
                <Grid size={{ xs: 12, md: 4 }}>
                  <Panel title="Reasons for rejecting">
                    {data.rejectReasons.length ? (
                      data.rejectReasons.map((item) => <Line key={item.reason} label={item.reason} value={item.count} bold />)
                    ) : (
                      <Empty text="No rejected orders." />
                    )}
                  </Panel>
                </Grid>
              </Grid>
            </>
          )}
        </>
      ) : null}
    </Box>
  );
}
