import { useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LocalDiningRoundedIcon from '@mui/icons-material/LocalDiningRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import { useDispatch, useSelector } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import {
  createServiceCategoryEntry,
  deleteServiceCategoryEntry,
  fetchServiceCategoriesData,
  updateServiceCategoryEntry
} from '../../../store/slices/banquet';

const GRADIENT = 'linear-gradient(135deg, #2e7d32 0%, #43a047 100%)';

const CATEGORY_COLORS = [
  '#1565c0', '#6a1b9a', '#c62828', '#e65100',
  '#004d40', '#37474f', '#0277bd', '#4527a0',
  '#283593', '#558b2f'
];

function categoryColor(name = '') {
  const idx = name.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % CATEGORY_COLORS.length;
  return CATEGORY_COLORS[idx];
}

function buildEmptyForm() {
  return { name: '', items: [], itemInput: '' };
}

export default function BanquetServiceItems() {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const { serviceCategories, loading, mutating } = useSelector((s) => s.banquet);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(buildEmptyForm());
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  useEffect(() => {
    dispatch(fetchServiceCategoriesData());
  }, [dispatch]);

  // ── Helpers ──────────────────────────────────────────────────────────────────

  const openAdd = () => {
    setEditTarget(null);
    setForm(buildEmptyForm());
    setDialogOpen(true);
  };

  const openEdit = (cat) => {
    setEditTarget(cat);
    setForm({ name: cat.name, items: [...cat.items], itemInput: '' });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditTarget(null);
    setForm(buildEmptyForm());
  };

  const addItem = () => {
    const val = form.itemInput.trim();
    if (!val) return;
    if (form.items.includes(val)) {
      setForm((f) => ({ ...f, itemInput: '' }));
      return;
    }
    setForm((f) => ({ ...f, items: [...f.items, val], itemInput: '' }));
  };

  const removeItem = (item) => {
    setForm((f) => ({ ...f, items: f.items.filter((i) => i !== item) }));
  };

  const handleItemInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addItem();
    }
  };

  const handleSave = async () => {
    const name = form.name.trim();
    if (!name) return;
    try {
      if (editTarget) {
        await dispatch(updateServiceCategoryEntry({ id: editTarget._id || editTarget.id, payload: { name, items: form.items } })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Category updated', severity: 'success' }));
      } else {
        await dispatch(createServiceCategoryEntry({ name, items: form.items })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Category added', severity: 'success' }));
      }
      closeDialog();
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to save category', severity: 'error' }));
    }
  };

  const handleDelete = async (cat) => {
    try {
      await dispatch(deleteServiceCategoryEntry(cat._id || cat.id)).unwrap();
      dispatch(openSnackbar({ open: true, message: 'Category deleted', severity: 'success' }));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to delete category', severity: 'error' }));
    } finally {
      setDeleteConfirm(null);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, minHeight: '100%', background: 'linear-gradient(180deg, #f4f7fb 0%, #eef3f9 100%)' }}>
      <Stack spacing={3}>

        {/* Page Header */}
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center', background: GRADIENT, boxShadow: '0 8px 20px rgba(46,125,50,0.28)' }}>
                <LocalDiningRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
              </Box>
              <Box>
                <Typography variant="h2" sx={{ fontWeight: 800, color: '#0f2b5b', lineHeight: 1.1 }}>
                  Service Items
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Manage meal categories and their items — available when creating reservations
                </Typography>
              </Box>
            </Stack>
          </Box>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={openAdd}
            sx={{ background: GRADIENT, borderRadius: 2.5, px: 2.5, flexShrink: 0, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
          >
            Add Category
          </Button>
        </Stack>

        {/* Content */}
        {loading ? (
          <Stack alignItems="center" justifyContent="center" sx={{ py: 12 }}>
            <CircularProgress />
          </Stack>
        ) : serviceCategories.length === 0 ? (
          <Card sx={{ borderRadius: 4, boxShadow: '0 8px 28px rgba(15,23,42,0.06)', border: '1px solid rgba(148,163,184,0.16)' }}>
            <CardContent sx={{ py: 8, textAlign: 'center' }}>
              <Box sx={{ width: 80, height: 80, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'rgba(46,125,50,0.08)', mx: 'auto', mb: 2 }}>
                <LocalDiningRoundedIcon sx={{ fontSize: 38, color: '#2e7d32' }} />
              </Box>
              <Typography variant="h4" sx={{ fontWeight: 700, color: '#0f2b5b', mb: 1 }}>
                No service categories yet
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380, mx: 'auto', mb: 3 }}>
                Add categories like Breakfast, Lunch, Dinner, and High Tea with their items. They will appear as selectable options when creating banquet reservations.
              </Typography>
              <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={openAdd} sx={{ background: GRADIENT, borderRadius: 2.5 }}>
                Add First Category
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Grid container spacing={2.5}>
            {serviceCategories.map((cat) => {
              const color = categoryColor(cat.name);
              const visibleItems = cat.items.slice(0, 6);
              const extra = cat.items.length - visibleItems.length;
              return (
                <Grid key={cat._id || cat.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
                  <Card
                    sx={{
                      borderRadius: 4,
                      boxShadow: '0 4px 18px rgba(15,23,42,0.07)',
                      border: '1px solid rgba(148,163,184,0.16)',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      transition: 'box-shadow 0.18s, transform 0.18s',
                      '&:hover': { boxShadow: '0 10px 30px rgba(15,23,42,0.12)', transform: 'translateY(-2px)' }
                    }}
                  >
                    {/* Colored top bar */}
                    <Box sx={{ height: 5, background: `linear-gradient(90deg, ${color} 0%, ${color}99 100%)`, borderRadius: '16px 16px 0 0' }} />

                    <CardContent sx={{ p: 2.5, pb: '2px !important', flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                      {/* Header row */}
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Stack direction="row" spacing={1.5} alignItems="center">
                          <Box
                            sx={{
                              width: 40, height: 40, borderRadius: 2, display: 'grid', placeItems: 'center',
                              bgcolor: `${color}18`, flexShrink: 0
                            }}
                          >
                            <Typography sx={{ fontSize: 18, fontWeight: 800, color }}>
                              {cat.name.charAt(0).toUpperCase()}
                            </Typography>
                          </Box>
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f2b5b', lineHeight: 1.2 }}>
                              {cat.name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {cat.items.length} {cat.items.length === 1 ? 'item' : 'items'}
                            </Typography>
                          </Box>
                        </Stack>
                        <Stack direction="row" spacing={0.5}>
                          <Tooltip title="Edit">
                            <IconButton size="small" onClick={() => openEdit(cat)} sx={{ color: 'primary.main', '&:hover': { bgcolor: 'primary.50' } }}>
                              <EditRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete">
                            <IconButton size="small" onClick={() => setDeleteConfirm(cat)} sx={{ color: 'error.main', '&:hover': { bgcolor: 'error.50' } }}>
                              <DeleteOutlineRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </Stack>

                      {/* Item chips */}
                      {cat.items.length > 0 ? (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                          {visibleItems.map((item) => (
                            <Chip
                              key={item}
                              label={item}
                              size="small"
                              sx={{ bgcolor: `${color}14`, color, fontWeight: 600, border: `1px solid ${color}30`, fontSize: 11 }}
                            />
                          ))}
                          {extra > 0 && (
                            <Chip
                              label={`+${extra} more`}
                              size="small"
                              sx={{ bgcolor: 'grey.100', color: 'text.secondary', fontSize: 11 }}
                            />
                          )}
                        </Box>
                      ) : (
                        <Typography variant="caption" color="text.disabled" sx={{ fontStyle: 'italic' }}>
                          No items yet — click edit to add
                        </Typography>
                      )}
                    </CardContent>
                    <Box sx={{ height: 16 }} />
                  </Card>
                </Grid>
              );
            })}
          </Grid>
        )}
      </Stack>

      {/* ── Add / Edit Dialog ── */}
      <Dialog
        open={dialogOpen}
        onClose={closeDialog}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <LocalDiningRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
                    {editTarget ? 'Edit Category' : 'Add Category'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    Define a meal period and its individual items
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={closeDialog}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={2.5} sx={{ pt: 0.5 }}>

            {/* Category Name */}
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                Category Name *
              </Typography>
              <TextField
                fullWidth
                placeholder="e.g. Breakfast, Lunch, Dinner, High Tea"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>

            {/* Items input */}
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                Items
              </Typography>
              <TextField
                fullWidth
                placeholder="Type item name and press Enter or click +"
                value={form.itemInput}
                onChange={(e) => setForm((f) => ({ ...f, itemInput: e.target.value }))}
                onKeyDown={handleItemInputKeyDown}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={addItem}
                        disabled={!form.itemInput.trim()}
                        sx={{ bgcolor: '#2e7d32', color: '#fff', borderRadius: 1.5, '&:hover': { bgcolor: '#1b5e20' }, '&.Mui-disabled': { bgcolor: 'rgba(0,0,0,0.08)' } }}
                      >
                        <AddRoundedIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  )
                }}
              />
              <Typography variant="caption" color="text.disabled">
                Press Enter or click + to add each item
              </Typography>
            </Stack>

            {/* Item chips */}
            {form.items.length > 0 ? (
              <Box
                sx={{
                  p: 1.5, borderRadius: 2, bgcolor: '#fff',
                  border: '1px solid rgba(148,163,184,0.25)',
                  display: 'flex', flexWrap: 'wrap', gap: 0.75, minHeight: 52
                }}
              >
                {form.items.map((item) => (
                  <Chip
                    key={item}
                    label={item}
                    size="small"
                    onDelete={() => removeItem(item)}
                    sx={{ bgcolor: 'rgba(46,125,50,0.10)', color: '#2e7d32', fontWeight: 600, border: '1px solid rgba(46,125,50,0.22)' }}
                  />
                ))}
              </Box>
            ) : (
              <Box
                sx={{
                  p: 2, borderRadius: 2, border: '1px dashed rgba(148,163,184,0.4)',
                  textAlign: 'center'
                }}
              >
                <Typography variant="caption" color="text.disabled">
                  No items added yet. Type an item above and press Enter.
                </Typography>
              </Box>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={closeDialog} sx={{ borderRadius: 2 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || !form.name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
          >
            {mutating ? 'Saving...' : editTarget ? 'Update Category' : 'Save Category'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirm Dialog ── */}
      <Dialog
        open={Boolean(deleteConfirm)}
        onClose={() => setDeleteConfirm(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <DialogContent sx={{ pt: 3, pb: 1, px: 3, textAlign: 'center' }}>
          <Box sx={{ width: 56, height: 56, borderRadius: '50%', bgcolor: 'error.50', display: 'grid', placeItems: 'center', mx: 'auto', mb: 2 }}>
            <DeleteOutlineRoundedIcon sx={{ color: 'error.main', fontSize: 28 }} />
          </Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>Delete Category?</Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>{deleteConfirm?.name}</strong> and all its items will be removed. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'center', gap: 1 }}>
          <Button variant="outlined" color="secondary" onClick={() => setDeleteConfirm(null)} sx={{ borderRadius: 2, minWidth: 100 }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => handleDelete(deleteConfirm)}
            disabled={mutating}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, minWidth: 100 }}
          >
            {mutating ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
