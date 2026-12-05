import { useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

// Shared across Restaurant/Hotel/Banquet's "Generate E-Invoice" buttons (2026-09-07) — a misclick
// used to instantly file a real government IRN with no confirmation at all. This re-collects the
// tenant's own stored e-invoice User ID/Password before letting generation proceed (verified
// server-side, see posController.generateEinvoice's comment); the caller owns `submitting`/`error`
// and decides what "confirm" actually does (each module's own generate thunk).
const HEADER_GRADIENT = 'linear-gradient(135deg, #7C3AED 0%, #5B21B6 100%)';

export default function EinvoiceCredentialGateDialog({ open, onClose, onConfirm, submitting, error }) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');

  const handleClose = () => {
    if (submitting) return;
    setUserId('');
    setPassword('');
    onClose();
  };

  const handleSubmit = () => {
    if (!userId.trim() || !password.trim() || submitting) return;
    onConfirm(userId.trim(), password.trim());
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: HEADER_GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <VerifiedUserRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Confirm E-Invoice</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Files a real government IRN — re-enter to confirm</Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={handleClose} disabled={submitting}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <Typography variant="caption" color="text.secondary">
            Enter the e-invoice account's User ID and Password (from Super Admin → GST E-Invoice) to proceed.
            You won't be asked again for 1 hour.
          </Typography>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>User ID *</Typography>
            <TextField fullWidth autoFocus value={userId} disabled={submitting}
              onChange={(e) => setUserId(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Password *</Typography>
            <TextField fullWidth type="password" value={password} disabled={submitting}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
          {error && <Typography variant="caption" color="error" sx={{ fontWeight: 700 }}>{error}</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={handleClose} disabled={submitting} sx={{ borderRadius: 2 }}>Cancel</Button>
        <Button variant="contained" onClick={handleSubmit} disabled={submitting || !userId.trim() || !password.trim()}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
          sx={{ borderRadius: 2, px: 3, background: HEADER_GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          Confirm & Generate
        </Button>
      </DialogActions>
    </Dialog>
  );
}
