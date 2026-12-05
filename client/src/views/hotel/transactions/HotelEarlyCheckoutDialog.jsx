import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from '../../../store';
import { markEarlyCheckoutEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';

import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import NightsStayRoundedIcon from '@mui/icons-material/NightsStayRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import Grid from '@mui/system/Grid';

// Distinct from Make Bill's green (agent.md §12-style convention) — an "urgent departure" orange/red.
const GRADIENT  = 'linear-gradient(135deg, #c62828 0%, #e53935 100%)';
const ACCENT    = '#c62828';
const FIELD_SX  = { '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } };

const toDateStr = (v) => {
  if (!v) return '';
  try { return new Date(v).toISOString().split('T')[0]; } catch { return ''; }
};

function nightsBetween(a, b) {
  if (!a || !b) return 0;
  return Math.max(0, Math.round((new Date(b) - new Date(a)) / 86400000));
}

function Field({ label, required, children }) {
  return (
    <Stack spacing={0.75}>
      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
        {label}{required && ' *'}
      </Typography>
      {children}
    </Stack>
  );
}

export default function HotelEarlyCheckoutDialog({ open, booking, room, onClose, onSaved }) {
  const dispatch = useDispatch();
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [newDeparture, setNewDeparture] = useState('');
  const [remark,       setRemark]       = useState('');
  const [charges,      setCharges]      = useState('');
  const [saving,       setSaving]       = useState(false);

  useEffect(() => {
    if (open && booking) {
      const today = new Date().toISOString().split('T')[0];
      const oldDep = toDateStr(booking.departureDate);
      // Default to today, but never past the currently booked departure (edge case: mark same-day).
      setNewDeparture(oldDep && today >= oldDep ? '' : today);
      setRemark('');
      setCharges('');
    }
    if (!open) { setNewDeparture(''); setRemark(''); setCharges(''); }
  }, [open, booking]);

  const arrivalDate = toDateStr(booking?.arrivalDate);
  const bookedDeparture = toDateStr(booking?.departureDate);
  const bookedNights = nightsBetween(arrivalDate, bookedDeparture);
  const newNights = useMemo(() => nightsBetween(arrivalDate, newDeparture), [arrivalDate, newDeparture]);
  const nightsSaved = Math.max(0, bookedNights - newNights);

  const alreadyPassed = bookedDeparture && new Date().toISOString().split('T')[0] >= bookedDeparture;
  const dateInvalid = !newDeparture || !arrivalDate || newDeparture <= arrivalDate || (bookedDeparture && newDeparture >= bookedDeparture);
  const canSave = !alreadyPassed && !dateInvalid && remark.trim().length > 0;

  async function handleSave() {
    if (!canSave || saving) return;
    setSaving(true);
    const result = await dispatch(markEarlyCheckoutEntry({
      bookingId: booking._id,
      newDepartureDate: newDeparture,
      remark: remark.trim(),
      charges: Number(charges) || 0,
      roomId: room?._id,
    }));
    setSaving(false);
    if (markEarlyCheckoutEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to mark Early Checkout', severity: 'error' }));
      return;
    }
    dispatch(openSnackbar({
      open: true,
      message: `Stay shortened to ${newNights} night${newNights !== 1 ? 's' : ''}. Opening Make Bill…`,
      severity: 'success',
    }));
    onSaved?.();
  }

  if (!open || !booking) return null;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
                <LogoutRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Early Checkout</Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.3, flexWrap: 'wrap', gap: 0.5 }}>
                  <Chip label={`Room ${room?.roomNumber || '—'}`} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.18)', color: '#fff' }} />
                  <Chip label={booking.guestName} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.12)', color: '#fff' }} />
                </Stack>
              </Box>
            </Stack>
            <IconButton size="small" onClick={onClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Form ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2.5}>

          {alreadyPassed ? (
            <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: alpha('#c62828', 0.06), border: '1px solid', borderColor: alpha('#c62828', 0.25) }}>
              <Stack direction="row" spacing={1.25} alignItems="flex-start">
                <WarningAmberRoundedIcon sx={{ fontSize: 20, color: ACCENT, mt: 0.2 }} />
                <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
                  The booked departure date ({bookedDeparture}) has already passed — this is a normal
                  checkout now, not an early one. Use <b>Make Bill</b> directly.
                </Typography>
              </Stack>
            </Box>
          ) : (
            <>
              {/* Stay summary */}
              <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
                <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
                  <NightsStayRoundedIcon sx={{ fontSize: 16, color: ACCENT }} />
                  <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: ACCENT, letterSpacing: 1, textTransform: 'uppercase' }}>
                    Booked Stay
                  </Typography>
                  <Box sx={{ flex: 1, height: '1px', bgcolor: alpha(ACCENT, 0.22) }} />
                </Stack>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <Field label="Arrival">
                      <TextField fullWidth disabled value={arrivalDate} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <Field label="Booked Departure">
                      <TextField fullWidth disabled value={bookedDeparture} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <Field label="Nights Booked">
                      <TextField fullWidth disabled value={`${bookedNights} night${bookedNights !== 1 ? 's' : ''}`} sx={FIELD_SX} />
                    </Field>
                  </Grid>
                </Grid>
              </Box>

              {/* New departure */}
              <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2.5, border: '1px solid', borderColor: 'divider' }}>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Field label="Actual Departure Date" required>
                      <TextField fullWidth type="date" value={newDeparture}
                        onChange={(e) => setNewDeparture(e.target.value)}
                        InputLabelProps={{ shrink: true }}
                        inputProps={{ min: arrivalDate, max: bookedDeparture }}
                        error={!!newDeparture && dateInvalid}
                        helperText={!!newDeparture && dateInvalid ? 'Must be after arrival and before the booked departure date' : ' '}
                        sx={FIELD_SX} />
                    </Field>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Field label="Nights After Shortening">
                      <TextField fullWidth disabled
                        value={newDeparture && !dateInvalid ? `${newNights} night${newNights !== 1 ? 's' : ''} (${nightsSaved} saved)` : '—'}
                        sx={FIELD_SX} />
                    </Field>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Field label="Early Checkout Charges" required={false}>
                      <TextField fullWidth type="number" value={charges}
                        onChange={(e) => setCharges(e.target.value)}
                        placeholder="0"
                        helperText="Optional penalty noted for the Early Checkout Report — not added to the printed bill"
                        sx={FIELD_SX} />
                    </Field>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Field label="Remark / Reason" required>
                      <TextField fullWidth multiline rows={2} value={remark}
                        onChange={(e) => setRemark(e.target.value)}
                        placeholder="e.g. Business trip cut short, guest emergency…"
                        sx={FIELD_SX} />
                    </Field>
                  </Grid>
                </Grid>
              </Box>

              <Typography sx={{ fontSize: 11.5, color: 'text.disabled' }}>
                This shortens the stay and records the reason, then opens <b>Make Bill</b>
                automatically so you can settle and check the guest out right away.
              </Typography>
            </>
          )}

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" alignItems="center" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>
          {!alreadyPassed && (
            <Button variant="contained" onClick={handleSave} disabled={!canSave || saving}
              startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <LogoutRoundedIcon />}
              sx={{
                borderRadius: 2, px: 3,
                background: GRADIENT,
                '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' },
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}>
              {saving ? 'Saving…' : 'Confirm Early Checkout'}
            </Button>
          )}
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
