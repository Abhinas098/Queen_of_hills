import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import SellRoundedIcon from '@mui/icons-material/SellRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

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
import {
  fetchSaleTypeMastersData,
  createSaleTypeMasterEntry,
  updateSaleTypeMasterEntry,
  deleteSaleTypeMasterEntry
} from '../../../store/slices/restaurant';

// Sale Type Master (2026-11-23) — a flat, channel-independent list of sale types (e.g. "Birthday
// Sale", "Event Sale", "Corporate Sale"). Shown as a dropdown on EVERY channel's order screen
// (Dine In, Bar, or any custom Channel Master channel) — adding a sale type never requires creating
// or editing a channel, unlike Channel Master's own per-channel nested Types list.
const GRADIENT = 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)';
const BRAND = '#6366F1';

export default function SaleTypeMaster() {
  const dispatch = useDispatch();
  const saleTypes = useSelector((s) => s.restaurant.saleTypeMasters || []);
  const mutating = useSelector((s) => s.restaurant.mutating);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [name, setName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    dispatch(fetchSaleTypeMastersData());
  }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setName('');
    setDialogOpen(true);
  };

  const handleOpenEdit = (saleType) => {
    setEditTarget(saleType);
    setName(saleType.name || '');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateSaleTypeMasterEntry({ id: editTarget.id || editTarget._id, payload: { name: name.trim() } })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Sale type updated successfully', severity: 'success' }));
      } else {
        await dispatch(createSaleTypeMasterEntry({ name: name.trim() })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Sale type added successfully', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteSaleTypeMasterEntry(deleteTarget.id || deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const filteredSaleTypes = useMemo(() => {
    if (!searchTerm.trim()) return saleTypes;
    return saleTypes.filter((t) =>
      (t.name || '').toLowerCase().includes(searchTerm.toLowerCase().trim())
    );
  }, [saleTypes, searchTerm]);

  return (
    <Stack spacing={2.5}>
      {/* ── Top Hero Banner ──────────────────────────────────────────────── */}
      <Box
        sx={{
          p: { xs: 2, sm: 2.25 },
          borderRadius: '18px',
          background: GRADIENT,
          color: '#FFFFFF',
          boxShadow: '0 6px 20px -4px rgba(99,102,241,0.28)'
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
          spacing={2}
        >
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
              <SellRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
            </Box>
            <Box>
              <Stack direction="row" spacing={1.2} alignItems="center">
                <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
                  Sale Type Master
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
                  WORKS ON EVERY CHANNEL
                </Box>
              </Stack>
              <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255, 255, 255, 0.9)', mt: 0.25, fontWeight: 500 }}>
                Manage sale types (Birthday Sale, Event Sale, Corporate Sale) selectable on any order, independent of Channel Master
              </Typography>
            </Box>
          </Stack>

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
            Add Sale Type
          </Button>
        </Stack>
      </Box>

      {/* ── Metric Stats Card ─────────────────────────────────────────────── */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12 }}>
          <Box
            sx={{
              p: 2.25,
              borderRadius: '20px',
              border: '1.5px solid #ECEBFD',
              bgcolor: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(15,23,42,0.03)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}
          >
            <Box>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                SALE TYPES
              </Typography>
              <Typography sx={{ fontSize: '1.45rem', fontWeight: 900, color: '#0F172A', mt: 0.5, letterSpacing: '-0.02em' }}>
                {saleTypes.length} Types
              </Typography>
            </Box>
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                bgcolor: '#EEF2FF',
                color: BRAND,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <SellRoundedIcon sx={{ fontSize: 22 }} />
            </Box>
          </Box>
        </Grid>
      </Grid>

      {/* ── Search Controls ──────────────────────────────────────────────── */}
      <Box
        sx={{
          p: 2,
          borderRadius: '20px',
          border: '1.5px solid #ECEBFD',
          bgcolor: '#FFFFFF',
          boxShadow: '0 2px 8px rgba(15,23,42,0.02)'
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
          <TextField
            size="small"
            placeholder="Search sale type (e.g. Birthday, Event, Corporate)..."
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
            Showing {filteredSaleTypes.length} of {saleTypes.length} sale types
          </Typography>
        </Stack>
      </Box>

      {/* ── Main Data Table ──────────────────────────────────────────────── */}
      <Box
        sx={{
          borderRadius: '20px',
          border: '1.5px solid #ECEBFD',
          bgcolor: '#FFFFFF',
          overflow: 'hidden',
          boxShadow: '0 4px 16px rgba(15,23,42,0.03)'
        }}
      >
        {filteredSaleTypes.length === 0 ? (
          <Box sx={{ py: 8, px: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
            <Box
              sx={{
                width: 64,
                height: 64,
                borderRadius: '20px',
                bgcolor: '#EEF2FF',
                color: BRAND,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <SellRoundedIcon sx={{ fontSize: 32 }} />
            </Box>
            <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>
              {searchTerm ? 'No matching sale types found' : 'No Sale Types Added Yet'}
            </Typography>
            <Typography sx={{ fontSize: '0.84rem', color: '#64748B', textAlign: 'center', maxWidth: 440 }}>
              {searchTerm
                ? 'Try searching with different keywords.'
                : 'Add sale types (e.g. Birthday Sale, Event Sale, Corporate Sale) — they will show up as a dropdown on every order, on any channel.'}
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
                  boxShadow: '0 4px 14px rgba(99,102,241,0.3)',
                  '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' }
                }}
              >
                Add First Sale Type
              </Button>
            )}
          </Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table>
              <TableHead>
                <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pl: 3 }}>
                    Sale Type
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.74rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', py: 1.75, pr: 3 }}>
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredSaleTypes.map((saleType) => (
                  <TableRow
                    key={saleType.id || saleType._id}
                    hover
                    sx={{
                      '&:hover': { bgcolor: '#FAFAFF' },
                      transition: 'background-color 0.15s ease'
                    }}
                  >
                    <TableCell sx={{ py: 2, pl: 3 }}>
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Box
                          sx={{
                            width: 38,
                            height: 38,
                            borderRadius: '12px',
                            bgcolor: '#EEF2FF',
                            color: BRAND,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          <SellRoundedIcon sx={{ fontSize: 20 }} />
                        </Box>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: '#0F172A' }}>
                          {saleType.name}
                        </Typography>
                      </Stack>
                    </TableCell>

                    <TableCell align="right" sx={{ py: 2, pr: 3 }}>
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Tooltip title="Edit Sale Type">
                          <IconButton
                            size="small"
                            onClick={() => handleOpenEdit(saleType)}
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: '10px',
                              bgcolor: '#F8FAFC',
                              color: '#64748B',
                              border: '1px solid #E2E8F0',
                              '&:hover': { bgcolor: '#EEF2FF', color: BRAND, borderColor: '#C7D2FE' }
                            }}
                          >
                            <EditRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>

                        <Tooltip title="Delete Sale Type">
                          <IconButton
                            size="small"
                            onClick={() => setDeleteTarget(saleType)}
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
                  <SellRoundedIcon sx={{ fontSize: 24, color: '#FFFFFF' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '1.15rem', fontWeight: 900, color: '#FFFFFF', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Sale Type' : 'Add Sale Type'}
                  </Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.85)', mt: 0.3 }}>
                    {editTarget ? 'Update this sale type’s name' : 'Define a new sale type (shows up on every channel)'}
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

        <DialogContent sx={{ p: { xs: 2.5, sm: 3 }, bgcolor: '#FAFAFF' }}>
          <Stack spacing={0.75} sx={{ mt: 1 }}>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              Sale Type Name *
            </Typography>
            <TextField
              fullWidth
              placeholder="e.g. Birthday Sale / Event Sale / Corporate Sale"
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

        <DialogActions sx={{ px: { xs: 2.5, sm: 3 }, py: 2.25, bgcolor: '#FFFFFF', borderTop: '1px solid #ECEBFD' }}>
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
              boxShadow: '0 4px 14px rgba(99,102,241,0.3)',
              '&:hover': { background: GRADIENT, filter: 'brightness(1.06)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {editTarget ? 'Update Sale Type' : 'Add Sale Type'}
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
            Delete Sale Type?
          </Typography>
          <Typography sx={{ fontSize: '0.84rem', color: '#64748B', mt: 0.5 }}>
            Are you sure you want to remove <strong>"{deleteTarget?.name}"</strong>? It will no longer appear in the Sale Type dropdown.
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
