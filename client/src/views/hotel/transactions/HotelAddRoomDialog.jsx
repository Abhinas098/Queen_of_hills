import { useState } from 'react';
import { useDispatch, useSelector } from '../../../store';
import { addLinkedRoomEntry } from '../../../store/slices/hotel';
import { openSnackbar } from '../../../store/slices/snackbar';

import AddHomeWorkRoundedIcon from '@mui/icons-material/AddHomeWorkRounded';
import BedRoundedIcon from '@mui/icons-material/BedRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import HotelRoundedIcon from '@mui/icons-material/HotelRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import RestaurantMenuRoundedIcon from '@mui/icons-material/RestaurantMenuRounded';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';

const GRADIENT = 'linear-gradient(135deg, #1565c0 0%, #1e88e5 100%)';
const FLOOR_ORDER = ['Ground', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor', '6th Floor', '7th Floor', 'Penthouse'];

function getCatAbbr(name) {
  if (!name) return '';
  const abbrs = { Standard: 'STD', Deluxe: 'DLX', Suite: 'STE', Cottage: 'COT', Special: 'SPL' };
  if (abbrs[name]) return abbrs[name];
  const parts = name.trim().split(/\s+/);
  return parts.length > 1
    ? parts.map((w) => w[0]?.toUpperCase() || '').join('').slice(0, 3)
    : name.slice(0, 3).toUpperCase();
}

function VacantTile({ room, selected, onToggle }) {
  return (
    <Tooltip arrow placement="top"
      title={
        <Box sx={{ p: 0.25 }}>
          <Typography sx={{ fontSize: 12, fontWeight: 700 }}>Room {room.roomNumber}</Typography>
          <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.78)' }}>
            {room.floor?.floorName || '—'} · {room.roomCategory?.name || '—'}
          </Typography>
          {room.rate && (
            <Typography sx={{ fontSize: 11, color: 'rgba(255,255,255,0.78)' }}>
              ₹{Number(room.rate).toLocaleString('en-IN')}/night
            </Typography>
          )}
        </Box>
      }
    >
      <Box
        onClick={() => onToggle(room._id)}
        sx={{
          width: 72, height: 68, borderRadius: 2, position: 'relative',
          bgcolor: selected ? '#1565c0' : '#fff',
          border: '2px solid', borderColor: selected ? '#1565c0' : '#cbd5e1',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', flexShrink: 0,
          transition: 'all 0.15s ease',
          boxShadow: selected ? '0 4px 14px rgba(21,101,192,0.35)' : '0 1px 4px rgba(0,0,0,0.06)',
          '&:hover': { borderColor: '#1565c0', transform: 'translateY(-2px)', boxShadow: '0 6px 18px rgba(21,101,192,0.25)' },
        }}
      >
        {selected && (
          <CheckCircleRoundedIcon sx={{ position: 'absolute', top: 3, right: 3, fontSize: 14, color: '#fff' }} />
        )}
        <MeetingRoomRoundedIcon sx={{ fontSize: 18, color: selected ? '#fff' : '#2e7d32', mb: 0.3 }} />
        <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: selected ? '#fff' : 'text.primary', lineHeight: 1 }}>
          {room.roomNumber}
        </Typography>
        <Typography sx={{ fontSize: 9, fontWeight: 600, color: selected ? 'rgba(255,255,255,0.75)' : 'text.disabled', mt: 0.3 }}>
          {getCatAbbr(room.roomCategory?.name)}
        </Typography>
      </Box>
    </Tooltip>
  );
}

