import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import Grid from '@mui/system/Grid';

// Open Item — a manually typed name+rate line for something the guest wants that isn't in the
// Menu catalog (agent.md session notes 2026-08-07). Once added it flows through the exact same
// pipeline as a catalog-picked item: same KOT, same bill, same payment receipt. Tax (SGST+CGST vs
// VAT) is decided by the Bar/Dine-in selector below — defaults from which table it's added on
// (`isBar` prop) but is staff-editable (2026-08-08 — was display-only/auto-detect-only before,
// a deliberate earlier design choice reversed per explicit user ask).
export default function OpenItemDialog({ open, isBar, onClose, onAdd, printStations }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [name, setName] = useState('');
  const [rate, setRate] = useState('');
  const [qty, setQty] = useState('1');
  const [type, setType] = useState('dine-in');
  // Print Station (2026-08-10) — optional, same "blank = default printer" convention as a Menu
  // Item's own KOT Station field (Menu.jsx). An Open Item has no MenuItem to derive a station
  // from, so it's picked here and carried on the order line itself (Order.js orderItemSchema).
  const [station, setStation] = useState('');

  useEffect(() => {
    if (open) {
      setName('');
      setRate('');
      setQty('1');
      setType(isBar ? 'bar' : 'dine-in');
      setStation('');
    }
  }, [open, isBar]);

  const rateNum = parseFloat(rate);
  const qtyNum = parseFloat(qty);
  const isValid = name.trim().length > 0 && rateNum > 0 && qtyNum > 0;

  const handleAdd = () => {
    if (!isValid) return;
    onAdd(name.trim(), rateNum, qtyNum, type, station || null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      fullScreen={isMobile}
      maxWidth="xs"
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
        <Box sx={{ background: 'linear-gradient(135deg, #F97316 0%, #C2410C 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <EditNoteRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Open Item</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  Something the guest wants that isn't on the menu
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
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item Belongs To *</Typography>
            <ToggleButtonGroup
              exclusive
              fullWidth
              value={type}
              onChange={(_, val) => { if (val) setType(val); }}
              sx={{
                '& .MuiToggleButton-root': {
                  textTransform: 'none', fontWeight: 700, borderRadius: '8px !important',
                  border: '1px solid rgba(148,163,184,0.28) !important', py: 0.9
                },
                '& .MuiToggleButton-root.Mui-selected': {
                  bgcolor: type === 'bar' ? 'rgba(124,58,237,0.12)' : 'rgba(22,163,74,0.12)',
                  color: type === 'bar' ? '#6D28D9' : '#15803D'
                }
              }}
            >
              <ToggleButton value="dine-in">Dine-in (CGST + SGST)</ToggleButton>
              <ToggleButton value="bar">Bar (VAT)</ToggleButton>
            </ToggleButtonGroup>
          </Stack>

          <Grid container spacing={2}>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Item Name *</Typography>
                <TextField
                  fullWidth
                  autoFocus
                  placeholder="e.g. Chicken Sizzler"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Rate *</Typography>
                <TextField
                  fullWidth
                  type="number"
                  placeholder="0.00"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  inputProps={{ min: 0, step: '0.01' }}
                  InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={{ xs: 6 }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Quantity *</Typography>
                <TextField
                  fullWidth
                  type="number"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  inputProps={{ min: 1, step: 1 }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Grid>
            <Grid size={12}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Print Station</Typography>
                <TextField
                  select
                  fullWidth
                  value={station}
                  onChange={(e) => setStation(e.target.value)}
                  helperText="Which kitchen/bar printer this item's KOT prints to (optional)"
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                >
                  <MenuItem value="">Default printer</MenuItem>
                  {(printStations || []).map((s) => (
                    <MenuItem key={s.id || s._id} value={s.id || s._id}>{s.name}</MenuItem>
                  ))}
                </TextField>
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
          onClick={handleAdd}
          disabled={!isValid}
          sx={{
            borderRadius: 2,
            px: 3,
            background: 'linear-gradient(135deg, #F97316 0%, #C2410C 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' }
          }}
        >
          Add to Order
        </Button>
      </DialogActions>
    </Dialog>
  );
}

OpenItemDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  isBar: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  onAdd: PropTypes.func.isRequired,
  printStations: PropTypes.array
};
