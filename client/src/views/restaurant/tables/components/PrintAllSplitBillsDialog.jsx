import { useState } from 'react';
import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalPrintshopRoundedIcon from '@mui/icons-material/LocalPrintshopRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

import { formatCurrency } from '../utils';

// Print All confirm screen (2026-08-13, agent.md) — sits in front of the actual bulk print job.
// A full BillReceiptDialog-style visual mock-up per bill would defeat the point of a bulk action
// (one manual Print click per bill), so this is a lighter batch-appropriate confirm instead:
// pick Thermal or A4 once, review exactly which bills are about to print, then fire them all.
export default function PrintAllSplitBillsDialog({ open, onClose, pendingBills, onConfirm, printing = false, mode = 'print' }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isReprint = mode === 'reprint';
  // Reprint's whole point is usually re-generating the merged PDF, so default there to A4 instead
  // of Print All's thermal default — still fully switchable via the toggle below.
  const [format, setFormat] = useState(isReprint ? 'a4' : 'thermal');

  const total = pendingBills.reduce((sum, b) => sum + (b.amount || 0), 0);

  return (
    <Dialog
      open={open}
      onClose={printing ? undefined : onClose}
      fullScreen={isMobile}
      fullWidth
      maxWidth="xs"
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: 'linear-gradient(135deg, #FF6B35 0%, #ea580c 100%)', px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <LocalPrintshopRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 17, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  {isReprint ? 'Reprint Split Bills' : 'Print All Split Bills'}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>
                  {pendingBills.length} bill{pendingBills.length === 1 ? '' : 's'} {isReprint ? 'to reprint' : 'pending'}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose} disabled={printing}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" rowGap={1}>
            <Typography variant="caption" color="text.secondary" fontWeight={700}>Print as</Typography>
            <ToggleButtonGroup size="small" exclusive value={format}
              onChange={(_, val) => { if (val) setFormat(val); }}
              sx={{ '& .MuiToggleButton-root': { textTransform: 'none', borderRadius: '8px !important',
                border: '1px solid rgba(148,163,184,0.28) !important', px: 1.5, fontWeight: 600, fontSize: 12 } }}>
              <ToggleButton value="thermal">Thermal</ToggleButton>
              <ToggleButton value="a4">A4</ToggleButton>
            </ToggleButtonGroup>
          </Stack>

          <Box sx={{ borderRadius: 2.5, border: '1px solid rgba(148,163,184,0.2)', bgcolor: '#fff', overflow: 'hidden' }}>
            {pendingBills.map((bill, i) => (
              <Box key={bill.index}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 1.75, py: 1.1 }}>
                  <Typography variant="body2" fontWeight={600}>{bill.label}</Typography>
                  <Typography variant="body2" fontWeight={700}>{formatCurrency(bill.amount)}</Typography>
                </Stack>
                {i < pendingBills.length - 1 && <Divider />}
              </Box>
            ))}
          </Box>

          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 0.5 }}>
            <Typography variant="subtitle2" fontWeight={800}>Total</Typography>
            <Typography variant="subtitle1" fontWeight={800} sx={{ color: '#FF6B35' }}>{formatCurrency(total)}</Typography>
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" disabled={printing} onClick={onClose}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700 }}>
            Cancel
          </Button>
          <Button variant="contained" disabled={printing || pendingBills.length === 0}
            onClick={() => onConfirm(format)}
            startIcon={<LocalPrintshopRoundedIcon />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 800, px: 3,
              background: 'linear-gradient(135deg, #FF6B35 0%, #ea580c 100%)',
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
            {printing ? 'Printing…' : `${isReprint ? 'Reprint All' : 'Print All'} (${pendingBills.length})`}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

PrintAllSplitBillsDialog.propTypes = {
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
  open: PropTypes.bool.isRequired,
  pendingBills: PropTypes.arrayOf(PropTypes.shape({
    index: PropTypes.number.isRequired,
    label: PropTypes.string,
    amount: PropTypes.number,
  })).isRequired,
  printing: PropTypes.bool,
  mode: PropTypes.oneOf(['print', 'reprint']),
};