export default function HotelAddRoomDialog({ open, booking, sourceRoom, onClose, onSaved }) {
  const dispatch   = useDispatch();
  const rooms      = useSelector((s) => s.hotel.rooms);
  const foodPlans  = useSelector((s) => s.hotel.foodPlans);
  const theme      = useTheme();
  const isMobile   = useMediaQuery(theme.breakpoints.down('sm'));

  const [selectedIds,    setSelectedIds]    = useState([]);
  const [roomFoodPlans,  setRoomFoodPlans]  = useState({});
  const [saving,         setSaving]         = useState(false);

  const vacantRooms     = rooms.filter((r) => r.status === 'vacant');
  const activeFoodPlans = (foodPlans || []).filter((fp) => fp.active !== false);

  // Group by floor
  const grouped = {};
  vacantRooms.forEach((r) => {
    const key = r.floor?.floorName || 'Other';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(r);
  });
  const sortedFloors = Object.keys(grouped).sort((a, b) => {
    const ai = FLOOR_ORDER.indexOf(a);
    const bi = FLOOR_ORDER.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  function toggleRoom(id) {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
    // Clear food plan when deselecting
    setRoomFoodPlans((prev) => {
      if (selectedIds.includes(id)) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return prev;
    });
  }

  function handleClose() {
    setSelectedIds([]);
    setRoomFoodPlans({});
    onClose();
  }

  async function handleLink() {
    if (!booking || selectedIds.length === 0 || saving) return;
    setSaving(true);
    let failCount = 0;
    for (const roomId of selectedIds) {
      const foodPlanId = roomFoodPlans[roomId] || null;
      const result = await dispatch(addLinkedRoomEntry({ bookingId: booking._id, roomId, foodPlanId }));
      if (addLinkedRoomEntry.rejected.match(result)) {
        failCount++;
        dispatch(openSnackbar({ open: true, message: result.payload?.message || 'Failed to link room', severity: 'error' }));
      }
    }
    setSaving(false);
    if (failCount === 0) {
      const n = selectedIds.length;
      dispatch(openSnackbar({ open: true, message: `${n} room${n > 1 ? 's' : ''} linked successfully`, severity: 'success' }));
      setSelectedIds([]);
      setRoomFoodPlans({});
      onSaved?.();
      onClose();
    }
  }

  const selectedRooms = vacantRooms.filter((r) => selectedIds.includes(r._id));

  const fmtDate = (d) => d
    ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
    : '—';

  if (!open || !booking) return null;

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="md" fullScreen={isMobile}
      PaperProps={{ sx: { borderRadius: isMobile ? 0 : 4, overflow: 'hidden' } }}>

      {/* ── Header ── */}
      <DialogTitle sx={{ p: 0 }}>
        <Box sx={{ background: GRADIENT, px: 3, py: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={2} alignItems="center">
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <AddHomeWorkRoundedIcon sx={{ fontSize: 26, color: '#fff' }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: 18, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                  Add / Link Room
                </Typography>
                <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', mt: 0.3 }}>
                  {booking.guestName} · Primary Room {booking.room?.roomNumber || sourceRoom?.roomNumber}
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
        <Stack spacing={2.5}>

          {/* Current booking summary */}
          <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
              <HotelRoundedIcon sx={{ fontSize: 14, color: '#1565c0' }} />
              <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: '#1565c0', letterSpacing: 1, textTransform: 'uppercase' }}>
                Current Booking
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip size="small"
                icon={<MeetingRoomRoundedIcon sx={{ fontSize: '14px !important' }} />}
                label={`Room ${sourceRoom?.roomNumber}`}
                sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0', height: 26 }} />
              <Chip size="small" label={booking.guestName}
                sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
              {booking.arrivalDate && (
                <Chip size="small"
                  label={`${fmtDate(booking.arrivalDate)} – ${fmtDate(booking.departureDate)}`}
                  sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
              )}
              {booking.pax && (
                <Chip size="small" label={`${booking.pax} Pax`}
                  sx={{ fontWeight: 600, fontSize: 11, height: 26 }} />
              )}
              {booking.linkedRooms?.length > 0 && (
                <Chip size="small"
                  label={`${booking.linkedRooms.length} room${booking.linkedRooms.length > 1 ? 's' : ''} already linked`}
                  sx={{ fontWeight: 600, fontSize: 11, height: 26, bgcolor: alpha('#2e7d32', 0.1), color: '#2e7d32' }} />
              )}
            </Stack>
          </Box>

          {/* Vacant rooms grid */}
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <MeetingRoomRoundedIcon sx={{ fontSize: 16, color: '#2e7d32' }} />
              <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.primary' }}>
                Select vacant rooms to link
              </Typography>
              {vacantRooms.length > 0 && (
                <Chip size="small" label={`${vacantRooms.length} available`}
                  sx={{ height: 22, fontWeight: 700, fontSize: 10.5, bgcolor: alpha('#2e7d32', 0.1), color: '#2e7d32' }} />
              )}
            </Stack>

            {vacantRooms.length === 0 ? (
              <Box sx={{ py: 5, textAlign: 'center', bgcolor: '#fff', borderRadius: 2.5, border: '1px solid', borderColor: 'divider' }}>
                <BedRoundedIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
                <Typography sx={{ fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>No vacant rooms available</Typography>
                <Typography variant="caption" color="text.disabled">
                  All rooms are currently occupied, reserved, or blocked.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={2}>
                {sortedFloors.map((floor) => (
                  <Box key={floor} sx={{ bgcolor: '#fff', borderRadius: 2.5, p: 2, border: '1px solid', borderColor: 'divider' }}>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.25 }}>
                      <Box sx={{ width: 3, height: 14, borderRadius: 2, bgcolor: '#1565c0', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: 10.5, fontWeight: 800, color: '#1565c0', letterSpacing: 1, textTransform: 'uppercase' }}>
                        {floor}
                      </Typography>
                      <Box sx={{ flex: 1, height: '1px', bgcolor: alpha('#1565c0', 0.15) }} />
                      <Typography sx={{ fontSize: 10, color: 'text.disabled' }}>
                        {grouped[floor].length} vacant
                      </Typography>
                    </Stack>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {grouped[floor].map((room) => (
                        <VacantTile
                          key={room._id}
                          room={room}
                          selected={selectedIds.includes(room._id)}
                          onToggle={toggleRoom}
                        />
                      ))}
                    </Box>
                  </Box>
                ))}
              </Stack>
            )}
          </Box>

          {/* Food plan per selected room */}
          {selectedRooms.length > 0 && (
            <Box sx={{ p: 2, borderRadius: 2.5, bgcolor: '#fff', border: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <RestaurantMenuRoundedIcon sx={{ fontSize: 14, color: '#bf360c' }} />
                <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.primary' }}>
                  Food Plan per Room
                  <Typography component="span" sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 500, ml: 0.75 }}>
                    (optional)
                  </Typography>
                </Typography>
              </Stack>
              <Stack spacing={1.25}>
                {selectedRooms.map((r) => (
                  <Stack key={r._id} direction="row" alignItems="center" spacing={1.5}>
                    <Chip size="small" label={`Room ${r.roomNumber}`}
                      sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0', height: 24, minWidth: 80, flexShrink: 0 }} />
                    <Select
                      size="small"
                      fullWidth
                      value={roomFoodPlans[r._id] || ''}
                      onChange={(e) => setRoomFoodPlans((prev) => ({ ...prev, [r._id]: e.target.value || null }))}
                      displayEmpty
                      sx={{ fontSize: 13, bgcolor: '#fff' }}
                    >
                      <MenuItem value=""><em style={{ color: '#9e9e9e' }}>No Food Plan</em></MenuItem>
                      {activeFoodPlans.map((fp) => (
                        <MenuItem key={fp._id} value={fp._id}>
                          <Typography sx={{ fontSize: 13 }}>
                            {fp.code} — {fp.name}
                            {fp.extraCharge > 0 && (
                              <Typography component="span" sx={{ fontSize: 11.5, color: 'text.secondary', ml: 0.75 }}>
                                ₹{Number(fp.extraCharge).toLocaleString('en-IN')}/night
                              </Typography>
                            )}
                          </Typography>
                        </MenuItem>
                      ))}
                    </Select>
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}

        </Stack>
      </DialogContent>

      {/* ── Footer ── */}
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1.25} sx={{ width: '100%' }}>
          {selectedRooms.length > 0 && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary' }}>Selected:</Typography>
              {selectedRooms.map((r) => (
                <Chip key={r._id} size="small"
                  label={`Room ${r.roomNumber}`}
                  onDelete={() => toggleRoom(r._id)}
                  sx={{ fontWeight: 700, fontSize: 11, bgcolor: alpha('#1565c0', 0.1), color: '#1565c0', height: 24 }} />
              ))}
            </Stack>
          )}
          <Stack direction="row" spacing={1.5} justifyContent="flex-end" alignItems="center" flexWrap="wrap">
            <Button color="secondary" onClick={handleClose} sx={{ borderRadius: 2 }}>Cancel</Button>
            <Button
              variant="contained"
              onClick={handleLink}
              disabled={selectedIds.length === 0 || saving}
              startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <LinkRoundedIcon />}
              sx={{
                borderRadius: 2, px: 3,
                background: GRADIENT,
                '&:hover': { background: GRADIENT, filter: 'brightness(1.08)' },
                '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' },
              }}
            >
              {saving
                ? 'Linking…'
                : selectedIds.length > 0
                  ? `Link ${selectedIds.length} Room${selectedIds.length > 1 ? 's' : ''}`
                  : 'Link Room'}
            </Button>
          </Stack>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}
