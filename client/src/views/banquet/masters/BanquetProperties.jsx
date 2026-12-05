import { useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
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
  createPropertyEntry,
  deletePropertyEntry,
  fetchPropertiesData,
  updatePropertyEntry
} from '../../../store/slices/banquet';

const GRADIENT = 'linear-gradient(135deg, #0d47a1 0%, #1565c0 100%)';

export default function BanquetProperties() {
  const dispatch = useDispatch();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const { properties, loading, mutating } = useSelector((s) => s.banquet);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [name, setName] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  useEffect(() => {
    dispatch(fetchPropertiesData());
  }, [dispatch]);

  const openAdd = () => {
    setEditTarget(null);
    setName('');
    setDialogOpen(true);
  };

  const openEdit = (property) => {
    setEditTarget(property);
    setName(property.name);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditTarget(null);
    setName('');
  };

  const isFormValid = name.trim().length > 0;

  const handleSave = async () => {
    if (!isFormValid) return;
    const payload = { name: name.trim() };
    try {
      if (editTarget) {
        await dispatch(updatePropertyEntry({ id: editTarget._id || editTarget.id, payload })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Property updated', severity: 'success' }));
      } else {
        await dispatch(createPropertyEntry(payload)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Property added', severity: 'success' }));
      }
      closeDialog();
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to save property', severity: 'error' }));
    }
  };

  const handleDelete = async (property) => {
    try {
      await dispatch(deletePropertyEntry(property._id || property.id)).unwrap();
      dispatch(openSnackbar({ open: true, message: 'Property deleted', severity: 'success' }));
    } catch (err) {
      dispatch(openSnackbar({ open: true, message: err?.message || 'Failed to delete property', severity: 'error' }));
    } finally {
      setDeleteConfirm(null);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, minHeight: '100%', background: 'linear-gradient(180deg, #f4f7fb 0%, #eef3f9 100%)' }}>
      <Stack spacing={3}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center', background: GRADIENT, boxShadow: '0 8px 20px rgba(13,71,161,0.28)' }}>
                <ApartmentRoundedIcon sx={{ color: '#fff', fontSize: 22 }} />
              </Box>
              <Box>
                <Typography variant="h2" sx={{ fontWeight: 800, color: '#0f2b5b', lineHeight: 1.1 }}>
                  Property Master
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Manage the properties available when creating banquet reservations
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
            Add Property
          </Button>
        </Stack>

        {loading ? (
          <Stack alignItems="center" justifyContent="center" sx={{ py: 12 }}>
            <CircularProgress />
          </Stack>
        ) : properties.length === 0 ? (
          <Card sx={{ borderRadius: 4, boxShadow: '0 8px 28px rgba(15,23,42,0.06)', border: '1px solid rgba(148,163,184,0.16)' }}>
            <CardContent sx={{ py: 8, textAlign: 'center' }}>
              <Box sx={{ width: 80, height: 80, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'rgba(13,71,161,0.08)', mx: 'auto', mb: 2 }}>
                <ApartmentRoundedIcon sx={{ fontSize: 38, color: '#0d47a1' }} />
              </Box>
              <Typography variant="h4" sx={{ fontWeight: 700, color: '#0f2b5b', mb: 1 }}>
                No properties yet
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380, mx: 'auto', mb: 3 }}>
                Add each property (branch/location) that runs banquet events. They will appear as selectable options in the reservation form.
              </Typography>
              <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={openAdd} sx={{ background: GRADIENT, borderRadius: 2.5 }}>
                Add First Property
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Grid container spacing={2.5}>
            {properties.map((property) => (
              <Grid key={property._id || property.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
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
                  <Box sx={{ height: 5, background: GRADIENT, borderRadius: '16px 16px 0 0' }} />
                  <CardContent sx={{ p: 2.5, flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Box sx={{ width: 40, height: 40, borderRadius: 2, display: 'grid', placeItems: 'center', bgcolor: 'rgba(13,71,161,0.1)', flexShrink: 0 }}>
                        <ApartmentRoundedIcon sx={{ fontSize: 20, color: '#0d47a1' }} />
                      </Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0f2b5b', lineHeight: 1.2 }}>
                        {property.name}
                      </Typography>
                    </Stack>
                    <Stack direction="row" spacing={0.5}>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => openEdit(property)} sx={{ color: 'primary.main', '&:hover': { bgcolor: 'primary.50' } }}>
                          <EditRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" onClick={() => setDeleteConfirm(property)} sx={{ color: 'error.main', '&:hover': { bgcolor: 'error.50' } }}>
                          <DeleteOutlineRoundedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </Stack>

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="sm" fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <ApartmentRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
                    {editTarget ? 'Edit Property' : 'Add Property'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    Define a property available for banquet reservations
                  </Typography>
                </Box>
              </Stack>
              <IconButton size="small" onClick={closeDialog}
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
          <Stack spacing={0.75} sx={{ pt: 0.5 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Property Name *</Typography>
            <TextField fullWidth placeholder="e.g. Siliguri, Darjeeling, Kolkata" value={name}
              onChange={(e) => setName(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={closeDialog} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={mutating || !isFormValid}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {mutating ? 'Saving...' : editTarget ? 'Update Property' : 'Save Property'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteConfirm)} onClose={() => setDeleteConfirm(null)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogContent sx={{ pt: 3, pb: 1, px: 3, textAlign: 'center' }}>
          <Box sx={{ width: 56, height: 56, borderRadius: '50%', bgcolor: 'error.50', display: 'grid', placeItems: 'center', mx: 'auto', mb: 2 }}>
            <DeleteOutlineRoundedIcon sx={{ color: 'error.main', fontSize: 28 }} />
          </Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>Delete Property?</Typography>
          <Typography variant="body2" color="text.secondary">
            <strong>{deleteConfirm?.name}</strong> will be removed and will no longer appear in the reservation form. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'center', gap: 1 }}>
          <Button variant="outlined" color="secondary" onClick={() => setDeleteConfirm(null)} sx={{ borderRadius: 2, minWidth: 100 }}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={() => handleDelete(deleteConfirm)} disabled={mutating}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, minWidth: 100 }}>
            {mutating ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
