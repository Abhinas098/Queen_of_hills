import { useEffect, useState } from 'react';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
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
import { fetchFoodPlans, createFoodPlanEntry, updateFoodPlanEntry, deleteFoodPlanEntry } from '../../../store/slices/hotel';

const MEAL_COLORS = { breakfast: '#f57c00', lunch: '#388e3c', dinner: '#1565c0' };

function getInitialForm() {
  return { code: '', name: '', description: '', breakfast: false, lunch: false, dinner: false, extraCharge: '' };
}

function PlanCard({ plan, onEdit, onDelete }) {
  const meals = [
    plan.breakfast && { label: 'Breakfast', color: MEAL_COLORS.breakfast },
    plan.lunch     && { label: 'Lunch',     color: MEAL_COLORS.lunch },
    plan.dinner    && { label: 'Dinner',    color: MEAL_COLORS.dinner }
  ].filter(Boolean);

  return (
    <Box
      sx={{
        p: 2.5,
        borderRadius: 3,
        border: '1.5px solid',
        borderColor: 'rgba(99,102,241,0.22)',
        bgcolor: 'rgba(99,102,241,0.03)',
        height: '100%',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
        '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 10px 24px rgba(99,102,241,0.12)' }
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip label={plan.code} color="secondary" size="small" sx={{ fontWeight: 800, fontSize: 13 }} />
          <Typography variant="h5" sx={{ fontWeight: 700 }}>{plan.name}</Typography>
        </Stack>
        <Stack direction="row" spacing={0.5}>
          <IconButton size="small" onClick={() => onEdit(plan)} sx={{ color: 'primary.main', borderRadius: 1.5 }}>
            <EditRoundedIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" onClick={() => onDelete(plan)} sx={{ color: 'error.main', borderRadius: 1.5 }}>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>

      {plan.description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, fontSize: 12 }}>{plan.description}</Typography>
      )}

      <Stack direction="row" spacing={0.75} sx={{ mt: 1.5, flexWrap: 'wrap', gap: 0.75 }}>
        {meals.length > 0
          ? meals.map((m) => (
              <Box key={m.label} sx={{ px: 1.25, py: 0.35, borderRadius: 1.5, bgcolor: alpha(m.color, 0.1), border: `1px solid ${alpha(m.color, 0.28)}` }}>
                <Typography sx={{ fontSize: 11, fontWeight: 700, color: m.color }}>{m.label}</Typography>
              </Box>
            ))
          : <Typography variant="caption" color="text.disabled">Room only — no meals</Typography>
        }
      </Stack>

      {plan.extraCharge > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Plan Rate: ₹{Number(plan.extraCharge).toLocaleString('en-IN')} / night
        </Typography>
      )}
    </Box>
  );
}

