import { useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import RoomServiceRoundedIcon from '@mui/icons-material/RoomServiceRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import { useDispatch, useSelector } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import { fetchServiceTypes, createServiceTypeEntry, updateServiceTypeEntry, deleteServiceTypeEntry } from '../../../store/slices/hotel';
import { resolveGstRate } from '../../../utils/hotelGst';

const GRADIENT = 'linear-gradient(135deg, #6a1b9a 0%, #8e24aa 100%)';
const ACCENT   = '#6a1b9a';
// 0% added 2026-08-15, agent.md — a genuinely GST-exempt ledger, distinct color (neutral grey,
// not green/red) so it doesn't visually read as "low tax"/"high tax" like the other two.
const GST_RATE_COLOR = { 0: '#616161', 5: '#2e7d32', 18: '#c62828' };

export default function ServiceType() {
  const dispatch     = useDispatch();
  const serviceTypes = useSelector((s) => s.hotel.serviceTypes);
  const mutating     = useSelector((s) => s.hotel.mutating);

  const [dialogOpen,   setDialogOpen]   = useState(false);
  const [editTarget,   setEditTarget]   = useState(null);
  const [name,         setName]         = useState('');
  const [gstRate,      setGstRate]      = useState(18);
  const [sacCode,      setSacCode]      = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => { dispatch(fetchServiceTypes()); }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setName('');
    setGstRate(18);
    setSacCode('');
    setDialogOpen(true);
  };

  const handleOpenEdit = (st) => {
    setEditTarget(st);
    setName(st.name);
    setGstRate(resolveGstRate(st.gstRate));
    setSacCode(st.sacCode || '');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim() || !sacCode.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateServiceTypeEntry({ id: editTarget._id, payload: { name: name.trim(), gstRate, sacCode: sacCode.trim() } })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Service type updated', severity: 'success' }));
      } else {
        await dispatch(createServiceTypeEntry({ name: name.trim(), gstRate, sacCode: sacCode.trim() })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Service type added', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteServiceTypeEntry(deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.name}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title="Service Type Master"
          secondary={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}
              sx={{ background: GRADIENT, '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' } }}>
              Add Service Type
            </Button>
          }
        >
          {serviceTypes.length === 0 ? (
            <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5,
              bgcolor: 'grey.50', borderRadius: 3, border: '1.5px dashed', borderColor: 'divider' }}>
              <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: alpha(ACCENT, 0.1), display: 'grid', placeItems: 'center' }}>
                <RoomServiceRoundedIcon sx={{ fontSize: 28, color: ACCENT }} />
              </Box>
              <Typography variant="h4" color="text.secondary">No Service Types Defined</Typography>
              <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 340 }}>
                Add service types like Car / Transfer, Laundry, Minibar, Parking etc. These appear as quick-select chips when adding other services to a booking.
              </Typography>
              <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}
                sx={{ mt: 0.5, background: GRADIENT }}>
                Add First Service Type
              </Button>
            </Box>
          ) : (
            <Grid container spacing={1.5}>
              {serviceTypes.map((st) => (
                <Grid key={st._id} size={{ xs: 12, sm: 6, md: 4 }}>
                  <Stack direction="row" alignItems="center" spacing={1.5}
                    sx={{ p: 2, borderRadius: 2.5, border: `1.5px solid ${alpha(ACCENT, 0.2)}`,
                      bgcolor: alpha(ACCENT, 0.03),
                      transition: 'box-shadow 0.15s',
                      '&:hover': { boxShadow: `0 4px 16px ${alpha(ACCENT, 0.12)}` },
                    }}>
                    <Box sx={{ width: 38, height: 38, borderRadius: 2, bgcolor: alpha(ACCENT, 0.1),
                      display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <RoomServiceRoundedIcon sx={{ fontSize: 20, color: ACCENT }} />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: 13.5 }}>{st.name}</Typography>
                      <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: 'wrap', gap: 0.5 }}>
                        <Chip
                          label={`GST ${resolveGstRate(st.gstRate)}%`}
                          size="small"
                          sx={{ height: 18, fontSize: 10, fontWeight: 700,
                            bgcolor: alpha(GST_RATE_COLOR[resolveGstRate(st.gstRate)], 0.12),
                            color:   GST_RATE_COLOR[resolveGstRate(st.gstRate)] }}
                        />
                        <Chip
                          label={st.sacCode ? `SAC/HSN ${st.sacCode}` : 'SAC/HSN missing'}
                          size="small"
                          sx={{ height: 18, fontSize: 10, fontWeight: 700,
                            bgcolor: st.sacCode ? alpha(ACCENT, 0.1) : alpha('#c62828', 0.1),
                            color:   st.sacCode ? ACCENT : '#c62828' }}
                        />
                      </Stack>
                    </Box>
                    <IconButton size="small" onClick={() => handleOpenEdit(st)}
                      sx={{ color: 'primary.main', borderRadius: 1.5 }}>
                      <EditRoundedIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" onClick={() => setDeleteTarget(st)}
                      sx={{ color: 'error.main', borderRadius: 1.5 }}>
                      <DeleteOutlineRoundedIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Grid>
              ))}
            </Grid>
          )}
        </MainCard>
      </Grid>

      {/* Add / Edit dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <RoomServiceRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 17, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Service Type' : 'Add Service Type'}
                  </Typography>
                  <Typography sx={{ fontSize: 11.5, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update the service type name' : 'e.g. Car / Transfer, Laundry, Spa'}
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
        <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
          <Stack spacing={2}>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Service Type Name *</Typography>
              <TextField
                fullWidth autoFocus
                placeholder="e.g. Car / Transfer"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
            </Stack>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>SAC/HSN Code *</Typography>
              <TextField
                fullWidth
                placeholder="e.g. 999712 (Laundry), 996601 (Car/Transfer)"
                value={sacCode}
                onChange={(e) => setSacCode(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
              />
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                Required on every tax invoice line for this service — printed on the Other Services bill.
              </Typography>
            </Stack>
            <Stack spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>GST Rate *</Typography>
              <Stack direction="row" spacing={1}>
                {[0, 5, 18].map((rate) => (
                  <Chip
                    key={rate}
                    label={`${rate}% GST`}
                    onClick={() => setGstRate(rate)}
                    sx={{
                      fontWeight: 700, fontSize: 12, cursor: 'pointer',
                      bgcolor: gstRate === rate ? GST_RATE_COLOR[rate] : '#fff',
                      color:   gstRate === rate ? '#fff' : 'text.primary',
                      border:  `1px solid ${gstRate === rate ? GST_RATE_COLOR[rate] : 'rgba(0,0,0,0.18)'}`,
                      '&:hover': { bgcolor: gstRate === rate ? GST_RATE_COLOR[rate] : alpha(ACCENT, 0.08) },
                    }}
                  />
                ))}
              </Stack>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {gstRate === 0
                  ? 'e.g. GST-exempt services — no CGST/SGST charged at all'
                  : gstRate === 5
                    ? 'e.g. Laundry, basic transport — 5% GST (2.5 CGST + 2.5 SGST)'
                    : 'e.g. Minibar, spa, premium services — 18% GST (9 CGST + 9 SGST)'}
              </Typography>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}
            disabled={mutating || !name.trim() || !sacCode.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {editTarget ? 'Update' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete confirm dialog */}
      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle>
          <Typography variant="h3">Delete "{deleteTarget?.name}"?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            This service type will be removed from the quick-select chips.
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
