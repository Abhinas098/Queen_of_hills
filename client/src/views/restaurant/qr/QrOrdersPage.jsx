import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';

import { fetchPendingServiceRequests, fetchQrOrders, markServiceRequestDone } from '../../../api/qrOrdering';
import QrOrderCard, { ORDER_STATUS, rupees } from './QrOrderCard';
import QrKotDialog from './QrKotDialog';
import { CARD_GRID } from './QrParts';
import QrReviews from './QrReviews';
import ServiceCard from './ServiceCard';
import useQrActions from './useQrActions';
import useLiveRefresh from '../../../hooks/useLiveRefresh';

const PERIODS = [
  { value: 24, label: 'Last 24 hours' },
  { value: 72, label: 'Last 3 days' },
  { value: 168, label: 'Last 7 days' },
  { value: 744, label: 'Last 31 days' }
];
const STATUS_TABS = [{ key: '', label: 'All' }, ...Object.entries(ORDER_STATUS).map(([key, value]) => ({ key, label: value.label }))];
const PAGE = 48;
const NO_FILTERS = { status: '', table: '', via: '', payment: '', search: '', sort: 'newest' };

const matches = (row, filters) => {
  if (filters.table && row.tableName !== filters.table) return false;
  if (filters.via && row.via !== filters.via) return false;
  if (filters.payment === 'counter' && row.payment?.method === 'upi') return false;
  if (filters.payment === 'upi' && row.payment?.method !== 'upi') return false;
  if (filters.payment === 'check' && !row.payment?.upiRef) return false;
  const term = filters.search.trim().toLowerCase();
  if (!term) return true;
  return [row.requestNo, row.orderNo, row.tableName, row.customerName, row.customerPhone, ...row.items.map((i) => i.name)]
    .join(' ')
    .toLowerCase()
    .includes(term);
};

function Filter({ label, value, onChange, options }) {
  return (
    <Stack spacing={0.5} sx={{ flex: '1 1 130px' }}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField
        select
        size="small"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        slotProps={{ select: { displayEmpty: true }, htmlInput: { 'aria-label': label } }}
      >
        {options.map(([key, text]) => (
          <MenuItem key={key} value={key}>
            {text}
          </MenuItem>
        ))}
      </TextField>
    </Stack>
  );
}