export default function FoodPlan() {
  const dispatch  = useDispatch();
  const foodPlans = useSelector((s) => s.hotel.foodPlans);
  const mutating  = useSelector((s) => s.hotel.mutating);

  const [dialogOpen, setDialogOpen]     = useState(false);
  const [editTarget, setEditTarget]     = useState(null);
  const [form, setForm]                 = useState(getInitialForm());
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => { dispatch(fetchFoodPlans()); }, [dispatch]);

  const handleOpenAdd = () => {
    setEditTarget(null);
    setForm(getInitialForm());
    setDialogOpen(true);
  };

  const handleOpenEdit = (plan) => {
    setEditTarget(plan);
    setForm({
      code: plan.code,
      name: plan.name,
      description: plan.description,
      breakfast: !!plan.breakfast,
      lunch:     !!plan.lunch,
      dinner:    !!plan.dinner,
      extraCharge: plan.extraCharge,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.code.trim() || !form.name.trim()) return;
    try {
      const payload = { ...form, breakfast: form.breakfast ? 1 : 0, lunch: form.lunch ? 1 : 0, dinner: form.dinner ? 1 : 0 };
      if (editTarget) {
        await dispatch(updateFoodPlanEntry({ id: editTarget._id, payload })).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Food plan updated', severity: 'success' }));
      } else {
        await dispatch(createFoodPlanEntry(payload)).unwrap();
        dispatch(openSnackbar({ open: true, message: 'Food plan added', severity: 'success' }));
      }
      setDialogOpen(false);
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Operation failed', severity: 'error' }));
    }
  };

  const handleDelete = async () => {
    try {
      await dispatch(deleteFoodPlanEntry(deleteTarget._id)).unwrap();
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
          title="Food Plan Master"
          secondary={
            <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd}>
              Add Food Plan
            </Button>
          }
        >
          {foodPlans.length === 0 ? (
            <Box sx={{ py: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, bgcolor: 'grey.50', borderRadius: 3, border: '1.5px dashed', borderColor: 'divider' }}>
              <Box sx={{ width: 56, height: 56, borderRadius: 3, bgcolor: 'rgba(99,102,241,0.1)', display: 'grid', placeItems: 'center' }}>
                <RestaurantMenuRoundedIcon sx={{ fontSize: 28, color: '#6366f1' }} />
              </Box>
              <Typography variant="h4" color="text.secondary">No Food Plans Defined</Typography>
              <Typography variant="body2" color="text.disabled" sx={{ textAlign: 'center', maxWidth: 340 }}>
                Create meal plans — EP (no meals), CP (breakfast), MAP (breakfast + dinner), AP (all meals) — to attach to hotel bookings.
              </Typography>
              <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={handleOpenAdd} sx={{ mt: 0.5 }}>
                Add First Food Plan
              </Button>
            </Box>
          ) : (
            <Grid container spacing={2}>
              {foodPlans.map((plan) => (
                <Grid key={plan._id} size={{ xs: 12, sm: 6, md: 4 }}>
                  <PlanCard plan={plan} onEdit={handleOpenEdit} onDelete={setDeleteTarget} />
                </Grid>
              ))}
            </Grid>
          )}
        </MainCard>
      </Grid>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
        <DialogTitle sx={{ p: 0 }}>
          <Box sx={{ background: 'linear-gradient(135deg, #bf360c 0%, #f4511e 100%)', px: 3, py: 2.5 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={2} alignItems="center">
                <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                  <RestaurantMenuRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {editTarget ? 'Edit Food Plan' : 'Add Food Plan'}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                    {editTarget ? 'Update meal plan details' : 'Create a new meal plan for bookings'}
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
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Plan Code *</Typography>
                <TextField fullWidth inputProps={{ maxLength: 6 }} value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Plan Name *</Typography>
                <TextField fullWidth value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Description</Typography>
                <TextField fullWidth multiline rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Stack>
            </Grid>
            <Grid size={12}>
              <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 1.25 }}>Meals Included</Typography>
                <Stack direction="row" spacing={1}>
                  <FormControlLabel control={<Checkbox checked={form.breakfast} onChange={(e) => setForm((p) => ({ ...p, breakfast: e.target.checked }))} color="warning" />} label="Breakfast" />
                  <FormControlLabel control={<Checkbox checked={form.lunch} onChange={(e) => setForm((p) => ({ ...p, lunch: e.target.checked }))} color="success" />} label="Lunch" />
                  <FormControlLabel control={<Checkbox checked={form.dinner} onChange={(e) => setForm((p) => ({ ...p, dinner: e.target.checked }))} color="primary" />} label="Dinner" />
                </Stack>
              </Box>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Plan Rate</Typography>
                <TextField
                  fullWidth type="number"
                  value={form.extraCharge}
                  onChange={(e) => setForm((p) => ({ ...p, extraCharge: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
          <Button color="secondary" onClick={() => setDialogOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={mutating || !form.code.trim() || !form.name.trim()}
            startIcon={mutating ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #bf360c 0%, #f4511e 100%)', '&:hover': { background: 'linear-gradient(135deg, #870000 0%, #bf360c 100%)' }, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {editTarget ? 'Update' : 'Add Food Plan'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle>
          <Typography variant="h3">Delete "{deleteTarget?.name}"?</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>This food plan will be permanently removed.</Typography>
        </DialogTitle>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={mutating}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Grid>
  );
}
