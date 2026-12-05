import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

export const GRADIENT = 'linear-gradient(135deg, #BE185D 0%, #831843 100%)';
export const fieldSx = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const daysIn = (month) => (month ? new Date(Date.UTC(2024, month, 0)).getUTCDate() : 31);
export const formatDayMonth = (value) => (value?.day ? `${value.day} ${MONTHS[value.month - 1].slice(0, 3)}` : '—');
export const offerText = (offer) => (offer.type === 'percent' ? `${offer.value}% off` : `₹${offer.value} off`);

export function Field({ label, size = { xs: 12 }, children }) {
  return (
    <Grid size={size}>
      <Stack spacing={0.75}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
          {label}
        </Typography>
        {children}
      </Stack>
    </Grid>
  );
}

Field.propTypes = { label: PropTypes.string.isRequired, size: PropTypes.object, children: PropTypes.node };

export function SelectField({ value, onChange, options, ...rest }) {
  return (
    <TextField select fullWidth size="small" value={value} onChange={(e) => onChange(e.target.value)} sx={fieldSx} {...rest}>
      {options.map((option) => (
        <MenuItem key={option.value} value={option.value}>
          {option.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

SelectField.propTypes = { value: PropTypes.any, onChange: PropTypes.func.isRequired, options: PropTypes.array.isRequired };

// The dialog frame both Special Customers dialogs use.
export function FormDialog({ open, title, subtitle, icon: Icon, busy, onClose, onSave, children }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <Icon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{title}</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', mt: 0.3 }}>{subtitle}</Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Box sx={{ pt: 2 }}>{children}</Box>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} disabled={busy} sx={{ borderRadius: 2 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={onSave}
          disabled={busy}
          startIcon={busy ? <CircularProgress size={14} color="inherit" /> : null}
          sx={{ borderRadius: 2, px: 3, color: '#fff', background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

FormDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  icon: PropTypes.elementType.isRequired,
  busy: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  children: PropTypes.node
};
