import { useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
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
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import MainCard from '../../../ui-component/cards/MainCard';
import { useDispatch, useSelector } from '../../../store';
import { openSnackbar } from '../../../store/slices/snackbar';
import { fetchRoomCategories, createRoomCategoryEntry, updateRoomCategoryEntry, deleteRoomCategoryEntry } from '../../../store/slices/hotel';

const ACCENT_COLORS = ['#1976d2', '#7b1fa2', '#2e7d32', '#e65100', '#c62828', '#00838f'];

function getInitialForm() {
  return { name: '', description: '', maxOccupancy: '', baseRate: '' };
}

function TypeCard({ roomType, colorIndex, onEdit, onDelete }) {
  const color = ACCENT_COLORS[colorIndex % ACCENT_COLORS.length];

  return (
    <Box
      sx={{
        p: 2.5,
        borderRadius: 3,
        border: '1.5px solid',
        borderColor: alpha(color, 0.25),
        bgcolor: alpha(color, 0.04),
        height: '100%',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
        '&:hover': { transform: 'translateY(-2px)', boxShadow: `0 10px 24px ${alpha(color, 0.14)}` }
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: alpha(color, 0.14), display: 'grid', placeItems: 'center' }}>
          <MeetingRoomRoundedIcon sx={{ color, fontSize: 22 }} />
        </Box>
        <Stack direction="row" spacing={0.75}>
          <IconButton size="small" onClick={() => onEdit(roomType)}
            sx={{ border: '1px solid', borderColor: alpha(color, 0.25), color, borderRadius: 2 }}>
            <EditRoundedIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" onClick={() => onDelete(roomType)}
            sx={{ border: '1px solid', borderColor: alpha('#c62828', 0.25), color: 'error.main', borderRadius: 2 }}>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>

      <Stack spacing={0.4} sx={{ mt: 1.5 }}>
        <Typography variant="h4" sx={{ fontWeight: 700 }}>{roomType.name}</Typography>
        {roomType.description && (
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12 }}>{roomType.description}</Typography>
        )}
        <Stack direction="row" spacing={2} sx={{ mt: 0.75 }}>
          <Box>
            <Typography variant="caption" color="text.secondary">Base Rate</Typography>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {roomType.baseRate ? `₹${Number(roomType.baseRate).toLocaleString('en-IN')}` : '—'}
            </Typography>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">Max Occupancy</Typography>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{roomType.maxOccupancy || '—'} pax</Typography>
          </Box>
        </Stack>
      </Stack>
    </Box>
  );
}

export default function RoomType() {
  const dispatch      = useDispatch();
  const roomCategories = useSelector((s) => s.hotel.roomCategories);
  const mutating      = useSelector((s) => s.hotel.mutating);

  const [dialogOpen, setDialogOpen]     = useState(false);
  const [editTarget, setEditTarget]     = useState(null);
  const [form, setForm]                 = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => { dispatch(fetchRoomCategories()); }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (rt) => {
    setEditTarget(rt);
    setForm({ name: rt.name, description: rt.description, maxOccupancy: rt.maxOccupancy, baseRate: rt.baseRate });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateRoomCategoryEntry({ id: editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Room type updated', severity: 'success' }));
      } else {
        await dispatch(createRoomCategoryEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Room type added', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteRoomCategoryEntry(deleteTarget._id)).unwrap();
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
          title="Room Type Master"
          secondary={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}>
              Add Room Type
            </Button>
          }
        >
          {roomCategories.length === 0 ? (
            <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, bgcolor: 'grey.50', borderRadius: 3, border: '1.5px dashed', borderColor: 'divider' }}>
              <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: 'primary.light', display: 'grid', placeItems: 'center' }}>
                <MeetingRoomRoundedIcon sx={{ fontSize: 28, color: 'primary.main' }} />
              </Box>
              <Typography variant="h4" color="text.secondary">No Room Types Added</Typography>
              <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 320 }}>
                Define your room categories — Standard, Deluxe, Suite, Presidential — and set base rates for each.
              </Typography>
              <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd} sx={{ mt: 0.5 }}>
                Add First Room Type
              </Button>
            </Box>
          ) : (
            <Grid container spacing={2}>
              {roomCategories.map((rt, i) => (
                <Grid key={rt._id} size={{ xs: 12, sm: 6, md: 4 }}>
                  <TypeCard roomType={rt} colorIndex={i} onEdit={handleOpenEdit} onDelete={setDeleteTarget} />
                </Grid>
              ))}
            </Grid>
          )}
        </MainCard>
      </Grid>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #4527a0 0%, #7b1fa2 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <MeetingRoomRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Room Type' : 'Add Room Type'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update category details' : 'Define a new room category'}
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
          <Grid container spacing={2.5}>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room Type Name *</Typography>
                <TextField fullWidth value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Description</Typography>
                <TextField fullWidth multiline rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Base Rate / Night</Typography>
                <TextField
                  fullWidth type="number"
                  value={form.baseRate}
                  onChange={(e) => setForm((p) => ({ ...p, baseRate: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Max Occupancy</Typography>
                <TextField
                  fullWidth type="number"
                  value={form.maxOccupancy}
                  onChange={(e) => setForm((p) => ({ ...p, maxOccupancy: e.target.value }))}
                  InputProps={{ endAdornment: <InputAdornment position="end">pax</InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={mutating || !form.name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #4527a0 0%, #7b1fa2 100%)', '&:hover': { background: 'linear-gradient(135deg, #311b92 0%, #6a1b9a 100%)' }, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {editTarget ? 'Update' : 'Add Room Type'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle>
          <Typography variant="h3">Delete "{deleteTarget?.name}"?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>This room type will be removed permanently.</Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
