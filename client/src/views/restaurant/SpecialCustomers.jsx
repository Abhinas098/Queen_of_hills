import PropTypes from 'prop-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CakeRoundedIcon from '@mui/icons-material/CakeRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded';
import LocalOfferRoundedIcon from '@mui/icons-material/LocalOfferRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import Pagination from '@mui/material/Pagination';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { deleteSpecialCustomer, fetchSpecialCustomers } from '../../api/specialCustomers';
import { openSnackbar } from '../../store/slices/snackbar';
import { exportReportToExcel } from '../../utils/reportExport';
import SpecialCustomerDialog from './SpecialCustomerDialog';
import SpecialCustomerFilterBar from './SpecialCustomerFilterBar';
import SpecialCustomerSummary from './SpecialCustomerSummary';
import { EMPTY_FILTERS } from './specialCustomerFilters';
import SpecialOfferSettingsDialog from './SpecialOfferSettingsDialog';
import { GRADIENT, formatDayMonth, offerText } from './specialCustomerParts';

const SOON_DAYS = 7;
const NOTHING = { data: [], total: 0, page: 1, pages: 1, pageSize: 50, summary: { total: 0, today: 0, week: 0, used: 0, noOffer: 0 }, soon: { list: [], total: 0 } };
const OCCASION_STYLE = { birthday: { label: 'Birthday', icon: CakeRoundedIcon }, anniversary: { label: 'Anniversary', icon: FavoriteRoundedIcon } };
const showDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// What one occasion gives this year, in words.
function statusText(entry) {
  if (entry.state === 'no-offer') return 'No offer set';
  if (entry.state === 'used') {
    return ['Used this year', showDate(entry.usedOn), entry.usedBillNo && `Bill ${entry.usedBillNo}`].filter(Boolean).join(' · ');
  }
  return entry.state === 'available' ? `${offerText(entry.offer)} · can use it now` : offerText(entry.offer);
}

const STATE_COLOR = {
  available: { bgcolor: '#DCFCE7', color: '#166534' },
  used: { bgcolor: '#E2E8F0', color: '#334155' },
  'no-offer': { bgcolor: '#FEF3C7', color: '#92400E' },
  'not-now': { bgcolor: '#F8FAFC', color: '#334155' }
};

