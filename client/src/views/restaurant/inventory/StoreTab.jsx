import { Fragment, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import AssignmentReturnRoundedIcon from '@mui/icons-material/AssignmentReturnRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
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
  fetchStoreStockData,
  fetchUnitMastersData,
  createStoreTransferEntry,
  createReturnSpoilageEntry
} from '../../../store/slices/restaurant';
import { openSnackbar } from '../../../store/slices/snackbar';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';
import { DUMMY_ITEMS, DUMMY_LOCATIONS, DUMMY_STORE_ROWS, STOCK_STATUS } from './inventoryDummyData';

const BRAND = '#DE5A3D';
const UNITS = ['KG', 'GM', 'L', 'ML', 'PCS'];
const GST_SLABS = [0, 5, 12, 18, 28];
const STATUS_PRIORITY = { critical: 3, low: 2, adequate: 1 };
// Fixed % widths for the Store table's 9 columns, shared between the outer table and the nested
// per-location table rendered inside each expanded group's Collapse — the two are separate <table>
// elements (MUI's standard collapsible-row pattern), so without matching explicit widths each one
// auto-sizes its columns independently and child rows visibly drift out of alignment with the
// group header row above them.
const STORE_COL_WIDTHS = ['11%', '9%', '15%', '9%', '11%', '9%', '9%', '6%', '9%', '12%'];

function normalize(s) {
  return String(s || '').trim().toLowerCase();
}

