import PropTypes from 'prop-types';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';

export default function ConfirmDialog({ ask, onClose }) {
  if (!ask) return null;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{ask.title}</DialogTitle>
      <DialogContent>
        <DialogContentText>{ask.text}</DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button color="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="error"
          onClick={() => {
            onClose();
            ask.run();
          }}
        >
          {ask.action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

ConfirmDialog.propTypes = { ask: PropTypes.object, onClose: PropTypes.func.isRequired };
