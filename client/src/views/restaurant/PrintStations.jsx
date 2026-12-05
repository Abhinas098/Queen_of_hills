import { useEffect, useMemo, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useSnackbar } from 'notistack';

import { useDispatch, useSelector } from 'store';
import {
  createRestaurantPrintStation,
  deleteRestaurantPrintStation,
  fetchRestaurantData,
  updateRestaurantPrintStation
} from '../../store/slices/restaurant';
import useAuth from '../../hooks/useAuth';
import StationCategoryPicker from './StationCategoryPicker';
import PrintAgentPanel from './printing/PrintAgentPanel';

const GRADIENT = 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)';
const EMPTY_FORM = { name: '', categories: [] };

const card = { p: 1.5, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid rgba(148,163,184,0.25)' };
const field = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };
const heading = { color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: 10, fontWeight: 700 };

const idOf = (station) => station.id || station._id;

// Print Stations (kitchen grouping: Kitchen, Bar, Beverage…) and, with the Print Agent switched on,
// the counters' printers and what each one prints.
export default function PrintStations() {
  const dispatch = useDispatch();
  const { printConfig } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const { menuItems, printStations, loading } = useSelector((state) => state.restaurant);
  const stations = printStations || [];

  const [newForm, setNewForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [editingForm, setEditingForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dispatch(fetchRestaurantData());
  }, [dispatch]);

  const categories = useMemo(() => {
    const found = menuItems.reduce((acc, item) => {
      if (!acc[item.category]) acc[item.category] = { id: item.category, label: item.categoryLabel };
      return acc;
    }, {});
    return Object.values(found);
  }, [menuItems]);

  // True when the change was saved.
  const run = async (action, done, failed) => {
    setSaving(true);
    try {
      await dispatch(action).unwrap();
      enqueueSnackbar(done, { variant: 'success' });
      return true;
    } catch (error) {
      enqueueSnackbar(error?.message || failed, { variant: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addStation = async () => {
    const name = newForm.name.trim();
    if (!name) return;
    const saved = await run(
      createRestaurantPrintStation({ name, categories: newForm.categories }),
      `"${name}" print station added`,
      'Failed to add print station'
    );
    if (saved) setNewForm(EMPTY_FORM);
  };

  const startEdit = (station) => {
    setEditingId(idOf(station));
    setEditingForm({ name: station.name || '', categories: station.categories || [] });
  };

  const saveEdit = async () => {
    const name = editingForm.name.trim();
    if (!name) return;
    const saved = await run(
      updateRestaurantPrintStation({ id: editingId, payload: { name, categories: editingForm.categories } }),
      'Print station updated',
      'Failed to update print station'
    );
    if (saved) setEditingId(null);
  };

  const removeStation = (station) => {
    const used = menuItems.filter((item) => (item.kotStation?._id || item.kotStation) === idOf(station)).length;
    if (used && !window.confirm(`${used} menu item(s) use "${station.name}". They will have no station. Remove it?`)) return;
    run(deleteRestaurantPrintStation(idOf(station)), `"${station.name}" print station removed`, 'Failed to remove print station');
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 960 }}>
      <Box sx={{ background: GRADIENT, borderRadius: 4, px: { xs: 2, sm: 3 }, py: 2.5, mb: 2.5 }}>
        <Stack direction="row" spacing={2} alignItems="center">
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
            <LocalPrintshopRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Print Stations</Typography>
            <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', mt: 0.3 }}>
              Group menu items by kitchen section (Kitchen, Bar, Beverage…)
            </Typography>
          </Box>
        </Stack>
      </Box>

      {printConfig?.printAgentEnabled && <PrintAgentPanel stations={stations} />}

      <Typography sx={{ ...heading, mb: 0.75 }}>Stations</Typography>
      <Stack spacing={1.5} sx={{ mb: 2.5 }}>
        {loading && !stations.length && <CircularProgress size={22} sx={{ alignSelf: 'center' }} />}
        {!loading && !stations.length && (
          <Typography variant="body2" color="text.secondary">
            No print stations yet. Add one below (for example &quot;Kitchen&quot;, &quot;Bar&quot;, &quot;Beverage&quot;).
          </Typography>
        )}
        {stations.map((station) => (
          <Box key={idOf(station)} sx={card}>
            {editingId === idOf(station) ? (
              <Stack spacing={1.25}>
                <Stack spacing={0.75}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                    Station name *
                  </Typography>
                  <TextField
                    size="small"
                    fullWidth
                    value={editingForm.name}
                    onChange={(e) => setEditingForm((prev) => ({ ...prev, name: e.target.value }))}
                    sx={field}
                  />
                </Stack>
                <StationCategoryPicker
                  value={editingForm.categories}
                  onChange={(next) => setEditingForm((prev) => ({ ...prev, categories: next }))}
                  categories={categories}
                  stations={stations}
                  stationId={editingId}
                  savedCategories={station.categories || []}
                  menuItems={menuItems}
                />
                <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
                  <Button size="small" color="secondary" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<CheckRoundedIcon />}
                    disabled={saving || !editingForm.name.trim()}
                    onClick={saveEdit}
                  >
                    Save
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-word' }}>{station.name}</Typography>
                  {Boolean(station.categories?.length) && (
                    <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5} sx={{ mt: 0.75 }}>
                      {station.categories.map((id) => (
                        <Chip key={id} size="small" label={categories.find((c) => c.id === id)?.label || id} />
                      ))}
                    </Stack>
                  )}
                </Box>
                <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                  <IconButton size="small" aria-label={`Edit ${station.name}`} onClick={() => startEdit(station)}>
                    <EditRoundedIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={`Remove ${station.name}`}
                    disabled={saving}
                    onClick={() => removeStation(station)}
                  >
                    <DeleteOutlineRoundedIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </Stack>
            )}
          </Box>
        ))}
      </Stack>

      <Box sx={{ ...card, p: { xs: 1.5, sm: 2 } }}>
        <Typography sx={{ ...heading, mb: 1 }}>Add new station</Typography>
        <Stack spacing={1.25}>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Station name *
            </Typography>
            <TextField
              size="small"
              fullWidth
              placeholder="For example Kitchen"
              value={newForm.name}
              onChange={(e) => setNewForm((prev) => ({ ...prev, name: e.target.value }))}
              sx={field}
            />
          </Stack>
          <StationCategoryPicker
            value={newForm.categories}
            onChange={(next) => setNewForm((prev) => ({ ...prev, categories: next }))}
            categories={categories}
            stations={stations}
            menuItems={menuItems}
          />
          <Stack direction="row" justifyContent="flex-end">
            <Button
              variant="contained"
              startIcon={<AddRoundedIcon />}
              disabled={saving || !newForm.name.trim()}
              onClick={addStation}
              sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
            >
              Add Station
            </Button>
          </Stack>
        </Stack>
      </Box>
    </Box>
  );
}
