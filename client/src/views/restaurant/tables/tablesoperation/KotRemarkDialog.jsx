import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';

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

const GRADIENT = 'linear-gradient(135deg, #DE5A3D 0%, #D44E31 100%)';

// Confirms held Edit KOT changes (2026-11-25).
//   mode 'send' — Send KOT / print / bill: a remark is required before anything happens.
//   mode 'back' — leaving the screen: "save these changes?" No discards and leaves; Yes returns to the
//                 Edit KOT screen with the changes kept, to be saved with Send KOT.
// Closing the popup saves nothing and keeps staff on the edit screen.
export default function KotRemarkDialog({ mode, onSave, onDiscard, onClose }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [remark, setRemark] = useState('');

  useEffect(() => {
    if (mode) {
      setRemark('');
    }
  }, [mode]);

  const asking = mode === 'back';

  return (
    <Dialog
      open={Boolean(mode)}
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      fullScreen={isMobile}
      sx={{ zIndex: (t) => t.zIndex.modal + 10 }}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <EditNoteRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
                  {asking ? 'Save these changes?' : 'What was changed?'}
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', mt: 0.3 }}>
                  {asking ? 'This KOT has unsaved changes' : 'Remark for this KOT change'}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        {asking ? (
          <Typography variant="body2" sx={{ mt: 2, color: '#334155' }}>
            Yes takes you back to Edit KOT, where you can use Send KOT. No leaves and keeps the KOT as it was.
          </Typography>
        ) : (
          <Stack spacing={0.75} sx={{ mt: 2 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              Remark *
            </Typography>
            <TextField
              fullWidth
              multiline
              minRows={3}
              autoFocus
              placeholder="Why is this KOT being changed?"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={asking ? onDiscard : onClose} sx={{ borderRadius: 2 }}>
          {asking ? 'No' : 'Cancel'}
        </Button>
        <Button
          variant="contained"
          disabled={!asking && !remark.trim()}
          onClick={() => (asking ? onClose() : onSave(remark.trim()))}
          sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
        >
          {asking ? 'Yes' : 'Save & Send KOT'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

KotRemarkDialog.propTypes = {
  mode: PropTypes.oneOf(['send', 'back']),
  onSave: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};
