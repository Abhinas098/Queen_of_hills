import PropTypes from 'prop-types';
import { useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FastfoodRoundedIcon from '@mui/icons-material/FastfoodRounded';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { useDispatch } from 'store';
import { createMenuItem } from '../../api/restaurant';
import { fetchRestaurantData, updateRestaurantMenuItem, uploadRestaurantMenuImage } from '../../store/slices/restaurant';
import MenuComboCard from './MenuComboCard';
import MenuComboForm from './MenuComboForm';

const GRADIENT = 'linear-gradient(135deg, #EA580C 0%, #C2410C 100%)';

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

const idOf = (value) => String(value?._id || value?.id || value || '');

function formOf(combo) {
  return {
    name: combo?.name || '',
    shortName: combo?.shortName || '',
    itemCode: combo?.itemCode || '',
    price: combo?.price ? String(combo.price) : '',
    // Which items the search offers. Not saved: the server marks the combo veg or non-veg itself.
    foodFilter: 'all',
    prepTime: combo?.prepTime || combo?.prepTimeLabel || '15 mins',
    categoryLabel: combo?.categoryLabel || 'Combo',
    subCategory: combo?.subCategory || 'Combo',
    hsn: combo?.hsn || '',
    stockGroup: idOf(combo?.stockGroup),
    kotStation: idOf(combo?.kotStation),
    description: combo?.description || '',
    image: combo?.image || '',
    imageAssetId: '',
    imageChanged: false,
    comboItems: (combo?.comboItems || []).map((part) => ({
      menuItem: idOf(part.menuItem),
      rateLabel: part.rateLabel || '',
      quantity: String(part.quantity)
    }))
  };
}

// The first reason the form cannot be saved, or ''. The server checks the combo rules again.
function findProblem(form) {
  if (!form.name.trim()) return 'Enter a combo name';
  if (form.comboItems.some((part) => !Number.isInteger(Number(part.quantity)) || Number(part.quantity) < 1))
    return 'Quantities must be whole numbers, 1 or more';
  if (form.comboItems.reduce((sum, part) => sum + Number(part.quantity), 0) < 2) return 'Add at least 2 units';
  if (!(Number(form.price) > 0)) return 'Enter the combo price';
  if (!form.prepTime.trim()) return 'Enter a prep time';
  if (!form.categoryLabel.trim() || !form.subCategory.trim()) return 'Enter a category and sub category';
  if (form.categoryLabel.toLowerCase().includes('bar')) return 'A combo cannot be in a bar category';
  return '';
}

function buildPayload(form, isNew) {
  const { image, imageAssetId, imageChanged, comboItems, foodFilter, ...fields } = form;
  const categoryLabel = fields.categoryLabel.trim();
  return {
    ...fields,
    name: fields.name.trim(),
    category: slugify(categoryLabel),
    categoryLabel,
    subCategory: fields.subCategory.trim(),
    price: Number(fields.price),
    stockGroup: fields.stockGroup || null,
    kotStation: fields.kotStation || null,
    isCombo: true,
    comboItems: comboItems.map((part) => ({ menuItem: part.menuItem, rateLabel: part.rateLabel, quantity: Number(part.quantity) })),
    ...((isNew || imageChanged) && { imageAssetIds: imageAssetId ? [imageAssetId] : [] }),
    ...(isNew && { status: 'available' })
  };
}

// Mounted only while open. startWith opens one combo for editing straight away.
export default function MenuCombosDialog({
  startWith,
  menuItems,
  printStations,
  stockGroups,
  showShortName,
  showItemCode,
  onClose,
  onDelete,
  onNotify
}) {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // null: the list. { combo: null }: a new combo. { combo }: editing it.
  const [target, setTarget] = useState(startWith ? { combo: startWith } : null);
  const [form, setForm] = useState(() => formOf(startWith));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const combos = menuItems.filter((item) => item.isCombo);
  const [search, setSearch] = useState('');
  const term = combos.length > 4 ? search.trim().toLowerCase() : '';
  const shownCombos = combos.filter((combo) => combo.name.toLowerCase().includes(term));
  const update = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const openForm = (combo) => {
    setForm(formOf(combo));
    setError('');
    setTarget({ combo });
  };

  const pickImage = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await dispatch(uploadRestaurantMenuImage(file)).unwrap();
      update({ image: uploaded.url, imageAssetId: uploaded.id, imageChanged: true });
    } catch (e) {
      setError(e?.message || 'Could not upload the photo');
    } finally {
      setUploading(false);
      input.value = '';
    }
  };

  const problem = target ? findProblem(form) : '';

  const save = async () => {
    if (problem) return;
    setSaving(true);
    setError('');
    try {
      const { combo } = target;
      if (combo) {
        await dispatch(updateRestaurantMenuItem({ id: combo.id, payload: buildPayload(form, false) })).unwrap();
      } else {
        // Called directly: the create thunk does not hand back the saved item. The server skips an
        // item it rejects and still answers with success.
        const created = await createMenuItem(buildPayload(form, true));
        if (!created?.isCombo) throw new Error('The combo was not saved. The name or item code may already be in use.');
        await dispatch(fetchRestaurantData()).unwrap();
      }
      onNotify(`"${form.name.trim()}" saved`);
      setTarget(null);
    } catch (e) {
      setError(e?.message || 'Could not save the combo');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { p: 0, borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 2.5,
                  bgcolor: 'rgba(255,255,255,0.15)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <FastfoodRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
                  {!target ? 'Combos' : target.combo ? 'Edit Combo' : 'New Combo'}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', mt: 0.3 }}>
                  Several items sold together at one price
                </Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={saving ? undefined : onClose}
              aria-label="Close"
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.14)', borderRadius: 2 }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.100' }}>
        <Box sx={{ pt: 2 }}>
          {target ? (
            <MenuComboForm
              form={form}
              update={update}
              selfId={target.combo ? idOf(target.combo) : ''}
              menuItems={menuItems}
              printStations={printStations}
              stockGroups={stockGroups}
              showShortName={showShortName}
              showItemCode={showItemCode}
              uploading={uploading}
              onPickImage={pickImage}
            />
          ) : (
            <Stack spacing={1.5}>
              {!combos.length && (
                <Box sx={{ textAlign: 'center', py: 4, px: 2, borderRadius: 3, border: '1.5px dashed #FDBA74', bgcolor: '#FFF7ED' }}>
                  <FastfoodRoundedIcon sx={{ fontSize: 40, color: '#EA580C' }} />
                  <Typography sx={{ fontWeight: 800, color: '#9A3412', mt: 1 }}>No combos yet</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Press New Combo to sell several items together at one price.
                  </Typography>
                </Box>
              )}
              {combos.length > 0 && (
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
                  <Typography variant="body2" sx={{ fontWeight: 800 }}>
                    {combos.length} {combos.length === 1 ? 'combo' : 'combos'}
                  </Typography>
                  {/* A search box is only useful once the list is long. */}
                  {combos.length > 4 && (
                    <TextField
                      size="small"
                      placeholder="Search combos"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      sx={{ width: { xs: '100%', sm: 220 }, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                      inputProps={{ 'aria-label': 'Search combos' }}
                    />
                  )}
                </Stack>
              )}
              {shownCombos.map((combo) => (
                <MenuComboCard
                  key={combo.id}
                  combo={combo}
                  menuItems={menuItems}
                  onEdit={() => openForm(combo)}
                  onDelete={() => onDelete(combo)}
                />
              ))}
              {combos.length > 0 && !shownCombos.length && (
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>
                  No combo matches this search.
                </Typography>
              )}
            </Stack>
          )}
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1} sx={{ width: '100%' }}>
          {problem && (
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'warning.dark' }}>
              {problem}
            </Typography>
          )}
          <Stack direction="row" justifyContent="flex-end" flexWrap="wrap" useFlexGap spacing={1}>
            {target ? (
              <>
                <Button color="secondary" onClick={() => setTarget(null)} disabled={saving} sx={{ borderRadius: 2 }}>
                  Back to list
                </Button>
                <Button
                  variant="contained"
                  onClick={save}
                  disabled={saving || uploading || Boolean(problem)}
                  startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
                  sx={{ borderRadius: 2, px: 4, color: '#fff', background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
                >
                  Save Combo
                </Button>
              </>
            ) : (
              <>
                <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>
                  Close
                </Button>
                <Button
                  variant="contained"
                  startIcon={<AddRoundedIcon />}
                  onClick={() => openForm(null)}
                  sx={{ borderRadius: 2, px: 3, color: '#fff', background: GRADIENT }}
                >
                  New Combo
                </Button>
              </>
            )}
          </Stack>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

MenuCombosDialog.propTypes = {
  startWith: PropTypes.object,
  menuItems: PropTypes.array.isRequired,
  printStations: PropTypes.array.isRequired,
  stockGroups: PropTypes.array.isRequired,
  showShortName: PropTypes.bool,
  showItemCode: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onNotify: PropTypes.func.isRequired
};