function round2Client(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
// Per-unit rates need more than 2dp (2026-09-05, mirrors restaurantInventoryLedgerController.js's
// own round6 / AllotmentTab.jsx's own round6Client) — a rate priced per BASE unit (₹/GM) has its
// GST-inclusive figure rounded right back down to the excl.-GST figure at 2dp (e.g. ₹0.0105 → ₹0.01),
// silently erasing the GST% in the Return/Spoilage dialog's own Rate (incl. GST) preview.
function round6Client(n) {
  return Math.round((Number(n) || 0) * 1e6) / 1e6;
}
// Unit-aware Rate auto-fill (2026-09-05, agent.md, same fix as AllotmentTab.jsx) — Store's own rate
// is always priced per BASE unit (GM/ML/PCS: chicken bought at ₹10/KG is stored there as ₹0.01/GM),
// so auto-filling it straight into the Return/Spoilage dialog showed a per-GRAM price next to
// whatever unit (often KG) was actually selected, undercounting the recorded value 1000x.
const UNIT_FACTOR = { kg: 1000, gm: 1, g: 1, l: 1000, ltr: 1000, ml: 1, pcs: 1 };
function unitFactor(u) {
  return UNIT_FACTOR[String(u || '').trim().toLowerCase()] || 1;
}
// Converts a rate priced "per 1 fromUnit" into the equivalent price "per 1 toUnit".
function convertRateUnit(rate, fromUnit, toUnit) {
  return round6Client(Number(rate) * (unitFactor(toUnit) / unitFactor(fromUnit)));
}

// Store's rate columns are ₹-per-base-unit (per GM/ML — RestaurantInventoryLedgerController pairs
// the purchase rate with the base-unit quantity), while the Qty column is SI-formatted for display
// (formatQty converts GM/ML up to kg/L past 1000). Showing the raw per-base-unit rate next to an
// SI-converted quantity read as "the price of 1 ml" beside "8.5 kg" of stock — what the table needs
// is the *total value* of the quantity actually held, which is a plain multiply since qty and rate
// share the same base unit already (no conversion needed).
function totalValue(qty, rate) {
  return rate != null ? round2Client((Number(qty) || 0) * Number(rate)) : null;
}

// Store balance rows are one-per-(item, location, party) — the same item routinely appears
// several times (e.g. "Cha pata" held in both "main location" and "store 2"). Grouping by item
// and collapsing behind an expand toggle keeps the table scannable at a glance while the raw
// per-location/party breakdown stays one click away.
function groupRowsByItem(rows) {
  const map = new Map();
  rows.forEach((row) => {
    if (!map.has(row.item)) map.set(row.item, []);
    map.get(row.item).push(row);
  });
  return Array.from(map.entries()).map(([item, itemRows]) => ({ item, rows: itemRows }));
}

function uniqueValues(rows, key) {
  return Array.from(new Set(rows.map((r) => r[key]).filter((v) => v != null && v !== '')));
}

function worstStatus(rows) {
  let worst = null;
  rows.forEach((r) => {
    if (r.status && (!worst || (STATUS_PRIORITY[r.status] || 0) > (STATUS_PRIORITY[worst] || 0))) worst = r.status;
  });
  return worst;
}

function summarizeQty(rows) {
  const byUnit = new Map();
  rows.forEach((r) => {
    const u = r.unit || '';
    byUnit.set(u, (byUnit.get(u) || 0) + (Number(r.qty) || 0));
  });
  return Array.from(byUnit.entries()).map(([u, q]) => formatQty(q, u)).join(', ');
}

function TransferDialog({ open, onClose, onSubmit }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [item, setItem] = useState('');
  const [location, setLocation] = useState('');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState('');

  const canSave = item && location && Number(qty) > 0;

  const handleClose = () => {
    setItem('');
    setLocation('');
    setQty('');
    setDate('');
    onClose();
  };

  const handleSubmit = () => {
    if (!canSave) return;
    onSubmit({ item, location, qty: `${qty} kg`, date: date || new Date().toISOString().slice(0, 10) });
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${BRAND} 0%, #0E7490 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <SwapHorizRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Transfer Stock</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Move an item to a location</Typography>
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
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item *</Typography>
              <TextField fullWidth select size="small" value={item} onChange={(e) => setItem(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {DUMMY_ITEMS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Location *</Typography>
              <TextField fullWidth select size="small" value={location} onChange={(e) => setLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {DUMMY_LOCATIONS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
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
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
              <TextField fullWidth size="small" type="date" value={date} onChange={(e) => setDate(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSave}
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${BRAND} 0%, #0E7490 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          Transfer
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Pure UI scaffolding — static DUMMY_STORE_ROWS, no persistence (brain.md §23.7). Kept byte-for-
// byte as originally built so every tenant WITHOUT the real ledger flag sees zero change.
function StoreTabDummy() {
  const [rows, setRows] = useState(DUMMY_STORE_ROWS);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [filterDate, setFilterDate] = useState('');
  const [filterItem, setFilterItem] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [filterQty, setFilterQty] = useState('');

  const filteredRows = useMemo(
    () =>
      rows.filter((row) => {
        if (filterDate && row.date !== filterDate) return false;
        if (filterItem && row.item !== filterItem) return false;
        if (filterLocation && row.location !== filterLocation) return false;
        if (filterQty && !row.qty.startsWith(filterQty)) return false;
        return true;
      }),
    [rows, filterDate, filterItem, filterLocation, filterQty]
  );

  const handleTransfer = (entry) => {
    setRows((prev) => [{ id: `st-${Date.now()}`, status: 'adequate', ...entry }, ...prev]);
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: 3, borderRadius: 4, background: `linear-gradient(135deg, ${BRAND} 0%, #0E7490 100%)` }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
              <Inventory2RoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>Store</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>Live stock view — transfer items to a location</Typography>
            </Box>
          </Stack>
          <Button
            variant="contained"
            size="small"
            startIcon={<SwapHorizRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => setDialogOpen(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
          >
            Transfer Stock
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
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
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
              {DUMMY_ITEMS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Store Location
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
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
              <MenuItem value="">All Locations</MenuItem>
              {DUMMY_LOCATIONS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Qty
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="e.g. 5"
              value={filterQty}
              onChange={(e) => setFilterQty(e.target.value)}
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
                {['DATE', 'ITEM', 'LOCATION', 'QUANTITY', 'STATUS'].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2.5, letterSpacing: '0.04em' }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                    No stock entries match these filters.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRows.map((row) => {
                  const status = STOCK_STATUS[row.status] || STOCK_STATUS.adequate;
                  return (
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
                        {row.date}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                        {row.item}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                        {row.location}
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                        {row.qty}
                      </TableCell>
                      <TableCell>
                        <Box
                          sx={{
                            display: 'inline-block',
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '16px',
                            bgcolor: status.bg,
                            color: status.color,
                            fontSize: '0.74rem',
                            fontWeight: 800
                          }}
                        >
                          {status.label}
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <TransferDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={handleTransfer} />
    </Stack>
  );
}

// ── REAL ledger version (restaurantInventoryLedgerEnabled tenants only) ────────────────────────

function RealTransferDialog({ open, onClose, ingredientNames, locationNames, unitOptions }) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  const canSave = item.trim() && fromLocation && toLocation && fromLocation !== toLocation && Number(qty) > 0;

  const handleClose = () => {
    setItem(''); setUnit(''); setFromLocation(''); setToLocation(''); setQty(''); setDate('');
    onClose();
  };

  const handleSubmit = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await dispatch(createStoreTransferEntry({
        itemName: item.trim(), unit, fromLocation, toLocation,
        quantity: Number(qty), date: date || undefined
      })).unwrap();
      dispatch(openSnackbar({ open: true, message: 'Stock transferred', severity: 'success' }));
      handleClose();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Transfer failed', severity: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${BRAND} 0%, #0E7490 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <SwapHorizRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Transfer Stock</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Move already-purchased stock between locations</Typography>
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
          <Grid size={{ xs: 12, sm: 8 }}>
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
          <Grid size={{ xs: 12, sm: 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Unit</Typography>
              <TextField fullWidth select size="small" value={unit} onChange={(e) => setUnit(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                <MenuItem value=""><em>—</em></MenuItem>
                {unitOptions.map((u) => <MenuItem key={u} value={u}>{u}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>From Location *</Typography>
              <TextField fullWidth select size="small" value={fromLocation} onChange={(e) => setFromLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {locationNames.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>To Location *</Typography>
              <TextField fullWidth select size="small" value={toLocation} onChange={(e) => setToLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {locationNames.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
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
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
              <TextField fullWidth size="small" type="date" value={date} onChange={(e) => setDate(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSave || saving}
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${BRAND} 0%, #0E7490 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {saving ? 'Transferring…' : 'Transfer'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const RETURN_SPOILAGE_BRAND = '#DC2626';

// Return / Spoilage entry (2026-09-03, brain.md §138.10) — logs stock that physically left Store
// without being allotted anywhere: sent back to a supplier ("return") or written off as waste
// ("spoilage", e.g. expired/damaged). Feeds the Reports tab's Return/Spoilage column and correctly
// reduces the Store balance the same way an allotment does (server-side, computeStoreBalances).
function RealReturnSpoilageDialog({ open, onClose, ingredientNames, locationNames, storeStock, unitOptions }) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [reasonType, setReasonType] = useState('return');
  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [qty, setQty] = useState('');
  // Amount (2026-09-05, agent.md, same fix as AllotmentTab.jsx) — the TOTAL price for the quantity
  // being returned/spoiled, not a per-unit rate. Typing a per-unit price into a field scoped to
  // whatever Unit happened to be selected was the exact cause of a real 1000x data error elsewhere
  // in this same schema (see fixJaggeryRateChaiChunSep2026.js) — a total amount has no unit
  // ambiguity to get wrong. The per-unit `rate` this schema stores is derived at submit time.
  const [amount, setAmount] = useState('');
  const [gstRate, setGstRate] = useState(0);
  const [amountEdited, setAmountEdited] = useState(false);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  const canSave = item.trim() && fromLocation && Number(qty) > 0;
  const amountInclGst = amount !== '' ? round2Client(Number(amount) * (1 + (Number(gstRate) || 0) / 100)) : null;

  const handleClose = () => {
    setReasonType('return'); setItem(''); setUnit(''); setFromLocation(''); setQty('');
    setAmount(''); setGstRate(0); setAmountEdited(false); setReason(''); setDate('');
    onClose();
  };

  // Amount auto-fetched from the item's latest Store purchase rate × the quantity being logged
  // (matched by item + Store Location) — same convention as Allotment's RealAllotDialog — so the
  // Spoilage Report can show a value without asking the user to re-type it every entry. Unit-aware
  // (2026-09-05): Store's rate is per BASE unit, so it's converted to whatever Unit is selected
  // before multiplying by Qty, and re-converts live if Unit or Qty change; defaults Unit to Store's
  // own unit if not yet picked, so the pair starts out already consistent.
  useEffect(() => {
    if (amountEdited) return;
    if (!item.trim() || !fromLocation) { setAmount(''); setGstRate(0); return; }
    const match = (storeStock || []).find(
      (r) => normalize(r.item) === normalize(item) && normalize(r.location) === normalize(fromLocation)
    );
    if (!match || match.rateExclGst == null) { setAmount(''); setGstRate(0); return; }
    if (!unit && match.unit) { setUnit(match.unit); return; } // effect re-runs once `unit` lands
    const perUnitRate = convertRateUnit(match.rateExclGst, match.unit, unit);
    const q = Number(qty) || 0;
    setAmount(q > 0 ? String(round2Client(perUnitRate * q)) : '');
    setGstRate(Number(match.gstRate) || 0);
  }, [item, fromLocation, storeStock, unit, qty, amountEdited]);

  const handleSubmit = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const q = Number(qty) || 0;
      // Schema stores a per-unit rate (Store/Reports/exports all read it that way) — derived here
      // from the total Amount the user actually typed, not asked for directly.
      const effectiveRate = q > 0 && amount !== '' ? round6Client(Number(amount) / q) : 0;
      await dispatch(createReturnSpoilageEntry({
        reasonType, itemName: item.trim(), unit, fromLocation,
        quantity: q, rate: effectiveRate, gstRate: Number(gstRate) || 0,
        reason: reason.trim(), date: date || undefined
      })).unwrap();
      dispatch(openSnackbar({ open: true, message: reasonType === 'return' ? 'Return recorded' : 'Spoilage recorded', severity: 'success' }));
      handleClose();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to record', severity: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${RETURN_SPOILAGE_BRAND} 0%, #991B1B 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <AssignmentReturnRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Return / Spoilage</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Log stock leaving Store as a supplier return or waste</Typography>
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
          <Grid size={{ xs: 12 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Type *</Typography>
              <TextField fullWidth select size="small" value={reasonType} onChange={(e) => setReasonType(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                <MenuItem value="return">Return (sent back to supplier)</MenuItem>
                <MenuItem value="spoilage">Spoilage (expired / damaged / wastage)</MenuItem>
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 8 }}>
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
          <Grid size={{ xs: 12, sm: 4 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Unit</Typography>
              <TextField fullWidth select size="small" value={unit} onChange={(e) => setUnit(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                <MenuItem value=""><em>—</em></MenuItem>
                {unitOptions.map((u) => <MenuItem key={u} value={u}>{u}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Store Location *</Typography>
              <TextField fullWidth select size="small" value={fromLocation} onChange={(e) => setFromLocation(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {locationNames.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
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
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
              <TextField fullWidth size="small" type="date" value={date} onChange={(e) => setDate(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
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
          <Grid size={{ xs: 12 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason</Typography>
              <TextField fullWidth size="small" placeholder="e.g. Expired, Damaged in transit" value={reason} onChange={(e) => setReason(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={!canSave || saving}
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${RETURN_SPOILAGE_BRAND} 0%, #991B1B 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {saving ? 'Saving…' : 'Record'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function StoreTabReal() {
  const dispatch = useDispatch();
  const { storeStock, storeStockLoading, ingredientRates, locationMasters, unitMasters } = useSelector((s) => s.restaurant);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [returnSpoilageDialogOpen, setReturnSpoilageDialogOpen] = useState(false);

  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterItem, setFilterItem] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [filterParty, setFilterParty] = useState('');
  const [filterItemType, setFilterItemType] = useState('');
  // Exact GST-rate filter (2026-09-04) — replaced the old binary With/Without GST toggle, which
  // couldn't distinguish a 5% item from an 18% one. '' means "all rates".
  const [filterGst, setFilterGst] = useState('');
  const [expandedItems, setExpandedItems] = useState(() => new Set());

  const toggleExpand = (item) => {
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });
  };

  useEffect(() => {
    dispatch(fetchStoreStockData());
    dispatch(fetchIngredientRatesData());
    dispatch(fetchLocationMastersData());
    dispatch(fetchUnitMastersData());
  }, [dispatch]);

  const ingredientNames = useMemo(() => (ingredientRates || []).map((r) => r.itemName), [ingredientRates]);
  const locationNames = useMemo(() => (locationMasters || []).map((l) => l.name), [locationMasters]);
  // Real Unit Master (agent.md §9 / brain.md §138.10-12) — deliberately no hardcoded KG/GM/L/ML/PCS
  // fallback, same convention as ReceiptNoteDialog: a tenant with no units configured sees an
  // empty dropdown, not a fabricated stand-in list.
  const unitOptions = useMemo(() => (unitMasters || []).map((u) => u.name), [unitMasters]);

  const filteredRows = useMemo(
    () =>
      (storeStock || []).filter((row) => {
        if (filterDateFrom && row.date < filterDateFrom) return false;
        if (filterDateTo && row.date > filterDateTo) return false;
        if (filterItem && row.item !== filterItem) return false;
        if (filterLocation && row.location !== filterLocation) return false;
        if (filterParty && row.party !== filterParty) return false;
        if (filterItemType && row.itemType !== filterItemType) return false;
        if (filterGst !== '' && Number(row.gstRate) !== Number(filterGst)) return false;
        return true;
      }),
    [storeStock, filterDateFrom, filterDateTo, filterItem, filterLocation, filterParty, filterItemType, filterGst]
  );

  const groupedRows = useMemo(() => groupRowsByItem(filteredRows), [filteredRows]);
  // Footer totals (2026-09-04) — summed over the flat filtered list, not the grouped/collapsed
  // view, so it's unaffected by which item groups happen to be expanded.
  const totalValueExclGst = useMemo(
    () => round2Client(filteredRows.reduce((sum, r) => sum + (totalValue(r.qty, r.rateExclGst) || 0), 0)),
    [filteredRows]
  );
  const totalValueInclGst = useMemo(
    () => round2Client(filteredRows.reduce((sum, r) => sum + (totalValue(r.qty, r.rateInclGst) || 0), 0)),
    [filteredRows]
  );

  const itemOptions = useMemo(() => Array.from(new Set((storeStock || []).map((r) => r.item))).sort(), [storeStock]);
  const locationOptions = useMemo(() => Array.from(new Set((storeStock || []).map((r) => r.location))).sort(), [storeStock]);
  const partyOptions = useMemo(() => Array.from(new Set((storeStock || []).map((r) => r.party).filter(Boolean))).sort(), [storeStock]);
  const itemTypeOptions = useMemo(() => Array.from(new Set((storeStock || []).map((r) => r.itemType).filter(Boolean))).sort(), [storeStock]);
  // Only the GST rates actually present on some item, not the full slab list — same "only show
  // relevant values" convention as every other filter here.
  const gstOptions = useMemo(
    () => Array.from(new Set((storeStock || []).map((r) => r.gstRate).filter((v) => v != null))).sort((a, b) => a - b),
    [storeStock]
  );

  // Pagination paginates item GROUPS (one page = N distinct items, each still showing all its own
  // location sub-rows when expanded) — not raw movement rows, so a page break never splits a
  // group's sub-rows across two pages.
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  useEffect(() => {
    setPage(0);
  }, [filterDateFrom, filterDateTo, filterItem, filterLocation, filterParty, filterItemType, filterGst]);
  const displayedGroupedRows = useMemo(
    () => (rowsPerPage === -1 ? groupedRows : groupedRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [groupedRows, page, rowsPerPage]
  );

  const [exporting, setExporting] = useState(false);

  // Real .xlsx export (2026-09-05), not a raw CSV — same fix as KotRegister/BillingRegister
  // (2026-08-22): a CSV has no per-cell type metadata, so Excel's importer guesses at open time and
  // sometimes guesses wrong (garbled "—" placeholders when the CSV isn't opened as UTF-8, a plain
  // "YYYY-MM-DD" date string blown out to "########" when Excel mis-detects it as a full datetime).
  // A real .xlsx carries an explicit type per cell, so Excel renders exactly what's given.
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `store-stock${filterDateFrom ? `-${filterDateFrom}` : ''}${filterDateTo ? `-to-${filterDateTo}` : ''}.xlsx`,
        sheetName: 'Store Stock',
        title: 'Store Stock',
        subtitle: filterDateFrom || filterDateTo ? `Date Range: ${filterDateFrom || '—'} to ${filterDateTo || '—'}` : 'Date Range: All',
        columns: [
          { key: 'date',          header: 'Last Movement',    align: 'left',   width: 14 },
          { key: 'party',         header: 'Party',            align: 'left',   width: 16 },
          { key: 'item',          header: 'Item',             align: 'left',   width: 18 },
          { key: 'itemType',      header: 'Item Type',        align: 'left',   width: 14 },
          { key: 'location',      header: 'Location',         align: 'left',   width: 14 },
          { key: 'qty',           header: 'Qty',              align: 'left',   width: 12 },
          { key: 'valueExclGst',  header: 'Value Excl. GST',  align: 'right',  width: 14 },
          { key: 'gstRate',       header: 'GST %',            align: 'center', width: 8  },
          { key: 'valueInclGst',  header: 'Value Incl. GST',  align: 'right',  width: 14 },
          { key: 'status',        header: 'Status',           align: 'left',   width: 12 },
        ],
        rows: filteredRows.map((row) => ({
          date: row.date || '—',
          party: row.party || '—',
          item: row.item,
          itemType: row.itemType || '—',
          location: row.location,
          qty: formatQty(row.qty, row.unit),
          valueExclGst: totalValue(row.qty, row.rateExclGst) != null ? totalValue(row.qty, row.rateExclGst).toFixed(2) : '—',
          gstRate: row.gstRate != null ? `${row.gstRate}%` : '—',
          valueInclGst: totalValue(row.qty, row.rateInclGst) != null ? totalValue(row.qty, row.rateInclGst).toFixed(2) : '—',
          status: row.status ? (STOCK_STATUS[row.status]?.label || row.status) : '—',
        })),
        totalsRow: {
          location: 'Total',
          valueExclGst: totalValueExclGst.toFixed(2),
          valueInclGst: totalValueInclGst.toFixed(2),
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
              <Inventory2RoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em' }}>Store</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>
                Live stock, computed from Receipt Note purchases + transfers/allotments
              </Typography>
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
              variant="outlined"
              size="small"
              startIcon={<AssignmentReturnRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => setReturnSpoilageDialogOpen(true)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, color: '#fff', borderColor: 'rgba(255,255,255,0.4)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.08)' } }}
            >
              Return / Spoilage
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<SwapHorizRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => setDialogOpen(true)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
            >
              Transfer Stock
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
              Store Location
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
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
              <MenuItem value="">All Locations</MenuItem>
              {locationOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Party
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterParty}
              onChange={(e) => setFilterParty(e.target.value)}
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
              <MenuItem value="">All Parties</MenuItem>
              {partyOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              Item Type
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterItemType}
              onChange={(e) => setFilterItemType(e.target.value)}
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
              <MenuItem value="">All Types</MenuItem>
              {itemTypeOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em', mb: 0.75 }}>
              GST Rate
            </Typography>
            <TextField
              fullWidth
              select
              size="small"
              value={filterGst}
              onChange={(e) => setFilterGst(e.target.value)}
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
          <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                {['Last Movement', 'Party', 'Item', 'Item Type', 'Location', 'Qty', 'Value Excl. GST', 'GST %', 'Value Incl. GST', 'Status'].map((h, i) => (
                  <TableCell key={h} sx={{ width: STORE_COL_WIDTHS[i], fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {storeStockLoading ? (
                <TableRow><TableCell colSpan={10} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>Loading stock entries...</TableCell></TableRow>
              ) : groupedRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                    No stock yet — add a Receipt Note purchase with a Location, or transfer stock in.
                  </TableCell>
                </TableRow>
              ) : displayedGroupedRows.map(({ item, rows }) => {
                if (rows.length === 1) {
                  const row = rows[0];
                  const status = row.status ? STOCK_STATUS[row.status] : null;
                  const valueExcl = totalValue(row.qty, row.rateExclGst);
                  const valueIncl = totalValue(row.qty, row.rateInclGst);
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
                      <TableCell sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>{row.date || '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>{row.party || '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>{row.item}</TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#64748B' }}>{row.itemType || '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>{row.location}</TableCell>
                      <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A', whiteSpace: 'nowrap' }}>{formatQty(row.qty, row.unit)}</TableCell>
                      <TableCell sx={{ fontSize: '0.86rem', fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>{valueExcl != null ? `₹${valueExcl.toFixed(2)}` : '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.84rem', color: '#475569' }}>{row.gstRate != null ? `${row.gstRate}%` : '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.90rem', fontWeight: 900, color: '#0F766E', whiteSpace: 'nowrap' }}>{valueIncl != null ? `₹${valueIncl.toFixed(2)}` : '—'}</TableCell>
                      <TableCell>
                        {status ? (
                          <Box
                            sx={{
                              display: 'inline-block',
                              px: 1.25,
                              py: 0.35,
                              borderRadius: '16px',
                              bgcolor: status.bg,
                              color: status.color,
                              fontSize: '0.74rem',
                              fontWeight: 800
                            }}
                          >
                            {status.label}
                          </Box>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                    </TableRow>
                  );
                }

                const isOpen = expandedItems.has(item);
                const latestDate = rows.reduce((max, r) => (r.date && (!max || r.date > max) ? r.date : max), '');
                const parties = uniqueValues(rows, 'party');
                const itemTypes = uniqueValues(rows, 'itemType');
                const locations = uniqueValues(rows, 'location');
                const gstRates = uniqueValues(rows, 'gstRate');
                // Group total value = sum of each location row's own qty × rate — summing (rather
                // than requiring a single common rate like the other "Multiple"-collapsing columns
                // above) so a group spanning several locations still shows a real total even when
                // each location bought in at a different rate.
                const hasValueExcl = rows.some((r) => r.rateExclGst != null);
                const hasValueIncl = rows.some((r) => r.rateInclGst != null);
                const groupValueExcl = round2Client(rows.reduce((sum, r) => sum + (totalValue(r.qty, r.rateExclGst) || 0), 0));
                const groupValueIncl = round2Client(rows.reduce((sum, r) => sum + (totalValue(r.qty, r.rateInclGst) || 0), 0));
                const groupStatus = worstStatus(rows);
                const statusMeta = groupStatus ? STOCK_STATUS[groupStatus] : null;

                return (
                  <Fragment key={item}>
                    <TableRow hover onClick={() => toggleExpand(item)} sx={{ cursor: 'pointer', '&:hover': { bgcolor: `${BRAND}07` } }}>
                      <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <IconButton size="small" onClick={(e) => { e.stopPropagation(); toggleExpand(item); }} sx={{ p: 0.25 }}>
                            <ExpandMoreRoundedIcon
                              fontSize="small"
                              sx={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s ease' }}
                            />
                          </IconButton>
                          <span>{latestDate || '—'}</span>
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{parties.length === 1 ? parties[0] : <Typography variant="caption" color="text.disabled">Multiple</Typography>}</TableCell>
                      <TableCell sx={{ fontSize: 12, fontWeight: 600 }}>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <span>{item}</span>
                          <Chip size="small" label={rows.length} sx={{ height: 18, minWidth: 18, fontSize: 10, fontWeight: 700, bgcolor: `${BRAND}18`, color: BRAND }} />
                        </Stack>
                      </TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{itemTypes.length === 1 ? itemTypes[0] : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{locations.length === 1 ? locations[0] : `${locations.length} locations`}</TableCell>
                      <TableCell sx={{ fontSize: 12, fontWeight: 700 }}>{summarizeQty(rows)}</TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{hasValueExcl ? `₹${groupValueExcl.toFixed(2)}` : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{gstRates.length === 1 ? `${gstRates[0]}%` : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                      <TableCell sx={{ fontSize: 12 }}>{hasValueIncl ? `₹${groupValueIncl.toFixed(2)}` : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                      <TableCell>
                        {statusMeta ? (
                          <Chip size="small" label={statusMeta.label} sx={{ bgcolor: statusMeta.bg, color: statusMeta.color, fontWeight: 700, fontSize: 11 }} />
                        ) : (
                          <Typography variant="caption" color="text.disabled">—</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={10} sx={{ p: 0, border: 0 }}>
                        <Collapse in={isOpen} timeout="auto" unmountOnExit>
                          <Box sx={{ bgcolor: `${BRAND}05`, borderTop: '1px dashed rgba(148,163,184,0.35)' }}>
                            <Table size="small" sx={{ tableLayout: 'fixed', width: '100%' }}>
                              <colgroup>
                                {STORE_COL_WIDTHS.map((w, i) => <col key={i} style={{ width: w }} />)}
                              </colgroup>
                              <TableBody>
                                {rows.map((row) => {
                                  const rowStatus = row.status ? STOCK_STATUS[row.status] : null;
                                  const rowValueExcl = totalValue(row.qty, row.rateExclGst);
                                  const rowValueIncl = totalValue(row.qty, row.rateInclGst);
                                  return (
                                    <TableRow key={row.id} sx={{ '&:last-child td': { borderBottom: 0 } }}>
                                      <TableCell sx={{ fontSize: 12, whiteSpace: 'nowrap', pl: 3 }}>{row.date || '—'}</TableCell>
                                      <TableCell sx={{ fontSize: 12 }}>{row.party || <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                                      <TableCell sx={{ fontSize: 12, color: 'text.secondary' }}>↳ {row.item}</TableCell>
                                      <TableCell sx={{ fontSize: 12 }}>{row.itemType || <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                                      <TableCell sx={{ fontSize: 12 }}>{row.location}</TableCell>
                                      <TableCell sx={{ fontSize: 12, fontWeight: 700 }}>{formatQty(row.qty, row.unit)}</TableCell>
                                      <TableCell sx={{ fontSize: 12 }}>{rowValueExcl != null ? `₹${rowValueExcl.toFixed(2)}` : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                                      <TableCell sx={{ fontSize: 12 }}>{row.gstRate != null ? `${row.gstRate}%` : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                                      <TableCell sx={{ fontSize: 12 }}>{rowValueIncl != null ? `₹${rowValueIncl.toFixed(2)}` : <Typography variant="caption" color="text.disabled">—</Typography>}</TableCell>
                                      <TableCell>
                                        {rowStatus ? (
                                          <Chip size="small" label={rowStatus.label} sx={{ bgcolor: rowStatus.bg, color: rowStatus.color, fontWeight: 700, fontSize: 11 }} />
                                        ) : (
                                          <Typography variant="caption" color="text.disabled">—</Typography>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
              {!storeStockLoading && groupedRows.length > 0 && (
                <TableRow sx={{ bgcolor: `${BRAND}0D`, '& td': { borderTop: `2px solid ${BRAND}33` } }}>
                  <TableCell colSpan={6} sx={{ fontSize: 12, fontWeight: 800 }}>Total</TableCell>
                  <TableCell sx={{ fontSize: 12, fontWeight: 800 }}>₹{totalValueExclGst.toFixed(2)}</TableCell>
                  <TableCell />
                  <TableCell sx={{ fontSize: 12, fontWeight: 800 }}>₹{totalValueInclGst.toFixed(2)}</TableCell>
                  <TableCell />
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {groupedRows.length > 0 && (
          <TablePagination
            component="div"
            count={groupedRows.length}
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

      <RealTransferDialog open={dialogOpen} onClose={() => setDialogOpen(false)} ingredientNames={ingredientNames} locationNames={locationNames} unitOptions={unitOptions} />
      <RealReturnSpoilageDialog open={returnSpoilageDialogOpen} onClose={() => setReturnSpoilageDialogOpen(false)} ingredientNames={ingredientNames} locationNames={locationNames} storeStock={storeStock} unitOptions={unitOptions} />
    </Stack>
  );
}

export default function StoreTab() {
  const { modules } = useAuth();
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  return ledgerEnabled ? <StoreTabReal /> : <StoreTabDummy />;
}
