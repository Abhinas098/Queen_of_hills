import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LocalDiningRoundedIcon from '@mui/icons-material/LocalDiningRounded';
import RestaurantRoundedIcon from '@mui/icons-material/RestaurantRounded';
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
  fetchConsumptionData,
  fetchUnitMastersData,
  createConsumptionEntry
} from '../../../store/slices/restaurant';
import { openSnackbar } from '../../../store/slices/snackbar';
import { exportReportToExcel } from '../../../utils/reportExport';
import { formatQty } from '../../../utils/quantity';
import { DUMMY_CONSUMPTION_ROWS, DUMMY_ITEMS, MEAL_PERIODS } from './inventoryDummyData';

const BRAND = '#DE5A3D';
const UNITS = ['KG', 'GM', 'L', 'ML', 'PCS'];

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function ConsumptionDialog({ open, onClose, onSubmit }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [item, setItem] = useState('');
  const [qtyUsed, setQtyUsed] = useState('');
  const [mealPeriod, setMealPeriod] = useState('');
  const [chef, setChef] = useState('');
  const [date, setDate] = useState(todayDate());

  const canSave = item && Number(qtyUsed) > 0 && mealPeriod && chef.trim();

  const handleClose = () => {
    setItem('');
    setQtyUsed('');
    setMealPeriod('');
    setChef('');
    setDate(todayDate());
    onClose();
  };

  const handleSubmit = () => {
    if (!canSave) return;
    onSubmit({ item, qtyUsed: `${qtyUsed} kg`, mealPeriod, chef: chef.trim(), date });
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${BRAND} 0%, #6D28D9 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <LocalDiningRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Record Consumption</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Log what was used during service</Typography>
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
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Quantity Used *</Typography>
              <TextField fullWidth size="small" type="number" value={qtyUsed} onChange={(e) => setQtyUsed(e.target.value)}
                inputProps={{ min: 0, step: 'any' }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Meal Period *</Typography>
              <TextField fullWidth select size="small" value={mealPeriod} onChange={(e) => setMealPeriod(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {MEAL_PERIODS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Chef Name *</Typography>
              <TextField fullWidth size="small" value={chef} onChange={(e) => setChef(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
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
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${BRAND} 0%, #6D28D9 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          Record Consumption
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Pure UI scaffolding — static DUMMY_CONSUMPTION_ROWS, no persistence (brain.md §23.7). Kept
// byte-for-byte as originally built so every tenant WITHOUT the real ledger flag sees zero change.
function ConsumptionTabDummy() {
  const [rows, setRows] = useState(DUMMY_CONSUMPTION_ROWS);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [filterDate, setFilterDate] = useState('');
  const [filterItem, setFilterItem] = useState('');

  const filteredRows = useMemo(
    () =>
      rows.filter((row) => {
        if (filterDate && row.date !== filterDate) return false;
        if (filterItem && row.item !== filterItem) return false;
        return true;
      }),
    [rows, filterDate, filterItem]
  );

  const handleRecord = (entry) => {
    setRows((prev) => [{ id: `cn-${Date.now()}`, ...entry }, ...prev]);
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: 3, borderRadius: 4, background: `linear-gradient(135deg, ${BRAND} 0%, #6D28D9 100%)` }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
              <RestaurantRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>Consumption</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>Record what was used during service</Typography>
            </Box>
          </Stack>
          <Button
            variant="contained"
            size="small"
            startIcon={<LocalDiningRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={() => setDialogOpen(true)}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
          >
            Record Consumption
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
                {['DATE', 'ITEM', 'QTY USED', 'MEAL PERIOD', 'CHEF'].map((h) => (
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
                    No consumption entries match these filters.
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
                      {row.date}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                      {row.item}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.88rem', fontWeight: 800, color: '#0F172A' }}>
                      {row.qtyUsed}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                      {row.mealPeriod}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                      {row.chef}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <ConsumptionDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={handleRecord} />
    </Stack>
  );
}

// ── REAL ledger version (restaurantInventoryLedgerEnabled tenants only) ────────────────────────

function RealConsumptionDialog({ open, onClose, ingredientNames, locationNames, unitOptions }) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [qtyUsed, setQtyUsed] = useState('');
  const [mealPeriod, setMealPeriod] = useState('');
  const [chef, setChef] = useState('');
  const [date, setDate] = useState(todayDate());
  const [saving, setSaving] = useState(false);

  const canSave = item.trim() && fromLocation && Number(qtyUsed) > 0 && mealPeriod && chef.trim();

  const handleClose = () => {
    setItem(''); setUnit(''); setFromLocation(''); setQtyUsed(''); setMealPeriod(''); setChef(''); setDate(todayDate());
    onClose();
  };

  const handleSubmit = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await dispatch(createConsumptionEntry({
        itemName: item.trim(), unit, fromLocation, quantity: Number(qtyUsed),
        mealPeriod, chef: chef.trim(), date
      })).unwrap();
      dispatch(openSnackbar({ open: true, message: 'Consumption recorded', severity: 'success' }));
      handleClose();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to record consumption', severity: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile} PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: `linear-gradient(135deg, ${BRAND} 0%, #6D28D9 100%)`, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <LocalDiningRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Record Consumption</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Log what was used during service</Typography>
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
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Section *</Typography>
              <TextField fullWidth select size="small" value={fromLocation} onChange={(e) => setFromLocation(e.target.value)}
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
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Quantity Used *</Typography>
              <TextField fullWidth size="small" type="number" value={qtyUsed} onChange={(e) => setQtyUsed(e.target.value)}
                inputProps={{ min: 0, step: 'any' }} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Meal Period *</Typography>
              <TextField fullWidth select size="small" value={mealPeriod} onChange={(e) => setMealPeriod(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}>
                {MEAL_PERIODS.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Chef Name *</Typography>
              <TextField fullWidth size="small" value={chef} onChange={(e) => setChef(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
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
          sx={{ borderRadius: 2, px: 3, background: `linear-gradient(135deg, ${BRAND} 0%, #6D28D9 100%)`, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {saving ? 'Recording…' : 'Record Consumption'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ConsumptionTabReal() {
  const dispatch = useDispatch();
  const { consumption, ingredientRates, locationMasters, unitMasters } = useSelector((s) => s.restaurant);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterItem, setFilterItem] = useState('');

  useEffect(() => {
    dispatch(fetchConsumptionData());
    dispatch(fetchIngredientRatesData());
    dispatch(fetchLocationMastersData());
    dispatch(fetchUnitMastersData());
  }, [dispatch]);

  const ingredientNames = useMemo(() => (ingredientRates || []).map((r) => r.itemName), [ingredientRates]);
  const locationNames = useMemo(() => (locationMasters || []).map((l) => l.name), [locationMasters]);
  // Real Unit Master (agent.md §9 / brain.md §138.10-12) — no hardcoded fallback list, same
  // convention as ReceiptNoteDialog: no units configured means an empty dropdown.
  const unitOptions = useMemo(() => (unitMasters || []).map((u) => u.name), [unitMasters]);

  const filteredRows = useMemo(
    () =>
      (consumption || []).filter((row) => {
        const rowDate = String(row.date || '').slice(0, 10);
        if (filterDateFrom && rowDate < filterDateFrom) return false;
        if (filterDateTo && rowDate > filterDateTo) return false;
        if (filterItem && row.itemName !== filterItem) return false;
        return true;
      }),
    [consumption, filterDateFrom, filterDateTo, filterItem]
  );

  const itemOptions = useMemo(() => Array.from(new Set((consumption || []).map((r) => r.itemName))).sort(), [consumption]);

  const [exporting, setExporting] = useState(false);

  // Real .xlsx export (2026-09-12) — same convention as StoreTab/AllotmentTab/ReportsTab's own
  // handleExport (a CSV has no per-cell type metadata, so Excel's importer can guess wrong at
  // open time; a real .xlsx carries an explicit type per cell instead).
  const handleExport = async () => {
    setExporting(true);
    try {
      await exportReportToExcel({
        fileName: `consumption${filterDateFrom ? `-${filterDateFrom}` : ''}${filterDateTo ? `-to-${filterDateTo}` : ''}.xlsx`,
        sheetName: 'Consumption',
        title: 'Consumption',
        subtitle: filterDateFrom || filterDateTo ? `Date Range: ${filterDateFrom || '—'} to ${filterDateTo || '—'}` : 'Date Range: All',
        columns: [
          { key: 'date',        header: 'Date',        align: 'left', width: 14 },
          { key: 'item',        header: 'Item',        align: 'left', width: 18 },
          { key: 'section',     header: 'Section',     align: 'left', width: 14 },
          { key: 'qty',         header: 'Qty Used',    align: 'left', width: 12 },
          { key: 'mealPeriod',  header: 'Meal Period', align: 'left', width: 14 },
          { key: 'chef',        header: 'Chef',        align: 'left', width: 16 },
          { key: 'source',      header: 'Source',      align: 'left', width: 12 },
        ],
        rows: filteredRows.map((row) => ({
          date: String(row.date || '').slice(0, 10),
          item: row.itemName,
          section: row.fromLocation,
          qty: formatQty(row.quantity, row.unit),
          mealPeriod: row.mealPeriod,
          chef: row.chef,
          source: row.auto ? 'Recipe' : 'Manual',
        })),
      });
    } finally {
      setExporting(false);
    }
  };

  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  useEffect(() => { setPage(0); }, [filterDateFrom, filterDateTo, filterItem]);
  const displayedRows = useMemo(
    () => (rowsPerPage === -1 ? filteredRows : filteredRows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)),
    [filteredRows, page, rowsPerPage]
  );

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)', boxShadow: '0 6px 20px -4px rgba(222,90,61,0.22)' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box sx={{ width: 44, height: 44, borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <RestaurantRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
            </Box>
            <Box>
              <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff', letterSpacing: '-0.02em' }}>Consumption</Typography>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)', mt: 0.25, fontWeight: 500 }}>Record what was used during service</Typography>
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
              startIcon={<LocalDiningRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => setDialogOpen(true)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, bgcolor: '#fff', color: BRAND, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
            >
              Record Consumption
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
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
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
          <Grid size={{ xs: 12, sm: 6, md: 4 }}>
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
              {itemOptions.map((opt) => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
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
                {['DATE', 'ITEM', 'SECTION', 'QTY USED', 'MEAL PERIOD', 'CHEF', 'SOURCE'].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', color: '#64748B', py: 1.6, px: 2, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6, color: '#94A3B8', fontWeight: 600 }}>
                    No consumption entries match these filters.
                  </TableCell>
                </TableRow>
              ) : (
                displayedRows.map((row) => (
                  <TableRow
                    key={row._id || row.id}
                    hover
                    sx={{
                      '& td': { py: 1.6, px: 2, borderBottom: '1px solid #F1ECE8' },
                      '&:hover': { bgcolor: '#FCFAF9' },
                      transition: 'background-color 0.15s'
                    }}
                  >
                    <TableCell sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                      {String(row.date || '').slice(0, 10)}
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
                      {row.mealPeriod}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                      {row.chef}
                    </TableCell>
                    <TableCell>
                      {row.auto ? (
                        <Box
                          sx={{
                            display: 'inline-block',
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '16px',
                            bgcolor: '#FFF1EE',
                            color: '#DE5A3D',
                            fontSize: '0.74rem',
                            fontWeight: 800
                          }}
                        >
                          Recipe
                        </Box>
                      ) : (
                        <Box
                          sx={{
                            display: 'inline-block',
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '16px',
                            bgcolor: '#F1F5F9',
                            color: '#475569',
                            fontSize: '0.74rem',
                            fontWeight: 800
                          }}
                        >
                          Manual
                        </Box>
                      )}
                    </TableCell>
                  </TableRow>
                ))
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

      <RealConsumptionDialog open={dialogOpen} onClose={() => setDialogOpen(false)} ingredientNames={ingredientNames} locationNames={locationNames} unitOptions={unitOptions} />
    </Stack>
  );
}

export default function ConsumptionTab() {
  const { modules } = useAuth();
  const ledgerEnabled = !!modules?.includes('restaurant-inventory-ledger');
  return ledgerEnabled ? <ConsumptionTabReal /> : <ConsumptionTabDummy />;
}
