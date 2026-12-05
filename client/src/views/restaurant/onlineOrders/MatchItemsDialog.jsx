import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';

import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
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
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import axios from '../../../utils/axios';
import { matchOnlineOrderItems } from '../../../api/onlineOrders';
import { GRADIENT } from './constants';

// Items a platform sent that are not on the menu yet. Each is matched to a menu item (the menu's name and
// price are used), and the match is remembered, so the same platform item name matches itself next time.
export default function MatchItemsDialog({ order, onClose, onMatched }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [menu, setMenu] = useState([]);
  const [choices, setChoices] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const lines = useMemo(() => order.items.filter((item) => item.unmatched), [order]);

  useEffect(() => {
    let alive = true;
    axios
      .get('/api/v1/menu')
      .then((response) => alive && setMenu((response?.data?.data || []).filter((item) => item.isActive !== false)))
      .catch(() => alive && setError('Could not load your menu. Close this and try again.'));
    return () => {
      alive = false;
    };
  }, []);

  const complete = lines.length > 0 && lines.every((line) => choices[line.id]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await matchOnlineOrderItems(
        order.id,
        lines.map((line) => ({ lineId: line.id, menuItem: choices[line.id]._id || choices[line.id].id }))
      );
      onMatched();
    } catch (err) {
      setError(err?.message || 'Could not save the match');
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: { xs: 2, sm: 3 }, py: 2.25 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Match items to your menu</Typography>
              <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>
                {order.source} · {order.orderNo}
              </Typography>
            </Box>
            <IconButton
              size="small"
              aria-label="Close"
              onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2 }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <Typography variant="body2" color="text.secondary">
            The bill uses your menu price, not the platform&apos;s. Pick the menu item for each line below.
          </Typography>
          {lines.map((line) => (
            <Stack key={line.id} spacing={0.75}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                {line.quantity}× {line.name}
              </Typography>
              <Autocomplete
                size="small"
                options={menu}
                value={choices[line.id] || null}
                onChange={(event, value) => setChoices((current) => ({ ...current, [line.id]: value }))}
                getOptionLabel={(option) => `${option.name} · ₹${option.price}`}
                isOptionEqualToValue={(option, value) => (option._id || option.id) === (value._id || value.id)}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Search your menu"
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                  />
                )}
              />
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Button color="secondary" onClick={onClose} disabled={saving} sx={{ borderRadius: 2 }}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={save}
          disabled={!complete || saving}
          sx={{ borderRadius: 2, px: 3, background: GRADIENT, '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}
        >
          {saving ? 'Saving…' : 'Save match'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

MatchItemsDialog.propTypes = {
  order: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired,
  onMatched: PropTypes.func.isRequired
};
