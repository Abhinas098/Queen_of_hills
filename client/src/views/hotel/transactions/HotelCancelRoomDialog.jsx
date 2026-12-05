import { useState } from 'react';
import { useDispatch } from '../../../store';
import { cancelBookingRoomsEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';

import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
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

const GRADIENT = 'linear-gradient(135deg, #b71c1c 0%, #e53935 100%)';

function RoomCard({ room, isPrimary, selected, disabled, onToggle }) {
  const id = (room?._id || room)?.toString();
  return (
    <Box
      onClick={() => !disabled && onToggle(id)}
      sx={{
        display: 'flex', alignItems: 'center', gap: 1.5,
        p: 1.5, borderRadius: 2,
        bgcolor: selected ? alpha('#c62828', 0.05) : '#fff',
        border: '1.5px solid',
        borderColor: selected ? '#e53935' : 'divider',
        cursor: disabled ? 'default' : 'pointer',
        transition: 'all 0.12s',
        '&:hover': !disabled ? { borderColor: '#e53935', bgcolor: alpha('#c62828', 0.04) } : {},
      }}
    >
      <Checkbox
        checked={selected}
        disabled={disabled && !selected}
        size="small"
        onClick={(e) => { e.stopPropagation(); if (!disabled) onToggle(id); }}
        onChange={() => {}}
        sx={{ p: 0, color: '#e53935', '&.Mui-checked': { color: '#c62828' }, flexShrink: 0 }}
      />
      <Box sx={{ width: 34, height: 34, borderRadius: 1.5, bgcolor: selected ? alpha('#c62828', 0.1) : 'grey.100', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
        <MeetingRoomRoundedIcon sx={{ fontSize: 18, color: selected ? '#c62828' : 'text.disabled' }} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'text.primary', lineHeight: 1.2 }}>
          Room {room?.roomNumber || '—'}
        </Typography>
        <Typography sx={{ fontSize: 10.5, color: 'text.secondary', mt: 0.2 }}>
          {room?.floor?.floorName || '—'} · {room?.roomCategory?.name || '—'}
          {room?.rate ? ` · ₹${Number(room.rate).toLocaleString('en-IN')}/night` : ''}
        </Typography>
      </Box>
      <Chip
        size="small"
        label={isPrimary ? 'Primary' : 'Linked'}
        sx={{
          height: 20, fontSize: 9.5, fontWeight: 800, letterSpacing: 0.3, flexShrink: 0,
          bgcolor: isPrimary ? alpha('#c62828', 0.1) : alpha('#1565c0', 0.1),
          color:   isPrimary ? '#c62828'             : '#1565c0',
        }}
      />
    </Box>
  );
}

export default function HotelCancelRoomDialog({ open, booking, onClose, onCancelled }) {
  const dispatch  = useDispatch();
  const theme     = useTheme();
  const isMobile  = useMediaQuery(theme.breakpoints.down('sm'));

  const [selectedIds, setSelectedIds] = useState([]);
  const [saving,      setSaving]      = useState(false);
  // Cancellation Reason mandatory (2026-09-19, agent.md, explicit request — client feedback item
  // #31). Server also enforces this independently (cancelBookingRooms rejects an empty reason).
  const [reason,      setReason]      = useState('');

  // Build flat list: primary first, then linked
  const primaryRoom  = booking?.room;
  const linkedRooms  = booking?.linkedRooms || [];
  const allRooms     = primaryRoom
    ? [{ ...primaryRoom, _isPrimary: true }, ...linkedRooms.map((r) => ({ ...r, _isPrimary: false }))]
    : [];

  const primaryId       = (primaryRoom?._id || primaryRoom)?.toString();
  const primarySelected = selectedIds.includes(primaryId);
  const allSelected     = allRooms.length > 0 && allRooms.every((r) => selectedIds.includes((r._id || r).toString()));

  // Every room is an independent choice now (Sinclairs point 48) - selecting the primary no longer
  // selects/locks the linked rooms. The entire booking is cancelled only when ALL rooms are selected;
  // otherwise the server promotes the first remaining linked room to primary.
  function toggleRoom(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAll() {
    setSelectedIds(allSelected ? [] : allRooms.map((r) => (r._id || r).toString()));
  }

  function handleClose() {
    setSelectedIds([]);
    setReason('');
    onClose();
  }

  async function handleConfirm() {
    if (!booking || selectedIds.length === 0 || saving || !reason.trim()) return;
    setSaving(true);
    try {
      const result = await dispatch(cancelBookingRoomsEntry({ bookingId: booking._id, roomIds: selectedIds, reason: reason.trim() })).unwrap();
      dispatch(openSnackbar({ open: true, message: result.message || 'Rooms cancelled successfully', severity: 'success' }));
      setSelectedIds([]);
      setReason('');
      onCancelled?.(result);
      onClose();
    } catch (e) {
      dispatch(openSnackbar({ open: true, message: e?.message || 'Failed to cancel rooms', severity: 'error' }));
    } finally {
      setSaving(false);
    }
  }

  const fmtDate = (d) => d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })
    : '—';

  const confirmLabel = saving
    ? 'Cancelling…'
    : allSelected
      ? 'Cancel Entire Booking'
      : `Cancel ${selectedIds.length} Room${selectedIds.length !== 1 ? 's' : ''}`;

  if (!open || !booking) return null;

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <CancelRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Cancel Room
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>
                  {booking.guestName} · {fmtDate(booking.arrivalDate)} – {fmtDate(booking.departureDate)}
                </Typography>
              </Box>
            </Stack>
            <IconButton size="small" onClick={handleClose}
              sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
        </Box>
      </DialogTitle>

      {/* ── Content ── */}
      <DialogContent sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50' }}>
        <Stack spacing={2}>

          {/* Every room selected = whole booking; primary only = the first remaining room becomes primary */}
          {allSelected && (
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha('#c62828', 0.08), border: `1px solid ${alpha('#c62828', 0.3)}` }}>
              <Stack direction="row" spacing={1} alignItems="flex-start">
                <WarningAmberRoundedIcon sx={{ fontSize: 17, color: '#c62828', flexShrink: 0, mt: 0.1 }} />
                <Typography sx={{ fontSize: 12, fontWeight: 600, color: '#c62828', lineHeight: 1.55 }}>
                  All rooms are selected - this will cancel the <strong>entire booking</strong>.
                </Typography>
              </Stack>
            </Box>
          )}
          {primarySelected && !allSelected && (
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha('#ed6c02', 0.08), border: `1px solid ${alpha('#ed6c02', 0.3)}` }}>
              <Stack direction="row" spacing={1} alignItems="flex-start">
                <WarningAmberRoundedIcon sx={{ fontSize: 17, color: '#ed6c02', flexShrink: 0, mt: 0.1 }} />
                <Typography sx={{ fontSize: 12, fontWeight: 600, color: '#9a4a00', lineHeight: 1.55 }}>
                  The primary room will be cancelled. The remaining rooms stay booked and the
                  <strong> first remaining room becomes the new primary</strong>.
                </Typography>
              </Stack>
            </Box>
          )}

          {/* Room selection list */}
          <Box sx={{ p: 2, bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>

            {/* List header + Select All */}
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
              <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.primary' }}>
                Select rooms to cancel
              </Typography>
              {allRooms.length > 1 && (
                <Stack direction="row" spacing={0.75} alignItems="center" onClick={toggleAll} sx={{ cursor: 'pointer' }}>
                  <Checkbox
                    checked={allSelected}
                    size="small"
                    onChange={() => {}}
                    sx={{ p: 0, color: '#c62828', '&.Mui-checked': { color: '#c62828' } }}
                  />
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'text.secondary' }}>
                    Select All
                  </Typography>
                </Stack>
              )}
            </Stack>

            <Stack spacing={1}>
              {allRooms.map((room) => {
                const id        = (room._id || room).toString();
                const isPrimary = room._isPrimary;
                const selected  = selectedIds.includes(id);
                const disabled  = false; // every room is independently selectable (point 48)
                return (
                  <RoomCard
                    key={id}
                    room={room}
                    isPrimary={isPrimary}
                    selected={selected}
                    disabled={disabled}
                    onToggle={toggleRoom}
                  />
                );
              })}
            </Stack>
          </Box>

          {/* Cancellation Reason — mandatory (2026-09-19, agent.md, explicit request) */}
          <Stack spacing={0.75}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'error.main' }}>
              Reason for Cancellation *
            </Typography>
            <TextField fullWidth multiline minRows={2} value={reason}
              placeholder="e.g. Guest cancelled the reservation, double-booked by mistake"
              onChange={(e) => setReason(e.target.value)}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
          </Stack>
        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1.25} sx={{ width: '100%' }}>
          {/* Selected room chips */}
          {selectedIds.length > 0 && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary' }}>Cancelling:</Typography>
              {selectedIds.map((id) => {
                const room = allRooms.find((r) => (r._id || r).toString() === id);
                if (!room) return null;
                return (
                  <Chip key={id} size="small"
                    label={`Room ${room.roomNumber}`}
                    onDelete={() => toggleRoom(id)}
                    sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha('#c62828', 0.1), color: '#c62828', height: 24 }} />
                );
              })}
            </Stack>
          )}

          {/* Action buttons */}
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" flexWrap="wrap">
            <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>
              Keep Booking
            </Button>
            <Button
              variant="contained"
              onClick={handleConfirm}
              disabled={selectedIds.length === 0 || saving || !reason.trim()}
              startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <CancelRoundedIcon />}
              sx={{
                borderRadius: 2, px: 3,
                background: GRADIENT,
                '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' },
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {confirmLabel}
            </Button>
          </Stack>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
