import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { transferRoomEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';

import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CompareArrowsRoundedIcon from '@mui/icons-material/CompareArrowsRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

const SHIFT_GRADIENT    = 'linear-gradient(135deg, #1565c0 0%, #1976d2 100%)';
const TRANSFER_GRADIENT = 'linear-gradient(135deg, #e65100 0%, #fb8c00 100%)';
const SHIFT_COL         = '#1565c0';
const TRANSFER_COL      = '#e65100';

function toDateStr(d) {
  if (!d) return '';
  return (typeof d === 'string' ? d : new Date(d).toISOString()).slice(0, 10);
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

function calcNights(d1, d2) {
  if (!d1 || !d2) return 0;
  return Math.max(0, Math.round((new Date(d2) - new Date(d1)) / 86400000));
}

function fmtAmt(n) {
  if (n == null) return '—';
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

// ─── Vacant room tile ─────────────────────────────────────────────────────────
function RoomTile({ room, selected, onSelect, accentColor = '#2e7d32' }) {
  return (
    <Tooltip arrow placement="top"
      title={
        <Box sx={{ p: 0.25 }}>
          <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: '#fff' }}>Room {room.roomNumber}</Typography>
          <Typography sx={{ fontSize: 10.5, color: 'rgba(255,255,255,0.78)' }}>
            {room.floor?.floorName || '—'} · {room.roomCategory?.name || '—'}
          </Typography>
          {room.rate != null && (
            <Typography sx={{ fontSize: 10.5, color: 'rgba(255,255,255,0.78)' }}>
              ₹ {Number(room.rate).toLocaleString('en-IN')} / night
            </Typography>
          )}
        </Box>
      }
    >
      <Box onClick={() => onSelect(room)}
        sx={{
          width: 72, minHeight: 72, borderRadius: 2, border: '2px solid',
          borderColor: selected ? accentColor : 'divider',
          bgcolor: selected ? alpha(accentColor, 0.08) : '#fff',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          gap: 0.3, cursor: 'pointer', p: 0.75, flexShrink: 0,
          transition: 'all 0.12s',
          '&:hover': { borderColor: accentColor, bgcolor: alpha(accentColor, 0.05), transform: 'scale(1.06)' },
          boxShadow: selected ? `0 0 0 3px ${alpha(accentColor, 0.25)}` : 'none',
        }}>
        <Typography sx={{ fontSize: 14, fontWeight: 800, color: selected ? accentColor : 'text.primary', lineHeight: 1 }}>
          {room.roomNumber}
        </Typography>
        <Typography sx={{ fontSize: 9, fontWeight: 700, color: selected ? accentColor : 'text.secondary', textAlign: 'center', lineHeight: 1.2 }}>
          {room.roomCategory?.name || '—'}
        </Typography>
        <Typography sx={{ fontSize: 8.5, color: 'text.disabled', textAlign: 'center', lineHeight: 1.2 }}>
          {room.floor?.floorName || '—'}
        </Typography>
        {selected && <CheckCircleRoundedIcon sx={{ fontSize: 13, color: accentColor, mt: 0.25 }} />}
      </Box>
    </Tooltip>
  );
}

// ─── Main dialog ──────────────────────────────────────────────────────────────
export default function HotelTransferRoomDialog({ open, booking, room, displayRoom, onClose, onTransferred, initialMode = 'shift' }) {
  const dispatch = useDispatch();
  const theme    = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const allRooms = useSelector((s) => s.hotel.rooms);

  // Mode toggle
  const [mode, setMode] = useState('shift'); // 'shift' | 'transfer'

  // Shared
  const [selected,  setSelected]  = useState(null);
  const [remark,    setRemark]    = useState('');
  const [saving,    setSaving]    = useState(false);

  // Shift-only fields
  const [shiftDate,          setShiftDate]          = useState('');
  const [shiftDepartureDate, setShiftDepartureDate] = useState('');

  // Transfer-only field
  const [transferDate, setTransferDate] = useState('');

  useEffect(() => {
    if (open) {
      // Shift Room / Transfer Room (2026-09-12, agent.md) — Operations menu now has two separate
      // tiles instead of one, so this opens straight into whichever the staff actually clicked
      // (still just this same dialog/toggle underneath — the toggle below stays, so staff can still
      // switch mode without closing and reopening a different tile if they picked the wrong one).
      setMode(initialMode);
      setSelected(null);
      setRemark('');
      setSaving(false);
      setShiftDate(toDateStr(new Date()));
      setShiftDepartureDate(toDateStr(booking?.departureDate || ''));
      setTransferDate(toDateStr(new Date()));
    }
  }, [open, initialMode]);

  // Reset room selection whenever mode changes
  useEffect(() => { setSelected(null); }, [mode]);

  if (!open || !booking || !room) return null;

  const srcRoom = displayRoom || room;

  const isShift    = mode === 'shift';
  const accent     = isShift ? SHIFT_COL    : TRANSFER_COL;
  const gradient   = isShift ? SHIFT_GRADIENT : TRANSFER_GRADIENT;

  // Both Shift and Transfer show all vacant rooms (any category)
  const displayedRooms = allRooms.filter(
    (r) => r.status === 'vacant' && String(r._id) !== String(srcRoom._id)
  );

  // ── Shift fare breakdown ─────────────────────────────────────────────────────
  const prevNights = calcNights(booking.arrivalDate, shiftDate);
  const newNights  = calcNights(shiftDate, shiftDepartureDate);

  // Use ratePeriods for the old-room portion when they exist; fall back to flat rate × nights.
  // Only this room's own periods count — a linked-room booking may carry other rooms'
  // tagged periods too (agent.md §20.12), which must not be pro-rated into this room's shift.
  const prevCharges = (() => {
    if (!prevNights) return 0;
    const rp = (booking.ratePeriods || []).filter(
      (p) => !p.room || String(p.room?._id || p.room) === String(srcRoom?._id)
    );
    if (!rp.length || !shiftDate) return prevNights * (Number(srcRoom?.rate) || 0);
    const shiftMs = new Date(shiftDate + 'T00:00:00').getTime();
    return rp.reduce((sum, p) => {
      const fromMs = new Date(String(p.fromDate).slice(0, 10) + 'T00:00:00').getTime();
      const toMs   = new Date(String(p.toDate  ).slice(0, 10) + 'T00:00:00').getTime();
      if (toMs <= shiftMs) return sum + (Number(p.amount) || 0);          // period fully before shift
      if (fromMs < shiftMs) {                                              // period spans shift — pro-rate
        const totalN  = Math.max(1, p.nights || Math.round((toMs - fromMs) / 86400000));
        const prevN   = Math.round((shiftMs - fromMs) / 86400000);
        return sum + ((Number(p.amount) || 0) / totalN) * prevN;
      }
      return sum;                                                           // period after shift — skip
    }, 0);
  })();

  const newCharges   = newNights * (Number(selected?.rate) || 0);
  const totalCharges = prevCharges + newCharges;

  const shiftDateValid = shiftDate !== '' && shiftDate >= toDateStr(booking.arrivalDate);
  const shiftDepValid  = shiftDepartureDate !== '' && calcNights(shiftDate, shiftDepartureDate) >= 1;

  // ── Can confirm ─────────────────────────────────────────────────────────────
  const canConfirm = isShift
    ? (!!selected && shiftDateValid && shiftDepValid)
    : (!!selected && !!transferDate);

  async function handleConfirm() {
    if (!canConfirm) return;
    setSaving(true);
    const payload = {
      bookingId:  booking._id,
      newRoomId:  selected._id,
      fromRoomId: srcRoom._id,
      type:       mode,
      remark:     remark.trim(),
    };
    if (isShift) {
      payload.shiftDate          = shiftDate;
      payload.shiftDepartureDate = shiftDepartureDate;
    } else {
      payload.shiftDate = transferDate; // backend uses shiftDate as the event date for both types
    }

    const result = await dispatch(transferRoomEntry(payload));
    setSaving(false);

    if (transferRoomEntry.rejected.match(result)) {
      dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Operation failed', severity: 'error' }));
      return;
    }

    dispatch(openSnackbar({
      open: true,
      message: isShift
        ? `Shifted from Room ${srcRoom.roomNumber} → Room ${selected.roomNumber}. Old room marked dirty.`
        : `Transferred from Room ${srcRoom.roomNumber} → Room ${selected.roomNumber}. Old room marked dirty.`,
      severity: 'success',
    }));
    onTransferred?.();
  }

  const confirmLabel = selected
    ? `Confirm ${isShift ? 'Shift' : 'Transfer'} → Room ${selected.roomNumber}`
    : isShift ? 'Shift Room' : 'Transfer Room';

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: gradient, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 52, height: 52, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                {isShift
                  ? <SwapHorizRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />
                  : <CompareArrowsRoundedIcon sx={{ fontSize: 28, color: '#fff' }} />}
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  {isShift ? 'Shift Room' : 'Transfer Room'}
                </Typography>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 0.4, flexWrap: 'wrap', gap: 0.5 }}>
                  <Chip label={`Room ${srcRoom.roomNumber}`} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.2)', color: '#fff' }} />
                  <Chip label={srcRoom.roomCategory?.name || '—'} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(255,255,255,0.12)', color: '#fff' }} />
                  <Chip label={booking.guestName} size="small"
                    sx={{ height: 18, fontSize: 10, fontWeight: 600, bgcolor: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.75)' }} />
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

      {/* ── Content ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>

          {/* Mode toggle removed (2026-09-12, agent.md) — Operations menu now has two separate,
              dedicated tiles (Shift Room / Transfer Room) instead of one combined entry point, so
              showing the OTHER mode as a switchable option here was confusing/redundant: clicking
              "Shift Room" should show only Shift, not a Transfer tab sitting right next to it.
              `mode` is now fixed for the dialog's whole lifetime by whichever tile opened it
              (`initialMode` prop) — no in-dialog way to switch modes any more. */}

          {/* ── Mode description ── */}
          <Box sx={{ px: 1.5, py: 1, borderRadius: 1.5, bgcolor: alpha(accent, 0.06), border: `1px solid ${alpha(accent, 0.18)}` }}>
            <Typography sx={{ fontSize: 11.5, color: accent, lineHeight: 1.6 }}>
              {isShift
                ? 'Shift: guest moves to another room of the same category mid-stay. Billing is split between the two rooms by date.'
                : 'Transfer: guest moves to a room of any category (upgrade / downgrade). Original departure date is unchanged.'}
            </Typography>
          </Box>

          {/* ── Shift date fields ── */}
          {isShift && (
            <Box sx={{ bgcolor: alpha(SHIFT_COL, 0.04), borderRadius: 2, p: 2, border: `1.5px solid ${alpha(SHIFT_COL, 0.2)}` }}>
              <Typography sx={{ fontSize: 10, fontWeight: 800, color: SHIFT_COL, letterSpacing: 1, textTransform: 'uppercase', mb: 1.25 }}>
                Shift Dates
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Stack spacing={0.75} sx={{ flex: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                    Shift Date (New Room Arrival) *
                  </Typography>
                  <TextField
                    type="date" fullWidth size="small"
                    value={shiftDate}
                    onChange={(e) => setShiftDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    inputProps={{ min: toDateStr(booking.arrivalDate) }}
                    error={shiftDate !== '' && !shiftDateValid}
                    helperText={shiftDate !== '' && !shiftDateValid ? 'Must be on or after arrival date' : ''}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                  />
                </Stack>
                <Stack spacing={0.75} sx={{ flex: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                    New Departure Date *
                  </Typography>
                  <TextField
                    type="date" fullWidth size="small"
                    value={shiftDepartureDate}
                    onChange={(e) => setShiftDepartureDate(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    inputProps={{ min: shiftDate || toDateStr(booking.arrivalDate) }}
                    error={shiftDepartureDate !== '' && !shiftDepValid}
                    helperText={shiftDepartureDate !== '' && !shiftDepValid ? 'Must be after shift date' : ''}
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                  />
                </Stack>
              </Stack>
            </Box>
          )}

          {/* ── Transfer date field ── */}
          {!isShift && (
            <Box sx={{ bgcolor: alpha(TRANSFER_COL, 0.04), borderRadius: 2, p: 2, border: `1.5px solid ${alpha(TRANSFER_COL, 0.2)}` }}>
              <Stack spacing={0.75}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                  Transfer Date *
                </Typography>
                <TextField
                  type="date" fullWidth size="small"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: toDateStr(booking.arrivalDate) }}
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }}
                />
              </Stack>
            </Box>
          )}

          {/* ── Room selection grid ── */}
          <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <Typography sx={{ fontSize: 10, fontWeight: 800, color: 'text.secondary', letterSpacing: 1, textTransform: 'uppercase', flex: 1 }}>
                Select Vacant Room
              </Typography>
              <Chip
                label={`${displayedRooms.length} available`}
                size="small"
                sx={{ fontWeight: 700, fontSize: 10.5, height: 22,
                  bgcolor: displayedRooms.length === 0 ? alpha('#c62828', 0.1) : alpha('#2e7d32', 0.1),
                  color:   displayedRooms.length === 0 ? '#c62828' : '#2e7d32' }} />
            </Stack>

            {displayedRooms.length === 0 ? (
              <Box sx={{ py: 4, textAlign: 'center' }}>
                <SwapHorizRoundedIcon sx={{ fontSize: 38, color: 'text.disabled', mb: 0.75 }} />
                <Typography variant="body2" color="text.disabled" sx={{ fontWeight: 600 }}>
                  No vacant rooms available
                </Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {displayedRooms.map((r) => (
                  <RoomTile key={r._id} room={r}
                    selected={selected?._id === r._id}
                    accentColor={accent}
                    onSelect={setSelected}
                  />
                ))}
              </Box>
            )}
          </Box>

          {/* ── Fare breakdown — shift only ── */}
          {isShift && selected && (
            <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid', borderColor: 'divider' }}>
              <Typography sx={{ fontSize: 10, fontWeight: 800, color: 'text.secondary', letterSpacing: 1, textTransform: 'uppercase', mb: 1.25 }}>
                Room Info &amp; Fare Breakdown
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                {/* Previous room */}
                <Box sx={{ flex: 1, p: 1.5, borderRadius: 2, bgcolor: alpha('#bf360c', 0.05), border: `1.5px solid ${alpha('#bf360c', 0.25)}` }}>
                  <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#bf360c', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.6 }}>
                    Previous Room
                  </Typography>
                  <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#bf360c', lineHeight: 1 }}>{srcRoom.roomNumber}</Typography>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
                    {srcRoom.roomCategory?.name || '—'} · {srcRoom.floor?.floorName || '—'}
                  </Typography>
                  <Divider sx={{ my: 0.75 }} />
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                    {fmtDate(toDateStr(booking.arrivalDate))} → {shiftDate ? fmtDate(shiftDate) : '—'}
                  </Typography>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.2 }}>
                    {prevNights} night{prevNights !== 1 ? 's' : ''} @ {fmtAmt(srcRoom.rate)}
                  </Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#bf360c', mt: 0.5 }}>
                    {fmtAmt(prevCharges)}
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <SwapHorizRoundedIcon sx={{ fontSize: 22, color: 'text.disabled' }} />
                </Box>

                {/* New room */}
                <Box sx={{ flex: 1, p: 1.5, borderRadius: 2, bgcolor: alpha('#2e7d32', 0.05), border: `1.5px solid ${alpha('#2e7d32', 0.25)}` }}>
                  <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#2e7d32', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.6 }}>
                    New Room
                  </Typography>
                  <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#2e7d32', lineHeight: 1 }}>{selected.roomNumber}</Typography>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
                    {selected.roomCategory?.name || '—'} · {selected.floor?.floorName || '—'}
                  </Typography>
                  <Divider sx={{ my: 0.75 }} />
                  <Typography sx={{ fontSize: 11, color: 'text.secondary' }}>
                    {shiftDate ? fmtDate(shiftDate) : '—'} → {shiftDepartureDate ? fmtDate(shiftDepartureDate) : '—'}
                  </Typography>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.2 }}>
                    {newNights} night{newNights !== 1 ? 's' : ''} @ {fmtAmt(selected.rate)}
                  </Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 800, color: '#2e7d32', mt: 0.5 }}>
                    {fmtAmt(newCharges)}
                  </Typography>
                </Box>
              </Stack>

              {shiftDateValid && shiftDepValid && (
                <Stack direction="row" justifyContent="space-between" alignItems="center"
                  sx={{ mt: 1.25, pt: 1.25, borderTop: '1.5px dashed', borderColor: 'divider' }}>
                  <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'text.secondary' }}>
                    Total Room Charges
                    <Typography component="span" sx={{ fontSize: 10.5, color: 'text.disabled', ml: 0.75 }}>
                      ({prevNights + newNights} nights combined)
                    </Typography>
                  </Typography>
                  <Typography sx={{ fontSize: 16, fontWeight: 900, color: '#00695c' }}>
                    {fmtAmt(totalCharges)}
                  </Typography>
                </Stack>
              )}
            </Box>
          )}

          {/* ── Transfer room comparison — transfer only ── */}
          {!isShift && selected && (
            <Box sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid', borderColor: 'divider' }}>
              <Typography sx={{ fontSize: 10, fontWeight: 800, color: 'text.secondary', letterSpacing: 1, textTransform: 'uppercase', mb: 1.25 }}>
                Room Comparison
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Box sx={{ flex: 1, p: 1.5, borderRadius: 2, bgcolor: alpha('#bf360c', 0.05), border: `1.5px solid ${alpha('#bf360c', 0.25)}` }}>
                  <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#bf360c', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.6 }}>
                    Current Room
                  </Typography>
                  <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#bf360c', lineHeight: 1 }}>{srcRoom.roomNumber}</Typography>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
                    {srcRoom.roomCategory?.name || '—'} · {srcRoom.floor?.floorName || '—'}
                  </Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#bf360c', mt: 0.75 }}>
                    {fmtAmt(srcRoom.rate)} / night
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <CompareArrowsRoundedIcon sx={{ fontSize: 22, color: TRANSFER_COL }} />
                </Box>

                <Box sx={{ flex: 1, p: 1.5, borderRadius: 2, bgcolor: alpha('#2e7d32', 0.05), border: `1.5px solid ${alpha('#2e7d32', 0.25)}` }}>
                  <Typography sx={{ fontSize: 9.5, fontWeight: 800, color: '#2e7d32', letterSpacing: 0.8, textTransform: 'uppercase', mb: 0.6 }}>
                    New Room
                  </Typography>
                  <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#2e7d32', lineHeight: 1 }}>{selected.roomNumber}</Typography>
                  <Typography sx={{ fontSize: 11, color: 'text.secondary', mt: 0.25 }}>
                    {selected.roomCategory?.name || '—'} · {selected.floor?.floorName || '—'}
                  </Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#2e7d32', mt: 0.75 }}>
                    {fmtAmt(selected.rate)} / night
                  </Typography>
                </Box>
              </Stack>
            </Box>
          )}

          {/* ── Validation alert ── */}
          {isShift && selected && (!shiftDateValid || !shiftDepValid) && (
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              Please set valid shift and departure dates before confirming.
            </Alert>
          )}

          {/* ── Remark ── */}
          <Box>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.75 }}>
              Reason / Remark <Typography component="span" variant="caption" color="text.disabled">(optional)</Typography>
            </Typography>
            <TextField
              fullWidth multiline rows={2}
              placeholder={isShift ? 'e.g. AC not working, plumbing issue…' : 'e.g. Upgrade requested, better view preferred…'}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start" sx={{ alignSelf: 'flex-start', mt: 1.2 }}>
                    {isShift
                      ? <SwapHorizRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                      : <CompareArrowsRoundedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />}
                  </InputAdornment>
                ),
              }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2, fontSize: 13 } }}
            />
          </Box>

          {/* ── Info note ── */}
          <Box sx={{ bgcolor: alpha(accent, 0.05), borderRadius: 1.5, p: 1.25, border: `1px solid ${alpha(accent, 0.2)}` }}>
            <Typography sx={{ fontSize: 11, color: accent, lineHeight: 1.6 }}>
              After this operation, <strong>Room {srcRoom.roomNumber}</strong> will be marked <strong>Dirty</strong> and require housekeeping. <strong>Room {selected?.roomNumber ?? '—'}</strong> will become <strong>Occupied</strong>.
            </Typography>
          </Box>

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap" sx={{ width: '100%' }}>
          <Button color="secondary" onClick={onClose} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button variant="contained" onClick={handleConfirm}
            disabled={!canConfirm || saving}
            startIcon={saving
              ? <CircularProgress size={15} color="inherit" />
              : isShift ? <SwapHorizRoundedIcon /> : <CompareArrowsRoundedIcon />}
            sx={{
              borderRadius: 2, px: 3,
              background: canConfirm ? gradient : undefined,
              '&:hover': { background: gradient, filter: 'brightness(1.08)' },
              '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
            }}>
            {saving ? 'Processing…' : confirmLabel}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
