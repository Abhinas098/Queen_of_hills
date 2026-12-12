import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import PropTypes from 'prop-types';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import GstinField from '../../../ui-component/GstinField';
import { validateGstin } from '../../../utils/gstin';
import useAuth from '../../../hooks/useAuth';
import { fetchLocationMastersData, fetchStockItemsData, fetchUnitMastersData } from '../../../store/slices/restaurant';
import { DUMMY_LOCATIONS } from './inventoryDummyData';

const GST_SLABS = [0, 5, 12, 18, 28];

let itemRowKeySeq = 0;
function emptyItem() {
  itemRowKeySeq += 1;
  return { _key: `row-${itemRowKeySeq}`, itemName: '', category: '', location: '', unit: '', quantity: '', rate: '', discount: '', gstRate: 5 };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function computeItem(item, interstate) {
  const quantity = Number(item.quantity) || 0;
  const rate = Number(item.rate) || 0;
  const discount = Number(item.discount) || 0;
  const gstRate = Number(item.gstRate) || 0;

  const amount = Math.max(0, round2(quantity * rate - discount));
  const gstAmount = round2((amount * gstRate) / 100);
  const cgst = interstate ? 0 : round2(gstAmount / 2);
  const sgst = interstate ? 0 : round2(gstAmount / 2);
  const igst = interstate ? gstAmount : 0;
  const total = round2(amount + cgst + sgst + igst);

  return { amount, cgst, sgst, igst, total };
}

function rupee(n) {
  return `₹${(Number(n) || 0).toFixed(2)}`;
}

function toDateInputValue(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function ReceiptNoteDialog({ open, mode, receiptNote = null, parties = [], saving = false, error = '', onClose, onSubmit }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();
  const { printConfig, modules } = useAuth();
  const ownStateCode = String(printConfig?.stateCode || '').padStart(2, '0');
  // Real Location Master + Stock Item Master (brain.md §137.1) are only reachable for a tenant
  // with Portion Control enabled — every other tenant keeps the original DUMMY_LOCATIONS list and
  // plain free-text Item Name unchanged (agent.md §8: don't fetch/render data a tenant's plan
  // doesn't actually grant access to).
  const portionControlEnabled = !!modules?.includes('portion-control');
  const locationMasters = useSelector((state) => state.restaurant.locationMasters);
  const stockItems = useSelector((state) => state.restaurant.stockItems);
  const unitMasters = useSelector((state) => state.restaurant.unitMasters);
  const locationOptions = portionControlEnabled ? locationMasters.map((l) => l.name) : DUMMY_LOCATIONS;
  // Unit Master (brain.md §138.10/§138.12) has no plan gate of its own (unlike Location/Stock Item
  // Master above) — fetched for every tenant. Deliberately NO fallback to a hardcoded list: a
  // tenant that hasn't created any units yet must see an empty dropdown (forcing them to go set
  // one up in Master > Unit), not a fabricated KG/GM/L/ML/PCS list that doesn't correspond to
  // anything they configured (agent.md §8 — real data or absent, never a stand-in).
  const unitOptions = unitMasters.map((u) => u.name);

  useEffect(() => {
    if (portionControlEnabled) {
      dispatch(fetchLocationMastersData());
      dispatch(fetchStockItemsData());
    }
    dispatch(fetchUnitMastersData());
  }, [dispatch, portionControlEnabled]);

  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [partyName, setPartyName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [address, setAddress] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [pincode, setPincode] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [interstate, setInterstate] = useState(false);
  const [items, setItems] = useState([emptyItem()]);

  const readOnly = mode === 'view';
  const isEdit = mode === 'edit';

  useEffect(() => {
    if (!open) return;

    if (receiptNote) {
      setSupplierInvoiceNumber(receiptNote.supplierInvoiceNumber || '');
      setInvoiceDate(toDateInputValue(receiptNote.invoiceDate));
      setPartyName(receiptNote.partyName || '');
      setGstNumber(receiptNote.gstNumber || '');
      setAddress(receiptNote.address || '');
      setState(receiptNote.state || '');
      setStateCode(receiptNote.stateCode || '');
      setPincode(receiptNote.pincode || '');
      setContactNumber(receiptNote.contactNumber || '');
      setInterstate(Boolean(receiptNote.interstate));
      setItems(
        (receiptNote.items || []).map((item, index) => ({
          _key: `existing-${index}`,
          itemName: item.itemName || '',
          category: item.category || '',
          subCategory: item.subCategory || '',
          location: item.location || '',
          unit: item.unit || '',
          quantity: item.quantity ?? '',
          rate: item.rate ?? '',
          discount: item.discount ?? '',
          gstRate: item.gstRate ?? 0,
        }))
      );
    } else {
      setSupplierInvoiceNumber('');
      setInvoiceDate('');
      setPartyName('');
      setGstNumber('');
      setAddress('');
      setState('');
      setStateCode('');
      setPincode('');
      setContactNumber('');
      setInterstate(false);
      setItems([emptyItem()]);
    }
  }, [open, receiptNote]);

  // Auto-derive Interstate (IGST) vs Intrastate (CGST+SGST) by comparing the supplier's GSTIN
  // state code against this company's own state code (printConfig.stateCode) — stays editable
  // by the user afterward (switch below), this just sets a sensible default. Also auto-fills a
  // previously-used party's Address/Contact when a known GSTIN is typed directly (GstinField's
  // own onBlur handler always wins over an externally passed one, so this can't be done via
  // onBlur — it has to react to the value itself).
  useEffect(() => {
    if (readOnly) return;
    const { valid } = validateGstin(gstNumber);
    if (!valid) return;
    if (ownStateCode) setInterstate(gstNumber.slice(0, 2) !== ownStateCode);

    const match = findPartyMatch('gstNumber', gstNumber);
    if (match && !partyName.trim()) applyPartyMatch(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gstNumber, ownStateCode, readOnly]);

  const applyPartyMatch = (match) => {
    if (!match) return;
    setPartyName(match.partyName || '');
    setGstNumber(match.gstNumber || '');
    setAddress(match.address || '');
    setState(match.state || '');
    setStateCode(match.stateCode || '');
    setPincode(match.pincode || '');
    setContactNumber(match.contactNumber || '');
  };

  const handleGstinAutoFill = (data) => {
    setAddress((p) => data.address || p);
    setState((p) => data.state || p);
    setStateCode((p) => data.stateCode || p);
    setPincode((p) => data.pincode || p);
    setPartyName((p) => data.tradeName || data.legalName || p);
  };

  const findPartyMatch = (field, value) => {
    const needle = String(value || '').trim().toLowerCase();
    if (!needle) return null;
    return parties.find((p) => String(p[field] || '').trim().toLowerCase() === needle) || null;
  };

  const computedItems = useMemo(() => items.map((item) => ({ ...item, ...computeItem(item, interstate) })), [items, interstate]);

  const totals = useMemo(
    () =>
      computedItems.reduce(
        (acc, item) => ({
          subTotal: acc.subTotal + item.amount,
          cgst: acc.cgst + item.cgst,
          sgst: acc.sgst + item.sgst,
          igst: acc.igst + item.igst,
          grandTotal: acc.grandTotal + item.total,
        }),
        { subTotal: 0, cgst: 0, sgst: 0, igst: 0, grandTotal: 0 }
      ),
    [computedItems]
  );

  const updateItem = (index, field, value) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  // Selecting a real Stock Item Master entry (portionControlEnabled tenants only) auto-fills
  // Category/Unit on that row — same "pick from history/master, auto-fill related fields, stays
  // editable afterward" convention as applyPartyMatch above for Party Name.
  const applyStockItemMatch = (index, match) => {
    if (!match) return;
    setItems((prev) =>
      prev.map((item, i) =>
        i === index
          ? { ...item, itemName: match.name || item.itemName, category: match.category || item.category, unit: match.unit || item.unit }
          : item
      )
    );
  };

  const addItemRow = () => setItems((prev) => [...prev, emptyItem()]);
  const removeItemRow = (index) => setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));

  const canSave =
    !readOnly &&
    partyName.trim().length > 0 &&
    items.length > 0 &&
    items.every((item) => item.itemName.trim().length > 0 && Number(item.quantity) > 0 && Number(item.rate) >= 0);

  const handleSubmit = () => {
    if (!canSave) return;
    onSubmit({
      supplierInvoiceNumber,
      invoiceDate: invoiceDate || undefined,
      partyName: partyName.trim(),
      gstNumber: gstNumber.trim(),
      address: address.trim(),
      state: state.trim(),
      stateCode: stateCode.trim(),
      pincode: pincode.trim(),
      contactNumber: contactNumber.trim(),
      interstate,
      items: items.map((item) => ({
        itemName: item.itemName.trim(),
        category: item.category.trim(),
        subCategory: item.subCategory || '',
        location: item.location.trim(),
        unit: item.unit.trim(),
        quantity: Number(item.quantity) || 0,
        rate: Number(item.rate) || 0,
        discount: Number(item.discount) || 0,
        gstRate: Number(item.gstRate) || 0,
      })),
    });
  };

  const title = mode === 'add' ? 'Add Receipt Note' : mode === 'edit' ? 'Edit Receipt Note' : 'View Receipt Note';
  const subtitle = mode === 'add' ? 'Record a new supplier invoice' : receiptNote?.voucherNumber ? `Voucher ${receiptNote.voucherNumber}` : '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #4F46E5 0%, #4338CA 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <ReceiptLongRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{title}</Typography>
                {subtitle && <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{subtitle}</Typography>}
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5} sx={{ mt: 0.5 }}>
          {error && <Alert severity="error">{error}</Alert>}

          {/* Supplier invoice header */}
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Supplier Invoice Number</Typography>
                <TextField
                  fullWidth
                  size="small"
                  disabled={readOnly}
                  value={supplierInvoiceNumber}
                  onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Invoice Date</Typography>
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  disabled={readOnly}
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Party Name *</Typography>
                <Autocomplete
                  freeSolo
                  disabled={readOnly}
                  options={parties}
                  filterOptions={(options, state) => {
                    const input = state.inputValue.trim().toLowerCase();
                    if (!input) return options;
                    return options.filter(
                      (opt) =>
                        (opt.partyName || '').toLowerCase().includes(input) ||
                        (opt.gstNumber || '').toLowerCase().includes(input) ||
                        (opt.contactNumber || '').toLowerCase().includes(input)
                    );
                  }}
                  getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt.partyName || '')}
                  inputValue={partyName}
                  onInputChange={(_, newValue) => setPartyName(newValue)}
                  onChange={(_, newValue) => {
                    if (newValue && typeof newValue === 'object') applyPartyMatch(newValue);
                  }}
                  renderOption={(props, option) => (
                    <li {...props} key={`${option.partyName}-${option.gstNumber || option.contactNumber}`}>
                      <Stack>
                        <Typography variant="body2">{option.partyName}</Typography>
                        {(option.gstNumber || option.contactNumber) && (
                          <Typography variant="caption" color="text.secondary">
                            {[option.gstNumber, option.contactNumber].filter(Boolean).join(' · ')}
                          </Typography>
                        )}
                      </Stack>
                    </li>
                  )}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      size="small"
                      placeholder="Type or pick a previous party…"
                      sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                    />
                  )}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>GST Number</Typography>
                <GstinField
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  onAutoFill={handleGstinAutoFill}
                  disabled={readOnly}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>State</Typography>
                <TextField
                  fullWidth
                  size="small"
                  disabled={readOnly}
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>State Code</Typography>
                <TextField
                  fullWidth
                  size="small"
                  disabled={readOnly}
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>PIN Code</Typography>
                <TextField
                  fullWidth
                  size="small"
                  disabled={readOnly}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Contact Number</Typography>
                <TextField
                  fullWidth
                  size="small"
                  disabled={readOnly}
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  onBlur={() => {
                    if (partyName.trim()) return;
                    applyPartyMatch(findPartyMatch('contactNumber', contactNumber));
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Address</Typography>
                <TextField
                  fullWidth
                  size="small"
                  disabled={readOnly}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            <Grid size={12}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Switch checked={interstate} disabled={readOnly} onChange={(e) => setInterstate(e.target.checked)} />
                <Stack spacing={0}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>Interstate Supplier (IGST)</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Off = same state (CGST + SGST). Auto-detected from GST Number when possible — override if needed.
                  </Typography>
                </Stack>
              </Stack>
            </Grid>
          </Grid>

          <Divider />

          {/* Item rows */}
          <Stack spacing={1.5}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Items</Typography>
              {!readOnly && (
                <Button size="small" startIcon={<AddRoundedIcon />} onClick={addItemRow} sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}>
                  Add Item
                </Button>
              )}
            </Stack>

            {computedItems.map((item, index) => (
              <Paper key={item._key} elevation={0} sx={{ p: 2, borderRadius: 3, border: '1px solid rgba(148,163,184,0.25)' }}>
                <Grid container spacing={1.5} alignItems="flex-start">
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Item Name *</Typography>
                      {portionControlEnabled ? (
                        <Autocomplete
                          freeSolo
                          size="small"
                          disabled={readOnly}
                          options={stockItems}
                          filterOptions={(options, state) => {
                            const input = state.inputValue.trim().toLowerCase();
                            if (!input) return options;
                            return options.filter(
                              (opt) =>
                                (opt.name || '').toLowerCase().includes(input) ||
                                (opt.category || '').toLowerCase().includes(input)
                            );
                          }}
                          getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt.name || '')}
                          inputValue={item.itemName}
                          onInputChange={(_, newValue) => updateItem(index, 'itemName', newValue)}
                          onChange={(_, newValue) => {
                            if (newValue && typeof newValue === 'object') applyStockItemMatch(index, newValue);
                          }}
                          renderOption={(props, option) => (
                            <li {...props} key={option.id || option._id || option.name}>
                              <Stack>
                                <Typography variant="body2">{option.name}</Typography>
                                {(option.category || option.unit) && (
                                  <Typography variant="caption" color="text.secondary">
                                    {[option.category, option.unit].filter(Boolean).join(' · ')}
                                  </Typography>
                                )}
                              </Stack>
                            </li>
                          )}
                          renderInput={(params) => <TextField {...params} placeholder="Type or pick a stock item…" />}
                        />
                      ) : (
                        <TextField
                          fullWidth
                          size="small"
                          disabled={readOnly}
                          value={item.itemName}
                          onChange={(e) => updateItem(index, 'itemName', e.target.value)}
                        />
                      )}
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Category</Typography>
                      <TextField
                        fullWidth
                        size="small"
                        placeholder="e.g. Meat, Vegetable, Spice, Dairy"
                        disabled={readOnly}
                        value={item.category}
                        onChange={(e) => updateItem(index, 'category', e.target.value)}
                      />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Location</Typography>
                      <TextField
                        fullWidth
                        select
                        size="small"
                        disabled={readOnly}
                        value={item.location}
                        onChange={(e) => updateItem(index, 'location', e.target.value)}
                      >
                        <MenuItem value="">
                          <em>None</em>
                        </MenuItem>
                        {locationOptions.map((opt) => (
                          <MenuItem key={opt} value={opt}>{opt}</MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 2 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Unit</Typography>
                      <TextField
                        fullWidth
                        select
                        size="small"
                        disabled={readOnly}
                        value={item.unit}
                        onChange={(e) => updateItem(index, 'unit', e.target.value)}
                      >
                        <MenuItem value="">
                          <em>—</em>
                        </MenuItem>
                        {unitOptions.map((u) => (
                          <MenuItem key={u} value={u}>{u}</MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 2 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Quantity *</Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        disabled={readOnly}
                        value={item.quantity}
                        onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                        inputProps={{ min: 0, step: 'any' }}
                      />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 2 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Rate</Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        disabled={readOnly}
                        value={item.rate}
                        onChange={(e) => updateItem(index, 'rate', e.target.value)}
                        inputProps={{ min: 0, step: 'any' }}
                      />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Stack spacing={0.5}>
                      <Typography variant="caption" color="text.secondary">Discount</Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        disabled={readOnly}
                        value={item.discount}
                        onChange={(e) => updateItem(index, 'discount', e.target.value)}
                        inputProps={{ min: 0, step: 'any' }}
                      />
                    </Stack>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 3 }} sx={{ display: 'flex', alignItems: 'flex-end' }}>
                    <Stack spacing={0.5} sx={{ width: '100%' }}>
                      <Typography variant="caption" color="text.secondary">GST %</Typography>
                      <TextField
                        fullWidth
                        select
                        size="small"
                        disabled={readOnly}
                        value={item.gstRate}
                        onChange={(e) => updateItem(index, 'gstRate', e.target.value)}
                      >
                        {GST_SLABS.map((slab) => (
                          <MenuItem key={slab} value={slab}>{slab}%</MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  </Grid>

                  <Grid size={12}>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                      <Chip size="small" label={`Amount: ${rupee(item.amount)}`} />
                      {interstate ? (
                        <Chip size="small" label={`IGST: ${rupee(item.igst)}`} />
                      ) : (
                        <>
                          <Chip size="small" label={`CGST: ${rupee(item.cgst)}`} />
                          <Chip size="small" label={`SGST: ${rupee(item.sgst)}`} />
                        </>
                      )}
                      <Chip size="small" color="primary" label={`Total: ${rupee(item.total)}`} sx={{ fontWeight: 700 }} />
                      {!readOnly && (
                        <IconButton size="small" onClick={() => removeItemRow(index)} disabled={items.length === 1} sx={{ ml: 'auto' }}>
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      )}
                    </Stack>
                  </Grid>
                </Grid>
              </Paper>
            ))}
          </Stack>

          <Divider />

          {/* Grand totals */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="flex-end">
            <Chip label={`Subtotal: ${rupee(totals.subTotal)}`} sx={{ bgcolor: 'rgba(15,23,42,0.06)' }} />
            {interstate ? (
              <Chip label={`IGST: ${rupee(totals.igst)}`} sx={{ bgcolor: 'rgba(15,23,42,0.06)' }} />
            ) : (
              <>
                <Chip label={`CGST: ${rupee(totals.cgst)}`} sx={{ bgcolor: 'rgba(15,23,42,0.06)' }} />
                <Chip label={`SGST: ${rupee(totals.sgst)}`} sx={{ bgcolor: 'rgba(15,23,42,0.06)' }} />
              </>
            )}
            <Chip label={`Grand Total: ${rupee(totals.grandTotal)}`} color="primary" sx={{ fontWeight: 700 }} />
          </Stack>
        </Stack>
      </DialogContent>

      {readOnly && (receiptNote?.status === 'cancelled' || (receiptNote?.editLog?.length > 0)) && (
        <Box sx={{ px: { xs: 2, sm: 3 }, pb: 2, bgcolor: 'grey.50' }}>
          {receiptNote?.status === 'cancelled' && (
            <Box sx={{ mb: 1, p: 1.5, borderRadius: 2, bgcolor: '#FEF2F2', border: '1px solid #FECACA' }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: '#DC2626' }}>
                CANCELLED{receiptNote.cancelledBy ? ` by ${receiptNote.cancelledBy}` : ''}{receiptNote.cancelledAt ? ` on ${new Date(receiptNote.cancelledAt).toLocaleDateString('en-IN')}` : ''}
              </Typography>
            </Box>
          )}
          {receiptNote?.editLog?.length > 0 && (
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.5 }}>Edit Log</Typography>
              <Stack spacing={0.5}>
                {receiptNote.editLog.map((entry, i) => (
                  <Typography key={i} variant="caption" color="text.secondary">
                    {entry.summary}{entry.by ? ` — ${entry.by}` : ''}{entry.at ? ` (${new Date(entry.at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })})` : ''}
                  </Typography>
                ))}
              </Stack>
            </Box>
          )}
        </Box>
      )}

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} flexWrap="wrap" justifyContent="flex-end" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>
            {readOnly ? 'Close' : 'Cancel'}
          </Button>
          {!readOnly && (
            <Button
              variant="contained"
              onClick={handleSubmit}
              disabled={!canSave || saving}
              sx={{
                borderRadius: 2,
                px: 3,
                background: 'linear-gradient(135deg, #4F46E5 0%, #4338CA 100%)',
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Save Receipt Note'}
            </Button>
          )}
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

ReceiptNoteDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  mode: PropTypes.oneOf(['add', 'edit', 'view']).isRequired,
  receiptNote: PropTypes.object,
  parties: PropTypes.array,
  saving: PropTypes.bool,
  error: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
};
