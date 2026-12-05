import { useEffect, useState } from 'react';

import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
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
import { fetchFloors, createFloorEntry, updateFloorEntry, deleteFloorEntry } from '../../../store/slices/hotel';

function getInitialForm() {
  return { floorNo: '', floorName: '' };
}

function ordinal(n) {
  const num = parseInt(n, 10);
  if (isNaN(num)) return n;
  if (num === 0) return 'Ground';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = num % 100;
  return num + (s[(v - 20) % 10] || s[v] || s[0]);
}

export default function Floor() {
  const dispatch = useDispatch();
  const floors   = useSelector((s) => s.hotel.floors);
  const mutating = useSelector((s) => s.hotel.mutating);

  const [dialogOpen, setDialogOpen]     = useState(false);
  const [editTarget, setEditTarget]     = useState(null);
  const [form, setForm]                 = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => { dispatch(fetchFloors()); }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (fl) => {
    setEditTarget(fl);
    setForm({ floorNo: fl.floorNo, floorName: fl.floorName });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (form.floorNo === '' || !form.floorName.trim()) return;
    try {
      if (editTarget) {
        await dispatch(updateFloorEntry({ id: editTarget._id, payload: form })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Floor updated', severity: 'success' }));
      } else {
        await dispatch(createFloorEntry(form)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Floor added', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteFloorEntry(deleteTarget._id)).unwrap();
      dispatch(openSnackbar({ open: true, message: `"${deleteTarget.floorName}" deleted`, severity: 'info' }));
      setDeleteTarget(null);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Delete failed', severity: 'error' }));
    }
  };

  const sorted = [...floors].sort((a, b) => Number(a.floorNo) - Number(b.floorNo));

  return (
    <Grid container spacing={3}>
      <Grid size={12}>
        <MainCard
          border
          boxShadow
          title="Floor Master"
          secondary={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}>
              Add Floor
            </Button>
          }
        >
          {floors.length === 0 ? (
            <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, bgcolor: 'grey.50', borderRadius: 3, border: '1.5px dashed', borderColor: 'divider' }}>
              <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: 'primary.light', display: 'grid', placeItems: 'center' }}>
                <ApartmentRoundedIcon sx={{ fontSize: 28, color: 'primary.main' }} />
              </Box>
              <Typography variant="h4" color="text.secondary">No Floors Defined</Typography>
              <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 340 }}>
                Add hotel floors — e.g. Ground Floor, 1st Floor, 2nd Floor. Rooms will be linked to a floor for organised floor-wise management.
              </Typography>
              <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd} sx={{ mt: 0.5 }}>
                Add First Floor
              </Button>
            </Box>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Floor No.</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Floor Name</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sorted.map((fl) => (
                    <TableRow key={fl._id} hover>
                      <TableCell>
                        <Chip
                          label={ordinal(fl.floorNo)}
                          size="small"
                          sx={{ fontWeight: 700, minWidth: 52, bgcolor: 'rgba(37,99,235,0.1)', color: '#2563EB' }}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{fl.floorName}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          <IconButton size="small" onClick={() => handleOpenEdit(fl)} sx={{ color: 'primary.main' }}>
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton size="small" onClick={() => setDeleteTarget(fl)} sx={{ color: 'error.main' }}>
                            <DeleteOutlineRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </MainCard>
      </Grid>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #37474f 0%, #546e7a 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <ApartmentRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Floor' : 'Add Floor'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update floor details' : 'Define a new hotel floor'}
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
            <Grid size={{ xs: 12, sm: 4 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Floor No. *</Typography>
                <TextField
                  fullWidth
                  type="number"
                  inputProps={{ min: 0, max: 99 }}
                  value={form.floorNo}
                  onChange={(e) => setForm((p) => ({ ...p, floorNo: e.target.value }))}
                  helperText="0 = Ground Floor"
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Floor Name *</Typography>
                <TextField
                  fullWidth
                  placeholder="e.g. Ground Floor, 1st Floor"
                  value={form.floorName}
                  onChange={(e) => setForm((p) => ({ ...p, floorName: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={mutating || form.floorNo === '' || !form.floorName.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{
              borderRadius: 2, px: 3,
              background: 'linear-gradient(135deg, #37474f 0%, #546e7a 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #263238 0%, #37474f 100%)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
            }}
          >
            {editTarget ? 'Update' : 'Add Floor'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle>
          <Typography variant="h3">Delete "{deleteTarget?.floorName}"?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>This floor will be permanently removed.</Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
