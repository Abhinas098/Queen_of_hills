import PropTypes from 'prop-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

export const BAR_GRADIENT = 'linear-gradient(135deg, #0F766E 0%, #134E4A 100%)';

export const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Loads a list once, and again when reload() is called.
export function useBarList(loader) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Only the latest request may fill the list, and not after the screen has closed.
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current = -1;
    },
    []
  );

  const reload = useCallback(async () => {
    latest.current += 1;
    const request = latest.current;
    setLoading(true);
    setError('');
    try {
      const result = await loader();
      if (request === latest.current) setRows(result);
    } catch (e) {
      if (request === latest.current) setError(e?.message || 'Could not load the data');
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { rows, loading, error, reload };
}

// A table with its loading, error and empty states. It scrolls sideways inside itself on a phone.
export function BarTable({ columns, loading, error, empty, count, children }) {
  if (loading) {
    return (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!count) return <Alert severity="info">{empty}</Alert>;
  return (
    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3 }}>
      <Table size="small" sx={{ '& .MuiTableCell-body': { py: 1.25 } }}>
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell
                key={column}
                sx={{
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  bgcolor: '#F0FDFA',
                  color: '#134E4A',
                  py: 1.25,
                  borderBottom: '2px solid #99F6E4'
                }}
              >
                {column}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>{children}</TableBody>
      </Table>
    </TableContainer>
  );
}

BarTable.propTypes = {
  columns: PropTypes.arrayOf(PropTypes.string).isRequired,
  loading: PropTypes.bool,
  error: PropTypes.string,
  empty: PropTypes.string.isRequired,
  count: PropTypes.number.isRequired,
  children: PropTypes.node
};

// A field with its label above it.
const BLOCKED_KEYS = ['-', '+', 'e', 'E'];

export function BarField({ label, ...props }) {
  const numberProps =
    props.type === 'number'
      ? {
          inputProps: { min: 0, ...props.inputProps },
          onKeyDown: (e) => BLOCKED_KEYS.includes(e.key) && e.preventDefault()
        }
      : {};
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}
      </Typography>
      <TextField
        fullWidth
        size="small"
        sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
        {...props}
        {...numberProps}
      />
    </Stack>
  );
}

BarField.propTypes = { label: PropTypes.string.isRequired, type: PropTypes.string, inputProps: PropTypes.object };

export function BarDialog({ title, subtitle, icon: Icon, maxWidth = 'sm', onClose, onSave, saveLabel = 'Save', saving, error, children }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  return (
    <Dialog
      open
      fullWidth
      fullScreen={isMobile}
      maxWidth={maxWidth}
      onClose={saving ? undefined : onClose}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: BAR_GRADIENT, px: { xs: 2, sm: 3 }, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
            <Stack direction="row" spacing={2} alignItems="center">
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  flexShrink: 0,
                  borderRadius: 2.5,
                  bgcolor: 'rgba(255,255,255,0.15)',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <Icon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{title}</Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>{subtitle}</Typography>
              </Box>
            </Stack>
            <IconButton
              size="small"
              aria-label="Close"
              onClick={onClose}
              disabled={saving}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Box sx={{ pt: 2 }}>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          {children}
        </Box>
      </DialogContent>
      <DialogActions
        sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap' }}
      >
        <Button color="secondary" onClick={onClose} disabled={saving} sx={{ borderRadius: 2 }}>
          {onSave ? 'Cancel' : 'Close'}
        </Button>
        {onSave && (
          <Button
            variant="contained"
            onClick={onSave}
            disabled={saving}
            sx={{ borderRadius: 2, px: 3, color: '#fff', background: BAR_GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
          >
            {saving ? 'Saving…' : saveLabel}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

BarDialog.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  icon: PropTypes.elementType.isRequired,
  maxWidth: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func,
  saveLabel: PropTypes.string,
  saving: PropTypes.bool,
  error: PropTypes.string,
  children: PropTypes.node
};
