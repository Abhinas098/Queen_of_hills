import { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

import AddRoundedIcon from '@mui/icons-material/AddRounded';
import LocalBarRoundedIcon from '@mui/icons-material/LocalBarRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';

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
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

import useAuth from '../../hooks/useAuth';
import { normalizeRole } from '../../utils/accessControl';
import { openSnackbar } from '../../store/slices/snackbar';
import { deleteHappyHourOffer, fetchHappyHourOffers, setHappyHourOfferActive } from '../../api/happyHour';
import HappyHourOfferCard from './HappyHourOfferCard';
import HappyHourOfferDialog from './HappyHourOfferDialog';
import { GRADIENT } from './happyHourConstants';

export default function HappyHour() {
  const dispatch = useDispatch();
  const { user } = useAuth();
  // Same roles the server treats as the company admin.
  const isAdmin = ['super admin', 'super-admin', 'super_admin', 'admin'].includes(normalizeRole(user?.role));
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  // null: closed. { offer: null }: adding. { offer }: editing.
  const [formTarget, setFormTarget] = useState(null);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setOffers(await fetchHappyHourOffers());
    } catch (e) {
      setLoadError(e?.message || 'Could not load offers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOffers();
  }, [loadOffers]);

  const notify = (message, severity) => dispatch(openSnackbar({ open: true, message, severity }));

  const handleSaved = (saved, wasEdit) => {
    setOffers((list) => (wasEdit ? list.map((o) => (o._id === saved._id ? saved : o)) : [saved, ...list]));
    setFormTarget(null);
    notify(wasEdit ? 'Offer updated' : 'Offer added', 'success');
  };

  // The list does not update by itself, so reload it when the server refuses a change: the offer may
  // have gone live since the page was opened.
  const handleToggle = async (offer) => {
    setBusyId(offer._id);
    try {
      const saved = await setHappyHourOfferActive(offer._id, !offer.active);
      setOffers((list) => list.map((o) => (o._id === saved._id ? saved : o)));
      notify(saved.active ? 'Offer turned on' : 'Offer turned off', 'success');
    } catch (e) {
      notify(e?.message || 'Could not update the offer', 'error');
      loadOffers();
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async () => {
    const { _id, name } = deleteTarget;
    setBusyId(_id);
    try {
      await deleteHappyHourOffer(_id);
      setOffers((list) => list.filter((o) => o._id !== _id));
      setDeleteTarget(null);
      notify(`"${name}" deleted`, 'info');
    } catch (e) {
      notify(e?.message || 'Delete failed', 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <Stack spacing={2.5}>
      <Box sx={{ p: { xs: 2, sm: 2.25 }, borderRadius: '18px', background: GRADIENT, color: '#fff' }}>
        <Stack direction="row" spacing={1.75} alignItems="center">
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: '12px',
              bgcolor: 'rgba(255,255,255,0.2)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0
            }}
          >
            <LocalBarRoundedIcon sx={{ fontSize: 24, color: '#fff' }} />
          </Box>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: { xs: '1.15rem', md: '1.3rem' }, fontWeight: 800, color: '#fff' }}>Happy Hour</Typography>
            <Typography sx={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.9)' }}>Time-based offers for your menu</Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => setFormTarget({ offer: null })}
            sx={{ bgcolor: '#fff', color: '#5B21B6', borderRadius: 2, whiteSpace: 'nowrap', '&:hover': { bgcolor: '#F5F3FF' } }}
          >
            {isMobile ? 'Add' : 'Add Offer'}
          </Button>
          <Tooltip title="Refresh">
            <span>
              <IconButton
                onClick={loadOffers}
                disabled={loading}
                aria-label="Refresh"
                sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.15)', borderRadius: 2 }}
              >
                <RefreshRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
      </Box>

      {loadError && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={loadOffers}>
              Retry
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {loading && (
        <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}>
          <CircularProgress />
        </Box>
      )}

      {!loading && !loadError && offers.length === 0 && (
        <Paper variant="outlined" sx={{ borderRadius: 4, px: 3, py: 8, textAlign: 'center' }}>
          <Typography variant="h4">No offers yet</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Use Add Offer to create your first Happy Hour offer.
          </Typography>
        </Paper>
      )}

      {!loading &&
        offers.map((offer) => (
          <HappyHourOfferCard
            key={offer._id}
            offer={offer}
            locked={offer.status === 'running' && !isAdmin}
            busy={busyId === offer._id}
            onToggle={() => handleToggle(offer)}
            onEdit={() => setFormTarget({ offer })}
            onDelete={() => setDeleteTarget(offer)}
          />
        ))}

      {formTarget && <HappyHourOfferDialog offer={formTarget.offer} onClose={() => setFormTarget(null)} onSaved={handleSaved} />}

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
        fullScreen={isMobile}
        PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4 } }}
      >
        <DialogTitle>Delete offer?</DialogTitle>
        <DialogContent sx={{ px: { xs: 2, sm: 3 } }}>
          <Typography variant="body2" color="text.secondary">
            &quot;{deleteTarget?.name}&quot; will be deleted permanently.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, flexWrap: 'wrap' }}>
          <Button color="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="contained" color="error" onClick={handleDelete} disabled={Boolean(busyId)}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