const EXPORT_COLUMNS = [
  { key: 'name', header: 'Name', align: 'left', width: 24 },
  { key: 'phone', header: 'Phone', align: 'left', width: 15 },
  { key: 'birthday', header: 'Birthday', align: 'left', width: 12 },
  { key: 'anniversary', header: 'Anniversary', align: 'left', width: 13 },
  { key: 'offer', header: 'Offer This Year', align: 'left', width: 60 },
  { key: 'whatsapp', header: 'WhatsApp', align: 'left', width: 10 }
];
const whenText = (days) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`);

function CustomerCard({ customer, onEdit, onDelete }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, height: '100%' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, wordBreak: 'break-word' }}>{customer.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {customer.phone}
          </Typography>
        </Box>
        <Stack direction="row">
          <IconButton size="small" onClick={onEdit} aria-label={`Edit ${customer.name}`} sx={{ color: '#BE185D' }}>
            <EditRoundedIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" color="error" onClick={onDelete} aria-label={`Delete ${customer.name}`}>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>
      <Stack spacing={0.75} sx={{ mt: 1.25 }}>
        {(customer.occasions || []).map((entry) => {
          const { label, icon: Icon } = OCCASION_STYLE[entry.occasion];
          return (
            <Box key={entry.occasion} sx={{ px: 1.25, py: 0.75, borderRadius: 2, border: '1px solid', borderColor: 'divider', ...STATE_COLOR[entry.state] }}>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Icon sx={{ fontSize: 16, color: '#BE185D' }} />
                <Typography variant="body2" sx={{ fontWeight: 800, color: 'inherit' }}>
                  {label} · {formatDayMonth(entry.date)}
                </Typography>
              </Stack>
              <Typography variant="caption" sx={{ display: 'block', fontWeight: 600, color: 'inherit', wordBreak: 'break-word' }}>
                {statusText(entry)}
              </Typography>
            </Box>
          );
        })}
      </Stack>
      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
        {customer.offer && <Chip size="small" label={`Own offer: ${offerText(customer.offer)}`} />}
        {customer.whatsappOptIn && <Chip size="small" color="success" variant="outlined" label="WhatsApp" />}
        {Object.entries(customer.greetings || {}).map(([occasion, greeting]) =>
          greeting.error ? (
            <Chip key={occasion} size="small" color="error" variant="outlined" title={greeting.error} label={`${occasion} message failed`} />
          ) : (
            greeting.year && <Chip key={occasion} size="small" variant="outlined" label={`${occasion} message sent ${greeting.year}`} />
          )
        )}
      </Stack>
    </Paper>
  );
}

CustomerCard.propTypes = { customer: PropTypes.object.isRequired, onEdit: PropTypes.func.isRequired, onDelete: PropTypes.func.isRequired };

export default function SpecialCustomers() {
  const dispatch = useDispatch();
  // One page from the server, with the totals over every customer.
  const [result, setResult] = useState(NOTHING);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState('');
  // Counts the requests, so a slow answer to an older one is dropped.
  const latest = useRef(0);
  // null: closed; { customer } to add (customer null) or edit.
  const [formTarget, setFormTarget] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const notify = (message, color = 'success') => dispatch(openSnackbar({ open: true, message, variant: 'alert', alert: { color } }));

  // The search waits for the typing to stop.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const load = useCallback(() => {
    latest.current += 1;
    const request = latest.current;
    setLoadError('');
    setLoading(true);
    return fetchSpecialCustomers({ ...filters, search, page })
      .then((data) => {
        if (request !== latest.current) return;
        setResult({ ...NOTHING, ...data });
        // The last page may be gone after a delete.
        if (data.page && data.page !== page) setPage(data.page);
      })
      .catch((e) => request === latest.current && setLoadError(e?.message || 'Could not load the customers'))
      .finally(() => request === latest.current && setLoading(false));
  }, [filters, search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const { data: shown, summary, soon, total, pages, pageSize } = result;
  const firstShown = total ? (result.page - 1) * pageSize + 1 : 0;

  const handleExport = async () => {
    setExporting(true);
    try {
      // Every customer that matches, not only this page.
      const { data = [] } = await fetchSpecialCustomers({ ...filters, search, all: true });
      await exportReportToExcel({
        title: 'Special Customers',
        subtitle: `${data.length} customer(s)`,
        columns: EXPORT_COLUMNS,
        rows: data.map((c) => ({
          name: c.name,
          phone: c.phone,
          birthday: formatDayMonth(c.birthday),
          anniversary: formatDayMonth(c.anniversary),
          offer: (c.occasions || []).map((o) => `${OCCASION_STYLE[o.occasion].label}: ${statusText(o)}`).join('; '),
          whatsapp: c.whatsappOptIn ? 'Yes' : 'No'
        })),
        fileName: 'Special_Customers.xlsx'
      });
    } catch (e) {
      notify(e?.message || 'Could not export the customers', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteSpecialCustomer(deleteTarget._id);
      setDeleteTarget(null);
      notify('Customer removed');
      load();
    } catch (e) {
      notify(e?.message || 'Could not remove the customer', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} justifyContent="space-between">
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h2" sx={{ fontWeight: 800 }}>
            Special Customers
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Birthday and anniversary offers for the customers listed here
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
          <Button variant="outlined" color="secondary" startIcon={<DownloadRoundedIcon />} onClick={handleExport} disabled={exporting || !total} sx={{ borderRadius: 2 }}>
            Export Excel
          </Button>
          <Button variant="outlined" startIcon={<LocalOfferRoundedIcon />} onClick={() => setSettingsOpen(true)} sx={{ borderRadius: 2 }}>
            Offer Settings
          </Button>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => setFormTarget({ customer: null })}
            sx={{ borderRadius: 2, color: '#fff', background: GRADIENT }}
          >
            Add Customer
          </Button>
        </Stack>
      </Stack>

      {loadError && (
        <Alert severity="error" action={<Button onClick={load}>Retry</Button>}>
          {loadError}
        </Alert>
      )}

      {!loadError && (
        <SpecialCustomerSummary
          summary={summary}
          filters={filters}
          onSelect={(next) => {
            setFilters(next);
            setTyped('');
            setSearch('');
            setPage(1);
          }}
        />
      )}

      {summary.noOffer > 0 && (
        <Alert severity="warning" action={<Button onClick={() => setSettingsOpen(true)}>Offer Settings</Button>}>
          {summary.noOffer} customer(s) have a date with no offer, so nothing will show on their bill. Turn the offer on in Offer
          Settings, or give them their own offer.
        </Alert>
      )}

      {soon.total > 0 && (
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3, bgcolor: '#FDF2F8', borderColor: '#FBCFE8' }}>
          <Typography sx={{ fontWeight: 800, color: '#831843', mb: 1 }}>Today and the next {SOON_DAYS} days</Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
            {soon.list.map(({ customerId, name, occasion, days, date }) => {
              const { label, icon: Icon } = OCCASION_STYLE[occasion];
              return (
                <Chip
                  key={`${customerId}-${occasion}`}
                  icon={<Icon />}
                  label={`${name} · ${label} · ${formatDayMonth(date)} · ${whenText(days)}`}
                  sx={{ bgcolor: days === 0 ? '#BE185D' : '#fff', color: days === 0 ? '#fff' : '#831843', fontWeight: 700, '& .MuiChip-icon': { color: 'inherit' } }}
                />
              );
            })}
            {soon.total > soon.list.length && (
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#831843' }}>
                and {soon.total - soon.list.length} more
              </Typography>
            )}
          </Stack>
        </Paper>
      )}

      <SpecialCustomerFilterBar
        filters={filters}
        search={typed}
        onSearch={setTyped}
        onClear={() => {
          setFilters(EMPTY_FILTERS);
          setTyped('');
          setSearch('');
          setPage(1);
        }}
        onChange={(next) => {
          setFilters(next);
          setPage(1);
        }}
      />

      {loading && (
        <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      )}

      {!loading && !loadError && shown.length === 0 && (
        <Paper variant="outlined" sx={{ p: 5, borderRadius: 3, textAlign: 'center' }}>
          <Typography color="text.secondary">
            {summary.total ? 'No customer matches the search or filters.' : 'No customers yet. Add the ones who should get a birthday or anniversary offer.'}
          </Typography>
        </Paper>
      )}

      <Grid container spacing={2}>
        {shown.map((customer) => (
          <Grid key={customer._id} size={{ xs: 12, sm: 6, lg: 4 }}>
            <CustomerCard customer={customer} onEdit={() => setFormTarget({ customer })} onDelete={() => setDeleteTarget(customer)} />
          </Grid>
        ))}
      </Grid>

      {total > 0 && (
        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems="center" justifyContent="space-between" spacing={1.5}>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
            Showing {firstShown}–{firstShown + shown.length - 1} of {total}
          </Typography>
          {pages > 1 && (
            <Pagination
              count={pages}
              page={result.page}
              disabled={loading}
              siblingCount={0}
              showFirstButton
              showLastButton
              shape="rounded"
              onChange={(e, next) => {
                setPage(next);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </Stack>
      )}

      {formTarget && (
        <SpecialCustomerDialog
          customer={formTarget.customer}
          onClose={() => setFormTarget(null)}
          onSaved={() => {
            setFormTarget(null);
            notify('Customer saved');
            load();
          }}
        />
      )}
      {settingsOpen && (
        <SpecialOfferSettingsDialog
          onClose={() => setSettingsOpen(false)}
          onSaved={() => {
            setSettingsOpen(false);
            notify('Offers saved');
            load();
          }}
        />
      )}
      <Dialog open={Boolean(deleteTarget)} onClose={deleting ? undefined : () => setDeleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Remove customer?</DialogTitle>
        <DialogContent>
          <Typography>{deleteTarget?.name} will no longer get birthday or anniversary offers. Old bills are not changed.</Typography>
        </DialogContent>
        <DialogActions>
          <Button color="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={handleDelete} disabled={deleting}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
