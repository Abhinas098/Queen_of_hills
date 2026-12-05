import PropTypes from 'prop-types';
import { useState } from 'react';

import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

// Single Item Cancel (2026-08-10, extracted 2026-08-11) — cancels ONE already-confirmed item,
// mandatory reason, audit trail (item.cancelReason/cancelledAt/cancelledBy) + kitchen notice —
// same server action (cancelOrderItem) and rules as whole-order Cancel KOT, one level down.
// Extracted from OrderPanel.jsx's original inline dialog into a shared component so
// CancelKotDialog.jsx's per-item "X" (KotItemsEditor.jsx) can require the same reason, instead
// of silently zeroing the item's quantity. Mirrors TransferItemDialog.jsx's extraction pattern —
// self-contained state, parent only tracks which item (if any) the dialog is open for.
export default function CancelItemDialog({ open, onClose, item = null, onConfirm }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Print option (2026-08-12) — this used to fire unconditionally on every cancel; now it's an
  // explicit choice, same as Transfer Item's own "Print transfer slip" checkbox. Defaults on so
  // nothing changes for staff who never touch it.
  const [printNotice, setPrintNotice] = useState(true);

  const handleClose = () => {
    if (submitting) return;
    setReason('');
    onClose();
  };

  const handleConfirm = async () => {
    if (!reason.trim()) return;
    setSubmitting(true);
    try {
      await onConfirm(reason.trim(), printNotice);
      setReason('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      maxWidth="xs"
      fullScreen={isMobile}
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
        <Box sx={{ background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <CancelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Cancel Item</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {item?.name} × {item?.quantity}
                </Typography>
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
        <Stack spacing={2} sx={{ mt: 0.5 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            This cancels just this one item — the rest of the order/KOT is untouched. If it's
            still being prepared, the kitchen is notified. It stops counting toward the total and
            won't appear on the bill.
          </Typography>
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Reason for Cancellation *</Typography>
            <TextField fullWidth multiline minRows={2} autoFocus
              placeholder="e.g. Guest changed mind, kitchen out of stock…"
              value={reason} onChange={(e) => setReason(e.target.value)}
              error={!reason.trim()}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
          <FormControlLabel
            control={
              <Checkbox
                checked={printNotice}
                onChange={(e) => setPrintNotice(e.target.checked)}
                disabled={submitting}
                icon={<PrintRoundedIcon fontSize="small" />}
                checkedIcon={<PrintRoundedIcon fontSize="small" />}
              />
            }
            label="Print cancellation notice"
            sx={{ m: 0 }}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" sx={{ borderRadius: 2 }} disabled={submitting} onClick={handleClose}>
          Back
        </Button>
        <Button variant="contained" disabled={submitting || !reason.trim()} onClick={handleConfirm}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : <CancelRoundedIcon />}
          sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)',
            '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
          {submitting ? 'Cancelling…' : 'Confirm Cancellation'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

CancelItemDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  item: PropTypes.object,
  onConfirm: PropTypes.func.isRequired,
};
