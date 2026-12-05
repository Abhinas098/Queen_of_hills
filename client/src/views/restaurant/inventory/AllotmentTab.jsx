import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MoveToInboxRoundedIcon from '@mui/icons-material/MoveToInboxRounded';
import OutboundRoundedIcon from '@mui/icons-material/OutboundRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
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
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import useAuth from '../../../hooks/useAuth';
import {
  fetchIngredientRatesData,
  fetchLocationMastersData,
  fetchAllotmentsData,
  fetchStoreStockData,
  fetchUnitMastersData,
  createAllotmentEntry,
  updateAllotmentEntry
} from '../../../store/slices/restaurant';
import { openSnackbar } from '../../../store/slices/snackbar';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';
import { DUMMY_ALLOTMENT_ROWS, DUMMY_ITEMS, DUMMY_LOCATIONS } from './inventoryDummyData';

const BRAND = '#DE5A3D';
const GST_SLABS = [0, 5, 12, 18, 28];
const UNITS = ['KG', 'GM', 'L', 'ML', 'PCS'];

function nowLocalDatetime() {
  return toLocalDatetime(new Date());
}
// Shared by nowLocalDatetime() and the edit-mode prefill below — datetime-local inputs expect a
// LOCAL wall-clock string, but Date#toISOString() always returns UTC. Without this offset shift,
// prefilling from a saved UTC timestamp (as the edit dialog used to do directly) shows a time
// shifted by the browser's UTC offset (e.g. 5h30m off in IST) versus what the list row displays via
// toLocaleString(..., { timeZone: 'Asia/Kolkata' }).
function toLocalDatetime(date) {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function normalize(s) {
  return String(s || '').trim().toLowerCase();
}
function rupee(n) {
  return n == null ? '—' : `₹${Number(n).toFixed(2)}`;
}
function round2Client(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
// Per-unit rates need more than 2dp (2026-09-05, mirrors restaurantInventoryLedgerController.js's
// own round6) — row.rate is often a per-BASE-UNIT figure auto-fetched from Store (₹/KG divided down
// to ₹/GM), so a normal ₹50/KG item's rate is ₹0.05/GM; its GST-inclusive rate (₹0.0525/GM) rounds
// straight back down to ₹0.05 at 2dp, silently erasing the GST% before it ever reaches the
// qty-multiplied Amount column. round2Client still handles the final money amount (qty × rate).
function round6Client(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}
// Unit-aware Rate auto-fill (2026-09-05, agent.md) — Store's own rate is always priced per BASE
// unit (GM/ML/PCS: e.g. chicken bought at ₹10/KG is stored there as ₹0.01/GM, so quantities bought
// in different units can be summed). Auto-filling that raw ₹0.01 straight into this dialog's Rate
// field showed a per-GRAM price next to whatever unit (often KG) the allotment is actually being
// recorded in, and Amount = qty × rate came out 1000x too low. Mirrors the same factor table
// restaurantInventoryLedgerController.js's UNIT_TO_BASE uses server-side.
const UNIT_FACTOR = { kg: 1000, gm: 1, g: 1, l: 1000, ltr: 1000, ml: 1, pcs: 1 };
function unitFactor(u) {
  return UNIT_FACTOR[String(u || '').trim().toLowerCase()] || 1;
}
// Converts a rate priced "per 1 fromUnit" into the equivalent price "per 1 toUnit".
function convertRateUnit(rate, fromUnit, toUnit) {
  return round6Client(Number(rate) * (unitFactor(toUnit) / unitFactor(fromUnit)));
}

function AllotDialog({ open, onClose, onSubmit }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [item, setItem] = useState('');
  const [location, setLocation] = useState('');
  const [qty, setQty] = useState('');
  const [datetime, setDatetime] = useState(nowLocalDatetime());

  const canSave = item && location && Number(qty) > 0;

  const handleClose = () => {
    setItem('');
    setLocation('');
    setQty('');
    setDatetime(nowLocalDatetime());
    onClose();
  };

  const handleSubmit = () => {
    if (!canSave) return;
    onSubmit({ item, location, qty: `${qty} kg`, datetime: datetime.replace('T', ' ') });
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${BRAND} 0%, #C2410C 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <OutboundRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Allot to Kitchen</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Transfer store stock to a kitchen section</Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={handleClose} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Grid container spacing={2} sx={{ mt: 0.25 }}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date & Time *</Typography>
              <TextField fullWidth size="small" type="datetime-local" value={datetime} onChange={(e) => setDatetime(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Kitchen Section *</Typography>
              <TextField fullWidth select size="small" value={location} onChange={(e) => setLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {DUMMY_LOCATIONS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item *</Typography>
              <TextField fullWidth select size="small" value={item} onChange={(e) => setItem(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {DUMMY_ITEMS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Quantity *</Typography>
              <TextField fullWidth size="small" type="number" value={qty} onChange={(e) => setQty(e.target.value)}
                inputProps={{ min: 0, step: 'any' }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSave}
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${BRAND} 0%, #C2410C 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          Allot to Kitchen
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Pure UI scaffolding — static DUMMY_ALLOTMENT_ROWS, no persistence (brain.md §23.7). Kept
// byte-for-byte as originally built so every tenant WITHOUT the real ledger flag sees zero change.
function AllotmentTabDummy() {
  const [rows, setRows] = useState(DUMMY_ALLOTMENT_ROWS);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [filterDate, setFilterDate] = useState('');
  const [filterItem, setFilterItem] = useState('');

  const filteredRows = useMemo(
    () =>
      rows.filter((row) => {
        if (filterDate && !row.datetime.startsWith(filterDate)) return false;
        if (filterItem && row.item !== filterItem) return false;
        return true;
      }),
    [rows, filterDate, filterItem]
  );

  const handleAllot = (entry) => {
    setRows((prev) => [{ id: `al-${Date.now()}`, ...entry }, ...prev]);
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: 3, borderRadius: 4, background: `linear-gradient(135deg, ${BRAND} 0%, #C2410C 100%)` }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
              <MoveToInboxRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>Allotment</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>Move stock from Store to a kitchen section</Typography>
            </Box>
          </Stack>
          <Button
            variant="contained"
            size="small"
            startIcon={<OutboundRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => setDialogOpen(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
          >
            Allot to Kitchen
          </Button>
        </Stack>
      </Box>

      {/* Filter Bar */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Date
            </Typography>
            <TextField
              fullWidth
              type="date"
              size="small"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Item
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterItem}
              onChange={(e) => setFilterItem(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Items</MenuItem>
              {DUMMY_ITEMS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
        </Grid>
      </Box>

      {/* Table */}
      <Box
        sx={{
          borderRadius: '24px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)',
          overflow: 'hidden'
        }}
      >
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="medium">
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                {['DATE & TIME', 'ITEM', 'QUANTITY', 'KITCHEN SECTION'].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                    No allotments match these filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRows.map((row) => (
                  <TableRow
                    key={row.id}
                    hover
                    sx={{
                      '& td': { py: 1.6, px: 2.5, borderBottom: '1px solid #F1ECE8' },
                      '&:hover': { bgcolor: '#FCFAF9' },
                      transition: 'background-color 0.15s'
                    }}
                  >
                    <TableCell sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                      {row.datetime}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                      {row.item}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                      {row.qty}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                      {row.location}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <AllotDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={handleAllot} />
    </Stack>
  );
}

// ── REAL ledger version (restaurantInventoryLedgerEnabled tenants only) ────────────────────────

function RealAllotDialog({ open, onClose, ingredientNames, locationNames, storeStock, unitOptions, mode = 'add', initialData = null }) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [qty, setQty] = useState('');
  // Amount (2026-09-05, agent.md) — the TOTAL price for the quantity being allotted, not a
  // per-unit rate. Replaces the old Rate field: typing a per-unit price (e.g. "46" meaning ₹46/KG)
  // into a field scoped to whatever Unit happened to be selected (e.g. GM) was the exact cause of a
  // real 1000x data error (see fixJaggeryRateChaiChunSep2026.js) — a total amount has no unit
  // ambiguity to get wrong. The per-unit `rate` this schema actually stores is derived at submit
  // time as amount / quantity, so every other reader of `rate` (Store, Reports, exports) is
  // unaffected.
  const [amount, setAmount] = useState('');
  const [gstRate, setGstRate] = useState(0);
  const [amountEdited, setAmountEdited] = useState(false);
  // Warn-only fix (2026-09-12, agent.md) — item purchased at more than one rate (e.g. 11 & 12):
  // the Amount auto-fill below can only ever use the LATEST purchase's rate (Store aggregates to
  // one balance row per item+location), so a differently-priced earlier batch is invisible unless
  // flagged. No batch-level tracking added — just surfaces the flag so staff double-check Amount.
  const [rateVaries, setRateVaries] = useState(false);
  const [datetime, setDatetime] = useState(nowLocalDatetime());
  const [saving, setSaving] = useState(false);

  const canSave = item.trim() && fromLocation && toLocation && Number(qty) > 0;
  const amountInclGst = amount !== '' ? round2Client(Number(amount) * (1 + (Number(gstRate) || 0) / 100)) : null;

  const resetFields = () => {
    setItem(''); setUnit(''); setFromLocation(''); setToLocation('');
    setQty(''); setAmount(''); setGstRate(0); setAmountEdited(false); setRateVaries(false); setDatetime(nowLocalDatetime());
  };

  // Prefill for edit mode, or clear when re-opened for a fresh Allot to Section.
  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialData) {
      setItem(initialData.itemName || '');
      setUnit(initialData.unit || '');
      setFromLocation(initialData.fromLocation || '');
      setToLocation(initialData.toLocation || '');
      setQty(String(initialData.quantity ?? ''));
      // Saved data stores a per-unit rate — show it back as the total amount for this row's own
      // quantity (rate and quantity are already in the same unit, per how this dialog now saves).
      setAmount(initialData.rate != null ? String(round2Client(Number(initialData.rate) * Number(initialData.quantity || 0))) : '');
      setGstRate(Number(initialData.gstRate) || 0);
      setAmountEdited(true); // don't let the auto-fetch effect below clobber the saved amount
      setDatetime(initialData.date ? toLocalDatetime(initialData.date) : nowLocalDatetime());
    } else {
      resetFields();
    }
  }, [open, mode, initialData]);

  // Amount auto-fetched from the item's latest Store purchase rate × the quantity being allotted
  // (matched by item + From Store Location) — editable by the user via the Amount field below,
  // which then stops this from overwriting it. Unit-aware (2026-09-05): Store's rate is always per
  // BASE unit, so it's converted to whatever Unit is currently selected before multiplying by Qty —
  // and re-converts live if Unit or Qty change, so the Amount shown always reflects what this
  // specific line is really worth. If Unit hasn't been picked yet, it defaults to Store's own unit.
  useEffect(() => {
    if (amountEdited) return;
    if (!item.trim() || !fromLocation) { setAmount(''); setGstRate(0); setRateVaries(false); return; }
    const match = (storeStock || []).find(
      (r) => normalize(r.item) === normalize(item) && normalize(r.location) === normalize(fromLocation)
    );
    if (!match || match.rateExclGst == null) { setAmount(''); setGstRate(0); setRateVaries(false); return; }
    if (!unit && match.unit) { setUnit(match.unit); return; } // effect re-runs once `unit` lands
    const perUnitRate = convertRateUnit(match.rateExclGst, match.unit, unit);
    const q = Number(qty) || 0;
    setAmount(q > 0 ? String(round2Client(perUnitRate * q)) : '');
    setGstRate(Number(match.gstRate) || 0);
    setRateVaries(!!match.rateVaries);
  }, [item, fromLocation, storeStock, unit, qty, amountEdited]);

  const handleClose = () => {
    resetFields();
    onClose();
  };

  const handleSubmit = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const q = Number(qty) || 0;
      // Schema stores a per-unit rate (Store/Reports/exports all read it that way) — derived here
      // from the total Amount the user actually typed, not asked for directly.
      const effectiveRate = q > 0 && amount !== '' ? round6Client(Number(amount) / q) : 0;
      const payload = {
        itemName: item.trim(), unit, fromLocation, toLocation,
        quantity: q, date: datetime,
        rate: effectiveRate, gstRate: Number(gstRate) || 0,
      };
      if (mode === 'edit' && initialData?.id) {
        await dispatch(updateAllotmentEntry({ id: initialData.id, payload })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Allotment updated', severity: 'success' }));
      } else {
        await dispatch(createAllotmentEntry(payload)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Item allotted to section', severity: 'success' }));
      }
      handleClose();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Allotment failed', severity: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${BRAND} 0%, #C2410C 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <OutboundRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{mode === 'edit' ? 'Edit Allotment' : 'Allot to Section'}</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Move store stock to a section</Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={handleClose} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Grid container spacing={2} sx={{ mt: 0.25 }}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date & Time *</Typography>
              <TextField fullWidth size="small" type="datetime-local" value={datetime} onChange={(e) => setDatetime(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item *</Typography>
              <Autocomplete
                freeSolo
                size="small"
                options={ingredientNames}
                inputValue={item}
                onInputChange={(_, v) => setItem(v)}
                renderInput={(params) => <TextField {...params} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />}
              />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Store Location *</Typography>
              <TextField fullWidth select size="small" value={fromLocation} onChange={(e) => setFromLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {locationNames.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Section *</Typography>
              <TextField fullWidth select size="small" value={toLocation} onChange={(e) => setToLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {locationNames.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Unit</Typography>
              <TextField fullWidth select size="small" value={unit} onChange={(e) => setUnit(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                <MenuItem value=""><em>—</em></MenuItem>
                {unitOptions.map((u) => <MenuItem key={u} value={u}>{u}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Quantity *</Typography>
              <TextField fullWidth size="small" type="number" value={qty} onChange={(e) => setQty(e.target.value)}
                inputProps={{ min: 0, step: 'any' }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Amount (excl. GST)</Typography>
              <TextField fullWidth size="small" type="number" value={amount}
                onChange={(e) => { setAmount(e.target.value); setAmountEdited(true); }}
                placeholder="Total price for the above quantity"
                inputProps={{ min: 0, step: 'any' }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
          {rateVaries && (
            <Grid size={12}>
              <Alert severity="warning" sx={{ borderRadius: 2, fontSize: 12.5 }}>
                {item.trim()} has been purchased at more than one rate. The Amount above was
                auto-filled using the LATEST purchase rate — please verify it matches the actual
                batch you're allotting from before saving.
              </Alert>
            </Grid>
          )}
          <Grid size={{ xs: 12, sm: 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>GST %</Typography>
              <TextField fullWidth select size="small" value={gstRate}
                onChange={(e) => { setGstRate(e.target.value); setAmountEdited(true); }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {GST_SLABS.map((slab) => <MenuItem key={slab} value={slab}>{slab}%</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Amount (incl. GST)</Typography>
              <TextField fullWidth size="small" disabled value={amountInclGst != null ? amountInclGst : ''}
                placeholder="—" sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#f1f5f9', borderRadius: 2 } }} />
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSave || saving}
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${BRAND} 0%, #C2410C 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {saving ? 'Saving…' : mode === 'edit' ? 'Save Changes' : 'Allot to Section'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AllotmentTabReal() {
  const dispatch = useDispatch();
  const { allotments, ingredientRates, locationMasters, storeStock, unitMasters } = useSelector((s) => s.restaurant);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);

  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterItem, setFilterItem] = useState('');
  const [filterSection, setFilterSection] = useState('');
  // Exact GST-rate filter (2026-09-05, matches StoreTab's 2026-09-04 fix) — '' means all rates.
  const [filterGst, setFilterGst] = useState('');

  useEffect(() => {
    dispatch(fetchAllotmentsData());
    dispatch(fetchIngredientRatesData());
    dispatch(fetchLocationMastersData());
    dispatch(fetchStoreStockData());
    dispatch(fetchUnitMastersData());
  }, [dispatch]);

  const ingredientNames = useMemo(() => (ingredientRates || []).map((r) => r.itemName), [ingredientRates]);
  const locationNames = useMemo(() => (locationMasters || []).map((l) => l.name), [locationMasters]);
  // Real Unit Master (agent.md §9 / brain.md §138.10-12) — no hardcoded fallback list, same
  // convention as ReceiptNoteDialog: no units configured means an empty dropdown.
  const unitOptions = useMemo(() => (unitMasters || []).map((u) => u.name), [unitMasters]);

  const filteredRows = useMemo(
    () =>
      (allotments || []).filter((row) => {
        const rowDate = String(row.date || '').slice(0, 10);
        if (filterDateFrom && rowDate < filterDateFrom) return false;
        if (filterDateTo && rowDate > filterDateTo) return false;
        if (filterItem && row.itemName !== filterItem) return false;
        if (filterSection && row.toLocation !== filterSection) return false;
        if (filterGst !== '' && Number(row.gstRate) !== Number(filterGst)) return false;
        return true;
      }),
    [allotments, filterDateFrom, filterDateTo, filterItem, filterSection, filterGst]
  );

  // Pagination (agent.md-style default 10, options 50/100/200/All) — reset to page 0 whenever a
  // filter narrows or widens the result set, so page 3 of an old filter doesn't strand the user.
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  useEffect(() => { setPage(0); }, [filterDateFrom, filterDateTo, filterItem, filterSection, filterGst]);
  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? filteredRows : filteredRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [filteredRows, page, rowsPerPage]
  );

  const itemOptions = useMemo(() => Array.from(new Set((allotments || []).map((r) => r.itemName))).sort(), [allotments]);
  const sectionOptions = useMemo(() => Array.from(new Set((allotments || []).map((r) => r.toLocation).filter(Boolean))).sort(), [allotments]);
  // Only the GST rates actually present on some item, not the full slab list — same convention as
  // StoreTab's GST filter.
  const gstOptions = useMemo(
    () => Array.from(new Set((allotments || []).map((r) => r.gstRate).filter((v) => v != null))).sort((a, b) => a - b),
    [allotments]
  );

  // Footer totals (2026-09-04) — Rate here is per-unit, not a line amount, so the total is
  // quantity × rate summed across every filtered row, excl./incl. GST separately.
  const totalAmountExclGst = useMemo(
    () => round2Client(filteredRows.reduce((sum, r) => sum + (Number(r.quantity) || 0) * (Number(r.rate) || 0), 0)),
    [filteredRows]
  );
  const totalAmountInclGst = useMemo(
    () => round2Client(filteredRows.reduce((sum, r) => {
      const rateIncl = r.rate != null ? round6Client(r.rate * (1 + (Number(r.gstRate) || 0) / 100)) : 0;
      return sum + (Number(r.quantity) || 0) * rateIncl;
    }, 0)),
    [filteredRows]
  );

  const openAddDialog = () => { setEditingRow(null); setDialogOpen(true); };
  const openEditDialog = (row) => { setEditingRow(row); setDialogOpen(true); };
  const closeDialog = () => { setDialogOpen(false); setEditingRow(null); };

  const [exporting, setExporting] = useState(false);

  // Real .xlsx export (2026-09-05), not a raw CSV — same fix as KotRegister/BillingRegister
  // (2026-08-22): a CSV has no per-cell type metadata, so Excel's importer guesses at open time and
  // sometimes guesses wrong (garbled "—" placeholders when the CSV isn't opened as UTF-8, a date
  // string blown out to "########" when it's mis-detected as a full datetime). A real .xlsx carries
  // an explicit type per cell, so Excel renders exactly what's given, no guessing.
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `allotments${filterDateFrom ? `-${filterDateFrom}` : ''}${filterDateTo ? `-to-${filterDateTo}` : ''}.xlsx`,
        sheetName: 'Allotments',
        title: 'Allotments',
        subtitle: filterDateFrom || filterDateTo ? `Date Range: ${filterDateFrom || '—'} to ${filterDateTo || '—'}` : 'Date Range: All',
        columns: [
          { key: 'dateTime',        header: 'Date & Time',       align: 'left',   width: 16 },
          { key: 'item',            header: 'Item',              align: 'left',   width: 18 },
          { key: 'from',            header: 'From',              align: 'left',   width: 12 },
          { key: 'qty',             header: 'Qty',                align: 'left',   width: 12 },
          { key: 'section',         header: 'Section',           align: 'left',   width: 12 },
          { key: 'amountExclGst',   header: 'Amount Excl. GST',  align: 'right',  width: 14 },
          { key: 'gstRate',         header: 'GST %',             align: 'center', width: 8  },
          { key: 'amountInclGst',   header: 'Amount Incl. GST',  align: 'right',  width: 14 },
        ],
        rows: filteredRows.map((row) => {
          const rateInclGst = row.rate != null ? round6Client(row.rate * (1 + (Number(row.gstRate) || 0) / 100)) : null;
          const qty = Number(row.quantity) || 0;
          const amountExclGst = row.rate != null ? round2Client(qty * row.rate) : null;
          const amountInclGst = rateInclGst != null ? round2Client(qty * rateInclGst) : null;
          return {
            dateTime: new Date(row.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
            item: row.itemName,
            from: row.fromLocation,
            qty: formatQty(row.quantity, row.unit),
            section: row.toLocation,
            amountExclGst: amountExclGst != null ? amountExclGst.toFixed(2) : '—',
            gstRate: row.gstRate != null ? `${row.gstRate}%` : '—',
            amountInclGst: amountInclGst != null ? amountInclGst.toFixed(2) : '—',
          };
        }),
        totalsRow: {
          section: 'Total Amount',
          amountExclGst: totalAmountExclGst.toFixed(2),
          amountInclGst: totalAmountInclGst.toFixed(2),
        },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)', boxShadow: '0 6px 20px -4px rgba(222,90,61,0.22)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <MoveToInboxRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em' }}>Allotment</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>Move stock from Store to a section</Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button
              variant="outlined"
              size="small"
              startIcon={<DownloadRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleExport}
              disabled={filteredRows.length === 0 || exporting}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#fff', borderColor: 'rgba(255,255,255,0.4)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.08)' } }}
            >
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<OutboundRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={openAddDialog}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
            >
              Allot to Section
            </Button>
          </Stack>
        </Stack>
      </Box>

      {/* Filter Bar */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Grid container spacing={2} alignItems="center">
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              From Date
            </Typography>
            <TextField
              fullWidth
              type="date"
              size="small"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              To Date
            </Typography>
            <TextField
              fullWidth
              type="date"
              size="small"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              InputLabelProps={{ shrink: true }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Item
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterItem}
              onChange={(e) => setFilterItem(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Items</MenuItem>
              {itemOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Section
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterSection}
              onChange={(e) => setFilterSection(e.target.value)}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '14px',
                  bgcolor: '#F8FAFC',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  '& fieldset': { borderColor: '#E2E8F0' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' }
                }
              }}
            >
              <MenuItem value="">All Sections</MenuItem>
              {sectionOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', fontSize: 10, display: 'block', mb: 0.75 }}>GST</Typography>
            <TextField fullWidth select size="small" value={filterGst} onChange={(e) => setFilterGst(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}>
              <MenuItem value="">All Rates</MenuItem>
              {gstOptions.map((rate) => <MenuItem key={rate} value={rate}>{rate}%</MenuItem>)}
            </TextField>
          </Grid>
        </Grid>
      </Box>

      {/* Table */}
      <Box
        sx={{
          borderRadius: '24px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)',
          overflow: 'hidden'
        }}
      >
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="medium">
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                {['DATE & TIME', 'ITEM', 'FROM LOCATION', 'QTY', 'TO SECTION', 'AMOUNT (EXCL. GST)', 'GST %', 'AMOUNT (INCL. GST)', 'ACTIONS'].map((h) => (
                  <TableCell
                    key={h}
                    align={h === 'ACTIONS' ? 'right' : 'left'}
                    sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: h === 'ACTIONS' ? 2.5 : 2, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}
                  >
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                    No allotments match these filters.
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((row) => {
                  const qty = Number(row.quantity) || 0;
                  const rateInclGst = row.rate != null ? round6Client(row.rate * (1 + (Number(row.gstRate) || 0) / 100)) : null;
                  const amountExclGst = row.rate != null ? round2Client(qty * row.rate) : null;
                  const amountInclGst = rateInclGst != null ? round2Client(qty * rateInclGst) : null;
                  return (
                    <TableRow
                      key={row.id}
                      hover
                      sx={{
                        '& td': { py: 1.6, px: 2, borderBottom: '1px solid #F1ECE8' },
                        '&:hover': { bgcolor: '#FCFAF9' },
                        transition: 'background-color 0.15s'
                      }}
                    >
                      <TableCell sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                        {new Date(row.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                        {row.itemName}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                        {row.fromLocation}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A', whiteSpace: 'nowrap' }}>
                        {formatQty(row.quantity, row.unit)}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                        {row.toLocation}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
                        {rupee(amountExclGst)}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569' }}>
                        {row.gstRate != null ? `${row.gstRate}%` : <Typography variant="caption" color="text.disabled">—</Typography>}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.90rem', fontWeight: 900, color: '#0F766E', whiteSpace: 'nowrap' }}>
                        {rupee(amountInclGst)}
                      </TableCell>
                      <TableCell align="right" sx={{ px: 2.5 }}>
                        <IconButton
                          size="small"
                          onClick={() => openEditDialog(row)}
                          sx={{
                            width: 30,
                            height: 30,
                            borderRadius: '8px',
                            bgcolor: '#FFFBEB',
                            color: '#D97706',
                            '&:hover': { bgcolor: '#FEF3C7' }
                          }}
                        >
                          <EditRoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
              {filteredRows.length > 0 && (
                <TableRow sx={{ bgcolor: `${BRAND}0D`, '& td': { borderTop: `2px solid ${BRAND}33` } }}>
                  <TableCell colSpan={5} sx={{ fontSize: 12, fontWeight: 800 }}>Total Amount</TableCell>
                  <TableCell sx={{ fontSize: 12, fontWeight: 800 }}>{rupee(totalAmountExclGst)}</TableCell>
                  <TableCell />
                  <TableCell sx={{ fontSize: 12, fontWeight: 800 }}>{rupee(totalAmountInclGst)}</TableCell>
                  <TableCell />
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {filteredRows.length > 0 && (
          <TablePagination
            component="div"
            count={filteredRows.length}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => { setRowsPerPage(Number(e.target.value)); setPage(0); }}
            rowsPerPageOptions={[10, 50, 100, 200, { label: 'All', value: -1 }]}
            labelRowsPerPage="Show:"
            sx={{
              borderTop: '1px solid rgba(148,163,184,0.15)',
              '& .MuiTablePagination-select': { fontWeight: 700, fontSize: 13 },
              '& .MuiTablePagination-displayedRows': { fontSize: 13 },
            }}
          />
        )}
      </Box>

      <RealAllotDialog
        open={dialogOpen}
        onClose={closeDialog}
        ingredientNames={ingredientNames}
        locationNames={locationNames}
        storeStock={storeStock}
        unitOptions={unitOptions}
        mode={editingRow ? 'edit' : 'add'}
        initialData={editingRow}
      />
    </Stack>
  );
}

export default function AllotmentTab() {
  const { modules } = useAuth();
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  return ledgerEnabled ? <AllotmentTabReal /> : <AllotmentTabDummy />;
}
