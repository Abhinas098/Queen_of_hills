import PropTypes from 'prop-types';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

export default function DeleteTableDialog({ target, onClose, onConfirm }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  return (
    <Dialog
      open={Boolean(target)}
      onClose={onClose}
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
        <Box
          sx={{
            px: 3,
            py: 2.5,
            background: 'linear-gradient(135deg, rgba(220,38,38,0.12) 0%, rgba(255,241,242,0.9) 100%)',
            borderBottom: '1px solid rgba(239,68,68,0.12)'
          }}
        >
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
              <Box
                sx={{
                  width: 42,
                  height: 42,
                  borderRadius: 3,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: '#dc2626',
                  color: '#fff',
                  boxShadow: '0 12px 24px rgba(220,38,38,0.2)'
                }}
              >
                <DeleteOutlineRoundedIcon fontSize="small" />
              </Box>
              <Box>
                <Typography variant="h4">Delete Table</Typography>
                <Typography variant="body2" color="text.secondary">
                  This action removes the table from the floor.
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose} sx={{ mt: -0.5, mr: -0.5 }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ pt: '20px !important', px: 3 }}>
        <Stack spacing={2}>
          <Box
            sx={{
              p: 2,
              borderRadius: 3,
              bgcolor: '#fff7ed',
              border: '1px solid rgba(249,115,22,0.14)'
            }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {target?.name || target?.code || 'Selected Table'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {target?.area || 'Area'} · {target?.seats || 0} seats
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            If this is the last table in <strong>{String(target?.area || 'this area').toLowerCase()}</strong>, that area will
            also disappear from Quick Area.
          </Typography>
          <Typography variant="body2" sx={{ color: '#b91c1c', fontWeight: 600 }}>
            Delete only if you are sure.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button color="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="error"
          startIcon={<DeleteOutlineRoundedIcon />}
          onClick={onConfirm}
          sx={{
            borderRadius: 2.5,
            fontWeight: 700,
            px: 2.5,
            boxShadow: '0 12px 24px rgba(220,38,38,0.2)'
          }}
        >
          Delete Table
        </Button>
      </DialogActions>
    </Dialog>
  );
}

DeleteTableDialog.propTypes = {
  target: PropTypes.object,
  onClose: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired
};
