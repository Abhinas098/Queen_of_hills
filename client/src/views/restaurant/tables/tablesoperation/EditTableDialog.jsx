import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

import TableWaiterPicker from '../components/TableWaiterPicker';

export default function EditTableDialog({ open, form, conflict, isValid, onClose, onFieldChange, onSave }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isBar = Boolean(form.isBar);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      fullScreen={isMobile}
      maxWidth="sm"
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: 'blur(8px)',
            bgcolor: 'rgba(15, 23, 42, 0.45)',
            transition: 'all 0.3s ease-in-out'
          }
        }
      }}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #2563EB 0%, #1e3a8a 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <EditRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Edit Table</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {form.area || 'Area'} · {isBar ? 'Bar' : 'Dining'} section (fixed here)
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.25} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Renaming this table only changes its code/name going forward — past bills and KOTs keep
            whatever name was printed on them at the time.
          </Typography>

          {conflict ? (
            <Box sx={{ p: 1.5, borderRadius: 3, bgcolor: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.16)' }}>
              <Typography variant="body2" sx={{ color: '#b91c1c', fontWeight: 600 }}>
                {conflict}
              </Typography>
            </Box>
          ) : null}

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Table Code *</Typography>
                <TextField
                  fullWidth
                  placeholder="T1"
                  value={form.code}
                  onChange={onFieldChange('code')}
                  error={Boolean(conflict && conflict.toLowerCase().includes('code'))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Display Name *</Typography>
                <TextField
                  fullWidth
                  placeholder="T1"
                  value={form.name}
                  onChange={onFieldChange('name')}
                  error={Boolean(conflict && conflict.toLowerCase().includes('display name'))}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Seats</Typography>
                <TextField
                  fullWidth
                  type="number"
                  value={form.seats}
                  onChange={onFieldChange('seats')}
                  inputProps={{ min: 1 }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={12}>
              <TableWaiterPicker
                active={open}
                value={form.assignedWaiters || []}
                onChange={(ids) => onFieldChange('assignedWaiters')({ target: { value: ids } })}
              />
            </Grid>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Notes</Typography>
                <TextField
                  fullWidth
                  multiline
                  minRows={3}
                  placeholder="Optional notes"
                  value={form.notes}
                  onChange={onFieldChange('notes')}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
          </Grid>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={!isValid}
          sx={{
            borderRadius: 2,
            px: 3,
            background: 'linear-gradient(135deg, #2563EB 0%, #1e3a8a 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
          }}
        >
          Save Changes
        </Button>
      </DialogActions>
    </Dialog>
  );
}

EditTableDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  form: PropTypes.object.isRequired,
  conflict: PropTypes.string,
  isValid: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onFieldChange: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired
};
