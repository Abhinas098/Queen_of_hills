import { useEffect, useState } from 'react';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AddBoxRoundedIcon from '@mui/icons-material/AddBoxRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import { useDispatch, useSelector } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import {
  fetchInventoryItems,
  createInventoryItemEntry,
  updateInventoryItemEntry,
  deleteInventoryItemEntry,
  fetchInventoryStock,
  addInventoryStockEntry,
  fetchInventoryCategories,
} from '../../../store/slices/hotel';
import { categoryColor } from '../inventoryCategoryColor';

function CategoryChip({ category, size = 'small' }) {
  const color = categoryColor(category);
  return (
    <Chip
      label={category}
      size={size}
      sx={{ fontWeight: 700, bgcolor: `${color}1a`, color, border: `1px solid ${color}22` }}
    />
  );
}

// ─── Initial form ─────────────────────────────────────────────────────────────

function getInitialForm(defaultCategory) {
  return { name: '', category: defaultCategory || 'Other', unit: '', defaultQtyPerRoom: 1, price: 0, gstRate: 18, description: '' };
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function InventoryItem() {
  const theme   = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const dispatch = useDispatch();

  const inventoryItems      = useSelector((s) => s.hotel.inventoryItems);
  const inventoryStock      = useSelector((s) => s.hotel.inventoryStock);
  const inventoryCategories = useSelector((s) => s.hotel.inventoryCategories);
  const mutating            = useSelector((s) => s.hotel.mutating);

  const [filterCategory, setFilterCategory] = useState('All');
  const [dialogOpen, setDialogOpen]         = useState(false);
  const [editTarget, setEditTarget]         = useState(null);
  const [form, setForm]                     = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget]     = useState(null);

  // Add Stock dialog
  const [stockTarget, setStockTarget] = useState(null);
  const [stockQty,    setStockQty]    = useState('');
  const [stockDate,   setStockDate]   = useState(todayStr());

  useEffect(() => {
    dispatch(fetchInventoryItems());
    dispatch(fetchInventoryStock());
    dispatch(fetchInventoryCategories());
  }, [dispatch]);

  const categoryNames = inventoryCategories.map((c) => c.name);

  const stockMap = {};
  inventoryStock.forEach((row) => { stockMap[String(row.inventoryItem._id || row.inventoryItem)] = row.currentStock; });

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm(categoryNames[0]));
    setDialogOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditTarget(item);
    setForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      defaultQtyPerRoom: item.defaultQtyPerRoom,
      price: item.price ?? 0,
      gstRate: item.gstRate ?? 18,
      description: item.description || '',
    });
    setDialogOpen(true);
  };

  const handleOpenAddStock = (item) => {
    setStockTarget(item);
    setStockQty('');
    setStockDate(todayStr());
  };

  const handleSaveStock = async () => {
    const qty = Number(stockQty);
    if (!qty || qty <= 0) return;
    try {
      await dispatch(addInventoryStockEntry({ itemId: stockTarget._id, qty, date: stockDate })).unwrap();
      dispatch(openSnackbar({ open: true, message: `${qty} ${stockTarget.unit} added to ${stockTarget.name}`, severity: 'success' }));
      setStockTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to add stock', severity: 'error' }));
    }
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.unit.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateInventoryItemEntry({ id: editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Item updated', severity: 'success' }));
      } else {
        await dispatch(createInventoryItemEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Item added', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteInventoryItemEntry(deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" removed`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const filtered = filterCategory === 'All'
    ? inventoryItems
    : inventoryItems.filter((i) => i.category === filterCategory);

  const isFormValid = form.name.trim() && form.unit.trim();

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title="Inventory Master"
          secondary={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}
              sx={{ background: 'linear-gradient(135deg, #00695c 0%, #26a69a 100%)', '&:hover': { background: 'linear-gradient(135deg, #004d40 0%, #00897b 100%)' } }}>
              Add Item
            </Button>
          }
        >
          {/* Category filter chips */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
            {['All', ...categoryNames].map((cat) => {
              const active = filterCategory === cat;
              const color = cat === 'All' ? null : categoryColor(cat);
              return (
                <Chip
                  key={cat}
                  label={cat}
                  onClick={() => setFilterCategory(cat)}
                  variant={active ? 'filled' : 'outlined'}
                  size="small"
                  sx={{
                    fontWeight: 700,
                    cursor: 'pointer',
                    ...(active && color
                      ? { bgcolor: color, color: '#fff', border: 'none' }
                      : active
                      ? { bgcolor: 'text.primary', color: '#fff', border: 'none' }
                      : color
                      ? { color, borderColor: `${color}66` }
                      : {}),
                  }}
                />
              );
            })}
          </Stack>

          {filtered.length === 0 ? (
            <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, bgcolor: 'grey.50', borderRadius: 3, border: '1.5px dashed', borderColor: 'divider' }}>
              <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: 'rgba(0,105,92,0.1)', display: 'grid', placeItems: 'center' }}>
                <Inventory2RoundedIcon sx={{ fontSize: 28, color: '#00695c' }} />
              </Box>
              <Typography variant="h4" color="text.secondary">
                {filterCategory === 'All' ? 'No Items Defined' : `No ${filterCategory} Items`}
              </Typography>
              <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 360 }}>
                Add consumable items provided to guests in each room — toiletries, bedding supplies, stationery, minibar items, etc.
              </Typography>
              {filterCategory === 'All' && (
                <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd} sx={{ mt: 0.5, background: 'linear-gradient(135deg, #00695c 0%, #26a69a 100%)' }}>
                  Add First Item
                </Button>
              )}
            </Box>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Category</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Item Name</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Unit</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="center">Qty / Room</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Price</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="center">GST%</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="center">Current Stock</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filtered.map((item) => {
                    const stock = stockMap[String(item._id)];
                    const isLow = typeof stock === 'number' && stock < 5;
                    return (
                    <TableRow key={item._id} hover>
                      <TableCell><CategoryChip category={item.category} /></TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{item.name}</Typography>
                        {item.description && (
                          <Typography variant="caption" color="text.disabled" sx={{ display: 'block', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.description}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">{item.unit}</Typography>
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          label={item.defaultQtyPerRoom}
                          size="small"
                          sx={{ fontWeight: 700, minWidth: 36, bgcolor: 'rgba(0,105,92,0.08)', color: '#00695c' }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {item.price > 0 ? `₹${item.price}` : '—'}
                        </Typography>
                      </TableCell>
                      <TableCell align="center">
                        <Typography variant="body2" color="text.secondary">{item.price > 0 ? `${item.gstRate}%` : '—'}</Typography>
                      </TableCell>
                      <TableCell align="center">
                        <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="center">
                          <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: isLow ? '#c62828' : '#2e7d32', flexShrink: 0 }} />
                          <Typography variant="body2" sx={{ fontWeight: 700, color: isLow ? '#c62828' : 'text.primary' }}>
                            {stock ?? 0}
                          </Typography>
                        </Stack>
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <IconButton size="small" onClick={() => handleOpenAddStock(item)} sx={{ color: '#2e7d32' }} title="Add Stock">
                            <AddBoxRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" onClick={() => handleOpenEdit(item)} sx={{ color: 'primary.main' }}>
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" onClick={() => setDeleteTarget(item)} sx={{ color: 'error.main' }}>
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </MainCard>
      </Grid>

      {/* ── Add / Edit Dialog ── */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #00695c 0%, #26a69a 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <Inventory2RoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Item' : 'Add Inventory Item'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update item details' : 'Define a new consumable item for rooms'}
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={() => setDialogOpen(false)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Grid container spacing={2.5}>
            {/* Item Name */}
            <Grid size={{ xs: 12, sm: 8 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item Name *</Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. Shampoo, Soap, Toothbrush"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            {/* Unit */}
            <Grid size={{ xs: 12, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Unit *</Typography>
                <TextField
                  fullWidth
                  placeholder="piece / bottle / set"
                  value={form.unit}
                  onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            {/* Category */}
            <Grid size={{ xs: 12, sm: 7 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Category</Typography>
                {categoryNames.length === 0 ? (
                  <Typography variant="caption" color="text.disabled">
                    No categories defined yet — add one under Masters → Inventory Categories first.
                  </Typography>
                ) : (
                  <Select
                    fullWidth
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    sx={{ bgcolor: '#fff', borderRadius: 2 }}
                    renderValue={(val) => <CategoryChip category={val} />}
                  >
                    {categoryNames.map((cat) => (
                      <MenuItem key={cat} value={cat}>
                        <CategoryChip category={cat} />
                      </MenuItem>
                    ))}
                  </Select>
                )}
              </Stack>
            </Grid>

            {/* Default Qty per Room */}
            <Grid size={{ xs: 12, sm: 5 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Default Qty / Room</Typography>
                <TextField
                  fullWidth
                  type="number"
                  inputProps={{ min: 0, max: 99 }}
                  value={form.defaultQtyPerRoom}
                  onChange={(e) => setForm((p) => ({ ...p, defaultQtyPerRoom: Number(e.target.value) }))}
                  helperText="Pre-filled at checkout item check"
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            {/* Price */}
            <Grid size={{ xs: 12, sm: 7 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Price (₹ per unit)</Typography>
                <TextField
                  fullWidth
                  type="number"
                  inputProps={{ min: 0, step: 0.01 }}
                  value={form.price}
                  onChange={(e) => setForm((p) => ({ ...p, price: Number(e.target.value) }))}
                  helperText="Leave at 0 for complimentary items — never charged even if marked not consumed"
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>

            {/* GST Rate */}
            <Grid size={{ xs: 12, sm: 5 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>GST Rate</Typography>
                <Select
                  fullWidth
                  value={form.gstRate}
                  onChange={(e) => setForm((p) => ({ ...p, gstRate: Number(e.target.value) }))}
                  sx={{ bgcolor: '#fff', borderRadius: 2 }}
                >
                  <MenuItem value={5}>5%</MenuItem>
                  <MenuItem value={18}>18%</MenuItem>
                </Select>
              </Stack>
            </Grid>

            {/* Description */}
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Description <Typography component="span" variant="caption" color="text.disabled">(optional)</Typography></Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={2}
                  placeholder="Any notes about this item..."
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || !isFormValid}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: 2, px: 3,
              background: 'linear-gradient(135deg, #00695c 0%, #26a69a 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #004d40 0%, #00897b 100%)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}
          >
            {editTarget ? 'Update' : 'Add Item'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirm Dialog ── */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 4 } }}
      >
        <DialogTitle>
          <Typography variant="h3">Remove "{deleteTarget?.name}"?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            This item will be removed from the inventory master. Existing stock and usage records will not be affected.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating}>Remove</Button>
        </DialogActions>
      </Dialog>

      {/* ── Add Stock Dialog ── */}
      <Dialog
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #1b5e20 0%, #388e3c 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>Add Stock</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {stockTarget?.name} · Current: {stockMap[String(stockTarget?._id)] ?? 0} {stockTarget?.unit}
                </Typography>
              </Box>
              <IconButton size="small" onClick={() => setStockTarget(null)}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
          <Stack spacing={2}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Quantity to Add *</Typography>
              <TextField
                fullWidth
                type="number"
                inputProps={{ min: 1 }}
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                placeholder={`e.g. 50 ${stockTarget?.unit || ''}`}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Date</Typography>
              <TextField
                fullWidth
                type="date"
                value={stockDate}
                onChange={(e) => setStockDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>
            {Number(stockQty) > 0 && (
              <Typography variant="body2" sx={{ color: '#2e7d32', fontWeight: 600 }}>
                New stock after this addition: {(stockMap[String(stockTarget?._id)] ?? 0) + Number(stockQty)} {stockTarget?.unit}
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setStockTarget(null)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSaveStock}
            disabled={mutating || !(Number(stockQty) > 0)}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: 2, px: 3,
              background: 'linear-gradient(135deg, #1b5e20 0%, #388e3c 100%)',
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}
          >
            Add Stock
          </Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