// Everything customers sent from their phones: orders, with what happened to each, and open requests.
export default function QrOrdersPage() {
  const [rows, setRows] = useState(null);
  const [requests, setRequests] = useState([]);
  const [hours, setHours] = useState(24);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [error, setError] = useState('');
  const [view, setView] = useState('orders');
  const [moreFilters, setMoreFilters] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([fetchQrOrders({ hours }), fetchPendingServiceRequests({ all: true })])
        .then(([orders, service]) => {
          setRows(orders || []);
          setRequests(service || []);
          setError('');
        })
        .catch((failure) => setError(failure?.message || 'Could not load the orders')),
    [hours]
  );
  const { busyId, message, setMessage, printing, setPrinting, accept, reject, makeBill } = useQrActions(load);

  // A live message reads at once; the timer is for screens that missed one.
  useLiveRefresh(load, 15000);

  const done = async (request) => {
    try {
      const result = await markServiceRequestDone(request.id);
      setMessage({ severity: 'success', text: result.message });
    } catch (failure) {
      setMessage({ severity: 'error', text: failure?.message || 'Could not do that' });
    }
    load();
  };

  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const all = useMemo(() => rows || [], [rows]);
  const base = useMemo(() => all.filter((row) => matches(row, filters)), [all, filters]);
  const shown = useMemo(() => {
    const list = base.filter((row) => !filters.status || row.status === filters.status);
    if (filters.sort === 'oldest') list.reverse();
    if (filters.sort === 'amount') list.sort((a, b) => (b.estimate?.total || 0) - (a.estimate?.total || 0));
    return list;
  }, [base, filters.status, filters.sort]);
  const tables = useMemo(
    () => [...new Set(all.map((r) => r.tableName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [all]
  );
  const accepted = all.filter((r) => r.status === 'accepted');
  const filtered = Object.keys(NO_FILTERS).some((key) => filters[key] !== NO_FILTERS[key]);
  // Long histories are drawn a screenful at a time.
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [filters, hours]);
  const figures = [
    { label: 'Pending', value: all.filter((r) => r.status === 'new').length, color: '#d97706' },
    { label: 'Requests', value: requests.length, color: '#1d63c9' },
    { label: 'Accepted', value: accepted.length, color: '#15803d' },
    { label: 'Value', value: rupees(accepted.reduce((sum, r) => sum + (r.estimate?.total || 0), 0)), color: '#14342b' }
  ];

  return (
    <Box sx={{ p: { xs: 1, sm: 2 } }}>
      <Stack spacing={1.5}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1.25}
          alignItems={{ xs: 'stretch', md: 'center' }}
          sx={{
            px: { xs: 1.5, sm: 2 },
            py: 1.25,
            borderRadius: 3,
            color: '#fff',
            background: 'linear-gradient(135deg, #14342b 0%, #2b6150 100%)'
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
            <QrCode2RoundedIcon />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#fff', lineHeight: 1.25 }}>QR Table Orders</Typography>
              <Typography noWrap sx={{ fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>
                Orders and requests from guests&apos; phones · live
              </Typography>
            </Box>
            <IconButton aria-label="Refresh" onClick={load} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)', borderRadius: 2 }}>
              <RefreshRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 0.75 }}>
            {figures.map((figure) => (
              <Box
                key={figure.label}
                sx={{ px: { xs: 0.75, sm: 1.5 }, py: 0.5, minWidth: { md: 92 }, borderRadius: 2, bgcolor: '#fff', textAlign: 'center' }}
              >
                <Typography noWrap sx={{ fontSize: { xs: 14, sm: 17 }, fontWeight: 800, color: figure.color, lineHeight: 1.25 }}>
                  {figure.value}
                </Typography>
                <Typography noWrap sx={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                  {figure.label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Stack>

        <Tabs
          value={view}
          onChange={(e, value) => setView(value)}
          sx={{
            minHeight: 36,
            borderBottom: 1,
            borderColor: 'divider',
            '& .MuiTab-root': { minHeight: 36, py: 0.5, textTransform: 'none', fontWeight: 700 }
          }}
        >
          <Tab value="orders" label="Orders" />
          <Tab value="reviews" label="Guest reviews" />
        </Tabs>

        {view === 'reviews' && <QrReviews />}

        {view === 'orders' && (
          <>
            {requests.length > 0 && (
              <Box sx={CARD_GRID}>
                {requests.map((request) => (
                  <ServiceCard key={request.id} request={request} onDone={done} onMakeBill={makeBill} />
                ))}
              </Box>
            )}

            <Box>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ xs: 'stretch', md: 'center' }}>
                <Stack direction="row" spacing={0.5} sx={{ overflowX: 'auto', flex: 1, '&::-webkit-scrollbar': { display: 'none' } }}>
                  {STATUS_TABS.map((tab) => {
                    const count = base.filter((row) => !tab.key || row.status === tab.key).length;
                    const on = filters.status === tab.key;
                    return (
                      <ButtonBase
                        key={tab.key}
                        aria-pressed={on}
                        onClick={() => set('status')(tab.key)}
                        sx={{
                          px: 1.5,
                          py: 0.6,
                          flexShrink: 0,
                          borderRadius: 99,
                          fontSize: 12.5,
                          fontWeight: 700,
                          border: '1px solid',
                          borderColor: on ? '#14342b' : 'divider',
                          bgcolor: on ? '#14342b' : '#fff',
                          color: on ? '#fff' : 'text.secondary'
                        }}
                      >
                        {tab.label} {count}
                      </ButtonBase>
                    );
                  })}
                </Stack>
                <Stack direction="row" spacing={1}>
                  <TextField
                    size="small"
                    value={filters.search}
                    onChange={(e) => set('search')(e.target.value)}
                    placeholder="Name, phone, order or item"
                    sx={{ flex: 1, width: { md: 250 }, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchRoundedIcon fontSize="small" />
                          </InputAdornment>
                        )
                      },
                      htmlInput: { 'aria-label': 'Search' }
                    }}
                  />
                  <Button
                    variant={moreFilters ? 'contained' : 'outlined'}
                    color="secondary"
                    startIcon={<TuneRoundedIcon />}
                    onClick={() => setMoreFilters((v) => !v)}
                    sx={{ borderRadius: 2 }}
                  >
                    Filters
                  </Button>
                </Stack>
              </Stack>
              <Collapse in={moreFilters} unmountOnExit>
                <Stack
                  direction="row"
                  spacing={1.25}
                  flexWrap="wrap"
                  useFlexGap
                  alignItems="flex-end"
                  sx={{ mt: 1.25, p: 1.5, borderRadius: 2.5, border: 1, borderColor: 'divider', bgcolor: '#fff' }}
                >
                  <Filter
                    label="Period"
                    value={hours}
                    onChange={(v) => setHours(Number(v))}
                    options={PERIODS.map((p) => [p.value, p.label])}
                  />
                  <Filter
                    label="Table"
                    value={filters.table}
                    onChange={set('table')}
                    options={[['', 'All tables'], ...tables.map((t) => [t, t])]}
                  />
                  <Filter
                    label="Ordered by"
                    value={filters.via}
                    onChange={set('via')}
                    options={[
                      ['', 'QR and NFC'],
                      ['qr', 'QR code'],
                      ['nfc', 'NFC tag']
                    ]}
                  />
                  <Filter
                    label="Payment"
                    value={filters.payment}
                    onChange={set('payment')}
                    options={[
                      ['', 'Any'],
                      ['counter', 'At the counter'],
                      ['upi', 'By UPI'],
                      ['check', 'UPI to be checked']
                    ]}
                  />
                  <Filter
                    label="Sort"
                    value={filters.sort}
                    onChange={set('sort')}
                    options={[
                      ['newest', 'Newest first'],
                      ['oldest', 'Oldest first'],
                      ['amount', 'Highest amount']
                    ]}
                  />
                  {filtered && (
                    <Button color="secondary" onClick={() => setFilters(NO_FILTERS)}>
                      Clear
                    </Button>
                  )}
                </Stack>
              </Collapse>
            </Box>

            {error && <Alert severity="error">{error}</Alert>}
            {!rows && !error && <LinearProgress />}
            {rows && !shown.length && (
              <Stack
                alignItems="center"
                spacing={1}
                sx={{ py: 5, border: '2px dashed', borderColor: 'divider', borderRadius: 3, color: 'text.secondary' }}
              >
                <ReceiptLongRoundedIcon sx={{ fontSize: 36, opacity: 0.5 }} />
                <Typography sx={{ fontWeight: 700 }}>
                  {all.length ? 'No orders match these filters.' : 'No table orders in this period.'}
                </Typography>
              </Stack>
            )}
            <Box sx={CARD_GRID}>
              {shown.slice(0, limit).map((request) => (
                <QrOrderCard
                  key={request.id}
                  request={request}
                  busy={busyId === request.id}
                  onAccept={accept}
                  onReject={reject}
                  onPrint={setPrinting}
                />
              ))}
            </Box>
            {shown.length > limit && (
              <Button variant="outlined" onClick={() => setLimit((n) => n + PAGE)} sx={{ alignSelf: 'center' }}>
                Show more ({shown.length - limit} left)
              </Button>
            )}
          </>
        )}
      </Stack>
      <Snackbar
        open={Boolean(message)}
        autoHideDuration={4000}
        onClose={() => setMessage(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        {message ? (
          <Alert severity={message.severity} variant="filled" onClose={() => setMessage(null)}>
            {message.text}
          </Alert>
        ) : undefined}
      </Snackbar>
      {printing && <QrKotDialog request={printing} onClose={() => setPrinting(null)} />}
    </Box>
  );
}
