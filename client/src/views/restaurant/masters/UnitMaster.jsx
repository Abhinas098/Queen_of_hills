import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import StraightenRoundedIcon from '@mui/icons-material/StraightenRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ScaleRoundedIcon from '@mui/icons-material/ScaleRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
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

import { openSnackbar } from '../../../store/slices/snackbar';
import SimpleMasterImportButton from '../../masters/SimpleMasterImportButton';
import {
  fetchUnitMastersData,
  createUnitMasterEntry,
  updateUnitMasterEntry,
  deleteUnitMasterEntry
} from '../../../store/slices/restaurant';

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';
const BRAND = '#DE5A3D';

export default function UnitMaster() {
  const dispatch = useDispatch();
  const units = useSelector((s) => s.restaurant.unitMasters || []);
  const mutating = useSelector((s) => s.restaurant.mutating);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [name, setName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    dispatch(fetchUnitMastersData());
  }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setName('');
    setDialogOpen(true);
  };

  const handleOpenEdit = (unit) => {
    setEditTarget(unit);
    setName(unit.name || '');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateUnitMasterEntry({ id: editTarget.id || editTarget._id, payload: { name: name.trim().toUpperCase() } })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Unit updated successfully', severity: 'success' }));
      } else {
        await dispatch(createUnitMasterEntry({ name: name.trim().toUpperCase() })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Unit added successfully', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteUnitMasterEntry(deleteTarget.id || deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const filteredUnits = useMemo(() => {
    if (!searchTerm.trim()) return units;
    return units.filter((u) =>
      (u.name || '').toLowerCase().includes(searchTerm.toLowerCase().trim())
    );
  }, [units, searchTerm]);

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
              <StraightenRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                  Unit Master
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
                  UOM STANDARDS
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255, 255, 255, 0.9)', mt: 0.25, fontWeight: 500 }}>
                Manage units of measurement (KG, GM, L, ML, PCS) for raw materials, inventory, and recipes
              </Typography>
            </Box>
          </Stack>

          {/* Top Actions */}
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <SimpleMasterImportButton
              kind="unit"
              onImported={() => dispatch(fetchUnitMastersData())}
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
            Add Unit
          </Button>
          </Stack>
        </Stack>
      </Box>

      {/* ── Metric Stats Cards ────────────────────────────────────────────── */}
      <Grid container spacing={2}>
        {/* Total Units */}
        <Grid size={{ xs: 12 }}>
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
                STANDARD UNITS (UOM)
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {units.length} Measures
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
              <StraightenRoundedIcon sx={{ fontSize: 22 }} />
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
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
          <TextField
            size="small"
            placeholder="Search unit by code or name (e.g. KG, GM, L, PCS)..."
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
            sx={{ width: { xs: '100%', sm: 360 } }}
          />

          <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap' }}>
            Showing {filteredUnits.length} of {units.length} units
          </Typography>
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
        {filteredUnits.length === 0 ? (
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
              <StraightenRoundedIcon sx={{ fontSize: 32 }} />
            </Box>
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>
              {searchTerm ? 'No matching measurement units found' : 'No Units Added Yet'}
            </Typography>
            <Typography sx={{ fontSize: '0.84rem', color: '#64748B', textAlign: 'center', maxWidth: 440 }}>
              {searchTerm
                ? 'Try searching with different keywords.'
                : 'Add standard measurement units (e.g. KG, GM, L, ML, PCS, BOTTLE) used across portions and receipt notes.'}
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
                Add First Unit
              </Button>
            )}
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pl: 3 }}>
                    Unit of Measurement (UOM)
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75 }}>
                    Standard Badge
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pr: 3 }}>
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredUnits.map((unit) => (
                  <TableRow
                    key={unit.id || unit._id}
                    hover
                    sx={{
                      '&:hover': { bgcolor: '#FDFBF9' },
                      transition: 'background-color 0.15s ease'
                    }}
                  >
                    {/* Unit Name */}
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
                          <ScaleRoundedIcon sx={{ fontSize: 20 }} />
                        </Box>
                        <Box>
                          <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A' }}>
                            {unit.name}
                          </Typography>
                          <Typography sx={{ fontSize: '0.74rem', color: '#94A3B8', fontWeight: 500 }}>
                            Measurement Standard
                          </Typography>
                        </Box>
                      </Stack>
                    </TableCell>

                    {/* Standard Badge */}
                    <TableCell sx={{ py: 2 }}>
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
                        <StraightenRoundedIcon sx={{ fontSize: 14 }} />
                        {unit.name}
                      </Box>
                    </TableCell>

                    {/* Actions */}
                    <TableCell align="right" sx={{ py: 2, pr: 3 }}>
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Tooltip title="Edit Unit">
                          <IconButton
                            size="small"
                            onClick={() => handleOpenEdit(unit)}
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

                        <Tooltip title="Delete Unit">
                          <IconButton
                            size="small"
                            onClick={() => setDeleteTarget(unit)}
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
        maxWidth="xs"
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
                  <StraightenRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Unit' : 'Add Unit'}
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    {editTarget ? 'Update measurement unit symbol' : 'Define a new measurement unit (UOM)'}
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
          <Stack spacing={0.75} sx={{ mt: 1 }}>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              Unit Name / Symbol *
            </Typography>
            <TextField
              fullWidth
              placeholder="e.g. KG / GM / L / ML / PCS / PACKET"
              value={name}
              onChange={(e) => setName(e.target.value)}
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
            disabled={mutating || !name.trim()}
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
            {editTarget ? 'Update Unit' : 'Add Unit'}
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
            Delete Unit?
          </Typography>
          <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>
            Are you sure you want to remove <strong>"{deleteTarget?.name}"</strong>? It will no longer appear in unit dropdowns.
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
