import PropTypes from 'prop-types';
import { useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

// Single Item Transfer (2026-08-10) — moves ONE already-confirmed item to a different table,
// unlike TransferKotDialog.jsx (whole KOT) / TransferTableDialog.jsx (whole table). Deliberately
// single-step (no "which order" picker needed — the item is already chosen by which row's
// Transfer icon was clicked in OrderPanel.jsx). No reason required — mirrors TransferTableDialog's
// own no-reason convention (Transfer isn't writing off revenue, just relocating it, unlike Cancel
// Item which does require one).
export default function TransferItemDialog({ open, onClose, item = null, selectedTable = null, transferableTables = [], onTransfer }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [targetId, setTargetId] = useState('');
  const [transferring, setTransferring] = useState(false);
  // Print option (2026-08-12) — a supplementary slip stating "Transferred: Table A → Table B",
  // for kitchens/runners that work off paper. Defaults on so nothing changes for staff who never
  // touch the checkbox; unlike Cancel Item there's no reason field, so this sits right below the
  // table picker instead of at the bottom of a longer form.
  const [printSlip, setPrintSlip] = useState(true);

  const handleClose = () => {
    if (transferring) return;
    setTargetId('');
    onClose();
  };

  const handleConfirm = async () => {
    if (!targetId) return;
    setTransferring(true);
    try {
      await onTransfer(targetId, printSlip);
      setTargetId('');
      onClose();
    } finally {
      setTransferring(false);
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
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4 } }}
    >
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <SwapHorizRoundedIcon sx={{ fontSize: 20, color: '#8b5cf6' }} />
          <span>Transfer Item</span>
        </Stack>
        <IconButton size="small" onClick={handleClose} disabled={transferring}>
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Move <strong>{item?.name} × {item?.quantity}</strong> from <strong>{selectedTable?.name}</strong>{' '}
            to another table's bill. This becomes a new order on the destination table — the kitchen
            is not asked to prepare it again.
          </Typography>

          <FormControl fullWidth size="small">
            <InputLabel>Select Destination Table</InputLabel>
            <Select
              value={targetId}
              label="Select Destination Table"
              onChange={(e) => setTargetId(e.target.value)}
              disabled={transferableTables.length === 0 || transferring}
            >
              {transferableTables.map((t) => (
                <MenuItem key={t.id} value={t.id}>
                  <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: '100%', justifyContent: 'space-between' }}>
                    <Box>
                      <Typography variant="body2" fontWeight={600}>{t.name}</Typography>
                      <Typography variant="caption" color="text.secondary">{t.area} · {t.seats} seats</Typography>
                    </Box>
                    <Chip
                      size="small"
                      label={t.status}
                      color={t.status === 'Available' ? 'success' : t.status === 'Occupied' ? 'error' : 'warning'}
                    />
                  </Stack>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {transferableTables.length === 0 && (
            <Typography variant="caption" color="text.secondary">
              No other tables available to transfer to.
            </Typography>
          )}

          <FormControlLabel
            control={
              <Checkbox
                checked={printSlip}
                onChange={(e) => setPrintSlip(e.target.checked)}
                disabled={transferring}
                icon={<PrintRoundedIcon fontSize="small" />}
                checkedIcon={<PrintRoundedIcon fontSize="small" />}
              />
            }
            label="Print transfer slip"
            sx={{ m: 0 }}
          />
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={handleClose} color="secondary" disabled={transferring}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!targetId || transferring}
          startIcon={<SwapHorizRoundedIcon />}
          onClick={handleConfirm}
          sx={{ bgcolor: '#8b5cf6', '&:hover': { bgcolor: '#7c3aed' } }}
        >
          {transferring ? 'Transferring…' : 'Transfer'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

TransferItemDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  item: PropTypes.object,
  selectedTable: PropTypes.object,
  transferableTables: PropTypes.arrayOf(PropTypes.object),
  onTransfer: PropTypes.func.isRequired,
};
