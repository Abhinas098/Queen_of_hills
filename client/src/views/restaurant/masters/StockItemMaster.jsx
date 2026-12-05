import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CategoryRoundedIcon from '@mui/icons-material/CategoryRounded';
import ScaleRoundedIcon from '@mui/icons-material/ScaleRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Tooltip from '@mui/material/Tooltip';
import Grid from '@mui/system/Grid';

import useAuth from '../../../hooks/useAuth';
import StockItemImportButton from '../../masters/StockItemImportButton';
import { openSnackbar } from '../../../store/slices/snackbar';
import {
  fetchStockItemsData,
  createStockItemEntry,
  updateStockItemEntry,
  deleteStockItemEntry,
  fetchItemTypeMastersData
} from '../../../store/slices/restaurant';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';
const UNITS = ['GM', 'KG', 'ML', 'L', 'PCS'];

function getInitialForm() {
  return { name: '', category: '', unit: '', reorderLevel: '', isLiquor: false };
}

// Stock Item Master (raw materials) — Portion Control master data.
export default function StockItemMaster() {
  const dispatch = useDispatch();
  const { modules } = useAuth();
  const barModuleEnabled = !!modules?.includes('bar-module');
  const stockItems = useSelector((s) => s.restaurant.stockItems || []);
  const itemTypes = useSelector((s) => s.restaurant.itemTypeMasters || []);
  const mutating = useSelector((s) => s.restaurant.mutating);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');

  useEffect(() => {
    dispatch(fetchStockItemsData());
    dispatch(fetchItemTypeMastersData());
  }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditTarget(item);
    setForm({
      name: item.name || '',
      category: item.category || '',
      unit: item.unit || '',
      reorderLevel: item.reorderLevel ? String(item.reorderLevel) : '',
      isLiquor: !!item.isLiquor
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateStockItemEntry({ id: editTarget.id || editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Stock item updated successfully', severity: 'success' }));
      } else {
        await dispatch(createStockItemEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Stock item added successfully', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteStockItemEntry(deleteTarget.id || deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const filteredItems = useMemo(() => {
    return stockItems.filter((item) => {
      const matchQuery =
        !searchTerm.trim() ||
        (item.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.category || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.unit || '').toLowerCase().includes(searchTerm.toLowerCase());

      const matchType = selectedType === 'ALL' || item.category === selectedType;

      return matchQuery && matchType;
    });
  }, [stockItems, searchTerm, selectedType]);

  const uniqueCategories = useMemo(() => {
    const list = Array.from(new Set(stockItems.map((s) => s.category).filter(Boolean)));
    return list;
  }, [stockItems]);

  const itemsWithReorder = useMemo(() => {
    return stockItems.filter((i) => Number(i.reorderLevel) > 0).length;
  }, [stockItems]);

  return (
    <Stack spacing={2.5}>
      {/* ── Top Hero Banner ──────────────────────────────────────────────── */}
      <Box
        sx={{
          p: { xs: 2, sm: 2.25 },
          borderRadius: '18px',
          background: GRADIENT,
          color: '#FFFFFF',
          boxShadow: '0 6px 20px -4px rgba(222,90,61,0.22)'
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={2}
        >
          {/* Title & Badge */}
          <Stack direction="row" spacing={1.75} alignItems="center">
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '12px',
                bgcolor: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(8px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <Inventory2RoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                  Stock Item Master
                </Typography>
                <Box
                  sx={{
                    px: 1,
                    py: 0.2,
                    borderRadius: '10px',
                    bgcolor: 'rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    letterSpacing: '0.04em'
                  }}
                >
                  RAW MATERIALS
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255, 255, 255, 0.9)', mt: 0.25, fontWeight: 500 }}>
                Manage raw material items, unit measures, categories, and inventory reorder thresholds
              </Typography>
            </Box>
          </Stack>

          {/* Top Actions */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <StockItemImportButton
              withLiquor={barModuleEnabled}
              onImported={() => dispatch(fetchStockItemsData())}
              variant="contained"
              sx={{ bgcolor: 'rgba(255,255,255,0.18)', color: '#FFFFFF', fontWeight: 700, fontSize: '0.8rem', borderRadius: '12px', px: 2, height: 38, textTransform: 'none', boxShadow: 'none', '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' } }}
            />
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
            onClick={handleOpenAdd}
            sx={{
              bgcolor: '#FFFFFF',
              color: BRAND,
              fontWeight: 700,
              fontSize: '0.8rem',
              borderRadius: '12px',
              px: 2,
              height: 38,
              textTransform: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
              '&:hover': { bgcolor: '#F8FAFC', transform: 'translateY(-1px)' },
              transition: 'all 0.15s ease'
            }}
          >
            Add Stock Item
          </Button>
          </Stack>
        </Stack>
      </Box>

      {/* ── Metric Stats Cards ────────────────────────────────────────────── */}
      <Grid container spacing={2}>
        {/* Total Stock Items */}
        <Grid size={{ xs: 12, sm: 6 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <Box>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                TOTAL RAW MATERIALS
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {stockItems.length} Items
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#FFF1EE',
                color: BRAND,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Inventory2RoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>

        {/* Item Categories */}
        <Grid size={{ xs: 12, sm: 6 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #F1ECE8',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <Box>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                ACTIVE CATEGORIES
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {uniqueCategories.length} Types
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#F0FDF4',
                color: '#16A34A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <CategoryRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>
      </Grid>

      {/* ── Search and Filter Controls ────────────────────────────────────── */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
          <TextField
            size="small"
            placeholder="Search by name, category, or unit..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ color: '#94A3B8', fontSize: 20 }} />
                </InputAdornment>
              ),
              sx: {
                borderRadius: '12px',
                bgcolor: '#FAFAF9',
                fontSize: '0.86rem',
                '& fieldset': { borderColor: '#E2E8F0' },
                '&:hover fieldset': { borderColor: '#CBD5E1' }
              }
            }}
            sx={{ width: { xs: '100%', md: 360 } }}
          />

          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: { xs: '100%', md: 'auto' }, overflowX: 'auto', pb: { xs: 0.5, md: 0 } }}>
            <TextField
              select
              size="small"
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              sx={{
                minWidth: 160,
                '& .MuiOutlinedInput-root': {
                  borderRadius: '12px',
                  bgcolor: '#FAFAF9',
                  fontSize: '0.84rem',
                  fontWeight: 600
                }
              }}
            >
              <MenuItem value="ALL" sx={{ fontSize: '0.84rem', fontWeight: 600 }}>All Categories</MenuItem>
              {uniqueCategories.map((cat) => (
                <MenuItem key={cat} value={cat} sx={{ fontSize: '0.84rem' }}>
                  {cat}
                </MenuItem>
              ))}
            </TextField>

            <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap' }}>
              Showing {filteredItems.length} of {stockItems.length} items
            </Typography>
          </Stack>
        </Stack>
      </Box>

      {/* ── Main Data Table ──────────────────────────────────────────────── */}
      <Box
        sx={{
          borderRadius: '20px',
          border: '1.5px solid #F1ECE8',
          bgcolor: '#FFFFFF',
          overflow: 'hidden',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)'
        }}
      >
        {filteredItems.length === 0 ? (
          <Box sx={{ py: 8, px: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
            <Box
              sx={{
                width: 64,
                height: 64,
                borderRadius: '20px',
                bgcolor: '#FFF1EE',
                color: BRAND,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Inventory2RoundedIcon sx={{ fontSize: 32 }} />
            </Box>
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>
              {searchTerm ? 'No matching stock items found' : 'No Stock Items Registered Yet'}
            </Typography>
            <Typography sx={{ fontSize: '0.84rem', color: '#64748B', textAlign: 'center', maxWidth: 440 }}>
              {searchTerm
                ? 'Try adjusting your search criteria or filter options to locate items.'
                : 'Add raw materials, specify standard measurement units, and establish low-stock reorder thresholds.'}
            </Typography>
            {!searchTerm && (
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon sx={{ fontSize: 18 }} />}
                onClick={handleOpenAdd}
                sx={{
                  mt: 1,
                  background: GRADIENT,
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  borderRadius: '12px',
                  px: 3,
                  py: 1,
                  textTransform: 'none',
                  boxShadow: '0 4px 14px rgba(222,90,61,0.25)',
                  '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' }
                }}
              >
                Add First Stock Item
              </Button>
            )}
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pl: 3 }}>
                    Item Details
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75 }}>
                    Item Type / Category
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75 }}>
                    Standard Unit
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75 }}>
                    Reorder Level
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pr: 3 }}>
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredItems.map((item) => (
                  <TableRow
                    key={item.id || item._id}
                    hover
                    sx={{
                      '&:hover': { bgcolor: '#FDFBF9' },
                      transition: 'background-color 0.15s ease'
                    }}
                  >
                    {/* Item Name */}
                    <TableCell sx={{ py: 2, pl: 3 }}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Box
                          sx={{
                            width: 38,
                            height: 38,
                            borderRadius: '12px',
                            bgcolor: '#FFF1EE',
                            color: BRAND,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          <Inventory2RoundedIcon sx={{ fontSize: 20 }} />
                        </Box>
                        <Box>
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A' }}>
                              {item.name}
                            </Typography>
                            {item.isLiquor && (
                              <Box sx={{ px: 0.75, py: 0.1, borderRadius: '8px', bgcolor: '#FEF3C7', color: '#92400E', fontSize: '0.64rem', fontWeight: 800 }}>
                                LIQUOR
                              </Box>
                            )}
                          </Stack>
                          <Typography sx={{ fontSize: '0.74rem', color: '#94A3B8', fontWeight: 500 }}>
                            Raw Material Item
                          </Typography>
                        </Box>
                      </Stack>
                    </TableCell>

                    {/* Category */}
                    <TableCell sx={{ py: 2 }}>
                      {item.category ? (
                        <Box
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 0.75,
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '10px',
                            bgcolor: '#F1F5F9',
                            color: '#334155',
                            fontSize: '0.76rem',
                            fontWeight: 700
                          }}
                        >
                          <CategoryRoundedIcon sx={{ fontSize: 14, color: '#64748B' }} />
                          {item.category}
                        </Box>
                      ) : (
                        <Typography sx={{ fontSize: '0.82rem', color: '#94A3B8' }}>—</Typography>
                      )}
                    </TableCell>

                    {/* Unit */}
                    <TableCell sx={{ py: 2 }}>
                      {item.unit ? (
                        <Box
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 0.6,
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '10px',
                            bgcolor: '#EFF6FF',
                            color: '#1D4ED8',
                            fontSize: '0.76rem',
                            fontWeight: 800
                          }}
                        >
                          <ScaleRoundedIcon sx={{ fontSize: 14 }} />
                          {item.unit}
                        </Box>
                      ) : (
                        <Typography sx={{ fontSize: '0.82rem', color: '#94A3B8' }}>—</Typography>
                      )}
                    </TableCell>

                    {/* Reorder Level */}
                    <TableCell sx={{ py: 2 }}>
                      {item.reorderLevel > 0 ? (
                        <Box
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 0.75,
                            px: 1.25,
                            py: 0.35,
                            borderRadius: '10px',
                            bgcolor: '#FFFBEB',
                            color: '#B45309',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            border: '1px solid #FEF3C7'
                          }}
                        >
                          <WarningAmberRoundedIcon sx={{ fontSize: 15 }} />
                          {item.reorderLevel} {item.unit || ''}
                        </Box>
                      ) : (
                        <Typography sx={{ fontSize: '0.82rem', color: '#94A3B8', fontWeight: 500 }}>
                          Not Set
                        </Typography>
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell align="right" sx={{ py: 2, pr: 3 }}>
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Tooltip title="Edit Stock Item">
                          <IconButton
                            size="small"
                            onClick={() => handleOpenEdit(item)}
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: '10px',
                              bgcolor: '#F8FAFC',
                              color: '#64748B',
                              border: '1px solid #E2E8F0',
                              '&:hover': { bgcolor: '#FFF1EE', color: BRAND, borderColor: '#FDBA74' }
                            }}
                          >
                            <EditRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>

                        <Tooltip title="Delete Item">
                          <IconButton
                            size="small"
                            onClick={() => setDeleteTarget(item)}
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: '10px',
                              bgcolor: '#F8FAFC',
                              color: '#64748B',
                              border: '1px solid #E2E8F0',
                              '&:hover': { bgcolor: '#FEF2F2', color: '#EF4444', borderColor: '#FECACA' }
                            }}
                          >
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>

      {/* ── Add / Edit Dialog Modal ───────────────────────────────────────── */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        fullScreen={isMobile}
        PaperProps={{
          sx: {
            borderRadius: isMobile ? 0 : '24px',
            overflow: 'hidden',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)'
          }
        }}
      >
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '14px',
                    bgcolor: 'rgba(255,255,255,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Inventory2RoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Stock Item' : 'Add Stock Item'}
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    {editTarget ? 'Update raw material item details & thresholds' : 'Define a new raw material item for recipes'}
                  </Typography>
                </Box>
              </Stack>
              <IconButton
                size="small"
                onClick={() => setDialogOpen(false)}
                sx={{
                  color: '#FFFFFF',
                  bgcolor: 'rgba(255,255,255,0.15)',
                  borderRadius: '10px',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.25)' }
                }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: { xs: 2.5, sm: 3 }, bgcolor: '#FAF8F6' }}>
          <Grid container spacing={2.5}>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Item Name *
                </Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. Chicken Breast / Basmati Rice"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Item Type / Category
                </Typography>
                <TextField
                  select
                  fullWidth
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                >
                  <MenuItem value=""><em>None</em></MenuItem>
                  {itemTypes.map((t) => (
                    <MenuItem key={t.id || t._id} value={t.name}>
                      {t.name}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>

            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Measurement Unit
                </Typography>
                <TextField
                  select
                  fullWidth
                  value={form.unit}
                  onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                >
                  <MenuItem value=""><em>None</em></MenuItem>
                  {UNITS.map((u) => (
                    <MenuItem key={u} value={u}>
                      {u}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Grid>

            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Reorder Level <Typography component="span" sx={{ color: '#94A3B8', fontSize: '0.72rem', textTransform: 'none', fontWeight: 500 }}>(Optional alert threshold)</Typography>
                </Typography>
                <TextField
                  fullWidth
                  type="number"
                  placeholder="e.g. 10"
                  value={form.reorderLevel}
                  onChange={(e) => setForm((p) => ({ ...p, reorderLevel: e.target.value }))}
                  inputProps={{ min: 0, step: 'any' }}
                  helperText="Below this quantity, inventory displays Low Stock or Critical warning indicators"
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      bgcolor: '#FFFFFF',
                      borderRadius: '14px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      '& fieldset': { borderColor: '#E2E8F0' },
                      '&:hover fieldset': { borderColor: '#CBD5E1' }
                    }
                  }}
                />
              </Stack>
            </Grid>

            {/* Liquor Item (2026-11-23, Bar Module) — gated, hidden entirely for a non-bar tenant
                (agent.md §8). Bar Stock Report/Excise Report filter to only items tagged here. */}
            {barModuleEnabled && (
              <Grid size={12}>
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ p: 1.5, borderRadius: '14px', bgcolor: '#FFF3EE', border: '1px solid #FFD5C8' }}>
                  <Box>
                    <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A' }}>Liquor Item</Typography>
                    <Typography sx={{ fontSize: '0.74rem', color: '#64748B' }}>
                      Tag this bottle/can as alcoholic stock — only tagged items show up on Bar Stock Report &amp; Excise Report
                    </Typography>
                  </Box>
                  <Switch checked={form.isLiquor} onChange={(e) => setForm((p) => ({ ...p, isLiquor: e.target.checked }))} />
                </Stack>
              </Grid>
            )}
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2.5, sm: 3 }, py: 2.25, bgcolor: '#FFFFFF', borderTop: '1px solid #F1ECE8' }}>
          <Button
            onClick={() => setDialogOpen(false)}
            sx={{
              borderRadius: '12px',
              px: 2.5,
              color: '#64748B',
              fontWeight: 700,
              textTransform: 'none',
              '&:hover': { bgcolor: '#F1F5F9' }
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || !form.name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: '12px',
              px: 3.5,
              py: 1,
              fontWeight: 800,
              textTransform: 'none',
              background: GRADIENT,
              boxShadow: '0 4px 14px rgba(222,90,61,0.25)',
              '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {editTarget ? 'Update Item' : 'Add Item'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirmation Dialog ────────────────────────────────────── */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: '24px', p: 1 } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Typography sx={{ fontSize: '1.2rem', fontWeight: 900, color: '#0F172A' }}>
            Delete Stock Item?
          </Typography>
          <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>
            Are you sure you want to remove <strong>"{deleteTarget?.name}"</strong>? It will no longer appear in raw material lists.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button
            onClick={() => setDeleteTarget(null)}
            sx={{ borderRadius: '12px', fontWeight: 700, color: '#64748B', textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleDelete}
            disabled={mutating}
            sx={{
              borderRadius: '12px',
              fontWeight: 800,
              textTransform: 'none',
              px: 3,
              boxShadow: '0 4px 12px rgba(239,68,68,0.25)'
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
